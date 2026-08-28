import React from 'react';

/**
 * App-wide error boundary. A render error anywhere used to blank the WHOLE app
 * (white/empty screen). Now it shows a recovery screen with a reset, so the user
 * can always get back to login instead of being stuck.
 */
export default class ErrorBoundary extends React.Component {
  state = { error: null };

  static getDerivedStateFromError(error) { return { error }; }

  componentDidCatch(error, info) {
    console.error('[App crashed]', error, info?.componentStack);
  }

  reset = () => {
    try {
      Object.keys(localStorage).filter((k) => k.startsWith('sgx_')).forEach((k) => localStorage.removeItem(k));
    } catch { /* ignore */ }
    window.location.href = '/login';
  };

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, background: '#0b0e1a' }}>
        <div style={{ maxWidth: 360, width: '100%', textAlign: 'center', background: '#161a2e', border: '1px solid rgba(99,102,241,0.25)', borderRadius: 16, padding: 28 }}>
          <div style={{ fontSize: 40, marginBottom: 8 }}>⚠️</div>
          <div style={{ fontSize: 18, fontWeight: 800, color: '#f1f5f9', marginBottom: 6 }}>Something went wrong</div>
          <div style={{ fontSize: 13, color: '#94a3b8', lineHeight: 1.5, marginBottom: 20 }}>
            The app hit an unexpected error. Reset and sign in again — your school data is safe on the server.
          </div>
          <button onClick={this.reset}
            style={{ width: '100%', padding: '11px', borderRadius: 10, border: 'none', background: 'linear-gradient(135deg,#6366f1,#8b5cf6)', color: '#fff', fontWeight: 700, fontSize: 14, cursor: 'pointer', marginBottom: 10 }}>
            Reset &amp; go to login
          </button>
          <button onClick={() => window.location.reload()}
            style={{ width: '100%', padding: '10px', borderRadius: 10, border: '1px solid rgba(99,102,241,0.3)', background: 'transparent', color: '#a5b4fc', fontWeight: 600, fontSize: 13, cursor: 'pointer' }}>
            Reload
          </button>
        </div>
      </div>
    );
  }
}
