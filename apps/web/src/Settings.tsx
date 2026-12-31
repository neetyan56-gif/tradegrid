import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Bell, FlaskConical, ShieldCheck, SlidersHorizontal, Store, UsersRound, WalletCards } from 'lucide-react';
import type { Dashboard, Notice, TeamMember } from '@tradegrid/shared';
import { useBusiness } from './business';
import { dayAndTime, fullDate, initials, plural } from './format';
import { api, SignOutButton, useAction, useApi, useSession } from './session';
import { FEATURE_TEXT } from './trades';
import { Avatar, ConfirmDialog, EmptyState, FormError, Loaded, PageHeader, Panel, SelectField, TextArea, TextField, toast } from './ui';
import { priceLabel, useCatalog } from './useCatalog';
import { fieldError } from './Customers';

const SECTIONS = [['business', 'Business profile', Store], ['features', 'Feature preferences', SlidersHorizontal], ['subscription', 'Subscription', WalletCards], ['team', 'Team and permissions', UsersRound], ['security', 'Account and security', ShieldCheck], ['notifications', 'Notifications', Bell], ['sample', 'Sample data', FlaskConical]] as const;

export function Settings() {
  const { owner, manager, path } = useBusiness();
  const [params] = useSearchParams();
  // The server decides where sample data exists. Production answers 404, and the section stays hidden.
  const sample = useApi<{ jobs: number }>(path('/sample-data'));
  const sections = SECTIONS.filter(([id]) => (id === 'team' ? manager : id === 'sample' ? owner && sample.data : true));
  const active = sections.find(([id]) => id === params.get('section'))?.[0] ?? 'business';
  return <><PageHeader title="Settings" />
    <div className="grid items-start gap-5 lg:grid-cols-[15rem_1fr]">
      <nav aria-label="Settings sections" className="flex gap-1 overflow-x-auto lg:flex-col">{sections.map(([id, label, Icon]) => <Link key={id} to={`?section=${id}`} replace aria-current={active === id ? 'page' : undefined} className={`flex min-h-10 shrink-0 items-center gap-3 rounded-md px-3 text-sm ${active === id ? 'bg-white font-semibold ring-1 ring-slate-200' : 'text-slate-700 hover:bg-white'}`}><Icon size={16} aria-hidden />{label}</Link>)}</nav>
      <div className="min-w-0 max-w-3xl">{{ business: <BusinessProfile />, features: <FeaturePreferences />, subscription: <Subscription />, team: <TeamPanel />, security: <Security />, notifications: <NotificationSettings />, sample: sample.data ? <SampleData jobs={sample.data.jobs} reload={sample.reload} /> : null }[active]}</div>
    </div></>;
}

const ZONES = Intl.supportedValuesOf('timeZone');
function BusinessProfile() {
  const { info: { workspace: w }, owner, path, reload } = useBusiness();
  const { refresh } = useSession();
  const { catalog, error: catalogError } = useCatalog();
  const [d, setDraft] = useState({ name: w.name, tradeId: w.trade_id, serviceArea: w.service_area ?? '', description: w.description ?? '', currency: w.currency, timezone: w.timezone, teamSize: String(w.team_size ?? 1) });
  const { busy, error, run } = useAction();
  const set = (changes: Partial<typeof d>) => setDraft({ ...d, ...changes });
  const at = (name: string) => fieldError(error, name);
  const submit = (e: FormEvent) => { e.preventDefault(); void run(async () => { await api(path('/settings'), { ...d, teamSize: Number(d.teamSize) }, 'PUT'); toast('Settings saved'); reload(); await refresh(); }); };
  return <Panel title="Business profile"><form noValidate onSubmit={submit}><fieldset disabled={!owner || busy} className="space-y-4">
    <TextField label="Business name" maxLength={120} value={d.name} error={at('name')} onChange={e => set({ name: e.target.value })} />
    <SelectField label="Industry" hint="Changes the wording and sample data. Your jobs, features and credits stay as they are." value={d.tradeId} error={at('tradeId') || catalogError} onChange={e => set({ tradeId: e.target.value })}>{(catalog?.trades ?? [{ id: w.trade_id, name: w.trade_name }]).map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</SelectField>
    <TextField label="Service area" optional maxLength={200} value={d.serviceArea} error={at('serviceArea')} onChange={e => set({ serviceArea: e.target.value })} />
    <TextArea label="About the business" optional maxLength={1000} value={d.description} error={at('description')} onChange={e => set({ description: e.target.value })} />
    <div className="grid gap-4 sm:grid-cols-3"><SelectField label="Currency" hint="For new costs. Past amounts keep theirs." value={d.currency} error={at('currency')} onChange={e => set({ currency: e.target.value })}><option value="CAD">CAD</option><option value="USD">USD</option></SelectField>
      <SelectField label="Time zone" hint="Appointments keep their moment and show on the new clock." value={d.timezone} error={at('timezone')} onChange={e => set({ timezone: e.target.value })}>{[...new Set([w.timezone, ...ZONES])].map(z => <option key={z}>{z}</option>)}</SelectField>
      <TextField label="Team size" type="number" min={1} value={d.teamSize} error={at('teamSize')} onChange={e => set({ teamSize: e.target.value })} /></div>
    <FormError error={error} />{owner ? <button className="button">{busy ? 'Saving…' : 'Save changes'}</button> : <p className="text-sm text-slate-600">Only the owner can change these.</p>}
  </fieldset></form></Panel>;
}

type Feature = Dashboard['features'][number];
export function FeaturePreferences() {
  const { info: { features, subscription }, owner } = useBusiness();
  return <Panel title="AI features" flush><p className="px-5 pb-4 text-sm text-slate-600">Choose which features you want and how your credits are set aside. The features themselves are still being built, so turning one on uses no credits.{!owner && ' Only the owner can change these.'}</p>
    <ul className="divide-y divide-slate-100 border-t border-slate-100">{features.map(f => <FeatureRow key={f.id} f={f} plan={subscription.plan_name} />)}</ul></Panel>;
}
function FeatureRow({ f, plan }: { f: Feature; plan: string }) {
  const { owner, path, reload } = useBusiness();
  const { busy, error, run } = useAction();
  const toggle = () => void run(async () => { await api(path(`/features/${f.id}`), { enabled: !f.enabled }, 'PUT'); toast(`${f.name} turned ${f.enabled ? 'off' : 'on'}`); reload(); });
  return <li className="flex items-start justify-between gap-4 px-5 py-4 text-sm"><div className="min-w-0"><p className="font-semibold">{f.name}</p><p className="mt-0.5 text-slate-600">{FEATURE_TEXT[f.id]}</p><p className="mt-1 text-slate-600">{!f.entitled ? `Not included in ${plan}. Available from Essential.` : f.enabled ? (f.allocated ? `${plural(f.allocated, 'credit')} set aside` : 'Shares your unallocated credits') : 'Off'}</p>{error && <p role="alert" className="mt-1 text-red-800">{error.message}</p>}</div>
    <button type="button" role="switch" aria-checked={!!f.enabled} aria-label={f.name} disabled={!owner || !f.entitled || busy} onClick={toggle} className="relative h-7 w-12 shrink-0 cursor-pointer rounded-full bg-slate-500 disabled:cursor-not-allowed disabled:opacity-50 aria-checked:bg-emerald-brand"><span aria-hidden className={`absolute top-1 size-5 rounded-full bg-white ${f.enabled ? 'right-1' : 'left-1'}`} /></button></li>;
}

function Subscription() {
  const { info: { subscription: s, seatsUsed } } = useBusiness();
  const { catalog, error } = useCatalog();
  return <Panel title="Subscription" flush><p className="px-5 pb-4 text-sm">You are on <strong>{s.plan_name}</strong>{s.status === 'demo' && ', as a demo'}. {plural(seatsUsed, 'person').replace('persons', 'people')} of {s.seat_limit ?? 'a custom number'} seats used. <span className="text-slate-600">Nothing is being charged. Changing plans and billing are not available yet.</span></p>
    {error && <p role="alert" className="px-5 pb-4 text-red-800">{error}</p>}
    {catalog && <div className="overflow-x-auto border-t border-slate-100"><table className="table"><thead><tr><th>Plan</th><th className="num">USD per month</th><th className="num">Users</th><th className="num">AI credits</th><th className="hidden sm:table-cell">Receptionist and Live Vision</th></tr></thead><tbody>{catalog.plans.map(p => <tr key={p.id} className={p.id === s.plan_id ? 'bg-emerald-brand/10' : ''}><td className="font-semibold">{p.name}{p.id === s.plan_id && <span className="block font-normal text-slate-600">Your plan</span>}</td><td className="num">{priceLabel(p.monthly_price_cents)}</td><td className="num">{p.seat_limit ?? 'Custom'}</td><td className="num">{p.base_ai_credits?.toLocaleString('en-CA') ?? 'Custom'}</td><td className="hidden sm:table-cell">{catalog.planFeatures.some(x => x.plan_id === p.id && x.feature_id === 'receptionist' && x.enabled) ? 'Included' : 'Not included'}</td></tr>)}</tbody></table></div>}</Panel>;
}

const PERMISSIONS = [['Jobs', 'All', 'All', 'Assigned to them'], ['Create, edit and archive jobs', 'Yes', 'Yes', 'No'], ['Update progress, notes and materials', 'Yes', 'Yes', 'On their jobs'], ['Customer list', 'Yes', 'Yes', 'No'], ['Prices, costs, invoices and revenue', 'Yes', 'No', 'No'], ['Settings and AI features', 'Yes', 'View', 'View']];
export function TeamPanel() {
  const { path, info } = useBusiness();
  const team = useApi<TeamMember[]>(path('/team'));
  return <div className="space-y-5"><Panel title="Team members" flush action={<span className="text-slate-600">{info.seatsUsed} of {info.subscription.seat_limit ?? 'custom'} seats used</span>}><div className={team.data ? '' : 'px-5 pb-5'}><Loaded state={team} what="your team">{members => <ul className="divide-y divide-slate-100">{members.map(m => <li key={m.id} className="flex items-center gap-3 px-5 py-3 text-sm"><Avatar text={initials(m.name)} /><div className="min-w-0 flex-1"><p className="font-medium">{m.name}</p><p className="text-slate-600 capitalize">{m.role}</p></div><Link className="link" to={`/app/jobs?worker=${m.id}`}>{plural(m.open_jobs, 'open job')}</Link></li>)}</ul>}</Loaded></div>
    <p className="border-t border-slate-100 px-5 py-3 text-sm text-slate-600">Inviting people is not available yet. It comes in a later release.</p></Panel>
    <Panel title="What each role can do" flush><div className="overflow-x-auto"><table className="table"><thead><tr><th /><th>Owner</th><th>Manager</th><th>Employee</th></tr></thead><tbody>{PERMISSIONS.map(([what, ...who]) => <tr key={what}><th scope="row" className="font-medium text-midnight">{what}</th>{who.map((w, i) => <td key={i}>{w}</td>)}</tr>)}</tbody></table></div></Panel></div>;
}
export const Team = () => <><PageHeader title="Team" intro="Who is in your business and what they are working on." /><div className="max-w-3xl"><TeamPanel /></div></>;

function Security() {
  const { session } = useSession();
  return <Panel title="Account and security"><dl className="grid gap-4 text-sm sm:grid-cols-2"><div><dt className="text-slate-600">Name</dt><dd className="font-medium">{session!.user!.displayName}</dd></div><div><dt className="text-slate-600">Email</dt><dd className="font-medium break-words">{session!.user!.email}</dd></div></dl>
    <p className="mt-5 text-sm text-slate-600">Your password is kept by the login service, not by TradeGrid. To change it, log out and choose the forgotten password link on the login page. Logging out here ends this browser’s session on the server too.</p><div className="mt-4 text-sm"><SignOutButton className="link" /></div></Panel>;
}
function NotificationSettings() {
  const { path, timezone } = useBusiness();
  const state = useApi<Notice[]>(path('/notifications'));
  return <Panel title="Notifications" flush><p className="px-5 pb-4 text-sm text-slate-600">TradeGrid tells you here when someone assigns you to a job. Email and phone notifications are not available yet, so there is nothing to choose.</p><div className={state.data ? 'border-t border-slate-100' : 'px-5 pb-5'}><Loaded state={state} what="notifications">{items => (items.length ? <ul className="divide-y divide-slate-100">{items.map(n => <li key={n.id} className="px-5 py-3 text-sm">{n.body}<span className="block text-xs text-slate-600">{dayAndTime(n.created_at, timezone)}</span></li>)}</ul> : <EmptyState icon={Bell} title="Nothing yet" />)}</Loaded></div></Panel>;
}

function SampleData({ jobs, reload }: { jobs: number; reload: () => void }) {
  const { path } = useBusiness();
  const { busy, error, run } = useAction();
  const [asking, setAsking] = useState<'add' | 'remove' | null>(null);
  const [kept, setKept] = useState('');
  const act = () => void run(async () => {
    if (asking === 'add') { await api(path('/sample-data'), {}); setKept(''); toast('Sample data added'); }
    else {
      const left = await api<{ keptJobs: number; keptCustomers: number }>(path('/sample-data'), {}, 'DELETE');
      setKept(left.keptJobs + left.keptCustomers ? `Kept ${plural(left.keptJobs, 'sample job')} and ${plural(left.keptCustomers, 'sample customer')}, because your own records are attached to them.` : '');
      toast('Sample data removed');
    }
    setAsking(null); reload();
  });
  return <Panel title="Sample data"><div className="space-y-4 text-sm"><p>Fill this business with fictional customers, jobs, materials, invoices and payments to try TradeGrid or show it to someone. This exists on staging only.</p>
    <ul className="list-disc space-y-1 pl-5 text-slate-600"><li>Every record is marked Sample, and no money moves.</li><li>Your own records are never changed.</li><li>Adding again adds nothing twice. To refresh the dates, remove the data and add it again.</li></ul>
    <p className="font-semibold">{jobs ? `${plural(jobs, 'sample job')} in this business` : 'No sample data in this business'}</p>{kept && <p role="status" className="notice">{kept}</p>}
    <div className="flex flex-wrap gap-2"><button type="button" className="button" onClick={() => setAsking('add')}>Add sample data</button>{jobs > 0 && <button type="button" className="button-quiet" onClick={() => setAsking('remove')}>Remove sample data</button>}</div>
    {asking && <ConfirmDialog title={asking === 'add' ? 'Add sample data?' : 'Remove sample data?'} action={asking === 'add' ? 'Add it' : 'Remove it'} danger={asking === 'remove'} busy={busy} error={error} onConfirm={act} onClose={() => setAsking(null)}><p>{asking === 'add' ? 'Your dashboard figures will include fictional jobs and payments until you remove them.' : 'All sample records are deleted, including changes you made to them. Sample jobs and customers that hold your own records are kept.'}</p></ConfirmDialog>}
  </div></Panel>;
}

export function Credits() {
  const { info: { credits, features, subscription: s, workspace }, timezone } = useBusiness();
  const allocated = features.filter(f => f.enabled).reduce((n, f) => n + f.allocated, 0);
  const figure = (label: string, value: string, note: string) => <div className="bg-white p-4 md:p-5"><dt className="text-sm text-slate-600">{label}</dt><dd className="mt-1 text-2xl font-bold">{value}</dd><dd className="mt-1 text-xs text-slate-600">{note}</dd></div>;
  const n = (x: number) => x.toLocaleString('en-CA');
  return <><PageHeader title="AI Credits" intro={`${s.plan_name} plan. These features are still being built, so no credits are being used.`} />
    {!credits ? <p className="notice mb-5">{s.plan_credits === null ? 'Enterprise credits are agreed with your plan.' : `Your credit period has ended. ${s.plan_name} includes ${n(s.plan_credits)} credits a month, but renewal is not automatic yet.`}</p>
      : <><dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-slate-200 bg-slate-200 lg:grid-cols-4">{figure('Credits this period', n(credits.granted), `Period ends ${fullDate(credits.period_end, timezone)}`)}{figure('Available', n(credits.granted - credits.spent - credits.reserved), 'Not used yet, whether set aside or not')}{figure('Used', n(credits.spent), 'Actually consumed by AI features')}{figure('Set aside', n(allocated), `${n(credits.granted - allocated)} not set aside for any feature`)}</dl>
        <p className="mt-3 mb-5 text-sm text-slate-600">Set aside means planned for a feature. It is not usage.</p></>}
    <div className="grid items-start gap-5 xl:grid-cols-2">
      <Panel title="How credits are set aside" flush><div className="overflow-x-auto"><table className="table"><thead><tr><th>Feature</th><th className="num hidden sm:table-cell">Rate</th><th className="num">Set aside</th><th className="num">Enough for</th></tr></thead><tbody>{features.map(f => <tr key={f.id}><td className="font-medium">{f.name}<span className="block font-normal text-slate-600">{!f.entitled ? 'Not in your plan' : f.enabled ? 'On' : 'Off'}</span><span className="block font-normal text-slate-600 sm:hidden">{plural(f.credits_per_unit, 'credit')} / {f.unit}</span></td><td className="num hidden sm:table-cell">{plural(f.credits_per_unit, 'credit')} / {f.unit}</td><td className="num">{f.enabled ? n(f.allocated) : '0'}</td><td className="num">{f.enabled && f.allocated ? plural(Math.floor(f.allocated / f.credits_per_unit), f.unit) : ''}</td></tr>)}</tbody></table></div><p className="px-5 py-3 text-sm text-slate-600">Amounts follow the approved split for {workspace.trade_name} on {s.plan_name}. You cannot set your own amounts yet.</p></Panel>
      <FeaturePreferences />
    </div></>;
}
