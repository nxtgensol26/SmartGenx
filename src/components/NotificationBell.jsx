import React, { useEffect, useRef, useState } from 'react';
import { Bell } from 'lucide-react';
import api from '../api';
import { formatDateTime } from '../utils/date';

const TYPE_COLOR = { admission: '#6366f1', fee: '#16a34a', attendance: '#d97706', student: '#0891b2', system: '#64748b' };

// Notification bell (section 15) — new admission, fee collection, etc.
// Polls every 60s so multiple staff on the same school see fresh counts
// without needing a socket connection.
export default function NotificationBell() {
  const [items, setItems] = useState([]);
  const [open, setOpen] = useState(false);
  const ref = useRef();

  // Only ever store an array — an unexpected payload (error object, HTML/string
  // body from a misrouted request, etc.) must never make `items` a non-array,
  // or `items.filter(...)` below would throw and crash the whole app shell.
  const load = () => api.get('/notifications')
    .then(r => setItems(Array.isArray(r.data) ? r.data : []))
    .catch(() => {});

  useEffect(() => {
    load();
    const t = setInterval(load, 60000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    const onClick = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  const unread = items.filter(n => !n.isRead).length;

  const markAllRead = async () => {
    await api.put('/notifications/read-all').catch(() => {});
    load();
  };

  return (
    <div ref={ref} style={{ position: 'fixed', top: 16, right: 24, zIndex: 200 }}>
      <button onClick={() => setOpen(o => !o)}
        style={{ position: 'relative', width: 38, height: 38, borderRadius: 10, border: '1px solid #e2e8f0', background: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 2px 8px rgba(15,23,42,0.08)' }}>
        <Bell size={17} color="#475569" />
        {unread > 0 && (
          <span style={{ position: 'absolute', top: -4, right: -4, minWidth: 16, height: 16, borderRadius: 99, background: '#ef4444', color: '#fff', fontSize: 9, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 3px' }}>
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>
      {open && (
        <div style={{ position: 'absolute', top: 44, right: 0, width: 340, maxHeight: 420, overflowY: 'auto', background: '#fff', borderRadius: 12, border: '1px solid #e2e8f0', boxShadow: '0 20px 50px rgba(15,23,42,0.18)' }}>
          <div style={{ padding: '12px 16px', borderBottom: '1px solid #f1f5f9', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: 13, fontWeight: 800, color: '#1e293b' }}>Notifications</span>
            {unread > 0 && <button onClick={markAllRead} style={{ fontSize: 11, color: '#6366f1', background: 'none', border: 'none', cursor: 'pointer', fontWeight: 700 }}>Mark all read</button>}
          </div>
          {items.length === 0 ? (
            <div style={{ padding: '32px 16px', textAlign: 'center', color: '#94a3b8', fontSize: 12.5 }}>No notifications yet</div>
          ) : items.map(n => (
            <div key={n._id} style={{ padding: '11px 16px', borderBottom: '1px solid #f8fafc', background: n.isRead ? '#fff' : '#f8faff' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <span style={{ width: 7, height: 7, borderRadius: '50%', background: TYPE_COLOR[n.type] || '#64748b', flexShrink: 0 }} />
                <span style={{ fontSize: 12.5, fontWeight: 700, color: '#1e293b' }}>{n.title}</span>
              </div>
              {n.body && <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 2, marginLeft: 14 }}>{n.body}</div>}
              <div style={{ fontSize: 10, color: '#94a3b8', marginTop: 3, marginLeft: 14 }}>{formatDateTime(n.createdAt)}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
