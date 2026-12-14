import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Coins,
  Flame,
  Plus,
  Swords,
  Trophy,
  Wallet,
  UserCircle2,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useWalletBalance } from '../hooks/useWallet';
import { formatPoints } from '../lib/wallet';
import { OfflineIndicator } from './OfflineIndicator';

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  matchPrefix?: boolean;
}

export function Layout({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const { user, profile, isAdmin } = useAuth();
  const { balance } = useWalletBalance();

  const desktopLinks: NavItem[] = [
    { to: '/', label: 'Lobby', icon: Flame },
    { to: '/matches', label: 'My Matches', icon: Swords },
    { to: '/leaderboard', label: 'Leaderboard', icon: Trophy },
    { to: '/wallet', label: 'Wallet', icon: Coins },
    { to: '/payouts', label: 'Payouts', icon: Wallet },
    ...(isAdmin ? [{ to: '/admin', label: 'Admin', icon: ShieldCheck, matchPrefix: true }] : []),
  ];

  const mobileTabs: NavItem[] = isAdmin
    ? [
        { to: '/', label: 'Lobby', icon: Flame },
        { to: '/matches', label: 'Matches', icon: Swords },
        { to: '/leaderboard', label: 'Ranks', icon: Trophy },
        { to: '/admin', label: 'Admin', icon: ShieldCheck, matchPrefix: true },
        { to: user ? '/profile' : '/auth', label: user ? 'Profile' : 'Sign In', icon: UserCircle2 },
      ]
    : [
        { to: '/', label: 'Lobby', icon: Flame },
        { to: '/matches', label: 'Matches', icon: Swords },
        { to: '/leaderboard', label: 'Ranks', icon: Trophy },
        { to: '/wallet', label: 'Wallet', icon: Coins },
        { to: user ? '/profile' : '/auth', label: user ? 'Profile' : 'Sign In', icon: UserCircle2 },
      ];

  const isActive = (item: NavItem) => {
    if (item.to === '/') return location.pathname === '/' || location.pathname.startsWith('/tournaments/');
    if (item.matchPrefix) return location.pathname.startsWith(item.to);
    return location.pathname === item.to;
  };

  return (
    <div className="min-h-screen bg-[#0B0F19] text-slate-100 flex flex-col">
      {/* Desktop Top Navigation Bar — Strict 3-Zone Contract */}
      <header className="hidden md:block sticky top-0 z-40 bg-[#0B0F19]/90 backdrop-blur-md border-b border-slate-800/80">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-6">
          {/* Zone 1: Single-line Brand Wordmark */}
          <Link
            to="/"
            className="font-display text-2xl font-bold tracking-wide text-white whitespace-nowrap shrink-0 flex items-center gap-2"
          >
            <Flame className="w-5 h-5 text-[#FF5E1A]" aria-hidden="true" />
            <span>MATRIX ARENA</span>
          </Link>

          {/* Zone 2: Concise single-line navigation links */}
          <nav aria-label="Primary navigation" className="flex items-center gap-6">
            {desktopLinks.map((item) => {
              const active = isActive(item);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`relative py-5 text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
                    active ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#FF5E1A] rounded-full" />
                  )}
                </Link>
              );
            })}
          </nav>

          {/* Zone 3: Live Wallet Points badge & Profile / Sign In */}
          <div className="shrink-0 flex items-center gap-2.5">
            {user ? (
              <>
                <Link
                  to="/wallet"
                  aria-label={`Wallet balance ${formatPoints(balance)} points — Add Points`}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold font-mono tabular-nums whitespace-nowrap shrink-0 transition-colors ${
                    location.pathname === '/wallet'
                      ? 'bg-amber-500/20 border-amber-500/60 text-amber-200'
                      : 'bg-[#131A2A] hover:bg-[#1A2338] border-amber-500/30 text-[#F59E0B]'
                  }`}
                >
                  <Coins className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{formatPoints(balance)} Pts</span>
                  <Plus className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
                </Link>
                <Link
                  to="/profile"
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#131A2A] hover:bg-[#1A2338] border border-slate-800 text-sm font-medium text-slate-100 whitespace-nowrap shrink-0 transition-colors"
                >
                  <UserCircle2 className="w-4 h-4 text-[#F59E0B]" aria-hidden="true" />
                  <span className="max-w-[140px] truncate">
                    {profile?.ffIgn || profile?.fullName || 'Profile'}
                  </span>
                </Link>
              </>
            ) : (
              <Link
                to="/auth"
                className="inline-flex items-center justify-center px-5 py-2 rounded-xl bg-[#FF5E1A] hover:bg-[#e55214] text-white text-sm font-semibold whitespace-nowrap shrink-0 transition-colors"
              >
                Sign In
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Mobile Compact Top App Bar (48px) */}
      <header className="md:hidden sticky top-0 z-40 h-12 bg-[#0B0F19]/92 backdrop-blur-md border-b border-slate-800/80 px-4 flex items-center justify-between">
        <Link
          to="/"
          className="font-display text-xl font-bold tracking-wide text-white whitespace-nowrap shrink-0 flex items-center gap-1.5"
        >
          <Flame className="w-4 h-4 text-[#FF5E1A]" aria-hidden="true" />
          <span>MATRIX ARENA</span>
        </Link>
        {user ? (
          <Link
            to="/wallet"
            aria-label={`Wallet balance ${formatPoints(balance)} points — Add Points`}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#131A2A] border border-amber-500/35 text-xs font-semibold font-mono tabular-nums text-[#F59E0B] whitespace-nowrap shrink-0"
          >
            <Coins className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{formatPoints(balance)} Pts</span>
            <Plus className="w-3 h-3 text-amber-300" aria-hidden="true" />
          </Link>
        ) : (
          <Link
            to="/auth"
            className="text-xs font-semibold text-[#FF5E1A] hover:text-orange-400 whitespace-nowrap shrink-0 py-2 px-2"
          >
            Sign In
          </Link>
        )}
      </header>

      {/* Main Content Canvas */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 pt-5 pb-24 md:py-8">
        {children}
      </main>

      {/* Minimal Desktop Footer */}
      <footer className="hidden md:block border-t border-slate-800/70 bg-[#0B0F19]">
        <div className="max-w-7xl mx-auto px-6 py-5 flex items-center justify-between text-xs text-slate-500">
          <span>Matrix Arena · Free Fire Competitive Tournaments</span>
          <div className="flex items-center gap-6">
            <Link to="/leaderboard" className="hover:text-slate-300 transition-colors">
              Official Standings
            </Link>
            <Link to="/setup" className="hover:text-slate-300 transition-colors">
              Firebase Setup Guide
            </Link>
          </div>
        </div>
      </footer>

      {/* Mobile Fixed Bottom Navigation Bar (64px; total sticky <= 13.2% of 844px viewport) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-[#0B0F19]/95 backdrop-blur-md border-t border-slate-800/90 grid grid-cols-5 items-center px-1"
      >
        {mobileTabs.map((tab) => {
          const Icon = tab.icon;
          const active = isActive(tab);
          return (
            <Link
              key={tab.to}
              to={tab.to}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-1 transition-colors ${
                active ? 'text-[#FF5E1A]' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="w-5 h-5" aria-hidden="true" />
              <span className="text-[11px] font-medium leading-none whitespace-nowrap">
                {tab.label}
              </span>
            </Link>
          );
        })}
      </nav>
      <OfflineIndicator />
    </div>
  );
}
