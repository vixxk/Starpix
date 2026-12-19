import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { BRAND } from '../config/brand';
import { Envelope, LockKey, ArrowRight, WarningCircle, Crown, Eye, EyeSlash, Stamp, CheckCircle } from '@phosphor-icons/react';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { admin, login, loading: authLoading } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (!authLoading && admin) {
      navigate('/', { replace: true });
    }
  }, [admin, authLoading, navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(email, password);
      navigate('/', { replace: true });
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to authenticate admin');
    } finally {
      setLoading(false);
    }
  };

  if (authLoading) {
    return (
      <div className="min-h-screen max-lg:min-h-dvh flex flex-col items-center justify-center bg-paper-50 gap-3 px-[4vw]">
        <div className="w-9 h-9 border-[3px] border-ink border-t-transparent rounded-full animate-spin" />
        <p className="text-[clamp(11px,3.2vw,12px)] sm:text-xs font-bold text-ink-mute tracking-wide uppercase text-center">Checking Session…</p>
      </div>
    );
  }

  if (admin) {
    return null;
  }

  return (
    <div className="min-h-screen max-lg:min-h-dvh bg-paper-50 flex items-center justify-center p-[4vw] sm:p-6 relative overflow-hidden">
      {/* Oversized watermark */}
      <span className="absolute -left-3 bottom-6 font-display text-[36vw] sm:text-[11rem] leading-none text-ink/[0.045] select-none pointer-events-none uppercase tracking-tight">
        {BRAND.name}
      </span>
      <span className="absolute right-4 top-4 max-lg:right-[3vw] max-lg:top-[3vw] label !text-ink/30">Control Room // v2.0</span>

      <div className="relative z-10 w-full max-w-4xl min-w-0">
        {/* Hard frame */}
        <div className="grid lg:grid-cols-2 border-2 border-ink bg-white shadow-hard-lg anim min-w-0">
          {/* FORM SIDE */}
          <div className="p-[6vw] sm:p-10 flex flex-col justify-center bg-white min-w-0">
            <div className="mb-[6vw] sm:mb-8 flex items-center gap-3 min-w-0">
              <img
                src={BRAND.logoPath}
                alt={`${BRAND.name} Logo`}
                className="w-[12vw] h-[12vw] max-w-12 max-h-12 min-w-10 min-h-10 sm:w-12 sm:h-12 border-2 border-ink shadow-hard-sm object-cover bg-white rounded-[2px] shrink-0"
              />
              <div className="min-w-0">
                <h1 className="display text-[clamp(20px,6vw,24px)] sm:text-2xl text-ink truncate">{BRAND.name}</h1>
              </div>
            </div>

            <h2 className="display text-[clamp(24px,8vw,30px)] sm:text-3xl text-ink leading-none mb-[3vw] sm:mb-3">
              Welcome Back,
              <span className="block text-flame-600">Commander.</span>
            </h2>
            <p className="text-[clamp(13px,3.8vw,14px)] sm:text-sm text-ink-soft mb-[6vw] sm:mb-8 leading-relaxed">
              Sign in to orchestrate status templates, campaigns, user entitlements &amp; revenue analytics.
            </p>

            {error && (
              <div className="mb-[5vw] sm:mb-6 p-[3.5vw] sm:p-3.5 bg-red-50 border-2 border-red-600 text-red-800 text-[clamp(11px,3.2vw,12px)] sm:text-xs font-semibold flex flex-wrap items-center gap-2 anim">
                <WarningCircle className="w-4 h-4 text-red-700 shrink-0" weight="duotone" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-[4vw] sm:space-y-4 min-w-0">
              <div className="min-w-0">
                <label className="field-label">Email Address</label>
                <div className="relative min-w-0">
                  <Envelope className="w-[18px] h-[18px] text-ink-mute absolute left-3.5 top-3 max-lg:top-[3.4vw] pointer-events-none" weight="duotone" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="input pl-11"
                    placeholder={BRAND.defaultAdminEmail}
                  />
                </div>
              </div>

              <div>
                <label className="field-label">Password</label>
                <div className="relative min-w-0">
                  <LockKey className="w-[18px] h-[18px] text-ink-mute absolute left-3.5 top-3 max-lg:top-[3.4vw] pointer-events-none" weight="duotone" />
                  <input
                    type={showPw ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="input pl-11 pr-11"
                    placeholder="••••••••"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw((s) => !s)}
                    className="absolute right-3.5 top-3 max-lg:top-[3.4vw] text-ink-mute hover:text-ink transition-colors p-1 -mr-1 -mt-1 sm:p-0 sm:mr-0 sm:mt-0"
                    tabIndex={-1}
                    aria-label="Toggle password visibility"
                  >
                    {showPw ? <EyeSlash className="w-[18px] h-[18px]" /> : <Eye className="w-[18px] h-[18px]" />}
                  </button>
                </div>
              </div>


              <button
                type="submit"
                disabled={loading}
                className="btn-primary w-full py-3.5 max-lg:py-[4vw] max-lg:mt-[3vw] mt-2 max-lg:text-[clamp(12px,3.6vw,14px)]"
              >
                <span>{loading ? 'Authenticating…' : 'Sign in to Control Room'}</span>
                <ArrowRight className="w-4 h-4" weight="bold" />
              </button>
            </form>
          </div>

          {/* WORKBENCH SLAB */}
          <div className="hidden lg:flex flex-col justify-between bg-ink text-paper-50 border-l-2 border-ink p-10 relative overflow-hidden">
            {/* Flame corner block */}
            <div className="absolute -right-10 -top-10 w-32 h-32 bg-flame-500" />
            <div className="absolute right-6 top-6 z-10 flex items-center gap-2">
              <Stamp className="w-4 h-4 text-white" weight="fill" />
              <span className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-white">Workbench · Live</span>
            </div>

            <div className="relative z-10 my-auto w-full">
              <div className="border-2 border-paper-50/50 bg-night-950 shadow-hard-white">
                <img
                  src="/hero-art.png"
                  alt={`${BRAND.name} Photo Status Studio`}
                  className="w-full h-52 object-cover object-center"
                />
                <div className="flex items-center justify-between px-3.5 py-2.5 border-t-2 border-paper-50/50">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-flame-300">
                    Status Studio v2.0
                  </span>
                  <span className="w-2.5 h-2.5 bg-flame-500 animate-pulse-dot" />
                </div>
              </div>

              <h3 className="display text-2xl text-paper-50 leading-tight mt-7">
                Status Creation Engine
                <span className="block text-flame-400">Loaded &amp; operational.</span>
              </h3>

              <ul className="grid grid-cols-1 gap-2 mt-5">
                {[
                  'Photo & Name Placement Controls',
                  'Strict Paywall & Entitlement Rules',
                  'Real-Time Revenue Telemetry',
                ].map((f) => (
                  <li
                    key={f}
                    className="flex items-center gap-2.5 bg-paper-50/5 border border-paper-50/25 px-3 py-2"
                  >
                    <CheckCircle className="w-4 h-4 text-flame-400 shrink-0" weight="fill" />
                    <span className="text-xs font-medium text-paper-100">{f}</span>
                  </li>
                ))}
              </ul>
            </div>

            <p className="relative z-10 label !text-paper-50/40 mt-8">
              © {BRAND.name} · Mobile Status Platform
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
