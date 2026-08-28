import React, { useEffect, useState } from 'react';
import { School, Users, CheckCircle, AlertTriangle } from 'lucide-react';
import api from '../../api';
import toast from 'react-hot-toast';

const StatCard = ({ icon: Icon, label, value, color }) => (
  <div className="card flex items-center gap-4">
    <div className={`p-3 rounded-xl ${color}`}>
      <Icon size={22} className="text-white" />
    </div>
    <div>
      <div className="text-2xl font-bold text-slate-200">{value ?? '—'}</div>
      <div className="text-xs text-slate-500">{label}</div>
    </div>
  </div>
);

export default function SADashboard() {
  const [stats, setStats] = useState(null);

  useEffect(() => {
    api.get('/superadmin/stats').then((r) => setStats(r.data)).catch(() => toast.error('Failed to load stats'));
  }, []);

  return (
    <div className="p-6 space-y-6 fade-in">
      <div>
        <h1 className="text-2xl font-bold text-slate-200">Super Admin Dashboard</h1>
        <p className="text-slate-500 text-sm mt-1">NxtGenSol — Platform Overview</p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard icon={School}       label="Total Schools"   value={stats?.totalSchools}  color="bg-brand/70" />
        <StatCard icon={CheckCircle}  label="Active Schools"  value={stats?.activeSchools} color="bg-green-600" />
        <StatCard icon={Users}        label="Total Students"  value={stats?.totalStudents} color="bg-blue-600" />
        <StatCard icon={AlertTriangle}label="Expiring Soon"   value={stats?.expiringSoon}  color="bg-yellow-600" />
      </div>

      <div className="text-center text-xs text-slate-600 pt-4">
        Powered by NxtGenSol — SmartGenX v1.0
      </div>
    </div>
  );
}
