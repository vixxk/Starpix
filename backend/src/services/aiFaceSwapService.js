const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');
const { uploadFilePathToS3WithKey } = require('./s3Service');

const execFileAsync = promisify(execFile);

const DEFAULT_AI_PROMPT =
  'High-quality ultra-realistic 8k AI face swap. Swap ONLY the facial identity, skin texture, expression, and features from user image onto target media face. Keep all original clothing, garments, outfit, body, hairstyle, background, lighting, and pose from target media 100% identical, unchanged, and untouched. Do not alter any clothes or attire. Zero distortion.';

// Verified best-in-class fal.ai endpoints (ordered by quality)
const IMAGE_SWAP_MODELS = {
  NANO_BANANA_PRO: 'fal-ai/nano-banana-pro/edit',
  NANO_BANANA_2_1: 'google/nano-banana-2.1/edit',
  LEGACY_FACE_SWAP: 'fal-ai/face-swap',
};

const VIDEO_SWAP_MODELS = {
  MINIMAX_RECAST: 'minimax/h3-max/recast',
  RECAST_PRO: 'fal-ai/recast-pro',
  PIXVERSE_SWAP: 'fal-ai/pixverse/swap',
  WAN_ANIMATE_REPLACE: 'fal-ai/wan/v2.2-14b/animate/replace',
};

const ALLOWED_IMAGE_MODELS = new Set(Object.values(IMAGE_SWAP_MODELS));
const ALLOWED_VIDEO_MODELS = new Set(Object.values(VIDEO_SWAP_MODELS));

const DEFAULT_IMAGE_CHAIN = [
  IMAGE_SWAP_MODELS.NANO_BANANA_PRO,
  IMAGE_SWAP_MODELS.NANO_BANANA_2_1,
  IMAGE_SWAP_MODELS.LEGACY_FACE_SWAP,
];

const DEFAULT_VIDEO_CHAIN = [
  VIDEO_SWAP_MODELS.MINIMAX_RECAST,
  VIDEO_SWAP_MODELS.PIXVERSE_SWAP,
  VIDEO_SWAP_MODELS.WAN_ANIMATE_REPLACE,
];

const getDefaultImageModel = () => {
  const configured = String(process.env.FAL_IMAGE_SWAP_MODEL || '').trim();
  return ALLOWED_IMAGE_MODELS.has(configured) ? configured : IMAGE_SWAP_MODELS.NANO_BANANA_PRO;
};

const getDefaultVideoModel = () => {
  const configured = String(process.env.FAL_VIDEO_SWAP_MODEL || '').trim();
  return ALLOWED_VIDEO_MODELS.has(configured) ? configured : VIDEO_SWAP_MODELS.MINIMAX_RECAST;
};

const getImageResolution = () => {
  const res = String(process.env.FAL_IMAGE_RESOLUTION || '2K').trim().toUpperCase();
  return ['1K', '2K', '4K'].includes(res) ? res : '2K';
};

const getVideoResolution = () => {
  // MiniMax H3 Max Recast OpenAPI enum requires uppercase "768P" | "1080P"
  const res = String(process.env.FAL_VIDEO_RESOLUTION || '768P').trim().toUpperCase();
  return ['768P', '1080P'].includes(res) ? res : '768P';
};

const isKeyframePreswapEnabled = () => {
  const val = String(process.env.FAL_VIDEO_KEYFRAME_PRESWAP ?? 'true').trim().toLowerCase();
  return val !== 'false' && val !== '0' && val !== 'no';
};

const normalizeModelOverride = (rawModel, mediaType = null) => {
  const model = String(rawModel || '').trim();
  if (!model) return '';
  if (mediaType === 'image') return ALLOWED_IMAGE_MODELS.has(model) ? model : '';
  if (mediaType === 'video') return ALLOWED_VIDEO_MODELS.has(model) ? model : '';
  return ALLOWED_IMAGE_MODELS.has(model) || ALLOWED_VIDEO_MODELS.has(model) ? model : '';
};

const getImageFallbackChain = (preferredModel = '') => {
  const override = normalizeModelOverride(preferredModel, 'image');
  const primary = override || getDefaultImageModel();
  return [...new Set([primary, ...DEFAULT_IMAGE_CHAIN])];
};

const getVideoFallbackChain = (preferredModel = '') => {
  const override = normalizeModelOverride(preferredModel, 'video');
  const primary = override || getDefaultVideoModel();
  return [...new Set([primary, ...DEFAULT_VIDEO_CHAIN])];
};

const isGenerativeImageEditor = (endpoint) =>
  endpoint === IMAGE_SWAP_MODELS.NANO_BANANA_PRO || endpoint === IMAGE_SWAP_MODELS.NANO_BANANA_2_1;

const extractCustomNote = (customPrompt) => {
  const trimmed = String(customPrompt || '').trim();
  if (!trimmed || trimmed === DEFAULT_AI_PROMPT) return '';
  return ` Additional template direction: ${trimmed}`;
};

const buildImageSwapPrompt = (faceCount = 1, customPrompt = '') => {
  const count = Math.max(1, Number(faceCount) || 1);
  const extra = extractCustomNote(customPrompt);

  if (count === 1) {
    return (
      'Perform a hyper-realistic, seamless AI face swap. Replace ONLY the face of the main person in image 1 (the target template) ' +
      'with the exact facial identity, eyes, eyebrows, nose, lips, jawline, facial proportions, age, and natural skin tone of the person in image 2. ' +
      'If the same main person appears in multiple frames or panels of image 1 (such as a collage or multi-frame grid), replace that person\'s face consistently in every panel. ' +
      'Match the exact head pose, angle, facial expression, directional lighting, shadows, depth of field, film grain, and color grading of image 1 so it looks natively photographed. ' +
      'Keep ALL original clothing, outfits, jewelry, garments, body, hands, pose, hairstyle, accessories, background, text, borders, and framing from image 1 100% identical and untouched. ' +
      'Preserve exact likeness with natural skin texture and zero beauty-filter drift, zero distortion, no duplicate faces, and no artifacts.' +
      extra
    );
  }

  const mappingParts = [];
  for (let i = 0; i < count; i++) {
    mappingParts.push(`person ${i + 1} (left-to-right) gets the exact face from image ${i + 2}`);
  }

  return (
    `Perform a hyper-realistic, seamless multi-person AI face swap on image 1 (the target template) using ${count} reference face photos. ` +
    `Replace ONLY the faces of the ${count} main people in image 1: ${mappingParts.join('; ')}. ` +
    'Preserve each person\'s exact facial identity, eyes, nose, lips, jawline, age, and natural skin tone with zero identity blending between people. ' +
    'Match each head angle, expression, lighting direction, shadows, film grain, and color grading seamlessly to image 1. ' +
    'Keep ALL original clothing, outfits, jewelry, bodies, hairstyles, poses, vehicles, props, background, text, borders, and composition of image 1 100% identical and untouched. ' +
    'Photorealistic natural finish, zero distortion, no extra faces.' +
    extra
  );
};

const buildVideoSwapPrompt = (faceCount = 1, usedKeyframePreswap = false, customPrompt = '') => {
  const count = Math.max(1, Number(faceCount) || 1);
  const extra = extractCustomNote(customPrompt);

  if (usedKeyframePreswap) {
    return (
      'Replace the main person in the video with the exact person shown in reference image 1, preserving the exact facial identity, natural skin tone, hair, expression, and exact outfit/clothing from reference image 1. ' +
      'Maintain 100% of the original video\'s motion, gestures, head turns, camera movement, scene lighting, cuts, background, and timing seamlessly across every frame.' +
      extra
    );
  }

  if (count === 1) {
    return (
      'Replace ONLY the face and identity of the main person in the video with the person from reference image 1. ' +
      'Preserve the exact facial likeness, skin tone, and features of reference image 1 while matching the video\'s expressions, head pose, lighting, and shadows naturally across every frame. ' +
      'Keep the original clothing, outfit, jewelry, body, gestures, motion, camera movement, cuts, and background of the source video completely unchanged.' +
      extra
    );
  }

  const mapping = [];
  for (let i = 0; i < count; i++) {
    mapping.push(`person ${i + 1} (left-to-right) becomes the person from reference image ${i + 1}`);
  }
  return (
    `Recast the ${count} main people in the video: ${mapping.join('; ')}. ` +
    'Preserve each person\'s exact facial identity and skin tone accurately across all frames and cuts with zero identity swapping between people. ' +
    'Keep the original clothing, outfits, gestures, motion, camera movement, lighting, and background of the source video as consistent as possible.' +
    extra
  );
};

const buildFalPayload = ({
  endpoint,
  mediaUrl,
  faceUrls = [],
  keyframeUrl = '',
  keyframeSeconds = 0,
  customPrompt = '',
  resolution = '',
  usedKeyframePreswap = false,
}) => {
  const validFaces = (Array.isArray(faceUrls) ? faceUrls : [faceUrls]).filter(Boolean);

  if (endpoint === IMAGE_SWAP_MODELS.NANO_BANANA_PRO) {
    return {
      prompt: buildImageSwapPrompt(validFaces.length, customPrompt),
      image_urls: [mediaUrl, ...validFaces],
      aspect_ratio: 'auto',
      resolution: resolution || getImageResolution(),
      output_format: 'jpeg',
    };
  }

  if (endpoint === IMAGE_SWAP_MODELS.NANO_BANANA_2_1) {
    const imgRes = resolution || getImageResolution();
    return {
      prompt: buildImageSwapPrompt(validFaces.length, customPrompt),
      image_urls: [mediaUrl, ...validFaces],
      aspect_ratio: 'auto',
      resolution: imgRes === '4K' ? '2K' : imgRes,
      output_format: 'jpeg',
    };
  }

  if (endpoint === IMAGE_SWAP_MODELS.LEGACY_FACE_SWAP) {
    return {
      base_image_url: mediaUrl,
      swap_image_url: validFaces[0],
    };
  }

  if (endpoint === VIDEO_SWAP_MODELS.MINIMAX_RECAST) {
    // Use pre-swapped outfit-matched keyframe for single-person videos;
    // for 2+ people pass individual reference faces so MiniMax maps left-to-right accurately.
    const refs = usedKeyframePreswap && keyframeUrl && validFaces.length === 1
      ? [keyframeUrl]
      : validFaces.slice(0, 4);
    const normRes = String(resolution || '').trim().toUpperCase();
    const chosenRes = ['768P', '1080P'].includes(normRes) ? normRes : getVideoResolution();
    return {
      video_url: mediaUrl,
      reference_image_urls: refs,
      prompt: buildVideoSwapPrompt(validFaces.length, refs.length === 1 && usedKeyframePreswap && Boolean(keyframeUrl), customPrompt),
      resolution: chosenRes,
    };
  }

  if (endpoint === VIDEO_SWAP_MODELS.RECAST_PRO) {
    const refs = usedKeyframePreswap && keyframeUrl && validFaces.length === 1
      ? [keyframeUrl]
      : validFaces.slice(0, 2);
    return {
      video_url: mediaUrl,
      reference_image_urls: refs,
      prompt: buildVideoSwapPrompt(validFaces.length, refs.length === 1 && usedKeyframePreswap && Boolean(keyframeUrl), customPrompt),
    };
  }

  if (endpoint === VIDEO_SWAP_MODELS.PIXVERSE_SWAP) {
    const keyframeId = keyframeSeconds > 0 ? Math.max(1, Math.round(keyframeSeconds * 24)) : 1;
    const refImage = usedKeyframePreswap && keyframeUrl ? keyframeUrl : validFaces[0];
    return {
      video_url: mediaUrl,
      image_url: refImage,
      mode: 'person',
      keyframe_id: keyframeId,
      original_sound_switch: true,
      resolution: '720p',
    };
  }

  if (endpoint === VIDEO_SWAP_MODELS.WAN_ANIMATE_REPLACE) {
    const refImage = usedKeyframePreswap && keyframeUrl ? keyframeUrl : validFaces[0];
    return {
      video_url: mediaUrl,
      image_url: refImage,
      resolution: '720p',
    };
  }

  throw new Error(`Unsupported AI swap endpoint: ${endpoint}`);
};

/**
 * Builds ordered payload variants for a model (primary first, then minimal strict-schema retries)
 * so optional field rejections (422) never block a valid generation.
 */
const buildFalPayloadVariants = (opts) => {
  const { endpoint, mediaUrl, faceUrls = [] } = opts;
  const validFaces = (Array.isArray(faceUrls) ? faceUrls : [faceUrls]).filter(Boolean);
  const variants = [buildFalPayload(opts)];

  if (endpoint === VIDEO_SWAP_MODELS.MINIMAX_RECAST) {
    variants.push({
      video_url: mediaUrl,
      reference_image_urls: validFaces.slice(0, 4),
      resolution: '768P',
    });
    variants.push({
      video_url: mediaUrl,
      reference_image_urls: validFaces.slice(0, 4),
    });
  } else if (endpoint === VIDEO_SWAP_MODELS.RECAST_PRO) {
    variants.push({
      video_url: mediaUrl,
      reference_image_urls: validFaces.slice(0, 2),
    });
  } else if (endpoint === VIDEO_SWAP_MODELS.PIXVERSE_SWAP) {
    variants.push({
      video_url: mediaUrl,
      image_url: validFaces[0],
      mode: 'person',
      original_sound_switch: true,
      resolution: '720p',
    });
    variants.push({
      video_url: mediaUrl,
      image_url: validFaces[0],
      mode: 'person',
      resolution: '540p',
    });
  } else if (endpoint === VIDEO_SWAP_MODELS.WAN_ANIMATE_REPLACE) {
    variants.push({
      video_url: mediaUrl,
      image_url: validFaces[0],
      resolution: '480p',
    });
  }

  return variants;
};

const extractFalOutputUrl = (resultData) => {
  if (!resultData || typeof resultData !== 'object') return null;
  return (
    resultData?.video?.url ||
    resultData?.images?.[0]?.url ||
    resultData?.image?.url ||
    resultData?.data?.video?.url ||
    resultData?.data?.images?.[0]?.url ||
    resultData?.data?.image?.url ||
    resultData?.output_url ||
    resultData?.video_url ||
    resultData?.image_url ||
    null
  );
};

const getModelDisplayLabel = (endpoint) => {
  switch (endpoint) {
    case IMAGE_SWAP_MODELS.NANO_BANANA_PRO:
      return 'Nano Banana Pro';
    case IMAGE_SWAP_MODELS.NANO_BANANA_2_1:
      return 'Nano Banana 2.1';
    case IMAGE_SWAP_MODELS.LEGACY_FACE_SWAP:
      return 'Face Swap Standard';
    case VIDEO_SWAP_MODELS.MINIMAX_RECAST:
      return 'MiniMax H3 Max Recast';
    case VIDEO_SWAP_MODELS.RECAST_PRO:
      return 'Recast Pro';
    case VIDEO_SWAP_MODELS.PIXVERSE_SWAP:
      return 'PixVerse Swap';
    case VIDEO_SWAP_MODELS.WAN_ANIMATE_REPLACE:
      return 'Wan 2.2 Animate Replace';
    default:
      return endpoint || 'AI Face Swap';
  }
};

// Block SSRF targets before passing URLs to ffprobe/ffmpeg
const isSafePublicHttpUrl = (rawUrl) => {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host === '[::1]' ||
      host.startsWith('127.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch (_) {
    return false;
  }
};

/**
 * Extracts a crisp keyframe from the target video (skipping initial fade-in/black frame)
 * and uploads it to S3 so Stage 1 image face swap can produce an outfit-matched reference.
 */
const extractAndUploadVideoKeyframe = async (videoUrl, req = null) => {
  if (!isSafePublicHttpUrl(videoUrl)) return null;

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'starpix_kf_'));
  const framePath = path.join(tempDir, 'keyframe.jpg');

  try {
    let keyframeSeconds = 0.5;
    try {
      const { stdout } = await execFileAsync(
        'ffprobe',
        [
          '-v', 'error',
          '-protocol_whitelist', 'http,https,tcp,tls,crypto',
          '-show_entries', 'format=duration',
          '-of', 'default=noprint_wrappers=1:nokey=1',
          videoUrl,
        ],
        { timeout: 12000, maxBuffer: 512 * 1024 }
      );
      const duration = parseFloat(String(stdout || '').trim());
      if (Number.isFinite(duration) && duration > 0) {
        keyframeSeconds = duration >= 5 ? 1.0 : Math.max(0.25, Number((duration * 0.2).toFixed(2)));
      }
    } catch (_) {
      keyframeSeconds = 0.5;
    }

    await execFileAsync(
      'ffmpeg',
      [
        '-y',
        '-protocol_whitelist', 'http,https,tcp,tls,crypto',
        '-ss', String(keyframeSeconds),
        '-i', videoUrl,
        '-frames:v', '1',
        '-q:v', '2',
        framePath,
      ],
      { timeout: 20000, maxBuffer: 1024 * 1024 }
    );

    if (!fs.existsSync(framePath) || fs.statSync(framePath).size < 1024) {
      return null;
    }

    const uploaded = await uploadFilePathToS3WithKey(
      framePath,
      `ai_keyframe_${Date.now()}.jpg`,
      'image/jpeg',
      'ai-keyframes',
      req
    );
    if (!uploaded?.url) return null;

    return {
      keyframeUrl: uploaded.url,
      keyframeSeconds,
    };
  } catch (err) {
    console.warn('[AI Swap] Keyframe extraction skipped:', err.message);
    return null;
  } finally {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch (_) {}
  }
};

/**
 * Remuxes the original source video's audio track onto a silent generated MP4 buffer
 * (used for Wan 2.2 Animate Replace). Falls back to the original buffer if source has no audio or remux fails.
 */
const remuxOriginalAudio = async (videoBuffer, originalVideoUrl) => {
  if (!videoBuffer || !isSafePublicHttpUrl(originalVideoUrl)) return videoBuffer;
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'starpix_remux_'));
  const silentPath = path.join(tempDir, 'silent.mp4');
  const outPath = path.join(tempDir, 'with_audio.mp4');

  try {
    fs.writeFileSync(silentPath, videoBuffer);
    await execFileAsync(
      'ffmpeg',
      [
        '-y',
        '-i', silentPath,
        '-protocol_whitelist', 'http,https,tcp,tls,crypto',
        '-i', originalVideoUrl,
        '-map', '0:v:0',
        '-map', '1:a:0?',
        '-c:v', 'copy',
        '-c:a', 'aac',
        '-shortest',
        '-movflags', '+faststart',
        outPath,
      ],
      { timeout: 30000, maxBuffer: 2 * 1024 * 1024 }
    );
    if (fs.existsSync(outPath) && fs.statSync(outPath).size > 1024) {
      return fs.readFileSync(outPath);
    }
  } catch (err) {
    console.warn('[AI Swap] Audio remux skipped:', err.message);
  } finally {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch (_) {}
  }
  return videoBuffer;
};

module.exports = {
  DEFAULT_AI_PROMPT,
  IMAGE_SWAP_MODELS,
  VIDEO_SWAP_MODELS,
  ALLOWED_IMAGE_MODELS,
  ALLOWED_VIDEO_MODELS,
  getDefaultImageModel,
  getDefaultVideoModel,
  getImageResolution,
  getVideoResolution,
  isKeyframePreswapEnabled,
  normalizeModelOverride,
  getImageFallbackChain,
  getVideoFallbackChain,
  isGenerativeImageEditor,
  buildImageSwapPrompt,
  buildVideoSwapPrompt,
  buildFalPayload,
  buildFalPayloadVariants,
  extractFalOutputUrl,
  getModelDisplayLabel,
  extractAndUploadVideoKeyframe,
  remuxOriginalAudio,
  isSafePublicHttpUrl,
};

