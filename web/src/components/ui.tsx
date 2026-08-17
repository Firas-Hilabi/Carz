import {
  forwardRef,
  useId,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
} from 'react';

type ButtonVariant = 'primary' | 'secondary' | 'ghost';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  loading?: boolean;
  fullWidth?: boolean;
}

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary:
    'bg-accent text-accent-ink hover:bg-accent-hover shadow-sm shadow-accent/25 disabled:shadow-none',
  secondary:
    'bg-surface text-ink border border-border-strong hover:border-accent hover:text-accent',
  ghost: 'text-muted hover:text-ink hover:bg-accent-soft',
};

export function Button({
  variant = 'primary',
  loading = false,
  fullWidth = false,
  className = '',
  children,
  disabled,
  ...rest
}: ButtonProps) {
  return (
    <button
      className={[
        'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold',
        'transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50',
        BUTTON_VARIANTS[variant],
        fullWidth ? 'w-full' : '',
        className,
      ].join(' ')}
      disabled={disabled || loading}
      {...rest}
    >
      {loading && (
        <span
          className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent"
          aria-hidden="true"
        />
      )}
      {children}
    </button>
  );
}

export function Card({
  children,
  className = '',
  as: Tag = 'div',
}: {
  children: ReactNode;
  className?: string;
  as?: 'div' | 'section' | 'li';
}) {
  return (
    <Tag
      className={`rounded-2xl border border-border bg-surface p-5 sm:p-6 ${className}`}
    >
      {children}
    </Tag>
  );
}

export function SectionTitle({
  title,
  description,
}: {
  title: string;
  description?: string;
}) {
  return (
    <div className="mb-5">
      <h2 className="text-lg font-semibold tracking-tight text-ink sm:text-xl">{title}</h2>
      {description && <p className="mt-1 text-sm text-muted">{description}</p>}
    </div>
  );
}

interface FieldShellProps {
  label: string;
  error?: string;
  hint?: string;
  required?: boolean;
  children: (ids: { inputId: string; describedBy: string | undefined }) => ReactNode;
}

export function FieldShell({ label, error, hint, required, children }: FieldShellProps) {
  const inputId = useId();
  const hintId = `${inputId}-hint`;
  const errorId = `${inputId}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null]
    .filter(Boolean)
    .join(' ');

  return (
    <div>
      <label htmlFor={inputId} className="mb-1.5 block text-sm font-medium text-ink">
        {label}
        {required && (
          <span className="ms-1 text-negative" aria-hidden="true">
            *
          </span>
        )}
      </label>

      {children({ inputId, describedBy: describedBy || undefined })}

      {hint && !error && (
        <p id={hintId} className="mt-1.5 text-xs text-faint">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} role="alert" className="mt-1.5 text-xs font-medium text-negative">
          {error}
        </p>
      )}
    </div>
  );
}

const CONTROL_CLASS =
  'w-full min-h-11 rounded-xl border bg-surface px-3.5 text-base text-ink placeholder:text-faint ' +
  'transition-colors sm:text-sm';

interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> {
  label: string;
  error?: string;
  hint?: string;
  adornment?: ReactNode;
}

export const TextField = forwardRef<HTMLInputElement, TextFieldProps>(function TextField(
  { label, error, hint, required, adornment, className = '', ...rest },
  ref,
) {
  return (
    <FieldShell label={label} error={error} hint={hint} required={required}>
      {({ inputId, describedBy }) => (
        <div className="relative">
          {adornment && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 start-0 flex w-9 items-center justify-center text-muted"
            >
              {adornment}
            </span>
          )}
          <input
            ref={ref}
            id={inputId}
            aria-describedby={describedBy}
            aria-invalid={error ? true : undefined}
            className={[
              CONTROL_CLASS,
              adornment ? 'ps-9' : '',
              error ? 'border-negative' : 'border-border-strong focus:border-accent',
              className,
            ].join(' ')}
            {...rest}
          />
        </div>
      )}
    </FieldShell>
  );
});

export function Checkbox({
  checked,
  onChange,
  error,
  children,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  error?: string;
  children: ReactNode;
}) {
  const id = useId();
  const errorId = `${id}-error`;

  return (
    <div>
      <div className="flex gap-3">
        <input
          id={id}
          type="checkbox"
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
          aria-describedby={error ? errorId : undefined}
          aria-invalid={error ? true : undefined}
          className="mt-0.5 size-5 shrink-0 accent-accent"
        />
        <label htmlFor={id} className="text-sm leading-relaxed text-muted">
          {children}
        </label>
      </div>
      {error && (
        <p id={errorId} role="alert" className="mt-1.5 text-xs font-medium text-negative">
          {error}
        </p>
      )}
    </div>
  );
}

export type PillTone = 'neutral' | 'positive' | 'caution' | 'negative' | 'accent';

const PILL_TONES: Record<PillTone, string> = {
  neutral: 'bg-canvas text-muted border-border',
  positive: 'bg-positive-soft text-positive border-positive/30',
  caution: 'bg-caution-soft text-caution border-caution/30',
  negative: 'bg-negative-soft text-negative border-negative/30',
  accent: 'bg-accent-soft text-accent border-accent/30',
};

export function StatusPill({
  tone = 'neutral',
  children,
}: {
  tone?: PillTone;
  children: ReactNode;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${PILL_TONES[tone]}`}
    >
      {children}
    </span>
  );
}

export function Skeleton({ className = '' }: { className?: string }) {
  return (
    <div className={`shimmer relative overflow-hidden rounded-xl bg-border/60 ${className}`} />
  );
}
