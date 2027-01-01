import { Bell, BriefcaseBusiness, CalendarDays, Camera, CircleHelp, Coins, FileText, Inbox, HardHat, LayoutDashboard, Network, PhoneCall, Receipt, Settings, Sparkles, Store, TrendingUp, UserRound, UsersRound, Video, type LucideIcon } from 'lucide-react';
import type { Role } from '@tradegrid/shared';
export type NavItem = { to: string; label: string; icon: LucideIcon; roles?: Role[]; tag?: 'Demo' };
const OFFICE: Role[] = ['owner', 'manager'];
export const NAVIGATION: { title: string; items: NavItem[] }[] = [
  { title: 'Overview', items: [{ to: '/app', label: 'Dashboard', icon: LayoutDashboard }, { to: '/app/my-day', label: 'My day', icon: HardHat }] },
  { title: 'Manage', items: [
    { to: '/app/jobs', label: 'Jobs', icon: BriefcaseBusiness }, { to: '/app/customers', label: 'Customers', icon: UserRound, roles: OFFICE }, { to: '/app/calendar', label: 'Calendar', icon: CalendarDays },
    { to: '/app/team', label: 'Team', icon: UsersRound, roles: OFFICE }, { to: '/app/invoices', label: 'Invoices', icon: FileText, roles: ['owner'] }, { to: '/app/expenses', label: 'Expenses', icon: Receipt, roles: ['owner'] },
    { to: '/app/photos', label: 'Company Photos', icon: Camera }, { to: '/app/inbox', label: 'Inbox', icon: Inbox, roles: OFFICE, tag: 'Demo' },
  ] },
  { title: 'Connect', items: [{ to: '/app/marketplace', label: 'Marketplace', icon: Store, roles: OFFICE, tag: 'Demo' }, { to: '/app/network', label: 'Network', icon: Network, roles: OFFICE, tag: 'Demo' }, { to: '/app/growth', label: 'Growth', icon: TrendingUp, roles: ['owner'], tag: 'Demo' }] },
  { title: 'Intelligence', items: [{ to: '/app/intelligence', label: 'AI Intelligence', icon: Sparkles, roles: OFFICE }, { to: '/app/receptionist', label: 'AI Receptionist', icon: PhoneCall, roles: OFFICE, tag: 'Demo' }, { to: '/app/vision', label: 'Live Vision', icon: Video, roles: OFFICE, tag: 'Demo' }, { to: '/app/credits', label: 'AI Credits', icon: Coins }] },
  { title: 'System', items: [{ to: '/app/settings', label: 'Settings', icon: Settings }, { to: '/app/help', label: 'Help and Support', icon: CircleHelp }] },
];
export const NotificationIcon = Bell;
/** Field workers get their own short menu instead of the office's with holes in it. */
const FIELD: typeof NAVIGATION = [
  { title: 'My work', items: [{ to: '/app', label: 'My day', icon: HardHat }, { to: '/app/jobs', label: 'My jobs', icon: BriefcaseBusiness }, { to: '/app/calendar', label: 'Calendar', icon: CalendarDays }, { to: '/app/photos', label: 'Job photos', icon: Camera }] },
  { title: 'System', items: [{ to: '/app/settings', label: 'Settings', icon: Settings }, { to: '/app/help', label: 'Help and Support', icon: CircleHelp }] },
];
export const navFor = (role: Role) => (role === 'employee' ? FIELD : NAVIGATION).map(s => ({ ...s, items: s.items.filter(i => !i.roles || i.roles.includes(role)) }));
