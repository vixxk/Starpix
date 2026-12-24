import React, { useState } from 'react';
import ModalPortal from './ModalPortal';
import API from '../services/api';
import { useToast } from '../context/ToastContext';
import { X, UserPlus, EnvelopeSimple, CrownSimple, Coins } from '@phosphor-icons/react';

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
  const [email, setEmail] = useState('');
  const [credits, setCredits] = useState('0');
  const [grantVip, setGrantVip] = useState(false);
  const [planId, setPlanId] = useState('30days');

  if (!isOpen) return null;

  const reset = () => {
    setName('');
    setEmail('');
    setCredits('0');
    setGrantVip(false);
    setPlanId('30days');
  };

  const handleClose = () => {
    if (saving) return;
    reset();
    onClose?.();
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      toast.error('Please enter a valid email address.');
      return;
    }

    setSaving(true);
    try {
      const res = await API.post('/admin/users', {
        name: name.trim(),
        email: trimmedEmail,
        credits: Math.max(0, Math.floor(Number(credits) || 0)),
        grantVip,
        planId,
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
                  Admin Provisioning (Google Email)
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

            {/* Email & Initial Credits */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="field-label !text-[10px] mb-1 flex items-center gap-1">
                  <EnvelopeSimple className="w-3 h-3 text-flame-600" weight="bold" /> Google Email *
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="user@gmail.com"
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

            <p className="text-[11px] text-ink-mute bg-paper-100 border border-ink/20 px-3 py-2">
              The user will link to this pre-provisioned account automatically when they sign in with Google using the same email address.
            </p>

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
