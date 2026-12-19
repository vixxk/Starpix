export const DEFAULT_DATE_FILTER = {
  mode: 'all', // 'all' | 'single' | 'range'
  date: '',
  from: '',
  to: '',
};

export function toLocalIsoDate(d = new Date()) {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function hasActiveDateFilter(filter) {
  if (!filter || filter.mode === 'all') return false;
  if (filter.mode === 'single') return Boolean(filter.date);
  if (filter.mode === 'range') return Boolean(filter.from || filter.to);
  return false;
}

/**
 * Convert a DateFilterBar state into API query parameters (including browser tzOffset).
 */
export function getDateFilterParams(filter) {
  if (!hasActiveDateFilter(filter)) return {};
  const tzOffset = new Date().getTimezoneOffset();
  if (filter.mode === 'single' && filter.date) {
    return { date: filter.date, tzOffset };
  }
  const params = { tzOffset };
  if (filter.from) params.from = filter.from;
  if (filter.to) params.to = filter.to;
  return params;
}

/**
 * Client-side predicate matching an ISO timestamp / Date against a DateFilterBar state.
 */
export function matchesDateFilter(value, filter) {
  if (!hasActiveDateFilter(filter)) return true;
  if (!value) return false;
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return false;
  const itemIso = toLocalIsoDate(dt);

  if (filter.mode === 'single' && filter.date) {
    return itemIso === filter.date;
  }
  if (filter.mode === 'range') {
    const start = filter.from && filter.to && filter.from > filter.to ? filter.to : filter.from;
    const end = filter.from && filter.to && filter.from > filter.to ? filter.from : filter.to;
    if (start && itemIso < start) return false;
    if (end && itemIso > end) return false;
    return true;
  }
  return true;
}

function formatPrettyDate(isoStr) {
  if (!isoStr || !/^\d{4}-\d{2}-\d{2}$/.test(isoStr)) return isoStr || '';
  const [y, m, d] = isoStr.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateFilterSummary(filter) {
  if (!hasActiveDateFilter(filter)) return 'All Dates';
  if (filter.mode === 'single' && filter.date) {
    return formatPrettyDate(filter.date);
  }
  if (filter.from && filter.to) {
    if (filter.from === filter.to) return formatPrettyDate(filter.from);
    return `${formatPrettyDate(filter.from)} → ${formatPrettyDate(filter.to)}`;
  }
  if (filter.from) return `From ${formatPrettyDate(filter.from)}`;
  if (filter.to) return `Until ${formatPrettyDate(filter.to)}`;
  return 'All Dates';
}

