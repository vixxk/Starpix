const User = require('../models/User');
const Creation = require('../models/Creation');
const Purchase = require('../models/Purchase');
const Report = require('../models/Report');
const CreditTransaction = require('../models/CreditTransaction');
const Analytics = require('../models/Analytics');
const OtpCode = require('../models/OtpCode');
const AIGenerationJob = require('../models/AIGenerationJob');
const DeletionLog = require('../models/DeletionLog');
const { BRAND } = require('../config/brand');

/**
 * Build candidate phoneNumber strings to match stored E.164 / local records.
 */
function buildPhoneSearchCandidates(rawPhone = '') {
  const compact = String(rawPhone || '').trim().replace(/[\s\-().]/g, '');
  const digits = compact.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) {
    return [];
  }

  const candidates = new Set([compact]);
  if (compact.startsWith('+')) {
    candidates.add(`+${digits}`);
    if (digits.startsWith('91') && digits.length === 12) {
      candidates.add(digits.slice(2));
      candidates.add(digits);
    }
  } else {
    candidates.add(`+${digits}`);
    candidates.add(digits);
    if (digits.length === 10) {
      candidates.add(`+91${digits}`);
    } else if (digits.length === 11 && digits.startsWith('0')) {
      const local10 = digits.slice(1);
      candidates.add(local10);
      candidates.add(`+91${local10}`);
    } else if (digits.length === 12 && digits.startsWith('91')) {
      candidates.add(digits.slice(2));
      candidates.add(`+${digits}`);
    }
  }

  return Array.from(candidates);
}

/**
 * Locate an active (non-deleted) user by flexible phone number input.
 */
async function findActiveUserByPhone(rawPhone = '') {
  const candidates = buildPhoneSearchCandidates(rawPhone);
  if (candidates.length === 0) return null;

  return User.findOne({
    phoneNumber: { $in: candidates },
    isDeleted: { $ne: true },
  });
}

/**
 * Extract local phone number (without leading country code) for SMS dispatch.
 */
function extractLocalPhoneNumber(user) {
  const countryCode = String(user?.countryCode || '+91').trim() || '+91';
  const ccDigits = countryCode.replace(/\D/g, '');
  const rawDigits = String(user?.phoneNumber || '').replace(/\D/g, '');
  let localPhone = rawDigits;
  if (ccDigits && localPhone.length > 10 && localPhone.startsWith(ccDigits)) {
    localPhone = localPhone.slice(ccDigits.length);
  }
  return { countryCode, localPhone };
}

/**
 * Normalize and validate account deletion reason.
 */
function normalizeDeletionReason(reason = '', otherReason = '') {
  const cleanReason = String(reason || '').trim() || 'No longer using the app';
  const cleanOther = String(otherReason || '').trim().slice(0, 200);
  if (cleanReason === 'Other') {
    if (!cleanOther) {
      return { ok: false, message: 'Please specify your reason for deleting your account.' };
    }
    return { ok: true, reason: cleanOther };
  }
  return { ok: true, reason: cleanReason.slice(0, 200) };
}

/**
 * Permanently remove a user account and all associated user records with audit logging.
 */
async function permanentlyDeleteUserAccount(
  user,
  { reason = 'No longer using the app', details = '', deletedVia = 'web_otp', deletePurchases = true } = {}
) {
  const userId = user._id;
  const userPhone = user.phoneNumber;
  const userName = user.name || BRAND.defaultUserName;

  try {
    await DeletionLog.create({
      userId,
      userName,
      phoneNumber: userPhone,
      reason,
      details: String(details || '').trim().slice(0, 1000),
      deletedVia,
    });
  } catch (logErr) {
    console.error('[AccountDeletion] Failed to create DeletionLog:', logErr);
  }

  await User.deleteOne({ _id: userId });

  const cleanTasks = [
    Creation.deleteMany({ userId }),
    CreditTransaction.deleteMany({ userId }),
    Report.deleteMany({ userId }),
    Analytics.deleteMany({ userId }),
    AIGenerationJob.deleteMany({ userId }),
  ];

  if (deletePurchases) {
    cleanTasks.push(Purchase.deleteMany({ userId }));
  }
  if (userPhone) {
    cleanTasks.push(OtpCode.deleteMany({ phoneNumber: userPhone }));
  }

  const results = await Promise.allSettled(cleanTasks);
  results.forEach((result) => {
    if (result.status === 'rejected') {
      console.warn('[AccountDeletion] Cleanup task warning:', result.reason?.message || result.reason);
    }
  });

  return { userId, userPhone, userName };
}

module.exports = {
  buildPhoneSearchCandidates,
  findActiveUserByPhone,
  extractLocalPhoneNumber,
  normalizeDeletionReason,
  permanentlyDeleteUserAccount,
};

