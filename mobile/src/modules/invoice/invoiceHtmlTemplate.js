import { BRAND } from '../../constants/brand';

export const inr = (n) =>
  '₹' + Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const fmtDate = (iso) => {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) +
    ' · ' + d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
};

export function generateInvoiceHtml({
  user,
  purchase,
  template,
  templateName,
  headerSub = 'VIP SUBSCRIPTION',
  itemSub = '',
  providerLabel = 'Google Play',
  orderId = null,
  assetUrl = null,
  freeLabel = 'COMPLIMENTARY · NO CHARGE',
  userEmail = '',
  transactionId,
  invoiceNo,
  displayPhone,
  userId,
  amount,
  taxable,
  cgst,
  sgst,
}) {
  const status = String(purchase?.status || 'successful').toLowerCase();
  const statusBg = status === 'successful' ? '#DCFCE7' : status === 'pending' ? '#FEF3C7' : '#FEE2E2';
  const statusBorder = status === 'successful' ? '#15803D' : status === 'pending' ? '#D97706' : '#DC2626';
  const statusFg = status === 'successful' ? '#14532D' : status === 'pending' ? '#78350F' : '#7F1D1D';
  const resolvedSub = itemSub || purchase?.productId || 'Subscription Plan';
  return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8" />
      <title>${BRAND.name} Tax Invoice</title>
      <style>
        @import url('https://fonts.googleapis.com/css2?family=Outfit:wght@400;600;700;800&display=swap');
        body {
          font-family: 'Outfit', -apple-system, BlinkMacSystemFont, sans-serif;
          margin: 0;
          padding: 30px;
          color: #17120C;
          background-color: #FBF9F4;
        }
        .invoice-box {
          max-width: 800px;
          margin: auto;
          padding: 32px;
          border: 3px solid #17120C;
          background: #FFFFFF;
          box-shadow: 6px 6px 0px #17120C;
        }
        .header-table {
          width: 100%;
          border-collapse: collapse;
          margin-bottom: 24px;
        }
        .brand-badge {
          display: inline-block;
          width: 44px;
          height: 44px;
          background-color: #FF5500;
          border: 2px solid #17120C;
          color: #FFFFFF;
          font-weight: 800;
          font-size: 24px;
          text-align: center;
          line-height: 44px;
          margin-right: 12px;
        }
        .brand-title {
          font-size: 24px;
          font-weight: 800;
          letter-spacing: 1px;
          color: #17120C;
          display: inline-block;
          vertical-align: middle;
        }
        .brand-sub {
          font-size: 10px;
          font-weight: 700;
          letter-spacing: 2px;
          color: #FF5500;
          text-transform: uppercase;
          margin-top: 2px;
        }
        .invoice-title-cell {
          text-align: right;
          vertical-align: top;
        }
        .invoice-title {
          font-size: 26px;
          font-weight: 800;
          color: #17120C;
          letter-spacing: 1px;
        }
        .invoice-sub {
          font-size: 11px;
          font-weight: 700;
          color: #666;
          letter-spacing: 1px;
        }
        .meta-grid {
          display: flex;
          justify-content: space-between;
          margin-bottom: 20px;
          padding-top: 16px;
          border-top: 2px solid #17120C;
        }
        .meta-col {
          width: 48%;
        }
        .meta-label {
          font-size: 11px;
          font-weight: 700;
          color: #666;
          letter-spacing: 1px;
          text-transform: uppercase;
          margin-bottom: 4px;
        }
        .meta-value {
          font-size: 14px;
          font-weight: 700;
          color: #17120C;
        }
        .meta-small {
          font-size: 12px;
          color: #555;
          margin-top: 2px;
        }
        .uid-box {
          background: #F5F1E8;
          border: 2px solid #17120C;
          padding: 10px 14px;
          margin-bottom: 20px;
          display: flex;
          justify-content: space-between;
          align-items: center;
        }
        .items-table {
          width: 100%;
          border-collapse: collapse;
          margin-bottom: 20px;
        }
        .items-table th {
          background: #17120C;
          color: #FFFFFF;
          font-size: 12px;
          font-weight: 700;
          letter-spacing: 1px;
          text-transform: uppercase;
          padding: 10px 14px;
          text-align: left;
        }
        .items-table td {
          border-bottom: 2px solid #17120C;
          padding: 14px;
          font-size: 14px;
          color: #17120C;
        }
        .text-right {
          text-align: right !important;
        }
        .text-center {
          text-align: center !important;
        }
        .totals-table {
          width: 280px;
          margin-left: auto;
          border-collapse: collapse;
          margin-bottom: 24px;
        }
        .totals-table td {
          padding: 6px 12px;
          font-size: 13px;
        }
        .totals-table .total-row {
          background: #17120C;
          color: #FFFFFF;
          font-weight: 800;
          font-size: 16px;
        }
        .totals-table .total-row td {
          padding: 10px 12px;
        }
        .badge-success {
          display: inline-block;
          background: #DCFCE7;
          border: 1px solid #15803D;
          color: #14532D;
          font-size: 11px;
          font-weight: 700;
          padding: 3px 8px;
          border-radius: 4px;
          text-transform: uppercase;
        }
        .footer {
          margin-top: 24px;
          padding-top: 16px;
          border-top: 2px dashed #CCC;
          font-size: 11px;
          color: #777;
          text-align: center;
        }
      </style>
    </head>
    <body>
      <div class="invoice-box">
        <table class="header-table">
          <tr>
            <td class="logo-cell">
              <div class="brand-badge">S</div>
              <div style="display: inline-block; vertical-align: middle;">
                <div class="brand-title">${BRAND.upper}</div>
                <div class="brand-sub">DIGITAL STATUS PLATFORM</div>
              </div>
            </td>
            <td class="invoice-title-cell">
              <div class="invoice-title">TAX INVOICE</div>
              <div class="invoice-sub">${headerSub}</div>
            </td>
          </tr>
        </table>

        <div class="meta-grid">
          <div class="meta-col">
            <div class="meta-label">BILLED BY</div>
            <div class="meta-value">${BRAND.digitalMediaName}</div>
            <div class="meta-small">Mobile Status Platform</div>
            <div class="meta-small">${BRAND.supportEmail}</div>
          </div>
          <div class="meta-col">
            <div class="meta-label">BILLED TO</div>
            <div class="meta-value">${user?.name || BRAND.defaultUserName}</div>
            <div class="meta-small">${displayPhone}</div>
            ${userEmail ? `<div class="meta-small">${userEmail}</div>` : ''}
          </div>
        </div>

        <div class="uid-box">
          <span class="meta-label" style="margin:0;">USER ID (UID):</span>
          <span class="meta-value" style="font-size:12px; font-family:monospace;">${userId}</span>
        </div>

        <div class="meta-grid">
          <div class="meta-col">
            <div class="meta-label">INVOICE NO.</div>
            <div class="meta-value">${invoiceNo}</div>
          </div>
          <div class="meta-col">
            <div class="meta-label">ISSUE DATE & STATUS</div>
            <div class="meta-value">
              ${fmtDate(purchase?.createdAt)} &nbsp;
              <span class="badge-success" style="background:${statusBg};border-color:${statusBorder};color:${statusFg};">${status.toUpperCase()}</span>
            </div>
          </div>
        </div>

        <table class="items-table">
          <thead>
            <tr>
              <th>Description</th>
              <th class="text-center">Qty</th>
              <th class="text-right">Amount</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>
                <strong>${templateName}</strong><br/>
                <span style="font-size:12px; color:#666;">
                  ${resolvedSub}
                </span>
              </td>
              <td class="text-center">1</td>
              <td class="text-right">${inr(amount > 0 ? taxable : 0)}</td>
            </tr>
          </tbody>
        </table>

        ${amount > 0 && assetUrl ? `
          <div style="margin-bottom: 20px; padding: 12px; border: 2px solid #17120C; background: #F5F1E8; display: flex; align-items: center; gap: 14px;">
            <img src="${assetUrl}" style="width: 50px; height: 75px; object-fit: cover; border: 2px solid #17120C;" />
            <div>
              <span style="background: #FF5500; color: #FFFFFF; font-size: 9px; font-weight: 800; padding: 2px 6px; letter-spacing: 1px; text-transform: uppercase;">DIGITAL TEMPLATE ASSET</span>
              <div style="font-size: 13px; font-weight: 700; color: #17120C; margin-top: 4px;">${templateName}</div>
              <div style="font-size: 10px; color: #666; font-family: monospace; margin-top: 2px;">Ref: ${transactionId}</div>
            </div>
          </div>
        ` : ''}

        ${amount > 0 ? `
        <table class="totals-table">
          <tr>
            <td>Taxable Value:</td>
            <td class="text-right">${inr(taxable)}</td>
          </tr>
          <tr>
            <td>CGST @ 9%:</td>
            <td class="text-right">${inr(cgst)}</td>
          </tr>
          <tr>
            <td>SGST @ 9%:</td>
            <td class="text-right">${inr(sgst)}</td>
          </tr>
          <tr class="total-row">
            <td>${status === 'successful' ? 'TOTAL PAID:' : 'ORDER TOTAL:'}</td>
            <td class="text-right">${inr(amount)}</td>
          </tr>
        </table>
        ` : `
        <div style="margin-left:auto; width:280px; text-align:center; background:#DCFCE7; border:2px solid #15803D; color:#14532D; font-weight:800; font-size:12px; padding:12px; margin-bottom:24px;">
          ${freeLabel}
        </div>
        `}

        <div class="footer">
          This is an official computer-generated tax invoice for ${BRAND.name} digital status platform.<br/>
          Provider: ${providerLabel} · Transaction Ref: ${transactionId}${orderId ? ` · Order: ${orderId}` : ''} · Generated ${fmtDate(new Date().toISOString())}
        </div>
      </div>
    </body>
    </html>
  `;
}
