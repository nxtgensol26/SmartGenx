import React, { useEffect, useState, useRef } from 'react';
import ReactDOM from 'react-dom';
import { Plus, X, Send, RefreshCw, PlayCircle, PauseCircle, Trash2, Bell, Clock } from 'lucide-react';
import api from '../../api';
import toast from 'react-hot-toast';
import DataTable from '../../components/DataTable';
import ConfirmModal from '../../components/ConfirmModal';
import PageToolbar from '../../components/PageToolbar';

const DEFAULT_TPL = 'Dear Parent, {studentName} has a pending fee of ₹{amount} due on {dueDate}. Please clear dues at the earliest. — {schoolName}';

const EMPTY = {
  type: 'manual', target: 'all_defaulters', targetClass: '', targetStudentIds: [],
  messageTemplate: DEFAULT_TPL,
  channels: { sms: true, whatsapp: false },
  schedule: { frequency: 'monthly', dayOfMonth: 1, time: '09:00' },
  scheduledDate: '',
  scheduledTime: '',
  isActive: true,
};

const MODAL_OVERLAY = { position:'fixed',inset:0,zIndex:9999,display:'flex',alignItems:'center',justifyContent:'center',background:'rgba(10,12,30,0.80)' };

export default function AdminFeeReminders() {
  const [reminders, setReminders] = useState([]);
  const [students, setStudents] = useState([]);
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [preview, setPreview] = useState('');
  const [sending, setSending] = useState(false);
  const [del, setDel] = useState(null);
  const [logModal, setLogModal] = useState(null);
  const printRef = useRef();

  const load = () => {
    api.get('/reminders').then((r) => setReminders(r.data)).catch(() => {});
    api.get('/students').then((r) => setStudents(r.data)).catch(() => {});
  };
  useEffect(load, []);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const setChannel = (k) => (e) => setForm((f) => ({ ...f, channels: { ...f.channels, [k]: e.target.checked } }));
  const setSched = (k) => (e) => setForm((f) => ({ ...f, schedule: { ...f.schedule, [k]: e.target.value } }));

  const updatePreview = (tpl) => {
    setPreview(tpl.replace('{studentName}', 'Rahul Sharma').replace('{amount}', '5000').replace('{dueDate}', '30 Apr 2026').replace('{schoolName}', 'My School'));
  };

  const handleTemplateChange = (e) => {
    setForm((f) => ({ ...f, messageTemplate: e.target.value }));
    updatePreview(e.target.value);
  };

  const toggleStudent = (id) => {
    setForm(f => ({
      ...f,
      targetStudentIds: f.targetStudentIds.includes(id)
        ? f.targetStudentIds.filter(x => x !== id)
        : [...f.targetStudentIds, id],
    }));
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!form.channels.sms && !form.channels.whatsapp) return toast.error('Select at least one channel');
    if (form.target === 'selected' && form.targetStudentIds.length === 0) return toast.error('Select at least one student');
    try {
      await api.post('/reminders', form);
      toast.success('Reminder saved'); setModal(false); load();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Save failed');
    }
  };

  const sendManual = async (reminder) => {
    setSending(reminder._id);
    try {
      const r = await api.post('/reminders/send', { ...reminder, reminderId: reminder._id });
      toast.success(`Sent ${r.data.sent} messages`);
      load();
    } catch { toast.error('Send failed'); }
    finally { setSending(null); }
  };

  const toggleActive = async (r) => {
    try { await api.put(`/reminders/${r._id}`, { isActive: !r.isActive }); load(); }
    catch { toast.error('Update failed'); }
  };

  const retryFailed = async (reminderId) => {
    try {
      const r = await api.post('/reminders/retry-failed', { reminderId });
      toast.success(`Retried ${r.data.retried} messages`); load();
    } catch { toast.error('Retry failed'); }
  };

  const tableColumns = [
    { label: 'Type', accessor: 'type', render: (r) => <span className={r.type === 'scheduled' ? 'badge-blue' : 'badge-green'}>{r.type}</span> },
    { label: 'Target', accessor: 'target', render: (r) => r.target === 'selected' ? `${r.targetStudentIds?.length || 0} students` : r.target.replace('_', ' ') },
    { label: 'Channels', key: 'ch', render: (r) => [r.channels?.sms && 'SMS', r.channels?.whatsapp && 'WhatsApp'].filter(Boolean).join(' + ') || '—' },
    { label: 'Send At', key: 'delay', render: (r) => r.scheduledDate ? `${r.scheduledDate}${r.scheduledTime ? ' ' + r.scheduledTime : ''}` : 'Immediate' },
    { label: 'Schedule', key: 'sched', render: (r) => r.type === 'scheduled' ? `${r.schedule?.frequency} @ ${r.schedule?.time}` : 'Manual' },
    { label: 'Last Run', accessor: 'lastRunAt', render: (r) => r.lastRunAt ? new Date(r.lastRunAt).toLocaleString() : '—' },
    { label: 'Status', key: 'status', render: (r) => r.type === 'scheduled' ? (r.isActive ? <span className="badge-green">Active</span> : <span className="badge-red">Paused</span>) : '—' },
    {
      label: 'Actions', key: 'a', sortable: false,
      render: (r) => (
        <div className="flex gap-1">
          <button onClick={() => sendManual(r)} disabled={sending === r._id} title="Send Now" className="p-1.5 rounded hover:bg-brand/10 text-slate-400 hover:text-brand">
            {sending === r._id ? <RefreshCw size={13} className="animate-spin"/> : <Send size={13}/>}
          </button>
          {r.type === 'scheduled' && (
            <button onClick={() => toggleActive(r)} title={r.isActive ? 'Pause' : 'Resume'} className="p-1.5 rounded hover:bg-bg-elevated text-slate-400 hover:text-yellow-400">
              {r.isActive ? <PauseCircle size={13}/> : <PlayCircle size={13}/>}
            </button>
          )}
          <button onClick={() => setLogModal(r)} title="View Log" className="p-1.5 rounded hover:bg-bg-elevated text-slate-400 hover:text-blue-400 text-xs">Log</button>
          <button onClick={() => setDel(r._id)} className="p-1.5 rounded hover:bg-red-500/10 text-slate-400 hover:text-red-400"><Trash2 size={13}/></button>
        </div>
      ),
    },
  ];

  const csvRows = reminders.map((r) => [r.type, r.target, r.lastRunAt ? new Date(r.lastRunAt).toLocaleString() : '—']);

  const inputStyle = {background:'#fff',border:'1.5px solid #e2e8f0',color:'#1e293b',borderRadius:8,padding:'9px 12px',width:'100%',fontSize:13,outline:'none',boxSizing:'border-box'};
  const labelStyle = {display:'block',fontSize:11,fontWeight:700,color:'#1e293b',marginBottom:6};

  return (
    <div className="p-6 space-y-5 fade-in" ref={printRef}>
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-200">Fee Reminders</h1>
          <p className="text-slate-500 text-sm">Manual & Scheduled SMS / WhatsApp reminders</p>
        </div>
        <div className="flex gap-3 flex-wrap">
          <PageToolbar printRef={printRef} title="Reminder Log" columns={['Type','Target','Last Run']} rows={csvRows} onRefresh={load} supportImport={false} supportJSON={false} />
          <button onClick={() => { setForm(EMPTY); updatePreview(DEFAULT_TPL); setModal(true); }} className="btn-primary flex items-center gap-2">
            <Plus size={15}/> New Reminder
          </button>
        </div>
      </div>

      <DataTable columns={tableColumns} data={reminders} emptyMessage="No reminders configured yet" />

      {/* Configure Reminder Modal */}
      {modal && ReactDOM.createPortal(
        <div onClick={() => setModal(false)} style={MODAL_OVERLAY}>
          <div onClick={e => e.stopPropagation()} style={{width:'100%',maxWidth:640,margin:'0 16px',borderRadius:16,overflow:'hidden',boxShadow:'0 25px 60px rgba(0,0,0,0.5)',display:'flex',flexDirection:'column',maxHeight:'92vh',background:'#ffffff'}}>
            {/* Header */}
            <div style={{background:'#1a56db',padding:'18px 24px',display:'flex',alignItems:'center',justifyContent:'space-between',flexShrink:0}}>
              <div style={{display:'flex',alignItems:'center',gap:12}}>
                <div style={{width:38,height:38,borderRadius:10,background:'rgba(255,255,255,0.2)',display:'flex',alignItems:'center',justifyContent:'center'}}>
                  <Bell size={18} color="#fff"/>
                </div>
                <div>
                  <div style={{fontWeight:700,color:'#fff',fontSize:15}}>Configure Reminder</div>
                  <div style={{color:'#bfdbfe',fontSize:12,marginTop:1}}>Set up a fee reminder with optional timer</div>
                </div>
              </div>
              <button onClick={() => setModal(false)} style={{width:32,height:32,borderRadius:8,border:'none',background:'rgba(255,255,255,0.18)',cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'center'}}>
                <X size={15} color="#fff"/>
              </button>
            </div>

            {/* Body */}
            <div style={{overflowY:'auto',flex:1,background:'#f8fafc',padding:'20px 24px'}}>
              <form onSubmit={submit} style={{display:'grid',gap:16}}>

                {/* Type + Target */}
                <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:12}}>
                  <div>
                    <label style={labelStyle}>Type</label>
                    <select value={form.type} onChange={set('type')} style={inputStyle}>
                      <option value="manual">Manual (Send Now)</option>
                      <option value="scheduled">Scheduled (Automatic)</option>
                    </select>
                  </div>
                  <div>
                    <label style={labelStyle}>Target</label>
                    <select value={form.target} onChange={set('target')} style={inputStyle}>
                      <option value="all_defaulters">All Defaulters</option>
                      <option value="class">Specific Class</option>
                      <option value="selected">Selected Students</option>
                    </select>
                  </div>
                  {form.target === 'class' && (
                    <div>
                      <label style={labelStyle}>Class</label>
                      <input value={form.targetClass} onChange={set('targetClass')} placeholder="e.g. 10-A" style={inputStyle}/>
                    </div>
                  )}
                </div>

                {/* Selected Students */}
                {form.target === 'selected' && (
                  <div>
                    <label style={labelStyle}>Select Students ({form.targetStudentIds.length} selected)</label>
                    <div style={{background:'#fff',border:'1.5px solid #e2e8f0',borderRadius:8,maxHeight:180,overflowY:'auto',padding:8}}>
                      {students.length === 0 && <div style={{fontSize:12,color:'#475569',padding:8}}>No students loaded</div>}
                      {students.map(s => (
                        <label key={s._id} style={{display:'flex',alignItems:'center',gap:8,padding:'5px 8px',cursor:'pointer',borderRadius:6,background:form.targetStudentIds.includes(s._id)?'#eff6ff':'transparent'}}>
                          <input type="checkbox" checked={form.targetStudentIds.includes(s._id)} onChange={() => toggleStudent(s._id)} style={{accentColor:'#1a56db'}}/>
                          <span style={{fontSize:13,color:'#1e293b'}}>{s.name}</span>
                          <span style={{fontSize:11,color:'#64748b',marginLeft:'auto'}}>Class {s.class}{s.section?'-'+s.section:''}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}

                {/* Timer / Scheduled Send */}
                <div style={{background:'#eff6ff',borderRadius:10,padding:'14px 16px',border:'1px solid #bfdbfe'}}>
                  <div style={{display:'flex',alignItems:'center',gap:8,marginBottom:10}}>
                    <Clock size={15} color="#1a56db"/>
                    <span style={{fontSize:12,fontWeight:700,color:'#1e40af'}}>Schedule Send Date &amp; Time</span>
                  </div>
                  <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:12}}>
                    <div>
                      <label style={{...labelStyle,color:'#1e40af'}}>Date</label>
                      <input type="date" value={form.scheduledDate} onChange={set('scheduledDate')} style={inputStyle}
                        min={new Date().toISOString().slice(0,10)}/>
                    </div>
                    <div>
                      <label style={{...labelStyle,color:'#1e40af'}}>Time</label>
                      <input type="time" value={form.scheduledTime} onChange={set('scheduledTime')} style={inputStyle}/>
                    </div>
                  </div>
                  <div style={{fontSize:11,color:'#64748b',marginTop:8}}>
                    {form.scheduledDate && form.scheduledTime
                      ? `📅 Will send on ${form.scheduledDate} at ${form.scheduledTime}`
                      : 'Leave empty for immediate delivery.'}
                  </div>
                </div>

                {/* Schedule (if scheduled type) */}
                {form.type === 'scheduled' && (
                  <div style={{background:'#f0f9ff',borderRadius:10,padding:'14px 16px',border:'1px solid #bae6fd',display:'grid',gridTemplateColumns:'1fr 1fr 1fr',gap:12}}>
                    <div>
                      <label style={labelStyle}>Frequency</label>
                      <select value={form.schedule.frequency} onChange={setSched('frequency')} style={inputStyle}>
                        <option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="one-time">One-time</option>
                      </select>
                    </div>
                    {form.schedule.frequency === 'monthly' && (
                      <div>
                        <label style={labelStyle}>Day of Month</label>
                        <input type="number" min="1" max="31" value={form.schedule.dayOfMonth} onChange={setSched('dayOfMonth')} style={inputStyle}/>
                      </div>
                    )}
                    <div>
                      <label style={labelStyle}>Time</label>
                      <input type="time" value={form.schedule.time} onChange={setSched('time')} style={inputStyle}/>
                    </div>
                  </div>
                )}

                {/* Message Template */}
                <div>
                  <label style={labelStyle}>Message Template</label>
                  <textarea rows={4} value={form.messageTemplate} onChange={handleTemplateChange}
                    style={{...inputStyle,resize:'none',fontFamily:'monospace',fontSize:12}}/>
                  <div style={{fontSize:11,color:'#64748b',marginTop:4}}>
                    Variables: <code style={{background:'#f1f5f9',padding:'1px 5px',borderRadius:4}}>{'{studentName}'}</code>&nbsp;
                    <code style={{background:'#f1f5f9',padding:'1px 5px',borderRadius:4}}>{'{amount}'}</code>&nbsp;
                    <code style={{background:'#f1f5f9',padding:'1px 5px',borderRadius:4}}>{'{dueDate}'}</code>&nbsp;
                    <code style={{background:'#f1f5f9',padding:'1px 5px',borderRadius:4}}>{'{schoolName}'}</code>
                  </div>
                </div>

                {/* Preview */}
                {preview && (
                  <div style={{padding:'12px 14px',background:'#f0fdf4',border:'1px solid #bbf7d0',borderRadius:8}}>
                    <div style={{fontSize:11,fontWeight:700,color:'#166534',marginBottom:6}}>Message Preview:</div>
                    <div style={{fontSize:13,color:'#1e293b'}}>{preview}</div>
                  </div>
                )}

                {/* Channels */}
                <div style={{display:'flex',gap:24}}>
                  {[['sms','SMS'],['whatsapp','WhatsApp']].map(([k,label]) => (
                    <label key={k} style={{display:'flex',alignItems:'center',gap:8,fontSize:13,color:'#374151',cursor:'pointer'}}>
                      <input type="checkbox" checked={form.channels[k]} onChange={setChannel(k)} style={{accentColor:'#1a56db',width:15,height:15}}/>
                      {label}
                    </label>
                  ))}
                </div>

                <div style={{display:'flex',gap:10,justifyContent:'flex-end',paddingTop:8,borderTop:'1px solid #e2e8f0'}}>
                  <button type="button" onClick={() => setModal(false)}
                    style={{padding:'9px 20px',borderRadius:8,border:'1.5px solid #cbd5e1',background:'#fff',color:'#475569',fontWeight:600,fontSize:13,cursor:'pointer'}}>Cancel</button>
                  <button type="submit"
                    style={{padding:'9px 24px',borderRadius:8,border:'none',background:'#1a56db',color:'#fff',fontWeight:700,fontSize:13,cursor:'pointer'}}>Save Reminder</button>
                </div>
              </form>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Log Modal */}
      {logModal && ReactDOM.createPortal(
        <div onClick={() => setLogModal(null)} style={MODAL_OVERLAY}>
          <div onClick={e => e.stopPropagation()} style={{width:'100%',maxWidth:680,margin:'0 16px',borderRadius:16,overflow:'hidden',boxShadow:'0 25px 60px rgba(0,0,0,0.5)',display:'flex',flexDirection:'column',maxHeight:'80vh',background:'#1e2044'}}>
            <div style={{padding:'18px 24px',display:'flex',alignItems:'center',justifyContent:'space-between',borderBottom:'1px solid rgba(99,102,241,0.2)'}}>
              <div style={{fontWeight:700,color:'#1e293b',fontSize:15}}>Reminder Log</div>
              <div style={{display:'flex',gap:8,alignItems:'center'}}>
                {logModal.log?.some(l => l.status === 'failed') && (
                  <button onClick={() => retryFailed(logModal._id)} className="btn-secondary text-xs flex items-center gap-1"><RefreshCw size={12}/> Retry Failed</button>
                )}
                <button onClick={() => setLogModal(null)} style={{background:'none',border:'none',cursor:'pointer',color:'#475569'}}><X size={18}/></button>
              </div>
            </div>
            <div style={{overflowY:'auto',flex:1}}>
              <table className="table-base">
                <thead><tr><th className="th">Sent At</th><th className="th">Recipient</th><th className="th">Channel</th><th className="th">Status</th></tr></thead>
                <tbody>
                  {(logModal.log || []).length === 0
                    ? <tr><td colSpan="4" className="td text-center text-slate-500 py-8">No log entries yet</td></tr>
                    : [...logModal.log].reverse().map((l, i) => (
                        <tr key={i} className="tr-hover">
                          <td className="td text-xs">{new Date(l.sentAt).toLocaleString()}</td>
                          <td className="td text-xs">{l.recipient}</td>
                          <td className="td text-xs capitalize">{l.channel}</td>
                          <td className="td"><span className={l.status === 'delivered' ? 'badge-green' : 'badge-red'}>{l.status}</span></td>
                        </tr>
                      ))
                  }
                </tbody>
              </table>
            </div>
          </div>
        </div>,
        document.body
      )}

      <ConfirmModal open={!!del} title="Delete Reminder" message="This will delete this reminder configuration." onConfirm={async () => { await api.delete(`/reminders/${del}`); setDel(null); load(); toast.success('Deleted'); }} onCancel={() => setDel(null)} />
    </div>
  );
}
