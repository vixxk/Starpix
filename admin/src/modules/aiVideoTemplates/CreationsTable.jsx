import React, { useState } from 'react';
import { BRAND } from '../../config/brand';
import { resolveMediaUrl } from '../../utils/media';
import {
  MagnifyingGlass,
  FunnelSimple,
  Play,
  EnvelopeSimple,
  Clock,
  Eye,
  ArrowSquareOut,
  Sparkle,
  VideoCamera,
  Image as ImageIcon,
  WarningCircle,
} from '@phosphor-icons/react';
import Pagination from '../../components/Pagination';
import TableScroll from '../../components/TableScroll';
import { TableSkeleton } from '../../components/Skeleton';
import DateFilterBar from '../../components/DateFilterBar';
import { DEFAULT_DATE_FILTER } from '../../utils/dateFilter';

const GENERIC_TITLES = new Set([
  'status creation',
  'ai face swap creation',
  'ai face swap',
  'creation',
]);

const VIDEO_EXT_RE = /\.(mp4|webm|mov|m4v|mkv|avi)(\?.*)?$/i;
const IMAGE_EXT_RE = /\.(jpg|jpeg|png|webp|gif)(\?.*)?$/i;

export const getCreationMeta = (c) => {
  const mediaUrl = resolveMediaUrl(c?.imageUrl || '');
  const fallbackThumb = resolveMediaUrl(c?.aiTemplateId?.thumbnailUrl || c?.templateId?.thumbnail || '');
  const isAi = Boolean(
    c?.isAi ||
      c?.aiTemplateId ||
      c?.source === 'ai_job' ||
      /^ai-creations\//i.test(String(c?.s3Key || '')) ||
      /\/ai-creations\//i.test(String(c?.imageUrl || ''))
  );
  const isVideo = Boolean(
    VIDEO_EXT_RE.test(mediaUrl) ||
      ['mp4', 'webm', 'mov', 'm4v'].includes(String(c?.format || '').toLowerCase()) ||
      c?.mediaType === 'video' ||
      (!IMAGE_EXT_RE.test(mediaUrl) &&
        (c?.templateId?.type === 'video' || c?.aiTemplateId?.mediaType === 'video'))
  );

  const rawTitle = String(c?.templateTitle || '').trim();
  const populatedTitle = String(c?.templateId?.name || c?.aiTemplateId?.title || '').trim();
  const title =
    rawTitle && !GENERIC_TITLES.has(rawTitle.toLowerCase())
      ? rawTitle
      : populatedTitle || rawTitle || (isAi ? 'AI Creation' : 'Status Creation');

  const hasUser = Boolean(c?.userId && typeof c.userId === 'object');
  const userName = hasUser
    ? c.userId.name || BRAND.defaultUserName
    : 'Deleted / Unknown User';
  const userEmail = hasUser ? c.userId.email || 'No email' : 'Unavailable';
  const userDeleted = Boolean(hasUser && c.userId.isDeleted);
  const userPhoto = hasUser ? resolveMediaUrl(c.userId.profilePhoto || '') : '';
  const creationDate = c?.downloadedAt || c?.createdAt || null;

  return {
    mediaUrl,
    fallbackThumb,
    isAi,
    isVideo,
    title,
    userName,
    userEmail,
    userDeleted,
    userPhoto,
    hasUser,
    creationDate,
    format: String(c?.format || (isVideo ? 'mp4' : 'jpg')).toLowerCase(),
    editedText: String(c?.editedText || '').trim(),
    isRecoveredJob: c?.source === 'ai_job',
  };
};

const formatCreationDate = (value) => {
  if (!value) return '—';
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

export default function CreationsTable({
  creations,
  loading,
  error = '',
  onRetry,
  search,
  setSearch,
  typeFilter,
  setTypeFilter,
  dateFilter = DEFAULT_DATE_FILTER,
  setDateFilter,
  page,
  setPage,
  pagination,
  onPreview,
  searchPlaceholder = 'Search by title, user, email, ID, or custom text...',
  emptyTitle = 'No creations found',
  emptySubtitle = 'Users have not generated any content matching this filter.',
}) {
  const [brokenMediaIds, setBrokenMediaIds] = useState(() => ({}));

  const markBroken = (id) => {
    setBrokenMediaIds((prev) => (prev[id] ? prev : { ...prev, [id]: true }));
  };

  return (
    <div className="space-y-[4vw] sm:space-y-4">
      {/* Content Toolbar */}
      <div className="panel p-[3.5vw] sm:p-4 print:hidden">
        <div className="flex flex-col sm:flex-row gap-[2.5vw] sm:gap-3 items-stretch sm:items-center">
          <div className="flex-1 min-w-0 relative">
            <MagnifyingGlass className="w-4 h-4 text-ink-mute absolute left-3.5 top-3 max-lg:top-[4.2vw] pointer-events-none" />
            <input
              type="text"
              placeholder={searchPlaceholder}
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="input pl-10 h-10 max-lg:h-[12vw] max-lg:max-h-12 text-base sm:text-sm"
            />
          </div>
          <div className="relative shrink-0 w-full sm:w-auto min-w-0">
            <select
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value);
                setPage(1);
              }}
              className="select pl-9 pr-8 h-10 max-lg:h-[12vw] max-lg:max-h-12 w-full sm:w-auto text-base sm:text-xs font-semibold uppercase tracking-wider"
            >
              <option value="all">All Media Types</option>
              <option value="video">Videos Only (.mp4)</option>
              <option value="image">Photos Only (.png/.jpg)</option>
            </select>
            <FunnelSimple className="w-4 h-4 text-ink-mute absolute left-3 top-3 max-lg:top-[4.2vw] pointer-events-none" />
          </div>
        </div>
        {setDateFilter && (
          <DateFilterBar
            value={dateFilter}
            onChange={(next) => {
              setDateFilter(next);
              setPage(1);
            }}
          />
        )}
      </div>

      {/* Content Feed Table */}
      {loading ? (
        <TableSkeleton rows={6} cols={6} />
      ) : error ? (
        <div className="panel p-[8vw] sm:p-10 text-center space-y-3 border-red-600">
          <WarningCircle className="w-9 h-9 text-red-600 mx-auto" weight="duotone" />
          <h3 className="font-bold text-red-700 text-[clamp(13px,3.8vw,14px)] sm:text-sm uppercase">Failed to load creations</h3>
          <p className="text-ink-mute text-[clamp(11px,3.2vw,12px)] sm:text-xs max-w-md mx-auto">{error}</p>
          {onRetry && (
            <button type="button" onClick={onRetry} className="btn-primary text-xs px-5 py-2">
              Retry
            </button>
          )}
        </div>
      ) : creations.length === 0 ? (
        <div className="panel p-[8vw] sm:p-12 text-center">
          <Sparkle className="w-10 h-10 text-paper-400 mx-auto mb-2" />
          <h3 className="font-bold text-ink text-[clamp(13px,3.8vw,14px)] sm:text-sm uppercase">{emptyTitle}</h3>
          <p className="text-ink-mute text-[clamp(11px,3.2vw,12px)] sm:text-xs mt-1">{emptySubtitle}</p>
        </div>
      ) : (
        <TableScroll className="anim">
          <table className="data-table">
            <thead>
              <tr>
                <th className="w-20">Preview</th>
                <th>Template Title</th>
                <th>Created By User</th>
                <th>Media Type</th>
                <th>Created At</th>
                <th className="text-right print:hidden">Action</th>
              </tr>
            </thead>
            <tbody>
              {creations.map((c) => {
                const meta = getCreationMeta(c);
                const rowId = String(c._id || `${meta.mediaUrl}_${meta.creationDate}`);
                const isBroken = Boolean(brokenMediaIds[rowId]) || !meta.mediaUrl;

                const previewData = {
                  url: meta.mediaUrl,
                  fallbackThumb: meta.fallbackThumb,
                  isVideo: meta.isVideo,
                  isAi: meta.isAi,
                  format: meta.format,
                  title: meta.title,
                  userName: meta.userName,
                  userEmail: meta.userEmail,
                  userDeleted: meta.userDeleted,
                  createdAt: meta.creationDate,
                  creationId: c._id,
                  editedText: meta.editedText,
                  source: c.source || 'creation',
                };

                return (
                  <tr key={rowId} className="anim hover:bg-paper-100/60 transition-colors">
                    <td>
                      <div
                        onClick={() => onPreview(previewData)}
                        className="w-[12vw] max-w-12 min-w-10 sm:w-12 aspect-[9/16] bg-ink rounded-[2px] overflow-hidden border-2 border-ink cursor-pointer relative group shadow-sm flex items-center justify-center"
                        title="Click to preview in modal"
                      >
                        {isBroken ? (
                          <div className="flex flex-col items-center justify-center text-paper-200 p-1 text-center">
                            {meta.isVideo ? (
                              <VideoCamera className="w-4 h-4 text-flame-400" weight="duotone" />
                            ) : (
                              <ImageIcon className="w-4 h-4 text-paper-300" weight="duotone" />
                            )}
                            <span className="text-[7px] font-mono uppercase mt-0.5 leading-tight">N/A</span>
                          </div>
                        ) : meta.isVideo ? (
                          <video
                            src={meta.mediaUrl}
                            poster={meta.fallbackThumb || undefined}
                            preload="metadata"
                            className="w-full h-full object-cover"
                            muted
                            loop
                            playsInline
                            onError={() => markBroken(rowId)}
                            onMouseOver={(e) => e.target.play().catch(() => {})}
                            onMouseOut={(e) => e.target.pause()}
                          />
                        ) : (
                          <img
                            src={meta.mediaUrl}
                            alt={meta.title}
                            loading="lazy"
                            className="w-full h-full object-cover"
                            onError={() => markBroken(rowId)}
                          />
                        )}
                        <div className="absolute inset-0 bg-ink/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                          <Play className="w-4 h-4 text-white" weight="fill" />
                        </div>
                      </div>
                    </td>
                    <td>
                      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                        <p className="font-bold text-ink text-xs sm:text-sm line-clamp-1 max-w-[64vw] sm:max-w-none">{meta.title}</p>
                        {meta.isRecoveredJob && (
                          <span className="px-1.5 py-0.5 text-[9px] font-mono font-bold uppercase bg-amber-100 text-amber-900 border border-amber-500 rounded-[2px] whitespace-nowrap">
                            AI Job
                          </span>
                        )}
                      </div>
                      {meta.editedText && (
                        <p className="text-[11px] text-ink-soft truncate max-w-[44vw] sm:max-w-[220px]">
                          Text: {meta.editedText}
                        </p>
                      )}
                      <p className="text-[10px] text-ink-mute font-mono truncate max-w-[44vw] sm:max-w-[190px]">
                        ID: {c._id}
                      </p>
                    </td>
                    <td>
                      <div className="flex items-center gap-[2.5vw] sm:gap-2.5 min-w-0">
                        {meta.userPhoto ? (
                          <img
                            src={meta.userPhoto}
                            alt={meta.userName}
                            className="w-[8vw] h-[8vw] max-w-7 max-h-7 min-w-7 min-h-7 sm:w-7 sm:h-7 rounded-full object-cover border border-ink shrink-0 bg-ink"
                            onError={(e) => {
                              e.currentTarget.style.display = 'none';
                            }}
                          />
                        ) : (
                          <div className="w-[8vw] h-[8vw] max-w-7 max-h-7 min-w-7 min-h-7 sm:w-7 sm:h-7 rounded-full bg-ink text-paper-50 font-bold text-xs flex items-center justify-center border border-ink shrink-0">
                            {meta.hasUser ? meta.userName.charAt(0).toUpperCase() : '?'}
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="font-bold text-ink text-xs flex items-center gap-1.5 min-w-0">
                            <span className="truncate max-w-[38vw] sm:max-w-[160px]">{meta.userName}</span>
                            {meta.userDeleted && (
                              <span className="px-1 py-0.2 text-[8.5px] font-mono uppercase bg-red-100 text-red-700 border border-red-400 rounded-[2px] shrink-0">
                                Deleted
                              </span>
                            )}
                          </p>
                          <p className="font-mono text-[11px] text-ink-mute flex items-center gap-1">
                            <EnvelopeSimple className="w-3 h-3 text-flame-500 shrink-0" weight="bold" />
                            <span className="truncate">{meta.userEmail}</span>
                          </p>
                        </div>
                      </div>
                    </td>
                    <td>
                      <span className={`px-2 py-0.5 rounded-[2px] text-[10px] font-bold uppercase tracking-wider inline-flex items-center gap-1 whitespace-nowrap ${
                        meta.isVideo
                          ? meta.isAi ? 'bg-orange-100 text-orange-800 border border-orange-300' : 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                          : meta.isAi ? 'bg-purple-100 text-purple-800 border border-purple-300' : 'bg-blue-100 text-blue-800 border border-blue-300'
                      }`}>
                        {meta.isVideo ? (
                          <>
                            <VideoCamera className={`w-3 h-3 ${meta.isAi ? 'text-orange-600' : 'text-emerald-600'}`} weight="bold" /> {meta.isAi ? 'AI Video' : 'Video'}
                          </>
                        ) : (
                          <>
                            <ImageIcon className={`w-3 h-3 ${meta.isAi ? 'text-purple-600' : 'text-blue-600'}`} weight="bold" /> {meta.isAi ? 'AI Photo' : 'Photo'}
                          </>
                        )}
                      </span>
                    </td>
                    <td className="text-ink-mute text-xs font-mono">
                      <div className="flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-ink-mute shrink-0" />
                        <span>{formatCreationDate(meta.creationDate)}</span>
                      </div>
                    </td>
                    <td className="print:hidden">
                      <div className="flex items-center justify-end gap-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onPreview(previewData)}
                          className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-[2px] border-2 border-ink bg-white hover:bg-paper-100 text-ink px-2.5 py-1.5 max-lg:px-[3vw] max-lg:py-[2.6vw] text-[11px] max-lg:text-[clamp(10px,3vw,11px)] font-bold uppercase tracking-wider shadow-[2px_2px_0_#1a1714] hover:shadow-[3px_3px_0_#1a1714] hover:-translate-x-[1px] hover:-translate-y-[1px] active:translate-x-0 active:translate-y-0 active:shadow-none transition-all cursor-pointer"
                          title="Preview full creation"
                        >
                          <Eye className="w-3.5 h-3.5 shrink-0" weight="bold" />
                          <span>Preview</span>
                        </button>
                        {meta.mediaUrl && (
                          <a
                            href={meta.mediaUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-[2px] border-2 border-ink bg-flame-500 hover:bg-flame-400 text-ink px-2.5 py-1.5 max-lg:px-[3vw] max-lg:py-[2.6vw] text-[11px] max-lg:text-[clamp(10px,3vw,11px)] font-bold uppercase tracking-wider shadow-[2px_2px_0_#1a1714] hover:shadow-[3px_3px_0_#1a1714] hover:-translate-x-[1px] hover:-translate-y-[1px] active:translate-x-0 active:translate-y-0 active:shadow-none transition-all"
                            title="Open original media file"
                          >
                            <ArrowSquareOut className="w-3.5 h-3.5 shrink-0" weight="bold" />
                            <span>Open</span>
                          </a>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TableScroll>
      )}

      {/* Creations Pagination */}
      <div className="print:hidden">
        <Pagination
          page={pagination.page}
          totalPages={pagination.totalPages}
          totalItems={pagination.totalItems}
          limit={pagination.limit}
          onPageChange={setPage}
        />
      </div>
    </div>
  );
}
