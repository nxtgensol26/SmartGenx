import React, { useState } from 'react';
import { NavLink } from 'react-router-dom';
import BrandLogo from './BrandLogo';
import {
  LayoutDashboard, Users, GraduationCap, DollarSign, Bell,
  BookOpen, ClipboardList, FileText, Settings, LogOut,
  ChevronLeft, ChevronRight, School, Megaphone, PenTool, MessageSquare, Lock, TrendingDown, CalendarRange, UserCog, ShieldAlert, Send,
} from 'lucide-react';
import { canAccess, getPlan, PLAN_LABELS } from '../utils/plan';

const getUser = () => { try { return JSON.parse(localStorage.getItem('sgx_user')); } catch { return null; } };

const MENUS = {
  superadmin: [
    { label: 'Dashboard',     icon: LayoutDashboard, path: '/superadmin/dashboard' },
    { label: 'Schools',       icon: School,          path: '/superadmin/schools' },
    { label: 'Announcements', icon: Megaphone,       path: '/superadmin/announcements' },
    { label: 'Login Security',icon: ShieldAlert,     path: '/superadmin/security' },
  ],
  admin: [
    { label: 'Dashboard',      icon: LayoutDashboard, path: '/admin/dashboard' },
    { label: 'Students',       icon: Users,           path: '/admin/students' },
    { label: 'Teachers',       icon: GraduationCap,   path: '/admin/teachers' },
    { label: 'Users',          icon: UserCog,         path: '/admin/users' },
    { label: 'Fees',           icon: DollarSign,      path: '/admin/fees' },
    { label: 'Fee Reminders',  icon: Bell,            path: '/admin/fees/reminders',           feature: 'fee-reminders',   requiredPlan: 'premium' },
    { label: 'Expenses',       icon: TrendingDown,    path: '/admin/expenses' },
    { label: 'Attendance',     icon: ClipboardList,   path: '/admin/attendance' },
    { label: 'Marks',          icon: BookOpen,        path: '/admin/marks' },
    { label: 'Exams',          icon: CalendarRange,   path: '/admin/exams' },
    { label: 'Reports',        icon: FileText,        path: '/admin/reports' },
    { label: 'Template Editor',icon: PenTool,         path: '/admin/reports/template-editor',  feature: 'template-editor', requiredPlan: 'standard' },
    { label: 'Announcements',  icon: Megaphone,       path: '/admin/announcements' },
    { label: 'Messages',       icon: MessageSquare,   path: '/admin/messages' },
    { label: 'Messaging',      icon: Send,            path: '/admin/messaging' },
    { label: 'Settings',       icon: Settings,        path: '/admin/settings' },
  ],
  teacher: [
    { label: 'Dashboard',  icon: LayoutDashboard, path: '/teacher/dashboard' },
    { label: 'Attendance', icon: ClipboardList,   path: '/teacher/attendance' },
    { label: 'Marks',      icon: BookOpen,        path: '/teacher/marks' },
    { label: 'Homework',   icon: PenTool,         path: '/teacher/homework' },
  ],
  cashier: [
    { label: 'Fee Collection', icon: DollarSign, path: '/cashier/dashboard' },
  ],
  parent: [
    { label: 'Dashboard',  icon: LayoutDashboard, path: '/parent/dashboard' },
  ],
};

const ROLE_COLORS = {
  superadmin: { bg: '#fef3c7', text: '#b45309', border: '#fde68a' },
  admin:      { bg: '#eff4ff', text: '#2563eb', border: '#dbeafe' },
  teacher:    { bg: '#ecfeff', text: '#0891b2', border: '#cffafe' },
  cashier:    { bg: '#fef2f2', text: '#dc2626', border: '#fecaca' },
  parent:     { bg: '#f0fdf4', text: '#16a34a', border: '#dcfce7' },
};

export default function Sidebar() {
  const [collapsed, setCollapsed] = useState(false);
  const user = getUser();
  const menu = MENUS[user?.role] || [];
  const rc = ROLE_COLORS[user?.role] || ROLE_COLORS.admin;

  const logout = () => {
    // Clear ALL app cache so no data bleeds between accounts on this device,
    // then hard-navigate so every bit of in-memory state resets for the next login.
    Object.keys(localStorage).filter(k => k.startsWith('sgx_')).forEach(k => localStorage.removeItem(k));
    window.location.href = '/login';
  };

  return (
    <aside
      className="flex flex-col h-screen transition-all duration-300 shrink-0"
      style={{
        width: collapsed ? 64 : 220,
        minWidth: collapsed ? 64 : 220,
        background: '#ffffff',
        borderRight: '1px solid #eef0f4',
      }}
    >
      {/* Logo */}
      <div
        className="flex items-center gap-3 px-4 py-5"
        style={{ borderBottom: '1px solid #eef0f4' }}
      >
        <BrandLogo variant="icon" size={34} style={{ flexShrink: 0 }} />
        {!collapsed && (
          <div>
            <div style={{ color: '#1e293b', fontWeight: 800, fontSize: 15, letterSpacing: '-0.02em', fontFamily: 'Plus Jakarta Sans' }}>SmartGenX</div>
            <div style={{ color: '#2563eb', fontSize: 10, fontWeight: 600, letterSpacing: '0.05em' }}>NxtGenSol</div>
          </div>
        )}
      </div>

      {/* User badge */}
      {!collapsed && user && (
        <div className="mx-3 mt-3 mb-1 p-3 rounded-xl" style={{ background: '#f8fafc', border: '1px solid #eef0f4' }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: '#1e293b', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{user.name}</div>
          <div className="flex items-center gap-2 mt-1">
            <span style={{ ...rc, display:'inline-flex', alignItems:'center', padding:'2px 8px', borderRadius:99, fontSize:10, fontWeight:700, letterSpacing:'0.04em' }}>{user.role.toUpperCase()}</span>
            {user.schoolId && <span style={{ fontSize:10, color:'#64748b', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{user.schoolId}</span>}
          </div>
        </div>
      )}

      {/* Plan badge */}
      {!collapsed && user?.role === 'admin' && (() => {
        const plan = getPlan();
        const pl = PLAN_LABELS[plan] || PLAN_LABELS.basic;
        return (
          <div style={{ margin: '4px 12px 0', display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ fontSize: 10, fontWeight: 700, color: pl.color, background: pl.bg, padding: '2px 8px', borderRadius: 99, letterSpacing: '0.04em' }}>
              {pl.label.toUpperCase()}
            </span>
          </div>
        );
      })()}

      {/* Nav */}
      <nav className="flex-1 overflow-y-auto py-2 px-2 space-y-0.5">
        {menu.map(({ label, icon: Icon, path, feature, requiredPlan }) => {
          const locked = feature ? !canAccess(feature) : false;
          return (
            <NavLink
              key={path}
              to={path}
              title={collapsed ? label : undefined}
              className={({ isActive }) => 'sgx-navlink' + (isActive ? ' is-active' : '')}
              style={({ isActive }) => ({
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '9px 12px',
                borderRadius: 10,
                fontSize: 13,
                fontWeight: 600,
                transition: 'all 0.18s',
                textDecoration: 'none',
                justifyContent: collapsed ? 'center' : 'flex-start',
                background: isActive ? '#eff4ff' : 'transparent',
                color: isActive ? '#2563eb' : locked ? '#cbd5e1' : '#64748b',
                borderLeft: isActive ? '2.5px solid #2563eb' : '2.5px solid transparent',
                opacity: locked ? 0.7 : 1,
              })}
            >
              {({ isActive }) => (
                <>
                  <Icon size={17} className="sgx-navicon" style={{ color: isActive ? '#2563eb' : locked ? '#cbd5e1' : '#94a3b8', flexShrink: 0 }} />
                  {!collapsed && (
                    <>
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>{label}</span>
                      {locked && (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 9, fontWeight: 700,
                          color: requiredPlan === 'premium' ? '#7c3aed' : '#0891b2',
                          background: requiredPlan === 'premium' ? 'rgba(124,58,237,0.15)' : 'rgba(8,145,178,0.15)',
                          padding: '2px 6px', borderRadius: 99, letterSpacing: '0.03em' }}>
                          <Lock size={8} />
                          {requiredPlan?.toUpperCase()}
                        </span>
                      )}
                    </>
                  )}
                </>
              )}
            </NavLink>
          );
        })}
      </nav>

      {/* Bottom */}
      <div style={{ borderTop: '1px solid #eef0f4', padding: '8px' }}>
        <button
          onClick={logout}
          className="sgx-logout flex items-center gap-2.5 w-full px-3 py-2 rounded-xl text-sm transition-all"
          style={{ color:'#ef4444', justifyContent: collapsed ? 'center' : 'flex-start' }}
          title={collapsed ? 'Logout' : undefined}
        >
          <LogOut size={16} />
          {!collapsed && <span style={{ fontSize:13, fontWeight:600 }}>Logout</span>}
        </button>
        <button
          onClick={() => setCollapsed(c => !c)}
          className="sgx-collapse flex items-center gap-2.5 w-full px-3 py-2 rounded-xl text-sm transition-all"
          style={{ color:'#64748b', justifyContent: collapsed ? 'center' : 'flex-start', marginTop:2 }}
        >
          {collapsed ? <ChevronRight size={16} /> : <><ChevronLeft size={16} /><span style={{ fontSize:13, fontWeight:500 }}>Collapse</span></>}
        </button>
      </div>
    </aside>
  );
}
