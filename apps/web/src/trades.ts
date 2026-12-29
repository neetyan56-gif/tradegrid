import { AirVent, Drill, House, Trees, Wrench, Zap, type LucideIcon } from 'lucide-react';
export const TRADE_ICONS: Record<string, LucideIcon> = { plumbing: Wrench, electrical: Zap, hvac: AirVent, roofing: House, construction: Drill, landscaping: Trees };
export const FEATURE_TEXT: Record<string, string> = {
  inbox: 'Sorts incoming messages into requests you can act on.',
  invoice: 'Drafts invoices from completed jobs for you to approve.',
  receipt: 'Reads supplier receipts and files the costs against a job.',
  receptionist: 'Answers calls and takes down job details when you can’t.',
  vision: 'Lets customers show you the problem over live video.',
};
/** Why a recommended feature suits the trade. Which features are recommended comes from trade_features. */
export const TRADE_REASONS: Record<string, Record<string, string>> = {
  plumbing: { inbox: 'Spot leaks and no-water calls among routine requests.', invoice: 'Bill call-outs before you leave the driveway.', receptionist: 'Catch emergency calls while your hands are full.', vision: 'See the leak first, so you bring the right parts.' },
  electrical: { inbox: 'Separate outages from quote requests.', invoice: 'Bill service calls the same day.', vision: 'Look at the panel before you book the visit.' },
  hvac: { inbox: 'Triage no-heat and no-cooling requests by urgency.', invoice: 'Bill seasonal tune-ups without the backlog.', receptionist: 'Keep up with calls during heat waves and cold snaps.' },
  roofing: { inbox: 'Keep storm-damage requests in one queue.', invoice: 'Turn finished roofs into invoices sooner.', vision: 'Check visible damage before sending a crew.' },
  construction: { inbox: 'Keep client and subcontractor messages organized.', invoice: 'Draft progress invoices as work completes.', receipt: 'Track material costs by job, receipt by receipt.' },
  landscaping: { inbox: 'Handle the spring rush of quote requests.', invoice: 'Bill recurring visits without retyping them.' },
};
