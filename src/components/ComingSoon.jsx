import React from 'react';
import { Wrench } from 'lucide-react';

// Fallback for any route/menu item wired up before its page is built, so a
// missing module shows a clear message instead of a blank screen.
export default function ComingSoon({ title }) {
  return (
    <div style={{ padding: 24, display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '60vh' }}>
      <div style={{ maxWidth: 360, width: '100%', textAlign: 'center', background: '#fff', border: '1px solid rgba(99,102,241,0.15)', borderRadius: 16, padding: 32, boxShadow: '0 8px 30px rgba(15,23,42,0.06)' }}>
        <div style={{ width: 56, height: 56, borderRadius: 14, background: 'rgba(99,102,241,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
          <Wrench size={26} color="#6366f1" />
        </div>
        <div style={{ fontSize: 17, fontWeight: 800, color: '#1e293b', marginBottom: 6 }}>
          {title ? `${title} — ` : ''}Module Coming Soon
        </div>
        <div style={{ fontSize: 13, color: '#64748b', lineHeight: 1.5 }}>
          This feature is being built and will be available in an upcoming update.
        </div>
      </div>
    </div>
  );
}
