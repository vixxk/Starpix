import React, { useState } from 'react';
import ModalPortal from './ModalPortal';
import API from '../services/api';
import { useToast } from '../context/ToastContext';
import { X, UserPlus, Key, CrownSimple, Coins, ShieldCheck } from '@phosphor-icons/react';

const PLAN_OPTIONS = [
  { id: '7days', label: '7 Days Pass' },
  { id: '30days', label: '30 Days Pass' },
  { id: '1year', label: '1 Year Pass' },
  { id: 'lifetime', label: 'Lifetime VIP' },
];

export default function CreateUserModal({ isOpen, onClose, onCreated }) {
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState('');
  const [countryCode, setCountryCode] = useState('+91');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [email, setEmail] = useState('');
  const [credits, setCredits] = useState('0');
  const [grantVip, setGrantVip] = useState(false);
  const [planId, setPlanId] = useState('30days');
  const [otpOverrideEnabled, setOtpOverrideEnabled] = useState(false);
  const [permanentOtp, setPermanentOtp] = useState('');

  if (!isOpen) return null;

  const reset = () => {
    setName('');
    setCountryCode('+91');
    setPhoneNumber('');
    setEmail('');
    setCredits('0');
    setGrantVip(false);
    setPlanId('30days');
    setOtpOverrideEnabled(false);
    setPermanentOtp('');
  };

  const handleClose = () => {
    if (saving) return;
    reset();
    onClose?.();
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const digits = phoneNumber.replace(/\D/g, '');
    if (digits.length < 7 || digits.length > 15) {
      toast.error('Please enter a valid mobile number (7–15 digits).');
      return;
    }
    if (otpOverrideEnabled && !/^\d{6}$/.test(permanentOtp.trim())) {
      toast.error('Permanent OTP must be exactly 6 digits.');
      return;
    }

    setSaving(true);
    try {
      const res = await API.post('/admin/users', {
        name: name.trim(),
        countryCode: countryCode.trim() || '+91',
        phoneNumber: digits,
        email: email.trim(),
        credits: Math.max(0, Math.floor(Number(credits) || 0)),
        grantVip,
        planId,
        otpOverrideEnabled,
        permanentOtp: otpOverrideEnabled ? permanentOtp.trim() : '',
      });
      if (res.data?.success) {
        toast.success(res.data.message || 'User account created');
        reset();
        onCreated?.(res.data.data);
        onClose?.();
      }
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to create user account');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-[100] flex items-center justify-center p-[3vw] bg-ink/70 backdrop-blur-sm animate-fade-in"
        onClick={handleClose}
      >
        <div
          className="bg-paper-50 border-2 border-ink shadow-hard-lg w-[95vw] sm:w-full max-w-lg max-h-[92dvh] overflow-y-auto animate-scale-up"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-3 p-[4vw] sm:p-4 border-b-2 border-ink bg-paper-100 sticky top-0 z-10">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 bg-flame-500 border-2 border-ink flex items-center justify-center text-ink shrink-0 shadow-hard-sm">
                <UserPlus className="w-5 h-5" weight="bold" />
              </div>
              <div className="min-w-0">
                <h3 className="display text-base text-ink leading-none">Create User Account</h3>
                <p className="font-mono text-[10px] text-ink-mute uppercase tracking-wider mt-0.5">
                  Admin Provisioning
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleClose}
              className="p-1.5 text-ink hover:bg-paper-200 border-2 border-transparent hover:border-ink shrink-0"
              aria-label="Close"
            >
              <X className="w-4 h-4" weight="bold" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="p-[4vw] sm:p-5 space-y-4">
            {/* Name */}
            <div>
              <label className="field-label !text-[10px] mb-1">Full Name</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Demo Reviewer"
                className="input !py-2 text-xs"
              />
            </div>

            {/* Phone */}
            <div className="grid grid-cols-12 gap-2">
              <div className="col-span-4 sm:col-span-3">
                <label className="field-label !text-[10px] mb-1">Code</label>
                <input
                  type="text"
                  value={countryCode}
                  onChange={(e) => setCountryCode(e.target.value)}
                  placeholder="+91"
                  className="input !py-2 font-mono text-xs"
                />
              </div>
              <div className="col-span-8 sm:col-span-9">
                <label className="field-label !text-[10px] mb-1">Mobile Number *</label>
                <input
                  type="tel"
                  required
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value.replace(/\D/g, ''))}
                  placeholder="10-digit phone number"
                  className="input !py-2 font-mono text-xs"
                />
              </div>
            </div>

            {/* Email & Initial Credits */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="field-label !text-[10px] mb-1">Email (optional)</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="user@example.com"
                  className="input !py-2 text-xs"
                />
              </div>
              <div>
                <label className="field-label !text-[10px] mb-1 flex items-center gap-1">
                  <Coins className="w-3 h-3 text-sky-700" weight="fill" /> Initial AI Credits
                </label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={credits}
                  onChange={(e) => setCredits(e.target.value)}
                  className="input !py-2 font-mono font-bold text-xs"
                />
              </div>
            </div>

            {/* Grant VIP Toggle */}
            <div className="p-3 bg-white border-2 border-ink/30 space-y-2.5">
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span className="flex items-center gap-2 text-xs font-bold uppercase text-ink">
                  <CrownSimple className="w-4 h-4 text-amber-600" weight="fill" /> Grant VIP Membership
                </span>
                <input
                  type="checkbox"
                  checked={grantVip}
                  onChange={(e) => setGrantVip(e.target.checked)}
                  className="w-4 h-4 accent-amber-500"
                />
              </label>
              {grantVip && (
                <select
                  value={planId}
                  onChange={(e) => setPlanId(e.target.value)}
                  className="select !py-2 text-xs w-full"
                >
                  {PLAN_OPTIONS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* Permanent OTP Override Toggle */}
            <div
              className={`p-3.5 border-2 space-y-2.5 transition-colors ${
                otpOverrideEnabled ? 'bg-violet-50 border-violet-700' : 'bg-white border-ink/30'
              }`}
            >
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span className="flex items-center gap-2 text-xs font-bold uppercase text-ink">
                  <Key className="w-4 h-4 text-violet-700" weight="bold" /> Permanent OTP Override
                </span>
                <input
                  type="checkbox"
                  checked={otpOverrideEnabled}
                  onChange={(e) => setOtpOverrideEnabled(e.target.checked)}
                  className="w-4 h-4 accent-violet-700"
                />
              </label>
              <p className="text-[11px] text-ink-mute">
                When enabled, <strong>no SMS OTP will be sent</strong> to this account. They can sign in using the permanent 6-digit OTP below (stored hashed).
              </p>
              {otpOverrideEnabled && (
                <div>
                  <label className="field-label !text-[10px] mb-1 flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3 text-violet-700" weight="fill" /> 6-Digit Permanent OTP *
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required={otpOverrideEnabled}
                    value={permanentOtp}
                    onChange={(e) => setPermanentOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="Enter 6 digits"
                    className="input !py-2 font-mono font-bold tracking-[0.35em] text-center text-sm"
                  />
                </div>
              )}
            </div>

            {/* Actions */}
            <div className="flex items-center justify-end gap-2 pt-2 border-t-2 border-ink/15">
              <button
                type="button"
                onClick={handleClose}
                disabled={saving}
                className="btn-secondary text-xs px-4 py-2"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="btn-primary text-xs px-4 py-2 flex items-center gap-1.5"
              >
                <UserPlus className="w-4 h-4" weight="bold" />
                {saving ? 'Creating...' : 'Create Account'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
}

