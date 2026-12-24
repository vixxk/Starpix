import React, { useEffect, useState } from 'react';
import ModalPortal from '../../components/ModalPortal';
import { resolveMediaUrl } from '../../utils/media';
import {
  Sparkle,
  X,
  DownloadSimple,
  ArrowSquareOut,
  VideoCamera,
  Image as ImageIcon,
  User as UserIcon,
  Clock,
  EnvelopeSimple,
  WarningCircle,
} from '@phosphor-icons/react';

const getFormatLabel = (previewMedia, isVideo, resolvedUrl) => {
  const explicit = String(previewMedia.format || '').trim().toLowerCase();
  if (explicit && ['mp4', 'webm', 'mov', 'm4v', 'jpg', 'jpeg', 'png', 'webp'].includes(explicit)) {
    return `.${explicit === 'jpeg' ? 'jpg' : explicit}`;
  }
  const cleanUrl = String(resolvedUrl || '').split('?')[0].toLowerCase();
  const match = cleanUrl.match(/\.(mp4|webm|mov|m4v|jpg|jpeg|png|webp)$/);
  if (match) {
    return `.${match[1] === 'jpeg' ? 'jpg' : match[1]}`;
  }
  return isVideo ? '.mp4' : '.jpg';
};

const formatDateSafe = (value) => {
  if (!value) return '—';
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleString('en-IN');
};

export default function MediaPreviewModal({ previewMedia, onClose }) {
  const [mediaError, setMediaError] = useState(false);

  useEffect(() => {
    setMediaError(false);
  }, [previewMedia?.url, previewMedia?.creationId]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  if (!previewMedia) return null;

  const resolvedUrl = resolveMediaUrl(previewMedia.url || '');
  const isVideo = Boolean(
    previewMedia.isVideo ||
      resolvedUrl.match(/\.(mp4|webm|mov|m4v|mkv|avi)(\?.*)?$/i) ||
      previewMedia.mediaType === 'video' ||
      previewMedia.format === 'mp4'
  );
  const isAi = Boolean(previewMedia.isAi);
  const formatLabel = getFormatLabel(previewMedia, isVideo, resolvedUrl);

  return (
    <ModalPortal>
      {/* Scrollable Backdrop Container */}
      <div
        className="fixed inset-0 z-[120] bg-ink/80 backdrop-blur-sm overflow-y-auto p-[2.5vw] sm:p-6 flex items-center justify-center min-h-dvh"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        {/* Modal Window: constrained height with internal flex scrolling */}
        <div className="panel max-w-md w-[95vw] sm:w-full bg-paper-50 border-2 border-ink shadow-hard-lg rounded-[2px] max-h-[92vh] max-lg:max-h-[95dvh] flex flex-col overflow-hidden my-auto anim">
          {/* Sticky Header */}
          <div className="shrink-0 bg-paper-100 border-b-2 border-ink px-[4vw] py-[3vw] sm:px-4 sm:py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-[2.2vw] sm:gap-2 min-w-0">
              <div className="w-[8vw] h-[8vw] max-w-7 max-h-7 min-w-7 min-h-7 sm:w-7 sm:h-7 rounded-[2px] bg-flame-500 text-ink flex items-center justify-center border border-ink shrink-0">
                {isAi ? (
                  <Sparkle className="w-4 h-4" weight="fill" />
                ) : isVideo ? (
                  <VideoCamera className="w-4 h-4" weight="fill" />
                ) : (
                  <ImageIcon className="w-4 h-4" weight="fill" />
                )}
              </div>
              <div className="min-w-0">
                <h3 className="font-bold text-ink text-sm uppercase truncate leading-tight">
                  {previewMedia.title || (isAi ? 'AI Face Swap Creation' : 'Status Creation')}
                </h3>
                <span className="font-mono text-[10px] text-ink-mute uppercase font-semibold flex items-center gap-1">
                  {isVideo ? (
                    <>
                      <VideoCamera className="w-3 h-3 text-flame-600" weight="bold" /> {isAi ? `AI Video (${formatLabel})` : `Video (${formatLabel})`}
                    </>
                  ) : (
                    <>
                      <ImageIcon className="w-3 h-3 text-purple-600" weight="bold" /> {isAi ? `AI Photo (${formatLabel})` : `Photo (${formatLabel})`}
                    </>
                  )}
                </span>
              </div>
            </div>
            <button
              onClick={onClose}
              className="p-[2.4vw] sm:p-1.5 hover:bg-paper-200 rounded-[2px] border border-ink text-ink transition-colors shrink-0"
              title="Close modal (Esc)"
            >
              <X className="w-4 h-4" weight="bold" />
            </button>
          </div>

          {/* Scrollable Modal Content */}
          <div className="flex-1 overflow-y-auto p-[4vw] sm:p-4 space-y-3.5 bg-paper-50/50 min-w-0">
            {/* Visual Media Canvas: constrained height so it always fits perfectly */}
            <div className="w-full h-[50dvh] sm:h-[54vh] max-h-[520px] bg-black rounded-[2px] border-2 border-ink overflow-hidden flex items-center justify-center relative shadow-sm">
              {!resolvedUrl || mediaError ? (
                <div className="flex flex-col items-center justify-center text-center p-6 text-paper-100 gap-2">
                  <WarningCircle className="w-9 h-9 text-amber-400" weight="duotone" />
                  <p className="text-xs font-bold uppercase tracking-wider">Media unavailable</p>
                  <p className="text-[11px] text-paper-200/80 max-w-[260px]">
                    {!resolvedUrl
                      ? 'No viewable media URL was stored for this creation.'
                      : 'The stored media file could not be loaded (it may have expired or been moved).'}
                  </p>
                  {resolvedUrl && (
                    <a
                      href={resolvedUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-1 inline-flex items-center gap-1 px-3 py-1.5 border border-paper-100/50 text-[10px] font-mono uppercase hover:bg-paper-100/10"
                    >
                      <ArrowSquareOut className="w-3.5 h-3.5" /> Try Direct Link
                    </a>
                  )}
                </div>
              ) : isVideo ? (
                <video
                  src={resolvedUrl}
                  poster={previewMedia.fallbackThumb || undefined}
                  className="w-full h-full object-contain"
                  controls
                  autoPlay
                  loop
                  playsInline
                  onError={() => setMediaError(true)}
                />
              ) : (
                <img
                  src={resolvedUrl}
                  alt={previewMedia.title}
                  className="w-full h-full object-contain"
                  onError={() => setMediaError(true)}
                />
              )}
            </div>

            {/* Creation Metadata & User Details */}
            {(previewMedia.userName || previewMedia.createdAt || previewMedia.creationId || previewMedia.editedText || previewMedia.source === 'ai_job') && (
              <div className="bg-white border border-ink/20 rounded-[2px] p-[3.5vw] sm:p-3 space-y-1.5 text-[clamp(11px,3.2vw,12px)] sm:text-xs min-w-0">
                {previewMedia.source === 'ai_job' && (
                  <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-ink/10">
                    <span className="font-bold text-amber-900">Source:</span>
                    <span className="px-1.5 py-0.5 text-[9.5px] font-mono font-bold uppercase bg-amber-100 text-amber-900 border border-amber-500 rounded-[2px]">
                      Recovered AI Job
                    </span>
                  </div>
                )}
                {previewMedia.userName && (
                  <div className="flex flex-wrap items-center justify-between gap-x-3 text-ink-soft">
                    <span className="font-bold text-ink flex items-center gap-1.5">
                      <UserIcon className="w-3.5 h-3.5 text-ink-mute" weight="bold" /> Created By:
                    </span>
                    <span className="font-medium text-ink truncate max-w-[52vw] sm:max-w-none">
                      {previewMedia.userName}
                      {previewMedia.userDeleted ? ' (Deleted)' : ''}
                    </span>
                  </div>
                )}
                {previewMedia.userEmail && (
                  <div className="flex items-center justify-between gap-2 text-ink-soft">
                    <span className="font-bold text-ink flex items-center gap-1.5 shrink-0">
                      <EnvelopeSimple className="w-3.5 h-3.5 text-ink-mute" weight="bold" /> Email:
                    </span>
                    <span className="font-mono text-ink-soft truncate">{previewMedia.userEmail}</span>
                  </div>
                )}
                {previewMedia.editedText && (
                  <div className="flex flex-wrap items-center justify-between gap-x-3 text-ink-soft">
                    <span className="font-bold text-ink">Custom Text:</span>
                    <span className="font-medium text-ink truncate max-w-[52vw] sm:max-w-none">{previewMedia.editedText}</span>
                  </div>
                )}
                {previewMedia.createdAt && (
                  <div className="flex flex-wrap items-center justify-between gap-x-3 text-ink-soft">
                    <span className="font-bold text-ink flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-ink-mute" weight="bold" /> Generated At:
                    </span>
                    <span className="font-mono text-ink-soft text-right">
                      {formatDateSafe(previewMedia.createdAt)}
                    </span>
                  </div>
                )}
                {previewMedia.creationId && (
                  <div className="flex items-center justify-between text-ink-soft pt-1 border-t border-ink/10">
                    <span className="font-mono text-[10.5px] text-ink-mute">ID:</span>
                    <span className="font-mono text-[10.5px] text-ink-mute truncate max-w-[52vw] sm:max-w-[200px]">
                      {previewMedia.creationId}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Sticky Footer Actions */}
          <div className="shrink-0 bg-paper-100 border-t-2 border-ink px-[4vw] py-[3vw] sm:px-4 sm:py-3 flex flex-wrap items-center justify-between gap-[2.5vw] sm:gap-2.5">
            <div className="flex items-center gap-2 flex-1 min-w-0">
              {resolvedUrl && (
                <>
                  <a
                    href={resolvedUrl}
                    target="_blank"
                    rel="noreferrer"
                    download
                    className="btn-primary !py-2 !px-3.5 !text-xs flex-1 sm:flex-none justify-center whitespace-nowrap flex items-center gap-1.5 bg-flame-500 text-ink border-2 border-ink font-bold shadow-sm"
                  >
                    <DownloadSimple className="w-4 h-4 shrink-0" weight="bold" /> Download Media
                  </a>
                  <a
                    href={resolvedUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="p-2 max-lg:p-[2.6vw] border border-ink bg-white text-ink hover:text-flame-600 rounded-[2px] transition-colors shrink-0"
                    title="Open in new browser tab"
                  >
                    <ArrowSquareOut className="w-4 h-4" weight="bold" />
                  </a>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              className="btn-secondary !py-2 !px-4 !text-xs font-bold border-2 border-ink shrink-0"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
