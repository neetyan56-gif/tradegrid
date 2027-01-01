import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Building2, Camera, Check, ChevronDown, ChevronsUpDown, ClipboardCheck, FileText, Grid2X2, HardHat, LogOut, Menu as MenuIcon, PanelLeftClose, PanelLeftOpen, Plus, Receipt, Search, Settings, ShieldCheck, UserRound, UsersRound, BriefcaseBusiness, CalendarDays, LayoutDashboard } from 'lucide-react';
import { jobNumber, type Notice, type SearchResults } from '@tradegrid/shared';
import { useBusiness } from './business';
import { dayAndTime, initials } from './format';
import { navFor, NAVIGATION, NotificationIcon, type NavItem } from './navigation';
import { api, SignOutButton, useApi, useSession } from './session';
import { TRADE_ICONS } from './trades';
import { Avatar, Dialog, Menu, menuItem, StatusTag, Toaster, Tooltip } from './ui';

type Preferences = { narrow: boolean; closed: string[] };
const KEY = 'tradegrid-sidebar';
const stored = () => { try { return JSON.parse(localStorage.getItem(KEY)!) as Partial<Preferences> | null; } catch { return null; } };
function usePreferences() {
  // Until someone chooses, a tablet starts with the narrow sidebar, so tables and forms keep their room.
  const [value, setValue] = useState<Preferences>(() => { const p = stored(); return { narrow: typeof p?.narrow === 'boolean' ? p.narrow : window.innerWidth < 1024, closed: Array.isArray(p?.closed) ? p.closed : [] }; });
  const save = (change: Partial<Preferences>) => { setValue(v => ({ ...v, ...change })); try { localStorage.setItem(KEY, JSON.stringify({ ...stored(), ...change })); } catch { /* it just won't be remembered */ } };
  return [value, save] as const;
}

function SidebarLink({ item, narrow }: { item: NavItem; narrow: boolean }) {
  const { icon: Icon, label } = item;
  const link = <NavLink to={item.to} end={item.to === '/app'} aria-label={narrow ? label : undefined} className={({ isActive }) => `flex min-h-9 items-center gap-2.5 rounded-md px-3 text-sm ${narrow ? 'justify-center' : ''} ${isActive ? 'bg-white/10 font-semibold text-white shadow-[inset_3px_0_0_var(--color-emerald-brand)]' : 'text-slate-300 hover:bg-white/10 hover:text-white'}`}>
    <Icon size={18} aria-hidden className="shrink-0" />{!narrow && <><span className="min-w-0 flex-1">{label}</span>{item.tag && <span className="rounded border border-white/25 px-1 text-[0.6875rem] text-slate-300">{item.tag}</span>}</>}</NavLink>;
  return <li>{narrow ? <Tooltip text={label}>{link}</Tooltip> : link}</li>;
}
function Sidebar({ narrow = false }: { narrow?: boolean }) {
  const { role, info, manager } = useBusiness();
  const { session } = useSession();
  const [preferences, save] = usePreferences();
  return <>
    <nav aria-label="Main navigation" className={`-mx-1 flex-1 px-1 py-3 ${narrow ? '' : 'overflow-y-auto'}`}>{navFor(role).map(({ title, items }) => {
      const closed = !narrow && preferences.closed.includes(title);
      return <div key={title} className="mb-3">{narrow ? <hr className="mx-2 mb-3 border-white/10" />
        : <button type="button" aria-expanded={!closed} className="flex min-h-8 w-full cursor-pointer items-center justify-between rounded-md px-3 text-xs font-medium tracking-wide text-slate-400 uppercase hover:text-white" onClick={() => save({ closed: closed ? preferences.closed.filter(t => t !== title) : [...preferences.closed, title] })}>{title}<ChevronDown size={14} aria-hidden className={closed ? '-rotate-90' : ''} /></button>}
        {!closed && <ul className="space-y-0.5">{items.map(item => <SidebarLink key={item.to} item={item} narrow={narrow} />)}</ul>}</div>;
    })}</nav>
    <div className={`border-t border-white/10 pt-3 text-sm ${narrow ? 'grid justify-items-center gap-2' : ''}`}>
      {!narrow && manager && <Link to="/app/settings?section=subscription" className="mb-2 flex items-center justify-between gap-2 rounded-md bg-white/5 px-3 py-2 hover:bg-white/10"><span className="font-medium">{info.subscription.plan_name} plan</span><span className="text-xs text-slate-300">{info.subscription.status === 'demo' ? 'Demo' : info.subscription.status}</span></Link>}
      <div className="flex min-w-0 items-center gap-3 px-1"><span className="rounded-full ring-1 ring-white/25"><Avatar text={initials(session!.user!.displayName)} /></span>
        {!narrow && <div className="min-w-0 flex-1"><p className="truncate font-medium">{session!.user!.displayName}</p><p className="text-xs text-slate-300 capitalize">{role}</p></div>}</div>
      {!narrow && <div className="mt-1 flex items-center justify-between gap-2 px-1 text-slate-300"><Link to="/app/settings?section=security" className="flex min-h-9 items-center underline-offset-4 hover:text-white hover:underline">Account settings</Link><span className="text-right"><SignOutButton className="min-h-9 cursor-pointer underline-offset-4 hover:text-white hover:underline" /></span></div>}
    </div></>;
}
function BusinessMenu({ narrow = false }: { narrow?: boolean }) {
  const { id, info, choose } = useBusiness();
  const { session } = useSession();
  const Icon = TRADE_ICONS[info.workspace.trade_id] ?? Building2;
  const icon = <span className="grid size-9 shrink-0 place-items-center rounded-md bg-emerald-brand/25 text-white"><Icon size={18} aria-hidden /></span>;
  return <Menu label={narrow ? `Business: ${info.workspace.name}` : undefined} panel="left-0 w-60" className={`flex w-full cursor-pointer items-center gap-3 rounded-md text-left hover:bg-white/10 ${narrow ? 'justify-center' : 'border border-white/15 p-2'}`}
    trigger={narrow ? icon : <>{icon}<span className="sr-only">Business: </span><span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{info.workspace.name}</span><span className="block text-xs text-slate-300">{info.workspace.trade_name}</span></span><ChevronsUpDown size={16} aria-hidden className="shrink-0 text-slate-300" /></>}>
    {session!.workspaces.map(w => <button key={w.id} type="button" data-close className={menuItem} aria-current={w.id === id || undefined} onClick={() => choose(w.id)}><span className="min-w-0 flex-1 truncate">{w.name}</span>{w.id === id && <Check size={16} className="text-emerald-brand" aria-hidden />}</button>)}
    <Link to="/app/settings" className={`${menuItem} border-t border-slate-200`}><Settings size={16} aria-hidden />Workspace settings</Link>
  </Menu>;
}
const Brand = ({ narrow = false }: { narrow?: boolean }) => <Link to="/app" className={`flex items-center gap-2.5 ${narrow ? 'justify-center' : ''}`} aria-label={narrow ? 'TradeGrid dashboard' : undefined}><Grid2X2 className="shrink-0 text-emerald-brand" aria-hidden />{!narrow && <span><span className="block text-lg leading-tight font-bold">TradeGrid</span><span className="block text-xs text-slate-300">Manage. Connect. Grow.</span></span>}</Link>;

function GlobalSearch() {
  const { path, manager, id } = useBusiness();
  const navigate = useNavigate();
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [found, setFound] = useState<{ q: string; results?: SearchResults; error?: string } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const q = text.trim();
  useEffect(() => {
    if (q.length < 2) return;
    let active = true;
    const timer = setTimeout(() => { api<SearchResults>(`/workspaces/${id}/search?q=${encodeURIComponent(q)}`).then(results => { if (active) setFound({ q, results }); }, (e: Error) => { if (active) setFound({ q, error: e.message }); }); }, 200);
    return () => { active = false; clearTimeout(timer); };
  }, [q, id, path]);
  const results = found?.q === q ? found.results : undefined;
  const nothing = results && !results.jobs.length && !results.customers.length;
  const close = () => { setOpen(false); setText(''); };
  return <div ref={root} role="search" className="relative w-full max-w-md" onBlur={e => { if (!root.current!.contains(e.relatedTarget)) setOpen(false); }} onKeyDown={e => { if (e.key === 'Escape') setOpen(false); }}>
    <form onSubmit={e => { e.preventDefault(); if (q) { navigate(`/app/jobs?q=${encodeURIComponent(q)}`); close(); } }}>
      <Search size={16} aria-hidden className="pointer-events-none absolute top-3 left-3 text-slate-500" />
      <input type="search" aria-label={manager ? 'Search jobs and customers' : 'Search your jobs'} placeholder={manager ? 'Search jobs and customers' : 'Search your jobs'} className="input pl-9" value={text} onFocus={() => setOpen(true)} onChange={e => { setText(e.target.value); setOpen(true); }} /></form>
    {open && q.length >= 2 && <div className="absolute inset-x-0 z-30 mt-1 max-h-[70vh] overflow-y-auto rounded-lg border border-slate-200 bg-white p-1.5 text-sm shadow-lg">
      {found?.q === q && found.error && <p role="alert" className="p-3 text-red-800">{found.error}</p>}
      {!results && !found?.error && <p className="p-3 text-slate-600">Searching…</p>}
      <p role="status" className={nothing ? 'p-3 text-slate-600' : 'sr-only'}>{results && (nothing ? `Nothing matches “${q}”.` : `${results.jobs.length + results.customers.length} results`)}</p>
      {results?.jobs.map(j => <Link key={j.id} to={`/app/jobs/${j.id}`} className={menuItem} onClick={close}><BriefcaseBusiness size={16} aria-hidden className="shrink-0 text-slate-500" /><span className="min-w-0 flex-1"><span className="block truncate font-medium">{j.title}</span><span className="block truncate text-xs text-slate-600">{jobNumber(j.number)}, {j.customer_name}</span></span><StatusTag status={j.status} /></Link>)}
      {results?.customers.map(c => <Link key={c.id} to={`/app/customers/${c.id}`} className={menuItem} onClick={close}><UserRound size={16} aria-hidden className="shrink-0 text-slate-500" /><span className="min-w-0 truncate font-medium">{c.name}{c.company_name && <span className="font-normal text-slate-600">, {c.company_name}</span>}</span></Link>)}
    </div>}</div>;
}

function CreateItems() {
  const { owner, manager } = useBusiness();
  return <>
    {manager && <><Link to="/app/jobs/new" className={menuItem}><BriefcaseBusiness size={16} aria-hidden />New job</Link><Link to="/app/customers/new" className={menuItem}><UserRound size={16} aria-hidden />New customer</Link></>}
    {owner && <><Link to="/app/team" className={menuItem}><UsersRound size={16} aria-hidden />Invite employee</Link><Link to="/app/expenses?add=1" className={menuItem}><Receipt size={16} aria-hidden />Add expense</Link><Link to="/app/invoices/new" className={menuItem}><FileText size={16} aria-hidden />New invoice</Link></>}
    <Link to="/app/camera" className={menuItem}><Camera size={16} aria-hidden />Capture work photo</Link><Link to="/app/walkthrough" className={menuItem}><ClipboardCheck size={16} aria-hidden />Start a walkthrough</Link></>;
}
function Notifications() {
  const { path, timezone } = useBusiness();
  const state = useApi<Notice[]>(path('/notifications'));
  const unread = state.data?.filter(n => !n.read_at).length ?? 0;
  const seen = () => { if (unread) void api(path('/notifications/read'), {}).then(state.reload, () => undefined); };
  return <Menu label={unread ? `Notifications, ${unread} new` : 'Notifications'} panel="right-0 w-80 max-w-[calc(100vw-2rem)]" onOpen={seen} trigger={<><NotificationIcon size={20} aria-hidden />{unread > 0 && <span aria-hidden className="absolute top-1.5 right-1.5 size-2.5 rounded-full bg-emerald-brand ring-2 ring-white" />}</>}>
    <p className="px-3 py-2 font-semibold">Notifications</p>
    {state.error ? <p role="alert" className="px-3 pb-3">{state.error.message}</p> : state.data?.length ? <ul className="max-h-80 overflow-y-auto">{state.data.map(n => <li key={n.id} className="border-t border-slate-100 px-3 py-2.5"><p>{n.body}</p><p className="mt-0.5 text-xs text-slate-600">{dayAndTime(n.created_at, timezone)}</p></li>)}</ul>
      : <p className="px-3 pb-3 text-slate-600">Nothing new. You’ll hear here when someone assigns you to a job, or when another business answers you.</p>}
  </Menu>;
}

const DETAIL_NAMES: Record<string, string> = { new: 'New', edit: 'Edit', scan: 'Scan receipt', requests: 'Requests', listings: 'My services', profile: 'My profile', businesses: 'Find businesses', opportunities: 'Opportunities', referrals: 'Referrals', messages: 'Messages' };
function Crumbs() {
  const { pathname } = useLocation();
  const { role } = useBusiness();
  const item = [...navFor(role), ...NAVIGATION].flatMap(s => s.items).filter(i => pathname === i.to || (i.to !== '/app' && pathname.startsWith(`${i.to}/`))).at(0);
  const rest = item ? pathname.slice(item.to.length).split('/').filter(Boolean) : [];
  const last = rest.at(-1);
  const detail = last && (DETAIL_NAMES[last] ?? 'Details');
  const title = item?.label ?? 'Page not found';
  useEffect(() => { document.title = `${detail ? `${detail} | ` : ''}${title} | TradeGrid`; }, [title, detail]);
  return <nav aria-label="Breadcrumb" className="min-w-0 text-sm"><ol className="flex items-center gap-2"><li className="truncate font-semibold">{detail && item ? <Link to={item.to} className="font-normal text-slate-600 hover:underline">{title}</Link> : title}</li>{detail && <><li aria-hidden className="text-slate-400">/</li><li aria-current="page" className="font-semibold">{detail}</li></>}</ol></nav>;
}

function ProfileMenu() {
  const { session } = useSession();
  const user = session!.user!;
  return <Menu label={`Account: ${user.displayName}`} trigger={<Avatar text={initials(user.displayName)} />}>
    <div className="px-3 py-2"><p className="truncate font-semibold">{user.displayName}</p><p className="truncate text-xs text-slate-600">{user.email}</p></div>
    <Link to="/app/settings?section=security" className={menuItem}><ShieldCheck size={16} aria-hidden />Account and security</Link>
    <Link to="/app/settings" className={menuItem}><Settings size={16} aria-hidden />Workspace settings</Link>
    <div className="flex items-start gap-3 px-3 py-2.5 hover:bg-slate-100"><LogOut size={16} aria-hidden className="mt-0.5 shrink-0" /><span><SignOutButton className="cursor-pointer" /></span></div>
  </Menu>;
}

function TabLink({ to, label, children }: { to: string; label: string; children: ReactNode }) {
  return <NavLink to={to} end={to === '/app'} className={({ isActive }) => `flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs ${isActive ? 'font-semibold text-midnight shadow-[inset_0_3px_0_var(--color-emerald-brand)]' : 'text-slate-600'}`}>{children}{label}</NavLink>;
}

export default function Shell() {
  const { manager, info } = useBusiness();
  const { pathname } = useLocation();
  const [preferences, save] = usePreferences();
  const [drawer, setDrawer] = useState(false);
  const main = useRef<HTMLElement>(null);
  const first = useRef(true);
  useEffect(() => {
    setDrawer(false);
    if (first.current) { first.current = false; return; }
    // Screen readers and keyboards start at the new page, as after a full page load.
    main.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [pathname]);
  const { narrow } = preferences;
  return <div className="min-h-screen md:flex">
    <a href="#main" className="sr-only z-50 rounded-md bg-white p-3 font-semibold focus:not-sr-only focus:absolute">Skip to content</a>
    <aside aria-label="Sidebar" className={`sticky top-0 z-20 hidden h-dvh shrink-0 flex-col bg-midnight p-3 text-white md:flex ${narrow ? 'w-[4.5rem]' : 'w-64'}`}>
      <div className="mb-4 px-1 pt-1"><Brand narrow={narrow} /></div><BusinessMenu narrow={narrow} /><Sidebar narrow={narrow} />
    </aside>
    <div className="flex min-w-0 flex-1 flex-col">
      <header className="sticky top-0 z-10 flex min-h-16 flex-wrap items-center gap-x-3 gap-y-2 border-b border-slate-200 bg-white px-4 py-2 md:flex-nowrap md:px-6">
        <button type="button" className="icon-button -ml-2 hidden md:grid" aria-label={narrow ? 'Expand sidebar' : 'Collapse sidebar'} aria-expanded={!narrow} onClick={() => save({ narrow: !narrow })}>{narrow ? <PanelLeftOpen size={20} aria-hidden /> : <PanelLeftClose size={20} aria-hidden />}</button>
        <button type="button" className="icon-button -ml-2 md:hidden" aria-label="Open menu" onClick={() => setDrawer(true)}><MenuIcon size={22} aria-hidden /></button>
        <div className="min-w-0 flex-1"><Crumbs /><p className="truncate text-xs text-slate-600">{info.workspace.name}</p></div>
        <div className="order-last w-full md:order-none md:flex md:w-auto md:flex-[1.4] md:justify-end"><GlobalSearch /></div>
        <div className="flex items-center gap-1"><Menu label="Create" className="grid size-10 cursor-pointer place-items-center rounded-md bg-emerald-brand text-white hover:bg-midnight" trigger={<Plus size={22} aria-hidden />}><CreateItems /></Menu><Notifications /><ProfileMenu /></div>
      </header>
      <main id="main" ref={main} tabIndex={-1} className="mx-auto w-full max-w-[90rem] flex-1 p-4 pb-24 outline-none md:p-6 md:pb-10"><Outlet /></main>
    </div>
    <nav aria-label="Shortcuts" className="fixed inset-x-0 bottom-0 z-20 flex border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] md:hidden">
      <TabLink to="/app" label={manager ? 'Dashboard' : 'My day'}>{manager ? <LayoutDashboard size={20} aria-hidden /> : <HardHat size={20} aria-hidden />}</TabLink><TabLink to="/app/calendar" label="Calendar"><CalendarDays size={20} aria-hidden /></TabLink>
      {manager && <Link to="/app/jobs/new" className="flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs font-semibold"><span className="grid h-7 w-11 place-items-center rounded-full bg-emerald-brand text-white"><Plus size={20} aria-hidden /></span>New job</Link>}
      <TabLink to="/app/camera" label="Camera"><Camera size={20} aria-hidden /></TabLink><TabLink to="/app/jobs" label="Jobs"><BriefcaseBusiness size={20} aria-hidden /></TabLink>
    </nav>
    {drawer && <Dialog title="TradeGrid" side="left" onClose={() => setDrawer(false)}><div className="mt-3"><BusinessMenu /></div><Sidebar /></Dialog>}
    <Toaster />
  </div>;
}
