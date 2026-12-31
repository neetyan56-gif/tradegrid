import { createContext, use, useCallback, useState } from 'react';
import { Outlet } from 'react-router-dom';
import { canManage, localDate, type Dashboard, type Role } from '@tradegrid/shared';
import { money } from './format';
import { useApi, useSession } from './session';
import { Loaded } from './ui';

type Business = { id: string; role: Role; owner: boolean; manager: boolean; info: Dashboard; timezone: string; currency: string; today: string; reload: () => void; path: (p: string) => string; choose: (id: string) => void };
const BusinessContext = createContext<Business | null>(null);
export const useBusiness = () => use(BusinessContext)!;
const KEY = 'tradegrid-business';
const read = () => { try { return localStorage.getItem(KEY); } catch { return null; } };

export const rememberBusiness = (id: string) => { try { localStorage.setItem(KEY, id); } catch { /* it just won't be remembered */ } };

/** The business being worked in. The API checks membership on every request, whatever is chosen here. */
export function BusinessProvider() {
  const { session } = useSession();
  const [chosen, setChosen] = useState(read);
  const { id, role } = session!.workspaces.find(w => w.id === chosen) ?? session!.workspaces[0]!;
  const state = useApi<Dashboard>(`/workspaces/${id}/dashboard`);
  const choose = useCallback((next: string) => { rememberBusiness(next); setChosen(next); }, []);
  if (!state.data || state.data.workspace.id !== id) return <main className="mx-auto max-w-5xl p-6"><Loaded state={{ ...state, data: undefined }} what="your dashboard">{() => null}</Loaded></main>;
  const { timezone, currency } = state.data.workspace;
  return <BusinessContext value={{ id, role, owner: role === 'owner', manager: canManage(role), info: state.data, timezone, currency, today: localDate(Date.now(), timezone), reload: state.reload, path: p => `/workspaces/${id}${p}`, choose }}><Outlet key={id} /></BusinessContext>;
}

/**
 * Shows amounts that keep the currency they were entered in. CAD and USD are both "$", so the code is added as soon as one differs
 * from the business's own. Different currencies are never added up: `total` gives one sum for each.
 */
export function useMoney(items: { amount_cents?: number; currency?: string }[]) {
  const { currency } = useBusiness();
  const mixed = items.some(i => i.currency && i.currency !== currency);
  const show = (cents: number, code = currency) => (mixed ? `${money(cents, code)}\u00a0${code}` : money(cents, code));
  const sums = new Map<string, number>();
  for (const i of items) if (i.amount_cents) sums.set(i.currency ?? currency, (sums.get(i.currency ?? currency) ?? 0) + i.amount_cents);
  return { show, total: [...sums].map(([code, cents]) => show(cents, code)).join(' + ') || money(0, currency) };
}
