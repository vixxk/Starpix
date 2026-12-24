const User = require('../models/User');
const Creation = require('../models/Creation');
const Purchase = require('../models/Purchase');
const Report = require('../models/Report');
const CreditTransaction = require('../models/CreditTransaction');
const Analytics = require('../models/Analytics');
const AIGenerationJob = require('../models/AIGenerationJob');
const DeletionLog = require('../models/DeletionLog');
const { BRAND } = require('../config/brand');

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
  { reason = 'No longer using the app', details = '', deletedVia = 'web_google', deletePurchases = true } = {}
) {
  const userId = user._id;
  const userEmail = String(user.email || '').trim().toLowerCase() || 'unknown';
  const userName = user.name || BRAND.defaultUserName;

  try {
    await DeletionLog.create({
      userId,
      userName,
      email: userEmail,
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

  const results = await Promise.allSettled(cleanTasks);
  results.forEach((result) => {
    if (result.status === 'rejected') {
      console.warn('[AccountDeletion] Cleanup task warning:', result.reason?.message || result.reason);
    }
  });

  return { userId, userEmail, userName };
}

module.exports = {
  normalizeDeletionReason,
  permanentlyDeleteUserAccount,
};
