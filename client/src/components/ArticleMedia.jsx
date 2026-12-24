import { useState } from 'react';

function PitchRadarArtwork({ className }) {
  return (
    <div
      className={`relative w-full h-full overflow-hidden bg-gradient-to-br from-slate-950 via-emerald-950 to-slate-900 ${className}`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 400 300" className="w-full h-full" preserveAspectRatio="xMidYMid slice">
        <defs>
          <radialGradient id="stadiumGlow" cx="50%" cy="35%" r="60%">
            <stop offset="0%" stopColor="#10b981" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#0f172a" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="400" height="300" fill="url(#stadiumGlow)" />
        <ellipse cx="200" cy="180" rx="155" ry="90" fill="none" stroke="#10b981" strokeOpacity="0.28" strokeWidth="1.5" />
        <ellipse cx="200" cy="180" rx="95" ry="54" fill="none" stroke="#34d399" strokeOpacity="0.32" strokeDasharray="5 5" strokeWidth="1.2" />
        <rect x="184" y="138" width="32" height="84" rx="3" fill="#d97706" fillOpacity="0.28" stroke="#fbbf24" strokeOpacity="0.45" strokeWidth="1" />
        <path d="M200 180 Q 115 95 55 150" fill="none" stroke="#f59e0b" strokeWidth="2.5" strokeLinecap="round" />
        <circle cx="55" cy="150" r="5" fill="#f59e0b" />
        <path d="M200 180 Q 285 75 340 135" fill="none" stroke="#34d399" strokeWidth="2.5" strokeLinecap="round" />
        <circle cx="340" cy="135" r="5" fill="#34d399" />
        <path d="M200 180 Q 245 105 268 78" fill="none" stroke="#ef4444" strokeWidth="2" strokeDasharray="4 4" strokeLinecap="round" />
        <circle cx="268" cy="78" r="4.5" fill="#ef4444" />
      </svg>
    </div>
  );
}

function SeamAnalysisArtwork({ className }) {
  return (
    <div
      className={`relative w-full h-full overflow-hidden bg-gradient-to-br from-slate-900 via-slate-800 to-emerald-950 ${className}`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 400 300" className="w-full h-full" preserveAspectRatio="xMidYMid slice">
        <g opacity="0.18" stroke="#94a3b8" strokeWidth="1">
          <line x1="0" y1="75" x2="400" y2="75" />
          <line x1="0" y1="150" x2="400" y2="150" />
          <line x1="0" y1="225" x2="400" y2="225" />
          <line x1="100" y1="0" x2="100" y2="300" />
          <line x1="200" y1="0" x2="200" y2="300" />
          <line x1="300" y1="0" x2="300" y2="300" />
        </g>
        <path d="M20 215 Q 150 90 250 185 T 385 110" fill="none" stroke="#fbbf24" strokeWidth="3" strokeLinecap="round" />
        <path d="M20 230 Q 155 125 250 198 T 385 150" fill="none" stroke="#10b981" strokeWidth="2" strokeDasharray="6 5" />
        <circle cx="250" cy="185" r="28" fill="#b91c1c" />
        <circle cx="250" cy="185" r="28" fill="none" stroke="#fecaca" strokeOpacity="0.3" strokeWidth="2" />
        <path d="M229 167 Q 250 185 271 203" fill="none" stroke="#f8fafc" strokeWidth="2.5" strokeDasharray="3 3" />
        <path d="M233 163 Q 254 181 275 199" fill="none" stroke="#f8fafc" strokeWidth="1.2" strokeDasharray="3 3" opacity="0.7" />
      </svg>
    </div>
  );
}

function WagonWheelArtwork({ className }) {
  return (
    <div
      className={`relative w-full h-full overflow-hidden bg-gradient-to-br from-emerald-950 via-slate-900 to-slate-950 ${className}`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 400 300" className="w-full h-full" preserveAspectRatio="xMidYMid slice">
        <circle cx="200" cy="150" r="118" fill="none" stroke="#34d399" strokeOpacity="0.22" strokeWidth="1.5" />
        <circle cx="200" cy="150" r="78" fill="none" stroke="#34d399" strokeOpacity="0.2" strokeWidth="1" strokeDasharray="4 4" />
        <circle cx="200" cy="150" r="38" fill="#065f46" fillOpacity="0.4" />
        <line x1="200" y1="150" x2="295" y2="95" stroke="#10b981" strokeWidth="3" strokeLinecap="round" />
        <line x1="200" y1="150" x2="310" y2="178" stroke="#fbbf24" strokeWidth="2.5" strokeLinecap="round" />
        <line x1="200" y1="150" x2="112" y2="78" stroke="#10b981" strokeWidth="2.5" strokeLinecap="round" />
        <line x1="200" y1="150" x2="108" y2="215" stroke="#fbbf24" strokeWidth="2" strokeLinecap="round" />
        <line x1="200" y1="150" x2="225" y2="255" stroke="#f8fafc" strokeWidth="1.8" strokeOpacity="0.7" strokeLinecap="round" />
        <line x1="200" y1="150" x2="152" y2="245" stroke="#f8fafc" strokeWidth="1.8" strokeOpacity="0.7" strokeLinecap="round" />
        <circle cx="200" cy="150" r="5" fill="#ffffff" />
      </svg>
    </div>
  );
}

export function ArticleMedia({ src, artwork, alt = '', className = '' }) {
  const [imgFailed, setImgFailed] = useState(false);

  if (src && !imgFailed) {
    return (
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`w-full h-full object-cover ${className}`}
      />
    );
  }

  if (artwork === 'seam_analysis') {
    return <SeamAnalysisArtwork className={className} />;
  }
  if (artwork === 'wagon_wheel') {
    return <WagonWheelArtwork className={className} />;
  }
  return <PitchRadarArtwork className={className} />;
}
