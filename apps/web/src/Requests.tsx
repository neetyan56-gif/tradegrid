import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Camera, CircleCheck, HardHat, Mail, MessageCircle, Phone, Share2, Siren, Store, TriangleAlert, type LucideIcon } from 'lucide-react';
import { WEEKDAYS, weekdayOf, type RequestDetails, type RequestRow, type RequestSource, type Safety, type Urgency } from '@tradegrid/shared';
import { useBusiness } from './business';
import { dateLabel, dayAndTime } from './format';
import { api, useAction, useApi } from './session';
import { FeatureRow } from './Settings';
import { DemoTag, EmptyState, FormError, Loaded, PageHeader, Panel, SampleTag, toast } from './ui';

export const UrgencyTag = ({ urgency }: { urgency: Urgency }) => (urgency === 'normal' ? <span className="tag bg-slate-200 text-slate-800">Not urgent</span> : <span className={`tag ${urgency === 'emergency' ? 'bg-red-700 text-white' : 'bg-amber-100 text-amber-900'}`}>{urgency === 'emergency' ? <><Siren size={13} aria-hidden />Emergency</> : 'Urgent'}</span>);
/** Who to call, never what to repair. */
export const SafetyBanner = ({ safety, children }: { safety: Pick<Safety, 'hazard' | 'advice'>; children?: ReactNode }) => (safety.advice ? <div role="alert" className="flex gap-3 rounded-lg bg-red-700 p-4 text-sm text-white"><Siren size={20} aria-hidden className="mt-0.5 shrink-0" /><div><p className="font-bold">{safety.hazard}</p><p className="mt-1">{safety.advice}</p>{children}</div></div> : null);
export const slotLabel = (p: NonNullable<RequestDetails['preferred']>) => `${WEEKDAYS[weekdayOf(p.date)]}, ${dateLabel(p.date, { month: 'long', day: 'numeric' })} at ${timeLabel(p.time)}`;
export const timeLabel = (time: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'UTC', hour: 'numeric', minute: '2-digit' }).format(Date.parse(`2000-01-01T${time}:00Z`));

/** One page for a feature that can be tried. It says so itself when the plan, the switch or the place leaves it out. */
export function FeaturePage({ id, title, intro, demo, simulation = true, children }: { id: string; title: string; intro: string; demo: ReactNode; simulation?: boolean; children: ReactNode }) {
  const { info: { features, subscription } } = useBusiness();
  const f = features.find(x => x.id === id)!;
  return <><PageHeader title={<span className="flex flex-wrap items-center gap-3">{title}<DemoTag /></span>} intro={intro} />
    {simulation && f.entitled && f.enabled ? <p className="notice mb-5"><strong>This is a demonstration.</strong> {demo} No AI credits are used.</p> : null}
    {!simulation && <p className="notice mb-5"><strong>Not connected yet.</strong> No AI service is connected, and demonstrations run on staging only.</p>}
    {!f.entitled ? <div className="card"><EmptyState icon={TriangleAlert} title={`Not included in ${subscription.plan_name}`} action={<Link className="button-quiet" to="/app/settings?section=subscription">Compare plans</Link>}>{title} is available from the Essential plan.</EmptyState></div>
      : !f.enabled ? <div className="card mb-5"><p className="px-5 pt-5 text-sm">Turn this on to try it.</p><ul><FeatureRow f={f} plan={subscription.plan_name} /></ul></div> : null}
    {f.entitled ? children : null}</>;
}
export const useFeature = (id: string) => { const f = useBusiness().info.features.find(x => x.id === id)!; return { on: !!f.entitled && !!f.enabled, rate: f.credits_per_unit }; };

const SOURCE: Record<RequestSource, [string, LucideIcon]> = { phone: ['Simulated call', Phone], vision: ['Live Vision', Camera], email: ['Email', Mail], social: ['Social message', MessageCircle], marketplace: ['Marketplace', Store], referral: ['Referral', Share2], opportunity: ['Subcontract work', HardHat] };
/** What was understood, in the order an owner needs it. Anything still unknown says so. */
export function RequestFacts({ d, known = () => true }: { d: RequestDetails; known?: (part: 'problem' | 'safety' | 'contact' | 'place' | 'schedule' | 'request') => boolean }) {
  const row = (label: string, part: Parameters<typeof known>[0], value: ReactNode) => <div className="grid grid-cols-[6.5rem_1fr] gap-3 py-2"><dt className="text-slate-600">{label}</dt><dd className="min-w-0 font-medium break-words">{known(part) ? value || <span className="font-normal text-slate-600">Not given</span> : <span aria-hidden className="block h-4 w-24 rounded bg-slate-200" />}</dd></div>;
  return <dl className="divide-y divide-slate-100 text-sm">
    {row('Problem', 'problem', d.summary)}{row('Urgency', 'safety', <UrgencyTag urgency={d.urgency} />)}{row('Customer', 'contact', d.name)}{row('Contact', 'contact', [d.phone, d.email].filter(Boolean).join(', '))}
    {row('Address', 'place', d.address && <>{[d.address.line, d.address.city].filter(Boolean).join(', ')}{d.inArea === false && <span className="block font-normal text-amber-800">Outside your listed areas</span>}</>)}
    {row('Time', 'schedule', d.preferred ? <>{slotLabel(d.preferred)}<span className="block font-normal text-slate-600">Asked for, not confirmed</span></> : 'Not agreed')}
    {row('Service', 'request', d.service ?? (d.offered === false ? 'Not on your list' : null))}</dl>;
}

export function RequestActions({ r, onDone }: { r: RequestRow; onDone: () => void }) {
  const { owner, path } = useBusiness();
  const { busy, error, run } = useAction();
  const decide = (status: 'rejected' | 'needs_review') => void run(async () => { await api(path(`/requests/${r.id}/status`), { status }); toast(status === 'rejected' ? 'Request dismissed' : 'Request is back in the queue'); onDone(); });
  if (r.status === 'converted') return <p className="flex items-center gap-2 text-sm font-medium"><CircleCheck size={18} aria-hidden className="text-emerald-brand" />Now a job. {r.job_id && <Link className="link" to={`/app/jobs/${r.job_id}`}>Open job</Link>}</p>;
  if (!owner) return <p className="text-sm text-slate-600">{r.status === 'rejected' ? 'Dismissed.' : 'Waiting for the owner.'}</p>;
  // A Marketplace request is answered where the other side is waiting for it. Only an accepted one becomes a job.
  if (r.booking) return r.booking === 'accepted' ? <Link className="button" to={`/app/jobs/new?request=${encodeURIComponent(r.id)}`}>Review and create job</Link> : r.status === 'rejected' ? <p className="text-sm text-slate-600">Declined or withdrawn in the Marketplace.</p> : <Link className="button" to="/app/marketplace/requests">Answer in the Marketplace</Link>;
  return <div><div className="flex flex-wrap gap-2">{r.status === 'rejected' ? <button type="button" className="button-quiet" disabled={busy} onClick={() => decide('needs_review')}>Put back in the queue</button> : <><Link className="button" to={`/app/jobs/new?request=${encodeURIComponent(r.id)}`}>Review and create job</Link><button type="button" className="button-quiet" disabled={busy} onClick={() => decide('rejected')}>Dismiss</button><Link className="button-quiet" to={`/app/network/referrals?request=${encodeURIComponent(r.id)}`}>Refer to another business</Link></>}</div><FormError error={error} /></div>;
}

/** Every request that waits for the owner, whichever feature wrote it. `besides` leaves out written messages, for the Inbox that lists those itself, and shows nothing when there is nothing else. */
export function RequestQueue({ onChange, besides }: { onChange?: () => void; besides?: boolean }) {
  const { path, timezone } = useBusiness();
  const state = useApi<RequestRow[]>(path('/requests'));
  const [all, setAll] = useState(false);
  return <Loaded state={state} what="requests">{every => {
    const rows = besides ? every.filter(r => r.source !== 'email' && r.source !== 'social') : every;
    if (besides && !rows.length) return null;
    const waiting = rows.filter(r => r.status === 'needs_review');
    const shown = all ? rows : waiting;
    return <Panel title={`${besides ? 'Requests from everywhere else' : 'Waiting for you'}${waiting.length ? ` (${waiting.length})` : ''}`} flush action={rows.length > waiting.length && <button type="button" className="link" onClick={() => setAll(!all)}>{all ? 'Show waiting only' : 'Show decided too'}</button>}>
      {shown.length ? <ul className="divide-y divide-slate-200 border-t border-slate-200">{shown.map(r => { const [label, Icon] = SOURCE[r.source]; return <li key={r.id} className="p-5"><article aria-label={`Request from ${r.details.name}`}><div className="flex flex-wrap items-center gap-2"><Icon size={18} aria-hidden className="text-slate-600" /><h3 className="font-semibold">{r.details.name}</h3><SampleTag show={r.sample} /><span className="text-sm text-slate-600">{label}, {dayAndTime(r.created_at, timezone)}</span></div>
        {r.details.advice && r.status === 'needs_review' && <p className="mt-3 flex gap-2 rounded-md bg-red-50 p-3 text-sm text-red-900"><Siren size={18} aria-hidden className="shrink-0" /><span><strong>{r.details.hazard}.</strong> Call back first and make sure emergency services know.</span></p>}
        <div className="mt-2"><RequestFacts d={r.details} /></div>{r.match && <p className="mt-2 text-sm text-slate-600">Matches your customer <Link className="link" to={`/app/customers/${r.match.id}`}>{r.match.name}</Link></p>}<div className="mt-3"><RequestActions r={r} onDone={() => { state.reload(); onChange?.(); }} /></div></article></li>; })}</ul>
        : <EmptyState icon={CircleCheck} title="No requests are waiting">Requests from calls, messages, Live Vision, the Marketplace and the Network collect here. Nothing becomes a job until you say so.</EmptyState>}</Panel>;
  }}</Loaded>;
}
