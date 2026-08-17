import Calendar from 'react-calendar';
import type { Direction, Locale } from '../i18n/index.js';

export interface CalendarProps {
  locale: Locale;
  dir: Direction;
  selected: Date | undefined;
  startYear: number;
  endYear: number;
  onSelect: (date: Date) => void;
}

export default function CalendarPanel({
  locale,
  dir,
  selected,
  startYear,
  endYear,
  onSelect,
}: CalendarProps) {
  const today = new Date();

  const anchor = selected ?? new Date(Math.min(endYear, today.getFullYear() - 30), 0, 1);

  return (
    <div dir={dir} className="carz-calendar">
      <Calendar
        locale={locale === 'ar' ? 'ar-SA-u-nu-latn' : 'en-GB'}
        calendarType={locale === 'ar' ? 'gregory' : 'iso8601'}
        formatShortWeekday={(activeLocale, date) =>
          new Intl.DateTimeFormat(activeLocale, {
            weekday: locale === 'ar' ? 'narrow' : 'short',
          }).format(date)
        }
        value={selected ?? null}
        defaultActiveStartDate={anchor}
        defaultView={selected ? 'month' : 'decade'}
        minDetail="decade"
        maxDetail="month"
        minDate={new Date(startYear, 0, 1)}
        maxDate={today}
        showNeighboringMonth={false}
        showFixedNumberOfWeeks={false}
        onChange={(value) => {
          const date = Array.isArray(value) ? value[0] : value;
          if (date instanceof Date) onSelect(date);
        }}
      />
    </div>
  );
}
