import { Route, Routes } from 'react-router-dom';
import { BusinessProvider, useBusiness } from './business';
import Calendar from './Calendar';
import { Customer, CustomerEditor, Customers } from './Customers';
import Dashboard from './Dashboard';
import Job from './Job';
import JobForm from './JobForm';
import Jobs from './Jobs';
import { EditInvoice, InvoicePage, NewInvoice } from './Invoice';
import { Expenses, Invoices, ScanReceipt } from './Money';
import { Help, Marketplace, NetworkPreview, NotFound } from './Previews';
import Inbox from './Inbox';
import Intelligence from './Intelligence';
import Receptionist from './Receptionist';
import Vision from './Vision';
import CameraPage from './CameraPage';
import { PhotosProvider } from './photoQueue';
import { CompanyPhotos } from './Photos';
import Walkthrough from './Walkthrough';
import { RequireWorkspace } from './session';
import { Credits, Settings } from './Settings';
import { Team, TeamMemberPage } from './Team';
import MyDay from './MyDay';
import Shell from './Shell';
/** Field workers start at their own work; the office starts at the business. The API gives each only what their role allows. */
const Start = () => (useBusiness().manager ? <Dashboard /> : <MyDay />);
/** Everything behind the login. It loads on its own, so visitors to the public site never download it. */
export default function Workspace() {
  return <Routes>
    <Route element={<RequireWorkspace />}><Route element={<BusinessProvider />}><Route element={<PhotosProvider />}>
      <Route path="camera" element={<CameraPage />} /><Route path="walkthrough" element={<Walkthrough />} />
    <Route element={<Shell />}>
      <Route index element={<Start />} /><Route path="my-day" element={<MyDay />} />
      <Route path="jobs" element={<Jobs />} /><Route path="jobs/new" element={<JobForm key="new" />} /><Route path="jobs/:jobId" element={<Job />} /><Route path="jobs/:jobId/edit" element={<JobForm />} />
      <Route path="customers" element={<Customers />} /><Route path="customers/new" element={<CustomerEditor key="new" />} /><Route path="customers/:customerId" element={<Customer />} /><Route path="customers/:customerId/edit" element={<CustomerEditor />} />
      <Route path="calendar" element={<Calendar />} /><Route path="team" element={<Team />} /><Route path="team/:memberId" element={<TeamMemberPage />} /><Route path="invoices" element={<Invoices />} /><Route path="invoices/new" element={<NewInvoice />} /><Route path="invoices/:invoiceId" element={<InvoicePage />} /><Route path="invoices/:invoiceId/edit" element={<EditInvoice />} /><Route path="expenses" element={<Expenses />} /><Route path="expenses/scan" element={<ScanReceipt />} />
      <Route path="photos" element={<CompanyPhotos />} /><Route path="inbox" element={<Inbox />} /><Route path="marketplace" element={<Marketplace />} /><Route path="network" element={<NetworkPreview />} /><Route path="receptionist" element={<Receptionist />} /><Route path="vision" element={<Vision />} />
      <Route path="intelligence" element={<Intelligence />} /><Route path="credits" element={<Credits />} /><Route path="settings" element={<Settings />} /><Route path="help" element={<Help />} /><Route path="*" element={<NotFound />} />
    </Route></Route></Route></Route>
  </Routes>;
}
