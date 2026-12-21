import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import API from '../services/api';
import { DashboardSkeleton } from '../components/Skeleton';
import DateFilterBar from '../components/DateFilterBar';
import PrintHeader from '../components/PrintHeader';
import { printFilteredPage } from '../utils/print';
import { DEFAULT_DATE_FILTER, getDateFilterParams, formatDateFilterSummary } from '../utils/dateFilter';
import {
  UsersThree,
  Sparkle,
  CreditCard,
  CurrencyInr,
  Flame,
  CrownSimple,
  CaretUp,
  Square,
  Confetti,
  Megaphone,
  ChartLineUp,
  DownloadSimple,
  Eye,
  ShareNetwork,
  Image,
  FilmStrip,
  ChatDots,
  ArrowSquareOut,
  Printer,
} from '@phosphor-icons/react';

export default function Dashboard() {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [dateFilter, setDateFilter] = useState({ ...DEFAULT_DATE_FILTER });

  useEffect(() => {
    let active = true;
    const fetchDashboard = async () => {
      setLoading(true);
      setFetchError(null);
      try {
        const params = getDateFilterParams(dateFilter);
        const res = await API.get('/analytics/dashboard', { params });
        if (active) setStats(res.data.data);
      } catch (err) {
        console.error('Error fetching dashboard stats:', err);
        if (active) {
          setFetchError(err?.response?.data?.message || err?.message || 'Unable to connect to backend API.');
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    fetchDashboard();
    return () => {
      active = false;
    };
  }, [dateFilter, reloadKey]);

  const metrics = stats?.metrics || {};
  const eventCounts = metrics.eventCounts || {};

  const cards = [
    {
      label: 'Registered Users',
      value: metrics.totalUsers || 0,
      caption: `${metrics.vipUsers || 0} VIP Members · ${metrics.freeUsers || 0} Free`,
      icon: UsersThree,
      accent: 'text-flame-400',
    },
    {
      label: 'Templates Live',
      value: metrics.totalTemplates || 0,
      caption: `${metrics.premiumTemplates || 0} Premium · ${metrics.freeTemplates || 0} Free`,
      icon: Sparkle,
      accent: 'text-flame-400',
    },
    {
      label: 'Purchases Completed',
      value: metrics.totalPurchases || 0,
      caption: `${metrics.conversionRate || 0}% user conversion`,
      icon: CreditCard,
      accent: 'text-flame-400',
    },
    {
      label: 'Total Platform Revenue',
      value: `₹${(metrics.totalRevenue || 0).toLocaleString('en-IN')}`,
      caption: 'Direct template unlocks',
      icon: CurrencyInr,
      accent: 'text-flame-400',
    },
  ];

  const subCards = [
    { label: 'Categories', value: metrics.totalCategories || 0, icon: Square, color: 'text-flame-600', href: '/categories' },
    { label: 'Footers & Frames', value: (metrics.totalEffects || 0) + (metrics.totalFrames || 0) || 4, icon: FilmStrip, color: 'text-flame-600', href: '/templates' },
    {
      label: 'Issues & Feedbacks',
      value: metrics.totalReports || 0,
      badge: metrics.pendingReports ? `${metrics.pendingReports} pending` : null,
      icon: ChatDots,
      color: 'text-amber-600',
      href: '/user-reports',
    },
    { label: 'Active Campaigns', value: metrics.totalCampaigns || 0, icon: Megaphone, color: 'text-flame-600', href: '/campaigns' },
  ];

  const telemetry = [
    { label: 'Template Views', value: eventCounts.template_view || 0, icon: Eye, color: 'text-sky-700' },
    { label: 'HD Downloads', value: eventCounts.template_download || 0, icon: DownloadSimple, color: 'text-emerald-700' },
    { label: 'Photo Uploads', value: eventCounts.photo_upload || 0, icon: Image, color: 'text-amber-700' },
    { label: 'Shares', value: eventCounts.template_share || 0, icon: ShareNetwork, color: 'text-violet-700' },
  ];

  return (
    <div className="space-y-[4vw] sm:space-y-6">
      {/* Filter & Print Toolbar — hidden when printing */}
      <div className="panel p-[3.5vw] sm:p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-[3vw] sm:gap-3 print:hidden">
        <DateFilterBar value={dateFilter} onChange={setDateFilter} compact className="flex-1" />
        <button
          type="button"
          onClick={() => printFilteredPage('landscape')}
          className="btn-secondary shrink-0 w-full sm:w-auto py-2"
        >
          <Printer className="w-4 h-4" weight="bold" /> Print Overview
        </button>
      </div>

      <div id="page-print-area" className="space-y-[4vw] sm:space-y-6">
        <PrintHeader
          title="Platform Analytics Pulse"
          subtitle="Overview of users, templates, purchases, reports & telemetry"
          filters={[{ label: 'Date', value: formatDateFilterSummary(dateFilter) }]}
        />

        {loading ? (
          <DashboardSkeleton />
        ) : fetchError ? (
          <div className="panel p-[8vw] sm:p-10 text-center space-y-3 border-red-600">
            <h3 className="display text-lg text-red-700">Failed to load dashboard data</h3>
            <p className="text-xs text-ink-mute max-w-md mx-auto">{fetchError}</p>
            <button
              type="button"
              onClick={() => setReloadKey((k) => k + 1)}
              className="btn-primary text-xs px-5 py-2"
            >
              Retry
            </button>
          </div>
        ) : (
          <>
        {/* Hero Banner — solid ink workbench slab */}
        <div className="relative overflow-hidden bg-ink border-2 border-ink shadow-hard-flame print:hidden">
        {/* Flame corner block */}
        <div className="absolute -right-10 -top-10 w-24 h-24 sm:w-36 sm:h-36 bg-flame-500 pointer-events-none" />
        <div className="relative p-[4vw] sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-[3vw] sm:gap-4">
          <div className="min-w-0">
            <p className="label !text-flame-300 mb-0.5 sm:mb-1.5 text-[9px] sm:text-[10px]">Control Room · Live</p>
            <h2 className="display text-[clamp(16px,5vw,20px)] sm:text-2xl text-paper-50 tracking-tight flex items-center gap-2">
              Platform Analytics Pulse
            </h2>
            <p className="text-[clamp(11px,3.4vw,13px)] sm:text-sm text-paper-100/70 mt-0.5 sm:mt-1">Users, purchases, templates & event telemetry — all in one glance.</p>
          </div>
          <span className="inline-flex items-center gap-1.5 sm:gap-2 bg-flame-500 text-white border-2 border-ink px-2.5 py-1 sm:px-3.5 sm:py-2 font-mono text-[clamp(8px,2.5vw,10px)] sm:text-[10px] font-bold uppercase tracking-[0.16em] leading-snug shadow-hard-sm w-max max-w-full">
            <span className="w-2 h-2 sm:w-2.5 sm:h-2.5 bg-white animate-pulse-dot" />
            Operational · All systems live
          </span>
        </div>
      </div>

      {/* Main Metric Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-2 xl:grid-cols-4 gap-[2.8vw] sm:gap-4 lg:gap-5">
        {cards.map((c) => (
          <div key={c.label} className="panel panel-hover p-[3vw] sm:p-5 flex items-start justify-between min-w-0">
            <div className="min-w-0 flex-1">
              <p className="label text-[clamp(8px,2.5vw,10px)] sm:text-[10px] truncate">{c.label}</p>
              <h3 className="display text-[clamp(15px,5vw,20px)] sm:text-2xl font-bold text-ink mt-0.5 sm:mt-1.5 truncate tabular-nums">{c.value}</h3>
              <p className="text-[clamp(8.5px,2.6vw,11px)] sm:text-xs text-ink-mute font-medium mt-0.5 sm:mt-1.5 flex items-center gap-0.5 sm:gap-1 truncate">
                <CaretUp className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-glow-600 shrink-0" weight="bold" />
                <span className="truncate">{c.caption}</span>
              </p>
            </div>
            <div className="hidden sm:flex icon-chip w-11 h-11 bg-ink shadow-hard-sm shrink-0">
              <c.icon className={`w-6 h-6 ${c.accent}`} weight="duotone" />
            </div>
          </div>
        ))}
      </div>

      {/* Entity Sub-metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-[2.8vw] sm:gap-3 lg:gap-4">
        {subCards.map((sc) => {
          const inner = (
            <div className="flex items-center gap-[2.2vw] sm:gap-3 min-w-0">
              <div className="w-[8vw] h-[8vw] max-w-9 max-h-9 min-w-7 min-h-7 sm:w-9 sm:h-9 bg-paper-100 border-2 border-ink flex items-center justify-center shrink-0">
                <sc.icon className={`w-4 h-4 sm:w-5 sm:h-5 ${sc.color}`} weight="duotone" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1 min-w-0">
                  <p className="text-[clamp(9px,2.8vw,11px)] sm:text-[11px] text-ink-mute font-medium leading-tight truncate">{sc.label}</p>
                  {sc.badge && (
                    <span className="badge-amber text-[8.5px] sm:text-[9px] px-1 py-0 font-bold shrink-0 whitespace-nowrap">{sc.badge}</span>
                  )}
                </div>
                <p className="text-[clamp(14px,4.4vw,18px)] sm:text-lg font-bold text-ink tabular-nums truncate">{sc.value}</p>
              </div>
            </div>
          );

          return sc.href ? (
            <Link key={sc.label} to={sc.href} className="panel panel-hover p-[3vw] sm:p-4 block min-w-0">
              {inner}
            </Link>
          ) : (
            <div key={sc.label} className="panel panel-hover p-[3vw] sm:p-4 min-w-0">
              {inner}
            </div>
          );
        })}
      </div>

      {/* Event Telemetry Activity Bar */}
      <div className="panel p-[3.5vw] sm:p-5">
        <h3 className="display font-bold text-ink text-[clamp(11px,3.4vw,13px)] sm:text-sm flex items-center gap-2 mb-[3vw] sm:mb-4">
          <ChartLineUp className="w-4 h-4 sm:w-5 sm:h-5 text-glow-600 shrink-0" weight="duotone" /> Real-Time Event Telemetry
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-[2.5vw] sm:gap-3">
          {telemetry.map((t) => (
            <div key={t.label} className="bg-paper-100 border-2 border-ink/20 p-[2.6vw] sm:p-3 flex items-center gap-[2vw] sm:gap-3 min-w-0">
              <t.icon className={`w-4 h-4 sm:w-5 sm:h-5 shrink-0 ${t.color}`} weight="duotone" />
              <div className="min-w-0">
                <p className="text-[clamp(8px,2.5vw,10px)] sm:text-[10px] text-ink-mute uppercase font-semibold leading-tight truncate">{t.label}</p>
                <p className="text-[clamp(12px,3.8vw,15px)] sm:text-base font-bold text-ink tabular-nums truncate">{t.value}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-[4vw] lg:gap-5">
        {/* Top templates */}
        <div className="panel p-[4vw] sm:p-6 min-w-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-3.5 sm:mb-5 gap-1 sm:gap-2">
            <h3 className="display font-bold text-ink text-sm sm:text-base flex items-center gap-2">
              <Flame className="w-4 h-4 sm:w-5 sm:h-5 text-amber-500 shrink-0" weight="fill" /> Top Templates Overview
            </h3>
            <span className="label text-[9px] sm:text-[10px]">By usage & views</span>
          </div>

          <div className="space-y-[4.5vw] sm:space-y-4">
            {stats?.topTemplates?.map((t) => (
              <div key={t._id} className="flex items-center justify-between gap-[3vw] sm:gap-3 group min-w-0">
                <div className="flex items-center gap-[3vw] sm:gap-3 min-w-0">
                  <img
                    src={t.thumbnail || t.previewAsset || t.mainMedia || 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=400&q=80'}
                    alt={t.name}
                    onError={(e) => {
                      e.target.onerror = null;
                      e.target.src = 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=400&q=80';
                    }}
                    className="w-[11vw] h-[14vw] max-w-11 max-h-14 min-w-9 min-h-11 sm:w-11 sm:h-14 object-cover border-2 border-ink/20 group-hover:border-flame-500 transition-colors shrink-0"
                  />
                  <div className="min-w-0">
                    <h4 className="text-[clamp(12px,3.6vw,14px)] sm:text-sm font-semibold text-ink truncate">{t.name}</h4>
                    <div className="flex items-center gap-2 mt-1 min-w-0">
                      <span className={`badge ${t.accessType === 'free' ? 'badge-success' : 'badge-amber'} shrink-0`}>
                        {t.accessType === 'free' ? 'Free' : t.accessType === 'vip' ? 'VIP' : `₹${t.price}`}
                      </span>
                      {t.categoryId?.name && (
                        <span className="text-[10px] text-ink-mute truncate">{t.categoryId.icon} {t.categoryId.name}</span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-[clamp(12px,3.6vw,14px)] sm:text-sm font-bold text-ink tabular-nums whitespace-nowrap">{t.uses} <span className="text-[10px] font-medium text-ink-mute">uses</span></p>
                  <p className="text-[clamp(10px,3vw,11px)] sm:text-[11px] text-ink-mute tabular-nums whitespace-nowrap">{t.views} views</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Recent purchases */}
        <div className="panel p-[4vw] sm:p-6 min-w-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-3.5 sm:mb-5 gap-1 sm:gap-2">
            <h3 className="display font-bold text-ink text-sm sm:text-base flex items-center gap-2">
              <CrownSimple className="w-4 h-4 sm:w-5 sm:h-5 text-glow-600 shrink-0" weight="fill" /> Live Purchase Transactions
            </h3>
            <span className="label text-[9px] sm:text-[10px]">Entitlements</span>
          </div>

          {stats?.recentPurchases?.length === 0 ? (
            <div className="py-[10vw] sm:py-12 text-center">
              <CreditCard className="w-8 h-8 text-paper-400 mx-auto mb-2" />
              <p className="text-xs text-ink-mute">No purchases recorded yet.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {stats?.recentPurchases?.map((p) => (
                <div key={p._id} className="flex items-center justify-between gap-[3vw] sm:gap-3 py-2 border-b border-paper-100 last:border-0 min-w-0">
                  <div className="flex items-center gap-[3vw] sm:gap-3 min-w-0">
                    {p.templateId ? (
                      <img
                        src={p.templateId?.thumbnail || p.finalAssetUrl || p.templateId?.previewAsset || p.templateId?.mainMedia || 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=400&q=80'}
                        alt={p.templateId?.name || 'Template'}
                        onError={(e) => {
                          e.target.onerror = null;
                          e.target.src = 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=400&q=80';
                        }}
                        className="w-[11vw] h-[11vw] max-w-11 max-h-11 min-w-9 min-h-9 sm:w-11 sm:h-11 object-cover border-2 border-ink/20 shrink-0"
                      />
                    ) : (
                      <div className="w-[11vw] h-[11vw] max-w-11 max-h-11 min-w-9 min-h-9 sm:w-11 sm:h-11 bg-ink border-2 border-ink flex items-center justify-center text-amber-400 shrink-0">
                        <CrownSimple className="w-5 h-5" weight="fill" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <h4 className="text-[clamp(12px,3.6vw,14px)] sm:text-sm font-semibold text-ink truncate">
                        {p.userId?.name && p.userId.name !== 'Trial Name'
                          ? p.userId.name
                          : p.userId?.phoneNumber
                          ? p.userId.phoneNumber
                          : p.userId?.email
                          ? p.userId.email
                          : 'User'}
                      </h4>
                      <p className="text-[11px] text-ink-mute truncate">{p.templateId?.name || p.planName || 'VIP Subscription Pass'}</p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-sm font-bold text-glow-700 tabular-nums">₹{p.amount}</p>
                    <span className="badge-success text-[10px] px-1.5 py-0.5">Successful</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Recent Issues & Feedbacks Section */}
      <div className="panel p-[4vw] sm:p-6 min-w-0">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-[4vw] sm:mb-5 gap-[3vw] sm:gap-2">
          <div className="flex items-center gap-[2.8vw] sm:gap-2.5 min-w-0">
            <div className="w-[10vw] h-[10vw] max-w-9 max-h-9 min-w-8 min-h-8 sm:w-9 sm:h-9 rounded-[2px] bg-amber-100 border-2 border-ink flex items-center justify-center text-amber-700 shrink-0 shadow-hard-sm">
              <ChatDots className="w-5 h-5" weight="duotone" />
            </div>
            <div className="min-w-0">
              <h3 className="display font-bold text-ink text-[clamp(13px,4vw,15px)] sm:text-base flex flex-wrap items-center gap-2">
                Recent Issues & Feedbacks
                {metrics.pendingReports > 0 && (
                  <span className="badge-amber text-[9px] sm:text-[10px] py-0.5 px-2 whitespace-nowrap">
                    {metrics.pendingReports} Pending Review
                  </span>
                )}
              </h3>
              <p className="text-[clamp(10px,3vw,11px)] sm:text-[11px] text-ink-mute">Live user feedback tickets, bug reports & support requests</p>
            </div>
          </div>
          <Link
            to="/user-reports"
            className="btn-secondary text-[clamp(10px,3vw,12px)] sm:text-xs sm:py-1.5 px-3 w-fit max-w-full flex items-center gap-1.5"
          >
            <span className="truncate">Manage All Issues & Feedbacks ({metrics.totalReports || 0})</span>
            <ArrowSquareOut className="w-3.5 h-3.5 shrink-0" />
          </Link>
        </div>

        {stats?.recentReports?.length === 0 ? (
          <div className="py-10 text-center bg-paper-50 border-2 border-dashed border-paper-300 rounded-[2px]">
            <ChatDots className="w-8 h-8 text-paper-400 mx-auto mb-2" />
            <p className="text-xs text-ink-mute font-medium">No user issues or feedbacks submitted yet.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-[3vw] sm:gap-3">
            {stats?.recentReports?.map((rep) => {
              const u = rep.userId;
              const isFeedback = rep.type === 'feedback';
              const isTemplate = rep.type === 'template';

              return (
                <Link
                  key={rep._id}
                  to="/user-reports"
                  className="p-[4vw] sm:p-3.5 bg-white border-2 border-ink rounded-[2px] hover:border-flame-500 hover:shadow-hard-sm transition-all group flex flex-col justify-between min-w-0"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span
                        className={`text-[9px] font-bold px-1.5 py-0.5 rounded-[2px] uppercase tracking-wider border ${
                          isFeedback
                            ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                            : isTemplate
                            ? 'bg-amber-100 text-amber-800 border-amber-300'
                            : 'bg-rose-100 text-rose-800 border-rose-300'
                        }`}
                      >
                        {isFeedback ? 'User Feedback' : isTemplate ? 'Template Issue' : 'Bug Report'}
                      </span>
                      <span
                        className={`text-[9px] font-bold px-1.5 py-0.5 rounded-[2px] uppercase ${
                          rep.status === 'resolved'
                            ? 'bg-emerald-50 text-emerald-700'
                            : rep.status === 'in_progress'
                            ? 'bg-sky-50 text-sky-700'
                            : rep.status === 'rejected'
                            ? 'bg-red-50 text-red-700'
                            : 'bg-amber-100 text-amber-900 border border-amber-400'
                        }`}
                      >
                        {rep.status === 'resolved'
                          ? 'Resolved'
                          : rep.status === 'in_progress'
                          ? 'In Progress'
                          : rep.status === 'rejected'
                          ? 'Rejected'
                          : 'Pending'}
                      </span>
                    </div>

                    <p className="text-xs font-bold text-ink truncate group-hover:text-flame-600 transition-colors">
                      {rep.reason || 'User report'}
                    </p>

                    {rep.description ? (
                      <p className="text-[11px] text-ink-mute line-clamp-2 mt-1 leading-snug">
                        {rep.description}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex items-center justify-between text-[10px] text-ink-mute mt-3 pt-2 border-t border-paper-100">
                    <span className="font-semibold text-ink truncate max-w-[130px]">
                      {u?.name || u?.phoneNumber || 'User'}
                    </span>
                    <span className="font-mono">
                      {new Date(rep.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
          </>
        )}
      </div>
    </div>
  );
}
