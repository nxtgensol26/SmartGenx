import React from 'react';
import { AlertTriangle, X } from 'lucide-react';

export default function ConfirmModal({ open, title, message, onConfirm, onCancel, danger = true }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center fade-in"
      style={{ background: 'rgba(15,23,42,0.45)', padding: 16 }}>
      <div style={{
        background: '#ffffff', borderRadius: 16, padding: 24, width: '100%', maxWidth: 400,
        border: '1px solid #e8edf5', boxShadow: '0 24px 60px rgba(15,23,42,0.25)',
      }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, marginBottom: 18 }}>
          <div style={{ padding: 10, borderRadius: '50%', flexShrink: 0, background: danger ? 'rgba(239,68,68,0.10)' : 'rgba(245,158,11,0.12)' }}>
            <AlertTriangle size={20} style={{ color: danger ? '#ef4444' : '#f59e0b' }} />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h3 style={{ fontWeight: 800, fontSize: 16, color: '#0f172a', letterSpacing: '-0.01em' }}>{title || 'Confirm Action'}</h3>
            <p style={{ fontSize: 13, color: '#64748b', marginTop: 4, lineHeight: 1.5 }}>{message}</p>
          </div>
          <button onClick={onCancel} aria-label="Close"
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#94a3b8', display: 'flex', padding: 2 }}>
            <X size={18} />
          </button>
        </div>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
          <button onClick={onCancel}
            style={{ padding: '9px 18px', borderRadius: 10, border: '1.5px solid #e2e8f0', background: '#fff', color: '#475569', fontWeight: 600, fontSize: 13, cursor: 'pointer' }}>
            Cancel
          </button>
          <button onClick={onConfirm}
            style={{
              padding: '9px 20px', borderRadius: 10, border: 'none', fontWeight: 700, fontSize: 13, cursor: 'pointer', color: '#fff',
              background: danger ? 'linear-gradient(135deg,#ef4444,#dc2626)' : 'linear-gradient(135deg,#6366f1,#8b5cf6)',
              boxShadow: danger ? '0 4px 14px rgba(239,68,68,0.35)' : '0 4px 14px rgba(99,102,241,0.35)',
            }}>
            Confirm
          </button>
        </div>
      </div>
    </div>
  );
}
