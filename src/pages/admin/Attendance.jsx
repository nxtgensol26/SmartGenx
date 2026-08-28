import React, { useEffect, useState, useRef } from 'react';
import ReactDOM from 'react-dom';
import { ClipboardList, Check, X, Save, CalendarOff, Plus, Trash2 } from 'lucide-react';
import api from '../../api';
import toast from 'react-hot-toast';
import DataTable from '../../components/DataTable';
import PageToolbar from '../../components/PageToolbar';

const MODAL_OVERLAY = { position:'fixed',inset:0,zIndex:9999,display:'flex',alignItems:'center',justifyContent:'center',background:'rgba(10,12,30,0.75)' };

export default function AdminAttendance() {
  const [records, setRecords]   = useState([]);
  const [students, setStudents] = useState([]);
  const [loading, setLoading]   = useState(false);
  const [filter, setFilter]     = useState({ class: '', date: new Date().toISOString().slice(0,10) });
  const printRef = useRef();

  // Mark Attendance state
  const [markModal, setMarkModal]   = useState(false);
  const [markDate, setMarkDate]     = useState(new Date().toISOString().slice(0,10));
  const [markClass, setMarkClass]   = useState('');
  const [markData, setMarkData]     = useState({}); // { studentId: 'present'|'absent'|'leave' }
  const [markStudents, setMarkStudents] = useState([]);
  const [saving, setSaving]         = useState(false);

  // Holidays state
  const [holidays, setHolidays]         = useState([]);
  const [holidayModal, setHolidayModal] = useState(false);
  const [hForm, setHForm]               = useState({ date: '', name: '', type: 'holiday', description: '' });
  const [hSaving, setHSaving]           = useState(false);

  const loadHolidays = () => {
    const yr = new Date().getFullYear();
    api.get('/holidays', { params: { year: yr } }).then(r => setHolidays(r.data || [])).catch(() => {});
  };
  useEffect(loadHolidays, []);

  const todayHoliday = holidays.find(h => h.date?.slice(0,10) === filter.date);

  const addHoliday = async () => {
    if (!hForm.date || !hForm.name) { toast.error('Date and name required'); return; }
    setHSaving(true);
    try {
      await api.post('/holidays', hForm);
      toast.success(`Holiday "${hForm.name}" added`);
      setHForm({ date: '', name: '', type: 'holiday', description: '' });
      loadHolidays();
    } catch (err) { toast.error(err.response?.data?.error || 'Failed'); }
    finally { setHSaving(false); }
  };

  const deleteHoliday = async (id) => {
    try {
      await api.delete(`/holidays/${id}`);
      toast.success('Holiday removed');
      loadHolidays();
    } catch { toast.error('Failed'); }
  };

  const load = () => {
    if (!filter.date) return;
    setLoading(true);
    Promise.all([
      api.get('/attendance', { params: { class: filter.class, date: filter.date } }),
      api.get('/students', { params: { class: filter.class } }),
    ]).then(([att, stu]) => {
      setRecords(att.data);
      setStudents(stu.data);
    }).catch(() => toast.error('Load failed')).finally(() => setLoading(false));
  };
  useEffect(load, [filter]);

  // When mark modal opens with a class: load students & prefill existing records
  const openMarkModal = async () => {
    const cls = filter.class || markClass;
    setMarkClass(cls);
    setMarkDate(filter.date);
    if (cls) {
      try {
        const [stuRes, attRes] = await Promise.all([
          api.get('/students', { params: { class: cls } }),
          api.get('/attendance', { params: { class: cls, date: filter.date } }),
        ]);
        const stuList = stuRes.data || [];
        setMarkStudents(stuList);
        const pre = {};
        stuList.forEach(s => {
          const rec = (attRes.data || []).find(r => r.studentId === s._id || r.student_id === s._id);
          pre[s._id] = rec?.status || 'present';
        });
        setMarkData(pre);
      } catch { toast.error('Could not load students'); return; }
    } else {
      setMarkStudents([]);
      setMarkData({});
    }
    setMarkModal(true);
  };

  const handleClassChange = async (cls) => {
    setMarkClass(cls);
    if (!cls) { setMarkStudents([]); setMarkData({}); return; }
    try {
      const [stuRes, attRes] = await Promise.all([
        api.get('/students', { params: { class: cls } }),
        api.get('/attendance', { params: { class: cls, date: markDate } }),
      ]);
      const stuList = stuRes.data || [];
      setMarkStudents(stuList);
      const pre = {};
      stuList.forEach(s => {
        const rec = (attRes.data || []).find(r => r.studentId === s._id || r.student_id === s._id);
        pre[s._id] = rec?.status || 'present';
      });
      setMarkData(pre);
    } catch { toast.error('Load failed'); }
  };

  const markAll = (status) => {
    const next = {};
    markStudents.forEach(s => { next[s._id] = status; });
    setMarkData(next);
  };

  const saveAttendance = async () => {
    if (!markClass) { toast.error('Select a class'); return; }
    if (!markStudents.length) { toast.error('No students in this class'); return; }
    setSaving(true);
    try {
      const payload = markStudents.map(s => ({
        studentId: s._id,
        studentName: s.name,
        class: s.class,
        section: s.section,
        date: markDate,
        status: markData[s._id] || 'present',
      }));
      await api.post('/attendance/bulk', { records: payload });
      toast.success(`✅ Attendance saved for Class ${markClass} — ${markDate}`);
      setMarkModal(false);
      load();
    } catch (err) { toast.error(err.response?.data?.error || 'Save failed'); }
    finally { setSaving(false); }
  };

  const getStatus = (studentId) => records.find(r => r.studentId === studentId || r.studentId?._id === studentId)?.status || '—';

  const statusBadge = (s) => {
    if (s === 'present') return <span className="badge-green">Present</span>;
    if (s === 'absent')  return <span className="badge-red">Absent</span>;
    if (s === 'leave')   return <span className="badge-yellow">Leave</span>;
    return <span className="text-slate-600">—</span>;
  };

  const tableColumns = [
    { label: '#', key: 'i', render: (_, i) => i + 1, sortable: false },
    { label: 'Name', accessor: 'name' },
    { label: 'Roll No', accessor: 'rollNo' },
    { label: 'Class', accessor: 'class' },
    { label: 'Status', key: 'status', render: (r) => statusBadge(getStatus(r._id)) },
  ];

  const csvRows = students.map((s) => [s.name, s.rollNo, s.class, getStatus(s._id)]);

  const summary = {
    present: records.filter(r => r.status === 'present').length,
    absent:  records.filter(r => r.status === 'absent').length,
    leave:   records.filter(r => r.status === 'leave').length,
  };

  const classes = [...new Set(students.map(s => s.class).filter(Boolean))].sort((a,b)=>parseInt(a)-parseInt(b));

  return (
    <div className="p-6 space-y-5 fade-in" ref={printRef}>
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-200">Attendance Management</h1>
          <p className="text-slate-500 text-sm">View attendance records or mark attendance directly as admin</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <PageToolbar printRef={printRef} title="Attendance" columns={['Name','Roll No','Class','Status']} rows={csvRows} onRefresh={load} supportImport={false} supportJSON={false} />
          <button onClick={() => setHolidayModal(true)}
            style={{ display:'flex',alignItems:'center',gap:6,padding:'8px 14px',borderRadius:10,border:'1.5px solid rgba(220,38,38,0.3)',background:'rgba(220,38,38,0.06)',color:'#dc2626',fontWeight:700,fontSize:13,cursor:'pointer' }}>
            <CalendarOff size={14}/> Holidays ({holidays.length})
          </button>
          <button onClick={openMarkModal} disabled={!!todayHoliday}
            title={todayHoliday ? `Holiday: ${todayHoliday.name}` : 'Mark Attendance'}
            style={{ display:'flex',alignItems:'center',gap:6,padding:'8px 16px',borderRadius:10,border:'none',background:'linear-gradient(135deg,#6366f1,#8b5cf6)',color:'#fff',fontWeight:700,fontSize:13,cursor:todayHoliday?'not-allowed':'pointer',opacity:todayHoliday?0.5:1 }}>
            <ClipboardList size={14}/> Mark Attendance
          </button>
        </div>
      </div>

      <div className="flex gap-3 flex-wrap">
        <input className="input w-36" type="date" value={filter.date} onChange={e => setFilter(f => ({ ...f, date: e.target.value }))}/>
        <input className="input w-32" placeholder="Filter class" value={filter.class} onChange={e => setFilter(f => ({ ...f, class: e.target.value }))}/>
      </div>

      {/* Holiday banner */}
      {todayHoliday && (
        <div style={{ display:'flex',alignItems:'center',gap:12,padding:'12px 16px',borderRadius:12,background:'rgba(220,38,38,0.08)',border:'1px solid rgba(220,38,38,0.25)' }}>
          <CalendarOff size={20} style={{ color:'#dc2626',flexShrink:0 }}/>
          <div>
            <div style={{ fontSize:13, fontWeight:800, color:'#dc2626' }}>🎉 {todayHoliday.name}</div>
            <div style={{ fontSize:11, color:'#7f1d1d', marginTop:2 }}>This date is marked as a {todayHoliday.type || 'holiday'} — attendance will not be recorded.</div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-3 gap-4">
        <div className="card text-center"><div className="text-2xl font-bold text-brand">{summary.present}</div><div className="text-xs text-slate-500">Present</div></div>
        <div className="card text-center"><div className="text-2xl font-bold text-red-400">{summary.absent}</div><div className="text-xs text-slate-500">Absent</div></div>
        <div className="card text-center"><div className="text-2xl font-bold text-yellow-400">{summary.leave}</div><div className="text-xs text-slate-500">On Leave</div></div>
      </div>

      <DataTable columns={tableColumns} data={students} loading={loading} emptyMessage="Select a class and date to view attendance" />

      {/* ── Mark Attendance Modal ── */}
      {markModal && ReactDOM.createPortal(
        <div style={{ ...MODAL_OVERLAY, alignItems:'flex-start', paddingTop:32 }}>
          <div onClick={e => e.stopPropagation()}
            style={{ width:'100%', maxWidth:700, margin:'0 16px', borderRadius:16, overflow:'hidden', boxShadow:'0 25px 60px rgba(0,0,0,0.5)', display:'flex', flexDirection:'column', maxHeight:'90vh', background:'#fff' }}>

            {/* Header */}
            <div style={{ background:'linear-gradient(135deg,#6366f1,#8b5cf6)', padding:'16px 24px', display:'flex', alignItems:'center', justifyContent:'space-between', flexShrink:0 }}>
              <div style={{ display:'flex', alignItems:'center', gap:12 }}>
                <div style={{ width:38,height:38,borderRadius:10,background:'rgba(255,255,255,0.18)',display:'flex',alignItems:'center',justifyContent:'center' }}>
                  <ClipboardList size={18} color="#fff"/>
                </div>
                <div>
                  <div style={{ fontWeight:800, color:'#fff', fontSize:15 }}>Mark Attendance</div>
                  <div style={{ color:'#c4b5fd', fontSize:11, marginTop:1 }}>Admin override — mark attendance for any class on any date</div>
                </div>
              </div>
              <button onClick={() => setMarkModal(false)} style={{ width:32,height:32,borderRadius:8,border:'none',background:'rgba(255,255,255,0.15)',cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'center' }}>
                <X size={15} color="#fff"/>
              </button>
            </div>

            {/* Controls */}
            <div style={{ padding:'16px 24px', borderBottom:'1px solid #e2e8f0', flexShrink:0, background:'#f8fafc', display:'flex', gap:12, flexWrap:'wrap', alignItems:'flex-end' }}>
              <div>
                <label style={{ display:'block',fontSize:11,fontWeight:700,color:'#475569',marginBottom:4 }}>Date *</label>
                <input type="date" value={markDate} onChange={e => setMarkDate(e.target.value)}
                  style={{ background:'#fff',border:'1.5px solid #e2e8f0',color:'#1e293b',borderRadius:8,padding:'8px 12px',fontSize:13,outline:'none' }}/>
              </div>
              <div>
                <label style={{ display:'block',fontSize:11,fontWeight:700,color:'#475569',marginBottom:4 }}>Class *</label>
                <select value={markClass} onChange={e => handleClassChange(e.target.value)}
                  style={{ background:'#fff',border:'1.5px solid #e2e8f0',color:'#1e293b',borderRadius:8,padding:'8px 12px',fontSize:13,outline:'none',minWidth:140 }}>
                  <option value="">Select class</option>
                  {/* load all classes from students */}
                  {[...new Set([...classes, ...markStudents.map(s=>s.class)].filter(Boolean))].sort((a,b)=>parseInt(a)-parseInt(b)).map(c => (
                    <option key={c} value={c}>Class {c}</option>
                  ))}
                </select>
              </div>
              {markStudents.length > 0 && (
                <div style={{ marginLeft:'auto', display:'flex', gap:6 }}>
                  <span style={{ fontSize:12, color:'#64748b', alignSelf:'center', fontWeight:600 }}>Mark all:</span>
                  {[['present','#16a34a','Present'],['absent','#dc2626','Absent'],['leave','#b45309','Leave']].map(([s,c,l]) => (
                    <button key={s} onClick={() => markAll(s)}
                      style={{ padding:'5px 12px',borderRadius:7,border:`1.5px solid ${c}20`,background:`${c}10`,color:c,fontSize:12,fontWeight:700,cursor:'pointer' }}>
                      {l}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Student list */}
            <div style={{ flex:1, overflowY:'auto' }}>
              {!markClass && (
                <div style={{ textAlign:'center', padding:'48px 24px', color:'#94a3b8', fontSize:13 }}>
                  Select a class to load students
                </div>
              )}
              {markClass && markStudents.length === 0 && (
                <div style={{ textAlign:'center', padding:'48px 24px', color:'#94a3b8', fontSize:13 }}>
                  No students found in Class {markClass}
                </div>
              )}
              {markStudents.map((s, i) => {
                const status = markData[s._id] || 'present';
                return (
                  <div key={s._id}
                    style={{ display:'flex', alignItems:'center', padding:'10px 24px', borderBottom:'1px solid #f1f5f9', background: i%2===0?'#fff':'#fafafa' }}>
                    <div style={{ width:32, height:32, borderRadius:'50%', background:'linear-gradient(135deg,#6366f1,#8b5cf6)', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0, marginRight:12 }}>
                      <span style={{ color:'#fff', fontWeight:800, fontSize:13 }}>{s.name?.charAt(0)}</span>
                    </div>
                    <div style={{ flex:1 }}>
                      <div style={{ fontWeight:700, color:'#1e293b', fontSize:13 }}>{s.name}</div>
                      <div style={{ fontSize:11, color:'#94a3b8' }}>Roll: {s.rollNo || '—'} · Class {s.class}{s.section?'-'+s.section:''}</div>
                    </div>
                    <div style={{ display:'flex', gap:6 }}>
                      {[
                        { val:'present', label:'P', color:'#16a34a', bg:'rgba(22,163,74,0.1)' },
                        { val:'absent',  label:'A', color:'#dc2626', bg:'rgba(220,38,38,0.1)' },
                        { val:'leave',   label:'L', color:'#b45309', bg:'rgba(180,83,9,0.1)'  },
                      ].map(({ val, label, color, bg }) => (
                        <button key={val} onClick={() => setMarkData(d => ({ ...d, [s._id]: val }))}
                          style={{
                            width:36, height:36, borderRadius:8, border:`2px solid ${status===val?color:'#e2e8f0'}`,
                            background: status===val ? bg : 'transparent',
                            color: status===val ? color : '#94a3b8',
                            fontWeight:800, fontSize:13, cursor:'pointer',
                            display:'flex', alignItems:'center', justifyContent:'center',
                            transition:'all 0.15s',
                          }}>
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Footer */}
            <div style={{ flexShrink:0, padding:'14px 24px', borderTop:'1px solid #e2e8f0', background:'#f8fafc', display:'flex', alignItems:'center', justifyContent:'space-between' }}>
              <div style={{ fontSize:12, color:'#64748b' }}>
                {markStudents.length > 0 && (
                  <>
                    <span style={{ color:'#16a34a', fontWeight:700 }}>{Object.values(markData).filter(v=>v==='present').length} P</span>
                    {' · '}
                    <span style={{ color:'#dc2626', fontWeight:700 }}>{Object.values(markData).filter(v=>v==='absent').length} A</span>
                    {' · '}
                    <span style={{ color:'#b45309', fontWeight:700 }}>{Object.values(markData).filter(v=>v==='leave').length} L</span>
                    {' of '}{markStudents.length}
                  </>
                )}
              </div>
              <div style={{ display:'flex', gap:10 }}>
                <button onClick={() => setMarkModal(false)} style={{ padding:'9px 20px',borderRadius:8,border:'1.5px solid #cbd5e1',background:'#fff',color:'#475569',fontWeight:600,fontSize:13,cursor:'pointer' }}>
                  Cancel
                </button>
                <button onClick={saveAttendance} disabled={saving || !markClass || !markStudents.length}
                  style={{ padding:'9px 24px',borderRadius:8,border:'none',background:'linear-gradient(135deg,#6366f1,#8b5cf6)',color:'#fff',fontWeight:700,fontSize:13,cursor:'pointer',display:'flex',alignItems:'center',gap:6,opacity:(saving||!markClass||!markStudents.length)?0.6:1 }}>
                  <Save size={14}/> {saving ? 'Saving…' : 'Save Attendance'}
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* ── Holidays Management Modal ── */}
      {holidayModal && ReactDOM.createPortal(
        <div onClick={() => setHolidayModal(false)} style={MODAL_OVERLAY}>
          <div onClick={e => e.stopPropagation()}
            style={{ width:'100%',maxWidth:600,margin:'0 16px',borderRadius:16,overflow:'hidden',boxShadow:'0 25px 60px rgba(0,0,0,0.5)',display:'flex',flexDirection:'column',maxHeight:'88vh',background:'#fff' }}>

            <div style={{ background:'linear-gradient(135deg,#dc2626,#b91c1c)', padding:'16px 24px', display:'flex', alignItems:'center', justifyContent:'space-between', flexShrink:0 }}>
              <div style={{ display:'flex', alignItems:'center', gap:12 }}>
                <div style={{ width:38,height:38,borderRadius:10,background:'rgba(255,255,255,0.18)',display:'flex',alignItems:'center',justifyContent:'center' }}>
                  <CalendarOff size={18} color="#fff"/>
                </div>
                <div>
                  <div style={{ fontWeight:800, color:'#fff', fontSize:15 }}>Holiday Calendar</div>
                  <div style={{ color:'#fecaca', fontSize:11, marginTop:1 }}>{holidays.length} holiday{holidays.length!==1?'s':''} this year — attendance is auto-skipped on these dates</div>
                </div>
              </div>
              <button onClick={() => setHolidayModal(false)} style={{ width:32,height:32,borderRadius:8,border:'none',background:'rgba(255,255,255,0.15)',cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'center' }}>
                <X size={15} color="#fff"/>
              </button>
            </div>

            {/* Add new holiday form */}
            <div style={{ padding:'16px 24px', background:'#f8fafc', borderBottom:'1px solid #e2e8f0', flexShrink:0 }}>
              <div style={{ fontSize:12, fontWeight:700, color:'#475569', marginBottom:8 }}>Add Holiday</div>
              <div style={{ display:'grid', gridTemplateColumns:'130px 1fr 110px auto', gap:8 }}>
                <input type="date" value={hForm.date} onChange={e => setHForm(f => ({ ...f, date:e.target.value }))}
                  style={{ background:'#fff',border:'1.5px solid #e2e8f0',borderRadius:8,padding:'8px 10px',fontSize:13,outline:'none' }}/>
                <input value={hForm.name} onChange={e => setHForm(f => ({ ...f, name:e.target.value }))} placeholder="Holiday name (e.g. Diwali)"
                  style={{ background:'#fff',border:'1.5px solid #e2e8f0',borderRadius:8,padding:'8px 10px',fontSize:13,outline:'none' }}/>
                <select value={hForm.type} onChange={e => setHForm(f => ({ ...f, type:e.target.value }))}
                  style={{ background:'#fff',border:'1.5px solid #e2e8f0',borderRadius:8,padding:'8px 10px',fontSize:13,outline:'none' }}>
                  <option value="holiday">Holiday</option>
                  <option value="event">Event</option>
                  <option value="break">Break</option>
                </select>
                <button onClick={addHoliday} disabled={hSaving}
                  style={{ padding:'8px 14px',borderRadius:8,border:'none',background:'#dc2626',color:'#fff',fontWeight:700,fontSize:13,cursor:'pointer',display:'flex',alignItems:'center',gap:5,opacity:hSaving?0.7:1 }}>
                  <Plus size={13}/> Add
                </button>
              </div>
            </div>

            {/* Holiday list */}
            <div style={{ flex:1, overflowY:'auto' }}>
              {holidays.length === 0 ? (
                <div style={{ textAlign:'center', padding:'48px 24px', color:'#94a3b8', fontSize:13 }}>
                  <CalendarOff size={32} style={{ margin:'0 auto 8px', opacity:0.4 }}/>
                  <div>No holidays added yet for this year</div>
                </div>
              ) : holidays.map((h, i) => (
                <div key={h._id} style={{ display:'flex',alignItems:'center',gap:12,padding:'12px 24px',borderBottom:'1px solid #f1f5f9',background:i%2===0?'#fff':'#fafafa' }}>
                  <div style={{ width:48,textAlign:'center',flexShrink:0 }}>
                    <div style={{ fontSize:10,fontWeight:700,color:'#dc2626',textTransform:'uppercase' }}>
                      {new Date(h.date).toLocaleString('en-IN',{ month:'short' })}
                    </div>
                    <div style={{ fontSize:18,fontWeight:900,color:'#1e293b',lineHeight:1 }}>
                      {new Date(h.date).getDate()}
                    </div>
                  </div>
                  <div style={{ flex:1 }}>
                    <div style={{ fontSize:13,fontWeight:700,color:'#1e293b' }}>{h.name}</div>
                    <div style={{ display:'flex',gap:6,marginTop:2,alignItems:'center' }}>
                      <span style={{ fontSize:10,fontWeight:700,color:'#dc2626',background:'rgba(220,38,38,0.08)',padding:'1px 7px',borderRadius:99,textTransform:'uppercase' }}>{h.type||'holiday'}</span>
                      <span style={{ fontSize:11,color:'#94a3b8' }}>{new Date(h.date).toLocaleDateString('en-IN',{ weekday:'long' })}</span>
                    </div>
                    {h.description && <div style={{ fontSize:11,color:'#64748b',marginTop:3 }}>{h.description}</div>}
                  </div>
                  <button onClick={() => deleteHoliday(h._id)} style={{ padding:6,borderRadius:6,border:'none',background:'rgba(220,38,38,0.08)',color:'#dc2626',cursor:'pointer' }}>
                    <Trash2 size={14}/>
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
