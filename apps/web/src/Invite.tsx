import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { InvitePreview } from '@tradegrid/shared';
import SetupLayout from './SetupLayout';
import { rememberBusiness } from './business';
import { api, pendingInvite, SignOutButton, useAction, useSession, type ApiError } from './session';
import { FormError, TextField } from './ui';

/** Opened from an invitation link. The token waits in this tab while the person logs in, and the server decides whether it is good. */
export default function Invite() {
  const { session, error: sessionError, refresh } = useSession();
  const navigate = useNavigate();
  const [token] = useState(() => { const fresh = window.location.hash.slice(1); if (fresh) pendingInvite.set(fresh); return fresh || pendingInvite.get(); });
  const [invite, setInvite] = useState<InvitePreview | null>(null);
  const [problem, setProblem] = useState<ApiError | null>(null);
  const [name, setName] = useState('');
  const { busy, error, run } = useAction();
  const user = session?.user?.id;
  useEffect(() => {
    // Out of the address bar and the browser history.
    if (window.location.hash) window.history.replaceState(window.history.state, '', '/invite');
    if (!user || !token) return;
    let active = true;
    api<InvitePreview>('/invitations/lookup', { token }).then(i => { if (active) { setInvite(i); setName(i.name); } }, (e: ApiError) => {
      if (!active) return;
      setProblem(e);
      // A used, cancelled or unknown link must not keep sending this person back here.
      if ([404, 409, 410].includes(e.status ?? 0)) pendingInvite.clear();
    });
    return () => { active = false; };
  }, [user, token]);
  const accept = (e: FormEvent) => { e.preventDefault(); void run(async () => {
    const { workspaceId } = await api<{ workspaceId: string }>('/invitations/accept', { token, name });
    pendingInvite.clear();
    rememberBusiness(workspaceId);
    await refresh();
    navigate('/app', { replace: true });
  }); };
  const home = session?.workspaces.length ? <Link className="btn-secondary mt-6" to="/app">Go to your dashboard</Link> : null;
  return <SetupLayout><div className="max-w-md">
    {!token ? <><h1 className="text-3xl font-bold">This link is incomplete</h1><p className="mt-3 text-slate-600">Open the whole invitation link again, or ask for a new one.</p>{home}</>
      : !session ? (sessionError ? <><p role="alert" className="notice-error">{sessionError}</p><button className="btn mt-6" onClick={() => void refresh()}>Try again</button></> : <p role="status">Loading…</p>)
      : !session.user ? <><h1 className="text-3xl font-bold">You’re invited to join a team</h1><p className="mt-3 text-slate-600">Log in with the email address your invitation was made for. You’ll come back here to accept it.</p><Link className="btn mt-6" to="/login">Log in to continue</Link></>
      : problem ? <><h1 className="text-3xl font-bold">This invitation can’t be used</h1><p role="alert" className="notice-error mt-5">{problem.message}</p>
          {problem.field === 'email' && <p className="mt-4 text-sm">You are logged in as <strong className="break-words">{session.user.email}</strong>. <SignOutButton className="link" keepInvite /></p>}{home}</>
      : !invite ? <p role="status">Checking your invitation…</p>
      : <form noValidate onSubmit={accept}><h1 className="text-3xl font-bold">Join {invite.business}</h1><p className="mt-3 text-slate-600">{invite.role === 'manager' ? 'You are invited as a manager. You will run jobs, customers and the schedule.' : 'You are invited as an employee. You will see the jobs you are assigned to.'}</p>
          <div className="mt-6"><TextField label="Your name" hint="Your team sees this on jobs, notes and photos." maxLength={80} value={name} error={error?.field === 'name' && error.message} onChange={e => setName(e.target.value)} /></div>
          <div className="mt-4"><FormError error={error} /></div><button className="btn mt-4" disabled={busy}>{busy ? 'Joining…' : 'Join the team'}</button></form>}
  </div></SetupLayout>;
}
