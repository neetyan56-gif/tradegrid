import type { PhotoId } from './photos';
export type NavLink = { label: string; to: string; about: string };
export type NavGroup = { id: string; label: string; intro: string; photo: PhotoId; links: NavLink[] };

/** One list for the desktop menus, the phone menu, the footer and the link test. */
export const NAV: NavGroup[] = [
  { id: 'product', label: 'Product', intro: 'One place for the work, the people and the money.', photo: 'pumps', links: [
    { label: 'Business Management', to: '/product/business-management', about: 'The whole working day on one screen' },
    { label: 'Jobs', to: '/product/business-management#jobs', about: 'Notes, materials, hours and history' },
    { label: 'Customers', to: '/product/business-management#customers', about: 'Addresses and every past visit' },
    { label: 'Scheduling', to: '/product/business-management#scheduling', about: 'Who is where, day by day' },
    { label: 'Invoices', to: '/product/business-management#invoices', about: 'From finished job to printed invoice' },
    { label: 'Expenses', to: '/product/business-management#expenses', about: 'Costs filed against the right job' },
    { label: 'TradeGrid Camera', to: '/product/camera', about: 'Job photos kept with the job' },
    { label: 'AI Intelligence', to: '/product/ai', about: 'What works, and what is simulated' },
  ] },
  { id: 'industries', label: 'Industries', intro: 'The same platform, set up for how your trade works.', photo: 'tiles', links: [
    { label: 'Plumbing', to: '/industries/plumbing', about: 'Call-outs, leaks and water heaters' },
    { label: 'Electrical', to: '/industries/electrical', about: 'Panels, outages and upgrades' },
    { label: 'HVAC', to: '/industries/hvac', about: 'No-heat calls and tune-ups' },
    { label: 'Roofing', to: '/industries/roofing', about: 'Inspections, storms and replacements' },
    { label: 'Construction', to: '/industries/construction', about: 'Long jobs with many costs' },
    { label: 'Landscaping', to: '/industries/landscaping', about: 'Crews, visits and seasons' },
  ] },
  { id: 'connect', label: 'Connect', intro: 'Simulated: a place for trades to find work, and each other.', photo: 'pavers', links: [
    { label: 'Marketplace', to: '/product/marketplace', about: 'Customers find and book a trade' },
    { label: 'Professional Network', to: '/product/network', about: 'Profiles and trade communities' },
    { label: 'Business Referrals', to: '/product/network#referrals', about: 'Pass on the work you cannot take' },
  ] },
  { id: 'pricing', label: 'Pricing', intro: '', photo: 'tool-belt', links: [{ label: 'Pricing', to: '/pricing', about: 'Plans, seats and AI credits' }] },
  { id: 'resources', label: 'Resources', intro: 'Plain answers about what TradeGrid does today.', photo: 'chisel', links: [
    { label: 'Product Guides', to: '/guides', about: 'Short steps for common tasks' },
    { label: 'FAQ', to: '/faq', about: 'Questions we expect you to ask' },
    { label: 'Help Centre', to: '/help', about: 'Login trouble and where to ask' },
    { label: 'About TradeGrid', to: '/about', about: 'Who it is for and where it stands' },
  ] },
];
export const LEGAL: NavLink[] = [
  { label: 'Privacy (draft)', to: '/privacy', about: '' }, { label: 'Terms (draft)', to: '/terms', about: '' }, { label: 'Photo credits', to: '/photo-credits', about: '' },
];
