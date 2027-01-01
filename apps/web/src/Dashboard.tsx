import type { ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CalendarDays, ClipboardList, FileText, History, Plus, Wallet } from 'lucide-react';
import { localTime, PERIODS, type Activity, type JobRow, type Overview, type Period } from '@tradegrid/shared';
import { useBusiness } from './business';
import { MoneyChart, StatusChart } from './charts';
import { clock, COST_LABEL, dateLabel, day, dayAndTime, fullDate, initials, money, PERIOD_LABEL, plural, STATUS_LABEL } from './format';
import { GrowthPanel } from './Growth';
import { useApi, useSession } from './session';
import { TRADE_ICONS } from './trades';
import { Avatar, EmptyState, InvoiceTag, Loaded, Panel, PanelLink, PriorityTag, SampleTag, Segments, StatusTag } from './ui';

export default function Dashboard() {
  const { info, path, timezone, today, manager, owner } = useBusiness();
  const { session } = useSession();
  const [params, setParams] = useSearchParams();
  const period = PERIODS.find(p => p === params.get('period')) ?? '30d';
  const state = useApi<Overview>(path(`/overview?period=${period}`));
  const { workspace } = info;
  const Icon = TRADE_ICONS[workspace.trade_id];
  const hour = Number(localTime(Date.now(), timezone).slice(0, 2));
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const trade = workspace.trade_name === 'HVAC' ? 'HVAC' : workspace.trade_name.toLowerCase();
  return <>
    <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
      <div className="flex min-w-0 items-center gap-4">{Icon && <span className="hidden size-14 shrink-0 place-items-center rounded-lg bg-midnight text-emerald-brand sm:grid"><Icon size={26} aria-hidden /></span>}
        <div className="min-w-0"><h1 className="text-2xl font-bold break-words">{workspace.name}</h1><p className="mt-0.5 text-slate-600">{greeting}, {session!.user!.displayName.split(' ')[0]}. {manager ? `Here’s how your ${trade} business is doing.` : `Here’s your ${trade} work.`}</p><p className="text-sm text-slate-600">{dateLabel(today, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</p></div></div>
      <div className="flex max-w-full flex-wrap items-center gap-2">
        <Segments<Period> label="Reporting period" value={period} options={PERIODS.map(p => [p, PERIOD_LABEL[p]] as const)} onChange={p => setParams({ period: p }, { replace: true })} />
        {manager && <><Link to="/app/customers/new" className="button-quiet"><Plus size={16} aria-hidden />New customer</Link><Link to="/app/jobs/new" className="button"><Plus size={16} aria-hidden />New job</Link></>}
      </div>
    </div>
    <Loaded state={state} what="your figures">{data => <Figures data={data} />}</Loaded>
    {owner && state.data && <p className="mt-6 text-sm text-slate-600">Money figures are visible only to you, the owner.</p>}
  </>;
}

function Metric({ label, value, note, to, lead }: { label: string; value: string; note: string; to?: string; lead?: boolean }) {
  return <div className="relative bg-white p-4 md:p-5"><dt className="text-sm text-slate-600">{label}</dt><dd className={`mt-1 font-bold break-words tabular-nums ${lead ? 'text-2xl xl:text-3xl' : 'text-xl'}`}>{value}</dd>
    <dd className="mt-1 text-xs text-slate-600">{note}{to && <Link to={to} aria-label={`Open ${label.toLowerCase()}`} className="absolute inset-0 hover:bg-midnight/[0.03]" />}</dd></div>;
}
function Figures({ data }: { data: Overview }) {
  const { manager, owner, timezone } = useBusiness();
  const { metrics: m, money: cash, period } = data;
  const within = period.id === 'today' ? 'today' : `since ${dateLabel(period.from, { month: 'short', day: 'numeric' })}`;
  return <>
    {data.hasSample && <p className="notice mb-5"><strong>Sample data is on.</strong> These figures include fictional jobs{cash ? ', invoices and payments' : ''}. {cash && <Link className="link" to="/app/settings?section=sample">Manage sample data</Link>}</p>}
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-slate-200 bg-slate-200 lg:grid-cols-4">
      {cash && <><Metric lead label="Revenue received" value={money(cash.revenue, cash.currency)} note={`Payments received ${within}`} />
        <Metric lead label="Outstanding invoices" value={money(cash.outstanding.cents, cash.currency)} note={`Still owed on ${plural(cash.outstanding.count, 'sent invoice')}${cash.overdue.count ? `, ${cash.overdue.count} overdue` : ''}`} to="/app/invoices?state=open" />
        <Metric lead label="Recorded expenses" value={money(cash.expenses, cash.currency)} note={`Job costs entered ${within}`} to="/app/expenses" /></>}
      <Metric lead label="Active jobs" value={String(m.activeJobs)} note="Scheduled, in progress or on hold" to="/app/jobs" />
      <Metric label="Completed jobs" value={String(m.completedJobs)} note={`Marked completed ${within}`} to="/app/jobs?status=completed" />
      <Metric label="Upcoming appointments" value={String(m.upcoming)} note="Still to start, in the next 7 days" to="/app/calendar" />
      <Metric label="New customer requests" value={String(m.newRequests)} note="Waiting to be scheduled" to="/app/jobs?status=new_request" />
      {m.availableTeam !== null && <Metric label="Available team members" value={String(m.availableTeam)} note="No job in progress or booked today" to="/app/team" />}
    </dl>
    {cash?.otherCurrencies && <p className="mt-2 text-sm text-slate-600">Amounts in other currencies are not added up here.</p>}

    <div className="mt-5 grid gap-5 xl:grid-cols-3">
      {cash && <Panel title="Revenue and expenses" className="xl:col-span-2" action={<span className="text-slate-600">{period.id === 'today' ? 'Last 7 days' : PERIOD_LABEL[period.id]}, by day</span>}>
        {cash.trend.some(t => t.revenue || t.expenses) ? <MoneyChart data={cash.trend} currency={cash.currency} /> : <div className="-mx-5 -mb-5"><EmptyState icon={Wallet} title="No money recorded in this period" action={<Link className="button-quiet" to="/app/expenses?add=1">Add an expense</Link>}>Payments and expenses appear here on the day they are recorded.</EmptyState></div>}</Panel>}
      <Panel title="Today’s schedule" flush action={<PanelLink to="/app/calendar?view=day">Open day</PanelLink>}>
        <JobList jobs={data.today} time={j => clock(j.scheduled_start!, timezone)} empty={<EmptyState icon={CalendarDays} title="Nothing booked today" action={manager && <Link className="button-quiet" to="/app/jobs/new">Create job</Link>}>Jobs with today’s date show up here in order.</EmptyState>} /></Panel>
      {cash && <Panel title="Money summary" action={<PanelLink to={`/app/expenses?from=${period.from}`}>See expenses</PanelLink>}><p className="text-sm text-slate-600">{within === 'today' ? 'Today' : `Since ${dateLabel(period.from, { month: 'short', day: 'numeric' })}`}</p><dl className="mt-2 space-y-2 text-sm">{([['Invoiced, tax included', cash.invoiced], ['Payments received', cash.revenue], ['Expenses', cash.expenses]] as const).map(([k, v]) => <div key={k} className="flex justify-between gap-4"><dt>{k}</dt><dd className="font-semibold tabular-nums">{money(v, cash.currency)}</dd></div>)}{cash.byCategory.map(c => <div key={c.category} className="flex justify-between gap-4 pl-4 text-slate-600"><dt>{COST_LABEL[c.category]}</dt><dd className="tabular-nums">{money(c.cents, cash.currency)}</dd></div>)}</dl><p className="mt-4 border-t border-slate-200 pt-3 text-sm">{cash.overdue.count ? <><Link className="link" to="/app/invoices?state=overdue">{plural(cash.overdue.count, 'overdue invoice')}</Link>, {money(cash.overdue.cents, cash.currency)} still owed.</> : 'No invoice is overdue.'}</p></Panel>}
      <Panel title="Jobs by status" action={<PanelLink to="/app/jobs">All jobs</PanelLink>}><StatusChart counts={data.statusCounts} /></Panel>
      <Panel title="Upcoming jobs" flush action={<PanelLink to="/app/calendar">Calendar</PanelLink>}>
        <JobList jobs={data.upcoming} time={j => <>{day(j.scheduled_start!, timezone)}<br />{clock(j.scheduled_start!, timezone)}</>} empty={<EmptyState icon={ClipboardList} title="No upcoming jobs this week" action={manager && <Link className="button-quiet" to="/app/jobs/new">Create job</Link>}>Give a job a date and it appears here and on the calendar.</EmptyState>} /></Panel>
    </div>
    <div className="mt-5 grid items-start gap-5 xl:grid-cols-3">
      {data.team && <div className="grid min-w-0 gap-5">
      {cash && <Panel title="Outstanding invoices" flush action={<PanelLink to="/app/invoices">All invoices</PanelLink>}>
        {cash.invoices.length ? <ul className="divide-y divide-slate-100">{cash.invoices.map(i => <li key={i.id} className="flex items-start justify-between gap-3 px-5 py-3 text-sm"><div className="min-w-0"><p className="font-medium"><Link className="py-0.5 underline-offset-4 hover:underline" to={`/app/invoices/${i.id}`}>{i.customer_name}</Link></p><p className="text-slate-600">{i.number}{i.due_date && `, due ${dateLabel(i.due_date, { month: 'short', day: 'numeric' })}`}</p>{i.state === 'overdue' && <InvoiceTag state={i.state} />}</div><p className="num shrink-0 font-semibold">{money(i.total_cents - i.paid_cents, i.currency)}<span className="mt-1 block"><SampleTag show={i.sample} /></span></p></li>)}</ul>
          : <EmptyState icon={FileText} title="Nobody owes you money">Sent invoices that are not fully paid are listed here.</EmptyState>}</Panel>}
      {data.team && <Panel title="Team" flush action={<PanelLink to="/app/team">Open team</PanelLink>}><ul className="divide-y divide-slate-100">{data.team.slice(0, 6).map(p => <li key={p.id} className="flex items-center gap-3 px-5 py-3 text-sm"><Avatar text={initials(p.name)} /><div className="min-w-0 flex-1"><p className="truncate font-medium"><Link className="py-0.5 underline-offset-4 hover:underline" to={`/app/team/${p.id}`}>{p.name}</Link></p><p className="text-slate-600 capitalize">{p.role}</p></div><p className="text-right text-slate-600">{plural(p.open_jobs, 'open job')}<br />{p.today_jobs ? `${p.today_jobs} today` : 'Free today'}</p></li>)}</ul></Panel>}
      </div>}
      {manager && <Panel title="Recent activity" flush>{data.activity.length ? <ActivityList items={data.activity.slice(0, 6)} link /> : <EmptyState icon={History} title="No activity yet">Changes to jobs and customers are recorded here.</EmptyState>}</Panel>}
      <div className="grid min-w-0 gap-5">
      <Panel title="New customer requests" flush action={<PanelLink to="/app/jobs?status=new_request">See all</PanelLink>}>
        <JobList jobs={data.requests} empty={<EmptyState icon={ClipboardList} title="No requests waiting" action={manager && <Link className="button-quiet" to="/app/jobs/new">Record a request</Link>}>Save a job without a date when a customer first calls.</EmptyState>} /></Panel>
      {owner && <GrowthPanel />}
      <Credits />
      </div>
    </div></>;
}

export function JobList({ jobs, time, empty }: { jobs: JobRow[]; time?: (job: JobRow) => ReactNode; empty: ReactNode }) {
  if (!jobs.length) return empty;
  return <ul className="divide-y divide-slate-100">{jobs.map(j => <li key={j.id}><Link to={`/app/jobs/${j.id}`} className="flex gap-4 px-5 py-3 text-sm hover:bg-slate-50">{time && <span className="w-20 shrink-0 font-semibold">{time(j)}</span>}<span className="min-w-0 flex-1"><span className="block font-medium break-words">{j.title}</span><span className="block text-slate-600">{j.customer_name}</span><span className="mt-1.5 flex flex-wrap gap-1.5"><StatusTag status={j.status} /><PriorityTag priority={j.priority} /><SampleTag show={j.sample} /></span></span></Link></li>)}</ul>;
}

const ACTIONS: Record<string, string> = {
  'job.created': 'created', 'job.updated': 'edited', 'job.scheduled': 'rescheduled', 'job.unscheduled': 'took off the calendar', 'job.archived': 'archived', 'job.restored': 'restored', 'note.added': 'added a note to', 'photo.added': 'added photos to', 'photo.deleted': 'deleted a photo from', 'report.approved': 'approved a walkthrough report for',
  'material.added': 'added a material to', 'material.updated': 'changed a material on', 'material.removed': 'removed a material from', 'expense.added': 'added an expense to', 'expense.removed': 'removed an expense from', 'expense.updated': 'changed an expense on',
  'invoice.created': 'created an invoice for', 'invoice.updated': 'edited an invoice for', 'invoice.sent': 'marked an invoice as sent for', 'invoice.cancelled': 'cancelled an invoice for', 'payment.recorded': 'recorded a payment for', 'payment.removed': 'removed a payment from', 'billing.updated': 'changed the invoice details', 'profile.updated': 'changed the public profile', 'listing.created': 'added a Marketplace service', 'opportunity.posted': 'posted work for another trade', 'business.reported': 'reported a business',
  'customer.created': 'added customer', 'customer.updated': 'edited customer', 'workspace.created': 'created this business', 'workspace.updated': 'changed business settings', 'invitation.created': 'invited someone to the team', 'invitation.revoked': 'cancelled an invitation', 'member.joined': 'joined the team', 'member.updated': 'edited a team member', 'member.role_changed': 'changed someone’s role', 'member.deactivated': 'deactivated a team member', 'member.reactivated': 'reactivated a team member', 'wage.updated': 'changed an hourly pay rate', 'feature.enabled': 'turned on an AI feature', 'feature.disabled': 'turned off an AI feature', 'sample.added': 'added sample data', 'sample.removed': 'removed sample data',
};
export function ActivityList({ items, link }: { items: Activity[]; link?: boolean }) {
  const { timezone } = useBusiness();
  return <ol className="divide-y divide-slate-100">{items.map((a, i) => {
    const target = link && a.entity !== 'workspace' && (a.label ? <Link className="font-medium py-0.5 underline-offset-4 hover:underline" to={`/app/${a.entity}s/${a.entity_id}`}>{a.label}</Link> : `a removed ${a.entity}`);
    return <li key={i} className="px-5 py-3 text-sm"><p>{a.actor ?? 'TradeGrid'} {a.status ? <>marked {target || 'this job'} as {STATUS_LABEL[a.status] ?? a.status}</> : <>{ACTIONS[a.action] ?? a.action} {target || (a.entity === 'job' && 'this job')}</>}</p><p className="mt-0.5 text-xs text-slate-600">{dayAndTime(a.at, timezone)}</p></li>;
  })}</ol>;
}

function Credits() {
  const { info: { features, credits, subscription, workspace }, timezone } = useBusiness();
  const enabled = features.filter(f => f.enabled);
  const allocated = enabled.reduce((sum, f) => sum + f.allocated, 0);
  return <Panel title="AI credits" action={<PanelLink to="/app/credits">Manage</PanelLink>}>
    {!credits ? <p className="text-sm">{subscription.plan_credits === null ? 'Enterprise credits are agreed with your plan.' : 'Your credit period has ended. Renewal is not automatic yet.'}</p> : <>
      <p className="text-2xl font-bold">{(credits.granted - credits.reserved - credits.spent).toLocaleString('en-CA')} <span className="text-sm font-normal text-slate-600">of {credits.granted.toLocaleString('en-CA')} available</span></p><p className="text-sm text-slate-600">Until {fullDate(credits.period_end, timezone)}</p>
      {allocated > 0 && <ul className="mt-3 space-y-1.5 text-sm">{enabled.map(f => <li key={f.id} className="flex justify-between gap-4"><span>{f.name}</span><span className="text-slate-600">{plural(f.allocated / f.credits_per_unit, f.unit)}</span></li>)}</ul>}
      <p className="mt-3 text-sm text-slate-600">{allocated > 0 ? `Set aside, not used: this is the default split for ${workspace.trade_name} on ${subscription.plan_name}.` : `Your ${plural(credits.granted, 'credit')} are shared across all your AI features.`}</p></>}
    <p className="mt-2 text-sm text-slate-600">These AI tools are still being built, so no credits are being used.</p>
  </Panel>;
}
