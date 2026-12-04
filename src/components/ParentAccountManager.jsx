import React, { useCallback, useEffect, useState } from 'react';
import { KeyRound, Trash2, RefreshCw } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';

const inputStyle = { background: '#f8fafc', border: '1.5px solid #e2e8f0', color: '#1e293b', borderRadius: 8, padding: '8px 10px', width: '100%', fontSize: 12.5, outline: 'none', boxSizing: 'border-box' };

// Minimal parent-login management for one student (section 16 stub) — create,
// reset password, activate/deactivate, delete. Lives inside the student
// profile view since a parent account is always scoped to exactly one child.
export default function ParentAccountManager({ studentId, studentName }) {
  const [parent, setParent] = useState(undefined); // undefined = loading, null = none exists
  const [form, setForm] = useState({ name: '', username: '', password: '' });
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api.get('/parents').then(r => {
      const found = (Array.isArray(r.data) ? r.data : []).find(p => p.studentId === studentId);
      setParent(found || null);
    }).catch(() => setParent(null));
  }, [studentId]);

  useEffect(() => { load(); }, [load]);

  const create = async () => {
    if (!form.name.trim() || !form.username.trim() || !form.password.trim()) {
      return toast.error('Name, username and password are required');
    }
    setBusy(true);
    try {
      await api.post('/parents', { studentId, ...form });
      toast.success('Parent login created');
      setForm({ name: '', username: '', password: '' });
      load();
    } catch (err) { toast.error(err.response?.data?.error || 'Failed to create login'); }
    finally { setBusy(false); }
  };

  const resetPassword = async () => {
    const newPassword = window.prompt('Enter a new password for this parent login:');
    if (!newPassword) return;
    try {
      await api.post(`/parents/${parent._id}/reset-password`, { newPassword });
      toast.success('Password reset');
    } catch { toast.error('Failed to reset password'); }
  };

  const toggleActive = async () => {
    try {
      await api.patch(`/parents/${parent._id}/status`, { isActive: !parent.isActive });
      toast.success(parent.isActive ? 'Login deactivated' : 'Login activated');
      load();
    } catch { toast.error('Failed to update status'); }
  };

  const remove = async () => {
    if (!window.confirm('Delete this parent login? This cannot be undone.')) return;
    try {
      await api.delete(`/parents/${parent._id}`);
      toast.success('Parent login deleted');
      load();
    } catch { toast.error('Failed to delete'); }
  };

  if (parent === undefined) return <div style={{ fontSize: 12, color: '#94a3b8' }}>Loading…</div>;

  if (parent) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', borderRadius: 8, border: '1.5px solid #e2e8f0', background: '#f8fafc' }}>
        <KeyRound size={16} color={parent.isActive ? '#16a34a' : '#94a3b8'} style={{ flexShrink: 0 }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 12.5, fontWeight: 700, color: '#1e293b' }}>{parent.username}</div>
          <div style={{ fontSize: 10.5, color: parent.isActive ? '#16a34a' : '#94a3b8', fontWeight: 600 }}>{parent.isActive ? 'Active' : 'Deactivated'}</div>
        </div>
        <button type="button" onClick={resetPassword} title="Reset password"
          style={{ padding: 6, borderRadius: 6, border: 'none', background: 'rgba(99,102,241,0.1)', color: '#6366f1', cursor: 'pointer', display: 'flex' }}><RefreshCw size={13} /></button>
        <button type="button" onClick={toggleActive}
          style={{ padding: '6px 10px', borderRadius: 6, border: 'none', background: parent.isActive ? '#fef2f2' : '#f0fdf4', color: parent.isActive ? '#dc2626' : '#16a34a', cursor: 'pointer', fontSize: 11, fontWeight: 700 }}>
          {parent.isActive ? 'Deactivate' : 'Activate'}
        </button>
        <button type="button" onClick={remove} title="Delete"
          style={{ padding: 6, borderRadius: 6, border: 'none', background: 'rgba(239,68,68,0.1)', color: '#ef4444', cursor: 'pointer', display: 'flex' }}><Trash2 size={13} /></button>
      </div>
    );
  }

  return (
    <div style={{ padding: '12px 14px', borderRadius: 8, border: '1.5px dashed #e2e8f0', background: '#f8fafc' }}>
      <div style={{ fontSize: 11.5, color: '#64748b', marginBottom: 8 }}>No parent portal login yet for {studentName || 'this student'}.</div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr auto', gap: 8 }}>
        <input style={inputStyle} placeholder="Parent name" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
        <input style={inputStyle} placeholder="Username" value={form.username} onChange={e => setForm(f => ({ ...f, username: e.target.value }))} />
        <input style={inputStyle} type="password" placeholder="Password" value={form.password} onChange={e => setForm(f => ({ ...f, password: e.target.value }))} />
        <button type="button" onClick={create} disabled={busy}
          style={{ padding: '8px 14px', borderRadius: 8, border: 'none', background: '#6366f1', color: '#fff', fontSize: 11.5, fontWeight: 700, cursor: 'pointer', opacity: busy ? 0.6 : 1, whiteSpace: 'nowrap' }}>
          {busy ? '…' : 'Create Login'}
        </button>
      </div>
    </div>
  );
}
