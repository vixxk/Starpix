import React, { useEffect, useState } from 'react';
import API from '../services/api';
import PageHead from '../components/PageHead';
import ConfirmModal from '../components/ConfirmModal';
import GrantVipModal from '../components/GrantVipModal';
import UserDetailModal from '../components/UserDetailModal';
import CreateUserModal from '../components/CreateUserModal';
import ModalPortal from '../components/ModalPortal';
import { useToast } from '../context/ToastContext';
import { TableSkeleton } from '../components/Skeleton';
import { BRAND } from '../config/brand';
import Pagination from '../components/Pagination';
import TableScroll from '../components/TableScroll';
import DateFilterBar from '../components/DateFilterBar';
import PrintHeader from '../components/PrintHeader';
import { printFilteredPage } from '../utils/print';
import { DEFAULT_DATE_FILTER, getDateFilterParams, formatDateFilterSummary } from '../utils/dateFilter';
import {
  UsersThree,
  CrownSimple,
  Phone,
  UserCircle,
  MagnifyingGlass,
  FunnelSimple,
  XCircle,
  ShoppingBag,
  Calendar,
  Trash,
  Info,
  Clock,
  ArrowSquareOut,
  X,
  ShieldSlash,
  Coins,
  Eye,
  ArrowCounterClockwise,
  Printer,
  UserPlus,
  Key,
} from '@phosphor-icons/react';
import { resolveMediaUrl } from '../utils/media';

export default function UsersPage() {
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState('directory'); // 'directory' | 'deletions'

  // Photo Lightbox Preview State
  const [selectedPhotoUser, setSelectedPhotoUser] = useState(null);

  // Full User Detail Modal State
  const [detailUser, setDetailUser] = useState(null);
  const [createModalOpen, setCreateModalOpen] = useState(false);

  // User Directory State
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterVip, setFilterVip] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all'); // 'all', 'active', 'deleted'
  const [dateFilter, setDateFilter] = useState({ ...DEFAULT_DATE_FILTER });
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, totalItems: 0, limit: 10 });

  // Deletion Logs State
  const [deletionLogs, setDeletionLogs] = useState([]);
  const [delLoading, setDelLoading] = useState(false);
  const [delSearch, setDelSearch] = useState('');
  const [delDateFilter, setDelDateFilter] = useState({ ...DEFAULT_DATE_FILTER });
  const [delPage, setDelPage] = useState(1);
  const [delPagination, setDelPagination] = useState({ page: 1, totalPages: 1, totalItems: 0, limit: 10 });

  const [userToRestore, setUserToRestore] = useState(null);
  const [restoreModalOpen, setRestoreModalOpen] = useState(false);
  const [restoring, setRestoring] = useState(false);

  const [userToDelete, setUserToDelete] = useState(null);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteReason, setDeleteReason] = useState('');
  const [deleting, setDeleting] = useState(false);

  const [fetchError, setFetchError] = useState(null);
  const [delFetchError, setDelFetchError] = useState(null);

  const [userToToggleVip, setUserToToggleVip] = useState(null);
  const [vipModalOpen, setVipModalOpen] = useState(false);
  const [togglingVip, setTogglingVip] = useState(false);

  const fetchUsers = async () => {
    setLoading(true);
    setFetchError(null);
    try {
      const params = { page, limit: 10, ...getDateFilterParams(dateFilter) };
      if (search) params.search = search;
      if (filterVip === 'vip') params.isPremium = 'true';
      if (filterVip === 'free') params.isPremium = 'false';
      if (filterStatus !== 'all') params.status = filterStatus;

      const res = await API.get('/admin/users', { params });
      if (res.data.success) {
        setUsers(res.data.data || []);
        if (res.data.pagination) {
          setPagination({
            page: res.data.pagination.page || page,
            totalPages: res.data.pagination.pages || 1,
            totalItems: res.data.pagination.total || (res.data.data || []).length,
            limit: res.data.pagination.limit || 10,
          });
        }
      }
    } catch (err) {
      console.error('Error fetching users:', err);
      setFetchError(err?.response?.data?.message || err?.message || 'Unable to load users from server.');
    } finally {
      setLoading(false);
    }
  };

  const fetchDeletionLogs = async () => {
    setDelLoading(true);
    setDelFetchError(null);
    try {
      const params = { page: delPage, limit: 10, ...getDateFilterParams(delDateFilter) };
      if (delSearch) params.search = delSearch;

      const res = await API.get('/admin/deletion-logs', { params });
      if (res.data.success) {
        setDeletionLogs(res.data.data || []);
        if (res.data.pagination) {
          setDelPagination({
            page: res.data.pagination.page || delPage,
            totalPages: res.data.pagination.pages || 1,
            totalItems: res.data.pagination.total || (res.data.data || []).length,
            limit: res.data.pagination.limit || 10,
          });
        }
      }
    } catch (err) {
      console.error('Error fetching deletion logs:', err);
      setDelFetchError(err?.response?.data?.message || err?.message || 'Unable to load deletion logs.');
    } finally {
      setDelLoading(false);
    }
  };

  useEffect(() => {
    setPage(1);
  }, [search, filterVip, filterStatus, dateFilter]);

  useEffect(() => {
    if (activeTab === 'directory') {
      fetchUsers();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, search, filterVip, filterStatus, dateFilter, activeTab]);

  useEffect(() => {
    setDelPage(1);
  }, [delSearch, delDateFilter]);

  useEffect(() => {
    if (activeTab === 'deletions') {
      fetchDeletionLogs();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [delPage, delSearch, delDateFilter, activeTab]);

  const handleOpenVipModal = (user) => {
    setUserToToggleVip(user);
    setVipModalOpen(true);
  };

  const handleConfirmToggleVip = async () => {
    if (!userToToggleVip) return;
    setTogglingVip(true);
    try {
      const res = await API.put(`/admin/users/${userToToggleVip._id}/toggle-vip`);
      if (res.data.success) {
        toast.success(res.data.message || 'VIP status updated');
        setVipModalOpen(false);
        setUserToToggleVip(null);
        fetchUsers();
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update VIP status');
    } finally {
      setTogglingVip(false);
    }
  };

  const handleOpenRestoreModal = (user) => {
    setUserToRestore(user);
    setRestoreModalOpen(true);
  };

  const handleOpenDeleteModal = (user) => {
    setUserToDelete(user);
    setDeleteReason('');
    setDeleteModalOpen(true);
  };

  const handleConfirmDeleteUser = async () => {
    if (!userToDelete) return;
    setDeleting(true);
    try {
      const res = await API.delete(`/admin/users/${userToDelete._id}`, {
        data: { reason: deleteReason.trim() || 'Deleted by Admin' },
      });
      if (res.data?.success) {
        toast.success(res.data.message || 'User deleted permanently');
        setDeleteModalOpen(false);
        if (detailUser?._id === userToDelete._id) {
          setDetailUser(null);
        }
        setUserToDelete(null);
        setDeleteReason('');
        fetchUsers();
        if (activeTab === 'deletions') {
          fetchDeletionLogs();
        }
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to delete user');
    } finally {
      setDeleting(false);
    }
  };

  const handleConfirmRestoreUser = async () => {
    if (!userToRestore) return;
    setRestoring(true);
    try {
      const res = await API.put(`/admin/users/${userToRestore._id}/restore`);
      if (res.data.success) {
        toast.success('Account restored successfully');
        setRestoreModalOpen(false);
        setUserToRestore(null);
        fetchUsers();
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to restore user account');
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div className="space-y-[4vw] sm:space-y-5 min-w-0">
      <div className="print:hidden space-y-[4vw] sm:space-y-5">
        <PageHead
          icon={<UsersThree className="w-6 h-6" weight="duotone" />}
          title="User Management & Audit Trail"
          subtitle={
            activeTab === 'directory'
              ? `Showing page ${pagination.page} of ${pagination.totalPages} (${pagination.totalItems} registered mobile app users)`
              : `Showing page ${delPagination.page} of ${delPagination.totalPages} (${delPagination.totalItems} account deletion records logged)`
          }
          actions={
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-[2.5vw] sm:gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => printFilteredPage('landscape')}
                disabled={activeTab === 'directory' ? loading || users.length === 0 : delLoading || deletionLogs.length === 0}
                className="btn-secondary w-full sm:w-auto"
              >
                <Printer className="w-4 h-4" weight="bold" /> Print
              </button>
              {activeTab === 'directory' && (
                <button
                  type="button"
                  onClick={() => setCreateModalOpen(true)}
                  className="btn-primary w-full sm:w-auto"
                >
                  <UserPlus className="w-4 h-4" weight="bold" /> Create User
                </button>
              )}
            </div>
          }
        />

        {/* Sub Navigation Tabs */}
        <div className="flex border-b-2 border-ink gap-[2vw] sm:gap-2 max-lg:overflow-x-auto min-w-0">
          <button
            type="button"
            onClick={() => setActiveTab('directory')}
            className={`shrink-0 justify-center px-[3vw] py-[2.8vw] sm:flex-none sm:px-4 sm:py-2.5 font-bold uppercase text-[clamp(10px,3vw,12px)] sm:text-xs border-2 border-b-0 rounded-t-[2px] flex items-center gap-[1.8vw] sm:gap-2 transition-all whitespace-nowrap ${
              activeTab === 'directory'
                ? 'bg-ink text-paper-100 border-ink shadow-hard-sm'
                : 'bg-paper-100 text-ink-mute border-transparent hover:text-ink'
            }`}
          >
            <UsersThree className="w-4 h-4 shrink-0" />
            <span className="truncate">User Directory</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('deletions')}
            className={`shrink-0 justify-center px-[3vw] py-[2.8vw] sm:flex-none sm:px-4 sm:py-2.5 font-bold uppercase text-[clamp(10px,3vw,12px)] sm:text-xs border-2 border-b-0 rounded-t-[2px] flex items-center gap-[1.8vw] sm:gap-2 transition-all whitespace-nowrap ${
              activeTab === 'deletions'
                ? 'bg-flame-500 text-ink border-ink shadow-hard-sm'
                : 'bg-paper-100 text-ink-mute border-transparent hover:text-ink'
            }`}
          >
            <Trash className="w-4 h-4 shrink-0" />
            <span className="truncate">Account Deletion Logs</span>
          </button>
        </div>
      </div>

      <div id="page-print-area" className="space-y-[4vw] sm:space-y-5 min-w-0">
        <PrintHeader
          title={activeTab === 'directory' ? 'User Directory' : 'Account Deletion Logs'}
          subtitle={activeTab === 'directory' ? 'Filtered registered mobile app users' : 'Filtered account deletion audit records'}
          filters={
            activeTab === 'directory'
              ? [
                  { label: 'Date', value: formatDateFilterSummary(dateFilter) },
                  filterVip !== 'all' ? { label: 'VIP', value: filterVip.toUpperCase() } : null,
                  filterStatus !== 'all' ? { label: 'Status', value: filterStatus.toUpperCase() } : null,
                  search ? { label: 'Search', value: search } : null,
                ]
              : [
                  { label: 'Date', value: formatDateFilterSummary(delDateFilter) },
                  delSearch ? { label: 'Search', value: delSearch } : null,
                ]
          }
          count={activeTab === 'directory' ? users.length : deletionLogs.length}
        />

      {activeTab === 'directory' ? (
        <>
          {/* Directory Toolbar */}
          <div className="panel p-[3vw] sm:p-4 print:hidden">
            <div className="flex flex-col sm:flex-row gap-[2.5vw] sm:gap-3">
              <div className="flex-1 min-w-0 relative">
                <MagnifyingGlass className="w-4 h-4 text-ink-mute absolute left-3.5 top-3 max-lg:top-[4.2vw] pointer-events-none" />
                <input
                  type="text"
                  placeholder="Search by user name, phone number, or email..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="input pl-10"
                />
              </div>
              <div className="relative min-w-0">
                <FunnelSimple className="w-4 h-4 text-ink-mute absolute left-3.5 top-3 max-lg:top-[4.2vw] pointer-events-none" />
                <select
                  value={filterVip}
                  onChange={(e) => setFilterVip(e.target.value)}
                  className="select pl-10 w-full sm:w-44"
                >
                  <option value="all">All VIP Types</option>
                  <option value="vip">VIP Premium Only</option>
                  <option value="free">Free Users Only</option>
                </select>
              </div>
              <div className="relative min-w-0">
                <select
                  value={filterStatus}
                  onChange={(e) => setFilterStatus(e.target.value)}
                  className="select w-full font-bold uppercase text-base sm:text-xs sm:w-44"
                >
                  <option value="all">All Accounts</option>
                  <option value="active">Active Members</option>
                  <option value="deleted">Deleted Accounts</option>
                </select>
              </div>
            </div>
            <DateFilterBar value={dateFilter} onChange={setDateFilter} />
          </div>

          {loading ? (
            <TableSkeleton rows={6} cols={6} />
          ) : fetchError ? (
            <div className="panel p-[8vw] sm:p-10 text-center space-y-3 border-red-600">
              <p className="text-sm font-bold text-red-700">Failed to fetch users</p>
              <p className="text-xs text-ink-mute">{fetchError}</p>
              <button type="button" onClick={fetchUsers} className="btn-primary text-xs px-4 py-2">
                Retry
              </button>
            </div>
          ) : users.length === 0 ? (
            <div className="panel p-[8vw] sm:p-12 text-center">
              <UsersThree className="w-8 h-8 text-paper-400 mx-auto mb-2" />
              <p className="text-[clamp(13px,3.8vw,14px)] sm:text-sm text-ink-mute font-medium">No users match your criteria.</p>
            </div>
          ) : (
          <TableScroll className="anim">
            <table className="data-table">
                <thead>
                  <tr>
                    <th>User Profile</th>
                    <th>Phone Number</th>
                    <th>Membership / Account</th>
                    <th>Purchases</th>
                    <th>Total Spent</th>
                    <th>Joined Date</th>
                    <th className="text-right print:hidden">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => (
                    <tr
                      key={u.deletionLogId || u._id}
                      onClick={() => {
                        if (u.permanentlyDeleted) {
                          setDelSearch(u.phoneNumber || '');
                          setActiveTab('deletions');
                        } else {
                          setDetailUser(u);
                        }
                      }}
                      className={`cursor-pointer transition-colors ${
                        u.isDeleted ? 'bg-red-500/5 hover:bg-red-500/10' : 'hover:bg-paper-100'
                      }`}
                    >
                      <td>
                        <div className="flex items-center gap-3">
                          <div className="relative group/avatar shrink-0">
                            {u.profilePhoto ? (
                              <img
                                src={resolveMediaUrl(u.profilePhoto)}
                                alt={u.name || 'User'}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedPhotoUser({
                                    name: u.name,
                                    phone: u.phoneNumber,
                                    photo: resolveMediaUrl(u.profilePhoto),
                                  });
                                }}
                                title="Click to view full photo"
                                className="w-[10vw] h-[10vw] max-w-10 max-h-10 min-w-9 min-h-9 sm:w-10 sm:h-10 rounded-full object-cover border border-paper-300 shadow-sm shrink-0 bg-ink cursor-pointer hover:ring-2 hover:ring-flame-500 hover:scale-105 transition-all"
                                onError={(e) => {
                                  e.currentTarget.style.display = 'none';
                                  if (e.currentTarget.nextElementSibling) {
                                    e.currentTarget.nextElementSibling.style.display = 'flex';
                                  }
                                }}
                              />
                            ) : null}
                            <div
                              style={{ display: u.profilePhoto ? 'none' : 'flex' }}
                              className="w-[10vw] h-[10vw] max-w-10 max-h-10 min-w-9 min-h-9 sm:w-10 sm:h-10 rounded-full bg-ink text-flame-400 border border-ink flex items-center justify-center font-display font-bold shrink-0 shadow-sm"
                            >
                              {(u.name || 'S').substring(0, 1).toUpperCase()}
                            </div>
                          </div>
                          <div className="min-w-0">
                            <p className="font-semibold text-ink flex flex-wrap items-center gap-2 min-w-0">
                              <span className="truncate max-w-[44vw] sm:max-w-none">{u.name || BRAND.defaultMobileUserName}</span>
                              {u.isDeleted && (
                                <span className="text-[9px] font-mono font-bold text-rose-600 bg-rose-500/10 border border-rose-500/30 px-1.5 py-0.5 uppercase shrink-0 whitespace-nowrap">
                                  {u.permanentlyDeleted ? 'Deleted Permanently' : 'Account Deleted'}
                                </span>
                              )}
                            </p>
                            <div className="flex items-center gap-2 mt-0.5 min-w-0">
                              <p className="text-[11px] text-ink-mute flex items-center gap-1 font-mono truncate max-w-[42vw] sm:max-w-none">
                                <UserCircle className="w-3 h-3 shrink-0" /> <span className="truncate">{u._id}</span>
                              </p>
                              <span className="inline-flex items-center gap-0.5 text-[10px] font-mono font-bold text-sky-800 bg-sky-50 border border-sky-600/30 px-1.5 py-0.2">
                                <Coins className="w-2.5 h-2.5" weight="fill" /> {u.credits ?? 0}
                              </span>
                              {u.otpOverrideEnabled && !u.isDeleted && (
                                <span
                                  title="Permanent OTP override enabled — SMS OTPs are disabled for this account"
                                  className="inline-flex items-center gap-0.5 text-[9px] font-mono font-bold text-violet-900 bg-violet-100 border border-violet-700/40 px-1.5 py-0.2 uppercase shrink-0"
                                >
                                  <Key className="w-2.5 h-2.5" weight="bold" /> OTP Override
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="font-mono text-sm text-ink-soft">
                        <div className="flex items-center gap-1.5">
                          <Phone className="w-3.5 h-3.5 text-glow-600" weight="duotone" />
                          {String(u.phoneNumber || '').startsWith('+') ? u.phoneNumber : `${u.countryCode || '+91'} ${u.phoneNumber}`}
                        </div>
                      </td>
                      <td>
                        {u.isDeleted ? (
                          <div>
                            <span className="badge-red flex items-center gap-1 w-max">
                              <XCircle className="w-3.5 h-3.5" /> {u.permanentlyDeleted ? 'Permanently Deleted' : 'Account Deleted'}
                            </span>
                            {u.deletionReason && (
                              <p className="text-[10px] text-ink-soft font-medium mt-1 truncate max-w-[180px]" title={u.deletionReason}>
                                {u.deletionReason}
                              </p>
                            )}
                            {u.deletedAt && (
                              <p className="text-[10px] font-mono text-rose-600 mt-0.5">
                                {new Date(u.deletedAt).toLocaleDateString()}
                                {u.deletedVia ? ` · ${u.deletedVia === 'admin_panel' ? 'Admin' : u.deletedVia === 'web_otp' ? 'Web OTP' : u.deletedVia === 'web_app_token' ? 'Web' : 'App'}` : ''}
                              </p>
                            )}
                          </div>
                        ) : u.isPremium ? (
                          <div>
                            <span className="badge-amber flex items-center gap-1 w-max">
                              <CrownSimple className="w-3 h-3" weight="fill" /> VIP Premium
                            </span>
                            <p className="text-[10px] font-mono font-bold text-amber-700 mt-1">
                              {u.subscriptionPlan === '7days' ? '7 Days Pass' :
                               u.subscriptionPlan === '30days' ? '30 Days Pass' :
                               u.subscriptionPlan === '1year' ? '1 Year Pass' :
                               u.subscriptionPlan === 'lifetime' ? 'Lifetime VIP' :
                               u.subscriptionPlan || 'Active VIP'}
                            </p>
                            {u.subscriptionExpiresAt && (
                              <p className="text-[9px] font-mono text-ink-mute">
                                Exp: {new Date(u.subscriptionExpiresAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                              </p>
                            )}
                          </div>
                        ) : (
                          <span className="badge-muted flex items-center gap-1 w-max">Free Member</span>
                        )}
                      </td>
                      <td>
                        <span className="font-semibold text-ink flex items-center gap-1 tabular-nums">
                          <ShoppingBag className="w-3.5 h-3.5 text-ink-mute" /> {u.totalPurchases || 0}
                        </span>
                      </td>
                      <td className="font-bold text-glow-700 tabular-nums">
                        ₹{u.totalSpent || 0}
                      </td>
                      <td className="text-ink-mute text-xs font-mono">
                        <div className="flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5 text-ink-mute" />
                          <span>
                            {u.permanentlyDeleted && u.deletedAt
                              ? `${new Date(u.deletedAt).toLocaleDateString()} (Del)`
                              : new Date(u.createdAt).toLocaleDateString()}
                          </span>
                        </div>
                      </td>
                      <td className="print:hidden" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-end gap-2">
                          {u.permanentlyDeleted ? (
                            <button
                              type="button"
                              onClick={() => {
                                setDelSearch(u.phoneNumber || '');
                                setActiveTab('deletions');
                              }}
                              title="Open Account Deletion Logs for this user"
                              className="inline-flex items-center gap-1 border-2 border-ink bg-paper-50 hover:bg-ink hover:text-paper-50 text-ink px-2.5 py-1.5 max-lg:px-[3vw] max-lg:py-[2.4vw] text-[10px] max-lg:text-[clamp(10px,3vw,11px)] font-bold uppercase tracking-wider rounded-[2px] shadow-hard-sm transition-all whitespace-nowrap"
                            >
                              <Clock className="w-3.5 h-3.5" weight="bold" /> View Log
                            </button>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => setDetailUser(u)}
                                title="View full user details"
                                className="inline-flex items-center gap-1 border-2 border-ink bg-paper-50 hover:bg-ink hover:text-paper-50 text-ink px-2.5 py-1.5 max-lg:px-[3vw] max-lg:py-[2.4vw] text-[10px] max-lg:text-[clamp(10px,3vw,11px)] font-bold uppercase tracking-wider rounded-[2px] shadow-hard-sm transition-all whitespace-nowrap"
                              >
                                <Eye className="w-3.5 h-3.5" weight="bold" /> Details
                              </button>
                              {u.isDeleted ? (
                                <button
                                  type="button"
                                  onClick={() => handleOpenRestoreModal(u)}
                                  className="inline-flex items-center gap-1 border-2 border-emerald-700 bg-emerald-50 hover:bg-emerald-600 text-emerald-800 hover:text-white px-2.5 py-1.5 max-lg:px-[3vw] max-lg:py-[2.4vw] text-[10px] max-lg:text-[clamp(10px,3vw,11px)] font-bold uppercase tracking-wider rounded-[2px] shadow-hard-sm transition-all whitespace-nowrap"
                                >
                                  <ArrowCounterClockwise className="w-3.5 h-3.5" weight="bold" /> Restore
                                </button>
                              ) : u.isPremium ? (
                                <button
                                  type="button"
                                  onClick={() => handleOpenVipModal(u)}
                                  className="inline-flex items-center gap-1 border-2 border-red-700 bg-red-50 hover:bg-red-600 text-red-700 hover:text-white px-2.5 py-1.5 max-lg:px-[3vw] max-lg:py-[2.4vw] text-[10px] max-lg:text-[clamp(10px,3vw,11px)] font-bold uppercase tracking-wider rounded-[2px] shadow-hard-sm transition-all whitespace-nowrap"
                                >
                                  <ShieldSlash className="w-3.5 h-3.5" weight="bold" /> Revoke VIP
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleOpenVipModal(u)}
                                  className="inline-flex items-center gap-1 border-2 border-ink bg-amber-400 hover:bg-amber-300 text-ink px-2.5 py-1.5 max-lg:px-[3vw] max-lg:py-[2.4vw] text-[10px] max-lg:text-[clamp(10px,3vw,11px)] font-bold uppercase tracking-wider rounded-[2px] shadow-hard-sm transition-all whitespace-nowrap"
                                >
                                  <CrownSimple className="w-3.5 h-3.5" weight="fill" /> Grant VIP
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleOpenDeleteModal(u)}
                                title="Delete user permanently"
                                className="inline-flex items-center gap-1 border-2 border-red-800 bg-red-600 hover:bg-red-700 text-white px-2.5 py-1.5 max-lg:px-[3vw] max-lg:py-[2.4vw] text-[10px] max-lg:text-[clamp(10px,3vw,11px)] font-bold uppercase tracking-wider rounded-[2px] shadow-hard-sm transition-all whitespace-nowrap"
                              >
                                <Trash className="w-3.5 h-3.5" weight="bold" /> Delete
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableScroll>
          )}

          {/* Directory Pagination */}
          <div className="print:hidden">
            <Pagination
              page={pagination.page}
              totalPages={pagination.totalPages}
              totalItems={pagination.totalItems}
              limit={pagination.limit}
              onPageChange={(newPage) => setPage(newPage)}
            />
          </div>
        </>
      ) : (
        <>
          {/* Deletion Logs Toolbar */}
          <div className="panel p-[3vw] sm:p-4 print:hidden">
            <div className="flex flex-col sm:flex-row gap-[2.5vw] sm:gap-3">
              <div className="flex-1 min-w-0 relative">
                <MagnifyingGlass className="w-4 h-4 text-ink-mute absolute left-3.5 top-3 max-lg:top-[4.2vw] pointer-events-none" />
                <input
                  type="text"
                  placeholder="Search deletion logs by phone, user name, or reason..."
                  value={delSearch}
                  onChange={(e) => setDelSearch(e.target.value)}
                  className="input pl-10"
                />
              </div>
            </div>
            <DateFilterBar value={delDateFilter} onChange={setDelDateFilter} />
          </div>

          {delLoading ? (
            <TableSkeleton rows={6} cols={4} />
          ) : delFetchError ? (
            <div className="panel p-[8vw] sm:p-10 text-center space-y-3 border-red-600">
              <p className="text-sm font-bold text-red-700">Failed to fetch deletion logs</p>
              <p className="text-xs text-ink-mute">{delFetchError}</p>
              <button type="button" onClick={fetchDeletionLogs} className="btn-primary text-xs px-4 py-2">
                Retry
              </button>
            </div>
          ) : deletionLogs.length === 0 ? (
            <div className="panel p-[8vw] sm:p-12 text-center">
              <Trash className="w-8 h-8 text-paper-400 mx-auto mb-2" />
              <p className="text-[clamp(13px,3.8vw,14px)] sm:text-sm text-ink-mute font-medium">No account deletion logs recorded yet.</p>
            </div>
          ) : (
            <TableScroll className="anim">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>User & Phone</th>
                    <th>Reason for Deletion</th>
                    <th>Method / Channel</th>
                    <th>Date & Time</th>
                  </tr>
                </thead>
                <tbody>
                  {deletionLogs.map((log) => (
                    <tr key={log._id}>
                      <td>
                        <div className="flex items-center gap-2.5">
                          <div className="w-[8vw] h-[8vw] max-w-8 max-h-8 min-w-7 min-h-7 sm:w-8 sm:h-8 rounded-full bg-rose-500/10 text-rose-600 border border-rose-500/30 flex items-center justify-center font-bold text-xs shrink-0">
                            {(log.userName || 'U').charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <p className="font-bold text-ink text-xs truncate max-w-[38vw] sm:max-w-none">{log.userName || BRAND.defaultUserName}</p>
                            <p className="font-mono text-xs text-ink-soft flex items-center gap-1">
                              <Phone className="w-3 h-3 text-flame-600" />
                              {log.phoneNumber}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="max-w-[52vw] sm:max-w-[280px]">
                        <div className="bg-paper-100 p-2 border border-ink/20 rounded-[2px]">
                          <p className="font-bold text-ink text-xs flex items-start gap-1.5">
                            <Info className="w-3.5 h-3.5 text-flame-600 shrink-0 mt-0.5" />
                            <span>{log.reason}</span>
                          </p>
                        </div>
                      </td>
                      <td>
                        {log.deletedVia === 'admin_panel' ? (
                          <span className="badge-red flex items-center gap-1 w-max text-[10px]">
                            Admin Panel
                          </span>
                        ) : log.deletedVia === 'web_app_token' ? (
                          <span className="badge-amber flex items-center gap-1 w-max text-[10px]">
                            Web Portal (App Token)
                          </span>
                        ) : log.deletedVia === 'web_otp' ? (
                          <span className="badge-red flex items-center gap-1 w-max text-[10px]">
                            Web Portal (OTP Verified)
                          </span>
                        ) : (
                          <span className="badge-muted flex items-center gap-1 w-max text-[10px]">
                            Mobile App API
                          </span>
                        )}
                      </td>
                      <td className="font-mono text-xs text-ink-mute">
                        <div className="flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5 text-ink-mute" />
                          {new Date(log.createdAt).toLocaleString('en-IN', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableScroll>
          )}

          {/* Deletion Logs Pagination */}
          <div className="print:hidden">
            <Pagination
              page={delPagination.page}
              totalPages={delPagination.totalPages}
              totalItems={delPagination.totalItems}
              limit={delPagination.limit}
              onPageChange={(newDelPage) => setDelPage(newDelPage)}
            />
          </div>
        </>
      )}
      </div>

      {/* Delete User Permanently Confirmation Modal */}
      <ConfirmModal
        isOpen={deleteModalOpen}
        title="Delete User Permanently?"
        message={`This will permanently remove ${userToDelete?.name || userToDelete?.phoneNumber || 'this user'} along with their creations, credit history, reports, and active sessions. Purchase invoices are retained for audit. This action cannot be undone.`}
        confirmText="Delete User"
        cancelText="Cancel"
        danger={true}
        loading={deleting}
        onClose={() => {
          if (!deleting) {
            setDeleteModalOpen(false);
            setUserToDelete(null);
            setDeleteReason('');
          }
        }}
        onConfirm={handleConfirmDeleteUser}
      >
        <label className="field-label !text-[10px] mb-1">Reason (optional, saved in Deletion Logs)</label>
        <input
          type="text"
          value={deleteReason}
          onChange={(e) => setDeleteReason(e.target.value)}
          placeholder="e.g. Duplicate account, Policy violation, User request"
          className="input !py-2 text-xs"
        />
      </ConfirmModal>

      {/* Restore User Confirmation Modal */}
      <ConfirmModal
        isOpen={restoreModalOpen}
        title="Restore Account?"
        message={`Are you sure you want to restore the account for ${userToRestore?.name || userToRestore?.phoneNumber || 'this user'}?`}
        confirmText="Restore"
        cancelText="Cancel"
        danger={false}
        loading={restoring}
        onClose={() => {
          setRestoreModalOpen(false);
          setUserToRestore(null);
        }}
        onConfirm={handleConfirmRestoreUser}
      />

      {/* Grant / Revoke VIP Modal */}
      <GrantVipModal
        isOpen={vipModalOpen}
        user={userToToggleVip}
        onClose={() => {
          setVipModalOpen(false);
          setUserToToggleVip(null);
        }}
        onSuccess={() => {
          fetchUsers();
        }}
      />

      {/* Full User Detail Modal (view all details + edit AI credits & VIP plan) */}
      <UserDetailModal
        isOpen={detailUser !== null}
        userId={detailUser?._id}
        initialUser={detailUser}
        onClose={() => setDetailUser(null)}
        onUserUpdated={() => fetchUsers()}
        onOpenPhoto={(photoInfo) => setSelectedPhotoUser(photoInfo)}
        onDeleteUser={(u) => handleOpenDeleteModal(u)}
      />

      <CreateUserModal
        isOpen={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        onCreated={() => fetchUsers()}
      />

      {/* User Profile Photo Preview Lightbox Modal */}
      {selectedPhotoUser && (
        <ModalPortal>
          <div
            className="fixed inset-0 z-[110] flex items-center justify-center p-[3vw] bg-ink/80 backdrop-blur-sm animate-fade-in"
            onClick={() => setSelectedPhotoUser(null)}
          >
            <div
              className="bg-paper-50 border-2 border-ink shadow-hard-lg max-w-sm w-[94vw] sm:w-full overflow-hidden animate-scale-up max-h-[95dvh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-2 p-[3.5vw] sm:p-3.5 border-b-2 border-ink bg-paper-100">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-[8vw] h-[8vw] max-w-7 max-h-7 min-w-7 min-h-7 sm:w-7 sm:h-7 rounded-full bg-ink text-flame-400 border border-ink flex items-center justify-center font-display font-bold text-xs shrink-0">
                    {(selectedPhotoUser.name || 'U').substring(0, 1).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="font-bold text-ink text-xs truncate">
                      {selectedPhotoUser.name || 'User Profile Photo'}
                    </p>
                    {selectedPhotoUser.phone && (
                      <p className="font-mono text-[10px] text-ink-mute truncate">{selectedPhotoUser.phone}</p>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedPhotoUser(null)}
                  className="p-[2.4vw] sm:p-1 text-ink hover:bg-paper-200 border-2 border-transparent hover:border-ink transition-all shrink-0"
                  title="Close preview"
                  aria-label="Close preview"
                >
                  <X className="w-4 h-4" weight="bold" />
                </button>
              </div>

              <div className="p-[3vw] sm:p-3 bg-ink/5 flex items-center justify-center">
                <img
                  src={selectedPhotoUser.photo}
                  alt={selectedPhotoUser.name || 'User Profile Photo'}
                  className="max-h-[60dvh] max-w-full object-contain border-2 border-ink bg-ink shadow-hard-sm"
                />
              </div>

              <div className="p-[3vw] sm:p-2.5 bg-paper-100 border-t-2 border-ink flex flex-wrap items-center justify-between gap-2">
                <span className="label text-[9px]">Full Resolution Preview</span>
                <a
                  href={selectedPhotoUser.photo}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-secondary text-[10px] py-1 px-2.5 flex items-center gap-1"
                >
                  <ArrowSquareOut className="w-3.5 h-3.5" />
                  <span>Open Original</span>
                </a>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
}