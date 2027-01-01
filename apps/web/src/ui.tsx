import { useEffect, useId, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, CircleCheck, X, type LucideIcon } from 'lucide-react';
import type { InvoiceState, JobPriority, JobStatus } from '@tradegrid/shared';
import type { ApiError } from './session';
import { INVOICE_LABEL, PRIORITY_LABEL, STATUS_LABEL } from './format';

/* Forms */
export function Field({ label, hint, error, optional, children }: { label: string; hint?: string; error?: string | false | null; optional?: boolean; children: (props: { id: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean }) => ReactNode }) {
  const id = useId();
  const note = error || hint;
  return <div className="min-w-0"><label className="label mb-1.5" htmlFor={id}>{label}{optional && <span className="font-normal text-slate-600"> (optional)</span>}</label>
    {children({ id, 'aria-describedby': note ? `${id}-note` : undefined, 'aria-invalid': !!error || undefined })}
    {note && <p id={`${id}-note`} className={`mt-1 text-sm ${error ? 'font-medium text-red-800' : 'text-slate-600'}`}>{note}</p>}</div>;
}
type FieldProps = { label: string; hint?: string; error?: string | false | null; optional?: boolean };
export const TextField = ({ label, hint, error, optional, ...props }: FieldProps & ComponentProps<'input'>) => <Field {...{ label, hint, error, optional }}>{a => <input {...props} {...a} className="input" />}</Field>;
export const TextArea = ({ label, hint, error, optional, ...props }: FieldProps & ComponentProps<'textarea'>) => <Field {...{ label, hint, error, optional }}>{a => <textarea rows={3} {...props} {...a} className="input" />}</Field>;
export const SelectField = ({ label, hint, error, optional, children, ...props }: FieldProps & ComponentProps<'select'>) => <Field {...{ label, hint, error, optional }}>{a => <select {...props} {...a} className="input cursor-pointer">{children}</select>}</Field>;
export const FormError = ({ error }: { error: ApiError | null | undefined }) => (error ? <p role="alert" className="notice-error">{error.message}</p> : null);

/* Overlays. The browser's own <dialog> keeps focus inside, closes on Escape and returns focus. */
export function Dialog({ title, onClose, side, children }: { title: string; onClose: () => void; side?: 'left' | 'right'; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close(); }, []);
  const shape = side ? `h-dvh max-h-dvh w-80 max-w-[88vw] ${side === 'left' ? 'mr-auto ml-0 bg-midnight text-white' : 'mr-0 ml-auto bg-white text-midnight'}` : 'w-[34rem] max-w-[calc(100vw-2rem)] rounded-xl bg-white text-midnight'; // its own colour: it may open over a dark screen
  // Removing it from the page closes it, so only Escape, the X and the backdrop need to be reported.
  return <dialog ref={ref} aria-labelledby={id} className={shape} onCancel={e => { e.preventDefault(); onClose(); }} onClick={e => { if (e.target === ref.current) onClose(); }}>
    <div className={side ? 'flex min-h-full flex-col p-4' : 'p-5'}>
      <div className="flex items-center justify-between gap-4"><h2 id={id} className="text-lg font-bold">{title}</h2><button type="button" aria-label="Close" className={`icon-button ${side === 'left' ? 'hover:bg-white/10' : ''}`} onClick={onClose}><X size={20} /></button></div>
      {children}
    </div></dialog>;
}
export function ConfirmDialog({ title, children, action, danger, busy, error, onConfirm, onClose }: { title: string; children: ReactNode; action: string; danger?: boolean; busy?: boolean; error?: ApiError | null; onConfirm: () => void; onClose: () => void }) {
  return <Dialog title={title} onClose={onClose}><div className="mt-2 space-y-4 text-sm">{children}<FormError error={error} />
    <div className="flex justify-end gap-2"><button type="button" className="button-quiet" onClick={onClose}>Go back</button><button type="button" className={danger ? 'button-danger' : 'button'} disabled={busy} onClick={onConfirm}>{busy ? 'Working…' : action}</button></div></div></Dialog>;
}
/** A button that shows a short list of links and actions. */
export function Menu({ label, trigger, className = 'icon-button', panel = 'right-0 w-60', onOpen, children }: { label?: string; trigger: ReactNode; className?: string; panel?: string; onOpen?: () => void; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => { if (!root.current!.contains(e.target as Node)) setOpen(false); };
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); button.current!.focus(); } };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('focusin', outside); document.removeEventListener('keydown', escape); };
  }, [open]);
  return <div ref={root} className="relative"><button ref={button} type="button" aria-label={label} aria-expanded={open} className={className} onClick={() => { if (!open) onOpen?.(); setOpen(!open); }}>{trigger}</button>
    {open && <div className={`absolute z-30 mt-1 rounded-lg border border-slate-200 bg-white p-1.5 text-sm text-midnight shadow-lg ${panel}`} onClick={e => { if ((e.target as HTMLElement).closest('a, [data-close]')) setOpen(false); }}>{children}</div>}</div>;
}
export const menuItem = 'flex w-full cursor-pointer items-center gap-3 rounded-md px-3 py-2.5 text-left hover:bg-slate-100';
export const Tooltip = ({ text, children }: { text: string; children: ReactNode }) => <span className="group/tip relative block">{children}<span role="tooltip" className="pointer-events-none absolute top-1/2 left-full z-40 ml-2 hidden -translate-y-1/2 rounded-md bg-midnight px-2 py-1 text-xs font-medium whitespace-nowrap text-white shadow-lg ring-1 ring-white/20 group-focus-within/tip:block group-hover/tip:block">{text}</span></span>;

/* Notifications of what just happened */
export const toast = (message: string) => window.dispatchEvent(new CustomEvent('tradegrid-toast', { detail: message }));
export function Toaster() {
  const [message, setMessage] = useState('');
  useEffect(() => {
    let timer = 0;
    const listen = (e: Event) => { setMessage((e as CustomEvent<string>).detail); clearTimeout(timer); timer = window.setTimeout(() => setMessage(''), 5000); };
    window.addEventListener('tradegrid-toast', listen);
    return () => { clearTimeout(timer); window.removeEventListener('tradegrid-toast', listen); };
  }, []);
  return <div role="status" className="pointer-events-none fixed inset-x-4 bottom-20 z-50 flex justify-center md:bottom-6">{message && <p className="flex items-center gap-2 rounded-lg bg-midnight px-4 py-3 text-sm font-medium text-white shadow-lg"><CircleCheck size={18} className="shrink-0 text-emerald-brand" aria-hidden />{message}</p>}</div>;
}

/* Page parts */
export function PageHeader({ title, intro, children }: { title: ReactNode; intro?: ReactNode; children?: ReactNode }) {
  return <div className="mb-5 flex flex-wrap items-start justify-between gap-x-6 gap-y-3"><div className="min-w-0"><h1 className="text-2xl font-bold break-words">{title}</h1>{intro && <div className="mt-1 max-w-prose text-sm text-slate-600">{intro}</div>}</div>{children && <div className="flex flex-wrap gap-2">{children}</div>}</div>;
}
export function Panel({ title, action, children, className = '', flush }: { title: string; action?: ReactNode; children: ReactNode; className?: string; flush?: boolean }) {
  return <section className={`card min-w-0 ${className}`}><div className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-3"><h2 className="font-semibold">{title}</h2>{action && <div className="text-sm">{action}</div>}</div><div className={flush ? '[&>.empty]:pt-1' : 'px-5 pb-5'}>{children}</div></section>;
}
export const PanelLink = ({ to, children }: { to: string; children: ReactNode }) => <Link to={to} className="font-medium text-slate-600 underline-offset-4 hover:text-midnight hover:underline">{children}</Link>;
export function EmptyState({ icon: Icon, title, children, action }: { icon: LucideIcon; title: string; children?: ReactNode; action?: ReactNode }) {
  return <div className="empty flex flex-col items-start gap-3 px-5 py-6 sm:flex-row sm:gap-4"><span className="grid size-10 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-600"><Icon size={20} aria-hidden /></span>
    <div className="min-w-0"><p className="font-semibold">{title}</p>{children && <div className="mt-1 max-w-prose text-sm text-slate-600">{children}</div>}{action && <div className="mt-3 flex flex-wrap gap-2">{action}</div>}</div></div>;
}
export const Skeleton = ({ className = 'h-24' }: { className?: string }) => <div aria-hidden className={`rounded-xl bg-slate-200/80 motion-safe:animate-pulse ${className}`} />;
export const Loading = ({ what }: { what: string }) => <div><p role="status" className="sr-only">Loading {what}…</p><Skeleton className="h-9 w-64" /><Skeleton className="mt-6 h-28" /><Skeleton className="mt-4 h-64" /></div>;
/** Loading, failed, or the page. Lists keep showing the last answer while the next one loads. */
export function Loaded<T>({ state, what, children }: { state: { data?: T; error?: ApiError; reload: () => void }; what: string; children: (data: T) => ReactNode }) {
  if (state.error) return <div role="alert" className="notice-error"><p>{state.error.status === 403 ? 'Your role does not include this page. Ask the owner if you need it.' : state.error.message}</p>{state.error.status !== 403 && <button className="link mt-3" onClick={state.reload}>Try again</button>}</div>;
  return state.data === undefined ? <Loading what={what} /> : <>{children(state.data)}</>;
}
export function Pagination({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (page: number) => void }) {
  const last = Math.max(1, Math.ceil(total / pageSize));
  if (last === 1) return null;
  return <nav aria-label="Pages" className="mt-4 flex items-center justify-between gap-4 text-sm"><p className="text-slate-600">{(page - 1) * pageSize + 1} to {Math.min(page * pageSize, total)} of {total}</p>
    <div className="flex gap-2"><button className="button-quiet" disabled={page <= 1} onClick={() => onPage(page - 1)}><ChevronLeft size={16} aria-hidden />Previous</button><button className="button-quiet" disabled={page >= last} onClick={() => onPage(page + 1)}>Next<ChevronRight size={16} aria-hidden /></button></div></nav>;
}
export function Segments<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (value: T) => void }) {
  return <div role="group" aria-label={label} className="flex w-fit max-w-full overflow-x-auto rounded-md border border-slate-300 bg-white p-0.5">{options.map(([id, text]) => <button key={id} type="button" aria-pressed={value === id} className={`min-h-9 cursor-pointer rounded px-2 text-sm sm:px-3 font-medium whitespace-nowrap ${value === id ? 'bg-midnight text-white' : 'text-slate-700 hover:bg-slate-100'}`} onClick={() => onChange(id)}>{text}</button>)}</div>;
}

/* Status indicators always carry their name, never colour alone */
const STATUS_STYLE: Record<JobStatus, [string, string]> = {
  new_request: ['bg-violet-100 text-violet-900', 'bg-violet-600'], scheduled: ['bg-blue-100 text-blue-900', 'bg-blue-600'], in_progress: ['bg-emerald-brand/15 text-midnight', 'bg-emerald-brand'],
  on_hold: ['bg-amber-100 text-amber-900', 'bg-amber-500'], completed: ['bg-slate-200 text-slate-800', 'bg-slate-600'], cancelled: ['bg-white text-slate-600 ring-1 ring-slate-300 ring-inset', 'bg-slate-300'],
};
export const StatusDot = ({ status }: { status: JobStatus }) => <span className={`size-2 shrink-0 rounded-full ${STATUS_STYLE[status][1]}`}><span className="sr-only">{STATUS_LABEL[status]}</span></span>;
export const StatusTag = ({ status }: { status: JobStatus }) => <span className={`tag ${STATUS_STYLE[status][0]}`}><span aria-hidden className={`size-1.5 rounded-full ${STATUS_STYLE[status][1]}`} />{STATUS_LABEL[status]}</span>;
const INVOICE_STYLE: Record<InvoiceState, string> = { draft: 'bg-slate-200 text-slate-800', sent: 'bg-blue-100 text-blue-900', partially_paid: 'bg-amber-100 text-amber-900', paid: 'bg-emerald-brand/15 text-midnight', overdue: 'bg-red-100 text-red-900', cancelled: 'bg-white text-slate-600 ring-1 ring-slate-300 ring-inset' };
export const InvoiceTag = ({ state }: { state: InvoiceState }) => <span className={`tag ${INVOICE_STYLE[state]}`}>{INVOICE_LABEL[state]}</span>;
export const PriorityTag = ({ priority }: { priority: JobPriority }) => (priority === 'normal' ? null : <span className={`tag ${{ low: 'text-slate-600 ring-1 ring-slate-300 ring-inset', high: 'bg-orange-100 text-orange-900', urgent: 'bg-red-100 text-red-900' }[priority]}`}>{PRIORITY_LABEL[priority]}</span>);
export const SampleTag = ({ show }: { show: number | boolean }) => (show ? <span className="tag border border-dashed border-slate-400 text-slate-600">Sample</span> : null);
export const PreviewTag = () => <span className="tag bg-amber-100 text-amber-900">Preview</span>;
export const DemoTag = () => <span className="tag bg-violet-100 text-violet-900">Simulated</span>;
export const Avatar = ({ text }: { text: string }) => <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-midnight text-xs font-semibold text-white">{text}</span>;
