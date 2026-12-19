import React from 'react';
import { BRAND } from '../../config/brand';
import {
  MagnifyingGlass,
  FunnelSimple,
  Play,
  Phone,
  Clock,
  Eye,
  ArrowSquareOut,
  Sparkle,
  VideoCamera,
  Image as ImageIcon,
} from '@phosphor-icons/react';
import Pagination from '../../components/Pagination';
import TableScroll from '../../components/TableScroll';
import { TableSkeleton } from '../../components/Skeleton';
import DateFilterBar from '../../components/DateFilterBar';
import { DEFAULT_DATE_FILTER } from '../../utils/dateFilter';

export default function CreationsTable({
  creations,
  loading,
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
  searchPlaceholder = 'Search creations by template title, ID, or user...',
  emptyTitle = 'No creations found',
  emptySubtitle = 'Users have not generated any content matching this filter.',
}) {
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
              onChange={(e) => setSearch(e.target.value)}
              className="input pl-10 h-10 max-lg:h-[12vw] max-lg:max-h-12 text-base sm:text-sm"
            />
          </div>
          <div className="relative shrink-0 w-full sm:w-auto min-w-0">
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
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
                const isVideo = Boolean(c.imageUrl?.match(/\.(mp4|webm|mov|m4v)(\?.*)?$/i)) || c.mediaType === 'video' || c.format === 'mp4' || c.templateId?.type === 'video';
                const isAi = Boolean(c.isAi || c.aiTemplateId);
                const title = c.templateTitle || c.templateId?.name || c.aiTemplateId?.title || (isAi ? 'AI Creation' : 'Status Creation');
                const userName = c.userId?.name || BRAND.defaultUserName;
                const userPhone = c.userId?.phoneNumber || 'No phone';
                const creationDate = c.downloadedAt || c.createdAt;

                const previewData = {
                  url: c.imageUrl,
                  isVideo,
                  isAi,
                  title,
                  userName,
                  userPhone,
                  createdAt: creationDate,
                  creationId: c._id,
                };

                return (
                  <tr key={c._id} className="anim hover:bg-paper-100/60 transition-colors">
                    <td>
                      <div
                        onClick={() => onPreview(previewData)}
                        className="w-[12vw] max-w-12 min-w-10 sm:w-12 aspect-[9/16] bg-black rounded-[2px] overflow-hidden border-2 border-ink cursor-pointer relative group shadow-sm"
                        title="Click to preview in modal"
                      >
                        {isVideo ? (
                          <video
                            src={c.imageUrl}
                            className="w-full h-full object-cover"
                            muted
                            loop
                            onMouseOver={(e) => e.target.play().catch(() => {})}
                            onMouseOut={(e) => e.target.pause()}
                          />
                        ) : (
                          <img
                            src={c.imageUrl}
                            alt={title}
                            className="w-full h-full object-cover"
                            onError={(e) => {
                              e.target.onerror = null;
                              e.target.src = 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=400&q=80';
                            }}
                          />
                        )}
                        <div className="absolute inset-0 bg-ink/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                          <Play className="w-4 h-4 text-white" weight="fill" />
                        </div>
                      </div>
                    </td>
                    <td>
                      <p className="font-bold text-ink text-xs sm:text-sm line-clamp-1 max-w-[64vw] sm:max-w-none">{title}</p>
                      <p className="text-[10px] text-ink-mute font-mono truncate max-w-[44vw] sm:max-w-[190px]">
                        ID: {c._id}
                      </p>
                    </td>
                    <td>
                      <div className="flex items-center gap-[2.5vw] sm:gap-2.5 min-w-0">
                        <div className="w-[8vw] h-[8vw] max-w-7 max-h-7 min-w-7 min-h-7 sm:w-7 sm:h-7 rounded-full bg-ink text-paper-50 font-bold text-xs flex items-center justify-center border border-ink shrink-0">
                          {userName.charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <p className="font-bold text-ink text-xs truncate max-w-[38vw] sm:max-w-[160px]">{userName}</p>
                          <p className="font-mono text-[11px] text-ink-mute flex items-center gap-1">
                            <Phone className="w-3 h-3 text-flame-500 shrink-0" weight="bold" />
                            {userPhone}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td>
                      <span className={`px-2 py-0.5 rounded-[2px] text-[10px] font-bold uppercase tracking-wider inline-flex items-center gap-1 ${
                        isVideo
                          ? isAi ? 'bg-orange-100 text-orange-800 border border-orange-300' : 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                          : isAi ? 'bg-purple-100 text-purple-800 border border-purple-300' : 'bg-blue-100 text-blue-800 border border-blue-300'
                      }`}>
                        {isVideo ? (
                          <>
                            <VideoCamera className={`w-3 h-3 ${isAi ? 'text-orange-600' : 'text-emerald-600'}`} weight="bold" /> {isAi ? 'AI Video' : 'Video'}
                          </>
                        ) : (
                          <>
                            <ImageIcon className={`w-3 h-3 ${isAi ? 'text-purple-600' : 'text-blue-600'}`} weight="bold" /> {isAi ? 'AI Photo' : 'Photo'}
                          </>
                        )}
                      </span>
                    </td>
                    <td className="text-ink-mute text-xs font-mono">
                      <div className="flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-ink-mute shrink-0" />
                        <span>{new Date(creationDate).toLocaleString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}</span>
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
                        <a
                          href={c.imageUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-[2px] border-2 border-ink bg-flame-500 hover:bg-flame-400 text-ink px-2.5 py-1.5 max-lg:px-[3vw] max-lg:py-[2.6vw] text-[11px] max-lg:text-[clamp(10px,3vw,11px)] font-bold uppercase tracking-wider shadow-[2px_2px_0_#1a1714] hover:shadow-[3px_3px_0_#1a1714] hover:-translate-x-[1px] hover:-translate-y-[1px] active:translate-x-0 active:translate-y-0 active:shadow-none transition-all"
                          title="Open original file on S3"
                        >
                          <ArrowSquareOut className="w-3.5 h-3.5 shrink-0" weight="bold" />
                          <span>Open S3</span>
                        </a>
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
