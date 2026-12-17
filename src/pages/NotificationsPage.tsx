import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Bell,
  BellOff,
  BellRing,
  CheckCheck,
  ChevronRight,
  KeyRound,
  Loader2,
  Megaphone,
  Swords,
  Trophy,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useNotifications } from '../hooks/useNotifications';
import { formatNotificationTime } from '../lib/notifications';
import type { NotificationCategory } from '../types/models';

type NotifTab = 'all' | 'matches' | 'wallet' | 'prizes';

function getCategoryMeta(category: NotificationCategory) {
  switch (category) {
    case 'room':
      return {
        icon: KeyRound,
        boxClass: 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300',
      };
    case 'match':
      return {
        icon: Swords,
        boxClass: 'bg-[#C6FF2E]/10 border-[#C6FF2E]/30 text-[#C6FF2E]',
      };
    case 'wallet':
      return {
        icon: Wallet,
        boxClass: 'bg-[#C6FF2E]/10 border-[#C6FF2E]/30 text-[#C6FF2E]',
      };
    case 'prize':
      return {
        icon: Trophy,
        boxClass: 'bg-yellow-500/15 border-yellow-500/35 text-yellow-300',
      };
    case 'announcement':
      return {
        icon: Megaphone,
        boxClass: 'bg-violet-500/15 border-violet-500/35 text-violet-300',
      };
  }
}

export function NotificationsPage() {
  const navigate = useNavigate();
  const { user, authReady } = useAuth();
  const {
    notifications,
    unreadIds,
    unreadCount,
    loading,
    markAsRead,
    markAllAsRead,
    browserPermission,
    browserAlertsEnabled,
    isInIframe,
    isNativeApp,
    fcmSyncStatus,
    fcmErrorDetail,
    requestBrowserAlerts,
    toggleBrowserAlerts,
  } = useNotifications();

  const [tab, setTab] = useState<NotifTab>('all');
  const [testAlertStatus, setTestAlertStatus] = useState<string | null>(null);

  const handleTestTrayAlert = async () => {
    setTestAlertStatus(null);
    if (isNativeApp) {
      const { showNativeAndroidNotification } = await import('../lib/matrixVoice');
      const ok = await showNativeAndroidNotification({
        title: 'Matrix Arena Test Alert',
        body: 'Phone notification bar aur lock-screen alerts working hain!',
        link: '/notifications',
        id: `test-${Date.now()}`,
      });
      setTestAlertStatus(ok ? 'Test notification bhej di gayi!' : 'Permission blocked — Enable Notifications par tap karein.');
      return;
    }
    const { showOuterSystemNotification } = await import('../lib/pushNotifications');
    const ok = await showOuterSystemNotification({
      title: 'Matrix Arena Test Alert',
      body: 'Browser notification bar working hai!',
      url: '/notifications',
      tag: `test-${Date.now()}`,
    });
    setTestAlertStatus(ok ? 'Test notification bhej di gayi!' : 'Browser notification permission allow karein.');
  };

  const filtered = useMemo(() => {
    if (tab === 'all') return notifications;
    if (tab === 'matches') {
      return notifications.filter(
        (n) => n.category === 'room' || n.category === 'match' || n.category === 'announcement',
      );
    }
    if (tab === 'wallet') {
      return notifications.filter((n) => n.category === 'wallet');
    }
    return notifications.filter((n) => n.category === 'prize');
  }, [notifications, tab]);

  if (!user && authReady) {
    return (
      <div className="max-w-lg mx-auto py-12 text-center bg-[#11141B] border border-[#242A37] rounded-2xl p-8 space-y-4">
        <Bell className="w-10 h-10 text-[#C6FF2E] mx-auto" aria-hidden="true" />
        <h1 className="font-display text-3xl font-bold text-white">Notifications</h1>
        <p className="text-sm text-slate-400">
          Sign in to receive Room ID alerts, match confirmations, wallet updates, and prize payouts.
        </p>
        <Link
          to="/auth"
          state={{ from: '/notifications' }}
          className="inline-flex items-center justify-center px-5 py-2.5 rounded-xl bg-[#C6FF2E] hover:brightness-110 text-[#07080A] text-sm font-bold transition-colors"
        >
          Sign In
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            to="/"
            aria-label="Back to Lobby"
            className="min-w-[44px] min-h-[44px] rounded-xl bg-[#10131A] hover:bg-[#171C26] border border-[#222938] flex items-center justify-center text-slate-200 transition-colors shrink-0"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          </Link>
          <h1 className="font-display text-2xl md:text-3xl font-bold tracking-wide text-white flex items-center gap-2">
            <span>Notifications</span>
            {unreadCount > 0 && (
              <span className="px-2 py-0.5 rounded-md bg-[#C6FF2E] text-[#07080A] text-xs font-mono font-bold">
                {unreadCount}
              </span>
            )}
          </h1>
        </div>

        {notifications.length > 0 && (
          <button
            type="button"
            onClick={markAllAsRead}
            disabled={unreadCount === 0}
            className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 rounded-xl bg-[#11141B] hover:bg-[#1B202B] border border-[#242A37] text-xs font-semibold text-slate-200 disabled:opacity-45 self-start sm:self-auto transition-colors"
          >
            <CheckCheck className="w-4 h-4 text-[#C6FF2E]" aria-hidden="true" />
            Mark all read
          </button>
        )}
      </div>

      {/* Outer System & Push Notification Permission Strip */}
      {(isNativeApp || (!isInIframe && browserPermission !== 'unsupported')) && (
        <div className="rounded-2xl bg-[#11141B] border border-[#242A37] px-4 py-3.5 space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-9 h-9 rounded-xl bg-[#1F2532] border border-[#343D50] flex items-center justify-center text-[#C6FF2E] shrink-0">
                {browserPermission === 'denied' ||
                (browserPermission === 'granted' && !browserAlertsEnabled) ? (
                  <BellOff className="w-4 h-4 text-slate-400" aria-hidden="true" />
                ) : (
                  <BellRing className="w-4 h-4" aria-hidden="true" />
                )}
              </span>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white">
                  {isNativeApp ? 'Android Push Alerts' : 'Push Alerts'}
                </div>
                <div className="text-[11px] text-slate-400 leading-snug break-words">
                  {browserPermission === 'granted'
                    ? browserAlertsEnabled
                      ? fcmSyncStatus === 'synced'
                        ? 'Active (Device Registered)'
                        : fcmSyncStatus === 'syncing'
                          ? 'Registering device token...'
                          : fcmSyncStatus === 'error'
                            ? fcmErrorDetail || 'Sync error — tap Sync Push Token'
                            : 'Enabled'
                      : 'Paused'
                    : browserPermission === 'denied'
                      ? 'Blocked in phone settings'
                      : 'Turn on alerts'}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {browserPermission !== 'granted' ? (
                <button
                  type="button"
                  onClick={() => void requestBrowserAlerts()}
                  className="px-3.5 py-2 rounded-xl bg-[#C6FF2E] hover:brightness-110 text-[#07080A] text-xs font-bold whitespace-nowrap transition-all"
                >
                  Enable Notifications
                </button>
              ) : isNativeApp && fcmSyncStatus !== 'synced' ? (
                <button
                  type="button"
                  onClick={() => void requestBrowserAlerts()}
                  className="px-3.5 py-2 rounded-xl bg-[#C6FF2E] hover:brightness-110 text-[#07080A] text-xs font-bold whitespace-nowrap transition-all"
                >
                  Sync Push Token
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => toggleBrowserAlerts(!browserAlertsEnabled)}
                  className={`px-3.5 py-2 rounded-xl border text-xs font-semibold whitespace-nowrap transition-colors ${
                    browserAlertsEnabled
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                      : 'bg-[#0C0E13] border-[#2E3646] text-slate-300'
                  }`}
                >
                  {browserAlertsEnabled ? 'Enabled' : 'Turn On'}
                </button>
              )}

              <button
                type="button"
                onClick={() => void handleTestTrayAlert()}
                className="px-3 py-2 rounded-xl bg-[#0C0E13] hover:bg-[#1B202B] border border-[#2E3646] text-xs font-semibold text-slate-200 whitespace-nowrap transition-colors"
              >
                Test Alert
              </button>
            </div>
          </div>

          {testAlertStatus && (
            <div className="text-[11px] font-medium text-[#C6FF2E] pl-12">
              {testAlertStatus}
            </div>
          )}
        </div>
      )}

      {/* Filter Tabs */}
      {notifications.length > 0 && (
        <div
          role="tablist"
          aria-label="Filter notifications"
          className="grid grid-cols-4 sm:inline-flex items-center gap-1 p-1 rounded-xl bg-[#11141B] border border-[#242A37] w-full sm:w-auto"
        >
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'matches', label: 'Matches' },
              { id: 'wallet', label: 'Wallet' },
              { id: 'prizes', label: 'Prizes' },
            ] as { id: NotifTab; label: string }[]
          ).map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(item.id)}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-gradient-to-r from-[#C6FF2E] to-[#9BE814] text-[#07080A] font-bold'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Notification Feed */}
      {loading ? (
        <div className="py-16 flex justify-center">
          <Loader2 className="w-7 h-7 text-[#C6FF2E] animate-spin" aria-label="Loading notifications" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl bg-[#11141B] border border-[#242A37] p-8 text-center space-y-2">
          <Bell className="w-9 h-9 text-slate-500 mx-auto" aria-hidden="true" />
          <p className="text-sm font-medium text-slate-400">No notifications yet</p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((item) => {
            const isUnread = unreadIds.has(item.id);
            const meta = getCategoryMeta(item.category);
            const Icon = meta.icon;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  markAsRead(item.id);
                  navigate(item.link);
                }}
                className={`w-full text-left rounded-2xl border p-4 flex items-start gap-3.5 transition-colors ${
                  isUnread
                    ? 'bg-[#181C25] border-[#C6FF2E]/50 hover:bg-[#1F2532]'
                    : 'bg-[#11141B] border-[#242A37] hover:bg-[#181C25]'
                }`}
              >
                <span
                  className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 ${meta.boxClass}`}
                >
                  <Icon className="w-4 h-4" aria-hidden="true" />
                </span>

                <div className="flex-1 min-w-0 space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      {isUnread && (
                        <span
                          aria-label="Unread"
                          className="w-2 h-2 rounded-full bg-[#C6FF2E] shrink-0"
                        />
                      )}
                      <span
                        className={`text-sm font-bold truncate ${
                          isUnread ? 'text-white' : 'text-slate-200'
                        }`}
                      >
                        {item.title}
                      </span>
                    </div>
                    <span className="text-[11px] font-mono text-slate-400 whitespace-nowrap shrink-0">
                      {formatNotificationTime(item.timestampMs)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">{item.message}</p>
                </div>

                <ChevronRight className="w-4 h-4 text-slate-500 shrink-0 mt-1" aria-hidden="true" />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
