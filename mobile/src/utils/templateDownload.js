import * as FileSystem from 'expo-file-system/legacy';
import * as MediaLibrary from 'expo-media-library/legacy';
import * as Sharing from 'expo-sharing';
import API from './api';
import { resolveMediaUrl } from './media';
import { resolveRemoteUserPhoto, getCachedUploadedPhoto } from './upload';
import { BRAND } from '../constants/brand';
import { useCreationStore } from '../store/useCreationStore';

// Module-level caches for instant repeat shares and zero duplicate work
const urlToLocalCache = new Map(); // canonicalUrl -> localUri
const inFlightDownloads = new Map(); // canonicalUrl -> Promise<localUri>
const renderResultCache = new Map(); // renderKey -> { downloadUrl, isVideo, photoMissing }
const inFlightRenders = new Map(); // renderKey -> Promise<{ downloadUrl, isVideo, photoMissing }>
let sharingAvailableCache = null;

export const isVideoMediaUrl = (url) => {
  if (!url || typeof url !== 'string') return false;
  const clean = url.split('?')[0];
  return Boolean(clean.match(/\.(mp4|webm|mov|m4v)$/i) || clean.includes('/video/'));
};

export const buildTransformKey = (photoTransform = {}, nameTransform = {}) => {
  const key = [
    Number(photoTransform.scale || 1).toFixed(2),
    Number(photoTransform.offsetX || 0).toFixed(0),
    Number(photoTransform.offsetY || 0).toFixed(0),
    Number(nameTransform.offsetX || 0).toFixed(0),
    Number(nameTransform.offsetY || 0).toFixed(0),
    Number(nameTransform.fontSizeScale || 1).toFixed(2),
  ].join(',');
  return key === '1.00,0,0,0,0,1.00' ? 'default' : key;
};

const hashString = (input) => {
  let h = 2166136261;
  const str = String(input || '');
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
};

const buildRenderCacheKey = ({
  templateId,
  selectedFrame = 'none',
  userNameText = '',
  userPhotoUri = '',
  transformKey = 'default',
}) => `${templateId}::${selectedFrame || 'none'}::${userNameText || ''}::${userPhotoUri || ''}::${transformKey}`;

/**
 * Checks Sharing.isAvailableAsync() once per session and caches the result.
 */
export async function isNativeSharingAvailable() {
  if (typeof sharingAvailableCache === 'boolean') return sharingAvailableCache;
  try {
    sharingAvailableCache = await Sharing.isAvailableAsync();
  } catch (_) {
    sharingAvailableCache = false;
  }
  return sharingAvailableCache;
}

export async function shareLocalFile(localUri, { mimeType, dialogTitle } = {}) {
  if (!localUri) return false;
  const available = await isNativeSharingAvailable();
  if (!available) return false;
  await Sharing.shareAsync(localUri, {
    ...(mimeType ? { mimeType } : {}),
    ...(dialogTitle ? { dialogTitle } : {}),
  });
  return true;
}

/**
 * Strict local fast-path cache lookup.
 * Separates clean vs personalized, frame, name, photo, and transforms.
 */
export async function findCachedLocalCreation({
  templateId,
  withPersonalization,
  userNameText = '',
  selectedFrame = 'none',
  userPhotoUri = '',
  alternatePhotoUri = '',
  transformKey = 'default',
}) {
  if (!templateId) return null;
  const list = useCreationStore.getState().downloadedCreations || [];
  const wantPersonalized = Boolean(withPersonalization);
  const normFrame = wantPersonalized ? (selectedFrame || 'none') : 'none';
  const normName = wantPersonalized ? String(userNameText || '') : '';
  const photoCandidates = new Set(
    [userPhotoUri, alternatePhotoUri]
      .filter((p) => typeof p === 'string' && p.trim() !== '')
      .map((p) => p.trim())
  );

  const match = list.find((c) => {
    if (!c?.localUri) return false;
    const cTid = c.templateId || c.id;
    if (String(cTid) !== String(templateId)) return false;

    const entryIsPersonalized =
      typeof c.withPersonalization === 'boolean'
        ? c.withPersonalization
        : Boolean(
            (c.selectedFrame && c.selectedFrame !== 'none') ||
              (c.userNameText && String(c.userNameText).trim() !== '') ||
              (c.userPhotoUri && String(c.userPhotoUri).trim() !== '')
          );

    if (entryIsPersonalized !== wantPersonalized) return false;
    if (!wantPersonalized) return true;

    const cFrame = c.selectedFrame || 'none';
    const cName = String(c.userNameText || '');
    const cPhoto = String(c.userPhotoUri || '').trim();
    const cTransform = c.transformKey || 'default';
    if (cFrame !== normFrame || cName !== normName || cTransform !== transformKey) {
      return false;
    }
    if (photoCandidates.size === 0) return cPhoto === '';
    return photoCandidates.has(cPhoto);
  });

  if (!match?.localUri) return null;

  try {
    const info = await FileSystem.getInfoAsync(match.localUri);
    if (info.exists && info.size > 0) {
      if (match.mediaUrl || match.image) {
        urlToLocalCache.set(match.mediaUrl || match.image, match.localUri);
      }
      return match.localUri;
    }
  } catch (_) {}
  return null;
}

/**
 * Checks deterministic URL cache on disk before downloading.
 */
export async function getCachedFileForUrl(rawUrl, ext = 'jpg', filePrefixTag = '') {
  const memUri = urlToLocalCache.get(rawUrl);
  if (memUri) {
    try {
      const info = await FileSystem.getInfoAsync(memUri);
      if (info.exists && info.size > 0) return memUri;
    } catch (_) {}
    urlToLocalCache.delete(rawUrl);
  }

  const cleanTag = filePrefixTag ? `${filePrefixTag}_` : '';
  const deterministicUri = `${FileSystem.documentDirectory}${BRAND.filePrefix}c_${cleanTag}${hashString(rawUrl)}.${ext}`;
  try {
    const info = await FileSystem.getInfoAsync(deterministicUri);
    if (info.exists && info.size > 0) {
      urlToLocalCache.set(rawUrl, deterministicUri);
      return deterministicUri;
    }
  } catch (_) {}
  return null;
}

/**
 * Downloads a remote asset reliably to deterministic local storage with URL deduplication
 * and in-flight request coalescing (safe when prefetch and user tap overlap).
 */
export async function downloadMediaToDevice(rawUrl, ext = 'jpg', filePrefixTag = '') {
  if (!rawUrl || typeof rawUrl !== 'string') {
    throw new Error('Missing media URL');
  }

  if (rawUrl.startsWith('file://') || rawUrl.startsWith('content://')) {
    return rawUrl;
  }

  const existing = await getCachedFileForUrl(rawUrl, ext, filePrefixTag);
  if (existing) return existing;

  const inflight = inFlightDownloads.get(rawUrl);
  if (inflight) return inflight;

  const cleanTag = filePrefixTag ? `${filePrefixTag}_` : '';
  const destUri = `${FileSystem.documentDirectory}${BRAND.filePrefix}c_${cleanTag}${hashString(rawUrl)}.${ext}`;
  const proxyUrl = resolveMediaUrl(rawUrl);
  const candidates = proxyUrl && proxyUrl !== rawUrl ? [proxyUrl, rawUrl] : [rawUrl];

  const promise = (async () => {
    let lastErr = null;
    for (const candidate of candidates) {
      try {
        const result = await FileSystem.downloadAsync(candidate, destUri);
        if (result?.status === 200 || result?.status === undefined) {
          const info = await FileSystem.getInfoAsync(result.uri);
          if (info.exists && info.size > 0) {
            urlToLocalCache.set(rawUrl, result.uri);
            return result.uri;
          }
        }
        lastErr = new Error(`Download returned HTTP ${result?.status}`);
        await FileSystem.deleteAsync(destUri, { idempotent: true }).catch(() => {});
      } catch (err) {
        lastErr = err;
        await FileSystem.deleteAsync(destUri, { idempotent: true }).catch(() => {});
      }
    }
    throw lastErr || new Error('Failed to download media file');
  })().finally(() => {
    inFlightDownloads.delete(rawUrl);
  });

  inFlightDownloads.set(rawUrl, promise);
  return promise;
}

/**
 * Coalesced personalized render call.
 * Used by both DownloadShareModal prefetch and Share/Download execution so identical renders only happen once.
 */
export async function requestPersonalizedRender({
  templateId,
  userNameText = '',
  userQuoteText = '',
  userPhotoUri = null,
  selectedFooter = 'none',
  selectedFrame = 'none',
  footers = [],
  canvasConfig = null,
  photoTransform = null,
  nameTransform = null,
  fallbackUrl = '',
  fallbackIsVideo = false,
}) {
  const transformKey = buildTransformKey(photoTransform || {}, nameTransform || {});
  const key = buildRenderCacheKey({
    templateId,
    selectedFrame,
    userNameText,
    userPhotoUri: userPhotoUri || '',
    transformKey,
  });

  if (renderResultCache.has(key)) {
    return renderResultCache.get(key);
  }
  if (inFlightRenders.has(key)) {
    return inFlightRenders.get(key);
  }

  const promise = (async () => {
    let downloadUrl = fallbackUrl;
    let isVideo = Boolean(fallbackIsVideo);
    let photoMissing = false;

    const res = await API.post(
      `/creations/${templateId}/download`,
      {
        userNameText,
        userQuoteText,
        userPhotoUri,
        removeUserPhoto: !userPhotoUri,
        selectedFooter,
        withPersonalization: true,
        ...(photoTransform ? { photoTransform } : {}),
        ...(nameTransform ? { nameTransform } : {}),
        customizationState: {
          withPersonalization: true,
          userNameText,
          userQuoteText,
          userPhotoUri,
          selectedFrame,
          footers,
          canvasConfig,
          selectedFooter,
          ...(photoTransform ? { photoTransform } : {}),
          ...(nameTransform ? { nameTransform } : {}),
        },
      },
      { timeout: 120000 }
    );

    if (res.data?.data?.downloadUrl) {
      downloadUrl = res.data.data.downloadUrl;
      if (typeof res.data.data.isVideo === 'boolean') isVideo = res.data.data.isVideo;
      if (res.data.data.photoMissing) photoMissing = true;
    }

    const result = { downloadUrl, isVideo, photoMissing };
    if (!photoMissing && downloadUrl) {
      renderResultCache.set(key, result);
    }
    return result;
  })().finally(() => {
    inFlightRenders.delete(key);
  });

  inFlightRenders.set(key, promise);
  return promise;
}

/**
 * Speculatively prepares BOTH Personalized and Clean share files in the background
 * the moment DownloadShareModal opens, so tapping Share opens the native sheet almost instantly.
 */
export function prefetchDownloadShareOptions({
  template,
  userNameText = '',
  userPhotoUri = null,
  selectedFooter = null,
  photoTransform = null,
  nameTransform = null,
}) {
  if (!template) return;
  const templateId = template._id || template.id;
  const rawMainMedia =
    template.rawTemplate?.mainMedia ||
    template.mainMedia ||
    template.mediaUrl ||
    template.contentUrl ||
    template.previewAsset;
  if (!rawMainMedia) return;

  const isBaseVideo =
    template.mediaType === 'video' ||
    template.type === 'video' ||
    isVideoMediaUrl(rawMainMedia);
  const footers = template.footers || template.rawTemplate?.footers || [];
  const isNoneFooter =
    !selectedFooter ||
    selectedFooter === 'none' ||
    selectedFooter === false ||
    selectedFooter?.isNone === true;
  const selectedFrame = isNoneFooter
    ? 'none'
    : String(selectedFooter.id || selectedFooter._id || selectedFooter.name || 'default');
  const footerPayload = isNoneFooter ? 'none' : selectedFooter;
  const transformKey = buildTransformKey(photoTransform || {}, nameTransform || {});

  // 1. Warm up native sharing capability check
  isNativeSharingAvailable().catch(() => {});

  // 2. Warm up clean file download in background if not cached yet
  findCachedLocalCreation({
    templateId,
    withPersonalization: false,
  }).then((cachedClean) => {
    if (!cachedClean && /^https?:\/\//i.test(rawMainMedia)) {
      downloadMediaToDevice(rawMainMedia, isBaseVideo ? 'mp4' : 'jpg', 'clean').catch(() => {});
    }
  });

  // 3. Warm up personalized render + file download in background if not cached yet
  if (!templateId || String(templateId).startsWith('durga_')) return;
  const hasPersonalization = Boolean(userNameText) || Boolean(userPhotoUri) || !isNoneFooter;
  if (!hasPersonalization) return;

  const cachedRemote = getCachedUploadedPhoto(userPhotoUri, 'user-creations');
  findCachedLocalCreation({
    templateId,
    withPersonalization: true,
    userNameText,
    selectedFrame,
    userPhotoUri: cachedRemote || userPhotoUri || '',
    alternatePhotoUri: userPhotoUri || '',
    transformKey,
  }).then(async (cachedPers) => {
    if (cachedPers) return;
    try {
      const remotePhoto = userPhotoUri
        ? await resolveRemoteUserPhoto(userPhotoUri, null, 'user-creations')
        : null;
      const rendered = await requestPersonalizedRender({
        templateId,
        userNameText,
        userPhotoUri: remotePhoto,
        selectedFooter: footerPayload,
        selectedFrame,
        footers,
        canvasConfig: template.canvasConfig || null,
        photoTransform,
        nameTransform,
        fallbackUrl: rawMainMedia,
        fallbackIsVideo: isBaseVideo,
      });
      if (rendered?.downloadUrl && /^https?:\/\//i.test(rendered.downloadUrl)) {
        downloadMediaToDevice(
          rendered.downloadUrl,
          rendered.isVideo ? 'mp4' : 'jpg',
          'p'
        ).catch(() => {});
      }
    } catch (_) {}
  });
}

export async function saveLocalMediaToGallery(localUri) {
  if (!localUri) return false;
  try {
    const { status } = await MediaLibrary.requestPermissionsAsync(true);
    if (status === 'granted') {
      await MediaLibrary.createAssetAsync(localUri);
      return true;
    }
  } catch (err) {
    console.warn('[TemplateDownload] MediaLibrary notice:', err?.message);
  }
  return false;
}
