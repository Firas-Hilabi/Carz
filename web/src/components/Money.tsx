import { useLocale } from '../i18n/index.js';
import { formatAmount } from '../lib/format.js';
import { RiyalSymbol } from './RiyalSymbol.js';

export function Money({
  amount,
  className = '',
  symbolClassName = '',
}: {
  amount: number | null | undefined;
  className?: string;
  symbolClassName?: string;
}) {
  const { locale, intlLocale } = useLocale();

  if (amount === null || amount === undefined) {
    return <span className={className}>—</span>;
  }

  const formatted = formatAmount(intlLocale, amount);

  return (
    <span className={`inline-flex items-baseline gap-1 ${className}`} dir="ltr">
      {locale === 'ar' ? (
        <>
          <span>{formatted}</span>
          <RiyalSymbol className={symbolClassName} />
        </>
      ) : (
        <>
          <RiyalSymbol className={symbolClassName} />
          <span>{formatted}</span>
        </>
      )}
    </span>
  );
}
