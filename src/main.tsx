import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary';
import './index.css';

// Register service worker for installable PWA & offline shell caching
try {
  registerSW({ immediate: true });
} catch (err) {
  console.warn('[J.A.R.V.I.S.] Service worker registration skipped:', err);
}

// Google Maps Platform Tier 1 Quota / Auth Failure Listener (Demo Key Defense)
(window as any).gm_authFailure = () => {
  window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
};

const origConsoleError = console.error;
console.error = (...args: unknown[]) => {
  origConsoleError.apply(console, args);
  const msg = args.map((a) => String(a)).join(' ');
  if (msg.includes('OverQuotaMapError') || msg.includes('QuotaExceededError')) {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }
};

// Catch global unhandled promise rejections so app never crashes
window.addEventListener('unhandledrejection', (event) => {
  event.preventDefault();
  console.warn('[J.A.R.V.I.S.] Caught unhandled promise rejection:', event.reason);
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>
);
