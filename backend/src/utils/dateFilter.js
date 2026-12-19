const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function parseDayBound(dateStr, isEnd, tzOffsetMinutes) {
  if (typeof dateStr !== 'string') return null;
  const trimmed = dateStr.trim();
  if (!ISO_DATE_RE.test(trimmed)) return null;

  const [year, month, day] = trimmed.split('-').map(Number);
  if (!year || !month || !day || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }

  const h = isEnd ? 23 : 0;
  const m = isEnd ? 59 : 0;
  const s = isEnd ? 59 : 0;
  const ms = isEnd ? 999 : 0;

  if (tzOffsetMinutes !== null && Number.isFinite(tzOffsetMinutes)) {
    // JS Date.getTimezoneOffset() returns (UTC - local) in minutes, e.g. -330 for IST (+05:30).
    // Converting local wall time to UTC epoch: Date.UTC(...) + tzOffsetMinutes * 60_000
    return new Date(Date.UTC(year, month - 1, day, h, m, s, ms) + tzOffsetMinutes * 60 * 1000);
  }

  return new Date(year, month - 1, day, h, m, s, ms);
}

/**
 * Parse `date` (single custom day) or `from`/`to` (inclusive range) from query params.
 * Returns { start: Date|null, end: Date|null } or null when no valid date filter is provided.
 */
function parseDateRange(query = {}) {
  const rawTz = query.tzOffset;
  const parsedTz =
    rawTz !== undefined && rawTz !== null && rawTz !== ''
      ? Number(rawTz)
      : null;
  // Clamp plausible timezone offsets (-14h to +14h)
  const tzOffsetMinutes =
    parsedTz !== null && Number.isFinite(parsedTz) && parsedTz >= -840 && parsedTz <= 840
      ? parsedTz
      : null;

  const singleDate = typeof query.date === 'string' ? query.date.trim() : '';
  if (singleDate && ISO_DATE_RE.test(singleDate)) {
    const start = parseDayBound(singleDate, false, tzOffsetMinutes);
    const end = parseDayBound(singleDate, true, tzOffsetMinutes);
    if (start && end) return { start, end };
  }

  const fromStr = typeof query.from === 'string' ? query.from.trim() : '';
  const toStr = typeof query.to === 'string' ? query.to.trim() : '';
  const start = fromStr ? parseDayBound(fromStr, false, tzOffsetMinutes) : null;
  const end = toStr ? parseDayBound(toStr, true, tzOffsetMinutes) : null;

  if (!start && !end) return null;

  // Guard against inverted ranges
  if (start && end && start > end) {
    return {
      start: parseDayBound(toStr, false, tzOffsetMinutes),
      end: parseDayBound(fromStr, true, tzOffsetMinutes),
    };
  }

  return { start, end };
}

/**
 * Build a MongoDB range condition object `{ $gte, $lte }` or null.
 */
function buildDateRangeCondition(query = {}) {
  const range = parseDateRange(query);
  if (!range) return null;
  const cond = {};
  if (range.start) cond.$gte = range.start;
  if (range.end) cond.$lte = range.end;
  return Object.keys(cond).length > 0 ? cond : null;
}

/**
 * Build a MongoDB query snippet `{ [field]: { $gte, $lte } }` or `{}`.
 */
function buildDateQuery(query = {}, field = 'createdAt') {
  const cond = buildDateRangeCondition(query);
  return cond ? { [field]: cond } : {};
}

module.exports = {
  parseDateRange,
  buildDateRangeCondition,
  buildDateQuery,
};

