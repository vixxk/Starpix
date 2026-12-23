const crypto = require('crypto');
const mongoose = require('mongoose');
const asyncHandler = require('../utils/asyncHandler');
const User = require('../models/User');
const Purchase = require('../models/Purchase');
const Analytics = require('../models/Analytics');
const DeletionLog = require('../models/DeletionLog');
const PricingSetting = require('../models/PricingSetting');
const CreditTransaction = require('../models/CreditTransaction');
const Creation = require('../models/Creation');
const AIGenerationJob = require('../models/AIGenerationJob');
const Template = require('../models/Template');
const AIVideoTemplate = require('../models/AIVideoTemplate');
const Report = require('../models/Report');
const { broadcastBalanceUpdate } = require('../utils/balanceSSE');
const { buildDateQuery, buildDateRangeCondition } = require('../utils/dateFilter');
const { hashOtpCode } = require('../services/fast2smsService');
const { encryptOtp, decryptOtp } = require('../utils/otpCrypto');
const {
  ORPHAN_AI_JOB_BASE_FILTER,
  isObjectIdHex,
  getAiCreationFilter,
  getTemplateCreationFilter,
  buildMediaTypeCondition,
  sanitizePopulatedCreation,
  mapOrphanJobToCreation,
} = require('../utils/creationQuery');

const escapeRegex = (str) => String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// @desc    Get all registered users with metrics and deletion status
// @route   GET /api/admin/users
// @access  Private (Admin)
const getUsers = asyncHandler(async (req, res) => {
  const page = parseInt(req.query.page, 10) || 1;
  const limit = parseInt(req.query.limit, 10) || 10;
  const skip = (page - 1) * limit;

  const { search, isPremium, status } = req.query;

  const safeSearch = search ? escapeRegex(String(search).trim()) : '';

  const userDateQuery = buildDateQuery(req.query, 'createdAt');
  let query = { ...userDateQuery };
  if (safeSearch) {
    query.$or = [
      { name: { $regex: safeSearch, $options: 'i' } },
      { phoneNumber: { $regex: safeSearch, $options: 'i' } },
      { email: { $regex: safeSearch, $options: 'i' } },
    ];
  }

  if (isPremium === 'true') query.isPremium = true;
  if (isPremium === 'false') query.isPremium = false;

  if (status === 'deleted') {
    query.isDeleted = true;
  } else if (status === 'active') {
    query.isDeleted = { $ne: true };
  }

  // Count active/soft-deleted users plus permanent deletions stored only in DeletionLog
  const [activeCount, softDeletedUsersAll, allDeletionLogUserIds] = await Promise.all([
    User.countDocuments({ isDeleted: { $ne: true } }),
    User.find({ isDeleted: true }).select('_id').lean(),
    DeletionLog.find({}).select('userId').lean(),
  ]);
  const softDeletedIdSet = new Set(softDeletedUsersAll.map((u) => String(u._id)));
  const extraPermDeletedCount = allDeletionLogUserIds.filter(
    (l) => !l.userId || !softDeletedIdSet.has(String(l.userId))
  ).length;
  const deletedCount = softDeletedIdSet.size + extraPermDeletedCount;

  // When viewing the Deleted Accounts filter, include permanently deleted accounts from DeletionLog
  if (status === 'deleted') {
    const [softDeletedUsers, logEntries] = await Promise.all([
      User.find(query).sort({ deletedAt: -1, createdAt: -1 }),
      isPremium === 'true'
        ? Promise.resolve([])
        : DeletionLog.find({
            ...buildDateQuery(req.query, 'createdAt'),
            ...(safeSearch
              ? {
                  $or: [
                    { userName: { $regex: safeSearch, $options: 'i' } },
                    { phoneNumber: { $regex: safeSearch, $options: 'i' } },
                    { reason: { $regex: safeSearch, $options: 'i' } },
                    { details: { $regex: safeSearch, $options: 'i' } },
                  ],
                }
              : {}),
          }).sort({ createdAt: -1 }),
    ]);

    const softIds = new Set(softDeletedUsers.map((u) => String(u._id)));
    const mappedSoft = await Promise.all(
      softDeletedUsers.map(async (u) => {
        const userPurchases = await Purchase.find({ userId: u._id, status: 'successful' });
        const totalSpent = userPurchases.reduce((acc, curr) => acc + (curr.amount || 0), 0);
        const userObj = u.toObject();
        userObj.totalPurchases = userPurchases.length;
        userObj.totalSpent = totalSpent;
        userObj.permanentlyDeleted = false;
        return userObj;
      })
    );

    const uniqueLogs = logEntries.filter((l) => !l.userId || !softIds.has(String(l.userId)));
    const logUserIds = uniqueLogs.map((l) => l.userId).filter(Boolean);
    const retainedPurchases = logUserIds.length
      ? await Purchase.find({ userId: { $in: logUserIds }, status: 'successful' }).select('userId amount').lean()
      : [];
    const purchaseStatsByUser = new Map();
    for (const p of retainedPurchases) {
      const key = String(p.userId);
      const cur = purchaseStatsByUser.get(key) || { count: 0, spent: 0 };
      cur.count += 1;
      cur.spent += Number(p.amount) || 0;
      purchaseStatsByUser.set(key, cur);
    }

    const mappedPerm = uniqueLogs.map((log) => {
      const stats = log.userId ? purchaseStatsByUser.get(String(log.userId)) : null;
      return {
        _id: log.userId || log._id,
        deletionLogId: log._id,
        name: log.userName || 'Starpix User',
        phoneNumber: log.phoneNumber,
        countryCode: '',
        profilePhoto: '',
        credits: 0,
        isPremium: false,
        isDeleted: true,
        permanentlyDeleted: true,
        deletedAt: log.createdAt,
        deletionReason: log.reason || 'Deleted',
        deletionDetails: log.details || '',
        deletedVia: log.deletedVia || 'admin_panel',
        createdAt: log.createdAt,
        totalPurchases: stats ? stats.count : 0,
        totalSpent: stats ? stats.spent : 0,
      };
    });

    const combined = [...mappedSoft, ...mappedPerm].sort(
      (a, b) => new Date(b.deletedAt || b.createdAt).getTime() - new Date(a.deletedAt || a.createdAt).getTime()
    );
    const total = combined.length;
    const pagedUsers = combined.slice(skip, skip + limit);

    return res.status(200).json({
      success: true,
      data: pagedUsers,
      summary: {
        totalAll: activeCount + deletedCount,
        active: activeCount,
        deleted: deletedCount,
      },
      pagination: {
        total,
        page,
        pages: Math.ceil(total / limit) || 1,
        limit,
      },
    });
  }

  const total = await User.countDocuments(query);
  const users = await User.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit);

  // Compute aggregated purchase metrics for each user
  const usersWithMetrics = await Promise.all(
    users.map(async (u) => {
      const userPurchases = await Purchase.find({ userId: u._id, status: 'successful' });
      const totalSpent = userPurchases.reduce((acc, curr) => acc + (curr.amount || 0), 0);
      const userObj = u.toObject();
      userObj.totalPurchases = userPurchases.length;
      userObj.totalSpent = totalSpent;
      return userObj;
    })
  );

  res.status(200).json({
    success: true,
    data: usersWithMetrics,
    summary: {
      totalAll: activeCount + deletedCount,
      active: activeCount,
      deleted: deletedCount,
    },
    pagination: {
      total,
      page,
      pages: Math.ceil(total / limit) || 1,
      limit,
    },
  });
});

// @desc    Toggle or grant user VIP / Premium membership
// @route   PUT /api/admin/users/:id/toggle-vip
// @access  Private (Admin)
const toggleUserVip = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user) {
    return res.status(404).json({ success: false, message: 'User not found' });
  }

  const { action, planId, durationDays, expiresAt, subscriptionStatus } = req.body || {};

  // If explicitly revoking or toggling an already premium user without a new grant plan
  const shouldRevoke = action === 'revoke' || (!action && user.isPremium && !planId);

  if (shouldRevoke) {
    user.isPremium = false;
    user.subscriptionStatus = subscriptionStatus === 'cancelled' || subscriptionStatus === 'expired' ? subscriptionStatus : 'none';
    user.subscriptionPlan = '';
    user.subscriptionExpiresAt = null;
    user.subscriptionDurationDays = 0;
    user.vipGrantedBy = 'none';
    await user.save();

    return res.status(200).json({
      success: true,
      message: `VIP Membership revoked for ${user.name || user.phoneNumber}`,
      data: user,
    });
  }

  // Granting or updating VIP plan
  user.isPremium = true;
  user.subscriptionStatus = 'active';
  user.vipGrantedBy = 'admin';

  let selectedPlanId = planId || '30days';
  let days = durationDays !== undefined && durationDays !== '' ? Number(durationDays) : NaN;

  if (isNaN(days)) {
    if (selectedPlanId === '7days') days = 7;
    else if (selectedPlanId === '30days') days = 30;
    else if (selectedPlanId === '1year') days = 365;
    else if (selectedPlanId === 'lifetime') days = 0;
    else {
      const pricing = await PricingSetting.findOne();
      const p = pricing?.plans?.find((item) => item.id === selectedPlanId);
      days = p ? Number(p.durationDays) || 30 : 30;
    }
  }

  user.subscriptionPlan = selectedPlanId;
  user.subscriptionDurationDays = days;

  if (expiresAt) {
    const parsedExpiry = new Date(expiresAt);
    if (Number.isNaN(parsedExpiry.getTime())) {
      return res.status(400).json({ success: false, message: 'Invalid expiry date provided' });
    }
    user.subscriptionExpiresAt = parsedExpiry;
    const diffMs = parsedExpiry.getTime() - Date.now();
    user.subscriptionDurationDays = Math.max(1, Math.ceil(diffMs / (24 * 60 * 60 * 1000)));
  } else if (days > 0) {
    const exp = new Date();
    exp.setDate(exp.getDate() + days);
    user.subscriptionExpiresAt = exp;
  } else {
    // 0 means permanent / lifetime
    user.subscriptionExpiresAt = null;
  }

  await user.save();

  const planLabel = selectedPlanId === 'lifetime'
    ? 'Lifetime VIP'
    : user.subscriptionDurationDays > 0
    ? `${user.subscriptionDurationDays} Days VIP Pass`
    : 'Active VIP';

  res.status(200).json({
    success: true,
    message: `${planLabel} updated successfully for ${user.name || user.phoneNumber}`,
    data: user,
  });
});

// @desc    Update user AI credits (set exact balance, add, or deduct)
// @route   PUT /api/admin/users/:id/credits
// @access  Private (Admin)
const updateUserCredits = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user) {
    return res.status(404).json({ success: false, message: 'User not found' });
  }

  const { mode = 'set', amount, note = '' } = req.body || {};
  const numericAmount = Number(amount);

  if (!Number.isFinite(numericAmount) || numericAmount < 0) {
    return res.status(400).json({
      success: false,
      message: 'Please provide a valid non-negative credit amount.',
    });
  }

  const roundedAmount = Math.floor(numericAmount);
  const currentCredits =
    user.credits !== undefined && user.credits !== null ? Number(user.credits) : 0;

  let nextCredits = currentCredits;
  if (mode === 'add') {
    nextCredits = currentCredits + roundedAmount;
  } else if (mode === 'deduct') {
    nextCredits = Math.max(0, currentCredits - roundedAmount);
  } else {
    nextCredits = roundedAmount;
  }

  const delta = nextCredits - currentCredits;
  user.credits = nextCredits;
  await user.save();

  const cleanNote = String(note || '').trim();
  if (delta !== 0) {
    await CreditTransaction.create({
      userId: user._id,
      type: delta > 0 ? 'credit' : 'debit',
      amount: Math.abs(delta),
      balanceAfter: nextCredits,
      reason: 'admin_adjustment',
      title: delta > 0 ? `Admin Added ${Math.abs(delta)} Credits` : `Admin Deducted ${Math.abs(delta)} Credits`,
      description:
        cleanNote ||
        `Balance adjusted from ${currentCredits} to ${nextCredits} credits via Admin Control Room.`,
      metadata: {
        transactionId: `adm_cred_${Date.now()}`,
      },
    });
  }

  try {
    broadcastBalanceUpdate(user._id, { credits: nextCredits, reason: 'admin_adjustment' });
  } catch (sseErr) {
    console.warn('[AdminUsers] SSE broadcast warning:', sseErr.message);
  }

  res.status(200).json({
    success: true,
    message: `AI credits updated to ${nextCredits} for ${user.name || user.phoneNumber}`,
    data: {
      user,
      previousCredits: currentCredits,
      credits: nextCredits,
      delta,
    },
  });
});

// @desc    Restore deleted user account
// @route   PUT /api/admin/users/:id/restore
// @access  Private (Admin)
const restoreUser = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user) {
    return res.status(404).json({ success: false, message: 'User not found' });
  }

  user.isDeleted = false;
  user.deletedAt = null;
  user.deletionReason = '';
  await user.save();

  res.status(200).json({
    success: true,
    message: 'User account restored successfully',
    data: user,
  });
});

// @desc    Get single user details with full history & metrics
// @route   GET /api/admin/users/:id
// @access  Private (Admin)
const getUserDetails = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id)
    .select('+otpOverrideEncrypted')
    .populate('favorites', 'name thumbnail accessType type price');
  if (!user) {
    return res.status(404).json({ success: false, message: 'User not found' });
  }

  const [
    purchases,
    creditTransactions,
    creationsRaw,
    orphanJobsRaw,
    reports,
    analyticsEvents,
    deletionLogs,
    totalCreationsCount,
    totalAiCreationsCount,
  ] = await Promise.all([
    Purchase.find({ userId: user._id })
      .populate('userId', 'name phoneNumber countryCode email isPremium')
      .populate('templateId', 'name thumbnail price accessType previewAsset mainMedia')
      .sort({ createdAt: -1 }),
    CreditTransaction.find({ userId: user._id }).sort({ createdAt: -1 }).limit(50),
    Creation.aggregate([
      { $match: { userId: user._id } },
      { $addFields: { __effectiveDate: { $ifNull: ['$downloadedAt', '$createdAt'] } } },
      { $sort: { __effectiveDate: -1, createdAt: -1, _id: -1 } },
      { $limit: 30 },
      { $project: { _id: 1 } },
    ]).then(async (ids) => {
      if (!ids.length) return [];
      const rawIds = ids.map((item) => item._id);
      const docs = await Creation.find({ _id: { $in: rawIds } })
        .populate('userId', 'name phoneNumber countryCode email profilePhoto isDeleted')
        .populate('templateId', 'name thumbnail previewAsset mainMedia type accessType')
        .populate('aiTemplateId', 'title thumbnailUrl videoUrl mediaType')
        .lean();
      const docMap = new Map(docs.map((d) => [String(d._id), d]));
      return rawIds.map((id) => docMap.get(String(id))).filter(Boolean);
    }),
    AIGenerationJob.find({ ...ORPHAN_AI_JOB_BASE_FILTER, userId: user._id })
      .populate('userId', 'name phoneNumber countryCode email profilePhoto isDeleted')
      .populate('templateId', 'title thumbnailUrl videoUrl mediaType')
      .sort({ completedAt: -1, createdAt: -1 })
      .lean(),
    Report.find({ userId: user._id }).sort({ createdAt: -1 }).limit(20),
    Analytics.find({ userId: user._id })
      .populate('templateId', 'name')
      .sort({ createdAt: -1 })
      .limit(20),
    DeletionLog.find({ phoneNumber: user.phoneNumber }).select('-ipAddress').sort({ createdAt: -1 }).limit(10),
    Creation.countDocuments({ userId: user._id }),
    Creation.countDocuments({
      userId: user._id,
      ...getAiCreationFilter(),
    }),
  ]);

  let uniqueOrphanJobs = orphanJobsRaw;
  if (orphanJobsRaw.length > 0) {
    const orphanUrls = [...new Set(orphanJobsRaw.map((j) => j.resultUrl).filter(Boolean))];
    const existingForUrls = await Creation.find({
      userId: user._id,
      imageUrl: { $in: orphanUrls },
    })
      .select('imageUrl')
      .lean();
    const existingUrlSet = new Set(existingForUrls.map((d) => d.imageUrl));
    uniqueOrphanJobs = orphanJobsRaw.filter((j) => !existingUrlSet.has(j.resultUrl));
  }

  const creations = [
    ...creationsRaw.map(sanitizePopulatedCreation),
    ...uniqueOrphanJobs.map(mapOrphanJobToCreation),
  ]
    .sort(
      (a, b) =>
        new Date(b.downloadedAt || b.createdAt || 0).getTime() -
        new Date(a.downloadedAt || a.createdAt || 0).getTime()
    )
    .slice(0, 30);

  const orphanCount = uniqueOrphanJobs.length;
  const effectiveTotalCreations = totalCreationsCount + orphanCount;
  const effectiveTotalAiCreations = totalAiCreationsCount + orphanCount;

  const successfulPurchases = purchases.filter((p) => p.status === 'successful');
  const pendingPurchases = purchases.filter((p) => p.status === 'pending');
  const failedPurchases = purchases.filter((p) => p.status === 'failed');
  const totalSpent = successfulPurchases.reduce((acc, curr) => acc + (curr.amount || 0), 0);
  const vipPurchasesCount = successfulPurchases.filter(
    (p) => p.purchaseType === 'vip_subscription' || /^vip_/i.test(p.productId || '')
  ).length;
  const creditPacksCount = successfulPurchases.filter(
    (p) => p.purchaseType === 'ai_credits_pack' || /^credits_/i.test(p.productId || '')
  ).length;

  const totalCreditsBought = creditTransactions
    .filter((t) => t.type === 'credit')
    .reduce((acc, t) => acc + (Number(t.amount) || 0), 0);
  const totalCreditsSpent = creditTransactions
    .filter((t) => t.type === 'debit')
    .reduce((acc, t) => acc + (Number(t.amount) || 0), 0);

  const userObj = user.toObject();
  userObj.otpOverrideCode = userObj.otpOverrideEnabled ? decryptOtp(userObj.otpOverrideEncrypted) : '';
  delete userObj.otpOverrideEncrypted;
  delete userObj.otpOverrideHash;

  res.status(200).json({
    success: true,
    data: {
      user: userObj,
      purchases,
      creditTransactions,
      creations,
      reports,
      analyticsEvents,
      deletionLogs,
      metrics: {
        totalPurchases: successfulPurchases.length,
        pendingPurchases: pendingPurchases.length,
        failedPurchases: failedPurchases.length,
        totalSpent,
        vipPurchasesCount,
        creditPacksCount,
        totalCreations: effectiveTotalCreations,
        totalAiCreations: effectiveTotalAiCreations,
        totalFavorites: (user.favorites || []).length,
        totalReports: reports.length,
        totalCreditsBought,
        totalCreditsSpent,
      },
    },
  });
});

// @desc    Get user subscriptions listing for admin
// @route   GET /api/admin/subscriptions
// @access  Private (Admin)
const getSubscriptions = asyncHandler(async (req, res) => {
  const page = parseInt(req.query.page, 10) || 1;
  const limit = parseInt(req.query.limit, 10) || 10;
  const skip = (page - 1) * limit;
  const { search, status = 'all' } = req.query;

  const subDateCond = buildDateRangeCondition(req.query);
  let query = {
    $or: [
      { isPremium: true },
      { subscriptionStatus: { $in: ['active', 'expired', 'cancelled'] } },
    ],
  };
  if (subDateCond) {
    query.updatedAt = subDateCond;
  }

  if (status === 'active') {
    query.subscriptionStatus = 'active';
  } else if (status === 'expired') {
    query.subscriptionStatus = 'expired';
  } else if (status === 'cancelled') {
    query.subscriptionStatus = 'cancelled';
  }

  if (search) {
    const safeSubSearch = escapeRegex(String(search).trim());
    query.$and = [
      {
        $or: [
          { name: { $regex: safeSubSearch, $options: 'i' } },
          { phoneNumber: { $regex: safeSubSearch, $options: 'i' } },
        ],
      },
    ];
  }

  const total = await User.countDocuments(query);
  const activeQuery = { isPremium: true, subscriptionStatus: 'active' };
  if (subDateCond) activeQuery.updatedAt = subDateCond;
  const activeCount = await User.countDocuments(activeQuery);
  const users = await User.find(query).sort({ updatedAt: -1 }).skip(skip).limit(limit);

  const usersWithSubDetails = await Promise.all(
    users.map(async (u) => {
      const userPurchases = await Purchase.find({ userId: u._id, status: 'successful' }).sort({ createdAt: -1 });
      const totalSpent = userPurchases.reduce((acc, curr) => acc + (curr.amount || 0), 0);
      const vipPurchase = userPurchases.find((p) => p.purchaseType === 'vip_subscription' || p.productId?.startsWith('vip') || p.productId === 'statuspix_vip_unlock' || p.productId === 'starpix_vip_unlock');

      const userObj = u.toObject();
      userObj.totalSpent = totalSpent;
      userObj.totalPurchases = userPurchases.length;
      userObj.subscribedAt = vipPurchase ? vipPurchase.createdAt : u.updatedAt;
      userObj.latestTransaction = userPurchases[0] || null;
      userObj.subscriptionPlan = u.subscriptionPlan || (u.isPremium ? 'active_vip' : '');
      userObj.subscriptionExpiresAt = u.subscriptionExpiresAt;
      userObj.subscriptionDurationDays = u.subscriptionDurationDays;
      userObj.vipGrantedBy = u.vipGrantedBy;
      userObj.profilePhoto = u.profilePhoto;
      return userObj;
    })
  );

  const vipPurchasesQuery = {
    status: 'successful',
    $or: [
      { purchaseType: 'vip_subscription' },
      { productId: { $regex: /vip/i } },
      { productId: { $in: ['statuspix_vip_unlock', 'starpix_vip_unlock'] } },
    ],
  };
  if (subDateCond) {
    vipPurchasesQuery.createdAt = subDateCond;
  }
  const allVipPurchases = await Purchase.find(vipPurchasesQuery);
  const totalSubRevenue = allVipPurchases.reduce((acc, p) => acc + (p.amount || 0), 0);

  res.status(200).json({
    success: true,
    data: usersWithSubDetails,
    summary: {
      totalSubscriptions: total,
      activeSubscriptions: activeCount,
      totalSubRevenue,
    },
    pagination: {
      total,
      page,
      pages: Math.ceil(total / limit) || 1,
      limit,
    },
  });
});

// @desc    Get account deletion audit logs
// @route   GET /api/admin/deletion-logs
// @access  Private (Admin)
const getDeletionLogs = asyncHandler(async (req, res) => {
  const page = parseInt(req.query.page, 10) || 1;
  const limit = parseInt(req.query.limit, 10) || 10;
  const skip = (page - 1) * limit;
  const { search } = req.query;

  let query = {
    ...buildDateQuery(req.query, 'createdAt'),
  };
  if (search) {
    const safeDelSearch = escapeRegex(String(search).trim());
    query.$or = [
      { userName: { $regex: safeDelSearch, $options: 'i' } },
      { phoneNumber: { $regex: safeDelSearch, $options: 'i' } },
      { reason: { $regex: safeDelSearch, $options: 'i' } },
    ];
  }

  const total = await DeletionLog.countDocuments(query);
  const logs = await DeletionLog.find(query)
    .select('-ipAddress')
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(limit);

  res.status(200).json({
    success: true,
    data: logs,
    pagination: {
      total,
      page,
      pages: Math.ceil(total / limit) || 1,
      limit,
    },
  });
});

// @desc    Get all user generated AI & template creations for Admin Panel (includes orphan completed AI jobs)
// @route   GET /api/admin/creations
// @access  Private (Admin)
const getAdminCreations = asyncHandler(async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 10));
  const skip = (page - 1) * limit;
  const { search, mediaType, type, userId } = req.query;

  const isAiOnly = type === 'ai';
  const isTemplateOnly = type === 'non-ai' || type === 'standard' || type === 'template';
  const includeOrphanAiJobs = !isTemplateOnly;

  const conditions = [];
  const jobConditions = [ORPHAN_AI_JOB_BASE_FILTER];

  if (userId && String(userId).trim() !== '') {
    if (!isObjectIdHex(String(userId).trim())) {
      return res.status(400).json({ success: false, message: 'Invalid userId filter' });
    }
    const targetUserOid = new mongoose.Types.ObjectId(String(userId).trim());
    conditions.push({ userId: targetUserOid });
    jobConditions.push({ userId: targetUserOid });
  }

  const creationDateCond = buildDateRangeCondition(req.query);
  if (creationDateCond) {
    conditions.push({
      $or: [
        { downloadedAt: creationDateCond },
        { downloadedAt: null, createdAt: creationDateCond },
      ],
    });
    jobConditions.push({
      $or: [
        { completedAt: creationDateCond },
        { completedAt: null, createdAt: creationDateCond },
      ],
    });
  }

  if (isAiOnly) {
    conditions.push(getAiCreationFilter());
  } else if (isTemplateOnly) {
    conditions.push(getTemplateCreationFilter());
  }

  const mediaCond = buildMediaTypeCondition(mediaType, 'imageUrl');
  if (mediaCond) {
    conditions.push(mediaCond);
  }
  const jobMediaCond = buildMediaTypeCondition(mediaType, 'resultUrl');
  if (jobMediaCond) {
    jobConditions.push(jobMediaCond);
  }

  const trimmedSearch = typeof search === 'string' ? search.trim() : '';
  if (trimmedSearch !== '') {
    const safeTerm = escapeRegex(trimmedSearch);
    const digitsOnly = trimmedSearch.replace(/\D/g, '');
    const userSearchOr = [
      { name: { $regex: safeTerm, $options: 'i' } },
      { phoneNumber: { $regex: safeTerm, $options: 'i' } },
      { email: { $regex: safeTerm, $options: 'i' } },
    ];
    if (digitsOnly.length >= 4 && digitsOnly !== trimmedSearch) {
      userSearchOr.push({ phoneNumber: { $regex: escapeRegex(digitsOnly), $options: 'i' } });
    }

    const [matchedUsers, matchedTemplates, matchedAiTemplates] = await Promise.all([
      User.find({ $or: userSearchOr }).select('_id').lean(),
      Template.find({ name: { $regex: safeTerm, $options: 'i' } }).select('_id').lean(),
      AIVideoTemplate.find({ title: { $regex: safeTerm, $options: 'i' } }).select('_id').lean(),
    ]);

    const userIds = matchedUsers.map((u) => u._id);
    const templateIds = matchedTemplates.map((t) => t._id);
    const aiTemplateIds = matchedAiTemplates.map((t) => t._id);

    const creationSearchOr = [
      { templateTitle: { $regex: safeTerm, $options: 'i' } },
      { format: { $regex: safeTerm, $options: 'i' } },
      { editedText: { $regex: safeTerm, $options: 'i' } },
      { imageUrl: { $regex: safeTerm, $options: 'i' } },
      { s3Key: { $regex: safeTerm, $options: 'i' } },
    ];
    const jobSearchOr = [
      { templateTitle: { $regex: safeTerm, $options: 'i' } },
      { resultUrl: { $regex: safeTerm, $options: 'i' } },
      { s3Key: { $regex: safeTerm, $options: 'i' } },
    ];

    if (isObjectIdHex(trimmedSearch)) {
      const searchOid = new mongoose.Types.ObjectId(trimmedSearch);
      creationSearchOr.push(
        { _id: searchOid },
        { userId: searchOid },
        { templateId: searchOid },
        { aiTemplateId: searchOid }
      );
      jobSearchOr.push({ _id: searchOid }, { userId: searchOid }, { templateId: searchOid });
    }
    if (userIds.length > 0) {
      creationSearchOr.push({ userId: { $in: userIds } });
      jobSearchOr.push({ userId: { $in: userIds } });
    }
    if (templateIds.length > 0) {
      creationSearchOr.push({ templateId: { $in: templateIds } });
    }
    if (aiTemplateIds.length > 0) {
      creationSearchOr.push({ aiTemplateId: { $in: aiTemplateIds } });
      jobSearchOr.push({ templateId: { $in: aiTemplateIds } });
    }

    conditions.push({ $or: creationSearchOr });
    jobConditions.push({ $or: jobSearchOr });
  }

  const query = conditions.length > 0 ? { $and: conditions } : {};
  const orphanJobQuery = jobConditions.length > 1 ? { $and: jobConditions } : jobConditions[0];

  const fetchPagedCreations = async (aggSkip, aggLimit) => {
    if (aggLimit <= 0) return [];
    const pagedIdsAgg = await Creation.aggregate([
      { $match: query },
      {
        $addFields: {
          __effectiveDate: { $ifNull: ['$downloadedAt', '$createdAt'] },
        },
      },
      { $sort: { __effectiveDate: -1, createdAt: -1, _id: -1 } },
      { $skip: aggSkip },
      { $limit: aggLimit },
      { $project: { _id: 1 } },
    ]);
    const ids = pagedIdsAgg.map((d) => d._id);
    if (ids.length === 0) return [];
    const docs = await Creation.find({ _id: { $in: ids } })
      .populate('userId', 'name phoneNumber countryCode email profilePhoto isDeleted')
      .populate('templateId', 'name thumbnail previewAsset mainMedia type price accessType')
      .populate('aiTemplateId', 'title thumbnailUrl videoUrl mediaType')
      .lean();
    const docMap = new Map(docs.map((d) => [String(d._id), d]));
    return ids.map((id) => docMap.get(String(id))).filter(Boolean).map(sanitizePopulatedCreation);
  };

  // Deduplicate orphan completed AI jobs against existing Creation records
  const loadUniqueOrphanJobs = async (jobQuery) => {
    const rawJobs = await AIGenerationJob.find(jobQuery)
      .populate('userId', 'name phoneNumber countryCode email profilePhoto isDeleted')
      .populate('templateId', 'title thumbnailUrl videoUrl mediaType')
      .sort({ completedAt: -1, createdAt: -1 })
      .lean();
    if (rawJobs.length === 0) return [];
    const resultUrls = [...new Set(rawJobs.map((j) => j.resultUrl).filter(Boolean))];
    const existingCreations = await Creation.find({ imageUrl: { $in: resultUrls } })
      .select('userId imageUrl')
      .lean();
    const existingKeySet = new Set(
      existingCreations.map((c) => `${String(c.userId || '')}::${c.imageUrl}`)
    );
    return rawJobs.filter(
      (j) => !existingKeySet.has(`${String(j.userId?._id || j.userId || '')}::${j.resultUrl}`)
    );
  };

  const [
    totalCreations,
    filteredOrphanJobsRaw,
    allCreationsCount,
    allAiCreationsCount,
    allTemplateCreationsCount,
    allOrphanJobsRaw,
    activeAiJobsCount,
    failedAiJobsCount,
  ] = await Promise.all([
    Creation.countDocuments(query),
    includeOrphanAiJobs ? loadUniqueOrphanJobs(orphanJobQuery) : Promise.resolve([]),
    Creation.countDocuments({}),
    Creation.countDocuments(getAiCreationFilter()),
    Creation.countDocuments(getTemplateCreationFilter()),
    AIGenerationJob.find(ORPHAN_AI_JOB_BASE_FILTER).select('userId resultUrl').lean(),
    AIGenerationJob.countDocuments({ status: { $in: ['queued', 'processing'] } }),
    AIGenerationJob.countDocuments({ status: 'failed' }),
  ]);

  let globalOrphanCount = 0;
  if (allOrphanJobsRaw.length > 0) {
    const globalUrls = [...new Set(allOrphanJobsRaw.map((j) => j.resultUrl).filter(Boolean))];
    const existingGlobal = await Creation.find({ imageUrl: { $in: globalUrls } })
      .select('userId imageUrl')
      .lean();
    const globalKeySet = new Set(
      existingGlobal.map((c) => `${String(c.userId || '')}::${c.imageUrl}`)
    );
    globalOrphanCount = allOrphanJobsRaw.filter(
      (j) => !globalKeySet.has(`${String(j.userId || '')}::${j.resultUrl}`)
    ).length;
  }

  let data = [];
  let total = totalCreations + filteredOrphanJobsRaw.length;

  if (filteredOrphanJobsRaw.length === 0) {
    data = await fetchPagedCreations(skip, limit);
  } else {
    const windowSize = skip + limit;
    const [topCreations] = await Promise.all([fetchPagedCreations(0, windowSize)]);
    const orphanMapped = filteredOrphanJobsRaw.slice(0, windowSize).map(mapOrphanJobToCreation);
    data = [...topCreations, ...orphanMapped]
      .sort((a, b) => {
        const ta = new Date(a.downloadedAt || a.createdAt || 0).getTime();
        const tb = new Date(b.downloadedAt || b.createdAt || 0).getTime();
        return tb - ta;
      })
      .slice(skip, skip + limit);
  }

  res.status(200).json({
    success: true,
    data,
    summary: {
      totalAll: allCreationsCount + globalOrphanCount,
      totalAi: allAiCreationsCount + globalOrphanCount,
      totalTemplate: allTemplateCreationsCount,
      filteredTotal: total,
      orphanAiJobs: globalOrphanCount,
      activeAiJobs: activeAiJobsCount,
      failedAiJobs: failedAiJobsCount,
    },
    pagination: {
      total,
      page,
      pages: Math.ceil(total / limit) || 1,
      limit,
    },
  });
});

// @desc    Permanently delete a user from Admin Panel (with audit log & cleanup)
// @route   DELETE /api/admin/users/:id
// @access  Private (Admin)
const deleteUser = asyncHandler(async (req, res) => {
  const mongoose = require('mongoose');
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return res.status(400).json({ success: false, message: 'Invalid user ID' });
  }

  const user = await User.findById(id);
  if (!user) {
    return res.status(404).json({ success: false, message: 'User not found' });
  }

  const reason = (req.body?.reason || req.query?.reason || 'Deleted by Admin').trim() || 'Deleted by Admin';
  const deletePurchases = req.body?.deletePurchases === true || req.query?.deletePurchases === 'true';

  await DeletionLog.create({
    userId: user._id,
    userName: user.name || 'Starpix User',
    phoneNumber: user.phoneNumber || 'unknown',
    reason,
    details: req.admin ? `Admin: ${req.admin.email || req.admin._id}` : 'Deleted via Admin Panel',
    deletedVia: 'admin_panel',
  });

  const OtpCode = require('../models/OtpCode');
  const AIGenerationJob = require('../models/AIGenerationJob');
  const userId = user._id;

  const cleanupTasks = [
    Creation.deleteMany({ userId }),
    CreditTransaction.deleteMany({ userId }),
    Report.deleteMany({ userId }),
    Analytics.deleteMany({ userId }),
    AIGenerationJob.deleteMany({ userId }),
  ];
  if (user.phoneNumber) {
    cleanupTasks.push(OtpCode.deleteMany({ phoneNumber: user.phoneNumber }));
  }
  if (deletePurchases) {
    cleanupTasks.push(Purchase.deleteMany({ userId }));
  }

  const results = await Promise.allSettled(cleanupTasks);
  results.forEach((r) => {
    if (r.status === 'rejected') {
      console.warn('[AdminUsers] Cleanup task warning during deleteUser:', r.reason?.message);
    }
  });

  await User.deleteOne({ _id: userId });

  res.status(200).json({
    success: true,
    message: `User ${user.name || user.phoneNumber} has been deleted permanently.`,
    data: {
      deletedUserId: id,
      purchasesRetained: !deletePurchases,
    },
  });
});

// @desc    Create a user account from Admin Panel (with optional permanent OTP override)
// @route   POST /api/admin/users
// @access  Private (Admin)
const createUserByAdmin = asyncHandler(async (req, res) => {
  const {
    name = '',
    countryCode = '+91',
    phoneNumber = '',
    email = '',
    credits = 0,
    grantVip = false,
    planId = '30days',
    durationDays,
    expiresAt,
    otpOverrideEnabled = false,
    permanentOtp = '',
  } = req.body || {};

  const ccRaw = String(countryCode || '+91').trim();
  const normalizedCc = ccRaw.startsWith('+') ? ccRaw.replace(/[^\d+]/g, '') : `+${ccRaw.replace(/\D/g, '')}`;
  const digits = String(phoneNumber || '').replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) {
    return res.status(400).json({ success: false, message: 'Please enter a valid mobile number (7–15 digits).' });
  }
  const fullPhone = `${normalizedCc}${digits}`.replace(/\s+/g, '');

  const trimmedEmail = String(email || '').trim().toLowerCase();
  if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
    return res.status(400).json({ success: false, message: 'Please enter a valid email address.' });
  }

  const existing = await User.findOne({ phoneNumber: fullPhone });
  if (existing && !existing.isDeleted) {
    return res.status(409).json({
      success: false,
      message: 'An active account already exists with this phone number.',
    });
  }

  const enableOverride = Boolean(otpOverrideEnabled);
  const cleanOtp = String(permanentOtp || '').trim();
  if (enableOverride && !/^\d{6}$/.test(cleanOtp)) {
    return res.status(400).json({
      success: false,
      message: 'Permanent OTP must be exactly 6 digits.',
    });
  }

  const parsedCredits = Math.max(0, Math.floor(Number(credits) || 0));

  let vipFields = {
    isPremium: false,
    subscriptionStatus: 'none',
    subscriptionPlan: '',
    subscriptionExpiresAt: null,
    subscriptionDurationDays: 0,
    vipGrantedBy: 'none',
  };

  if (grantVip) {
    const selectedPlanId = planId || '30days';
    let days = durationDays !== undefined && durationDays !== '' ? Number(durationDays) : NaN;
    if (Number.isNaN(days)) {
      if (selectedPlanId === '7days') days = 7;
      else if (selectedPlanId === '30days') days = 30;
      else if (selectedPlanId === '1year') days = 365;
      else if (selectedPlanId === 'lifetime') days = 0;
      else {
        const pricing = await PricingSetting.findOne();
        const p = pricing?.plans?.find((item) => item.id === selectedPlanId);
        days = p ? Number(p.durationDays) || 30 : 30;
      }
    }

    let expDate = null;
    if (expiresAt) {
      const parsedExpiry = new Date(expiresAt);
      if (Number.isNaN(parsedExpiry.getTime())) {
        return res.status(400).json({ success: false, message: 'Invalid VIP expiry date.' });
      }
      expDate = parsedExpiry;
      days = Math.max(1, Math.ceil((parsedExpiry.getTime() - Date.now()) / (24 * 60 * 60 * 1000)));
    } else if (days > 0) {
      expDate = new Date();
      expDate.setDate(expDate.getDate() + days);
    }

    vipFields = {
      isPremium: true,
      subscriptionStatus: 'active',
      subscriptionPlan: selectedPlanId,
      subscriptionExpiresAt: expDate,
      subscriptionDurationDays: days,
      vipGrantedBy: 'admin',
    };
  }

  if (existing && existing.isDeleted) {
    await User.deleteOne({ _id: existing._id });
  }

  const adminActor = req.admin?.email || String(req.admin?._id || 'admin');
  const createdUser = await User.create({
    phoneNumber: fullPhone,
    countryCode: normalizedCc || '+91',
    name: String(name || '').trim() || 'Starpix User',
    email: trimmedEmail,
    credits: parsedCredits,
    createdByAdmin: true,
    ...vipFields,
    otpOverrideEnabled: enableOverride,
    otpOverrideHash: enableOverride ? hashOtpCode(fullPhone, cleanOtp) : '',
    otpOverrideEncrypted: enableOverride ? encryptOtp(cleanOtp) : '',
    otpOverrideUpdatedAt: enableOverride ? new Date() : null,
    otpOverrideUpdatedBy: enableOverride ? adminActor : '',
  });

  if (parsedCredits > 0) {
    await CreditTransaction.create({
      userId: createdUser._id,
      type: 'credit',
      amount: parsedCredits,
      balanceAfter: parsedCredits,
      reason: 'admin_adjustment',
      title: `Initial ${parsedCredits} Credits (Admin Created Account)`,
      description: `Assigned by ${adminActor} during account creation.`,
      metadata: { transactionId: `adm_new_${Date.now()}` },
    });
  }

  const safeUser = createdUser.toObject();
  safeUser.otpOverrideCode = enableOverride ? cleanOtp : '';
  delete safeUser.otpOverrideEncrypted;
  delete safeUser.otpOverrideHash;

  res.status(201).json({
    success: true,
    message: `Account created for ${safeUser.name} (${safeUser.phoneNumber})${enableOverride ? ' with permanent OTP override' : ''}.`,
    data: safeUser,
  });
});

// @desc    Configure or clear permanent OTP override for a user account
// @route   PUT /api/admin/users/:id/otp-override
// @access  Private (Admin)
const updateUserOtpOverride = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id).select('+otpOverrideHash +otpOverrideEncrypted');
  if (!user) {
    return res.status(404).json({ success: false, message: 'User not found' });
  }

  const enabled = Boolean(req.body?.enabled);
  const cleanOtp = String(req.body?.permanentOtp || '').trim();
  const adminActor = req.admin?.email || String(req.admin?._id || 'admin');

  if (!enabled) {
    user.otpOverrideEnabled = false;
    user.otpOverrideHash = '';
    user.otpOverrideEncrypted = '';
    user.otpOverrideUpdatedAt = new Date();
    user.otpOverrideUpdatedBy = adminActor;
    await user.save();

    const safeUser = user.toObject();
    safeUser.otpOverrideCode = '';
    delete safeUser.otpOverrideEncrypted;
    delete safeUser.otpOverrideHash;
    return res.status(200).json({
      success: true,
      message: `Permanent OTP override disabled for ${user.name || user.phoneNumber}. Normal SMS OTP restored.`,
      data: safeUser,
    });
  }

  if (cleanOtp) {
    if (!/^\d{6}$/.test(cleanOtp)) {
      return res.status(400).json({ success: false, message: 'Permanent OTP must be exactly 6 digits.' });
    }
    user.otpOverrideHash = hashOtpCode(user.phoneNumber, cleanOtp);
    user.otpOverrideEncrypted = encryptOtp(cleanOtp);
  } else if (!user.otpOverrideHash) {
    return res.status(400).json({ success: false, message: 'Please enter a 6-digit permanent OTP code.' });
  }

  user.otpOverrideEnabled = true;
  user.otpOverrideUpdatedAt = new Date();
  user.otpOverrideUpdatedBy = adminActor;
  await user.save();

  // Clear any pending SMS OTP records for this account so only the permanent override applies
  const OtpCode = require('../models/OtpCode');
  await OtpCode.deleteMany({ phoneNumber: user.phoneNumber });

  const safeUser = user.toObject();
  safeUser.otpOverrideCode = decryptOtp(safeUser.otpOverrideEncrypted);
  delete safeUser.otpOverrideEncrypted;
  delete safeUser.otpOverrideHash;

  res.status(200).json({
    success: true,
    message: `Permanent OTP override enabled for ${user.name || user.phoneNumber}. SMS OTPs will no longer be sent.`,
    data: safeUser,
  });
});

module.exports = {
  getUsers,
  createUserByAdmin,
  updateUserOtpOverride,
  toggleUserVip,
  updateUserCredits,
  restoreUser,
  deleteUser,
  getUserDetails,
  getSubscriptions,
  getDeletionLogs,
  getAdminCreations,
};
