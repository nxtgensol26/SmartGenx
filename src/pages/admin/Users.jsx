import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Users, GraduationCap, ShieldCheck, KeyRound, UserCog, CheckCircle2 } from 'lucide-react';
import api from '../../api';
import DataTable from '../../components/DataTable';

const getUser = () => { try { return JSON.parse(localStorage.getItem('sgx_user')); } catch { return null; } };

const fmtLogin = (d, isSelf) => {
  if (!d) return isSelf ? 'Current session' : 'Never';
  try {
    return new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  } catch { return '—'; }
};

const parsePerms = (p) => {
  if (!p) return {};
  if (typeof p === 'string') { try { return JSON.parse(p); } catch { return {}; } }
  return p;
};

export default function AdminUsers() {
  const me = getUser();
  const [teachers, setTeachers] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get('/teachers')
      .then(r => setTeachers(Array.isArray(r.data) ? r.data : []))
      .catch(() => setTeachers([]))
      .finally(() => setLoading(false));
  }, []);

  // The signed-in admin is a real account too — list it alongside the teacher accounts.
  const adminRow = me ? {
    id: '__admin__', name: me.name || 'Administrator', username: me.username || '—',
    role: 'admin', isActive: true, lastLogin: null, permissions: null,
    assignedClasses: [], assignedSubjects: [], isSelf: true,
  } : null;

  const users = [
    ...(adminRow ? [adminRow] : []),
    ...teachers.map(t => ({ ...t, role: 'teacher', isSelf: false })),
  ].map(u => ({
    ...u,
    roleText: u.role === 'admin' ? 'Admin' : 'Teacher',
    statusText: u.isActive === false ? 'Inactive' : 'Active',
    lastLoginText: fmtLogin(u.lastLogin, u.isSelf),
  }));

  const totalUsers   = users.length;
  const teacherCount = teachers.length;
  const activeCount  = users.filter(u => u.statusText === 'Active').length;

  const SUMMARY = [
    { label: 'Total Users', value: totalUsers,   icon: Users,         accent: '#6366f1', chip: 'rgba(99,102,241,0.12)' },
    { label: 'Teachers',    value: teacherCount, icon: GraduationCap, accent: '#0891b2', chip: 'rgba(8,145,178,0.12)' },
    { label: 'Active',      value: activeCount,  icon: CheckCircle2,  accent: '#16a34a', chip: 'rgba(22,163,74,0.12)' },
  ];

  const userCell = (u) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      {u.photo
        ? <img src={u.photo} alt={u.name} style={{ width: 34, height: 34, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }} />
        : <div style={{ width: 34, height: 34, borderRadius: '50%', background: u.role === 'admin' ? 'linear-gradient(135deg,#7c3aed,#a855f7)' : 'linear-gradient(135deg,#6366f1,#8b5cf6)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontWeight: 800, fontSize: 13, flexShrink: 0 }}>{(u.name || '?').charAt(0).toUpperCase()}</div>}
      <div style={{ minWidth: 0 }}>
        <div style={{ fontWeight: 700, color: '#1e293b', fontSize: 13, whiteSpace: 'nowrap' }}>
          {u.name}{u.isSelf && <span style={{ marginLeft: 6, fontSize: 10, fontWeight: 700, color: '#6366f1' }}>(You)</span>}
        </div>
        <div style={{ fontSize: 11, color: '#94a3b8' }}>
          {u.assignedSubjects?.length ? u.assignedSubjects.join(', ') : (u.role === 'admin' ? 'School Administrator' : 'Teacher')}
        </div>
      </div>
    </div>
  );

  const accountCell = (u) => (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600, color: '#475569', background: 'rgba(99,102,241,0.06)', border: '1px solid rgba(99,102,241,0.15)', padding: '3px 10px', borderRadius: 8 }}>
      <KeyRound size={12} style={{ color: '#6366f1' }} /> {u.username}
    </span>
  );

  const roleCell = (u) => u.role === 'admin'
    ? <span className="badge-purple">Admin</span>
    : <span className="badge-blue">Teacher</span>;

  const accessCell = (u) => {
    if (u.role === 'admin') {
      return <span className="badge-green" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><ShieldCheck size={11} /> Full access</span>;
    }
    const p = parsePerms(u.permissions);
    const chips = [p.attendance && 'Attendance', p.marks && 'Marks', p.homework && 'Homework'].filter(Boolean);
    return (
      <div>
        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
          {chips.length
            ? chips.map(c => <span key={c} className="badge-blue">{c}</span>)
            : <span style={{ fontSize: 11, color: '#94a3b8' }}>No module access</span>}
        </div>
        {u.assignedClasses?.length > 0 && (
          <div style={{ fontSize: 10, color: '#94a3b8', marginTop: 4 }}>Classes: {u.assignedClasses.join(', ')}</div>
        )}
      </div>
    );
  };

  const statusCell = (u) => u.statusText === 'Inactive'
    ? <span className="badge-red">Inactive</span>
    : <span className="badge-green">Active</span>;

  const actionCell = (u) => u.role === 'admin'
    ? <span style={{ fontSize: 11, color: '#cbd5e1' }}>—</span>
    : <Link to="/admin/teachers" className="btn-secondary" style={{ fontSize: 11, padding: '5px 12px' }}>Manage</Link>;

  const columns = [
    { label: 'User',       accessor: 'name',          render: userCell },
    { label: 'Role',       accessor: 'roleText',      render: roleCell },
    { label: 'Account',    accessor: 'username',      render: accountCell },
    { label: 'Access',     key: 'access', sortable: false, render: accessCell },
    { label: 'Status',     accessor: 'statusText',    render: statusCell },
    { label: 'Last Login', accessor: 'lastLoginText', render: u => <span style={{ fontSize: 12, color: '#64748b' }}>{u.lastLoginText}</span> },
    { label: '',           key: 'actions', sortable: false, render: actionCell },
  ];

  return (
    <div className="p-6 space-y-6 fade-in">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 800, color: '#0f172a', letterSpacing: '-0.02em', display: 'flex', alignItems: 'center', gap: 8 }}>
            <UserCog size={22} style={{ color: '#6366f1' }} /> Users &amp; Access
          </h1>
          <p style={{ fontSize: 13, color: '#64748b', marginTop: 2 }}>Login accounts for your school and what each user can access</p>
        </div>
        <Link to="/admin/teachers" className="btn-primary flex items-center gap-2" style={{ textDecoration: 'none' }}>
          <GraduationCap size={15} /> Manage Teacher Accounts
        </Link>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-3 gap-4">
        {SUMMARY.map(({ label, value, icon: Icon, accent, chip }) => (
          <div key={label} className="card cursor-default flex items-center gap-4">
            <div className="rounded-xl flex items-center justify-center shrink-0" style={{ width: 44, height: 44, background: chip }}>
              <Icon size={20} style={{ color: accent }} />
            </div>
            <div>
              <div style={{ fontSize: 24, fontWeight: 900, color: '#0f172a', lineHeight: 1.1 }}>{value}</div>
              <div style={{ fontSize: 12, color: '#64748b', fontWeight: 700, marginTop: 2 }}>{label}</div>
            </div>
          </div>
        ))}
      </div>

      {/* Users table */}
      <DataTable columns={columns} data={users} loading={loading} emptyMessage="No user accounts found" />
    </div>
  );
}
