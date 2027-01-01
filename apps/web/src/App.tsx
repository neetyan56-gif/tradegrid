import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { RequireUser } from './session';
// Three separate downloads: the public site, signing in, and the business app. Each can move to its own domain later.
const Site = lazy(() => import('./marketing/Site'));
const Workspace = lazy(() => import('./Workspace'));
const AuthPage = lazy(() => import('./AuthPage'));
const Invite = lazy(() => import('./Invite'));
const Onboarding = lazy(() => import('./Onboarding'));
export default function App() {
  return <Suspense fallback={<p role="status" className="p-6 text-slate-600">Loading…</p>}><Routes>
    <Route path="/login" element={<AuthPage />} />
    <Route path="/register" element={<AuthPage register />} />
    <Route path="/invite" element={<Invite />} />
    <Route element={<RequireUser />}><Route path="/onboarding" element={<Onboarding />} /></Route>
    <Route path="/marketplace" element={<Navigate to="/app/marketplace" replace />} />
    <Route path="/network" element={<Navigate to="/app/network" replace />} />
    <Route path="/app/*" element={<Workspace />} />
    <Route path="*" element={<Site />} />
  </Routes></Suspense>;
}
