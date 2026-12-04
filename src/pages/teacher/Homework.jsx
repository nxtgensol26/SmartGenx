import React, { useCallback, useEffect, useState, useRef } from 'react';
import ReactDOM from 'react-dom';
import { Plus, X, CheckCircle, Clock, BookOpen } from 'lucide-react';
import api from '../../api';
import toast from 'react-hot-toast';
import BlockedPage from '../../components/BlockedPage';
import ConfirmModal from '../../components/ConfirmModal';
import PageToolbar from '../../components/PageToolbar';
import { formatDate } from '../../utils/date';

const MODAL_OVERLAY = { position:'fixed',inset:0,zIndex:9999,display:'flex',alignItems:'center',justifyContent:'center',background:'rgba(10,12,30,0.82)' };

const getUser = () => { try { return JSON.parse(localStorage.getItem('sgx_user')); } catch { return null; } };
const EMPTY = { class: '', subject: '', title: '', description: '', dueDate: '' };

export default function TeacherHomework() {
  const user = getUser();
  const [blocked, setBlocked] = useState(false);
  const [homework, setHomework] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [del, setDel] = useState(null);
  const printRef = useRef();

  const load = useCallback(() => {
    setLoading(true);
    api.get('/homework').then(r => setHomework(Array.isArray(r.data) ? r.data : [])).catch(err => {
      if (err.response?.data?.blocked) setBlocked(true);
      else toast.error('Load failed');
    }).finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!user?.permissions?.homework) { setBlocked(true); return; }
    load();
  }, [load, user?.permissions?.homework]);

  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    try {
      const fd = new FormData();
      Object.entries(form).forEach(([k, v]) => fd.append(k, v));
      await api.post('/homework', fd);
      toast.success('Homework assigned'); setModal(false); setForm(EMPTY); load();
    } catch (err) {
      if (err.response?.data?.blocked) setBlocked(true);
      else toast.error('Save failed');
    }
  };

  const toggleSubmission = async (hwId, studentId, currentStatus) => {
    try {
      await api.patch(`/homework/${hwId}/submission`, { studentId, status: currentStatus === 'done' ? 'pending' : 'done' });
      load();
    } catch { toast.error('Update failed'); }
  };

  if (blocked) return <BlockedPage />;

  const csvRows = homework.map(h => [h.title, h.class, h.subject, formatDate(h.dueDate), (h.submissions||[]).filter(s=>s.status==='done').length + '/' + (h.submissions||[]).length]);

  return (
    <div className="p-6 space-y-5 fade-in" ref={printRef}>
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-200">Homework</h1>
          <p className="text-slate-500 text-sm">{homework.length} assignments</p>
        </div>
        <div className="flex gap-3 flex-wrap">
          <PageToolbar printRef={printRef} title="Homework" columns={['Title','Class','Subject','Due Date','Submissions']} rows={csvRows} supportImport={false} supportJSON={false} />
          <button onClick={() => { setForm({ ...EMPTY, class: user?.assignedClasses?.[0] || '', subject: user?.assignedSubjects?.[0] || '' }); setModal(true); }} className="btn-primary flex items-center gap-2"><Plus size={15}/> Assign</button>
        </div>
      </div>

      <div className="space-y-4">
        {loading && <div className="card py-12 text-center text-slate-500 animate-pulse">Loading...</div>}
        {!loading && homework.length === 0 && <div className="card py-12 text-center text-slate-500">No homework assigned yet</div>}
        {homework.map(hw => {
          const done = (hw.submissions||[]).filter(s => s.status === 'done').length;
          const total = (hw.submissions||[]).length;
          const overdue = new Date(hw.dueDate) < new Date();
          return (
            <div key={hw._id} className="card">
              <div className="flex items-start justify-between gap-3">
                <div className="flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-slate-200">{hw.title}</span>
                    <span className="badge-blue">{hw.class}</span>
                    <span className="badge-yellow">{hw.subject}</span>
                    {overdue && <span className="badge-red">Overdue</span>}
                  </div>
                  {hw.description && <p className="text-sm text-slate-400 mt-1">{hw.description}</p>}
                  <div className="flex items-center gap-4 mt-2 text-xs text-slate-500">
                    <span className="flex items-center gap-1"><Clock size={12}/> Due: {formatDate(hw.dueDate)}</span>
                    <span className="flex items-center gap-1 text-brand"><CheckCircle size={12}/> {done}/{total} submitted</span>
                  </div>
                </div>
                <button onClick={() => setDel(hw._id)} className="text-slate-500 hover:text-red-400 text-xs">Delete</button>
              </div>

              {hw.submissions?.length > 0 && (
                <div className="mt-3 pt-3 border-t border-bg-border">
                  <div className="text-xs text-slate-500 mb-2">Submission Status</div>
                  <div className="grid grid-cols-3 gap-2">
                    {hw.submissions.map(sub => (
                      <button
                        key={sub.studentId}
                        onClick={() => toggleSubmission(hw._id, sub.studentId, sub.status)}
                        className={`text-xs px-2 py-1.5 rounded border text-left flex items-center gap-1.5 transition-colors ${sub.status === 'done' ? 'bg-brand/10 border-brand/30 text-brand' : 'bg-bg-elevated border-bg-border text-slate-400 hover:border-slate-500'}`}
                      >
                        {sub.status === 'done' ? <CheckCircle size={10}/> : <Clock size={10}/>}
                        {sub.studentName || 'Student'}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {modal && ReactDOM.createPortal(
        <div onClick={() => setModal(false)} style={MODAL_OVERLAY}>
          <div onClick={e => e.stopPropagation()} style={{width:'100%',maxWidth:520,margin:'0 16px',borderRadius:16,overflow:'hidden',boxShadow:'0 25px 60px rgba(0,0,0,0.6)',background:'#ffffff'}}>
            {/* Header */}
            <div style={{background:'#7c3aed',padding:'18px 24px',display:'flex',alignItems:'center',justifyContent:'space-between'}}>
              <div style={{display:'flex',alignItems:'center',gap:12}}>
                <div style={{width:38,height:38,borderRadius:10,background:'rgba(255,255,255,0.2)',display:'flex',alignItems:'center',justifyContent:'center'}}>
                  <BookOpen size={18} color="#fff"/>
                </div>
                <div>
                  <div style={{fontWeight:700,color:'#fff',fontSize:15}}>Assign Homework</div>
                  <div style={{color:'#ddd6fe',fontSize:12,marginTop:1}}>Fill in assignment details</div>
                </div>
              </div>
              <button onClick={() => setModal(false)} style={{width:32,height:32,borderRadius:8,border:'none',background:'rgba(255,255,255,0.18)',cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'center'}}>
                <X size={15} color="#fff"/>
              </button>
            </div>
            {/* Body */}
            <form onSubmit={submit} style={{padding:'20px 24px',display:'grid',gap:14,background:'#f8fafc'}}>
              <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:12}}>
                <div>
                  <label style={{display:'block',fontSize:11,fontWeight:700,color:'#1e293b',marginBottom:6}}>Class *</label>
                  <select value={form.class} onChange={set('class')} required style={{background:'#fff',border:'1.5px solid #e2e8f0',color:'#1e293b',borderRadius:8,padding:'9px 12px',width:'100%',fontSize:13,outline:'none'}}>
                    <option value="">Select</option>
                    {(user?.assignedClasses || []).map(c => <option key={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label style={{display:'block',fontSize:11,fontWeight:700,color:'#1e293b',marginBottom:6}}>Subject *</label>
                  <select value={form.subject} onChange={set('subject')} required style={{background:'#fff',border:'1.5px solid #e2e8f0',color:'#1e293b',borderRadius:8,padding:'9px 12px',width:'100%',fontSize:13,outline:'none'}}>
                    <option value="">Select</option>
                    {(user?.assignedSubjects || []).map(s => <option key={s}>{s}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <label style={{display:'block',fontSize:11,fontWeight:700,color:'#1e293b',marginBottom:6}}>Title *</label>
                <input value={form.title} onChange={set('title')} required placeholder="e.g. Chapter 5 Exercise"
                  style={{background:'#fff',border:'1.5px solid #e2e8f0',color:'#1e293b',borderRadius:8,padding:'9px 12px',width:'100%',fontSize:13,outline:'none',boxSizing:'border-box'}}/>
              </div>
              <div>
                <label style={{display:'block',fontSize:11,fontWeight:700,color:'#1e293b',marginBottom:6}}>Description</label>
                <textarea rows={3} value={form.description} onChange={set('description')} placeholder="Homework instructions..."
                  style={{background:'#fff',border:'1.5px solid #e2e8f0',color:'#1e293b',borderRadius:8,padding:'9px 12px',width:'100%',fontSize:13,outline:'none',resize:'none',boxSizing:'border-box'}}/>
              </div>
              <div>
                <label style={{display:'block',fontSize:11,fontWeight:700,color:'#1e293b',marginBottom:6}}>Due Date *</label>
                <input type="date" value={form.dueDate} onChange={set('dueDate')} required min={new Date().toISOString().slice(0,10)}
                  style={{background:'#fff',border:'1.5px solid #e2e8f0',color:'#1e293b',borderRadius:8,padding:'9px 12px',width:'100%',fontSize:13,outline:'none',boxSizing:'border-box'}}/>
              </div>
              <div style={{display:'flex',gap:10,justifyContent:'flex-end',paddingTop:8,borderTop:'1px solid #e2e8f0'}}>
                <button type="button" onClick={() => setModal(false)}
                  style={{padding:'9px 20px',borderRadius:8,border:'1.5px solid #cbd5e1',background:'#fff',color:'#475569',fontWeight:600,fontSize:13,cursor:'pointer'}}>Cancel</button>
                <button type="submit"
                  style={{padding:'9px 24px',borderRadius:8,border:'none',background:'#7c3aed',color:'#fff',fontWeight:700,fontSize:13,cursor:'pointer'}}>Assign Homework</button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      <ConfirmModal open={!!del} title="Delete Homework" message="This will delete this homework assignment." onConfirm={async () => { await api.delete(`/homework/${del}`); setDel(null); load(); toast.success('Deleted'); }} onCancel={() => setDel(null)} />


    </div>
  );
}
