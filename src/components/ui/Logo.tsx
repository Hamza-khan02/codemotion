export function LogoMark({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden className="logo-mark">
      <defs>
        <linearGradient id="cm-logo-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#22e5ff" />
          <stop offset="1" stopColor="#8b5cf6" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="15" fill="#0b0d13" stroke="rgba(255,255,255,0.08)" />
      <g fill="url(#cm-logo-g)">
        <circle cx="18" cy="20" r="3" />
        <circle cx="30" cy="16" r="2.4" />
        <circle cx="42" cy="22" r="3.2" />
        <circle cx="22" cy="32" r="2.6" />
        <circle cx="34" cy="30" r="3.4" />
        <circle cx="46" cy="34" r="2.2" />
        <circle cx="16" cy="44" r="2.2" />
        <circle cx="28" cy="44" r="3" />
        <circle cx="40" cy="46" r="2.6" />
        <circle cx="50" cy="48" r="1.8" />
        <circle cx="24" cy="54" r="1.6" />
        <circle cx="38" cy="56" r="2" />
      </g>
    </svg>
  );
}

export function Logo({ size = 26, compact = false }: { size?: number; compact?: boolean }) {
  return (
    <span className="logo">
      <LogoMark size={size} />
      {!compact && (
        <span className="logo__word">
          CODE<span>MOTION</span>
        </span>
      )}
    </span>
  );
}
