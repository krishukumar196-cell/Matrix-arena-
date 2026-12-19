import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { motion, useAnimate, useReducedMotion } from 'motion/react';
import {
  Award,
  Bell,
  Coins,
  Home,
  Plus,
  Swords,
  Trophy,
  UserCircle2,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { usePlayerConfig } from '../hooks/usePlayerConfig';
import { useWalletBalance } from '../hooks/useWallet';
import { useNotifications } from '../hooks/useNotifications';
import { formatPoints } from '../lib/wallet';
import { ArenaEmblem } from './ArenaEmblem';
import { OfflineIndicator } from './OfflineIndicator';
import { NotificationDrawer } from './NotificationDrawer';

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

export function Layout({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, profile } = useAuth();
  const { customization } = usePlayerConfig();
  const { balance } = useWalletBalance();
  const {
    unreadCount,
    activeToast,
    dismissToast,
    markAsRead,
    pendingNavigationPath,
    clearPendingNavigation,
  } = useNotifications();
  const [notifDrawerOpen, setNotifDrawerOpen] = useState(false);

  useEffect(() => {
    if (pendingNavigationPath) {
      navigate(pendingNavigationPath);
      clearPendingNavigation();
    }
  }, [pendingNavigationPath, navigate, clearPendingNavigation]);

  const desktopLinks: NavItem[] = [
    { to: '/', label: 'Lobby', icon: Home },
    { to: '/matches', label: 'My Matches', icon: Swords },
    { to: '/leaderboard', label: 'Ranks', icon: Trophy },
    { to: '/wallet', label: 'Wallet', icon: Coins },
    { to: '/payouts', label: 'Payouts', icon: Wallet },
  ];

  const isActive = (to: string) => {
    if (to === '/') {
      return (
        location.pathname === '/' ||
        location.pathname.startsWith('/browse') ||
        location.pathname.startsWith('/tournaments/')
      );
    }
    return location.pathname === to;
  };

  const displayName = profile?.ffIgn || profile?.fullName || 'Player';
  const userAvatarSrc = profile?.avatarDataUrl || user?.photoURL || '';
  const userInitial = (profile?.ffIgn || profile?.fullName || user?.email || 'P')
    .trim()
    .charAt(0)
    .toUpperCase();
  const [headerAvatarFailed, setHeaderAvatarFailed] = useState(false);
  const isAssistantMobileShell = location.pathname === '/assistant';

  const prefersReducedMotion = useReducedMotion();
  const [orbScope, animateOrb] = useAnimate<HTMLDivElement>();
  const prevMobileIndexRef = useRef<number>(-1);

  useEffect(() => {
    setHeaderAvatarFailed(false);
  }, [userAvatarSrc]);

  const mobileTabs = [
    { to: '/leaderboard', label: 'Ranks', icon: Trophy, active: isActive('/leaderboard') },
    { to: '/wallet', label: 'Wallet', icon: Wallet, active: isActive('/wallet') },
    { to: '/', label: 'Lobby', icon: Home, active: isActive('/') },
    { to: '/matches', label: 'Matches', icon: Swords, active: isActive('/matches') },
    {
      to: user ? '/profile' : '/auth',
      label: user ? 'Profile' : 'Sign In',
      icon: UserCircle2,
      active: isActive('/profile') || isActive('/auth'),
    },
  ];
  const activeMobileIndex = mobileTabs.findIndex((t) => t.active);
  const ActiveMobileIcon = activeMobileIndex >= 0 ? mobileTabs[activeMobileIndex].icon : null;
  const isLobbyActive = activeMobileIndex === 2;

  useEffect(() => {
    const prev = prevMobileIndexRef.current;
    prevMobileIndexRef.current = activeMobileIndex;

    if (activeMobileIndex < 0 || !orbScope.current) return;

    const targetScale = activeMobileIndex === 2 ? 1.18 : 1;
    const targetY = activeMobileIndex === 2 ? -2 : 0;

    if (prev < 0 || prev === activeMobileIndex || prefersReducedMotion) {
      animateOrb(orbScope.current, { y: targetY, scale: targetScale }, { duration: 0.14 });
      return;
    }

    void animateOrb(
      orbScope.current,
      {
        y: [targetY + 3, targetY - 10, targetY],
        scale: [0.92, targetScale * 1.12, targetScale],
      },
      {
        duration: 0.44,
        times: [0, 0.42, 1],
        ease: [0.22, 1, 0.36, 1],
      },
    );
  }, [activeMobileIndex, prefersReducedMotion, animateOrb, orbScope]);

  return (
    <div className="min-h-screen bg-[#07080A] text-slate-100 flex flex-col">
      {/* Desktop Top Navigation Bar — 3-Zone Contract */}
      <header className="hidden md:block sticky top-0 z-40 bg-[#07080A]/94 backdrop-blur-md border-b border-[#222938]">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-6">
          {/* Zone 1: Brand Wordmark */}
          <Link
            to="/"
            className="font-display text-2xl font-bold tracking-[0.06em] text-white whitespace-nowrap shrink-0 flex items-center gap-2.5"
          >
            <ArenaEmblem size="sm" />
            <span>{customization.appName}</span>
          </Link>

          {/* Zone 2: Concise single-line navigation links */}
          <nav aria-label="Primary navigation" className="flex items-center gap-7">
            {desktopLinks.map((item) => {
              const active = isActive(item.to);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`relative py-5 text-sm font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    active ? 'text-white' : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#C6FF2E]" />
                  )}
                </Link>
              );
            })}
          </nav>

          {/* Zone 3: Account & Wallet Utility Cluster */}
          <div className="shrink-0 flex items-center gap-2">
            {user ? (
              <>
                <button
                  type="button"
                  onClick={() => setNotifDrawerOpen(true)}
                  aria-label={
                    unreadCount > 0
                      ? `Open Notifications (${unreadCount} unread)`
                      : 'Open Notifications'
                  }
                  className={`relative w-10 h-10 rounded-xl border flex items-center justify-center transition-colors shrink-0 ${
                    notifDrawerOpen || location.pathname === '/notifications'
                      ? 'bg-[#1A202C] border-[#C6FF2E]/70 text-[#C6FF2E]'
                      : 'bg-[#10131A] hover:bg-[#171C26] border-[#222938] text-slate-300'
                  }`}
                >
                  <Bell className="w-4 h-4" aria-hidden="true" />
                  {unreadCount > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-md bg-[#C6FF2E] text-[#07080A] text-[10px] font-mono font-bold flex items-center justify-center ring-2 ring-[#07080A]">
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                  )}
                </button>
                <Link
                  to="/wallet"
                  aria-label={`Wallet balance ${formatPoints(balance)} points — Open Wallet`}
                  className={`inline-flex items-center gap-1.5 h-10 px-3.5 rounded-xl border text-xs font-semibold font-mono tabular-nums whitespace-nowrap shrink-0 transition-colors ${
                    location.pathname === '/wallet'
                      ? 'bg-[#C6FF2E]/15 border-[#C6FF2E]/70 text-[#C6FF2E]'
                      : 'bg-[#10131A] hover:bg-[#171C26] border-[#2C3446] text-[#C6FF2E]'
                  }`}
                >
                  <Coins className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{formatPoints(balance)} Pts</span>
                  <Plus className="w-3.5 h-3.5 text-[#D9FF6E]" aria-hidden="true" />
                </Link>
                <Link
                  to="/profile"
                  className={`inline-flex items-center gap-2 h-10 pl-2 pr-3.5 rounded-xl border text-sm font-medium text-slate-100 whitespace-nowrap shrink-0 transition-colors ${
                    location.pathname === '/profile'
                      ? 'bg-[#171C26] border-[#C6FF2E]/60'
                      : 'bg-[#10131A] hover:bg-[#171C26] border-[#222938]'
                  }`}
                >
                  {userAvatarSrc && !headerAvatarFailed ? (
                    <img
                      src={userAvatarSrc}
                      alt=""
                      aria-hidden="true"
                      onError={() => setHeaderAvatarFailed(true)}
                      className="w-6 h-6 rounded-lg border border-[#C6FF2E] object-cover shrink-0"
                    />
                  ) : (
                    <span
                      aria-hidden="true"
                      className="w-6 h-6 rounded-lg bg-[#090B0F] border border-[#C6FF2E] text-[11px] font-display font-bold text-[#C6FF2E] flex items-center justify-center shrink-0"
                    >
                      {userInitial}
                    </span>
                  )}
                  <span className="max-w-[130px] truncate">{displayName}</span>
                </Link>
              </>
            ) : (
              <Link
                to="/auth"
                className="inline-flex items-center justify-center h-10 px-5 rounded-xl bg-[#C6FF2E] hover:brightness-110 text-[#07080A] text-sm font-bold whitespace-nowrap shrink-0 transition-all"
              >
                Sign In
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Mobile Compact Top App Bar with Safe-Area Status Bar Clearance */}
      {!isAssistantMobileShell && (
        <header className="md:hidden sticky top-0 z-40 pt-[env(safe-area-inset-top)] bg-[#07080A]/96 backdrop-blur-md border-b border-[#222938]">
          <div className="h-12 px-3 flex items-center justify-between gap-2">
            <Link to={user ? '/profile' : '/'} className="flex items-center gap-2 min-w-0">
              {user ? (
                <div className="w-8 h-8 rounded-lg bg-[#0C0E13] border border-[#C6FF2E]/85 overflow-hidden flex items-center justify-center shrink-0">
                  {userAvatarSrc && !headerAvatarFailed ? (
                    <img
                      src={userAvatarSrc}
                      alt=""
                      aria-hidden="true"
                      onError={() => setHeaderAvatarFailed(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span
                      aria-hidden="true"
                      className="font-display text-xs font-bold text-[#C6FF2E]"
                    >
                      {userInitial}
                    </span>
                  )}
                </div>
              ) : (
                <ArenaEmblem size="sm" />
              )}
              <div className="min-w-0 leading-tight">
                <span className="block text-[13px] font-bold text-white truncate max-w-[120px]">
                  {user ? displayName : customization.appName}
                </span>
                <span className="block text-[9px] font-semibold tracking-[0.08em] text-[#C6FF2E] uppercase truncate max-w-[120px]">
                  {user ? customization.appName : customization.appTagline}
                </span>
              </div>
            </Link>

            <div className="flex items-center gap-0.5 shrink-0">
              {user ? (
                <>
                  <button
                    type="button"
                    onClick={() => setNotifDrawerOpen(true)}
                    aria-label={
                      unreadCount > 0
                        ? `Open Notifications (${unreadCount} unread)`
                        : 'Open Notifications'
                    }
                    className={`relative min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center transition-colors ${
                      notifDrawerOpen || location.pathname === '/notifications'
                        ? 'bg-[#1B2230] text-[#C6FF2E]'
                        : 'text-slate-300 hover:bg-[#10131A]'
                    }`}
                  >
                    <Bell className="w-4 h-4" aria-hidden="true" />
                    {unreadCount > 0 && (
                      <span className="absolute top-1.5 right-1.5 min-w-[14px] h-[14px] px-1 rounded bg-[#C6FF2E] text-[#07080A] text-[9px] font-mono font-bold flex items-center justify-center ring-2 ring-[#07080A]">
                        {unreadCount > 9 ? '9+' : unreadCount}
                      </span>
                    )}
                  </button>
                  <Link
                    to="/payouts"
                    aria-label="My Winnings and Payouts"
                    className={`min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center transition-colors ${
                      location.pathname === '/payouts'
                        ? 'bg-[#1B2230] text-[#C6FF2E]'
                        : 'text-slate-300 hover:bg-[#10131A]'
                    }`}
                  >
                    <Award className="w-4 h-4" aria-hidden="true" />
                  </Link>
                  <Link
                    to="/wallet"
                    aria-label={`Wallet balance ${formatPoints(balance)} points — Open Wallet`}
                    className="inline-flex items-center gap-1 min-h-[34px] px-2.5 ml-1 rounded-lg bg-[#10131A] border border-[#2C3446] text-[11px] font-semibold font-mono tabular-nums text-[#C6FF2E] whitespace-nowrap shrink-0"
                  >
                    <Coins className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{formatPoints(balance)}</span>
                    <Plus className="w-3 h-3 text-[#D9FF6E]" aria-hidden="true" />
                  </Link>
                </>
              ) : (
                <Link
                  to="/auth"
                  className="inline-flex items-center justify-center min-h-[36px] px-3.5 rounded-lg bg-[#C6FF2E] text-[#07080A] text-xs font-bold whitespace-nowrap shrink-0"
                >
                  Sign In
                </Link>
              )}
            </div>
          </div>
        </header>
      )}

      {/* Main Content Canvas */}
      <main
        className={`flex-1 w-full max-w-7xl mx-auto ${
          isAssistantMobileShell
            ? 'px-0 pt-0 pb-0 md:px-6 md:py-8'
            : 'px-3 sm:px-6 pt-3 pb-[calc(env(safe-area-inset-bottom)+6.25rem)] md:py-8'
        }`}
      >
        {children}
      </main>

      {/* Minimal Desktop Footer */}
      <footer className="hidden md:block border-t border-[#1D222F] bg-[#07080A]">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between text-xs text-slate-500">
          <span className="font-display text-sm tracking-wider text-slate-400">
            {customization.appName}
          </span>
          <div className="flex items-center gap-6">
            <Link to="/leaderboard" className="hover:text-slate-200 transition-colors">
              Ranks
            </Link>
            <Link to="/assistant" className="hover:text-slate-200 transition-colors">
              Assistant
            </Link>
          </div>
        </div>
      </footer>

      {/* Mobile Glass Bottom Navigation Bar — #3 Bounce Floating Orb Animation */}
      {!isAssistantMobileShell && (
        <nav
          aria-label="Mobile navigation"
          className="md:hidden fixed bottom-0 left-0 right-0 z-40 px-3 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2 pointer-events-none"
        >
          <div className="relative mx-auto max-w-md h-[60px] rounded-[24px] bg-[#0B0D12]/94 backdrop-blur-md border border-[#222938] shadow-[0_10px_28px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.06)] pointer-events-auto">
            {/* Bouncing Floating Orb Track — persistent GPU layer for silky motion */}
            {activeMobileIndex >= 0 && ActiveMobileIcon && (
              <div className="pointer-events-none absolute inset-x-1 -top-[22px] z-20">
                <motion.div
                  aria-hidden="true"
                  initial={false}
                  animate={{ x: `${activeMobileIndex * 100}%` }}
                  transition={
                    prefersReducedMotion
                      ? { duration: 0.12 }
                      : { type: 'spring', stiffness: 360, damping: 27, mass: 0.72 }
                  }
                  className="w-1/5 flex justify-center"
                >
                  <div
                    ref={orbScope}
                    className={`relative w-11 h-11 rounded-full bg-[#11151D] border-2 flex items-center justify-center text-[#C6FF2E] transition-[border-color,box-shadow] duration-200 ${
                      isLobbyActive
                        ? 'border-[#C6FF2E] shadow-[0_8px_24px_rgba(198,255,46,0.46),inset_0_1px_2px_rgba(255,255,255,0.18)]'
                        : 'border-[#C6FF2E]/85 shadow-[0_6px_18px_rgba(198,255,46,0.32),inset_0_1px_2px_rgba(255,255,255,0.14)]'
                    }`}
                  >
                    <motion.span
                      key={activeMobileIndex}
                      initial={prefersReducedMotion ? false : { opacity: 0.4, scale: 0.72 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                      className="flex items-center justify-center"
                    >
                      <ActiveMobileIcon
                        className={isLobbyActive ? 'w-[21px] h-[21px]' : 'w-[19px] h-[19px]'}
                      />
                    </motion.span>
                  </div>
                </motion.div>
              </div>
            )}

            <div className="h-full grid grid-cols-5 items-center px-1">
              {mobileTabs.map((tab, idx) => {
                const Icon = tab.icon;
                const active = idx === activeMobileIndex;
                return (
                  <Link
                    key={tab.to}
                    to={tab.to}
                    data-tap-sound="true"
                    aria-current={active ? 'page' : undefined}
                    className={`relative min-h-[46px] flex flex-col items-center justify-end pb-2 transition-colors ${
                      active ? 'text-[#C6FF2E]' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`h-5 flex items-center justify-center transition-all duration-200 ${
                        active ? 'opacity-0 scale-50 -translate-y-2' : 'opacity-100 scale-100 translate-y-0'
                      }`}
                    >
                      <Icon className="w-[18px] h-[18px]" />
                    </span>

                    <span
                      className={`text-[10px] leading-none whitespace-nowrap mt-1 transition-colors duration-200 ${
                        active ? 'font-bold text-[#C6FF2E]' : 'font-medium text-slate-400'
                      }`}
                    >
                      {tab.label}
                    </span>
                  </Link>
                );
              })}
            </div>
          </div>
        </nav>
      )}

      {/* Live In-App Notification Toast */}
      {activeToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-[calc(env(safe-area-inset-top)+3.5rem)] md:top-20 right-3 left-3 md:left-auto md:w-96 z-50 rounded-2xl bg-[#141821]/96 backdrop-blur-md border border-[#C6FF2E]/70 shadow-[0_12px_32px_rgba(0,0,0,0.6)] p-3 flex items-start gap-2.5"
        >
          <span className="w-8 h-8 rounded-xl bg-[#C6FF2E]/15 border border-[#C6FF2E]/40 flex items-center justify-center text-[#C6FF2E] shrink-0">
            <Bell className="w-3.5 h-3.5" aria-hidden="true" />
          </span>
          <button
            type="button"
            onClick={() => {
              markAsRead(activeToast.id);
              dismissToast();
              navigate(activeToast.link);
            }}
            className="flex-1 min-w-0 text-left space-y-0.5"
          >
            <div className="text-xs font-bold text-white truncate">{activeToast.title}</div>
            <div className="text-[11px] text-slate-300 line-clamp-2">{activeToast.message}</div>
          </button>
          <button
            type="button"
            aria-label="Dismiss alert"
            onClick={dismissToast}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-[#222938] shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}

      <NotificationDrawer open={notifDrawerOpen} onClose={() => setNotifDrawerOpen(false)} />
      <OfflineIndicator />
    </div>
  );
}
