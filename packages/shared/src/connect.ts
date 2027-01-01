import type { DayHours } from './intelligence';
import { withoutContacts } from './intelligence';

/* Marketplace and Network. Everything here runs on staging only, with fictional businesses and customers. */

/** What each industry covers. The services are also the filter inside that industry and the choices for a listing. */
export const TRADE_GUIDE: Record<string, { name: string; about: string; services: string[] }> = {
  plumbing: { name: 'Plumbing', about: 'Leaks, drains, fixtures and water heaters, from a dripping tap to a full bathroom.', services: ['Leak repair', 'Drain cleaning', 'Water heaters', 'Fixtures and faucets', 'Bathroom plumbing'] },
  electrical: { name: 'Electrical', about: 'Wiring, panels, lighting and chargers, for repairs and new installations.', services: ['Panel upgrades', 'Lighting', 'EV chargers', 'Outlets and switches', 'Rewiring'] },
  hvac: { name: 'HVAC', about: 'Heating, cooling and ventilation: repairs, tune-ups and new systems.', services: ['Furnace repair', 'Air conditioning', 'Heat pumps', 'Duct work', 'Seasonal tune-up'] },
  roofing: { name: 'Roofing', about: 'Roof repairs, replacements, gutters and flashing, for flat and pitched roofs.', services: ['Leak repair', 'Roof replacement', 'Gutters', 'Flashing', 'Roof inspection'] },
  construction: { name: 'Construction', about: 'Renovations, framing, drywall and decks, as a whole project or one part of it.', services: ['Renovations', 'Framing', 'Drywall', 'Decks and stairs', 'Interior finishing'] },
  landscaping: { name: 'Landscaping', about: 'Lawns, planting, paving and drainage, once or through the whole season.', services: ['Lawn care', 'Paving and patios', 'Planting', 'Drainage', 'Tree and hedge care'] },
};
/** The pictures a listing or project may use. All are the credited photographs of the public site. No company or customer photo is ever offered. */
export const LISTING_PICTURES: Record<string, string[]> = {
  plumbing: ['valves', 'pumps'], electrical: ['switchgear'], hvac: ['condensers'], roofing: ['tiles', 'shingles', 'underlay'], construction: ['framing', 'drywall', 'joists', 'chisel', 'tool-belt'], landscaping: ['garden', 'pavers', 'pavers-close'],
};
export const ALL_PICTURES = Object.values(LISTING_PICTURES).flat();

export const AVAILABILITY = ['open', 'limited', 'full'] as const;
export type OpenForWork = typeof AVAILABILITY[number];
export const COLLABORATION = ['subcontract', 'hire', 'referrals', 'large_projects', 'equipment'] as const;
export type Collaboration = typeof COLLABORATION[number];
export const CONTACT_WAYS = ['requests', 'messages', 'both'] as const;
export type ContactWay = typeof CONTACT_WAYS[number];
export interface PortfolioProject { title: string; text: string; picture: string | null }
/** The whole of what others can see about a business. A field that is not here cannot be shown: the API reads and writes only these. */
export interface PublicProfile {
  name: string; tradeId: string; description: string; services: string[]; areas: string[]; hours: (DayHours | null)[];
  portfolio: PortfolioProject[]; contact: ContactWay; collaboration: Collaboration[]; availability: OpenForWork; availabilityNote: string;
}
export type Relation = 'none' | 'sent' | 'received' | 'connected' | 'declined';
export interface BusinessCard extends Pick<PublicProfile, 'name' | 'tradeId' | 'description' | 'services' | 'areas' | 'collaboration' | 'availability'> {
  id: string; listings: number; mine: number; fictional: number; saved: number; relation: Relation;
}
export interface BusinessPage { business: BusinessCard; profile: PublicProfile; logo: string | null; listings: ListingCard[]; opportunities: OpportunityRow[] }
export interface OwnProfile { id: string; profile: PublicProfile; /** false until the owner saved one: profile is then only a proposal. */ saved: boolean; published: number; logo: string | null; canUseLogo: boolean }

export const PRICINGS = ['fixed', 'from', 'quote'] as const;
export type Pricing = typeof PRICINGS[number];
export const LISTING_STATUSES = ['draft', 'active', 'inactive', 'archived'] as const;
export type ListingStatus = typeof LISTING_STATUSES[number];
export interface ListingInput { title: string; description: string; tradeId: string; service: string; picture: string | null; area: string; pricing: Pricing; priceCents: number | null; availability: string }
export interface Listing { id: string; title: string; description: string; trade_id: string; service: string; picture: string | null; area: string; pricing: Pricing; price_cents: number | null; currency: string; availability: string; status: ListingStatus; sample: number }
export interface ListingCard extends Omit<Listing, 'status'> { business_id: string; business_name: string; mine: number; fictional: number; business_availability: OpenForWork }

/* Commission. Whole cents only. */
export const COMMISSION_BPS = 500;
/** Half a cent rounds up. The two parts always add up to the price. */
export function commissionOn(cents: number, bps = COMMISSION_BPS) {
  const commission = Math.floor((cents * bps + 5000) / 10_000);
  return { gross: cents, commission, net: cents - commission };
}

/** Invented people. A request can only come from one of them, so no real customer can be entered here. */
export const DEMO_CUSTOMERS = [
  { name: 'Robin Sample', phone: '416-555-0161', email: 'robin.sample@example.com' },
  { name: 'Ines Example', phone: '416-555-0162', email: 'ines.example@example.com' },
  { name: 'Theo Placeholder', phone: '416-555-0163', email: 'theo.placeholder@example.com' },
] as const;
export const BOOKING_STATUSES = ['requested', 'accepted', 'declined', 'withdrawn'] as const;
export type BookingStatus = typeof BOOKING_STATUSES[number];
export interface ServiceRequest {
  id: string; listing_title: string; trade_id: string; business_id: string; business_name: string; fictional: number; customer_name: string; description: string; area: string; preferred: { date: string; time: string } | null;
  status: BookingStatus; created_at: string; pricing: Pricing; quoted_cents: number | null; currency: string; request_id: string; job_id: string | null; /** Only for the owner of the business that does the work. */ money: { gross: number; commission: number; net: number } | null;
}
export interface ServiceRequests { received: ServiceRequest[]; sent: ServiceRequest[] }

/* Network */
export type ConnectionAction = 'accept' | 'decline' | 'withdraw' | 'remove';
export interface ConnectionRow { id: string; business: BusinessCard; relation: Exclude<Relation, 'none'>; note: string | null; created_at: string }
export interface SuggestedBusiness extends BusinessCard { reason: string }
export interface NetworkInfo { connections: ConnectionRow[]; suggestions: SuggestedBusiness[]; waiting: { referrals: number; interests: number; messages: number }; blocked: { id: string; name: string }[] }

export interface OpportunityInput { title: string; tradeId: string; description: string; requirements: string; area: string; startDate: string | null; endDate: string | null; budgetMinCents: number | null; budgetMaxCents: number | null }
export const INTEREST_STATUSES = ['sent', 'chosen', 'declined', 'withdrawn'] as const;
export type InterestStatus = typeof INTEREST_STATUSES[number];
export interface InterestRow { id: string; business_id: string; business_name: string; trade_id: string; fictional: number; note: string; status: InterestStatus; created_at: string }
export interface OpportunityRow {
  id: string; title: string; trade_id: string; description: string; requirements: string | null; area: string; start_date: string | null; end_date: string | null; budget_min_cents: number | null; budget_max_cents: number | null; currency: string;
  status: 'open' | 'filled' | 'closed'; created_at: string; business_id: string; business_name: string; mine: number; fictional: number;
  /** What this business answered. */ my_interest: { id: string; status: InterestStatus } | null; /** Only for the business that posted it. */ interests: InterestRow[] | null;
}

export const REFERRAL_STATUSES = ['draft', 'sent', 'accepted', 'declined', 'withdrawn'] as const;
export type ReferralStatus = typeof REFERRAL_STATUSES[number];
export type ReferralAction = 'send' | 'accept' | 'decline' | 'withdraw';
export interface ReferralInput { businessId: string; tradeId: string; summary: string; area: string; customerAgreed: boolean; requestId: string | null }
export interface ReferralRow { id: string; direction: 'out' | 'in'; business_id: string; business_name: string; fictional: number; trade_id: string; summary: string; area: string; status: ReferralStatus; created_at: string; /** The request it became, for the receiving business only. */ request_id: string | null; job_id: string | null }

export interface ConversationRow { id: string; business: { id: string; name: string; tradeId: string }; fictional: number; last: string; last_at: string; unread: number; open: boolean }
export interface ConversationMessage { id: string; mine: number; body: string; created_at: string; about: { kind: 'opportunity' | 'referral'; label: string } | null }
export interface Conversation { row: ConversationRow; messages: ConversationMessage[] }
export const REPORT_REASONS = { spam: 'Spam or advertising', rude: 'Rude or threatening', misleading: 'Misleading profile or offer', private: 'Shares someone’s private details' } as const;
export type ReportReason = keyof typeof REPORT_REASONS;

/** Every figure is counted from saved records. */
export interface Growth {
  currency: string; listings: { active: number; total: number }; requests: { total: number; waiting: number; accepted: number; jobs: number }; referrals: { received: number; waiting: number; sent: number; accepted: number };
  connections: number; invitations: number; opportunities: { open: number; posted: number; interested: number; chosen: number }; commission: { gross: number; commission: number; net: number; count: number; unpriced: number; otherCurrencies: boolean }; published: number; hasProfile: boolean;
}

const PLACE = /\b\d+[A-Za-z]? (?:[A-Z][\w’'-]+ ){1,3}(?:Street|St|Avenue|Ave|Road|Rd|Lane|Ln|Drive|Dr|Court|Ct|Crescent|Cres|Boulevard|Blvd|Way|Place)\b|\b\d+ [a-z]+ (?:street|avenue|crescent|boulevard)\b|\b[A-Za-z]\d[A-Za-z] ?\d[A-Za-z]\d\b/;
/**
 * What in a text would identify or locate a customer. Used on everything that leaves one business for another.
 * shortcut: finds the usual forms of phone numbers, emails, links, streets and postal codes, not names. Add a review step before real businesses use this.
 */
export const privateDetail = (text: string) => (withoutContacts(text) !== text ? 'a phone number, email address or link' : PLACE.test(text) ? 'a street address' : null);
