import type { CostCategory, InvoiceState, JobPriority, JobStatus, Period, PhotoCategory } from '@tradegrid/shared';
import { parseTime } from '@tradegrid/shared';

export const money = (cents: number, currency: string) => new Intl.NumberFormat('en-CA', { style: 'currency', currency, currencyDisplay: 'narrowSymbol', minimumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);
/** Always with cents, for invoices and forms. */
export const exact = (cents: number, currency: string) => new Intl.NumberFormat('en-CA', { style: 'currency', currency, currencyDisplay: 'narrowSymbol' }).format(cents / 100);
/** Typed dollars to cents, or null when it is not an amount. */
export const toCents = (text: string) => (/^\d+(\.\d{1,2})?$/.test(text.trim()) ? Math.round(Number(text) * 100) : null);
/** A typed percentage to thousandths of a percent, or null when it is not one. */
export const toRate = (text: string) => (/^\d+(\.\d{1,3})?$/.test(text.trim()) ? Math.round(Number(text) * 1000) : null);
const show = (at: number, timeZone: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-CA', { timeZone, ...options }).format(at);
/** An instant, shown on the business's clock. */
export const day = (value: string, timezone: string) => show(parseTime(value), timezone, { weekday: 'short', month: 'short', day: 'numeric' });
export const clock = (value: string, timezone: string) => show(parseTime(value), timezone, { hour: 'numeric', minute: '2-digit' });
export const dayAndTime = (value: string, timezone: string) => `${day(value, timezone)}, ${clock(value, timezone)}`;
export const fullDate = (value: string, timezone: string) => show(parseTime(value), timezone, { month: 'long', day: 'numeric', year: 'numeric' });
/** A calendar date such as 2027-01-15, which has no time zone. */
export const dateLabel = (date: string, options: Intl.DateTimeFormatOptions = { weekday: 'long', month: 'long', day: 'numeric' }) => show(Date.parse(`${date}T00:00:00Z`), 'UTC', options);
export const plural = (n: number, word: string) => `${n.toLocaleString('en-CA')} ${word}${n === 1 ? '' : 's'}`;
export const hoursLabel = (minutes: number | null) => (minutes === null ? 'Not set' : plural(minutes / 60, 'hour'));
export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]!.toUpperCase()).join('');

export const STATUS_LABEL: Record<JobStatus, string> = { new_request: 'New request', scheduled: 'Scheduled', in_progress: 'In progress', on_hold: 'On hold', completed: 'Completed', cancelled: 'Cancelled' };
export const PRIORITY_LABEL: Record<JobPriority, string> = { low: 'Low', normal: 'Normal', high: 'High', urgent: 'Urgent' };
export const PERIOD_LABEL: Record<Period, string> = { today: 'Today', '7d': 'Last 7 days', '30d': 'Last 30 days', month: 'This month' };
export const PHOTO_LABEL: Record<PhotoCategory, string> = { before: 'Before', progress: 'Progress', after: 'After', issue: 'Issue', inspection: 'Inspection', materials: 'Materials', other: 'Other' };
export const COST_LABEL: Record<CostCategory, string> = { material: 'Materials', equipment: 'Equipment', fuel: 'Fuel', travel: 'Travel', permit: 'Permits', subcontractor: 'Subcontractors', labor: 'Labour', other: 'Other' };
export const INVOICE_LABEL: Record<InvoiceState, string> = { draft: 'Draft', sent: 'Sent', partially_paid: 'Partially paid', paid: 'Paid', overdue: 'Overdue', cancelled: 'Cancelled' };
