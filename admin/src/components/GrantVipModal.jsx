import React, { useState, useEffect } from 'react';
import ModalPortal from './ModalPortal';
import API from '../services/api';
import { useToast } from '../context/ToastContext';
import { BRAND } from '../config/brand';
import {
  Crown,
  CheckCircle,
  X,
  WarningCircle,
  ShieldSlash,
  Sparkle,
  CalendarCheck,
  EnvelopeSimple,
  ArrowsLeftRight,
} from '@phosphor-icons/react';

const FALLBACK_PLANS = [
  { id: '7days', name: '7 Days Access', price: 29, durationDays: 7, badgeText: 'Quick Trial' },
  { id: '30days', name: '30 Days Access', price: 119, durationDays: 30, badgeText: 'Most Popular' },
  { id: '1year', name: '1 Year Access', price: 599, durationDays: 365, badgeText: 'Best Value' },
  { id: 'lifetime', name: 'Lifetime / Permanent VIP', price: 0, durationDays: 0, badgeText: 'Admin Grant' },
];

export default function GrantVipModal({ isOpen, user, onClose, onSuccess }) {
  const { toast } = useToast();
  const [plans, setPlans] = useState(FALLBACK_PLANS);
  const [selectedPlanId, setSelectedPlanId] = useState('30days');
  const [mode, setMode] = useState('revoke'); // 'revoke' | 'switch' (used when user is already VIP)
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setMode('revoke');
    const fetchPricing = async () => {
      try {
        const res = await API.get('/admin/pricing');
        if (res.data?.success && res.data?.data?.plans?.length) {
          const active = res.data.data.plans.filter((p) => p.isActive !== false);
          const hasLifetime = active.some((p) => p.id === 'lifetime');
          const combined = hasLifetime
            ? active
            : [
                ...active,
                {
                  id: 'lifetime',
                  name: 'Lifetime / Permanent VIP',
                  price: 0,
                  durationDays: 0,
                  badgeText: 'Admin Grant',
                },
              ];
          setPlans(combined);
          if (user?.subscriptionPlan && combined.some((p) => p.id === user.subscriptionPlan)) {
            setSelectedPlanId(user.subscriptionPlan);
          } else {
            setSelectedPlanId(combined[0]?.id || '30days');
          }
        }
      } catch (e) {
        // Fallback to static defaults
      }
    };
    fetchPricing();
  }, [isOpen, user?.subscriptionPlan]);

  if (!isOpen || !user) return null;

  const isAlreadyVip = Boolean(user.isPremium && user.subscriptionStatus === 'active');
  const isRevoking = isAlreadyVip && mode === 'revoke';
  const selectedPlan = plans.find((p) => p.id === selectedPlanId) || plans[0];

  const calculateExpiry = () => {
    if (!selectedPlan || selectedPlan.durationDays === 0 || selectedPlan.id === 'lifetime') {
      return 'Permanent (No Expiry)';
    }
    const d = new Date();
    d.setDate(d.getDate() + Number(selectedPlan.durationDays));
    return d.toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  };

  const handleSubmit = async () => {
    setSubmitting(true);
    try {
      const payload = isRevoking
        ? { action: 'revoke' }
        : {
            action: 'grant',
            planId: selectedPlan.id,
            durationDays: selectedPlan.durationDays,
          };
      const res = await API.put(`/admin/users/${user._id}/toggle-vip`, payload);
      if (res.data?.success) {
        toast.success(
          res.data.message || (isRevoking ? 'VIP membership revoked' : 'VIP membership updated')
        );
        onSuccess && onSuccess();
        onClose();
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update VIP status');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-[110] flex items-center justify-center p-[2.5vw] sm:p-4 bg-ink/75 backdrop-blur-sm animate-fade-in"
        onClick={() => !submitting && onClose()}
      >
        <div
          className="modal-card w-full max-w-lg bg-paper-50 border-2 border-ink shadow-hard-lg overflow-hidden flex flex-col max-h-[92vh] max-lg:max-h-[95dvh]"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div
            className={`flex items-center justify-between gap-3 p-[4vw] sm:p-5 border-b-2 border-ink shrink-0 ${
              isRevoking ? 'bg-red-600 text-white' : 'bg-ink text-paper-50'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={`w-[10vw] h-[10vw] max-w-10 max-h-10 min-w-9 min-h-9 sm:w-10 sm:h-10 border-2 flex items-center justify-center shrink-0 ${
                  isRevoking
                    ? 'bg-white text-red-600 border-red-900'
                    : 'bg-amber-400 text-ink border-paper-100'
                }`}
              >
                {isRevoking ? (
                  <ShieldSlash className="w-5 h-5" weight="bold" />
                ) : (
                  <Crown className="w-5 h-5" weight="fill" />
                )}
              </div>
              <div className="min-w-0">
                <h3 className="display font-bold text-[clamp(14px,4.4vw,16px)] sm:text-lg leading-tight truncate">
                  {isRevoking
                    ? 'Revoke VIP Membership'
                    : isAlreadyVip
                    ? 'Switch VIP Plan'
                    : 'Grant VIP Membership Pack'}
                </h3>
                <p
                  className={`font-mono text-[10px] uppercase tracking-wider mt-0.5 truncate ${
                    isRevoking ? 'text-red-100' : 'text-paper-100/75'
                  }`}
                >
                  {user.name || BRAND.defaultUserName} · {user.email || 'No email'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="p-[2.4vw] sm:p-1.5 hover:bg-white/15 border-2 border-transparent hover:border-white/40 transition-all shrink-0"
              aria-label="Close modal"
            >
              <X className="w-4 h-4" weight="bold" />
            </button>
          </div>

          {/* Mode Toggle for Already-VIP Users */}
          {isAlreadyVip && (
            <div className="grid grid-cols-2 border-b-2 border-ink divide-x-2 divide-ink shrink-0">
              <button
                type="button"
                onClick={() => setMode('revoke')}
                className={`py-[3vw] sm:py-2.5 text-[clamp(11px,3vw,12px)] sm:text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 whitespace-nowrap min-w-0 transition-colors ${
                  mode === 'revoke'
                    ? 'bg-red-50 text-red-700'
                    : 'bg-paper-100 text-ink-mute hover:text-ink'
                }`}
              >
                <ShieldSlash className="w-3.5 h-3.5" weight="bold" /> Revoke VIP
              </button>
              <button
                type="button"
                onClick={() => setMode('switch')}
                className={`py-[3vw] sm:py-2.5 text-[clamp(11px,3vw,12px)] sm:text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 whitespace-nowrap min-w-0 transition-colors ${
                  mode === 'switch'
                    ? 'bg-amber-100 text-ink'
                    : 'bg-paper-100 text-ink-mute hover:text-ink'
                }`}
              >
                <ArrowsLeftRight className="w-3.5 h-3.5" weight="bold" /> Change Plan
              </button>
            </div>
          )}

          {/* Body */}
          <div className="p-[4vw] sm:p-5 overflow-y-auto space-y-[4vw] sm:space-y-4 min-w-0">
            {isRevoking ? (
              <div className="space-y-4">
                <div className="p-[4vw] sm:p-4 bg-red-50 border-2 border-red-700 shadow-hard-sm space-y-2 min-w-0">
                  <p className="text-[clamp(11px,3.2vw,12px)] sm:text-xs font-bold uppercase tracking-wider text-red-800 flex items-center gap-1.5">
                    <WarningCircle className="w-4 h-4 text-red-600 shrink-0" weight="fill" />
                    Immediate Entitlement Removal
                  </p>
                  <p className="text-[clamp(11px,3.2vw,12px)] sm:text-xs text-red-950 leading-relaxed">
                    This will immediately downgrade the user to a <strong>Free Member</strong> and lock premium template downloads &amp; shares until they hold an active subscription again.
                  </p>
                </div>

                <div className="bg-white border-2 border-ink p-[3.5vw] sm:p-3.5 space-y-2.5 min-w-0">
                  <div className="flex items-center gap-[3vw] sm:gap-3 pb-2.5 border-b border-ink/15 min-w-0">
                    <div className="w-[10vw] h-[10vw] max-w-10 max-h-10 min-w-9 min-h-9 sm:w-10 sm:h-10 rounded-full bg-ink text-flame-400 border-2 border-ink flex items-center justify-center font-display font-bold shrink-0">
                      {(user.name || 'U').substring(0, 1).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <p className="font-bold text-sm text-ink truncate">
                        {user.name || BRAND.defaultUserName}
                      </p>
                      <p className="font-mono text-[11px] text-ink-mute flex items-center gap-1">
                        <EnvelopeSimple className="w-3 h-3 shrink-0" /> {user.email || 'No email'}
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-[3vw] sm:gap-2 text-xs [&>*]:min-w-0">
                    <div>
                      <span className="font-mono text-[10px] uppercase text-ink-mute block">Current Plan</span>
                      <span className="inline-flex items-center gap-1 font-bold text-amber-800 bg-amber-100 border border-amber-600/50 px-2 py-0.5 mt-0.5">
                        <Crown className="w-3 h-3" weight="fill" />
                        {user.subscriptionPlan || 'Active VIP'}
                      </span>
                    </div>
                    <div>
                      <span className="font-mono text-[10px] uppercase text-ink-mute block">Current Expiry</span>
                      <span className="font-mono font-bold text-ink mt-1 block">
                        {user.subscriptionExpiresAt
                          ? new Date(user.subscriptionExpiresAt).toLocaleDateString('en-IN', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                            })
                          : 'Lifetime'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-[4vw] sm:space-y-3.5 min-w-0">
                <div className="min-w-0">
                  <label className="label block text-[10px] text-ink uppercase mb-2">
                    {isAlreadyVip ? 'Select New VIP Pack Plan' : 'Select VIP Membership Pack to Grant'}
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-[2.5vw] sm:gap-2.5 [&>*]:min-w-0">
                    {plans.map((p) => {
                      const isSelected = selectedPlanId === p.id;
                      return (
                        <button
                          type="button"
                          key={p.id}
                          onClick={() => setSelectedPlanId(p.id)}
                          className={`text-left cursor-pointer p-[3.5vw] sm:p-3 border-2 transition-all relative rounded-[2px] min-w-0 ${
                            isSelected
                              ? 'bg-amber-100 border-ink shadow-hard-sm'
                              : 'bg-white border-ink/30 hover:border-ink hover:bg-paper-100'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-1 mb-1">
                            <span className="font-bold text-xs text-ink leading-tight">
                              {p.name}
                            </span>
                            {isSelected && (
                              <CheckCircle className="w-4 h-4 text-amber-700 shrink-0" weight="fill" />
                            )}
                          </div>
                          <div className="flex items-center justify-between text-[11px] mt-2">
                            <span className="font-mono text-ink-mute">
                              {p.durationDays > 0 ? `${p.durationDays} Days` : 'Lifetime'}
                            </span>
                            <span className="font-bold font-mono text-glow-700 text-xs">
                              {p.price > 0 ? `₹${p.price}` : 'Free'}
                            </span>
                          </div>
                          {p.badgeText && (
                            <span className="inline-block mt-2 text-[9px] font-bold uppercase tracking-wider bg-ink text-flame-400 px-1.5 py-0.5 border border-ink">
                              {p.badgeText}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Grant Summary Preview */}
                <div className="p-[3.5vw] sm:p-3 bg-white border-2 border-ink space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[clamp(11px,3.2vw,12px)] sm:text-xs min-w-0">
                    <span className="text-ink-mute font-medium flex items-center gap-1.5">
                      <Sparkle className="w-3.5 h-3.5 text-amber-600 shrink-0" weight="fill" /> Pack:
                    </span>
                    <strong className="text-ink font-bold text-right break-words max-w-[58vw] sm:max-w-none">{selectedPlan?.name}</strong>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[clamp(11px,3.2vw,12px)] sm:text-xs min-w-0">
                    <span className="text-ink-mute font-medium flex items-center gap-1.5">
                      <CalendarCheck className="w-3.5 h-3.5 text-glow-600 shrink-0" weight="bold" /> Access Valid Until:
                    </span>
                    <strong className="text-ink font-mono font-bold text-right">{calculateExpiry()}</strong>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Footer Actions */}
          <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-[3vw] sm:gap-2.5 p-[4vw] sm:p-5 border-t-2 border-ink bg-paper-100 shrink-0">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="btn-secondary !py-2 !px-4 text-xs w-full sm:w-auto"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              disabled={submitting}
              className={`inline-flex items-center justify-center gap-1.5 text-xs px-4 py-2 max-lg:py-[3vw] max-lg:px-[4vw] font-bold uppercase tracking-wider border-2 border-ink rounded-[2px] shadow-hard-sm transition-all disabled:opacity-50 w-full sm:w-auto whitespace-nowrap ${
                isRevoking
                  ? 'bg-red-600 text-white hover:bg-red-700'
                  : 'bg-amber-400 text-ink hover:bg-amber-300'
              }`}
            >
              {isRevoking ? (
                <ShieldSlash className="w-4 h-4" weight="bold" />
              ) : (
                <Crown className="w-4 h-4" weight="fill" />
              )}
              {submitting
                ? 'Processing...'
                : isRevoking
                ? 'Confirm Revoke VIP'
                : isAlreadyVip
                ? 'Update VIP Plan'
                : 'Grant VIP Pass'}
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
