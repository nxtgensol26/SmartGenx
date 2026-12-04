import React, { useEffect, useState, useRef } from 'react';
import { Save, CheckCircle2 } from 'lucide-react';
import api from '../../api';
import toast from 'react-hot-toast';
import BlockedPage from '../../components/BlockedPage';
import PageToolbar from '../../components/PageToolbar';

const getUser = () => { try { return JSON.parse(localStorage.getItem('sgx_user')); } catch { return null; } };

export default function TeacherMarks() {
  const user = getUser();
  const [blocked, setBlocked] = useState(false);
  const [students, setStudents] = useState([]);
  const [marks, setMarks] = useState({});
  const [selectedClass, setSelectedClass] = useState(user?.assignedClasses?.[0] || '');
  const [subject, setSubject] = useState(user?.assignedSubjects?.[0] || '');
  const [term, setTerm] = useState('FA1');
  const [maxMarks, setMaxMarks] = useState(100);
  const [saving, setSaving] = useState(false);
  const printRef = useRef();

  useEffect(() => {
    if (!user?.permissions?.marks) { setBlocked(true); return; }
    if (!selectedClass || !subject) return;
    api.get('/students', { params: { class: selectedClass } })
      .then(r => {
        setStudents(Array.isArray(r.data) ? r.data : []);
        return api.get('/marks', { params: { class: selectedClass, subject, term } });
      })
      .then(r => {
        const map = {};
        r.data.forEach(m => { map[m.studentId] = m.marksObtained; });
        setMarks(map);
      })
      .catch(err => {
        if (err.response?.data?.blocked) setBlocked(true);
        else toast.error('Load failed');
      });
  }, [selectedClass, subject, term, user?.permissions?.marks]);

  const setMark = (id, val) => setMarks(m => ({ ...m, [id]: val }));

  const save = async () => {
    setSaving(true);
    try {
      for (const student of students) {
        const mo = marks[student._id];
        if (mo === undefined || mo === '') continue;
        await api.post('/marks', {
          studentId: student._id,
          class: selectedClass,
          subject,
          term,
          maxMarks: Number(maxMarks),
          marksObtained: Number(mo),
        });
      }
      toast.success('Marks saved');
    } catch (err) {
      if (err.response?.data?.blocked) setBlocked(true);
      else toast.error('Save failed: ' + (err.response?.data?.error || 'Unknown error'));
    } finally { setSaving(false); }
  };

  if (blocked) return <BlockedPage />;

  const csvRows = students.map(s => [s.name, s.rollNo, subject, term, marks[s._id] ?? '', maxMarks]);

  return (
    <div className="p-6 space-y-5 fade-in" ref={printRef}>
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-200">Marks Entry</h1>
          <p className="text-slate-500 text-sm">{students.length} students</p>
        </div>
        <div className="flex gap-3 flex-wrap">
          <PageToolbar printRef={printRef} title="Marks" columns={['Name','Roll No','Subject','Term','Marks','Max']} rows={csvRows} supportImport={false} supportJSON={false} />
          <button onClick={save} disabled={saving || !students.length} className="btn-primary flex items-center gap-2">
            <Save size={14}/> {saving ? 'Saving...' : 'Save Draft'}
          </button>
        </div>
      </div>

      <div className="flex gap-3 flex-wrap">
        {user?.assignedClasses?.length > 0 && (
          <select className="input w-36" value={selectedClass} onChange={e => setSelectedClass(e.target.value)}>
            {user.assignedClasses.map(c => <option key={c}>{c}</option>)}
          </select>
        )}
        {user?.assignedSubjects?.length > 0 && (
          <select className="input w-40" value={subject} onChange={e => setSubject(e.target.value)}>
            {user.assignedSubjects.map(s => <option key={s}>{s}</option>)}
          </select>
        )}
        <select className="input w-36" value={term} onChange={e => setTerm(e.target.value)}>
          {['FA1','FA2','FA3','FA4','SA1','SA2'].map(t => <option key={t}>{t}</option>)}
        </select>
        <div className="flex items-center gap-2">
          <label className="label mb-0 whitespace-nowrap">Max Marks:</label>
          <input className="input w-20" type="number" value={maxMarks} onChange={e => setMaxMarks(e.target.value)} min="1"/>
        </div>
      </div>

      <div className="card p-0 overflow-hidden">
        <table className="table-base">
          <thead>
            <tr className="bg-bg-elevated">
              <th className="th">#</th>
              <th className="th">Name</th>
              <th className="th">Roll No</th>
              <th className="th">Marks / {maxMarks}</th>
              <th className="th">%</th>
            </tr>
          </thead>
          <tbody>
            {students.map((s, i) => {
              const m = marks[s._id] ?? '';
              const pct = m !== '' ? Math.round((Number(m) / maxMarks) * 100) : null;
              return (
                <tr key={s._id} className="tr-hover">
                  <td className="td text-slate-500">{i + 1}</td>
                  <td className="td font-medium">{s.name}</td>
                  <td className="td text-slate-400">{s.rollNo}</td>
                  <td className="td">
                    <input
                      type="number"
                      min="0"
                      max={maxMarks}
                      value={m}
                      onChange={e => setMark(s._id, e.target.value)}
                      className="input w-24 py-1"
                      placeholder="—"
                    />
                  </td>
                  <td className="td">
                    {pct !== null && (
                      <span className={`font-medium ${pct >= 75 ? 'text-brand' : pct >= 50 ? 'text-yellow-400' : 'text-red-400'}`}>
                        {pct}%
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
            {students.length === 0 && (
              <tr><td colSpan="5" className="td text-center text-slate-500 py-10">Select class and subject to load students</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Post Marks Footer */}
      {students.length > 0 && (
        <div className="card" style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:12,background:'rgba(99,102,241,0.08)',border:'1px solid rgba(99,102,241,0.25)'}}>
          <div>
            <div style={{fontSize:13,fontWeight:600,color:'#3730a3'}}>Ready to post marks?</div>
            <div style={{fontSize:11,color:'#475569',marginTop:2}}>
              {Object.values(marks).filter(v => v !== '').length} of {students.length} students have marks entered
            </div>
          </div>
          <button onClick={save} disabled={saving || !students.length} className="btn-primary flex items-center gap-2">
            <CheckCircle2 size={15}/>{saving ? 'Posting...' : 'Post Marks'}
          </button>
        </div>
      )}

    </div>
  );
}
