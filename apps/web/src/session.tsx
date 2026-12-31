import { createContext, use, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import type { SessionInfo } from '@tradegrid/shared';

export type ApiError = Error & { status?: number; field?: string };
export async function api<T>(path: string, body?: unknown, method = body === undefined ? 'GET' : 'POST'): Promise<T> {
  const res = await fetch(`/api/v1${path}`, body === undefined ? { method } : { method, headers: { 'Content-Type': body instanceof Blob ? body.type : 'application/json' }, body: body instanceof Blob ? body : JSON.stringify(body) })
    .catch(() => { throw new Error('Could not reach TradeGrid. Check your connection, then try again.'); });
  const data = await res.json().catch(() => null) as { error?: string; field?: string } | null;
  if (!res.ok) throw Object.assign(new Error(data?.error ?? (res.status === 401 ? 'The site password is needed again. Reload this page to enter it.' : 'TradeGrid is unavailable. Wait a moment, then try again.')), { status: res.status, field: data?.field });
  return data as T;
}

/** An invitation opened before logging in waits here, in this tab only, until the person is back. */
const INVITE = 'tradegrid-invite';
export const pendingInvite = {
  get: () => { try { return sessionStorage.getItem(INVITE); } catch { return null; } },
  set: (token: string) => { try { sessionStorage.setItem(INVITE, token); } catch { /* the link can be opened again after logging in */ } },
  clear: () => { try { sessionStorage.removeItem(INVITE); } catch { /* nothing was kept */ } },
};
/** Where a person without a business belongs: on their invitation if they came with one, else setting up their own. */
export const firstStop = () => (pendingInvite.get() ? '/invite' : '/onboarding');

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

/** Loads a path and reloads it on request. Old data stays while the next answer is on its way. */
export function useApi<T>(path: string) {
  const { refresh } = useSession();
  const [state, setState] = useState<{ data?: T; error?: ApiError; loaded?: string }>({});
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    let active = true;
    api<T>(path).then(data => { if (active) setState({ data, loaded: path }); }, (error: ApiError) => {
      if (!active) return;
      // 401 means the session ended: refreshing it sends the person to login instead of leaving a dead page.
      if (error.status === 401) void refresh();
      setState({ error, loaded: path });
    });
    return () => { active = false; };
  }, [path, turn, refresh]);
  return { ...state, loading: state.loaded !== path, reload: useCallback(() => setTurn(n => n + 1), []) };
}
/** The value once typing has paused, so a search does not ask the server about every letter. */
export function useSettled(value: string) {
  const [settled, setSettled] = useState(value);
  useEffect(() => { const timer = setTimeout(() => setSettled(value), 300); return () => clearTimeout(timer); }, [value]);
  return settled;
}
/** Runs one save at a time and keeps its error next to the form. */
export function useAction() {
  const { refresh } = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const running = useRef(false); // state is too late to stop the second half of a double click
  async function run(work: () => Promise<unknown>) {
    if (running.current) return;
    running.current = true;
    setBusy(true); setError(null);
    try { await work(); }
    catch (e) { if ((e as ApiError).status === 401) await refresh(); setError(e as ApiError); }
    finally { running.current = false; setBusy(false); }
  }
  return { busy, error, run };
}

export function SignOutButton({ className, keepInvite }: { className: string; keepInvite?: boolean }) {
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle');
  async function signOut() {
    setState('busy');
    try {
      const { redirectTo } = await api<{ redirectTo: string }>('/auth/logout', {});
      const invite = keepInvite && pendingInvite.get();
      sessionStorage.clear();
      if (invite) pendingInvite.set(invite);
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
  return session.workspaces.length ? <Outlet /> : <Navigate to={firstStop()} replace />;
}
