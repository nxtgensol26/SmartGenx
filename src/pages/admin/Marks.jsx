import React, { useEffect, useState, useCallback } from 'react';
import ReactDOM from 'react-dom';
import { BookOpen, Lock, Unlock, Edit2, Check, X, Filter, AlertCircle, LayoutGrid, List } from 'lucide-react';
import api from '../../api';
import toast from 'react-hot-toast';
import DataTable from '../../components/DataTable';
import PageToolbar from '../../components/PageToolbar';

const MODAL_OVERLAY = { position:'fixed',inset:0,zIndex:9999,display:'flex',alignItems:'center',justifyContent:'center',background:'rgba(10,12,30,0.75)' };
const MODAL_BOX = { width:'100%',maxWidth:480,margin:'0 16px',borderRadius:16,overflow:'hidden',boxShadow:'0 25px 60px rgba(0,0,0,0.5)',background:'#ffffff' };

// CCE assessment slots — the single source of truth for terms across the app
const TERMS = ['FA1', 'FA2', 'FA3', 'FA4', 'SA1', 'SA2'];

// Standard CBSE-style grade scale by percentage. Adjust cut-offs here to suit your board.
const gradeFor = (pct) => {
  if (pct == null || isNaN(pct)) return '—';
  if (pct >= 91) return 'A1';
  if (pct >= 81) return 'A2';
  if (pct >= 71) return 'B1';
  if (pct >= 61) return 'B2';
  if (pct >= 51) return 'C1';
  if (pct >= 41) return 'C2';
  if (pct >= 33) return 'D';
  return 'E';
};

const GRADE_COLORS = {
  A1:'#15803d', A2:'#16a34a', B1:'#0891b2', B2:'#0e7490',
  C1:'#b45309', C2:'#d97706', D:'#dc2626', E:'#b91c1c',
};

const avgOf = (arr) => {
  const v = arr.filter(x => x != null && !isNaN(x));
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};
const fmt = (n) => (n == null || isNaN(n)) ? '—' : (Number.isInteger(n) ? String(n) : Number(n).toFixed(1));

// Pivot the flat marks list into one CCE row per (student, subject) with computed columns.
function buildCCEReport(marks, nameOf) {
  const groups = {};
  marks.forEach(m => {
    const sid = m.studentId || m.student_id || (m.studentName || m.student_name);
    const subject = m.subject || '—';
    const key = sid + '||' + subject;
    if (!groups[key]) {
      groups[key] = { studentName: (nameOf && nameOf(sid)) || m.studentName || m.student_name || 'Student', class: m.class, subject, obt: {}, max: {} };
    }
    groups[key].obt[m.term] = Number(m.marksObtained ?? m.marks_obtained ?? 0);
    groups[key].max[m.term] = Number(m.maxMarks ?? m.max_marks ?? 0);
  });

  return Object.values(groups).map(g => {
    const o = (t) => (g.obt[t] != null ? g.obt[t] : null);
    const fa1 = o('FA1'), fa2 = o('FA2'), fa3 = o('FA3'), fa4 = o('FA4'), sa1 = o('SA1'), sa2 = o('SA2');

    const avgFA12 = avgOf([fa1, fa2]);
    const total1  = (avgFA12 != null || sa1 != null) ? (avgFA12 || 0) + (sa1 || 0) : null;

    const avgFA   = avgOf([fa1, fa2, fa3, fa4]);
    const total2  = (avgFA != null || sa2 != null) ? (avgFA || 0) + (sa2 || 0) : null;

    // Grade is taken from the most complete total available (annual first, else half-yearly).
    const faMaxAvg2 = avgOf([g.max['FA1'], g.max['FA2'], g.max['FA3'], g.max['FA4']]);
    const faMaxAvg1 = avgOf([g.max['FA1'], g.max['FA2']]);
    let pct = null;
    if (total2 != null && ((faMaxAvg2 || 0) + (g.max['SA2'] || 0)) > 0) {
      pct = total2 / ((faMaxAvg2 || 0) + (g.max['SA2'] || 0)) * 100;
    } else if (total1 != null && ((faMaxAvg1 || 0) + (g.max['SA1'] || 0)) > 0) {
      pct = total1 / ((faMaxAvg1 || 0) + (g.max['SA1'] || 0)) * 100;
    }

    return { ...g, fa1, fa2, avgFA12, sa1, total1, fa3, fa4, avgFA, sa2, total2, pct, grade: gradeFor(pct) };
  }).sort((a, b) => (a.studentName || '').localeCompare(b.studentName) || (a.subject || '').localeCompare(b.subject));
}

export default function AdminMarks() {
  const [marks, setMarks]       = useState([]);
  const [students, setStudents] = useState([]);
  const [loading, setLoading]   = useState(false);
  const [view, setView]         = useState('report'); // 'report' (CCE) | 'records' (flat)
  const [filter, setFilter]     = useState({ class:'', term:'', subject:'' });
  const [editModal, setEditModal]   = useState(null);
  const [editForm, setEditForm]     = useState({});
  const [saving, setSaving]         = useState(false);
  const [lockModal, setLockModal]   = useState(null);
  const printRef = React.useRef();

  const load = useCallback(() => {
    setLoading(true);
    const params = {};
    if (filter.class)   params.class   = filter.class;
    if (filter.subject) params.subject = filter.subject;
    // The CCE report needs every assessment, so only narrow by term in the flat Records view.
    if (view === 'records' && filter.term) params.term = filter.term;
    Promise.all([
      api.get('/marks', { params }),
      api.get('/students', { params: { class: filter.class } }),
    ]).then(([m, s]) => {
      setMarks(m.data || []);
      setStudents(s.data || []);
    }).catch(() => toast.error('Load failed')).finally(() => setLoading(false));
  }, [filter, view]);

  useEffect(() => { load(); }, [load]);

  const classes  = [...new Set(students.map(s => s.class).filter(Boolean))].sort((a,b)=>parseInt(a)-parseInt(b)||a.localeCompare(b));
  const subjects = [...new Set(marks.map(m => m.subject).filter(Boolean))].sort();
  const terms    = [...new Set([...TERMS, ...marks.map(m => m.term).filter(Boolean)])];

  const studentMap = React.useMemo(() => Object.fromEntries(students.map(s => [s._id || s.id, s.name])), [students]);
  const report = buildCCEReport(marks, (sid) => studentMap[sid]);

  const openEdit = (row) => {
    setEditForm({
      marksObtained: row.marksObtained ?? row.marks_obtained ?? '',
      maxMarks:      row.maxMarks      ?? row.max_marks      ?? '',
      subject:       row.subject       ?? '',
      term:          row.term          ?? '',
      grade:         row.grade         ?? '',
      remarks:       row.remarks       ?? '',
    });
    setEditModal(row);
  };

  const saveEdit = async () => {
    if (!editModal) return;
    setSaving(true);
    try {
      await api.patch(`/marks/${editModal._id}`, {
        marksObtained: Number(editForm.marksObtained),
        maxMarks:      Number(editForm.maxMarks),
        subject:       editForm.subject,
        term:          editForm.term,
        grade:         editForm.grade,
        remarks:       editForm.remarks,
      });
      toast.success('Marks updated');
      setEditModal(null);
      load();
    } catch (err) { toast.error(err.response?.data?.error || 'Save failed'); }
    finally { setSaving(false); }
  };

  const toggleLock = async (id, currentLocked) => {
    try {
      await api.patch(`/marks/${id}/lock`, { locked: !currentLocked });
      toast.success(!currentLocked ? 'Marks locked' : 'Marks unlocked');
      setLockModal(null);
      load();
    } catch (err) { toast.error(err.response?.data?.error || 'Failed'); }
  };

  const pct = (row) => {
    const max = Number(row.maxMarks || row.max_marks || 0);
    const obt = Number(row.marksObtained || row.marks_obtained || 0);
    return max > 0 ? ((obt / max) * 100).toFixed(1) : '—';
  };

  const gradeBadge = (row) => {
    const p = Number(pct(row));
    if (isNaN(p)) return null;
    let color = '#16a34a', bg = '#f0fdf4';
    if (p < 33)      { color='#dc2626'; bg='#fef2f2'; }
    else if (p < 50) { color='#b45309'; bg='#fef9c3'; }
    else if (p < 60) { color='#0891b2'; bg='#e0f2fe'; }
    return <span style={{ fontSize:11, fontWeight:700, color, background:bg, padding:'2px 8px', borderRadius:99 }}>{pct(row)}%</span>;
  };

  const gradePill = (g) => (
    <span style={{ fontSize:12, fontWeight:800, color: GRADE_COLORS[g] || '#64748b', background: (GRADE_COLORS[g]||'#64748b')+'1a', padding:'2px 10px', borderRadius:99 }}>{g}</span>
  );

  const columns = [
    { label:'#', key:'i', render:(_,i)=>i+1, sortable:false },
    { label:'Student', accessor:'studentName', render: r => <span style={{ fontWeight:700, color:'#3730a3' }}>{studentMap[r.studentId || r.student_id] || r.studentName || r.student_name || '—'}</span> },
    { label:'Class',   accessor:'class' },
    { label:'Subject', accessor:'subject', render: r => <span style={{ color:'#6366f1', fontWeight:600 }}>{r.subject}</span> },
    { label:'Assessment', accessor:'term' },
    {
      label:'Marks', key:'marks', sortable:false,
      render: r => (
        <span style={{ fontWeight:800, color:'#0f172a' }}>
          {r.marksObtained ?? r.marks_obtained ?? '—'} / {r.maxMarks ?? r.max_marks ?? '—'}
        </span>
      ),
    },
    { label:'%',     key:'pct', render: r => gradeBadge(r) },
    { label:'Grade', accessor:'grade' },
    {
      label:'Status', key:'locked', sortable:false,
      render: r => r.locked
        ? <span style={{ display:'flex',alignItems:'center',gap:4,fontSize:11,fontWeight:700,color:'#dc2626',background:'rgba(220,38,38,0.08)',padding:'2px 8px',borderRadius:99 }}><Lock size={10}/>Locked</span>
        : <span style={{ display:'flex',alignItems:'center',gap:4,fontSize:11,fontWeight:700,color:'#16a34a',background:'rgba(22,163,74,0.08)',padding:'2px 8px',borderRadius:99 }}><Unlock size={10}/>Open</span>,
    },
    {
      label:'Actions', key:'a', sortable:false,
      render: r => (
        <div className="flex gap-1">
          <button onClick={() => openEdit(r)} title="Edit marks"
            style={{ padding:'5px 8px',borderRadius:6,border:'none',background:'rgba(99,102,241,0.12)',color:'#6366f1',cursor:'pointer',display:'flex',alignItems:'center',gap:3,fontSize:12,fontWeight:600 }}>
            <Edit2 size={12}/> Edit
          </button>
          <button onClick={() => setLockModal({ id: r._id, locked: r.locked })} title={r.locked ? 'Unlock' : 'Lock'}
            style={{ padding:'5px 8px',borderRadius:6,border:'none',background:r.locked?'rgba(220,38,38,0.08)':'rgba(239,68,68,0.08)',color:r.locked?'#dc2626':'#b45309',cursor:'pointer',display:'flex',alignItems:'center',gap:3,fontSize:12,fontWeight:600 }}>
            {r.locked ? <><Unlock size={12}/>Unlock</> : <><Lock size={12}/>Lock</>}
          </button>
        </div>
      ),
    },
  ];

  const total  = marks.length;
  const locked = marks.filter(m => m.locked).length;
  const avg    = total > 0
    ? (marks.reduce((acc, m) => {
        const p = Number(m.maxMarks||m.max_marks||0);
        const o = Number(m.marksObtained||m.marks_obtained||0);
        return acc + (p > 0 ? (o/p)*100 : 0);
      }, 0) / total).toFixed(1)
    : '—';

  // Export reflects whichever view is active.
  const reportColumns = ['Student','Class','Subject','FA1','FA2','Avg(FA1,FA2)','SA1','Total(Avg+SA1)','FA3','FA4','Avg(4 FA)','SA2','Total(4FA+SA2)','Grade'];
  const csvRows = view === 'report'
    ? report.map(r => [r.studentName, r.class, r.subject, fmt(r.fa1), fmt(r.fa2), fmt(r.avgFA12), fmt(r.sa1), fmt(r.total1), fmt(r.fa3), fmt(r.fa4), fmt(r.avgFA), fmt(r.sa2), fmt(r.total2), r.grade])
    : marks.map(m => [studentMap[m.studentId||m.student_id]||m.studentName||m.student_name||'', m.class, m.subject, m.term, m.marksObtained||m.marks_obtained, m.maxMarks||m.max_marks, pct(m)+'%', m.grade||'']);

  const TH = ({ children, accent }) => (
    <th className="th" style={accent ? { color:'#6366f1', background:'rgba(99,102,241,0.06)' } : undefined}>{children}</th>
  );

  return (
    <div className="p-6 space-y-5 fade-in" ref={printRef}>

      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 style={{ fontSize:22, fontWeight:800, color:'#1e293b', letterSpacing:'-0.02em', display:'flex', alignItems:'center', gap:8 }}>
            <BookOpen size={22} style={{ color:'#6366f1' }}/> Marks Management
          </h1>
          <p style={{ fontSize:12, color:'#64748b', marginTop:2 }}>
            {total} records · {locked} locked · Avg {avg}% · FA/SA grading
          </p>
        </div>
        <PageToolbar printRef={printRef} title="Marks"
          columns={view === 'report' ? reportColumns : ['Student','Class','Subject','Assessment','Obtained','Max','%','Grade']}
          rows={csvRows} onRefresh={load} supportImport={false} />
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-3 gap-4">
        <div className="card text-center">
          <div style={{ fontSize:28, fontWeight:900, color:'#6366f1' }}>{total}</div>
          <div style={{ fontSize:11, color:'#64748b', fontWeight:700, marginTop:2 }}>Total Records</div>
        </div>
        <div className="card text-center">
          <div style={{ fontSize:28, fontWeight:900, color:'#dc2626' }}>{locked}</div>
          <div style={{ fontSize:11, color:'#64748b', fontWeight:700, marginTop:2 }}>Locked</div>
        </div>
        <div className="card text-center">
          <div style={{ fontSize:28, fontWeight:900, color:'#16a34a' }}>{avg}%</div>
          <div style={{ fontSize:11, color:'#64748b', fontWeight:700, marginTop:2 }}>Avg Score</div>
        </div>
      </div>

      {/* View toggle + Filters */}
      <div className="flex gap-3 flex-wrap items-center">
        <div style={{ display:'inline-flex', background:'#eef2fb', border:'1px solid #e2e8f0', borderRadius:10, padding:3 }}>
          {[['report','CCE Report',LayoutGrid],['records','Records',List]].map(([key,label,Icon]) => (
            <button key={key} onClick={() => setView(key)}
              style={{ display:'flex',alignItems:'center',gap:6,padding:'6px 14px',borderRadius:8,fontSize:13,fontWeight:700,cursor:'pointer',border:'none',transition:'all 0.18s',
                background: view===key ? 'linear-gradient(135deg,#6366f1,#8b5cf6)' : 'transparent',
                color: view===key ? '#fff' : '#64748b' }}>
              <Icon size={14}/> {label}
            </button>
          ))}
        </div>
        <Filter size={15} style={{ color:'#6366f1', flexShrink:0, marginLeft:4 }}/>
        <select className="select-filter" value={filter.class} onChange={e => setFilter(f => ({ ...f, class:e.target.value }))}>
          <option value="">All Classes</option>
          {classes.map(c => <option key={c} value={c}>Class {c}</option>)}
        </select>
        <select className="select-filter" value={filter.subject} onChange={e => setFilter(f => ({ ...f, subject:e.target.value }))}>
          <option value="">All Subjects</option>
          {subjects.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        {view === 'records' && (
          <select className="select-filter" value={filter.term} onChange={e => setFilter(f => ({ ...f, term:e.target.value }))}>
            <option value="">All Assessments</option>
            {terms.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
        )}
        {(filter.class||filter.term||filter.subject) && (
          <button onClick={() => setFilter({ class:'',term:'',subject:'' })} style={{ fontSize:12,color:'#dc2626',background:'none',border:'none',cursor:'pointer',fontWeight:600,display:'flex',alignItems:'center',gap:3 }}>
            <X size={13}/> Clear
          </button>
        )}
      </div>

      {/* ── CCE Report grid ── */}
      {view === 'report' ? (
        <div className="card p-0 overflow-hidden">
          <div style={{ overflowX:'auto' }}>
            <table className="table-base" style={{ minWidth: 1180 }}>
              <thead>
                <tr className="bg-bg-elevated">
                  <TH>#</TH>
                  <TH>Student</TH>
                  <TH>Class</TH>
                  <TH>Subject</TH>
                  <TH>FA1</TH>
                  <TH>FA2</TH>
                  <TH accent>Avg FA1·FA2</TH>
                  <TH>SA1</TH>
                  <TH accent>Total (Avg+SA1)</TH>
                  <TH>FA3</TH>
                  <TH>FA4</TH>
                  <TH accent>Avg of 4 FA</TH>
                  <TH>SA2</TH>
                  <TH accent>Total (4FA+SA2)</TH>
                  <TH>Grade</TH>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  Array.from({ length: 6 }).map((_, i) => (
                    <tr key={i}>{Array.from({ length: 15 }).map((__, j) => <td key={j} className="td"><div className="h-4 bg-bg-elevated rounded animate-pulse" /></td>)}</tr>
                  ))
                ) : report.length === 0 ? (
                  <tr><td colSpan={15} className="td text-center text-slate-500 py-12">No marks entered yet. Teachers enter FA1–FA4 / SA1–SA2 per subject; this report builds automatically.</td></tr>
                ) : report.map((r, i) => (
                  <tr key={i} className="tr-hover">
                    <td className="td text-slate-500">{i+1}</td>
                    <td className="td" style={{ fontWeight:700, color:'#3730a3', whiteSpace:'nowrap' }}>{r.studentName}</td>
                    <td className="td">{r.class || '—'}</td>
                    <td className="td" style={{ color:'#6366f1', fontWeight:600, whiteSpace:'nowrap' }}>{r.subject}</td>
                    <td className="td">{fmt(r.fa1)}</td>
                    <td className="td">{fmt(r.fa2)}</td>
                    <td className="td" style={{ fontWeight:700, background:'rgba(99,102,241,0.05)' }}>{fmt(r.avgFA12)}</td>
                    <td className="td">{fmt(r.sa1)}</td>
                    <td className="td" style={{ fontWeight:800, color:'#0f172a', background:'rgba(99,102,241,0.05)' }}>{fmt(r.total1)}</td>
                    <td className="td">{fmt(r.fa3)}</td>
                    <td className="td">{fmt(r.fa4)}</td>
                    <td className="td" style={{ fontWeight:700, background:'rgba(99,102,241,0.05)' }}>{fmt(r.avgFA)}</td>
                    <td className="td">{fmt(r.sa2)}</td>
                    <td className="td" style={{ fontWeight:800, color:'#0f172a', background:'rgba(99,102,241,0.05)' }}>{fmt(r.total2)}</td>
                    <td className="td">{gradePill(r.grade)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <DataTable columns={columns} data={marks} loading={loading} emptyMessage="No mark records found. Apply filters or wait for teachers to enter marks." />
      )}

      {/* ── Edit Modal ── */}
      {editModal && ReactDOM.createPortal(
        <div onClick={() => setEditModal(null)} style={MODAL_OVERLAY}>
          <div onClick={e => e.stopPropagation()} style={MODAL_BOX}>
            <div style={{ background:'linear-gradient(135deg,#6366f1,#8b5cf6)', padding:'16px 24px', display:'flex', alignItems:'center', justifyContent:'space-between' }}>
              <div>
                <div style={{ fontWeight:800, color:'#fff', fontSize:15 }}>Edit Marks</div>
                <div style={{ color:'#c4b5fd', fontSize:11, marginTop:2 }}>
                  {editModal.studentName || editModal.student_name} · {editModal.subject} · {editModal.term}
                </div>
              </div>
              <button onClick={() => setEditModal(null)} style={{ width:32,height:32,borderRadius:8,border:'none',background:'rgba(255,255,255,0.15)',cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'center' }}>
                <X size={15} color="#fff"/>
              </button>
            </div>

            {editModal.locked && (
              <div style={{ margin:'12px 16px 0', padding:'8px 12px', background:'rgba(220,38,38,0.08)', border:'1px solid rgba(220,38,38,0.2)', borderRadius:8, display:'flex', alignItems:'center', gap:8, fontSize:12, color:'#dc2626' }}>
                <AlertCircle size={14}/> These marks are locked. Unlock them first or save anyway (admin override).
              </div>
            )}

            <div style={{ padding:'20px 24px', display:'grid', gap:14 }}>
              <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:12 }}>
                <div>
                  <label className="label">Marks Obtained *</label>
                  <input className="input" type="number" min="0" value={editForm.marksObtained}
                    onChange={e => setEditForm(f => ({ ...f, marksObtained:e.target.value }))} required/>
                </div>
                <div>
                  <label className="label">Max Marks *</label>
                  <input className="input" type="number" min="1" value={editForm.maxMarks}
                    onChange={e => setEditForm(f => ({ ...f, maxMarks:e.target.value }))} required/>
                </div>
                <div>
                  <label className="label">Subject</label>
                  <input className="input" value={editForm.subject}
                    onChange={e => setEditForm(f => ({ ...f, subject:e.target.value }))}/>
                </div>
                <div>
                  <label className="label">Assessment</label>
                  <select className="input" value={editForm.term} onChange={e => setEditForm(f => ({ ...f, term:e.target.value }))}>
                    {TERMS.map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className="label">Grade (optional)</label>
                  <input className="input" value={editForm.grade} placeholder="A1, B2, etc."
                    onChange={e => setEditForm(f => ({ ...f, grade:e.target.value }))}/>
                </div>
                <div>
                  <label className="label">Calculated %</label>
                  <input className="input" readOnly value={
                    editForm.maxMarks > 0
                      ? ((Number(editForm.marksObtained)/Number(editForm.maxMarks))*100).toFixed(1)+'%'
                      : '—'
                  } style={{ background:'#f1f5f9', color:'#475569' }}/>
                </div>
              </div>
              <div>
                <label className="label">Remarks (optional)</label>
                <input className="input" value={editForm.remarks}
                  onChange={e => setEditForm(f => ({ ...f, remarks:e.target.value }))}/>
              </div>
              <div style={{ display:'flex', gap:10, justifyContent:'flex-end', paddingTop:8, borderTop:'1px solid #e2e8f0' }}>
                <button onClick={() => setEditModal(null)} style={{ padding:'9px 20px',borderRadius:8,border:'1.5px solid #cbd5e1',background:'#fff',color:'#475569',fontWeight:600,fontSize:13,cursor:'pointer' }}>
                  Cancel
                </button>
                <button onClick={saveEdit} disabled={saving} style={{ padding:'9px 22px',borderRadius:8,border:'none',background:'linear-gradient(135deg,#6366f1,#8b5cf6)',color:'#fff',fontWeight:700,fontSize:13,cursor:'pointer',display:'flex',alignItems:'center',gap:6,opacity:saving?0.7:1 }}>
                  <Check size={14}/> {saving ? 'Saving…' : 'Save Changes'}
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* ── Lock Confirm Modal ── */}
      {lockModal && ReactDOM.createPortal(
        <div onClick={() => setLockModal(null)} style={MODAL_OVERLAY}>
          <div onClick={e => e.stopPropagation()} style={{ ...MODAL_BOX, maxWidth:380 }}>
            <div style={{ padding:'20px 24px', textAlign:'center' }}>
              <div style={{ width:52,height:52,borderRadius:14,background:lockModal.locked?'rgba(22,163,74,0.1)':'rgba(220,38,38,0.1)',display:'flex',alignItems:'center',justifyContent:'center',margin:'0 auto 14px' }}>
                {lockModal.locked ? <Unlock size={24} style={{ color:'#16a34a' }}/> : <Lock size={24} style={{ color:'#dc2626' }}/>}
              </div>
              <div style={{ fontWeight:800, fontSize:16, color:'#1e293b', marginBottom:6 }}>
                {lockModal.locked ? 'Unlock Marks?' : 'Lock Marks?'}
              </div>
              <div style={{ fontSize:13, color:'#64748b', marginBottom:20 }}>
                {lockModal.locked
                  ? 'This will allow teachers to edit these marks again.'
                  : 'Locked marks cannot be edited by teachers. Admins can still override.'}
              </div>
              <div style={{ display:'flex', gap:10, justifyContent:'center' }}>
                <button onClick={() => setLockModal(null)} style={{ padding:'9px 20px',borderRadius:8,border:'1.5px solid #cbd5e1',background:'#fff',color:'#475569',fontWeight:600,fontSize:13,cursor:'pointer' }}>
                  Cancel
                </button>
                <button onClick={() => toggleLock(lockModal.id, lockModal.locked)}
                  style={{ padding:'9px 22px',borderRadius:8,border:'none',fontWeight:700,fontSize:13,cursor:'pointer',color:'#fff',background:lockModal.locked?'#16a34a':'#dc2626' }}>
                  {lockModal.locked ? 'Unlock' : 'Lock'}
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
