const PROFILES: Record<string, string> = {
  Sedan:
    'M14 40 L26 40 C29 27 38 22 52 21 L86 21 C99 21 110 26 118 33 L142 37 C152 39 156 43 156 48 L156 54 L14 54 Z',
  SUV:
    'M12 38 L24 38 C27 24 35 18 50 17 L104 17 C116 17 126 22 133 30 L152 35 C160 37 164 41 164 47 L164 56 L12 56 Z',
  Crossover:
    'M13 39 L25 39 C28 25 37 20 51 19 L95 19 C108 19 118 24 126 32 L148 36 C157 38 161 42 161 48 L161 55 L13 55 Z',
};

export function CarArt({
  bodyType,
  className = '',
  tone = 'var(--color-accent)',
}: {
  bodyType: string;
  className?: string;
  tone?: string;
}) {
  const path = PROFILES[bodyType] ?? PROFILES.Sedan;
  const wheelY = bodyType === 'SUV' ? 56 : 54;

  return (
    <svg viewBox="0 0 176 72" className={className} aria-hidden="true" fill="none">
      <path d={path} fill={tone} opacity="0.18" />
      <path d={path} stroke={tone} strokeWidth="2.5" strokeLinejoin="round" />
      <circle cx="48" cy={wheelY} r="11" fill="var(--color-surface)" stroke={tone} strokeWidth="2.5" />
      <circle cx="130" cy={wheelY} r="11" fill="var(--color-surface)" stroke={tone} strokeWidth="2.5" />
      <circle cx="48" cy={wheelY} r="4" fill={tone} opacity="0.5" />
      <circle cx="130" cy={wheelY} r="4" fill={tone} opacity="0.5" />
    </svg>
  );
}
