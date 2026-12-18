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

const POSTER_UNLOCK_PRODUCT_ID = 'poster_unlock';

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
}) {
  if (!payload.purchaseToken) {
    res.status(400).json({
      success: false,
      code: 'PURCHASE_TOKEN_REQUIRED',
      message: 'Google Play purchase token is required to complete this purchase.',
    });
    return { handled: true };
  }

  if (payload.productId && payload.productId !== expectedProductId) {
    res.status(400).json({
      success: false,
      code: 'PRODUCT_ID_MISMATCH',
      message: `Purchased product "${payload.productId}" does not match expected product "${expectedProductId}".`,
    });
    return { handled: true };
  }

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
      return { handled: false, existingPurchase: existing, verified: null };
    }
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
    return { handled: false, existingPurchase: null, verified };
  } catch (err) {
    if (err instanceof GooglePlayVerificationError) {
      sendPlayVerificationError(res, err);
      return { handled: true };
    }
    throw err;
  }
}

// @desc    Verify Google Play purchase and unlock a single paid template
// @route   POST /api/payments/create
// @access  Private (User)
const createPayment = asyncHandler(async (req, res) => {
  const { templateId } = req.body;
  const userId = req.user._id;

  if (!templateId) {
    return res.status(400).json({ success: false, message: 'Template ID is required' });
  }

  const template = await Template.findById(templateId);
  if (!template) {
    return res.status(404).json({ success: false, message: 'Template not found' });
  }

  const expectedProductId = POSTER_UNLOCK_PRODUCT_ID;
  const payload = extractGooglePlayPayload(req.body, expectedProductId);

  const check = await resolvePurchaseByTokenOrVerify({
    res,
    userId,
    expectedProductId,
    payload,
    expectedPurchaseType: 'inapp',
    strictPurchaseType: true,
  });
  if (check.handled) return;

  if (check.existingPurchase) {
    const updatedUser = await User.findByIdAndUpdate(
      userId,
      { $addToSet: { purchasedTemplates: templateId } },
      { new: true }
    );
    return res.status(200).json({
      success: true,
      alreadyFulfilled: true,
      message: 'Template purchase verified (recovered transaction)',
      data: {
        transactionId: check.existingPurchase.transactionId,
        orderId: check.existingPurchase.orderId,
        purchaseId: check.existingPurchase._id,
        paymentStatus: 'successful',
        entitlementGranted: true,
        isUnlocked: true,
        lifetimeAccess: true,
        templateId,
        amount: check.existingPurchase.amount,
        currency: check.existingPurchase.currency,
        purchasedTemplates: updatedUser?.purchasedTemplates || [],
      },
    });
  }

  const resolvedOrderId = check.verified.orderId || payload.orderId;
  const transactionId = resolvedOrderId || `gp_poster_${uuidv4().substring(0, 12)}`;
  const serverAmount = Number(template.price) || 49;

  let purchase;
  try {
    purchase = await Purchase.create({
      userId,
      templateId,
      purchaseType: 'template_unlock',
      productId: expectedProductId,
      amount: serverAmount,
      currency: process.env.DEFAULT_CURRENCY || 'INR',
      status: 'successful',
      paymentProvider: 'google_play',
      transactionId,
      orderId: resolvedOrderId || '',
      purchaseToken: payload.purchaseToken,
      packageName: check.verified.packageName,
      verificationState: 'verified',
      finalAssetUrl: template.mainMedia,
    });
  } catch (createErr) {
    if (createErr?.code === 11000) {
      const concurrent = await Purchase.findOne({ purchaseToken: payload.purchaseToken });
      if (concurrent && String(concurrent.userId) === String(userId)) {
        const updatedUser = await User.findByIdAndUpdate(
          userId,
          { $addToSet: { purchasedTemplates: templateId } },
          { new: true }
        );
        return res.status(200).json({
          success: true,
          alreadyFulfilled: true,
          message: 'Template purchase already verified',
          data: {
            transactionId: concurrent.transactionId,
            orderId: concurrent.orderId,
            purchaseId: concurrent._id,
            paymentStatus: 'successful',
            entitlementGranted: true,
            isUnlocked: true,
            lifetimeAccess: true,
            templateId,
            amount: concurrent.amount,
            currency: concurrent.currency,
            purchasedTemplates: updatedUser?.purchasedTemplates || [],
          },
        });
      }
      return res.status(409).json({
        success: false,
        code: 'PURCHASE_TOKEN_ALREADY_CLAIMED',
        message: 'This Google Play purchase has already been claimed.',
      });
    }
    throw createErr;
  }

  // Increment template purchase count & update user
  template.purchasesCount += 1;
  template.uses += 1;
  template.trendingScore = template.views * 0.2 + template.uses * 0.4 + template.favoritesCount * 0.2 + template.purchasesCount * 0.2;
  await template.save();

  // Permanently unlock template for lifetime access for this user
  const updatedUser = await User.findByIdAndUpdate(
    userId,
    { $addToSet: { purchasedTemplates: templateId } },
    { new: true }
  );

  try {
    await consumeOneTimeProductIfNeeded({
      packageName: check.verified.packageName,
      productId: expectedProductId,
      purchaseToken: payload.purchaseToken,
    });
  } catch (consumeErr) {
    console.warn('[Payment] Server-side consume warning (poster_unlock):', consumeErr.message);
  }

  res.status(200).json({
    success: true,
    message: 'Payment verified and template unlocked successfully',
    data: {
      transactionId: purchase.transactionId,
      orderId: purchase.orderId,
      purchaseId: purchase._id,
      paymentStatus: 'successful',
      entitlementGranted: true,
      isUnlocked: true,
      lifetimeAccess: true,
      templateId,
      amount: purchase.amount,
      currency: purchase.currency,
      purchasedTemplates: updatedUser?.purchasedTemplates || [],
    },
  });
});

// @desc    Verify payment entitlement status for user & template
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

  // 1. Lifetime purchase check: once a template is bought, it is unlocked forever for that user
  const user = await User.findById(userId);
  const isPurchasedInUser = Boolean(
    user &&
    user.purchasedTemplates &&
    user.purchasedTemplates.some((id) => id.toString() === templateId.toString())
  );

  const purchase = isPurchasedInUser
    ? await Purchase.findOne({ userId, templateId, status: 'successful' }).sort({ createdAt: -1 })
    : await Purchase.findOne({ userId, templateId, status: 'successful' });

  if (isPurchasedInUser || purchase) {
    // If recorded in Purchase collection but not yet in user.purchasedTemplates, sync to user
    if (!isPurchasedInUser && user) {
      await User.findByIdAndUpdate(userId, {
        $addToSet: { purchasedTemplates: templateId },
      });
    }

    return res.status(200).json({
      success: true,
      data: {
        isUnlocked: true,
        isPurchased: true,
        lifetimeAccess: true,
        transactionId: purchase?.transactionId || '',
        purchaseDate: purchase?.createdAt || null,
        reason: 'lifetime_purchase',
      },
    });
  }

  // 2. Check if user has an active global subscription (VIP Pass)
  let isVip = Boolean(user && user.isPremium && user.subscriptionStatus === 'active');
  if (isVip && user.subscriptionExpiresAt && new Date() > new Date(user.subscriptionExpiresAt)) {
    user.isPremium = false;
    user.subscriptionStatus = 'expired';
    await user.save();
    isVip = false;
  }

  // Get active pricing plans
  const pricing = await PricingSetting.findOne();
  const lowestVipPrice = (pricing?.plans && pricing.plans.length > 0)
    ? Math.min(...pricing.plans.filter((p) => p.isActive !== false).map((p) => p.price))
    : 29;

  if (template.accessType === 'vip') {
    // VIP-only tier — unlocks via VIP Pass or direct lifetime purchase (checked above)
    if (isVip) {
      return res.status(200).json({
        success: true,
        data: {
          isUnlocked: true,
          reason: 'vip_subscription',
        },
      });
    }
    return res.status(200).json({
      success: true,
      data: {
        isUnlocked: false,
        price: lowestVipPrice,
        reason: 'vip_required',
      },
    });
  }

  // VIP Pass unlocks 'premium' and 'vip' templates, but individually 'paid' templates require direct purchase
  if (isVip && template.accessType !== 'paid') {
    return res.status(200).json({
      success: true,
      data: {
        isUnlocked: true,
        reason: 'user_subscription',
      },
    });
  }

  res.status(200).json({
    success: true,
    data: {
      isUnlocked: false,
      price: template.price || 49,
      reason: 'payment_required',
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

  // Sync any template purchases into user.purchasedTemplates
  const templateIds = purchases.map((p) => p.templateId?._id || p.templateId).filter(Boolean);
  if (templateIds.length > 0) {
    await User.findByIdAndUpdate(req.user._id, {
      $addToSet: { purchasedTemplates: { $each: templateIds } },
    });
  }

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
      if (newTier === currentTier) {
        return res.status(400).json({
          success: false,
          code: 'SAME_PLAN_ACTIVE',
          message: 'You already have an active subscription for this plan.',
        });
      }
      return res.status(400).json({
        success: false,
        code: 'LOWER_PLAN_NOT_ALLOWED',
        message: 'You cannot downgrade to a lower subscription while your current plan is active.',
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

  let purchase;
  try {
    purchase = await Purchase.create({
      userId,
      templateId: null,
      purchaseType: 'vip_subscription',
      planId: plan.id,
      planName: plan.name,
      productId: expectedProductId,
      amount: plan.price,
      currency: pricing?.currency || 'INR',
      status: 'successful',
      paymentProvider: 'google_play',
      transactionId,
      orderId: resolvedOrderId || '',
      purchaseToken: payload.purchaseToken,
      packageName: check.verified.packageName,
      verificationState: 'verified',
    });
  } catch (createErr) {
    if (createErr?.code === 11000) {
      const concurrent = await Purchase.findOne({ purchaseToken: payload.purchaseToken });
      if (concurrent && String(concurrent.userId) === String(userId)) {
        return res.status(200).json({
          success: true,
          alreadyFulfilled: true,
          message: `VIP plan ${plan.name} already verified`,
          data: {
            transactionId: concurrent.transactionId,
            orderId: concurrent.orderId,
            purchaseId: concurrent._id,
            amount: concurrent.amount,
            currency: concurrent.currency,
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
      return res.status(409).json({
        success: false,
        code: 'PURCHASE_TOKEN_ALREADY_CLAIMED',
        message: 'This Google Play purchase has already been claimed.',
      });
    }
    throw createErr;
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

  let purchase;
  try {
    purchase = await Purchase.create({
      userId,
      templateId: null,
      purchaseType: 'ai_credits_pack',
      planId: pack.id,
      planName: `${creditsToAdd} AI Credits Pack`,
      productId: expectedProductId,
      amount: packPrice,
      currency: creditSetting?.currency || 'INR',
      status: 'successful',
      paymentProvider: 'google_play',
      transactionId,
      orderId: resolvedOrderId || '',
      purchaseToken: payload.purchaseToken,
      packageName: check.verified.packageName,
      verificationState: 'verified',
    });
  } catch (createErr) {
    if (createErr?.code === 11000) {
      const concurrent = await Purchase.findOne({ purchaseToken: payload.purchaseToken });
      if (concurrent && String(concurrent.userId) === String(userId)) {
        const existingUser = await User.findById(userId);
        return res.status(200).json({
          success: true,
          alreadyFulfilled: true,
          message: `${creditsToAdd} AI Credits already credited`,
          data: {
            transactionId: concurrent.transactionId,
            orderId: concurrent.orderId,
            purchaseId: concurrent._id,
            creditsAdded: creditsToAdd,
            totalCredits: existingUser?.credits ?? 240,
            user: existingUser,
          },
        });
      }
      return res.status(409).json({
        success: false,
        code: 'PURCHASE_TOKEN_ALREADY_CLAIMED',
        message: 'This Google Play purchase has already been claimed.',
      });
    }
    throw createErr;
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

module.exports = {
  createPayment,
  verifyEntitlement,
  getMyPurchases,
  subscribeVip,
  buyCredits,
  getCreditTransactions,
};
