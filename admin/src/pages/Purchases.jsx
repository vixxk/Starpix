import React, { useEffect, useState } from 'react';
import API from '../services/api';
import PageHead from '../components/PageHead';
import { TableSkeleton } from '../components/Skeleton';
import TableScroll from '../components/TableScroll';
import InvoiceModal, { formatProvider, resolveInvoiceMeta } from '../components/InvoiceModal';
import DateFilterBar from '../components/DateFilterBar';
import PrintHeader from '../components/PrintHeader';
import { printDocument, printFilteredPage } from '../utils/print';
import { DEFAULT_DATE_FILTER, getDateFilterParams, formatDateFilterSummary } from '../utils/dateFilter';
import { BRAND } from '../config/brand';
import {
  CreditCard,
  CheckCircle,
  Clock,
  XCircle,
  Receipt,
  Fingerprint,
  CurrencyInr,
  MagnifyingGlass,
  FunnelSimple,
  Calendar,
  Crown,
  Sparkle,
  Printer,
} from '@phosphor-icons/react';

export default function Purchases() {
  const [purchases, setPurchases] = useState([]);
  const [metrics, setMetrics] = useState({
    totalCount: 0,
    successfulCount: 0,
    pendingCount: 0,
    failedCount: 0,
    totalRevenue: 0,
    avgOrderValue: 0,
  });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState({ ...DEFAULT_DATE_FILTER });
  const [invoicePurchase, setInvoicePurchase] = useState(null);

  const handleInvoiceClick = (p) => {
    // Show the invoice modal at every screen size — on phones it
    // renders in the fluid mobile layout; its Print button still
    // produces the exact A4 document via the print stylesheet.
    setInvoicePurchase(p);
  };

  const fetchPurchases = async () => {
    setLoading(true);
    try {
      const params = {
        ...getDateFilterParams(dateFilter),
      };
      if (search) params.search = search;
      if (statusFilter !== 'all') params.status = statusFilter;

      const res = await API.get('/admin/purchases', { params });
      if (res.data.success) {
        setPurchases(res.data.data.purchases || []);
        setMetrics(res.data.data.metrics || {});
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPurchases();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, statusFilter, dateFilter]);

  const printFilters = [
    { label: 'Date', value: formatDateFilterSummary(dateFilter) },
    statusFilter !== 'all' ? { label: 'Status', value: statusFilter.toUpperCase() } : null,
    search ? { label: 'Search', value: search } : null,
  ];

  return (
    <div className="space-y-[4vw] sm:space-y-5">
      <div className="print:hidden space-y-[4vw] sm:space-y-5">
        <PageHead
          icon={<CreditCard className="w-6 h-6" weight="duotone" />}
          title="Purchases & Financial Ledger"
          subtitle="Complete revenue transactions, VIP passes, AI credit packs & payment history"
          actions={
            <button
              type="button"
              onClick={() => printFilteredPage('landscape')}
              disabled={loading || purchases.length === 0}
              className="btn-secondary w-full sm:w-auto"
            >
              <Printer className="w-4 h-4" weight="bold" /> Print
            </button>
          }
        />

        {/* Filters Toolbar */}
        <div className="panel p-[3.5vw] sm:p-4">
          <div className="flex flex-col sm:flex-row gap-[2.5vw] sm:gap-3">
            <div className="flex-1 min-w-0 relative">
              <MagnifyingGlass className="w-4 h-4 text-ink-mute absolute left-3.5 top-3 max-lg:top-[4.2vw] pointer-events-none" />
              <input
                type="text"
                placeholder="Search transaction ID, order ID, user name, email, or plan..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="input pl-10"
              />
            </div>
            <div className="relative min-w-0">
              <FunnelSimple className="w-4 h-4 text-ink-mute absolute left-3.5 top-3 max-lg:top-[4.2vw] pointer-events-none" />
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="select pl-10 w-full sm:w-48"
              >
                <option value="all">All Statuses</option>
                <option value="successful">Successful</option>
                <option value="pending">Pending</option>
                <option value="failed">Failed</option>
              </select>
            </div>
          </div>
          <DateFilterBar value={dateFilter} onChange={setDateFilter} />
        </div>
      </div>

      <div id="page-print-area" className="space-y-[4vw] sm:space-y-5 min-w-0">
        <PrintHeader
          title="Purchases & Financial Ledger"
          subtitle="Filtered revenue transactions, VIP passes, AI credit packs & payment attempts"
          filters={printFilters}
          count={purchases.length}
        />

        {/* Financial Summary Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-[2.8vw] sm:gap-3.5">
          <div className="panel p-[3vw] sm:p-4 flex items-center justify-between min-w-0 border-amber-500/20 bg-amber-500/5">
            <div className="min-w-0 flex-1">
              <p className="text-[9px] sm:text-[11px] font-semibold text-amber-700 uppercase tracking-wide truncate">
                Total Revenue
              </p>
              <h3 className="text-[clamp(14px,4.6vw,17px)] sm:text-xl font-bold text-ink mt-0.5 sm:mt-1 tabular-nums truncate">
                ₹{(metrics.totalRevenue || 0).toLocaleString('en-IN')}
              </h3>
            </div>
            <div className="hidden sm:flex p-2.5 bg-amber-500/10 rounded-[2px] border border-amber-600/30 text-amber-700 shrink-0">
              <CurrencyInr className="w-5 h-5" weight="bold" />
            </div>
          </div>

          <div className="panel p-[3vw] sm:p-4 flex items-center justify-between min-w-0 border-emerald-600/20 bg-emerald-500/5">
            <div className="min-w-0 flex-1">
              <p className="text-[9px] sm:text-[11px] font-semibold text-emerald-700 uppercase tracking-wide truncate">
                Successful
              </p>
              <h3 className="text-[clamp(14px,4.6vw,17px)] sm:text-xl font-bold text-ink mt-0.5 sm:mt-1 tabular-nums truncate">
                {metrics.successfulCount || 0}
              </h3>
            </div>
            <div className="hidden sm:flex p-2.5 bg-emerald-100 rounded-[2px] border border-emerald-700/40 text-emerald-800 shrink-0">
              <CheckCircle className="w-5 h-5" weight="fill" />
            </div>
          </div>

          <div className="panel p-[3vw] sm:p-4 flex items-center justify-between min-w-0 border-amber-600/20 bg-amber-500/5">
            <div className="min-w-0 flex-1">
              <p className="text-[9px] sm:text-[11px] font-semibold text-amber-700 uppercase tracking-wide truncate">
                Pending
              </p>
              <h3 className="text-[clamp(14px,4.6vw,17px)] sm:text-xl font-bold text-ink mt-0.5 sm:mt-1 tabular-nums truncate">
                {metrics.pendingCount || 0}
              </h3>
            </div>
            <div className="hidden sm:flex p-2.5 bg-amber-100 rounded-[2px] border border-amber-600/40 text-amber-800 shrink-0">
              <Clock className="w-5 h-5" weight="fill" />
            </div>
          </div>

          <div className="panel p-[3vw] sm:p-4 flex items-center justify-between min-w-0 border-red-600/20 bg-red-500/5">
            <div className="min-w-0 flex-1">
              <p className="text-[9px] sm:text-[11px] font-semibold text-red-700 uppercase tracking-wide truncate">
                Failed
              </p>
              <h3 className="text-[clamp(14px,4.6vw,17px)] sm:text-xl font-bold text-ink mt-0.5 sm:mt-1 tabular-nums truncate">
                {metrics.failedCount || 0}
              </h3>
            </div>
            <div className="hidden sm:flex p-2.5 bg-red-100 rounded-[2px] border border-red-600/40 text-red-800 shrink-0">
              <XCircle className="w-5 h-5" weight="fill" />
            </div>
          </div>

          <div className="panel p-[3vw] sm:p-4 flex items-center justify-between min-w-0 border-sky-500/20 bg-sky-500/5 col-span-2 sm:col-span-1">
            <div className="min-w-0 flex-1">
              <p className="text-[9px] sm:text-[11px] font-semibold text-sky-700 uppercase tracking-wide truncate">
                Avg Order (AOV)
              </p>
              <h3 className="text-[clamp(14px,4.6vw,17px)] sm:text-xl font-bold text-ink mt-0.5 sm:mt-1 tabular-nums truncate">
                ₹{metrics.avgOrderValue || 0}
              </h3>
            </div>
            <div className="hidden sm:flex p-2.5 bg-sky-500/10 rounded-[2px] border border-sky-600/30 text-sky-700 shrink-0">
              <CreditCard className="w-5 h-5" weight="duotone" />
            </div>
          </div>
        </div>

        {/* Transaction Table */}
        {loading ? (
          <TableSkeleton rows={6} cols={8} />
        ) : purchases.length === 0 ? (
          <div className="panel p-[8vw] sm:p-12 text-center">
            <Receipt className="w-8 h-8 text-paper-400 mx-auto mb-2" />
            <p className="text-[clamp(13px,3.8vw,14px)] sm:text-sm text-ink-mute font-medium">No transactions match the selected filters.</p>
          </div>
        ) : (
            <TableScroll className="anim">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Transaction ID</th>
                    <th>User Details</th>
                    <th>Item / Plan</th>
                    <th>Amount</th>
                    <th>Provider</th>
                    <th>Status</th>
                    <th>Date & Time</th>
                    <th className="text-right print:hidden">Actions</th>
                  </tr>
                </thead>
              <tbody>
                {purchases.map((p) => {
                  const meta = resolveInvoiceMeta(p);
                  return (
                  <tr key={p._id}>
                    <td>
                      <span className="font-mono text-xs font-semibold text-ink flex items-center gap-1.5">
                        <Fingerprint className="w-3.5 h-3.5 text-glow-600 shrink-0" weight="duotone" />
                        <span className="break-all">{p.transactionId}</span>
                      </span>
                    </td>
                    <td>
                      <p className="font-semibold text-ink">{p.userId?.name || BRAND.defaultUserName}</p>
                      <p className="text-[11px] text-ink-mute font-mono truncate max-w-[200px]">{p.userId?.email || 'N/A'}</p>
                    </td>
                    <td>
                      {meta.category === 'template' ? (
                        <div className="flex items-center gap-2">
                          {meta.assetUrl ? (
                            <img
                              src={meta.assetUrl}
                              alt={meta.itemTitle}
                              className="w-7 h-9 rounded object-cover border border-paper-200 shrink-0"
                            />
                          ) : (
                            <div className="w-8 h-9 rounded bg-paper-200 flex items-center justify-center text-ink border border-ink/30 shrink-0">
                              <Receipt className="w-4 h-4" weight="duotone" />
                            </div>
                          )}
                          <div>
                            <p className="font-medium text-ink-soft line-clamp-1">{meta.itemTitle}</p>
                            <span className="text-[10px] text-ink-mute uppercase">
                              Legacy Template
                            </span>
                          </div>
                        </div>
                      ) : meta.category === 'credits' ? (
                        <div className="flex items-center gap-2">
                          <div className="w-8 h-9 rounded bg-sky-50 flex items-center justify-center text-sky-700 border-2 border-sky-700 shrink-0">
                            <Sparkle className="w-4 h-4" weight="fill" />
                          </div>
                          <div>
                            <p className="font-semibold text-ink line-clamp-1">{meta.itemTitle}</p>
                            <span className="inline-block text-[9px] font-bold uppercase tracking-wider text-sky-800 bg-sky-100 px-1.5 py-0.5 border border-sky-600/40">
                              {p.planId ? `${p.planId} Pack` : 'AI Credits'}
                            </span>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          <div className="w-8 h-9 rounded bg-ink flex items-center justify-center text-amber-400 border border-ink shrink-0 shadow-sm">
                            <Crown className="w-4 h-4" weight="fill" />
                          </div>
                          <div>
                            <p className="font-semibold text-ink line-clamp-1">{meta.itemTitle}</p>
                            <span className="inline-block text-[9px] font-bold uppercase tracking-wider text-amber-700 bg-amber-100 px-1.5 py-0.5 border border-amber-600/40">
                              {p.planId ? `${p.planId} Pass` : 'VIP Pass'}
                            </span>
                          </div>
                        </div>
                      )}
                    </td>
                    <td className="font-bold text-glow-700 tabular-nums">
                      {p.amount === 0 ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/10 text-amber-700 border border-amber-600/40 uppercase">Free Pass</span>
                      ) : (
                        <>
                          ₹{p.amount} <span className="text-[10px] font-medium text-ink-mute">{p.currency || 'INR'}</span>
                        </>
                      )}
                    </td>
                    <td className="text-ink-soft font-medium">
                      <span className="badge-muted whitespace-nowrap">{formatProvider(p.paymentProvider)}</span>
                    </td>
                    <td>
                      {p.status === 'successful' ? (
                        <span className="badge-success flex items-center gap-1 w-max">
                          <CheckCircle className="w-3 h-3" weight="fill" /> Successful
                        </span>
                      ) : p.status === 'pending' ? (
                        <div className="space-y-1">
                          <span className="badge-amber flex items-center gap-1 w-max">
                            <Clock className="w-3 h-3" weight="fill" /> Pending
                          </span>
                          {(p.failureCode || p.failureReason) && (
                            <p
                              className="text-[10px] font-mono text-amber-800 max-w-[44vw] sm:max-w-[180px] truncate"
                              title={p.failureReason || p.failureCode}
                            >
                              {p.failureCode || p.failureReason}
                            </p>
                          )}
                        </div>
                      ) : (
                        <div className="space-y-1">
                          <span className="badge-red flex items-center gap-1 w-max">
                            <XCircle className="w-3 h-3" weight="fill" /> Failed
                          </span>
                          {(p.failureCode || p.failureReason) && (
                            <p
                              className="text-[10px] font-mono text-red-700 max-w-[44vw] sm:max-w-[180px] truncate"
                              title={p.failureReason || p.failureCode}
                            >
                              {p.failureCode || p.failureReason}
                            </p>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="text-ink-mute text-xs font-mono">
                      <div className="flex items-center gap-1 whitespace-nowrap">
                        <Calendar className="w-3.5 h-3.5 text-ink-mute shrink-0" />
                        {new Date(p.createdAt).toLocaleString('en-IN')}
                      </div>
                    </td>
                    <td className="print:hidden">
                      <div className="flex items-center justify-end">
                        <button
                          onClick={() => handleInvoiceClick(p)}
                          title="View / print invoice"
                          className="inline-flex items-center gap-1.5 border-2 border-ink bg-paper-50 px-2.5 py-1.5 max-lg:px-[3vw] max-lg:py-[2.4vw] text-[10px] max-lg:text-[clamp(10px,3vw,11px)] font-bold uppercase tracking-wider text-ink hover:bg-flame-500 hover:text-white hover:shadow-hard-sm transition-all whitespace-nowrap"
                        >
                          <Receipt className="w-3.5 h-3.5" weight="duotone" /> Invoice
                        </button>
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

      {/* Print-friendly invoice view */}
      {invoicePurchase && (
        <InvoiceModal purchase={invoicePurchase} onClose={() => setInvoicePurchase(null)} />
      )}
    </div>
  );
}