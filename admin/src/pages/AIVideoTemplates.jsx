import React, { useEffect, useState, useMemo, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import API from '../services/api';
import PageHead from '../components/PageHead';
import ConfirmModal from '../components/ConfirmModal';
import { TableSkeleton } from '../components/Skeleton';
import Pagination from '../components/Pagination';
import TableScroll from '../components/TableScroll';
import DateFilterBar from '../components/DateFilterBar';
import PrintHeader from '../components/PrintHeader';
import { printFilteredPage } from '../utils/print';
import {
  DEFAULT_DATE_FILTER,
  getDateFilterParams,
  matchesDateFilter,
  formatDateFilterSummary,
} from '../utils/dateFilter';
import { useToast } from '../context/ToastContext';
import {
  VideoCamera,
  MagnifyingGlass,
  PencilSimple,
  Trash,
  Eye,
  EyeSlash,
  Plus,
  Sparkle,
  Printer,
  ListNumbers,
  SortAscending,
} from '@phosphor-icons/react';

import {
  DEFAULT_PROMPT,
  initialForm,
  TemplateModal,
  CreationsTable,
  MediaPreviewModal,
} from '../modules/aiVideoTemplates';
import CustomFeedManager from '../components/CustomFeedManager';

export default function AIVideoTemplates() {
  const { toast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab');
  const initialTab = rawTab === 'creations' || rawTab === 'custom-feed' ? rawTab : 'templates';
  const [activeTab, setActiveTab] = useState(initialTab); // 'templates' | 'creations' | 'custom-feed'

  // Templates state
  const [templates, setTemplates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [mediaTypeFilter, setMediaTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortBy, setSortBy] = useState('newest');
  const [dateFilter, setDateFilter] = useState({ ...DEFAULT_DATE_FILTER });
  const [page, setPage] = useState(1);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isLangModalOpen, setIsLangModalOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [statusTarget, setStatusTarget] = useState(null);
  const [togglingStatus, setTogglingStatus] = useState(false);
  const [formData, setFormData] = useState(initialForm);

  // User AI Generated Creations state
  const [creations, setCreations] = useState([]);
  const [creationLoading, setCreationLoading] = useState(false);
  const [creationError, setCreationError] = useState('');
  const [creationSearch, setCreationSearch] = useState('');
  const [debouncedCreationSearch, setDebouncedCreationSearch] = useState('');
  const [creationTypeFilter, setCreationTypeFilter] = useState('all');
  const [creationDateFilter, setCreationDateFilter] = useState({ ...DEFAULT_DATE_FILTER });
  const [creationPage, setCreationPage] = useState(1);
  const [creationPagination, setCreationPagination] = useState({ page: 1, totalPages: 1, totalItems: 0, limit: 10 });
  const [previewMedia, setPreviewMedia] = useState(null);
  const creationReqIdRef = useRef(0);

  useEffect(() => {
    const tab = searchParams.get('tab');
    if (tab === 'creations' || tab === 'templates' || tab === 'custom-feed') {
      setActiveTab(tab);
    }
  }, [searchParams]);

  const handleTabChange = (tab) => {
    setActiveTab(tab);
    setSearchParams(tab === 'templates' ? {} : { tab });
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedCreationSearch(creationSearch.trim());
    }, 250);
    return () => clearTimeout(timer);
  }, [creationSearch]);

  const fetchTemplates = async () => {
    setLoading(true);
    try {
      const res = await API.get('/ai-video/admin/templates');
      setTemplates(res.data.data || []);
    } catch (err) {
      console.error('Error loading AI Studio templates:', err);
      toast.error('Failed to load AI Studio templates');
    } finally {
      setLoading(false);
    }
  };

  const fetchCreationsCount = async () => {
    try {
      const res = await API.get('/admin/creations', { params: { page: 1, limit: 1, type: 'ai' } });
      if (res.data?.success && res.data?.pagination) {
        setCreationPagination((prev) => ({
          ...prev,
          totalItems: res.data.pagination.total ?? prev.totalItems,
          totalPages: Math.max(1, Math.ceil((res.data.pagination.total || 0) / (prev.limit || 10))),
        }));
      }
    } catch (_) {
      // Non-blocking badge count fetch
    }
  };

  const fetchCreations = async () => {
    const reqId = ++creationReqIdRef.current;
    setCreationLoading(true);
    setCreationError('');
    try {
      const params = {
        page: creationPage,
        limit: 10,
        type: 'ai',
        ...getDateFilterParams(creationDateFilter),
      };
      if (debouncedCreationSearch) params.search = debouncedCreationSearch;
      if (creationTypeFilter !== 'all') params.mediaType = creationTypeFilter;

      const res = await API.get('/admin/creations', { params });
      if (reqId !== creationReqIdRef.current) return;
      if (res.data.success) {
        setCreations(res.data.data || []);
        if (res.data.pagination) {
          setCreationPagination({
            page: res.data.pagination.page || creationPage,
            totalPages: res.data.pagination.pages || 1,
            totalItems: res.data.pagination.total ?? (res.data.data || []).length,
            limit: res.data.pagination.limit || 10,
          });
        }
      } else {
        setCreationError(res.data?.message || 'Failed to load AI creations');
      }
    } catch (err) {
      if (reqId !== creationReqIdRef.current) return;
      console.error('Error loading generated AI creations:', err);
      const msg = err.response?.data?.message || 'Failed to load AI generated content';
      setCreationError(msg);
      toast.error(msg);
    } finally {
      if (reqId === creationReqIdRef.current) {
        setCreationLoading(false);
      }
    }
  };

  useEffect(() => {
    fetchTemplates();
    fetchCreationsCount();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (activeTab === 'creations') {
      fetchCreations();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, creationPage, debouncedCreationSearch, creationTypeFilter, creationDateFilter]);

  useEffect(() => {
    setPage(1);
  }, [search, mediaTypeFilter, statusFilter, sortBy, dateFilter]);

  const filteredTemplates = useMemo(() => {
    const filtered = templates.filter((t) => {
      const matchesSearch = !search || t.title.toLowerCase().includes(search.toLowerCase());
      const matchesType = mediaTypeFilter === 'all' ? true : t.mediaType === mediaTypeFilter;
      const matchesStatus = statusFilter === 'all' ? true : statusFilter === 'published' ? t.isActive : !t.isActive;
      const matchesDate = matchesDateFilter(t.createdAt, dateFilter);
      return matchesSearch && matchesType && matchesStatus && matchesDate;
    });
    return [...filtered].sort((a, b) => {
      const ta = new Date(a.createdAt || 0).getTime();
      const tb = new Date(b.createdAt || 0).getTime();
      switch (sortBy) {
        case 'oldest':
          return ta - tb;
        case 'popular':
          return (Number(b.uses) || 0) - (Number(a.uses) || 0) || tb - ta;
        case 'views':
          return (Number(b.views) || 0) - (Number(a.views) || 0) || tb - ta;
        case 'credits_asc':
          return (Number(a.creditsRequired) || 0) - (Number(b.creditsRequired) || 0) || tb - ta;
        case 'credits_desc':
          return (Number(b.creditsRequired) || 0) - (Number(a.creditsRequired) || 0) || tb - ta;
        case 'name_asc':
          return String(a.title || '').localeCompare(String(b.title || ''));
        case 'name_desc':
          return String(b.title || '').localeCompare(String(a.title || ''));
        case 'order':
          return (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0) || tb - ta;
        case 'newest':
        default:
          return tb - ta;
      }
    });
  }, [templates, search, mediaTypeFilter, statusFilter, sortBy, dateFilter]);

  const itemsPerPage = 10;
  const totalPages = Math.ceil(filteredTemplates.length / itemsPerPage) || 1;
  const paginatedTemplates = filteredTemplates.slice((page - 1) * itemsPerPage, page * itemsPerPage);

  const handleOpenCreate = () => {
    setEditingTemplate(null);
    setFormData(initialForm);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (t) => {
    setEditingTemplate(t);
    setFormData({
      title: t.title,
      titleTranslations: t.titleTranslations || {},
      category: t.category || "Retro 80's",
      mediaType: t.mediaType || 'video',
      requiredPhotos: t.requiredPhotos || 1,
      videoUrl: t.videoUrl,
      thumbnailUrl: t.thumbnailUrl || '',
      durationSeconds: t.durationSeconds !== undefined ? t.durationSeconds : 10,
      creditsRequired: t.creditsRequired || 0,
      prompt: t.prompt || DEFAULT_PROMPT,
      aiModel: t.aiModel || '',
      sortOrder: t.sortOrder || 0,
      isActive: t.isActive !== undefined ? t.isActive : true,
      uses: t.uses !== undefined ? t.uses : 0,
      views: t.views !== undefined ? t.views : 0,
    });
    setIsModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();

    if (!formData.title.trim()) {
      toast.error('Template Title is required');
      return;
    }
    if (!formData.videoUrl.trim()) {
      toast.error('Main Video/Image S3 URL is required');
      return;
    }

    try {
      const payload = { ...formData };
      if (editingTemplate) {
        await API.put(`/ai-video/admin/templates/${editingTemplate._id}`, payload);
        toast.success('AI Template updated successfully');
      } else {
        await API.post('/ai-video/admin/templates', payload);
        toast.success('New AI Template created');
      }
      setIsModalOpen(false);
      fetchTemplates();
    } catch (err) {
      console.error(err);
      toast.error(err.response?.data?.message || 'Failed to save template');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await API.delete(`/ai-video/admin/templates/${deleteTarget._id}`);
      toast.success('AI Template deleted');
      setDeleteTarget(null);
      fetchTemplates();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to delete template');
    } finally {
      setDeleting(false);
    }
  };

  const handleConfirmToggleStatus = async () => {
    if (!statusTarget) return;
    setTogglingStatus(true);
    try {
      await API.put(`/ai-video/admin/templates/${statusTarget._id}`, {
        isActive: !statusTarget.isActive,
      });
      toast.success(`Template ${!statusTarget.isActive ? 'activated' : 'hidden'}`);
      setStatusTarget(null);
      fetchTemplates();
    } catch (err) {
      toast.error('Failed to update status');
    } finally {
      setTogglingStatus(false);
    }
  };

  return (
    <div className="space-y-[4vw] sm:space-y-5">
      <div className="print:hidden space-y-[4vw] sm:space-y-5">
        <PageHead
          icon={<VideoCamera className="w-6 h-6" weight="duotone" />}
          title="AI Video Studio & Content Management"
          subtitle={
            activeTab === 'templates'
              ? `Manage ${filteredTemplates.length} of ${templates.length} AI face swap templates for video & image generation`
              : `Viewing page ${creationPagination.page} of ${creationPagination.totalPages} (${creationPagination.totalItems} AI face-swap creations logged)`
          }
          actions={
            activeTab === 'custom-feed' ? null : (
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-[2.5vw] sm:gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => printFilteredPage('landscape')}
                  disabled={activeTab === 'templates' ? loading || paginatedTemplates.length === 0 : creationLoading || creations.length === 0}
                  className="btn-secondary w-full sm:w-auto"
                >
                  <Printer className="w-4 h-4" weight="bold" /> Print
                </button>
                {activeTab === 'templates' && (
                  <button onClick={handleOpenCreate} className="btn-primary flex items-center justify-center gap-2">
                    <Plus className="w-4 h-4" weight="bold" /> Add AI Template
                  </button>
                )}
              </div>
            )
          }
        />

        {/* Sub-Navigation Tabs */}
        <div className="flex border-b-2 border-ink gap-[2vw] sm:gap-2 max-lg:overflow-x-auto">
          <button
            type="button"
            onClick={() => handleTabChange('templates')}
            className={`shrink-0 justify-center px-[2.5vw] py-[2.8vw] sm:flex-none sm:px-4 sm:py-2.5 font-bold uppercase text-[clamp(9.5px,2.9vw,12px)] sm:text-xs border-2 border-b-0 rounded-t-[2px] flex items-center gap-[1.8vw] sm:gap-2 transition-all whitespace-nowrap ${
              activeTab === 'templates'
                ? 'bg-ink text-paper-100 border-ink shadow-hard-sm'
                : 'bg-paper-100 text-ink-mute border-transparent hover:text-ink'
            }`}
          >
            <VideoCamera className="w-4 h-4 shrink-0 max-[380px]:hidden" />
            <span className="truncate">AI Studio Templates ({filteredTemplates.length})</span>
          </button>
          <button
            type="button"
            onClick={() => handleTabChange('creations')}
            className={`shrink-0 justify-center px-[2.5vw] py-[2.8vw] sm:flex-none sm:px-4 sm:py-2.5 font-bold uppercase text-[clamp(9.5px,2.9vw,12px)] sm:text-xs border-2 border-b-0 rounded-t-[2px] flex items-center gap-[1.8vw] sm:gap-2 transition-all whitespace-nowrap ${
              activeTab === 'creations'
                ? 'bg-flame-500 text-ink border-ink shadow-hard-sm'
                : 'bg-paper-100 text-ink-mute border-transparent hover:text-ink'
            }`}
          >
            <Sparkle className="w-4 h-4 shrink-0 max-[380px]:hidden" />
            <span className="truncate">User Generated AI Content ({creationPagination.totalItems})</span>
          </button>
          <button
            type="button"
            onClick={() => handleTabChange('custom-feed')}
            className={`shrink-0 justify-center px-[2.5vw] py-[2.8vw] sm:flex-none sm:px-4 sm:py-2.5 font-bold uppercase text-[clamp(9.5px,2.9vw,12px)] sm:text-xs border-2 border-b-0 rounded-t-[2px] flex items-center gap-[1.8vw] sm:gap-2 transition-all whitespace-nowrap ${
              activeTab === 'custom-feed'
                ? 'bg-amber-400 text-ink border-ink shadow-hard-sm'
                : 'bg-paper-100 text-ink-mute border-transparent hover:text-ink'
            }`}
          >
            <ListNumbers className="w-4 h-4 shrink-0 max-[380px]:hidden" weight="bold" />
            <span className="truncate">Custom Feed</span>
          </button>
        </div>
      </div>

      <div id="page-print-area" className="space-y-[4vw] sm:space-y-5 min-w-0">
        <PrintHeader
          title={activeTab === 'templates' ? 'AI Video Studio Templates' : 'User Generated AI Content'}
          subtitle={activeTab === 'templates' ? 'Filtered AI video & image face-swap templates' : 'Filtered AI generated creations'}
          filters={
            activeTab === 'templates'
              ? [
                  { label: 'Date', value: formatDateFilterSummary(dateFilter) },
                  mediaTypeFilter !== 'all' ? { label: 'Media', value: mediaTypeFilter } : null,
                  statusFilter !== 'all' ? { label: 'Status', value: statusFilter } : null,
                  search ? { label: 'Search', value: search } : null,
                ]
              : [
                  { label: 'Date', value: formatDateFilterSummary(creationDateFilter) },
                  creationTypeFilter !== 'all' ? { label: 'Media', value: creationTypeFilter } : null,
                  creationSearch ? { label: 'Search', value: creationSearch } : null,
                ]
          }
          count={activeTab === 'templates' ? paginatedTemplates.length : creations.length}
        />

      {activeTab === 'templates' ? (
        <>
          {/* Filters Toolbar */}
          <div className="panel p-[3vw] sm:p-4 print:hidden">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-[2.5vw] sm:gap-3">
              <div className="relative flex-1 min-w-0">
                <MagnifyingGlass className="w-4 h-4 text-ink-mute absolute left-3 sm:left-3.5 top-3 max-lg:top-[4.2vw] pointer-events-none" />
                <input
                  type="text"
                  placeholder="Search AI templates..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="input pl-8 sm:pl-10 text-base sm:text-sm"
                />
              </div>
              <div className="grid grid-cols-1 min-[480px]:grid-cols-2 sm:flex items-center gap-[2.5vw] sm:gap-2 min-w-0">
                <div className="relative min-w-0">
                  <select
                    value={mediaTypeFilter}
                    onChange={(e) => setMediaTypeFilter(e.target.value)}
                    className="select w-full sm:w-36 text-base sm:text-sm font-semibold"
                  >
                    <option value="all">All Media</option>
                    <option value="video">Videos Only</option>
                    <option value="image">Images Only</option>
                  </select>
                </div>
                <div className="relative min-w-0">
                  <Eye className="w-4 h-4 text-ink-mute absolute left-3 sm:left-3.5 top-3 max-lg:top-[4.2vw] pointer-events-none" />
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="select pl-8 sm:pl-10 w-full sm:w-36 text-base sm:text-sm font-semibold"
                  >
                    <option value="all">All Statuses</option>
                    <option value="published">Active Only</option>
                    <option value="unpublished">Hidden</option>
                  </select>
                </div>
                <div className="relative min-w-0">
                  <SortAscending className="w-4 h-4 text-ink-mute absolute left-3 sm:left-3.5 top-3 max-lg:top-[4.2vw] pointer-events-none" />
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value)}
                    aria-label="Sort AI templates by"
                    className="select pl-8 sm:pl-10 w-full sm:w-44 text-base sm:text-sm font-semibold"
                  >
                    <option value="newest">Newest First</option>
                    <option value="oldest">Oldest First</option>
                    <option value="popular">Most Used</option>
                    <option value="views">Most Viewed</option>
                    <option value="credits_asc">Credits: Low to High</option>
                    <option value="credits_desc">Credits: High to Low</option>
                    <option value="name_asc">Title (A–Z)</option>
                    <option value="name_desc">Title (Z–A)</option>
                    <option value="order">Display Order</option>
                  </select>
                </div>
              </div>
            </div>
            <DateFilterBar value={dateFilter} onChange={setDateFilter} />
          </div>

          {/* Data table */}
          {loading ? (
            <TableSkeleton rows={5} cols={6} />
          ) : paginatedTemplates.length === 0 ? (
            <div className="panel p-[8vw] sm:p-12 text-center">
              <Sparkle className="w-8 h-8 text-paper-400 mx-auto mb-2" />
              <p className="text-[clamp(13px,3.8vw,14px)] sm:text-sm text-ink-mute font-medium">No AI templates found</p>
              <p className="text-[clamp(11px,3.2vw,12px)] sm:text-xs text-ink-mute mt-1">Upload video or image assets to S3 to get started.</p>
            </div>
          ) : (
            <TableScroll className="anim">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Order</th>
                    <th>AI Template</th>
                    <th>Type</th>
                    <th>Credits Required (Price)</th>
                    <th>Uses / Views</th>
                    <th>Status</th>
                    <th className="text-right print:hidden">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedTemplates.map((t) => (
                    <tr key={t._id} className="anim">
                      <td>
                        <span className="font-mono font-bold text-xs bg-paper-100 border border-ink/20 px-2 py-1 rounded-[2px] text-ink whitespace-nowrap">
                          #{t.sortOrder || 0}
                        </span>
                      </td>
                      <td>
                        <div className="flex items-center gap-[2.5vw] sm:gap-3 min-w-0">
                          {t.mediaType === 'image' ? (
                            <img
                              src={t.videoUrl || t.thumbnailUrl}
                              alt={t.title}
                              className="w-[12vw] max-w-12 min-w-10 sm:w-12 aspect-[9/16] object-cover border-2 border-ink/20 shrink-0 rounded-[2px] bg-black"
                            />
                          ) : (
                            <video
                              src={t.videoUrl}
                              poster={t.thumbnailUrl}
                              preload="metadata"
                              className="w-[12vw] max-w-12 min-w-10 sm:w-12 aspect-[9/16] object-cover border-2 border-ink/20 shrink-0 rounded-[2px] bg-black"
                              muted
                              loop
                              onMouseOver={(e) => e.target.play().catch(() => {})}
                              onMouseOut={(e) => e.target.pause()}
                            />
                          )}
                          <div className="min-w-0">
                            <p className="font-semibold text-ink line-clamp-1 max-w-[64vw] sm:max-w-none">{t.title}</p>
                          </div>
                        </div>
                      </td>
                      <td>
                        <div className="flex flex-col gap-1">
                          <span className={`px-2 py-0.5 rounded-[2px] text-[10px] font-bold uppercase tracking-wider inline-block w-fit ${t.mediaType === 'image' ? 'bg-purple-100 text-purple-700 border border-purple-300' : 'bg-orange-100 text-orange-700 border border-orange-300'}`}>
                            {t.mediaType || 'video'}
                          </span>
                          <span className="px-1.5 py-0.5 rounded-[2px] text-[9.5px] font-semibold bg-paper-100 text-ink-soft border border-ink/15 inline-flex items-center gap-1 w-fit">
                            {t.requiredPhotos > 1 ? `👥 ${t.requiredPhotos} Faces` : '👤 1 Face'}
                          </span>
                        </div>
                      </td>
                      <td className="font-mono text-xs font-bold text-flame-600">
                        {t.creditsRequired || 0} Credits
                      </td>
                      <td className="text-ink-mute">
                        <span className="font-semibold text-ink tabular-nums">{t.uses || 0}</span> uses / {t.views || 0} views
                      </td>
                      <td>
                        <button
                          onClick={() => setStatusTarget(t)}
                          className={`badge transition-all cursor-pointer whitespace-nowrap ${t.isActive ? 'badge-success hover:opacity-75' : 'badge-muted hover:opacity-75'}`}
                        >
                          {t.isActive ? <Eye className="w-3 h-3" weight="fill" /> : <EyeSlash className="w-3 h-3" weight="fill" />}
                          {t.isActive ? 'Active' : 'Hidden'}
                        </button>
                      </td>
                      <td className="print:hidden">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(t)}
                            className="p-[2.4vw] sm:p-2 border border-ink bg-white text-ink hover:text-flame-600 hover:border-flame-500 hover:bg-paper-100 rounded-[2px] shadow-sm transition-all active:translate-y-[1px] shrink-0"
                            title="Edit AI Template"
                            aria-label="Edit AI Template"
                          >
                            <PencilSimple className="w-5 h-5" weight="bold" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(t)}
                            className="p-[2.4vw] sm:p-2 border border-red-300 bg-white text-red-600 hover:bg-red-50 hover:border-red-500 rounded-[2px] shadow-sm transition-all active:translate-y-[1px] shrink-0"
                            title="Delete AI Template"
                            aria-label="Delete AI Template"
                          >
                            <Trash className="w-5 h-5" weight="bold" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableScroll>
          )}

          <div className="print:hidden">
            <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
          </div>
        </>
      ) : activeTab === 'custom-feed' ? (
        <CustomFeedManager
          feedKey="ai_video"
          title="Custom AI Trends Feed"
          subtitle="Pin and order your top N AI face-swap templates for all users. Remaining templates stay below automatically."
        />
      ) : (
        <CreationsTable
          creations={creations}
          loading={creationLoading}
          error={creationError}
          onRetry={fetchCreations}
          search={creationSearch}
          setSearch={setCreationSearch}
          typeFilter={creationTypeFilter}
          setTypeFilter={setCreationTypeFilter}
          dateFilter={creationDateFilter}
          setDateFilter={setCreationDateFilter}
          page={creationPage}
          setPage={setCreationPage}
          pagination={creationPagination}
          onPreview={setPreviewMedia}
        />
      )}
      </div>

      {/* Full Screen Media Preview Modal */}
      <MediaPreviewModal
        previewMedia={previewMedia}
        onClose={() => setPreviewMedia(null)}
      />

      {/* Create / Edit Modal */}
      <TemplateModal
        isOpen={isModalOpen}
        editingTemplate={editingTemplate}
        formData={formData}
        setFormData={setFormData}
        isLangModalOpen={isLangModalOpen}
        setIsLangModalOpen={setIsLangModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSave={handleSave}
      />

      {/* Delete Confirmation Modal */}
      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        title="Delete AI Studio Template?"
        message={`Are you sure you want to delete "${deleteTarget?.title}"?`}
        confirmText="Delete"
        cancelText="Cancel"
        danger={true}
        loading={deleting}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />

      {/* Toggle Status Modal */}
      <ConfirmModal
        isOpen={Boolean(statusTarget)}
        title={statusTarget?.isActive ? 'Hide AI Template?' : 'Publish AI Template?'}
        message={statusTarget?.isActive ? `Hide "${statusTarget?.title}" from mobile user app?` : `Make "${statusTarget?.title}" active for mobile users?`}
        confirmText={statusTarget?.isActive ? 'Hide Template' : 'Publish Template'}
        cancelText="Cancel"
        danger={statusTarget?.isActive}
        loading={togglingStatus}
        onClose={() => setStatusTarget(null)}
        onConfirm={handleConfirmToggleStatus}
      />
    </div>
  );
}
