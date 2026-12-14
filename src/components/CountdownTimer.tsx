import { useEffect, useState } from 'react';
import { formatCountdown } from '../lib/scoring';

interface CountdownTimerProps {
  targetMs: number;
  pastLabel?: string;
  className?: string;
  onReachZero?: () => void;
}

export function CountdownTimer({
  targetMs,
  pastLabel = 'Started',
  className = '',
  onReachZero,
}: CountdownTimerProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => {
      const next = Date.now();
      setNowMs(next);
      if (next >= targetMs && onReachZero) {
        onReachZero();
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [targetMs, onReachZero]);

  const parts = formatCountdown(targetMs, nowMs);

  return (
    <span className={`font-mono tabular-nums ${className}`}>
      {parts.isPast ? pastLabel : parts.label}
    </span>
  );
}
