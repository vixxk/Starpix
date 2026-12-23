import React, { useEffect, useState, useMemo } from 'react';
import ModalPortal from './ModalPortal';
import InvoiceModal, { formatProvider, formatDisplayPhone, resolveInvoiceMeta } from './InvoiceModal';
import MediaPreviewModal from '../modules/aiVideoTemplates/MediaPreviewModal';
import { getCreationMeta } from '../modules/aiVideoTemplates/CreationsTable';
import API from '../services/api';
import { useToast } from '../context/ToastContext';
import { BRAND } from '../config/brand';
import { resolveMediaUrl } from '../utils/media';
import {
  X,
  CrownSimple,
  Sparkle,
  Phone,
  EnvelopeSimple,
  Calendar,
  Clock,
  Fingerprint,
  Copy,
  Check,
  ShoppingBag,
  Receipt,
  Coins,
  Plus,
  Minus,
  SlidersHorizontal,
  ShieldSlash,
  Image as ImageIcon,
  VideoCamera,
  Heart,
  Flag,
  Trash,
  ArrowCounterClockwise,
  CheckCircle,
  XCircle,
  WarningCircle,
  ArrowSquareOut,
  Key,
  ShieldCheck,
} from '@phosphor-icons/react';

const FALLBACK_PLANS = [
  { id: '7days', name: '7 Days Access', price: 29, durationDays: 7 },
  { id: '30days', name: '30 Days Access', price: 119, durationDays: 30 },
  { id: '1year', name: '1 Year Access', price: 599, durationDays: 365 },
  { id: 'lifetime', name: 'Lifetime / Permanent VIP', price: 0, durationDays: 0 },
];

const formatDateTime = (d) => {
  if (!d) return '—';
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const formatDateShort = (d) => {
  if (!d) return '—';
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

const formatPlanName = (planId, plans = []) => {
  if (!planId) return 'None';
  const found = plans.find((p) => p.id === planId);
  if (found) return found.name;
  if (planId === '7days') return '7 Days Pass';
  if (planId === '30days') return '30 Days Pass';
  if (planId === '1year') return '1 Year Pass';
  if (planId === 'lifetime') return 'Lifetime VIP';
  return planId;
};

const toDateInputValue = (d) => {
  if (!d) return '';
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toISOString().slice(0, 10);
};

export default function UserDetailModal({ isOpen, userId, initialUser, onClose, onUserUpdated, onOpenPhoto, onDeleteUser }) {
  const { toast } = useToast();

  const [loading, setLoading] = useState(true);
  const [details, setDetails] = useState(null);
  const [plans, setPlans] = useState(FALLBACK_PLANS);
  const [activeTab, setActiveTab] = useState('purchases');
  const [copiedUid, setCopiedUid] = useState(false);
  const [invoicePurchase, setInvoicePurchase] = useState(null);
  const [previewCreation, setPreviewCreation] = useState(null);
  const [extraCreations, setExtraCreations] = useState([]);
  const [loadingMoreCreations, setLoadingMoreCreations] = useState(false);
  const [creationsPage, setCreationsPage] = useState(1);
  const [brokenCreationIds, setBrokenCreationIds] = useState(() => ({}));

  // Edit AI Credits state
  const [creditMode, setCreditMode] = useState('add'); // 'add' | 'deduct' | 'set'
  const [creditAmount, setCreditAmount] = useState('50');
  const [creditNote, setCreditNote] = useState('');
  const [savingCredits, setSavingCredits] = useState(false);

  // Edit VIP Plan state
  const [selectedPlanId, setSelectedPlanId] = useState('30days');
  const [customExpiry, setCustomExpiry] = useState('');
  const [savingVip, setSavingVip] = useState(false);
  const [confirmRevokeOpen, setConfirmRevokeOpen] = useState(false);

  // Restore state
  const [restoring, setRestoring] = useState(false);

  // Permanent OTP Override state
  const [otpOverrideEnabled, setOtpOverrideEnabled] = useState(false);
  const [permanentOtp, setPermanentOtp] = useState('');
  const [savingOtpOverride, setSavingOtpOverride] = useState(false);
  const [copiedOtp, setCopiedOtp] = useState(false);

  const loadDetails = async () => {
    if (!userId) return;
    setLoading(true);
    try {
      const [detailRes, pricingRes] = await Promise.all([
        API.get(`/admin/users/${userId}`),
        API.get('/admin/pricing').catch(() => null),
      ]);

      let mergedPlans = FALLBACK_PLANS;
      if (pricingRes?.data?.success && pricingRes.data.data?.plans?.length) {
        const active = pricingRes.data.data.plans.filter((p) => p.isActive !== false);
        const hasLifetime = active.some((p) => p.id === 'lifetime');
        mergedPlans = hasLifetime
          ? active
          : [
              ...active,
              { id: 'lifetime', name: 'Lifetime / Permanent VIP', price: 0, durationDays: 0 },
            ];
        setPlans(mergedPlans);
      }

      if (detailRes.data?.success) {
        setDetails(detailRes.data.data);
        const u = detailRes.data.data.user;
        if (u?.subscriptionPlan && mergedPlans.some((p) => p.id === u.subscriptionPlan)) {
          setSelectedPlanId(u.subscriptionPlan);
        } else {
          setSelectedPlanId(mergedPlans[0]?.id || '30days');
        }
        setCustomExpiry(u?.subscriptionExpiresAt ? toDateInputValue(u.subscriptionExpiresAt) : '');
        setOtpOverrideEnabled(Boolean(u?.otpOverrideEnabled));
        setPermanentOtp('');
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load user details');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && userId) {
      setActiveTab('purchases');
      setConfirmRevokeOpen(false);
      setCreditNote('');
      setCreditAmount('50');
      setCreditMode('add');
      setExtraCreations([]);
      setCreationsPage(1);
      setPreviewCreation(null);
      setBrokenCreationIds({});
      loadDetails();
    } else {
      setDetails(null);
      setInvoicePurchase(null);
      setPreviewCreation(null);
      setExtraCreations([]);
      setCreationsPage(1);
    }
  }, [isOpen, userId]);

  const user = details?.user || initialUser;
  const metrics = details?.metrics || {};
  const purchases = details?.purchases || [];
  const creditTransactions = details?.creditTransactions || [];
  const creations = useMemo(() => {
    const initial = details?.creations || [];
    if (extraCreations.length === 0) return initial;
    const seen = new Set(initial.map((c) => `${c.source || 'creation'}::${c._id}`));
    const merged = [...initial];
    for (const item of extraCreations) {
      const key = `${item.source || 'creation'}::${item._id}`;
      if (!seen.has(key)) {
        seen.add(key);
        merged.push(item);
      }
    }
    return merged;
  }, [details?.creations, extraCreations]);

  const totalCreationsAvailable = metrics.totalCreations ?? creations.length;
  const hasMoreCreations = creations.length < totalCreationsAvailable;

  const handleLoadMoreCreations = async () => {
    if (!userId || loadingMoreCreations) return;
    const nextPage = creationsPage + 1;
    setLoadingMoreCreations(true);
    try {
      const res = await API.get('/admin/creations', {
        params: { userId, page: nextPage, limit: 30 },
      });
      if (res.data?.success) {
        const nextItems = res.data.data || [];
        setExtraCreations((prev) => [...prev, ...nextItems]);
        setCreationsPage(nextPage);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load more creations');
    } finally {
      setLoadingMoreCreations(false);
    }
  };
  const reports = details?.reports || [];
  const favorites = user?.favorites || [];
  const deletionLogs = details?.deletionLogs || [];

  const currentCredits =
    user?.credits !== undefined && user?.credits !== null ? Number(user.credits) : 0;

  const previewCredits = useMemo(() => {
    const val = Math.floor(Math.max(0, Number(creditAmount) || 0));
    if (creditMode === 'add') return currentCredits + val;
    if (creditMode === 'deduct') return Math.max(0, currentCredits - val);
    return val;
  }, [currentCredits, creditAmount, creditMode]);

  if (!isOpen || !userId) return null;

  const isVipActive = Boolean(
    user?.isPremium &&
      user?.subscriptionStatus === 'active' &&
      (!user?.subscriptionExpiresAt || new Date(user.subscriptionExpiresAt) > new Date())
  );

  const selectedPlanObj = plans.find((p) => p.id === selectedPlanId) || plans[0];

  const handleCopyUid = () => {
    if (!user?._id) return;
    navigator.clipboard?.writeText(user._id).then(() => {
      setCopiedUid(true);
      setTimeout(() => setCopiedUid(false), 1500);
    });
  };

  const handleSaveCredits = async () => {
    const numeric = Number(creditAmount);
    if (!Number.isFinite(numeric) || numeric < 0) {
      toast.error('Enter a valid non-negative credit amount');
      return;
    }
    setSavingCredits(true);
    try {
      const res = await API.put(`/admin/users/${user._id}/credits`, {
        mode: creditMode,
        amount: Math.floor(numeric),
        note: creditNote.trim(),
      });
      if (res.data?.success) {
        toast.success(res.data.message || 'AI credits updated');
        setCreditNote('');
        await loadDetails();
        onUserUpdated && onUserUpdated();
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update AI credits');
    } finally {
      setSavingCredits(false);
    }
  };

  const handleSaveVipPlan = async () => {
    if (!selectedPlanObj) return;
    setSavingVip(true);
    try {
      const payload = {
        action: 'grant',
        planId: selectedPlanObj.id,
        durationDays: selectedPlanObj.durationDays,
      };
      if (selectedPlanObj.id !== 'lifetime' && customExpiry) {
        const expDate = new Date(`${customExpiry}T23:59:59.999Z`);
        if (!Number.isNaN(expDate.getTime())) {
          payload.expiresAt = expDate.toISOString();
        }
      }
      const res = await API.put(`/admin/users/${user._id}/toggle-vip`, payload);
      if (res.data?.success) {
        toast.success(res.data.message || 'VIP plan updated');
        setConfirmRevokeOpen(false);
        await loadDetails();
        onUserUpdated && onUserUpdated();
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update VIP plan');
    } finally {
      setSavingVip(false);
    }
  };

  const handleRevokeVip = async () => {
    setSavingVip(true);
    try {
      const res = await API.put(`/admin/users/${user._id}/toggle-vip`, { action: 'revoke' });
      if (res.data?.success) {
        toast.success(res.data.message || 'VIP membership revoked');
        setConfirmRevokeOpen(false);
        await loadDetails();
        onUserUpdated && onUserUpdated();
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to revoke VIP');
    } finally {
      setSavingVip(false);
    }
  };

  const handleRestore = async () => {
    setRestoring(true);
    try {
      const res = await API.put(`/admin/users/${user._id}/restore`);
      if (res.data?.success) {
        toast.success('Account restored successfully');
        await loadDetails();
        onUserUpdated && onUserUpdated();
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to restore account');
    } finally {
      setRestoring(false);
    }
  };

  const tabs = [
    { id: 'purchases', label: 'Purchases', count: purchases.length, icon: ShoppingBag },
    { id: 'credits', label: 'Credit History', count: creditTransactions.length, icon: Coins },
    { id: 'creations', label: 'Creations', count: metrics.totalCreations ?? creations.length, icon: ImageIcon },
    { id: 'favorites', label: 'Favorites', count: favorites.length, icon: Heart },
    { id: 'reports', label: 'Reports', count: reports.length, icon: Flag },
    ...(deletionLogs.length > 0
      ? [{ id: 'deletions', label: 'Deletions', count: deletionLogs.length, icon: Trash }]
      : []),
  ];

  const handleSaveOtpOverride = async () => {
    if (!userId) return;
    const cleanOtp = permanentOtp.trim();
    if (otpOverrideEnabled && cleanOtp && !/^\d{6}$/.test(cleanOtp)) {
      toast.error('Permanent OTP must be exactly 6 digits.');
      return;
    }
    if (otpOverrideEnabled && !cleanOtp && !user?.otpOverrideEnabled) {
      toast.error('Please enter a 6-digit permanent OTP code.');
      return;
    }
    setSavingOtpOverride(true);
    try {
      const res = await API.put(`/admin/users/${userId}/otp-override`, {
        enabled: otpOverrideEnabled,
        permanentOtp: cleanOtp,
      });
      if (res.data?.success) {
        toast.success(res.data.message || 'OTP override updated');
        setPermanentOtp('');
        await loadDetails();
        onUserUpdated?.(res.data.data);
      }
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to update OTP override');
    } finally {
      setSavingOtpOverride(false);
    }
  };

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-[100] bg-ink/75 backdrop-blur-sm flex items-center justify-center p-[2.5vw] sm:p-4 overflow-y-auto animate-fade-in"
        onClick={onClose}
      >
        <div
          className="w-full max-w-5xl bg-paper-50 border-2 border-ink shadow-hard-lg rounded-[2px] flex flex-col max-h-[92vh] max-lg:max-h-[95dvh] overflow-hidden min-w-0"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Sticky Header */}
          <div className="bg-ink text-paper-50 px-[4vw] sm:px-6 py-[3.5vw] sm:py-4 border-b-2 border-ink flex items-center justify-between gap-[3vw] sm:gap-4 shrink-0">
            <div className="flex items-center gap-[3vw] sm:gap-3.5 min-w-0">
              {user?.profilePhoto ? (
                <img
                  src={resolveMediaUrl(user.profilePhoto)}
                  alt={user?.name || 'User'}
                  onClick={() =>
                    onOpenPhoto &&
                    onOpenPhoto({
                      name: user.name,
                      phone: user.phoneNumber,
                      photo: resolveMediaUrl(user.profilePhoto),
                    })
                  }
                  className="w-[12vw] h-[12vw] max-w-14 max-h-14 min-w-11 min-h-11 sm:w-14 sm:h-14 rounded-full object-cover border-2 border-flame-400 shrink-0 cursor-pointer hover:scale-105 transition-transform bg-paper-100"
                />
              ) : (
                <div className="w-[12vw] h-[12vw] max-w-14 max-h-14 min-w-11 min-h-11 sm:w-14 sm:h-14 rounded-full bg-flame-500 text-ink border-2 border-paper-100 flex items-center justify-center font-display font-bold text-xl shrink-0">
                  {(user?.name || 'U').substring(0, 1).toUpperCase()}
                </div>
              )}

              <div className="min-w-0">
                <div className="flex items-center flex-wrap gap-2">
                  <h3 className="display text-[clamp(16px,5vw,18px)] sm:text-xl text-white leading-tight truncate min-w-0">
                    {user?.name || BRAND.defaultMobileUserName}
                  </h3>
                  {user?.isDeleted ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider bg-red-600 text-white border border-red-300">
                      <XCircle className="w-3 h-3" weight="fill" /> Deleted
                    </span>
                  ) : isVipActive ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider bg-amber-400 text-ink border border-amber-200">
                      <CrownSimple className="w-3 h-3" weight="fill" /> VIP · {formatPlanName(user?.subscriptionPlan, plans)}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider bg-paper-100/15 text-paper-100 border border-paper-100/30">
                      Free Member
                    </span>
                  )}
                </div>

                <div className="flex items-center flex-wrap gap-x-[3.5vw] sm:gap-x-4 gap-y-1 mt-1.5 text-[clamp(10px,3vw,11px)] sm:text-[11px] font-mono text-paper-100/80 min-w-0">
                  <span className="flex items-center gap-1 min-w-0">
                    <Phone className="w-3 h-3 text-flame-400 shrink-0" weight="fill" />
                    {formatDisplayPhone(user?.phoneNumber, user?.countryCode)}
                  </span>
                  {user?.email && (
                    <span className="flex items-center gap-1 truncate max-w-[52vw] sm:max-w-[240px] min-w-0">
                      <EnvelopeSimple className="w-3 h-3 text-flame-400 shrink-0" weight="fill" />
                      <span className="truncate">{user.email}</span>
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={handleCopyUid}
                    className="inline-flex items-center gap-1 hover:text-flame-400 transition-colors cursor-pointer min-w-0"
                    title="Copy User ID"
                  >
                    <Fingerprint className="w-3 h-3 text-flame-400 shrink-0" />
                    <span className="break-all text-left">{user?._id}</span>
                    {copiedUid ? <Check className="w-3 h-3 text-emerald-400" weight="bold" /> : <Copy className="w-3 h-3" />}
                  </button>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-[2.4vw] sm:p-2 text-paper-100 hover:text-white hover:bg-paper-100/10 border-2 border-transparent hover:border-paper-100/30 rounded-[2px] transition-all shrink-0"
              aria-label="Close user details"
            >
              <X className="w-5 h-5" weight="bold" />
            </button>
          </div>

          {/* Scrollable Body */}
          <div className="overflow-y-auto flex-1 p-[4vw] sm:p-5 space-y-[4vw] sm:space-y-5 min-w-0">
            {/* Deleted Account Warning Banner */}
            {user?.isDeleted && (
              <div className="p-[3.5vw] sm:p-3.5 bg-red-50 border-2 border-red-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0">
                <div className="space-y-0.5">
                  <p className="text-xs font-bold uppercase tracking-wider text-red-900 flex items-center gap-1.5">
                    <WarningCircle className="w-4 h-4 text-red-600" weight="fill" />
                    This account is marked as deleted
                  </p>
                  <p className="text-xs text-red-800">
                    {user.deletionReason ? `Reason: ${user.deletionReason}` : 'No deletion reason recorded.'}
                    {user.deletedAt ? ` · Deleted on ${formatDateTime(user.deletedAt)}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleRestore}
                  disabled={restoring}
                  className="inline-flex items-center justify-center gap-1.5 border-2 border-emerald-800 bg-emerald-600 hover:bg-emerald-500 text-white px-3.5 py-2 max-lg:px-[4vw] max-lg:py-[2.8vw] text-xs font-bold uppercase tracking-wider rounded-[2px] shadow-hard-sm shrink-0 w-full sm:w-auto"
                >
                  <ArrowCounterClockwise className="w-3.5 h-3.5" weight="bold" />
                  {restoring ? 'Restoring...' : 'Restore Account'}
                </button>
              </div>
            )}

            {/* KPI Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-[2.5vw] sm:gap-2.5">
              <div className="bg-white border-2 border-ink p-[3vw] sm:p-3 shadow-hard-sm min-w-0">
                <p className="label !text-[9px] flex items-center gap-1">
                  <Coins className="w-3 h-3 text-sky-600" weight="fill" /> AI Credits
                </p>
                <p className="text-[clamp(16px,5vw,20px)] sm:text-xl font-bold text-ink mt-1 tabular-nums">{currentCredits.toLocaleString('en-IN')}</p>
              </div>
              <div className="bg-white border-2 border-ink p-[3vw] sm:p-3 shadow-hard-sm min-w-0">
                <p className="label !text-[9px]">Total Spent</p>
                <p className="text-[clamp(16px,5vw,20px)] sm:text-xl font-bold text-glow-700 mt-1 tabular-nums">
                  ₹{Number(metrics.totalSpent || user?.totalSpent || 0).toLocaleString('en-IN')}
                </p>
              </div>
              <div className="bg-white border-2 border-ink p-[3vw] sm:p-3 shadow-hard-sm min-w-0">
                <p className="label !text-[9px]">Purchases</p>
                <p className="text-[clamp(16px,5vw,20px)] sm:text-xl font-bold text-ink mt-1 tabular-nums">
                  {metrics.totalPurchases ?? user?.totalPurchases ?? 0}
                </p>
              </div>
              <div className="bg-white border-2 border-ink p-[3vw] sm:p-3 shadow-hard-sm min-w-0">
                <p className="label !text-[9px]">Creations</p>
                <p className="text-[clamp(16px,5vw,20px)] sm:text-xl font-bold text-ink mt-1 tabular-nums">
                  {metrics.totalCreations ?? '—'}
                  {metrics.totalAiCreations > 0 && (
                    <span className="text-[10px] font-mono text-ink-mute ml-1">({metrics.totalAiCreations} AI)</span>
                  )}
                </p>
              </div>
              <div className="bg-white border-2 border-ink p-[3vw] sm:p-3 shadow-hard-sm min-w-0">
                <p className="label !text-[9px]">Favorites</p>
                <p className="text-[clamp(16px,5vw,20px)] sm:text-xl font-bold text-ink mt-1 tabular-nums">{metrics.totalFavorites ?? favorites.length}</p>
              </div>
              <div className="bg-white border-2 border-ink p-[3vw] sm:p-3 shadow-hard-sm min-w-0">
                <p className="label !text-[9px]">Reports</p>
                <p className="text-[clamp(16px,5vw,20px)] sm:text-xl font-bold text-ink mt-1 tabular-nums">{metrics.totalReports ?? reports.length}</p>
              </div>
            </div>

            {/* Profile Metadata Grid */}
            <div className="bg-white border-2 border-ink p-[4vw] sm:p-4 min-w-0">
              <p className="label !text-ink/70 mb-3">Account Profile &amp; Subscription Metadata</p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-[3vw] gap-y-[3vw] sm:gap-x-4 sm:gap-y-3 text-xs [&>*]:min-w-0">
                <div>
                  <span className="text-[10px] font-mono uppercase text-ink-mute block">Full Name</span>
                  <span className="font-bold text-ink">{user?.name || BRAND.defaultMobileUserName}</span>
                </div>
                <div>
                  <span className="text-[10px] font-mono uppercase text-ink-mute block">Phone Number</span>
                  <span className="font-mono font-semibold text-ink">{formatDisplayPhone(user?.phoneNumber, user?.countryCode)}</span>
                </div>
                <div>
                  <span className="text-[10px] font-mono uppercase text-ink-mute block">Email</span>
                  <span className="font-medium text-ink break-all">{user?.email || 'Not provided'}</span>
                </div>
                <div>
                  <span className="text-[10px] font-mono uppercase text-ink-mute block">Country Code</span>
                  <span className="font-mono font-semibold text-ink">{user?.countryCode || '+91'}</span>
                </div>
                <div>
                  <span className="text-[10px] font-mono uppercase text-ink-mute block">Joined Date</span>
                  <span className="font-mono text-ink-soft">{formatDateTime(user?.createdAt)}</span>
                </div>
                <div>
                  <span className="text-[10px] font-mono uppercase text-ink-mute block">Last Login</span>
                  <span className="font-mono text-ink-soft">{formatDateTime(user?.lastLoginAt)}</span>
                </div>
                <div>
                  <span className="text-[10px] font-mono uppercase text-ink-mute block">VIP Source</span>
                  <span className="font-semibold text-ink capitalize">
                    {user?.vipGrantedBy === 'purchase'
                      ? 'Paid Purchase'
                      : user?.vipGrantedBy === 'admin'
                      ? 'Admin Grant'
                      : 'None'}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] font-mono uppercase text-ink-mute block">VIP Expiry</span>
                  <span className="font-mono font-semibold text-ink">
                    {isVipActive
                      ? user?.subscriptionExpiresAt
                        ? formatDateShort(user.subscriptionExpiresAt)
                        : 'Lifetime (No Expiry)'
                      : user?.subscriptionStatus === 'expired'
                      ? `Expired (${formatDateShort(user?.subscriptionExpiresAt)})`
                      : '—'}
                  </span>
                </div>
              </div>
            </div>

            {/* Admin Controls: Edit AI Credits + Edit VIP Pack Plan */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-[3.5vw] sm:gap-4 [&>*]:min-w-0">
              {/* Edit AI Credits */}
              <div className="bg-white border-2 border-ink p-[4vw] sm:p-4 shadow-hard-sm flex flex-col gap-3 min-w-0">
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-[8vw] h-[8vw] max-w-8 max-h-8 min-w-8 min-h-8 sm:w-8 sm:h-8 bg-sky-100 border-2 border-sky-700 flex items-center justify-center text-sky-800 shrink-0">
                      <Coins className="w-4 h-4" weight="fill" />
                    </div>
                    <div>
                      <h4 className="display text-sm text-ink leading-none">Edit AI Credits</h4>
                      <p className="font-mono text-[10px] text-ink-mute mt-0.5">
                        Current Balance: <strong className="text-ink">{currentCredits}</strong>
                      </p>
                    </div>
                  </div>
                  <span className="px-2 py-1 bg-paper-100 border border-ink/30 font-mono text-[10px] font-bold text-ink tabular-nums shrink-0 whitespace-nowrap">
                    {currentCredits} → {previewCredits}
                  </span>
                </div>

                {/* Mode Tabs */}
                <div className="grid grid-cols-3 border-2 border-ink divide-x-2 divide-ink">
                  {[
                    { id: 'add', label: 'Add (+)', icon: Plus },
                    { id: 'deduct', label: 'Deduct (−)', icon: Minus },
                    { id: 'set', label: 'Set Exact', icon: SlidersHorizontal },
                  ].map((m) => {
                    const Icon = m.icon;
                    const active = creditMode === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setCreditMode(m.id)}
                        className={`py-[2.8vw] px-[1vw] sm:py-2 sm:px-2 text-[clamp(9px,2.8vw,10px)] sm:text-[10px] font-bold uppercase tracking-wider flex items-center justify-center gap-1 transition-colors whitespace-nowrap min-w-0 ${
                          active ? 'bg-ink text-flame-400' : 'bg-paper-50 text-ink hover:bg-paper-100'
                        }`}
                      >
                        <Icon className="w-3 h-3" weight="bold" /> {m.label}
                      </button>
                    );
                  })}
                </div>

                {/* Amount + Presets */}
                <div className="space-y-2">
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={creditAmount}
                    onChange={(e) => setCreditAmount(e.target.value)}
                    placeholder="Enter credits amount"
                    className="input !py-2 font-mono font-bold"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {[25, 50, 100, 240, 500].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setCreditAmount(String(preset))}
                        className="px-[3vw] py-[2vw] sm:px-2 sm:py-1 text-[clamp(10px,3vw,11px)] sm:text-[10px] font-mono font-bold border border-ink/40 bg-paper-100 hover:bg-ink hover:text-paper-50 transition-colors"
                      >
                        {creditMode === 'set' ? preset : creditMode === 'deduct' ? `−${preset}` : `+${preset}`}
                      </button>
                    ))}
                  </div>
                </div>

                <input
                  type="text"
                  value={creditNote}
                  onChange={(e) => setCreditNote(e.target.value)}
                  placeholder="Optional admin note (logged in credit history)"
                  className="input !py-2 !text-base sm:!text-xs"
                />

                <button
                  type="button"
                  onClick={handleSaveCredits}
                  disabled={savingCredits || user?.isDeleted}
                  className="btn-primary !py-2 text-xs w-full mt-auto"
                >
                  <Coins className="w-4 h-4" weight="fill" />
                  {savingCredits ? 'Saving Credits...' : `Save AI Credits (${previewCredits})`}
                </button>
              </div>

              {/* Edit VIP Pack Plan */}
              <div className="bg-white border-2 border-ink p-[4vw] sm:p-4 shadow-hard-sm flex flex-col gap-3 min-w-0">
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-[8vw] h-[8vw] max-w-8 max-h-8 min-w-8 min-h-8 sm:w-8 sm:h-8 bg-amber-300 border-2 border-ink flex items-center justify-center text-ink shrink-0">
                      <CrownSimple className="w-4 h-4" weight="fill" />
                    </div>
                    <div>
                      <h4 className="display text-sm text-ink leading-none">Edit VIP Pack Plan</h4>
                      <p className="font-mono text-[10px] text-ink-mute mt-0.5">
                        {isVipActive
                          ? `Active: ${formatPlanName(user?.subscriptionPlan, plans)}`
                          : 'Currently Free Member'}
                      </p>
                    </div>
                  </div>
                  {isVipActive && (
                    <span className="badge-amber !text-[9px] !py-0.5 !px-2">Active</span>
                  )}
                </div>

                {/* Plan Grid */}
                <div className="grid grid-cols-2 gap-[2.5vw] sm:gap-2 [&>*]:min-w-0">
                  {plans.map((p) => {
                    const selected = selectedPlanId === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setSelectedPlanId(p.id);
                          if (p.id === 'lifetime') {
                            setCustomExpiry('');
                          } else {
                            const next = new Date();
                            next.setDate(next.getDate() + (Number(p.durationDays) || 30));
                            setCustomExpiry(toDateInputValue(next));
                          }
                        }}
                        className={`text-left p-[3vw] sm:p-2.5 border-2 rounded-[2px] transition-all min-w-0 ${
                          selected
                            ? 'bg-amber-100 border-ink shadow-hard-sm'
                            : 'bg-paper-50 border-ink/30 hover:border-ink'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-bold text-xs text-ink truncate">{p.name}</span>
                          {selected && <CheckCircle className="w-3.5 h-3.5 text-amber-700 shrink-0" weight="fill" />}
                        </div>
                        <div className="flex items-center justify-between mt-1 font-mono text-[10px] text-ink-mute">
                          <span>{p.durationDays > 0 ? `${p.durationDays}d` : 'Permanent'}</span>
                          <strong className="text-ink">{p.price > 0 ? `₹${p.price}` : 'Free'}</strong>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Optional Custom Expiry Date */}
                {selectedPlanId !== 'lifetime' && (
                  <div className="flex flex-col sm:flex-row sm:items-center gap-[2vw] sm:gap-2 min-w-0">
                    <label className="text-[10px] font-mono uppercase font-bold text-ink-mute shrink-0">
                      Expiry Date:
                    </label>
                    <input
                      type="date"
                      value={customExpiry}
                      onChange={(e) => setCustomExpiry(e.target.value)}
                      className="input !py-1.5 !text-base sm:!text-xs font-mono flex-1 min-w-0"
                    />
                  </div>
                )}

                {/* Actions */}
                <div className="mt-auto pt-1 flex flex-col sm:flex-row gap-2">
                  <button
                    type="button"
                    onClick={handleSaveVipPlan}
                    disabled={savingVip || user?.isDeleted}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 border-2 border-ink bg-amber-400 hover:bg-amber-300 text-ink px-3 py-2 max-lg:px-[4vw] max-lg:py-[3vw] text-xs font-bold uppercase tracking-wider rounded-[2px] shadow-hard-sm disabled:opacity-50"
                  >
                    <CrownSimple className="w-4 h-4" weight="fill" />
                    {savingVip ? 'Updating...' : isVipActive ? 'Update VIP Plan' : 'Grant VIP Plan'}
                  </button>

                  {isVipActive && !confirmRevokeOpen && (
                    <button
                      type="button"
                      onClick={() => setConfirmRevokeOpen(true)}
                      disabled={savingVip}
                      className="inline-flex items-center justify-center gap-1.5 border-2 border-red-700 bg-red-50 hover:bg-red-600 text-red-700 hover:text-white px-3 py-2 max-lg:px-[4vw] max-lg:py-[3vw] text-xs font-bold uppercase tracking-wider rounded-[2px] shadow-hard-sm transition-colors"
                    >
                      <ShieldSlash className="w-4 h-4" weight="bold" />
                      Revoke VIP
                    </button>
                  )}
                </div>

                {isVipActive && confirmRevokeOpen && (
                  <div className="p-[3vw] sm:p-2.5 bg-red-50 border-2 border-red-700 flex flex-wrap items-center justify-between gap-2 min-w-0">
                    <span className="text-[11px] font-bold text-red-900">
                      Revoke VIP immediately?
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                      <button
                        type="button"
                        onClick={() => setConfirmRevokeOpen(false)}
                        className="px-[3vw] py-[2vw] sm:px-2 sm:py-1 text-[10px] font-bold uppercase border border-ink bg-white text-ink whitespace-nowrap"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleRevokeVip}
                        disabled={savingVip}
                        className="px-[3vw] py-[2vw] sm:px-2.5 sm:py-1 text-[10px] font-bold uppercase border-2 border-red-900 bg-red-600 hover:bg-red-700 text-white whitespace-nowrap"
                      >
                        Confirm Revoke
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {!user?.isDeleted && (
              <div className={`border-2 p-[3.5vw] sm:p-4 space-y-3 transition-colors ${
                otpOverrideEnabled ? 'bg-violet-50 border-violet-700' : 'bg-white border-ink'
              }`}>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-8 h-8 bg-violet-200 border-2 border-ink flex items-center justify-center text-violet-900 shrink-0">
                      <Key className="w-4 h-4" weight="bold" />
                    </div>
                    <div className="min-w-0">
                      <h4 className="display text-sm text-ink leading-none flex flex-wrap items-center gap-1.5">
                        Permanent OTP Override
                        {user?.otpOverrideEnabled && (
                          <span className="px-1.5 py-0.5 text-[9px] font-mono font-bold uppercase bg-violet-700 text-white">
                            ACTIVE · SMS OFF
                          </span>
                        )}
                      </h4>
                      <p className="text-[11px] text-ink-mute mt-0.5">
                        When enabled, no SMS OTP is sent to this user. They sign in with the permanent 6-digit code below.
                      </p>
                    </div>
                  </div>

                  <label className="flex items-center gap-2 text-xs font-bold uppercase text-ink cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={otpOverrideEnabled}
                      onChange={(e) => setOtpOverrideEnabled(e.target.checked)}
                      className="w-4 h-4 accent-violet-700"
                    />
                    {otpOverrideEnabled ? 'Enabled' : 'Disabled'}
                  </label>
                </div>

                {user?.otpOverrideEnabled && (
                  <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-white border-2 border-violet-700">
                    {user?.otpOverrideCode ? (
                      <>
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-mono text-[10px] font-bold uppercase text-violet-900">
                            Current OTP:
                          </span>
                          <span className="font-mono text-base font-extrabold tracking-[0.25em] text-ink select-all">
                            {user.otpOverrideCode}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(user.otpOverrideCode).catch(() => {});
                            setCopiedOtp(true);
                            setTimeout(() => setCopiedOtp(false), 1800);
                            toast.success('Permanent OTP copied');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[10px] font-mono font-bold uppercase border-2 border-ink bg-violet-100 hover:bg-violet-700 hover:text-white text-violet-900 rounded-[2px] transition-colors shrink-0"
                        >
                          {copiedOtp ? <Check className="w-3 h-3" weight="bold" /> : <Copy className="w-3 h-3" weight="bold" />}
                          {copiedOtp ? 'Copied' : 'Copy'}
                        </button>
                      </>
                    ) : (
                      <p className="text-[11px] font-mono text-amber-800">
                        This OTP was saved before display support — enter &amp; save your 6-digit OTP once below to display it here.
                      </p>
                    )}
                  </div>
                )}

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  {otpOverrideEnabled && (
                    <div className="relative flex-1 min-w-0">
                      <ShieldCheck className="w-4 h-4 text-violet-700 absolute left-3 top-2.5 pointer-events-none" weight="fill" />
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={permanentOtp}
                        onChange={(e) => setPermanentOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder={user?.otpOverrideEnabled ? 'Leave blank to keep current OTP or enter new 6 digits' : 'Enter 6-digit permanent OTP'}
                        className="input pl-9 !py-2 font-mono font-bold text-xs tracking-widest"
                      />
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={handleSaveOtpOverride}
                    disabled={savingOtpOverride}
                    className="btn-primary text-xs px-4 py-2 shrink-0 flex items-center justify-center gap-1.5"
                  >
                    <Key className="w-3.5 h-3.5" weight="bold" />
                    {savingOtpOverride
                      ? 'Saving...'
                      : otpOverrideEnabled
                      ? user?.otpOverrideEnabled && !permanentOtp
                        ? 'Keep Active'
                        : 'Save OTP Override'
                      : 'Disable Override'}
                  </button>
                </div>

                {user?.otpOverrideUpdatedAt && (
                  <p className="font-mono text-[10px] text-ink-mute">
                    Last updated {formatDateTime(user.otpOverrideUpdatedAt)} {user.otpOverrideUpdatedBy ? `by ${user.otpOverrideUpdatedBy}` : ''}
                  </p>
                )}
              </div>
            )}

            {onDeleteUser && user && (
              <div className="bg-red-50/70 border-2 border-red-700 p-[3.5vw] sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-bold uppercase tracking-wider text-red-900 flex items-center gap-1.5">
                    <Trash className="w-4 h-4 text-red-700" weight="bold" /> Danger Zone
                  </p>
                  <p className="text-[11px] text-red-800 mt-0.5">
                    Permanently delete this user account, creations, credit logs, and reports. This cannot be undone.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteUser(user)}
                  className="btn-danger text-xs px-4 py-2 shrink-0 flex items-center justify-center gap-1.5 w-full sm:w-auto"
                >
                  <Trash className="w-3.5 h-3.5" weight="bold" /> Delete User
                </button>
              </div>
            )}

            {/* Detail Tabs */}
            <div className="bg-white border-2 border-ink overflow-hidden">
              <div className="flex overflow-x-auto border-b-2 border-ink bg-paper-100">
                {tabs.map((tab) => {
                  const Icon = tab.icon;
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`px-[3.5vw] py-[2.8vw] sm:px-3.5 sm:py-2.5 text-[clamp(10px,3vw,11px)] sm:text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5 border-r border-ink/20 whitespace-nowrap transition-colors shrink-0 ${
                        active ? 'bg-ink text-flame-400' : 'text-ink-mute hover:text-ink hover:bg-paper-200'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" weight={active ? 'fill' : 'duotone'} />
                      {tab.label}
                      <span
                        className={`px-1.5 py-0.2 text-[9px] font-mono rounded-[2px] ${
                          active ? 'bg-flame-500 text-ink' : 'bg-paper-200 text-ink'
                        }`}
                      >
                        {tab.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="p-[3.5vw] sm:p-4 min-w-0">
                {loading ? (
                  <div className="py-[8vw] sm:py-10 text-center font-mono text-xs text-ink-mute">
                    Loading full user history...
                  </div>
                ) : activeTab === 'purchases' ? (
                  purchases.length === 0 ? (
                    <p className="text-xs text-ink-mute text-center py-[8vw] sm:py-8">No purchases recorded for this user.</p>
                  ) : (
                    <div className="overflow-x-auto max-w-full">
                      <table className="w-full min-w-[560px] sm:min-w-0 text-xs border-collapse">
                        <thead>
                          <tr className="bg-paper-100 border-b-2 border-ink text-left font-mono text-[10px] uppercase tracking-wider text-ink">
                            <th className="py-2 px-2.5">Item / Plan</th>
                            <th className="py-2 px-2.5">Amount</th>
                            <th className="py-2 px-2.5">Provider</th>
                            <th className="py-2 px-2.5">Status</th>
                            <th className="py-2 px-2.5">Date</th>
                            <th className="py-2 px-2.5 text-right">Invoice</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-ink/10">
                          {purchases.map((p) => {
                            const meta = resolveInvoiceMeta(p);
                            return (
                              <tr key={p._id} className="hover:bg-paper-50">
                                <td className="py-2.5 px-2.5">
                                  <p className="font-bold text-ink truncate max-w-[36vw] sm:max-w-none">{meta.itemTitle}</p>
                                  <p className="font-mono text-[10px] text-ink-mute break-all">
                                    {p.transactionId || p.orderId || '—'}
                                  </p>
                                </td>
                                <td className="py-2.5 px-2.5 font-mono font-bold text-glow-700 whitespace-nowrap">
                                  {p.amount > 0 ? `₹${p.amount}` : 'Free'}
                                </td>
                                <td className="py-2.5 px-2.5 whitespace-nowrap">
                                  <span className="badge-muted !text-[9px] !py-0.5 !px-1.5">
                                    {formatProvider(p.paymentProvider)}
                                  </span>
                                </td>
                                <td className="py-2.5 px-2.5 whitespace-nowrap">
                                  <span
                                    className={`${
                                      p.status === 'successful'
                                        ? 'badge-success'
                                        : p.status === 'pending'
                                        ? 'badge-amber'
                                        : 'badge-red'
                                    } !text-[9px] !py-0.5 !px-1.5`}
                                  >
                                    {p.status}
                                  </span>
                                </td>
                                <td className="py-2.5 px-2.5 font-mono text-[10px] text-ink-mute whitespace-nowrap">
                                  {formatDateTime(p.createdAt)}
                                </td>
                                <td className="py-2.5 px-2.5 text-right">
                                  <button
                                    type="button"
                                    onClick={() => setInvoicePurchase(p)}
                                    className="inline-flex items-center gap-1 border-2 border-ink bg-paper-50 hover:bg-flame-500 hover:text-white px-2 py-1 max-lg:px-[3vw] max-lg:py-[2.4vw] text-[10px] font-bold uppercase tracking-wider whitespace-nowrap"
                                  >
                                    <Receipt className="w-3 h-3" weight="duotone" /> Invoice
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )
                ) : activeTab === 'credits' ? (
                  creditTransactions.length === 0 ? (
                    <p className="text-xs text-ink-mute text-center py-[8vw] sm:py-8">No credit transactions recorded yet.</p>
                  ) : (
                    <div className="divide-y divide-ink/10">
                      {creditTransactions.map((tx) => {
                        const isCredit = tx.type === 'credit';
                        return (
                          <div key={tx._id} className="py-2.5 flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-bold text-xs text-ink">{tx.title || tx.reason}</span>
                                <span className="font-mono text-[9px] uppercase px-1.5 py-0.5 bg-paper-100 border border-ink/20 text-ink-mute">
                                  {String(tx.reason || '').replace(/_/g, ' ')}
                                </span>
                              </div>
                              {tx.description && (
                                <p className="text-[11px] text-ink-mute mt-0.5">{tx.description}</p>
                              )}
                              <p className="font-mono text-[10px] text-ink-mute mt-0.5 flex items-center gap-1">
                                <Clock className="w-3 h-3" /> {formatDateTime(tx.createdAt)} · Balance after: <strong className="text-ink">{tx.balanceAfter}</strong>
                              </p>
                            </div>
                            <span
                              className={`font-mono font-bold text-sm shrink-0 tabular-nums ${
                                isCredit ? 'text-emerald-700' : 'text-red-600'
                              }`}
                            >
                              {isCredit ? `+${tx.amount}` : `−${tx.amount}`}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )
                ) : activeTab === 'creations' ? (
                  creations.length === 0 ? (
                    <p className="text-xs text-ink-mute text-center py-[8vw] sm:py-8">No creations generated yet.</p>
                  ) : (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-ink-mute">
                        <span>
                          Showing <strong className="text-ink">{creations.length}</strong> of{' '}
                          <strong className="text-ink">{totalCreationsAvailable}</strong> creations
                          {metrics.totalAiCreations > 0 && ` (${metrics.totalAiCreations} AI)`}
                        </span>
                        <span>Click any card to preview</span>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-[2.5vw] sm:gap-3 [&>*]:min-w-0">
                        {creations.map((c) => {
                          const meta = getCreationMeta(c);
                          const cardKey = `${c.source || 'creation'}::${c._id}`;
                          const isBroken = Boolean(brokenCreationIds[cardKey]) || !meta.mediaUrl;
                          const previewData = {
                            url: meta.mediaUrl,
                            fallbackThumb: meta.fallbackThumb,
                            isVideo: meta.isVideo,
                            isAi: meta.isAi,
                            format: meta.format,
                            title: meta.title,
                            userName: user?.name || meta.userName,
                            userPhone: user?.phoneNumber || meta.userPhone,
                            userDeleted: Boolean(user?.isDeleted),
                            createdAt: meta.creationDate,
                            creationId: c._id,
                            editedText: meta.editedText,
                            source: c.source || 'creation',
                          };
                          return (
                            <button
                              key={cardKey}
                              type="button"
                              onClick={() => setPreviewCreation(previewData)}
                              className="text-left border-2 border-ink bg-paper-50 overflow-hidden hover:border-flame-500 hover:shadow-hard-sm transition-all cursor-pointer"
                            >
                              <div className="aspect-[9/12] bg-ink relative flex items-center justify-center overflow-hidden">
                                {!isBroken ? (
                                  meta.isVideo ? (
                                    <>
                                      <video
                                        src={meta.mediaUrl}
                                        poster={meta.fallbackThumb || undefined}
                                        preload="metadata"
                                        muted
                                        playsInline
                                        className="w-full h-full object-cover"
                                        onError={() =>
                                          setBrokenCreationIds((prev) => ({ ...prev, [cardKey]: true }))
                                        }
                                      />
                                      <span className="absolute bottom-1 right-1 px-1 py-0.5 bg-ink/85 text-paper-50 font-mono text-[8px] font-bold uppercase border border-paper-100/40 inline-flex items-center gap-0.5">
                                        <VideoCamera className="w-2.5 h-2.5 text-flame-400" weight="fill" /> Video
                                      </span>
                                    </>
                                  ) : (
                                    <img
                                      src={meta.mediaUrl}
                                      alt={meta.title}
                                      loading="lazy"
                                      className="w-full h-full object-cover"
                                      onError={() =>
                                        setBrokenCreationIds((prev) => ({ ...prev, [cardKey]: true }))
                                      }
                                    />
                                  )
                                ) : (
                                  <div className="text-paper-100 flex flex-col items-center gap-1 p-2 text-center">
                                    {meta.isVideo ? (
                                      <VideoCamera className="w-6 h-6 text-flame-400" />
                                    ) : (
                                      <ImageIcon className="w-6 h-6 text-paper-300" />
                                    )}
                                    <span className="font-mono text-[8.5px] uppercase">{meta.format || 'N/A'}</span>
                                  </div>
                                )}
                                {meta.isAi && (
                                  <span className="absolute top-1 left-1 px-1 py-0.5 bg-flame-500 text-ink font-mono text-[8px] font-bold uppercase border border-ink">
                                    AI
                                  </span>
                                )}
                                {meta.isRecoveredJob && (
                                  <span className="absolute top-1 right-1 px-1 py-0.5 bg-amber-300 text-ink font-mono text-[7.5px] font-bold uppercase border border-ink">
                                    Job
                                  </span>
                                )}
                              </div>
                              <div className="p-2">
                                <p className="text-[10px] font-bold text-ink truncate">{meta.title}</p>
                                <p className="text-[9px] font-mono text-ink-mute">{formatDateShort(meta.creationDate)}</p>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                      {hasMoreCreations && (
                        <div className="pt-1 flex justify-center">
                          <button
                            type="button"
                            onClick={handleLoadMoreCreations}
                            disabled={loadingMoreCreations}
                            className="btn-secondary !py-2 !px-4 !text-xs font-bold border-2 border-ink"
                          >
                            {loadingMoreCreations
                              ? 'Loading...'
                              : `Load More Creations (${totalCreationsAvailable - creations.length} remaining)`}
                          </button>
                        </div>
                      )}
                    </div>
                  )
                ) : activeTab === 'favorites' ? (
                  favorites.length === 0 ? (
                    <p className="text-xs text-ink-mute text-center py-[8vw] sm:py-8">No favorite templates saved.</p>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-[2.5vw] sm:gap-2.5 [&>*]:min-w-0">
                      {favorites.map((fav) => (
                        <div key={fav._id || fav} className="p-[2.8vw] sm:p-2.5 border-2 border-ink/20 bg-paper-50 flex items-center gap-2 min-w-0">
                          {fav?.thumbnail ? (
                            <img
                              src={resolveMediaUrl(fav.thumbnail)}
                              alt={fav?.name || 'Favorite'}
                              className="w-[9vw] max-w-9 min-w-8 aspect-[3/4] sm:w-9 sm:h-12 object-cover border border-ink shrink-0"
                            />
                          ) : (
                            <div className="w-[9vw] max-w-9 min-w-8 aspect-[3/4] sm:w-9 sm:h-12 bg-paper-200 border border-ink/30 flex items-center justify-center shrink-0">
                              <Heart className="w-4 h-4 text-ink-mute" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-ink truncate">{fav?.name || String(fav)}</p>
                            {fav?.accessType && (
                              <span className="font-mono text-[9px] uppercase text-ink-mute">{fav.accessType}</span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )
                ) : activeTab === 'reports' ? (
                  reports.length === 0 ? (
                    <p className="text-xs text-ink-mute text-center py-[8vw] sm:py-8">No issue reports or feedback submitted.</p>
                  ) : (
                    <div className="space-y-2.5">
                      {reports.map((r) => (
                        <div key={r._id} className="p-[3vw] sm:p-3 border-2 border-ink/20 bg-paper-50 space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-bold text-xs text-ink">{r.subject || r.category || r.type || 'Report'}</span>
                            <span className="badge-muted !text-[9px] !py-0.5 !px-1.5">{r.status || 'open'}</span>
                          </div>
                          <p className="text-xs text-ink-soft">{r.message || r.description || r.reason || '—'}</p>
                          <p className="font-mono text-[10px] text-ink-mute">{formatDateTime(r.createdAt)}</p>
                        </div>
                      ))}
                    </div>
                  )
                ) : (
                  <div className="space-y-2">
                    {deletionLogs.map((log) => (
                      <div key={log._id} className="p-[3vw] sm:p-3 border-2 border-rose-500/40 bg-rose-50/50 text-xs min-w-0 break-words">
                        <p className="font-bold text-rose-900">{log.reason || 'Account deleted'}</p>
                        <p className="font-mono text-[10px] text-ink-mute mt-1">
                          Via: {log.deletedVia || 'app'} · {formatDateTime(log.createdAt)}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {invoicePurchase && (
        <InvoiceModal purchase={invoicePurchase} onClose={() => setInvoicePurchase(null)} />
      )}
      {previewCreation && (
        <MediaPreviewModal previewMedia={previewCreation} onClose={() => setPreviewCreation(null)} />
      )}
    </ModalPortal>
  );
}

