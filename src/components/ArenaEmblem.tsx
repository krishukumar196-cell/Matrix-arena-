interface ArenaEmblemProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  loading?: boolean;
  className?: string;
}

const SIZE_MAP = {
  sm: 'w-9 h-9',
  md: 'w-14 h-14',
  lg: 'w-20 h-20',
  xl: 'w-28 h-28',
} as const;

export function ArenaEmblem({ size = 'md', loading = false, className = '' }: ArenaEmblemProps) {
  return (
    <div
      className={`relative inline-flex items-center justify-center shrink-0 ${SIZE_MAP[size]} ${className}`}
      aria-hidden="true"
    >
      {loading && (
        <span className="absolute -inset-2 rounded-full border-2 border-transparent border-t-[#C6FF2E] border-r-[#9BE814] animate-spin" />
      )}
      <div className="w-full h-full rounded-full bg-black border-2 border-[#C6FF2E]/85 shadow-[0_0_24px_rgba(198,255,46,0.28)] overflow-hidden p-0.5">
        <img
          src="/matrix-logo.png"
          alt="Matrix Arena Logo"
          className="w-full h-full object-contain rounded-full"
        />
      </div>
    </div>
  );
}
