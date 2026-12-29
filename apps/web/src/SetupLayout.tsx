import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Check, Grid2X2 } from 'lucide-react';
const STEPS = ['Create account', 'Choose industry', 'Business details', 'Size and workload', 'Features', 'Plan', 'Create workspace', 'Dashboard'];
export default function SetupLayout({ step, children }: { step?: number; children: ReactNode }) {
  return <div className="min-h-screen md:flex">
    <aside className="bg-midnight p-5 text-white md:w-72 md:shrink-0 md:p-8">
      <Link to="/" className="flex items-center gap-2 text-xl font-bold"><Grid2X2 className="text-emerald-brand" />TradeGrid</Link>
      <p className="mt-1 text-xs text-slate-300">Manage. Connect. Grow.</p>
      {step && <>
        <p className="mt-5 text-sm md:hidden">Step {step} of {STEPS.length}: {STEPS[step - 1]}</p>
        <div className="mt-2 h-1.5 rounded-full bg-white/15 md:hidden"><div className="h-full rounded-full bg-emerald-brand transition-[width] motion-reduce:transition-none" style={{ width: `${step / STEPS.length * 100}%` }} /></div>
        <ol className="mt-10 hidden space-y-4 md:block">{STEPS.map((label, i) => {
          const n = i + 1;
          return <li key={label} aria-current={n === step ? 'step' : undefined} className={`flex items-center gap-3 text-sm ${n === step ? 'font-semibold text-white' : 'text-slate-300'}`}>
            <span className={`grid size-7 shrink-0 place-items-center rounded-full border text-xs ${n < step ? 'border-emerald-brand bg-emerald-brand text-white' : n === step ? 'border-white bg-white text-midnight' : 'border-slate-500'}`}>{n < step ? <Check size={14} aria-label="Done" /> : n}</span>{label}
          </li>;
        })}</ol>
      </>}
    </aside>
    <main className="min-w-0 flex-1 p-5 md:p-12"><div className="mx-auto max-w-3xl">{children}</div></main>
  </div>;
}
