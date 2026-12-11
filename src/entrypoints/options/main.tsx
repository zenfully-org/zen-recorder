// Before any other import: zod must be in its interpreted mode before a schema is built.
import '@/wiring/configure-zod';
import '@/styles/globals.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { servePageProbes } from '@/wiring/serve-page-probes';
import { App } from './App';

const root = document.getElementById('root');
if (!root) throw new Error('options root missing');
// Test builds answer the background's probes in this page; a release build leaves them out.
if (import.meta.env.WXT_E2E === '1') servePageProbes(window);
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
