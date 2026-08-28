import React, { useEffect, useState } from 'react';
import { ClipboardList, BookOpen, PenTool, Bell } from 'lucide-react';
import api from '../../api';
import { formatDate } from '../../utils/date';

const getUser = () => { try { return JSON.parse(localStorage.getItem('sgx_user')); } catch { return null; } };

export default function TeacherDashboard() {
  const user = getUser();
  const [announcements, setAnnouncements] = useState([]);

  useEffect(() => {
    api.get('/announcements')
      .then(r => setAnnouncements(Array.isArray(r.data) ? r.data.slice(0, 5) : []))
      .catch(() => {});
  }, []);

  const perms = user?.permissions || {};

  return (
    <div className="p-6 space-y-6 fade-in">
      <div>
        <h1 className="text-2xl font-bold text-slate-200">Welcome, {user?.name}</h1>
        <p className="text-slate-500 text-sm mt-0.5">
          Classes: <span className="text-brand">{(user?.assignedClasses || []).join(', ') || 'None assigned'}</span>
          &nbsp;·&nbsp;
          Subjects: <span className="text-brand">{(user?.assignedSubjects || []).join(', ') || 'None assigned'}</span>
        </p>
      </div>

      <div className="grid grid-cols-3 gap-4">
        {[
          { label: 'Attendance', icon: ClipboardList, perm: perms.attendance, href: '/teacher/attendance' },
          { label: 'Marks Entry', icon: BookOpen,     perm: perms.marks,      href: '/teacher/marks' },
          { label: 'Homework',   icon: PenTool,       perm: perms.homework,   href: '/teacher/homework' },
        ].map(({ label, icon: Icon, perm, href }) => (
          <a key={href} href={perm ? href : '#'}
            className={`card flex flex-col items-center gap-3 py-6 transition-all ${perm ? 'hover:border-brand/50 cursor-pointer' : 'opacity-50 cursor-not-allowed'}`}
          >
            <div className={`p-3 rounded-xl ${perm ? 'bg-brand/15' : 'bg-red-500/10'}`}>
              <Icon size={24} className={perm ? 'text-brand' : 'text-red-400'}/>
            </div>
            <span className="text-sm font-medium text-slate-300">{label}</span>
            {!perm && <span className="badge-red text-xs">Blocked</span>}
          </a>
        ))}
      </div>

      <div className="card">
        <h2 className="font-semibold text-slate-200 mb-4 flex items-center gap-2"><Bell size={16} className="text-brand"/> Announcements</h2>
        {announcements.length === 0
          ? <p className="text-slate-500 text-sm">No announcements.</p>
          : <div className="space-y-2">
              {announcements.map((a) => (
                <div key={a._id} className={`p-3 rounded-lg bg-bg-elevated border ${a.isUrgent ? 'border-yellow-500/30' : 'border-bg-border'}`}>
                  <div className="text-sm font-medium text-slate-200">{a.title}</div>
                  <div className="text-xs text-slate-400 mt-0.5">{a.body}</div>
                  <div className="text-xs text-slate-600 mt-1">{formatDate(a.createdAt)}</div>
                </div>
              ))}
            </div>
        }
      </div>


    </div>
  );
}
