export function CountryFlag({ code = '', size = 'md', className = '' }) {
  const normalized = String(code || '').trim().toUpperCase();
  const dimensions =
    size === 'sm'
      ? 'h-3.5 w-5 rounded-[2px]'
      : size === 'lg'
        ? 'h-6 w-9 rounded-[4px]'
        : 'h-4 w-6 rounded-[3px]';

  const baseClass = `inline-block shrink-0 overflow-hidden ring-1 ring-black/15 ${dimensions} ${className}`;

  if (normalized === 'IND') {
    return (
      <svg viewBox="0 0 36 24" className={baseClass} role="img" aria-label="India flag">
        <rect width="36" height="8" y="0" fill="#FF9933" />
        <rect width="36" height="8" y="8" fill="#FFFFFF" />
        <rect width="36" height="8" y="16" fill="#138808" />
        <circle cx="18" cy="12" r="2.8" fill="none" stroke="#000080" strokeWidth="0.7" />
        <circle cx="18" cy="12" r="0.6" fill="#000080" />
      </svg>
    );
  }

  if (normalized === 'AUS') {
    return (
      <svg viewBox="0 0 36 24" className={baseClass} role="img" aria-label="Australia flag">
        <rect width="36" height="24" fill="#00008B" />
        <rect width="18" height="12" fill="#012169" />
        <path d="M0 0 L18 12 M18 0 L0 12" stroke="#FFFFFF" strokeWidth="2.2" />
        <path d="M0 0 L18 12 M18 0 L0 12" stroke="#C8102E" strokeWidth="1" />
        <path d="M9 0 V12 M0 6 H18" stroke="#FFFFFF" strokeWidth="3.2" />
        <path d="M9 0 V12 M0 6 H18" stroke="#C8102E" strokeWidth="1.8" />
        <circle cx="9" cy="18" r="2" fill="#FFFFFF" />
        <circle cx="27" cy="6" r="1.1" fill="#FFFFFF" />
        <circle cx="31" cy="10" r="1.1" fill="#FFFFFF" />
        <circle cx="25" cy="12" r="1.1" fill="#FFFFFF" />
        <circle cx="27" cy="18" r="1.2" fill="#FFFFFF" />
      </svg>
    );
  }

  if (normalized === 'PAK') {
    return (
      <svg viewBox="0 0 36 24" className={baseClass} role="img" aria-label="Pakistan flag">
        <rect width="36" height="24" fill="#01411C" />
        <rect width="9" height="24" fill="#FFFFFF" />
        <circle cx="23" cy="12" r="5.5" fill="#FFFFFF" />
        <circle cx="24.8" cy="10.8" r="4.6" fill="#01411C" />
        <polygon points="27,7 27.6,8.7 29.4,8.7 27.9,9.7 28.5,11.4 27,10.3 25.5,11.4 26.1,9.7 24.6,8.7 26.4,8.7" fill="#FFFFFF" />
      </svg>
    );
  }

  if (normalized === 'ENG') {
    return (
      <svg viewBox="0 0 36 24" className={baseClass} role="img" aria-label="England flag">
        <rect width="36" height="24" fill="#FFFFFF" />
        <rect x="15" width="6" height="24" fill="#CE1124" />
        <rect y="9" width="36" height="6" fill="#CE1124" />
      </svg>
    );
  }

  if (normalized === 'NZ') {
    return (
      <svg viewBox="0 0 36 24" className={baseClass} role="img" aria-label="New Zealand flag">
        <rect width="36" height="24" fill="#00247D" />
        <path d="M0 0 L18 12 M18 0 L0 12" stroke="#FFFFFF" strokeWidth="2.2" />
        <path d="M0 0 L18 12 M18 0 L0 12" stroke="#CC142B" strokeWidth="1" />
        <path d="M9 0 V12 M0 6 H18" stroke="#FFFFFF" strokeWidth="3.2" />
        <path d="M9 0 V12 M0 6 H18" stroke="#CC142B" strokeWidth="1.8" />
        <circle cx="27" cy="5.5" r="1.4" fill="#CC142B" stroke="#FFFFFF" strokeWidth="0.4" />
        <circle cx="31.5" cy="10" r="1.4" fill="#CC142B" stroke="#FFFFFF" strokeWidth="0.4" />
        <circle cx="24" cy="11" r="1.3" fill="#CC142B" stroke="#FFFFFF" strokeWidth="0.4" />
        <circle cx="27" cy="18.5" r="1.5" fill="#CC142B" stroke="#FFFFFF" strokeWidth="0.4" />
      </svg>
    );
  }

  if (normalized === 'SA') {
    return (
      <svg viewBox="0 0 36 24" className={baseClass} role="img" aria-label="South Africa flag">
        <rect width="36" height="12" y="0" fill="#E03C31" />
        <rect width="36" height="12" y="12" fill="#001489" />
        <path d="M0 0 L16 12 L0 24" fill="#000000" />
        <path d="M0 0 L18 12 H36 M0 24 L18 12" fill="none" stroke="#FFFFFF" strokeWidth="5.8" />
        <path d="M0 0 L18 12 H36 M0 24 L18 12" fill="none" stroke="#007749" strokeWidth="3.8" />
        <path d="M0 2.5 L12.5 12 L0 21.5" fill="none" stroke="#FFB81C" strokeWidth="1.3" />
      </svg>
    );
  }

  if (normalized === 'BAN') {
    return (
      <svg viewBox="0 0 36 24" className={baseClass} role="img" aria-label="Bangladesh flag">
        <rect width="36" height="24" fill="#006A4E" />
        <circle cx="16.5" cy="12" r="6" fill="#F42A41" />
      </svg>
    );
  }

  if (normalized === 'SL') {
    return (
      <svg viewBox="0 0 36 24" className={baseClass} role="img" aria-label="Sri Lanka flag">
        <rect width="36" height="24" fill="#FFBE29" />
        <rect x="2" y="2" width="5.5" height="20" fill="#00534E" />
        <rect x="7.5" y="2" width="5.5" height="20" fill="#EB7400" />
        <rect x="15" y="2" width="19" height="20" fill="#8D153A" />
        <circle cx="24.5" cy="12" r="4" fill="#FFBE29" />
      </svg>
    );
  }

  if (normalized === 'AFG') {
    return (
      <svg viewBox="0 0 36 24" className={baseClass} role="img" aria-label="Afghanistan flag">
        <rect width="12" height="24" x="0" fill="#000000" />
        <rect width="12" height="24" x="12" fill="#BF0000" />
        <rect width="12" height="24" x="24" fill="#009900" />
        <circle cx="18" cy="12" r="3" fill="none" stroke="#FFFFFF" strokeWidth="0.9" />
      </svg>
    );
  }

  if (normalized === 'WI') {
    return (
      <svg viewBox="0 0 36 24" className={baseClass} role="img" aria-label="West Indies flag">
        <rect width="36" height="24" fill="#7B0041" />
        <circle cx="18" cy="12" r="6" fill="none" stroke="#F6C90E" strokeWidth="1.2" />
        <rect x="17" y="8" width="2" height="8" rx="1" fill="#F6C90E" />
        <circle cx="18" cy="7" r="1.4" fill="#FFFFFF" />
      </svg>
    );
  }

  return (
    <span
      className={`inline-flex items-center justify-center bg-slate-700 text-[9px] font-bold text-white ${dimensions} ${className}`}
      aria-label={normalized || 'Team flag'}
    >
      {normalized.slice(0, 3) || 'TM'}
    </span>
  );
}
