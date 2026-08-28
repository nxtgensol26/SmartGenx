import React, { useEffect, useState } from 'react';
import ReactDOM from 'react-dom';
import { Plus, Trash2, X, AlertCircle, Megaphone } from 'lucide-react';
import api from '../../api';
import toast from 'react-hot-toast';
import ConfirmModal from '../../components/ConfirmModal';

const EMPTY = { title: '', body: '', isUrgent: false };

const OVERLAY = {
  position: 'fixed', inset: 0, zIndex: 9999,
  background: 'rgba(10,12,30,0.82)',
  display: 'flex', alignItems: 'center', justifyContent: 'center',
};

export default function SAAnnouncements() {
  const [items, setItems] = useState([]);
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [del, setDel] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const load = () => { api.get('/announcements').then((r) => setItems(r.data)).catch(() => {}); };
  useEffect(load, []);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await api.post('/announcements', { ...form, audience: 'all' });
      toast.success('Announcement posted');
      setModal(false); setForm(EMPTY); load();
    } catch { toast.error('Failed'); }
    finally { setSubmitting(false); }
  };

  const modalEl = modal && ReactDOM.createPortal(
    <div style={OVERLAY}>
      <div className="card w-full mx-4 fade-in" style={{ maxWidth: 480, borderRadius: 16, overflow: 'hidden', padding: 0 }}>
        {/* Header */}
        <div style={{ background: 'linear-gradient(135deg,#f59e0b,#d97706)', padding: '16px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div className="flex items-center gap-2">
            <Megaphone size={18} style={{ color: '#fff' }} />
            <span style={{ color: '#fff', fontWeight: 700, fontSize: 15 }}>New Global Announcement</span>
          </div>
          <button onClick={() => setModal(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'rgba(255,255,255,0.85)', display:'flex' }}><X size={18}/></button>
        </div>
        {/* Body */}
        <div style={{ padding: '20px' }}>
          <div style={{ fontSize: 11, color: '#f59e0b', background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.25)', borderRadius: 8, padding: '8px 12px', marginBottom: 16 }}>
            This announcement will be broadcast to all schools and their staff.
          </div>
          <form onSubmit={submit} className="space-y-3">
            <div><label className="label">Title *</label><input className="input" value={form.title} onChange={set('title')} required placeholder="Announcement title"/></div>
            <div><label className="label">Message *</label><textarea className="input resize-none" style={{ height: 100 }} value={form.body} onChange={set('body')} required placeholder="Write your announcement..."/></div>
            <label className="flex items-center gap-2 text-sm cursor-pointer" style={{ color: '#475569' }}>
              <input type="checkbox" checked={form.isUrgent} onChange={(e) => setForm(f => ({ ...f, isUrgent: e.target.checked }))} className="accent-brand"/>
              Mark as Urgent
            </label>
            <div className="flex gap-3 justify-end pt-1">
              <button type="button" onClick={() => setModal(false)} className="btn-secondary">Cancel</button>
              <button type="submit" disabled={submitting} className="btn-primary" style={{ background: 'linear-gradient(135deg,#f59e0b,#d97706)' }}>
                {submitting ? 'Posting...' : 'Post Announcement'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>,
    document.body
  );

  return (
    <div className="p-6 space-y-5 fade-in">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-200">Global Announcements</h1>
          <p className="text-slate-500 text-sm">Broadcast to all schools &amp; staff</p>
        </div>
        <button onClick={() => setModal(true)} className="btn-primary flex items-center gap-2">
          <Plus size={15}/> New Announcement
        </button>
      </div>

      <div className="space-y-3">
        {items.length === 0 && <div className="card text-slate-500 text-center py-12">No announcements yet</div>}
        {items.map((a) => (
          <div key={a._id} className={`card flex items-start gap-3 ${a.isUrgent ? 'border-yellow-500/40' : ''}`}>
            {a.isUrgent && <AlertCircle size={18} className="text-yellow-400 shrink-0 mt-0.5" />}
            <Megaphone size={16} style={{ color: '#f59e0b', flexShrink: 0, marginTop: 2 }} />
            <div className="flex-1">
              <div className="font-semibold text-slate-200">{a.title}</div>
              <p className="text-sm text-slate-400 mt-1">{a.body}</p>
              <div className="text-xs text-slate-600 mt-2">{new Date(a.createdAt).toLocaleString()}</div>
            </div>
            <button onClick={() => setDel(a._id)} className="text-slate-500 hover:text-red-400"><Trash2 size={14}/></button>
          </div>
        ))}
      </div>

      {modalEl}

      <ConfirmModal
        open={!!del}
        title="Delete Announcement"
        message="This cannot be undone."
        onConfirm={async () => { await api.delete(`/announcements/${del}`); setDel(null); load(); toast.success('Deleted'); }}
        onCancel={() => setDel(null)}
      />
    </div>
  );
}
