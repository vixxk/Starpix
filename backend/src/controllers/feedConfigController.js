const mongoose = require('mongoose');
const asyncHandler = require('../utils/asyncHandler');
const FeedConfig = require('../models/FeedConfig');
const Template = require('../models/Template');
const AIVideoTemplate = require('../models/AIVideoTemplate');

const VALID_KEYS = new Set(['templates', 'ai_video']);

const normalizeConfig = (doc, feedKey) => ({
  feedKey,
  isActive: Boolean(doc?.isActive),
  topCount: Math.max(1, Math.min(50, Number(doc?.topCount) || 5)),
  itemIds: Array.isArray(doc?.itemIds) ? doc.itemIds.map((id) => String(id)) : [],
  updatedBy: doc?.updatedBy || '',
  updatedAt: doc?.updatedAt || null,
});

// @desc    Get custom top-N feed config and selectable catalog items
// @route   GET /api/admin/feed-config/:feedKey
// @access  Private (Admin)
const getAdminFeedConfig = asyncHandler(async (req, res) => {
  const { feedKey } = req.params;
  if (!VALID_KEYS.has(feedKey)) {
    return res.status(400).json({ success: false, message: 'Invalid feedKey. Use "templates" or "ai_video".' });
  }

  const doc = await FeedConfig.findOne({ feedKey }).lean();
  const config = normalizeConfig(doc, feedKey);

  let availableItems = [];
  if (feedKey === 'templates') {
    const rows = await Template.find({ active: { $ne: false } })
      .populate('categoryId', 'name slug')
      .sort({ createdAt: -1 })
      .select('_id name type accessType thumbnail mainMedia categoryId active order')
      .lean();
    availableItems = rows.map((r) => ({
      _id: String(r._id),
      title: r.name,
      mediaType: r.type || 'image',
      accessType: r.accessType || 'free',
      thumbnail: r.thumbnail || '',
      mainMedia: r.mainMedia || '',
      category: r.categoryId?.name || 'Uncategorized',
      isActive: r.active !== false,
    }));
  } else {
    const rows = await AIVideoTemplate.find({ isActive: true })
      .sort({ createdAt: -1 })
      .select('_id title mediaType creditsRequired thumbnailUrl videoUrl category isActive')
      .lean();
    availableItems = rows.map((r) => ({
      _id: String(r._id),
      title: r.title,
      mediaType: r.mediaType || 'video',
      accessType: Number(r.creditsRequired) > 0 ? 'paid' : 'free',
      creditsRequired: Number(r.creditsRequired) || 0,
      thumbnail: r.thumbnailUrl || '',
      mainMedia: r.videoUrl || '',
      category: r.category || 'Trending',
      isActive: r.isActive !== false,
    }));
  }

  // Drop stale deleted/unpublished IDs so admin UI stays clean while reporting them
  const validIdSet = new Set(availableItems.map((i) => i._id));
  const cleanedIds = config.itemIds.filter((id) => validIdSet.has(id));
  const staleRemovedCount = config.itemIds.length - cleanedIds.length;

  res.status(200).json({
    success: true,
    data: {
      config: {
        ...config,
        itemIds: cleanedIds,
      },
      staleRemovedCount,
      availableItems,
    },
  });
});

// @desc    Save/activate/deactivate custom top-N feed config
// @route   PUT /api/admin/feed-config/:feedKey
// @access  Private (Admin)
const updateAdminFeedConfig = asyncHandler(async (req, res) => {
  const { feedKey } = req.params;
  if (!VALID_KEYS.has(feedKey)) {
    return res.status(400).json({ success: false, message: 'Invalid feedKey. Use "templates" or "ai_video".' });
  }

  const rawActive = Boolean(req.body?.isActive);
  const parsedN = Math.floor(Number(req.body?.topCount));
  if (!Number.isFinite(parsedN) || parsedN < 1 || parsedN > 50) {
    return res.status(400).json({ success: false, message: 'Top N count must be a whole number between 1 and 50.' });
  }

  const rawIds = Array.isArray(req.body?.itemIds) ? req.body.itemIds : [];
  const seen = new Set();
  const dedupedIds = [];
  for (const id of rawIds) {
    const s = String(id || '').trim();
    if (!s || seen.has(s)) continue;
    if (!mongoose.Types.ObjectId.isValid(s)) {
      return res.status(400).json({ success: false, message: `Invalid item ID: ${s}` });
    }
    seen.add(s);
    dedupedIds.push(new mongoose.Types.ObjectId(s));
    if (dedupedIds.length >= parsedN) break;
  }

  // Ensure every referenced ID exists in the target collection
  if (dedupedIds.length > 0) {
    const Model = feedKey === 'templates' ? Template : AIVideoTemplate;
    const activeFilter = feedKey === 'templates' ? { active: { $ne: false } } : { isActive: true };
    const existingRows = await Model.find({ _id: { $in: dedupedIds }, ...activeFilter }).select('_id').lean();
    const existingSet = new Set(existingRows.map((r) => String(r._id)));
    const validIds = dedupedIds.filter((oid) => existingSet.has(String(oid)));
    dedupedIds.length = 0;
    dedupedIds.push(...validIds);
  }

  if (rawActive && dedupedIds.length === 0) {
    return res.status(400).json({
      success: false,
      message: 'Please select at least 1 active template before activating the custom feed.',
    });
  }

  const updated = await FeedConfig.findOneAndUpdate(
    { feedKey },
    {
      feedKey,
      isActive: rawActive,
      topCount: parsedN,
      itemIds: dedupedIds,
      updatedBy: req.admin?.email || String(req.admin?._id || 'admin'),
    },
    { upsert: true, new: true, runValidators: true }
  ).lean();

  res.status(200).json({
    success: true,
    message: rawActive
      ? `Custom feed activated — top ${dedupedIds.length} of ${parsedN} slot(s) saved for all users.`
      : 'Custom feed saved (inactive — default ordering is live).',
    data: {
      config: normalizeConfig(updated, feedKey),
    },
  });
});

module.exports = {
  getAdminFeedConfig,
  updateAdminFeedConfig,
};

