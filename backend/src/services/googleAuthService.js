const { OAuth2Client } = require('google-auth-library');

const oauthClient = new OAuth2Client();

const isPlaceholderClientId = (val = '') => {
  const s = String(val || '').trim();
  return !s || /^your_/i.test(s) || /^replace_/i.test(s) || s.includes('placeholder');
};

function getGoogleWebClientId() {
  const raw = String(process.env.GOOGLE_WEB_CLIENT_ID || '').trim();
  return isPlaceholderClientId(raw) ? '' : raw;
}

function getAllowedGoogleClientIds() {
  const ids = new Set();
  const webId = getGoogleWebClientId();
  if (webId) ids.add(webId);

  const extras = String(process.env.GOOGLE_ALLOWED_CLIENT_IDS || '').trim();
  if (extras) {
    extras
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item && !isPlaceholderClientId(item))
      .forEach((item) => ids.add(item));
  }
  return Array.from(ids);
}

function isGoogleAuthConfigured() {
  return getAllowedGoogleClientIds().length > 0;
}

async function verifyGoogleIdToken(idToken) {
  const allowedIds = getAllowedGoogleClientIds();
  if (allowedIds.length === 0) {
    const err = new Error('Google Sign-In is not configured on the server yet. Please set GOOGLE_WEB_CLIENT_ID.');
    err.statusCode = 503;
    err.code = 'GOOGLE_AUTH_NOT_CONFIGURED';
    throw err;
  }

  const token = typeof idToken === 'string' ? idToken.trim() : '';
  if (!token) {
    const err = new Error('Google ID token is required.');
    err.statusCode = 400;
    err.code = 'MISSING_ID_TOKEN';
    throw err;
  }

  let payload;
  try {
    const ticket = await oauthClient.verifyIdToken({
      idToken: token,
      audience: allowedIds,
    });
    payload = ticket.getPayload();
  } catch (verifyErr) {
    console.warn('[GoogleAuth] ID token verification failed:', verifyErr?.message || verifyErr);
    const err = new Error('Invalid or expired Google sign-in token. Please try again.');
    err.statusCode = 401;
    err.code = 'INVALID_GOOGLE_TOKEN';
    throw err;
  }

  if (!payload || !payload.sub || !payload.email) {
    const err = new Error('Google account email could not be verified.');
    err.statusCode = 401;
    err.code = 'GOOGLE_EMAIL_MISSING';
    throw err;
  }

  if (payload.email_verified !== true) {
    const err = new Error('Your Google email address must be verified before signing in.');
    err.statusCode = 403;
    err.code = 'GOOGLE_EMAIL_UNVERIFIED';
    throw err;
  }

  return {
    googleId: String(payload.sub).trim(),
    email: String(payload.email).trim().toLowerCase(),
    name: String(payload.name || payload.given_name || '').trim(),
    picture: String(payload.picture || '').trim(),
  };
}

module.exports = {
  getGoogleWebClientId,
  getAllowedGoogleClientIds,
  isGoogleAuthConfigured,
  verifyGoogleIdToken,
};

