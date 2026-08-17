import { useLocale } from '../i18n/index.js';

export function LanguageToggle() {
  const { locale, setLocale, t } = useLocale();
  const next = locale === 'en' ? 'ar' : 'en';

  return (
    <button
      type="button"
      onClick={() => setLocale(next)}
      aria-label={t('app.switchLanguageLabel')}
      className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border px-3 text-sm font-semibold text-muted transition-colors hover:border-accent hover:text-accent"
    >
      <svg viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.6">
        <circle cx="10" cy="10" r="7.5" />
        <path d="M2.5 10h15M10 2.5c2 2.4 3 4.9 3 7.5s-1 5.1-3 7.5c-2-2.4-3-4.9-3-7.5s1-5.1 3-7.5Z" />
      </svg>
      <span lang={next}>{t('app.switchLanguage')}</span>
    </button>
  );
}
