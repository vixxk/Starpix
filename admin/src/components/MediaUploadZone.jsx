import React, { useState, useCallback, useRef } from 'react';
import API from '../services/api';
import { useToast } from '../context/ToastContext';
import {
  UploadSimple,
  VideoCamera,
  MusicNote,
  CheckCircle,
  ArrowsClockwise,
  X,
} from '@phosphor-icons/react';

const MAX_VIDEO_BYTES = 150 * 1024 * 1024;
const MAX_IMAGE_BYTES = 25 * 1024 * 1024;

const isVideoPath = (val) => {
  if (!val || typeof val !== 'string') return false;
  const clean = val.split('?')[0].toLowerCase();
  return /\.(mp4|mov|webm|m4v|mkv|avi|3gp)$/.test(clean) || clean.includes('/video/');
};

const isAudioPath = (val) => {
  if (!val || typeof val !== 'string') return false;
  const clean = val.split('?')[0].toLowerCase();
  return /\.(mp3|wav|ogg|m4a|aac|flac)$/.test(clean) || clean.includes('/audio/');
};

const formatBytes = (bytes) => {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const inferContentType = (file) => {
  if (file.type && file.type !== 'application/octet-stream') return file.type;
  const ext = (file.name || '').split('.').pop()?.toLowerCase();
  const map = {
    mp4: 'video/mp4',
    mov: 'video/quicktime',
    webm: 'video/webm',
    m4v: 'video/x-m4v',
    mkv: 'video/x-matroska',
    avi: 'video/x-msvideo',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
    gif: 'image/gif',
    mp3: 'audio/mpeg',
    wav: 'audio/wav',
    m4a: 'audio/m4a',
    aac: 'audio/aac',
    ogg: 'audio/ogg',
  };
  return map[ext] || 'application/octet-stream';
};

export default function MediaUploadZone({
  label,
  value,
  onChange,
  folder = 'uploads',
  accept,
  onUploadingChange,
}) {
  const { toast } = useToast();
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [phase, setPhase] = useState(''); // 'checking' | 'direct' | 'server' | 'processing'
  const [dragOver, setDragOver] = useState(false);
  const [error, setError] = useState(null);
  const [aspectNotice, setAspectNotice] = useState(null);
  const inputRef = useRef(null);
  const abortRef = useRef(null);
  const xhrRef = useRef(null);

  const isVideo = isVideoPath(value);
  const isAudio = isAudioPath(value);
  const hasPreview = value && typeof value === 'string' && value.startsWith('http');

  const notifyUploading = useCallback(
    (state) => {
      setUploading(state);
      if (typeof onUploadingChange === 'function') onUploadingChange(state);
    },
    [onUploadingChange]
  );

  const checkAspectRatio = (file) => {
    return new Promise((resolve) => {
      let settled = false;
      const done = (result) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(result);
        }
      };
      const timer = setTimeout(() => done(null), 5000);

      if (file.type && file.type.startsWith('video/')) {
        const v = document.createElement('video');
        v.preload = 'metadata';
        const url = URL.createObjectURL(file);
        const cleanup = () => {
          try {
            URL.revokeObjectURL(url);
            v.removeAttribute('src');
            v.load();
          } catch (_) {}
        };
        v.onloadedmetadata = () => {
          const meta = { width: v.videoWidth, height: v.videoHeight, isVideo: true };
          cleanup();
          done(meta);
        };
        v.onerror = () => {
          cleanup();
          done(null);
        };
        v.onabort = () => {
          cleanup();
          done(null);
        };
        v.src = url;
      } else if (file.type && file.type.startsWith('image/')) {
        const img = new window.Image();
        const url = URL.createObjectURL(file);
        img.onload = () => {
          const meta = { width: img.naturalWidth, height: img.naturalHeight, isVideo: false };
          URL.revokeObjectURL(url);
          done(meta);
        };
        img.onerror = () => {
          URL.revokeObjectURL(url);
          done(null);
        };
        img.src = url;
      } else {
        done(null);
      }
    });
  };

  const handleCancel = (e) => {
    if (e) e.stopPropagation();
    if (xhrRef.current) {
      xhrRef.current.abort();
      xhrRef.current = null;
    }
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    notifyUploading(false);
    setProgress(0);
    setPhase('');
    setError('Upload cancelled.');
  };

  const uploadDirectToS3 = (uploadUrl, file, contentType) => {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhrRef.current = xhr;
      xhr.open('PUT', uploadUrl, true);
      xhr.timeout = 5 * 60 * 1000;
      xhr.setRequestHeader('Content-Type', contentType);

      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && event.total > 0) {
          setProgress(Math.round((event.loaded / event.total) * 100));
        }
      };

      xhr.onload = () => {
        xhrRef.current = null;
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(true);
        } else {
          reject(new Error(`Direct S3 upload returned HTTP ${xhr.status}`));
        }
      };
      xhr.onerror = () => {
        xhrRef.current = null;
        reject(new Error('Direct S3 upload blocked or network failed'));
      };
      xhr.ontimeout = () => {
        xhrRef.current = null;
        reject(new Error('Direct S3 upload timed out'));
      };
      xhr.onabort = () => {
        xhrRef.current = null;
        const cancelErr = new Error('CANCELLED');
        cancelErr.isCancel = true;
        reject(cancelErr);
      };
      xhr.send(file);
    });
  };

  const handleUpload = useCallback(
    async (file) => {
      if (!file) return;
      const contentType = inferContentType(file);
      const isVidFile = contentType.startsWith('video/');
      const isImgFile = contentType.startsWith('image/');

      if (isVidFile && file.size > MAX_VIDEO_BYTES) {
        const msg = `Video is ${formatBytes(file.size)}. Maximum allowed size is 150 MB.`;
        setError(msg);
        toast?.error?.(msg);
        return;
      }
      if (isImgFile && file.size > MAX_IMAGE_BYTES) {
        const msg = `Image is ${formatBytes(file.size)}. Maximum allowed size is 25 MB.`;
        setError(msg);
        toast?.error?.(msg);
        return;
      }

      setError(null);
      setAspectNotice(null);
      notifyUploading(true);
      setProgress(0);
      setPhase('checking');

      if (folder === 'templates' || folder === 'reels') {
        const meta = await checkAspectRatio(file);
        if (meta && meta.width && meta.height) {
          const ratio = meta.width / meta.height;
          const is916 = Math.abs(ratio - 9 / 16) < 0.04;
          if (is916) {
            setAspectNotice({
              type: 'success',
              text: `✓ 9:16 Vertical Ratio (${meta.width}×${meta.height}) · Fast direct upload enabled`,
            });
          } else {
            setAspectNotice({
              type: 'info',
              text: `ℹ Size ${meta.width}×${meta.height} · Server will standardize to 9:16 if needed.`,
            });
          }
        }
      }

      const needsServerProcessing =
        isImgFile && (folder === 'templates' || folder === 'reels' || folder === 'user-profiles');

      // Fast Path: direct-to-S3 presigned PUT (skips double-hop through Node & Nginx body limits!)
      if (!needsServerProcessing) {
        try {
          setPhase('direct');
          const presignRes = await API.post(
            '/uploads/presign',
            { fileName: file.name, contentType, folder },
            { timeout: 15000 }
          );
          const presignData = presignRes.data?.data;
          if (presignRes.data?.success && presignData?.uploadUrl && presignData?.publicUrl) {
            await uploadDirectToS3(presignData.uploadUrl, file, presignData.contentType || contentType);
            onChange(presignData.publicUrl);
            toast?.success?.(isVidFile ? 'Video uploaded directly to S3!' : 'Uploaded directly to S3!');
            notifyUploading(false);
            setProgress(0);
            setPhase('');
            return;
          }
        } catch (directErr) {
          if (directErr?.isCancel) return;
          console.warn('[MediaUploadZone] Direct S3 upload skipped, falling back to server upload:', directErr?.message);
        }
      }

      // Fallback / Processing Path: stream multipart to backend (diskStorage -> async ffmpeg -> S3 stream)
      const controller = new AbortController();
      abortRef.current = controller;
      setPhase('server');
      setProgress(0);

      const formData = new FormData();
      formData.append('file', file);
      formData.append('folder', folder);

      try {
        const res = await API.post('/uploads', formData, {
          timeout: 5 * 60 * 1000,
          signal: controller.signal,
          onUploadProgress: (e) => {
            if (e.total) {
              const pct = Math.round((e.loaded / e.total) * 100);
              setProgress(pct);
              if (pct >= 100) {
                setPhase('processing');
              }
            }
          },
        });

        if (res.data?.success && res.data?.data?.url) {
          onChange(res.data.data.url);
          if (res.data.data.warning) {
            toast?.warning?.(res.data.data.warning);
          } else {
            toast?.success?.('Upload complete!');
          }
        } else {
          const msg = 'Upload failed – unexpected response';
          setError(msg);
          toast?.error?.(msg);
        }
      } catch (err) {
        if (err?.code === 'ERR_CANCELED' || err?.name === 'CanceledError') {
          return;
        }
        const msg = err.response?.data?.message || err.message || 'Upload failed';
        setError(msg);
        toast?.error?.(msg);
      } finally {
        abortRef.current = null;
        notifyUploading(false);
        setProgress(0);
        setPhase('');
      }
    },
    [folder, onChange, notifyUploading, toast]
  );

  const handleDrop = useCallback(
    (e) => {
      e.preventDefault();
      setDragOver(false);
      if (uploading) return;
      const file = e.dataTransfer?.files?.[0];
      if (file) handleUpload(file);
    },
    [handleUpload, uploading]
  );

  const handleFileSelect = (e) => {
    const file = e.target.files?.[0];
    if (file) handleUpload(file);
    e.target.value = '';
  };

  const phaseLabel =
    phase === 'checking'
      ? 'Checking file metadata…'
      : phase === 'direct'
      ? `Uploading directly to S3… ${progress}%`
      : phase === 'processing'
      ? 'Processing & saving on server…'
      : `Uploading to server… ${progress}%`;

  return (
    <div className="space-y-1.5">
      {label && <label className="field-label">{label}</label>}

      <div
        onDrop={handleDrop}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onClick={() => !uploading && inputRef.current?.click()}
        className={`
          relative border-2 border-dashed rounded-[2px] cursor-pointer transition-all duration-150
          ${dragOver ? 'border-flame-500 bg-flame-500/10' : 'border-ink/30 hover:border-ink/60 hover:bg-paper-50'}
          ${uploading ? 'cursor-default' : ''}
        `}
      >
        <input
          ref={inputRef}
          type="file"
          accept={accept || 'image/*,video/mp4,video/quicktime,video/webm,video/x-m4v,audio/*'}
          onChange={handleFileSelect}
          className="hidden"
        />

        {hasPreview && !uploading ? (
          <div className="p-[3vw] sm:p-2.5 space-y-2 overflow-hidden">
            <div className="flex items-center gap-[2.5vw] sm:gap-2.5 min-w-0">
              <div className="w-[10vw] h-[10vw] max-w-10 max-h-10 min-w-9 min-h-9 sm:w-10 sm:h-10 rounded-[2px] border-2 border-ink/20 overflow-hidden bg-paper-100 flex-shrink-0 flex items-center justify-center">
                {isAudio ? (
                  <div className="w-full h-full flex items-center justify-center bg-flame-500/20 text-flame-600">
                    <MusicNote className="w-5 h-5" weight="fill" />
                  </div>
                ) : isVideo ? (
                  <div className="w-full h-full flex items-center justify-center bg-ink/10">
                    <VideoCamera className="w-5 h-5 text-ink-mute" weight="duotone" />
                  </div>
                ) : (
                  <img src={value} alt="" className="w-full h-full object-cover" />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5">
                  <CheckCircle className="w-3.5 h-3.5 text-emerald-600 flex-shrink-0" weight="fill" />
                  <span className="text-[11px] font-bold text-emerald-700 uppercase tracking-wider">
                    {isAudio ? 'Audio Ready' : isVideo ? 'Video Ready' : 'Uploaded'}
                  </span>
                </div>
                {!isAudio && (
                  <p className="text-[10px] text-ink-mute font-medium truncate" title={value}>
                    {value.split('/').pop()?.split('?')[0]?.substring(0, 38)}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  inputRef.current?.click();
                }}
                className="p-[2.4vw] sm:p-1.5 text-ink-mute hover:text-flame-600 hover:bg-flame-500/10 rounded-[2px] transition-colors flex-shrink-0"
                title="Replace file"
              >
                <ArrowsClockwise className="w-4 h-4" weight="bold" />
              </button>
            </div>

            {isAudio && (
              <div className="w-full overflow-hidden pt-0.5">
                <audio src={value} controls className="h-7 w-full max-w-full block" onClick={(e) => e.stopPropagation()} />
              </div>
            )}
          </div>
        ) : uploading ? (
          <div className="p-[4vw] sm:p-4 text-center space-y-2.5">
            <div className="w-full h-3.5 bg-paper-200 border border-ink/20 rounded-full overflow-hidden shadow-inner p-0.5">
              <div
                className={`h-full bg-gradient-to-r from-flame-500 to-amber-500 transition-all duration-200 rounded-full ${
                  phase === 'processing' ? 'animate-pulse' : ''
                }`}
                style={{ width: `${Math.max(progress, 5)}%` }}
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-bold text-ink uppercase tracking-wider truncate">
                {phaseLabel}
              </p>
              <button
                type="button"
                onClick={handleCancel}
                className="inline-flex items-center gap-1 px-2 py-0.5 border border-red-700 bg-red-50 hover:bg-red-600 text-red-700 hover:text-white text-[10px] font-bold uppercase rounded-[2px] shrink-0"
              >
                <X className="w-3 h-3" weight="bold" /> Cancel
              </button>
            </div>
          </div>
        ) : (
          <div className="p-[4vw] sm:p-4 text-center">
            {accept?.includes('audio') ? (
              <MusicNote className="w-6 h-6 text-flame-500/70 mx-auto mb-1" weight="duotone" />
            ) : (
              <UploadSimple className="w-6 h-6 text-ink/30 mx-auto mb-1" weight="duotone" />
            )}
            <p className="text-[11px] font-bold text-ink-mute uppercase tracking-wider">
              {accept?.includes('audio') ? 'Drop audio file or click to upload' : 'Drop image/video or click to upload'}
            </p>
            <p className="text-[10px] text-ink-faint mt-0.5">
              {accept?.includes('audio')
                ? 'MP3, WAV, AAC, M4A, OGG · Direct S3 upload'
                : 'JPG, PNG, WEBP, MP4, MOV, WEBM · Up to 150 MB'}
            </p>
          </div>
        )}
      </div>

      {aspectNotice && (
        <div
          className={`text-[11px] font-semibold px-2 py-1 rounded-[2px] border ${
            aspectNotice.type === 'success'
              ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
              : 'bg-amber-50 text-amber-800 border-amber-300'
          }`}
        >
          {aspectNotice.text}
        </div>
      )}

      {error && <p className="text-[11px] font-bold text-red-600">{error}</p>}

      <input
        type="text"
        value={value || ''}
        onChange={(e) => onChange(e.target.value)}
        disabled={uploading}
        placeholder="…or paste media URL directly"
        className="input !py-1.5 !text-base sm:!text-[11px] !text-ink-mute !font-mono"
      />
    </div>
  );
}
