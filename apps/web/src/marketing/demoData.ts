import type { JobPriority, JobStatus } from '@tradegrid/shared';

/* Summit Plumbing is made up. The public demo reads only this file: it never asks the API for a business, so no real record can appear in it. */
export interface DemoJob { id: string; title: string; customer: string; address: string; day: number; time: string; status: JobStatus; priority: JobPriority; who: string; hours: number; notes: string[]; materials: [string, number, number][] }
export const TODAY = 1; // Tuesday
export const DAYS = ['Mon 11', 'Tue 12', 'Wed 13', 'Thu 14', 'Fri 15'];
export const JOBS: DemoJob[] = [
  { id: 'faucet', title: 'Kitchen faucet replacement', customer: 'Bob Sample', address: '12 Example Street, Sampleton', day: 1, time: '9:00 a.m.', status: 'in_progress', priority: 'high', who: 'Alex Fielder', hours: 3, notes: ['Shut-off valves under the sink are seized. Replacing both.', 'Customer will be home until noon.'], materials: [['Kitchen faucet', 1, 18900], ['Shut-off valve', 2, 2200], ['Braided supply line', 2, 1400]] },
  { id: 'bath', title: 'Bathroom plumbing repair', customer: 'Maya Maple', address: '48 Placeholder Avenue, Sampleton', day: 1, time: '2:00 p.m.', status: 'scheduled', priority: 'normal', who: 'Sam Porter', hours: 2, notes: ['Slow drain in the shower.'], materials: [] },
  { id: 'heater', title: 'Water heater inspection', customer: 'Cedric Cedar', address: '7 Fictional Road, Sampleton', day: 2, time: '10:30 a.m.', status: 'scheduled', priority: 'normal', who: 'Alex Fielder', hours: 1, notes: ['Ten-year-old tank.'], materials: [] },
  { id: 'office', title: 'Scheduled maintenance', customer: 'Olive Oakes', address: '300 Example Plaza, Sampleton', day: 3, time: '8:30 a.m.', status: 'scheduled', priority: 'low', who: 'Sam Porter', hours: 4, notes: ['Sign in at the front desk.'], materials: [] },
  { id: 'valve', title: 'Shut-off valve replacement', customer: 'Nora North', address: '91 Sample Lane, Sampleton', day: 0, time: '1:00 p.m.', status: 'completed', priority: 'normal', who: 'Sam Porter', hours: 2, notes: ['Done and tested.'], materials: [['Shut-off valve', 1, 2200]] },
];
export const LEAK: DemoJob = { id: 'leak', title: 'Leak through kitchen ceiling', customer: 'Priya Placeholder', address: '25 Madeup Crescent, Sampleton', day: 1, time: '4:00 p.m.', status: 'scheduled', priority: 'urgent', who: 'Alex Fielder', hours: 2, notes: ['From a simulated call. Water is off at the main.'], materials: [] };
/** The price is the one on the demo's marketplace card. */
export const BOOKING: DemoJob = { id: 'drain', title: 'Drain cleaning', customer: 'Robin Sample', address: 'Lakeview, Sampleton', day: 3, time: '1:00 p.m.', status: 'scheduled', priority: 'normal', who: 'Sam Porter', hours: 1, notes: ['From a simulated marketplace request. Kitchen drain is slow.'], materials: [] };
export const REFERRAL: DemoJob = { id: 'furnacePipe', title: 'Leaking pipe beside a furnace', customer: 'Customer of Placeholder Climate', address: 'Old Mill, Sampleton', day: 4, time: '11:00 a.m.', status: 'scheduled', priority: 'normal', who: 'Sam Porter', hours: 2, notes: ['From a simulated referral by Placeholder Climate.'], materials: [] };
export const BOOKING_PRICE = 20000;
export const CALL: [who: 'caller' | 'desk', text: string][] = [
  ['desk', 'Summit Plumbing, this is the automated assistant. What can we help with?'],
  ['caller', 'Hi, there is water coming through my kitchen ceiling.'],
  ['desk', 'That sounds urgent, so I will flag it for the team. Is the water near any lights or outlets?'],
  ['caller', 'No, it is by the window. I already turned the water off.'],
  ['desk', 'Thank you. What is your name and address, and when can someone come in?'],
  ['caller', 'Priya Placeholder, 25 Madeup Crescent. Any time today.'],
  ['desk', 'I have written that down. Someone from Summit Plumbing will confirm a time with you.'],
];
const money: [number, number, number][] = [[2, 0, 23000], [4, 68000, 0], [6, 0, 57000], [8, 184500, 0], [9, 0, 4200], [10, 42000, 19000], [11, 40000, 6100], [12, 0, 27700]];
export const TREND = money.map(([d, revenue, expenses]) => ({ date: `2027-01-${String(d).padStart(2, '0')}`, revenue, expenses }));
export const TAX = 0.13;
export const RATE = 9500;
export const invoiceOf = (job: DemoJob) => {
  const lines: [string, number, number][] = [['Labour, per hour', job.hours, RATE], ...job.materials];
  const subtotal = lines.reduce((sum, [, n, each]) => sum + n * each, 0);
  const tax = Math.round(subtotal * TAX);
  return { lines, subtotal, tax, total: subtotal + tax };
};
