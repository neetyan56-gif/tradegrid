import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import type { DemoAccount } from '@tradegrid/shared';
import SetupLayout from './SetupLayout';
import { api, useSession } from './session';

const ERRORS: Record<string, string> = {
  failed: 'Sign-in did not complete. Please try again.',
  unavailable: 'The sign-in service did not respond. Wait a moment, then try again.',
  misconfigured: 'Sign-in is set up incorrectly on our side. Changing your password will not help. Please tell the TradeGrid team.',
  expired: 'That sign-in expired or was started in another tab. Start again from this page.',
  refused: 'The sign-in provider did not allow this login.',
  no_session: 'You signed in, but your browser did not keep the session. Allow cookies for this site, then try again.',
  signed_out: 'You are not signed in. Log in to continue.',
  unverified: 'Verify your email address with the sign-in provider, then try again.',
  disabled: 'This account is disabled.',
  email_in_use: 'That email already belongs to a TradeGrid account. Sign in the way you did originally.',
  rate_limited: 'Too many sign-in attempts. Wait a minute, then try again.',
  unconfigured: 'Sign-in is not set up yet.',
};

export default function AuthPage({ register = false }: { register?: boolean }) {
  const { session, error: sessionError, refresh } = useSession();
  const [params] = useSearchParams();
  const [name, setName] = useState('');
  const [accounts, setAccounts] = useState<DemoAccount[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const demo = session?.mode === 'demo';
  useEffect(() => { if (demo && !register) api<DemoAccount[]>('/auth/demo/accounts').then(setAccounts, e => setError((e as Error).message)); }, [demo, register]);

  if (session?.user) return <Navigate to={session.workspaces.length ? '/app' : '/onboarding'} replace />;

  async function demoSignIn(path: string, body: unknown) {
    setBusy(true); setError('');
    try { await api(path, body); await refresh(); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  const code = params.get('error');
  // Wait for the session first: a finished sign-in passes through here on its way to the dashboard.
  const message = error || sessionError || (session && code && (Object.hasOwn(ERRORS, code) ? ERRORS[code] : ERRORS.failed));

  return <SetupLayout step={register ? 1 : undefined}><div className="max-w-md">
    <h1 className="text-3xl font-bold">{register ? 'Create your account' : 'Log in'}</h1>
    <p className="mt-2 text-slate-600">{register ? 'Then we’ll set TradeGrid up for your trade. It takes a few minutes.' : 'Welcome back to TradeGrid.'}</p>
    {message && <p role="alert" className="notice-error mt-5">{message}</p>}
    {!session && !sessionError && <p role="status" className="mt-6">Loading…</p>}

    {session?.mode === 'oidc' && <a className="btn mt-6" href={`/api/v1/auth/login${register ? '?signup=1' : ''}`}>{register ? 'Continue to sign up' : 'Continue to log in'}</a>}
    {session?.mode === 'unconfigured' && <p className="notice mt-6">Account sign-in is not available yet.</p>}

    {demo && <>
      <p className="notice mt-6"><strong>Local demo.</strong> No password or email is needed, and nothing leaves this computer. Use made-up names only.</p>
      {register
        ? <form className="mt-6" onSubmit={(e: FormEvent) => { e.preventDefault(); void demoSignIn('/auth/demo/register', { displayName: name }); }}>
            <label htmlFor="name" className="label">Demo name</label>
            <input id="name" className="field" required maxLength={80} autoComplete="off" placeholder="Sam Sample" value={name} onChange={e => setName(e.target.value)} />
            <button className="btn mt-5" disabled={busy}>Create demo account</button>
          </form>
        : <section className="mt-6"><h2 className="label">Choose a demo account</h2>
            {accounts.length === 0 ? <p className="mt-2 text-sm text-slate-600">No demo accounts yet. Create one to begin.</p>
              : <ul className="mt-2 space-y-2">{accounts.map(a => <li key={a.id}><button className="card w-full p-3 text-left font-medium hover:border-emerald-brand" disabled={busy} onClick={() => void demoSignIn('/auth/demo/login', { userId: a.id })}>{a.display_name}</button></li>)}</ul>}
          </section>}
    </>}
    <p className="mt-8 text-sm">{register ? <>Already have an account? <Link className="link" to="/login">Log in</Link></> : <>New to TradeGrid? <Link className="link" to="/register">Create an account</Link></>}</p>
  </div></SetupLayout>;
}
