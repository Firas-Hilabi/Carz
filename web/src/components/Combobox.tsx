import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useT } from '../i18n/index.js';
import { FieldShell } from './ui.js';

export interface ComboboxOption {
  value: string;
  label: string;
  hint?: string;
}

interface ComboboxProps {
  label: string;
  value: string;
  options: ComboboxOption[];
  onChange: (value: string) => void;
  error?: string;
  hint?: string;
  required?: boolean;
  placeholder?: string;
}

function normalise(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[ً-ْٰ]/g, '')
      .replace(/[أإآ]/g, 'ا')
      .replace(/ة/g, 'ه')
      .replace(/ى/g, 'ي')
      .trim()
  );
}

export function Combobox({
  label,
  value,
  options,
  onChange,
  error,
  hint,
  required,
  placeholder,
}: ComboboxProps) {
  const t = useT();
  const listboxId = useId();
  const optionIdPrefix = useId();

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const selected = options.find((option) => option.value === value) ?? null;

  const filtered = useMemo(() => {
    const needle = normalise(query);
    if (!needle) return options;
    return options.filter((option) => {
      const haystack = normalise(`${option.label} ${option.hint ?? ''}`);
      return haystack.includes(needle);
    });
  }, [options, query]);

  const displayValue = open ? query : (selected?.label ?? '');

  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) close();
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  });

  useEffect(() => {
    if (!open) return;
    const active = listRef.current?.children[activeIndex] as HTMLElement | undefined;
    active?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, open]);

  function openList() {
    setQuery('');
    setActiveIndex(Math.max(0, options.findIndex((option) => option.value === value)));
    setOpen(true);
  }

  function close() {
    setOpen(false);
    setQuery('');
  }

  function commit(index: number) {
    const option = filtered[index];
    if (!option) return;
    onChange(option.value);
    close();
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        if (!open) {
          openList();
          return;
        }
        setActiveIndex((current) => (current + 1) % Math.max(filtered.length, 1));
        return;

      case 'ArrowUp':
        event.preventDefault();
        if (!open) {
          openList();
          return;
        }
        setActiveIndex(
          (current) => (current - 1 + Math.max(filtered.length, 1)) % Math.max(filtered.length, 1),
        );
        return;

      case 'Home':
        if (open) {
          event.preventDefault();
          setActiveIndex(0);
        }
        return;

      case 'End':
        if (open) {
          event.preventDefault();
          setActiveIndex(filtered.length - 1);
        }
        return;

      case 'Enter':
        if (open) {
          event.preventDefault();
          commit(activeIndex);
        }
        return;

      case 'Escape':
        if (open) {
          event.preventDefault();
          close();
        }
        return;

      case 'Tab':
        if (open && filtered.length > 0) commit(activeIndex);
        return;

      default:
    }
  }

  return (
    <FieldShell label={label} error={error} hint={hint} required={required}>
      {({ inputId, describedBy }) => (
        <div ref={containerRef} className="relative">
          <input
            ref={inputRef}
            id={inputId}
            type="text"
            role="combobox"
            autoComplete="off"
            aria-expanded={open}
            aria-controls={listboxId}
            aria-autocomplete="list"
            aria-describedby={describedBy}
            aria-invalid={error ? true : undefined}
            aria-activedescendant={
              open && filtered[activeIndex] ? `${optionIdPrefix}-${activeIndex}` : undefined
            }
            value={displayValue}
            placeholder={placeholder ?? t('form.search')}
            onChange={(event) => {
              setQuery(event.target.value);
              setActiveIndex(0);
              if (!open) setOpen(true);
            }}
            onKeyDown={onKeyDown}
            onFocus={() => !open && openList()}
            className={[
              'min-h-11 w-full rounded-xl border bg-surface pe-10 ps-3.5 text-base text-ink',
              'transition-colors placeholder:text-faint sm:text-sm',
              error ? 'border-negative' : 'border-border-strong focus:border-accent',
            ].join(' ')}
          />

          <button
            type="button"
            tabIndex={-1}
            aria-hidden="true"
            onClick={() => (open ? close() : (inputRef.current?.focus(), openList()))}
            className="absolute inset-y-0 end-0 flex w-10 items-center justify-center text-faint"
          >
            <svg viewBox="0 0 20 20" className="size-4 fill-current">
              <path d="M5.5 7.5 10 12l4.5-4.5" stroke="currentColor" strokeWidth="1.75" fill="none" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>

          {open && (
            <ul
              ref={listRef}
              id={listboxId}
              role="listbox"
              aria-label={label}
              className="absolute z-20 mt-1 max-h-60 w-full overflow-auto rounded-xl border border-border bg-surface py-1 shadow-lg"
            >
              {filtered.length === 0 && (
                <li className="px-3.5 py-2.5 text-sm text-muted">{t('form.noResults')}</li>
              )}

              {filtered.map((option, index) => {
                const isSelected = option.value === value;
                const isActive = index === activeIndex;

                return (
                  <li
                    key={option.value}
                    id={`${optionIdPrefix}-${index}`}
                    role="option"
                    aria-selected={isSelected}
                    onPointerDown={(event) => {
                      event.preventDefault();
                      commit(index);
                    }}
                    onMouseEnter={() => setActiveIndex(index)}
                    className={[
                      'cursor-pointer px-3.5 py-2.5 text-sm',
                      isActive ? 'bg-accent-soft text-accent' : 'text-ink',
                    ].join(' ')}
                  >
                    <span className="flex items-center justify-between gap-3">
                      <span>{option.label}</span>
                      {isSelected && (
                        <span aria-hidden="true" className="text-accent">
                          ✓
                        </span>
                      )}
                    </span>
                    {option.hint && (
                      <span className="mt-0.5 block text-xs text-muted">{option.hint}</span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </FieldShell>
  );
}
