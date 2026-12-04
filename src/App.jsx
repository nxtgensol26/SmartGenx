import React, { useState, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, NavLink } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import Sidebar from './components/Sidebar';
import UpgradePage from './components/UpgradePage';
import SplashScreen from './components/SplashScreen';
import NotificationBell from './components/NotificationBell';
import GlobalSearch from './components/GlobalSearch';
import Login from './pages/Login';
import Register from './pages/Register';
import Pricing from './pages/Pricing';
import PaymentSuccess from './pages/PaymentSuccess';
import { canAccess } from './utils/plan';
import { cacheSchoolProfile } from './utils/schoolProfile';
import { useIdleLogout } from './utils/idleLogout';
import api from './api';

// Super Admin
import SADashboard from './pages/superadmin/Dashboard';
import SASchools from './pages/superadmin/Schools';
import SAAnnouncements from './pages/superadmin/Announcements';
import SASecurity from './pages/superadmin/Security';

// Admin
import AdminDashboard from './pages/admin/Dashboard';
import AdminStudents from './pages/admin/Students';
import AdminTeachers from './pages/admin/Teachers';
import AdminUsers from './pages/admin/Users';
import AdminFees from './pages/admin/Fees';
import AdminFeeReminders from './pages/admin/FeeReminders';
import AdminAttendance from './pages/admin/Attendance';
import AdminReports from './pages/admin/Reports';
import AdminTemplateEditor from './pages/admin/TemplateEditor';
import AdminAnnouncements from './pages/admin/Announcements';
import AdminMessages from './pages/admin/Messages';
import AdminMessaging from './pages/admin/Messaging';
import AdminSettings from './pages/admin/Settings';
import AdminExpenses from './pages/admin/Expenses';
import AdminMarks from './pages/admin/Marks';
import AdminExams from './pages/admin/Exams';

// Parent
import ParentDashboard from './pages/parent/Dashboard';

// Teacher
import TeacherDashboard from './pages/teacher/Dashboard';
import TeacherAttendance from './pages/teacher/Attendance';
import TeacherMarks from './pages/teacher/Marks';
import TeacherHomework from './pages/teacher/Homework';
// Cashier
import CashierDashboard from './pages/cashier/Dashboard';

const getUser = () => {
  try { return JSON.parse(localStorage.getItem('sgx_user')); } catch { return null; }
};

const ProtectedRoute = ({ children, roles }) => {
  const user = getUser();
  if (!user || !localStorage.getItem('sgx_token')) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/" replace />;
  return children;
};

const PlanRoute = ({ children, feature, requiredPlan }) => {
  if (!canAccess(feature)) return <UpgradePage requiredPlan={requiredPlan} />;
  return children;
};

const TeacherPortalLayout = ({ children, user }) => {
  const logout = () => {
    Object.keys(localStorage).filter(k => k.startsWith('sgx_')).forEach(k => localStorage.removeItem(k));
    window.location.href = '/login';
  };
  const links = [
    { to: '/teacher/dashboard', label: 'Home', icon: '⌂' },
    { to: '/teacher/attendance', label: 'Attendance', icon: '✓' },
    { to: '/teacher/homework', label: 'Homework', icon: '▤' },
    { to: '/teacher/marks', label: 'Marks', icon: '✎' },
  ];
  return (
    <div className="teacher-portal-shell min-h-screen flex flex-col light-main">
      <header className="teacher-portal-header">
        <div className="teacher-portal-brand"><span className="teacher-portal-mark">SG</span><span><strong>SmartGenX</strong><small>Teacher Portal</small></span></div>
        <div className="teacher-portal-user"><span>{user?.name || 'Teacher'}</span><button type="button" onClick={logout}>Sign out</button></div>
      </header>
      <main className="teacher-portal-main flex-1">
        <NotificationBell />
        {children}
        <div className="sgx-footer">Powered by NxtGenSol</div>
      </main>
      <nav className="teacher-portal-nav" aria-label="Teacher navigation">
        {links.map(link => <NavLink key={link.to} to={link.to} className={({isActive}) => isActive ? 'teacher-portal-navlink active' : 'teacher-portal-navlink'}>
          <span className="teacher-portal-navicon" aria-hidden="true">{link.icon}</span><span>{link.label}</span>
        </NavLink>)}
      </nav>
    </div>
  );
};

const AppLayout = ({ children }) => {
  const user = getUser();
  if (user?.role === 'teacher') return <TeacherPortalLayout user={user}>{children}</TeacherPortalLayout>;
  return (
    <div className="flex h-screen overflow-hidden bg-bg">
      <Sidebar />
      {user?.role === 'admin' && <GlobalSearch />}
      {user?.role === 'admin' && <NotificationBell />}
      <main className="flex-1 overflow-y-auto light-main flex flex-col">
        <div className="flex-1">{children}</div>
        <div className="sgx-footer">Powered by NxtGenSol</div>
      </main>
    </div>
  );
};

export default function App() {
  const [user, setUser] = useState(getUser());

  useEffect(() => {
    const onStorage = () => setUser(getUser());
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // Section 21: session timeout after inactivity, independent of the JWT's
  // own 12h server-side expiry.
  useIdleLogout(!!user);

  // Re-fetch plan + school profile (name/logo/address/etc.) whenever the
  // logged-in user changes — on initial app load AND right after login.
  // (Login never remounts App; it updates `user` via a same-tab 'storage'
  // event, so this must depend on `user`, not run once with `[]`, or a
  // fresh login would never populate the cached school profile.)
  useEffect(() => {
    const u = getUser();
    if (!u || u.role !== 'admin') return;
    api.get('/settings/school').then(r => {
      cacheSchoolProfile(r.data);
      const plan = r.data?.plan;
      if (plan && plan !== u.plan) {
        const updated = { ...u, plan };
        localStorage.setItem('sgx_user', JSON.stringify(updated));
        setUser(updated);
      }
    }).catch(() => {});
  }, [user]);

  return (
    <BrowserRouter>
      <SplashScreen />
      <Toaster
        position="top-right"
        toastOptions={{
          style: { background: '#1A1A2E', color: '#e2e8f0', border: '1px solid #2a2a4a' },
          success: { iconTheme: { primary: '#00FFB2', secondary: '#0D0D0D' } },
          error:   { iconTheme: { primary: '#f87171', secondary: '#0D0D0D' } },
        }}
      />
      <Routes>
        <Route path="/login"            element={<Login />} />
        <Route path="/register"         element={<Register />} />
        <Route path="/pricing"          element={<Pricing />} />
        <Route path="/payment/success"  element={<PaymentSuccess />} />

        {/* Super Admin */}
        <Route path="/superadmin/dashboard" element={<ProtectedRoute roles={['superadmin']}><AppLayout><SADashboard /></AppLayout></ProtectedRoute>} />
        <Route path="/superadmin/schools"   element={<ProtectedRoute roles={['superadmin']}><AppLayout><SASchools /></AppLayout></ProtectedRoute>} />
        <Route path="/superadmin/announcements" element={<ProtectedRoute roles={['superadmin']}><AppLayout><SAAnnouncements /></AppLayout></ProtectedRoute>} />
        <Route path="/superadmin/security"  element={<ProtectedRoute roles={['superadmin']}><AppLayout><SASecurity /></AppLayout></ProtectedRoute>} />

        {/* Admin */}
        <Route path="/admin/dashboard"    element={<ProtectedRoute roles={['admin']}><AppLayout><AdminDashboard /></AppLayout></ProtectedRoute>} />
        <Route path="/admin/students"     element={<ProtectedRoute roles={['admin']}><AppLayout><AdminStudents /></AppLayout></ProtectedRoute>} />
        <Route path="/admin/teachers"     element={<ProtectedRoute roles={['admin']}><AppLayout><AdminTeachers /></AppLayout></ProtectedRoute>} />
        <Route path="/admin/users"        element={<ProtectedRoute roles={['admin']}><AppLayout><AdminUsers /></AppLayout></ProtectedRoute>} />
        <Route path="/admin/fees"         element={<ProtectedRoute roles={['admin']}><AppLayout><AdminFees /></AppLayout></ProtectedRoute>} />
        <Route path="/admin/fees/reminders" element={<ProtectedRoute roles={['admin']}><AppLayout><PlanRoute feature="fee-reminders" requiredPlan="premium"><AdminFeeReminders /></PlanRoute></AppLayout></ProtectedRoute>} />
        <Route path="/admin/attendance"   element={<ProtectedRoute roles={['admin']}><AppLayout><AdminAttendance /></AppLayout></ProtectedRoute>} />
        <Route path="/admin/marks"        element={<ProtectedRoute roles={['admin']}><AppLayout><AdminMarks /></AppLayout></ProtectedRoute>} />
        <Route path="/admin/exams"        element={<ProtectedRoute roles={['admin']}><AppLayout><AdminExams /></AppLayout></ProtectedRoute>} />
        <Route path="/admin/reports"      element={<ProtectedRoute roles={['admin']}><AppLayout><AdminReports /></AppLayout></ProtectedRoute>} />
        <Route path="/admin/reports/template-editor" element={<ProtectedRoute roles={['admin']}><AppLayout><PlanRoute feature="template-editor" requiredPlan="standard"><AdminTemplateEditor /></PlanRoute></AppLayout></ProtectedRoute>} />
        <Route path="/admin/expenses"      element={<ProtectedRoute roles={['admin']}><AppLayout><AdminExpenses /></AppLayout></ProtectedRoute>} />
        <Route path="/admin/announcements" element={<ProtectedRoute roles={['admin']}><AppLayout><AdminAnnouncements /></AppLayout></ProtectedRoute>} />
        <Route path="/admin/messages"     element={<ProtectedRoute roles={['admin']}><AppLayout><AdminMessages /></AppLayout></ProtectedRoute>} />
        <Route path="/admin/messaging"    element={<ProtectedRoute roles={['admin']}><AppLayout><AdminMessaging /></AppLayout></ProtectedRoute>} />
        <Route path="/admin/settings"     element={<ProtectedRoute roles={['admin']}><AppLayout><AdminSettings /></AppLayout></ProtectedRoute>} />

        {/* Teacher */}
        <Route path="/teacher/dashboard"  element={<ProtectedRoute roles={['teacher']}><AppLayout><TeacherDashboard /></AppLayout></ProtectedRoute>} />
        <Route path="/teacher/attendance" element={<ProtectedRoute roles={['teacher']}><AppLayout><TeacherAttendance /></AppLayout></ProtectedRoute>} />
        <Route path="/teacher/marks"      element={<ProtectedRoute roles={['teacher']}><AppLayout><TeacherMarks /></AppLayout></ProtectedRoute>} />
        <Route path="/teacher/homework"   element={<ProtectedRoute roles={['teacher']}><AppLayout><TeacherHomework /></AppLayout></ProtectedRoute>} />

        {/* Cashier — fee collection only (server enforces requireCashier) */}
        <Route path="/cashier/dashboard" element={<ProtectedRoute roles={['cashier']}><AppLayout><CashierDashboard /></AppLayout></ProtectedRoute>} />
        <Route path="/cashier/fees"      element={<ProtectedRoute roles={['cashier']}><AppLayout><CashierDashboard /></AppLayout></ProtectedRoute>} />

        {/* Parent */}
        <Route path="/parent/dashboard" element={<ProtectedRoute roles={['parent']}><AppLayout><ParentDashboard /></AppLayout></ProtectedRoute>} />

        {/* Default redirect */}
        <Route path="/" element={<RoleRedirect />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

function RoleRedirect() {
  const user = getUser();
  if (!user) return <Navigate to="/login" replace />;
  if (user.role === 'superadmin') return <Navigate to="/superadmin/dashboard" replace />;
  if (user.role === 'admin')      return <Navigate to="/admin/dashboard" replace />;
  if (user.role === 'teacher')    return <Navigate to="/teacher/dashboard" replace />;
  if (user.role === 'cashier')    return <Navigate to="/cashier/dashboard" replace />;
  if (user.role === 'parent')     return <Navigate to="/parent/dashboard" replace />;
  return <Navigate to="/login" replace />;
}
