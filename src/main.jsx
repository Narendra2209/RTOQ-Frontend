import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { signinCallbackUrl } from './api.js';
import App from './App.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import './styles.css';

// The Google or Microsoft sign-in ("Connect Google", "Connect Microsoft") comes back to this
// page's own address, the one in the app's redirect URIs, with ?state=...&code=... (or
// &error=...). That is handed straight on to the backend, which finishes the sign-in and
// sends the browser back here with ?signed_in=google.
const back = new URLSearchParams(window.location.search);
if (back.get('state') && (back.get('code') || back.get('error'))) {
  window.location.replace(signinCallbackUrl(window.location.search));
} else {
  createRoot(document.getElementById('root')).render(
    <StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </StrictMode>
  );
}
