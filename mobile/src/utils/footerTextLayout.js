const REF_WIDTH = 720;
const REF_HEIGHT = 1280;

const SAFE_BOX_STANDARD = Object.freeze({
  left: 284,
  top: 1200,
  width: 416,
  height: 72,
});

const SAFE_BOX_FOOTER3 = Object.freeze({
  left: 286,
  top: 1212,
  width: 414,
  height: 64,
});

const SAFE_BOX_FESTIVE = Object.freeze({
  left: 312,
  top: 1184,
  width: 376,
  height: 74,
});

const OPTICAL_CENTER_X = 468;
const MAX_FOOTER_FONT_REF = 54;
const MIN_SINGLE_LINE_FONT_REF = 18;
const MAX_TWO_LINE_FONT_REF = 26;
const MIN_TWO_LINE_FONT_REF = 12;
const WRAP_CHAR_THRESHOLD = 28;

const DARK_COLORS = new Set([
  '#000000',
  '#000',
  'black',
  '#111827',
  '#1a1a1a',
  '#1e293b',
  '#0f172a',
  '#1c1917',
  '#3b1d0a',
  '#451a03',
  '#7f1d1d',
  '#14532d',
]);

export function isDarkFooterTextColor(color) {
  return DARK_COLORS.has(String(color || '').trim().toLowerCase());
}

export function isFestiveFooterObj(footer) {
  const haystack = `${footer?.id || ''} ${footer?._id || ''} ${footer?.name || ''} ${footer?.asset || ''} ${footer?.videoAsset || ''}`.toLowerCase();
  return /xmas_footer|ny_footer|christmas|new[\s_-]*year/.test(haystack);
}

export function getTargetFontSizeByCharCount(
  text,
  maxFontSize = MAX_FOOTER_FONT_REF,
  minFontSize = MIN_SINGLE_LINE_FONT_REF
) {
  const charCount = Array.from(String(text || '').trim()).length;
  if (charCount <= 6) return maxFontSize;
  if (charCount <= 12) {
    return Math.max(minFontSize, Math.round(maxFontSize - (charCount - 6) * 2.1));
  }
  const sizeAt12 = Math.round(maxFontSize - 6 * 2.1);
  const raw = Math.round(sizeAt12 - (charCount - 12) * 1.45);
  return Math.max(minFontSize, Math.min(maxFontSize, raw));
}

export function splitIntoTwoBalancedLines(text) {
  const clean = String(text || '').trim().replace(/\s+/g, ' ');
  if (!clean) return [clean];
  const words = clean.split(' ').filter(Boolean);
  if (words.length >= 2) {
    let bestIdx = 1;
    let bestDiff = Infinity;
    for (let i = 1; i < words.length; i++) {
      const l1 = Array.from(words.slice(0, i).join(' ')).length;
      const l2 = Array.from(words.slice(i).join(' ')).length;
      const diff = Math.abs(l1 - l2);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestIdx = i;
      }
    }
    return [words.slice(0, bestIdx).join(' '), words.slice(bestIdx).join(' ')];
  }
  const chars = Array.from(clean);
  if (chars.length <= 2) return [clean];
  const mid = Math.ceil(chars.length / 2);
  return [chars.slice(0, mid).join(''), chars.slice(mid).join('')];
}

export function getFooterTextBoxRef(footer) {
  const haystack = `${footer?.id || ''} ${footer?._id || ''} ${footer?.name || ''} ${footer?.asset || ''} ${footer?.videoAsset || ''}`.toLowerCase();
  if (isFestiveFooterObj(footer)) return SAFE_BOX_FESTIVE;
  if (/footer[_ -]?3|468ce1c5/.test(haystack)) return SAFE_BOX_FOOTER3;
  return SAFE_BOX_STANDARD;
}

/**
 * Mirrors backend videoRenderingService.js footer layout & dynamic character-count
 * font sizing in normalized cardWidth/cardHeight coordinates so all phone sizes
 * and modal thumbnails match the exported image/video.
 */
export function computeFooterNameLayout({
  text,
  footer,
  cardWidth,
  cardHeight,
  fontColor,
}) {
  const cleanText = String(text || '').trim().replace(/\s+/g, ' ');
  const safeW = Number(cardWidth) || 360;
  const safeH = Number(cardHeight) || 640;
  const refBox = getFooterTextBoxRef(footer);
  const scaleX = safeW / REF_WIDTH;
  const scaleY = safeH / REF_HEIGHT;
  const chars = Array.from(cleanText);
  const charCount = chars.length;
  const hasNonAscii = /[^\x00-\x7F]/.test(cleanText);

  const shouldWrap = charCount > WRAP_CHAR_THRESHOLD;
  const displayText = shouldWrap ? splitIntoTwoBalancedLines(cleanText).join('\n') : cleanText;

  // Use a symmetric box around the optical center (468px / 720) for short/medium names
  // so they sit naturally in the middle-left of the white area instead of under the photo ring.
  // Long / wrapped names expand to the full safe white strip width.
  const fullLeft = refBox.left;
  const fullRight = refBox.left + refBox.width;
  const symHalf = Math.min(OPTICAL_CENTER_X - fullLeft, fullRight - OPTICAL_CENTER_X);
  const useOpticalBox = !shouldWrap && charCount <= 18 && symHalf > 80;
  const boxRefLeft = useOpticalBox ? OPTICAL_CENTER_X - symHalf : fullLeft;
  const boxRefWidth = useOpticalBox ? symHalf * 2 : refBox.width;

  const refMaxFont = shouldWrap
    ? Math.max(MIN_TWO_LINE_FONT_REF, Math.min(MAX_TWO_LINE_FONT_REF, Math.floor(refBox.height * 0.44)))
    : Math.min(MAX_FOOTER_FONT_REF, Math.floor(refBox.height * 0.8));
  const refTargetFont = shouldWrap
    ? refMaxFont
    : Math.min(refMaxFont, getTargetFontSizeByCharCount(cleanText, MAX_FOOTER_FONT_REF, MIN_SINGLE_LINE_FONT_REF));

  // Match visual cap height across Latin/Indic scripts at all card widths (including small thumbnails)
  const fontSize = Math.max(6, refTargetFont * scaleX * 0.88);
  const isWhiteColor =
    !fontColor ||
    String(fontColor).trim().toUpperCase() === '#FFFFFF' ||
    String(fontColor).trim().toUpperCase() === '#FFF';
  const effectiveColor = isWhiteColor ? '#111827' : fontColor;

  return {
    left: boxRefLeft * scaleX,
    top: refBox.top * scaleY,
    width: boxRefWidth * scaleX,
    height: refBox.height * scaleY,
    fontSize,
    numberOfLines: shouldWrap ? 2 : 1,
    minimumFontScale: shouldWrap ? 0.5 : 0.55,
    displayText,
    effectiveColor,
    isDarkColor: isDarkFooterTextColor(effectiveColor),
    includeFontPadding: hasNonAscii,
    textAlign: 'center',
  };
}

