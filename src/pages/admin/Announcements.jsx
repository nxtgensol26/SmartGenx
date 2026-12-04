import React, { useEffect, useState } from 'react';
import ReactDOM from 'react-dom';
import { Plus, Trash2, X, AlertCircle, Megaphone } from 'lucide-react';
import api from '../../api';
import toast from 'react-hot-toast';
import ConfirmModal from '../../components/ConfirmModal';

const EMPTY = { title: '', body: '', audience: 'staff', targetClass: '', isUrgent: false, scheduledAt: '' };

const MODAL_OVERLAY = { position:'fixed',inset:0,zIndex:9999,display:'flex',alignItems:'center',justifyContent:'center',background:'rgba(10,12,30,0.80)' };

export default function AdminAnnouncements() {
  const [items, setItems] = useState([]);
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [del, setDel] = useState(null);

  const load = () => { api.get('/announcements').then((r) => setItems(r.data)).catch(() => {}); };
  useEffect(load, []);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    try {
      await api.post('/announcements', form);
      toast.success(form.audience === 'staff' ? 'Announcement sent to teachers' : 'Parent announcement published');
      setModal(false); setForm(EMPTY); load();
    } catch { toast.error('Failed'); }
  };

  return (
    <div className="p-6 space-y-5 fade-in">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-200">Announcements</h1>
          <p className="text-slate-500 text-sm">Publish staff updates or send notices to parents by class</p>
        </div>
        <button onClick={() => { setForm(EMPTY); setModal(true); }} className="btn-primary flex items-center gap-2">
          <Plus size={15}/> New Announcement
        </button>
      </div>

      <div className="space-y-3">
        {items.length === 0 && <div className="card text-slate-500 text-center py-12">No announcements yet</div>}
        {items.map((a) => (
          <div key={a._id} className={`card flex items-start gap-3 ${a.isUrgent ? 'border-yellow-500/40' : ''}`}>
            {a.isUrgent && <AlertCircle size={18} className="text-yellow-400 shrink-0 mt-0.5"/>}
            <div className="flex-1">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-slate-200">{a.title}</span>
                <span className="badge-yellow">{a.audience === 'staff' ? 'Staff / Teachers' : a.audience === 'class' ? `Parents · Class ${a.targetClass || ''}` : 'All Parents'}</span>
                {a.isUrgent && <span className="badge-yellow">Urgent</span>}
              </div>
              <p className="text-sm text-slate-400 mt-1">{a.body}</p>
              <div className="text-xs text-slate-600 mt-2">{new Date(a.createdAt).toLocaleString()}</div>
            </div>
            <button onClick={() => setDel(a._id)} className="text-slate-500 hover:text-red-400"><Trash2 size={14}/></button>
          </div>
        ))}
      </div>

      {modal && ReactDOM.createPortal(
        <div onClick={() => setModal(false)} style={MODAL_OVERLAY}>
          <div onClick={e => e.stopPropagation()} style={{width:'100%',maxWidth:520,margin:'0 16px',borderRadius:16,overflow:'hidden',boxShadow:'0 25px 60px rgba(0,0,0,0.5)',background:'#ffffff'}}>
            {/* Header */}
            <div style={{background:'#7c3aed',padding:'18px 24px',display:'flex',alignItems:'center',justifyContent:'space-between'}}>
              <div style={{display:'flex',alignItems:'center',gap:12}}>
                <div style={{width:38,height:38,borderRadius:10,background:'rgba(255,255,255,0.2)',display:'flex',alignItems:'center',justifyContent:'center'}}>
                  <Megaphone size={18} color="#fff"/>
                </div>
                <div>
                  <div style={{fontWeight:700,color:'#fff',fontSize:15}}>New Announcement</div>
                  <div style={{color:'#ddd6fe',fontSize:12,marginTop:1}}>Choose who should receive this announcement</div>
                </div>
              </div>
              <button onClick={() => setModal(false)} style={{width:32,height:32,borderRadius:8,border:'none',background:'rgba(255,255,255,0.18)',cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'center'}}>
                <X size={15} color="#fff"/>
              </button>
            </div>
            {/* Body */}
            <form onSubmit={submit} style={{padding:'20px 24px',display:'grid',gap:14,background:'#f8fafc'}}>
              <div>
                <label style={{display:'block',fontSize:11,fontWeight:700,color:'#1e293b',marginBottom:6}}>Title *</label>
                <input value={form.title} onChange={set('title')} required placeholder="Announcement title"
                  style={{background:'#fff',border:'1.5px solid #e2e8f0',color:'#1e293b',borderRadius:8,padding:'9px 12px',width:'100%',fontSize:13,outline:'none',boxSizing:'border-box'}}/>
              </div>
              <div>
                <label style={{display:'block',fontSize:11,fontWeight:700,color:'#1e293b',marginBottom:6}}>Message *</label>
                <textarea value={form.body} onChange={set('body')} required placeholder="Write your announcement here..." rows={4}
                  style={{background:'#fff',border:'1.5px solid #e2e8f0',color:'#1e293b',borderRadius:8,padding:'9px 12px',width:'100%',fontSize:13,outline:'none',resize:'none',boxSizing:'border-box'}}/>
              </div>
              <div>
                <label style={{display:'block',fontSize:11,fontWeight:700,color:'#1e293b',marginBottom:6}}>Audience *</label>
                <select value={form.audience} onChange={set('audience')} style={{background:'#fff',border:'1.5px solid #e2e8f0',color:'#1e293b',borderRadius:8,padding:'9px 12px',width:'100%',fontSize:13}}>
                  <option value="staff">Teachers & Staff only</option>
                  <option value="all">All parents</option>
                  <option value="class">Parents of a selected class</option>
                </select>
              </div>
              {form.audience === 'class' && <div>
                <label style={{display:'block',fontSize:11,fontWeight:700,color:'#1e293b',marginBottom:6}}>Class *</label>
                <input value={form.targetClass} onChange={set('targetClass')} required placeholder="e.g. Class 8" style={{background:'#fff',border:'1.5px solid #e2e8f0',color:'#1e293b',borderRadius:8,padding:'9px 12px',width:'100%',fontSize:13}}/>
              </div>}
              <div>
                <label style={{display:'block',fontSize:11,fontWeight:700,color:'#1e293b',marginBottom:6}}>Schedule (optional)</label>
                <input type="datetime-local" value={form.scheduledAt} onChange={set('scheduledAt')}
                  style={{background:'#fff',border:'1.5px solid #e2e8f0',color:'#1e293b',borderRadius:8,padding:'9px 12px',width:'100%',fontSize:13,outline:'none',boxSizing:'border-box'}}/>
              </div>
              <label style={{display:'flex',alignItems:'center',gap:8,fontSize:13,color:'#374151',cursor:'pointer'}}>
                <input type="checkbox" checked={form.isUrgent} onChange={e => setForm(f => ({ ...f, isUrgent: e.target.checked }))} style={{accentColor:'#7c3aed',width:15,height:15}}/>
                Mark as Urgent
              </label>
              <div style={{padding:'10px 14px',background:'#eff6ff',borderRadius:8,border:'1px solid #bfdbfe',fontSize:12,color:'#1d4ed8'}}>
                {form.audience === 'staff' ? 'Only teachers and staff will see this announcement.' : 'Parents in the selected audience will receive an SMS Horizon message when the notice is published (if an approved template is configured).'}
              </div>
              <div style={{display:'flex',gap:10,justifyContent:'flex-end',paddingTop:4}}>
                <button type="button" onClick={() => setModal(false)}
                  style={{padding:'9px 20px',borderRadius:8,border:'1.5px solid #cbd5e1',background:'#fff',color:'#475569',fontWeight:600,fontSize:13,cursor:'pointer'}}>Cancel</button>
                <button type="submit"
                  style={{padding:'9px 24px',borderRadius:8,border:'none',background:'#7c3aed',color:'#fff',fontWeight:700,fontSize:13,cursor:'pointer'}}>Post Announcement</button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      <ConfirmModal open={!!del} title="Delete Announcement" message="This cannot be undone." onConfirm={async () => { await api.delete(`/announcements/${del}`); setDel(null); load(); toast.success('Deleted'); }} onCancel={() => setDel(null)} />
    </div>
  );
}
