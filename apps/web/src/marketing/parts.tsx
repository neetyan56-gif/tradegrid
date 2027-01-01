import { useEffect, useId, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Grid2X2 } from 'lucide-react';
import { useSession } from '../session';
import { PHOTOS, type PhotoId } from './photos';

export const wrap = 'mx-auto w-full max-w-[86rem] px-5 sm:px-8 lg:px-12';
export const lead = 'text-lg leading-relaxed text-slate-700 sm:text-xl';

/** Every public page names itself, for the browser tab, screen readers and, one day, search engines. */
export function PageMeta({ title, description }: { title: string; description: string }) {
  useEffect(() => { const before = document.title; document.title = `${title} | TradeGrid`; return () => { document.title = before; }; }, [title]);
  return <meta name="description" content={description} />;
}
export const Logo = () => <Link to="/" className="flex shrink-0 items-center gap-2.5"><Grid2X2 className="text-emerald-brand" aria-hidden /><span><span className="block text-lg leading-tight font-bold">TradeGrid</span><span className="block text-xs">Manage. Connect. Grow.</span></span></Link>;

const files = import.meta.glob<string>('./photos/*.webp', { eager: true, query: '?url', import: 'default' });
export function Photo({ id, sizes, className = '', eager, alt }: { id: PhotoId; sizes: string; className?: string; eager?: boolean; alt?: string }) {
  const { width, height, alt: text } = PHOTOS[id];
  const widths = [480, 768, width].filter((w, i, all) => w <= width && all.indexOf(w) === i && files[`./photos/${id}-${w}.webp`]);
  return <img src={files[`./photos/${id}-${width}.webp`]} srcSet={widths.map(w => `${files[`./photos/${id}-${w}.webp`]} ${w}w`).join(', ')} sizes={sizes} width={width} height={height} alt={alt ?? text} loading={eager ? 'eager' : 'lazy'} fetchPriority={eager ? 'high' : 'auto'} decoding="async" className={`object-cover ${className}`} />;
}

const STAGE = { works: ['Works today', 'bg-white text-midnight ring-1 ring-emerald-brand ring-inset'], simulated: ['Simulated', 'bg-violet-100 text-violet-900'], planned: ['Planned', 'bg-amber-100 text-amber-900'] } as const;
export type Stage = keyof typeof STAGE;
/** Says how real a feature is. Required beside anything a visitor could mistake for finished. */
export const StageTag = ({ stage }: { stage: Stage }) => <span className={`tag ${STAGE[stage][1]}`}>{STAGE[stage][0]}</span>;
export const StageKey = () => <dl className="space-y-2 text-sm">{([['works', 'You can use it with real records.'], ['simulated', 'You can try it with a scripted AI or with fictional businesses.'], ['planned', 'Not built yet.']] as const).map(([s, text]) => <div key={s} className="flex items-baseline gap-3"><dt className="w-24 shrink-0"><StageTag stage={s} /></dt><dd>{text}</dd></div>)}</dl>;

/** A dimension line from a drawing. The words say what is being measured. */
export const Measure = ({ children, className = '' }: { children: ReactNode; className?: string }) => <p className={`flex items-center gap-3 text-sm ${className}`}><span aria-hidden className="h-px flex-1 bg-current opacity-50 before:relative before:-top-1.5 before:block before:h-3 before:w-px before:bg-current" /><span className="text-center">{children}</span><span aria-hidden className="h-px flex-1 bg-current opacity-50 before:relative before:-top-1.5 before:ml-auto before:block before:h-3 before:w-px before:bg-current" /></p>;

/** Screens used as pictures: read out as one description, and nothing inside can be clicked or reached with Tab. */
const Still = ({ label, className, children }: { label: string; className: string; children: ReactNode }) => <div role="img" aria-label={label} className={className}><div inert className="h-full">{children}</div></div>;
export function Window({ label, title, children, className = '' }: { label: string; title: string; children: ReactNode; className?: string }) {
  return <Still label={label} className={`overflow-hidden rounded-md bg-[#F5F7FA] text-midnight shadow-2xl ring-1 shadow-black/40 ring-black/20 ${className}`}>
    <div className="flex h-10 items-center gap-2.5 bg-[#0b1622] px-4 text-xs font-medium text-white"><Grid2X2 size={15} className="text-emerald-brand" />{title}<span className="ml-auto text-slate-300">Fictional data</span></div>{children}</Still>;
}
export const Phone = ({ label, children, className = '' }: { label: string; children: ReactNode; className?: string }) => <Still label={label} className={`w-[17.5rem] shrink-0 overflow-hidden rounded-[2.25rem] border-[9px] border-[#0b1622] bg-[#F5F7FA] text-midnight shadow-2xl ring-1 shadow-black/40 ring-slate-500 ${className}`}>{children}</Still>;

/** People with a login go to their own business. Nobody is sent to sign up, because registration is closed. */
export function LoginLink({ className }: { className: string }) {
  const { session } = useSession();
  return session?.user ? <Link className={className} to="/app">Go to your dashboard</Link> : <Link className={className} to="/login">Log in</Link>;
}
export const Actions = ({ demo = '/demo', label = 'Explore Demo', children }: { demo?: string; label?: string; children?: ReactNode }) => <div className="flex flex-wrap gap-3"><Link className="btn" to={demo}>{label}</Link>{children}</div>;

export function Closing({ title = 'See a plumbing business running on it.', text = 'The demo follows a made-up company, Summit Plumbing, through a working day. No login needed, and nothing you do there is saved.', photo = 'tool-belt' as PhotoId, pricing = true }) {
  return <section className="on-dark bg-midnight text-white"><div className="grid lg:grid-cols-2"><div className="zoom relative h-64 overflow-hidden sm:h-80 lg:h-auto lg:min-h-[28rem]"><Photo id={photo} sizes="(min-width: 1024px) 50vw, 100vw" className="absolute inset-0 size-full" /></div>
    <div className="blueprint flex flex-col justify-center gap-6 px-5 py-14 sm:px-8 lg:px-16"><h2 className="display max-w-lg text-4xl sm:text-5xl">{title}</h2><p className="max-w-lg text-lg text-slate-200">{text}</p><Actions>{pricing && <Link className="btn-secondary" to="/pricing">See pricing</Link>}</Actions></div></div></section>;
}
export const Faq = ({ items }: { items: readonly (readonly [string, ReactNode])[] }) => <div className="border-t border-slate-300">{items.map(([q, a]) => <details key={q} className="group border-b border-slate-300"><summary className="flex cursor-pointer items-start justify-between gap-6 py-5 text-lg font-semibold [&::-webkit-details-marker]:hidden">{q}<span aria-hidden className="text-2xl leading-none font-normal transition-transform group-open:rotate-45">+</span></summary><div className="max-w-3xl pb-6 text-slate-700">{a}</div></details>)}</div>;

/** Keyboard: arrows, Home and End move between tabs, as people expect from a tab list. */
export function Tabs<T extends string>({ label, tabs, value, onChange, className, tabClass, children }: { label: string; tabs: readonly (readonly [T, ReactNode])[]; value: T; onChange: (t: T) => void; className: string; tabClass: (on: boolean) => string; children: ReactNode }) {
  const id = useId();
  const move = (by: number) => { const next = tabs[(by + tabs.length) % tabs.length]![0]; onChange(next); document.getElementById(`${id}-${next}`)?.focus(); };
  const at = tabs.findIndex(([t]) => t === value);
  return <><div role="tablist" aria-label={label} className={className} onKeyDown={e => { const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: -1 }[e.key]; if (to !== undefined) { e.preventDefault(); move(to); } }}>{tabs.map(([t, name]) => <button key={t} id={`${id}-${t}`} type="button" role="tab" aria-selected={t === value} aria-controls={`${id}-panel`} tabIndex={t === value ? 0 : -1} className={tabClass(t === value)} onClick={() => onChange(t)}>{name}</button>)}</div>
    <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${value}`} tabIndex={0} className="min-w-0">{children}</div></>;
}

/** Drag or use the arrow keys to wipe between two pictures. */
export function BeforeAfter({ before, after, what }: { before: ReactNode; after: ReactNode; what: string }) {
  const [at, setAt] = useState(50);
  return <figure className="min-w-0"><div className="relative overflow-hidden rounded-sm has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-emerald-brand">{after}<div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - at}% 0 0)` }}>{before}</div>
    <span aria-hidden className="pointer-events-none absolute inset-y-0 w-1 -translate-x-1/2 bg-white shadow" style={{ left: `${at}%` }}><span className="absolute top-1/2 left-1/2 grid size-11 -translate-1/2 place-items-center rounded-full bg-white font-bold text-midnight shadow-lg">‹ ›</span></span>
    <span className="tag absolute top-3 left-3 bg-white text-midnight">Before</span><span className="tag absolute top-3 right-3 bg-midnight text-white">After</span>
    <input type="range" min={0} max={100} value={at} onChange={e => setAt(Number(e.target.value))} aria-label={`Compare before and after: ${what}`} aria-valuetext={`${at}% before, ${100 - at}% after`} className="absolute inset-0 size-full cursor-ew-resize opacity-0" /></div>
    <figcaption className="mt-3 text-sm text-slate-600">{what}. Drag to compare. Drawings, not a real job.</figcaption></figure>;
}

/** Starts each page at its top, or at the part the link names, and moves keyboard focus there too. */
export function useArrival(pathname: string, hash: string) {
  const [first, setFirst] = useState(true);
  useEffect(() => {
    const part = hash ? document.getElementById(hash.slice(1)) : null;
    if (part) part.scrollIntoView(); else window.scrollTo(0, 0);
    if (!first) (part ?? document.getElementById('main'))?.focus({ preventScroll: true });
    setFirst(false);
  }, [pathname, hash]);
}
