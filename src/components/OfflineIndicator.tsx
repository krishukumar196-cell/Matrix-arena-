import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 md:bottom-5 left-4 right-4 sm:right-auto z-50 inline-flex items-center gap-2 rounded-xl bg-amber-950/95 border border-amber-700/80 px-4 py-2.5 text-xs font-medium text-amber-100 shadow-lg backdrop-blur-md"
    >
      <WifiOff className="w-4 h-4 text-[#F59E0B] shrink-0" aria-hidden="true" />
      <span>Offline Mode — Showing cached app data until connection returns.</span>
    </div>
  );
}
