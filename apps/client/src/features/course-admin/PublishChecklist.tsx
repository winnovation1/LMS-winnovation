import { CheckCircle2, Circle, Info, XCircle } from 'lucide-react';
import type { ChecklistItem, PublishReadiness } from './courseForm';

/**
 * Publish readiness. "Required" lists exactly what the server checks when
 * saving and publishing; "Recommended" items are never enforced and never
 * block the Publish button.
 */
export function PublishChecklist({ readiness }: { readiness: PublishReadiness }) {
  const missing = readiness.required.filter((item) => !item.ok).length;
  return (
    <section
      aria-labelledby="publish-checklist-heading"
      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
    >
      <h2 id="publish-checklist-heading" className="font-semibold text-slate-900">
        Ready to publish?
      </h2>
      <p className={`mb-4 text-sm ${readiness.ready ? 'text-green-700' : 'text-slate-500'}`}>
        {readiness.ready
          ? 'Everything required is in place.'
          : `${missing} required ${missing === 1 ? 'item is' : 'items are'} missing.`}
      </p>

      <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
        Required
      </h3>
      <ul className="mb-4 flex flex-col gap-2">
        {readiness.required.map((item) => (
          <ChecklistRow key={item.id} item={item} required />
        ))}
      </ul>

      <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
        Recommended (optional)
      </h3>
      <ul className="flex flex-col gap-2">
        {readiness.recommended.map((item) => (
          <ChecklistRow key={item.id} item={item} required={false} />
        ))}
      </ul>
    </section>
  );
}

function ChecklistRow({ item, required }: { item: ChecklistItem; required: boolean }) {
  const icon = item.ok ? (
    <CheckCircle2 size={16} aria-hidden className="mt-0.5 shrink-0 text-green-600" />
  ) : required ? (
    <XCircle size={16} aria-hidden className="mt-0.5 shrink-0 text-red-500" />
  ) : item.id === 'videos' ? (
    <Info size={16} aria-hidden className="mt-0.5 shrink-0 text-slate-400" />
  ) : (
    <Circle size={16} aria-hidden className="mt-0.5 shrink-0 text-slate-300" />
  );
  const status = item.ok ? 'done' : required ? 'missing' : 'optional, not done';
  return (
    <li className="flex items-start gap-2 text-sm">
      {icon}
      <span className="min-w-0">
        <span className={item.ok ? 'text-slate-700' : 'font-medium text-slate-900'}>
          {item.label}
        </span>
        <span className="sr-only"> ({status})</span>
        {item.detail && <span className="block text-xs text-slate-500">{item.detail}</span>}
      </span>
    </li>
  );
}
