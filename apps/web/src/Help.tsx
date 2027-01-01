import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useBusiness } from './business';
import { PageHeader, Panel } from './ui';

export function Help() {
  const { manager, owner } = useBusiness();
  const answers: [string, ReactNode][] = [
    ...(manager ? [['How do I schedule a job?', <>Choose <Link className="link" to="/app/jobs/new">New job</Link>, pick or add a customer, then set a date and time. It appears on the calendar straight away.</>] as [string, ReactNode], ['How do I reschedule or cancel?', 'Open the job. Choose Edit to change the date, or set the status to Cancelled.'] as [string, ReactNode]] : []),
    ['Who can see money?', 'Only the owner sees prices, costs, invoices and revenue. Managers and employees never receive them.'],
    ...(owner ? [['How do I invoice a job?', <>Open the job and choose Create invoice. Check it, save it as a PDF, send it yourself, then mark it as sent. Set your logo, taxes and hourly rate in <Link className="link" to="/app/settings?section=billing">Settings, Invoices</Link>.</>] as [string, ReactNode]] : []),
    ['What does Demo mean?', 'You can use the page, but part of it is simulated. In the AI features no real call, message or video is involved, and no AI credits are used. In Marketplace and Network the businesses and customers are fictional.'],
    ...(owner ? [['Is my business listed publicly?', <>No. The Marketplace exists on staging only, and nobody sees your profile until you choose so in <Link className="link" to="/app/marketplace/profile">My profile</Link>. Jobs, customers, wages, photos and money are never part of it.</>] as [string, ReactNode]] : []),
    ...(manager ? [['What can the AI features do today?', <><Link className="link" to="/app/intelligence">AI Intelligence</Link> shows for each one what works, what is simulated and what still has to be connected.</>] as [string, ReactNode]] : []),
    ...(owner ? [['How do I show TradeGrid to someone?', <>On staging, <Link className="link" to="/app/settings?section=sample">sample data</Link> fills your business with fictional records you can remove later.</>] as [string, ReactNode]] : []),
  ];
  return <><PageHeader title="Help and Support" /><div className="max-w-3xl"><Panel title="Common questions" flush><dl className="divide-y divide-slate-100">{answers.map(([q, a]) => <div key={q} className="px-5 py-4 text-sm"><dt className="font-semibold">{q}</dt><dd className="mt-1 text-slate-700">{a}</dd></div>)}</dl></Panel><p className="mt-5 text-sm text-slate-600">There is no support chat or ticket desk yet. During the prototype, ask the person who gave you access.</p></div></>;
}
export const NotFound = () => <PageHeader title="Page not found" intro={<>Check the address, or go to your <Link className="link" to="/app">dashboard</Link>.</>} />;
