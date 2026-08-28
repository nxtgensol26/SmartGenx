import React, { useEffect, useState } from 'react';
import { Lock, Unlock, ShieldAlert, History } from 'lucide-react';
import api from '../../api';
import toast from 'react-hot-toast';
import DataTable from '../../components/DataTable';
import ConfirmModal from '../../components/ConfirmModal';

const TABS = ['Locked Accounts', 'Login Activity'];

const fmtDate = (d) => d ? new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';

export default function SASecurity() {
  const [tab, setTab] = useState(0);
  const [locked, setLocked] = useState([]);
  const [activity, setActivity] = useState([]);
  const [loading, setLoading] = useState(true);
  const [unlockTarget, setUnlockTarget] = useState(null);

  const load = () => {
    setLoading(true);
    Promise.all([
      api.get('/superadmin/security/locked-accounts'),
      api.get('/superadmin/security/login-activity', { params: { limit: 200 } }),
    ]).then(([l, a]) => {
      setLocked(l.data || []);
      setActivity(a.data || []);
    }).catch(() => toast.error('Failed to load security data'))
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  const unlock = async () => {
    if (!unlockTarget) return;
    try {
      await api.post('/superadmin/security/unlock', { userType: unlockTarget.userType, id: unlockTarget.id });
      toast.success(`${unlockTarget.username} unlocked`);
      setUnlockTarget(null);
      load();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Unlock failed');
    }
  };

  const lockedColumns = [
    { label: 'Role',       accessor: 'userType', render: r => <span className="badge-red">{r.userType}</span> },
    { label: 'Username',   accessor: 'username' },
    { label: 'School ID',  accessor: 'schoolId', render: r => r.schoolId || '—' },
    { label: 'Failed Attempts', accessor: 'failedLoginAttempts' },
    { label: 'Locked Until',    accessor: 'lockedUntil',    render: r => fmtDate(r.lockedUntil) },
    { label: 'Last Failed Login', accessor: 'lastFailedLogin', render: r => fmtDate(r.lastFailedLogin) },
    { label: 'Last IP',    accessor: 'lastLoginIp', render: r => r.lastLoginIp || '—' },
    {
      label: 'Actions', key: 'a', sortable: false,
      render: r => (
        <button onClick={() => setUnlockTarget(r)}
          className="btn-secondary flex items-center gap-1.5 text-xs" style={{ padding: '5px 12px' }}>
          <Unlock size={13} /> Unlock
        </button>
      ),
    },
  ];

  const activityColumns = [
    { label: 'Time',      accessor: 'createdAt', render: r => fmtDate(r.createdAt) },
    { label: 'Role',      accessor: 'userType' },
    { label: 'Username',  accessor: 'username' },
    { label: 'School ID', accessor: 'schoolId', render: r => r.schoolId || '—' },
    { label: 'IP',        accessor: 'ip', render: r => r.ip || '—' },
    { label: 'Result',    accessor: 'success', render: r => r.success ? <span className="badge-green">Success</span> : <span className="badge-red">Failed</span> },
    { label: 'Reason',    accessor: 'reason' },
  ];

  return (
    <div className="p-6 space-y-5 fade-in">
      <div>
        <h1 style={{ fontSize: 22, fontWeight: 800, color: '#1e293b', letterSpacing: '-0.02em' }}>Login Security</h1>
        <p style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>Locked accounts and login activity across all schools</p>
      </div>

      <div className="flex gap-3 flex-wrap">
        <div className="flex items-center gap-2 p-3 rounded-xl" style={{ background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)' }}>
          <ShieldAlert size={16} style={{ color: '#f87171' }} />
          <span style={{ fontSize: 13, fontWeight: 700, color: '#dc2626' }}>{locked.length} locked account{locked.length !== 1 ? 's' : ''}</span>
        </div>
      </div>

      <div className="flex gap-2" style={{ borderBottom: '1px solid rgba(99,102,241,0.12)', paddingBottom: 12 }}>
        {TABS.map((t, i) => (
          <button key={t} onClick={() => setTab(i)} className={`tab-btn ${tab === i ? 'active' : ''}`}>
            {i === 0 ? <Lock size={13} style={{ marginRight: 6 }} /> : <History size={13} style={{ marginRight: 6 }} />}
            {t}
          </button>
        ))}
      </div>

      {tab === 0
        ? <DataTable columns={lockedColumns} data={locked} loading={loading} emptyMessage="No locked accounts" />
        : <DataTable columns={activityColumns} data={activity} loading={loading} emptyMessage="No login activity recorded yet" />}

      <ConfirmModal
        open={!!unlockTarget}
        title="Unlock Account"
        message={unlockTarget ? `Unlock ${unlockTarget.userType} account "${unlockTarget.username}"? This resets the failed-attempt counter immediately.` : ''}
        onConfirm={unlock}
        onCancel={() => setUnlockTarget(null)}
      />
    </div>
  );
}
