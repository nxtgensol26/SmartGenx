import React, { useEffect, useState, useRef } from 'react';
import ReactDOM from 'react-dom';
import { CheckSquare, X, Save, Users } from 'lucide-react';
import api from '../../api';
import toast from 'react-hot-toast';
import BlockedPage from '../../components/BlockedPage';
import PageToolbar from '../../components/PageToolbar';
import { formatDate } from '../../utils/date';

const getUser = () => { try { return JSON.parse(localStorage.getItem('sgx_user')); } catch { return null; } };

const MODAL_OVERLAY = { position:'fixed',inset:0,zIndex:9999,display:'flex',alignItems:'center',justifyContent:'center',background:'rgba(10,12,30,0.82)' };

export default function TeacherAttendance() {
  const user = getUser();
  const [blocked, setBlocked] = useState(false);
  const [students, setStudents] = useState([]);
  const [recentAttendance, setRecentAttendance] = useState([]);
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [selectedClass, setSelectedClass] = useState(user?.assignedClasses?.[0] || '');
  const [selectedSubject, setSelectedSubject] = useState(user?.assignedSubjects?.[0] || '');
  const [period, setPeriod] = useState('1');
  const [topic, setTopic] = useState('');

  const [step, setStep] = useState('setup'); // 'setup' | 'mark'
  const [attendance, setAttendance] = useState({}); // studentId -> bool (true=present)
  const [saving, setSaving] = useState(false);
  const printRef = useRef();

  useEffect(() => {
    if (!user?.permissions?.attendance) { setBlocked(true); return; }
  }, [user?.permissions?.attendance]);

  useEffect(() => {
    if (!selectedClass) return;
    api.get('/attendance', { params: { class: selectedClass, date } })
      .then(r => setRecentAttendance(Array.isArray(r.data) ? r.data : []))
      .catch(() => {});
  }, [selectedClass, date]);

  const loadStudentsAndMark = async () => {
    if (!selectedClass) return toast.error('Select a class');
    if (!selectedSubject) return toast.error('Select a subject');
    try {
      const r = await api.get('/students', { params: { class: selectedClass } });
      const stList = Array.isArray(r.data) ? r.data : [];
      setStudents(stList);
      const existing = {};
      const attRes = await api.get('/attendance', { params: { class: selectedClass, date } });
      attRes.data.forEach(rec => { existing[rec.studentId] = rec.status === 'present'; });
      const initAtt = {};
      stList.forEach(s => { initAtt[s._id] = existing[s._id] !== undefined ? existing[s._id] : true; });
      setAttendance(initAtt);
      setStep('mark');
    } catch (err) {
      if (err.response?.data?.blocked) setBlocked(true);
      else toast.error('Load failed');
    }
  };

  const toggleStudent = (id) => setAttendance(a => ({ ...a, [id]: !a[id] }));
  const markAll = (val) => setAttendance(() => Object.fromEntries(students.map(s => [s._id, val])));

  const postAttendance = async () => {
    setSaving(true);
    try {
      const records = students.map(s => ({
        studentId: s._id,
        class: selectedClass,
        subject: selectedSubject,
        period,
        topic,
        date,
        status: attendance[s._id] ? 'present' : 'absent',
      }));
      await api.post('/attendance/bulk', { records });
      toast.success('Attendance posted successfully');
      setStep('setup');
    } catch (err) {
      if (err.response?.data?.blocked) setBlocked(true);
      else toast.error('Save failed');
    } finally { setSaving(false); }
  };

  if (blocked) return <BlockedPage />;

  const presentCount = students.filter(s => attendance[s._id]).length;
  const absentCount = students.length - presentCount;

  const csvRows = students.map(s => [s.name, s.rollNo, attendance[s._id] ? 'Present' : 'Absent']);

  return (
    <div className="p-6 space-y-5 fade-in" ref={printRef}>
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-200">Mark Attendance</h1>
          <p className="text-slate-500 text-sm">Select class and subject to begin</p>
        </div>
        <PageToolbar printRef={printRef} title="Attendance" columns={['Name','Roll No','Status']} rows={csvRows} supportImport={false} supportJSON={false} />
      </div>

      {/* Setup Card */}
      <div className="card space-y-4">
        <div style={{fontWeight:700,color:'#3730a3',fontSize:14,marginBottom:4}}>Session Details</div>
        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(180px,1fr))',gap:12}}>
          <div>
            <label className="label">Date</label>
            <input type="date" value={date} onChange={e => setDate(e.target.value)} className="input"/>
          </div>
          <div>
            <label className="label">Class *</label>
            {user?.assignedClasses?.length > 0 ? (
              <select className="input" value={selectedClass} onChange={e => setSelectedClass(e.target.value)}>
                {user.assignedClasses.map(c => <option key={c}>{c}</option>)}
              </select>
            ) : <input className="input" value={selectedClass} onChange={e => setSelectedClass(e.target.value)} placeholder="e.g. 10-A"/>}
          </div>
          <div>
            <label className="label">Subject *</label>
            {user?.assignedSubjects?.length > 0 ? (
              <select className="input" value={selectedSubject} onChange={e => setSelectedSubject(e.target.value)}>
                {user.assignedSubjects.map(s => <option key={s}>{s}</option>)}
              </select>
            ) : <input className="input" value={selectedSubject} onChange={e => setSelectedSubject(e.target.value)} placeholder="e.g. Mathematics"/>}
          </div>
          <div>
            <label className="label">Period</label>
            <select className="input" value={period} onChange={e => setPeriod(e.target.value)}>
              {['1','2','3','4','5','6','7','8'].map(p => <option key={p} value={p}>Period {p}</option>)}
            </select>
          </div>
          <div style={{gridColumn:'1/-1'}}>
            <label className="label">Topic Taught (optional)</label>
            <input className="input" value={topic} onChange={e => setTopic(e.target.value)} placeholder="e.g. Chapter 5 — Laws of Motion"/>
          </div>
        </div>
        <button onClick={loadStudentsAndMark} className="btn-primary flex items-center gap-2" style={{width:'fit-content'}}>
          <Users size={15}/> Load Students &amp; Mark Attendance
        </button>
      </div>

      {/* Recent Records */}
      {recentAttendance.length > 0 && (
        <div className="card">
          <div style={{fontWeight:600,color:'#475569',fontSize:12,textTransform:'uppercase',letterSpacing:'0.05em',marginBottom:10}}>Today's Records for {selectedClass}</div>
          <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
            <span className="badge-green">Present: {recentAttendance.filter(r=>r.status==='present').length}</span>
            <span className="badge-red">Absent: {recentAttendance.filter(r=>r.status==='absent').length}</span>
            <span className="badge-yellow">Leave: {recentAttendance.filter(r=>r.status==='leave').length}</span>
          </div>
        </div>
      )}

      {/* Attendance Marking Popup */}
      {step === 'mark' && ReactDOM.createPortal(
        <div style={MODAL_OVERLAY}>
          <div style={{width:'100%',maxWidth:680,margin:'0 16px',borderRadius:16,overflow:'hidden',boxShadow:'0 25px 60px rgba(0,0,0,0.6)',display:'flex',flexDirection:'column',maxHeight:'90vh',background:'#1a1d3a'}}>
            {/* Header */}
            <div style={{background:'#4f46e5',padding:'16px 24px',display:'flex',alignItems:'center',justifyContent:'space-between',flexShrink:0}}>
              <div style={{display:'flex',alignItems:'center',gap:12}}>
                <CheckSquare size={20} color="#fff"/>
                <div>
                  <div style={{fontWeight:700,color:'#fff',fontSize:15}}>
                    Mark Attendance — Class {selectedClass}
                  </div>
                  <div style={{color:'#3730a3',fontSize:12,marginTop:1}}>
                    {selectedSubject} · Period {period} · {formatDate(date)}
                    {topic && ` · ${topic}`}
                  </div>
                </div>
              </div>
              <button onClick={() => setStep('setup')} style={{background:'rgba(255,255,255,0.18)',border:'none',borderRadius:8,width:32,height:32,cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'center'}}>
                <X size={15} color="#fff"/>
              </button>
            </div>

            {/* Controls */}
            <div style={{padding:'12px 24px',background:'#12153a',display:'flex',alignItems:'center',gap:12,flexWrap:'wrap',flexShrink:0,borderBottom:'1px solid rgba(99,102,241,0.2)'}}>
              <div style={{display:'flex',gap:6,flexWrap:'wrap'}}>
                <span style={{fontSize:12,color:'#4f46e5',fontWeight:600}}>
                  Present: {presentCount}
                </span>
                <span style={{fontSize:12,color:'#f87171',fontWeight:600}}>
                  Absent: {absentCount}
                </span>
                <span style={{fontSize:12,color:'#475569'}}>
                  Total: {students.length}
                </span>
              </div>
              <div style={{marginLeft:'auto',display:'flex',gap:8}}>
                <button onClick={() => markAll(true)} style={{padding:'5px 14px',borderRadius:6,border:'none',background:'rgba(34,197,94,0.15)',color:'#4ade80',fontSize:12,fontWeight:600,cursor:'pointer'}}>All Present</button>
                <button onClick={() => markAll(false)} style={{padding:'5px 14px',borderRadius:6,border:'none',background:'rgba(239,68,68,0.15)',color:'#f87171',fontSize:12,fontWeight:600,cursor:'pointer'}}>All Absent</button>
              </div>
            </div>

            {/* Roll Numbers Grid */}
            <div style={{overflowY:'auto',flex:1,padding:'16px 24px'}}>
              {students.length === 0 && (
                <div style={{textAlign:'center',color:'#64748b',padding:40}}>No students in this class</div>
              )}
              <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(140px,1fr))',gap:10}}>
                {students.map((s) => {
                  const present = attendance[s._id];
                  return (
                    <button key={s._id} onClick={() => toggleStudent(s._id)}
                      style={{
                        padding:'12px 10px',borderRadius:10,border:`2px solid ${present ? 'rgba(34,197,94,0.4)' : 'rgba(239,68,68,0.4)'}`,
                        background: present ? 'rgba(34,197,94,0.1)' : 'rgba(239,68,68,0.08)',
                        cursor:'pointer',textAlign:'center',transition:'all 0.15s',
                      }}>
                      <div style={{fontSize:11,fontWeight:700,color:'#475569',marginBottom:2}}>Roll {s.rollNo || '—'}</div>
                      <div style={{fontSize:12,fontWeight:600,color: present ? '#4ade80' : '#f87171',wordBreak:'break-word'}}>{s.name}</div>
                      <div style={{fontSize:10,marginTop:4,color: present ? '#4ade80' : '#f87171',fontWeight:700,textTransform:'uppercase'}}>
                        {present ? '✓ Present' : '✗ Absent'}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Footer */}
            <div style={{padding:'14px 24px',background:'#12153a',display:'flex',alignItems:'center',justifyContent:'space-between',flexShrink:0,borderTop:'1px solid rgba(99,102,241,0.2)'}}>
              <div style={{fontSize:12,color:'#64748b'}}>Click a student to toggle present/absent</div>
              <div style={{display:'flex',gap:10}}>
                <button onClick={() => setStep('setup')} style={{padding:'9px 20px',borderRadius:8,border:'1px solid rgba(99,102,241,0.3)',background:'transparent',color:'#475569',fontWeight:600,fontSize:13,cursor:'pointer'}}>Cancel</button>
                <button onClick={postAttendance} disabled={saving || students.length === 0}
                  style={{padding:'9px 24px',borderRadius:8,border:'none',background:'#4f46e5',color:'#fff',fontWeight:700,fontSize:13,cursor:'pointer',display:'flex',alignItems:'center',gap:8,opacity:saving?0.7:1}}>
                  <Save size={14}/>{saving ? 'Posting...' : 'Post Attendance'}
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
