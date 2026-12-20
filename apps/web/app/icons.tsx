const p = {
  width: 24,
  height: 24,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
} as const;

export const HomeIcon = () => (
  <svg {...p}>
    <path d="M3 11l9-8 9 8M5 10v10h14V10" />
  </svg>
);
export const BookIcon = () => (
  <svg {...p}>
    <path d="M4 4h7a3 3 0 013 3v13a2 2 0 00-2-2H4zM20 4h-6" />
    <path d="M20 4v14h-6" />
  </svg>
);
export const DashIcon = () => (
  <svg {...p}>
    <path d="M4 4h7v7H4zM13 4h7v4h-7zM13 11h7v9h-7zM4 14h7v6H4z" />
  </svg>
);
export const MenuIcon = () => (
  <svg {...p}>
    <path d="M4 6h16M4 12h16M4 18h16" />
  </svg>
);
export const CheckIcon = () => (
  <svg {...p} width={16} height={16}>
    <path d="M5 12l5 5 9-10" />
  </svg>
);
export const ChevronIcon = () => (
  <svg {...p} width={20} height={20} className="chev">
    <path d="M9 6l6 6-6 6" />
  </svg>
);
export const StarIcon = ({ filled }: { filled?: boolean }) => (
  <svg {...p} width={20} height={20} fill={filled ? 'currentColor' : 'none'}>
    <path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" />
  </svg>
);
export const AlertCircleIcon = () => (
  <svg {...p} width={20} height={20}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 8v5M12 16.5v.01" />
  </svg>
);
export const TrophyIcon = () => (
  <svg {...p}>
    <path d="M7 4h10v5a5 5 0 01-10 0zM7 6H4v1a3 3 0 003 3M17 6h3v1a3 3 0 01-3 3M12 14v4M8 20h8" />
  </svg>
);
export const AwardIcon = () => (
  <svg {...p} fill="currentColor">
    <circle cx="12" cy="9" r="6" />
    <path d="M8.5 14L7 21l5-3 5 3-1.5-7" />
  </svg>
);
export const LockIcon = () => (
  <svg {...p}>
    <rect x="5" y="11" width="14" height="9" rx="2" />
    <path d="M8 11V8a4 4 0 018 0v3" />
  </svg>
);
