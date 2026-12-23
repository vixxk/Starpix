import API from '../services/api';

const DEAD_CF_HOST = 'd3arutsevouzgm.cloudfront.net';
const S3_CANONICAL_HOST = 'starpix-media-production.s3.ap-south-1.amazonaws.com';

export const isUnviewableLocalUri = (path) =>
  typeof path === 'string' && /^(file|content|ph|assets-library):\/\//i.test(path.trim());

/**
 * Resolves a media path or relative URL to a fully qualified URL.
 * Also repairs legacy dead CloudFront host URLs to their canonical S3 host.
 * @param {string} path - URL or relative asset path
 * @returns {string} - Absolute media URL (or '' if missing/device-local)
 */
export const resolveMediaUrl = (path) => {
  if (!path || typeof path !== 'string') return '';
  let trimmed = path.trim();
  if (!trimmed || isUnviewableLocalUri(trimmed)) return '';
  if (trimmed.includes(DEAD_CF_HOST)) {
    trimmed = trimmed.replace(DEAD_CF_HOST, S3_CANONICAL_HOST);
  }
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('data:')) {
    return trimmed;
  }
  const apiBase = API.defaults.baseURL || '';
  const rootHost = apiBase.replace(/\/api\/?$/, '');
  const cleanPath = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return `${rootHost}${cleanPath}`;
};
