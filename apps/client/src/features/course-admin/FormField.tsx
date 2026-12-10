import type { ReactNode } from 'react';
import { describedBy } from './formStyles';

/**
 * Label + control + hint/error, wired for screen readers: the control should
 * use `id`, `aria-invalid` and `aria-describedby={describedBy(id)}`.
 */
export function FormField({
  id,
  label,
  required,
  hint,
  error,
  trailing,
  className = '',
  children,
}: {
  id: string;
  label: string;
  required?: boolean;
  hint?: ReactNode;
  error?: string;
  /** Right side of the label row, e.g. a character counter. */
  trailing?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={className}>
      <div className="mb-1 flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-sm font-medium text-slate-700">
          {label}
          {required && (
            <span className="text-red-500" aria-hidden>
              {' '}
              *
            </span>
          )}
        </label>
        {trailing}
      </div>
      {children}
      {error ? (
        <p id={describedBy(id)} className="mt-1 text-xs text-red-600">
          {error}
        </p>
      ) : hint ? (
        <p id={describedBy(id)} className="mt-1 text-xs text-slate-500">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/** A titled card section of the editor. */
export function EditorSection({
  id,
  title,
  description,
  icon,
  actions,
  children,
}: {
  id: string;
  title: string;
  description?: string;
  icon: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={`${id}-heading`}
      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
    >
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
            {icon}
          </span>
          <div>
            <h2 id={`${id}-heading`} className="font-semibold text-slate-900">
              {title}
            </h2>
            {description && <p className="text-sm text-slate-500">{description}</p>}
          </div>
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}
