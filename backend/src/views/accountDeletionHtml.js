const { getWebHeader, getWebFooter, getCommonCss, escapeHtml, STATUSPIX_LOGO_URI } = require('./webLayout');
const { BRAND } = require('../config/brand');

const REASON_OPTIONS = [
  { value: 'No longer using the app', label: 'No longer using the app' },
  { value: 'Found an alternative service', label: 'Found an alternative service' },
  { value: 'Too many technical issues or bugs', label: 'Too many technical issues or bugs' },
  { value: 'Privacy or data concerns', label: 'Privacy or data concerns' },
  { value: 'Switching Google accounts', label: 'Switching Google accounts' },
  { value: 'Other', label: 'Other (Please specify)' },
];

const renderAccountDeletionPage = (req, res, options = {}) => {
  const {
    error = '',
    user = null,
    token = '',
    googleClientId = '',
    reason = 'No longer using the app',
    otherReason = '',
    details = '',
    deletedEmail = '',
    deletedViaGoogle = false,
  } = options;

  const safeToken = escapeHtml(token);
  const safeError = escapeHtml(error);
  const safeReason = String(reason || 'No longer using the app');
  const safeOtherReason = escapeHtml(otherReason);
  const safeDetails = escapeHtml(details);
  const safeDeletedEmail = escapeHtml(deletedEmail);
  const safeGoogleClientId = escapeHtml(googleClientId);
  const safeUserName = escapeHtml(user?.name || BRAND.defaultUserName);
  const safeUserEmail = escapeHtml(user?.email || '');
  const safeUserInitial = escapeHtml((user?.name || user?.email || 'U').trim().charAt(0).toUpperCase() || 'U');
  const safeTokenQuery = token ? `?token=${encodeURIComponent(token)}` : '';

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=5.0">
  <title>Account &amp; Data Deletion Portal | ${BRAND.name}</title>
  <link rel="icon" type="image/png" href="${STATUSPIX_LOGO_URI}">
  <link rel="shortcut icon" href="${STATUSPIX_LOGO_URI}" type="image/png">
  <link rel="apple-touch-icon" href="${STATUSPIX_LOGO_URI}">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:ital,wght@0,400;0,500;0,600;0,700;0,800;1,500&display=swap" rel="stylesheet">
  ${googleClientId ? '<script src="https://accounts.google.com/gsi/client" async defer></script>' : ''}
  <style>
    ${getCommonCss()}

    .portal-wrapper {
      max-width: 580px;
      margin: 0 auto;
      width: 100%;
    }

    .deletion-card {
      background-color: #FFFFFF;
      border: 1px solid #F7E3D0;
      border-radius: 24px;
      padding: clamp(24px, 4vw, 36px) clamp(18px, 4vw, 32px);
      box-shadow: 0 20px 40px rgba(43, 24, 10, 0.07);
    }

    .deletion-badge-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      background: #FEF2F2;
      border: 1px solid #FECACA;
      color: #DC2626;
      font-size: 11.5px;
      font-weight: 700;
      padding: 4px 12px;
      border-radius: 20px;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      margin-bottom: 12px;
    }

    h1.deletion-title {
      font-size: clamp(20px, 3vw, 24px);
      font-weight: 800;
      color: #221608;
      letter-spacing: -0.4px;
      margin-bottom: 8px;
      line-height: 1.25;
    }

    .subtext {
      font-size: clamp(13.5px, 1.8vw, 14.5px);
      line-height: 1.6;
      color: #8A7A68;
      margin-bottom: 24px;
      font-weight: 500;
    }

    .user-card {
      background-color: #FFF1E4;
      border: 1px solid #F0CDAF;
      border-radius: 16px;
      padding: 16px 18px;
      margin-bottom: 24px;
      display: flex;
      align-items: center;
      gap: 14px;
      flex-wrap: wrap;
    }

    .user-avatar {
      width: 46px;
      height: 46px;
      border-radius: 50%;
      background: linear-gradient(135deg, #F97316, #EA580C);
      color: #FFFFFF;
      font-size: 20px;
      font-weight: 800;
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 4px 12px rgba(249, 115, 22, 0.25);
      flex-shrink: 0;
    }

    .user-info { flex: 1; min-width: 140px; }

    .user-name {
      font-size: 16px;
      font-weight: 700;
      color: #221608;
    }

    .user-email {
      font-size: 13.5px;
      color: #8A7A68;
      margin-top: 2px;
      font-weight: 500;
      word-break: break-all;
    }

    .verified-pill {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-size: 11px;
      font-weight: 700;
      background: #16A34A;
      color: #FFFFFF;
      padding: 4px 10px;
      border-radius: 12px;
      white-space: nowrap;
    }

    .notice-box {
      background-color: #FFF9F3;
      border-left: 4px solid #F97316;
      border-radius: 12px;
      padding: 16px 18px;
      margin-bottom: 24px;
      font-size: 13.5px;
      line-height: 1.6;
      color: #524434;
      border-top: 1px solid #F7E3D0;
      border-right: 1px solid #F7E3D0;
      border-bottom: 1px solid #F7E3D0;
    }

    .notice-box strong { color: #221608; }
    .notice-box ul { margin-top: 8px; margin-left: 18px; }
    .notice-box li { margin-bottom: 4px; }

    .alert-error, .alert-info {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      padding: 14px 16px;
      border-radius: 12px;
      font-size: 13.5px;
      font-weight: 600;
      margin-bottom: 20px;
      line-height: 1.5;
    }

    .alert-icon {
      flex-shrink: 0;
      margin-top: 1px;
    }

    .alert-error {
      background-color: #FEF2F2;
      border: 1px solid #FCA5A5;
      color: #DC2626;
    }

    .alert-info {
      background-color: #EFF6FF;
      border: 1px solid #BFDBFE;
      color: #1D4ED8;
    }

    .alert-success {
      background-color: #F0FDF4;
      border: 1px solid #86EFAC;
      color: #166534;
      padding: 24px;
      border-radius: 16px;
      font-size: 14.5px;
      line-height: 1.6;
      margin-bottom: 20px;
      text-align: center;
    }

    .success-icon {
      width: 56px;
      height: 56px;
      background: #DCFCE7;
      color: #16A34A;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      margin: 0 auto 16px auto;
    }

    .form-group {
      margin-bottom: 20px;
    }

    label {
      display: block;
      font-size: 13px;
      font-weight: 700;
      color: #221608;
      margin-bottom: 8px;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }

    input[type="text"], select, textarea {
      width: 100%;
      padding: 14px 16px;
      background-color: #FFF9F3;
      border: 1px solid #F0CDAF;
      border-radius: 12px;
      font-family: inherit;
      font-size: 14.5px;
      color: #221608;
      transition: all 0.2s ease;
      outline: none;
    }

    input[type="text"]:focus, select:focus, textarea:focus {
      border-color: #EA580C;
      background-color: #FFFFFF;
      box-shadow: 0 0 0 3px rgba(234, 88, 12, 0.15);
    }

    .google-verify-box {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 12px;
      padding: 18px;
      background-color: #FFF9F3;
      border: 1px dashed #F0CDAF;
      border-radius: 14px;
      text-align: center;
    }

    .google-verify-hint {
      font-size: 13px;
      color: #615243;
      line-height: 1.5;
    }

    .btn-delete {
      width: 100%;
      padding: 16px;
      background: linear-gradient(135deg, #EF4444, #DC2626);
      color: #FFFFFF;
      border: none;
      border-radius: 14px;
      font-family: inherit;
      font-size: 15px;
      font-weight: 700;
      cursor: pointer;
      box-shadow: 0 8px 20px rgba(220, 38, 38, 0.25);
      transition: all 0.2s ease;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
    }

    .btn-delete:hover:not(:disabled) {
      background: linear-gradient(135deg, #DC2626, #B91C1C);
      transform: translateY(-1px);
      box-shadow: 0 10px 24px rgba(220, 38, 38, 0.35);
    }

    .btn-home {
      width: 100%;
      padding: 15px;
      background: linear-gradient(135deg, #F97316, #EA580C);
      color: #FFFFFF;
      border: none;
      border-radius: 14px;
      font-family: inherit;
      font-size: 15px;
      font-weight: 700;
      cursor: pointer;
      box-shadow: 0 8px 20px rgba(249, 115, 22, 0.25);
      transition: all 0.2s ease;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      text-decoration: none;
    }

    /* Modal Overlay */
    .modal-overlay {
      position: fixed;
      top: 0; left: 0; right: 0; bottom: 0;
      background-color: rgba(34, 22, 8, 0.6);
      backdrop-filter: blur(4px);
      display: none;
      align-items: center;
      justify-content: center;
      z-index: 1000;
      padding: 16px;
    }

    .modal-overlay.active { display: flex; }

    .modal-dialog {
      background: #FFFFFF;
      border-radius: 20px;
      max-width: 440px;
      width: 100%;
      padding: 28px 24px;
      box-shadow: 0 24px 48px rgba(0, 0, 0, 0.2);
      border: 1px solid #F7E3D0;
      text-align: center;
    }

    .modal-icon-wrap {
      width: 56px;
      height: 56px;
      border-radius: 50%;
      background: #FEF2F2;
      color: #DC2626;
      display: flex;
      align-items: center;
      justify-content: center;
      margin: 0 auto 16px auto;
    }

    .modal-title {
      font-size: 19px;
      font-weight: 800;
      color: #221608;
      margin-bottom: 10px;
    }

    .modal-message {
      font-size: 14px;
      color: #615243;
      line-height: 1.55;
      margin-bottom: 24px;
    }

    .modal-actions { display: flex; gap: 12px; }

    .btn-modal-cancel {
      flex: 1;
      padding: 13px;
      background: #FFF9F3;
      border: 1px solid #F0CDAF;
      border-radius: 12px;
      color: #524434;
      font-family: inherit;
      font-weight: 700;
      font-size: 14px;
      cursor: pointer;
    }

    .btn-modal-confirm {
      flex: 1;
      padding: 13px;
      background: #DC2626;
      border: none;
      border-radius: 12px;
      color: #FFFFFF;
      font-family: inherit;
      font-weight: 700;
      font-size: 14px;
      cursor: pointer;
    }
  </style>
</head>
<body>
  ${getWebHeader('delete')}

  <main class="site-main">
    <div class="portal-wrapper">
      <div class="deletion-card">
        <span class="deletion-badge-pill">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4zm1 14h-2v-2h2v2zm0-4h-2V7h2v4z"/></svg>
          Data Safety &amp; Deletion
        </span>
        <h1 class="deletion-title">Account &amp; Data Deletion Portal</h1>
        <p class="subtext">
          In compliance with Google Play Data Safety policies, you can permanently delete your ${BRAND.name} account and all associated personal data using this self-service portal.
        </p>

        ${
          safeError
            ? `
          <div class="alert-error" role="alert">
            <svg class="alert-icon" width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z"/></svg>
            <span>${safeError}</span>
          </div>`
            : ''
        }

        ${
          deletedEmail
            ? `
          <div class="alert-success">
            <div class="success-icon">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>
            </div>
            <h3 style="margin-bottom: 8px; color: #166534; font-size: 18px; font-weight: 800;">Account Successfully Deleted</h3>
            <p>
              Your account registered under <strong>${safeDeletedEmail}</strong> has been ${deletedViaGoogle ? 'verified via Google and ' : ''}permanently deleted along with all personal profile data and creations. If you wish to use ${BRAND.name} again in the future, you can sign in with Google to start fresh.
            </p>
          </div>
          <div style="text-align: center; margin-top: 24px;">
            <a href="/" class="btn-home">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z"/></svg>
              <span>Return to Home</span>
            </a>
          </div>
        `
            : `
          ${
            user && token
              ? `
            <div class="user-card">
              <div class="user-avatar">${safeUserInitial}</div>
              <div class="user-info">
                <div class="user-name">${safeUserName}</div>
                <div class="user-email">${safeUserEmail}</div>
              </div>
              <span class="verified-pill">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>
                App Session Verified
              </span>
            </div>
          `
              : ''
          }

          <div class="notice-box">
            <strong>What happens when your account is deleted?</strong>
            <ul>
              <li>Your personal profile (name, Google email, profile photo, and saved frames) will be permanently erased.</li>
              <li>All your saved creations, rendered festival posts, and video reels will be purged.</li>
              <li>Any remaining VIP subscription access or AI credits will be immediately forfeited.</li>
              <li>This action is irreversible and cannot be recovered.</li>
            </ul>
          </div>

          <form id="deleteForm" method="POST" action="/delete-account${safeTokenQuery}">
            <div class="form-group">
              <label for="reason">Reason for Leaving (Required)</label>
              <select id="reason" name="reason" required>
                ${REASON_OPTIONS.map(
                  (opt) =>
                    `<option value="${escapeHtml(opt.value)}"${safeReason === opt.value ? ' selected' : ''}>${escapeHtml(opt.label)}</option>`
                ).join('')}
              </select>
            </div>

            <div class="form-group" id="otherReasonWrap" style="display: ${safeReason === 'Other' ? 'block' : 'none'};">
              <label for="otherReason">Please specify your reason</label>
              <input
                type="text"
                id="otherReason"
                name="otherReason"
                placeholder="Tell us why you are deleting your account"
                maxlength="200"
                value="${safeOtherReason}"
              />
            </div>

            <div class="form-group">
              <label for="details">Additional Feedback (Optional)</label>
              <textarea
                id="details"
                name="details"
                rows="3"
                placeholder="Help us improve ${BRAND.name} by sharing any feedback..."
              >${safeDetails}</textarea>
            </div>

            ${
              user && token
                ? `
              <input type="hidden" name="action" value="delete_with_token">
              <input type="hidden" name="token" value="${safeToken}">
              <button type="submit" id="triggerBtn" class="btn-delete">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>
                <span>Permanently Delete Account</span>
              </button>
            `
                : googleClientId
                ? `
              <input type="hidden" name="action" value="delete_with_google">
              <input type="hidden" name="credential" id="googleCredentialInput" value="">
              <div class="google-verify-box">
                <p class="google-verify-hint">
                  Sign in with the Google account linked to your ${BRAND.name} profile to confirm ownership and permanently delete your account.
                </p>
                <div
                  id="g_id_onload"
                  data-client_id="${safeGoogleClientId}"
                  data-callback="handleGoogleDeleteCredential"
                  data-auto_prompt="false"
                ></div>
                <div
                  class="g_id_signin"
                  data-type="standard"
                  data-size="large"
                  data-theme="outline"
                  data-text="continue_with"
                  data-shape="pill"
                  data-logo_alignment="left"
                ></div>
              </div>
            `
                : `
              <div class="alert-info" role="status">
                <svg class="alert-icon" width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z"/></svg>
                <span>Web Google Sign-In is currently being configured. You can delete your account immediately inside the ${BRAND.name} app via <strong>Settings &rarr; Delete Account</strong>, or email <a href="mailto:${BRAND.supportEmail}" style="color:#1D4ED8; font-weight:700;">${BRAND.supportEmail}</a>.</span>
              </div>
            `
            }
          </form>
        `
        }
      </div>
    </div>
  </main>

  <div id="confirmModal" class="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="confirmModalTitle">
    <div class="modal-dialog">
      <div class="modal-icon-wrap">
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>
          <line x1="12" y1="9" x2="12" y2="13"/>
          <line x1="12" y1="17" x2="12.01" y2="17"/>
        </svg>
      </div>
      <h2 id="confirmModalTitle" class="modal-title">Confirm Account Deletion</h2>
      <p class="modal-message">
        Are you sure you want to permanently delete your ${BRAND.name} account${safeUserEmail ? ` (<strong>${safeUserEmail}</strong>)` : ''}? All profile information, saved creations, and favorites will be permanently erased. <strong>This action cannot be undone.</strong>
      </p>
      <div class="modal-actions">
        <button type="button" id="cancelModalBtn" class="btn-modal-cancel">Cancel</button>
        <button type="button" id="confirmModalBtn" class="btn-modal-confirm">Yes, Delete Account</button>
      </div>
    </div>
  </div>

  ${getWebFooter()}

  <script>
    window.handleGoogleDeleteCredential = function(response) {
      const credInput = document.getElementById('googleCredentialInput');
      const reasonSelect = document.getElementById('reason');
      const otherReasonInput = document.getElementById('otherReason');
      const confirmModal = document.getElementById('confirmModal');
      if (!response || !response.credential || !credInput) return;

      if (reasonSelect && reasonSelect.value === 'Other') {
        const customVal = (otherReasonInput ? otherReasonInput.value : '').trim();
        if (!customVal) {
          alert('Please specify your reason for account deletion before continuing with Google.');
          if (otherReasonInput) otherReasonInput.focus();
          return;
        }
      }

      credInput.value = response.credential;
      if (confirmModal) {
        confirmModal.classList.add('active');
      } else {
        document.getElementById('deleteForm').submit();
      }
    };

    document.addEventListener('DOMContentLoaded', function() {
      const deleteForm = document.getElementById('deleteForm');
      const confirmModal = document.getElementById('confirmModal');
      const cancelModalBtn = document.getElementById('cancelModalBtn');
      const confirmModalBtn = document.getElementById('confirmModalBtn');
      const reasonSelect = document.getElementById('reason');
      const otherReasonWrap = document.getElementById('otherReasonWrap');
      const otherReasonInput = document.getElementById('otherReason');
      const triggerBtn = document.getElementById('triggerBtn');
      let formIsConfirmed = false;

      function updateButtonState() {
        if (!reasonSelect) return;
        const isOther = reasonSelect.value === 'Other';
        if (otherReasonWrap) otherReasonWrap.style.display = isOther ? 'block' : 'none';
        if (!triggerBtn) return;
        const disabled = isOther && !(otherReasonInput ? otherReasonInput.value : '').trim();
        triggerBtn.disabled = disabled;
        triggerBtn.style.opacity = disabled ? '0.5' : '1';
        triggerBtn.style.cursor = disabled ? 'not-allowed' : 'pointer';
      }

      if (reasonSelect) reasonSelect.addEventListener('change', updateButtonState);
      if (otherReasonInput) otherReasonInput.addEventListener('input', updateButtonState);
      updateButtonState();

      if (deleteForm) {
        deleteForm.addEventListener('submit', function(e) {
          if (formIsConfirmed) return true;
          e.preventDefault();
          if (reasonSelect && reasonSelect.value === 'Other' && !(otherReasonInput ? otherReasonInput.value : '').trim()) {
            alert('Please specify your reason for account deletion.');
            if (otherReasonInput) otherReasonInput.focus();
            return false;
          }
          if (confirmModal) {
            confirmModal.classList.add('active');
          } else {
            formIsConfirmed = true;
            deleteForm.submit();
          }
        });
      }

      if (cancelModalBtn && confirmModal) {
        cancelModalBtn.addEventListener('click', function() {
          confirmModal.classList.remove('active');
        });
      }

      if (confirmModal) {
        confirmModal.addEventListener('click', function(e) {
          if (e.target === confirmModal) confirmModal.classList.remove('active');
        });
      }

      if (confirmModalBtn && deleteForm) {
        confirmModalBtn.addEventListener('click', function() {
          formIsConfirmed = true;
          confirmModalBtn.textContent = 'Deleting Account...';
          confirmModalBtn.style.opacity = '0.7';
          confirmModalBtn.style.pointerEvents = 'none';
          deleteForm.submit();
        });
      }

      document.addEventListener('keydown', function(e) {
        if (e.key === 'Escape' && confirmModal && confirmModal.classList.contains('active')) {
          confirmModal.classList.remove('active');
        }
      });
    });
  </script>
</body>
</html>`;

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(html);
};

module.exports = { renderAccountDeletionPage };
