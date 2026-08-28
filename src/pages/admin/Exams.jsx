import React, { useEffect, useState, useRef } from 'react';
import ReactDOM from 'react-dom';
import { Plus, Trash2, X, CalendarDays, Clock, BookOpen, Save, Edit2, ChevronRight } from 'lucide-react';
import api from '../../api';
import toast from 'react-hot-toast';
import PageToolbar from '../../components/PageToolbar';

const OVERLAY = {
  position: 'fixed', inset: 0, zIndex: 9999,
  background: 'rgba(10,12,30,0.82)',
  display: 'flex', alignItems: 'center', justifyContent: 'center',
};

const EXAM_TYPES = ['FA1', 'FA2', 'FA3', 'FA4', 'SA1', 'SA2'];

const EMPTY_EXAM = { examType: '', name: '', description: '', startDate: '', endDate: '', class: '' };

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const PERIODS = ['Period 1', 'Period 2', 'Period 3', 'Period 4', 'Period 5', 'Period 6'];

const getUser = () => { try { return JSON.parse(localStorage.getItem('sgx_user')); } catch { return null; } };

export default function AdminExams() {
  const user = getUser();
  const printRef = useRef();
  const [exams, setExams] = useState([]);
  const [loading, setLoading] = useState(true);
  const [examModal, setExamModal] = useState(false);
  const [form, setForm] = useState(EMPTY_EXAM);
  const [editId, setEditId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [selectedExam, setSelectedExam] = useState(null);
  const [timetable, setTimetable] = useState({});
  const [ttSaving, setTtSaving] = useState(false);
  const [subjects, setSubjects] = useState([]);
  const [classes, setClasses] = useState([]);

  const loadExams = () => {
    setLoading(true);
    api.get('/exams').then(r => setExams(r.data || [])).catch(() => {}).finally(() => setLoading(false));
  };

  useEffect(() => {
    loadExams();
    api.get('/students').then(r => {
      const cls = [...new Set(r.data.map(s => s.class).filter(Boolean))].sort();
      setClasses(cls);
    }).catch(() => {});
    api.get('/teachers').then(r => {
      const subs = [...new Set(r.data.flatMap(t => t.assignedSubjects || []).filter(Boolean))];
      setSubjects(subs.length ? subs : ['Mathematics','Science','English','Hindi','Social Studies','Computer','PE']);
    }).catch(() => setSubjects(['Mathematics','Science','English','Hindi','Social Studies','Computer','PE']));
  }, []);

  useEffect(() => {
    if (!selectedExam) return;
    api.get(`/exams/${selectedExam._id}/timetable`).then(r => {
      const map = {};
      (r.data || []).forEach(entry => {
        const key = `${entry.day}__${entry.period}`;
        map[key] = entry;
      });
      setTimetable(map);
    }).catch(() => setTimetable({}));
  }, [selectedExam]);

  const setField = k => e => setForm(f => ({ ...f, [k]: e.target.value }));

  const openCreate = () => { setForm(EMPTY_EXAM); setEditId(null); setExamModal(true); };
  const openEdit = exam => {
    setForm({ examType: exam.examType || '', name: exam.name, description: exam.description || '', startDate: exam.startDate?.slice(0,10) || '', endDate: exam.endDate?.slice(0,10) || '', class: exam.class || '' });
    setEditId(exam._id);
    setExamModal(true);
  };

  const submitExam = async e => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editId) {
        await api.put(`/exams/${editId}`, form);
        toast.success('Exam updated');
      } else {
        await api.post('/exams', form);
        toast.success('Exam created');
      }
      setExamModal(false); loadExams();
    } catch { toast.error('Save failed'); }
    finally { setSaving(false); }
  };

  const deleteExam = async id => {
    if (!window.confirm('Delete this exam?')) return;
    try { await api.delete(`/exams/${id}`); toast.success('Deleted'); loadExams(); if (selectedExam?._id === id) setSelectedExam(null); }
    catch { toast.error('Delete failed'); }
  };

  const setCell = (day, period, field, value) => {
    const key = `${day}__${period}`;
    setTimetable(t => ({
      ...t,
      [key]: { ...(t[key] || { day, period }), [field]: value }
    }));
  };

  const saveTimetable = async () => {
    if (!selectedExam) return;
    setTtSaving(true);
    try {
      const entries = Object.values(timetable).filter(e => e.subject || e.time || e.invigilator);
      await api.post(`/exams/${selectedExam._id}/timetable`, { entries });
      toast.success('Timetable saved');
    } catch { toast.error('Save failed'); }
    finally { setTtSaving(false); }
  };

  const csvRows = exams.map(e => [e.name, e.class || 'All', e.startDate?.slice(0,10) || '', e.endDate?.slice(0,10) || '', e.description || '']);

  const examModalEl = examModal && ReactDOM.createPortal(
    <div style={OVERLAY}>
      <div className="card w-full mx-4 fade-in" style={{ maxWidth: 460, borderRadius: 16, overflow: 'hidden', padding: 0 }}>
        <div style={{ background: 'linear-gradient(135deg,#6366f1,#8b5cf6)', padding: '16px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div className="flex items-center gap-2">
            <CalendarDays size={18} style={{ color: '#fff' }} />
            <span style={{ color: '#fff', fontWeight: 700, fontSize: 15 }}>{editId ? 'Edit Exam' : 'Create Exam'}</span>
          </div>
          <button onClick={() => setExamModal(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'rgba(255,255,255,0.85)', display:'flex' }}><X size={18}/></button>
        </div>
        <form onSubmit={submitExam} className="space-y-3" style={{ padding: 20 }}>
          <div>
            <label className="label">Exam Type *</label>
            <div className="flex gap-2 flex-wrap">
              {EXAM_TYPES.map(t => (
                <button
                  key={t} type="button"
                  onClick={() => setForm(f => ({ ...f, examType: t, name: t }))}
                  style={{
                    padding: '6px 18px', borderRadius: 8, fontWeight: 700, fontSize: 13, cursor: 'pointer',
                    border: form.examType === t ? '2px solid #818cf8' : '2px solid rgba(99,102,241,0.25)',
                    background: form.examType === t ? 'rgba(99,102,241,0.22)' : 'transparent',
                    color: form.examType === t ? '#a5b4fc' : '#64748b',
                    transition: 'all 0.15s',
                  }}
                >{t}</button>
              ))}
            </div>
          </div>
          <div><label className="label">Custom Name</label><input className="input" value={form.name} onChange={setField('name')} required placeholder="e.g. FA1 – April 2026"/></div>
          <div><label className="label">Description</label><textarea className="input resize-none" style={{ height: 72 }} value={form.description} onChange={setField('description')} placeholder="Optional details..."/></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label">Start Date *</label><input className="input" type="date" value={form.startDate} onChange={setField('startDate')} required/></div>
            <div><label className="label">End Date *</label><input className="input" type="date" value={form.endDate} onChange={setField('endDate')} required/></div>
          </div>
          <div>
            <label className="label">Class (leave blank for all)</label>
            <select className="input" value={form.class} onChange={setField('class')}>
              <option value="">All Classes</option>
              {classes.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div className="flex gap-3 justify-end pt-1">
            <button type="button" onClick={() => setExamModal(false)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="btn-primary">{saving ? 'Saving...' : editId ? 'Update' : 'Create Exam'}</button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );

  return (
    <div className="p-6 space-y-5 fade-in" ref={printRef}>
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-200">Exams &amp; Timetable</h1>
          <p className="text-slate-500 text-sm">{exams.length} exam{exams.length !== 1 ? 's' : ''} scheduled</p>
        </div>
        <div className="flex gap-2 flex-wrap items-center">
          <PageToolbar
            printRef={printRef}
            title="Exams"
            columns={['Exam Name','Class','Start Date','End Date','Description']}
            rows={csvRows}
            supportImport={false}
            supportJSON={false}
          />
          <button onClick={openCreate} className="btn-primary flex items-center gap-2">
            <Plus size={14}/> New Exam
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Exam list */}
        <div className="space-y-3">
          <p className="section-title">All Exams</p>
          {loading && <div className="card text-slate-500 text-center py-8">Loading...</div>}
          {!loading && exams.length === 0 && (
            <div className="card text-slate-500 text-center py-10">
              <CalendarDays size={32} style={{ margin:'0 auto 8px', color:'#334155' }}/>
              No exams yet. Create one!
            </div>
          )}
          {exams.map(exam => (
            <div
              key={exam._id}
              onClick={() => setSelectedExam(exam)}
              className="card cursor-pointer transition-all"
              style={{ border: selectedExam?._id === exam._id ? '1px solid #818cf8' : undefined, background: selectedExam?._id === exam._id ? 'rgba(99,102,241,0.12)' : undefined }}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-slate-200 flex items-center gap-2">
                    <BookOpen size={14} style={{ color:'#818cf8', flexShrink:0 }}/>
                    <span className="truncate">{exam.name}</span>
                    {exam.examType && <span style={{ fontSize:10, fontWeight:800, background:'rgba(99,102,241,0.2)', color:'#818cf8', padding:'1px 7px', borderRadius:99, flexShrink:0 }}>{exam.examType}</span>}
                  </div>
                  {exam.class && <div className="text-xs text-slate-400 mt-1">Class: {exam.class}</div>}
                  <div className="flex items-center gap-1 mt-1.5 text-xs text-slate-500">
                    <Clock size={11}/>
                    {exam.startDate?.slice(0,10)} → {exam.endDate?.slice(0,10)}
                  </div>
                  {exam.description && <p className="text-xs text-slate-500 mt-1 truncate">{exam.description}</p>}
                </div>
                <div className="flex gap-1 shrink-0">
                  <button onClick={e => { e.stopPropagation(); openEdit(exam); }} className="text-slate-400 hover:text-indigo-400 p-1"><Edit2 size={13}/></button>
                  <button onClick={e => { e.stopPropagation(); deleteExam(exam._id); }} className="text-slate-400 hover:text-red-400 p-1"><Trash2 size={13}/></button>
                </div>
              </div>
              {selectedExam?._id === exam._id && (
                <div style={{ fontSize:10, color:'#818cf8', marginTop:6, display:'flex', alignItems:'center', gap:4 }}>
                  <ChevronRight size={11}/> Designing timetable →
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Timetable designer */}
        <div className="lg:col-span-2">
          {!selectedExam ? (
            <div className="card h-full flex flex-col items-center justify-center py-20 text-center">
              <CalendarDays size={40} style={{ color:'#334155', marginBottom:12 }}/>
              <p className="text-slate-400 font-medium">Select an exam to design its timetable</p>
              <p className="text-slate-600 text-xs mt-1">Choose from the list on the left</p>
            </div>
          ) : (
            <div className="card p-0 overflow-hidden">
              {/* Header */}
              <div style={{ background:'rgba(99,102,241,0.12)', borderBottom:'1px solid rgba(99,102,241,0.2)', padding:'12px 16px', display:'flex', alignItems:'center', justifyContent:'space-between' }}>
                <div>
                  <div className="font-semibold text-slate-200">{selectedExam.name}</div>
                  <div className="text-xs text-slate-400 mt-0.5">{selectedExam.startDate?.slice(0,10)} – {selectedExam.endDate?.slice(0,10)}</div>
                </div>
                <button onClick={saveTimetable} disabled={ttSaving} className="btn-primary flex items-center gap-1.5 text-xs py-1.5 px-3">
                  <Save size={13}/> {ttSaving ? 'Saving...' : 'Save Timetable'}
                </button>
              </div>

              <div style={{ overflowX: 'auto' }}>
                <table style={{ width:'100%', borderCollapse:'collapse', fontSize:12 }}>
                  <thead>
                    <tr style={{ background:'rgba(30,32,68,0.8)' }}>
                      <th style={{ padding:'10px 14px', textAlign:'left', color:'#6366f1', fontWeight:700, fontSize:11, textTransform:'uppercase', letterSpacing:'0.05em', borderBottom:'1px solid rgba(99,102,241,0.15)', minWidth:90 }}>Day</th>
                      {PERIODS.map(p => (
                        <th key={p} style={{ padding:'10px 8px', textAlign:'center', color:'#6366f1', fontWeight:700, fontSize:11, textTransform:'uppercase', letterSpacing:'0.05em', borderBottom:'1px solid rgba(99,102,241,0.15)', minWidth:130 }}>{p}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {DAYS.map((day, di) => (
                      <tr key={day} style={{ borderBottom:'1px solid rgba(99,102,241,0.08)' }}>
                        <td style={{ padding:'8px 14px', fontWeight:600, color:'#3730a3', fontSize:12, background:'rgba(99,102,241,0.04)', whiteSpace:'nowrap' }}>{day}</td>
                        {PERIODS.map(period => {
                          const key = `${day}__${period}`;
                          const cell = timetable[key] || {};
                          return (
                            <td key={period} style={{ padding:'6px', verticalAlign:'top' }}>
                              <div style={{ background:'rgba(15,17,40,0.5)', border:'1px solid rgba(99,102,241,0.12)', borderRadius:8, padding:'6px 8px', minHeight:72, display:'flex', flexDirection:'column', gap:4 }}>
                                <select
                                  value={cell.subject || ''}
                                  onChange={e => setCell(day, period, 'subject', e.target.value)}
                                  style={{ background:'rgba(15,17,40,0.7)', border:'1px solid rgba(99,102,241,0.2)', borderRadius:6, color: cell.subject ? '#e2e8f0' : '#475569', fontSize:11, padding:'3px 6px', width:'100%' }}
                                >
                                  <option value="">— Subject —</option>
                                  {subjects.map(s => <option key={s} value={s}>{s}</option>)}
                                </select>
                                <input
                                  type="time"
                                  value={cell.time || ''}
                                  onChange={e => setCell(day, period, 'time', e.target.value)}
                                  title="Start time"
                                  style={{ background:'rgba(15,17,40,0.7)', border:'1px solid rgba(99,102,241,0.15)', borderRadius:6, color:'#475569', fontSize:10, padding:'3px 6px', width:'100%' }}
                                />
                                <input
                                  value={cell.invigilator || ''}
                                  onChange={e => setCell(day, period, 'invigilator', e.target.value)}
                                  placeholder="Invigilator"
                                  style={{ background:'rgba(15,17,40,0.7)', border:'1px solid rgba(99,102,241,0.15)', borderRadius:6, color:'#475569', fontSize:10, padding:'3px 6px', width:'100%' }}
                                />
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>

      {examModalEl}
    </div>
  );
}
