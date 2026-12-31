import { Bell, BriefcaseBusiness, CalendarDays, Camera, CircleHelp, Coins, FileText, Inbox, LayoutDashboard, Network, PhoneCall, Receipt, Settings, Store, UserRound, UsersRound, Video, type LucideIcon } from 'lucide-react';
import type { Role } from '@tradegrid/shared';
export type NavItem = { to: string; label: string; icon: LucideIcon; roles?: Role[]; preview?: boolean };
const OFFICE: Role[] = ['owner', 'manager'];
export const NAVIGATION: { title: string; items: NavItem[] }[] = [
  { title: 'Overview', items: [{ to: '/app', label: 'Dashboard', icon: LayoutDashboard }] },
  { title: 'Manage', items: [
    { to: '/app/jobs', label: 'Jobs', icon: BriefcaseBusiness }, { to: '/app/customers', label: 'Customers', icon: UserRound, roles: OFFICE }, { to: '/app/calendar', label: 'Calendar', icon: CalendarDays },
    { to: '/app/team', label: 'Team', icon: UsersRound, roles: OFFICE }, { to: '/app/invoices', label: 'Invoices', icon: FileText, roles: ['owner'] }, { to: '/app/expenses', label: 'Expenses', icon: Receipt, roles: ['owner'] },
    { to: '/app/photos', label: 'Company Photos', icon: Camera, preview: true }, { to: '/app/inbox', label: 'Inbox', icon: Inbox, preview: true },
  ] },
  { title: 'Connect', items: [{ to: '/app/marketplace', label: 'Marketplace', icon: Store, preview: true }, { to: '/app/network', label: 'Network', icon: Network, preview: true }] },
  { title: 'Intelligence', items: [{ to: '/app/receptionist', label: 'AI Receptionist', icon: PhoneCall, preview: true }, { to: '/app/vision', label: 'Live Vision', icon: Video, preview: true }, { to: '/app/credits', label: 'AI Credits', icon: Coins }] },
  { title: 'System', items: [{ to: '/app/settings', label: 'Settings', icon: Settings }, { to: '/app/help', label: 'Help and Support', icon: CircleHelp }] },
];
export const NotificationIcon = Bell;
export const navFor = (role: Role) => NAVIGATION.map(s => ({ ...s, items: s.items.filter(i => !i.roles || i.roles.includes(role)) }));
