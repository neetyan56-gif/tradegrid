import { createContext, use, useCallback, useEffect, useState, type ReactNode } from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import type { SessionInfo } from '@tradegrid/shared';

export async function api<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api/v1${path}`, body === undefined ? undefined : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    .catch(() => { throw new Error('Could not reach TradeGrid. Check your connection, then try again.'); });
  const data = await res.json().catch(() => null) as { error?: string } | null;
  if (!res.ok) throw Object.assign(new Error(data?.error ?? (res.status === 401 ? 'The site password is needed again. Reload this page to enter it.' : 'TradeGrid is unavailable. Wait a moment, then try again.')), { status: res.status });
  return data as T;
}

type SessionState = { session: SessionInfo | null; error: string; refresh: () => Promise<void> };
const SessionContext = createContext<SessionState | null>(null);
export const useSession = () => use(SessionContext)!;

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [error, setError] = useState('');
  const refresh = useCallback(async () => {
    try { setSession(await api<SessionInfo>('/auth/session')); setError(''); }
    catch (e) { setError((e as Error).message); }
  }, []);
  useEffect(() => {
    void refresh();
    // The Back button can restore a frozen page whose session has since changed.
    const restored = (e: PageTransitionEvent) => { if (e.persisted) void refresh(); };
    window.addEventListener('pageshow', restored);
    return () => window.removeEventListener('pageshow', restored);
  }, [refresh]);
  return <SessionContext value={{ session, error, refresh }}>{children}</SessionContext>;
}

export function SignOutButton({ className }: { className: string }) {
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle');
  async function signOut() {
    setState('busy');
    try {
      const { redirectTo } = await api<{ redirectTo: string }>('/auth/logout', {});
      sessionStorage.clear();
      window.location.assign(redirectTo);
    } catch { setState('failed'); }
  }
  return <><button type="button" className={className} disabled={state === 'busy'} onClick={() => void signOut()}>{state === 'busy' ? 'Logging out…' : 'Log out'}</button>
    {state === 'failed' && <span role="alert" className="mt-1 block">You are still logged in. Try again.</span>}</>;
}

function Waiting() {
  const { error, refresh } = useSession();
  return <div className="grid min-h-[50vh] place-items-center p-6 text-center">{error
    ? <div role="alert"><p>{error}</p><button className="btn mt-4" onClick={() => void refresh()}>Try again</button></div>
    : <p role="status" className="text-slate-600">Loading your workspace…</p>}</div>;
}
/** Navigation only. The API enforces access on every request. */
export function RequireUser() {
  const { session } = useSession();
  if (!session) return <Waiting />;
  return session.user ? <Outlet /> : <Navigate to="/login?error=signed_out" replace />;
}
export function RequireWorkspace() {
  const { session } = useSession();
  if (!session) return <Waiting />;
  if (!session.user) return <Navigate to="/login?error=signed_out" replace />;
  return session.workspaces.length ? <Outlet /> : <Navigate to="/onboarding" replace />;
}
