import React, { useEffect, useState, useCallback } from 'react';
import ReactDOM from 'react-dom';
import { Link } from 'react-router-dom';
import { Users, GraduationCap, ShieldCheck, KeyRound, UserCog, CheckCircle2, Plus, X, Search, DollarSign, Power, Trash2 } from 'lucide-react';
import api from '../../api';
import toast from 'react-hot-toast';
import DataTable from '../../components/DataTable';
import ConfirmModal from '../../components/ConfirmModal';

const getUser = () => { try { return JSON.parse(localStorage.getItem('sgx_user')); } catch { return null; } };

const fmtLogin = (d, isSelf) => {
  if (!d) return isSelf ? 'Current session' : 'Never';
  try { return new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }); }
  catch { return '—'; }
};
const parsePerms = (p) => { if (!p) return {}; if (typeof p === 'string') { try { return JSON.parse(p); } catch { return {}; } } return p; };
const toArr = (v) => Array.isArray(v) ? v : (typeof v === 'string' && v.trim() ? v.split(',').map(s => s.trim()).filter(Boolean) : []);

const input = { width: '100%', padding: '9px 12px', borderRadius: 10, fontSize: 13, background: '#fff', border: '1.5px solid #e2e8f0', color: '#1e293b', outline: 'none', boxSizing: 'border-box' };
const label = { display: 'block', fontSize: 11, fontWeight: 700, color: '#475569', letterSpacing: '0.04em', textTransform: 'uppercase', marginBottom: 5 };

const EMPTY = { role: 'teacher', name: '', username: '', password: '', confirm: '', assignedClasses: '', assignedSubjects: '', permAttendance: true, permMarks: true, permHomework: true };

export default function AdminUsers() {
  const me = getUser();
  const [teachers, setTeachers] = useState([]);
  const [staff, setStaff] = useState([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [del, setDel] = useState(null);

  const load = useCallback(() => {
    setLoading(true);
    Promise.all([
      api.get('/teachers').then(r => Array.isArray(r.data) ? r.data : []).catch(() => []),
      api.get('/auth/staff').then(r => Array.isArray(r.data) ? r.data : []).catch(() => []),
    ]).then(([t, s]) => { setTeachers(t); setStaff(s); }).finally(() => setLoading(false));
  }, []);
  useEffect(() => { load(); }, [load]);

  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }));

  // Merge teachers (own table) + admins/cashiers (admins table) into one list.
  const all = [
    ...staff.map(s => ({ ...s, kind: 'staff', role: s.role, isSelf: s.username === me?.username })),
    ...teachers.map(t => ({ ...t, kind: 'teacher', role: 'teacher', isSelf: false })),
  ].map(u => ({
    ...u,
    isActive: u.isActive === false || u.isActive === 0 ? false : true,
    roleText: u.role === 'admin' ? 'Administrator' : u.role === 'cashier' ? 'Cashier' : 'Teacher',
    statusText: (u.isActive === false || u.isActive === 0) ? 'Inactive' : 'Active',
    lastLoginText: fmtLogin(u.lastLogin, u.isSelf),
  }));

  const filtered = all
    .filter(u => !roleFilter || u.role === roleFilter)
    .filter(u => !statusFilter || u.statusText === statusFilter)
    .filter(u => !q.trim() || (u.name || '').toLowerCase().includes(q.toLowerCase()) || (u.username || '').toLowerCase().includes(q.toLowerCase()));

  const counts = {
    total: all.length,
    teacher: all.filter(u => u.role === 'teacher').length,
    cashier: all.filter(u => u.role === 'cashier').length,
    admin: all.filter(u => u.role === 'admin').length,
    active: all.filter(u => u.statusText === 'Active').length,
  };

  const openAdd = () => { setForm(EMPTY); setModal(true); };

  const submit = async (e) => {
    e.preventDefault();
    const { role, name, username, password, confirm } = form;
    if (!name || !username || !password) return toast.error('Name, username and password are required');
    if (password.length < 6) return toast.error('Password must be at least 6 characters');
    if (password !== confirm) return toast.error('Passwords do not match');
    setBusy(true);
    try {
      if (role === 'teacher') {
        // The /teachers route is multipart (it accepts an optional photo), and
        // reads the list/permission fields as JSON strings — mirror that here.
        const fd = new FormData();
        fd.append('name', name);
        fd.append('username', username);
        fd.append('password', password);
        fd.append('assignedClasses', JSON.stringify(toArr(form.assignedClasses)));
        fd.append('assignedSubjects', JSON.stringify(toArr(form.assignedSubjects)));
        fd.append('permissions', JSON.stringify({ attendance: form.permAttendance, marks: form.permMarks, homework: form.permHomework }));
        await api.post('/teachers', fd);
      } else {
        await api.post('/auth/staff', { name, username, password, role });
      }
      toast.success(`${role === 'teacher' ? 'Teacher' : role === 'cashier' ? 'Cashier' : 'Administrator'} created`);
      setModal(false); load();
    } catch (err) {
      toast.error(err.response?.data?.error || err.response?.data?.details?.[0]?.msg || 'Unable to create user');
    } finally { setBusy(false); }
  };

  const toggleActive = async (u) => {
    try {
      if (u.kind === 'teacher') await api.put(`/teachers/${u._id || u.id}`, { isActive: !u.isActive });
      else await api.patch(`/auth/staff/${u._id || u.id}`, { isActive: !u.isActive });
      toast.success(u.isActive ? 'User deactivated' : 'User activated');
      load();
    } catch (err) { toast.error(err.response?.data?.error || 'Update failed'); }
  };

  const doDelete = async () => {
    const u = del; setDel(null);
    try {
      if (u.kind === 'teacher') await api.delete(`/teachers/${u._id || u.id}`);
      else await api.delete(`/auth/staff/${u._id || u.id}`);
      toast.success('User removed'); load();
    } catch (err) { toast.error(err.response?.data?.error || 'Delete failed'); }
  };

  const userCell = (u) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      <div style={{ width: 34, height: 34, borderRadius: '50%', background: u.role === 'admin' ? 'linear-gradient(135deg,#7c3aed,#a855f7)' : u.role === 'cashier' ? 'linear-gradient(135deg,#dc2626,#f97316)' : 'linear-gradient(135deg,#6366f1,#8b5cf6)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontWeight: 800, fontSize: 13, flexShrink: 0 }}>{(u.name || '?').charAt(0).toUpperCase()}</div>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontWeight: 700, color: '#1e293b', fontSize: 13, whiteSpace: 'nowrap' }}>{u.name}{u.isSelf && <span style={{ marginLeft: 6, fontSize: 10, fontWeight: 700, color: '#6366f1' }}>(You)</span>}</div>
        <div style={{ fontSize: 11, color: '#94a3b8' }}>{u.role === 'teacher' ? (toArr(u.assignedSubjects).join(', ') || 'Teacher') : u.role === 'cashier' ? 'Fee Collection' : 'School Administrator'}</div>
      </div>
    </div>
  );
  const roleCell = (u) => u.role === 'admin' ? <span className="badge-purple">Administrator</span> : u.role === 'cashier' ? <span className="badge-red">Cashier</span> : <span className="badge-blue">Teacher</span>;
  const accessCell = (u) => {
    if (u.role === 'admin') return <span className="badge-green" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><ShieldCheck size={11} /> Full access</span>;
    if (u.role === 'cashier') return <span className="badge-red" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><DollarSign size={11} /> Fees only</span>;
    const p = parsePerms(u.permissions);
    const chips = [p.attendance && 'Attendance', p.marks && 'Marks', p.homework && 'Homework'].filter(Boolean);
    return (
      <div>
        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>{chips.length ? chips.map(c => <span key={c} className="badge-blue">{c}</span>) : <span style={{ fontSize: 11, color: '#94a3b8' }}>No module access</span>}</div>
        {toArr(u.assignedClasses).length > 0 && <div style={{ fontSize: 10, color: '#94a3b8', marginTop: 4 }}>Classes: {toArr(u.assignedClasses).join(', ')}</div>}
      </div>
    );
  };
  const statusCell = (u) => u.statusText === 'Inactive' ? <span className="badge-red">Inactive</span> : <span className="badge-green">Active</span>;
  const actionCell = (u) => u.isSelf ? <span style={{ fontSize: 11, color: '#cbd5e1' }}>—</span> : (
    <div style={{ display: 'flex', gap: 6 }}>
      <button onClick={() => toggleActive(u)} title={u.isActive ? 'Deactivate' : 'Activate'} className="btn-secondary" style={{ fontSize: 11, padding: '5px 9px', display: 'inline-flex', alignItems: 'center', gap: 4, color: u.isActive ? '#d97706' : '#16a34a' }}><Power size={12} />{u.isActive ? 'Deactivate' : 'Activate'}</button>
      {u.kind === 'teacher' && <Link to="/admin/teachers" className="btn-secondary" style={{ fontSize: 11, padding: '5px 9px' }}>Edit</Link>}
      <button onClick={() => setDel(u)} title="Remove" className="btn-secondary" style={{ fontSize: 11, padding: '5px 9px', color: '#dc2626' }}><Trash2 size={12} /></button>
    </div>
  );

  const columns = [
    { label: 'User', accessor: 'name', render: userCell },
    { label: 'Role', accessor: 'roleText', render: roleCell },
    { label: 'User ID', accessor: 'username', render: (u) => <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600, color: '#475569' }}><KeyRound size={12} style={{ color: '#6366f1' }} /> {u.username}</span> },
    { label: 'Access', key: 'access', sortable: false, render: accessCell },
    { label: 'Status', accessor: 'statusText', render: statusCell },
    { label: 'Last Login', accessor: 'lastLoginText', render: u => <span style={{ fontSize: 12, color: '#64748b' }}>{u.lastLoginText}</span> },
    { label: '', key: 'actions', sortable: false, render: actionCell },
  ];

  const SUMMARY = [
    { label: 'Total Users', value: counts.total, icon: Users, accent: '#6366f1', chip: 'rgba(99,102,241,0.12)' },
    { label: 'Teachers', value: counts.teacher, icon: GraduationCap, accent: '#0891b2', chip: 'rgba(8,145,178,0.12)' },
    { label: 'Cashiers', value: counts.cashier, icon: DollarSign, accent: '#dc2626', chip: 'rgba(220,38,38,0.12)' },
    { label: 'Active', value: counts.active, icon: CheckCircle2, accent: '#16a34a', chip: 'rgba(22,163,74,0.12)' },
  ];

  const sel = { ...input, width: 'auto', padding: '8px 10px', fontWeight: 600 };

  return (
    <div className="p-6 space-y-6 fade-in">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 800, color: '#0f172a', letterSpacing: '-0.02em', display: 'flex', alignItems: 'center', gap: 8 }}><UserCog size={22} style={{ color: '#6366f1' }} /> Users &amp; Access</h1>
          <p style={{ fontSize: 13, color: '#64748b', marginTop: 2 }}>Create and manage Administrators, Teachers and Cashiers for your school</p>
        </div>
        <button onClick={openAdd} className="btn-primary flex items-center gap-2"><Plus size={15} /> Add User</button>
      </div>

      <div className="grid grid-cols-4 gap-4">
        {SUMMARY.map(({ label, value, icon: Icon, accent, chip }) => (
          <div key={label} className="card cursor-default flex items-center gap-4">
            <div className="rounded-xl flex items-center justify-center shrink-0" style={{ width: 44, height: 44, background: chip }}><Icon size={20} style={{ color: accent }} /></div>
            <div><div style={{ fontSize: 24, fontWeight: 900, color: '#0f172a', lineHeight: 1.1 }}>{value}</div><div style={{ fontSize: 12, color: '#64748b', fontWeight: 700, marginTop: 2 }}>{label}</div></div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="card" style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ position: 'relative', flex: 1, minWidth: 200 }}>
          <Search size={15} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search users by name or user ID…" style={{ ...input, paddingLeft: 34 }} />
        </div>
        <select value={roleFilter} onChange={e => setRoleFilter(e.target.value)} style={sel}>
          <option value="">All Roles</option><option value="admin">Administrator</option><option value="teacher">Teacher</option><option value="cashier">Cashier</option>
        </select>
        <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} style={sel}>
          <option value="">All Status</option><option value="Active">Active</option><option value="Inactive">Inactive</option>
        </select>
      </div>

      <DataTable columns={columns} data={filtered} loading={loading} emptyMessage="No users found" />

      {/* Add User modal */}
      {modal && ReactDOM.createPortal(
        <div onClick={() => setModal(false)} style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(15,23,42,0.45)', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', paddingTop: '6vh', overflowY: 'auto' }}>
          <form onClick={e => e.stopPropagation()} onSubmit={submit} style={{ width: '100%', maxWidth: 520, background: '#fff', borderRadius: 16, boxShadow: '0 24px 60px rgba(15,23,42,0.35)', padding: 24 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 }}>
              <h2 style={{ fontSize: 18, fontWeight: 800, color: '#0f172a' }}>Add User</h2>
              <button type="button" onClick={() => setModal(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#94a3b8' }}><X size={18} /></button>
            </div>
            {/* Role selector */}
            <div style={{ marginBottom: 16 }}>
              <span style={label}>Role</span>
              <div style={{ display: 'flex', gap: 8 }}>
                {[['teacher', 'Teacher', GraduationCap], ['cashier', 'Cashier', DollarSign], ['admin', 'Administrator', ShieldCheck]].map(([val, txt, Icon]) => (
                  <button key={val} type="button" onClick={() => setForm(f => ({ ...f, role: val }))}
                    style={{ flex: 1, padding: '10px 6px', borderRadius: 10, border: `1.5px solid ${form.role === val ? '#6366f1' : '#e2e8f0'}`, background: form.role === val ? '#eef2ff' : '#fff', color: form.role === val ? '#4f46e5' : '#64748b', fontWeight: 700, fontSize: 12.5, cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                    <Icon size={16} /> {txt}
                  </button>
                ))}
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div style={{ gridColumn: '1 / -1' }}><span style={label}>Full Name *</span><input style={input} value={form.name} onChange={set('name')} placeholder="e.g. Rahul Sharma" /></div>
              <div><span style={label}>User ID / Username *</span><input style={input} value={form.username} onChange={set('username')} placeholder="e.g. cashier01" autoComplete="off" /></div>
              <div><span style={label}>{form.role === 'teacher' ? 'School ID' : 'Role'}</span><input style={{ ...input, background: '#f1f5f9', color: '#94a3b8' }} value={form.role === 'teacher' ? (me?.schoolId || '') : form.role} disabled /></div>
              <div><span style={label}>Password *</span><input style={input} type="password" value={form.password} onChange={set('password')} placeholder="Min. 6 characters" autoComplete="new-password" /></div>
              <div><span style={label}>Confirm Password *</span><input style={input} type="password" value={form.confirm} onChange={set('confirm')} placeholder="Re-enter password" /></div>
              {form.role === 'teacher' && <>
                <div><span style={label}>Assigned Classes</span><input style={input} value={form.assignedClasses} onChange={set('assignedClasses')} placeholder="e.g. 10-A, 9-B" /></div>
                <div><span style={label}>Assigned Subjects</span><input style={input} value={form.assignedSubjects} onChange={set('assignedSubjects')} placeholder="e.g. Mathematics, Science" /></div>
                <div style={{ gridColumn: '1 / -1' }}>
                  <span style={label}>Permissions</span>
                  <div style={{ display: 'flex', gap: 16 }}>
                    {[['permAttendance', 'Attendance'], ['permMarks', 'Marks'], ['permHomework', 'Homework']].map(([k, t]) => (
                      <label key={k} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: '#334155', cursor: 'pointer' }}>
                        <input type="checkbox" checked={form[k]} onChange={e => setForm(f => ({ ...f, [k]: e.target.checked }))} /> {t}
                      </label>
                    ))}
                  </div>
                </div>
              </>}
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 22 }}>
              <button type="button" onClick={() => setModal(false)} className="btn-secondary">Cancel</button>
              <button type="submit" disabled={busy} className="btn-primary">{busy ? 'Creating…' : 'Create User'}</button>
            </div>
          </form>
        </div>, document.body)}

      {del && <ConfirmModal open title="Remove user?" message={`Remove ${del.name}? Their historical data stays intact, but the login will be deleted.`} onConfirm={doDelete} onCancel={() => setDel(null)} />}
    </div>
  );
}
