import React, { useEffect, useRef, useState, useCallback } from 'react';
import ReactDOM from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { Search, X, CornerDownLeft, ArrowUp, ArrowDown } from 'lucide-react';
import api from '../api';

// ── Admin global student search (Ctrl/Cmd + K) ────────────────────────────────
// A command-palette that works from ANY admin screen. Searches the BACKEND
// (never local cache) by student name, with Class + Section filters, and opens
// the existing Student Profile on selection. Keyboard: Ctrl/Cmd+K opens, Esc
// closes, ↑/↓ navigate, Enter opens the highlighted student.
const CLASS_OPTIONS = ['', '1','2','3','4','5','6','7','8','9','10','11','12'];
const SECTION_OPTIONS = ['', 'A','B','C','D','E','F'];

export default function GlobalSearch() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [cls, setCls] = useState('');
  const [section, setSection] = useState('');
  const [results, setResults] = useState([]);
  const [active, setActive] = useState(0);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef(null);
  const reqId = useRef(0);

  const close = useCallback(() => { setOpen(false); setQ(''); setResults([]); setActive(0); }, []);

  // Global hotkey: Ctrl/Cmd + K opens the palette from anywhere.
  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault();
        setOpen((v) => !v);
      } else if (e.key === 'Escape' && open) {
        close();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, close]);

  useEffect(() => { if (open && inputRef.current) inputRef.current.focus(); }, [open]);

  // Debounced backend search. Section is applied client-side on top of the
  // server's name + class filter.
  useEffect(() => {
    if (!open) return;
    const id = ++reqId.current;
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const params = {};
        if (q.trim()) params.q = q.trim();
        if (cls) params.class = cls;
        const { data } = await api.get('/students', { params });
        if (id !== reqId.current) return; // a newer query superseded this one
        let list = Array.isArray(data) ? data : [];
        if (section) list = list.filter((s) => String(s.section || '').toUpperCase() === section);
        setResults(list.slice(0, 25));
        setActive(0);
      } catch {
        if (id === reqId.current) setResults([]);
      } finally {
        if (id === reqId.current) setLoading(false);
      }
    }, 220);
    return () => clearTimeout(t);
  }, [q, cls, section, open]);

  const openStudent = (s) => {
    if (!s) return;
    close();
    navigate(`/admin/students?view=${s._id || s.id}`);
  };

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, results.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
    else if (e.key === 'Enter') { e.preventDefault(); openStudent(results[active]); }
  };

  if (!open) return null;

  const sel = { padding: '7px 10px', borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12.5, fontWeight: 600, color: '#334155', background: '#fff', outline: 'none' };

  return ReactDOM.createPortal(
    <div onClick={close}
      style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(15,23,42,0.45)', backdropFilter: 'blur(2px)', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', paddingTop: '10vh' }}>
      <div onClick={(e) => e.stopPropagation()}
        style={{ width: '100%', maxWidth: 560, background: '#fff', borderRadius: 16, boxShadow: '0 24px 60px rgba(15,23,42,0.35)', overflow: 'hidden' }}>
        {/* Search bar */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '14px 16px', borderBottom: '1px solid #f1f5f9' }}>
          <Search size={18} color="#6366f1" />
          <input ref={inputRef} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKeyDown}
            placeholder="Search student name…"
            style={{ flex: 1, border: 'none', outline: 'none', fontSize: 15, fontWeight: 500, color: '#1e293b', background: 'transparent' }} />
          <button onClick={close} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#94a3b8', display: 'flex' }}><X size={16} /></button>
        </div>
        {/* Filters */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 16px', borderBottom: '1px solid #f8fafc' }}>
          <span style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Class</span>
          <select value={cls} onChange={(e) => setCls(e.target.value)} style={sel}>
            {CLASS_OPTIONS.map((c) => <option key={c} value={c}>{c === '' ? 'All Classes' : c}</option>)}
          </select>
          <span style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Section</span>
          <select value={section} onChange={(e) => setSection(e.target.value)} style={sel}>
            {SECTION_OPTIONS.map((s) => <option key={s} value={s}>{s === '' ? 'All' : s}</option>)}
          </select>
        </div>
        {/* Results */}
        <div style={{ maxHeight: 340, overflowY: 'auto' }}>
          {loading && results.length === 0 ? (
            <div style={{ padding: '28px 16px', textAlign: 'center', color: '#94a3b8', fontSize: 13 }}>Searching…</div>
          ) : results.length === 0 ? (
            <div style={{ padding: '28px 16px', textAlign: 'center', color: '#94a3b8', fontSize: 13 }}>
              {q.trim() ? 'No students found.' : 'Type a student name to search.'}
            </div>
          ) : results.map((s, i) => (
            <div key={s._id || s.id} onMouseEnter={() => setActive(i)} onClick={() => openStudent(s)}
              style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '11px 16px', cursor: 'pointer', background: i === active ? '#eef2ff' : 'transparent', borderLeft: i === active ? '3px solid #6366f1' : '3px solid transparent' }}>
              <div style={{ width: 34, height: 34, borderRadius: '50%', background: 'linear-gradient(135deg,#6366f1,#8b5cf6)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 13, flexShrink: 0 }}>
                {(s.name || '?').charAt(0).toUpperCase()}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13.5, fontWeight: 700, color: '#1e293b', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.name}</div>
                <div style={{ fontSize: 11.5, color: '#64748b' }}>
                  {(s.rollNo || s.roll_no) ? `Roll ${s.rollNo || s.roll_no} · ` : ''}{s.admissionNo || s.admission_no || ''}
                </div>
              </div>
              <span style={{ fontSize: 12, fontWeight: 700, color: '#6366f1', background: '#eef2ff', padding: '3px 9px', borderRadius: 7, flexShrink: 0 }}>
                {s.class}{s.section ? `-${s.section}` : ''}
              </span>
            </div>
          ))}
        </div>
        {/* Footer hints */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '9px 16px', borderTop: '1px solid #f1f5f9', background: '#fafbff', fontSize: 11, color: '#94a3b8' }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><ArrowUp size={12} /><ArrowDown size={12} /> navigate</span>
          <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><CornerDownLeft size={12} /> open</span>
          <span>Esc close</span>
          <span style={{ marginLeft: 'auto', fontWeight: 600 }}>{results.length} result{results.length === 1 ? '' : 's'}</span>
        </div>
      </div>
    </div>,
    document.body
  );
}
