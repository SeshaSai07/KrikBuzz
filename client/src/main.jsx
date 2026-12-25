import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { AuthProvider } from './hooks/useAuth.jsx';
import App from './App.jsx';
import './index.css';

// Register app-shell service worker safely so restricted dev/iframe environments never crash.
function registerServiceWorker() {
  try {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
      return;
    }
    const isSecure =
      window.location.protocol === 'https:' ||
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1';
    if (!isSecure) {
      return;
    }
    window.addEventListener('load', () => {
      try {
        navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {
          // Silently ignore SW registration failure in sandboxed iframes or unsupported browsers.
        });
      } catch {
        // Guard synchronous throws in strict privacy modes.
      }
    });
  } catch {
    // Guard against blocked navigator properties.
  }
}

registerServiceWorker();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <AuthProvider>
      <App />
    </AuthProvider>
  </StrictMode>
);
