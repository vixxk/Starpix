const multer = require('multer');
const os = require('os');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');

const UPLOAD_TMP_DIR = path.join(os.tmpdir(), 'starpix_uploads');
if (!fs.existsSync(UPLOAD_TMP_DIR)) {
  try {
    fs.mkdirSync(UPLOAD_TMP_DIR, { recursive: true });
  } catch (_) {}
}

// Use diskStorage so large videos never consume 2x-3x RAM in Node.js heap
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    try {
      if (!fs.existsSync(UPLOAD_TMP_DIR)) {
        fs.mkdirSync(UPLOAD_TMP_DIR, { recursive: true });
      }
      cb(null, UPLOAD_TMP_DIR);
    } catch (err) {
      cb(err);
    }
  },
  filename: (req, file, cb) => {
    const rawExt = path.extname(file.originalname || '').toLowerCase();
    const safeExt = /^\.[a-z0-9]{1,6}$/.test(rawExt) ? rawExt : '';
    cb(null, `up_${uuidv4()}${safeExt}`);
  },
});

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/heic',
  'image/heif',
  'video/mp4',
  'video/quicktime',
  'video/webm',
  'video/x-m4v',
  'video/mpeg',
  'video/3gpp',
  'video/x-msvideo',
  'video/x-matroska',
  'video/ogg',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/ogg',
  'audio/aac',
  'audio/m4a',
  'audio/x-m4a',
  'audio/mp4',
  'audio/flac',
  'audio/webm',
]);

const ALLOWED_EXTENSIONS = new Set([
  '.jpg', '.jpeg', '.png', '.webp', '.gif', '.heic', '.heif',
  '.mp4', '.mov', '.webm', '.m4v', '.mpeg', '.mpg', '.3gp', '.avi', '.mkv', '.ogv',
  '.mp3', '.wav', '.ogg', '.aac', '.m4a', '.flac',
]);

const fileFilter = (req, file, cb) => {
  const mime = String(file.mimetype || '').toLowerCase();
  const ext = path.extname(file.originalname || '').toLowerCase();

  const mimeOk =
    ALLOWED_MIME_TYPES.has(mime) ||
    mime.startsWith('image/') ||
    mime.startsWith('audio/');
  const extOk =
    (mime === '' || mime === 'application/octet-stream') &&
    ALLOWED_EXTENSIONS.has(ext);

  if (mimeOk || extOk) {
    cb(null, true);
  } else {
    const err = new Error(
      `Invalid file type (${mime || ext || 'unknown'}). Allowed: Images, Videos (MP4, MOV, WEBM, M4V, MKV, AVI), and Audio files.`
    );
    err.statusCode = 415;
    cb(err, false);
  }
};

const upload = multer({
  storage,
  limits: {
    fileSize: 150 * 1024 * 1024, // 150MB max file size on disk
  },
  fileFilter,
});

module.exports = upload;
