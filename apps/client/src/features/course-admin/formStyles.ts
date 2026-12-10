// Shared class names and ids for the course editor's form controls.

export const CONTROL_CLASS =
  'w-full rounded-lg border px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-1 disabled:bg-slate-50 disabled:text-slate-500';

/** Border/ring colours for a control, red when it has an error. */
export function controlTone(invalid: boolean): string {
  return invalid
    ? 'border-red-300 focus:border-red-500 focus:ring-red-500'
    : 'border-slate-200 focus:border-blue-500 focus:ring-blue-500';
}

/** The id of a control's hint/error message, for aria-describedby. */
export function describedBy(id: string): string {
  return `${id}-message`;
}
