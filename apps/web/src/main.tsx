import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import '@fontsource-variable/inter';
import './styles.css';
import App from './App';
import ErrorBoundary from './ErrorBoundary';
import { SessionProvider } from './session';
createRoot(document.getElementById('root')!).render(<React.StrictMode>{import.meta.env.MODE === 'staging' && <aside aria-label="Test site" className="bg-amber-100 px-4 py-2 text-center text-sm font-semibold text-midnight">Staging. Use made-up people and businesses only.</aside>}<ErrorBoundary><BrowserRouter><SessionProvider><App /></SessionProvider></BrowserRouter></ErrorBoundary></React.StrictMode>);
