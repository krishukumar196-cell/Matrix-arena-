import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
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

  useEffect(() => {
    setHeaderAvatarFailed(false);
  }, [userAvatarSrc]);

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
            : 'px-3 sm:px-6 pt-3 pb-[calc(env(safe-area-inset-bottom)+5.25rem)] md:py-8'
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

      {/* Mobile Sleek Bottom Navigation Bar with Safe-Area Clearance */}
      {!isAssistantMobileShell && (
        <nav
          aria-label="Mobile navigation"
          className="md:hidden fixed bottom-0 left-0 right-0 z-40 pb-[env(safe-area-inset-bottom)] bg-[#0B0D12]/96 backdrop-blur-md border-t border-[#222938]"
        >
          <div className="h-[58px] grid grid-cols-5 items-center px-1">
            <Link
              to="/leaderboard"
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                isActive('/leaderboard') ? 'text-[#C6FF2E]' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Trophy className="w-[18px] h-[18px]" aria-hidden="true" />
              <span className="text-[10px] font-medium leading-none whitespace-nowrap">Ranks</span>
            </Link>

            <Link
              to="/wallet"
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                isActive('/wallet') ? 'text-[#C6FF2E]' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Wallet className="w-[18px] h-[18px]" aria-hidden="true" />
              <span className="text-[10px] font-medium leading-none whitespace-nowrap">Wallet</span>
            </Link>

            {/* Center Sleek Raised Lobby Button */}
            <Link
              to="/"
              aria-label="Home Lobby"
              className="flex flex-col items-center justify-end pb-1 -mt-3.5"
            >
              <span
                className={`w-10 h-10 rounded-xl flex items-center justify-center ring-[3px] ring-[#07080A] transition-transform active:scale-95 ${
                  isActive('/')
                    ? 'bg-[#C6FF2E] text-[#07080A] font-bold shadow-[0_4px_14px_rgba(198,255,46,0.3)]'
                    : 'bg-[#171C26] border border-[#C6FF2E]/50 text-[#C6FF2E]'
                }`}
              >
                <Home className="w-[18px] h-[18px]" aria-hidden="true" />
              </span>
              <span
                className={`text-[10px] font-semibold leading-none mt-1 whitespace-nowrap ${
                  isActive('/') ? 'text-[#C6FF2E]' : 'text-slate-300'
                }`}
              >
                Lobby
              </span>
            </Link>

            <Link
              to="/matches"
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                isActive('/matches') ? 'text-[#C6FF2E]' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Swords className="w-[18px] h-[18px]" aria-hidden="true" />
              <span className="text-[10px] font-medium leading-none whitespace-nowrap">Matches</span>
            </Link>

            <Link
              to={user ? '/profile' : '/auth'}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                isActive('/profile') || isActive('/auth')
                  ? 'text-[#C6FF2E]'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <UserCircle2 className="w-[18px] h-[18px]" aria-hidden="true" />
              <span className="text-[10px] font-medium leading-none whitespace-nowrap">
                {user ? 'Profile' : 'Sign In'}
              </span>
            </Link>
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
