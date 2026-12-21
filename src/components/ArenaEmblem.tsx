import { useOptionalPlayerConfig } from '../hooks/usePlayerConfig';

interface ArenaEmblemProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  shape?: 'circle' | 'square';
  loading?: boolean;
  className?: string;
  src?: string;
  alt?: string;
}

const SIZE_MAP = {
  sm: 'w-7 h-7 sm:w-8 sm:h-8',
  md: 'w-12 h-12 sm:w-14 sm:h-14',
  lg: 'w-18 h-18 sm:w-20 sm:h-20',
  xl: 'w-24 h-24 sm:w-28 sm:h-28',
} as const;

export function ArenaEmblem({
  size = 'md',
  shape = 'circle',
  loading = false,
  className = '',
  src,
  alt,
}: ArenaEmblemProps) {
  const config = useOptionalPlayerConfig();
  const customLogo = config?.customization.logoUrl;
  const resolvedSrc =
    src ||
    (customLogo && customLogo !== '/matrix-logo.png'
      ? customLogo
      : '/matrix-logo-hero.png');
  const resolvedAlt = alt || `${config?.customization.appName || 'Matrix Arena'} Logo`;
  const outerShape = shape === 'square' ? 'rounded-[22px]' : 'rounded-full';
  const innerShape = shape === 'square' ? 'rounded-[16px]' : 'rounded-full';

  return (
    <div
      className={`relative inline-flex items-center justify-center shrink-0 ${SIZE_MAP[size]} ${className}`}
      aria-hidden="true"
    >
      {loading && (
        <span
          className={`absolute -inset-2 ${outerShape} border-2 border-transparent border-t-accent border-r-accent-deep animate-spin`}
        />
      )}
      <div
        className={`w-full h-full ${outerShape} bg-black border-2 border-accent/85 shadow-[0_0_24px_rgba(var(--matrix-accent-rgb),0.32)] overflow-hidden ${
          shape === 'square' ? 'p-1.5' : 'p-0.5'
        }`}
      >
        <img
          src={resolvedSrc}
          alt={resolvedAlt}
          referrerPolicy="no-referrer"
          className={`w-full h-full object-contain ${innerShape}`}
        />
      </div>
    </div>
  );
}
