import { sql, type SQL } from 'drizzle-orm';
import { addDays, assess, COMMISSION_BPS, DEMO_CUSTOMERS, LISTING_PICTURES, TRADE_GUIDE, type Collaboration, type OpenForWork, type Pricing, type PublicProfile, type RequestDetails } from '@tradegrid/shared';

/* The fictional side of Marketplace and Network. Every business, place and person is invented, and belongs to one workspace only. */

type Offer = [title: string, service: string, pricing: Pricing, cents: number | null, text: string, picture?: string | null];
type Firm = { name: string; trade: string; about: string; areas: string[]; collaboration: Collaboration[]; availability?: OpenForWork; note?: string; late?: boolean; projects: [string, string, string | null][]; offers: Offer[] };
const FIRMS: Firm[] = [
  { name: 'Quayside Plumbing', trade: 'plumbing', about: 'A four-person crew for leaks, drains and water heaters. We keep common parts in the van, so most repairs take one visit.', areas: ['Sampleton North', 'Lakeview'], collaboration: ['referrals', 'subcontract'], note: 'Usually free within two days', projects: [['Shut-off valves in an older house', 'Replaced seized valves on every floor, so the water can be turned off room by room.', 'valves']],
    offers: [['Leak find and repair', 'Leak repair', 'from', 18000, 'We find the leak, repair it and check the pressure. Parts over $50 are agreed with you first.', 'valves'], ['Water heater replacement', 'Water heaters', 'quote', null, 'Removal of the old tank, a new one of the right size, and a walk through how it works.', 'pumps']] },
  { name: 'Clearwater Drain Co', trade: 'plumbing', about: 'Drains and pumps only, for houses and small buildings. We show you what the camera saw.', areas: ['Harbourside', 'Old Mill'], collaboration: ['subcontract', 'large_projects'], late: true, projects: [['Pump room for a small apartment block', 'New pipework and two pumps, fitted while the building stayed in use.', 'pumps']],
    offers: [['Drain cleaning', 'Drain cleaning', 'fixed', 20000, 'One blocked drain, cleared and rinsed through, with a look at why it blocked.', 'pumps'], ['Bathroom rough-in', 'Bathroom plumbing', 'quote', null, 'Supply and waste lines for a new bathroom, ready for the tiler.', 'valves']] },
  { name: 'Bright Harbour Electric', trade: 'electrical', about: 'Panels, chargers and careful fault finding. Two crews, one for houses and one for shops.', areas: ['Harbourside', 'Sampleton North'], collaboration: ['subcontract', 'referrals'], projects: [['Panel room clean-up', 'Relabelled and re-terminated a crowded switch room over one weekend.', 'switchgear']],
    offers: [['EV charger installation', 'EV chargers', 'from', 65000, 'A wall charger on its own circuit, tested with your car before we leave.', null], ['Outlet and switch repair', 'Outlets and switches', 'fixed', 14500, 'Up to three outlets or switches, made safe and tested.', 'switchgear']] },
  { name: 'Copperline Electrical', trade: 'electrical', about: 'Rewiring and lighting for renovations. We work clean and finish on the agreed day.', areas: ['Old Mill', 'Lakeview'], collaboration: ['large_projects', 'hire'], availability: 'limited', note: 'Booking about three weeks ahead', projects: [],
    offers: [['Kitchen lighting plan', 'Lighting', 'from', 32000, 'A plan for task and ceiling lights, then the wiring and fitting.', null], ['Full house rewire', 'Rewiring', 'quote', null, 'New wiring, one floor at a time, so you can stay in the house.', 'switchgear']] },
  { name: 'Northwind Heating and Air', trade: 'hvac', about: 'Furnaces, heat pumps and air conditioning. We measure first and recommend second.', areas: ['Sampleton North', 'Old Mill'], collaboration: ['referrals', 'hire'], projects: [['Twin condensers for a workshop', 'Two outdoor units on one base, set low to keep the noise away from the neighbours.', 'condensers']],
    offers: [['Furnace tune-up', 'Seasonal tune-up', 'fixed', 15900, 'Cleaning, filter change and a full check before the cold arrives.', null], ['Heat pump assessment', 'Heat pumps', 'from', 22000, 'We measure the house and tell you plainly if a heat pump suits it.', 'condensers']] },
  { name: 'Evergreen Climate', trade: 'hvac', about: 'Ducts and ventilation for homes and small offices, by a family crew of three.', areas: ['Lakeview', 'Harbourside'], collaboration: ['subcontract', 'referrals'], projects: [],
    offers: [['Duct cleaning and sealing', 'Duct work', 'from', 38000, 'Every run cleaned, then leaks sealed and airflow measured again.', null], ['Air conditioner repair', 'Air conditioning', 'quote', null, 'We find out why it is not cooling and give you a price before the repair.', 'condensers']] },
  { name: 'Stonebridge Roofing', trade: 'roofing', about: 'Tile and shingle roofs, repaired where possible and replaced when it makes sense.', areas: ['Old Mill', 'Sampleton North'], collaboration: ['large_projects', 'referrals'], projects: [['Curved tiles on a new frame', 'A full tile roof on fresh battens, laid by a crew of three.', 'tiles'], ['Valley repair', 'New underlay and flashing where two roof slopes meet.', 'underlay']],
    offers: [['Roof inspection', 'Roof inspection', 'fixed', 22500, 'A close look from the roof and the attic, with photos and a written summary.', 'tiles'], ['Roof leak repair', 'Leak repair', 'from', 45000, 'We find where the water gets in and repair that part of the roof.', 'underlay']] },
  { name: 'Ridgeline Roof and Gutter', trade: 'roofing', about: 'Shingle replacement and gutters, with the garden protected and every nail picked up.', areas: ['Lakeview', 'Harbourside'], collaboration: ['subcontract', 'equipment'], availability: 'full', note: 'Full until spring', projects: [['Old shingles down to the wood', 'Stripped two layers and replaced soft boards before the new roof.', 'shingles']],
    offers: [['Gutter replacement', 'Gutters', 'from', 60000, 'New gutters and downspouts, measured on site and fitted in a day.', 'shingles']] },
  { name: 'Cedar and Beam Construction', trade: 'construction', about: 'Renovations run by one site lead from start to finish. We bring in trades we know for plumbing and electrical work.', areas: ['Sampleton North', 'Old Mill', 'Lakeview'], collaboration: ['hire', 'large_projects', 'referrals'], projects: [['Roof trusses for a house extension', 'Framed in four days, ready for the roofer.', 'framing'], ['Ceilings after insulation', 'Drywall on an insulated ceiling, taped and sanded.', 'drywall']],
    offers: [['Basement renovation', 'Renovations', 'quote', null, 'Framing, drywall, floors and trim, with one person to call from start to finish.', 'framing'], ['Drywall repair', 'Drywall', 'from', 28000, 'Holes and cracks closed, taped and sanded, ready for paint.', 'drywall']] },
  { name: 'Foundry Lane Builders', trade: 'construction', about: 'Timber work: decks, stairs and careful repairs to older houses.', areas: ['Harbourside'], collaboration: ['subcontract', 'hire', 'equipment'], projects: [['Replacement post for a timber porch', 'Cut and fitted by hand to match the three that remained.', 'chisel']],
    offers: [['Deck repair', 'Decks and stairs', 'from', 54000, 'Loose boards, steps and railings made safe, in matching timber.', 'chisel'], ['Floor joist repair', 'Framing', 'quote', null, 'Soft or cut joists strengthened or replaced from below.', 'joists']] },
  { name: 'Greenhollow Landscapes', trade: 'landscaping', about: 'Gardens planned for the third summer, not the first photo. Planting, paving and the drainage nobody sees.', areas: ['Lakeview', 'Sampleton North'], collaboration: ['referrals', 'large_projects'], projects: [['Round lawn with a stone path', 'A small back garden with a pond, a path and beds that need little water.', 'garden']],
    offers: [['Garden bed refresh', 'Planting', 'from', 24000, 'Old growth out, soil improved, new plants and fresh mulch in.', 'garden'], ['Weekly lawn care', 'Lawn care', 'fixed', 6500, 'Cut, edge and clear for a lawn of ordinary size, price for each visit.', null]] },
  { name: 'Paverworks Studio', trade: 'landscaping', about: 'Patios, paths and driveways in brick and stone, laid on a base that does not move.', areas: ['Old Mill', 'Harbourside'], collaboration: ['subcontract', 'equipment'], projects: [['Brick walk along string lines', 'A long public path in two colours of brick.', 'pavers'], ['Edge detail', 'Each row pressed in by hand and checked against the line.', 'pavers-close']],
    offers: [['Brick patio', 'Paving and patios', 'from', 380000, 'Dig, base, sand and brick for a patio of about twenty square metres.', 'pavers'], ['Yard drainage', 'Drainage', 'quote', null, 'We find where the water stands and lead it away from the house.', 'pavers-close']] },
];
const WEEK = (late?: boolean) => [0, 1, 2, 3, 4, 5, 6].map(d => (d < 5 ? { from: '08:00', to: late ? '19:00' : '17:00' } : d === 5 && late ? { from: '09:00', to: '13:00' } : null));
const OWN_PROFILE = (name: string, trade: string): PublicProfile => ({
  name, tradeId: trade, description: 'A fictional public profile for demonstrations. Edit it to see how your own would look.', services: TRADE_GUIDE[trade]!.services.slice(0, 3), areas: ['Sampleton North', 'Lakeview'], hours: WEEK(),
  portfolio: [{ title: 'Example project', text: 'A short description of finished work goes here.', picture: LISTING_PICTURES[trade]![0]! }], contact: 'both', collaboration: ['referrals', 'hire'], availability: 'open', availabilityNote: '',
});
/** [who posts it, trade needed, title, description, requirements, area, first day, last day, lowest and highest budget] */
const WORK: [number, string, string, string, string, string, number, number, number | null, number | null][] = [
  [8, 'plumbing', 'Plumber for a basement bathroom', 'We are finishing a basement and need a plumber for the rough-in, then the fixtures two weeks later.', 'Your own tools. Work starts at 8 in the morning.', 'Sampleton North', 9, 24, 280000, 360000],
  [8, 'electrical', 'Electrician for the same basement', 'New circuits for a basement with one bedroom and a bathroom, plus lights and outlets after drywall.', 'You arrange the inspection for your part.', 'Sampleton North', 11, 26, 240000, 320000],
  [9, 'roofing', 'Roofer for a small porch roof', 'The timber frame will be ready. We need the underlay, shingles and flashing done in two days.', '', 'Harbourside', 14, 16, 150000, 210000],
  [11, 'construction', 'Carpenter for a garden pergola', 'A cedar pergola over a new patio. Footings are in, drawings are ready.', 'Experience with exposed timber joints.', 'Old Mill', 18, 22, null, null],
  [4, 'hvac', 'Extra hands for furnace season', 'Four weeks of tune-ups. We plan the visits, you bring a van and your experience.', 'Two weeks at least.', 'Sampleton North', 6, 34, 420000, 600000],
  [10, 'landscaping', 'Mower crew for two properties', 'Weekly cutting on two larger lawns while our crew is on a big project.', '', 'Lakeview', 5, 60, 90000, 120000],
];

export const businessKey = (workspaceId: string, n: number | string) => `sample-${workspaceId}-business-${n}`;
type Insert = (table: string, columns: string[], rows: unknown[][]) => SQL;
export function networkData(o: { workspaceId: string; name: string; trade: string; currency: string; timezone: string; today: string; user: string; at: (day: number, time?: string) => string; insert: Insert }): SQL[] {
  const { workspaceId: me, trade, currency, today, user, at, insert } = o;
  const key = (kind: string, n: number | string) => `sample-${me}-${kind}-${n}`;
  const firm = (i: number) => businessKey(me, i + 1);
  const firmOf = (wanted: (f: Firm) => boolean, skip = 0) => FIRMS.map((f, i) => ({ f, i })).filter(x => wanted(x.f))[skip]!.i;
  // Who plays which part depends on the owner's own trade, so the story always makes sense.
  const others = FIRMS.map((_, i) => i).filter(i => FIRMS[i]!.trade !== trade);
  const referrer = trade === 'hvac' ? firmOf(f => f.trade === 'plumbing') : firmOf(f => f.trade === 'hvac');
  const builder = trade === 'construction' ? firmOf(f => f.trade === 'landscaping') : firmOf(f => f.trade === 'construction');
  const [invite, asked] = others.filter(i => i !== referrer && i !== builder);
  const needed = trade === 'electrical' ? 'plumbing' : 'electrical';
  const helpers = [firmOf(f => f.trade === needed), firmOf(f => f.trade === needed, 1)];
  const [first, second, third] = TRADE_GUIDE[trade]!.services as [string, string, string];
  const picture = (t: string, i: number) => LISTING_PICTURES[t]![i % LISTING_PICTURES[t]!.length];
  const own: Offer[] = [[`${first} visit`, first, 'fixed', 20000, 'A fictional service for demonstrations: one visit, a clear price and a tidy finish.'], [second, second, 'from', 35000, 'A fictional service with a starting price. The final price is agreed before work starts.'], [`${third} quote`, third, 'quote', null, 'A fictional service that always needs a look first, so customers ask for a quote.']];
  const listing = (id: string, workspace: string, t: string, [title, service, pricing, cents, text, own]: Offer, area: string, i: number) => [id, workspace, title, text, cents, currency, 'published', t, service, own === undefined ? picture(t, i) : own, area, pricing, 'Weekdays', at(-20, '09:00')];
  const sentTo = others.find(i => FIRMS[i]!.availability !== 'full' && i !== referrer)!;
  const [robin, ines, theo] = DEMO_CUSTOMERS;
  // [number, workspace, listing id, offer, customer, words, area, days ahead, status, agreed]
  const bookings: [number, string, string, Offer, typeof DEMO_CUSTOMERS[number], string, string, number, string, number | null][] = [
    [1, me, key('listing', 1), own[0]!, robin, 'We need this looked at before guests arrive next week. Mornings are best for us.', 'Sampleton North', 4, 'requested', null],
    [2, me, key('listing', 3), own[2]!, ines, 'We would like a price for a larger job in an older house. No rush, any day works.', 'Lakeview', 8, 'requested', null],
    [3, me, key('listing', 1), own[0]!, theo, 'A small job that has waited long enough. Please bring what you need in one visit.', 'Lakeview', 6, 'accepted', 20000],
    [4, firm(sentTo), key('listing', `b${sentTo + 1}-1`), FIRMS[sentTo]!.offers[0]!, robin, 'Could you have a look at this in the next two weeks? Afternoons suit us.', 'Sampleton North', 10, 'requested', null],
  ];
  const requestId = (workspace: string, n: number | string) => `sample-${workspace}-request-market-${n}`;
  const chat = firm(builder);
  const [a, b] = [me, chat].sort() as [string, string];
  const trades = (t: string) => (t === 'hvac' ? 'HVAC' : t);
  return [
    insert('workspaces', ['id', 'name', 'trade_id', 'timezone', 'currency'], FIRMS.map((f, i) => [firm(i), f.name, f.trade, o.timezone, currency])),
    insert('business_profiles', ['id', 'workspace_id', 'public_name', 'published', 'demo_for', 'public_json'], FIRMS.map((f, i) => [firm(i), firm(i), f.name, 0, me, JSON.stringify({
      name: f.name, tradeId: f.trade, description: f.about, services: f.offers.map(x => x[1]), areas: f.areas, hours: WEEK(f.late), portfolio: f.projects.map(([title, text, p]) => ({ title, text, picture: p })), contact: 'both', collaboration: f.collaboration, availability: f.availability ?? 'open', availabilityNote: f.note ?? '',
    } satisfies PublicProfile)])),
    // Only when the owner has not written one. A profile someone saved is never touched.
    sql`UPDATE business_profiles SET public_json = ${JSON.stringify(OWN_PROFILE(o.name, trade))} WHERE workspace_id = ${me} AND public_json IS NULL`,
    insert('listings', ['id', 'workspace_id', 'title', 'description', 'price_cents', 'currency', 'status', 'trade_id', 'service', 'picture', 'area', 'pricing', 'availability', 'created_at'], [
      ...FIRMS.flatMap((f, i) => f.offers.map((offer, n) => listing(key('listing', `b${i + 1}-${n + 1}`), firm(i), f.trade, offer, f.areas.join(', '), i + n))),
      ...own.map((offer, n) => listing(key('listing', n + 1), me, trade, offer, 'Sampleton North, Lakeview', n)),
    ]),
    insert('requests', ['id', 'workspace_id', 'source', 'source_event_key', 'description', 'status', 'urgent', 'details_json', 'created_at'], bookings.map(([n, workspace, , [title], customer, words, area, day]) => [requestId(workspace, n), workspace, 'marketplace', key('booking', n), words, 'needs_review', 0, JSON.stringify({
      ...customer, address: null, service: title, offered: true, inArea: null, ...assess(words), preferred: { date: addDays(today, day), time: '10:00' }, summary: `${title} in ${area}`,
    } satisfies RequestDetails), at(-n, '11:00')])),
    insert('bookings', ['id', 'workspace_id', 'listing_id', 'consumer_user_id', 'request_id', 'status', 'requested_start', 'agreed_amount_cents', 'currency', 'commission_bps', 'customer_name', 'requested_by', 'pricing', 'quoted_cents', 'created_at'], bookings.map(([n, workspace, id, [, , pricing, cents], customer, , , day, status, agreed]) => [key('booking', n), workspace, id, user, requestId(workspace, n), status, `${addDays(today, day)}T10:00`, agreed, currency, COMMISSION_BPS, customer.name, me, pricing, cents, at(-n, '11:00')])),
    insert('network_connections', ['id', 'workspace_id', 'target_workspace_id', 'status', 'note', 'created_at'], [
      [key('connection', 1), me, chat, 'accepted', null, at(-15)], [key('connection', 2), firm(referrer), me, 'accepted', null, at(-12)],
      [key('connection', 3), firm(invite!), me, 'pending', 'We often get asked for work we do not do. It would be good to know someone for it.', at(-2)], [key('connection', 4), me, firm(asked!), 'pending', 'Happy to send customers your way.', at(-1)],
    ]),
    insert('referrals', ['id', 'workspace_id', 'target_workspace_id', 'shared_summary', 'consent_at', 'status', 'trade_id', 'area', 'created_at'], [
      [key('referral', 1), firm(referrer), me, `During our visit the customer asked for help with ${trades(trade)} work as well: ${first.toLowerCase()} in a two-storey house. They agreed that we pass this on.`, at(-1), 'sent', trade, 'Sampleton North', at(-1)],
      [key('referral', 2), me, chat, 'A customer wants more done than we offer and is looking for a company that plans the whole project.', at(-6), 'accepted', FIRMS[builder]!.trade, 'Lakeview', at(-6)],
    ]),
    insert('opportunities', ['id', 'workspace_id', 'trade_id', 'title', 'description', 'requirements', 'area', 'start_date', 'end_date', 'budget_min_cents', 'budget_max_cents', 'currency', 'created_at'], [
      ...WORK.map(([who, t, title, text, needs, area, from, to, min, max], i) => [key('opportunity', i + 1), firm(who), t, title, text, needs || null, area, addDays(today, from), addDays(today, to), min, max, currency, at(-(i + 1), '08:00')]),
      [key('opportunity', 'own'), me, needed, needed === 'electrical' ? 'Electrician to work beside us' : 'Plumber to work beside us', 'We have a fictional project next month with more in it than our own trade. Two or three days of work.', 'A short call beforehand to plan the order of work.', 'Lakeview', addDays(today, 20), addDays(today, 27), 120000, 180000, currency, at(-3, '08:30')],
    ]),
    insert('opportunity_interests', ['id', 'opportunity_id', 'workspace_id', 'note', 'created_at'], helpers.map((i, n) => [key('interest', n + 1), key('opportunity', 'own'), firm(i), n ? 'We could fit this in if the dates can move by a few days.' : 'These dates work for us, and we know this kind of house well.', at(-n - 1, '15:00')])),
    insert('conversations', ['id', 'workspace_a', 'workspace_b', 'created_at'], [[key('conversation', 1), a, b, at(-6, '09:00')]]),
    insert('conversation_messages', ['id', 'conversation_id', 'workspace_id', 'body', 'about_kind', 'about_id', 'read_at', 'created_at'], ([
      [chat, 'Thanks for the referral. We will visit this week and let you know how it goes.', -6, '14:00', true], [me, 'Great. They care most about keeping the kitchen usable during the work.', -6, '15:10', true], [chat, 'We visited and it fits our spring plan. Could your crew take a part of it in week two?', -1, '10:20', false],
    ] as const).map(([from, body, day, time, read], n) => [key('chat', n + 1), key('conversation', 1), from, body, n ? null : 'referral', n ? null : key('referral', 2), read ? at(day, '18:00') : null, at(day, time)])),
  ];
}

/** Everything that points at a fictional business goes with it, also what the owner tried out on it. Nothing else does. */
export function networkRemoval(me: string, name: string, trade: string): SQL[] {
  const fictional = (column: string) => sql`substr(${sql.raw(column)}, 1, ${businessKey(me, '').length}) = ${businessKey(me, '')}`;
  return [
    sql`DELETE FROM bookings WHERE ${fictional('workspace_id')} OR (workspace_id = ${me} AND substr(request_id, 1, 7) = 'sample-')`,
    sql`DELETE FROM referrals WHERE ${fictional('workspace_id')} OR ${fictional('target_workspace_id')}`,
    sql`UPDATE referrals SET request_id = NULL WHERE workspace_id = ${me} AND substr(request_id, 1, 7) = 'sample-'`,
    sql`DELETE FROM network_connections WHERE ${fictional('workspace_id')} OR ${fictional('target_workspace_id')}`,
    sql`DELETE FROM opportunities WHERE workspace_id = ${me} AND substr(id, 1, 7) = 'sample-'`,
    sql`DELETE FROM listings WHERE ${fictional('workspace_id')} OR (workspace_id = ${me} AND substr(id, 1, 7) = 'sample-')`,
    sql`DELETE FROM requests WHERE ${fictional('workspace_id')}`,
    sql`DELETE FROM business_profiles WHERE ${fictional('workspace_id')}`,
    // Saved businesses, conversations, messages, interests, blocks and reports about them go with these rows.
    sql`DELETE FROM workspaces WHERE ${fictional('id')}`,
    // The proposed profile goes only while it is exactly as it was added.
    ...(TRADE_GUIDE[trade] ? [sql`UPDATE business_profiles SET public_json = NULL, published = 0, public_logo = NULL WHERE workspace_id = ${me} AND public_json = ${JSON.stringify(OWN_PROFILE(name, trade))}`] : []),
  ];
}
