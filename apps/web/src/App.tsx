import { NavLink, Outlet, Route, Routes, Link } from 'react-router-dom';
import { LayoutDashboard, BriefcaseBusiness, Store, Network, Grid2X2 } from 'lucide-react';
import AuthPage from './AuthPage';
import Dashboard from './Dashboard';
import Onboarding from './Onboarding';
import { RequireUser, RequireWorkspace, signOut, useSession } from './session';
import { priceLabel, useCatalog } from './useCatalog';
const navigation = [
  { to: '/app', label: 'Overview', icon: LayoutDashboard },
  { to: '/app/jobs', label: 'Manage', icon: BriefcaseBusiness },
  { to: '/marketplace', label: 'Marketplace', icon: Store },
  { to: '/network', label: 'Network', icon: Network },
];
function Home() {
  const { catalog, error } = useCatalog();
  const { session } = useSession();
  return <><h1 className="text-3xl font-bold">Welcome to TradeGrid</h1><p className="mt-2 text-slate-600">Manage your business. Connect with professionals. Grow your reach.</p>
    <div className="mt-6 flex flex-wrap gap-3">{session?.user ? <Link className="btn" to="/app">Go to your dashboard</Link> : <><Link className="btn" to="/register">Create an account</Link><Link className="btn-secondary" to="/login">Log in</Link></>}</div>
    {error && <p role="alert" className="notice-error mt-6">{error}</p>}
    {catalog && <><p className="mt-8 text-slate-600">Built for {catalog.trades.map(t => t.name).join(', ')}.</p><h2 className="mt-8 text-xl font-semibold">Plans (USD per month)</h2><div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{catalog.plans.map(p => <article key={p.id} className="card p-4"><h3 className="font-semibold">{p.name}</h3><p className="mt-2 text-2xl font-bold">{priceLabel(p.monthly_price_cents)}</p><p className="text-sm text-slate-600">{p.seat_limit === null ? 'Custom number of users' : `Up to ${p.seat_limit} users`}</p></article>)}</div></>}
  </>;
}
function Placeholder({ name, text = 'This module is planned for a later mission.' }: { name: string; text?: string }) { return <><h1 className="text-3xl font-bold">{name}</h1><p className="mt-3 text-slate-600">{text}</p></>; }
function Shell() {
  const { session } = useSession();
  return <div className="min-h-screen md:flex"><aside className="bg-midnight p-5 text-white md:min-h-screen md:w-60 md:shrink-0"><Link to="/" className="flex items-center gap-2 text-xl font-bold"><Grid2X2 className="text-emerald-brand" />TradeGrid</Link><p className="mt-1 text-xs text-slate-300">Manage. Connect. Grow.</p>
    <nav aria-label="Main navigation" className="mt-8 flex flex-wrap gap-2 md:flex-col">{navigation.map(({ to, label, icon: Icon }) => <NavLink key={to} to={to} end={to === '/app'} className={({ isActive }) => `flex items-center gap-3 rounded-lg px-3 py-2 text-sm ${isActive ? 'bg-white/10 font-semibold text-white shadow-[inset_4px_0_0_var(--color-emerald-brand)]' : 'text-slate-200 hover:bg-white/10'}`}><Icon size={18} />{label}</NavLink>)}</nav>
    {session?.user && <div className="mt-8 text-sm"><p className="break-words text-slate-300">{session.user.displayName}</p><button className="mt-1 underline" onClick={() => void signOut()}>Log out</button></div>}
    <p className="mt-8 text-xs text-slate-300">v0.1.0 · Local prototype</p></aside>
    <main className="min-w-0 flex-1 p-5 md:p-9"><Outlet /></main></div>;
}
export default function App() {
  return <Routes>
    <Route path="/login" element={<AuthPage />} />
    <Route path="/register" element={<AuthPage register />} />
    <Route element={<RequireUser />}><Route path="/onboarding" element={<Onboarding />} /></Route>
    <Route element={<Shell />}>
      <Route path="/" element={<Home />} />
      <Route element={<RequireWorkspace />}><Route path="/app" element={<Dashboard />} /><Route path="/app/jobs" element={<Placeholder name="Manage jobs" />} /></Route>
      <Route path="/marketplace" element={<Placeholder name="Marketplace" />} />
      <Route path="/network" element={<Placeholder name="Professional network" />} />
      <Route path="*" element={<Placeholder name="Page not found" text="Check the address, or use the menu." />} />
    </Route>
  </Routes>;
}
