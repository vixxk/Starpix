const asyncHandler = require('../utils/asyncHandler');
const Purchase = require('../models/Purchase');
const Template = require('../models/Template');
const User = require('../models/User');
const PricingSetting = require('../models/PricingSetting');
const AICreditSetting = require('../models/AICreditSetting');
const { DEFAULT_PLANS } = require('./pricingController');
const { DEFAULT_AI_CREDIT_PACKS } = require('./aiCreditController');
const {
  GooglePlayVerificationError,
  getExpectedPackageName,
  verifyGooglePlayPurchase,
  consumeOneTimeProductIfNeeded,
} = require('../services/googlePlayService');
const { v4: uuidv4 } = require('uuid');
const { BRAND } = require('../config/brand');

function extractGooglePlayPayload(body = {}, fallbackProductId = '') {
  const gp = body?.googlePlay && typeof body.googlePlay === 'object' ? body.googlePlay : {};
  const purchaseToken = String(gp.purchaseToken || body.purchaseToken || '').trim();
  const productId = String(gp.productId || body.productId || fallbackProductId || '').trim();
  const orderId = String(gp.orderId || body.orderId || body.transactionId || '').trim();
  const packageName = String(gp.packageName || body.packageName || getExpectedPackageName()).trim();
  const purchaseType = (gp.purchaseType || body.purchaseType) === 'subs' ? 'subs' : 'inapp';
  return {
    purchaseToken,
    productId,
    orderId,
    packageName,
    purchaseType,
  };
}

function mapPlayErrorToAttemptStatus(err) {
  if (err?.code === 'PAYMENT_PENDING' || err?.statusCode === 402) {
    return { status: 'pending', verificationState: 'pending' };
  }
  return { status: 'failed', verificationState: 'failed' };
}

function cleanText(val, maxLen = 300) {
  if (val === undefined || val === null) return '';
  return String(val).trim().slice(0, maxLen);
}

async function upsertPurchaseAttempt({
  userId,
  purchaseType = 'vip_subscription',
  planId = '',
  planName = '',
  productId = '',
  amount = 0,
  currency = 'INR',
  paymentProvider = 'google_play',
  orderId = '',
  purchaseToken = '',
  packageName = '',
  status = 'failed',
  verificationState = 'failed',
  failureCode = '',
  failureReason = '',
}) {
  try {
    const safeStatus = status === 'pending' ? 'pending' : 'failed';
    const safeCode = cleanText(failureCode, 64);
    const safeReason = cleanText(failureReason, 300);
    const cleanToken = cleanText(purchaseToken, 1024);
    const cleanOrderId = cleanText(orderId, 128);
    const prefix = purchaseType === 'ai_credits_pack' ? 'gp_credit_att_' : 'gp_vip_att_';
    const fallbackTxId = cleanOrderId || `${prefix}${uuidv4().substring(0, 12)}`;

    if (cleanToken) {
      const existing = await Purchase.findOne({ purchaseToken: cleanToken });
      if (existing) {
        if (String(existing.userId) !== String(userId)) return null;
        if (existing.status === 'successful') return existing;
        existing.purchaseType = purchaseType || existing.purchaseType;
        existing.planId = planId || existing.planId;
        existing.planName = planName || existing.planName;
        existing.productId = productId || existing.productId;
        if (amount !== undefined && amount !== null) existing.amount = Number(amount) || 0;
        existing.currency = currency || existing.currency;
        existing.paymentProvider = paymentProvider || existing.paymentProvider;
        if (cleanOrderId) {
          existing.orderId = cleanOrderId;
          existing.transactionId = cleanOrderId;
        }
        if (packageName) existing.packageName = packageName;
        existing.status = safeStatus;
        existing.verificationState = verificationState || safeStatus;
        existing.failureCode = safeCode;
        existing.failureReason = safeReason;
        await existing.save();
        return existing;
      }
    }

    const doc = {
      userId,
      templateId: null,
      purchaseType,
      planId: cleanText(planId, 64),
      planName: cleanText(planName, 120),
      productId: cleanText(productId, 120),
      amount: Number(amount) || 0,
      currency: cleanText(currency || 'INR', 12) || 'INR',
      status: safeStatus,
      paymentProvider: cleanText(paymentProvider || 'google_play', 48) || 'google_play',
      transactionId: fallbackTxId,
      orderId: cleanOrderId,
      packageName: cleanText(packageName, 128),
      verificationState: cleanText(verificationState || safeStatus, 48),
      failureCode: safeCode,
      failureReason: safeReason,
    };
    if (cleanToken) {
      doc.purchaseToken = cleanToken;
    }

    return await Purchase.create(doc);
  } catch (logErr) {
    console.warn('[Payment] Failed to persist purchase attempt:', logErr.message);
    return null;
  }
}

async function finalizeSuccessfulPurchase({
  retryPurchase = null,
  purchaseToken = '',
  userId,
  data,
}) {
  const successFields = {
    ...data,
    status: 'successful',
    verificationState: 'verified',
    failureCode: '',
    failureReason: '',
  };

  if (retryPurchase) {
    const updated = await Purchase.findOneAndUpdate(
      { _id: retryPurchase._id, userId, status: { $ne: 'successful' } },
      { $set: successFields },
      { new: true }
    );
    if (updated) {
      return { purchase: updated, alreadyFulfilled: false };
    }
    const existing = await Purchase.findById(retryPurchase._id);
    if (existing && String(existing.userId) === String(userId) && existing.status === 'successful') {
      return { purchase: existing, alreadyFulfilled: true };
    }
    return { purchase: null, conflict: true };
  }

  try {
    const created = await Purchase.create(successFields);
    return { purchase: created, alreadyFulfilled: false };
  } catch (createErr) {
    if (createErr?.code === 11000 && purchaseToken) {
      const concurrent = await Purchase.findOne({ purchaseToken });
      if (!concurrent || String(concurrent.userId) !== String(userId)) {
        return { purchase: null, conflict: true };
      }
      if (concurrent.status === 'successful') {
        return { purchase: concurrent, alreadyFulfilled: true };
      }
      const upgraded = await Purchase.findOneAndUpdate(
        { _id: concurrent._id, userId, status: { $ne: 'successful' } },
        { $set: successFields },
        { new: true }
      );
      if (upgraded) {
        return { purchase: upgraded, alreadyFulfilled: false };
      }
      const refreshed = await Purchase.findById(concurrent._id);
      if (refreshed && refreshed.status === 'successful') {
        return { purchase: refreshed, alreadyFulfilled: true };
      }
      return { purchase: null, conflict: true };
    }
    throw createErr;
  }
}

function sendPlayVerificationError(res, err) {
  if (err instanceof GooglePlayVerificationError) {
    return res.status(err.statusCode).json({
      success: false,
      code: err.code,
      message: err.message,
    });
  }
  throw err;
}

async function resolvePurchaseByTokenOrVerify({
  res,
  userId,
  expectedProductId,
  payload,
  expectedPurchaseType = 'inapp',
  strictPurchaseType = false,
  allowSubsToInappFallback = false,
  attemptMeta = null,
}) {
  if (!payload.purchaseToken) {
    if (attemptMeta) {
      await upsertPurchaseAttempt({
        userId,
        ...attemptMeta,
        productId: expectedProductId,
        orderId: payload.orderId,
        packageName: payload.packageName,
        status: 'failed',
        verificationState: 'failed',
        failureCode: 'PURCHASE_TOKEN_REQUIRED',
        failureReason: 'Google Play purchase token is required to complete this purchase.',
      });
    }
    res.status(400).json({
      success: false,
      code: 'PURCHASE_TOKEN_REQUIRED',
      message: 'Google Play purchase token is required to complete this purchase.',
    });
    return { handled: true };
  }

  if (payload.productId && payload.productId !== expectedProductId) {
    const mismatchMsg = `Purchased product "${payload.productId}" does not match expected product "${expectedProductId}".`;
    if (attemptMeta) {
      await upsertPurchaseAttempt({
        userId,
        ...attemptMeta,
        productId: expectedProductId,
        orderId: payload.orderId,
        purchaseToken: payload.purchaseToken,
        packageName: payload.packageName,
        status: 'failed',
        verificationState: 'failed',
        failureCode: 'PRODUCT_ID_MISMATCH',
        failureReason: mismatchMsg,
      });
    }
    res.status(400).json({
      success: false,
      code: 'PRODUCT_ID_MISMATCH',
      message: mismatchMsg,
    });
    return { handled: true };
  }

  let retryPurchase = null;
  const existing = await Purchase.findOne({ purchaseToken: payload.purchaseToken });
  if (existing) {
    if (String(existing.userId) !== String(userId)) {
      res.status(409).json({
        success: false,
        code: 'PURCHASE_TOKEN_ALREADY_CLAIMED',
        message: `This Google Play purchase is already associated with another ${BRAND.name} account.`,
      });
      return { handled: true };
    }
    if (existing.status === 'successful') {
      return { handled: false, existingPurchase: existing, retryPurchase: null, verified: null };
    }
    retryPurchase = existing;
  }

  const requestedPurchaseType = strictPurchaseType
    ? expectedPurchaseType
    : payload.purchaseType || expectedPurchaseType;

  try {
    let verified;
    try {
      verified = await verifyGooglePlayPurchase({
        productId: expectedProductId,
        purchaseToken: payload.purchaseToken,
        packageName: payload.packageName,
        purchaseType: requestedPurchaseType,
      });
    } catch (verifyErr) {
      // Older clients may mistakenly label one-time products as 'subs' when autoRenewingAndroid is false.
      if (
        allowSubsToInappFallback &&
        requestedPurchaseType === 'subs' &&
        verifyErr instanceof GooglePlayVerificationError &&
        verifyErr.code === 'PLAY_SUBSCRIPTION_REJECTED' &&
        verifyErr.statusCode === 400
      ) {
        verified = await verifyGooglePlayPurchase({
          productId: expectedProductId,
          purchaseToken: payload.purchaseToken,
          packageName: payload.packageName,
          purchaseType: 'inapp',
        });
      } else {
        throw verifyErr;
      }
    }
    return { handled: false, existingPurchase: null, retryPurchase, verified };
  } catch (err) {
    if (err instanceof GooglePlayVerificationError) {
      if (attemptMeta) {
        const mapped = mapPlayErrorToAttemptStatus(err);
        await upsertPurchaseAttempt({
          userId,
          ...attemptMeta,
          productId: expectedProductId,
          orderId: err?.details?.orderId || payload.orderId,
          purchaseToken: payload.purchaseToken,
          packageName: payload.packageName,
          status: mapped.status,
          verificationState: mapped.verificationState,
          failureCode: err.code,
          failureReason: err.message,
        });
      }
      sendPlayVerificationError(res, err);
      return { handled: true };
    }
    if (attemptMeta) {
      await upsertPurchaseAttempt({
        userId,
        ...attemptMeta,
        productId: expectedProductId,
        orderId: payload.orderId,
        purchaseToken: payload.purchaseToken,
        packageName: payload.packageName,
        status: 'failed',
        verificationState: 'failed',
        failureCode: err?.code || 'VERIFICATION_ERROR',
        failureReason: err?.message || 'Unexpected error during payment verification.',
      });
    }
    throw err;
  }
}

// @desc    Verify subscription entitlement status for user & template
// @route   GET /api/payments/verify/:templateId
// @access  Private (User)
const verifyEntitlement = asyncHandler(async (req, res) => {
  const { templateId } = req.params;
  const userId = req.user._id;

  const template = await Template.findById(templateId);
  if (!template) {
    return res.status(404).json({ success: false, message: 'Template not found' });
  }

  // Free templates are always accessible
  if (template.accessType === 'free') {
    return res.status(200).json({
      success: true,
      data: {
        isUnlocked: true,
        reason: 'free_template',
      },
    });
  }

  // Check if user has an active global subscription (VIP Pass)
  const user = await User.findById(userId);
  let isVip = Boolean(user && user.isPremium && user.subscriptionStatus === 'active');
  if (isVip && user.subscriptionExpiresAt && new Date() > new Date(user.subscriptionExpiresAt)) {
    user.isPremium = false;
    user.subscriptionStatus = 'expired';
    await user.save();
    isVip = false;
  }

  if (isVip) {
    return res.status(200).json({
      success: true,
      data: {
        isUnlocked: true,
        reason: 'vip_subscription',
      },
    });
  }

  // Get active pricing plans
  const pricing = await PricingSetting.findOne();
  const lowestVipPrice = (pricing?.plans && pricing.plans.length > 0)
    ? Math.min(...pricing.plans.filter((p) => p.isActive !== false).map((p) => p.price))
    : 29;

  res.status(200).json({
    success: true,
    data: {
      isUnlocked: false,
      price: lowestVipPrice,
      reason: 'vip_required',
    },
  });
});

// @desc    Get user's past purchases
// @route   GET /api/payments/my-purchases
// @access  Private (User)
const getMyPurchases = asyncHandler(async (req, res) => {
  const purchases = await Purchase.find({
    userId: req.user._id,
    status: 'successful',
  })
    .populate('templateId')
    .sort({ createdAt: -1 });

  res.status(200).json({
    success: true,
    data: purchases,
  });
});

// @desc    Purchase VIP Subscription Plan
// @desc    Verify Google Play purchase and activate VIP Subscription Plan
// @route   POST /api/payments/subscribe
// @access  Private (User)
const subscribeVip = asyncHandler(async (req, res) => {
  const { planId } = req.body;
  const userId = req.user._id;
  const payload = extractGooglePlayPayload(req.body);

  const pricing = await PricingSetting.findOne();
  const activePlans = (pricing?.plans || []).filter((p) => p.isActive !== false);
  const candidatePlans = activePlans.length > 0 ? activePlans : DEFAULT_PLANS;

  let plan = null;
  if (planId) {
    plan = candidatePlans.find((p) => p.id === planId);
  }
  if (!plan && payload.productId) {
    plan = candidatePlans.find(
      (p) => (p.googlePlayProductId || `vip_pack_${p.id}`) === payload.productId || `vip_${p.id}` === payload.productId
    );
  }

  if (!plan) {
    return res.status(400).json({ success: false, message: 'Invalid or inactive VIP plan selected' });
  }

  const expectedProductId = plan.googlePlayProductId || `vip_pack_${plan.id}`;
  const check = await resolvePurchaseByTokenOrVerify({
    res,
    userId,
    expectedProductId,
    payload: { ...payload, productId: payload.productId || expectedProductId },
    expectedPurchaseType: 'inapp',
    allowSubsToInappFallback: true,
    attemptMeta: {
      purchaseType: 'vip_subscription',
      planId: plan.id,
      planName: plan.name,
      amount: plan.price,
      currency: pricing?.currency || 'INR',
      paymentProvider: 'google_play',
    },
  });
  if (check.handled) return;

  const user = await User.findById(userId);

  if (check.existingPurchase) {
    return res.status(200).json({
      success: true,
      alreadyFulfilled: true,
      message: `VIP plan ${plan.name} already verified`,
      data: {
        transactionId: check.existingPurchase.transactionId,
        orderId: check.existingPurchase.orderId,
        purchaseId: check.existingPurchase._id,
        amount: check.existingPurchase.amount,
        currency: check.existingPurchase.currency,
        planId: plan.id,
        planName: plan.name,
        expiresAt: user?.subscriptionExpiresAt || null,
        user: {
          isPremium: user?.isPremium,
          subscriptionStatus: user?.subscriptionStatus,
          subscriptionPlan: user?.subscriptionPlan,
          subscriptionExpiresAt: user?.subscriptionExpiresAt,
        },
      },
    });
  }

  // Enforce: Prevent purchasing same or lower subscription plan if user already has an active plan
  const now = new Date();
  const hasActiveSub = Boolean(
    user &&
    user.isPremium &&
    user.subscriptionStatus === 'active' &&
    user.subscriptionExpiresAt &&
    new Date(user.subscriptionExpiresAt) > now
  );

  const getPlanTier = (pid) => {
    if (!pid) return 0;
    const s = String(pid).toLowerCase();
    if (s.includes('year') || s.includes('annual') || s.includes('365')) return 3;
    if (s.includes('30') || s.includes('month')) return 2;
    if (s.includes('7') || s.includes('week')) return 1;
    return 1;
  };

  if (hasActiveSub && user.subscriptionPlan) {
    const currentTier = getPlanTier(user.subscriptionPlan);
    const newTier = getPlanTier(plan.id);

    if (newTier <= currentTier) {
      const rejectCode = newTier === currentTier ? 'SAME_PLAN_ACTIVE' : 'LOWER_PLAN_NOT_ALLOWED';
      const rejectMsg = newTier === currentTier
        ? 'You already have an active subscription for this plan.'
        : 'You cannot downgrade to a lower subscription while your current plan is active.';
      await upsertPurchaseAttempt({
        userId,
        purchaseType: 'vip_subscription',
        planId: plan.id,
        planName: plan.name,
        productId: expectedProductId,
        amount: plan.price,
        currency: pricing?.currency || 'INR',
        paymentProvider: 'google_play',
        orderId: check.verified?.orderId || payload.orderId,
        purchaseToken: payload.purchaseToken,
        packageName: check.verified?.packageName || payload.packageName,
        status: 'failed',
        verificationState: 'rejected',
        failureCode: rejectCode,
        failureReason: rejectMsg,
      });
      return res.status(400).json({
        success: false,
        code: rejectCode,
        message: rejectMsg,
      });
    }
  }

  const durationDays = Number(plan.durationDays) || 30;
  let expiryDate = new Date();
  if (check.verified.expiryTime) {
    const parsedExpiry = new Date(check.verified.expiryTime);
    if (!Number.isNaN(parsedExpiry.getTime()) && parsedExpiry > expiryDate) {
      expiryDate = parsedExpiry;
    } else {
      expiryDate.setDate(expiryDate.getDate() + durationDays);
    }
  } else {
    expiryDate.setDate(expiryDate.getDate() + durationDays);
  }

  const resolvedOrderId = check.verified.orderId || payload.orderId;
  const transactionId = resolvedOrderId || `gp_vip_${uuidv4().substring(0, 12)}`;

  const finalized = await finalizeSuccessfulPurchase({
    retryPurchase: check.retryPurchase,
    purchaseToken: payload.purchaseToken,
    userId,
    data: {
      userId,
      templateId: null,
      purchaseType: 'vip_subscription',
      planId: plan.id,
      planName: plan.name,
      productId: expectedProductId,
      amount: plan.price,
      currency: pricing?.currency || 'INR',
      paymentProvider: 'google_play',
      transactionId,
      orderId: resolvedOrderId || '',
      purchaseToken: payload.purchaseToken,
      packageName: check.verified.packageName,
    },
  });

  if (finalized.conflict) {
    return res.status(409).json({
      success: false,
      code: 'PURCHASE_TOKEN_ALREADY_CLAIMED',
      message: 'This Google Play purchase has already been claimed.',
    });
  }

  const purchase = finalized.purchase;
  if (finalized.alreadyFulfilled) {
    return res.status(200).json({
      success: true,
      alreadyFulfilled: true,
      message: `VIP plan ${plan.name} already verified`,
      data: {
        transactionId: purchase.transactionId,
        orderId: purchase.orderId,
        purchaseId: purchase._id,
        amount: purchase.amount,
        currency: purchase.currency,
        planId: plan.id,
        planName: plan.name,
        expiresAt: user?.subscriptionExpiresAt || expiryDate,
        user: {
          isPremium: user?.isPremium,
          subscriptionStatus: user?.subscriptionStatus,
          subscriptionPlan: user?.subscriptionPlan,
          subscriptionExpiresAt: user?.subscriptionExpiresAt,
        },
      },
    });
  }

  if (user) {
    user.isPremium = true;
    user.subscriptionStatus = 'active';
    user.subscriptionPlan = plan.id;
    user.subscriptionExpiresAt = expiryDate;
    user.subscriptionDurationDays = durationDays;
    user.vipGrantedBy = 'purchase';
    await user.save();
  }

  if (check.verified?.purchaseType === 'inapp') {
    try {
      await consumeOneTimeProductIfNeeded({
        packageName: check.verified.packageName,
        productId: expectedProductId,
        purchaseToken: payload.purchaseToken,
      });
    } catch (consumeErr) {
      console.warn('[Payment] Server-side consume warning (vip):', consumeErr.message);
    }
  }

  res.status(200).json({
    success: true,
    message: `Subscribed to ${plan.name} successfully`,
    data: {
      transactionId: purchase.transactionId,
      orderId: purchase.orderId,
      purchaseId: purchase._id,
      amount: purchase.amount,
      currency: purchase.currency,
      planId: plan.id,
      planName: plan.name,
      expiresAt: expiryDate,
      user: {
        isPremium: user?.isPremium,
        subscriptionStatus: user?.subscriptionStatus,
        subscriptionPlan: user?.subscriptionPlan,
        subscriptionExpiresAt: user?.subscriptionExpiresAt,
      },
    },
  });
});

// @desc    Verify Google Play purchase and credit AI Credits Pack
// @route   POST /api/payments/buy-credits
// @access  Private (User)
const buyCredits = asyncHandler(async (req, res) => {
  const { packId } = req.body;
  const userId = req.user._id;
  const payload = extractGooglePlayPayload(req.body);

  const creditSetting = await AICreditSetting.findOne();
  const activePacks = (creditSetting?.packs || []).filter((p) => p.isActive !== false);
  const candidatePacks = activePacks.length > 0 ? activePacks : DEFAULT_AI_CREDIT_PACKS;

  let pack = null;
  if (packId) {
    pack = candidatePacks.find((p) => p.id === packId);
  }
  if (!pack && payload.productId) {
    pack = candidatePacks.find(
      (p) => (p.googlePlayProductId || `credits_${p.id}`) === payload.productId
    );
  }

  if (!pack) {
    return res.status(400).json({ success: false, message: 'Invalid or inactive AI credit pack selected' });
  }

  const creditsToAdd = Number(pack.credits);
  if (!creditsToAdd || creditsToAdd <= 0) {
    return res.status(400).json({ success: false, message: 'Invalid credits amount for selected pack' });
  }

  const expectedProductId = pack.googlePlayProductId || `credits_${pack.id}`;
  const packPrice =
    Number(pack.priceNum) ||
    Number(String(pack.price || '0').replace(/[^0-9.]/g, '')) ||
    0;

  const check = await resolvePurchaseByTokenOrVerify({
    res,
    userId,
    expectedProductId,
    payload: { ...payload, productId: payload.productId || expectedProductId },
    expectedPurchaseType: 'inapp',
    strictPurchaseType: true,
    attemptMeta: {
      purchaseType: 'ai_credits_pack',
      planId: pack.id,
      planName: `${creditsToAdd} AI Credits Pack`,
      amount: packPrice,
      currency: creditSetting?.currency || 'INR',
      paymentProvider: 'google_play',
    },
  });
  if (check.handled) return;

  if (check.existingPurchase) {
    const existingUser = await User.findById(userId);
    return res.status(200).json({
      success: true,
      alreadyFulfilled: true,
      message: `${creditsToAdd} AI Credits already credited`,
      data: {
        transactionId: check.existingPurchase.transactionId,
        orderId: check.existingPurchase.orderId,
        purchaseId: check.existingPurchase._id,
        creditsAdded: creditsToAdd,
        totalCredits: existingUser?.credits ?? 240,
        user: existingUser,
      },
    });
  }

  const resolvedOrderId = check.verified.orderId || payload.orderId;
  const transactionId = resolvedOrderId || `gp_credit_${uuidv4().substring(0, 12)}`;

  const finalized = await finalizeSuccessfulPurchase({
    retryPurchase: check.retryPurchase,
    purchaseToken: payload.purchaseToken,
    userId,
    data: {
      userId,
      templateId: null,
      purchaseType: 'ai_credits_pack',
      planId: pack.id,
      planName: `${creditsToAdd} AI Credits Pack`,
      productId: expectedProductId,
      amount: packPrice,
      currency: creditSetting?.currency || 'INR',
      paymentProvider: 'google_play',
      transactionId,
      orderId: resolvedOrderId || '',
      purchaseToken: payload.purchaseToken,
      packageName: check.verified.packageName,
    },
  });

  if (finalized.conflict) {
    return res.status(409).json({
      success: false,
      code: 'PURCHASE_TOKEN_ALREADY_CLAIMED',
      message: 'This Google Play purchase has already been claimed.',
    });
  }

  const purchase = finalized.purchase;
  if (finalized.alreadyFulfilled) {
    const existingUser = await User.findById(userId);
    return res.status(200).json({
      success: true,
      alreadyFulfilled: true,
      message: `${creditsToAdd} AI Credits already credited`,
      data: {
        transactionId: purchase.transactionId,
        orderId: purchase.orderId,
        purchaseId: purchase._id,
        creditsAdded: creditsToAdd,
        totalCredits: existingUser?.credits ?? 240,
        user: existingUser,
      },
    });
  }

  const user = await User.findById(userId);
  if (user) {
    const currentCredits = (user.credits !== undefined && user.credits !== null) ? Number(user.credits) : 240;
    user.credits = currentCredits + creditsToAdd;
    await user.save();

    try {
      const CreditTransaction = require('../models/CreditTransaction');
      await CreditTransaction.create({
        userId,
        type: 'credit',
        amount: creditsToAdd,
        balanceAfter: user.credits,
        reason: 'purchase',
        title: `${creditsToAdd} AI Credits`,
        description: `${creditsToAdd} AI Credits Pack Purchased (₹${packPrice})`,
        metadata: {
          packId: pack.id,
          pricePaid: packPrice,
          transactionId,
        },
      });
    } catch (txErr) {
      console.error('[Payment] Error logging credit transaction:', txErr.message);
    }

    // Broadcast updated balance to SSE clients
    try {
      const { broadcastBalanceUpdate } = require('../utils/balanceSSE');
      broadcastBalanceUpdate(userId, { credits: user.credits, reason: 'purchase' });
    } catch (sseErr) {
      console.warn('[Payment] SSE broadcast error:', sseErr.message);
    }
  }

  try {
    await consumeOneTimeProductIfNeeded({
      packageName: check.verified.packageName,
      productId: expectedProductId,
      purchaseToken: payload.purchaseToken,
    });
  } catch (consumeErr) {
    console.warn('[Payment] Server-side consume warning (credits):', consumeErr.message);
  }

  res.status(200).json({
    success: true,
    message: `${creditsToAdd} AI Credits added successfully`,
    data: {
      transactionId: purchase.transactionId,
      orderId: purchase.orderId,
      purchaseId: purchase._id,
      creditsAdded: creditsToAdd,
      totalCredits: user?.credits || 0,
      user,
    },
  });
});

// @desc    Get credit transaction history (bought and spent)
// @route   GET /api/payments/credit-transactions
// @access  Private (User)
const getCreditTransactions = asyncHandler(async (req, res) => {
  const userId = req.user._id;
  const CreditTransaction = require('../models/CreditTransaction');
  const User = require('../models/User');

  const user = await User.findById(userId);
  let transactions = await CreditTransaction.find({ userId })
    .sort({ createdAt: -1 })
    .lean();

  // If user has past purchases not yet logged
  if (transactions.length === 0) {
    const pastCreditPurchases = await Purchase.find({
      userId,
      purchaseType: 'ai_credits_pack',
      status: 'successful',
    }).lean();

    for (const p of pastCreditPurchases) {
      const match = (p.planName || '').match(/(\d+)\s*AI Credits/i);
      const creditsNum = match ? parseInt(match[1], 10) : 50;
      await CreditTransaction.create({
        userId,
        type: 'credit',
        amount: creditsNum,
        balanceAfter: user?.credits || 240,
        reason: 'purchase',
        title: p.planName || `${creditsNum} AI Credits`,
        description: `Purchased for ₹${p.amount}`,
        metadata: {
          packId: p.planId,
          pricePaid: p.amount,
          transactionId: p.transactionId,
        },
        createdAt: p.createdAt,
      });
    }

    if (pastCreditPurchases.length > 0) {
      transactions = await CreditTransaction.find({ userId }).sort({ createdAt: -1 }).lean();
    }
  }

  const totalBought = transactions
    .filter((t) => t.type === 'credit')
    .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
  const totalSpent = transactions
    .filter((t) => t.type === 'debit')
    .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);

  res.status(200).json({
    success: true,
    data: {
      currentBalance: user?.credits !== undefined ? user.credits : 240,
      totalBought,
      totalSpent,
      transactions,
    },
  });
});

// @desc    Log a failed or pending client-side payment attempt (never grants access or marks successful)
// @route   POST /api/payments/log-attempt
// @access  Private (User)
const logPaymentAttempt = asyncHandler(async (req, res) => {
  const userId = req.user._id;
  const {
    purchaseType,
    planId = '',
    packId = '',
    productId = '',
    orderId = '',
    purchaseToken = '',
    packageName = '',
    status = 'failed',
    failureCode = '',
    failureReason = '',
  } = req.body || {};

  // Strictly disallow marking an attempt as successful from the client
  const safeStatus = status === 'pending' ? 'pending' : 'failed';
  const inferredType =
    purchaseType === 'ai_credits_pack' || Boolean(packId) || String(productId).startsWith('credits_')
      ? 'ai_credits_pack'
      : 'vip_subscription';

  let resolvedPlanId = cleanText(inferredType === 'ai_credits_pack' ? (packId || planId) : planId, 64);
  let resolvedPlanName = '';
  let resolvedProductId = cleanText(productId, 120);
  let resolvedAmount = 0;
  let resolvedCurrency = 'INR';

  if (inferredType === 'ai_credits_pack') {
    const creditSetting = await AICreditSetting.findOne();
    const candidatePacks = (creditSetting?.packs || []).length > 0 ? creditSetting.packs : DEFAULT_AI_CREDIT_PACKS;
    const pack = candidatePacks.find(
      (p) =>
        (resolvedPlanId && p.id === resolvedPlanId) ||
        (resolvedProductId && (p.googlePlayProductId || `credits_${p.id}`) === resolvedProductId)
    );
    if (pack) {
      resolvedPlanId = pack.id;
      resolvedPlanName = `${Number(pack.credits) || 0} AI Credits Pack`;
      resolvedProductId = pack.googlePlayProductId || `credits_${pack.id}`;
      resolvedAmount = Number(pack.priceNum) || Number(String(pack.price || '0').replace(/[^0-9.]/g, '')) || 0;
    }
    resolvedCurrency = creditSetting?.currency || 'INR';
  } else {
    const pricing = await PricingSetting.findOne();
    const candidatePlans = (pricing?.plans || []).length > 0 ? pricing.plans : DEFAULT_PLANS;
    const plan = candidatePlans.find(
      (p) =>
        (resolvedPlanId && p.id === resolvedPlanId) ||
        (resolvedProductId &&
          ((p.googlePlayProductId || `vip_pack_${p.id}`) === resolvedProductId || `vip_${p.id}` === resolvedProductId))
    );
    if (plan) {
      resolvedPlanId = plan.id;
      resolvedPlanName = plan.name;
      resolvedProductId = plan.googlePlayProductId || `vip_pack_${plan.id}`;
      resolvedAmount = Number(plan.price) || 0;
    }
    resolvedCurrency = pricing?.currency || 'INR';
  }

  const record = await upsertPurchaseAttempt({
    userId,
    purchaseType: inferredType,
    planId: resolvedPlanId,
    planName: resolvedPlanName || (inferredType === 'ai_credits_pack' ? 'AI Credits Pack' : 'VIP Pass'),
    productId: resolvedProductId,
    amount: resolvedAmount,
    currency: resolvedCurrency,
    paymentProvider: 'google_play',
    orderId,
    purchaseToken,
    packageName: packageName || getExpectedPackageName(),
    status: safeStatus,
    verificationState: safeStatus === 'pending' ? 'client_pending' : 'client_failed',
    failureCode: failureCode || (safeStatus === 'pending' ? 'PAYMENT_PENDING' : 'PLAY_BILLING_ERROR'),
    failureReason: failureReason || (safeStatus === 'pending' ? 'Payment pending confirmation in Google Play.' : 'Google Play checkout failed or was cancelled.'),
  });

  res.status(200).json({
    success: true,
    logged: Boolean(record),
    data: record ? { purchaseId: record._id, status: record.status } : null,
  });
});

module.exports = {
  verifyEntitlement,
  getMyPurchases,
  subscribeVip,
  buyCredits,
  getCreditTransactions,
  logPaymentAttempt,
  // Exported for automated unit tests
  _internals: {
    upsertPurchaseAttempt,
    finalizeSuccessfulPurchase,
    resolvePurchaseByTokenOrVerify,
  },
};
