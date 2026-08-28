import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App';
import ErrorBoundary from './components/ErrorBoundary';

// Render immediately, wrapped in an error boundary so a render error can never
// blank the whole app. On mobile, the Login screen auto-discovers the Admin LAN
// server in the background (mDNS + LAN scan) and shows progress.
ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);
