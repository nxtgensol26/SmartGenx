import React, { useEffect, useState, useRef } from 'react';
import { Link } from 'react-router-dom';
import { FileText, Download } from 'lucide-react';
import api from '../../api';
import toast from 'react-hot-toast';
import DataTable from '../../components/DataTable';
import PageToolbar from '../../components/PageToolbar';

const getUser = () => { try { return JSON.parse(localStorage.getItem('sgx_user')); } catch { return null; } };

export default function AdminReports() {
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [term, setTerm] = useState('FA1');
  const [filterClass, setFilterClass] = useState('');
  const [generating, setGenerating] = useState(null);
  const user = getUser();
  const printRef = useRef();

  useEffect(() => {
    api.get('/students').then(r => setStudents(r.data)).catch(() => toast.error('Load failed')).finally(() => setLoading(false));
  }, []);

  const filtered = filterClass ? students.filter(s => s.class === filterClass) : students;

  const generateReport = async (studentId, studentName) => {
    setGenerating(studentId);
    try {
      const res = await api.post(`/reports/generate/${studentId}`, {
        term,
        schoolProfile: { name: user?.schoolId || 'My School' },
      }, { responseType: 'blob' });
      const url = URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `ReportCard-${studentName}-${term}.pdf`;
      a.click();
      toast.success(`Report card downloaded for ${studentName}`);
    } catch { toast.error('Failed to generate report'); }
    finally { setGenerating(null); }
  };

  const tableColumns = [
    { label: '#', key: 'i', render: (_, i) => i + 1, sortable: false },
    { label: 'Name', accessor: 'name' },
    { label: 'Roll No', accessor: 'rollNo' },
    { label: 'Class', accessor: 'class' },
    {
      label: 'Report Card', key: 'rc', sortable: false,
      render: (r) => (
        <button
          onClick={() => generateReport(r._id, r.name)}
          disabled={generating === r._id}
          className="btn-primary py-1 px-3 flex items-center gap-1.5 text-xs"
        >
          {generating === r._id ? <span className="animate-spin inline-block w-3 h-3 border border-bg border-t-transparent rounded-full"/> : <FileText size={13}/>}
          {generating === r._id ? 'Generating...' : 'Download PDF'}
        </button>
      ),
    },
  ];

  return (
    <div className="p-6 space-y-5 fade-in" ref={printRef}>
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-200">Report Cards</h1>
          <p className="text-slate-500 text-sm">Generate individual or bulk PDF report cards</p>
        </div>
        <div className="flex gap-3 flex-wrap">
          <PageToolbar printRef={printRef} title="Reports" columns={['Name','Roll No','Class']} rows={students.map(s => [s.name, s.rollNo, s.class])} onRefresh={() => {}} supportImport={false} supportJSON={false} />
          <Link to="/admin/reports/template-editor" className="btn-secondary flex items-center gap-2 text-sm">Edit Template</Link>
        </div>
      </div>

      <div className="flex gap-3 flex-wrap">
        <select className="input w-40" value={term} onChange={e => setTerm(e.target.value)}>
          {['FA1','FA2','FA3','FA4','SA1','SA2'].map(t => <option key={t}>{t}</option>)}
        </select>
        <input className="input w-32" placeholder="Filter class" value={filterClass} onChange={e => setFilterClass(e.target.value)}/>
      </div>

      <DataTable columns={tableColumns} data={filtered} loading={loading} emptyMessage="No students found" />


    </div>
  );
}
