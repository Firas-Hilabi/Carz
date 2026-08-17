import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { en, type TranslationKey } from './en.js';
import { ar } from './ar.js';

export type Locale = 'en' | 'ar';
export type Direction = 'ltr' | 'rtl';

const DICTIONARIES: Record<Locale, Record<TranslationKey, string>> = { en, ar };
const DIRECTIONS: Record<Locale, Direction> = { en: 'ltr', ar: 'rtl' };
const STORAGE_KEY = 'carz.locale';

export type Translate = (
  key: TranslationKey,
  values?: Record<string, string | number>,
) => string;

interface LocaleContextValue {
  locale: Locale;
  dir: Direction;
  t: Translate;
  setLocale: (locale: Locale) => void;
  intlLocale: string;
}

const LocaleContext = createContext<LocaleContextValue | null>(null);

function detectInitialLocale(): Locale {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === 'en' || stored === 'ar') return stored;
  } catch {
  }
  return navigator.language?.toLowerCase().startsWith('ar') ? 'ar' : 'en';
}

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(detectInitialLocale);

  const dir = DIRECTIONS[locale];

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = dir;
  }, [locale, dir]);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
    }
  }, []);

  const t = useCallback<Translate>(
    (key, values) => {
      const template = DICTIONARIES[locale][key] ?? en[key] ?? key;
      if (!values) return template;

      return template.replace(/\{(\w+)\}/g, (match, name: string) =>
        name in values ? String(values[name]) : match,
      );
    },
    [locale],
  );

  const value = useMemo<LocaleContextValue>(
    () => ({
      locale,
      dir,
      t,
      setLocale,
      intlLocale: locale === 'ar' ? 'ar-SA-u-nu-latn' : 'en-SA',
    }),
    [locale, dir, t, setLocale],
  );

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale(): LocaleContextValue {
  const context = useContext(LocaleContext);
  if (!context) throw new Error('useLocale must be used inside a LocaleProvider');
  return context;
}

export function useT(): Translate {
  return useLocale().t;
}

export type { TranslationKey };
