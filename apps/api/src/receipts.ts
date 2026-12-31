import { addDays, type ReceiptPaper, type ReceiptReading } from '@tradegrid/shared';
import type { Env } from './env';
import { sampleDataAllowed } from './sample';

/** What any receipt-reading service has to do. A real one would take the picture's bytes instead of a paper's id. */
export interface ReceiptReader { simulated: boolean; read(receipt: { paperId: string; today: string }): Promise<ReceiptReading | null> }

/** Invented shops and prices. */
export const PAPERS = (today: string): ReceiptPaper[] => [
  { id: 'parts', title: 'Plumbing parts', heading: 'Sampleton Pipe Supply', date: addDays(today, -1), lines: [['Ball valve 1/2 in x 2', '29.00'], ['PEX pipe 10 ft', '18.75'], ['Thread tape', '3.25'], ['Subtotal', '51.00'], ['HST 13%', '6.63'], ['TOTAL', '57.63']], footer: 'Thank you' },
  { id: 'fuel', title: 'Fuel', heading: 'Made-Up Gas Bar', date: addDays(today, -2), lines: [['Regular 41.2 L', '56.51'], ['HST 13%', '7.35'], ['TOTAL', '63.86']], footer: 'Pump 4' },
  { id: 'faded', title: 'Faded tool rental', heading: 'Placeholder Tool Rental', date: addDays(today, -4), lines: [['Drain camera, half day', '85.00'], ['HST 13%', '11.05'], ['TOTAL', '96.05']], footer: 'Faded print' },
];
/** Prepared answers for the papers above, one with a mistake to find. No picture is looked at and nothing leaves the server. */
const demonstration: ReceiptReader = {
  simulated: true,
  async read({ paperId, today }) {
    const date = PAPERS(today).find(p => p.id === paperId)?.date;
    if (!date) return null;
    return {
      parts: { supplier: 'Sampleton Pipe Supply', date, items: [{ name: 'Ball valve 1/2 in x 2', cents: 2900 }, { name: 'PEX pipe 10 ft', cents: 1875 }, { name: 'Thread tape', cents: 325 }], taxCents: 663, totalCents: 5763, category: 'material', unsure: [] },
      fuel: { supplier: 'Made-Up Gas Bar', date, items: [{ name: 'Regular 41.2 L', cents: 5651 }], taxCents: 735, totalCents: 6386, category: 'fuel', unsure: [] },
      faded: { supplier: 'Placeholder Tool Rental', date, items: [{ name: 'Drain camera, half day', cents: 8500 }], taxCents: 1105, totalCents: 9005, category: 'equipment', unsure: ['totalCents'] },
    }[paperId as 'parts'] as ReceiptReading;
  },
};
/** No receipt-reading service is approved, so there is only the demonstration, and only where sample data may exist. */
export const receiptReader = (env: Env['Bindings']): ReceiptReader | null => (sampleDataAllowed(env.APP_ORIGIN) ? demonstration : null);
