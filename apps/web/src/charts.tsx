import { useState } from 'react';
import { Link } from 'react-router-dom';
import { JOB_STATUSES, type JobStatus } from '@tradegrid/shared';
import { dateLabel, money, STATUS_LABEL } from './format';

const SERIES = [['revenue', 'Revenue received', 'bg-emerald-brand'], ['expenses', 'Expenses recorded', 'bg-expense']] as const;
/** Smallest round step that fits the tallest bar in four steps. */
function stepFor(max: number) {
  const size = 10 ** Math.floor(Math.log10(Math.max(max, 400) / 4));
  return [1, 2, 2.5, 5, 10].map(n => n * size).find(s => s * 4 >= max)!;
}
export function MoneyChart({ data, currency }: { data: { date: string; revenue: number; expenses: number }[]; currency: string }) {
  const [active, setActive] = useState<number | null>(null);
  const step = stepFor(Math.max(...data.flatMap(d => [d.revenue, d.expenses])));
  const top = step * 4;
  const every = Math.ceil(data.length / 6);
  const short = (date: string) => dateLabel(date, { month: 'short', day: 'numeric' });
  const shown = active === null ? undefined : data[active];
  return <figure>
    <ul className="mb-4 flex flex-wrap gap-x-5 gap-y-1 text-sm text-slate-700">{SERIES.map(([key, name, colour]) => <li key={key} className="flex items-center gap-2"><span aria-hidden className={`size-2.5 rounded-sm ${colour}`} />{name}</li>)}</ul>
    <div aria-hidden className="flex gap-2 text-xs text-slate-600"><div className="flex h-52 flex-col-reverse justify-between text-right tabular-nums">{[0, 1, 2, 3, 4].map(n => <span key={n} className="-my-2">{money(n * step, currency)}</span>)}</div>
      <div className="relative min-w-0 flex-1" onPointerLeave={() => setActive(null)}>
        <div className="absolute inset-x-0 top-0 flex h-52 flex-col justify-between">{[0, 1, 2, 3, 4].map(n => <div key={n} className="h-px bg-slate-200" />)}</div>
        <div className="relative flex h-52">{data.map((d, i) => <div key={d.date} className={`flex h-full min-w-0 flex-1 items-end justify-center gap-0.5 ${active === i ? 'bg-slate-100' : ''}`} onPointerEnter={() => setActive(i)} onPointerDown={() => setActive(i)}>
          {SERIES.map(([key, , colour]) => <div key={key} className={`w-[38%] max-w-6 rounded-t ${colour}`} style={{ height: `${d[key] / top * 100}%`, minHeight: d[key] ? 2 : 0 }} />)}</div>)}</div>
        <div className="mt-2 flex">{data.map((d, i) => <span key={d.date} className="w-0 flex-1 overflow-visible text-center whitespace-nowrap">{i % every === 0 && <span className="inline-block -translate-x-1/2 [margin-left:50%]">{short(d.date)}</span>}</span>)}</div>
        {shown && <div className="pointer-events-none absolute top-0 z-10 w-44 rounded-md bg-midnight p-2.5 text-white shadow-lg" style={active! < data.length / 2 ? { left: `${(active! + 1) / data.length * 100}%` } : { right: `${(data.length - active!) / data.length * 100}%` }}><p className="font-semibold">{dateLabel(shown.date, { weekday: 'short', month: 'short', day: 'numeric' })}</p>{SERIES.map(([key, name, colour]) => <p key={key} className="mt-1 flex items-center gap-1.5"><span className={`size-2 rounded-sm ${colour}`} /><span className="flex-1">{name.split(' ')[0]}</span>{money(shown[key], currency)}</p>)}</div>}
      </div></div>
    <figcaption><details className="mt-3 text-sm"><summary className="w-fit cursor-pointer py-1 text-slate-600">Show as a table</summary><div className="mt-2 max-h-60 overflow-auto"><table className="table"><thead><tr><th>Day</th><th className="num">Revenue</th><th className="num">Expenses</th></tr></thead><tbody>{data.filter(d => d.revenue || d.expenses).map(d => <tr key={d.date}><td>{short(d.date)}</td><td className="num">{money(d.revenue, currency)}</td><td className="num">{money(d.expenses, currency)}</td></tr>)}</tbody></table></div></details></figcaption>
  </figure>;
}
export function StatusChart({ counts }: { counts: Record<JobStatus, number> }) {
  const max = Math.max(...Object.values(counts), 1);
  return <ul className="space-y-1">{JOB_STATUSES.map(s => <li key={s}><Link to={`/app/jobs?status=${s}`} className="grid grid-cols-[6.5rem_1fr_2rem] items-center gap-3 rounded-md py-1.5 text-sm hover:bg-slate-50"><span>{STATUS_LABEL[s]}</span><span aria-hidden className="h-3"><span className="block h-full rounded-r bg-emerald-brand" style={{ width: `${counts[s] / max * 100}%` }} /></span><span className="num font-semibold">{counts[s]}</span></Link></li>)}</ul>;
}
