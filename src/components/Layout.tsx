import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion, useAnimate, useReducedMotion } from 'motion/react';
import {
  ArrowLeftRight,
  Award,
  Bell,
  Coins,
  Home,
  Plus,
  RotateCcw,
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
import {
  DEFAULT_MOBILE_NAV_ORDER,
  isDefaultMobileNavOrder,
  loadMobileNavOrder,
  saveMobileNavOrder,
  swapMobileNavTabs,
  type MobileNavTabId,
} from '../lib/mobileNavOrder';
import { playTapSound } from '../lib/soundEffects';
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

  const [navOrder, setNavOrder] = useState<MobileNavTabId[]>(() => loadMobileNavOrder(user?.uid));
  const [isEditingNav, setIsEditingNav] = useState(false);
  const [draggingTabId, setDraggingTabId] = useState<MobileNavTabId | null>(null);
  const [selectedSwapId, setSelectedSwapId] = useState<MobileNavTabId | null>(null);

  const navContainerRef = useRef<HTMLElement | null>(null);
  const dockGridRef = useRef<HTMLDivElement | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const activePointerRef = useRef<{
    pointerId: number;
    tabId: MobileNavTabId;
    startX: number;
    startY: number;
  } | null>(null);
  const suppressClickRef = useRef(false);
  const didDragSwapRef = useRef(false);
  const navOrderRef = useRef<MobileNavTabId[]>(navOrder);
  const draggingTabIdRef = useRef<MobileNavTabId | null>(draggingTabId);
  const isEditingNavRef = useRef(isEditingNav);
  const userUidRef = useRef<string | undefined>(user?.uid);

  navOrderRef.current = navOrder;
  draggingTabIdRef.current = draggingTabId;
  isEditingNavRef.current = isEditingNav;
  userUidRef.current = user?.uid;

  useEffect(() => {
    setHeaderAvatarFailed(false);
  }, [userAvatarSrc]);

  useEffect(() => {
    setNavOrder(loadMobileNavOrder(user?.uid));
  }, [user?.uid]);

  const tabCatalog: Record<
    MobileNavTabId,
    { id: MobileNavTabId; to: string; label: string; icon: React.ComponentType<{ className?: string }>; active: boolean }
  > = {
    ranks: { id: 'ranks', to: '/leaderboard', label: 'Ranks', icon: Trophy, active: isActive('/leaderboard') },
    wallet: { id: 'wallet', to: '/wallet', label: 'Wallet', icon: Wallet, active: isActive('/wallet') },
    lobby: { id: 'lobby', to: '/', label: 'Lobby', icon: Home, active: isActive('/') },
    matches: { id: 'matches', to: '/matches', label: 'Matches', icon: Swords, active: isActive('/matches') },
    profile: {
      id: 'profile',
      to: user ? '/profile' : '/auth',
      label: user ? 'Profile' : 'Sign In',
      icon: UserCircle2,
      active: isActive('/profile') || isActive('/auth'),
    },
  };

  const mobileTabs = useMemo(
    () => navOrder.map((id) => tabCatalog[id]),
    [navOrder, location.pathname, user],
  );
  const activeMobileIndex = mobileTabs.findIndex((t) => t.active);
  const ActiveMobileIcon = activeMobileIndex >= 0 ? mobileTabs[activeMobileIndex].icon : null;
  const isLobbyActive = activeMobileIndex === 2;
  const selectedSwapTab = selectedSwapId ? tabCatalog[selectedSwapId] : null;
  const hasCustomNavOrder = !isDefaultMobileNavOrder(navOrder);

  const clearHoldTimer = useCallback(() => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  }, []);

  const exitNavEditMode = useCallback(() => {
    clearHoldTimer();
    activePointerRef.current = null;
    draggingTabIdRef.current = null;
    setDraggingTabId(null);
    setSelectedSwapId(null);
    setIsEditingNav(false);
  }, [clearHoldTimer]);

  const handleResetNavOrder = useCallback(() => {
    const reset = saveMobileNavOrder(DEFAULT_MOBILE_NAV_ORDER, userUidRef.current);
    navOrderRef.current = reset;
    setNavOrder(reset);
    setSelectedSwapId(null);
    setDraggingTabId(null);
    playTapSound('primary', { allowWavFallback: true });
  }, []);

  const triggerHaptic = useCallback((durationMs: number) => {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(durationMs);
      } catch {
        // Ignore unsupported vibration calls
      }
    }
  }, []);

  // Global pointer tracking for smooth hold-and-drag slot swapping
  useEffect(() => {
    const handleWindowPointerMove = (e: PointerEvent) => {
      const activePtr = activePointerRef.current;
      if (!activePtr || e.pointerId !== activePtr.pointerId) return;

      const currentDragging = draggingTabIdRef.current;
      if (!currentDragging) {
        const dx = e.clientX - activePtr.startX;
        const dy = e.clientY - activePtr.startY;
        const dist = Math.hypot(dx, dy);

        if (isEditingNavRef.current && Math.abs(dx) >= 8 && Math.abs(dx) > Math.abs(dy)) {
          draggingTabIdRef.current = activePtr.tabId;
          setDraggingTabId(activePtr.tabId);
          setSelectedSwapId(activePtr.tabId);
          didDragSwapRef.current = false;
          suppressClickRef.current = true;
        } else if (dist > 12) {
          clearHoldTimer();
          activePointerRef.current = null;
          return;
        } else {
          return;
        }
      }

      const dragId = draggingTabIdRef.current;
      const gridEl = dockGridRef.current;
      if (!dragId || !gridEl) return;

      const rect = gridEl.getBoundingClientRect();
      if (rect.width <= 0) return;
      if (e.clientY < rect.top - 96 || e.clientY > rect.bottom + 72) return;

      const slotWidth = rect.width / 5;
      const rawIndex = Math.max(0, Math.min(4, Math.floor((e.clientX - rect.left) / slotWidth)));
      const slotCenter = rect.left + (rawIndex + 0.5) * slotWidth;
      if (Math.abs(e.clientX - slotCenter) > slotWidth * 0.42) {
        return;
      }

      const currentIdx = navOrderRef.current.indexOf(dragId);
      if (currentIdx >= 0 && rawIndex !== currentIdx) {
        const nextOrder = swapMobileNavTabs(navOrderRef.current, currentIdx, rawIndex);
        navOrderRef.current = nextOrder;
        setNavOrder(nextOrder);
        saveMobileNavOrder(nextOrder, userUidRef.current);
        didDragSwapRef.current = true;
        playTapSound('tap', { allowWavFallback: true });
        triggerHaptic(10);
      }
    };

    const handleWindowPointerUp = (e: PointerEvent) => {
      const activePtr = activePointerRef.current;
      if (!activePtr || e.pointerId !== activePtr.pointerId) return;

      clearHoldTimer();
      const wasDragging = draggingTabIdRef.current !== null;
      activePointerRef.current = null;
      draggingTabIdRef.current = null;
      setDraggingTabId(null);

      if (wasDragging) {
        if (didDragSwapRef.current) {
          setSelectedSwapId(null);
        }
        window.setTimeout(() => {
          suppressClickRef.current = false;
        }, 80);
      }
    };

    window.addEventListener('pointermove', handleWindowPointerMove, { passive: true });
    window.addEventListener('pointerup', handleWindowPointerUp, { passive: true });
    window.addEventListener('pointercancel', handleWindowPointerUp, { passive: true });

    return () => {
      clearHoldTimer();
      window.removeEventListener('pointermove', handleWindowPointerMove);
      window.removeEventListener('pointerup', handleWindowPointerUp);
      window.removeEventListener('pointercancel', handleWindowPointerUp);
    };
  }, [clearHoldTimer, triggerHaptic]);

  // Dismiss edit mode on outside tap or Escape key
  useEffect(() => {
    if (!isEditingNav) return;

    const handleOutsidePointerDown = (e: PointerEvent) => {
      if (navContainerRef.current && !navContainerRef.current.contains(e.target as Node)) {
        exitNavEditMode();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        exitNavEditMode();
      }
    };

    document.addEventListener('pointerdown', handleOutsidePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handleOutsidePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isEditingNav, exitNavEditMode]);

  const handleTabPointerDown = (
    tabId: MobileNavTabId,
    e: React.PointerEvent<HTMLButtonElement>,
  ) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    clearHoldTimer();
    didDragSwapRef.current = false;
    activePointerRef.current = {
      pointerId: e.pointerId,
      tabId,
      startX: e.clientX,
      startY: e.clientY,
    };

    if (isEditingNav) {
      return;
    }

    holdTimerRef.current = window.setTimeout(() => {
      holdTimerRef.current = null;
      if (!activePointerRef.current || activePointerRef.current.tabId !== tabId) return;
      suppressClickRef.current = true;
      isEditingNavRef.current = true;
      draggingTabIdRef.current = tabId;
      setIsEditingNav(true);
      setDraggingTabId(tabId);
      setSelectedSwapId(tabId);
      playTapSound('primary', { allowWavFallback: true });
      triggerHaptic(18);
    }, 360);
  };

  const handleTabClick = (
    tabId: MobileNavTabId,
    to: string,
    e: React.MouseEvent<HTMLButtonElement>,
  ) => {
    if (suppressClickRef.current) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }

    if (!isEditingNav) {
      navigate(to);
      return;
    }

    e.preventDefault();
    e.stopPropagation();

    if (!selectedSwapId) {
      setSelectedSwapId(tabId);
      playTapSound('tap', { allowWavFallback: true });
      return;
    }

    if (selectedSwapId === tabId) {
      setSelectedSwapId(null);
      return;
    }

    const fromIndex = navOrder.indexOf(selectedSwapId);
    const toIndex = navOrder.indexOf(tabId);
    if (fromIndex >= 0 && toIndex >= 0 && fromIndex !== toIndex) {
      const nextOrder = saveMobileNavOrder(swapMobileNavTabs(navOrder, fromIndex, toIndex), user?.uid);
      navOrderRef.current = nextOrder;
      setNavOrder(nextOrder);
      playTapSound('primary', { allowWavFallback: true });
      triggerHaptic(14);
    }
    setSelectedSwapId(null);
  };

  useEffect(() => {
    const prev = prevMobileIndexRef.current;
    prevMobileIndexRef.current = activeMobileIndex;

    if (activeMobileIndex < 0 || !orbScope.current || isEditingNav) return;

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
  }, [activeMobileIndex, isEditingNav, prefersReducedMotion, animateOrb, orbScope]);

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
                    <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-accent" />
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
                      ? 'bg-[#1A202C] border-accent/70 text-accent'
                      : 'bg-[#10131A] hover:bg-[#171C26] border-[#222938] text-slate-300'
                  }`}
                >
                  <Bell className="w-4 h-4" aria-hidden="true" />
                  {unreadCount > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-md bg-accent text-on-accent text-[10px] font-mono font-bold flex items-center justify-center ring-2 ring-[#07080A]">
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                  )}
                </button>
                <Link
                  to="/wallet"
                  aria-label={`Wallet balance ${formatPoints(balance)} points — Open Wallet`}
                  className={`inline-flex items-center gap-1.5 h-10 px-3.5 rounded-xl border text-xs font-semibold font-mono tabular-nums whitespace-nowrap shrink-0 transition-colors ${
                    location.pathname === '/wallet'
                      ? 'bg-accent/15 border-accent/70 text-accent'
                      : 'bg-[#10131A] hover:bg-[#171C26] border-[#2C3446] text-accent'
                  }`}
                >
                  <Coins className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{formatPoints(balance)} Pts</span>
                  <Plus className="w-3.5 h-3.5 text-accent-bright" aria-hidden="true" />
                </Link>
                <Link
                  to="/profile"
                  className={`inline-flex items-center gap-2 h-10 pl-2 pr-3.5 rounded-xl border text-sm font-medium text-slate-100 whitespace-nowrap shrink-0 transition-colors ${
                    location.pathname === '/profile'
                      ? 'bg-[#171C26] border-accent/60'
                      : 'bg-[#10131A] hover:bg-[#171C26] border-[#222938]'
                  }`}
                >
                  {userAvatarSrc && !headerAvatarFailed ? (
                    <img
                      src={userAvatarSrc}
                      alt=""
                      aria-hidden="true"
                      onError={() => setHeaderAvatarFailed(true)}
                      className="w-6 h-6 rounded-lg border border-accent object-cover shrink-0"
                    />
                  ) : (
                    <span
                      aria-hidden="true"
                      className="w-6 h-6 rounded-lg bg-[#090B0F] border border-accent text-[11px] font-display font-bold text-accent flex items-center justify-center shrink-0"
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
                className="inline-flex items-center justify-center h-10 px-5 rounded-xl bg-accent hover:brightness-110 text-on-accent text-sm font-bold whitespace-nowrap shrink-0 transition-all"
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
                <div className="w-8 h-8 rounded-lg bg-[#0C0E13] border border-accent/85 overflow-hidden flex items-center justify-center shrink-0">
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
                      className="font-display text-xs font-bold text-accent"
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
                <span className="block text-[9px] font-semibold tracking-[0.08em] text-accent uppercase truncate max-w-[120px]">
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
                        ? 'bg-[#1B2230] text-accent'
                        : 'text-slate-300 hover:bg-[#10131A]'
                    }`}
                  >
                    <Bell className="w-4 h-4" aria-hidden="true" />
                    {unreadCount > 0 && (
                      <span className="absolute top-1.5 right-1.5 min-w-[14px] h-[14px] px-1 rounded bg-accent text-on-accent text-[9px] font-mono font-bold flex items-center justify-center ring-2 ring-[#07080A]">
                        {unreadCount > 9 ? '9+' : unreadCount}
                      </span>
                    )}
                  </button>
                  <Link
                    to="/payouts"
                    aria-label="My Winnings and Payouts"
                    className={`min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center transition-colors ${
                      location.pathname === '/payouts'
                        ? 'bg-[#1B2230] text-accent'
                        : 'text-slate-300 hover:bg-[#10131A]'
                    }`}
                  >
                    <Award className="w-4 h-4" aria-hidden="true" />
                  </Link>
                  <Link
                    to="/wallet"
                    aria-label={`Wallet balance ${formatPoints(balance)} points — Open Wallet`}
                    className="inline-flex items-center gap-1 min-h-[34px] px-2.5 ml-1 rounded-lg bg-[#10131A] border border-[#2C3446] text-[11px] font-semibold font-mono tabular-nums text-accent whitespace-nowrap shrink-0"
                  >
                    <Coins className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{formatPoints(balance)}</span>
                    <Plus className="w-3 h-3 text-accent-bright" aria-hidden="true" />
                  </Link>
                </>
              ) : (
                <Link
                  to="/auth"
                  className="inline-flex items-center justify-center min-h-[36px] px-3.5 rounded-lg bg-accent text-on-accent text-xs font-bold whitespace-nowrap shrink-0"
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

      {/* Mobile Glass Bottom Navigation Bar — #3 Bounce Floating Orb + Hold-to-Swap Customization */}
      {!isAssistantMobileShell && (
        <nav
          ref={navContainerRef}
          aria-label="Mobile navigation"
          className="md:hidden fixed bottom-0 left-0 right-0 z-40 px-3 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2 pointer-events-none"
        >
          <AnimatePresence>
            {isEditingNav && (
              <motion.div
                initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 8, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.96 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                className="mx-auto max-w-md mb-2 rounded-2xl bg-[#10131A]/96 backdrop-blur-md border border-[#2C3446] shadow-[0_12px_28px_rgba(0,0,0,0.65)] px-3 py-2 flex items-center justify-between gap-2 pointer-events-auto"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <ArrowLeftRight className="w-3.5 h-3.5 text-accent shrink-0" aria-hidden="true" />
                  <span className="text-[11px] font-medium text-slate-200 truncate">
                    {draggingTabId
                      ? 'Slide onto any tab to swap'
                      : selectedSwapTab
                        ? `Tap a tab to swap with ${selectedSwapTab.label}`
                        : 'Drag or tap 2 tabs to swap'}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {hasCustomNavOrder && (
                    <button
                      type="button"
                      data-tap-sound="true"
                      onClick={handleResetNavOrder}
                      className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg bg-[#181D27] hover:bg-[#222938] border border-[#2E3646] text-[11px] font-semibold text-slate-200 whitespace-nowrap transition-colors"
                    >
                      <RotateCcw className="w-3 h-3" aria-hidden="true" />
                      Reset
                    </button>
                  )}
                  <button
                    type="button"
                    data-tap-sound="true"
                    onClick={exitNavEditMode}
                    className="h-7 px-3 rounded-lg bg-accent hover:brightness-110 text-on-accent text-[11px] font-bold whitespace-nowrap transition-all"
                  >
                    Done
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <div
            className={`relative mx-auto max-w-md h-[60px] rounded-[24px] bg-[#0B0D12]/94 backdrop-blur-md border shadow-[0_10px_28px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.06)] pointer-events-auto transition-colors duration-200 ${
              isEditingNav ? 'border-accent/65' : 'border-[#222938]'
            }`}
          >
            {/* Bouncing Floating Orb Track — persistent GPU layer for silky motion */}
            {!isEditingNav && activeMobileIndex >= 0 && ActiveMobileIcon && (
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
                    className={`relative w-11 h-11 rounded-full bg-[#11151D] border-2 flex items-center justify-center text-accent transition-[border-color,box-shadow] duration-200 ${
                      isLobbyActive
                        ? 'border-accent shadow-[0_8px_24px_rgba(var(--matrix-accent-rgb),0.46),inset_0_1px_2px_rgba(255,255,255,0.18)]'
                        : 'border-accent/85 shadow-[0_6px_18px_rgba(var(--matrix-accent-rgb),0.32),inset_0_1px_2px_rgba(255,255,255,0.14)]'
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

            <div ref={dockGridRef} className="h-full grid grid-cols-5 items-center px-1 gap-0.5">
              {mobileTabs.map((tab, idx) => {
                const Icon = tab.icon;
                const active = idx === activeMobileIndex;
                const isHeldOrSelected =
                  isEditingNav && (draggingTabId === tab.id || selectedSwapId === tab.id);
                return (
                  <motion.div
                    key={tab.id}
                    layout={!prefersReducedMotion}
                    transition={
                      prefersReducedMotion
                        ? { duration: 0 }
                        : { type: 'spring', stiffness: 460, damping: 32 }
                    }
                    className="h-full flex items-center justify-center"
                  >
                    <button
                      type="button"
                      data-tap-sound="true"
                      draggable={false}
                      onDragStart={(e) => e.preventDefault()}
                      onContextMenu={(e) => e.preventDefault()}
                      onPointerDown={(e) => handleTabPointerDown(tab.id, e)}
                      onClick={(e) => handleTabClick(tab.id, tab.to, e)}
                      aria-current={!isEditingNav && active ? 'page' : undefined}
                      aria-pressed={isEditingNav ? isHeldOrSelected : undefined}
                      aria-label={isEditingNav ? `Swap ${tab.label} tab` : tab.label}
                      className={`relative w-full min-h-[48px] rounded-xl flex flex-col items-center justify-end pb-2 no-native-callout transition-[color,background-color,border-color,transform] duration-150 ${
                        isHeldOrSelected
                          ? 'bg-accent/18 border border-accent text-accent scale-[1.04] z-10'
                          : isEditingNav
                            ? 'border border-dashed border-[#2C3446] text-slate-300 hover:border-accent/55'
                            : active
                              ? 'text-accent'
                              : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`h-5 flex items-center justify-center transition-all duration-200 ${
                          !isEditingNav && active
                            ? 'opacity-0 scale-50 -translate-y-2'
                            : 'opacity-100 scale-100 translate-y-0'
                        }`}
                      >
                        <Icon className="w-[18px] h-[18px]" />
                      </span>

                      <span
                        className={`text-[10px] leading-none whitespace-nowrap mt-1 transition-colors duration-200 ${
                          isHeldOrSelected || (!isEditingNav && active)
                            ? 'font-bold text-accent'
                            : 'font-medium text-slate-400'
                        }`}
                      >
                        {tab.label}
                      </span>
                    </button>
                  </motion.div>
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
          className="fixed top-[calc(env(safe-area-inset-top)+3.5rem)] md:top-20 right-3 left-3 md:left-auto md:w-96 z-50 rounded-2xl bg-[#141821]/96 backdrop-blur-md border border-accent/70 shadow-[0_12px_32px_rgba(0,0,0,0.6)] p-3 flex items-start gap-2.5"
        >
          <span className="w-8 h-8 rounded-xl bg-accent/15 border border-accent/40 flex items-center justify-center text-accent shrink-0">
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
