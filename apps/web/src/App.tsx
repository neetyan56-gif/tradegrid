import type { ReactNode } from 'react';
import { Navigate, Route, Routes, Link } from 'react-router-dom';
import { Grid2X2 } from 'lucide-react';
import AuthPage from './AuthPage';
import { BusinessProvider, useBusiness } from './business';
import Calendar from './Calendar';
import { Customer, CustomerEditor, Customers } from './Customers';
import Dashboard from './Dashboard';
import Job from './Job';
import JobForm from './JobForm';
import Jobs from './Jobs';
import { EditInvoice, InvoicePage, NewInvoice } from './Invoice';
import { Expenses, Invoices, ScanReceipt } from './Money';
import Onboarding from './Onboarding';
import { Help, Marketplace, NetworkPreview, NotFound } from './Previews';
import Inbox from './Inbox';
import Intelligence from './Intelligence';
import Receptionist from './Receptionist';
import Vision from './Vision';
import CameraPage from './CameraPage';
import { PhotosProvider } from './photoQueue';
import { CompanyPhotos } from './Photos';
import Walkthrough from './Walkthrough';
import { RequireUser, RequireWorkspace, SignOutButton, useSession } from './session';
import { Credits, Settings } from './Settings';
import { Team, TeamMemberPage } from './Team';
import Invite from './Invite';
import MyDay from './MyDay';
import Shell from './Shell';
import { priceLabel, useCatalog } from './useCatalog';
function SimplePage({ children }: { children: ReactNode }) {
  const { session } = useSession();
  return <><header className="bg-midnight text-white"><div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-5 py-4"><Link to="/" className="flex items-center gap-2.5"><Grid2X2 className="text-emerald-brand" aria-hidden /><span><span className="block text-lg leading-tight font-bold">TradeGrid</span><span className="block text-xs text-slate-300">Manage. Connect. Grow.</span></span></Link>{session?.user && <div className="text-sm"><SignOutButton className="cursor-pointer underline" /></div>}</div></header><main className="mx-auto max-w-5xl px-5 py-10">{children}</main></>;
}
function Home() {
  const { catalog, error } = useCatalog();
  const { session } = useSession();
  return <SimplePage><h1 className="text-3xl font-bold">Welcome to TradeGrid</h1><p className="mt-2 text-slate-600">Manage your business. Connect with professionals. Grow your reach.</p>
    <div className="mt-6 flex flex-wrap gap-3">{session?.user ? <Link className="btn" to="/app">Go to your dashboard</Link> : <><Link className="btn" to="/register">Create an account</Link><Link className="btn-secondary" to="/login">Log in</Link></>}</div>
    {error && <p role="alert" className="notice-error mt-6">{error}</p>}
    {catalog && <><p className="mt-8 text-slate-600">Built for {catalog.trades.map(t => t.name).join(', ')}.</p><h2 className="mt-8 text-xl font-semibold">Plans (USD per month)</h2><div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{catalog.plans.map(p => <article key={p.id} className="card p-4"><h3 className="font-semibold">{p.name}</h3><p className="mt-2 text-2xl font-bold">{priceLabel(p.monthly_price_cents)}</p><p className="text-sm text-slate-600">{p.seat_limit === null ? 'Custom number of users' : `Up to ${p.seat_limit} users`}</p></article>)}</div></>}
  </SimplePage>;
}
/** Field workers start at their own work; the office starts at the business. The API gives each only what their role allows. */
const Start = () => (useBusiness().manager ? <Dashboard /> : <MyDay />);
export default function App() {
  return <Routes>
    <Route path="/" element={<Home />} />
    <Route path="/login" element={<AuthPage />} />
    <Route path="/register" element={<AuthPage register />} />
    <Route path="/invite" element={<Invite />} />
    <Route element={<RequireUser />}><Route path="/onboarding" element={<Onboarding />} /></Route>
    <Route path="/marketplace" element={<Navigate to="/app/marketplace" replace />} />
    <Route path="/network" element={<Navigate to="/app/network" replace />} />
    <Route path="/app" element={<RequireWorkspace />}><Route element={<BusinessProvider />}><Route element={<PhotosProvider />}>
      <Route path="camera" element={<CameraPage />} /><Route path="walkthrough" element={<Walkthrough />} />
    <Route element={<Shell />}>
      <Route index element={<Start />} /><Route path="my-day" element={<MyDay />} />
      <Route path="jobs" element={<Jobs />} /><Route path="jobs/new" element={<JobForm key="new" />} /><Route path="jobs/:jobId" element={<Job />} /><Route path="jobs/:jobId/edit" element={<JobForm />} />
      <Route path="customers" element={<Customers />} /><Route path="customers/new" element={<CustomerEditor key="new" />} /><Route path="customers/:customerId" element={<Customer />} /><Route path="customers/:customerId/edit" element={<CustomerEditor />} />
      <Route path="calendar" element={<Calendar />} /><Route path="team" element={<Team />} /><Route path="team/:memberId" element={<TeamMemberPage />} /><Route path="invoices" element={<Invoices />} /><Route path="invoices/new" element={<NewInvoice />} /><Route path="invoices/:invoiceId" element={<InvoicePage />} /><Route path="invoices/:invoiceId/edit" element={<EditInvoice />} /><Route path="expenses" element={<Expenses />} /><Route path="expenses/scan" element={<ScanReceipt />} />
      <Route path="photos" element={<CompanyPhotos />} /><Route path="inbox" element={<Inbox />} /><Route path="marketplace" element={<Marketplace />} /><Route path="network" element={<NetworkPreview />} /><Route path="receptionist" element={<Receptionist />} /><Route path="vision" element={<Vision />} />
      <Route path="intelligence" element={<Intelligence />} /><Route path="credits" element={<Credits />} /><Route path="settings" element={<Settings />} /><Route path="help" element={<Help />} /><Route path="*" element={<NotFound />} />
    </Route></Route></Route></Route>
    <Route path="*" element={<SimplePage><h1 className="text-3xl font-bold">Page not found</h1><p className="mt-3 text-slate-600">Check the address, or go to the <Link className="link" to="/">start page</Link>.</p></SimplePage>} />
  </Routes>;
}
