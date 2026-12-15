import { useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Bell,
  BellRing,
  CheckCheck,
  ChevronRight,
  KeyRound,
  Megaphone,
  Swords,
  Trophy,
  Wallet,
  X,
} from 'lucide-react';
import { useNotifications } from '../hooks/useNotifications';
import { formatNotificationTime } from '../lib/notifications';
import type { NotificationCategory } from '../types/models';

interface NotificationDrawerProps {
  open: boolean;
  onClose: () => void;
}

function getDrawerCategoryMeta(category: NotificationCategory) {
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

export function NotificationDrawer({ open, onClose }: NotificationDrawerProps) {
  const navigate = useNavigate();
  const {
    notifications,
    unreadIds,
    unreadCount,
    markAsRead,
    markAllAsRead,
    browserPermission,
    isInIframe,
    isNativeApp,
    requestBrowserAlerts,
  } = useNotifications();

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Notifications Drawer"
      className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm"
      onClick={onClose}
    >
      <aside
        className="w-full max-w-md h-full bg-[#0B0D11] border-l border-[#242A37] shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drawer Header */}
        <div className="px-4 py-4 border-b border-[#1E232E] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-[#C6FF2E]/15 border border-[#C6FF2E]/40 flex items-center justify-center text-[#C6FF2E] shrink-0">
              <Bell className="w-4 h-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="font-display text-xl font-bold text-white flex items-center gap-2">
                <span>Notifications</span>
                {unreadCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-[#9BE814] text-[#07080A] text-[10px] font-mono font-bold">
                    {unreadCount}
                  </span>
                )}
              </div>
              <div className="text-[11px] text-slate-400">
                Admin broadcasts, Room IDs &amp; wallet updates
              </div>
            </div>
          </div>

          <button
            type="button"
            aria-label="Close notifications drawer"
            onClick={onClose}
            className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-400 hover:text-white hover:bg-[#1F2532] shrink-0"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Quick Permission / Mark All Read Controls */}
        <div className="px-4 py-2.5 border-b border-[#1E232E] bg-[#11141B]/70 flex items-center justify-between gap-2">
          {!isNativeApp && !isInIframe && browserPermission === 'default' ? (
            <button
              type="button"
              onClick={() => void requestBrowserAlerts()}
              className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#C6FF2E] hover:text-[#E3FF8A]"
            >
              <BellRing className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Enable Alerts</span>
            </button>
          ) : (
            <Link
              to="/notifications"
              onClick={onClose}
              className="text-[11px] font-semibold text-slate-300 hover:text-[#C6FF2E]"
            >
              Open Full Inbox →
            </Link>
          )}

          {unreadCount > 0 && (
            <button
              type="button"
              onClick={markAllAsRead}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-300 hover:text-white"
            >
              <CheckCheck className="w-3.5 h-3.5 text-[#C6FF2E]" aria-hidden="true" />
              <span>Mark all read</span>
            </button>
          )}
        </div>

        {/* Scrollable Notification Feed */}
        <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
          {notifications.length === 0 ? (
            <div className="py-16 text-center space-y-2.5">
              <Bell className="w-9 h-9 text-slate-500 mx-auto" aria-hidden="true" />
              <div className="text-sm font-semibold text-white">No alerts yet</div>
              <p className="text-xs text-slate-400 max-w-xs mx-auto">
                Admin announcements, Room ID reveals, wallet approvals, and prize payouts will
                appear here instantly.
              </p>
            </div>
          ) : (
            notifications.slice(0, 40).map((item) => {
              const isUnread = unreadIds.has(item.id);
              const meta = getDrawerCategoryMeta(item.category);
              const Icon = meta.icon;

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    markAsRead(item.id);
                    onClose();
                    navigate(item.link);
                  }}
                  className={`w-full text-left rounded-xl border p-3.5 flex items-start gap-3 transition-colors ${
                    isUnread
                      ? 'bg-[#181C25] border-[#C6FF2E]/50 hover:bg-[#1F2532]'
                      : 'bg-[#11141B] border-[#242A37] hover:bg-[#181C25]'
                  }`}
                >
                  <span
                    className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${meta.boxClass}`}
                  >
                    <Icon className="w-4 h-4" aria-hidden="true" />
                  </span>
                  <div className="flex-1 min-w-0 space-y-0.5">
                    <div className="flex items-start justify-between gap-2">
                      <span
                        className={`text-xs font-bold leading-snug ${
                          isUnread ? 'text-white' : 'text-slate-200'
                        }`}
                      >
                        {item.title}
                      </span>
                      <span className="text-[10px] font-mono text-slate-400 whitespace-nowrap shrink-0">
                        {formatNotificationTime(item.timestampMs)}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-300 leading-relaxed line-clamp-3">
                      {item.message}
                    </p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-500 shrink-0 mt-1" aria-hidden="true" />
                </button>
              );
            })
          )}
        </div>

        {/* Drawer Footer */}
        <div className="p-3.5 border-t border-[#1E232E] bg-[#11141B]/80">
          <Link
            to="/notifications"
            onClick={onClose}
            className="w-full min-h-[40px] rounded-xl bg-[#1F2532] hover:bg-[#273040] border border-[#343D50] text-xs font-semibold text-white flex items-center justify-center transition-colors"
          >
            View All Notifications
          </Link>
        </div>
      </aside>
    </div>
  );
}
