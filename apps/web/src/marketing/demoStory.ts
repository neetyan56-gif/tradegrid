import type { JobStatus } from '@tradegrid/shared';
import { JOBS, type DemoJob } from './demoData';

/* One fictional working day at Summit Plumbing. Every stop of the founder demo reads these values, so names and amounts cannot drift apart.
   Nothing here reaches the API, and nothing is random. Amounts are cents in Canadian dollars. */
export const CAD = 'CAD';
export const STORY = { number: 'JOB-1043', title: 'Dripping kitchen faucet', customer: 'Taylor Example', phone: '416-555-0142', address: '31 Example Street, Sampleton', worker: 'Alex Fielder', hours: 1 };
export const TIMES = ['1:00 p.m.', '3:00 p.m.'] as const;

export type Line = [at: string, who: 'caller' | 'desk', text: string];
export const STORY_CALL: Line[] = [
  ['0:00', 'desk', 'Thanks for calling Summit Plumbing. I’m the automated assistant. How can I help?'],
  ['0:06', 'caller', 'Hi, my kitchen faucet drips all day and all night.'],
  ['0:11', 'desk', 'Is water reaching the floor, or anything electrical?'],
  ['0:16', 'caller', 'No, it just drips into the sink.'],
  ['0:20', 'desk', 'Good, then a normal visit is fine. What is your name, phone number and address?'],
  ['0:27', 'caller', 'Taylor Example, 416-555-0142, 31 Example Street.'],
  ['0:36', 'desk', 'And when would suit you?'],
  ['0:39', 'caller', 'Tomorrow afternoon, please.'],
  ['0:43', 'desk', 'I’ve written that down. Someone from Summit Plumbing will confirm the time with you.'],
];
/** What the request holds, and the line of the call after which it is known. */
export const COLLECTED: [after: number, label: string, value: string][] = [
  [2, 'Problem', STORY.title], [4, 'Urgency', 'Normal. No flooding, nothing electrical'], [6, 'Customer', STORY.customer], [6, 'Phone', STORY.phone], [6, 'Address', STORY.address], [8, 'Preferred time', 'Tuesday afternoon'],
];

/* Material Finder. Prices, stock and distances are made up and say so on the screen. */
export const MATERIALS = {
  faucet: { name: 'Kitchen faucet', spec: 'Pull-down, 1-hole', size: '', unit: '', words: /faucet|\btaps?\b/, customer: 23625 },
  valve: { name: 'Shut-off valve', spec: 'Quarter-turn, 1/2 in', size: '1/2', unit: '', words: /shut-?\s?off|valve/, customer: 1813 },
  line: { name: 'Braided supply line', spec: '20 in', size: '20', unit: '', words: /supply line|braided/, customer: 1560 },
  trap: { name: 'Drain trap kit', spec: '1 1/2 in', size: '1/2', unit: '', words: /trap/, customer: 2360 },
  pex: { name: 'PEX pipe', spec: '1/2 in', size: '1/2', unit: 'ft', words: /pex/, customer: 150 },
} as const;
export type MaterialId = keyof typeof MATERIALS;
export type Need = [id: MaterialId, quantity: number];
export const DICTATED = 'One pull-down kitchen faucet, 1-hole, and two half-inch quarter-turn shut-off valves';
export const STORY_NEEDS: Need[] = [['faucet', 1], ['valve', 2]];
export const AREAS = ['Sampleton', 'Old Mill', 'Lakeview'] as const;
export interface Supplier { id: string; name: string; kind: string; km: [number, number, number]; pickup: string; prices: Partial<Record<MaterialId, number>>; other?: Partial<Record<MaterialId, string>> }
export const SUPPLIERS: Supplier[] = [
  { id: 'wholesale', name: 'Example Plumbing Wholesale', kind: 'Wholesale', km: [6.4, 3.1, 9.8], pickup: 'In stock, pickup today', prices: { faucet: 18900, valve: 1450, line: 1180, trap: 1600, pex: 85 } },
  { id: 'hardware', name: 'Sampleton Hardware', kind: 'Hardware store', km: [1.8, 5.2, 7.5], pickup: 'In stock, pickup today', prices: { faucet: 21900, valve: 1790, line: 1420, trap: 1990, pex: 119 } },
  { id: 'building', name: 'Placeholder Building Supply', kind: 'Hardware store', km: [3.9, 8.3, 2.2], pickup: 'Pickup tomorrow morning', prices: { faucet: 19900, valve: 1650, line: 1290, trap: 1750, pex: 99 } },
  { id: 'depot', name: 'Fictional Trade Depot', kind: 'Wholesale', km: [11.2, 14.6, 5.9], pickup: 'In stock, pickup today', prices: { faucet: 17900, line: 1150, pex: 79 }, other: { valve: 'Only 3/8 in here. A different size, so it is not offered' } },
];
const COUNT: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const SIZE = /(\d+\/\d+)(?:[\s-]*(?:inch(?:es)?\b|in\b|"))?|(\d+|half|three[- ]quarter)[\s-]*(?:inch(?:es)?\b|in\b|")/;
/** The sample faucet is a pull-down for one hole. Anything else must not be offered as if it fits. */
const OTHER_FAUCET = /(?:[2-9]|two|three|four)[\s-]?holes?|wall[\s-]?mount|bathroom|tub|shower/;
/** Simulated understanding: fixed rules for the five materials above, no AI. A size the sample list does not have is reported, never swapped for another. */
export function readNeeds(text: string): { needs: Need[]; unmatched: string[] } {
  const needs = new Map<MaterialId, number>();
  const unmatched: string[] = [];
  for (const part of text.toLowerCase().split(/[,;\n+]|\band\b|\bplus\b/)) {
    const id = (Object.keys(MATERIALS) as MaterialId[]).find(m => MATERIALS[m].words.test(part));
    if (!id) continue;
    const found = SIZE.exec(part);
    const size = (found?.[1] ?? found?.[2])?.replace('half', '1/2').replace(/three[- ]quarter/, '3/4');
    const { size: known } = MATERIALS[id];
    if (size && known && size !== known) { unmatched.push(part.trim()); continue; }
    if (id === 'faucet' && OTHER_FAUCET.test(part)) { unmatched.push(part.trim()); continue; }
    const word = /(?:^|\s)(\d{1,3}|an?|one|two|three|four|five|six|seven|eight|nine|ten)(?=\s|$|ft|')/.exec(part.replace(SIZE, ' '))?.[1] ?? '1';
    needs.set(id, Math.min(999, (needs.get(id) ?? 0) + Math.max(1, COUNT[word] ?? Number(word))));
  }
  return { needs: [...needs], unmatched };
}
/** `total` is null when something is missing: half a basket must never look like the cheapest one. */
export const basketAt = (s: Supplier, needs: Need[]) => (needs.every(([id]) => s.prices[id] !== undefined) ? needs.reduce((sum, [id, n]) => sum + s.prices[id]! * n, 0) : null);
export type Sort = 'total' | 'near' | 'item';
export function compare(needs: Need[], area: number, sort: Sort) {
  const rows = SUPPLIERS.map(s => ({ ...s, distance: s.km[area]!, total: basketAt(s, needs) }));
  const worth = (r: (typeof rows)[number]) => (sort === 'near' ? r.distance : sort === 'item' ? r.prices[needs[0]![0]] ?? Infinity : r.total ?? Infinity);
  return rows.sort((a, b) => worth(a) - worth(b) || a.distance - b.distance);
}

/* The invoice: recorded hours and the job's materials at Summit Plumbing's own prices. No tax line, because the sample business has not set one up. */
export const LABOUR = 10000;
export const storyInvoice = (needs: Need[]) => {
  const lines: [name: string, quantity: string, each: number, amount: number, from: string][] = [
    ['Labour, per hour', String(STORY.hours), LABOUR, STORY.hours * LABOUR, 'Hours recorded on the job'],
    ...needs.map(([id, n]): [string, string, number, number, string] => [`${MATERIALS[id].name}, ${MATERIALS[id].spec}`, `${n}${MATERIALS[id].unit && ` ${MATERIALS[id].unit}`}`, MATERIALS[id].customer, n * MATERIALS[id].customer, 'Materials on the job, your price list']),
  ];
  return { lines, subtotal: lines.reduce((sum, l) => sum + l[3], 0) };
};

/* Marketplace and Network */
export const BOOKED = { number: 'JOB-1044', title: 'Drain camera inspection and cleaning', customer: 'Robin Sample', price: 35000 };
export const SERVICES: { trade: string; title: string; by: string; area: string; price: string }[] = [
  { trade: 'plumbing', title: BOOKED.title, by: 'Summit Plumbing', area: 'Lakeview', price: '$350.00' },
  { trade: 'electrical', title: 'Outlet and switch repair', by: 'Example Peak Electrical', area: 'Lakeview', price: '$145.00' },
  { trade: 'hvac', title: 'Heat pump assessment', by: 'Placeholder Climate', area: 'Old Mill', price: 'From $220.00' },
  { trade: 'roofing', title: 'Roof leak repair', by: 'Sample Ridge Roofing', area: 'Old Mill', price: 'From $450.00' },
  { trade: 'construction', title: 'Interior wall repair', by: 'Cedar and Beam Construction', area: 'Lakeview', price: 'Quote after a visit' },
  { trade: 'landscaping', title: 'Spring garden clean-up', by: 'Fictional Green Yards', area: 'Old Mill', price: 'From $180.00' },
];
export const OFFER = { title: 'Plumbing for a basement bathroom', by: 'Cedar and Beam Construction', area: 'Old Mill', price: 420000 };

/* What the visitor has done. One of each, so pressing a button twice can never create a second record. */
export interface Story {
  heard: number; time: (typeof TIMES)[number]; booked: boolean; status: JobStatus;
  query: string; needs: Need[]; supplier: string | null; shots: string[];
  vision: 'ask' | 'seen' | 'reviewed' | 'saved'; invoice: 'none' | 'draft' | 'approved';
  booking: 'browse' | 'asked' | 'accepted' | 'declined'; offer: 'open' | 'sent' | 'chosen'; referral: 'waiting' | 'accepted' | 'declined';
}
export const START: Story = { heard: 1, time: TIMES[0], booked: false, status: 'scheduled', query: '', needs: STORY_NEEDS, supplier: null, shots: [], vision: 'ask', invoice: 'none', booking: 'browse', offer: 'open', referral: 'waiting' };
const ORDER = ['receptionist', 'request', 'materials', 'camera', 'invoice'] as const;
export type Milestone = (typeof ORDER)[number];
/** A stop can be opened directly, skipped to or reloaded. Whatever the story needs by then counts as done, so no stop is ever empty. */
export function caughtUp(s: Story, past: (m: Milestone) => boolean): Story {
  const next = { ...s };
  if (past('receptionist')) next.heard = STORY_CALL.length;
  if (past('request')) next.booked = true;
  if (past('materials')) next.supplier ??= SUPPLIERS[0]!.id;
  if (past('camera')) { next.status = 'completed'; next.shots = s.shots.length ? s.shots : ['Before', 'Progress', 'After']; }
  return next;
}
/** The week's jobs, in the order of the day. Bob's job matches the drawings of the sink cabinet, which show a new drain and new valves. */
export const weekOf = (s: Story): DemoJob[] => {
  const [first, ...rest] = JOBS;
  return [
    { ...first!, title: 'Kitchen drain repair', materials: [['Drain trap kit', 1, 2360], ['Shut-off valve', 2, 1813]] },
    ...(s.booked ? [{ id: 'story', title: STORY.title, customer: STORY.customer, address: STORY.address, day: 1, time: s.time, status: s.status, priority: 'normal' as const, who: STORY.worker, hours: STORY.hours, notes: ['From a simulated call. The faucet drips into the sink.'], materials: s.needs.map(([id, n]): [string, number, number] => [`${MATERIALS[id].name}, ${MATERIALS[id].spec}`, n, MATERIALS[id].customer]) }] : []),
    ...rest,
    ...(s.booking === 'accepted' ? [{ id: 'booked', title: BOOKED.title, customer: BOOKED.customer, address: 'Lakeview, Sampleton', day: 3, time: '1:00 p.m.', status: 'scheduled' as const, priority: 'normal' as const, who: 'Sam Porter', hours: 2, notes: ['From a simulated marketplace request.'], materials: [] }] : []),
  ];
};
