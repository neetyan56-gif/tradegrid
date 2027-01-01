import { addDays, assess, matchService, toInstant, type CallScenario, type VisionScene } from '@tradegrid/shared';
import { ProviderError, type LanguageModel, type MessageConnector, type Providers, type VisionModel } from './providerTypes';
import { simulatedReader } from './receipts';

/*
 * Stand-ins for AI companies: fixed rules and prepared answers that run inside the Worker. Nothing leaves it, nothing is learned and no
 * credits are used. Every person, message and place is invented. 555-01xx numbers and example.com are reserved for fiction.
 */
/** What customers of each trade might call about: something that cannot wait, and something that can. */
const PROBLEMS: Record<string, { urgent: string; routine: string; services: string[] }> = {
  plumbing: { urgent: 'A pipe burst under my kitchen sink and there is water everywhere.', routine: 'I would like a quote to replace an old bathroom faucet.', services: ['Burst pipes and leaks', 'Faucets and fixtures', 'Drains', 'Water heaters', 'Installations'] },
  electrical: { urgent: 'Half of my house has no power and the breaker will not stay on.', routine: 'I would like a quote for a car charger in the garage.', services: ['Power and breaker problems', 'Car charger installation', 'Lighting', 'Outlets and switches', 'Panel upgrades'] },
  hvac: { urgent: 'My furnace stopped and we have no heat tonight.', routine: 'I would like to book a yearly tune-up for my heat pump.', services: ['Furnace and heat repair', 'Cooling repair', 'Yearly tune-ups', 'Heat pumps', 'Ducts and air quality'] },
  roofing: { urgent: 'Water is coming through my roof and it is still raining.', routine: 'I would like a quote to replace some loose shingles.', services: ['Roof leaks', 'Shingle repair', 'Roof replacement', 'Gutters', 'Inspections'] },
  construction: { urgent: 'A window was broken in the storm and rain is pouring in.', routine: 'I would like a quote to finish my basement.', services: ['Storm and window repair', 'Basement finishing', 'Kitchens and bathrooms', 'Decks and fences', 'Additions'] },
  landscaping: { urgent: 'My yard is flooded and the water is close to the house.', routine: 'I would like a price for weekly lawn care this season.', services: ['Flooding and drainage', 'Weekly lawn care', 'Garden beds', 'Trees and hedges', 'Patios and walkways'] },
};
const forTrade = (tradeId: string) => PROBLEMS[tradeId] ?? PROBLEMS.plumbing!;
export const tradeServices = (tradeId: string) => forTrade(tradeId).services;

export type Caller = CallScenario & { name: string; phone: string; street: string };
export const callers = (tradeId: string): Caller[] => [
  { id: 'night', title: 'Urgent call at night', note: 'You are asleep. The problem cannot wait until morning.', time: '02:00', problem: forTrade(tradeId).urgent, name: 'Jordan Pell', phone: '416-555-0141', street: '18 Invented Avenue' },
  { id: 'quote', title: 'Quote request while you work', note: 'You are on a job and cannot pick up.', time: '14:20', problem: forTrade(tradeId).routine, name: 'Priya Example', phone: '416-555-0142', street: '5 Pretend Street' },
  { id: 'danger', title: 'A dangerous situation', note: 'The caller needs emergency services, not a booking.', time: '21:15', problem: 'I can smell gas near my furnace and it is getting stronger.', name: 'Sam Fiction', phone: '416-555-0143', street: '77 Makebelieve Road' },
];

const SPAM = /\b(seo|first page of google|crypto\w*|gift cards?|wire transfer|verify your account|you have won|guaranteed (traffic|leads)|click (here|below)|cheap followers)\b/i;
const firstSentences = (text: string) => (text.replace(/\s+/g, ' ').trim().match(/^.{1,200}?[.!?](?=\s|$)(\s.{1,90}?[.!?](?=\s|$))?/)?.[0] ?? text.replace(/\s+/g, ' ').trim().slice(0, 200));
const language: LanguageModel = {
  simulated: true,
  async understand({ text, services }) {
    const { urgency, advice } = assess(text);
    const service = matchService(text, services);
    const kind = SPAM.test(text) ? 'spam' : urgency !== 'normal' ? 'request' : /\bthank/i.test(text) && !text.includes('?') ? 'no_action' : /\b(invoice|receipt|reschedule|opening hours|warranty)\b/i.test(text) ? 'question' : 'request';
    const reply = kind === 'spam' ? '' : kind === 'no_action' ? 'Thank you for letting us know. It was good to work with you.' : advice ? `${advice} When you are away from the danger, send us your phone number and address and we will call you.`
      : kind === 'question' ? 'Thanks for your message. We will look this up and get back to you.' : `Thanks for reaching out${service ? ` about ${service.toLowerCase()}` : ''}. ${urgency === 'urgent' ? 'We have marked this as urgent and will call you as soon as we can.' : 'Could you send us your address and a time that suits you? We will confirm a visit once we have checked our calendar.'}`;
    return { kind, service, urgency, summary: firstSentences(text), reply };
  },
  async invoiceWords({ title, description, records }) { return { work: [title, description].filter(Boolean).join('\n').slice(0, 2000), lines: records.map(r => ({ recordId: r.id, description: r.text })) }; },
};

export const SCENES: VisionScene[] = [
  { id: 'sink', title: 'Leak under a sink', problem: 'Water is dripping under my kitchen sink. It started slowly and now it is leaking fast.', customer: 'Jordan Pell', phone: '416-555-0141' },
  { id: 'panel', title: 'Dark mark on a breaker panel', problem: 'There is a burning smell near my electrical panel and one breaker looks dark.', customer: 'Sam Fiction', phone: '416-555-0143' },
  { id: 'unit', title: 'Ice on an outdoor unit', problem: 'My outdoor unit is covered in ice and the house is not warming up well.', customer: 'Priya Example', phone: '416-555-0142' },
];
const vision: VisionModel = {
  simulated: true,
  async observe({ picture }) {
    const answer = { 
      sink: { observations: [{ text: 'Water drips from the curved pipe below the sink', x: 0.5, y: 0.56, unsure: false }, { text: 'Water has collected on the cabinet floor', x: 0.46, y: 0.87, unsure: false }, { text: 'There may be two small shut-off handles at the back', x: 0.8, y: 0.31, unsure: true }], questions: ['How long has it been dripping?', 'Is water reaching the room below?'] },
      panel: { observations: [{ text: 'One breaker and the area around it look darker than the rest', x: 0.58, y: 0.5, unsure: false }, { text: 'The panel door is open', x: 0.3, y: 0.5, unsure: false }, { text: 'There may be a damp patch on the wall above the panel', x: 0.52, y: 0.1, unsure: true }], questions: ['Is there smoke, heat or a burning smell right now?', 'Is everyone out of the room?'] },
      unit: { observations: [{ text: 'Ice covers most of the front of the unit', x: 0.48, y: 0.5, unsure: false }, { text: 'Leaves are piled against the side', x: 0.8, y: 0.8, unsure: false }, { text: 'The fan may not be turning', x: 0.48, y: 0.2, unsure: true }], questions: ['Does the ice go away during the day?', 'When was it last serviced?'] },
    }['sceneId' in picture ? picture.sceneId : ''];
    if (!answer) throw new ProviderError('refused', 'unknown scene');
    return answer;
  },
};

const messages: MessageConnector = {
  simulated: true,
  async list({ today, timezone, trade }) {
    const at = (day: number, time: string) => toInstant(addDays(today, day), time, timezone);
    const p = forTrade(trade);
    return [
      { externalId: 'm1', channel: 'email', sender: 'Dana Placeholder', contact: 'dana@example.com', subject: 'Please help', body: `Hello, ${p.urgent[0]!.toLowerCase()}${p.urgent.slice(1)} I am at 9 Storybook Lane in Sampleton. You can call me on 416-555-0151. Dana`, receivedAt: at(-1, '21:42') },
      { externalId: 'm2', channel: 'facebook', sender: 'Lee Makeup', contact: 'lee.makeup.example', subject: null, body: `Hi! ${p.routine} No rush, any day next week works. My number is 416-555-0152.`, receivedAt: at(-1, '18:05') },
      { externalId: 'm3', channel: 'instagram', sender: 'Robin Notreal', contact: 'robin_notreal_example', subject: null, body: 'Quick one, the outlet by my washing machine keeps sparking when I plug something in. Can you look at it this week?', receivedAt: at(-1, '16:30') },
      { externalId: 'm4', channel: 'email', sender: 'Rank Rocket Example', contact: 'sales@rankrocket.example.com', subject: 'Get more leads today', body: 'We can put your business on the first page of Google in 7 days. Guaranteed leads. Click here to start: https://rankrocket.example.com', receivedAt: at(-1, '11:12') },
      { externalId: 'm5', channel: 'email', sender: 'Casey Invented', contact: 'casey@example.com', subject: 'Question about my invoice', body: 'Could you send me a copy of my last invoice? I need it for my records.', receivedAt: at(-2, '15:20') },
      { externalId: 'm6', channel: 'facebook', sender: 'Alex Fable', contact: 'alex.fable.example', subject: null, body: 'Everything works again. Thank you for coming so quickly.', receivedAt: at(-2, '09:48') },
    ];
  },
};
export const simulated: Partial<Providers> = { language, vision, receipts: simulatedReader, messages };
