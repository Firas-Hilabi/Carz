export type MarkKind = 'scanning' | 'approved' | 'review' | 'rejected' | 'offline';

const COLOURS: Record<MarkKind, string> = {
  scanning: '#6366f1',
  approved: '#10b981',
  review: '#f59e0b',
  rejected: '#f43f5e',
  offline: '#94a3b8',
};

export function StaticMark({ kind, className }: { kind: MarkKind; className?: string }) {
  const colour = COLOURS[kind];

  return (
    <svg
      viewBox="0 0 200 200"
      className={className}
      role="presentation"
      aria-hidden="true"
      fill="none"
    >
      {kind === 'scanning' && (
        <>
          <circle cx="100" cy="100" r="72" stroke={colour} strokeWidth="6" opacity="0.25" />
          <rect
            x="58"
            y="72"
            width="84"
            height="56"
            rx="10"
            stroke={colour}
            strokeWidth="6"
          />
          <circle cx="78" cy="94" r="9" fill={colour} opacity="0.6" />
          <rect x="94" y="87" width="36" height="6" rx="3" fill={colour} opacity="0.6" />
          <rect x="94" y="101" width="24" height="6" rx="3" fill={colour} opacity="0.4" />
        </>
      )}

      {kind === 'approved' && (
        <>
          <circle cx="100" cy="100" r="62" stroke={colour} strokeWidth="9" />
          <path
            d="M73 102 L91 120 L127 82"
            stroke={colour}
            strokeWidth="11"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      )}

      {kind === 'review' && (
        <>
          <circle cx="100" cy="100" r="62" stroke={colour} strokeWidth="9" />
          <circle cx="100" cy="56" r="3.5" fill={colour} opacity="0.55" />
          <rect x="96" y="69" width="8" height="34" rx="4" fill={colour} />
          <rect
            x="96.5"
            y="76"
            width="7"
            height="48"
            rx="3.5"
            fill={colour}
            opacity="0.75"
            transform="rotate(115 100 100)"
          />
          <circle cx="100" cy="100" r="7" fill={colour} />
        </>
      )}

      {kind === 'rejected' && (
        <>
          <circle cx="100" cy="100" r="62" stroke={colour} strokeWidth="9" />
          <rect x="71" y="94.5" width="58" height="11" rx="6" fill={colour} />
        </>
      )}

      {kind === 'offline' && (
        <>
          <rect x="58" y="115" width="16" height="26" rx="5" fill={colour} />
          <rect x="92" y="95" width="16" height="46" rx="5" fill={colour} opacity="0.45" />
          <rect x="126" y="71" width="16" height="70" rx="5" fill={colour} opacity="0.25" />
          <path
            d="M54 58 L146 142"
            stroke={COLOURS.rejected}
            strokeWidth="10"
            strokeLinecap="round"
          />
        </>
      )}
    </svg>
  );
}
