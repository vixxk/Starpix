const { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');
const { BRAND } = require('../config/brand');

const isMockS3 = !process.env.AWS_ACCESS_KEY_ID || process.env.AWS_ACCESS_KEY_ID.includes('mock');

// Resolve bucket from the documented env vars (AWS_S3_BUCKET is the canonical
// one; AWS_S3_BUCKET_NAME is kept for legacy configs).
const getBucketName = () =>
  process.env.AWS_S3_BUCKET ||
  process.env.AWS_S3_BUCKET_NAME ||
  BRAND.s3BucketFallback;

const getPublicUrlForKey = (objectKey) => {
  if (process.env.AWS_CLOUDFRONT_URL) {
    return `${process.env.AWS_CLOUDFRONT_URL.replace(/\/$/, '')}/${objectKey}`;
  }
  const bucketName = getBucketName();
  return `https://${bucketName}.s3.${process.env.AWS_REGION || 'ap-south-1'}.amazonaws.com/${objectKey}`;
};

let s3Client = null;
if (!isMockS3) {
  const s3Config = {
    region: process.env.AWS_REGION || 'ap-south-1',
    credentials: {
      accessKeyId: process.env.AWS_ACCESS_KEY_ID,
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
    },
    maxAttempts: 3,
  };
  if (process.env.AWS_S3_ENDPOINT) {
    s3Config.endpoint = process.env.AWS_S3_ENDPOINT;
    s3Config.forcePathStyle = true;
  }
  s3Client = new S3Client(s3Config);
}

const sanitizeFolder = (folder = 'general') => {
  const cleaned = String(folder || 'general')
    .replace(/[^a-zA-Z0-9/_-]/g, '')
    .replace(/\.\.+/g, '')
    .replace(/^\/+|\/+$/g, '');
  return cleaned || 'general';
};

const saveLocally = (fileBuffer, objectKey, folder, req = null) => {
  const safeFolder = sanitizeFolder(folder);
  const uploadsDir = path.join(__dirname, '../../uploads', safeFolder);
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }
  const baseName = path.basename(objectKey);
  const filePath = path.join(uploadsDir, baseName);
  fs.writeFileSync(filePath, fileBuffer);

  let host = process.env.BASE_URL;
  if (!host && req) {
    const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
    const hostHeader = req.headers['x-forwarded-host'] || req.get('host');
    if (hostHeader) host = `${proto}://${hostHeader}`;
  }
  if (!host) {
    host = process.env.PORT ? `http://localhost:${process.env.PORT}` : 'http://localhost:5000';
  }
  return `${host}/uploads/${safeFolder}/${baseName}`;
};

const saveFilePathLocally = (srcPath, objectKey, folder, req = null) => {
  const safeFolder = sanitizeFolder(folder);
  const uploadsDir = path.join(__dirname, '../../uploads', safeFolder);
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }
  const baseName = path.basename(objectKey);
  const destPath = path.join(uploadsDir, baseName);
  fs.copyFileSync(srcPath, destPath);

  let host = process.env.BASE_URL;
  if (!host && req) {
    const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
    const hostHeader = req.headers['x-forwarded-host'] || req.get('host');
    if (hostHeader) host = `${proto}://${hostHeader}`;
  }
  if (!host) {
    host = process.env.PORT ? `http://localhost:${process.env.PORT}` : 'http://localhost:5000';
  }
  return `${host}/uploads/${safeFolder}/${baseName}`;
};

const uploadToS3WithKey = async (fileBuffer, fileName, mimeType, folder = 'general', req = null) => {
  const safeFolder = sanitizeFolder(folder);
  const rawExt = path.extname(fileName || '').toLowerCase();
  const fileExtension = /^\.[a-z0-9]{1,6}$/.test(rawExt) ? rawExt : '.png';
  const objectKey = `${safeFolder}/${uuidv4()}${fileExtension}`;

  if (isMockS3 || !s3Client) {
    return {
      url: saveLocally(fileBuffer, objectKey, safeFolder, req),
      key: objectKey,
      storage: 'local',
    };
  }

  try {
    const bucketName = getBucketName();
    await s3Client.send(
      new PutObjectCommand({
        Bucket: bucketName,
        Key: objectKey,
        Body: fileBuffer,
        ContentType: mimeType,
      })
    );

    return {
      url: getPublicUrlForKey(objectKey),
      key: objectKey,
      storage: 's3',
    };
  } catch (s3Err) {
    console.error(`[S3Service] S3 upload failed (${s3Err.message}).`);
    if (process.env.NODE_ENV === 'production' && process.env.ALLOW_LOCAL_UPLOAD_FALLBACK !== 'true') {
      throw new Error(`Storage upload failed: ${s3Err.message}`);
    }
    return {
      url: saveLocally(fileBuffer, objectKey, safeFolder, req),
      key: objectKey,
      storage: 'local_fallback',
    };
  }
};

// Stream a file from disk directly to S3 without reading the whole video into RAM
const uploadFilePathToS3WithKey = async (filePath, fileName, mimeType, folder = 'general', req = null) => {
  const safeFolder = sanitizeFolder(folder);
  const rawExt = path.extname(fileName || '').toLowerCase();
  const fileExtension = /^\.[a-z0-9]{1,6}$/.test(rawExt) ? rawExt : '.bin';
  const objectKey = `${safeFolder}/${uuidv4()}${fileExtension}`;

  if (isMockS3 || !s3Client) {
    return {
      url: saveFilePathLocally(filePath, objectKey, safeFolder, req),
      key: objectKey,
      storage: 'local',
    };
  }

  try {
    const bucketName = getBucketName();
    const stat = fs.statSync(filePath);
    const stream = fs.createReadStream(filePath);
    await s3Client.send(
      new PutObjectCommand({
        Bucket: bucketName,
        Key: objectKey,
        Body: stream,
        ContentLength: stat.size,
        ContentType: mimeType,
      })
    );
    return {
      url: getPublicUrlForKey(objectKey),
      key: objectKey,
      storage: 's3',
    };
  } catch (s3Err) {
    console.error(`[S3Service] S3 stream upload failed (${s3Err.message}).`);
    if (process.env.NODE_ENV === 'production' && process.env.ALLOW_LOCAL_UPLOAD_FALLBACK !== 'true') {
      throw new Error(`Storage upload failed: ${s3Err.message}`);
    }
    return {
      url: saveFilePathLocally(filePath, objectKey, safeFolder, req),
      key: objectKey,
      storage: 'local_fallback',
    };
  }
};

// Backward-compatible wrapper returning URL string
const uploadToS3 = async (fileBuffer, fileName, mimeType, folder = 'general', req = null) => {
  const res = await uploadToS3WithKey(fileBuffer, fileName, mimeType, folder, req);
  return res.url;
};

// Create a short-lived presigned PUT URL for direct browser-to-S3 uploads
const createPresignedPutUrl = async ({ fileName, contentType, folder = 'general', expiresInSeconds = 900 }) => {
  if (isMockS3 || !s3Client) {
    return null;
  }
  const safeFolder = sanitizeFolder(folder);
  const rawExt = path.extname(fileName || '').toLowerCase();
  const fileExtension = /^\.[a-z0-9]{1,6}$/.test(rawExt) ? rawExt : '';
  const objectKey = `${safeFolder}/${uuidv4()}${fileExtension}`;
  const bucketName = getBucketName();

  const command = new PutObjectCommand({
    Bucket: bucketName,
    Key: objectKey,
    ContentType: contentType || 'application/octet-stream',
  });

  const uploadUrl = await getSignedUrl(s3Client, command, { expiresIn: expiresInSeconds });
  return {
    uploadUrl,
    publicUrl: getPublicUrlForKey(objectKey),
    key: objectKey,
    contentType: contentType || 'application/octet-stream',
    expiresIn: expiresInSeconds,
  };
};

// Delete an object from S3 (best-effort)
const deleteFromS3 = async (objectKey) => {
  if (!objectKey || isMockS3 || !s3Client) return false;
  try {
    await s3Client.send(
      new DeleteObjectCommand({
        Bucket: getBucketName(),
        Key: objectKey,
      })
    );
    return true;
  } catch (err) {
    console.warn(`[S3Service] Delete object warning (${objectKey}): ${err.message}`);
    return false;
  }
};

// Generate short-lived signed URL for paid downloads
const getSignedDownloadUrl = async (objectKeyOrUrl, expiresInSeconds = 300) => {
  if (isMockS3 || !s3Client || !objectKeyOrUrl || objectKeyOrUrl.startsWith('http')) {
    const separator = String(objectKeyOrUrl || '').includes('?') ? '&' : '?';
    return `${objectKeyOrUrl}${separator}token=${BRAND.signedTokenPrefix}${Date.now()}&expiresIn=${expiresInSeconds}`;
  }

  const bucketName = getBucketName();
  const command = new GetObjectCommand({
    Bucket: bucketName,
    Key: objectKeyOrUrl,
  });

  return await getSignedUrl(s3Client, command, { expiresIn: expiresInSeconds });
};

module.exports = {
  uploadToS3,
  uploadToS3WithKey,
  uploadFilePathToS3WithKey,
  createPresignedPutUrl,
  deleteFromS3,
  getSignedDownloadUrl,
  saveLocally,
  isMockS3,
  getBucketName,
};
