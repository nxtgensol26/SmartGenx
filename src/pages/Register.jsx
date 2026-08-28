import React, { useState, useRef } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import {
  School, ArrowLeft, Upload, Eye, EyeOff,
  CheckCircle2, Users, Zap, Shield, ChevronRight,
} from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';

const FEATURES = [
  { icon: Users,  label: 'Multi-Role System',     sub: 'Admin, Teachers & Staff portals' },
  { icon: Zap,    label: 'WhatsApp Automation',   sub: 'Fee alerts & announcements to parents' },
  { icon: Shield, label: 'Works Offline',           sub: 'Full features with no internet — data stays on your device' },
];

export default function Register() {
  const navigate = useNavigate();
  const fileRef = useRef();

  const [form, setForm] = useState({
    schoolName: '', schoolId: '', principalName: '', email: '', phone: '',
    address: '', board: '', city: '', country: 'Pakistan',
    adminName: '', adminUsername: '', adminPassword: '', adminConfirm: '',
  });
  const [logo, setLogo] = useState(null);
  const [logoPreview, setLogoPreview] = useState(null);
  const [showPwd, setShowPwd] = useState(false);
  const [loading, setLoading] = useState(false);

  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }));

  const handleNameChange = (e) => {
    const name = e.target.value;
    const id = name.toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_]/g, '');
    setForm(f => ({ ...f, schoolName: name, schoolId: id }));
  };

  const handleLogo = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) return toast.error('Please select an image file');
    if (file.size > 2 * 1024 * 1024) return toast.error('Logo must be under 2MB');
    setLogo(file);
    setLogoPreview(URL.createObjectURL(file));
  };

  const submit = async (e) => {
    e.preventDefault();
    const { schoolName, schoolId, adminName, adminUsername, adminPassword, adminConfirm } = form;
    if (!schoolName || !schoolId || !adminName || !adminUsername || !adminPassword)
      return toast.error('Please fill all required fields');
    if (adminPassword !== adminConfirm) return toast.error('Passwords do not match');
    if (adminPassword.length < 8) return toast.error('Password must be at least 8 characters');
    setLoading(true);
    try {
      const data = new FormData();
      Object.entries(form).forEach(([k, v]) => data.append(k, v));
      if (logo) data.append('logo', logo);
      await api.post('/auth/register', data, { headers: { 'Content-Type': 'multipart/form-data' } });
      // No activation step — the school is active immediately. Go to login.
      toast.success('School registered! You can now sign in.');
      navigate('/login');
    } catch (err) {
      // Show the exact field error (e.g. "Password must be 8–128 characters")
      // instead of the generic "Validation failed".
      const d = err.response?.data;
      const msg = d?.details?.[0]?.message || d?.error || 'Registration failed';
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  const pwdMatch = form.adminConfirm && form.adminPassword === form.adminConfirm;

  return (
    <div className="min-h-screen flex" style={{ background: '#0D0D0D' }}>

      {/* ══ LEFT — Branding Panel ══ */}
      <div
        className="hidden lg:flex lg:w-[420px] xl:w-[480px] shrink-0 flex-col justify-between p-10 relative overflow-hidden"
        style={{
          background: 'linear-gradient(160deg, #0a1628 0%, #0d1220 40%, #0D0D0D 100%)',
          borderRight: '1px solid rgba(0,255,178,0.08)',
        }}
      >
        {/* Glow blob */}
        <div style={{
          position: 'absolute', top: -80, left: -80, width: 320, height: 320,
          background: 'radial-gradient(circle, rgba(0,255,178,0.06) 0%, transparent 70%)',
          pointerEvents: 'none',
        }} />

        <div className="relative z-10">
          {/* Brand mark */}
          <div className="flex items-center gap-2.5 mb-14">
            <div className="w-9 h-9 rounded-xl flex items-center justify-center"
              style={{ background: 'rgba(0,255,178,0.12)', border: '1px solid rgba(0,255,178,0.25)' }}>
              <School size={18} className="text-brand" />
            </div>
            <span className="text-brand font-black text-lg tracking-tight">SmartGenX</span>
          </div>

          {/* Headline */}
          <div className="mb-10">
            <h1 className="text-[2rem] font-black leading-[1.15] text-white mb-3">
              Everything your school needs,<br />
              <span className="text-brand">in one place.</span>
            </h1>
            <p className="text-slate-400 text-sm leading-relaxed">
              Join schools using SmartGenX to streamline management, automate communications, and make data-driven decisions.
            </p>
          </div>

          {/* Features */}
          <div className="space-y-4">
            {FEATURES.map(({ icon: Icon, label, sub }) => (
              <div key={label} className="flex items-center gap-3.5 group">
                <div className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0"
                  style={{ background: 'rgba(0,255,178,0.08)', border: '1px solid rgba(0,255,178,0.15)' }}>
                  <Icon size={16} className="text-brand" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-slate-200">{label}</p>
                  <p className="text-xs text-slate-500 mt-0.5">{sub}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Footer */}
        <p className="text-xs text-slate-700 relative z-10">© 2025 NxtGenSol · SmartGenX</p>
      </div>

      {/* ══ RIGHT — Form Panel ══ */}
      <div className="flex-1 overflow-y-auto">
        <div className="min-h-full flex flex-col justify-center px-6 py-10 max-w-2xl mx-auto">

          {/* Mobile logo */}
          <div className="lg:hidden flex items-center gap-2 mb-8">
            <div className="w-8 h-8 rounded-lg flex items-center justify-center"
              style={{ background: 'rgba(0,255,178,0.12)', border: '1px solid rgba(0,255,178,0.25)' }}>
              <School size={16} className="text-brand" />
            </div>
            <span className="text-brand font-black text-base">SmartGenX</span>
          </div>

          {/* Page title */}
          <div className="mb-7">
            <h2 className="text-2xl font-bold text-white">Create your school account</h2>
            <p className="text-slate-400 text-sm mt-1">Fill in your school details, then sign in with your admin account.</p>
          </div>

          <form onSubmit={submit} className="space-y-4">

            {/* ── Logo Upload ── */}
            <div
              className="rounded-2xl p-5 flex items-center gap-5"
              style={{ background: '#161624', border: '1px solid #252540' }}
            >
              <div onClick={() => fileRef.current.click()} className="relative cursor-pointer shrink-0 group">
                <div
                  className="w-20 h-20 rounded-2xl flex items-center justify-center overflow-hidden transition-all"
                  style={{
                    background: logoPreview ? 'transparent' : '#1e1e38',
                    border: `2px dashed ${logoPreview ? 'transparent' : 'rgba(0,255,178,0.3)'}`,
                  }}
                >
                  {logoPreview
                    ? <img src={logoPreview} alt="logo" className="w-full h-full object-cover rounded-2xl" />
                    : <div className="flex flex-col items-center gap-1 text-slate-500 group-hover:text-brand transition-colors">
                        <Upload size={20} /><span className="text-[10px] font-medium">UPLOAD</span>
                      </div>
                  }
                </div>
                {logoPreview && (
                  <div className="absolute inset-0 rounded-2xl bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-all">
                    <Upload size={16} className="text-white" />
                  </div>
                )}
              </div>
              <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleLogo} />
              <div>
                <p className="text-sm font-semibold text-slate-200 mb-0.5">School Logo</p>
                <p className="text-xs text-slate-500 mb-3">PNG or JPG, max 2MB. Displayed across the app.</p>
                <button type="button" onClick={() => fileRef.current.click()}
                  className="text-xs font-medium text-brand hover:underline flex items-center gap-1">
                  {logoPreview ? 'Change logo' : 'Choose file'} <ChevronRight size={12} />
                </button>
              </div>
            </div>

            {/* ── School Information ── */}
            <div className="rounded-2xl p-5 space-y-4" style={{ background: '#161624', border: '1px solid #252540' }}>
              <div className="flex items-center gap-2 pb-3" style={{ borderBottom: '1px solid #252540' }}>
                <School size={14} className="text-brand" />
                <span className="text-sm font-semibold text-slate-200">School Information</span>
              </div>

              <div>
                <label className="label">School Name *</label>
                <input className="input" value={form.schoolName} onChange={handleNameChange}
                  placeholder="e.g. Greenwood High School" />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label">School ID *</label>
                  <input className="input font-mono text-xs" value={form.schoolId}
                    onChange={set('schoolId')} placeholder="auto-generated" />
                  <p className="text-[11px] text-slate-600 mt-1">No spaces. Used at login.</p>
                </div>
                <div>
                  <label className="label">Board / Affiliation</label>
                  <input className="input" value={form.board} onChange={set('board')} placeholder="CBSE / ICSE / State" />
                </div>
                <div>
                  <label className="label">Principal Name</label>
                  <input className="input" value={form.principalName} onChange={set('principalName')} placeholder="Full name" />
                </div>
                <div>
                  <label className="label">Phone Number</label>
                  <input className="input" value={form.phone} onChange={set('phone')} placeholder="+92 300 0000000" />
                </div>
                <div>
                  <label className="label">Email Address</label>
                  <input className="input" type="email" value={form.email} onChange={set('email')} placeholder="school@email.com" />
                </div>
                <div>
                  <label className="label">City</label>
                  <input className="input" value={form.city} onChange={set('city')} placeholder="e.g. Karachi" />
                </div>
                <div>
                  <label className="label">Country</label>
                  <input className="input" value={form.country} onChange={set('country')} />
                </div>
                <div className="col-span-2">
                  <label className="label">Full Address</label>
                  <input className="input" value={form.address} onChange={set('address')} placeholder="Street, area, city" />
                </div>
              </div>
            </div>

            {/* ── Admin Account ── */}
            <div className="rounded-2xl p-5 space-y-4" style={{ background: '#161624', border: '1px solid #252540' }}>
              <div className="flex items-center gap-2 pb-3" style={{ borderBottom: '1px solid #252540' }}>
                <CheckCircle2 size={14} className="text-brand" />
                <span className="text-sm font-semibold text-slate-200">Admin Account</span>
              </div>
              <p className="text-xs text-slate-500 -mt-1">This account has full control over your school data.</p>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label">Full Name *</label>
                  <input className="input" value={form.adminName} onChange={set('adminName')} placeholder="Admin full name" />
                </div>
                <div>
                  <label className="label">Username *</label>
                  <input className="input" value={form.adminUsername} onChange={set('adminUsername')}
                    placeholder="Login username" autoComplete="off" />
                </div>
                <div>
                  <label className="label">Password *</label>
                  <div className="relative">
                    <input className="input pr-9" type={showPwd ? 'text' : 'password'}
                      value={form.adminPassword} onChange={set('adminPassword')}
                      placeholder="Min. 6 characters" autoComplete="new-password" />
                    <button type="button" onClick={() => setShowPwd(v => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300">
                      {showPwd ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="label">Confirm Password *</label>
                  <div className="relative">
                    <input
                      className="input pr-9"
                      style={form.adminConfirm ? { borderColor: pwdMatch ? 'rgba(74,222,128,0.5)' : 'rgba(248,113,113,0.4)' } : {}}
                      type={showPwd ? 'text' : 'password'} value={form.adminConfirm}
                      onChange={set('adminConfirm')} placeholder="Re-enter password"
                    />
                    {form.adminConfirm && (
                      <span className={`absolute right-3 top-1/2 -translate-y-1/2 text-sm font-bold ${pwdMatch ? 'text-green-400' : 'text-red-400'}`}>
                        {pwdMatch ? '✓' : '✗'}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Submit */}
            <button type="submit" disabled={loading}
              className="w-full flex items-center justify-center gap-2 py-3 rounded-xl font-semibold text-sm transition-all"
              style={{
                background: loading ? 'rgba(0,255,178,0.5)' : '#00FFB2',
                color: '#0D0D0D',
                cursor: loading ? 'not-allowed' : 'pointer',
              }}
            >
              {loading ? (
                <><svg className="animate-spin w-4 h-4" viewBox="0 0 24 24" fill="none">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"/>
                </svg> Registering School...</>
              ) : (
                <><School size={16} /> Register School</>
              )}
            </button>

            <div className="text-center pt-1">
              <Link to="/login" className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-300 transition-colors">
                <ArrowLeft size={13} /> Already have an account? Sign in
              </Link>
            </div>

          </form>

          <p className="text-center text-xs text-slate-700 mt-8">
            Powered by NxtGenSol
          </p>
        </div>
      </div>

    </div>
  );
}
