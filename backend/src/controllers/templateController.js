const asyncHandler = require('../utils/asyncHandler');
const Template = require('../models/Template');
const Category = require('../models/Category');
const Analytics = require('../models/Analytics');
const { getDefaultFootersForCategory, DEFAULT_CANVAS_LAYERS } = require('../constants/standardFooters');
const { buildDateQuery } = require('../utils/dateFilter');
const { getActiveFeedConfig, applyCustomFeedOrder } = require('../utils/customFeed');

const annotateTemplateWithUserAccess = (templateDoc, user) => {
  if (!templateDoc) return templateDoc;
  const obj = templateDoc.toObject ? templateDoc.toObject() : { ...templateDoc };
  if (!user) {
    obj.isUnlocked = obj.accessType === 'free';
    return obj;
  }
  const isVip = Boolean(
    user.isPremium &&
    user.subscriptionStatus === 'active' &&
    (!user.subscriptionExpiresAt || new Date(user.subscriptionExpiresAt) > new Date())
  );
  obj.isUnlocked = obj.accessType === 'free' || isVip;
  return obj;
};

// @desc    Get all templates with filtering, search, pagination
// @route   GET /api/templates
// @access  Public
const getTemplates = asyncHandler(async (req, res) => {
  const page = parseInt(req.query.page, 10) || 1;
  const limit = parseInt(req.query.limit, 10) || 100;
  const skip = (page - 1) * limit;

  const { search, categoryId, type, accessType, filter, sort, active, includeInactive } = req.query;

  const query = {
    ...buildDateQuery(req.query, 'createdAt'),
  };

  if (active === 'true' || active === 'published') {
    query.active = true;
  } else if (active === 'false' || active === 'unpublished') {
    query.active = false;
  } else if (includeInactive === 'true' || active === 'all') {
    // Do not set active filter to include both published and unpublished
  } else {
    // Default public behavior: only active/published
    query.active = { $ne: false };
  }

  if (categoryId) {
    query.categoryId = categoryId;
  }

  if (type) {
    query.type = type;
  }

  if (accessType) {
    query.accessType = accessType;
  }

  if (req.query.nonAi === 'true' || req.query.excludeAi === 'true') {
    const aiCats = await Category.find({
      $or: [
        { slug: { $in: ['dance-video', 'retro-80s', 'ai-video', 'ai-trends', 'ai'] } },
        { name: { $regex: /(retro 80|dance video|\bai\b)/i } },
      ],
    }).select('_id');
    const aiCatIds = aiCats.map((c) => c._id);
    if (aiCatIds.length > 0) {
      if (query.categoryId) {
        query.$and = (query.$and || []).concat([
          { categoryId: query.categoryId },
          { categoryId: { $nin: aiCatIds } },
        ]);
        delete query.categoryId;
      } else {
        query.categoryId = { $nin: aiCatIds };
      }
    }
    query.isAi = { $ne: true };
    query.name = { ...(query.name || {}), $not: /(retro 80|dance video|\bai\b)/i };
  }

  if (search) {
    query.$or = [
      { name: { $regex: search, $options: 'i' } },
      { description: { $regex: search, $options: 'i' } },
      { tags: { $in: [new RegExp(search, 'i')] } },
    ];
  }

  let sortOption = { isPinned: -1, order: 1, sortOrder: 1, createdAt: -1 };
  if (sort === 'trending' || filter === 'trending') {
    sortOption = { isPinned: -1, order: 1, sortOrder: 1, trendingScore: -1, views: -1 };
  } else if (sort === 'popular') {
    sortOption = { uses: -1, views: -1, createdAt: -1 };
  } else if (sort === 'views') {
    sortOption = { views: -1, createdAt: -1 };
  } else if (sort === 'newest') {
    sortOption = { createdAt: -1 };
  } else if (sort === 'oldest') {
    sortOption = { createdAt: 1 };
  } else if (sort === 'name_asc') {
    sortOption = { name: 1 };
  } else if (sort === 'name_desc') {
    sortOption = { name: -1 };
  } else if (sort === 'order' || sort === 'sortOrder') {
    sortOption = { isPinned: -1, order: 1, sortOrder: 1, createdAt: -1 };
  }

  const total = await Template.countDocuments(query);
  const activeFeed =
    active !== 'false' &&
    active !== 'unpublished' &&
    !search &&
    req.query.ignoreCustomFeed !== 'true' &&
    sort !== 'newest' &&
    sort !== 'oldest'
      ? await getActiveFeedConfig('templates')
      : null;

  let templates;
  if (activeFeed) {
    const allMatched = await Template.find(query)
      .populate('categoryId', 'name nameTranslations slug icon')
      .sort(sortOption);
    templates = applyCustomFeedOrder(allMatched, activeFeed).slice(skip, skip + limit);
  } else {
    templates = await Template.find(query)
      .populate('categoryId', 'name nameTranslations slug icon')
      .sort(sortOption)
      .skip(skip)
      .limit(limit);
  }

  const annotatedTemplates = templates.map((t) => annotateTemplateWithUserAccess(t, req.user));

  res.status(200).json({
    success: true,
    data: annotatedTemplates,
    pagination: {
      total,
      page,
      pages: Math.ceil(total / limit),
      limit,
    },
  });
});

// @desc    Get trending templates
// @route   GET /api/templates/trending
// @access  Public
const getTrendingTemplates = asyncHandler(async (req, res) => {
  const limit = parseInt(req.query.limit, 10) || 10;
  const activeFeed = await getActiveFeedConfig('templates');
  let templates = await Template.find({ active: { $ne: false } })
    .populate('categoryId', 'name nameTranslations slug icon')
    .sort({ isPinned: -1, order: 1, sortOrder: 1, trendingScore: -1, uses: -1, views: -1 })
    .limit(activeFeed ? Math.max(limit + activeFeed.topCount, 50) : limit);
  if (activeFeed) {
    templates = applyCustomFeedOrder(templates, activeFeed).slice(0, limit);
  }

  const annotatedTrending = templates.map((t) => annotateTemplateWithUserAccess(t, req.user));

  res.status(200).json({
    success: true,
    data: annotatedTrending,
  });
});

// @desc    Get curated home feed sections (trending, goodMorning, motivation, festival)
// @route   GET /api/templates/home-feed
// @access  Public
const getHomeFeed = asyncHandler(async (req, res) => {
  const allCategories = await Category.find({ active: { $ne: false } });

  const findCat = (keywords) => {
    return allCategories.find((c) =>
      keywords.some(
        (k) =>
          (c.slug && c.slug.toLowerCase().includes(k)) ||
          (c.name && c.name.toLowerCase().includes(k))
      )
    );
  };

  const gmCat = findCat(['good-morning', 'morning', 'greeting']);
  const motCat = findCat(['motivation', 'quote', 'inspiration', 'thought']);
  const festCat = findCat(['festival', 'celebration', 'diwali', 'jayanti', 'event']);

  const [trendingRaw, goodMorning, motivation, festival, allRecent, activeFeed] = await Promise.all([
    Template.find({ active: { $ne: false } })
      .populate('categoryId', 'name nameTranslations slug icon')
      .sort({ isPinned: -1, order: 1, sortOrder: 1, trendingScore: -1, uses: -1, views: -1 })
      .limit(50),
    gmCat
      ? Template.find({ active: { $ne: false }, categoryId: gmCat._id })
          .populate('categoryId', 'name nameTranslations slug icon')
          .sort({ isPinned: -1, order: 1, sortOrder: 1, trendingScore: -1 })
          .limit(6)
      : [],
    motCat
      ? Template.find({ active: { $ne: false }, categoryId: motCat._id })
          .populate('categoryId', 'name nameTranslations slug icon')
          .sort({ isPinned: -1, order: 1, sortOrder: 1, trendingScore: -1 })
          .limit(6)
      : [],
    festCat
      ? Template.find({ active: { $ne: false }, categoryId: festCat._id })
          .populate('categoryId', 'name nameTranslations slug icon')
          .sort({ isPinned: -1, order: 1, sortOrder: 1, trendingScore: -1 })
          .limit(6)
      : [],
    Template.find({ active: { $ne: false } })
      .populate('categoryId', 'name nameTranslations slug icon')
      .sort({ isPinned: -1, order: 1, sortOrder: 1, createdAt: -1 })
      .limit(12),
    getActiveFeedConfig('templates'),
  ]);
  const trending = activeFeed
    ? applyCustomFeedOrder(trendingRaw, activeFeed).slice(0, Math.max(8, activeFeed.topCount))
    : trendingRaw.slice(0, 8);

  // Fallback to recent templates if specific category sections are empty
  const finalGoodMorning = goodMorning.length > 0 ? goodMorning : allRecent.slice(0, 6);
  const finalMotivation = motivation.length > 0 ? motivation : allRecent.slice(3, 9);
  const finalFestival = festival.length > 0 ? festival : allRecent.slice(6, 12);

  res.status(200).json({
    success: true,
    data: {
      trending,
      goodMorning: finalGoodMorning,
      motivation: finalMotivation,
      festival: finalFestival,
    },
  });
});

// @desc    Get template by ID
// @route   GET /api/templates/:id
// @access  Public
const getTemplateById = asyncHandler(async (req, res) => {
  const template = await Template.findById(req.params.id)
    .populate('categoryId', 'name nameTranslations slug icon');

  if (!template) {
    return res.status(404).json({ success: false, message: 'Template not found' });
  }

  // Increment view count
  template.views += 1;
  template.trendingScore = template.views * 0.2 + template.uses * 0.4 + template.favoritesCount * 0.2 + template.purchasesCount * 0.2;
  await template.save();

  res.status(200).json({
    success: true,
    data: annotateTemplateWithUserAccess(template, req.user),
  });
});

// @desc    Create template (Admin)
// @route   POST /api/templates
// @access  Private (Admin)
const createTemplate = asyncHandler(async (req, res) => {
  const templateData = req.body;

  if (!templateData.thumbnail) {
    templateData.thumbnail = templateData.mainMedia || templateData.previewAsset || '';
  }
  if (!templateData.previewAsset) {
    templateData.previewAsset = templateData.mainMedia || templateData.thumbnail || '';
  }

  if (!templateData.name || !templateData.categoryId || !templateData.mainMedia) {
    return res.status(400).json({ success: false, message: 'Template name, category and main media are required' });
  }

  const categoryExists = await Category.findById(templateData.categoryId);
  if (!categoryExists) {
    return res.status(404).json({ success: false, message: 'Invalid categoryId' });
  }

  const orderVal = templateData.order !== undefined ? Number(templateData.order) : (templateData.sortOrder !== undefined ? Number(templateData.sortOrder) : 0);
  templateData.order = orderVal;
  templateData.sortOrder = orderVal;

  if (!templateData.footers || !Array.isArray(templateData.footers) || templateData.footers.length === 0) {
    templateData.footers = getDefaultFootersForCategory(categoryExists, templateData.name);
  }
  if (!templateData.canvasConfig) {
    templateData.canvasConfig = {
      aspectRatio: 0.5625,
      backgroundColor: '#07140B',
      backgroundImage: templateData.mainMedia || templateData.previewAsset || '',
      layers: DEFAULT_CANVAS_LAYERS,
    };
  } else if (!templateData.canvasConfig.layers || templateData.canvasConfig.layers.length === 0) {
    templateData.canvasConfig.layers = DEFAULT_CANVAS_LAYERS;
  }

  const template = await Template.create(templateData);

  res.status(201).json({
    success: true,
    data: template,
  });
});

// @desc    Update template (Admin)
// @route   PUT /api/templates/:id
// @access  Private (Admin)
const updateTemplate = asyncHandler(async (req, res) => {
  let template = await Template.findById(req.params.id);

  if (!template) {
    return res.status(404).json({ success: false, message: 'Template not found' });
  }

  const updateData = { ...req.body };
  if (updateData.order !== undefined || updateData.sortOrder !== undefined) {
    const orderVal = updateData.order !== undefined ? Number(updateData.order) : Number(updateData.sortOrder);
    updateData.order = orderVal;
    updateData.sortOrder = orderVal;
  }

  template = await Template.findByIdAndUpdate(req.params.id, updateData, {
    new: true,
    runValidators: true,
  });

  res.status(200).json({
    success: true,
    data: template,
  });
});

// @desc    Delete template (Admin)
// @route   DELETE /api/templates/:id
// @access  Private (Admin)
const deleteTemplate = asyncHandler(async (req, res) => {
  const template = await Template.findById(req.params.id);

  if (!template) {
    return res.status(404).json({ success: false, message: 'Template not found' });
  }

  await template.deleteOne();

  res.status(200).json({
    success: true,
    message: 'Template deleted successfully',
  });
});

// @desc    Toggle template favorite
// @route   POST /api/templates/:id/favorite
// @access  Private (User)
const toggleFavorite = asyncHandler(async (req, res) => {
  const template = await Template.findById(req.params.id);
  if (!template) {
    return res.status(404).json({ success: false, message: 'Template not found' });
  }

  const user = req.user;
  const targetIdStr = template._id.toString();

  const favIndex = user.favorites.findIndex((f) => {
    if (!f) return false;
    const fId = typeof f === 'object' && f._id ? f._id.toString() : f.toString();
    return fId === targetIdStr;
  });

  let isFavorited = false;
  if (favIndex >= 0) {
    user.favorites.splice(favIndex, 1);
    template.favoritesCount = Math.max(0, template.favoritesCount - 1);
  } else {
    user.favorites.push(template._id);
    template.favoritesCount += 1;
    isFavorited = true;
  }

  template.trendingScore = template.views * 0.2 + template.uses * 0.4 + template.favoritesCount * 0.2 + template.purchasesCount * 0.2;
  await user.save();
  await template.save();

  res.status(200).json({
    success: true,
    data: {
      isFavorited,
      favoritesCount: template.favoritesCount,
    },
  });
});

// @desc    Record template view
// @route   POST /api/templates/:id/view
// @access  Public
const recordTemplateView = asyncHandler(async (req, res) => {
  const template = await Template.findById(req.params.id);
  if (!template) {
    return res.status(404).json({ success: false, message: 'Template not found' });
  }

  const nextViews = (template.views || 0) + 1;
  const nextTrending = nextViews * 0.2 + (template.uses || 0) * 0.4 + (template.favoritesCount || 0) * 0.2 + (template.purchasesCount || 0) * 0.2;

  await Template.findByIdAndUpdate(req.params.id, {
    $set: {
      views: nextViews,
      trendingScore: nextTrending,
    },
  });

  try {
    await Analytics.create({
      eventType: 'template_view',
      userId: req.user?._id || null,
      templateId: template._id,
    });
  } catch (e) {}

  res.status(200).json({
    success: true,
    data: {
      views: nextViews,
      uses: template.uses || 0,
    },
  });
});

// @desc    Record template usage (download or share)
// @route   POST /api/templates/:id/use
// @access  Public
const recordTemplateUse = asyncHandler(async (req, res) => {
  const { action = 'download' } = req.body || {};
  const template = await Template.findById(req.params.id);
  if (!template) {
    return res.status(404).json({ success: false, message: 'Template not found' });
  }

  const nextUses = (template.uses || 0) + 1;
  const nextTrending = (template.views || 0) * 0.2 + nextUses * 0.4 + (template.favoritesCount || 0) * 0.2 + (template.purchasesCount || 0) * 0.2;

  await Template.findByIdAndUpdate(req.params.id, {
    $set: {
      uses: nextUses,
      trendingScore: nextTrending,
    },
  });

  try {
    await Analytics.create({
      eventType: action === 'share' ? 'template_share' : 'template_download',
      userId: req.user?._id || null,
      templateId: template._id,
    });
  } catch (e) {}

  res.status(200).json({
    success: true,
    data: {
      uses: nextUses,
      views: template.views || 0,
    },
  });
});

module.exports = {
  getTemplates,
  getTrendingTemplates,
  getHomeFeed,
  getTemplateById,
  createTemplate,
  updateTemplate,
  deleteTemplate,
  toggleFavorite,
  recordTemplateView,
  recordTemplateUse,
};
