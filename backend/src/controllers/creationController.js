const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const asyncHandler = require('../utils/asyncHandler');
const Template = require('../models/Template');
const User = require('../models/User');
const Creation = require('../models/Creation');
const Analytics = require('../models/Analytics');
const { uploadToS3 } = require('../services/s3Service');
const { renderPersonalizedTemplate, normalizeRenderUrl, isVideoMedia } = require('../services/videoRenderingService');
const { BRAND } = require('../config/brand');

const UPLOADS_ROOT = path.resolve(__dirname, '../../uploads');
const MAX_RENDER_CACHE_ITEMS = 400;
const RENDER_CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour

if (!global.__renderCache) global.__renderCache = new Map();
if (!global.__renderInFlight) global.__renderInFlight = new Map();

const setBoundedRenderCache = (hash, value) => {
  const cache = global.__renderCache;
  if (cache.has(hash)) cache.delete(hash);
  while (cache.size >= MAX_RENDER_CACHE_ITEMS) {
    cache.delete(cache.keys().next().value);
  }
  cache.set(hash, { ...value, cachedAt: Date.now() });
};

// Ensure cached local /uploads/... URL still exists on disk before serving a cache hit
const isCachedUrlStillValid = (entry) => {
  if (!entry || !entry.downloadUrl) return false;
  if (entry.cachedAt && Date.now() - entry.cachedAt > RENDER_CACHE_TTL_MS) return false;
  const url = entry.downloadUrl;
  if (url.includes('/uploads/')) {
    const subPath = url.substring(url.indexOf('/uploads/') + '/uploads/'.length).split('?')[0];
    const diskPath = path.resolve(UPLOADS_ROOT, subPath);
    if (diskPath.startsWith(UPLOADS_ROOT + path.sep)) {
      return fs.existsSync(diskPath);
    }
  }
  return true;
};

const buildTransformKey = (photoTransform, nameTransform) => {
  const p = photoTransform || {};
  const n = nameTransform || {};
  const key = [
    Number(p.scale || 1).toFixed(2),
    Number(p.offsetX || 0).toFixed(0),
    Number(p.offsetY || 0).toFixed(0),
    Number(n.offsetX || 0).toFixed(0),
    Number(n.offsetY || 0).toFixed(0),
    Number(n.fontSizeScale || 1).toFixed(2),
  ].join(',');
  return key === '1.00,0,0,0,0,1.00' ? 'default' : key;
};

const computeRenderHash = ({ templateId, footerKey, userName, userPhoto, isPersonalized, transformKey = 'default' }) =>
  crypto
    .createHash('sha256')
    .update(`v3::${templateId}::${footerKey}::${userName || ''}::${userPhoto || ''}::${Boolean(isPersonalized)}::${transformKey}`)
    .digest('hex');

// @desc    Record a new download/creation
// @route   POST /api/creations/save-download
// @access  Private (User)
const saveCreationDownload = asyncHandler(async (req, res) => {
  const { templateId, imageBase64, imageUrl: clientImageUrl, editedText, editedPhoto, customizationState } = req.body;
  const userId = req.user._id;

  const isValidTemplateId = Boolean(
    templateId && /^[a-fA-F0-9]{24}$/.test(String(templateId)) && mongoose.Types.ObjectId.isValid(String(templateId))
  );
  const template = isValidTemplateId ? await Template.findById(templateId) : null;
  const templateTitle = template
    ? template.name
    : String(req.body.templateTitle || '').trim() || 'Status Creation';

  const isDeviceLocalUri = (url) =>
    typeof url === 'string' && /^(file|content|ph|assets-library):\/\//i.test(url.trim());

  let finalImageUrl =
    clientImageUrl && !isDeviceLocalUri(clientImageUrl) ? String(clientImageUrl).trim() : '';

  if (imageBase64) {
    try {
      const cleanBase64 = imageBase64.replace(/^data:image\/\w+;base64,/, '');
      const buffer = Buffer.from(cleanBase64, 'base64');
      const s3Url = await uploadToS3(buffer, `creation_${Date.now()}.png`, 'image/png', 'user-creations', req);
      if (s3Url) finalImageUrl = s3Url;
    } catch (err) {
      console.error('[Creation S3 Upload Error]:', err);
      if (!finalImageUrl && template) {
        finalImageUrl = template.mainMedia || template.previewAsset || template.thumbnail;
      }
    }
  } else if (!finalImageUrl && template) {
    finalImageUrl = template.mainMedia || template.previewAsset || template.thumbnail;
  }

  if (!finalImageUrl) {
    return res.status(400).json({
      success: false,
      message: 'Creation media URL is required',
    });
  }

  const isVideo = template?.type === 'video' || isVideoMedia(finalImageUrl);
  const isPersonalized = customizationState?.withPersonalization !== false;
  const footerKey =
    !isPersonalized || customizationState?.selectedFrame === 'none' || customizationState?.selectedFooter === 'none'
      ? 'none'
      : customizationState?.selectedFooter
      ? String(customizationState.selectedFooter._id || customizationState.selectedFooter.id || customizationState.selectedFooter.name || 'default')
      : customizationState?.selectedFrame
      ? String(customizationState.selectedFrame)
      : 'none';

  const transformKey = buildTransformKey(customizationState?.photoTransform, customizationState?.nameTransform);
  const renderHash =
    req.body.renderHash ||
    computeRenderHash({
      templateId: isValidTemplateId ? String(templateId) : 'custom',
      footerKey,
      userName: isPersonalized ? editedText || '' : '',
      userPhoto: isPersonalized ? editedPhoto || '' : '',
      isPersonalized,
      transformKey,
    });

  const cleanUrlLower = finalImageUrl.split('?')[0].toLowerCase();
  const format = isVideo
    ? 'mp4'
    : cleanUrlLower.endsWith('.jpg') || cleanUrlLower.endsWith('.jpeg')
    ? 'jpg'
    : 'png';
  const safeEditedPhoto =
    isPersonalized && editedPhoto && !isDeviceLocalUri(editedPhoto) ? String(editedPhoto).trim() : '';

  // Deduplicate identical Download + Share calls for the same user/template/customization/media
  let creation = null;
  let wasExisting = false;
  if (isValidTemplateId && renderHash) {
    creation = await Creation.findOne({
      userId,
      templateId,
      renderHash,
      imageUrl: finalImageUrl,
      isAi: { $ne: true },
    });
    if (creation) {
      wasExisting = true;
      creation.templateTitle = templateTitle;
      creation.editedText = isPersonalized ? editedText || '' : '';
      creation.editedPhoto = safeEditedPhoto;
      creation.customizationState = customizationState || creation.customizationState || {};
      creation.mediaType = isVideo ? 'video' : 'image';
      creation.format = format;
      creation.downloadedAt = new Date();
      await creation.save();
    }
  }

  if (!creation) {
    creation = await Creation.create({
      userId,
      templateId: isValidTemplateId ? templateId : undefined,
      templateTitle,
      editedText: isPersonalized ? editedText || '' : '',
      editedPhoto: safeEditedPhoto,
      customizationState: customizationState || {},
      imageUrl: finalImageUrl,
      renderHash,
      mediaType: isVideo ? 'video' : 'image',
      format,
      isAi: false,
      downloadedAt: new Date(),
    });
  }

  if (!wasExisting) {
    if (template) {
      const nextUses = (template.uses || 0) + 1;
      const nextTrending =
        (template.views || 0) * 0.2 +
        nextUses * 0.4 +
        (template.favoritesCount || 0) * 0.2 +
        (template.purchasesCount || 0) * 0.2;
      await Template.findByIdAndUpdate(template._id, {
        $set: { uses: nextUses, trendingScore: nextTrending },
      });
    }

    Analytics.create({ eventType: 'template_download', userId, templateId: isValidTemplateId ? templateId : null }).catch(() => {});
    if (isPersonalized && (safeEditedPhoto || customizationState?.userPhotoUri)) {
      Analytics.create({ eventType: 'photo_upload', userId, templateId: isValidTemplateId ? templateId : null }).catch(() => {});
    }
  }

  const populated = await Creation.findById(creation._id).populate(
    'templateId',
    'name nameTranslations thumbnail previewAsset mainMedia canvasConfig layers categoryId type accessType price footers'
  );

  res.status(wasExisting ? 200 : 201).json({
    success: true,
    data: populated || creation,
  });
});

// @desc    Get user's downloaded creations list
// @route   GET /api/creations/my-downloads
// @access  Private (User)
const getUserDownloads = asyncHandler(async (req, res) => {
  const userId = req.user._id;

  const downloads = await Creation.find({ userId })
    .populate({
      path: 'templateId',
      select: 'name nameTranslations thumbnail previewAsset mainMedia canvasConfig layers categoryId type accessType price footers',
      populate: { path: 'categoryId', select: 'name icon' },
    })
    .populate({
      path: 'aiTemplateId',
      select: 'title thumbnailUrl mediaType videoUrl',
    })
    .sort({ downloadedAt: -1, createdAt: -1 });

  res.status(200).json({
    success: true,
    data: downloads,
  });
});

const deleteCreation = asyncHandler(async (req, res) => {
  const creation = await Creation.findOne({ _id: req.params.id, userId: req.user._id });
  if (!creation) {
    return res.status(404).json({ success: false, message: 'Creation not found' });
  }
  await creation.deleteOne();
  res.status(200).json({ success: true, message: 'Creation deleted successfully' });
});

const clearAllDownloads = asyncHandler(async (req, res) => {
  await Creation.deleteMany({ userId: req.user._id });
  res.status(200).json({ success: true, message: 'All downloads cleared successfully' });
});

// @desc    Download final high quality personalized OR clean template creation
// @route   GET or POST /api/creations/:templateId/download
// @access  Public (free) / Private (User)
const downloadCreation = asyncHandler(async (req, res) => {
  const { templateId } = req.params;
  const userId = req.user ? req.user._id : null;

  const template = await Template.findById(templateId);
  if (!template) {
    return res.status(404).json({ success: false, message: 'Template not found' });
  }

  let isAuthorized = template.accessType === 'free';
  if (!isAuthorized && userId) {
    const user = await User.findById(userId).select('isPremium subscriptionStatus subscriptionExpiresAt');
    isAuthorized = Boolean(
      user &&
      user.isPremium &&
      user.subscriptionStatus === 'active' &&
      (!user.subscriptionExpiresAt || new Date(user.subscriptionExpiresAt) > new Date())
    );
  }

  if (!isAuthorized) {
    return res.status(403).json({
      success: false,
      message: 'Access denied. An active VIP subscription is required to download this template creation.',
      errorCode: 'VIP_REQUIRED',
    });
  }

  const {
    userNameText,
    userQuoteText,
    userPhotoUri,
    selectedFooter,
    photoTransform,
    nameTransform,
    customizationState,
    withPersonalization,
  } = { ...(req.query || {}), ...(req.body || {}) };

  const customState = customizationState || {};
  const isPersonalized = withPersonalization !== false && withPersonalization !== 'false';

  // Fast-path 0: Unpersonalized (clean) download returns canonical URL immediately in <2ms!
  if (!isPersonalized) {
    const rawBg =
      (template.canvasConfig && template.canvasConfig.backgroundImage) ||
      template.mainMedia ||
      template.previewAsset ||
      template.thumbnail;
    const cleanUrl = normalizeRenderUrl(rawBg);
    const isVid = Boolean(template.type === 'video' || isVideoMedia(cleanUrl));
    return res.status(200).json({
      success: true,
      data: {
        downloadUrl: cleanUrl,
        shareUrl: cleanUrl,
        expiresInSeconds: 3600,
        format: isVid ? 'mp4' : 'jpg',
        isVideo: isVid,
        watermarkRemoved: true,
        withPersonalization: false,
        photoApplied: false,
        photoMissing: false,
        cached: true,
        message: `Check out my status creation on ${BRAND.name}!`,
      },
    });
  }

  const effectiveUserName =
    userNameText !== undefined
      ? userNameText
      : customState.userNameText !== undefined
      ? customState.userNameText
      : req.user
      ? req.user.name || req.user.displayName || ''
      : '';

  const nonEmpty = (v) => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null);
  const removeUserPhoto = req.body?.removeUserPhoto === true || req.query?.removeUserPhoto === 'true';
  const effectiveUserPhoto = removeUserPhoto
    ? null
    : nonEmpty(userPhotoUri) ||
      nonEmpty(customState.userPhotoUri) ||
      (req.user ? nonEmpty(req.user.profilePhoto) : null);

  const isNoneFooter =
    selectedFooter === 'none' ||
    selectedFooter === null ||
    selectedFooter === false ||
    selectedFooter?.isNone === true ||
    customState.selectedFooter === 'none' ||
    customState.selectedFooter === null ||
    customState.selectedFooter === false ||
    customState.selectedFooter?.isNone === true ||
    customState.selectedFrame === 'none';

  const effectiveFooter = isNoneFooter
    ? null
    : selectedFooter !== undefined && selectedFooter !== null
    ? selectedFooter
    : customState.selectedFooter !== undefined && customState.selectedFooter !== null
    ? customState.selectedFooter
    : template.footers && template.footers.length > 0
    ? template.footers[0]
    : null;

  const effPhotoTransform = photoTransform || customState.photoTransform || {};
  const effNameTransform = nameTransform || customState.nameTransform || {};
  const transformKey = buildTransformKey(effPhotoTransform, effNameTransform);
  const footerKey = effectiveFooter
    ? String(effectiveFooter._id || effectiveFooter.id || effectiveFooter.name || 'default')
    : 'none';

  const renderHash = computeRenderHash({
    templateId,
    footerKey,
    userName: effectiveUserName,
    userPhoto: effectiveUserPhoto,
    isPersonalized: true,
    transformKey,
  });

  // Fast-Path 1: Bounded LRU in-memory cache with disk validity check
  if (global.__renderCache.has(renderHash)) {
    const cached = global.__renderCache.get(renderHash);
    if (isCachedUrlStillValid(cached)) {
      return res.status(200).json({
        success: true,
        data: {
          downloadUrl: cached.downloadUrl,
          shareUrl: cached.downloadUrl,
          expiresInSeconds: 3600,
          format: cached.format,
          isVideo: cached.isVideo,
          watermarkRemoved: true,
          withPersonalization: true,
          photoApplied: cached.photoApplied !== undefined ? cached.photoApplied : true,
          photoMissing: false,
          cached: true,
          renderHash,
          message: `Check out my personalized status creation on ${BRAND.name}!`,
        },
      });
    }
    global.__renderCache.delete(renderHash);
  }

  // Fast-Path 2: DB cache lookup
  try {
    const existingCreation = await Creation.findOne({
      templateId,
      renderHash,
      imageUrl: { $regex: /\.(mp4|jpg|jpeg|png)/i },
    })
      .select('imageUrl format mediaType')
      .sort({ createdAt: -1 })
      .lean();

    if (existingCreation?.imageUrl) {
      const dbEntry = {
        downloadUrl: existingCreation.imageUrl,
        format: existingCreation.format,
        isVideo: existingCreation.mediaType === 'video',
        photoApplied: Boolean(effectiveUserPhoto),
      };
      if (isCachedUrlStillValid(dbEntry)) {
        setBoundedRenderCache(renderHash, dbEntry);
        return res.status(200).json({
          success: true,
          data: {
            downloadUrl: dbEntry.downloadUrl,
            shareUrl: dbEntry.downloadUrl,
            expiresInSeconds: 3600,
            format: dbEntry.format,
            isVideo: dbEntry.isVideo,
            watermarkRemoved: true,
            withPersonalization: true,
            photoApplied: dbEntry.photoApplied,
            photoMissing: false,
            cached: true,
            renderHash,
            message: `Check out my personalized status creation on ${BRAND.name}!`,
          },
        });
      }
    }
  } catch (_) {}

  // Fast-Path 3: Coalesce identical concurrent renders (prevents duplicate FFmpeg stampedes!)
  let renderPromise = global.__renderInFlight.get(renderHash);
  if (!renderPromise) {
    renderPromise = renderPersonalizedTemplate({
      template,
      userNameText: effectiveUserName,
      userQuoteText: userQuoteText || customState.userQuoteText || '',
      userPhotoUri: effectiveUserPhoto,
      selectedFooter: effectiveFooter,
      withPersonalization: true,
      photoTransform: effPhotoTransform,
      nameTransform: effNameTransform,
      req,
    })
      .then((rendered) => {
        if (rendered?.downloadUrl && !rendered.photoMissing) {
          setBoundedRenderCache(renderHash, {
            downloadUrl: rendered.downloadUrl,
            format: rendered.format,
            isVideo: rendered.isVideo,
            photoApplied: rendered.photoApplied,
          });
        }
        return rendered;
      })
      .finally(() => {
        global.__renderInFlight.delete(renderHash);
      });
    global.__renderInFlight.set(renderHash, renderPromise);
  }

  let downloadUrl = null;
  let isVideoResult = Boolean(template.type === 'video');
  let outputFormat = isVideoResult ? 'mp4' : 'jpg';
  let photoApplied = !effectiveUserPhoto;
  let photoMissing = false;

  try {
    const rendered = await renderPromise;
    if (rendered?.downloadUrl) {
      downloadUrl = rendered.downloadUrl;
      isVideoResult = rendered.isVideo;
      outputFormat = rendered.format;
      photoApplied = rendered.photoApplied !== undefined ? rendered.photoApplied : true;
      photoMissing = Boolean(rendered.photoMissing);
    }
  } catch (renderErr) {
    console.warn('[CreationController] Render failed, returning canonical media:', renderErr.message);
  }

  if (!downloadUrl) {
    downloadUrl = normalizeRenderUrl(template.mainMedia);
    if (effectiveUserPhoto) {
      photoApplied = false;
      photoMissing = true;
    }
  }

  res.status(200).json({
    success: true,
    data: {
      downloadUrl,
      shareUrl: downloadUrl,
      expiresInSeconds: 3600,
      format: outputFormat,
      isVideo: isVideoResult,
      watermarkRemoved: true,
      withPersonalization: true,
      photoApplied,
      photoMissing,
      renderHash,
      message: `Check out my personalized status creation on ${BRAND.name}!`,
    },
  });
});

const shareCreation = asyncHandler(async (req, res) => downloadCreation(req, res));

module.exports = {
  saveCreationDownload,
  getUserDownloads,
  deleteCreation,
  clearAllDownloads,
  downloadCreation,
  shareCreation,
};
