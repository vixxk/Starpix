const mongoose = require('mongoose');
const fs = require('fs');
const path = require('path');
const asyncHandler = require('../utils/asyncHandler');
const AIVideoTemplate = require('../models/AIVideoTemplate');
const AIGenerationJob = require('../models/AIGenerationJob');
const Creation = require('../models/Creation');
const Analytics = require('../models/Analytics');
const User = require('../models/User');
const CreditTransaction = require('../models/CreditTransaction');
const { uploadToS3WithKey, uploadFilePathToS3WithKey } = require('../services/s3Service');
const { broadcastBalanceUpdate } = require('../utils/balanceSSE');
const {
  DEFAULT_AI_PROMPT,
  IMAGE_SWAP_MODELS,
  VIDEO_SWAP_MODELS,
  getImageResolution,
  getVideoResolution,
  isKeyframePreswapEnabled,
  normalizeModelOverride,
  getImageFallbackChain,
  getVideoFallbackChain,
  buildFalPayload,
  buildFalPayloadVariants,
  extractFalOutputUrl,
  getModelDisplayLabel,
  extractAndUploadVideoKeyframe,
  remuxOriginalAudio,
  isSafePublicHttpUrl,
} = require('../services/aiFaceSwapService');

const DEAD_CF_HOST = 'd3arutsevouzgm.cloudfront.net';
const S3_CANONICAL_HOST = 'starpix-media-production.s3.ap-south-1.amazonaws.com';
const UPLOADS_ROOT = path.resolve(__dirname, '../../uploads');

const DEFAULT_AI_TEMPLATES = [
  {
    title: 'Vintage Indian Couple Ride',
    description: 'Swap faces into a romantic vintage Indian couple motorcycle ride in historic market',
    category: "Retro 80's",
    mediaType: 'image',
    requiredPhotos: 2,
    videoUrl: `https://${S3_CANONICAL_HOST}/ai-trends/c4902ddb-bfbf-4801-91b8-b0e0ba17af7c.jpg`,
    thumbnailUrl: `https://${S3_CANONICAL_HOST}/ai-trends/c4902ddb-bfbf-4801-91b8-b0e0ba17af7c.jpg`,
    durationSeconds: 0,
    creditsRequired: 30,
    prompt: DEFAULT_AI_PROMPT,
    sortOrder: 1,
    isActive: true,
  },
  {
    title: 'Festival Video Greeting',
    description: 'Celebrate Indian festivals with personalized AI video status',
    category: 'Festival',
    mediaType: 'video',
    requiredPhotos: 1,
    videoUrl: `https://${S3_CANONICAL_HOST}/ai-trends/30417dc3-079a-4429-ac6d-c64570ab75ca.mp4`,
    thumbnailUrl: `https://${S3_CANONICAL_HOST}/ai-trends/acdbc14c-5cb7-4234-a8a3-72d716233c26.jpg`,
    durationSeconds: 10,
    creditsRequired: 35,
    prompt: DEFAULT_AI_PROMPT,
    sortOrder: 2,
    isActive: true,
  },
  {
    title: 'Retro Six Frames',
    description: 'Transform into a 6-frame retro 80s vintage photo grid',
    category: "Retro 80's",
    mediaType: 'image',
    requiredPhotos: 1,
    videoUrl: `https://${S3_CANONICAL_HOST}/ai-trends/4c03b402-0f4b-46a6-8241-c3ddc6288dbf.jpg`,
    thumbnailUrl: `https://${S3_CANONICAL_HOST}/ai-trends/4c03b402-0f4b-46a6-8241-c3ddc6288dbf.jpg`,
    durationSeconds: 0,
    creditsRequired: 25,
    prompt: DEFAULT_AI_PROMPT,
    sortOrder: 3,
    isActive: true,
  },
  {
    title: '1980s Bollywood Portrait',
    description: 'Golden hour vintage 80s Bollywood cinematic saree portrait',
    category: "Retro 80's",
    mediaType: 'image',
    requiredPhotos: 1,
    videoUrl: `https://${S3_CANONICAL_HOST}/ai-trends/d0b84582-8bc9-428b-bef6-1ba72f1cc506.jpg`,
    thumbnailUrl: `https://${S3_CANONICAL_HOST}/ai-trends/d0b84582-8bc9-428b-bef6-1ba72f1cc506.jpg`,
    durationSeconds: 0,
    creditsRequired: 25,
    prompt: DEFAULT_AI_PROMPT,
    sortOrder: 4,
    isActive: true,
  },
  {
    title: 'Mahadev Bhakti AI Status',
    description: 'Immerse into divine Mahadev Shivratri devotional video status',
    category: 'Devotional',
    mediaType: 'video',
    requiredPhotos: 1,
    videoUrl: `https://${S3_CANONICAL_HOST}/ai-trends/467cee21-384e-4b12-8c02-57448054f331.mp4`,
    thumbnailUrl: `https://${S3_CANONICAL_HOST}/ai-trends/45bbd4f0-cf2e-42ea-8ca4-b6c0f2beff56.jpg`,
    durationSeconds: 10,
    creditsRequired: 35,
    prompt: DEFAULT_AI_PROMPT,
    sortOrder: 5,
    isActive: true,
  },
];

const isValidObjectId = (id) => Boolean(id && mongoose.Types.ObjectId.isValid(String(id)));

const isImageUrl = (url) => {
  if (!url || typeof url !== 'string') return false;
  const clean = url.split('?')[0].toLowerCase();
  if (clean.match(/\.(mp4|webm|mov|m4v|mkv|avi)$/)) return false;
  if (clean.match(/\.(jpg|jpeg|png|webp|gif)$/)) return true;
  return true;
};

const normalizeMediaUrl = (url) => {
  if (!url || typeof url !== 'string') return '';
  let out = url.trim();
  if (out.includes(DEAD_CF_HOST)) {
    out = out.replace(DEAD_CF_HOST, S3_CANONICAL_HOST);
  }
  return out;
};

const getFalKey = () => {
  const key = process.env.FAL_KEY;
  if (!key || !key.trim() || key.includes('mock') || key.includes('xxxxx')) {
    return null;
  }
  return key.trim();
};

// Safe face URL sanitizer — unwraps proxies first, handles prod EC2 local /uploads/,
// blocks path traversal/SSRF, and guarantees a public HTTPS S3 URL for fal.ai.
const sanitizeFaceToPublicUrl = async (rawFace, req) => {
  if (!rawFace || typeof rawFace !== 'string') {
    throw new Error('Invalid face photo provided.');
  }
  let face = normalizeMediaUrl(rawFace);

  // 1. Unwrap proxy-image URLs FIRST (even if double-wrapped)
  for (let i = 0; i < 2; i++) {
    if (!face.includes('/api/uploads/proxy-image')) break;
    try {
      const u = new URL(face, 'http://localhost');
      const inner = u.searchParams.get('url');
      if (inner && (inner.startsWith('/') || /^https?:\/\//i.test(inner))) {
        face = normalizeMediaUrl(inner);
      } else {
        break;
      }
    } catch (_) {
      break;
    }
  }

  // 2. Reject device-local URIs that the server cannot access
  if (face.startsWith('file://') || face.startsWith('content://') || face.startsWith('ph://')) {
    const err = new Error('Photo upload did not complete. Please select your photo again and retry.');
    err.statusCode = 400;
    err.code = 'LOCAL_URI_UNREACHABLE';
    throw err;
  }

  // 3. Base64 data URI -> upload to S3
  if (face.startsWith('data:image/')) {
    const matches = face.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
    if (!matches) {
      const err = new Error('Invalid base64 image data.');
      err.statusCode = 400;
      throw err;
    }
    const mimeType = matches[1];
    const buffer = Buffer.from(matches[2], 'base64');
    const ext = mimeType.includes('png') ? '.png' : mimeType.includes('webp') ? '.webp' : '.jpg';
    const uploaded = await uploadToS3WithKey(buffer, `user_face_${Date.now()}${ext}`, mimeType, 'ai-faces', req);
    return uploaded.url;
  }

  // 4. Local /uploads/... path (relative, dev LAN, OR server's own production host!)
  const reqHost = req?.get ? String(req.get('host') || '').toLowerCase() : '';
  const isLocalServerUpload =
    face.includes('/uploads/') &&
    (face.startsWith('/') ||
      face.includes('localhost') ||
      face.includes('127.0.0.1') ||
      face.includes('192.168.') ||
      (reqHost && face.toLowerCase().includes(reqHost)));

  if (isLocalServerUpload) {
    const subPath = face.substring(face.indexOf('/uploads/') + '/uploads/'.length).split('?')[0];
    const resolved = path.resolve(UPLOADS_ROOT, subPath);
    if (resolved.startsWith(UPLOADS_ROOT + path.sep) && fs.existsSync(resolved)) {
      const ext = path.extname(resolved).toLowerCase() || '.jpg';
      const mimeType = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
      const uploaded = await uploadFilePathToS3WithKey(resolved, `user_face_${Date.now()}${ext}`, mimeType, 'ai-faces', req);
      return uploaded.url;
    }
    const err = new Error('Profile photo could not be found on the server. Please select a photo or re-upload in Profile.');
    err.statusCode = 400;
    throw err;
  }

  // 5. Already a public HTTPS S3 URL -> use directly (fast path)
  if (/^https:\/\//i.test(face) && face.toLowerCase().includes('amazonaws.com')) {
    return face;
  }

  // 6. Any other public HTTP(S) URL (e.g. non-HTTPS EC2 URL or external host) -> mirror to S3 HTTPS
  if (/^https?:\/\//i.test(face)) {
    if (!isSafePublicHttpUrl(face)) {
      const err = new Error('Profile photo URL is not reachable by the AI engine. Please select a photo from gallery.');
      err.statusCode = 400;
      throw err;
    }
    if (/^http:\/\//i.test(face)) {
      try {
        const resp = await fetch(face, { signal: AbortSignal.timeout(15000) });
        if (resp.ok) {
          const contentType = (resp.headers.get('content-type') || 'image/jpeg').split(';')[0].trim().toLowerCase();
          if (contentType.startsWith('image/')) {
            const buffer = Buffer.from(await resp.arrayBuffer());
            if (buffer.length > 0) {
              const ext = contentType.includes('png') ? '.png' : contentType.includes('webp') ? '.webp' : '.jpg';
              const uploaded = await uploadToS3WithKey(buffer, `user_face_${Date.now()}${ext}`, contentType, 'ai-faces', req);
              return uploaded.url;
            }
          }
        }
      } catch (mirrorErr) {
        console.warn('[AI Face] Could not mirror HTTP profile photo to S3:', mirrorErr.message);
      }
    }
    return face;
  }

  const err = new Error('Unsupported face photo URL. Please upload a clear JPG or PNG photo.');
  err.statusCode = 400;
  throw err;
};

// Atomic idempotent refund on job failure or cancellation
const refundJobCreditsIfNeeded = async (job, reasonText = 'AI generation failed — automatic refund') => {
  if (!job || !job.creditsCharged || job.creditsCharged <= 0) return null;

  const marked = await AIGenerationJob.findOneAndUpdate(
    { _id: job._id, creditsRefunded: false },
    { $set: { creditsRefunded: true } },
    { new: true }
  );
  if (!marked) return null; // Already refunded by a concurrent poller

  const updatedUser = await User.findByIdAndUpdate(
    job.userId,
    { $inc: { credits: job.creditsCharged } },
    { new: true }
  );
  const newBalance = updatedUser ? updatedUser.credits : 0;

  try {
    await CreditTransaction.create({
      userId: job.userId,
      type: 'credit',
      amount: job.creditsCharged,
      balanceAfter: newBalance,
      reason: 'refund',
      title: 'AI Generation Refund',
      description: `${job.templateTitle || 'AI Face Swap'} — ${reasonText} (+${job.creditsCharged} Credits)`,
      metadata: {
        jobId: String(job._id),
        templateId: job.templateId ? String(job.templateId) : '',
      },
    });
  } catch (txErr) {
    console.error('[AI Job] Failed to log refund transaction:', txErr.message);
  }

  try {
    broadcastBalanceUpdate(job.userId, { credits: newBalance, reason: 'ai_refund' });
  } catch (_) {}

  return newBalance;
};

// Submit a job to the fal.ai Queue API
const submitToFalQueue = async (endpoint, payload, falKey) => {
  const res = await fetch(`https://queue.fal.run/${endpoint}`, {
    method: 'POST',
    headers: {
      Authorization: `Key ${falKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const text = await res.text();
  if (!res.ok) {
    const err = new Error(`fal.ai rejected request (${res.status}): ${text.slice(0, 300)}`);
    err.statusCode = res.status >= 400 && res.status < 500 ? 422 : 502;
    err.rawBody = text;
    throw err;
  }

  const data = JSON.parse(text);
  if (!data.request_id || !data.status_url || !data.response_url) {
    throw new Error('Invalid response from fal.ai queue API.');
  }
  return data;
};

// Submit a model trying its primary payload first, then minimal strict-schema retries on 422
const submitModelWithRetries = async (endpoint, opts, falKey) => {
  const variants = buildFalPayloadVariants({ endpoint, ...opts });
  let lastErr = null;
  for (let i = 0; i < variants.length; i++) {
    try {
      const queued = await submitToFalQueue(endpoint, variants[i], falKey);
      return { queued, usedVariantIndex: i };
    } catch (err) {
      lastErr = err;
      const isSchemaRejection = err.statusCode === 422;
      console.warn(
        `[AI Proxy] Submission failed for ${endpoint} (variant ${i + 1}/${variants.length}):`,
        err.message
      );
      if (!isSchemaRejection) break;
    }
  }
  throw lastErr || new Error(`Failed to submit to ${endpoint}`);
};

const ensureCreationForCompletedJob = async (completedJob, { trackAnalytics = false } = {}) => {
  if (!completedJob || completedJob.status !== 'completed' || !completedJob.resultUrl || completedJob.creationId) {
    return completedJob;
  }

  try {
    const existingCreation = await Creation.findOne({
      userId: completedJob.userId,
      imageUrl: completedJob.resultUrl,
    });
    const mediaType = completedJob.mediaType === 'video' ? 'video' : 'image';
    const creation =
      existingCreation ||
      (await Creation.create({
        userId: completedJob.userId,
        aiTemplateId: completedJob.templateId || null,
        templateTitle: completedJob.templateTitle || 'AI Face Swap Creation',
        imageUrl: completedJob.resultUrl,
        s3Key: completedJob.s3Key || '',
        mediaType,
        format: mediaType === 'video' ? 'mp4' : 'jpg',
        isAi: true,
        downloadedAt: completedJob.completedAt || new Date(),
      }));

    completedJob.creationId = creation._id;
    await completedJob.save();

    if (!existingCreation && trackAnalytics) {
      if (completedJob.templateId && isValidObjectId(completedJob.templateId)) {
        await AIVideoTemplate.findByIdAndUpdate(completedJob.templateId, { $inc: { uses: 1 } });
      }
      await Analytics.create({
        eventType: 'template_download',
        userId: completedJob.userId,
        templateId: completedJob.templateId || null,
      }).catch(() => {});
    }
  } catch (dbErr) {
    console.error('[AI Job] Creation record save warning:', dbErr.message);
  }

  return completedJob;
};

// Persist completed fal.ai output into S3 + Creation collection (once per job)
const finalizeCompletedJob = async (job, rawResultUrl, detectedMediaType) => {
  const existing = await AIGenerationJob.findById(job._id);
  if (!existing) return null;
  if (existing.status === 'completed') {
    if (!existing.creationId && existing.resultUrl) {
      return await ensureCreationForCompletedJob(existing, { trackAnalytics: true });
    }
    return existing;
  }

  let finalUrl = rawResultUrl;
  let finalKey = '';
  let finalMediaType = detectedMediaType || existing.mediaType || 'image';

  try {
    const fetchResp = await fetch(rawResultUrl);
    if (!fetchResp.ok) {
      throw new Error(`Failed to fetch generated media (HTTP ${fetchResp.status})`);
    }
    const contentType = (fetchResp.headers.get('content-type') || '').toLowerCase();
    const arrayBuf = await fetchResp.arrayBuffer();
    let buffer = Buffer.from(arrayBuf);

    if (contentType.startsWith('video/')) {
      finalMediaType = 'video';
    } else if (contentType.startsWith('image/')) {
      finalMediaType = 'image';
    } else if (buffer.length > 8 && buffer.slice(4, 8).toString() === 'ftyp') {
      finalMediaType = 'video';
    } else if (
      (buffer[0] === 0xff && buffer[1] === 0xd8) ||
      (buffer[0] === 0x89 && buffer.slice(1, 4).toString() === 'PNG')
    ) {
      finalMediaType = 'image';
    }

    // Preserve original soundtrack for Wan 2.2 Animate Replace (model output is silent)
    if (
      finalMediaType === 'video' &&
      existing.falEndpoint === VIDEO_SWAP_MODELS.WAN_ANIMATE_REPLACE &&
      existing.targetMediaUrl
    ) {
      buffer = await remuxOriginalAudio(buffer, existing.targetMediaUrl);
    }

    const ext = finalMediaType === 'video' ? '.mp4' : '.jpg';
    const mimeType = finalMediaType === 'video' ? 'video/mp4' : 'image/jpeg';
    const uploaded = await uploadToS3WithKey(buffer, `ai_creation_${Date.now()}${ext}`, mimeType, 'ai-creations');
    finalUrl = uploaded.url;
    finalKey = uploaded.key;
  } catch (storeErr) {
    console.error('[AI Job] Failed to persist generated output to S3:', storeErr.message);
    // Still use rawResultUrl if it's a valid HTTPS fal.media URL so user doesn't lose a paid render
    if (!/^https?:\/\//i.test(finalUrl)) {
      throw storeErr;
    }
  }

  // Atomic transition to completed so concurrent pollers don't create duplicate Creation docs
  const completedJob = await AIGenerationJob.findOneAndUpdate(
    { _id: job._id, status: { $in: ['queued', 'processing'] } },
    {
      $set: {
        status: 'completed',
        stage: 'completed',
        progress: 100,
        resultUrl: finalUrl,
        s3Key: finalKey,
        mediaType: finalMediaType,
        completedAt: new Date(),
      },
    },
    { new: true }
  );

  if (!completedJob) {
    const latest = await AIGenerationJob.findById(job._id);
    if (latest && latest.status === 'completed' && !latest.creationId && latest.resultUrl) {
      return await ensureCreationForCompletedJob(latest, { trackAnalytics: true });
    }
    return latest;
  }

  return await ensureCreationForCompletedJob(completedJob, { trackAnalytics: true });
};

const failJobAndRefund = async (job, errorCode, errorMessage) => {
  const failedJob = await AIGenerationJob.findOneAndUpdate(
    { _id: job._id, status: { $in: ['queued', 'processing'] } },
    {
      $set: {
        status: 'failed',
        stage: 'failed',
        errorCode: errorCode || 'GENERATION_FAILED',
        errorMessage: errorMessage || 'AI generation failed. Your credits have been refunded.',
        completedAt: new Date(),
      },
    },
    { new: true }
  );
  if (failedJob) {
    await refundJobCreditsIfNeeded(failedJob, errorMessage || 'AI generation failed');
    return failedJob;
  }
  return await AIGenerationJob.findById(job._id);
};

// Per-job mutex prevents background poller and client poller from double-advancing stages
const syncInFlight = new Map();

// Advance a queued/processing job by polling fal.ai Queue API once
const syncJobWithFal = async (jobId) => {
  const idStr = String(jobId);
  if (syncInFlight.has(idStr)) {
    return syncInFlight.get(idStr);
  }
  const run = syncJobWithFalInner(idStr).finally(() => {
    syncInFlight.delete(idStr);
  });
  syncInFlight.set(idStr, run);
  return run;
};

const syncJobWithFalInner = async (jobId) => {
  let job = await AIGenerationJob.findById(jobId);
  if (!job || !['queued', 'processing'].includes(job.status)) return job;

  const falKey = getFalKey();
  if (!falKey) {
    return await failJobAndRefund(
      job,
      'AI_SERVICE_UNAVAILABLE',
      'AI generation service is not configured right now. Your credits have been refunded.'
    );
  }

  // Timeout stale jobs after 12 minutes (allows 2-stage outfit-matched HD video recasts)
  const ageMs = Date.now() - new Date(job.createdAt).getTime();
  if (ageMs > 12 * 60 * 1000) {
    return await failJobAndRefund(
      job,
      'GENERATION_TIMEOUT',
      'AI generation timed out. Your credits have been refunded — please try again.'
    );
  }

  // Helper: submit the next model in a fallback chain without refunding unless all models fail
  const trySubmitNextEndpoint = async (candidateEndpoints, opts = {}) => {
    const {
      mediaUrl = job.targetMediaUrl,
      faceUrls = job.userFaceUrls,
      keyframeUrl = job.preparedKeyframeUrl || '',
      keyframeSeconds = job.keyframeSeconds || 0,
      usedKeyframePreswap = Boolean(job.usedKeyframePreswap),
      nextPhase = job.jobPhase || 'standard',
      resolution = job.modelResolution || '',
      stageText = null,
      progressVal = null,
    } = opts;

    const queue = Array.isArray(candidateEndpoints) ? [...candidateEndpoints] : [];
    const attempted = new Set(job.attemptedEndpoints || []);
    const errors = [];

    while (queue.length > 0) {
      const nextEndpoint = queue.shift();
      if (!nextEndpoint || attempted.has(nextEndpoint)) continue;
      attempted.add(nextEndpoint);
      try {
        const { queued } = await submitModelWithRetries(
          nextEndpoint,
          {
            mediaUrl,
            faceUrls,
            keyframeUrl,
            keyframeSeconds,
            customPrompt: job.customPrompt || '',
            resolution,
            usedKeyframePreswap,
          },
          falKey
        );
        job.jobPhase = nextPhase;
        job.falEndpoint = nextEndpoint;
        job.falRequestId = queued.request_id;
        job.falStatusUrl = queued.status_url;
        job.falResponseUrl = queued.response_url;
        job.falCancelUrl = queued.cancel_url || '';
        job.fallbackEndpoints = queue;
        job.attemptedEndpoints = Array.from(attempted);
        job.usedKeyframePreswap = usedKeyframePreswap;
        job.preparedKeyframeUrl = keyframeUrl;
        job.keyframeSeconds = keyframeSeconds;
        job.pendingFaces =
          nextPhase === 'standard' &&
          nextEndpoint === IMAGE_SWAP_MODELS.LEGACY_FACE_SWAP &&
          Array.isArray(faceUrls) &&
          faceUrls.length > 1
            ? faceUrls.slice(1)
            : [];
        job.totalFaceSwaps =
          nextPhase === 'standard' &&
          nextEndpoint === IMAGE_SWAP_MODELS.LEGACY_FACE_SWAP
            ? Math.max(1, (faceUrls || []).length)
            : 1;
        job.completedFaceSwaps = 0;
        job.status = 'processing';
        if (stageText) job.stage = stageText;
        if (progressVal !== null) job.progress = Math.max(job.progress || 10, progressVal);
        await job.save();
        return job;
      } catch (subErr) {
        const msg = `${nextEndpoint}: ${subErr.message}`;
        errors.push(msg);
        console.warn(`[AI Job] Fallback submission failed for ${msg}`);
      }
    }
    if (errors.length > 0) {
      job.lastProviderError = errors.join(' | ').slice(0, 1000);
      await job.save().catch(() => {});
    }
    return null;
  };

  // Helper: handle a failed fal.ai stage (either advance video prep -> video swap, try fallback model, or refund)
  const handleStageFailure = async (errorCode, errorMessage) => {
    if (job.jobPhase === 'video_keyframe_prep') {
      // Keyframe pre-swap failed — seamlessly fall back to Stage 2 using user's raw face photos
      console.warn('[AI Job] Keyframe pre-swap failed; continuing directly to video swap.');
      const started = await trySubmitNextEndpoint(job.fallbackEndpoints, {
        mediaUrl: job.targetMediaUrl,
        faceUrls: job.userFaceUrls,
        keyframeUrl: '',
        keyframeSeconds: job.keyframeSeconds || 0,
        usedKeyframePreswap: false,
        nextPhase: 'video_swap',
        resolution: job.modelResolution || getVideoResolution(),
        stageText: 'Generating AI video...',
        progressVal: 32,
      });
      if (started) return started;
    } else if (Array.isArray(job.fallbackEndpoints) && job.fallbackEndpoints.length > 0) {
      const started = await trySubmitNextEndpoint(job.fallbackEndpoints, {
        mediaUrl: job.targetMediaUrl,
        faceUrls: job.userFaceUrls,
        keyframeUrl: job.preparedKeyframeUrl || '',
        keyframeSeconds: job.keyframeSeconds || 0,
        usedKeyframePreswap: Boolean(job.usedKeyframePreswap),
        nextPhase: job.jobPhase || 'standard',
        resolution: job.modelResolution || '',
        stageText:
          job.mediaType === 'video'
            ? 'Refining AI video with backup engine...'
            : 'Refining AI face swap...',
        progressVal: Math.max(job.progress || 20, 35),
      });
      if (started) return started;
    }
    return await failJobAndRefund(job, errorCode, errorMessage);
  };

  try {
    const statusRes = await fetch(job.falStatusUrl, {
      headers: { Authorization: `Key ${falKey}` },
    });

    if (!statusRes.ok) {
      if (statusRes.status >= 400 && statusRes.status < 500 && statusRes.status !== 429) {
        return await handleStageFailure(
          'PROVIDER_ERROR',
          `AI provider returned an error (${statusRes.status}). Your credits have been refunded.`
        );
      }
      return job; // Transient 5xx / 429: retry on next poll
    }

    const statusData = await statusRes.json();
    const falStatus = String(statusData.status || '').toUpperCase();

    if (falStatus === 'IN_QUEUE') {
      const pos = typeof statusData.queue_position === 'number' ? statusData.queue_position : null;
      const nextProgress = job.jobPhase === 'video_swap'
        ? Math.max(job.progress || 30, 35)
        : Math.max(job.progress || 5, 12);
      job.status = 'queued';
      job.stage = pos !== null && pos > 0
        ? `Queued (#${pos})`
        : (job.jobPhase === 'video_keyframe_prep' ? 'Matching face & outfit...' : 'Queued — starting soon');
      job.progress = nextProgress;
      await job.save();
      return job;
    }

    if (falStatus === 'IN_PROGRESS') {
      const swapRatio = job.totalFaceSwaps > 1 ? job.completedFaceSwaps / job.totalFaceSwaps : 0;
      let nextProgress;
      let nextStage;
      if (job.jobPhase === 'video_keyframe_prep') {
        nextProgress = Math.min(28, Math.max(job.progress || 12, 22));
        nextStage = 'Matching face & outfit...';
      } else if (job.mediaType === 'video') {
        nextProgress = Math.min(88, Math.max(job.progress || 35, 58));
        nextStage = 'Generating high-quality AI video...';
      } else if (job.totalFaceSwaps > 1) {
        nextProgress = Math.min(88, Math.max(job.progress || 20, Math.round(25 + swapRatio * 45 + 15)));
        nextStage = `Blending face ${Math.min(job.completedFaceSwaps + 1, job.totalFaceSwaps)} of ${job.totalFaceSwaps}...`;
      } else {
        nextProgress = Math.min(88, Math.max(job.progress || 20, 52));
        nextStage = 'Applying ultra-realistic face swap...';
      }
      job.status = 'processing';
      job.stage = nextStage;
      job.progress = nextProgress;
      await job.save();
      return job;
    }

    if (falStatus === 'COMPLETED') {
      const resultRes = await fetch(job.falResponseUrl, {
        headers: { Authorization: `Key ${falKey}` },
      });
      const resultText = await resultRes.text();
      if (!resultRes.ok) {
        return await handleStageFailure(
          'PROVIDER_RESULT_ERROR',
          resultText.toLowerCase().includes('no face')
            ? 'No clear face was detected in the photo. Please try a well-lit front-facing photo. Credits refunded.'
            : 'AI generation could not produce a result. Your credits have been refunded.'
        );
      }

      const resultData = JSON.parse(resultText);
      const outputUrl = extractFalOutputUrl(resultData);

      if (!outputUrl) {
        return await handleStageFailure(
          'EMPTY_OUTPUT',
          'AI provider returned no output media. Your credits have been refunded.'
        );
      }

      // Stage 1 finished for video template: chain Stage 2 using the outfit-matched swapped keyframe!
      if (job.jobPhase === 'video_keyframe_prep') {
        const startedVideo = await trySubmitNextEndpoint(job.fallbackEndpoints, {
          mediaUrl: job.targetMediaUrl,
          faceUrls: job.userFaceUrls,
          keyframeUrl: outputUrl,
          keyframeSeconds: job.keyframeSeconds || 0,
          usedKeyframePreswap: true,
          nextPhase: 'video_swap',
          resolution: job.modelResolution || getVideoResolution(),
          stageText: 'Generating high-quality AI video...',
          progressVal: 35,
        });
        if (startedVideo) return startedVideo;
        return await failJobAndRefund(
          job,
          'AI_PROVIDER_ERROR',
          'Could not start video generation after preparing your photo. Your credits have been refunded.'
        );
      }

      // Sequential multi-face fallback (only when using legacy fal-ai/face-swap)
      if (
        job.mediaType === 'image' &&
        job.falEndpoint === IMAGE_SWAP_MODELS.LEGACY_FACE_SWAP &&
        Array.isArray(job.pendingFaces) &&
        job.pendingFaces.length > 0
      ) {
        const nextFace = job.pendingFaces[0];
        const remaining = job.pendingFaces.slice(1);
        const queuedNext = await submitToFalQueue(
          IMAGE_SWAP_MODELS.LEGACY_FACE_SWAP,
          buildFalPayload({
            endpoint: IMAGE_SWAP_MODELS.LEGACY_FACE_SWAP,
            mediaUrl: outputUrl,
            faceUrls: [nextFace],
          }),
          falKey
        );

        job.falRequestId = queuedNext.request_id;
        job.falStatusUrl = queuedNext.status_url;
        job.falResponseUrl = queuedNext.response_url;
        job.falCancelUrl = queuedNext.cancel_url || '';
        job.pendingFaces = remaining;
        job.completedFaceSwaps = (job.completedFaceSwaps || 0) + 1;
        job.status = 'processing';
        job.stage = `Blending face ${job.completedFaceSwaps + 1} of ${job.totalFaceSwaps}...`;
        job.progress = Math.min(85, Math.round((job.completedFaceSwaps / job.totalFaceSwaps) * 75) + 10);
        await job.save();
        return job;
      }

      const detectedType = resultData?.video?.url || resultData?.video_url ? 'video' : (job.mediaType === 'video' ? 'video' : 'image');
      return await finalizeCompletedJob(job, outputUrl, detectedType);
    }

    if (falStatus === 'FAILED' || falStatus === 'CANCELLED' || falStatus === 'ERROR') {
      return await handleStageFailure(
        'PROVIDER_FAILED',
        'AI generation failed on the provider side. Your credits have been refunded.'
      );
    }

    return job;
  } catch (err) {
    console.error('[AI Job Sync Warning]:', err.message);
    return job; // Keep in-flight; next poll retries
  }
};

// Lightweight background poll runner so jobs finish & save to Downloads even if user exits the screen
const activePollers = new Set();
const scheduleBackgroundPolling = (jobId) => {
  const idStr = String(jobId);
  if (activePollers.has(idStr)) return;
  activePollers.add(idStr);

  const pollOnce = async (attempt = 0) => {
    try {
      const updated = await syncJobWithFal(idStr);
      if (!updated || !['queued', 'processing'].includes(updated.status) || attempt > 90) {
        activePollers.delete(idStr);
        return;
      }
    } catch (_) {
      if (attempt > 90) {
        activePollers.delete(idStr);
        return;
      }
    }
    const delayMs = attempt < 10 ? 3000 : 5000;
    const t = setTimeout(() => pollOnce(attempt + 1), delayMs);
    if (typeof t.unref === 'function') t.unref();
  };

  const start = setTimeout(() => pollOnce(0), 2500);
  if (typeof start.unref === 'function') start.unref();
};

const serializeJob = async (job) => {
  const userDoc = await User.findById(job.userId).select('credits');
  return {
    jobId: String(job._id),
    _id: String(job._id),
    templateId: job.templateId ? String(job.templateId) : null,
    templateTitle: job.templateTitle,
    mediaType: job.mediaType,
    status: job.status,
    stage: job.stage,
    progress: job.progress,
    creditsCharged: job.creditsCharged,
    creditsRefunded: job.creditsRefunded,
    remainingCredits: userDoc ? userDoc.credits : undefined,
    resultUrl: job.resultUrl || null,
    videoUrl: job.resultUrl || null,
    imageUrl: job.resultUrl || null,
    creationId: job.creationId ? String(job.creationId) : null,
    modelUsed: job.falEndpoint || null,
    modelLabel: getModelDisplayLabel(job.falEndpoint),
    errorCode: job.errorCode || null,
    errorMessage: job.errorMessage || null,
    createdAt: job.createdAt,
    completedAt: job.completedAt,
  };
};

// @desc    Get active AI video/image templates
// @route   GET /api/ai-video/templates
// @access  Public
const getAIVideoTemplates = asyncHandler(async (req, res) => {
  const { category, type } = req.query;
  const filter = { isActive: true };
  if (category && category !== 'All') {
    filter.category = category;
  }
  if (type && ['video', 'image'].includes(type)) {
    filter.mediaType = type;
  }

  let [templates, activeFeed] = await Promise.all([
    AIVideoTemplate.find(filter).sort({ sortOrder: 1, createdAt: -1 }),
    require('../utils/customFeed').getActiveFeedConfig('ai_video'),
  ]);

  // Auto-seed ONLY when collection is completely empty (never overwrite admin hiding all templates)
  if (templates.length === 0 && (!category || category === 'All') && !type) {
    const totalCount = await AIVideoTemplate.countDocuments({});
    if (totalCount === 0) {
      templates = await AIVideoTemplate.insertMany(DEFAULT_AI_TEMPLATES);
    }
  }

  if (activeFeed) {
    templates = require('../utils/customFeed').applyCustomFeedOrder(templates, activeFeed);
  }

  res.status(200).json({
    success: true,
    data: templates,
  });
});

// @desc    Queue async AI Face Swap (Video or Image) via fal.ai Queue API
// @route   POST /api/ai-video/generate
// @access  Private (User)
const generateAIVideo = asyncHandler(async (req, res) => {
  const { templateId, targetVideoUrl, targetImageUrl, userImageUrl, userImageUrls, mediaType: reqMediaType } = req.body;

  const falKey = getFalKey();
  if (!falKey) {
    return res.status(503).json({
      success: false,
      code: 'AI_SERVICE_UNAVAILABLE',
      message: 'AI generation is temporarily unavailable. No credits were deducted.',
    });
  }

  let rawFaces = [];
  if (Array.isArray(userImageUrls) && userImageUrls.length > 0) {
    rawFaces = userImageUrls.filter(Boolean);
  } else if (userImageUrl) {
    rawFaces = [userImageUrl];
  } else if (req.user?.profilePhoto) {
    rawFaces = [req.user.profilePhoto];
  }

  if (rawFaces.length === 0) {
    return res.status(400).json({
      success: false,
      code: 'FACE_PHOTO_REQUIRED',
      message: 'Please upload at least one clear face photo before generating.',
    });
  }

  let template = null;
  if (templateId) {
    if (!isValidObjectId(templateId)) {
      return res.status(400).json({
        success: false,
        code: 'INVALID_TEMPLATE_ID',
        message: 'Selected AI template is invalid. Please refresh and try again.',
      });
    }
    template = await AIVideoTemplate.findById(templateId);
    if (!template) {
      return res.status(404).json({
        success: false,
        code: 'TEMPLATE_NOT_FOUND',
        message: 'AI template not found. It may have been removed.',
      });
    }
  }

  const mediaUrl = normalizeMediaUrl(template?.videoUrl || targetImageUrl || targetVideoUrl);
  const mediaType = template?.mediaType || reqMediaType || (isImageUrl(mediaUrl) ? 'image' : 'video');
  const creditsRequired =
    template && template.creditsRequired !== undefined && template.creditsRequired !== null
      ? Math.max(0, Number(template.creditsRequired))
      : mediaType === 'video'
      ? 35
      : 25;

  if (!mediaUrl || !/^https?:\/\//i.test(mediaUrl)) {
    return res.status(400).json({
      success: false,
      code: 'INVALID_TARGET_MEDIA',
      message: 'Target template media is missing or invalid.',
    });
  }

  // Ensure all user face photos are accessible HTTPS URLs BEFORE charging credits
  const sanitizedFaces = [];
  for (const f of rawFaces) {
    const publicFace = await sanitizeFaceToPublicUrl(f, req);
    sanitizedFaces.push(publicFace);
  }

  const isVideoTemplate = mediaType === 'video' && !isImageUrl(mediaUrl);
  const customPrompt = template?.prompt || '';
  const imageChain = getImageFallbackChain(template?.aiModel || '');
  const videoChain = getVideoFallbackChain(template?.aiModel || '');
  const modelResolution = isVideoTemplate ? getVideoResolution() : getImageResolution();

  // For single-person video templates, extract a clean video keyframe first so Stage 1 image face swap
  // can match the exact outfit, jewelry, lighting & pose before Stage 2 animates the video.
  let keyframePrep = null;
  const shouldAttemptKeyframePreswap =
    isVideoTemplate &&
    isKeyframePreswapEnabled() &&
    (sanitizedFaces.length === 1 || videoChain[0] === VIDEO_SWAP_MODELS.PIXVERSE_SWAP);

  if (shouldAttemptKeyframePreswap) {
    keyframePrep = await extractAndUploadVideoKeyframe(mediaUrl, req);
  }

  // Atomically verify & deduct credits (prevents race conditions & double-spends)
  let updatedUser = null;
  if (creditsRequired > 0) {
    updatedUser = await User.findOneAndUpdate(
      { _id: req.user._id, credits: { $gte: creditsRequired } },
      { $inc: { credits: -creditsRequired } },
      { new: true }
    );
    if (!updatedUser) {
      const curr = await User.findById(req.user._id).select('credits');
      const available = curr ? curr.credits : 0;
      return res.status(400).json({
        success: false,
        code: 'INSUFFICIENT_CREDITS',
        message: `Insufficient AI credits. You need ${creditsRequired} credits, but currently have ${available}.`,
        creditsRequired,
        availableCredits: available,
      });
    }
  } else {
    updatedUser = await User.findById(req.user._id).select('credits');
  }

  // Submit Stage 1 (outfit-matched keyframe prep for video, OR best image model, OR direct video recast chain)
  let queued = null;
  let initialEndpoint = '';
  let initialPhase = isVideoTemplate ? 'video_swap' : 'standard';
  let remainingFallbackEndpoints = [];
  let attemptedEndpoints = [];
  let lastSubmitErr = null;

  if (keyframePrep?.keyframeUrl) {
    const prepModel = imageChain.find((m) => m !== IMAGE_SWAP_MODELS.LEGACY_FACE_SWAP) || IMAGE_SWAP_MODELS.NANO_BANANA_PRO;
    try {
      const prepPayload = buildFalPayload({
        endpoint: prepModel,
        mediaUrl: keyframePrep.keyframeUrl,
        faceUrls: sanitizedFaces,
        customPrompt,
        resolution: '1K',
      });
      queued = await submitToFalQueue(prepModel, prepPayload, falKey);
      initialEndpoint = prepModel;
      initialPhase = 'video_keyframe_prep';
      remainingFallbackEndpoints = [...videoChain];
      attemptedEndpoints = [prepModel];
    } catch (prepErr) {
      console.warn('[AI Proxy] Keyframe pre-swap submission skipped:', prepErr.message);
      queued = null;
    }
  }

  if (!queued) {
    const activeChain = isVideoTemplate ? [...videoChain] : [...imageChain];
    for (let i = 0; i < activeChain.length; i++) {
      const candidate = activeChain[i];
      attemptedEndpoints.push(candidate);
      try {
        const { queued: nextQueued } = await submitModelWithRetries(
          candidate,
          {
            mediaUrl,
            faceUrls: sanitizedFaces,
            keyframeSeconds: keyframePrep?.keyframeSeconds || 0,
            customPrompt,
            resolution: modelResolution,
            usedKeyframePreswap: false,
          },
          falKey
        );
        queued = nextQueued;
        initialEndpoint = candidate;
        initialPhase = isVideoTemplate ? 'video_swap' : 'standard';
        remainingFallbackEndpoints = activeChain.slice(i + 1);
        break;
      } catch (falErr) {
        lastSubmitErr = falErr;
        console.warn(`[AI Proxy] Queue submission failed for ${candidate}:`, falErr.message);
      }
    }
  }

  // Refund immediately if every candidate model failed to accept the job
  if (!queued) {
    console.error('[AI Proxy] All candidate models rejected submission:', lastSubmitErr?.message);
    if (creditsRequired > 0) {
      const refundedUser = await User.findByIdAndUpdate(
        req.user._id,
        { $inc: { credits: creditsRequired } },
        { new: true }
      );
      try {
        broadcastBalanceUpdate(req.user._id, {
          credits: refundedUser ? refundedUser.credits : undefined,
          reason: 'ai_refund',
        });
      } catch (_) {}
    }
    return res.status(lastSubmitErr?.statusCode || 502).json({
      success: false,
      code: 'AI_PROVIDER_ERROR',
      message: 'Could not start AI generation right now. No credits were charged.',
    });
  }

  const useSequentialMultiFace =
    !isVideoTemplate &&
    initialEndpoint === IMAGE_SWAP_MODELS.LEGACY_FACE_SWAP &&
    sanitizedFaces.length > 1;

  const job = await AIGenerationJob.create({
    userId: req.user._id,
    templateId: template?._id || null,
    templateTitle: template?.title || 'AI Face Swap',
    mediaType: isVideoTemplate ? 'video' : 'image',
    status: 'queued',
    stage: initialPhase === 'video_keyframe_prep'
      ? 'Matching face & outfit...'
      : 'Queued — starting AI generation...',
    progress: 10,
    provider: 'fal',
    falEndpoint: initialEndpoint,
    falRequestId: queued.request_id,
    falStatusUrl: queued.status_url,
    falResponseUrl: queued.response_url,
    falCancelUrl: queued.cancel_url || '',
    jobPhase: initialPhase,
    fallbackEndpoints: remainingFallbackEndpoints,
    attemptedEndpoints,
    preparedKeyframeUrl: '',
    keyframeSeconds: keyframePrep?.keyframeSeconds || 0,
    usedKeyframePreswap: false,
    customPrompt,
    modelResolution,
    pendingFaces: useSequentialMultiFace ? sanitizedFaces.slice(1) : [],
    completedFaceSwaps: 0,
    totalFaceSwaps: useSequentialMultiFace ? sanitizedFaces.length : 1,
    userFaceUrls: sanitizedFaces,
    targetMediaUrl: mediaUrl,
    creditsCharged: creditsRequired,
    creditsRefunded: false,
  });

  if (creditsRequired > 0) {
    try {
      await CreditTransaction.create({
        userId: req.user._id,
        type: 'debit',
        amount: creditsRequired,
        balanceAfter: updatedUser.credits,
        reason: 'ai_generation',
        title: `AI ${isVideoTemplate ? 'Video' : 'Image'}`,
        description: `${template?.title || 'AI Face Swap'} (-${creditsRequired} Credits)`,
        metadata: {
          jobId: String(job._id),
          templateId: template?._id ? String(template._id) : '',
          templateTitle: template?.title || '',
          mediaType: isVideoTemplate ? 'video' : 'image',
        },
      });
    } catch (txErr) {
      console.error('[AI Proxy] Error logging debit transaction:', txErr.message);
    }

    try {
      broadcastBalanceUpdate(req.user._id, {
        credits: updatedUser.credits,
        reason: 'ai_generation',
      });
    } catch (_) {}
  }

  scheduleBackgroundPolling(job._id);

  return res.status(202).json({
    success: true,
    data: await serializeJob(job),
    message: 'AI generation started!',
  });
});

// @desc    Poll status of an AI generation job
// @route   GET /api/ai-video/jobs/:jobId
// @access  Private (User)
const getAIGenerationJob = asyncHandler(async (req, res) => {
  const { jobId } = req.params;
  if (!isValidObjectId(jobId)) {
    return res.status(400).json({ success: false, message: 'Invalid job ID' });
  }

  let job = await AIGenerationJob.findOne({ _id: jobId, userId: req.user._id });
  if (!job) {
    return res.status(404).json({ success: false, message: 'AI generation job not found' });
  }

  if (['queued', 'processing'].includes(job.status)) {
    job = await syncJobWithFal(job._id);
  }

  res.status(200).json({
    success: true,
    data: await serializeJob(job),
  });
});

// @desc    List user's recent/active AI generation jobs
// @route   GET /api/ai-video/jobs
// @access  Private (User)
const getMyAIGenerationJobs = asyncHandler(async (req, res) => {
  const onlyActive = req.query.active === 'true';
  const filter = { userId: req.user._id };
  if (onlyActive) {
    filter.status = { $in: ['queued', 'processing'] };
  }

  const jobs = await AIGenerationJob.find(filter).sort({ createdAt: -1 }).limit(20);
  const synced = [];
  for (const j of jobs) {
    if (['queued', 'processing'].includes(j.status)) {
      const updated = await syncJobWithFal(j._id);
      synced.push(await serializeJob(updated || j));
    } else {
      synced.push(await serializeJob(j));
    }
  }

  res.status(200).json({
    success: true,
    data: synced,
  });
});

// @desc    Cancel a queued/processing AI generation job and refund credits
// @route   POST /api/ai-video/jobs/:jobId/cancel
// @access  Private (User)
const cancelAIGenerationJob = asyncHandler(async (req, res) => {
  const { jobId } = req.params;
  if (!isValidObjectId(jobId)) {
    return res.status(400).json({ success: false, message: 'Invalid job ID' });
  }

  const job = await AIGenerationJob.findOne({ _id: jobId, userId: req.user._id });
  if (!job) {
    return res.status(404).json({ success: false, message: 'AI generation job not found' });
  }

  if (!['queued', 'processing'].includes(job.status)) {
    return res.status(200).json({
      success: true,
      data: await serializeJob(job),
      message: `Job is already ${job.status}.`,
    });
  }

  const falKey = getFalKey();
  if (falKey && job.falCancelUrl) {
    fetch(job.falCancelUrl, {
      method: 'PUT',
      headers: { Authorization: `Key ${falKey}` },
    }).catch(() => {});
  }

  const cancelled = await AIGenerationJob.findOneAndUpdate(
    { _id: job._id, status: { $in: ['queued', 'processing'] } },
    {
      $set: {
        status: 'cancelled',
        stage: 'Cancelled',
        errorCode: 'CANCELLED_BY_USER',
        errorMessage: 'Cancelled by user. Credits refunded.',
        completedAt: new Date(),
      },
    },
    { new: true }
  );

  if (cancelled) {
    await refundJobCreditsIfNeeded(cancelled, 'Cancelled by user');
  }

  res.status(200).json({
    success: true,
    data: await serializeJob(cancelled || job),
    message: 'AI generation cancelled and credits refunded.',
  });
});

// ---- Admin Endpoints ----

// @desc    Upload video/image asset to S3 for AI Templates
// @route   POST /api/ai-video/admin/upload
// @access  Private (Admin)
const adminUploadAsset = asyncHandler(async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ success: false, message: 'No file provided' });
  }

  const folder = req.body.folder || 'ai-video-templates';
  let result;
  try {
    if (req.file.path) {
      result = await uploadFilePathToS3WithKey(req.file.path, req.file.originalname, req.file.mimetype, folder, req);
    } else {
      result = await uploadToS3WithKey(req.file.buffer, req.file.originalname, req.file.mimetype, folder, req);
    }
  } finally {
    if (req.file.path) {
      try {
        if (fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
      } catch (_) {}
    }
  }

  res.status(200).json({
    success: true,
    data: {
      url: result.url,
      key: result.key,
      fileName: req.file.originalname,
      mimeType: req.file.mimetype,
      size: req.file.size,
    },
  });
});

// @desc    Record AI template view
// @route   POST /api/ai-video/templates/:id/view
// @access  Public
const recordAITemplateView = asyncHandler(async (req, res) => {
  if (!isValidObjectId(req.params.id)) {
    return res.status(400).json({ success: false, message: 'Invalid template ID' });
  }

  const template = await AIVideoTemplate.findByIdAndUpdate(
    req.params.id,
    { $inc: { views: 1 } },
    { new: true }
  );
  if (!template) {
    return res.status(404).json({ success: false, message: 'AI Template not found' });
  }

  Analytics.create({
    eventType: 'template_view',
    userId: req.user?._id || null,
    templateId: template._id,
  }).catch(() => {});

  res.status(200).json({
    success: true,
    data: {
      views: template.views || 0,
      uses: template.uses || 0,
    },
  });
});

// @desc    Record AI template use (generation or download/share)
// @route   POST /api/ai-video/templates/:id/use
// @access  Public
const recordAITemplateUse = asyncHandler(async (req, res) => {
  if (!isValidObjectId(req.params.id)) {
    return res.status(400).json({ success: false, message: 'Invalid template ID' });
  }

  const template = await AIVideoTemplate.findByIdAndUpdate(
    req.params.id,
    { $inc: { uses: 1 } },
    { new: true }
  );
  if (!template) {
    return res.status(404).json({ success: false, message: 'AI Template not found' });
  }

  Analytics.create({
    eventType: 'template_download',
    userId: req.user?._id || null,
    templateId: template._id,
  }).catch(() => {});

  res.status(200).json({
    success: true,
    data: {
      views: template.views || 0,
      uses: template.uses || 0,
    },
  });
});

// @desc    Get all AI video templates for Admin (read-only, no GET write side effects)
// @route   GET /api/ai-video/admin/templates
// @access  Private (Admin)
const adminGetTemplates = asyncHandler(async (req, res) => {
  const [templates, counts, orphanCounts] = await Promise.all([
    AIVideoTemplate.find({}).sort({ createdAt: -1 }),
    Creation.aggregate([
      { $match: { aiTemplateId: { $ne: null } } },
      { $group: { _id: '$aiTemplateId', count: { $sum: 1 } } },
    ]),
    AIGenerationJob.aggregate([
      {
        $match: {
          status: 'completed',
          creationId: null,
          templateId: { $ne: null },
          resultUrl: { $exists: true, $nin: [null, ''] },
        },
      },
      { $group: { _id: '$templateId', count: { $sum: 1 } } },
    ]),
  ]);
  const countMap = new Map();
  for (const c of counts) {
    countMap.set(String(c._id), (countMap.get(String(c._id)) || 0) + c.count);
  }
  for (const c of orphanCounts) {
    countMap.set(String(c._id), (countMap.get(String(c._id)) || 0) + c.count);
  }

  const templateList = templates.map((tmpl) => {
    const obj = tmpl.toObject();
    const creationCount = countMap.get(String(tmpl._id)) || 0;
    obj.uses = Math.max(tmpl.uses || 0, creationCount);
    obj.views = tmpl.views || 0;
    return obj;
  });

  res.status(200).json({
    success: true,
    data: templateList,
  });
});

// @desc    Create new AI Video Template
// @route   POST /api/ai-video/admin/templates
// @access  Private (Admin)
const adminCreateTemplate = asyncHandler(async (req, res) => {
  const {
    title,
    titleTranslations,
    description,
    category,
    mediaType,
    requiredPhotos,
    videoUrl,
    thumbnailUrl,
    durationSeconds,
    creditsRequired,
    prompt,
    aiModel,
    sortOrder,
    isActive,
    uses,
    views,
  } = req.body;

  if (!title || !videoUrl) {
    return res.status(400).json({ success: false, message: 'Title and Media URL are required' });
  }

  const resolvedMediaType = mediaType || 'video';
  const template = await AIVideoTemplate.create({
    title,
    titleTranslations: titleTranslations || {},
    description: description || '',
    category: category || 'Trending',
    mediaType: resolvedMediaType,
    requiredPhotos: Number(requiredPhotos) || 1,
    videoUrl,
    thumbnailUrl: thumbnailUrl || '',
    durationSeconds: durationSeconds !== undefined ? durationSeconds : 10,
    creditsRequired: creditsRequired !== undefined ? creditsRequired : 0,
    prompt: prompt || DEFAULT_AI_PROMPT,
    aiModel: normalizeModelOverride(aiModel, resolvedMediaType),
    sortOrder: sortOrder !== undefined ? sortOrder : 0,
    isActive: isActive !== undefined ? isActive : true,
    uses: Number(uses) || 0,
    views: Number(views) || 0,
  });

  res.status(201).json({
    success: true,
    data: template,
    message: 'AI Studio Template created successfully',
  });
});

// @desc    Update AI Video Template
// @route   PUT /api/ai-video/admin/templates/:id
// @access  Private (Admin)
const adminUpdateTemplate = asyncHandler(async (req, res) => {
  if (!isValidObjectId(req.params.id)) {
    return res.status(400).json({ success: false, message: 'Invalid template ID' });
  }

  const template = await AIVideoTemplate.findById(req.params.id);
  if (!template) {
    return res.status(404).json({ success: false, message: 'Template not found' });
  }

  const fields = [
    'title', 'titleTranslations', 'description', 'category', 'mediaType', 'requiredPhotos',
    'videoUrl', 'thumbnailUrl', 'durationSeconds', 'creditsRequired', 'prompt', 'aiModel', 'sortOrder',
    'isActive', 'uses', 'views',
  ];
  const nextMediaType = req.body.mediaType || template.mediaType;
  fields.forEach((field) => {
    if (req.body[field] !== undefined) {
      if (field === 'uses' || field === 'views') {
        template[field] = Math.max(0, parseInt(req.body[field], 10) || 0);
      } else if (field === 'aiModel') {
        template.aiModel = normalizeModelOverride(req.body.aiModel, nextMediaType);
      } else {
        template[field] = req.body[field];
      }
    }
  });
  if (req.body.mediaType !== undefined && req.body.aiModel === undefined) {
    template.aiModel = normalizeModelOverride(template.aiModel, nextMediaType);
  }

  await template.save();

  res.status(200).json({
    success: true,
    data: template,
    message: 'AI Studio Template updated successfully',
  });
});

// @desc    Delete AI Video Template
// @route   DELETE /api/ai-video/admin/templates/:id
// @access  Private (Admin)
const adminDeleteTemplate = asyncHandler(async (req, res) => {
  if (!isValidObjectId(req.params.id)) {
    return res.status(400).json({ success: false, message: 'Invalid template ID' });
  }

  const template = await AIVideoTemplate.findById(req.params.id);
  if (!template) {
    return res.status(404).json({ success: false, message: 'Template not found' });
  }

  await template.deleteOne();

  res.status(200).json({
    success: true,
    message: 'AI Video Template deleted successfully',
  });
});

module.exports = {
  getAIVideoTemplates,
  generateAIVideo,
  getAIGenerationJob,
  getMyAIGenerationJobs,
  cancelAIGenerationJob,
  recordAITemplateView,
  recordAITemplateUse,
  adminUploadAsset,
  adminGetTemplates,
  adminCreateTemplate,
  adminUpdateTemplate,
  adminDeleteTemplate,
};
