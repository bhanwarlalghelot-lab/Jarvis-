import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Catch global unhandled promise rejections so app never crashes
window.addEventListener('unhandledrejection', (event) => {
  event.preventDefault();
  console.warn('[J.A.R.V.I.S.] Caught unhandled promise rejection:', event.reason);
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
