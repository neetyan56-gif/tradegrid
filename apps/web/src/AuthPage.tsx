import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import type { DemoAccount, SignInErrorCode } from '@tradegrid/shared';
import SetupLayout from './SetupLayout';
import { api, firstStop, pendingInvite, useSession } from './session';

const SETUP = 'Sign-in is set up incorrectly on our side. Changing your password will not help. Please tell the TradeGrid team.';
const AGAIN = 'Sign-in could not be completed. Please try again.';
const ERRORS: Record<SignInErrorCode, string> = {
  unconfigured: 'Sign-in is not set up yet.',
  issuer_invalid: SETUP,
  client_invalid: SETUP,
  provider_unavailable: 'The sign-in service did not respond. Wait a moment, then try again.',
  rate_limited: 'Too many sign-in attempts. Wait a minute, then try again.',
  refused: 'The sign-in service did not allow this login.',
  state_missing: 'That sign-in expired or was already used. Start again from this page. If it keeps happening, allow cookies for this site.',
  state_mismatch: 'That sign-in did not match this browser. Start again from this page.',
  code_missing: AGAIN,
  token_exchange: AGAIN,
  token_invalid: AGAIN,
  failed: AGAIN,
  unverified: 'Your email address is not verified yet. Verify it with the sign-in service, then try again.',
  disabled: 'This account is disabled.',
  email_in_use: 'That email already belongs to a TradeGrid account with a different sign-in. Use the one you signed up with.',
  storage: 'Your login was accepted, but TradeGrid could not load your account. Please try again.',
  session: 'Your login was accepted, but TradeGrid could not start your session. Please try again.',
  no_session: 'You signed in, but your browser did not keep the session. Allow cookies for this site, then try again.',
  signed_out: 'You are not logged in. Log in to continue.',
};
const STAGING = import.meta.env.MODE === 'staging';

/** A link, not a fetch: the browser itself must travel to the provider and back. */
function ProviderButton({ register, retry }: { register: boolean; retry: boolean }) {
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    if (!leaving) return;
    const reset = () => setLeaving(false);
    const timer = setTimeout(reset, 10_000); // the page never left, so let them try again
    window.addEventListener('pageshow', reset); // came back with the Back button
    return () => { clearTimeout(timer); window.removeEventListener('pageshow', reset); };
  }, [leaving]);
  const query = new URLSearchParams({ ...(register && { signup: '1' }), ...(retry && { retry: '1' }) }).toString();
  return <><a className="btn mt-6 aria-disabled:cursor-progress aria-disabled:opacity-60" aria-disabled={leaving} href={`/api/v1/auth/login${query && `?${query}`}`} onClick={e => { if (leaving) e.preventDefault(); else setLeaving(true); }}>
    {leaving ? 'Opening secure login…' : retry ? 'Try logging in again' : register ? 'Continue to sign up' : 'Continue to log in'}</a>
    <p role="status" className="sr-only">{leaving ? 'Opening secure login' : ''}</p></>;
}

export default function AuthPage({ register = false }: { register?: boolean }) {
  const { session, error: sessionError, refresh } = useSession();
  const [params] = useSearchParams();
  const [name, setName] = useState('');
  const [accounts, setAccounts] = useState<DemoAccount[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const demo = session?.mode === 'demo';
  useEffect(() => { if (demo && !register) api<DemoAccount[]>('/auth/demo/accounts').then(setAccounts, e => setError((e as Error).message)); }, [demo, register]);

  if (session?.user) return <Navigate to={session.workspaces.length && !pendingInvite.get() ? '/app' : firstStop()} replace />;

  async function demoSignIn(path: string, body: unknown) {
    setBusy(true); setError('');
    try { await api(path, body); await refresh(); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  const code = params.get('error');
  // Wait for the session first: a finished sign-in passes through here on its way to the dashboard.
  const failure = session && code ? (Object.hasOwn(ERRORS, code) ? code as SignInErrorCode : 'failed') : null;
  const message = error || sessionError || (failure && ERRORS[failure]);
  const ref = /^[0-9a-f]{8}$/.exec(params.get('ref') ?? '')?.[0];

  return <SetupLayout step={register ? 1 : undefined}><div className="max-w-md">
    <h1 className="text-3xl font-bold">{register ? 'Create your account' : 'Log in'}</h1>
    <p className="mt-2 text-slate-600">{register ? 'Then we’ll set TradeGrid up for your trade. It takes a few minutes.' : 'Welcome back to TradeGrid.'}</p>
    {message && <div role="alert" className="notice-error mt-5"><p>{message}</p>{failure && ref && <p className="mt-2 text-xs">Support code: {failure} · {ref}</p>}</div>}
    {!session && sessionError && <button className="btn mt-6" onClick={() => void refresh()}>Try again</button>}
    {!session && !sessionError && <p role="status" className="mt-6">Loading…</p>}

    {session?.mode === 'oidc' && <>
      {STAGING && <p className="notice mt-6">{register ? 'New sign-ups are switched off on staging. Log in with a test account instead.' : <>This is your <strong>TradeGrid account</strong> login. It is separate from the staging password you entered to open this site.</>}</p>}
      <ProviderButton register={register} retry={!!failure && failure !== 'signed_out'} />
      <p className="mt-3 text-sm text-slate-600">You’ll enter your email and password on our secure login page, then come straight back.</p>
    </>}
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
