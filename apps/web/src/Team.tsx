import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Check, Copy, Mail, MailPlus, Pencil, Phone, Search, UserRoundX, UsersRound } from 'lucide-react';
import { addDays, INVITE_DAYS, STAFF_ROLES, type Availability, type Employee, type EmployeeProfile, type Invitation, type InviteInput, type PayRate, type StaffRole, type TeamDirectory } from '@tradegrid/shared';
import { useBusiness } from './business';
import { fieldError } from './Customers';
import { JobList } from './Dashboard';
import { clock, dateLabel, day, fullDate, initials, money, plural, toCents } from './format';
import { SearchBox, useFilters } from './Jobs';
import { api, useAction, useApi } from './session';
import { Avatar, ConfirmDialog, Dialog, EmptyState, FormError, Loaded, PageHeader, Panel, SampleTag, Segments, SelectField, TextField, toast } from './ui';

export const ROLE_LABEL = { owner: 'Owner', manager: 'Manager', employee: 'Employee' } as const;
const ROLE_HINT: Record<StaffRole, string> = { employee: 'Sees only the jobs they are assigned to.', manager: 'Runs all jobs, customers and scheduling. Never sees prices, costs or pay.' };
const RoleField = ({ value, onChange, error }: { value: StaffRole; onChange: (r: StaffRole) => void; error?: string | false }) => <SelectField label="Role" value={value} hint={ROLE_HINT[value]} error={error} onChange={e => onChange(e.target.value as StaffRole)}>{STAFF_ROLES.map(r => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</SelectField>;

function Status({ of: a }: { of: Availability }) {
  const { timezone } = useBusiness();
  const [style, label] = { working: ['bg-emerald-brand', 'Job in progress'], booked: ['bg-blue-600', 'Booked today'], free: ['bg-slate-400', a.week[0] ? 'Free for the rest of today' : 'Free today'] }[a.state] as [string, string];
  const { visit } = a;
  return <div className="text-sm"><p className="flex items-center gap-2 font-medium"><span aria-hidden className={`size-2 shrink-0 rounded-full ${style}`} />{label}</p>
    {visit && <p className="mt-0.5 text-slate-600">{a.state === 'working' ? visit.title : `${a.state === 'booked' ? '' : `Next ${day(visit.start!, timezone)}, `}${clock(visit.start!, timezone)}, ${visit.title}`}</p>}</div>;
}
/** Booked hours for the next seven days. A darker cell is a fuller day. */
function Week({ of: { week } }: { of: Availability }) {
  const { today } = useBusiness();
  return <ul aria-label="Booked hours, next 7 days" className="flex w-fit gap-1">{week.map((minutes, i) => {
    const date = addDays(today, i);
    const hours = Math.round(minutes / 6) / 10;
    return <li key={date} className="w-9 text-center text-xs"><span aria-hidden className="block text-slate-600">{dateLabel(date, { weekday: 'short' }).replace('.', '')}</span>
      <span aria-hidden className={`mt-0.5 grid h-8 place-items-center rounded-md font-semibold ${!hours ? 'border border-dashed border-slate-300 text-slate-500' : hours >= 6 ? 'bg-midnight text-white' : 'bg-blue-100 text-blue-900'}`}>{hours || 0}</span><span className="sr-only">{dateLabel(date)}: {plural(hours, 'hour')}</span></li>;
  })}</ul>;
}

export function Team() {
  const { path, owner, manager } = useBusiness();
  const { get, set } = useFilters();
  const state = useApi<TeamDirectory>(path('/team/directory'));
  const [inviting, setInviting] = useState<Partial<InviteInput> | null>(null);
  return <>
    <PageHeader title="Team" intro="Who works here, what they are booked on, and who has room.">
      {manager && <Link className="button-quiet" to="/app/settings?section=team">Roles and permissions</Link>}
      {owner && <button type="button" className="button" onClick={() => setInviting({})}><MailPlus size={16} aria-hidden />Invite employee</button>}
    </PageHeader>
    <Loaded state={state} what="your team">{({ members, seats, invitations }) => {
      const q = get('q').toLowerCase();
      const status = (get('show') || 'active') as 'active' | 'inactive' | 'all';
      const shown = members.filter(m => (status === 'all' || m.active === (status === 'active')) && (!get('role') || m.role === get('role')) && (!get('free') || (m.active && m.availability.state === 'free')) && [m.name, m.job_title, m.email, m.phone].some(x => x?.toLowerCase().includes(q) || !q));
      return <div className="space-y-5">
        <Seats seats={seats} />
        {!!invitations?.length && <Invitations items={invitations} reload={state.reload} onRenew={setInviting} />}
        <section aria-label="Employee directory">
          <div className="card mb-3 grid items-end gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_auto]">
            <SearchBox label="Search team" value={get('q')} onSearch={text => set({ q: text })} />
            <SelectField label="Role" value={get('role')} onChange={e => set({ role: e.target.value })}><option value="">Any role</option>{Object.entries(ROLE_LABEL).map(([r, label]) => <option key={r} value={r}>{label}</option>)}</SelectField>
            <SelectField label="Availability" value={get('free')} onChange={e => set({ free: e.target.value })}><option value="">Anyone</option><option value="1">Free today</option></SelectField>
            <Segments label="Show" value={status} options={[['active', 'Active'], ['inactive', 'Inactive'], ['all', 'All']] as const} onChange={show => set({ show: show === 'active' ? '' : show })} />
          </div>
          <p role="status" className="mb-2 text-sm text-slate-600">{shown.length === 1 ? '1 person' : `${shown.length} people`}</p>
          {!shown.length ? <div className="card"><EmptyState icon={status === 'inactive' ? UserRoundX : Search} title={status === 'inactive' && !q ? 'Nobody is deactivated' : 'Nobody matches'}>{status === 'inactive' && !q ? 'People you deactivate are listed here, and you can bring them back.' : 'Try a different search or filter.'}</EmptyState></div>
            : <ul className="card divide-y divide-slate-100">{shown.map(m => <Row key={m.id} m={m} />)}</ul>}
        </section>
      </div>;
    }}</Loaded>
    {inviting && <InviteDialog start={inviting} onClose={() => setInviting(null)} onSaved={state.reload} />}
  </>;
}
function Row({ m }: { m: Employee }) {
  return <li className="relative grid gap-x-6 gap-y-3 p-4 hover:bg-slate-50 lg:grid-cols-[1.2fr_1.4fr_auto_5.5rem] lg:items-center lg:px-5">
    <div className="flex min-w-0 items-center gap-3"><Avatar text={initials(m.name)} /><div className="min-w-0"><p className="font-semibold break-words"><Link to={`/app/team/${m.id}`} className="after:absolute after:inset-0">{m.name}</Link></p><p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-600">{ROLE_LABEL[m.role]}{m.job_title && `, ${m.job_title}`}<SampleTag show={m.sample} /></p></div></div>
    {m.active ? <><Status of={m.availability} /><Week of={m.availability} /><p className="text-sm text-slate-600 lg:text-right">{plural(m.availability.open_jobs, 'open job')}</p></> : <p className="text-sm text-slate-600">Deactivated. Cannot open this business.</p>}
  </li>;
}
function Seats({ seats: { used, held, limit } }: Pick<TeamDirectory, 'seats'>) {
  const { info, owner } = useBusiness();
  const plan = info.subscription.plan_name;
  if (limit === null) return <p className="card px-5 py-4 text-sm"><strong>{used} in use.</strong> The number of seats on {plan} is agreed with your plan.</p>;
  const free = Math.max(limit - used - held, 0);
  return <section aria-label="Seats" className="card px-5 py-4 text-sm"><div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1"><p><strong className="text-base">{used} of {limit} seats used</strong>{held > 0 && <span className="text-slate-600">, {held} kept for {held === 1 ? 'an invitation' : 'invitations'}</span>}</p><p className="text-slate-600">{free ? `${free} free on ${plan}` : `No free seats on ${plan}`}</p></div>
    <div aria-hidden className="mt-3 flex h-2 overflow-hidden rounded-full bg-slate-200"><div className="bg-emerald-brand" style={{ width: `${Math.min(used / limit, 1) * 100}%` }} /><div className="bg-emerald-brand/40" style={{ width: `${held / limit * 100}%` }} /></div>
    {!free && <p className="mt-3 text-slate-600">To add someone, {owner ? 'deactivate a person or cancel an invitation. Changing plans is not available yet.' : 'ask the owner to make room.'}</p>}</section>;
}

function Invitations({ items, reload, onRenew }: { items: Invitation[]; reload: () => void; onRenew: (i: Partial<InviteInput>) => void }) {
  const { path, timezone } = useBusiness();
  const [cancelling, setCancelling] = useState<Invitation | null>(null);
  const { busy, error, run } = useAction();
  const cancel = (i: Invitation) => void run(async () => { await api(path(`/team/invitations/${i.id}`), {}, 'DELETE'); toast('Invitation cancelled'); setCancelling(null); reload(); });
  return <Panel title="Pending invitations" flush><ul className="divide-y divide-slate-100 border-t border-slate-100">{items.map(i => <li key={i.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-3 text-sm">
    <div className="min-w-0"><p className="font-semibold break-words">{i.name}</p><p className="break-words text-slate-600">{i.email}</p><p className="text-slate-600">{ROLE_LABEL[i.role]}, {i.expired ? <span className="font-medium text-red-800">link expired</span> : `link works until ${day(i.expires_at, timezone)}`}</p></div>
    <div className="flex gap-2"><button type="button" className="button-quiet" aria-label={`New link for ${i.name}`} onClick={() => onRenew({ name: i.name, email: i.email, role: i.role, jobTitle: i.job_title ?? '', phone: i.phone ?? '' })}>New link</button><button type="button" className="button-quiet" aria-label={`Cancel invitation for ${i.name}`} onClick={() => setCancelling(i)}>Cancel</button></div></li>)}</ul>
    {cancelling && <ConfirmDialog title="Cancel this invitation?" action="Cancel invitation" danger busy={busy} error={error} onConfirm={() => cancel(cancelling)} onClose={() => setCancelling(null)}><p>The link sent to {cancelling.name} stops working, and the seat is free again.</p></ConfirmDialog>}</Panel>;
}
const STAGING = import.meta.env.MODE === 'staging';
function InviteDialog({ start, onClose, onSaved }: { start: Partial<InviteInput>; onClose: () => void; onSaved: () => void }) {
  const { path, timezone } = useBusiness();
  const [d, setDraft] = useState<InviteInput>({ name: '', email: '', role: 'employee', jobTitle: '', phone: '', ...start });
  const [made, setMade] = useState<{ link: string; expiresAt: string } | null>(null);
  const [copied, setCopied] = useState<boolean | null>(null);
  const { busy, error, run } = useAction();
  const set = (changes: Partial<InviteInput>) => setDraft({ ...d, ...changes });
  const submit = (e: FormEvent) => { e.preventDefault(); void run(async () => { setMade(await api(path('/team/invitations'), d)); onSaved(); }); };
  if (made) return <Dialog title="Invitation ready" onClose={onClose}><div className="mt-3 space-y-4 text-sm">
    <p>Send this link to <strong>{d.name}</strong> yourself. TradeGrid does not send emails yet.</p>
    <TextField label="Invitation link" readOnly value={made.link} onFocus={e => e.target.select()} />
    <div className="flex flex-wrap items-center gap-3"><button type="button" className="button" onClick={() => void navigator.clipboard.writeText(made.link).then(() => setCopied(true), () => setCopied(false))}>{copied ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}Copy link</button><p role="status">{copied ? 'Copied' : copied === false ? 'Copying was blocked. Select the link and copy it by hand.' : ''}</p></div>
    <ul className="list-disc space-y-1 pl-5 text-slate-600"><li>It works once, until {fullDate(made.expiresAt, timezone)}.</li><li>They must log in as {d.email}.</li><li>It is shown only now. You can make a new link at any time.</li></ul>
    {STAGING && <p className="notice">New sign-ups are switched off on staging, so this address needs a test login first.</p>}
    <button type="button" className="button-quiet" onClick={onClose}>Done</button></div></Dialog>;
  return <Dialog title={start.email ? 'Make a new link' : 'Invite employee'} onClose={onClose}><form noValidate className="mt-3 space-y-4" onSubmit={submit}>
    {start.email && <p className="text-sm text-slate-600">The earlier link stops working.</p>}
    <TextField label="Full name" autoComplete="off" maxLength={80} value={d.name} error={fieldError(error, 'name')} onChange={e => set({ name: e.target.value })} />
    <TextField label="Email" type="email" autoComplete="off" maxLength={254} readOnly={!!start.email} value={d.email} hint="They log in with this address, so it must be theirs." error={fieldError(error, 'email')} onChange={e => set({ email: e.target.value })} />
    <RoleField value={d.role} error={fieldError(error, 'role')} onChange={role => set({ role })} />
    <div className="grid gap-4 sm:grid-cols-2"><TextField label="Job title" optional maxLength={80} value={d.jobTitle} error={fieldError(error, 'jobTitle')} onChange={e => set({ jobTitle: e.target.value })} /><TextField label="Phone" optional type="tel" autoComplete="off" maxLength={40} value={d.phone} error={fieldError(error, 'phone')} onChange={e => set({ phone: e.target.value })} /></div>
    <FormError error={error} /><button className="button" disabled={busy}>{busy ? 'Making the link…' : `Create link for ${INVITE_DAYS} days`}</button></form></Dialog>;
}

export function TeamMemberPage() {
  const { path } = useBusiness();
  const { memberId } = useParams();
  const state = useApi<EmployeeProfile>(path(`/team/${memberId}`));
  return <Loaded state={state} what="this person">{data => <Profile data={data} reload={state.reload} />}</Loaded>;
}
function Profile({ data: { member: m, jobs, completed, wages }, reload }: { data: EmployeeProfile; reload: () => void }) {
  const { owner, path, timezone, reload: reloadBusiness } = useBusiness();
  const [open, setOpen] = useState<'edit' | 'active' | null>(null);
  const { busy, error, run } = useAction();
  const first = m.name.split(' ')[0]!;
  const email = !m.sample && m.email; // the fictional team has no real address
  const setActive = () => void run(async () => { await api(path(`/team/${m.id}/active`), { active: !m.active }); toast(m.active ? `${m.name} deactivated` : `${m.name} is active again`); setOpen(null); reload(); reloadBusiness(); });
  return <>
    <PageHeader title={m.name} intro={<span className="flex flex-wrap items-center gap-2">{ROLE_LABEL[m.role]}{m.job_title && `, ${m.job_title}`}{!m.active && <span className="tag bg-slate-200 text-slate-800">Inactive</span>}<SampleTag show={m.sample} /></span>}>
      {owner && <button type="button" className="button-quiet" onClick={() => setOpen('edit')}><Pencil size={16} aria-hidden />Edit</button>}
      {owner && m.role !== 'owner' && <button type="button" className="button-quiet" onClick={() => setOpen('active')}>{m.active ? 'Deactivate' : 'Reactivate'}</button>}
    </PageHeader>
    {!m.active && <p className="notice mb-5">{first} cannot open this business and uses no seat. Finished jobs, notes and photos keep their name.</p>}
    <div className="grid items-start gap-5 lg:grid-cols-3">
      <div className="grid min-w-0 gap-5 lg:col-span-2">
        {m.active && <Panel title="Availability"><div className="flex flex-wrap items-start justify-between gap-5"><Status of={m.availability} /><div><Week of={m.availability} /><p className="mt-2 text-xs text-slate-600">Booked hours in the next 7 days</p></div></div></Panel>}
        <Panel title="Assigned jobs" flush action={jobs.length > 0 && <Link className="link" to={`/app/jobs?worker=${m.id}`}>Open in Jobs</Link>}><JobList jobs={jobs} time={j => (j.scheduled_start ? <>{day(j.scheduled_start, timezone)}<br />{clock(j.scheduled_start, timezone)}</> : 'No date')} empty={<EmptyState icon={UsersRound} title="No open jobs">Assign {first} to a job from the job’s Edit page.</EmptyState>} /></Panel>
        {completed.length > 0 && <Panel title="Recently completed" flush><JobList jobs={completed} empty={null} /></Panel>}
      </div>
      <div className="grid min-w-0 gap-5">
        <Panel title="Contact">{m.phone || email ? <ul className="space-y-3 text-sm">{m.phone && <li className="flex gap-3"><Phone size={16} aria-hidden className="mt-0.5 shrink-0" /><a className="link" href={`tel:${m.phone}`}>{m.phone}</a></li>}{email && <li className="flex gap-3"><Mail size={16} aria-hidden className="mt-0.5 shrink-0" /><span className="min-w-0 break-words">{email}</span></li>}</ul> : <p className="text-sm text-slate-600">No phone number yet.</p>}</Panel>
        {wages && <Pay memberId={m.id} name={first} wages={wages} reload={reload} />}
      </div>
    </div>
    {open === 'edit' && <EditDialog m={m} onClose={() => setOpen(null)} onSaved={() => { setOpen(null); reload(); }} />}
    {open === 'active' && <ConfirmDialog title={m.active ? `Deactivate ${m.name}?` : `Reactivate ${m.name}?`} action={m.active ? 'Deactivate' : 'Reactivate'} danger={m.active} busy={busy} error={error} onConfirm={setActive} onClose={() => setOpen(null)}>
      {m.active ? <ul className="list-disc space-y-1 pl-5"><li>{first} loses access to this business right away.</li>{jobs.length > 0 && <li>{plural(jobs.length, 'open job')} will need someone else.</li>}<li>Finished jobs, notes and photos stay.</li><li>The seat becomes free, and you can reactivate {first} later.</li></ul> : <p>{first} can open this business again as {ROLE_LABEL[m.role].toLowerCase()} and uses one seat. Earlier jobs are not assigned again.</p>}</ConfirmDialog>}
  </>;
}
function EditDialog({ m, onClose, onSaved }: { m: Employee; onClose: () => void; onSaved: () => void }) {
  const { path } = useBusiness();
  const [role, setRole] = useState(m.role);
  const [jobTitle, setTitle] = useState(m.job_title ?? '');
  const [phone, setPhone] = useState(m.phone ?? '');
  const { busy, error, run } = useAction();
  const submit = (e: FormEvent) => { e.preventDefault(); void run(async () => { await api(path(`/team/${m.id}`), { jobTitle, phone, ...(role !== 'owner' && { role }) }, 'PUT'); toast('Changes saved'); onSaved(); }); };
  return <Dialog title={`Edit ${m.name}`} onClose={onClose}><form noValidate className="mt-3 space-y-4" onSubmit={submit}>
    {role !== 'owner' && <RoleField value={role} error={fieldError(error, 'role')} onChange={setRole} />}
    <TextField label="Job title" optional maxLength={80} value={jobTitle} error={fieldError(error, 'jobTitle')} onChange={e => setTitle(e.target.value)} />
    <TextField label="Phone" optional type="tel" maxLength={40} value={phone} error={fieldError(error, 'phone')} onChange={e => setPhone(e.target.value)} />
    <FormError error={error} /><button className="button" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button></form></Dialog>;
}
function Pay({ memberId, name, wages, reload }: { memberId: string; name: string; wages: PayRate[]; reload: () => void }) {
  const { path, currency, today } = useBusiness();
  const [adding, setAdding] = useState(false);
  const [rate, setRate] = useState('');
  const [from, setFrom] = useState(today);
  const { busy, error, run } = useAction();
  const save = (hourlyCents: number | null, date: string) => run(async () => { await api(path(`/team/${memberId}/wage`), { from: date, hourlyCents }, 'PUT'); toast(hourlyCents === null ? 'Rate removed' : 'Rate saved'); setAdding(false); setRate(''); reload(); });
  const submit = (e: FormEvent) => { e.preventDefault(); const cents = toCents(rate); void (cents === null ? run(async () => { throw Object.assign(new Error('Enter an amount such as 28.50'), { field: 'hourlyCents' }); }) : save(cents, from)); };
  const current = wages.find(w => w.from <= today);
  const show = (w: PayRate) => `${money(w.hourly_cents, w.currency)}${w.currency === currency ? '' : ` ${w.currency}`}`;
  return <Panel title="Hourly pay" flush action={<button type="button" className="button-quiet" onClick={() => setAdding(true)}>Set rate</button>}>
    <p className="px-5 pb-3"><strong className="text-2xl">{current ? show(current) : 'Not set'}</strong>{current && <span className="text-sm text-slate-600"> an hour</span>}</p>
    {wages.length > 0 && <ul className="divide-y divide-slate-100 border-t border-slate-100">{wages.map(w => <li key={w.from} className="flex items-center justify-between gap-3 px-5 py-2 text-sm"><span>{show(w)}<span className="block text-slate-600">From {dateLabel(w.from, { month: 'short', day: 'numeric', year: 'numeric' })}</span></span><button type="button" className="link" aria-label={`Remove the rate from ${dateLabel(w.from)}`} disabled={busy} onClick={() => void save(null, w.from)}>Remove</button></li>)}</ul>}
    {error && !adding && <p role="alert" className="px-5 py-3 text-sm text-red-800">{error.message}</p>}
    <p className="border-t border-slate-100 px-5 py-3 text-sm text-slate-600">Only you, the owner, can see this. {name} and your managers cannot.</p>
    {adding && <Dialog title="Set hourly pay" onClose={() => setAdding(false)}><form noValidate className="mt-3 space-y-4" onSubmit={submit}><div className="grid gap-4 sm:grid-cols-2"><TextField label={`Hourly rate (${currency})`} inputMode="decimal" autoComplete="off" value={rate} error={fieldError(error, 'hourlyCents')} onChange={e => setRate(e.target.value)} /><TextField label="Starts on" type="date" value={from} error={fieldError(error, 'from')} onChange={e => setFrom(e.target.value)} /></div>
      <p className="text-sm text-slate-600">Earlier jobs keep the rate that applied on their day.</p><FormError error={error} /><button className="button" disabled={busy}>{busy ? 'Saving…' : 'Save rate'}</button></form></Dialog>}
  </Panel>;
}
