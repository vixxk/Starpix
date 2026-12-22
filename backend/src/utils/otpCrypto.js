const crypto = require('crypto');
const { BRAND } = require('../config/brand');

function deriveKey() {
  const secret = process.env.OTP_ENCRYPTION_KEY || process.env.JWT_SECRET || BRAND.slug || 'starpix_otp_secret';
  return crypto.createHash('sha256').update(`otp_override_v1:${secret}`).digest();
}

function encryptOtp(plainOtp) {
  const clean = String(plainOtp || '').trim();
  if (!/^\d{6}$/.test(clean)) return '';
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', deriveKey(), iv);
  const encrypted = Buffer.concat([cipher.update(clean, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

function decryptOtp(payload) {
  if (!payload || typeof payload !== 'string') return '';
  const parts = payload.split(':');
  if (parts.length !== 3) return '';
  try {
    const iv = Buffer.from(parts[0], 'hex');
    const tag = Buffer.from(parts[1], 'hex');
    const data = Buffer.from(parts[2], 'hex');
    const decipher = crypto.createDecipheriv('aes-256-gcm', deriveKey(), iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
    return /^\d{6}$/.test(decrypted) ? decrypted : '';
  } catch (_) {
    return '';
  }
}

module.exports = { encryptOtp, decryptOtp };

