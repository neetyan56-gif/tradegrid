import type { LabourCost } from './team';

/** The largest amount one line, invoice or expense may have, in cents. */
export const MAX_CENTS = 1_000_000_000;
export const MAX_LINES = 50;
export const COST_CATEGORIES = ['material', 'equipment', 'fuel', 'travel', 'permit', 'subcontractor', 'labor', 'other'] as const;
export type CostCategory = typeof COST_CATEGORIES[number];
export const LINE_KINDS = ['labour', 'material', 'charge'] as const;
export type LineKind = typeof LINE_KINDS[number];
export const PAYMENT_METHODS = ['cash', 'cheque', 'e_transfer', 'bank_transfer', 'card', 'other'] as const;
export type PaymentMethod = typeof PAYMENT_METHODS[number];
/** What people see. Overdue is worked out from the due date, never stored. */
export const INVOICE_STATES = ['draft', 'sent', 'partially_paid', 'paid', 'overdue', 'cancelled'] as const;
export type InvoiceState = typeof INVOICE_STATES[number];

export interface Expense {
  id: string; job_id: string; job_title: string; category: CostCategory; description: string | null; supplier: string | null;
  /** tax_cents is part of amount_cents. sell_cents is what the customer pays: for one unit of a material, else for the whole cost. */
  amount_cents: number; tax_cents: number; sell_cents: number | null; quantity: number | null; currency: string;
  created_at: string; receipt: number; unpriced: number; sample: number;
}
export interface ExpenseInput { jobId: string; category: CostCategory; description: string; supplier: string; date: string; amountCents: number; taxCents: number; chargeCents: number | null }
export interface ExpenseTotal { currency: string; cents: number; tax_cents: number }

export interface Tax { name: string; /** Thousandths of a percent: 13000 is 13%. */ rate: number }
export interface InvoiceLine { kind: LineKind; description: string; quantity: number; unitCents: number }
export interface InvoiceInput { work: string; notes: string; issueDate: string; dueDate: string; items: InvoiceLine[]; discountCents: number; discountRate: number | null; taxes: Tax[] }
export interface InvoiceRow {
  id: string; number: string; state: InvoiceState; currency: string; total_cents: number; paid_cents: number; customer_name: string; job_id: string; job_title: string;
  issue_date: string; due_date: string | null; sample: number;
}
export interface Party { name: string; company: string | null; email: string | null; phone: string | null; address: string | null; taxNumber: string | null }
export interface InvoicePayment { id: string; amount_cents: number; received_at: string; method: PaymentMethod | null; note: string | null; /** Written down here by the owner, so it can be taken back here. */ manual: number }
export interface InvoiceDetail {
  invoice: InvoiceRow & { job_number: number | null; customer_id: string; version: number; work: string | null; notes: string | null; subtotal_cents: number; tax_cents: number; discount_cents: number; discount_rate: number | null };
  items: InvoiceLine[]; taxes: Tax[]; payments: InvoicePayment[]; from: Party; to: Party; logo: string | null;
}
/** A starting point worked out from a job. A null price means nobody has decided it, so the owner has to. */
export interface InvoiceSuggestion {
  job: { id: string; number: number | null; title: string; customer_name: string };
  currency: string; existing: Pick<InvoiceRow, 'id' | 'number' | 'state'>[];
  draft: Omit<InvoiceInput, 'items'> & { items: (Omit<InvoiceLine, 'unitCents'> & { unitCents: number | null })[] };
  /** The AI Invoice Builder is on and can be tried here. */ canAssist: boolean; labourRateSet: boolean;
}
export interface BillingSettings { email: string; phone: string; address: string; taxNumber: string; labourRateCents: number | null; labourRateCurrency: string | null; taxes: Tax[]; termsDays: number; notes: string; logo: string | null }

export interface ReceiptReading { supplier: string; date: string; items: { name: string; cents: number }[]; taxCents: number; totalCents: number; category: CostCategory; /** What the reader is not sure of. */ unsure: ('supplier' | 'date' | 'taxCents' | 'totalCents')[] }
export interface ReceiptPaper { id: string; title: string; lines: [string, string][]; heading: string; date: string; footer: string }
/** papers: fictional receipts to try the demonstration with. reader is null where no reader is set up. */
export interface ReceiptSetup { reader: { simulated: boolean } | null; papers: ReceiptPaper[]; storage: boolean }

/** Whole-number division, rounding halves up. BigInt, because cents times thousandths outgrows what a number holds exactly. */
const divide = (a: bigint, b: bigint) => Number((a * 2n + b) / (b * 2n));
/** Quantities have at most three decimals. */
export const lineCents = (quantity: number, unitCents: number) => divide(BigInt(Math.round(quantity * 1000)) * BigInt(unitCents), 1000n);
export const rateCents = (cents: number, rate: number) => divide(BigInt(cents) * BigInt(rate), 100_000n);
const sum = (numbers: number[]) => numbers.reduce((a, b) => a + b, 0);

/**
 * Lines are rounded to the cent, then added. The discount comes off before tax. Each tax is worked out on that same amount, so taxes
 * are never charged on each other, and each is rounded by itself.
 */
export function invoiceTotals({ items, discountCents, discountRate, taxes }: Pick<InvoiceInput, 'discountCents' | 'discountRate' | 'taxes'> & { items: Pick<InvoiceLine, 'quantity' | 'unitCents'>[] }) {
  const lines = items.map(i => lineCents(i.quantity, i.unitCents));
  const itemsCents = sum(lines);
  const discount = discountRate === null ? discountCents : rateCents(itemsCents, discountRate);
  const subtotalCents = itemsCents - discount;
  const taxLines = taxes.map(t => ({ ...t, cents: rateCents(Math.max(subtotalCents, 0), t.rate) }));
  const taxCents = sum(taxLines.map(t => t.cents));
  return { lines, itemsCents, discountCents: discount, subtotalCents, taxes: taxLines, taxCents, totalCents: subtotalCents + taxCents };
}

export type ProfitGap = 'not_invoiced' | 'unpriced_materials' | 'no_hours' | 'nobody' | 'missing_rate' | 'currencies';
export interface JobProfit {
  currency: string;
  /** Sent invoices only. Tax is collected for the government, so revenue leaves it out. */
  revenue_cents: number; tax_cents: number; invoiced_cents: number; received_cents: number; outstanding_cents: number; drafts: number;
  materials_cents: number; unpriced: number;
  /** recorded: labour expenses. wages: worked out from hours and hourly pay when no labour expense exists. */
  labour: { source: 'recorded' | 'wages'; low_cents: number; high_cents: number } | null;
  other_cents: number;
  /** null while something important is missing; then `gaps` says what. */
  profit: { low_cents: number; high_cents: number; low_margin: number | null; high_margin: number | null } | null;
  gaps: ProfitGap[];
}
export function jobProfit(input: {
  currency: string; labour: LabourCost;
  invoices: { state: InvoiceState; subtotal_cents: number; tax_cents: number; total_cents: number; paid_cents: number; currency: string }[];
  costs: Pick<Expense, 'category' | 'amount_cents' | 'currency' | 'unpriced'>[];
}): JobProfit {
  const { currency } = input;
  const sent = input.invoices.filter(i => i.state !== 'draft' && i.state !== 'cancelled');
  const own = sent.filter(i => i.currency === currency);
  const costs = input.costs.filter(k => k.currency === currency);
  const spent = (match: (category: CostCategory) => boolean) => sum(costs.filter(k => match(k.category)).map(k => k.amount_cents));
  const recorded = spent(c => c === 'labor');
  const wages = input.labour.known && input.labour.currency === currency ? input.labour : null;
  const labour: JobProfit['labour'] = recorded ? { source: 'recorded', low_cents: recorded, high_cents: recorded } : wages && { source: 'wages', low_cents: wages.low_cents, high_cents: wages.high_cents };
  const unpriced = input.costs.filter(k => k.unpriced).length;
  const revenue = sum(own.map(i => i.subtotal_cents));
  const [materials, other] = [spent(c => c === 'material'), spent(c => c !== 'material' && c !== 'labor')];
  const mixed = own.length < sent.length || costs.length < input.costs.length || (!labour && input.labour.known);
  const gaps: ProfitGap[] = [
    ...(sent.length ? [] : ['not_invoiced' as const]), ...(unpriced ? ['unpriced_materials' as const] : []),
    ...(labour || input.labour.known || input.labour.reason === 'currencies' ? [] : [input.labour.reason]),
    ...(mixed || (!labour && !input.labour.known && input.labour.reason === 'currencies') ? ['currencies' as const] : []),
  ];
  const profit = (wage: number) => revenue - materials - other - wage;
  const margin = (cents: number) => (revenue > 0 ? Math.round(cents / revenue * 1000) / 10 : null);
  const [low, high] = labour ? [profit(labour.high_cents), profit(labour.low_cents)] : [0, 0];
  return {
    currency, revenue_cents: revenue, tax_cents: sum(own.map(i => i.tax_cents)), invoiced_cents: sum(own.map(i => i.total_cents)), received_cents: sum(own.map(i => i.paid_cents)),
    outstanding_cents: sum(own.map(i => Math.max(i.total_cents - i.paid_cents, 0))), drafts: input.invoices.filter(i => i.state === 'draft').length,
    materials_cents: materials, unpriced, labour, other_cents: other,
    profit: gaps.length ? null : { low_cents: low, high_cents: high, low_margin: margin(low), high_margin: margin(high) }, gaps,
  };
}

/** One spreadsheet cell. A leading = + - @ would run as a formula in a spreadsheet, so text gets an apostrophe in front. */
export const csvCell = (value: string | number | null) => {
  const text = typeof value === 'string' && /^[=+\-@\t\r]/.test(value) ? `'${value}` : String(value ?? '');
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};
