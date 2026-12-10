/**
 * Decorative product illustration for the sign-in panel: a stylized task board
 * with a progress ring. Purely visual (aria-hidden); it shows no real data.
 */
export function AuthIllustration() {
  return (
    <svg viewBox="0 0 400 290" className="h-auto w-full" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="ai-card" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.98" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0.9" />
        </linearGradient>
        <filter id="ai-shadow" x="-20%" y="-20%" width="140%" height="150%">
          <feDropShadow dx="0" dy="10" stdDeviation="12" floodColor="#0b1626" floodOpacity="0.28" />
        </filter>
      </defs>

      {/* Desk line */}
      <rect x="10" y="270" width="380" height="4" rx="2" fill="#ffffff" fillOpacity="0.25" />

      {/* Main board window */}
      <g filter="url(#ai-shadow)">
        <rect x="30" y="30" width="270" height="215" rx="18" fill="url(#ai-card)" />
      </g>
      <circle cx="52" cy="52" r="5" fill="#76243f" fillOpacity="0.25" />
      <circle cx="68" cy="52" r="5" fill="#76243f" fillOpacity="0.25" />
      <circle cx="84" cy="52" r="5" fill="#76243f" fillOpacity="0.25" />
      <rect x="200" y="46" width="82" height="12" rx="6" fill="#f1f3f6" />

      {/* Three columns */}
      {[0, 1, 2].map((c) => (
        <g key={c} transform={`translate(${48 + c * 84} 76)`}>
          <rect width="72" height="8" rx="4" fill="#172b45" fillOpacity="0.18" />
          {[0, 1, 2].slice(0, 3 - (c === 2 ? 1 : 0)).map((r) => (
            <g key={r} transform={`translate(0 ${18 + r * 48})`}>
              <rect width="72" height="40" rx="9" fill={c === 1 && r === 0 ? "#76243f" : "#f1f3f6"} />
              <rect x="9" y="10" width={c === 1 && r === 0 ? 46 : 40} height="6" rx="3" fill={c === 1 && r === 0 ? "#ffffff" : "#172b45"} fillOpacity={c === 1 && r === 0 ? 0.9 : 0.35} />
              <rect x="9" y="23" width="28" height="6" rx="3" fill={c === 1 && r === 0 ? "#ffffff" : "#172b45"} fillOpacity={c === 1 && r === 0 ? 0.55 : 0.18} />
              {c === 2 && <path d="M52 20 l5 5 l9 -10" fill="none" stroke="#0aac23" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />}
            </g>
          ))}
        </g>
      ))}

      {/* Floating progress card */}
      <g filter="url(#ai-shadow)">
        <rect x="248" y="150" width="130" height="110" rx="18" fill="#ffffff" />
      </g>
      <circle cx="290" cy="205" r="26" fill="none" stroke="#f1f3f6" strokeWidth="9" />
      <circle cx="290" cy="205" r="26" fill="none" stroke="#76243f" strokeWidth="9" strokeLinecap="round" strokeDasharray="122 164" transform="rotate(-90 290 205)" />
      <rect x="327" y="187" width="38" height="7" rx="3.5" fill="#172b45" fillOpacity="0.35" />
      <rect x="327" y="201" width="28" height="7" rx="3.5" fill="#172b45" fillOpacity="0.18" />
      <rect x="327" y="215" width="34" height="7" rx="3.5" fill="#172b45" fillOpacity="0.18" />

      {/* Floating check badge */}
      <g filter="url(#ai-shadow)">
        <circle cx="318" cy="52" r="24" fill="#ffffff" />
      </g>
      <path d="M307 52 l8 8 l14 -16" fill="none" stroke="#76243f" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />

      {/* Sparkles */}
      <path d="M362 108 l3 8 l8 3 l-8 3 l-3 8 l-3 -8 l-8 -3 l8 -3 z" fill="#ffffff" fillOpacity="0.8" />
      <path d="M18 120 l2 5 l5 2 l-5 2 l-2 5 l-2 -5 l-5 -2 l5 -2 z" fill="#ffffff" fillOpacity="0.6" />
    </svg>
  );
}
