import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Bell, FileText, FlaskConical, ShieldCheck, SlidersHorizontal, Store, UsersRound, WalletCards } from 'lucide-react';
import type { BillingSettings, CreditHistory, Dashboard, Notice } from '@tradegrid/shared';
import { useBusiness } from './business';
import { pictureFrom } from './cameraStage';
import { dayAndTime, fullDate, plural, toCents } from './format';
import { readTaxes, TaxFields, taxText } from './Invoice';
import { api, SignOutButton, useAction, useApi, useSession } from './session';
import { FEATURE_TEXT } from './trades';
import { ConfirmDialog, EmptyState, FormError, Loaded, PageHeader, Panel, SelectField, TextArea, TextField, toast } from './ui';
import { priceLabel, useCatalog } from './useCatalog';
import { fieldError } from './Customers';

const SECTIONS = [['business', 'Business profile', Store], ['billing', 'Invoices', FileText], ['features', 'Feature preferences', SlidersHorizontal], ['subscription', 'Subscription', WalletCards], ['team', 'Team and permissions', UsersRound], ['security', 'Account and security', ShieldCheck], ['notifications', 'Notifications', Bell], ['sample', 'Sample data', FlaskConical]] as const;

export function Settings() {
  const { owner, manager, path } = useBusiness();
  const [params] = useSearchParams();
  // The server decides where sample data exists. Production answers 404, and the section stays hidden.
  const sample = useApi<{ jobs: number; results: number }>(path('/sample-data'));
  const sections = SECTIONS.filter(([id]) => (!manager ? ['security', 'notifications'].includes(id) : id === 'sample' ? owner && sample.data : id !== 'billing' || owner));
  const active = sections.find(([id]) => id === params.get('section'))?.[0] ?? sections[0]![0];
  return <><PageHeader title="Settings" />
    <div className="grid items-start gap-5 lg:grid-cols-[15rem_1fr]">
      <nav aria-label="Settings sections" className="flex gap-1 overflow-x-auto lg:flex-col">{sections.map(([id, label, Icon]) => <Link key={id} to={`?section=${id}`} replace aria-current={active === id ? 'page' : undefined} className={`flex min-h-10 shrink-0 items-center gap-3 rounded-md px-3 text-sm ${active === id ? 'bg-white font-semibold ring-1 ring-slate-200' : 'text-slate-700 hover:bg-white'}`}><Icon size={16} aria-hidden />{label}</Link>)}</nav>
      <div className="min-w-0 max-w-3xl">{{ business: <BusinessProfile />, billing: <Billing />, features: <FeaturePreferences />, subscription: <Subscription />, team: <Permissions />, security: <Security />, notifications: <NotificationSettings />, sample: sample.data ? <SampleData jobs={sample.data.jobs} results={sample.data.results} reload={sample.reload} /> : null }[active]}</div>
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
  return <Panel title="Business profile"><p className="mb-4 text-sm text-slate-600">Private to your team. What other businesses may see is a separate page: <Link className="link" to="/app/marketplace/profile">My public profile</Link></p><form noValidate onSubmit={submit}><fieldset disabled={!owner || busy} className="space-y-4">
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

function Billing() {
  const { path } = useBusiness();
  const state = useApi<BillingSettings>(path('/billing'));
  return <Loaded state={state} what="invoice details">{b => <BillingForm b={b} />}</Loaded>;
}
const LOGO_SIDE = 480;
function BillingForm({ b }: { b: BillingSettings }) {
  const { path, currency } = useBusiness();
  // A rate set in another currency is not carried over: 95 CAD is not 95 USD.
  const [d, setDraft] = useState({ email: b.email, phone: b.phone, address: b.address, taxNumber: b.taxNumber, rate: b.labourRateCents !== null && b.labourRateCurrency === currency ? (b.labourRateCents / 100).toFixed(2) : '', terms: String(b.termsDays), notes: b.notes, logo: b.logo });
  const [taxes, setTaxes] = useState(() => taxText(b.taxes));
  const { busy, error, run } = useAction();
  const picture = useAction();
  // From the latest draft: a logo that is ready late must not undo what was typed meanwhile, or be undone by it.
  const set = (changes: Partial<typeof d>) => setDraft(now => ({ ...now, ...changes }));
  const at = (name: string) => fieldError(error, name);
  const choose = (file: File) => void picture.run(async () => { const bytes = new Uint8Array(await (await pictureFrom(file, LOGO_SIDE)).arrayBuffer()); set({ logo: btoa(Array.from(bytes, x => String.fromCharCode(x)).join('')) }); });
  const submit = (e: FormEvent) => { e.preventDefault(); void run(async () => {
    const labourRateCents = d.rate.trim() ? toCents(d.rate) : null;
    if (d.rate.trim() && labourRateCents === null) throw Object.assign(new Error('Enter an amount such as 95.00'), { field: 'labourRateCents' });
    await api(path('/billing'), { email: d.email, phone: d.phone, address: d.address, taxNumber: d.taxNumber, labourRateCents, taxes: readTaxes(taxes), termsDays: d.terms.trim() ? Number(d.terms) : null, notes: d.notes, logo: d.logo }, 'PUT');
    toast('Invoice details saved');
  }); };
  return <Panel title="Invoices"><form noValidate onSubmit={submit}><fieldset disabled={busy} className="space-y-5"><p className="text-sm text-slate-600">Used on new invoices and drafts. An invoice that was already sent keeps the details it was sent with.</p>
    <div><p className="label">Logo</p><div className="mt-2 flex flex-wrap items-center gap-4">{d.logo && <img src={`data:image/jpeg;base64,${d.logo}`} alt="Your logo" className="max-h-20 max-w-52 rounded border border-slate-200 bg-white object-contain p-1" />}<label className="button-quiet cursor-pointer focus-within:outline-3 focus-within:outline-emerald-brand">{d.logo ? 'Change logo' : 'Choose a logo'}<input type="file" accept="image/*" className="sr-only" onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; if (file) choose(file); }} /></label>{d.logo && <button type="button" className="button-quiet" onClick={() => set({ logo: null })}>Remove</button>}</div>{(picture.error || at('logo')) && <p role="alert" className="mt-1 text-sm font-medium text-red-800">{picture.error?.message ?? at('logo')}</p>}</div>
    <div className="grid gap-4 sm:grid-cols-2"><TextField label="Email on invoices" optional type="email" maxLength={200} value={d.email} error={at('email')} onChange={e => set({ email: e.target.value })} /><TextField label="Phone on invoices" optional type="tel" maxLength={40} value={d.phone} error={at('phone')} onChange={e => set({ phone: e.target.value })} /></div>
    <TextArea label="Business address" optional rows={2} maxLength={400} value={d.address} error={at('address')} onChange={e => set({ address: e.target.value })} />
    <div className="grid gap-4 sm:grid-cols-2"><TextField label={`Customer rate per hour (${currency})`} optional inputMode="decimal" hint="What customers pay for labour. Wages are kept separately, on Team." value={d.rate} error={at('labourRateCents')} onChange={e => set({ rate: e.target.value })} /><TextField label="Days until payment is due" type="number" min={0} max={365} value={d.terms} error={at('termsDays')} onChange={e => set({ terms: e.target.value })} /></div>
    <TaxFields value={taxes} onChange={setTaxes} error={error} />
    <TextField label="Your tax number" optional maxLength={60} value={d.taxNumber} error={at('taxNumber')} onChange={e => set({ taxNumber: e.target.value })} />
    <TextArea label="Notes and payment instructions" optional maxLength={2000} value={d.notes} error={at('notes')} onChange={e => set({ notes: e.target.value })} />
    <FormError error={error} /><button className="button">{busy ? 'Saving…' : 'Save invoice details'}</button></fieldset></form></Panel>;
}

type Feature = Dashboard['features'][number];
export function FeaturePreferences() {
  const { info: { features, subscription }, owner } = useBusiness();
  return <Panel title="AI features" flush><p className="px-5 pb-4 text-sm text-slate-600">Choose which features you want and how your credits are set aside. Everything is simulated for now, so turning one on uses no credits.{!owner && ' Only the owner can change these.'}</p>
    <ul className="divide-y divide-slate-100 border-t border-slate-100">{features.map(f => <FeatureRow key={f.id} f={f} plan={subscription.plan_name} />)}</ul></Panel>;
}
export function FeatureRow({ f, plan }: { f: Feature; plan: string }) {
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

const PERMISSIONS = [['Jobs', 'All', 'All', 'Assigned to them'], ['Create, edit and archive jobs', 'Yes', 'Yes', 'No'], ['Update progress, notes and materials', 'Yes', 'Yes', 'On their jobs'], ['Customer list', 'Yes', 'Yes', 'No'], ['Work photos', 'All', 'All', 'On their jobs'], ['Team list and availability', 'Yes', 'Yes', 'No'], ['Invite, deactivate and change roles', 'Yes', 'No', 'No'], ['Prices, costs, invoices and revenue', 'Yes', 'No', 'No'], ['Hourly pay and labour costs', 'Yes', 'No', 'No'], ['Settings and AI features', 'Yes', 'View', 'Own account']];
const Permissions = () => <Panel title="What each role can do" flush action={<Link className="button-quiet" to="/app/team">Open team</Link>}><div className="overflow-x-auto"><table className="table"><thead><tr><th>Permission</th><th>Owner</th><th>Manager</th><th>Employee</th></tr></thead><tbody>{PERMISSIONS.map(([what, ...who]) => <tr key={what}><th scope="row" className="font-medium text-midnight">{what}</th>{who.map((w, i) => <td key={i}>{w}</td>)}</tr>)}</tbody></table></div></Panel>;

function Security() {
  const { session } = useSession();
  return <Panel title="Account and security"><dl className="grid gap-4 text-sm sm:grid-cols-2"><div><dt className="text-slate-600">Name</dt><dd className="font-medium">{session!.user!.displayName}</dd></div><div><dt className="text-slate-600">Email</dt><dd className="font-medium break-words">{session!.user!.email}</dd></div></dl>
    <p className="mt-5 text-sm text-slate-600">Your password is kept by the login service, not by TradeGrid. To change it, log out and choose the forgotten password link on the login page. Logging out here ends this browser’s session on the server too.</p><div className="mt-4 text-sm"><SignOutButton className="link" /></div></Panel>;
}
function NotificationSettings() {
  const { path, timezone } = useBusiness();
  const state = useApi<Notice[]>(path('/notifications'));
  return <Panel title="Notifications" flush><p className="px-5 pb-4 text-sm text-slate-600">TradeGrid tells you here when someone assigns you to a job, or when a simulated call is urgent. Email and phone notifications are not available yet, so there is nothing to choose.</p><div className={state.data ? 'border-t border-slate-100' : 'px-5 pb-5'}><Loaded state={state} what="notifications">{items => (items.length ? <ul className="divide-y divide-slate-100">{items.map(n => <li key={n.id} className="px-5 py-3 text-sm">{n.body}<span className="block text-xs text-slate-600">{dayAndTime(n.created_at, timezone)}</span></li>)}</ul> : <EmptyState icon={Bell} title="Nothing yet" />)}</Loaded></div></Panel>;
}

function SampleData({ jobs, results, reload }: { jobs: number; results: number; reload: () => void }) {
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
  return <Panel title="Sample data"><div className="space-y-4 text-sm"><p>Fill this business with fictional customers, team members, jobs, materials, invoices and payments to try TradeGrid or show it to someone. This exists on staging only.</p>
    <ul className="list-disc space-y-1 pl-5 text-slate-600"><li>Every record is marked Sample, and no money moves.</li><li>The three fictional team members have no login. Each uses a seat until you remove the data.</li><li>Twelve fictional businesses from six industries fill the Marketplace and Network. Only you see them, and an example public profile is added if you have none.</li><li>Your own records are never changed.</li><li>Adding again adds nothing twice. To refresh the dates, remove the data and add it again.</li></ul>
    <p className="font-semibold">{jobs ? `${plural(jobs, 'sample job')} in this business` : results ? 'No sample jobs in this business' : 'No sample data in this business'}</p>{results > 0 && <p>{plural(results, 'simulated request')} and messages from trying the AI features. Removing sample data removes them too.</p>}{kept && <p role="status" className="notice">{kept}</p>}
    <div className="flex flex-wrap gap-2"><button type="button" className="button" onClick={() => setAsking('add')}>Add sample data</button>{jobs + results > 0 && <button type="button" className="button-quiet" onClick={() => setAsking('remove')}>Remove sample data</button>}</div>
    {asking && <ConfirmDialog title={asking === 'add' ? 'Add sample data?' : 'Remove sample data?'} action={asking === 'add' ? 'Add it' : 'Remove it'} danger={asking === 'remove'} busy={busy} error={error} onConfirm={act} onClose={() => setAsking(null)}><p>{asking === 'add' ? 'Your dashboard figures will include fictional jobs and payments until you remove them.' : 'All sample records are deleted, including changes you made to them and jobs given to the fictional team. Sample jobs and customers that hold your own records are kept.'}</p></ConfirmDialog>}
  </div></Panel>;
}

const ENTRY: Record<CreditHistory['entries'][number]['type'], [string, string]> = { grant: ['Credits added for the month', '+'], reserve: ['Held while working', ''], finalize: ['Used', '−'], release: ['Given back', ''], adjustment: ['Adjusted', '+'] };
function CreditLog() {
  const { path, timezone } = useBusiness();
  const state = useApi<CreditHistory>(path('/intelligence/credits'));
  return <Panel title="Credit history" flush className="xl:col-span-2"><Loaded state={state} what="credit history">{({ periods, entries }) => <div className="grid gap-x-5 lg:grid-cols-2">
    <div className="overflow-x-auto"><table className="table"><thead><tr><th>Month</th><th className="num">Added</th><th className="num">Used</th></tr></thead><tbody>{periods.map(p => <tr key={p.period_start}><td>{fullDate(p.period_start, timezone)} to {fullDate(p.period_end, timezone)}</td><td className="num">{p.granted.toLocaleString('en-CA')}</td><td className="num">{p.spent.toLocaleString('en-CA')}</td></tr>)}</tbody></table></div>
    <ul aria-label="Credit entries" className="divide-y divide-slate-100 border-t border-slate-100 lg:border-t-0">{entries.map((e, i) => <li key={i} className="flex justify-between gap-4 px-5 py-3 text-sm"><span>{ENTRY[e.type][0]}{e.feature && `, ${e.feature}`}<span className="block text-xs text-slate-600">{dayAndTime(e.at, timezone)}</span></span><span className="font-semibold tabular-nums">{ENTRY[e.type][1]}{e.credits.toLocaleString('en-CA')}</span></li>)}</ul></div>}</Loaded></Panel>;
}
export function Credits() {
  const { info: { credits, features, subscription: s, workspace }, timezone, manager } = useBusiness();
  const allocated = features.filter(f => f.enabled).reduce((n, f) => n + f.allocated, 0);
  const figure = (label: string, value: string, note: string) => <div className="bg-white p-4 md:p-5"><dt className="text-sm text-slate-600">{label}</dt><dd className="mt-1 text-2xl font-bold">{value}</dd><dd className="mt-1 text-xs text-slate-600">{note}</dd></div>;
  const n = (x: number) => x.toLocaleString('en-CA');
  return <><PageHeader title="AI Credits" intro={`${s.plan_name} plan. Every AI feature is simulated for now, so no credits are being used.`} />
    {!credits ? <p className="notice mb-5">{s.plan_credits === null ? 'Enterprise credits are agreed with your plan.' : 'Your subscription is not active, so there are no credits this month.'}</p>
      : <><dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-slate-200 bg-slate-200 lg:grid-cols-4">{figure('Credits this period', n(credits.granted), `${s.plan_credits === null ? 'Period ends' : 'Renews'} ${fullDate(credits.period_end, timezone)}`)}{figure('Available', n(credits.granted - credits.spent - credits.reserved), 'Not used yet, whether set aside or not')}{figure('Used', n(credits.spent), 'Actually consumed by AI features')}{figure('Set aside', n(allocated), `${n(credits.granted - allocated)} not set aside for any feature`)}</dl>
        <p className="mt-3 mb-5 text-sm text-slate-600">Set aside means planned for a feature. It is not usage. Credits start again each month, and what is left does not carry over.</p></>}
    <div className="grid items-start gap-5 xl:grid-cols-2">
      <Panel title="How credits are set aside" flush><div className="overflow-x-auto"><table className="table"><thead><tr><th>Feature</th><th className="num hidden sm:table-cell">Rate</th><th className="num">Set aside</th><th className="num">Enough for</th></tr></thead><tbody>{features.map(f => <tr key={f.id}><td className="font-medium">{f.name}<span className="block font-normal text-slate-600">{!f.entitled ? 'Not in your plan' : f.enabled ? 'On' : 'Off'}</span><span className="block font-normal text-slate-600 sm:hidden">{plural(f.credits_per_unit, 'credit')} / {f.unit}</span></td><td className="num hidden sm:table-cell">{plural(f.credits_per_unit, 'credit')} / {f.unit}</td><td className="num">{f.enabled ? n(f.allocated) : '0'}</td><td className="num">{f.enabled && f.allocated ? plural(Math.floor(f.allocated / f.credits_per_unit), f.unit) : ''}</td></tr>)}</tbody></table></div><p className="px-5 py-3 text-sm text-slate-600">Amounts follow the approved split for {workspace.trade_name} on {s.plan_name}. You cannot set your own amounts yet.</p></Panel>
      <FeaturePreferences />
      {manager && <CreditLog />}
    </div></>;
}
