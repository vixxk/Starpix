const asyncHandler = require('../utils/asyncHandler');
const User = require('../models/User');
const Purchase = require('../models/Purchase');
const Analytics = require('../models/Analytics');
const DeletionLog = require('../models/DeletionLog');
const PricingSetting = require('../models/PricingSetting');
const CreditTransaction = require('../models/CreditTransaction');
const Creation = require('../models/Creation');
const Report = require('../models/Report');
const { broadcastBalanceUpdate } = require('../utils/balanceSSE');
const { buildDateQuery, buildDateRangeCondition } = require('../utils/dateFilter');

// @desc    Get all registered users with metrics and deletion status
// @route   GET /api/admin/users
// @access  Private (Admin)
const getUsers = asyncHandler(async (req, res) => {
  const page = parseInt(req.query.page, 10) || 1;
  const limit = parseInt(req.query.limit, 10) || 10;
  const skip = (page - 1) * limit;

  const { search, isPremium, status } = req.query;

  let query = {
    ...buildDateQuery(req.query, 'createdAt'),
  };
  if (search) {
    query.$or = [
      { name: { $regex: search, $options: 'i' } },
      { phoneNumber: { $regex: search, $options: 'i' } },
      { email: { $regex: search, $options: 'i' } },
    ];
  }

  if (isPremium === 'true') query.isPremium = true;
  if (isPremium === 'false') query.isPremium = false;

  if (status === 'deleted') {
    query.isDeleted = true;
  } else if (status === 'active') {
    query.isDeleted = { $ne: true };
  }

  const [total, activeCount, deletedCount] = await Promise.all([
    User.countDocuments(query),
    User.countDocuments({ isDeleted: { $ne: true } }),
    User.countDocuments({ isDeleted: true }),
  ]);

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
  const user = await User.findById(req.params.id).populate(
    'favorites',
    'name thumbnail accessType type price'
  );
  if (!user) {
    return res.status(404).json({ success: false, message: 'User not found' });
  }

  const [
    purchases,
    creditTransactions,
    creations,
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
    Creation.find({ userId: user._id })
      .populate('templateId', 'name thumbnail accessType')
      .populate('aiTemplateId', 'title thumbnailUrl')
      .sort({ createdAt: -1 })
      .limit(30),
    Report.find({ userId: user._id }).sort({ createdAt: -1 }).limit(20),
    Analytics.find({ userId: user._id })
      .populate('templateId', 'name')
      .sort({ createdAt: -1 })
      .limit(20),
    DeletionLog.find({ phoneNumber: user.phoneNumber }).sort({ createdAt: -1 }).limit(10),
    Creation.countDocuments({ userId: user._id }),
    Creation.countDocuments({
      userId: user._id,
      $or: [{ isAi: true }, { aiTemplateId: { $ne: null } }],
    }),
  ]);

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

  res.status(200).json({
    success: true,
    data: {
      user,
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
        totalCreations: totalCreationsCount,
        totalAiCreations: totalAiCreationsCount,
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
    query.$and = [
      {
        $or: [
          { name: { $regex: search, $options: 'i' } },
          { phoneNumber: { $regex: search, $options: 'i' } },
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
    query.$or = [
      { userName: { $regex: search, $options: 'i' } },
      { phoneNumber: { $regex: search, $options: 'i' } },
      { reason: { $regex: search, $options: 'i' } },
    ];
  }

  const total = await DeletionLog.countDocuments(query);
  const logs = await DeletionLog.find(query)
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

// @desc    Get all user generated AI content & creations for Admin Panel
// @route   GET /api/admin/creations
// @access  Private (Admin)
const getAdminCreations = asyncHandler(async (req, res) => {
  const page = parseInt(req.query.page, 10) || 1;
  const limit = parseInt(req.query.limit, 10) || 10;
  const skip = (page - 1) * limit;
  const { search, mediaType, type } = req.query;

  const conditions = [];
  const creationDateCond = buildDateRangeCondition(req.query);
  if (creationDateCond) {
    conditions.push({
      $or: [
        { downloadedAt: creationDateCond },
        { downloadedAt: null, createdAt: creationDateCond },
      ],
    });
  }

  if (type === 'ai') {
    conditions.push({
      $or: [{ isAi: true }, { aiTemplateId: { $ne: null } }],
    });
  } else if (type === 'non-ai' || type === 'standard' || type === 'template') {
    conditions.push({
      isAi: { $ne: true },
      aiTemplateId: null,
    });
  }

  if (mediaType && mediaType !== 'all') {
    if (mediaType === 'video') {
      conditions.push({
        $or: [
          { mediaType: 'video' },
          { format: 'mp4' },
          { imageUrl: { $regex: /\.(mp4|webm|mov|m4v)(\?.*)?$/i } },
        ],
      });
    } else if (mediaType === 'image' || mediaType === 'photo') {
      conditions.push({
        $and: [
          { $or: [{ mediaType: 'image' }, { format: { $in: ['png', 'jpg', 'jpeg', 'webp'] } }] },
          { imageUrl: { $not: { $regex: /\.(mp4|webm|mov|m4v)(\?.*)?$/i } } },
        ],
      });
    } else {
      conditions.push({ mediaType });
    }
  }

  if (search && search.trim() !== '') {
    const term = search.trim();
    conditions.push({
      $or: [
        { templateTitle: { $regex: term, $options: 'i' } },
        { format: { $regex: term, $options: 'i' } },
      ],
    });
  }

  const query = conditions.length > 0 ? { $and: conditions } : {};

  const Creation = require('../models/Creation');
  const total = await Creation.countDocuments(query);
  const creations = await Creation.find(query)
    .populate('userId', 'name phoneNumber profilePhoto')
    .populate('templateId', 'name thumbnail price accessType')
    .populate('aiTemplateId', 'title thumbnailUrl')
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(limit);

  res.status(200).json({
    success: true,
    data: creations,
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
    ipAddress: req.ip || req.headers['x-forwarded-for'] || '',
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

module.exports = {
  getUsers,
  toggleUserVip,
  updateUserCredits,
  restoreUser,
  deleteUser,
  getUserDetails,
  getSubscriptions,
  getDeletionLogs,
  getAdminCreations,
};
