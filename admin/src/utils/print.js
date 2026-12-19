/**
 * Shared print trigger for print-ready documents (invoices, reports, filtered admin pages).
 *
 * - Default mode (`printDocument(onComplete)`): adds `body.printing-invoice` for
 *   `#invoice-print-area` / `#report-print-area` (backwards compatible).
 * - Page mode (`printDocument({ mode: 'page', orientation: 'landscape', onComplete })`):
 *   adds `body.printing-page` (and optional `body.print-landscape`) so the scoped
 *   `@media print` stylesheet in index.css hides app chrome and prints `#page-print-area`
 *   cleanly with unwrapped full-width tables.
 */
export function printDocument(optionsOrCallback) {
  const options =
    typeof optionsOrCallback === 'function'
      ? { onComplete: optionsOrCallback, mode: 'invoice' }
      : (optionsOrCallback || { mode: 'invoice' });

  const { mode = 'invoice', orientation = 'portrait', onComplete } = options;
  const bodyClass = mode === 'page' ? 'printing-page' : 'printing-invoice';
  const useLandscape = mode === 'page' && orientation === 'landscape';

  document.body.classList.add(bodyClass);
  if (useLandscape) {
    document.body.classList.add('print-landscape');
  }

  let finished = false;
  const endPrint = () => {
    if (finished) return;
    finished = true;
    document.body.classList.remove(bodyClass);
    document.body.classList.remove('print-landscape');
    window.removeEventListener('afterprint', endPrint);
    if (typeof onComplete === 'function') {
      onComplete();
    }
  };

  window.addEventListener('afterprint', endPrint);
  // Safety net in case afterprint never fires
  setTimeout(endPrint, 30000);
  setTimeout(() => window.print(), 60);
}

/**
 * Convenience wrapper for printing filtered admin listing pages in landscape A4.
 */
export function printFilteredPage(orientation = 'landscape') {
  printDocument({ mode: 'page', orientation });
}
