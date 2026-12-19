import React, { useEffect, useState } from 'react';
import API from '../services/api';
import PageHead from '../components/PageHead';
import Skeleton from '../components/Skeleton';
import TableScroll from '../components/TableScroll';
import { printDocument } from '../utils/print';
import { toLocalIsoDate } from '../utils/dateFilter';
import { BRAND } from '../config/brand';
import {
  ChartPieSlice,
  CurrencyInr,
  Receipt,
  Printer,
  TrendUp,
  CrownSimple,
  CalendarBlank,
  WarningCircle,
} from '@phosphor-icons/react';

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const inr = (n) => '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 });

const iso = (d) => toLocalIsoDate(d);

const PRESETS = [
  { label: 'Today', get: () => { const t = iso(new Date()); return { mode: 'single', date: t, from: '', to: '' }; } },
  { label: 'This Month', get: () => { const n = new Date(); return { mode: 'range', date: '', from: iso(new Date(n.getFullYear(), n.getMonth(), 1)), to: iso(n) }; } },
  { label: 'Last 3 Months', get: () => { const n = new Date(); return { mode: 'range', date: '', from: iso(new Date(n.getFullYear(), n.getMonth() - 2, 1)), to: iso(n) }; } },
  { label: 'Last 6 Months', get: () => { const n = new Date(); return { mode: 'range', date: '', from: iso(new Date(n.getFullYear(), n.getMonth() - 5, 1)), to: iso(n) }; } },
  { label: 'This Year', get: () => { const n = new Date(); return { mode: 'range', date: '', from: iso(new Date(n.getFullYear(), 0, 1)), to: iso(n) }; } },
  { label: 'All Time', get: () => ({ mode: 'range', date: '', from: '', to: '' }) },
];

const monthLabel = (m) => `${MONTH_NAMES[m._id.month - 1]} ${m._id.year}`;

const rangeText = (mode, singleDate, from, to) => {
  if (mode === 'single' && singleDate) return singleDate;
  if (!from && !to) return 'All Time';
  if (from && to) return `${from} → ${to}`;
  return from ? `From ${from}` : `Until ${to}`;
};

export default function Reports() {
  const [dateMode, setDateMode] = useState('range'); // 'single' | 'range'
  const [singleDate, setSingleDate] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activePreset, setActivePreset] = useState('All Time');

  const fetchReport = async () => {
    setLoading(true);
    setError('');
    try {
      const params = {};
      if (dateMode === 'single' && singleDate) {
        params.date = singleDate;
        params.tzOffset = new Date().getTimezoneOffset();
      } else if (from || to) {
        if (from) params.from = from;
        if (to) params.to = to;
        params.tzOffset = new Date().getTimezoneOffset();
      }
      const res = await API.get('/admin/reports/revenue', { params });
      if (res.data.success) setData(res.data.data);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load revenue report');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReport();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateMode, singleDate, from, to]);

  const applyPreset = (preset) => {
    setActivePreset(preset.label);
    const next = preset.get();
    setDateMode(next.mode);
    setSingleDate(next.date);
    setFrom(next.from);
    setTo(next.to);
  };

  const summary = data?.summary || {};
  const monthly = data?.monthly || [];
  const byTemplate = (data?.byTemplate || []).filter((t) => t.template);
  const byVipPack = data?.byVipPack || [];
  const maxMonthRevenue = monthly.reduce((m, x) => Math.max(m, x.revenue), 0);
  const totalRevenue = summary.totalRevenue || 0;

  return (
    <div className="space-y-[4vw] sm:space-y-5 min-w-0">
      {/* Header & Filters — hidden when printing */}
      <div className="print:hidden space-y-[4vw] sm:space-y-5">
        <PageHead
          icon={<ChartPieSlice className="w-6 h-6" weight="duotone" />}
          title="Revenue Report"
          subtitle="Monthly totals & per-template performance"
          actions={
            <button
              onClick={() => printDocument()}
              disabled={loading || !data}
              className="btn-secondary w-full sm:w-auto"
            >
              <Printer className="w-4 h-4" weight="bold" /> Print Report
            </button>
          }
        />

        {/* Filters */}
        <div className="panel p-[3vw] sm:p-4">
          <div className="flex flex-col lg:flex-row lg:items-end gap-[3vw] sm:gap-4 min-w-0">
            {/* Presets */}
            <div className="flex-1 min-w-0">
              <p className="label mb-1.5 sm:mb-2 text-[9px] sm:text-[10px]">Quick Range</p>
              <div className="flex flex-wrap gap-[1.8vw] sm:gap-2">
                {PRESETS.map((p) => (
                  <button
                    key={p.label}
                    onClick={() => applyPreset(p)}
                    className={`border-2 px-[3vw] py-[2vw] sm:px-3 sm:py-1.5 text-[clamp(9.5px,2.9vw,11px)] sm:text-[11px] font-bold uppercase tracking-wider transition-all whitespace-nowrap ${
                      activePreset === p.label
                        ? 'bg-flame-500 border-ink text-ink shadow-hard-sm'
                        : 'bg-paper-50 border-ink/40 text-ink-mute hover:bg-paper-100 hover:text-ink'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Custom Date or Range */}
            <div className="space-y-[2.5vw] sm:space-y-2 min-w-0 w-full lg:w-auto">
              <div className="inline-flex max-w-full border-2 border-ink rounded-[2px] overflow-hidden bg-paper-50">
                <button
                  type="button"
                  onClick={() => {
                    setActivePreset('');
                    setDateMode('single');
                    setSingleDate((prev) => prev || from || to || iso(new Date()));
                  }}
                  className={`px-[3vw] py-[2vw] sm:px-2.5 sm:py-1 text-[clamp(9.5px,2.9vw,10px)] sm:text-[10px] font-bold uppercase tracking-wider cursor-pointer whitespace-nowrap ${
                    dateMode === 'single' ? 'bg-ink text-paper-50' : 'bg-white text-ink-mute hover:text-ink'
                  }`}
                >
                  Specific Date
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActivePreset('');
                    setDateMode('range');
                  }}
                  className={`border-l-2 border-ink px-[3vw] py-[2vw] sm:px-2.5 sm:py-1 text-[clamp(9.5px,2.9vw,10px)] sm:text-[10px] font-bold uppercase tracking-wider cursor-pointer whitespace-nowrap ${
                    dateMode === 'range' ? 'bg-ink text-paper-50' : 'bg-white text-ink-mute hover:text-ink'
                  }`}
                >
                  Date Range
                </button>
              </div>
              {dateMode === 'single' ? (
                <div>
                  <label className="label mb-1 sm:mb-1.5 block text-[9px] sm:text-[10px]">Custom Date</label>
                  <input
                    type="date"
                    value={singleDate}
                    onChange={(e) => { setActivePreset(''); setSingleDate(e.target.value); }}
                    className="input py-2 text-base sm:text-sm"
                  />
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-[2.5vw] sm:gap-3 [&>*]:min-w-0">
                  <div className="min-w-0">
                    <label className="label mb-1 sm:mb-1.5 block text-[9px] sm:text-[10px]">From</label>
                    <input
                      type="date"
                      value={from}
                      max={to || undefined}
                      onChange={(e) => { setActivePreset(''); setFrom(e.target.value); }}
                      className="input py-2 text-base sm:text-sm"
                    />
                  </div>
                  <div className="min-w-0">
                    <label className="label mb-1 sm:mb-1.5 block text-[9px] sm:text-[10px]">To</label>
                    <input
                      type="date"
                      value={to}
                      min={from || undefined}
                      onChange={(e) => { setActivePreset(''); setTo(e.target.value); }}
                      className="input py-2 text-base sm:text-sm"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {error && (
        <div className="panel p-[3.5vw] sm:p-4 flex flex-wrap items-center gap-2.5 bg-red-50 border-2 border-red-600 text-red-800 text-[clamp(11px,3.2vw,12px)] sm:text-xs font-semibold">
          <WarningCircle className="w-4 h-4 text-red-700 shrink-0" weight="duotone" /> {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-[4vw] sm:space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-2 xl:grid-cols-4 gap-[2.8vw] sm:gap-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="panel p-[3vw] sm:p-5 space-y-2 sm:space-y-3 min-w-0">
                <Skeleton className="h-3 w-24 max-w-full" />
                <Skeleton className="h-7 w-28 max-w-full" />
                <Skeleton className="h-3 w-32 max-w-full" />
              </div>
            ))}
          </div>
          <div className="panel p-[4vw] sm:p-6 space-y-3 min-w-0">
            <Skeleton className="h-5 w-44" />
            {[0, 1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-9 w-full" />
            ))}
          </div>
        </div>
      ) : (
        <div id="report-print-area" className="space-y-[4vw] sm:space-y-5 min-w-0">
          {/* Masthead */}
          <div className="bg-ink border-2 border-ink px-[4vw] py-[3.5vw] sm:px-6 sm:py-5 flex flex-wrap items-center justify-between gap-[3vw] print:shadow-none">
            <div className="flex items-center gap-[2.8vw] sm:gap-3 min-w-0">
              <div className="w-[10vw] h-[10vw] max-w-11 max-h-11 min-w-9 min-h-9 sm:w-11 sm:h-11 bg-flame-500 border-2 border-paper-100 flex items-center justify-center shrink-0">
                <ChartPieSlice className="w-4 h-4 sm:w-5 sm:h-5 text-ink" weight="fill" />
              </div>
              <div className="min-w-0">
                <h4 className="display text-[clamp(16px,5vw,19px)] sm:text-xl text-white leading-none tracking-wide">REVENUE REPORT</h4>
                <p className="font-mono text-[clamp(8px,2.5vw,9px)] sm:text-[9px] text-flame-400 font-bold tracking-[0.22em] uppercase mt-0.5 sm:mt-1">
                  {rangeText(dateMode, singleDate, from, to)}
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-2 bg-paper-50 text-ink border-2 border-ink px-3 py-2 font-mono text-[clamp(9px,2.8vw,10px)] sm:text-[10px] font-bold uppercase tracking-widest whitespace-nowrap">
              <CalendarBlank className="w-3.5 h-3.5 shrink-0" weight="bold" /> Generated {new Date().toLocaleDateString('en-IN')}
            </span>
          </div>

          {/* Summary */}
          <div className="grid grid-cols-2 sm:grid-cols-2 xl:grid-cols-4 gap-[2.8vw] sm:gap-4">
            <div className="panel px-[3vw] py-[2.5vw] sm:p-5 min-w-0 border-2 border-ink shadow-hard-flame">
              <p className="label text-[clamp(8px,2.4vw,10px)] sm:text-[10px] truncate">Total Revenue</p>
              <h3 className="display text-[clamp(15px,4.8vw,18px)] sm:text-2xl text-ink mt-0 sm:mt-1.5 tabular-nums truncate">{inr(summary.totalRevenue)}</h3>
              <p className="text-[9px] sm:text-[11px] text-ink-mute font-medium mt-0 sm:mt-1 flex items-center gap-1">
                <TrendUp className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-flame-600 shrink-0" weight="bold" /> {rangeText(from, to)}
              </p>
            </div>
            <div className="panel panel-hover px-[3vw] py-[2.5vw] sm:p-5 min-w-0 border-amber-500/20 bg-amber-500/5">
              <p className="label text-[clamp(8px,2.4vw,10px)] sm:text-[10px] truncate text-amber-600">VIP Subscriptions</p>
              <h3 className="display text-[clamp(15px,4.8vw,18px)] sm:text-2xl text-ink mt-0 sm:mt-1.5 tabular-nums truncate">{inr(summary.totalVipRevenue || 0)}</h3>
              <p className="text-[9px] sm:text-[11px] text-amber-700 font-medium mt-0 sm:mt-1">
                {summary.totalVipCount || 0} membership pack{summary.totalVipCount === 1 ? '' : 's'}
              </p>
            </div>
            <div className="panel panel-hover px-[3vw] py-[2.5vw] sm:p-5 min-w-0">
              <p className="label text-[clamp(8px,2.4vw,10px)] sm:text-[10px] truncate">Template Unlocks</p>
              <h3 className="display text-[clamp(15px,4.8vw,18px)] sm:text-2xl text-ink mt-0 sm:mt-1.5 tabular-nums truncate">{inr(summary.templateRevenue || 0)}</h3>
              <p className="text-[9px] sm:text-[11px] text-ink-mute font-medium mt-0 sm:mt-1">
                {summary.totalUnlocks || 0} direct unlock{summary.totalUnlocks === 1 ? '' : 's'}
              </p>
            </div>
            <div className="panel panel-hover px-[3vw] py-[2.5vw] sm:p-5 min-w-0">
              <p className="label text-[clamp(8px,2.4vw,10px)] sm:text-[10px] truncate">Top Template</p>
              <h3 className="display text-xs sm:text-xl text-ink mt-0.5 sm:mt-2 truncate" title={byTemplate[0]?.template?.name}>
                {byTemplate[0]?.template?.name || '—'}
              </h3>
              <p className="text-[9px] sm:text-[11px] text-ink-mute font-medium mt-0 sm:mt-1 truncate">
                {byTemplate[0] ? `${inr(byTemplate[0].revenue)} · ${byTemplate[0].count} unlocks` : 'no sales yet'}
              </p>
            </div>
          </div>

          {/* Monthly breakdown */}
          <div className="panel p-[4vw] sm:p-6 print:block min-w-0">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-[4vw] sm:mb-5 gap-1 sm:gap-2">
              <h3 className="display font-bold text-ink text-[clamp(13px,4vw,15px)] sm:text-base flex items-center gap-2">
                <Receipt className="w-4 h-4 sm:w-5 sm:h-5 text-flame-600 shrink-0" weight="duotone" /> Monthly Revenue
              </h3>
              <span className="label text-[9px] sm:text-[10px]">By calendar month</span>
            </div>

            {monthly.length === 0 ? (
              <div className="py-[8vw] sm:py-10 text-center">
                <Receipt className="w-8 h-8 text-paper-400 mx-auto mb-2" />
                <p className="text-[clamp(11px,3.2vw,12px)] sm:text-xs text-ink-mute font-medium">No revenue in this range.</p>
              </div>
            ) : (
              <div className="space-y-[3vw] sm:space-y-3">
                {monthly.map((m) => (
                  <div key={`${m._id.year}-${m._id.month}`} className="flex items-center gap-[3vw] sm:gap-3 min-w-0">
                    <span className="w-[16vw] max-w-20 min-w-14 sm:w-20 shrink-0 font-mono text-[clamp(10px,3vw,11px)] sm:text-[11px] font-bold text-ink uppercase truncate">
                      {monthLabel(m)}
                    </span>
                    <div className="flex-1 min-w-0 h-[9vw] max-h-8 min-h-7 sm:h-8 bg-paper-100 border-2 border-ink relative overflow-hidden">
                      <div
                        className="absolute inset-y-0 left-0 bg-flame-500 border-r-2 border-ink"
                        style={{ width: `${maxMonthRevenue > 0 ? Math.max((m.revenue / maxMonthRevenue) * 100, 4) : 0}%` }}
                      />
                      <span className="absolute inset-y-0 left-2 flex items-center text-[10px] font-bold text-ink uppercase truncate pr-1">
                        {m.count} unlock{m.count === 1 ? '' : 's'}
                      </span>
                    </div>
                    <span className="w-[22vw] max-w-24 min-w-16 sm:w-24 shrink-0 text-right font-bold text-ink tabular-nums text-[clamp(12px,3.6vw,14px)] sm:text-sm truncate">
                      {inr(m.revenue)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* VIP Subscription Packs Breakdown */}
          <div className="panel overflow-hidden">
            <div className="px-[4vw] py-[3vw] sm:px-6 sm:pt-6 sm:pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-2 min-w-0">
              <h3 className="display font-bold text-ink text-sm sm:text-base flex items-center gap-2 whitespace-nowrap">
                <CrownSimple className="w-4 h-4 sm:w-5 sm:h-5 text-amber-500 shrink-0" weight="fill" /> VIP Subscription Packs
              </h3>
              <span className="label text-[9px] sm:text-[10px]">Packs Performance</span>
            </div>

            {byVipPack.length === 0 ? (
              <div className="py-[8vw] sm:py-8 text-center bg-paper-50 border-t-2 border-ink/10">
                <p className="text-[clamp(11px,3.2vw,12px)] sm:text-xs text-ink-mute font-medium px-[4vw]">No VIP pack subscriptions recorded in this range.</p>
              </div>
            ) : (
              <TableScroll>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Subscription Pack</th>
                      <th>Unit Price</th>
                      <th>Packs Sold</th>
                      <th>Total Revenue</th>
                      <th className="w-[44vw] max-w-56 sm:w-56">Share of VIP Revenue</th>
                    </tr>
                  </thead>
                  <tbody>
                    {byVipPack.map((v) => {
                      const vipRev = summary.totalVipRevenue || 1;
                      const share = (v.revenue / vipRev) * 100;
                      return (
                        <tr key={v._id}>
                          <td>
                            <div className="flex items-center gap-2.5">
                              <div className="w-7 h-8 rounded bg-ink flex items-center justify-center text-amber-400 border border-ink shrink-0">
                                <CrownSimple className="w-3.5 h-3.5" weight="fill" />
                              </div>
                              <div>
                                <p className="font-bold text-ink text-xs sm:text-sm">
                                  {v.planName === '7days' ? '7 Days Access' :
                                   v.planName === '30days' ? '30 Days Access' :
                                   v.planName === '1year' ? '1 Year Access' :
                                   v.planName || 'VIP Membership Pack'}
                                </p>
                                <p className="text-[10px] text-ink-mute font-mono">{v._id}</p>
                              </div>
                            </div>
                          </td>
                          <td className="font-semibold text-ink tabular-nums text-xs">
                            {v.amount ? inr(v.amount) : '—'}
                          </td>
                          <td className="font-semibold text-ink tabular-nums">{v.count}</td>
                          <td className="font-bold text-amber-700 tabular-nums">{inr(v.revenue)}</td>
                          <td>
                            <div className="flex items-center gap-2">
                              <div className="flex-1 h-3.5 bg-paper-100 border-2 border-ink relative overflow-hidden">
                                <div
                                  className="absolute inset-y-0 left-0 bg-amber-500"
                                  style={{ width: `${Math.min(Math.max(share, 4), 100)}%` }}
                                />
                              </div>
                              <span className="w-12 text-right font-mono text-[11px] font-bold text-ink tabular-nums">
                                {share.toFixed(1)}%
                              </span>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </TableScroll>
            )}
          </div>

          {/* Per-template table */}
          <div className="panel overflow-hidden">
            <div className="px-[4vw] py-[3vw] sm:px-6 sm:pt-6 sm:pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-2 min-w-0">
              <h3 className="display font-bold text-ink text-sm sm:text-base flex items-center gap-2 whitespace-nowrap">
                <CrownSimple className="w-4 h-4 sm:w-5 sm:h-5 text-glow-600 shrink-0" weight="duotone" /> Revenue by Template
              </h3>
              <span className="label text-[9px] sm:text-[10px]">Share of total</span>
            </div>

            {byTemplate.length === 0 ? (
              <div className="py-[8vw] sm:py-10 text-center">
                <p className="text-[clamp(11px,3.2vw,12px)] sm:text-xs text-ink-mute font-medium px-[4vw]">No template sales in this range.</p>
              </div>
            ) : (
              <TableScroll>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Template</th>
                      <th>Unlocks</th>
                      <th>Revenue</th>
                      <th className="w-[44vw] max-w-56 sm:w-56">Share</th>
                    </tr>
                  </thead>
                  <tbody>
                    {byTemplate.map((t) => {
                      const share = totalRevenue > 0 ? (t.revenue / totalRevenue) * 100 : 0;
                      return (
                        <tr key={t._id || t.template?._id}>
                          <td>
                            <div className="flex items-center gap-3 min-w-0">
                              <img
                                src={t.template?.thumbnail || t.template?.previewAsset || t.template?.mainMedia || 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=400&q=80'}
                                alt={t.template?.name || ''}
                                onError={(e) => {
                                  e.target.onerror = null;
                                  e.target.src = 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=400&q=80';
                                }}
                                className="w-[10vw] max-w-10 min-w-8 aspect-[5/6] sm:w-10 sm:h-12 object-cover border-2 border-ink/20 shrink-0"
                              />
                              <div className="min-w-0">
                                <p className="font-semibold text-ink line-clamp-1 max-w-[44vw] sm:max-w-none">
                                  {t.template?.name || 'Deleted Template'}
                                </p>
                                <p className="text-[10px] text-ink-mute font-mono">{t._id || '—'}</p>
                              </div>
                            </div>
                          </td>
                          <td className="font-semibold text-ink tabular-nums">{t.count}</td>
                          <td className="font-bold text-glow-700 tabular-nums">{inr(t.revenue)}</td>
                          <td>
                            <div className="flex items-center gap-2">
                              <div className="flex-1 h-4 bg-paper-100 border-2 border-ink relative overflow-hidden">
                                <div
                                  className="absolute inset-y-0 left-0 bg-ink"
                                  style={{ width: `${share}%` }}
                                />
                              </div>
                              <span className="w-12 text-right font-mono text-[11px] font-bold text-ink tabular-nums">
                                {share.toFixed(1)}%
                              </span>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </TableScroll>
            )}
          </div>

          {/* Footer (prints) */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-2 border-ink bg-paper-50 px-[4vw] py-[3.5vw] sm:px-5 sm:py-3.5">
            <p className="text-[clamp(9px,2.8vw,10px)] sm:text-[10px] text-ink-mute min-w-0">
              {BRAND.name} Digital Status Platform · Revenue Report · {rangeText(from, to)}
            </p>
            <p className="font-mono text-[clamp(9px,2.8vw,10px)] sm:text-[10px] font-bold text-ink-mute uppercase tracking-wider whitespace-nowrap">
              Total {inr(totalRevenue)}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
