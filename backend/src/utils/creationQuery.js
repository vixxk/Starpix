const DEAD_CF_HOST = 'd3arutsevouzgm.cloudfront.net';
const S3_CANONICAL_HOST = 'starpix-media-production.s3.ap-south-1.amazonaws.com';
const OBJECT_ID_HEX_RE = /^[a-fA-F0-9]{24}$/;
const VIDEO_URL_REGEX = /\.(mp4|webm|mov|m4v|mkv|avi)(\?.*)?$/i;
const IMAGE_URL_REGEX = /\.(jpg|jpeg|png|webp|gif)(\?.*)?$/i;

const GENERIC_TITLES = new Set([
  'status creation',
  'ai face swap creation',
  'ai face swap',
  'creation',
]);

const AI_CREATION_OR_CLAUSES = [
  { isAi: true },
  { aiTemplateId: { $type: 'objectId' } },
  { s3Key: { $regex: /^ai-creations\//i } },
  { imageUrl: { $regex: /\/ai-creations\//i } },
];

const ORPHAN_AI_JOB_BASE_FILTER = {
  status: 'completed',
  creationId: null,
  resultUrl: { $exists: true, $nin: [null, ''] },
};

const isObjectIdHex = (val) => typeof val === 'string' && OBJECT_ID_HEX_RE.test(val.trim());

const normalizeMediaUrl = (url) => {
  if (!url || typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  return trimmed.includes(DEAD_CF_HOST)
    ? trimmed.replace(DEAD_CF_HOST, S3_CANONICAL_HOST)
    : trimmed;
};

const getAiCreationFilter = () => ({ $or: AI_CREATION_OR_CLAUSES });

const getTemplateCreationFilter = () => ({ $nor: AI_CREATION_OR_CLAUSES });

const isAiCreationDoc = (doc = {}) =>
  Boolean(
    doc.isAi ||
      doc.aiTemplateId ||
      /^ai-creations\//i.test(String(doc.s3Key || '')) ||
      /\/ai-creations\//i.test(String(doc.imageUrl || ''))
  );

const isVideoCreationDoc = (doc = {}) => {
  const url = String(doc.imageUrl || doc.resultUrl || '');
  if (VIDEO_URL_REGEX.test(url)) return true;
  if (['mp4', 'webm', 'mov', 'm4v'].includes(String(doc.format || '').toLowerCase())) return true;
  if (doc.mediaType === 'video') return true;
  if (IMAGE_URL_REGEX.test(url)) return false;
  return Boolean(doc.templateId?.type === 'video' || doc.aiTemplateId?.mediaType === 'video');
};

const inferFormatFromMedia = (url = '', mediaType = 'image', explicitFormat = '') => {
  const cleanExplicit = String(explicitFormat || '').trim().toLowerCase();
  const cleanUrl = String(url || '').split('?')[0].toLowerCase();
  if (VIDEO_URL_REGEX.test(cleanUrl) || mediaType === 'video') {
    const match = cleanUrl.match(/\.(mp4|webm|mov|m4v)$/);
    return match ? match[1] : cleanExplicit === 'mp4' ? 'mp4' : 'mp4';
  }
  const imgMatch = cleanUrl.match(/\.(jpg|jpeg|png|webp)$/);
  if (imgMatch) {
    return imgMatch[1] === 'jpeg' ? 'jpg' : imgMatch[1];
  }
  if (['png', 'jpg', 'jpeg', 'webp'].includes(cleanExplicit)) {
    return cleanExplicit === 'jpeg' ? 'jpg' : cleanExplicit;
  }
  return 'jpg';
};

const buildMediaTypeCondition = (mediaType, urlField = 'imageUrl') => {
  if (!mediaType || mediaType === 'all') return null;
  if (mediaType === 'video') {
    return {
      $or: [
        { mediaType: 'video' },
        { format: { $in: ['mp4', 'webm', 'mov', 'm4v'] } },
        { [urlField]: { $regex: VIDEO_URL_REGEX } },
      ],
    };
  }
  if (mediaType === 'image' || mediaType === 'photo') {
    return {
      mediaType: { $ne: 'video' },
      ...(urlField === 'imageUrl' ? { format: { $nin: ['mp4', 'webm', 'mov', 'm4v'] } } : {}),
      [urlField]: { $not: VIDEO_URL_REGEX },
    };
  }
  return { mediaType };
};

const resolveCreationTitle = (doc = {}) => {
  const raw = String(doc.templateTitle || '').trim();
  const populatedTitle = String(doc.templateId?.name || doc.aiTemplateId?.title || '').trim();
  if (raw && !GENERIC_TITLES.has(raw.toLowerCase())) {
    return raw;
  }
  if (populatedTitle) {
    return populatedTitle;
  }
  return raw || (isAiCreationDoc(doc) ? 'AI Face Swap Creation' : 'Status Creation');
};

const sanitizeUserPopulated = (user) => {
  if (!user || typeof user !== 'object') return user || null;
  return {
    ...user,
    profilePhoto: normalizeMediaUrl(user.profilePhoto || ''),
  };
};

const sanitizePopulatedCreation = (raw) => {
  const doc = raw?.toObject ? raw.toObject() : { ...raw };
  const imageUrl = normalizeMediaUrl(doc.imageUrl || '');
  const isAi = isAiCreationDoc({ ...doc, imageUrl });
  const isVideo = isVideoCreationDoc({ ...doc, imageUrl });

  const templateId =
    doc.templateId && typeof doc.templateId === 'object' && doc.templateId._id
      ? {
          ...doc.templateId,
          thumbnail: normalizeMediaUrl(doc.templateId.thumbnail || ''),
          previewAsset: normalizeMediaUrl(doc.templateId.previewAsset || ''),
          mainMedia: normalizeMediaUrl(doc.templateId.mainMedia || ''),
        }
      : doc.templateId || null;

  const aiTemplateId =
    doc.aiTemplateId && typeof doc.aiTemplateId === 'object' && doc.aiTemplateId._id
      ? {
          ...doc.aiTemplateId,
          thumbnailUrl: normalizeMediaUrl(doc.aiTemplateId.thumbnailUrl || ''),
          videoUrl: normalizeMediaUrl(doc.aiTemplateId.videoUrl || ''),
        }
      : doc.aiTemplateId || null;

  const normalized = {
    ...doc,
    imageUrl,
    editedPhoto: normalizeMediaUrl(doc.editedPhoto || ''),
    userId: sanitizeUserPopulated(doc.userId),
    templateId,
    aiTemplateId,
    isAi,
    mediaType: isVideo ? 'video' : 'image',
    format: inferFormatFromMedia(imageUrl, isVideo ? 'video' : 'image', doc.format),
    source: doc.source || 'creation',
    downloadedAt: doc.downloadedAt || doc.createdAt || null,
  };
  normalized.templateTitle = resolveCreationTitle(normalized);
  return normalized;
};

const mapOrphanJobToCreation = (rawJob) => {
  const job = rawJob?.toObject ? rawJob.toObject() : { ...rawJob };
  const imageUrl = normalizeMediaUrl(job.resultUrl || '');
  const aiTemplate =
    job.templateId && typeof job.templateId === 'object' && job.templateId._id
      ? {
          ...job.templateId,
          thumbnailUrl: normalizeMediaUrl(job.templateId.thumbnailUrl || ''),
          videoUrl: normalizeMediaUrl(job.templateId.videoUrl || ''),
        }
      : null;

  const isVideo = isVideoCreationDoc({
    imageUrl,
    mediaType: job.mediaType,
    aiTemplateId: aiTemplate,
  });

  const normalized = {
    _id: job._id,
    jobId: job._id,
    source: 'ai_job',
    userId: sanitizeUserPopulated(job.userId),
    templateId: null,
    aiTemplateId: aiTemplate,
    isAi: true,
    mediaType: isVideo ? 'video' : 'image',
    templateTitle: String(job.templateTitle || aiTemplate?.title || 'AI Face Swap Creation').trim(),
    editedText: '',
    editedPhoto: '',
    customizationState: {},
    imageUrl,
    s3Key: job.s3Key || '',
    format: inferFormatFromMedia(imageUrl, isVideo ? 'video' : 'image'),
    downloadedAt: job.completedAt || job.createdAt || null,
    createdAt: job.createdAt || null,
    updatedAt: job.updatedAt || null,
    creditsCharged: job.creditsCharged || 0,
    modelUsed: job.falEndpoint || '',
  };
  normalized.templateTitle = resolveCreationTitle(normalized);
  return normalized;
};

module.exports = {
  DEAD_CF_HOST,
  S3_CANONICAL_HOST,
  VIDEO_URL_REGEX,
  IMAGE_URL_REGEX,
  AI_CREATION_OR_CLAUSES,
  ORPHAN_AI_JOB_BASE_FILTER,
  isObjectIdHex,
  normalizeMediaUrl,
  getAiCreationFilter,
  getTemplateCreationFilter,
  isAiCreationDoc,
  isVideoCreationDoc,
  inferFormatFromMedia,
  buildMediaTypeCondition,
  resolveCreationTitle,
  sanitizePopulatedCreation,
  mapOrphanJobToCreation,
};

