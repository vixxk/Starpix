const asyncHandler = require('../utils/asyncHandler');
const {
  uploadToS3,
  uploadToS3WithKey,
  uploadFilePathToS3WithKey,
  createPresignedPutUrl,
  saveLocally,
  getBucketName,
} = require('../services/s3Service');
const sharp = require('sharp');
const { execFile, fork } = require('child_process');
const { promisify } = require('util');
const { Readable } = require('stream');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { v4: uuidv4 } = require('uuid');

const execFileAsync = promisify(execFile);

const safeUnlink = (filePath) => {
  if (!filePath) return;
  try {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch (_) {}
};

// Allowlist hosts for proxy-image to prevent SSRF while supporting S3/CloudFront/CDN media
const isAllowedProxyHost = (rawUrl, req) => {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch (_) {
    return false;
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) return false;

  const host = parsed.hostname.toLowerCase();
  const bucket = String(getBucketName() || '').toLowerCase();
  const allowedSuffixes = [
    '.amazonaws.com',
    '.cloudfront.net',
    '.fal.media',
    '.fal.run',
    '.googleusercontent.com',
  ];
  if (allowedSuffixes.some((s) => host.endsWith(s))) return true;
  if (bucket && host.startsWith(bucket)) return true;

  const cfUrl = process.env.AWS_CLOUDFRONT_URL;
  if (cfUrl) {
    try {
      if (host === new URL(cfUrl).hostname.toLowerCase()) return true;
    } catch (_) {}
  }

  const baseUrl = process.env.BASE_URL;
  if (baseUrl) {
    try {
      if (host === new URL(baseUrl).hostname.toLowerCase()) return true;
    } catch (_) {}
  }

  const reqHost = (req?.headers?.['x-forwarded-host'] || req?.get?.('host') || '').split(':')[0].toLowerCase();
  if (reqHost && host === reqHost) return true;

  if (process.env.NODE_ENV !== 'production' && (host === 'localhost' || host === '127.0.0.1')) {
    return true;
  }

  return false;
};

// Infer mime type from extension when client sends empty/octet-stream
const inferMimeFromName = (fileName = '') => {
  const ext = path.extname(fileName).toLowerCase();
  const map = {
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.mp4': 'video/mp4',
    '.mov': 'video/quicktime',
    '.webm': 'video/webm',
    '.m4v': 'video/x-m4v',
    '.mkv': 'video/x-matroska',
    '.avi': 'video/x-msvideo',
    '.3gp': 'video/3gpp',
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.m4a': 'audio/m4a',
    '.aac': 'audio/aac',
    '.ogg': 'audio/ogg',
  };
  return map[ext] || 'application/octet-stream';
};

// @desc    Generate presigned PUT URL for fast direct-to-S3 uploads from admin panel
// @route   POST /api/uploads/presign
// @access  Private (Admin)
const presignUpload = asyncHandler(async (req, res) => {
  const { fileName, contentType, folder = 'media' } = req.body || {};
  if (!fileName) {
    return res.status(400).json({ success: false, message: 'fileName is required' });
  }

  const effectiveMime =
    contentType && contentType !== 'application/octet-stream'
      ? contentType
      : inferMimeFromName(fileName);

  const presigned = await createPresignedPutUrl({
    fileName,
    contentType: effectiveMime,
    folder,
    expiresInSeconds: 900,
  });

  if (!presigned) {
    return res.status(503).json({
      success: false,
      code: 'PRESIGN_UNAVAILABLE',
      message: 'Direct S3 upload is unavailable; please use standard multipart upload.',
    });
  }

  res.status(200).json({
    success: true,
    data: presigned,
  });
});

// @desc    Upload single media asset (image/video/frame/effect) — streams from disk to S3
// @route   POST /api/uploads
// @access  Public (profile signup) / Admin / User
const uploadSingleMedia = asyncHandler(async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ success: false, message: 'No file uploaded' });
  }

  const folder = req.body.folder || 'media';
  const uploadedDiskPath = req.file.path || null;
  const effectiveMime =
    req.file.mimetype && req.file.mimetype !== 'application/octet-stream'
      ? req.file.mimetype
      : inferMimeFromName(req.file.originalname);

  const isProfilePhoto = folder === 'user-profiles' || folder === 'avatars' || folder === 'profiles';
  const isTemplateMedia = folder === 'templates' || folder === 'reels';
  const isImage = effectiveMime.startsWith('image/');
  const isVideo = effectiveMime.startsWith('video/');

  let tmpOutput = null;

  try {
    // 1. Images: resize profile photos (512x512) and template images (1080x1920)
    if (isImage && (isProfilePhoto || isTemplateMedia)) {
      const sourceInput = uploadedDiskPath ? fs.readFileSync(uploadedDiskPath) : req.file.buffer;
      let processedBuffer = sourceInput;
      try {
        if (isProfilePhoto) {
          processedBuffer = await sharp(sourceInput)
            .rotate()
            .resize(512, 512, { fit: 'cover', position: 'center' })
            .toBuffer();
        } else if (isTemplateMedia) {
          processedBuffer = await sharp(sourceInput)
            .rotate()
            .resize(1080, 1920, { fit: 'cover', position: 'center' })
            .toBuffer();
        }
      } catch (sharpErr) {
        console.error('[Upload] Error processing image ratio:', sharpErr.message);
      }

      const result = await uploadToS3WithKey(processedBuffer, req.file.originalname, effectiveMime, folder, req);
      return res.status(200).json({
        success: true,
        data: {
          url: result.url,
          key: result.key,
          storage: result.storage,
          fileName: req.file.originalname,
          mimeType: effectiveMime,
          size: processedBuffer.length,
        },
      });
    }

    // 2. Template/reel videos: non-blocking async ffprobe/ffmpeg, accept valid 9:16 (including 720x1280) without forced upscale
    if (isVideo && isTemplateMedia && uploadedDiskPath) {
      let fileToUpload = uploadedDiskPath;
      let finalMime = effectiveMime;
      let finalName = req.file.originalname;
      let warning = null;

      try {
        let w = 0;
        let h = 0;
        let probeOk = false;
        try {
          const { stdout } = await execFileAsync(
            'ffprobe',
            [
              '-v', 'error',
              '-select_streams', 'v:0',
              '-show_entries', 'stream=width,height',
              '-of', 'csv=p=0:s=x',
              uploadedDiskPath,
            ],
            { timeout: 15000 }
          );
          const parts = String(stdout || '').trim().split('x').map(Number);
          if (parts.length === 2 && parts[0] > 0 && parts[1] > 0) {
            [w, h] = parts;
            probeOk = true;
          }
        } catch (probeErr) {
          console.warn('[Upload] ffprobe warning (skipping re-encode):', probeErr.message);
        }

        const isValid916 = probeOk && w <= 1080 && Math.abs(w / h - 9 / 16) <= 0.04;
        const shouldTranscode = probeOk && !isValid916 && req.body.skipTranscode !== 'true';

        if (shouldTranscode) {
          const targetW = w >= 900 ? 1080 : 720;
          const targetH = targetW === 1080 ? 1920 : 1280;
          tmpOutput = path.join(os.tmpdir(), `upload_norm_${uuidv4()}.mp4`);
          console.log(`[Upload] Normalizing template video (${w}x${h}) to ${targetW}x${targetH} async...`);

          await execFileAsync(
            'ffmpeg',
            [
              '-y',
              '-threads', '0',
              '-i', uploadedDiskPath,
              '-vf', `scale=${targetW}:${targetH}:force_original_aspect_ratio=increase,crop=${targetW}:${targetH}`,
              '-c:v', 'libx264',
              '-preset', 'superfast',
              '-pix_fmt', 'yuv420p',
              '-movflags', '+faststart',
              '-crf', '23',
              '-maxrate', '3M',
              '-bufsize', '6M',
              '-c:a', 'aac',
              '-b:a', '128k',
              tmpOutput,
            ],
            { timeout: 120000 }
          );

          if (fs.existsSync(tmpOutput) && fs.statSync(tmpOutput).size > 0) {
            fileToUpload = tmpOutput;
            finalMime = 'video/mp4';
            finalName = `${path.basename(req.file.originalname, path.extname(req.file.originalname))}.mp4`;
          }
        }
      } catch (videoErr) {
        console.error('[Upload] Video normalization warning:', videoErr.message);
        warning = `Video uploaded as-is because normalization failed: ${videoErr.message}`;
      }

      const stat = fs.statSync(fileToUpload);
      const result = await uploadFilePathToS3WithKey(fileToUpload, finalName, finalMime, folder, req);
      return res.status(200).json({
        success: true,
        data: {
          url: result.url,
          key: result.key,
          storage: result.storage,
          fileName: finalName,
          mimeType: finalMime,
          size: stat.size,
          warning,
        },
      });
    }

    // 3. All other files (ai-templates videos, footers, effects, audio, images): stream straight from disk
    if (uploadedDiskPath) {
      const stat = fs.statSync(uploadedDiskPath);
      const result = await uploadFilePathToS3WithKey(uploadedDiskPath, req.file.originalname, effectiveMime, folder, req);
      return res.status(200).json({
        success: true,
        data: {
          url: result.url,
          key: result.key,
          storage: result.storage,
          fileName: req.file.originalname,
          mimeType: effectiveMime,
          size: stat.size,
        },
      });
    }

    const result = await uploadToS3WithKey(req.file.buffer, req.file.originalname, effectiveMime, folder, req);
    return res.status(200).json({
      success: true,
      data: {
        url: result.url,
        key: result.key,
        storage: result.storage,
        fileName: req.file.originalname,
        mimeType: effectiveMime,
        size: req.file.buffer.length,
      },
    });
  } finally {
    safeUnlink(uploadedDiskPath);
    safeUnlink(tmpOutput);
  }
});

// @desc    Proxy media image/video for CORS-safe processing, DNS bypass, and byte-range video streaming
// @route   GET /api/uploads/proxy-image
// @access  Public / Admin
const proxyImage = asyncHandler(async (req, res) => {
  let { url } = req.query;
  if (!url || typeof url !== 'string') {
    return res.status(400).json({ success: false, message: 'URL parameter is required' });
  }

  if (url.includes('d3arutsevouzgm.cloudfront.net')) {
    url = url.replace('d3arutsevouzgm.cloudfront.net', 'starpix-media-production.s3.ap-south-1.amazonaws.com');
  }

  if (!isAllowedProxyHost(url, req)) {
    return res.status(403).json({ success: false, message: 'Proxy host is not allowed' });
  }

  try {
    const fetchHeaders = {};
    if (req.headers.range) {
      fetchHeaders.range = req.headers.range;
    }

    const fetchOptions = {
      method: req.method === 'HEAD' ? 'HEAD' : 'GET',
      headers: fetchHeaders,
    };

    const response = await fetch(url, fetchOptions);

    if (!response.ok && response.status !== 206) {
      if (response.status === 416) {
        const contentRange = response.headers.get('content-range');
        res.status(416);
        res.setHeader('Accept-Ranges', 'bytes');
        if (contentRange) res.setHeader('Content-Range', contentRange);
        return res.end();
      }
      return res.status(response.status).json({ success: false, message: `Failed to fetch media: ${response.statusText}` });
    }

    const contentType = response.headers.get('content-type') || 'application/octet-stream';
    const contentLength = response.headers.get('content-length');
    const contentRange = response.headers.get('content-range');
    const acceptRanges = response.headers.get('accept-ranges') || 'bytes';

    res.status(response.status);
    res.setHeader('Content-Type', contentType);
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
    res.setHeader('Accept-Ranges', acceptRanges);
    if (contentLength) res.setHeader('Content-Length', contentLength);
    if (contentRange) res.setHeader('Content-Range', contentRange);

    if (req.method === 'HEAD' || !response.body) {
      return res.end();
    }

    const nodeStream = Readable.fromWeb(response.body);
    nodeStream.on('error', (streamErr) => {
      if (!res.headersSent) {
        res.status(500).end();
      } else {
        res.destroy(streamErr);
      }
    });
    res.on('close', () => {
      nodeStream.destroy();
    });
    nodeStream.pipe(res);
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to fetch media from URL: ' + err.message });
  }
});

async function processBgRemovalWorker(inputPath) {
  return new Promise((resolve, reject) => {
    const workerScript = path.join(__dirname, '../utils/bgRemoverWorker.js');
    const child = fork(workerScript, [], { stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
    let isDone = false;

    const timeout = setTimeout(() => {
      if (!isDone) {
        isDone = true;
        child.kill('SIGKILL');
        reject(new Error('Background removal timed out after 60s'));
      }
    }, 60000);

    child.on('message', (msg) => {
      if (!isDone) {
        isDone = true;
        clearTimeout(timeout);
        child.kill();
        if (msg.success && msg.base64) {
          resolve(Buffer.from(msg.base64, 'base64'));
        } else {
          reject(new Error(msg.error || 'Worker failed'));
        }
      }
    });

    child.on('error', (err) => {
      if (!isDone) {
        isDone = true;
        clearTimeout(timeout);
        reject(err);
      }
    });

    child.on('exit', (code) => {
      if (!isDone) {
        isDone = true;
        clearTimeout(timeout);
        reject(new Error(`Worker exited with code ${code}`));
      }
    });

    child.send({ inputPath });
  });
}

async function processBgRemovalFal(imageUrlOrDataUri) {
  const falKey = process.env.FAL_KEY;
  if (!falKey) throw new Error('No FAL_KEY available');

  const res = await fetch('https://fal.run/fal-ai/imageutils/rembg', {
    method: 'POST',
    headers: {
      Authorization: 'Key ' + falKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      image_url: imageUrlOrDataUri,
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Fal error (${res.status}): ${errText}`);
  }

  const data = await res.json();
  const cutoutUrl = data?.image?.url || data?.url;
  if (!cutoutUrl) throw new Error('No cutout URL in Fal response');

  const imgRes = await fetch(cutoutUrl);
  if (!imgRes.ok) throw new Error('Failed to download Fal cutout image');
  const arrayBuf = await imgRes.arrayBuffer();
  return Buffer.from(arrayBuf);
}

// @desc    Remove background from image using AI segmentation (Fal.ai + Isolated Worker fallback)
// @route   POST /api/uploads/remove-bg
// @access  Public / User
const removeImageBackground = asyncHandler(async (req, res) => {
  let inputPath = null;
  let dataUriForFal = null;
  const tempFilesToClean = [];

  try {
    if (req.file) {
      const fileBuf = req.file.buffer || (req.file.path ? fs.readFileSync(req.file.path) : null);
      if (req.file.path) tempFilesToClean.push(req.file.path);
      if (fileBuf) {
        const mime =
          req.file.mimetype && req.file.mimetype !== 'application/octet-stream'
            ? req.file.mimetype
            : inferMimeFromName(req.file.originalname);
        dataUriForFal = `data:${mime};base64,${fileBuf.toString('base64')}`;
        if (req.file.path) {
          inputPath = req.file.path;
        } else {
          const ext = path.extname(req.file.originalname) || '.jpg';
          inputPath = path.join(os.tmpdir(), `bg_rem_in_${uuidv4()}${ext}`);
          fs.writeFileSync(inputPath, fileBuf);
          tempFilesToClean.push(inputPath);
        }
      }
    } else if (req.body.imageUrl && typeof req.body.imageUrl === 'string') {
      const imageUrl = req.body.imageUrl.trim();
      if (imageUrl.startsWith('data:image/')) {
        dataUriForFal = imageUrl;
        const matches = imageUrl.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
        if (matches && matches[2]) {
          inputPath = path.join(os.tmpdir(), `bg_rem_in_${uuidv4()}.png`);
          fs.writeFileSync(inputPath, Buffer.from(matches[2], 'base64'));
          tempFilesToClean.push(inputPath);
        }
      } else {
        let fetchUrl = imageUrl;
        if (fetchUrl.includes('d3arutsevouzgm.cloudfront.net')) {
          fetchUrl = fetchUrl.replace('d3arutsevouzgm.cloudfront.net', 'starpix-media-production.s3.ap-south-1.amazonaws.com');
        }
        if (!isAllowedProxyHost(fetchUrl, req)) {
          return res.status(403).json({ success: false, message: 'Image host is not allowed' });
        }
        try {
          const resp = await fetch(fetchUrl);
          if (resp.ok) {
            const arrBuf = await resp.arrayBuffer();
            const buf = Buffer.from(arrBuf);
            const ext = path.extname(fetchUrl.split('?')[0]) || '.jpg';
            inputPath = path.join(os.tmpdir(), `bg_rem_in_${uuidv4()}${ext}`);
            fs.writeFileSync(inputPath, buf);
            tempFilesToClean.push(inputPath);
            const contentType = resp.headers.get('content-type') || 'image/jpeg';
            dataUriForFal = `data:${contentType};base64,${buf.toString('base64')}`;
          } else {
            console.warn(`[UploadController] Failed to download remote imageUrl (${resp.status}): ${fetchUrl}`);
            dataUriForFal = fetchUrl;
          }
        } catch (fetchErr) {
          console.warn('[UploadController] Error fetching imageUrl:', fetchErr.message);
          dataUriForFal = fetchUrl;
        }
      }
    } else if (req.body.imageBase64 && typeof req.body.imageBase64 === 'string') {
      const rawB64 = req.body.imageBase64.replace(/^data:image\/\w+;base64,/, '');
      dataUriForFal = req.body.imageBase64.startsWith('data:') ? req.body.imageBase64 : `data:image/jpeg;base64,${rawB64}`;
      inputPath = path.join(os.tmpdir(), `bg_rem_in_${uuidv4()}.png`);
      fs.writeFileSync(inputPath, Buffer.from(rawB64, 'base64'));
      tempFilesToClean.push(inputPath);
    }

    if (!inputPath && !dataUriForFal) {
      return res.status(400).json({ success: false, message: 'No image provided for background removal' });
    }

    let pngBuffer = null;

    if (process.env.FAL_KEY && dataUriForFal) {
      try {
        pngBuffer = await processBgRemovalFal(dataUriForFal);
      } catch (falErr) {
        console.warn('[UploadController] Fal.ai background removal notice:', falErr.message);
      }
    }

    if (!pngBuffer && inputPath) {
      try {
        pngBuffer = await processBgRemovalWorker(inputPath);
      } catch (workerErr) {
        console.warn('[UploadController] Isolated worker background removal notice:', workerErr.message);
      }
    }

    if (!pngBuffer) {
      throw new Error('Both Fal.ai and local segmentation workers were unable to process image');
    }

    const fileName = `cutout_${Date.now()}.png`;
    const objectKey = `user-cutouts/${uuidv4()}.png`;
    const localUrl = saveLocally(pngBuffer, objectKey, 'user-cutouts', req);

    let s3Url = localUrl;
    try {
      s3Url = await uploadToS3(pngBuffer, fileName, 'image/png', 'user-cutouts', req);
    } catch (_) {}

    res.status(200).json({
      success: true,
      data: {
        url: localUrl || s3Url,
        localUrl,
        s3Url,
        base64: `data:image/png;base64,${pngBuffer.toString('base64')}`,
        size: pngBuffer.length,
      },
    });
  } catch (err) {
    console.error('[UploadController] Error removing background:', err.message);
    res.status(500).json({
      success: false,
      message: 'Failed to remove background: ' + err.message,
    });
  } finally {
    for (const f of tempFilesToClean) {
      safeUnlink(f);
    }
  }
});

module.exports = {
  uploadSingleMedia,
  presignUpload,
  proxyImage,
  removeImageBackground,
};
