import * as FileSystem from 'expo-file-system/legacy';
import AsyncStorage from '@react-native-async-storage/async-storage';
import API from './api';
import { getStorageItemWithFallback } from '../constants/brand';

const uploadCache = new Map();
const inFlightUploads = new Map();
const inlineFallbackCache = new Map();

export function inferImageMimeType(uri = '') {
  const clean = String(uri || '').split('?')[0].toLowerCase();
  if (clean.endsWith('.png')) return 'image/png';
  if (clean.endsWith('.webp')) return 'image/webp';
  if (clean.endsWith('.gif')) return 'image/gif';
  if (clean.endsWith('.heic')) return 'image/heic';
  if (clean.endsWith('.heif')) return 'image/heif';
  return 'image/jpeg';
}

const isRemoteHttpUrl = (uri) =>
  typeof uri === 'string' &&
  (uri.startsWith('http://') || uri.startsWith('https://')) &&
  !uri.includes('localhost') &&
  !uri.includes('127.0.0.1') &&
  !uri.includes('192.168.');

/**
 * Synchronous lookup for an already-uploaded remote URL (used before hitting cache/network).
 */
export function getCachedUploadedPhoto(uri, folder = 'user-creations') {
  if (!uri || typeof uri !== 'string') return null;
  const trimmed = uri.trim();
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('data:image/')) {
    return trimmed;
  }
  return uploadCache.get(`${folder}::${trimmed}`) || inlineFallbackCache.get(trimmed) || null;
}

/**
 * Uploads a local image or media file to backend S3 storage via Expo FileSystem native multipart upload.
 * Coalesces concurrent uploads for the same file and throws on failure so callers never send local file:// URIs.
 */
export async function uploadUserMedia(uri, folder = 'user-profiles') {
  if (!uri) return null;

  const cacheKey = `${folder}::${uri}`;
  if (uploadCache.has(cacheKey)) {
    return uploadCache.get(cacheKey);
  }

  if (isRemoteHttpUrl(uri)) {
    uploadCache.set(cacheKey, uri);
    return uri;
  }

  if (inFlightUploads.has(cacheKey)) {
    return inFlightUploads.get(cacheKey);
  }

  const uploadPromise = (async () => {
    let fileToUpload = uri;
    let mimeType = inferImageMimeType(uri);

    if (typeof uri === 'string' && uri.startsWith('data:image/')) {
      mimeType = uri.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,/)?.[1] || 'image/jpeg';
      const ext = mimeType.includes('png') ? 'png' : mimeType.includes('webp') ? 'webp' : 'jpg';
      const base64Data = uri.split(',')[1];
      const tempPath = `${FileSystem.cacheDirectory}upload_temp_${Date.now()}.${ext}`;
      await FileSystem.writeAsStringAsync(tempPath, base64Data, {
        encoding: FileSystem.EncodingType?.Base64 || 'base64',
      });
      fileToUpload = tempPath;
    }

    const base = API.defaults.baseURL ? API.defaults.baseURL.replace(/\/+$/, '') : 'http://localhost:5000/api';
    const uploadEndpoint = `${base}/uploads`;
    const token = await getStorageItemWithFallback(AsyncStorage, 'user_token');
    const lang = await getStorageItemWithFallback(AsyncStorage, 'user_language');

    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    if (lang) headers['Accept-Language'] = lang;

    const uploadResult = await FileSystem.uploadAsync(uploadEndpoint, fileToUpload, {
      fieldName: 'file',
      httpMethod: 'POST',
      uploadType: FileSystem.FileSystemUploadType.MULTIPART,
      mimeType,
      parameters: { folder },
      headers,
    });

    if (uploadResult.status >= 200 && uploadResult.status < 300) {
      let responseData = null;
      try {
        responseData = JSON.parse(uploadResult.body);
      } catch (_) {}

      if (responseData?.success && responseData?.data?.url) {
        uploadCache.set(cacheKey, responseData.data.url);
        return responseData.data.url;
      }
    }

    const errMsg = `Photo upload failed (HTTP ${uploadResult.status}). Please check your connection and try again.`;
    console.error('[UploadHelper]', errMsg, uploadResult.body);
    throw new Error(errMsg);
  })().finally(() => {
    inFlightUploads.delete(cacheKey);
  });

  inFlightUploads.set(cacheKey, uploadPromise);
  return uploadPromise;
}

/**
 * Resolves a local or remote user photo into a server-readable URL or properly typed base64 data URI.
 * Uses a shared module-level cache so Home, Search, Preview, and Share prefetch never re-upload the same photo.
 */
export async function resolveRemoteUserPhoto(localOrRemoteUri, cacheRef = null, folder = 'user-creations') {
  if (!localOrRemoteUri || typeof localOrRemoteUri !== 'string') return null;
  const trimmed = localOrRemoteUri.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('data:image/')) {
    return trimmed;
  }

  const sharedHit = getCachedUploadedPhoto(trimmed, folder);
  if (sharedHit) {
    cacheRef?.current?.set?.(trimmed, sharedHit);
    return sharedHit;
  }

  if (cacheRef?.current?.has?.(trimmed)) {
    return cacheRef.current.get(trimmed);
  }

  try {
    const uploaded = await uploadUserMedia(trimmed, folder);
    if (uploaded && (uploaded.startsWith('http://') || uploaded.startsWith('https://'))) {
      cacheRef?.current?.set?.(trimmed, uploaded);
      return uploaded;
    }
  } catch (uploadErr) {
    console.warn('[UploadHelper] Upload failed, falling back to inline base64:', uploadErr?.message);
  }

  try {
    const mimeType = inferImageMimeType(trimmed);
    const b64 = await FileSystem.readAsStringAsync(trimmed, {
      encoding: FileSystem.EncodingType?.Base64 || 'base64',
    });
    if (b64) {
      const dataUri = `data:${mimeType};base64,${b64}`;
      inlineFallbackCache.set(trimmed, dataUri);
      cacheRef?.current?.set?.(trimmed, dataUri);
      return dataUri;
    }
  } catch (b64Err) {
    console.warn('[UploadHelper] Could not base64-encode user photo:', b64Err?.message);
  }

  return null;
}
