import React, { useState, useEffect, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import PageHead from '../components/PageHead';
import ConfirmModal from '../components/ConfirmModal';
import API from '../services/api';
import { useToast } from '../context/ToastContext';
import { TableSkeleton } from '../components/Skeleton';
import TableScroll from '../components/TableScroll';
import { resolveMediaUrl } from '../utils/media';
import DateFilterBar from '../components/DateFilterBar';
import PrintHeader from '../components/PrintHeader';
import { printFilteredPage } from '../utils/print';
import { DEFAULT_DATE_FILTER, getDateFilterParams, formatDateFilterSummary } from '../utils/dateFilter';
import {
  Flag,
  ChatDots,
  MagnifyingGlass,
  FunnelSimple,
  ArrowClockwise,
  CheckCircle,
  XCircle,
  Clock,
  Gear,
  ChatText,
  Trash,
  Image as ImageIcon,
  Sparkle,
  ArrowSquareOut,
  NotePencil,
  Bug,
  ListDashes,
  Printer,
} from '@phosphor-icons/react';
import {
  ReportStatusBadge,
  ReplyModal,
  TemplatePreviewModal,
  UserProfilePhotoModal,
} from '../modules/userReports';

export default function UserReports() {
  const { toast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const urlTab = searchParams.get('tab');
  const initialTab = (urlTab === 'feedback' || urlTab === 'feedbacks') ? 'feedback' : (urlTab === 'all' ? 'all' : 'issues');
  const [activeTab, setActiveTab] = useState(initialTab);

  const [reports, setReports] = useState([]);
  const [summary, setSummary] = useState({
    total: 0,
    globalTotal: 0,
    pending: 0,
    in_progress: 0,
    resolved: 0,
    rejected: 0,
    totalIssues: 0,
    totalFeedback: 0,
  });
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0, limit: 10 });

  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState({ ...DEFAULT_DATE_FILTER });
  const [typeFilter, setTypeFilter] = useState(initialTab === 'issues' ? 'issues' : (initialTab === 'feedback' ? 'feedback' : 'all'));

  const handleTabChange = (newTab) => {
    setActiveTab(newTab);
    const newType = newTab === 'issues' ? 'issues' : (newTab === 'feedback' ? 'feedback' : 'all');
    setTypeFilter(newType);
    setSearchParams(newTab === 'issues' ? {} : { tab: newTab });
  };

  useEffect(() => {
    const tabParam = searchParams.get('tab');
    const targetTab = (tabParam === 'feedback' || tabParam === 'feedbacks') ? 'feedback' : (tabParam === 'all' ? 'all' : 'issues');
    if (targetTab !== activeTab) {
      setActiveTab(targetTab);
      setTypeFilter(targetTab === 'issues' ? 'issues' : (targetTab === 'feedback' ? 'feedback' : 'all'));
    }
  }, [searchParams]);

  const [selectedReport, setSelectedReport] = useState(null);
  const [replyModalOpen, setReplyModalOpen] = useState(false);
  const [replyStatus, setReplyStatus] = useState('in_progress');
  const [replyMessage, setReplyMessage] = useState('');
  const [saving, setSaving] = useState(false);

  const [reportToDelete, setReportToDelete] = useState(null);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [selectedTemplateForModal, setSelectedTemplateForModal] = useState(null);
  const [templateModalOpen, setTemplateModalOpen] = useState(false);

  const [selectedPhotoUser, setSelectedPhotoUser] = useState(null);

  const fetchReports = useCallback(async (page = 1) => {
    setLoading(true);
    try {
      const res = await API.get('/admin/reports', {
        params: {
          page,
          limit: 10,
          status: statusFilter,
          type: typeFilter,
          search,
          ...getDateFilterParams(dateFilter),
        },
      });

      if (res.data && res.data.success) {
        setReports(res.data.data || []);
        if (res.data.summary) {
          setSummary({
            ...res.data.summary,
            globalTotal: res.data.summary.globalTotal ?? res.data.summary.totalAll ?? 0,
          });
        }
        if (res.data.pagination) setPagination(res.data.pagination);
      }
    } catch (err) {
      console.error('Error fetching admin reports:', err);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, typeFilter, search, dateFilter]);

  useEffect(() => {
    fetchReports(1);
  }, [fetchReports]);

  const handleOpenReplyModal = (report) => {
    setSelectedReport(report);
    setReplyStatus(report.status || 'in_progress');
    setReplyMessage(report.adminResponse || '');
    setReplyModalOpen(true);
  };

  const handleSaveReply = async () => {
    if (!selectedReport) return;
    setSaving(true);
    try {
      const res = await API.put(`/admin/reports/${selectedReport._id}`, {
        status: replyStatus,
        adminResponse: replyMessage,
      });

      if (res.data && res.data.success) {
        toast.success('Notes saved successfully');
        setReplyModalOpen(false);
        fetchReports(pagination.page);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update report');
    } finally {
      setSaving(false);
    }
  };

  const handleOpenDeleteModal = (report) => {
    setReportToDelete(report);
    setDeleteModalOpen(true);
  };

  const handleConfirmDeleteReport = async () => {
    if (!reportToDelete) return;
    setDeleting(true);
    try {
      const res = await API.delete(`/admin/reports/${reportToDelete._id}`);
      if (res.data && res.data.success) {
        toast.success('Report deleted successfully');
        setDeleteModalOpen(false);
        setReportToDelete(null);
        fetchReports(pagination.page);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to delete report');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-[4vw] sm:space-y-4 min-w-0">
      {/* Top Header */}
      <div className="print:hidden">
      <PageHead
        icon={
          activeTab === 'issues' ? (
            <Bug className="w-6 h-6 text-flame-500" weight="duotone" />
          ) : activeTab === 'feedback' ? (
            <ChatDots className="w-6 h-6 text-emerald-600" weight="duotone" />
          ) : (
            <ChatDots className="w-6 h-6 text-ink" weight="duotone" />
          )
        }
        title={
          activeTab === 'issues'
            ? 'Issues & Bug Reports'
            : activeTab === 'feedback'
            ? 'User Feedbacks'
            : 'Issues & Feedbacks'
        }
        subtitle={
          activeTab === 'issues'
            ? `Tracking ${summary.totalIssues || 0} app bugs, general issues & template reports`
            : activeTab === 'feedback'
            ? `Tracking ${summary.totalFeedback || 0} user suggestions, feature requests & feedback`
            : `Tracking ${summary.globalTotal || 0} user feedbacks, bug reports & support tickets`
        }
        actions={
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-[2.5vw] sm:gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => printFilteredPage('landscape')}
              disabled={loading || reports.length === 0}
              className="btn-secondary w-full sm:w-auto"
            >
              <Printer className="w-4 h-4" weight="bold" />
              Print
            </button>
            <button
              onClick={() => fetchReports(pagination.page)}
              className="btn-secondary w-full sm:w-auto"
            >
              <ArrowClockwise className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              Refresh Data
            </button>
          </div>
        }
      />
      </div>

      {/* Primary Segregation Tabs Bar */}
      <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-[2vw] sm:gap-2 border-b-2 border-ink pb-3 print:hidden min-w-0">
        <button
          type="button"
          onClick={() => handleTabChange('issues')}
          className={`rounded-[2px] font-display text-[clamp(10px,3vw,12px)] sm:text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 border-2 min-w-0 px-[3vw] py-[2.8vw] sm:px-4 sm:py-2.5 transition-all ${
            activeTab === 'issues'
              ? 'bg-flame-500 text-ink border-ink shadow-hard-white font-black -translate-y-0.5'
              : 'bg-paper-100 text-ink-mute border-ink/30 hover:border-ink hover:text-ink hover:bg-paper-200'
          }`}
        >
          <Bug className="w-4 h-4" weight={activeTab === 'issues' ? 'fill' : 'bold'} />
          <span className="truncate">Issues & Bugs</span>
          <span
            className={`px-1.5 py-0.5 rounded-[2px] font-mono text-[10px] font-bold leading-none shrink-0 ${
              activeTab === 'issues' ? 'bg-ink text-white' : 'bg-paper-200 text-ink border border-ink/20'
            }`}
          >
            {summary.totalIssues}
          </span>
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('feedback')}
          className={`rounded-[2px] font-display text-[clamp(10px,3vw,12px)] sm:text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 border-2 min-w-0 px-[3vw] py-[2.8vw] sm:px-4 sm:py-2.5 transition-all ${
            activeTab === 'feedback'
              ? 'bg-emerald-500 text-white border-ink shadow-hard-white font-black -translate-y-0.5'
              : 'bg-paper-100 text-ink-mute border-ink/30 hover:border-ink hover:text-ink hover:bg-paper-200'
          }`}
        >
          <ChatDots className="w-4 h-4" weight={activeTab === 'feedback' ? 'fill' : 'bold'} />
          <span>User Feedbacks</span>
          <span
            className={`px-1.5 py-0.5 rounded-[2px] font-mono text-[10px] font-bold leading-none shrink-0 ${
              activeTab === 'feedback' ? 'bg-ink text-white' : 'bg-paper-200 text-ink border border-ink/20'
            }`}
          >
            {summary.totalFeedback}
          </span>
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('all')}
          className={`col-span-2 sm:col-span-1 justify-center px-[3vw] py-[2.8vw] sm:px-3 sm:py-2.5 rounded-[2px] font-display text-[clamp(10px,3vw,12px)] sm:text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 border-2 transition-all sm:ml-auto min-w-0 ${
            activeTab === 'all'
              ? 'bg-ink text-white border-ink shadow-hard-white font-black'
              : 'bg-paper-100 text-ink-mute border-ink/30 hover:border-ink hover:text-ink hover:bg-paper-200'
          }`}
        >
          <ListDashes className="w-4 h-4" />
          <span className="truncate">All ({summary.globalTotal})</span>
        </button>
      </div>

      <div id="page-print-area" className="space-y-[4vw] sm:space-y-5 min-w-0">
        <PrintHeader
          title={
            activeTab === 'issues'
              ? 'Issues & Bug Reports'
              : activeTab === 'feedback'
              ? 'User Feedbacks'
              : 'Issues & Feedbacks'
          }
          subtitle="Filtered user reports, issues & feedback records"
          filters={[
            { label: 'Date', value: formatDateFilterSummary(dateFilter) },
            statusFilter !== 'all' ? { label: 'Status', value: statusFilter.toUpperCase() } : null,
            typeFilter !== 'all' ? { label: 'Type', value: typeFilter.toUpperCase() } : null,
            search ? { label: 'Search', value: search } : null,
          ]}
          count={reports.length}
        />

      {/* Stat Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-[3vw] sm:gap-3.5">
        <div className="panel p-[3vw] sm:p-4 min-w-0">
          <div className="flex items-center justify-between text-ink-mute">
            <span className="label truncate min-w-0">
              {activeTab === 'issues'
                ? 'Total Issues'
                : activeTab === 'feedback'
                ? 'Total Feedback'
                : 'Total Tickets'}
            </span>
            {activeTab === 'issues' ? (
              <Bug className="w-4 h-4 text-flame-500" weight="duotone" />
            ) : (
              <ChatDots className="w-4 h-4 text-emerald-600" weight="duotone" />
            )}
          </div>
          <p className="display text-[clamp(15px,4.8vw,20px)] sm:text-3xl text-ink mt-2">
            {activeTab === 'issues'
              ? summary.totalIssues
              : activeTab === 'feedback'
              ? summary.totalFeedback
              : summary.globalTotal}
          </p>
        </div>

        <div className="panel p-[3vw] sm:p-4 min-w-0">
          <div className="flex items-center justify-between text-amber-700">
            <span className="label truncate min-w-0 text-amber-800">Pending Review</span>
            <Clock className="w-4 h-4 text-amber-600" weight="duotone" />
          </div>
          <p className="display text-[clamp(15px,4.8vw,20px)] sm:text-3xl text-amber-600 mt-2">{summary.pending}</p>
        </div>

        <div className="panel p-[3vw] sm:p-4 min-w-0">
          <div className="flex items-center justify-between text-sky-700">
            <span className="label truncate min-w-0 text-sky-800">Working On It</span>
            <Gear className="w-4 h-4 text-sky-600 animate-spin-slow" weight="duotone" />
          </div>
          <p className="display text-[clamp(15px,4.8vw,20px)] sm:text-3xl text-sky-600 mt-2">{summary.in_progress}</p>
        </div>

        <div className="panel p-[3vw] sm:p-4 min-w-0">
          <div className="flex items-center justify-between text-emerald-700">
            <span className="label truncate min-w-0 text-emerald-800">Resolved</span>
            <CheckCircle className="w-4 h-4 text-emerald-600" weight="duotone" />
          </div>
          <p className="display text-[clamp(15px,4.8vw,20px)] sm:text-3xl text-emerald-600 mt-2">{summary.resolved}</p>
        </div>

        <div className="panel p-[3vw] sm:p-4 min-w-0 col-span-2 md:col-span-1">
          <div className="flex items-center justify-between text-red-700">
            <span className="label truncate min-w-0 text-red-800">Rejected</span>
            <XCircle className="w-4 h-4 text-red-600" weight="duotone" />
          </div>
          <p className="display text-[clamp(15px,4.8vw,20px)] sm:text-3xl text-red-600 mt-2">{summary.rejected}</p>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="panel p-[3vw] sm:p-4 print:hidden">
        <div className="flex flex-col sm:flex-row gap-[2.5vw] sm:gap-3">
          <div className="flex-1 min-w-0 relative">
            <MagnifyingGlass className="w-4 h-4 text-ink-mute absolute left-3.5 top-3 max-lg:top-[4.2vw] pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by reason, description, or admin notes..."
              className="input pl-10"
            />
          </div>

          <div className="relative min-w-0">
            <FunnelSimple className="w-4 h-4 text-ink-mute absolute left-3.5 top-3 max-lg:top-[4.2vw] pointer-events-none" />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="select pl-10 w-full sm:w-44 font-bold text-base sm:text-xs uppercase"
            >
              <option value="all">All Statuses</option>
              <option value="pending">Pending Review</option>
              <option value="in_progress">Working On It</option>
              <option value="resolved">Resolved</option>
              <option value="rejected">Rejected</option>
            </select>
          </div>

          <div className="relative min-w-0">
            {activeTab === 'issues' ? (
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="select w-full sm:w-48 font-bold text-base sm:text-xs uppercase"
              >
                <option value="issues">All Issues & Bugs</option>
                <option value="issue">General Issues / Bugs</option>
                <option value="template">Template Reports</option>
              </select>
            ) : activeTab === 'feedback' ? (
              <div className="px-[3vw] py-[2.8vw] sm:px-3.5 sm:py-2.5 bg-emerald-50 border-2 border-emerald-500 text-emerald-800 text-[clamp(11px,3.2vw,12px)] sm:text-xs font-bold uppercase rounded-[2px] flex items-center justify-center sm:justify-start gap-1.5 w-full sm:w-auto whitespace-nowrap">
                <ChatDots className="w-3.5 h-3.5 shrink-0" />
                <span>User Feedbacks</span>
              </div>
            ) : (
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="select w-full sm:w-48 font-bold text-base sm:text-xs uppercase"
              >
                <option value="all">All Types</option>
                <option value="issues">Issues & Bugs</option>
                <option value="feedback">User Feedback</option>
                <option value="template">Template Reports</option>
              </select>
            )}
          </div>
        </div>
        <DateFilterBar value={dateFilter} onChange={setDateFilter} />
      </div>

      {/* Reports Table */}
      {loading ? (
        <TableSkeleton rows={6} cols={7} />
      ) : reports.length === 0 ? (
        <div className="panel p-[8vw] sm:p-12 text-center">
          <Flag className="w-8 h-8 text-paper-400 mx-auto mb-2" />
          <p className="text-[clamp(13px,3.8vw,14px)] sm:text-sm text-ink-mute font-medium">
            {activeTab === 'issues'
              ? 'No issue or bug reports match your criteria.'
              : activeTab === 'feedback'
              ? 'No user feedbacks match your criteria.'
              : 'No reports match your criteria.'}
          </p>
        </div>
      ) : (
        <div className="panel overflow-hidden">
          <TableScroll className="anim">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Reporter User</th>
                  <th>{activeTab === 'feedback' ? 'Type' : 'Type & Target'}</th>
                  <th>{activeTab === 'feedback' ? 'Feedback & Details' : 'Reason & Details'}</th>
                  <th>Status</th>
                  <th>Admin Notes</th>
                  <th>Date</th>
                  <th className="text-right print:hidden">Actions</th>
                </tr>
              </thead>
              <tbody>
                {reports.map((report) => {
                  const u = report.userId;
                  const tObj = report.templateId;

                  return (
                    <tr key={report._id}>
                      {/* User details */}
                      <td>
                        <div className="flex items-center gap-3">
                          <div className="relative shrink-0">
                            {u?.profilePhoto ? (
                              <img
                                src={resolveMediaUrl(u.profilePhoto)}
                                alt={u?.name || 'User'}
                                className="w-[10vw] h-[10vw] max-w-10 max-h-10 min-w-9 min-h-9 sm:w-10 sm:h-10 rounded-full object-cover border border-paper-300 shadow-sm shrink-0 bg-ink cursor-pointer hover:ring-2 hover:ring-flame-500 hover:scale-105 transition-all"
                                title="Click to view full photo"
                                onClick={() =>
                                  setSelectedPhotoUser({
                                    name: u?.name || 'User',
                                    photo: resolveMediaUrl(u.profilePhoto),
                                    phone: u?.phoneNumber,
                                  })
                                }
                                onError={(e) => {
                                  e.currentTarget.style.display = 'none';
                                  if (e.currentTarget.nextElementSibling) {
                                    e.currentTarget.nextElementSibling.style.display = 'flex';
                                  }
                                }}
                              />
                            ) : null}
                            <div
                              style={{ display: u?.profilePhoto ? 'none' : 'flex' }}
                              className="w-[10vw] h-[10vw] max-w-10 max-h-10 min-w-9 min-h-9 sm:w-10 sm:h-10 rounded-full bg-ink text-flame-400 border border-ink flex items-center justify-center font-display font-bold shrink-0 shadow-sm"
                            >
                              {(u?.name || 'U').substring(0, 1).toUpperCase()}
                            </div>
                          </div>
                          <div className="min-w-0">
                            <p className="font-semibold text-ink leading-snug truncate max-w-[40vw] sm:max-w-none">{u?.name || 'Unknown User'}</p>
                            <p className="font-mono text-xs text-ink-mute whitespace-nowrap">{u?.phoneNumber || 'No phone'}</p>
                            {u?.isDeleted && (
                              <span className="badge-red text-[9px] mt-0.5">Account Deleted</span>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Type & Target */}
                      <td>
                        {report.type === 'template' ? (
                          <button
                            type="button"
                            onClick={() => {
                              if (tObj) {
                                setSelectedTemplateForModal(tObj);
                                setTemplateModalOpen(true);
                              }
                            }}
                            disabled={!tObj}
                            title={tObj ? 'Click to open template preview modal' : 'Template no longer exists'}
                            className={`flex items-center gap-2.5 text-left p-1.5 rounded-[3px] border transition-all ${
                              tObj
                                ? 'cursor-pointer hover:bg-paper-100/80 hover:border-flame-400 group shadow-sm active:translate-y-[1px]'
                                : 'border-transparent opacity-60'
                            }`}
                          >
                            {tObj?.thumbnail || tObj?.previewAsset ? (
                              <img
                                src={tObj.thumbnail || tObj.previewAsset}
                                alt={tObj.name}
                                className="w-[9vw] max-w-9 min-w-8 aspect-[9/11] object-cover border border-ink rounded-[2px] shrink-0 group-hover:scale-105 transition-transform"
                              />
                            ) : (
                              <div className="w-[9vw] max-w-9 min-w-8 aspect-[9/11] bg-paper-100 border border-ink flex items-center justify-center shrink-0">
                                <ImageIcon className="w-4 h-4 text-ink-mute" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <span className="badge-amber text-[9px] mb-0.5 inline-flex items-center gap-1">
                                <Sparkle className="w-2.5 h-2.5 text-flame-600" /> Template
                              </span>
                              <p className="text-xs font-bold text-ink max-w-[34vw] sm:max-w-[140px] truncate group-hover:text-flame-600 transition-colors">
                                {tObj?.name || 'Deleted Template'}
                              </p>
                              {tObj && (
                                <p className="text-[10px] font-mono text-ink-mute flex items-center gap-0.5 mt-0.5">
                                  <span>View details</span>
                                  <ArrowSquareOut className="w-2.5 h-2.5" />
                                </p>
                              )}
                            </div>
                          </button>
                        ) : report.type === 'feedback' ? (
                          <span className="badge bg-emerald-100 text-emerald-800 border border-emerald-400 flex items-center gap-1 w-max font-bold">
                            <ChatDots className="w-3.5 h-3.5 text-emerald-600" /> User Feedback
                          </span>
                        ) : (
                          <span className="badge-muted flex items-center gap-1 w-max">
                            <ChatText className="w-3.5 h-3.5 text-sky-600" /> General Issue
                          </span>
                        )}
                      </td>

                      {/* Reason & Description */}
                      <td className="max-w-[52vw] sm:max-w-[280px] whitespace-normal">
                        <p className="font-bold text-ink text-xs">{report.reason}</p>
                        {report.description && (
                          <p className="text-xs text-ink-mute mt-0.5 line-clamp-2">{report.description}</p>
                        )}
                      </td>

                      {/* Status */}
                      <td>
                        <ReportStatusBadge status={report.status} />
                      </td>

                      {/* Admin Notes */}
                      <td className="max-w-[44vw] sm:max-w-[220px] whitespace-normal">
                        {report.adminResponse ? (
                          <div className="bg-paper-100 border border-ink/20 p-2 rounded-[2px]">
                            <p className="text-xs text-ink font-medium line-clamp-2">"{report.adminResponse}"</p>
                          </div>
                        ) : (
                          <span className="text-xs text-ink-mute italic">No notes</span>
                        )}
                      </td>

                      {/* Date */}
                      <td className="font-mono text-xs text-ink-mute">
                        {new Date(report.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                      </td>

                      {/* Actions */}
                      <td className="text-right print:hidden">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            onClick={() => handleOpenReplyModal(report)}
                            className="btn-primary text-xs py-1.5 px-3 max-lg:py-[2.6vw] max-lg:px-[3.5vw] max-lg:text-[clamp(11px,3vw,12px)] flex items-center gap-1.5 whitespace-nowrap"
                          >
                            <NotePencil className="w-3.5 h-3.5 shrink-0" weight="bold" />
                            Review & Notes
                          </button>
                          <button
                            onClick={() => handleOpenDeleteModal(report)}
                            className="btn-ghost text-red-600 hover:bg-red-50 p-[2.6vw] sm:p-1.5 shrink-0"
                            title="Delete Report"
                            aria-label="Delete Report"
                          >
                            <Trash className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TableScroll>

          {/* Pagination */}
          {pagination.pages > 1 && (
            <div className="p-[3vw] sm:p-3 border-t-2 border-ink bg-paper-50 flex flex-wrap items-center justify-between gap-2 font-mono text-[clamp(10px,3vw,12px)] sm:text-xs text-ink-mute print:hidden">
              <span>Page {pagination.page} of {pagination.pages} ({pagination.total} total)</span>
              <div className="flex items-center gap-2">
                <button
                  disabled={pagination.page <= 1}
                  onClick={() => fetchReports(pagination.page - 1)}
                  className="btn-secondary text-xs py-1 px-3 max-lg:py-[2.4vw] max-lg:px-[4vw]"
                >
                  Previous
                </button>
                <button
                  disabled={pagination.page >= pagination.pages}
                  onClick={() => fetchReports(pagination.page + 1)}
                  className="btn-secondary text-xs py-1 px-3 max-lg:py-[2.4vw] max-lg:px-[4vw]"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}
      </div>

      {/* Reply & Status Modal */}
      <ReplyModal
        isOpen={replyModalOpen}
        report={selectedReport}
        replyStatus={replyStatus}
        setReplyStatus={setReplyStatus}
        replyMessage={replyMessage}
        setReplyMessage={setReplyMessage}
        saving={saving}
        onClose={() => setReplyModalOpen(false)}
        onSave={handleSaveReply}
        onOpenTemplate={(tmpl) => {
          setSelectedTemplateForModal(tmpl);
          setTemplateModalOpen(true);
        }}
        onOpenUserPhoto={(photoData) => setSelectedPhotoUser(photoData)}
      />

      {/* Delete Confirmation Modal */}
      <ConfirmModal
        isOpen={deleteModalOpen}
        title="Delete Report?"
        message="Are you sure you want to delete this user report record? This action cannot be undone."
        confirmText="Delete"
        cancelText="Cancel"
        danger={true}
        loading={deleting}
        onClose={() => {
          setDeleteModalOpen(false);
          setReportToDelete(null);
        }}
        onConfirm={handleConfirmDeleteReport}
      />

      {/* Template Details & Preview Popup Modal */}
      <TemplatePreviewModal
        isOpen={templateModalOpen}
        template={selectedTemplateForModal}
        onClose={() => {
          setTemplateModalOpen(false);
          setSelectedTemplateForModal(null);
        }}
      />

      {/* Profile Photo Preview Modal */}
      <UserProfilePhotoModal
        selectedPhotoUser={selectedPhotoUser}
        onClose={() => setSelectedPhotoUser(null)}
      />
    </div>
  );
}
