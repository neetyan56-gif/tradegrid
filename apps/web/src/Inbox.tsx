import { useState } from 'react';
import { Copy, Inbox as InboxIcon, Mail, MessageCircle, RefreshCw } from 'lucide-react';
import type { InboxInfo, InboxMessage, MessageKind } from '@tradegrid/shared';
import { useBusiness } from './business';
import { dayAndTime } from './format';
import { FeaturePage, RequestActions, RequestFacts, RequestQueue, SafetyBanner, UrgencyTag, useFeature } from './Requests';
import { api, useAction, useApi } from './session';
import { EmptyState, FormError, Loaded, Panel, SampleTag, Segments, TextArea, toast } from './ui';

const CHANNEL = { email: 'Email', facebook: 'Facebook message', instagram: 'Instagram message' };
const KIND: Record<MessageKind, string> = { request: 'New request', question: 'Question', no_action: 'No action needed', spam: 'Spam' };
type Folder = 'open' | 'spam' | 'done';
const folderOf = (m: InboxMessage): Folder => (m.status === 'spam' ? 'spam' : m.status === 'dismissed' || m.status === 'converted' || m.request?.status === 'rejected' ? 'done' : 'open');

export default function Inbox() {
  const { path, owner } = useBusiness();
  const state = useApi<InboxInfo>(path('/inbox'));
  const { on } = useFeature('inbox');
  const [folder, setFolder] = useState<Folder>('open');
  const [openId, setOpenId] = useState<string | null>(null);
  const { busy, error, run } = useAction();
  const sync = () => void run(async () => { const { added } = await api<{ added: number }>(path('/inbox/sync'), {}); toast(added ? `${added} messages sorted` : 'No new messages'); state.reload(); });
  return <><FeaturePage id="inbox" title="Inbox" intro="Customer messages in one place, sorted into requests you can act on." simulation={state.data?.simulation} demo="The messages are fictional and no account is connected. TradeGrid can only read messages, so it never sends one.">
    <Loaded state={state} what="messages">{({ messages, simulation }) => {
      const button = on && simulation && owner && <button type="button" className={messages.length ? 'button-quiet' : 'button'} disabled={busy} onClick={sync}><RefreshCw size={16} aria-hidden />{busy ? 'Sorting…' : messages.length ? 'Check for new messages' : 'Load example messages'}</button>;
      if (!messages.length) return <><FormError error={error} /><div className="card"><EmptyState icon={InboxIcon} title="No messages" action={button}>{on ? 'Example messages show how requests, questions and spam are told apart.' : 'Turn on AI Inbox to try it.'}</EmptyState></div></>;
      const count = (f: Folder) => messages.filter(m => folderOf(m) === f).length;
      const rank = { emergency: 0, urgent: 1, normal: 2 };
      const shown = messages.filter(m => folderOf(m) === folder).sort((a, b) => rank[a.safety.urgency] - rank[b.safety.urgency]);
      const open = shown.find(m => m.id === openId) ?? null;
      return <><div className="mb-4 flex flex-wrap items-center justify-between gap-3"><Segments label="Folder" value={folder} options={[['open', `To do (${count('open')})`], ['spam', `Spam (${count('spam')})`], ['done', `Done (${count('done')})`]] as const} onChange={f => { setFolder(f); setOpenId(null); }} />{button}</div><FormError error={error} />
        <div className="grid items-start gap-5 lg:grid-cols-[20rem_1fr]">
          <div className={`card overflow-hidden ${open ? 'max-lg:hidden' : ''}`}>{shown.length ? <ul aria-label="Messages" className="divide-y divide-slate-200">{shown.map(m => <li key={m.id}><button type="button" aria-current={m.id === open?.id || undefined} className="block w-full cursor-pointer border-l-4 border-transparent px-4 py-3 text-left text-sm hover:bg-slate-50 aria-[current]:border-emerald-brand aria-[current]:bg-emerald-brand/10" onClick={() => setOpenId(m.id)}><span className="flex items-center justify-between gap-2"><span className="truncate font-semibold">{m.sender}</span>{m.safety.urgency !== 'normal' && <UrgencyTag urgency={m.safety.urgency} />}</span><span className="mt-0.5 block truncate">{m.subject ?? m.summary}</span><span className="mt-0.5 block text-slate-600">{KIND[m.kind]}</span></button></li>)}</ul> : <EmptyState icon={InboxIcon} title="Nothing here" />}</div>
          {open ? <Message key={open.id} m={open} onBack={() => setOpenId(null)} reload={state.reload} /> : <div className="card max-lg:hidden"><EmptyState icon={Mail} title="Choose a message">Its request, urgency and a suggested reply open here.</EmptyState></div>}</div></>;
    }}</Loaded>
  </FeaturePage><div className="mt-6"><RequestQueue besides /></div></>;
}

function Message({ m, onBack, reload }: { m: InboxMessage; onBack: () => void; reload: () => void }) {
  const { path, timezone, owner } = useBusiness();
  const { busy, error, run } = useAction();
  const [reply, setReply] = useState(m.reply);
  const url = path(`/inbox/${m.id}`);
  const status = (s: 'new' | 'dismissed' | 'spam', done: string) => <button type="button" className="button-quiet" disabled={busy} onClick={() => void run(async () => { await api(`${url}/status`, { status: s }); toast(done); reload(); })}>{{ new: m.status === 'spam' ? 'Not spam' : 'Move back to To do', dismissed: 'Dismiss message', spam: 'Mark as spam' }[s]}</button>;
  const approve = () => void run(async () => { await api(`${url}/reply`, { reply }, 'PUT'); toast('Reply approved. Copy it to send it yourself.'); reload(); });
  const copy = () => void run(async () => { await navigator.clipboard.writeText(reply); toast('Reply copied'); });
  const Icon = m.channel === 'email' ? Mail : MessageCircle;
  const approved = m.reply_approved_at && reply === m.reply;
  return <div className="min-w-0 space-y-5"><button type="button" className="button-quiet lg:hidden" onClick={onBack}>Back to messages</button>
    <SafetyBanner safety={m.safety}><p className="mt-2 font-semibold">Call this person first. Do not rely on a written reply.</p></SafetyBanner>
    <Panel title={m.subject ?? `Message from ${m.sender}`} action={<SampleTag show={m.sample} />}><p className="flex items-center gap-2 text-sm text-slate-600"><Icon size={16} aria-hidden /><span className="min-w-0 break-words">{m.sender}, {m.contact}</span></p><p className="text-sm text-slate-600">{CHANNEL[m.channel]}, {dayAndTime(m.received_at, timezone)}</p><p className="mt-4 max-w-prose whitespace-pre-line">{m.body}</p>
      {owner && m.status !== 'converted' && <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4">{m.status === 'new' ? <>{!m.request && status('dismissed', 'Message dismissed')}{status('spam', 'Moved to Spam')}</> : status('new', 'Moved to To do')}</div>}<FormError error={error} /></Panel>
    <div className="grid items-start gap-5 2xl:grid-cols-2">
      {m.status !== 'spam' && (m.request ? <Panel title="Request found"><RequestFacts d={m.request.details} /><div className="mt-4"><RequestActions r={m.request} onDone={reload} /></div></Panel>
        : <Panel title={KIND[m.kind]}><p className="text-sm text-slate-600">No request was found in this message.</p>{owner && <button type="button" className="button-quiet mt-3" disabled={busy} onClick={() => void run(async () => { await api(`${url}/request`, {}); toast('Request made'); reload(); })}>Make a request from it</button>}</Panel>)}
      {m.status !== 'spam' && <Panel title="Suggested reply"><TextArea label="Reply" rows={6} maxLength={2000} readOnly={!owner} value={reply} onChange={e => setReply(e.target.value)} /><p className="mt-2 text-sm text-slate-600">{approved ? 'You approved this wording. TradeGrid does not send it. Copy it into your own email or app.' : 'Read and change it first. Nothing is sent from here.'}</p>{owner && <div className="mt-3 flex flex-wrap gap-2">{approved ? <button type="button" className="button" disabled={busy} onClick={copy}><Copy size={16} aria-hidden />Copy reply</button> : <button type="button" className="button" disabled={busy || !reply.trim()} onClick={approve}>Approve reply</button>}</div>}</Panel>}
    </div></div>;
}
