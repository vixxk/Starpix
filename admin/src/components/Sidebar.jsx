import React, { useState, useEffect } from 'react';
import { NavLink } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import API from '../services/api';
import ModalPortal from './ModalPortal';
import { BRAND } from '../config/brand';
import {
  ChartBar,
  Layout,
  VideoCamera,
  FolderSimple,
  MegaphoneSimple,
  CreditCard,
  ChartPieSlice,
  UsersThree,
  Tag,
  Flag,
  ChatDots,
  X,
  SignOut,
  Crown,
  Coins,
} from '@phosphor-icons/react';

const navigation = [
  { name: 'Overview', href: '/', icon: ChartBar },
  { name: 'Templates', href: '/templates', icon: Layout },
  { name: 'AI Content Studio', href: '/ai-video-templates', icon: VideoCamera },
  { name: 'Categories', href: '/categories', icon: FolderSimple },
  { name: 'Campaigns', href: '/campaigns', icon: MegaphoneSimple },
  { name: 'Purchases', href: '/purchases', icon: CreditCard },
  { name: 'Subscriptions', href: '/subscriptions', icon: Crown },
  { name: 'AI Credits', href: '/ai-credits', icon: Coins },
  { name: 'Issues & Feedbacks', href: '/user-reports', icon: ChatDots },
  { name: 'Revenue Reports', href: '/reports', icon: ChartPieSlice },
  { name: 'Users', href: '/users', icon: UsersThree },
  { name: 'Pricing', href: '/pricing', icon: Tag },
];

export default function Sidebar({ open, onClose }) {
  const { logout, admin } = useAuth();
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [pendingReportsCount, setPendingReportsCount] = useState(0);

  useEffect(() => {
    let mounted = true;
    const fetchPending = async () => {
      try {
        const res = await API.get('/admin/reports', { params: { limit: 1 } });
        if (mounted && res.data?.summary?.pending !== undefined) {
          setPendingReportsCount(res.data.summary.pending);
        }
      } catch (e) {
        // Silent fail
      }
    };
    fetchPending();
  }, []);

  const content = (
    <>
      {/* Brand — ink slab with stamped orange mark */}
      <div className="px-[5vw] pt-[6vw] pb-[5vw] sm:px-5 sm:pt-6 sm:pb-5 border-b-2 border-paper-100/15">
        <div className="flex items-center gap-[3vw] sm:gap-3">
          <img
            src={BRAND.logoPath}
            alt={BRAND.name}
            className="w-[11vw] h-[11vw] max-w-11 max-h-11 min-w-10 min-h-10 sm:w-11 sm:h-11 border-2 border-paper-100 rounded-[2px] object-cover shadow-hard-white bg-paper-100 shrink-0"
          />
          <div className="min-w-0">
            <h1 className="display text-[clamp(17px,5vw,20px)] sm:text-xl text-white leading-none tracking-wide">{BRAND.upper}</h1>
            <p className="font-mono text-[clamp(8px,2.4vw,9px)] sm:text-[9px] font-bold tracking-[0.24em] text-flame-400 uppercase mt-1">
              Control Room
            </p>
          </div>
          <button
            onClick={onClose}
            className="lg:hidden ml-auto p-[2.5vw] sm:p-1.5 text-paper-200 hover:text-white hover:bg-paper-100/10 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Nav — stamped square buttons */}
      <nav className="flex-1 max-lg:overflow-y-auto px-[4vw] py-[4.5vw] sm:px-4 sm:py-5 space-y-1.5">
        <p className="font-mono text-[clamp(8px,2.4vw,9px)] sm:text-[9px] font-bold uppercase tracking-[0.22em] text-paper-200/40 px-2 pb-2">
          Workspace
        </p>
        {navigation.map((item) => (
          <NavLink
            key={item.name}
            to={item.href}
            end={item.href === '/'}
            onClick={onClose}
            className={({ isActive }) =>
              `group relative flex items-center gap-[3vw] sm:gap-3 rounded-[2px] border-2 px-[3.8vw] py-[2.9vw] sm:px-3.5 sm:py-2.5 text-[clamp(13px,3.8vw,15px)] sm:text-sm font-bold uppercase tracking-wide transition-all duration-100 ${
                isActive
                  ? 'bg-flame-500 border-paper-100 text-ink shadow-hard-white -translate-x-0.5'
                  : 'border-transparent text-paper-100/80 hover:bg-paper-100/10 hover:text-white'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <item.icon
                  className="w-[5vw] h-[5vw] max-w-[18px] max-h-[18px] min-w-[16px] min-h-[16px] sm:w-[18px] sm:h-[18px] shrink-0"
                  weight={isActive ? 'fill' : 'bold'}
                />
                <span className="truncate">{item.name}</span>
                {item.href === '/user-reports' && pendingReportsCount > 0 ? (
                  <span
                    className={`ml-auto px-1.5 py-0.5 text-[10px] font-mono font-bold rounded-[2px] leading-none ${
                      isActive ? 'bg-ink text-white' : 'bg-amber-400 text-ink shadow-sm'
                    }`}
                  >
                    {pendingReportsCount}
                  </span>
                ) : (
                  isActive && <span className="ml-auto w-2 h-2 bg-ink rounded-[1px]" />
                )}
              </>
            )}
          </NavLink>
        ))}
      </nav>

      {/* Footer — operator plate */}
      <div className="p-[4vw] sm:p-4 border-t-2 border-paper-100/15">
        <div className="flex items-center justify-between gap-[2vw] rounded-[2px] border-2 border-paper-100/20 bg-ink px-[3vw] py-[2.6vw] sm:px-3 sm:py-2.5">
          <div className="flex items-center gap-[2.5vw] sm:gap-2.5 min-w-0">
            <div className="w-[9vw] h-[9vw] max-w-8 max-h-8 min-w-8 min-h-8 sm:w-8 sm:h-8 bg-paper-100 text-ink flex items-center justify-center text-xs font-display font-bold border-2 border-paper-100/40 shrink-0">
              {admin?.email?.substring(0, 2).toUpperCase() || 'AD'}
            </div>
            <div className="min-w-0">
              <p className="text-[clamp(11px,3.2vw,12px)] sm:text-xs font-bold text-white truncate max-w-[32vw] sm:max-w-[120px]">{admin?.email || 'Administrator'}</p>
              <p className="font-mono text-[clamp(8px,2.4vw,9px)] sm:text-[9px] text-flame-400 font-semibold uppercase tracking-wider">{admin?.role || 'super_admin'}</p>
            </div>
          </div>
          <button
            onClick={() => setShowLogoutModal(true)}
            title="Logout"
            className="p-[2.5vw] sm:p-1.5 text-paper-200 hover:text-red-400 hover:bg-red-500/10 rounded-[2px] transition-colors shrink-0"
          >
            <SignOut className="w-[18px] h-[18px]" />
          </button>
        </div>
      </div>
    </>
  );

  return (
    <>
      {/* Mobile drawer backdrop */}
      {open && (
        <div
          className="fixed inset-0 z-40 bg-ink/70 lg:hidden"
          onClick={onClose}
        />
      )}

      <aside
        className={`fixed lg:sticky lg:top-0 h-dvh lg:h-screen z-50 w-[82vw] max-w-72 lg:max-w-none lg:w-64 shrink-0 bg-ink border-r-2 border-ink flex flex-col transition-transform duration-300 lg:translate-x-0 ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {content}
      </aside>

      {/* Logout Confirmation Modal */}
      {showLogoutModal && (
        <ModalPortal>
          <div className="fixed inset-0 z-[100] bg-ink/70 flex items-center justify-center p-[3vw]">
          <div className="max-w-sm w-[92vw] sm:w-full p-[5vw] sm:p-6 text-center rounded-[2px] bg-white border-2 border-ink shadow-hard-lg anim">
            <div className="w-[12vw] h-[12vw] max-w-12 max-h-12 min-w-10 min-h-10 sm:w-12 sm:h-12 rounded-[2px] bg-flame-500 border-2 border-ink flex items-center justify-center mx-auto mb-[4vw] sm:mb-4 shadow-hard-sm">
              <SignOut className="w-6 h-6 text-ink" weight="duotone" />
            </div>
            <h3 className="display text-[clamp(18px,5vw,20px)] sm:text-xl text-ink mb-1.5">Confirm Logout</h3>
            <p className="text-[clamp(11px,3.4vw,12px)] sm:text-xs text-ink-mute mb-[5vw] sm:mb-6 leading-relaxed">
              Are you sure you want to log out of {BRAND.name} Control Room? You will need to authenticate again to access admin features.
            </p>
            <div className="flex items-center gap-[3vw] sm:gap-3">
              <button
                type="button"
                onClick={() => setShowLogoutModal(false)}
                className="btn-secondary flex-1 sm:py-2.5 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowLogoutModal(false);
                  logout();
                }}
                className="btn-danger flex-1 sm:py-2.5 text-xs"
              >
                Confirm Logout
              </button>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}
    </>
  );
}
