import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Eye, EyeOff, LogIn, PlusCircle } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';
import { isNativePlatform, getAdminBase, setAdminBaseFromInput, ensureAdminConnection, hasProductionBackend, PROD_API_URL, diagnoseConnection } from '../mobile/connect';
import BrandLogo from '../components/BrandLogo';

const inputStyle = {
  width: '100%', padding: '10px 14px', borderRadius: 12, fontSize: 13, fontWeight: 500,
  background: '#ffffff', border: '1.5px solid #e2e8f0', color: '#1e293b',
  outline: 'none', transition: 'all 0.2s', boxSizing: 'border-box',
};

export default function Login() {
  const navigate = useNavigate();
  const [form, setForm] = useState({ username: '', password: '', schoolId: '' });
  const [showPwd, setShowPwd] = useState(false);
  const [loading, setLoading] = useState(false);
  const [showServer, setShowServer] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [serverIp, setServerIp] = useState('');
  const [scanning, setScanning] = useState(false);
  const [connStatus, setConnStatus] = useState('checking'); // checking | connected | server-down | no-internet
  const [, setTick] = useState(0); // bump to refresh the "School server" display

  // Production (cloud) build: actively diagnose connectivity so we never show a
  // false "No Internet" when the phone is online but the API is down (§8).
  const runDiagnose = () => {
    setConnStatus('checking');
    diagnoseConnection().then(setConnStatus).catch(() => setConnStatus('no-internet'));
  };
  useEffect(() => {
    if (isNativePlatform() && hasProductionBackend() && !getAdminBase()) runDiagnose();
  }, []);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  // Mobile: only auto-scan the LAN on DEV / on-prem builds that have no cloud
  // backend baked in. In production the app talks to the fixed cloud API over
  // the Internet, so there is nothing to discover.
  useEffect(() => {
    if (isNativePlatform() && !hasProductionBackend() && !getAdminBase()) {
      setScanning(true);
      ensureAdminConnection().then(() => { setScanning(false); setTick((t) => t + 1); });
    }
  }, []);

  // Mobile — AUTO: re-scan the WiFi for the school's Admin desktop (mDNS + LAN scan).
  const scanWifi = async () => {
    setScanning(true);
    const ok = await ensureAdminConnection({ force: true });
    setScanning(false);
    setTick((t) => t + 1);
    if (ok && getAdminBase()) toast.success(`Found server: ${getAdminBase().replace('http://', '')}`);
    else toast.error('No school server found on this WiFi — try "Enter manually".');
  };

  // Mobile — MANUAL: point the app at the Admin desktop by LAN IP, or at a
  // hosted backend by full URL (for connecting over mobile internet).
  const connectManual = () => {
    const base = setAdminBaseFromInput(serverIp);
    if (!base) return toast.error('Enter a server IP (e.g. 192.168.1.5) or a URL (e.g. https://yourschool.com)');
    setTick((t) => t + 1);
    toast.success(`Connected to ${base.replace(/^https?:\/\//, '')}`);
    setShowServer(false);
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!form.username || !form.password) return toast.error('Please fill all fields');
    setLoading(true);
    try {
      const { data } = await api.post('/auth/login', form);
      // The mobile (Capacitor) app supports staff roles — teacher, admin and
      // cashier. Superadmin (platform owner) and parent use their own surfaces.
      if (isNativePlatform() && !['teacher', 'admin', 'cashier'].includes(data.user.role)) {
        toast.error('This account cannot sign in on the mobile app.');
        setLoading(false);
        return;
      }
      // Drop any cached data from a previous account on this device before storing the new session
      Object.keys(localStorage).filter(k => k.startsWith('sgx_')).forEach(k => localStorage.removeItem(k));
      // Ensure list fields are real arrays (SQLite can hand them back as JSON
      // strings); otherwise teacher pages call `.map` on a string and crash.
      const toArr = (v) => Array.isArray(v) ? v
        : (typeof v === 'string' && v.trim())
          ? (() => { try { const p = JSON.parse(v); return Array.isArray(p) ? p : v.split(',').map(s => s.trim()).filter(Boolean); }
                     catch { return v.split(',').map(s => s.trim()).filter(Boolean); } })()
          : [];
      const safeUser = { ...data.user, assignedClasses: toArr(data.user.assignedClasses), assignedSubjects: toArr(data.user.assignedSubjects) };
      localStorage.setItem('sgx_token', data.token);
      localStorage.setItem('sgx_user', JSON.stringify(safeUser));
      window.dispatchEvent(new Event('storage'));
      toast.success(`Welcome, ${data.user.name}!`);
      const role = data.user.role;
      if (role === 'superadmin') navigate('/superadmin/dashboard');
      else if (role === 'admin') navigate('/admin/dashboard');
      else if (role === 'cashier') navigate('/cashier/dashboard');
      else if (role === 'parent') navigate('/parent/dashboard');
      else navigate('/teacher/dashboard');
    } catch (err) {
      // No `response` means the request never reached the server — a network /
      // Internet problem, not bad credentials. Show a clear, non-technical message.
      if (!err.response) {
        toast.error('Unable to connect. Please check your Internet connection and try again.');
      } else {
        toast.error(err.response?.data?.error || 'Login failed');
      }
    } finally { setLoading(false); }
  };

  const focusBorder = (e) => { e.target.style.borderColor = '#818cf8'; e.target.style.boxShadow = '0 0 0 3px rgba(99,102,241,0.12)'; };
  const blurBorder  = (e) => { e.target.style.borderColor = '#e2e8f0'; e.target.style.boxShadow = 'none'; };

  return (
    <div style={{
      minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16,
      background: '#f5f7fc',
      backgroundImage: 'radial-gradient(ellipse 70% 55% at 15% 0%,rgba(99,102,241,0.10) 0%,transparent 60%),radial-gradient(ellipse 60% 50% at 85% 100%,rgba(139,92,246,0.08) 0%,transparent 60%)',
    }}>
      <div style={{ width: '100%', maxWidth: 380 }} className="fade-in">
        {/* Brand — official SmartGenX logo (centralized in BrandLogo) */}
        <div style={{ textAlign: 'center', marginBottom: 26 }}>
          <BrandLogo variant="full" width={252} style={{ margin: '0 auto 4px' }} />
          <div style={{ fontSize: 12, color: '#64748b', marginTop: 2, fontWeight: 500 }}>Smart School Management System</div>
        </div>

        {/* Form card — flat, solid white */}
        <div style={{
          background: '#ffffff',
          border: '1px solid #e8edf5', borderRadius: 20, padding: 28,
          boxShadow: '0 10px 40px rgba(99,102,241,0.10), 0 2px 8px rgba(16,24,40,0.04)',
        }}>
          <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            {/* School ID */}
            <div>
              <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#475569', letterSpacing: '0.06em', textTransform: 'uppercase', marginBottom: 6 }}>
                School ID
              </label>
              <input
                style={inputStyle} type="text" placeholder="e.g. greenwood_high"
                value={form.schoolId} onChange={set('schoolId')} autoComplete="off"
                onFocus={focusBorder} onBlur={blurBorder}
              />
              <p style={{ fontSize: 11, color: '#94a3b8', marginTop: 4 }}>Optional — you can leave this blank and sign in with just your username</p>
            </div>

            {/* Username */}
            <div>
              <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#475569', letterSpacing: '0.06em', textTransform: 'uppercase', marginBottom: 6 }}>
                Username
              </label>
              <input
                style={inputStyle} type="text" placeholder="Enter your username"
                value={form.username} onChange={set('username')} autoComplete="username"
                onFocus={focusBorder} onBlur={blurBorder}
              />
            </div>

            {/* Password */}
            <div>
              <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#475569', letterSpacing: '0.06em', textTransform: 'uppercase', marginBottom: 6 }}>
                Password
              </label>
              <div style={{ position: 'relative' }}>
                <input
                  style={{ ...inputStyle, paddingRight: 42 }}
                  type={showPwd ? 'text' : 'password'}
                  placeholder="Enter your password"
                  value={form.password} onChange={set('password')} autoComplete="current-password"
                  onFocus={focusBorder} onBlur={blurBorder}
                />
                <button type="button" onClick={() => setShowPwd(v => !v)}
                  style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: '#94a3b8', display: 'flex' }}>
                  {showPwd ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            <button type="submit" disabled={loading}
              style={{
                width: '100%', padding: '12px', borderRadius: 12, fontWeight: 700, fontSize: 14, cursor: 'pointer', border: 'none',
                background: 'linear-gradient(135deg,#6366f1,#8b5cf6)', color: '#fff',
                boxShadow: '0 4px 16px rgba(99,102,241,0.35)', transition: 'all 0.2s',
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 4,
                opacity: loading ? 0.7 : 1,
              }}>
              {loading
                ? <><svg style={{ animation: 'spin 1s linear infinite', width: 16, height: 16 }} viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" opacity="0.25" /><path d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" fill="currentColor" opacity="0.75" /></svg> Signing in...</>
                : <><LogIn size={16} /> Sign In</>
              }
            </button>
          </form>
        </div>

        {/* ── Mobile: connection status ──────────────────────────────────────
            Production (cloud API baked in): show a simple "Connected to
            SmartGenX" and tuck the local-server override behind "Advanced".
            Dev/on-prem (no cloud API): keep the LAN scan + manual entry. */}
        {isNativePlatform() && hasProductionBackend() && !getAdminBase() && (
          <div style={{ marginTop: 10, background: '#ffffff', border: '1px solid #e8edf5', borderRadius: 12, padding: '10px 14px' }}>
            {(() => {
              const S = {
                checking:     { c: '#6366f1', t: 'Checking connection…' },
                connected:    { c: '#16a34a', t: 'Connected to SmartGenX' },
                'server-down':{ c: '#d97706', t: 'Internet connected, but SmartGenX server is unavailable.' },
                'no-internet':{ c: '#dc2626', t: 'No Internet connection.' },
              }[connStatus] || { c: '#6366f1', t: 'Checking connection…' };
              return (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <div style={{ fontSize: 12, color: S.c, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6, flex: 1, minWidth: 0 }}>
                    <span style={{ width: 8, height: 8, borderRadius: 99, background: S.c, display: 'inline-block', flexShrink: 0 }} />
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{S.t}</span>
                  </div>
                  <div style={{ display: 'flex', gap: 10, flexShrink: 0 }}>
                    {connStatus !== 'connected' && connStatus !== 'checking' && (
                      <button type="button" onClick={runDiagnose}
                        style={{ fontSize: 10.5, fontWeight: 700, color: '#6366f1', background: 'none', border: 'none', cursor: 'pointer' }}>
                        Retry
                      </button>
                    )}
                    <button type="button" onClick={() => setShowAdvanced(v => !v)}
                      style={{ fontSize: 10.5, fontWeight: 600, color: '#94a3b8', background: 'none', border: 'none', cursor: 'pointer' }}>
                      {showAdvanced ? 'Hide' : 'Advanced'}
                    </button>
                  </div>
                </div>
              );
            })()}
            {showAdvanced && (
              <div style={{ marginTop: 8 }}>
                <p style={{ fontSize: 10.5, color: '#94a3b8', marginBottom: 6 }}>Connect to a local/on-prem server instead (optional):</p>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input value={serverIp} onChange={e => setServerIp(e.target.value)} placeholder="LAN IP (192.168.x.x) or https://your-server"
                    style={{ ...inputStyle, padding: '8px 12px', fontSize: 13 }} />
                  <button type="button" onClick={connectManual}
                    style={{ padding: '8px 16px', borderRadius: 10, border: 'none', background: '#6366f1', color: '#fff', fontWeight: 700, fontSize: 12.5, cursor: 'pointer', whiteSpace: 'nowrap' }}>
                    Connect
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
        {isNativePlatform() && (!hasProductionBackend() || getAdminBase()) && (
          <div style={{ marginTop: 10, background: '#ffffff', border: '1px solid #e8edf5', borderRadius: 12, padding: '10px 14px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <div style={{ fontSize: 11.5, color: '#475569' }}>
                <span style={{ fontWeight: 600, color: '#334155' }}>Server: </span>
                {getAdminBase()
                  ? <span style={{ color: '#16a34a', fontWeight: 600 }}>{getAdminBase().replace(/^https?:\/\//, '')}</span>
                  : scanning
                    ? <span style={{ color: '#6366f1' }}>searching the WiFi…</span>
                    : <span style={{ color: '#94a3b8' }}>not found — tap Scan or Enter manually</span>}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexShrink: 0 }}>
                <button type="button" onClick={scanWifi} disabled={scanning}
                  style={{ fontSize: 11, fontWeight: 600, color: scanning ? '#94a3b8' : '#16a34a', background: 'none', border: 'none', cursor: scanning ? 'default' : 'pointer' }}>
                  {scanning ? 'Scanning…' : 'Scan WiFi'}
                </button>
                <button type="button" onClick={() => setShowServer(v => !v)}
                  style={{ fontSize: 11, fontWeight: 600, color: '#6366f1', background: 'none', border: 'none', cursor: 'pointer' }}>
                  {showServer ? 'Cancel' : 'Enter manually'}
                </button>
              </div>
            </div>
            {showServer && (
              <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                <input value={serverIp} onChange={e => setServerIp(e.target.value)} placeholder="LAN IP (192.168.x.x) or https://yourschool.com"
                  style={{ ...inputStyle, padding: '8px 12px', fontSize: 13 }} />
                <button type="button" onClick={connectManual}
                  style={{ padding: '8px 16px', borderRadius: 10, border: 'none', background: '#6366f1', color: '#fff', fontWeight: 700, fontSize: 12.5, cursor: 'pointer', whiteSpace: 'nowrap' }}>
                  Connect
                </button>
              </div>
            )}
          </div>
        )}

        {/* Register — desktop/web only. The Android build is the TEACHER app:
            accounts are created by the Admin, so no self-registration here. */}
        {!isNativePlatform() && (
          <div style={{ marginTop: 10 }}>
            <Link to="/register" style={{
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
              padding: '11px', borderRadius: 12, fontSize: 13, fontWeight: 600, textDecoration: 'none',
              background: '#ffffff', border: '1px solid #e8edf5', color: '#6366f1',
              transition: 'all 0.2s',
            }}>
              <PlusCircle size={15} /> Register Your School
            </Link>
          </div>
        )}

        <div style={{ textAlign: 'center', marginTop: 16, fontSize: 11, color: '#94a3b8', fontWeight: 500 }}>
          Powered by NxtGenSol
        </div>
      </div>
    </div>
  );
}
