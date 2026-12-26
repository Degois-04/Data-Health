import { useId } from 'react';

export function BrandLogoIcon({ className = 'w-6 h-6 shrink-0' }: { className?: string }) {
  const uid = useId();
  const bgId = `dh-bg-${uid}`;
  const pulseId = `dh-pulse-${uid}`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient id={bgId} x1="2" y1="2" x2="30" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0F1F21" />
          <stop offset="100%" stopColor="#1E3A8A" />
        </linearGradient>
        <linearGradient id={pulseId} x1="7" y1="20" x2="25" y2="11" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#34D399" />
          <stop offset="100%" stopColor="#60A5FA" />
        </linearGradient>
      </defs>
      <rect x="1.5" y="1.5" width="29" height="29" rx="7.5" fill={`url(#${bgId})`} stroke="#334155" strokeWidth="1" />
      <rect x="7" y="7" width="18" height="18" rx="3" stroke="#FFFFFF" strokeOpacity="0.32" strokeWidth="1.5" />
      <line x1="7" y1="13" x2="25" y2="13" stroke="#FFFFFF" strokeOpacity="0.22" strokeWidth="1.3" />
      <line x1="13" y1="7" x2="13" y2="25" stroke="#FFFFFF" strokeOpacity="0.22" strokeWidth="1.3" />
      <rect x="8.2" y="8.2" width="3.6" height="3.6" rx="0.8" fill="#34D399" fillOpacity="0.7" />
      <path
        d="M7.5 18.8H11.2L13.8 12.6L17.4 21.4L20.4 15.8H24.5"
        stroke={`url(#${pulseId})`}
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
