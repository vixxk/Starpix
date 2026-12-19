import React, { useState, useEffect, useCallback } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Pricing from './Pricing';
import PageHead from '../components/PageHead';
import API from '../services/api';
import { useToast } from '../context/ToastContext';
import { TableSkeleton } from '../components/Skeleton';
import Pagination from '../components/Pagination';
import GrantVipModal from '../components/GrantVipModal';
import { BRAND } from '../config/brand';
import TableScroll from '../components/TableScroll';
import ModalPortal from '../components/ModalPortal';
import { resolveMediaUrl } from '../utils/media';
import DateFilterBar from '../components/DateFilterBar';
import PrintHeader from '../components/PrintHeader';
import { printFilteredPage } from '../utils/print';
import { DEFAULT_DATE_FILTER, getDateFilterParams, formatDateFilterSummary } from '../utils/dateFilter';
import {
  Crown,
  ShieldSlash,
  MagnifyingGlass,
  FunnelSimple,
  ArrowClockwise,
  CheckCircle,
  XCircle,
  CurrencyInr,
  ShoppingBag,
  Calendar,
  Phone,
  UserCircle,
  ShieldCheck,
  ArrowSquareOut,
  X,
  Sparkle,
  Tag,
  Printer,
} from '@phosphor-icons/react';

export default function SubscriptionsPage() {
  const { toast } = useToast();
  const [subscriptions, setSubscriptions] = useState([]);
  const [summary, setSummary] = useState({ totalSubscriptions: 0, activeSubscriptions: 0, totalSubRevenue: 0 });
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, totalItems: 0, limit: 10 });

  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState({ ...DEFAULT_DATE_FILTER });
  const [page, setPage] = useState(1);

  const [searchParams, setSearchParams] = useSearchParams();
  const currentTab = searchParams.get('tab') || 'subscribers';

  const [selectedUser, setSelectedUser] = useState(null);
  const [vipModalOpen, setVipModalOpen] = useState(false);
  const [selectedPhotoUser, setSelectedPhotoUser] = useState(null);

  const fetchSubscriptions = useCallback(async (p = 1) => {
    setLoading(true);
    try {
      const res = await API.get('/admin/subscriptions', {
        params: {
          page: p,
          limit: 10,
          status: statusFilter,
          search,
          ...getDateFilterParams(dateFilter),
        },
      });

      if (res.data && res.data.success) {
        setSubscriptions(res.data.data || []);
        if (res.data.summary) setSummary(res.data.summary);
        if (res.data.pagination) {
          setPagination({
            page: res.data.pagination.page || p,
            totalPages: res.data.pagination.pages || 1,
            totalItems: res.data.pagination.total || (res.data.data || []).length,
            limit: res.data.pagination.limit || 10,
          });
        }
      }
    } catch (err) {
      console.error('Error fetching subscriptions:', err);
      toast.error('Failed to load user subscriptions');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search, dateFilter, toast]);

  useEffect(() => {
    setPage(1);
  }, [search, statusFilter, dateFilter]);

  useEffect(() => {
    fetchSubscriptions(page);
  }, [page, fetchSubscriptions]);

  const handleOpenVipModal = (user) => {
    setSelectedUser(user);
    setVipModalOpen(true);
  };

  return (
    <div className="space-y-[4vw] sm:space-y-5">
      <div className="print:hidden space-y-[4vw] sm:space-y-5">
        {/* Page Header */}
        <PageHead
          icon={<Crown className="w-6 h-6 text-amber-500" weight="duotone" />}
          title={currentTab === 'plans' ? 'Subscription Plans & Paywall' : 'User Subscriptions'}
          subtitle={
            currentTab === 'plans'
              ? 'Configure mobile subscription packs, hero posters, and VIP benefits checklist'
              : `Showing page ${pagination.page} of ${pagination.totalPages} (${summary.totalSubscriptions} total subscribers)`
          }
          actions={
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-[2.5vw] sm:gap-2 w-full sm:w-auto">
              {currentTab === 'plans' ? (
                <button
                  type="button"
                  onClick={() => setSearchParams({ tab: 'subscribers' })}
                  className="btn-secondary w-full sm:w-auto flex items-center justify-center gap-1.5"
                >
                  <Crown className="w-4 h-4" weight="bold" />
                  View Subscribers List
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => printFilteredPage('landscape')}
                    disabled={loading || subscriptions.length === 0}
                    className="btn-secondary w-full sm:w-auto flex items-center justify-center gap-1.5"
                  >
                    <Printer className="w-4 h-4" weight="bold" />
                    Print
                  </button>
                  <button
                    type="button"
                    onClick={() => setSearchParams({ tab: 'plans' })}
                    className="btn-primary w-full sm:w-auto flex items-center justify-center gap-1.5"
                  >
                    <Tag className="w-4 h-4" weight="bold" />
                    Configure Plans & Paywall
                  </button>
                  <button
                    onClick={() => fetchSubscriptions(page)}
                    className="btn-secondary w-full sm:w-auto flex items-center justify-center gap-1.5"
                  >
                    <ArrowClockwise className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                    Refresh Data
                  </button>
                </>
              )}
            </div>
          }
        />

        {/* Top Level Section Tabs: Subscribers vs Plans & Paywall */}
        <div className="flex flex-col sm:flex-row border-b-2 border-ink bg-paper-100 p-[2vw] sm:p-1.5 gap-[2vw] sm:gap-2 rounded-[2px] min-w-0">
          <button
            type="button"
            onClick={() => setSearchParams({ tab: 'subscribers' })}
            className={`flex flex-1 min-w-0 justify-center items-center gap-2 px-[3vw] py-[2.8vw] sm:flex-none sm:px-4 sm:py-2 text-[clamp(10px,3vw,12px)] sm:text-xs font-bold uppercase tracking-wider transition-all rounded-[2px] whitespace-nowrap ${
              currentTab !== 'plans'
                ? 'bg-ink text-paper-50 shadow-hard'
                : 'text-ink-mute hover:text-ink hover:bg-paper-200/50'
            }`}
          >
            <Crown className="w-4 h-4 shrink-0" weight={currentTab !== 'plans' ? 'fill' : 'bold'} />
            <span className="truncate">All Subscribers ({summary.totalSubscriptions})</span>
          </button>
          <button
            type="button"
            onClick={() => setSearchParams({ tab: 'plans' })}
            className={`flex flex-1 min-w-0 justify-center items-center gap-2 px-[3vw] py-[2.8vw] sm:flex-none sm:px-4 sm:py-2 text-[clamp(10px,3vw,12px)] sm:text-xs font-bold uppercase tracking-wider transition-all rounded-[2px] whitespace-nowrap ${
              currentTab === 'plans'
                ? 'bg-ink text-paper-50 shadow-hard'
                : 'text-ink-mute hover:text-ink hover:bg-paper-200/50'
            }`}
          >
            <Tag className="w-4 h-4 shrink-0" weight={currentTab === 'plans' ? 'fill' : 'bold'} />
            <span className="truncate">Subscription Plans, Posters & Checklist</span>
          </button>
        </div>
      </div>

      {currentTab === 'plans' ? (
        <Pricing embedded={true} />
      ) : (
        <div id="page-print-area" className="space-y-[4vw] sm:space-y-5 min-w-0">
          <PrintHeader
            title="User Subscriptions"
            subtitle="Filtered VIP memberships & subscription activity"
            filters={[
              { label: 'Date', value: formatDateFilterSummary(dateFilter) },
              statusFilter !== 'all' ? { label: 'Status', value: statusFilter.toUpperCase() } : null,
              search ? { label: 'Search', value: search } : null,
            ]}
            count={subscriptions.length}
          />

      {/* Summary Cards */}
      <div className="grid grid-cols-3 sm:grid-cols-3 gap-[2.8vw] sm:gap-3.5">
        <div className="panel p-[3vw] sm:p-4 min-w-0">
          <div className="flex items-center justify-between gap-1 text-ink-mute min-w-0">
            <span className="label truncate">Total Subscribers</span>
            <Crown className="w-4 h-4 text-amber-500 shrink-0 hidden min-[480px]:block" weight="fill" />
          </div>
          <p className="display text-[clamp(15px,4.8vw,20px)] sm:text-3xl text-ink mt-1.5 sm:mt-2 truncate tabular-nums">{summary.totalSubscriptions}</p>
        </div>

        <div className="panel p-[3vw] sm:p-4 min-w-0">
          <div className="flex items-center justify-between gap-1 text-emerald-700 min-w-0">
            <span className="label text-emerald-800 truncate">Active VIP Members</span>
            <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0 hidden min-[480px]:block" weight="duotone" />
          </div>
          <p className="display text-[clamp(15px,4.8vw,20px)] sm:text-3xl text-emerald-600 mt-1.5 sm:mt-2 truncate tabular-nums">{summary.activeSubscriptions}</p>
        </div>

        <div className="panel p-[3vw] sm:p-4 min-w-0">
          <div className="flex items-center justify-between gap-1 text-glow-700 min-w-0">
            <span className="label text-glow-800 truncate">Subscription Earnings</span>
            <CurrencyInr className="w-4 h-4 text-glow-600 shrink-0 hidden min-[480px]:block" weight="bold" />
          </div>
          <p className="display text-[clamp(15px,4.8vw,20px)] sm:text-3xl text-glow-700 mt-1.5 sm:mt-2 truncate tabular-nums">
            ₹{(summary.totalSubRevenue || 0).toLocaleString('en-IN')}
          </p>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="panel p-[3vw] sm:p-4 print:hidden">
        <div className="flex flex-col sm:flex-row gap-[2.5vw] sm:gap-3">
          {/* Search */}
          <div className="flex-1 min-w-0 relative">
            <MagnifyingGlass className="w-4 h-4 text-ink-mute absolute left-3.5 top-3 max-lg:top-[4.2vw] pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search subscribed user by name or phone number..."
              className="input pl-10"
            />
          </div>

          {/* Status filter */}
          <div className="relative min-w-0">
            <FunnelSimple className="w-4 h-4 text-ink-mute absolute left-3.5 top-3 max-lg:top-[4.2vw] pointer-events-none" />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="select pl-10 w-full sm:w-48 font-bold text-base sm:text-xs uppercase"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active VIP</option>
              <option value="expired">Expired</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>
        </div>
        <DateFilterBar value={dateFilter} onChange={setDateFilter} />
      </div>

      {/* Subscriptions Table */}
      {loading ? (
        <TableSkeleton rows={6} cols={6} />
      ) : subscriptions.length === 0 ? (
        <div className="panel p-[8vw] sm:p-12 text-center">
          <Crown className="w-8 h-8 text-paper-400 mx-auto mb-2" />
          <p className="text-[clamp(13px,3.8vw,14px)] sm:text-sm text-ink-mute font-medium">No user subscriptions found matching your query.</p>
        </div>
      ) : (
        <div className="panel overflow-hidden">
          <TableScroll className="anim">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Subscribed User</th>
                  <th>VIP Status</th>
                  <th>Subscribed Date</th>
                  <th>Total Purchases / Spent</th>
                  <th>Latest Transaction</th>
                  <th className="text-right print:hidden">Actions</th>
                </tr>
              </thead>
              <tbody>
                {subscriptions.map((u) => {
                  const isActive = u.isPremium && u.subscriptionStatus === 'active';
                  const tx = u.latestTransaction;

                  return (
                    <tr key={u._id}>
                      {/* User Column */}
                      <td>
                        <div className="flex items-center gap-3">
                          <div className="relative group/avatar shrink-0">
                            {u.profilePhoto ? (
                              <img
                                src={resolveMediaUrl(u.profilePhoto)}
                                alt={u.name || 'User'}
                                onClick={() => setSelectedPhotoUser({
                                  name: u.name,
                                  phone: u.phoneNumber,
                                  photo: resolveMediaUrl(u.profilePhoto),
                                })}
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
                              className="w-[10vw] h-[10vw] max-w-10 max-h-10 min-w-9 min-h-9 sm:w-10 sm:h-10 rounded-full bg-ink text-amber-400 border border-ink flex items-center justify-center font-display font-bold shrink-0 shadow-sm"
                            >
                              {(u.name || 'U').substring(0, 1).toUpperCase()}
                            </div>
                          </div>
                          <div className="min-w-0">
                            <p className="font-semibold text-ink leading-snug truncate max-w-[40vw] sm:max-w-none">{u.name || BRAND.defaultUserName}</p>
                            <p className="font-mono text-xs text-ink-mute whitespace-nowrap">
                              {String(u.phoneNumber || '').startsWith('+') ? u.phoneNumber : `${u.countryCode || '+91'} ${u.phoneNumber}`}
                            </p>
                            {u.isDeleted && (
                              <span className="badge-red text-[9px] mt-0.5">Account Deleted</span>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Status Column */}
                      <td>
                        {isActive ? (
                          <div>
                            <span className="badge-amber flex items-center gap-1 w-max">
                              <Crown className="w-3.5 h-3.5" weight="fill" /> Active VIP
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
                        ) : u.subscriptionStatus === 'expired' ? (
                          <span className="badge-red flex items-center gap-1 w-max">
                            <XCircle className="w-3.5 h-3.5" /> Expired
                          </span>
                        ) : (
                          <span className="badge-muted flex items-center gap-1 w-max">
                            Cancelled / Inactive
                          </span>
                        )}
                      </td>

                      {/* Subscribed Date */}
                      <td className="font-mono text-xs text-ink-mute">
                        <div className="flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5 text-ink-mute" />
                          {u.subscribedAt ? new Date(u.subscribedAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'}
                        </div>
                      </td>

                      {/* Total Purchases / Spent */}
                      <td>
                        <div>
                          <p className="font-bold text-glow-700 tabular-nums text-sm">₹{u.totalSpent || 0}</p>
                          <p className="text-[11px] text-ink-mute font-mono flex items-center gap-1">
                            <ShoppingBag className="w-3 h-3" /> {u.totalPurchases || 0} order(s)
                          </p>
                        </div>
                      </td>

                      {/* Latest Transaction */}
                      <td>
                        {tx ? (
                          <div>
                            <p className="font-mono text-xs font-semibold text-ink">ID: {tx.transactionId || tx._id}</p>
                            <p className="text-[11px] text-ink-mute">
                              ₹{tx.amount} · {new Date(tx.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}
                            </p>
                          </div>
                        ) : (
                          <span className="text-xs text-ink-mute italic">Manual Grant</span>
                        )}
                      </td>

                      {/* Action */}
                      <td className="text-right print:hidden">
                        {isActive ? (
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
                            <Crown className="w-3.5 h-3.5" weight="fill" /> Grant VIP
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TableScroll>

          {/* Pagination */}
          <div className="print:hidden">
            <Pagination
              page={pagination.page}
              totalPages={pagination.totalPages}
              totalItems={pagination.totalItems}
              limit={pagination.limit}
              onPageChange={(newPage) => setPage(newPage)}
            />
          </div>
        </div>
      )}
        </div>
      )}

      {/* Grant / Revoke VIP Modal */}
      <GrantVipModal
        isOpen={vipModalOpen}
        user={selectedUser}
        onClose={() => {
          setVipModalOpen(false);
          setSelectedUser(null);
        }}
        onSuccess={() => {
          fetchSubscriptions(page);
        }}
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
                  <div className="w-[8vw] h-[8vw] max-w-7 max-h-7 min-w-7 min-h-7 sm:w-7 sm:h-7 rounded-full bg-ink text-amber-400 border border-ink flex items-center justify-center font-display font-bold text-xs shrink-0">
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
