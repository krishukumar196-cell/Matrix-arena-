import { useId } from 'react';

interface ArenaEmblemProps {
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
  className?: string;
}

const SIZE_MAP = {
  sm: 'w-9 h-9',
  md: 'w-14 h-14',
  lg: 'w-16 h-16',
} as const;

export function ArenaEmblem({ size = 'md', loading = false, className = '' }: ArenaEmblemProps) {
  const gradId = useId();

  return (
    <div
      className={`relative inline-flex items-center justify-center shrink-0 ${SIZE_MAP[size]} ${className}`}
      aria-hidden="true"
    >
      {loading && (
        <span
          className="absolute -inset-1.5 rounded-full border-2 border-transparent border-t-[#FF7A18] border-r-[#FFB020] animate-spin"
        />
      )}
      <div className="w-full h-full rounded-full bg-gradient-to-br from-[#231B45] to-[#120E24] border-2 border-[#FFB020] shadow-[0_0_20px_rgba(255,140,26,0.22)] flex items-center justify-center p-1.5">
        <svg viewBox="0 0 64 64" className="w-full h-full" fill="none">
          <defs>
            <linearGradient id={gradId} x1="12" y1="8" x2="52" y2="56" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFE17D" />
              <stop offset="50%" stopColor="#FFB020" />
              <stop offset="100%" stopColor="#FF6B1A" />
            </linearGradient>
          </defs>
          <path
            d="M34.5 9C24 13.5 17 22.8 17 33.4C17 44.3 25.2 53 35.6 53C43.2 53 49.4 48.3 51.8 41.7C47.7 43.9 43.2 44.3 39.2 42.6C35 40.8 32.5 36.8 32.9 32.2C33.4 27.1 37.9 23.7 42.9 24.4C45.3 24.8 47.4 26 48.8 27.6C48.1 20.1 42.5 12.7 34.5 9Z"
            fill={`url(#${gradId})`}
          />
          <path
            d="M27.5 23.5L36.5 20L32.8 28.5L26 29.8L27.5 23.5Z"
            fill="#120E24"
            opacity="0.7"
          />
          <circle cx="38.5" cy="19.5" r="2.1" fill="#FFF3C4" />
        </svg>
      </div>
    </div>
  );
}
