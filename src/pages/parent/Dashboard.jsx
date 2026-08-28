import React, { useEffect, useState } from 'react';
import { User, Wallet, ClipboardList, BookOpen } from 'lucide-react';
import api, { resolveAssetBase } from '../../api';
import { formatDate } from '../../utils/date';

const statusBadge = (s) => s === 'paid' ? 'badge-green' : s === 'partial' ? 'badge-yellow' : 'badge-red';

export default function ParentDashboard() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get('/parent/dashboard')
      .then(r => setData(r.data))
      .catch(err => setError(err.response?.data?.error || 'Failed to load dashboard'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <div className="p-6 text-sm text-slate-500">Loading…</div>;
  if (error) return <div className="p-6 text-sm text-red-400">{error}</div>;
  if (!data) return null;

  const { student, fees, attendance, marks } = data;
  const totalDue = fees.reduce((a, f) => a + Number(f.totalDue || 0), 0);
  const totalPaid = fees.reduce((a, f) => a + Number(f.totalPaid || 0), 0);
  const totalBalance = fees.reduce((a, f) => a + Number(f.balance || 0), 0);

  return (
    <div className="p-6 space-y-5 fade-in">
      <div>
        <h1 className="text-2xl font-bold text-slate-200">Welcome, {student.name}'s Parent</h1>
        <p className="text-slate-500 text-sm">Read-only view of your child's fees, attendance, and marks</p>
      </div>

      {/* Student card */}
      <div className="card flex items-center gap-4">
        {student.photo
          ? <img src={`${resolveAssetBase()}${student.photo}`} alt={student.name}
              className="w-16 h-16 rounded-xl object-cover border border-bg-border" />
          : <div className="w-16 h-16 rounded-xl bg-brand/15 flex items-center justify-center shrink-0">
              <User size={28} className="text-brand" />
            </div>
        }
        <div>
          <div className="font-bold text-slate-200 text-base">{student.name}</div>
          <div className="text-slate-400 text-xs mt-0.5">
            Class {student.class}{student.section ? `-${student.section}` : ''} · Roll No {student.rollNo || '—'} · Adm No {student.admissionNo || '—'}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-4">
        <div className="card">
          <div className="text-xs font-semibold text-slate-500 tracking-wide">TOTAL FEES DUE</div>
          <div className="text-xl font-black text-slate-200 mt-1.5">₹{totalDue.toLocaleString('en-IN')}</div>
        </div>
        <div className="card">
          <div className="text-xs font-semibold text-slate-500 tracking-wide">TOTAL PAID</div>
          <div className="text-xl font-black text-brand mt-1.5">₹{totalPaid.toLocaleString('en-IN')}</div>
        </div>
        <div className="card">
          <div className="text-xs font-semibold text-slate-500 tracking-wide">BALANCE</div>
          <div className={`text-xl font-black mt-1.5 ${totalBalance > 0 ? 'text-red-400' : 'text-brand'}`}>₹{totalBalance.toLocaleString('en-IN')}</div>
        </div>
      </div>

      {/* Fees */}
      <div className="card p-0 overflow-hidden">
        <h2 className="font-semibold text-slate-200 flex items-center gap-2 px-4 pt-4 pb-2"><Wallet size={16} className="text-brand" /> Fee History</h2>
        {fees.length === 0
          ? <p className="text-slate-500 text-sm px-4 pb-4">No fee records found.</p>
          : (
            <table className="table-base">
              <thead>
                <tr className="bg-bg-elevated">
                  <th className="th">Term</th>
                  <th className="th">Due</th>
                  <th className="th">Paid</th>
                  <th className="th">Balance</th>
                  <th className="th">Status</th>
                </tr>
              </thead>
              <tbody>
                {fees.map(f => (
                  <tr key={f._id} className="tr-hover">
                    <td className="td">{f.term || '—'}</td>
                    <td className="td">₹{Number(f.totalDue || 0).toLocaleString('en-IN')}</td>
                    <td className="td">₹{Number(f.totalPaid || 0).toLocaleString('en-IN')}</td>
                    <td className="td">₹{Number(f.balance || 0).toLocaleString('en-IN')}</td>
                    <td className="td"><span className={`${statusBadge(f.status)} capitalize`}>{f.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
      </div>

      {/* Attendance */}
      <div className="card">
        <h2 className="font-semibold text-slate-200 mb-3 flex items-center gap-2"><ClipboardList size={16} className="text-brand" /> Attendance (last {attendance.totalDays} recorded days)</h2>
        {attendance.totalDays === 0
          ? <p className="text-slate-500 text-sm">No attendance records yet.</p>
          : (
            <>
              <div className={`text-2xl font-black ${attendance.percentage >= 75 ? 'text-brand' : 'text-red-400'}`}>
                {attendance.percentage}%
                <span className="text-xs font-semibold text-slate-500 ml-2">present ({attendance.presentDays}/{attendance.totalDays})</span>
              </div>
              <div className="flex flex-wrap gap-1.5 mt-3">
                {attendance.recent.slice(0, 14).map((a, i) => (
                  <span key={i} title={`${formatDate(a.date)}: ${a.status}`}
                    className={a.status === 'present' ? 'badge-green' : a.status === 'absent' ? 'badge-red' : 'badge-yellow'}>
                    {formatDate(a.date)}
                  </span>
                ))}
              </div>
            </>
          )}
      </div>

      {/* Marks */}
      <div className="card p-0 overflow-hidden">
        <h2 className="font-semibold text-slate-200 flex items-center gap-2 px-4 pt-4 pb-2"><BookOpen size={16} className="text-brand" /> Marks</h2>
        {marks.length === 0
          ? <p className="text-slate-500 text-sm px-4 pb-4">No marks entered yet.</p>
          : (
            <table className="table-base">
              <thead>
                <tr className="bg-bg-elevated">
                  <th className="th">Subject</th>
                  <th className="th">Term</th>
                  <th className="th">Marks</th>
                  <th className="th">Grade</th>
                </tr>
              </thead>
              <tbody>
                {marks.map((m, i) => (
                  <tr key={i} className="tr-hover">
                    <td className="td">{m.subject}</td>
                    <td className="td">{m.term || '—'}</td>
                    <td className="td">{m.marksObtained ?? '—'} / {m.maxMarks ?? '—'}</td>
                    <td className="td">{m.grade || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
      </div>
    </div>
  );
}
