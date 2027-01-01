import type { ReactNode } from 'react';
import { Link, Route, Routes, useLocation } from 'react-router-dom';
import './marketing.css';
import Demo from './Demo';
import { Footer, Header } from './Header';
import Home from './Home';
import { INDUSTRIES } from './tradeData';
import IndustryPage from './Industries';
import { About, Credits, FaqPage, Guides, HelpPage, Privacy, Terms } from './Info';
import { PageMeta, useArrival, wrap } from './parts';
import Pricing from './Pricing';
import { AiPage, BusinessManagement, CameraPage, MarketplacePage, NetworkPage } from './Products';

const PAGES: Record<string, ReactNode> = {
  '/': <Home />, '/demo': <Demo />, '/pricing': <Pricing />,
  '/product/business-management': <BusinessManagement />, '/product/camera': <CameraPage />, '/product/ai': <AiPage />, '/product/marketplace': <MarketplacePage />, '/product/network': <NetworkPage />,
  '/guides': <Guides />, '/faq': <FaqPage />, '/help': <HelpPage />, '/about': <About />, '/privacy': <Privacy />, '/terms': <Terms />, '/photo-credits': <Credits />,
  ...Object.fromEntries(INDUSTRIES.map(i => [`/industries/${i.id}`, <IndustryPage key={i.id} id={i.id} />])),
};
const Missing = () => <><PageMeta title="Page not found" description="This page does not exist." /><section className="blueprint on-dark"><div className={`${wrap} py-28 lg:py-40`}><h1 className="display text-6xl lg:text-8xl">Page not found</h1><p className="mt-6 text-lg">Check the address, or go to the <Link className="link" to="/">start page</Link>.</p></div></section></>;
/** The public website. It has its own header, footer and styles, and shares only small parts with the app behind the login. */
export default function Site() {
  const { pathname, hash, search } = useLocation();
  useArrival(pathname, hash);
  // Presenting fills the window: no menu above it and no footer below.
  if (pathname === '/demo' && new URLSearchParams(search).has('stop')) return <div className="site presenting text-midnight"><main id="main" tabIndex={-1} className="flex min-h-0 flex-1 flex-col outline-none"><Demo /></main></div>;
  return <div className="site bg-white text-midnight"><Header /><main id="main" tabIndex={-1} className="outline-none"><Routes>{Object.entries(PAGES).map(([path, page]) => <Route key={path} path={path} element={page} />)}<Route path="*" element={<Missing />} /></Routes></main><Footer /></div>;
}
