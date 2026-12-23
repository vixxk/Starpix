const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { execFile } = require('child_process');
const { promisify } = require('util');
const sharp = require('sharp');
const { v4: uuidv4 } = require('uuid');
const {
  uploadToS3WithKey,
  uploadFilePathToS3WithKey,
  getSignedDownloadUrl,
  saveLocally,
} = require('./s3Service');
const { BRAND } = require('../config/brand');

const execFileAsync = promisify(execFile);

const CANVAS_WIDTH = 720;
const CANVAS_HEIGHT = 1280;

const DEAD_CF_HOST = 'd3arutsevouzgm.cloudfront.net';
const S3_CANONICAL_HOST = 'starpix-media-production.s3.ap-south-1.amazonaws.com';
const UPLOADS_ROOT = path.resolve(__dirname, '../../uploads');
const MEDIA_CACHE_DIR = path.join(UPLOADS_ROOT, 'media-cache');

if (!fs.existsSync(MEDIA_CACHE_DIR)) {
  try {
    fs.mkdirSync(MEDIA_CACHE_DIR, { recursive: true });
  } catch (_) {}
}

// Bounded in-memory LRU caches to skip repeated disk reads & Sharp resizes
const mediaBufferCache = new Map(); // key -> { buf, size }
let mediaBufferCacheBytes = 0;
const MAX_MEDIA_CACHE_BYTES = 64 * 1024 * 1024; // 64 MB
const MAX_SINGLE_CACHE_ITEM = 8 * 1024 * 1024; // 8 MB (keep large videos on disk only)

const resizedFooterCache = new Map(); // key -> Buffer
const MAX_FOOTER_CACHE_ITEMS = 40;

const lruGet = (map, key) => {
  if (!map.has(key)) return undefined;
  const val = map.get(key);
  map.delete(key);
  map.set(key, val);
  return val;
};

const cacheMediaBuffer = (key, buf) => {
  if (!buf || buf.length > MAX_SINGLE_CACHE_ITEM) return;
  if (mediaBufferCache.has(key)) {
    mediaBufferCacheBytes -= mediaBufferCache.get(key).size;
    mediaBufferCache.delete(key);
  }
  while (mediaBufferCacheBytes + buf.length > MAX_MEDIA_CACHE_BYTES && mediaBufferCache.size > 0) {
    const oldestKey = mediaBufferCache.keys().next().value;
    mediaBufferCacheBytes -= mediaBufferCache.get(oldestKey).size;
    mediaBufferCache.delete(oldestKey);
  }
  mediaBufferCache.set(key, { buf, size: buf.length });
  mediaBufferCacheBytes += buf.length;
};

const cacheResizedFooter = (key, buf) => {
  if (!buf) return;
  if (resizedFooterCache.has(key)) {
    resizedFooterCache.delete(key);
  }
  while (resizedFooterCache.size >= MAX_FOOTER_CACHE_ITEMS) {
    const oldestKey = resizedFooterCache.keys().next().value;
    resizedFooterCache.delete(oldestKey);
  }
  resizedFooterCache.set(key, buf);
};

function getCacheKey(url) {
  return crypto.createHash('sha256').update(String(url)).digest('hex');
}

function normalizeRenderUrl(raw) {
  if (!raw || typeof raw !== 'string') return raw;
  let out = raw.trim();
  if (out.includes('/api/uploads/proxy-image')) {
    try {
      const parsed = new URL(out, 'http://localhost');
      const inner = parsed.searchParams.get('url');
      if (inner) out = inner;
    } catch (_) {}
  }
  if (out.includes(DEAD_CF_HOST)) {
    out = out.replace(DEAD_CF_HOST, S3_CANONICAL_HOST);
  }
  return out;
}

function resolveLocalUploadPath(urlOrPath) {
  if (!urlOrPath || typeof urlOrPath !== 'string') return null;
  if (urlOrPath.includes('/uploads/')) {
    const subPath = urlOrPath.substring(urlOrPath.indexOf('/uploads/') + '/uploads/'.length).split('?')[0];
    const candidate = path.resolve(UPLOADS_ROOT, subPath);
    if (candidate.startsWith(UPLOADS_ROOT + path.sep) && fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

function isValidMediaBytes(buf, contentType = '', expectedKind = 'any') {
  if (!buf || buf.length < 16) return false;
  const ct = String(contentType || '').toLowerCase();
  if (ct.includes('text/html') || ct.includes('application/json') || ct.includes('text/plain')) {
    return false;
  }
  const isJpeg = buf[0] === 0xff && buf[1] === 0xd8;
  const isPng = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  const isGif = buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46;
  const isWebp = buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP';
  const isMp4 = buf.length > 12 && buf.slice(4, 8).toString() === 'ftyp';
  const isWebm = buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3;

  if (expectedKind === 'image') {
    return isJpeg || isPng || isGif || isWebp || ct.startsWith('image/');
  }
  if (expectedKind === 'video') {
    return isMp4 || isWebm || ct.startsWith('video/');
  }
  return isJpeg || isPng || isGif || isWebp || isMp4 || isWebm || ct.startsWith('image/') || ct.startsWith('video/');
}

const isVideoMedia = (url) => {
  if (!url || typeof url !== 'string') return false;
  const clean = url.split('?')[0];
  return Boolean(clean.match(/\.(mp4|webm|mov|m4v)$/i) || clean.includes('/video/'));
};

const parseNorm = (val, def) => {
  if (typeof val !== 'number' || isNaN(val)) return def;
  return val > 3 ? val / 100 : val;
};

const buildLocalPublicUrl = (folder, fileName, req = null) => {
  let host = process.env.BASE_URL;
  if (!host && req) {
    const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
    const hostHeader = req.headers['x-forwarded-host'] || req.get('host');
    if (hostHeader) host = `${proto}://${hostHeader}`;
  }
  if (!host) {
    host = process.env.PORT ? `http://localhost:${process.env.PORT}` : 'http://localhost:5000';
  }
  return `${host}/uploads/${folder}/${fileName}`;
};

async function fetchWithRetry(url, headers = {}, retries = 2) {
  let lastErr = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const res = await fetch(url, { headers, signal: controller.signal });
      clearTimeout(timeout);
      if (res.ok) return res;
      lastErr = new Error(`HTTP ${res.status}`);
      if (res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429) {
        break;
      }
    } catch (err) {
      clearTimeout(timeout);
      lastErr = err;
    }
    if (attempt < retries) {
      await new Promise((r) => setTimeout(r, 250 * (attempt + 1)));
    }
  }
  throw lastErr || new Error(`Failed to fetch ${url}`);
}

/**
 * Single async ffprobe call returning width, height, duration, and audio presence in one subprocess.
 */
async function probeMediaInfo(filePath) {
  if (!filePath || !fs.existsSync(filePath)) {
    return { width: 0, height: 0, duration: null, hasAudio: false };
  }
  try {
    const { stdout } = await execFileAsync(
      'ffprobe',
      [
        '-v', 'error',
        '-print_format', 'json',
        '-show_format',
        '-show_streams',
        filePath,
      ],
      { timeout: 10000 }
    );
    const data = JSON.parse(stdout || '{}');
    const streams = Array.isArray(data.streams) ? data.streams : [];
    const videoStream = streams.find((s) => s.codec_type === 'video');
    const audioStream = streams.find((s) => s.codec_type === 'audio');
    const durRaw = parseFloat(data?.format?.duration || videoStream?.duration || '');
    return {
      width: videoStream?.width ? Number(videoStream.width) : 0,
      height: videoStream?.height ? Number(videoStream.height) : 0,
      duration: !isNaN(durRaw) && durRaw > 0 ? durRaw : null,
      hasAudio: Boolean(audioStream),
    };
  } catch (_) {
    return { width: 0, height: 0, duration: null, hasAudio: false };
  }
}

/**
 * Resolves a remote URL, data URI, or local path into a temp file path (using persistent disk cache).
 */
async function downloadToTemp(urlOrPath, tempDir, prefix = 'media') {
  if (!urlOrPath) return null;
  const normalized = normalizeRenderUrl(urlOrPath);

  const extMatch = typeof normalized === 'string' ? normalized.split('?')[0].match(/\.([a-zA-Z0-9]+)$/) : null;
  const ext = extMatch ? `.${extMatch[1].toLowerCase()}` : '.tmp';
  const destPath = path.join(tempDir, `${prefix}_${uuidv4()}${ext}`);

  const localUpload = resolveLocalUploadPath(normalized);
  if (localUpload) {
    // Return local disk path directly (zero copy for read-only FFmpeg/Sharp inputs!)
    return { path: localUpload, isTemp: false };
  }

  if (normalized.startsWith('http://') || normalized.startsWith('https://')) {
    const cacheKey = getCacheKey(normalized);
    const cachedFilePath = path.join(MEDIA_CACHE_DIR, `${cacheKey}${ext}`);

    if (fs.existsSync(cachedFilePath) && fs.statSync(cachedFilePath).size > 0) {
      // Return cached disk file directly (zero copy!)
      return { path: cachedFilePath, isTemp: false };
    }

    const res = await fetchWithRetry(normalized, { 'User-Agent': BRAND.renderUserAgent }, 2);
    const contentType = res.headers.get('content-type') || '';
    const arrayBuf = await res.arrayBuffer();
    const buf = Buffer.from(arrayBuf);
    if (!isValidMediaBytes(buf, contentType)) {
      throw new Error(`Invalid media received from ${normalized} (content-type: ${contentType})`);
    }

    // Write atomically to persistent cache and return it directly
    try {
      const tmpCache = `${cachedFilePath}.${uuidv4()}.tmp`;
      fs.writeFileSync(tmpCache, buf);
      fs.renameSync(tmpCache, cachedFilePath);
      return { path: cachedFilePath, isTemp: false };
    } catch (_) {
      fs.writeFileSync(destPath, buf);
      return { path: destPath, isTemp: true };
    }
  }

  if (normalized.startsWith('data:')) {
    const base64Data = normalized.split(',')[1];
    if (!base64Data) return null;
    fs.writeFileSync(destPath, Buffer.from(base64Data, 'base64'));
    return { path: destPath, isTemp: true };
  }

  if (!normalized.startsWith('file://') && !normalized.startsWith('content://') && fs.existsSync(normalized)) {
    return { path: normalized, isTemp: false };
  }

  return null;
}

/**
 * Reads a media source into a Buffer using LRU memory cache + validated disk cache.
 */
async function getMediaBuffer(urlOrPath, expectedKind = 'image') {
  if (!urlOrPath) return null;
  if (Buffer.isBuffer(urlOrPath)) return urlOrPath;
  const normalized = normalizeRenderUrl(urlOrPath);

  if (normalized.startsWith('data:')) {
    const base64Data = normalized.split(',')[1];
    if (!base64Data) return null;
    const buf = Buffer.from(base64Data, 'base64');
    return isValidMediaBytes(buf, normalized.slice(5).split(';')[0], expectedKind) ? buf : null;
  }

  const memKey = `${expectedKind}::${normalized}`;
  const memHit = lruGet(mediaBufferCache, memKey);
  if (memHit?.buf) {
    return memHit.buf;
  }

  const localUpload = resolveLocalUploadPath(normalized);
  if (localUpload) {
    try {
      const buf = fs.readFileSync(localUpload);
      if (isValidMediaBytes(buf, '', expectedKind)) {
        cacheMediaBuffer(memKey, buf);
        return buf;
      }
    } catch (e) {
      console.warn('[Renderer] Local upload read error:', e.message);
    }
  }

  if (normalized.startsWith('http://') || normalized.startsWith('https://')) {
    const extMatch = typeof normalized === 'string' ? normalized.split('?')[0].match(/\.([a-zA-Z0-9]+)$/) : null;
    const ext = extMatch ? `.${extMatch[1].toLowerCase()}` : '.tmp';
    const cacheKey = getCacheKey(normalized);
    const cachedFilePath = path.join(MEDIA_CACHE_DIR, `${cacheKey}${ext}`);

    if (fs.existsSync(cachedFilePath) && fs.statSync(cachedFilePath).size > 0) {
      try {
        const cachedBuf = fs.readFileSync(cachedFilePath);
        if (isValidMediaBytes(cachedBuf, '', expectedKind)) {
          cacheMediaBuffer(memKey, cachedBuf);
          return cachedBuf;
        }
        fs.unlinkSync(cachedFilePath);
      } catch (_) {}
    }

    try {
      const res = await fetchWithRetry(normalized, { 'User-Agent': BRAND.renderUserAgent }, 2);
      const contentType = res.headers.get('content-type') || '';
      const arrayBuf = await res.arrayBuffer();
      const buf = Buffer.from(arrayBuf);
      if (!isValidMediaBytes(buf, contentType, expectedKind)) {
        console.warn(`[Renderer] Rejected invalid ${expectedKind} from ${normalized} (ct=${contentType}, bytes=${buf.length})`);
        return null;
      }

      try {
        const tmpCache = `${cachedFilePath}.${uuidv4()}.tmp`;
        fs.writeFileSync(tmpCache, buf);
        fs.renameSync(tmpCache, cachedFilePath);
      } catch (_) {}
      cacheMediaBuffer(memKey, buf);
      return buf;
    } catch (fetchErr) {
      console.warn(`[Renderer] Failed to fetch ${expectedKind} from ${normalized}: ${fetchErr.message}`);
      return null;
    }
  }

  if (!normalized.startsWith('file://') && !normalized.startsWith('content://') && fs.existsSync(normalized)) {
    try {
      const buf = fs.readFileSync(normalized);
      if (isValidMediaBytes(buf, '', expectedKind)) {
        cacheMediaBuffer(memKey, buf);
        return buf;
      }
    } catch (_) {}
  }

  return null;
}

function getShapeMaskSvg(shape, w, h) {
  const minDim = Math.min(w, h);
  const heartPoints = `${w * 0.5},${h * 0.15} ${w * 0.65},0 ${w * 0.85},0 ${w},${h * 0.15} ${w},${h * 0.35} ${w * 0.5},${h * 0.90} 0,${h * 0.35} 0,${h * 0.15} ${w * 0.15},0 ${w * 0.35},0`;
  const diamondPoints = `${w / 2},0 ${w},${h / 2} ${w / 2},${h} 0,${h / 2}`;
  const hexagonPoints = `${w * 0.25},0 ${w * 0.75},0 ${w},${h / 2} ${w * 0.75},${h} ${w * 0.25},${h} 0,${h / 2}`;
  const starPoints = `${w * 0.5},0 ${w * 0.61},${h * 0.35} ${w * 0.98},${h * 0.35} ${w * 0.68},${h * 0.57} ${w * 0.79},${h * 0.91} ${w * 0.5},${h * 0.70} ${w * 0.21},${h * 0.91} ${w * 0.32},${h * 0.57} ${w * 0.02},${h * 0.35} ${w * 0.39},${h * 0.35}`;

  switch (String(shape || '').toLowerCase()) {
    case 'circle':
      return `<circle cx="${w / 2}" cy="${h / 2}" r="${minDim / 2}" fill="#fff" />`;
    case 'rounded': {
      const r = minDim * 0.2;
      return `<rect x="0" y="0" width="${w}" height="${h}" rx="${r}" ry="${r}" fill="#fff" />`;
    }
    case 'diamond':
      return `<polygon points="${diamondPoints}" fill="#fff" />`;
    case 'hexagon':
      return `<polygon points="${hexagonPoints}" fill="#fff" />`;
    case 'star':
      return `<polygon points="${starPoints}" fill="#fff" />`;
    case 'heart':
      return `<polygon points="${heartPoints}" fill="#fff" />`;
    case 'rectangle':
    default:
      return `<rect x="0" y="0" width="${w}" height="${h}" fill="#fff" />`;
  }
}

function getShapeStrokeSvg(shape, w, h, strokeWidth = 3) {
  const minDim = Math.min(w, h);
  const halfStroke = strokeWidth / 2;
  const heartPoints = `${w * 0.5},${h * 0.15} ${w * 0.65},0 ${w * 0.85},0 ${w},${h * 0.15} ${w},${h * 0.35} ${w * 0.5},${h * 0.90} 0,${h * 0.35} 0,${h * 0.15} ${w * 0.15},0 ${w * 0.35},0`;
  const diamondPoints = `${w / 2},0 ${w},${h / 2} ${w / 2},${h} 0,${h / 2}`;
  const hexagonPoints = `${w * 0.25},0 ${w * 0.75},0 ${w},${h / 2} ${w * 0.75},${h} ${w * 0.25},${h} 0,${h / 2}`;
  const starPoints = `${w * 0.5},0 ${w * 0.61},${h * 0.35} ${w * 0.98},${h * 0.35} ${w * 0.68},${h * 0.57} ${w * 0.79},${h * 0.91} ${w * 0.5},${h * 0.70} ${w * 0.21},${h * 0.91} ${w * 0.32},${h * 0.57} ${w * 0.02},${h * 0.35} ${w * 0.39},${h * 0.35}`;

  switch (String(shape || '').toLowerCase()) {
    case 'circle':
      return `<circle cx="${w / 2}" cy="${h / 2}" r="${minDim / 2 - halfStroke}" stroke="#FFFFFF" stroke-width="${strokeWidth}" fill="none" />`;
    case 'rounded': {
      const r = minDim * 0.2;
      return `<rect x="${halfStroke}" y="${halfStroke}" width="${w - strokeWidth}" height="${h - strokeWidth}" rx="${r}" ry="${r}" stroke="#FFFFFF" stroke-width="${strokeWidth}" fill="none" />`;
    }
    case 'diamond':
      return `<polygon points="${diamondPoints}" stroke="#FFFFFF" stroke-width="${strokeWidth}" fill="none" />`;
    case 'hexagon':
      return `<polygon points="${hexagonPoints}" stroke="#FFFFFF" stroke-width="${strokeWidth}" fill="none" />`;
    case 'star':
      return `<polygon points="${starPoints}" stroke="#FFFFFF" stroke-width="${strokeWidth}" fill="none" />`;
    case 'heart':
      return `<polygon points="${heartPoints}" stroke="#FFFFFF" stroke-width="${strokeWidth}" fill="none" />`;
    case 'rectangle':
    default:
      return `<rect x="${halfStroke}" y="${halfStroke}" width="${w - strokeWidth}" height="${h - strokeWidth}" stroke="#FFFFFF" stroke-width="${strokeWidth}" fill="none" />`;
  }
}

function escapeXml(unsafe) {
  if (!unsafe) return '';
  return String(unsafe).replace(/[<>&'"]/g, (c) => {
    switch (c) {
      case '<': return '&lt;';
      case '>': return '&gt;';
      case '&': return '&amp;';
      case "'": return '&apos;';
      case '"': return '&quot;';
      default: return c;
    }
  });
}

async function processUserPhoto(photoBuffer, w, h, shape = 'rectangle') {
  if (!photoBuffer) return null;
  const strokeSvg = getShapeStrokeSvg(shape, w, h, 3);
  const maskSvg = getShapeMaskSvg(shape, w, h);

  try {
    const maskBuffer = Buffer.from(`<svg width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg">${maskSvg}</svg>`);
    const borderBuffer = Buffer.from(`<svg width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg">${strokeSvg}</svg>`);

    const resizedPhoto = await sharp(photoBuffer)
      .rotate()
      .toColorspace('srgb')
      .resize(w, h, { fit: 'cover', position: 'center' })
      .ensureAlpha()
      .toBuffer();

    return await sharp(resizedPhoto)
      .composite([
        { input: maskBuffer, blend: 'dest-in' },
        { input: borderBuffer, blend: 'over' },
      ])
      .png({ compressionLevel: 1 })
      .toBuffer();
  } catch (err) {
    console.error('[Renderer] Error shaping user photo:', err.message);
    return null;
  }
}

const FOOTER_TEXT_SAFE_BOX_STANDARD = Object.freeze({
  left: 284,
  top: 1200,
  width: 416,
  height: 72,
});

const FOOTER_TEXT_SAFE_BOX_FOOTER3 = Object.freeze({
  left: 286,
  top: 1212,
  width: 414,
  height: 64,
});

const FOOTER_TEXT_SAFE_BOX_FESTIVE = Object.freeze({
  left: 312,
  top: 1184,
  width: 376,
  height: 74,
});

const FOOTER_TEXT_OPTICAL_CENTER_X = 468;
const MAX_FOOTER_FONT_SIZE = 54;
const MIN_SINGLE_LINE_FONT_SIZE = 18;
const MIN_TWO_LINE_FONT_SIZE = 12;

function isFestiveFooter(activeFooter, footerAssetUrl = '') {
  const haystack = `${activeFooter?.id || ''} ${activeFooter?._id || ''} ${activeFooter?.name || ''} ${footerAssetUrl || ''}`.toLowerCase();
  return /xmas_footer|ny_footer|christmas|new[\s_-]*year/.test(haystack);
}

function getFooterNameSafeBox(activeFooter, footerAssetUrl = '', nameTransform = {}) {
  const haystack = `${activeFooter?.id || ''} ${activeFooter?._id || ''} ${activeFooter?.name || ''} ${footerAssetUrl || ''}`.toLowerCase();
  const base = isFestiveFooter(activeFooter, footerAssetUrl)
    ? FOOTER_TEXT_SAFE_BOX_FESTIVE
    : /footer[_ -]?3|468ce1c5/.test(haystack)
    ? FOOTER_TEXT_SAFE_BOX_FOOTER3
    : FOOTER_TEXT_SAFE_BOX_STANDARD;
  const offsetX = Math.round(Number(nameTransform?.offsetX) || 0);
  const offsetY = Math.round(Number(nameTransform?.offsetY) || 0);
  const left = Math.max(0, Math.min(CANVAS_WIDTH - 40, base.left + offsetX));
  const top = Math.max(0, Math.min(CANVAS_HEIGHT - 24, base.top + offsetY));
  const width = Math.min(base.width, CANVAS_WIDTH - left);
  const height = Math.min(base.height, CANVAS_HEIGHT - top);
  return {
    left,
    top,
    width,
    height,
    preferredCenterX: Math.max(left, Math.min(left + width, FOOTER_TEXT_OPTICAL_CENTER_X + offsetX)),
  };
}

function sanitizePangoColor(color, fallback = '#111827') {
  const raw = String(color || '').trim();
  if (/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(raw)) return raw;
  if (/^[a-zA-Z]{3,20}$/.test(raw)) return raw;
  return fallback;
}

function normalizePangoWeight(fontWeight) {
  const raw = String(fontWeight || 'bold').trim().toLowerCase();
  if (raw === '900' || raw === 'heavy' || raw === 'black') return 'heavy';
  if (raw === '800' || raw === 'ultrabold' || raw === 'extrabold') return 'ultrabold';
  if (raw === '700' || raw === 'bold') return 'bold';
  if (raw === '600' || raw === 'semibold') return 'semibold';
  if (raw === '500' || raw === 'medium') return 'medium';
  return 'normal';
}

function getTargetFontSizeByCharCount(text, maxFontSize = MAX_FOOTER_FONT_SIZE, minFontSize = MIN_SINGLE_LINE_FONT_SIZE) {
  const charCount = Array.from(String(text || '').trim()).length;
  if (charCount <= 6) return maxFontSize;
  if (charCount <= 12) {
    return Math.max(minFontSize, Math.round(maxFontSize - (charCount - 6) * 2.1));
  }
  const sizeAt12 = Math.round(maxFontSize - 6 * 2.1);
  const raw = Math.round(sizeAt12 - (charCount - 12) * 1.45);
  return Math.max(minFontSize, Math.min(maxFontSize, raw));
}

function splitIntoTwoBalancedLines(text) {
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

async function renderPangoTextBuffer(text, fontSize, fontColor, pangoWeight, textAlign = 'center', spacing = 0) {
  const escaped = escapeXml(text);
  const pangoAlign = textAlign === 'left' ? 'left' : textAlign === 'right' ? 'right' : 'centre';
  const markup = `<span foreground="${fontColor}" weight="${pangoWeight}">${escaped}</span>`;
  return await sharp({
    text: {
      text: markup,
      font: `Noto Sans, DejaVu Sans, sans-serif ${fontSize}`,
      dpi: 72,
      rgba: true,
      align: pangoAlign,
      spacing,
    },
  })
    .png({ compressionLevel: 1 })
    .toBuffer({ resolveWithObject: true });
}

async function renderFittedTextOverlay({
  text,
  box,
  maxFontSize = MAX_FOOTER_FONT_SIZE,
  fontSizeScale = 1,
  fontColor = '#111827',
  textAlign = 'center',
  fontWeight = '900',
}) {
  const trimmedText = String(text || '').trim().replace(/\s+/g, ' ');
  if (!trimmedText || !box || box.width <= 0 || box.height <= 0) return null;

  const safeColor = sanitizePangoColor(fontColor, '#111827');
  const pangoWeight = normalizePangoWeight(fontWeight);
  const safeScale = Number.isFinite(Number(fontSizeScale)) && Number(fontSizeScale) > 0
    ? Math.max(0.5, Math.min(2, Number(fontSizeScale)))
    : 1;
  const maxWidth = Math.max(20, Math.round(box.width));
  const maxHeight = Math.max(16, Math.round(box.height));
  const scaledMaxFont = Math.min(
    Math.max(MIN_SINGLE_LINE_FONT_SIZE, Math.round(maxFontSize * safeScale)),
    Math.max(MIN_SINGLE_LINE_FONT_SIZE, Math.floor(maxHeight * 0.8))
  );
  const charTargetFont = Math.max(
    MIN_SINGLE_LINE_FONT_SIZE,
    Math.round(getTargetFontSizeByCharCount(trimmedText, maxFontSize, MIN_SINGLE_LINE_FONT_SIZE) * safeScale)
  );

  // Pass 1: Dynamic single-line fit (starts at character-count target size, shrinks until it fits or hits readable minimum)
  let fontSize = Math.min(scaledMaxFont, charTargetFont);
  let fitted = null;
  let fittedLinesText = trimmedText;
  let fittedFontSize = fontSize;
  let fittedSpacing = 0;

  for (let i = 0; i < 8 && fontSize >= MIN_SINGLE_LINE_FONT_SIZE; i++) {
    const rendered = await renderPangoTextBuffer(trimmedText, fontSize, safeColor, pangoWeight, textAlign, 0);
    if (rendered.info.width <= maxWidth && rendered.info.height <= maxHeight) {
      fitted = rendered;
      fittedFontSize = fontSize;
      fittedLinesText = trimmedText;
      fittedSpacing = 0;
      break;
    }
    const ratio = Math.min(maxWidth / Math.max(1, rendered.info.width), maxHeight / Math.max(1, rendered.info.height));
    const nextSize = Math.min(fontSize - 1, Math.floor(fontSize * ratio));
    if (nextSize < MIN_SINGLE_LINE_FONT_SIZE) break;
    fontSize = nextSize;
  }

  // Pass 2: Wrap cleanly into 2 balanced lines once single-line hits the readable minimum font size
  if (!fitted) {
    const lines = splitIntoTwoBalancedLines(trimmedText);
    const wrappedText = lines.join('\n');
    const spacing = lines.length > 1 ? 2 : 0;
    let wrapSize = Math.max(MIN_TWO_LINE_FONT_SIZE, Math.min(26, Math.floor(maxHeight * 0.44)));

    for (let i = 0; i < 8 && wrapSize >= MIN_TWO_LINE_FONT_SIZE; i++) {
      const rendered = await renderPangoTextBuffer(wrappedText, wrapSize, safeColor, pangoWeight, textAlign, spacing);
      if (rendered.info.width <= maxWidth && rendered.info.height <= maxHeight) {
        fitted = rendered;
        fittedFontSize = wrapSize;
        fittedLinesText = wrappedText;
        fittedSpacing = spacing;
        break;
      }
      const ratio = Math.min(maxWidth / Math.max(1, rendered.info.width), maxHeight / Math.max(1, rendered.info.height));
      const nextSize = Math.min(wrapSize - 1, Math.floor(wrapSize * ratio));
      if (nextSize < MIN_TWO_LINE_FONT_SIZE) break;
      wrapSize = nextSize;
    }

    // Pass 3: Hard safety clamp for extraordinarily long strings (prevents any overflow guaranteed)
    if (!fitted) {
      const minRendered = await renderPangoTextBuffer(wrappedText, MIN_TWO_LINE_FONT_SIZE, safeColor, pangoWeight, textAlign, spacing);
      const clamped = await sharp(minRendered.data)
        .resize({ width: maxWidth, height: maxHeight, fit: 'inside' })
        .png({ compressionLevel: 1 })
        .toBuffer({ resolveWithObject: true });
      fitted = clamped;
      fittedFontSize = MIN_TWO_LINE_FONT_SIZE;
      fittedLinesText = wrappedText;
      fittedSpacing = spacing;
    }
  }

  const textW = fitted.info.width;
  const textH = fitted.info.height;
  let left = box.left + Math.round((maxWidth - textW) / 2);
  if (textAlign === 'center' && Number.isFinite(box.preferredCenterX)) {
    const idealLeft = Math.round(box.preferredCenterX - textW / 2);
    left = Math.max(box.left, Math.min(box.left + maxWidth - textW, idealLeft));
  } else if (textAlign === 'left') {
    left = box.left;
  } else if (textAlign === 'right') {
    left = box.left + maxWidth - textW;
  }
  const top = box.top + Math.round((maxHeight - textH) / 2);

  const isDark = ['#000000', '#000', 'black', '#111827', '#1a1a1a', '#1e293b', '#0f172a', '#1c1917', '#3b1d0a', '#451a03', '#7f1d1d', '#14532d'].includes(
    safeColor.toLowerCase()
  );

  let shadow = null;
  if (!isDark) {
    try {
      const shadowRendered = await renderPangoTextBuffer(fittedLinesText, fittedFontSize, '#000000', pangoWeight, textAlign, fittedSpacing);
      let shadowBuf = shadowRendered.data;
      if (shadowRendered.info.width !== textW || shadowRendered.info.height !== textH) {
        shadowBuf = await sharp(shadowBuf).resize({ width: textW, height: textH, fit: 'inside' }).png({ compressionLevel: 1 }).toBuffer();
      }
      shadow = {
        buffer: shadowBuf,
        left,
        top: Math.min(CANVAS_HEIGHT - textH, top + 2),
        width: textW,
        height: textH,
      };
    } catch (_) {}
  }

  return {
    buffer: fitted.data,
    left,
    top,
    width: textW,
    height: textH,
    fontSize: fittedFontSize,
    wrapped: fittedLinesText.includes('\n'),
    shadow,
  };
}

function generateTextSvg(text, x, y, width, height, fontSize, fontColor = '#FFFFFF', textAlign = 'center', fontWeight = 'bold') {
  if (!text || !text.trim()) return null;

  const trimmedText = text.trim();
  const escapedText = escapeXml(trimmedText);
  const safeFontSize = Math.max(18, Math.round(fontSize || 28));
  const safeColor = fontColor || '#111827';
  const safeWeight = fontWeight || 'bold';

  let anchor = 'middle';
  let textX = x + width / 2;
  if (textAlign === 'left') {
    anchor = 'start';
    textX = x + 6;
  } else if (textAlign === 'right') {
    anchor = 'end';
    textX = x + width - 6;
  }
  const textY = y + height / 2 + safeFontSize * 0.34;

  const isDark = ['#000000', '#000', 'black', '#111827', '#1a1a1a', '#1e293b'].includes(
    String(safeColor).toLowerCase()
  );

  const shadowEl = isDark
    ? ''
    : `<text x="${textX}" y="${textY + 2}" font-family="Noto Sans, Poppins, DejaVu Sans, Arial, sans-serif" font-size="${safeFontSize}" font-weight="${safeWeight}" text-anchor="${anchor}" fill="rgba(0,0,0,0.65)">${escapedText}</text>`;

  const svg = `<svg width="${CANVAS_WIDTH}" height="${CANVAS_HEIGHT}" xmlns="http://www.w3.org/2000/svg">
    ${shadowEl}
    <text x="${textX}" y="${textY}" font-family="Noto Sans, Poppins, DejaVu Sans, Arial, sans-serif" font-size="${safeFontSize}" font-weight="${safeWeight}" text-anchor="${anchor}" fill="${safeColor}">${escapedText}</text>
  </svg>`;
  return Buffer.from(svg);
}

async function safeAddComposite(composites, inputBuffer, targetLeft, targetTop, targetWidth, targetHeight) {
  if (!inputBuffer) return;
  const srcLeft = Math.max(0, -targetLeft);
  const srcTop = Math.max(0, -targetTop);
  const dstLeft = Math.max(0, targetLeft);
  const dstTop = Math.max(0, targetTop);
  const cropW = Math.min(targetWidth - srcLeft, CANVAS_WIDTH - dstLeft);
  const cropH = Math.min(targetHeight - srcTop, CANVAS_HEIGHT - dstTop);

  if (cropW > 0 && cropH > 0) {
    let finalBuf = inputBuffer;
    if (srcLeft > 0 || srcTop > 0 || cropW < targetWidth || cropH < targetHeight) {
      finalBuf = await sharp(inputBuffer)
        .extract({ left: srcLeft, top: srcTop, width: cropW, height: cropH })
        .toBuffer();
    }
    composites.push({ input: finalBuf, left: dstLeft, top: dstTop });
  }
}

async function getResizedFooterBuffer(footerUrl, footerBuffer, footerRect) {
  const key = `${footerUrl}::${footerRect.width}x${footerRect.height}::${footerRect.fit}`;
  const cached = lruGet(resizedFooterCache, key);
  if (cached) return cached;

  const resized = await sharp(footerBuffer)
    .resize(footerRect.width, footerRect.height, {
      fit: footerRect.fit === 'fill' ? 'fill' : footerRect.fit === 'cover' ? 'cover' : 'contain',
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .png({ compressionLevel: 1 })
    .toBuffer();

  cacheResizedFooter(key, resized);
  return resized;
}

async function buildOverlayPng({
  photoBuffer,
  photoLayer,
  userNameText,
  effectiveTextLayer,
  activeFooter,
  footerUrl,
  imageFooterBuffer,
  footerRect,
  photoTransform,
  nameTransform,
  fastPng = true,
}) {
  const composites = [];

  if (imageFooterBuffer && footerRect) {
    try {
      const resizedFooter = await getResizedFooterBuffer(footerUrl || 'inline', imageFooterBuffer, footerRect);
      await safeAddComposite(composites, resizedFooter, footerRect.left, footerRect.top, footerRect.width, footerRect.height);
    } catch (e) {
      console.warn('[Renderer] Error preparing image footer:', e.message);
    }
  }

  let shapedPhotoApplied = false;
  if (photoLayer && photoBuffer) {
    const scale = photoTransform?.scale || 1;
    const isCircle = (photoLayer.shape || 'circle') === 'circle';
    let photoW = Math.max(40, Math.round(photoLayer.width * CANVAS_WIDTH * scale));
    let photoH = Math.max(40, Math.round(photoLayer.height * CANVAS_HEIGHT * scale));
    if (isCircle) {
      const size = Math.min(photoW, photoH);
      photoW = size;
      photoH = size;
    }
    const photoLeft = Math.round(photoLayer.x * CANVAS_WIDTH - photoW / 2 + (photoTransform?.offsetX || 0));
    const photoTop = Math.round(photoLayer.y * CANVAS_HEIGHT - photoH / 2 + (photoTransform?.offsetY || 0));

    if (photoLeft < CANVAS_WIDTH && photoTop < CANVAS_HEIGHT && photoLeft + photoW > 0 && photoTop + photoH > 0) {
      const shaped = await processUserPhoto(photoBuffer, photoW, photoH, photoLayer.shape || 'rectangle');
      if (shaped) {
        await safeAddComposite(composites, shaped, photoLeft, photoTop, photoW, photoH);
        shapedPhotoApplied = true;
      }
    }
  }

  if (userNameText && effectiveTextLayer) {
    const fontSizeScale = nameTransform?.fontSizeScale || 1;
    const isFooterZone = (effectiveTextLayer.y ?? 0.5) >= 0.88;
    const textBox = isFooterZone
      ? getFooterNameSafeBox(activeFooter, footerUrl, nameTransform)
      : (() => {
          const rawW = Math.round((effectiveTextLayer.width || 0.6) * CANVAS_WIDTH);
          const rawH = Math.round((effectiveTextLayer.height || 0.1) * CANVAS_HEIGHT);
          const rawLeft = Math.round(effectiveTextLayer.x * CANVAS_WIDTH - rawW / 2 + (nameTransform?.offsetX || 0));
          const rawTop = Math.round(effectiveTextLayer.y * CANVAS_HEIGHT - rawH / 2 + (nameTransform?.offsetY || 0));
          const clampedLeft = Math.max(0, Math.min(CANVAS_WIDTH - 20, rawLeft));
          const clampedTop = Math.max(0, Math.min(CANVAS_HEIGHT - 16, rawTop));
          return {
            left: clampedLeft,
            top: clampedTop,
            width: Math.min(rawW, CANVAS_WIDTH - clampedLeft),
            height: Math.min(rawH, CANVAS_HEIGHT - clampedTop),
          };
        })();

    const textAlign = isFooterZone ? 'center' : (effectiveTextLayer.textAlign || 'center');
    const maxFontSize = isFooterZone
      ? MAX_FOOTER_FONT_SIZE
      : Math.max(20, Math.round((effectiveTextLayer.fontSize || 22) * (CANVAS_WIDTH / 375)));

    const fittedText = await renderFittedTextOverlay({
      text: userNameText,
      box: textBox,
      maxFontSize,
      fontSizeScale,
      fontColor: effectiveTextLayer.fontColor || '#111827',
      textAlign,
      fontWeight: effectiveTextLayer.fontWeight || '900',
    });

    if (fittedText) {
      if (fittedText.shadow) {
        await safeAddComposite(
          composites,
          fittedText.shadow.buffer,
          fittedText.shadow.left,
          fittedText.shadow.top,
          fittedText.shadow.width,
          fittedText.shadow.height
        );
      }
      await safeAddComposite(
        composites,
        fittedText.buffer,
        fittedText.left,
        fittedText.top,
        fittedText.width,
        fittedText.height
      );
    }
  }

  if (composites.length === 0) {
    return { buffer: null, shapedPhotoApplied };
  }

  const buffer = await sharp({
    create: {
      width: CANVAS_WIDTH,
      height: CANVAS_HEIGHT,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite(composites)
    .png({ compressionLevel: fastPng ? 1 : 6 })
    .toBuffer();

  return { buffer, shapedPhotoApplied };
}

/**
 * Persists a rendered video file from tempDir to local uploads with zero RAM read,
 * and triggers a non-blocking stream upload to S3.
 */
function persistRenderedVideoFile(outputVideoPath, req) {
  const fileName = `status_${Date.now()}_${uuidv4().slice(0, 8)}.mp4`;
  const uploadsDir = path.join(UPLOADS_ROOT, 'user-creations');
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }
  const finalDiskPath = path.join(uploadsDir, fileName);
  try {
    fs.renameSync(outputVideoPath, finalDiskPath);
  } catch (_) {
    fs.copyFileSync(outputVideoPath, finalDiskPath);
  }

  const localUrl = buildLocalPublicUrl('user-creations', fileName, req);
  // Async stream to S3 (never blocks response and never loads video into Node RAM)
  uploadFilePathToS3WithKey(finalDiskPath, fileName, 'video/mp4', 'user-creations', req).catch((e) => {
    console.warn('[Renderer] Background S3 video upload notice:', e.message);
  });
  return localUrl;
}

/**
 * Main non-blocking rendering pipeline for personalized and clean status templates.
 */
async function renderPersonalizedTemplate({
  template,
  userNameText = '',
  userQuoteText = '',
  userPhotoUri = null,
  selectedFooter = null,
  withPersonalization = true,
  photoTransform = {},
  nameTransform = {},
  req = null,
}) {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), BRAND.tmpRenderPrefix));

  try {
    const effectiveWithPersonalization =
      withPersonalization !== false &&
      req?.body?.withPersonalization !== false &&
      req?.query?.withPersonalization !== 'false';

    const rawBgImage =
      (template.canvasConfig && template.canvasConfig.backgroundImage) ||
      template.mainMedia ||
      template.previewAsset ||
      template.thumbnail;
    const canonicalBgUrl = normalizeRenderUrl(rawBgImage);

    // Fast-path 1: clean unpersonalized download — return canonical URL immediately (0ms render, CDN-cacheable!)
    if (!effectiveWithPersonalization) {
      const isVid = Boolean(template.type === 'video' || isVideoMedia(canonicalBgUrl));
      return {
        downloadUrl: canonicalBgUrl,
        isVideo: isVid,
        format: isVid ? 'mp4' : 'jpg',
        photoRequested: false,
        photoApplied: false,
        photoMissing: false,
      };
    }

    // 1. Resolve active footer
    const templateFooters = template.footers || [];
    let activeFooter = null;
    const isNoneFooter =
      selectedFooter === 'none' ||
      selectedFooter === null ||
      selectedFooter === false ||
      selectedFooter?.isNone === true;

    if (!isNoneFooter && selectedFooter) {
      if (typeof selectedFooter === 'object') {
        const targetId = selectedFooter._id || selectedFooter.id;
        const normTargetName = selectedFooter.name ? String(selectedFooter.name).toLowerCase().replace(/[-_\s]/g, '') : '';
        const normTargetId = targetId ? String(targetId).toLowerCase().replace(/[-_\s]/g, '') : '';

        const dbMatch = templateFooters.find((f, idx) => {
          const fid = String(f._id || f.id || '').toLowerCase().replace(/[-_\s]/g, '');
          const fname = String(f.name || '').toLowerCase().replace(/[-_\s]/g, '');
          const fIdxStr = `footer${idx + 1}`;
          return (
            (normTargetId && (fid === normTargetId || fIdxStr === normTargetId)) ||
            (normTargetName && (fname === normTargetName || fIdxStr === normTargetName)) ||
            (f.asset && selectedFooter.asset && f.asset === selectedFooter.asset) ||
            (f.videoAsset && selectedFooter.videoAsset && f.videoAsset === selectedFooter.videoAsset)
          );
        });

        if (dbMatch) {
          const dbObj = typeof dbMatch.toObject === 'function' ? dbMatch.toObject() : dbMatch;
          activeFooter = {
            ...selectedFooter,
            ...dbObj,
            userPhotoPosition: dbObj.userPhotoPosition || selectedFooter.userPhotoPosition || null,
            userNamePosition: dbObj.userNamePosition || selectedFooter.userNamePosition || null,
            userPhotoShape: dbObj.userPhotoShape || dbObj.shape || dbObj.userPhotoPosition?.shape || selectedFooter.userPhotoShape || 'circle',
            shape: dbObj.userPhotoShape || dbObj.shape || dbObj.userPhotoPosition?.shape || selectedFooter.shape || 'circle',
          };
        } else {
          activeFooter = { ...selectedFooter };
        }
      } else if (typeof selectedFooter === 'string') {
        const norm = String(selectedFooter).toLowerCase().replace(/[-_\s]/g, '');
        const found = templateFooters.find((f, idx) => {
          const fid = String(f._id || f.id || '').toLowerCase().replace(/[-_\s]/g, '');
          const fname = String(f.name || '').toLowerCase().replace(/[-_\s]/g, '');
          const fIdxStr = `footer${idx + 1}`;
          return fid === norm || fname === norm || fIdxStr === norm || String(idx) === norm;
        });
        if (found) {
          activeFooter = typeof found.toObject === 'function' ? found.toObject() : { ...found };
        }
      }
    }

    if (!isNoneFooter && !activeFooter && templateFooters.length > 0) {
      const firstF = templateFooters[0];
      activeFooter = typeof firstF.toObject === 'function' ? firstF.toObject() : { ...firstF };
    }

    const rawFooterAsset = activeFooter ? (activeFooter.videoAsset || activeFooter.asset || activeFooter.imageUrl) : null;
    const footerAssetUrl = rawFooterAsset ? normalizeRenderUrl(rawFooterAsset) : null;
    const hasFooterToRender = Boolean(activeFooter && footerAssetUrl);
    const isBaseVideo = Boolean(template.type === 'video' || isVideoMedia(canonicalBgUrl));
    const isFooterVideo = Boolean(footerAssetUrl && (activeFooter?.type === 'video' || isVideoMedia(footerAssetUrl)));
    const isOutputVideo = isBaseVideo || isFooterVideo;

    // 2. Fetch photo, base media, and footer IN PARALLEL for minimum latency!
    const photoRequested = Boolean(userPhotoUri && typeof userPhotoUri === 'string' && userPhotoUri.trim() !== '');
    const [photoBuffer, baseMediaInfo, footerAssetData] = await Promise.all([
      photoRequested ? getMediaBuffer(userPhotoUri, 'image') : Promise.resolve(null),
      isOutputVideo ? downloadToTemp(canonicalBgUrl, tempDir, 'base') : getMediaBuffer(canonicalBgUrl, 'image'),
      hasFooterToRender
        ? (isFooterVideo ? downloadToTemp(footerAssetUrl, tempDir, 'foot_vid') : getMediaBuffer(footerAssetUrl, 'image'))
        : Promise.resolve(null),
    ]);

    if (photoRequested && !photoBuffer) {
      console.warn('[Renderer] User photo requested but could not be loaded/validated:', String(userPhotoUri).slice(0, 120));
    }

    // 3. Resolve photo & text layer geometry
    const canvasConfig = template.canvasConfig || {};
    const canvasLayers = canvasConfig.layers || [];
    const basePhotoLayer = canvasLayers.find((l) => l.type === 'photo');
    const footerPhotoPos = activeFooter?.userPhotoPosition;
    const footerPhotoShape = activeFooter?.userPhotoShape || activeFooter?.shape || footerPhotoPos?.shape;

    let effectivePhotoLayer = null;
    if (photoBuffer) {
      effectivePhotoLayer = {
        x: parseNorm(footerPhotoPos?.x !== undefined ? footerPhotoPos.x : basePhotoLayer?.x, 0.787),
        y: parseNorm(footerPhotoPos?.y !== undefined ? footerPhotoPos.y : basePhotoLayer?.y, 0.825),
        width: parseNorm(footerPhotoPos?.width !== undefined ? footerPhotoPos.width : basePhotoLayer?.width, 0.35),
        height: parseNorm(footerPhotoPos?.height !== undefined ? footerPhotoPos.height : basePhotoLayer?.height, 0.197),
        shape: footerPhotoShape || basePhotoLayer?.shape || 'circle',
      };
    }

    const baseTextNameLayer =
      canvasLayers.find((l) => l.type === 'text' && (l.fieldName === 'name' || !l.fieldName)) ||
      canvasLayers.find((l) => l.type === 'text');
    const footerTextPos = activeFooter?.userNamePosition;
    const effectiveName = userNameText && typeof userNameText === 'string' && userNameText.trim() !== '' ? userNameText.trim() : '';

    let effectiveTextLayer = null;
    if (effectiveName) {
      const parsedY = parseNorm(footerTextPos?.y !== undefined ? footerTextPos.y : baseTextNameLayer?.y, 0.95);
      let resolvedColor = footerTextPos?.fontColor || baseTextNameLayer?.fontColor || '#111827';
      if (parsedY >= 0.88 && (!resolvedColor || resolvedColor.toUpperCase() === '#FFFFFF' || resolvedColor.toUpperCase() === '#FFF')) {
        resolvedColor = '#111827';
      }
      const rawFontSize = footerTextPos?.fontSize !== undefined ? footerTextPos.fontSize : baseTextNameLayer?.fontSize;
      const parsedX = parseNorm(footerTextPos?.x !== undefined ? footerTextPos.x : baseTextNameLayer?.x, 0.54);
      const parsedW = parseNorm(footerTextPos?.width !== undefined ? footerTextPos.width : baseTextNameLayer?.width, 0.32);

      effectiveTextLayer = {
        x: !parsedX || parsedX <= 0.5 ? 0.54 : parsedX,
        y: parsedY,
        width: !parsedW || parsedW > 0.38 ? 0.32 : parsedW,
        height: Math.max(0.07, parseNorm(footerTextPos?.height !== undefined ? footerTextPos.height : baseTextNameLayer?.height, 0.08)),
        fontSize: !rawFontSize || rawFontSize < 34 ? 36 : rawFontSize,
        fontColor: resolvedColor,
        textAlign: footerTextPos?.textAlign || baseTextNameLayer?.textAlign || 'center',
        fontWeight: footerTextPos?.fontWeight || baseTextNameLayer?.fontWeight || '900',
      };
    }

    // Fast-path 2: nothing to composite onto the template — return canonical URL immediately
    if (!hasFooterToRender && !effectivePhotoLayer && !effectiveTextLayer) {
      return {
        downloadUrl: canonicalBgUrl,
        isVideo: isBaseVideo,
        format: isBaseVideo ? 'mp4' : 'jpg',
        photoRequested,
        photoApplied: false,
        photoMissing: Boolean(photoRequested),
      };
    }

    // 4. Calculate footer geometry
    let footerRect = null;
    if (hasFooterToRender) {
      const heightVal =
        activeFooter.height !== undefined
          ? parseNorm(activeFooter.height, null)
          : typeof activeFooter.heightPercent === 'number'
          ? activeFooter.heightPercent / 100
          : null;
      const heightNorm = heightVal !== null ? heightVal : 0.4;
      const yNorm = activeFooter.y !== undefined ? parseNorm(activeFooter.y, 1 - heightNorm / 2) : 1 - heightNorm / 2;
      const isFullOverlay = heightNorm >= 0.75 || (typeof activeFooter.heightPercent === 'number' && activeFooter.heightPercent >= 75);
      const fHeight = isFullOverlay ? CANVAS_HEIGHT : Math.round(heightNorm * CANVAS_HEIGHT);
      let fTop = isFullOverlay ? 0 : Math.round(yNorm * CANVAS_HEIGHT - fHeight / 2);
      if (!isFullOverlay) {
        if (fTop + fHeight > CANVAS_HEIGHT) fTop = CANVAS_HEIGHT - fHeight;
        if (fTop < 0) fTop = 0;
      }
      footerRect = {
        width: CANVAS_WIDTH,
        height: fHeight,
        left: 0,
        top: fTop,
        fit: isFullOverlay
          ? 'fill'
          : activeFooter.objectFit === 'cover'
          ? 'cover'
          : activeFooter.objectFit === 'contain'
          ? 'contain'
          : 'fill',
      };
    }

    // 5. Build static overlay PNG (fast compression for video temp overlay)
    const { buffer: overlayBuffer, shapedPhotoApplied } = await buildOverlayPng({
      photoBuffer,
      photoLayer: effectivePhotoLayer,
      userNameText: effectiveName,
      effectiveTextLayer,
      activeFooter,
      footerUrl: footerAssetUrl,
      imageFooterBuffer: !isFooterVideo ? footerAssetData : null,
      footerRect: !isFooterVideo ? footerRect : null,
      photoTransform,
      nameTransform,
      fastPng: isOutputVideo,
    });

    const photoApplied = Boolean(shapedPhotoApplied);
    const photoMissing = Boolean(photoRequested && !photoApplied);

    // 6. IMAGE OUTPUT (Pure Sharp — typically ~40-120ms total!)
    if (!isOutputVideo) {
      if (!baseMediaInfo) {
        throw new Error('Failed to load template background image');
      }
      let sharpCanvas = sharp(baseMediaInfo)
        .rotate()
        .toColorspace('srgb')
        .resize(CANVAS_WIDTH, CANVAS_HEIGHT, { fit: 'cover', position: 'center' });

      if (overlayBuffer) {
        sharpCanvas = sharpCanvas.composite([{ input: overlayBuffer, left: 0, top: 0 }]);
      }

      const finalJpgBuffer = await sharpCanvas.jpeg({ quality: 88, mozjpeg: false }).toBuffer();
      const fileName = `status_${Date.now()}_${uuidv4().slice(0, 8)}.jpg`;
      const localUrl = saveLocally(finalJpgBuffer, fileName, 'user-creations', req);

      // Background S3 upload so HTTP response returns immediately
      uploadToS3WithKey(finalJpgBuffer, fileName, 'image/jpeg', 'user-creations', req).catch((e) => {
        console.warn('[Renderer] Background S3 image upload notice:', e.message);
      });

      return {
        downloadUrl: localUrl,
        format: 'jpg',
        isVideo: false,
        photoRequested,
        photoApplied,
        photoMissing,
      };
    }

    // 7. VIDEO OUTPUT (Async execFile + single-probe JSON + single-decode static PNG overlay!)
    const baseMediaPath = baseMediaInfo?.path;
    const footerVideoPath = isFooterVideo ? footerAssetData?.path : null;
    if (!baseMediaPath || !fs.existsSync(baseMediaPath)) {
      throw new Error('Failed to resolve template background media');
    }

    let overlayPngPath = null;
    if (overlayBuffer) {
      overlayPngPath = path.join(tempDir, `overlay_${uuidv4().slice(0, 8)}.png`);
      fs.writeFileSync(overlayPngPath, overlayBuffer);
    }

    const outputVideoPath = path.join(tempDir, `rendered_${uuidv4().slice(0, 8)}.mp4`);
    const [baseProbe, footerProbe] = await Promise.all([
      isBaseVideo ? probeMediaInfo(baseMediaPath) : Promise.resolve({ width: 0, height: 0, duration: null, hasAudio: false }),
      footerVideoPath ? probeMediaInfo(footerVideoPath) : Promise.resolve({ width: 0, height: 0, duration: null, hasAudio: false }),
    ]);

    const args = ['-y', '-threads', '0'];

    // Tuned for fast share: ~36% smaller MP4 than superfast-24 for only ~35ms extra encode time
    const VIDEO_ENCODE_ARGS = [
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-tune', 'fastdecode',
      '-crf', '25',
      '-maxrate', '2000k',
      '-bufsize', '4000k',
      '-pix_fmt', 'yuv420p',
      '-movflags', '+faststart',
    ];

    if (isBaseVideo) {
      const baseDur = baseProbe.duration;
      const durationLimit = baseDur ? Math.min(60, Math.max(3, baseDur)) : 15;
      const isTrimmed = Boolean(baseDur && durationLimit < baseDur - 0.15);

      const audioArgs = baseProbe.hasAudio
        ? isTrimmed
          ? ['-map', '0:a:0?', '-af', `afade=t=out:st=${Math.max(0, durationLimit - 0.5)}:d=0.5`, '-c:a', 'aac', '-b:a', '128k']
          : ['-map', '0:a:0?', '-c:a', 'copy']
        : [];

      const needsRescale = baseProbe.width !== CANVAS_WIDTH || baseProbe.height !== CANVAS_HEIGHT;

      if (footerVideoPath) {
        const { width: fWidth, height: fHeight, left: fLeft, top: fTop, fit: fitMode } = footerRect;
        const footScale =
          fitMode === 'contain'
            ? `scale=${fWidth}:${fHeight}:force_original_aspect_ratio=decrease,pad=${fWidth}:${fHeight}:(ow-iw)/2:(oh-ih)/2:color=black@0`
            : fitMode === 'fill'
            ? `scale=${fWidth}:${fHeight}`
            : `scale=${fWidth}:${fHeight}:force_original_aspect_ratio=increase,crop=${fWidth}:${fHeight}`;

        args.push('-i', baseMediaPath, '-stream_loop', '-1', '-i', footerVideoPath);
        if (overlayPngPath) {
          args.push('-i', overlayPngPath);
          args.push(
            '-filter_complex',
            `[0:v]scale=${CANVAS_WIDTH}:${CANVAS_HEIGHT}:force_original_aspect_ratio=increase,crop=${CANVAS_WIDTH}:${CANVAS_HEIGHT}[base];[1:v]${footScale}[foot];[base][foot]overlay=${fLeft}:${fTop}:eof_action=pass[tmp];[tmp][2:v]overlay=0:0:eof_action=repeat:repeatlast=1[outv]`
          );
        } else {
          args.push(
            '-filter_complex',
            `[0:v]scale=${CANVAS_WIDTH}:${CANVAS_HEIGHT}:force_original_aspect_ratio=increase,crop=${CANVAS_WIDTH}:${CANVAS_HEIGHT}[base];[1:v]${footScale}[foot];[base][foot]overlay=${fLeft}:${fTop}:eof_action=pass[outv]`
          );
        }
        args.push('-map', '[outv]', ...audioArgs, '-t', String(durationLimit), ...VIDEO_ENCODE_ARGS, outputVideoPath);
      } else if (overlayPngPath) {
        // Static PNG overlay decoded ONCE via eof_action=repeat:repeatlast=1 (no -loop 1!)
        const fc = needsRescale
          ? `[0:v]scale=${CANVAS_WIDTH}:${CANVAS_HEIGHT}:force_original_aspect_ratio=increase,crop=${CANVAS_WIDTH}:${CANVAS_HEIGHT}[base];[base][1:v]overlay=0:0:eof_action=repeat:repeatlast=1[outv]`
          : `[0:v][1:v]overlay=0:0:eof_action=repeat:repeatlast=1[outv]`;
        args.push('-i', baseMediaPath, '-i', overlayPngPath, '-filter_complex', fc, '-map', '[outv]', ...audioArgs, '-t', String(durationLimit), ...VIDEO_ENCODE_ARGS, outputVideoPath);
      } else if (needsRescale) {
        args.push('-i', baseMediaPath, '-vf', `scale=${CANVAS_WIDTH}:${CANVAS_HEIGHT}:force_original_aspect_ratio=increase,crop=${CANVAS_WIDTH}:${CANVAS_HEIGHT}`, ...audioArgs, '-t', String(durationLimit), ...VIDEO_ENCODE_ARGS, outputVideoPath);
      } else {
        // Already exact size & no overlay — stream copy in milliseconds!
        args.push('-i', baseMediaPath, ...audioArgs, '-t', String(durationLimit), '-c:v', 'copy', '-movflags', '+faststart', outputVideoPath);
      }
    } else {
      // Static image base + animated video footer (single decode for both base image & static overlay!)
      const footDur = footerProbe.duration;
      const targetDuration = footDur ? Math.min(30, Math.max(5, footDur)) : 15;
      const isTrimmed = Boolean(footDur && targetDuration < footDur - 0.15);
      const audioArgs = footerProbe.hasAudio
        ? isTrimmed
          ? ['-map', '1:a:0?', '-af', `afade=t=out:st=${Math.max(0, targetDuration - 0.5)}:d=0.5`, '-c:a', 'aac', '-b:a', '128k']
          : ['-map', '1:a:0?', '-c:a', 'copy']
        : [];

      const fWidth = footerRect ? footerRect.width : CANVAS_WIDTH;
      const fHeight = footerRect ? footerRect.height : Math.round(0.4 * CANVAS_HEIGHT);
      const fLeft = footerRect ? footerRect.left : 0;
      const fTop = footerRect ? footerRect.top : Math.round(0.6 * CANVAS_HEIGHT);
      const fitMode = footerRect?.fit || 'contain';
      const footScale =
        fitMode === 'contain'
          ? `scale=${fWidth}:${fHeight}:force_original_aspect_ratio=decrease,pad=${fWidth}:${fHeight}:(ow-iw)/2:(oh-ih)/2:color=black@0`
          : fitMode === 'fill'
          ? `scale=${fWidth}:${fHeight}`
          : `scale=${fWidth}:${fHeight}:force_original_aspect_ratio=increase,crop=${fWidth}:${fHeight}`;

      args.push('-i', baseMediaPath, '-i', footerVideoPath);
      if (overlayPngPath) {
        args.push('-i', overlayPngPath);
        args.push(
          '-filter_complex',
          `[0:v]scale=${CANVAS_WIDTH}:${CANVAS_HEIGHT}:force_original_aspect_ratio=increase,crop=${CANVAS_WIDTH}:${CANVAS_HEIGHT}[base];[1:v]${footScale}[foot];[base][foot]overlay=${fLeft}:${fTop}:eof_action=pass[tmp];[tmp][2:v]overlay=0:0:eof_action=repeat:repeatlast=1[outv]`
        );
      } else {
        args.push(
          '-filter_complex',
          `[0:v]scale=${CANVAS_WIDTH}:${CANVAS_HEIGHT}:force_original_aspect_ratio=increase,crop=${CANVAS_WIDTH}:${CANVAS_HEIGHT}[base];[1:v]${footScale}[foot];[base][foot]overlay=${fLeft}:${fTop}:eof_action=pass[outv]`
        );
      }
      args.push('-map', '[outv]', ...audioArgs, '-t', String(targetDuration), ...VIDEO_ENCODE_ARGS, outputVideoPath);
    }

    await execFileAsync('ffmpeg', args, { timeout: 120000, maxBuffer: 4 * 1024 * 1024 });

    if (!fs.existsSync(outputVideoPath) || fs.statSync(outputVideoPath).size === 0) {
      throw new Error('FFmpeg failed to produce final video');
    }

    const localUrl = persistRenderedVideoFile(outputVideoPath, req);
    return {
      downloadUrl: localUrl,
      format: 'mp4',
      isVideo: true,
      photoRequested,
      photoApplied,
      photoMissing,
    };
  } finally {
    try {
      if (fs.existsSync(tempDir)) {
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
    } catch (_) {}
  }
}

module.exports = {
  renderPersonalizedTemplate,
  isVideoMedia,
  normalizeRenderUrl,
  getFooterNameSafeBox,
  getTargetFontSizeByCharCount,
  splitIntoTwoBalancedLines,
  renderFittedTextOverlay,
};
