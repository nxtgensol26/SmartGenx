import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useReactToPrint } from 'react-to-print';
import {
  Save, Printer, Type, Image, Table2, Minus, Square, Trash2,
  AlignLeft, AlignCenter, AlignRight, Upload,
  Undo2, Redo2, Copy, ChevronsUp, ChevronsDown, ChevronUp, ChevronDown,
} from 'lucide-react';
import api from '../../api';
import toast from 'react-hot-toast';

const CW = 720;
const CH = 1040;
let _id = 0;
const uid = () => `el${++_id}_${Date.now()}`;

const DEFAULT_CALC = {
  subjects: ['Mathematics', 'Science', 'English', 'Hindi', 'Social Studies'],
  sampleMarks: [87, 92, 78, 85, 76],
  maxMarks: 100,
  passMarkPct: 33,
  graceMarks: 0,
  grades: [
    { label: 'A+', min: 90 }, { label: 'A', min: 80 }, { label: 'B+', min: 70 },
    { label: 'B', min: 60 }, { label: 'C', min: 50 }, { label: 'D', min: 33 }, { label: 'F', min: 0 },
  ],
  showPercent: true,
  showGrade: true,
  showGrandTotal: true,
  showResult: true,
  showRank: true,
  altRowColor: '#f9fafb',
};

const DEFAULT_ELEMENTS = [
  { id:'hdr-bg',   type:'box',  x:0,   y:0,   w:CW,  h:80,  bgColor:'#6366f1', borderColor:'transparent', borderWidth:0, borderRadius:0, opacity:1 },
  { id:'sch-name', type:'text', x:20,  y:14,  w:680, h:36,  content:'My School Name',             color:'#ffffff', bgColor:'transparent', fontSize:22, fontWeight:'bold',   textAlign:'center', fontFamily:'inherit', letterSpacing:0, lineHeight:1.4, borderColor:'transparent', borderWidth:0, borderRadius:0, opacity:1 },
  { id:'sch-addr', type:'text', x:20,  y:52,  w:680, h:22,  content:'123 School Street, City - 000000', color:'rgba(255,255,255,0.82)', bgColor:'transparent', fontSize:11, fontWeight:'normal', textAlign:'center', fontFamily:'inherit', letterSpacing:0, lineHeight:1.4, borderColor:'transparent', borderWidth:0, borderRadius:0, opacity:1 },
  { id:'rpt-ttl',  type:'text', x:235, y:93,  w:250, h:27,  content:'REPORT CARD',                 color:'#1e293b', bgColor:'transparent', fontSize:15, fontWeight:'bold',   textAlign:'center', fontFamily:'inherit', letterSpacing:2, lineHeight:1.4, borderColor:'transparent', borderWidth:0, borderRadius:0, opacity:1 },
  { id:'div1',     type:'hline',x:0,   y:127, w:CW,  h:2,   bgColor:'#e2e8f0', borderColor:'transparent', borderWidth:0, borderRadius:0, opacity:1 },
  { id:'std-name', type:'text', x:20,  y:140, w:240, h:22,  content:'Student Name: Rahul Sharma',  color:'#1e293b', bgColor:'transparent', fontSize:12, fontWeight:'normal', textAlign:'left',   fontFamily:'inherit', letterSpacing:0, lineHeight:1.4, borderColor:'transparent', borderWidth:0, borderRadius:0, opacity:1 },
  { id:'std-cls',  type:'text', x:270, y:140, w:200, h:22,  content:'Class: 10-A',                 color:'#1e293b', bgColor:'transparent', fontSize:12, fontWeight:'normal', textAlign:'left',   fontFamily:'inherit', letterSpacing:0, lineHeight:1.4, borderColor:'transparent', borderWidth:0, borderRadius:0, opacity:1 },
  { id:'std-roll', type:'text', x:550, y:140, w:150, h:22,  content:'Roll No: 23',                 color:'#1e293b', bgColor:'transparent', fontSize:12, fontWeight:'normal', textAlign:'left',   fontFamily:'inherit', letterSpacing:0, lineHeight:1.4, borderColor:'transparent', borderWidth:0, borderRadius:0, opacity:1 },
  {
    id:'marks-tbl', type:'table', x:20, y:178, w:680, h:230,
    borderColor:'#d1d5db', bgColor:'#ffffff', color:'#1e293b',
    headerColor:'#6366f1', headerTextColor:'#ffffff', fontSize:12, borderWidth:0, borderRadius:0, opacity:1,
    calc: DEFAULT_CALC,
  },
  { id:'result',   type:'text', x:20,  y:424, w:200, h:24,  content:'Result: PASS',               color:'#15803d', bgColor:'transparent', fontSize:13, fontWeight:'bold',   textAlign:'left',   fontFamily:'inherit', letterSpacing:0, lineHeight:1.4, borderColor:'transparent', borderWidth:0, borderRadius:0, opacity:1 },
  { id:'total',    type:'text', x:234, y:424, w:260, h:24,  content:'Total: 418 / 500  (83.6%)',   color:'#1d4ed8', bgColor:'transparent', fontSize:13, fontWeight:'bold',   textAlign:'left',   fontFamily:'inherit', letterSpacing:0, lineHeight:1.4, borderColor:'transparent', borderWidth:0, borderRadius:0, opacity:1 },
  { id:'rank',     type:'text', x:510, y:424, w:190, h:24,  content:'Rank: 3rd in Class',          color:'#7c3aed', bgColor:'transparent', fontSize:13, fontWeight:'bold',   textAlign:'left',   fontFamily:'inherit', letterSpacing:0, lineHeight:1.4, borderColor:'transparent', borderWidth:0, borderRadius:0, opacity:1 },
  { id:'div2',     type:'hline',x:0,   y:460, w:CW,  h:1,   bgColor:'#e2e8f0', borderColor:'transparent', borderWidth:0, borderRadius:0, opacity:1 },
  { id:'remarks',  type:'text', x:20,  y:472, w:680, h:22,  content:'Remarks: Good performance. Keep it up!', color:'#334155', bgColor:'transparent', fontSize:12, fontWeight:'normal', textAlign:'left', fontFamily:'inherit', letterSpacing:0, lineHeight:1.4, borderColor:'transparent', borderWidth:0, borderRadius:0, opacity:1 },
  { id:'div3',     type:'hline',x:0,   y:508, w:CW,  h:1,   bgColor:'#e2e8f0', borderColor:'transparent', borderWidth:0, borderRadius:0, opacity:1 },
  { id:'sign-p',   type:'text', x:20,  y:524, w:180, h:44,  content:'Principal\n__________',      color:'#334155', bgColor:'transparent', fontSize:11, fontWeight:'normal', textAlign:'center', fontFamily:'inherit', letterSpacing:0, lineHeight:1.5, borderColor:'transparent', borderWidth:0, borderRadius:0, opacity:1 },
  { id:'sign-t',   type:'text', x:270, y:524, w:180, h:44,  content:'Class Teacher\n__________',  color:'#334155', bgColor:'transparent', fontSize:11, fontWeight:'normal', textAlign:'center', fontFamily:'inherit', letterSpacing:0, lineHeight:1.5, borderColor:'transparent', borderWidth:0, borderRadius:0, opacity:1 },
  { id:'sign-par', type:'text', x:520, y:524, w:180, h:44,  content:'Parent\n__________',         color:'#334155', bgColor:'transparent', fontSize:11, fontWeight:'normal', textAlign:'center', fontFamily:'inherit', letterSpacing:0, lineHeight:1.5, borderColor:'transparent', borderWidth:0, borderRadius:0, opacity:1 },
  { id:'footer',   type:'text', x:230, y:596, w:260, h:20,  content:'Powered by NxtGenSol',       color:'#94a3b8', bgColor:'transparent', fontSize:10, fontWeight:'normal', textAlign:'center', fontFamily:'inherit', letterSpacing:0, lineHeight:1.4, borderColor:'transparent', borderWidth:0, borderRadius:0, opacity:1 },
];

function gradeOf(pct, grades) {
  for (const g of grades) { if (pct >= g.min) return g.label; }
  return 'F';
}

// ── Small reusable inputs for the right panel ──
const S = { fontSize: 11, color: '#e2e8f0', background: 'rgba(15,17,40,0.7)', border: '1px solid rgba(99,102,241,0.2)', borderRadius: 6, padding: '3px 7px', width: '100%', outline: 'none', boxSizing: 'border-box' };
const LBL = { fontSize: 10, color: '#64748b', display: 'block', marginBottom: 3, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.04em' };

function Lbl({ children }) { return <span style={LBL}>{children}</span>; }
function NInput({ label, value, onChange, onBlur, min, max, step = 1, style }) {
  return (
    <div style={style}>
      {label && <Lbl>{label}</Lbl>}
      <input type="number" min={min} max={max} step={step} value={value}
        onChange={e => onChange(Number(e.target.value))}
        onBlur={onBlur}
        style={S}
      />
    </div>
  );
}
function ColorIn({ label, value, onChange, onBlur }) {
  const safe = (!value || value === 'transparent' || value.startsWith('rgba')) ? '#ffffff' : value;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
      <input type="color" value={safe} onChange={e => onChange(e.target.value)} onBlur={onBlur}
        style={{ width: 26, height: 22, border: '1px solid rgba(99,102,241,0.3)', borderRadius: 5, cursor: 'pointer', padding: 1, background: 'none', flexShrink: 0 }}
      />
      {label && <span style={{ fontSize: 11, color: '#94a3b8' }}>{label}</span>}
    </div>
  );
}
function Sec({ title, children }) {
  return (
    <div style={{ borderBottom: '1px solid rgba(99,102,241,0.12)', padding: '12px 14px' }}>
      <div style={{ fontSize: 10, fontWeight: 700, color: '#6366f1', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 10 }}>{title}</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>{children}</div>
    </div>
  );
}
function IconBtn({ active, onClick, title, children }) {
  return (
    <button onClick={onClick} title={title} style={{ background: active ? 'rgba(99,102,241,0.25)' : 'rgba(15,17,40,0.6)', border: '1px solid rgba(99,102,241,0.2)', borderRadius: 6, color: active ? '#a5b4fc' : '#64748b', padding: '4px 8px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      {children}
    </button>
  );
}

export default function TemplateEditor() {
  const [els,     setEls]     = useState(DEFAULT_ELEMENTS);
  const [selId,   setSelId]   = useState(null);
  const [editing, setEditing] = useState(null);
  const [logoSrc, setLogoSrc] = useState(null);
  const [saving,  setSaving]  = useState(false);

  // History
  const elsRef  = useRef(els);
  const hist    = useRef({ stack: [JSON.parse(JSON.stringify(DEFAULT_ELEMENTS))], idx: 0 });
  useEffect(() => { elsRef.current = els; }, [els]);

  const commit = useCallback(() => {
    const snap = JSON.parse(JSON.stringify(elsRef.current));
    const h = hist.current;
    if (JSON.stringify(snap) === JSON.stringify(h.stack[h.idx])) return;
    h.stack = h.stack.slice(0, h.idx + 1);
    h.stack.push(snap);
    h.idx = h.stack.length - 1;
  }, []);

  const undo = useCallback(() => {
    const h = hist.current;
    if (h.idx <= 0) return;
    h.idx--;
    setEls(JSON.parse(JSON.stringify(h.stack[h.idx])));
    setSelId(null);
  }, []);

  const redo = useCallback(() => {
    const h = hist.current;
    if (h.idx >= h.stack.length - 1) return;
    h.idx++;
    setEls(JSON.parse(JSON.stringify(h.stack[h.idx])));
    setSelId(null);
  }, []);

  const canUndo = hist.current.idx > 0;
  const canRedo = hist.current.idx < hist.current.stack.length - 1;

  // Drag / resize refs
  const canvasRef   = useRef();
  const printRef    = useRef();
  const logoFileRef = useRef();
  const dragRef     = useRef(null);
  const resizeRef   = useRef(null);
  const keyboardActionsRef = useRef({});

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); undo(); }
      if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || (e.shiftKey && e.key === 'z'))) { e.preventDefault(); redo(); }
      if ((e.ctrlKey || e.metaKey) && e.key === 'd') { e.preventDefault(); keyboardActionsRef.current.duplicateSelected?.(); }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selId && editing !== selId) { keyboardActionsRef.current.deleteSelected?.(); }
      if (e.key === 'Escape') setSelId(null);
      if (selId && !e.ctrlKey) {
        const step = e.shiftKey ? 10 : 1;
        let dx = 0, dy = 0;
        if (e.key === 'ArrowLeft')  { dx = -step; e.preventDefault(); }
        if (e.key === 'ArrowRight') { dx =  step; e.preventDefault(); }
        if (e.key === 'ArrowUp')    { dy = -step; e.preventDefault(); }
        if (e.key === 'ArrowDown')  { dy =  step; e.preventDefault(); }
        if (dx || dy) {
          setEls(prev => prev.map(el => el.id === selId ? { ...el, x: el.x + dx, y: el.y + dy } : el));
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selId, editing, undo, redo]);

  const handlePrint = useReactToPrint({
    content: () => printRef?.current ?? null,
    documentTitle: 'Report Card',
    pageStyle: `@page { size: A4 portrait; margin: 0; } body { background: white !important; margin: 0; } .no-print { display: none !important; }`,
  });

  useEffect(() => {
    api.get('/reports/templates/default').then(r => {
      if (r.data?.elements?.length) {
        setEls(r.data.elements);
        hist.current = { stack: [JSON.parse(JSON.stringify(r.data.elements))], idx: 0 };
      }
      if (r.data?.logoSrc) setLogoSrc(r.data.logoSrc);
    }).catch(() => {});
  }, []);

  const getEl = id => els.find(e => e.id === id);
  const selEl = selId ? getEl(selId) : null;

  const updEl = (id, patch) => setEls(prev => prev.map(e => e.id === id ? { ...e, ...patch } : e));
  const updCalc = (patch) => {
    if (!selId) return;
    setEls(prev => prev.map(e => e.id === selId ? { ...e, calc: { ...(e.calc || DEFAULT_CALC), ...patch } } : e));
  };

  // Drag
  const onElMouseDown = (e, id) => {
    if (editing === id) return;
    e.preventDefault(); e.stopPropagation();
    setSelId(id);
    const el = getEl(id);
    dragRef.current = { id, sx: e.clientX, sy: e.clientY, ex: el.x, ey: el.y };
  };
  const onResizeMouseDown = (e, id) => {
    e.preventDefault(); e.stopPropagation();
    const el = getEl(id);
    resizeRef.current = { id, sx: e.clientX, sy: e.clientY, sw: el.w, sh: el.h };
  };
  const onMouseMove = (e) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const scale = CW / rect.width;
    if (dragRef.current) {
      const { id, sx, sy, ex, ey } = dragRef.current;
      setEls(prev => prev.map(el => el.id === id ? { ...el, x: Math.max(0, ex + (e.clientX - sx) * scale), y: Math.max(0, ey + (e.clientY - sy) * scale) } : el));
    }
    if (resizeRef.current) {
      const { id, sx, sy, sw, sh } = resizeRef.current;
      setEls(prev => prev.map(el => el.id === id ? { ...el, w: Math.max(40, sw + (e.clientX - sx) * scale), h: Math.max(4, sh + (e.clientY - sy) * scale) } : el));
    }
  };
  const onMouseUp = () => {
    if (dragRef.current || resizeRef.current) commit();
    dragRef.current = null; resizeRef.current = null;
  };

  const addEl = (type) => {
    const base = {
      id: uid(), type,
      x: 60, y: 220,
      w: type === 'hline' ? CW : type === 'table' ? 680 : type === 'logo' ? 80 : 300,
      h: type === 'hline' ? 2 : type === 'table' ? 230 : type === 'logo' ? 80 : 38,
      bgColor: type === 'box' ? '#e2e8f0' : type === 'table' ? '#ffffff' : 'transparent',
      borderColor: type === 'box' || type === 'table' ? '#d1d5db' : 'transparent',
      borderWidth: 0, borderRadius: 0, opacity: 1,
      color: '#1e293b', content: type === 'text' ? 'New Text' : '',
      fontSize: 13, fontWeight: 'normal', textAlign: 'left', fontFamily: 'inherit', letterSpacing: 0, lineHeight: 1.4,
    };
    if (type === 'table') { base.headerColor = '#6366f1'; base.headerTextColor = '#ffffff'; base.calc = { ...DEFAULT_CALC }; }
    if (type === 'logo')  { base.src = logoSrc || ''; }
    setEls(prev => [...prev, base]);
    setSelId(base.id);
    setTimeout(commit, 0);
  };

  const deleteSelected = () => {
    if (!selId) return;
    setEls(prev => prev.filter(e => e.id !== selId));
    setSelId(null);
    setTimeout(commit, 0);
  };

  const duplicateSelected = () => {
    if (!selId) return;
    const el = getEl(selId);
    if (!el) return;
    const copy = { ...JSON.parse(JSON.stringify(el)), id: uid(), x: el.x + 16, y: el.y + 16 };
    setEls(prev => [...prev, copy]);
    setSelId(copy.id);
    setTimeout(commit, 0);
  };

  keyboardActionsRef.current = { deleteSelected, duplicateSelected };

  const moveLayer = (dir) => {
    if (!selId) return;
    setEls(prev => {
      const idx = prev.findIndex(e => e.id === selId);
      if (idx === -1) return prev;
      const arr = [...prev];
      if (dir === 'up'    && idx < arr.length - 1) { [arr[idx], arr[idx+1]] = [arr[idx+1], arr[idx]]; }
      if (dir === 'down'  && idx > 0)               { [arr[idx], arr[idx-1]] = [arr[idx-1], arr[idx]]; }
      if (dir === 'front')                           { const [el] = arr.splice(idx, 1); arr.push(el); }
      if (dir === 'back')                            { const [el] = arr.splice(idx, 1); arr.unshift(el); }
      return arr;
    });
    setTimeout(commit, 0);
  };

  const save = async () => {
    setSaving(true);
    try { await api.post('/reports/templates', { elements: els, logoSrc, classId: 'default' }); toast.success('Template saved'); }
    catch { toast.error('Save failed'); }
    finally { setSaving(false); }
  };

  const onLogoFile = (e) => {
    const file = e.target.files?.[0]; if (!file) return;
    if (file.size > 2 * 1024 * 1024) { toast.error('Max 2MB'); return; }
    const reader = new FileReader();
    reader.onload = ev => {
      const src = ev.target.result;
      setLogoSrc(src);
      setEls(prev => prev.map(el => el.type === 'logo' ? { ...el, src } : el));
      setTimeout(commit, 0);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  // ── Render canvas element ──
  const renderEl = (el) => {
    const isSel = el.id === selId;
    const wrapStyle = {
      position: 'absolute', left: el.x, top: el.y, width: el.w, height: el.h,
      cursor: 'grab', boxSizing: 'border-box',
      outline: isSel ? '2px solid #6366f1' : 'none', outlineOffset: 1,
      opacity: el.opacity ?? 1,
    };

    let body;
    const borderCss = el.borderWidth > 0 ? `${el.borderWidth}px solid ${el.borderColor || '#d1d5db'}` : (el.borderColor && el.borderColor !== 'transparent' ? `1px solid ${el.borderColor}` : 'none');

    if (el.type === 'text') {
      const textStyle = {
        color: el.color, background: el.bgColor || 'transparent',
        fontSize: el.fontSize, fontWeight: el.fontWeight, textAlign: el.textAlign,
        fontFamily: el.fontFamily || 'inherit',
        letterSpacing: el.letterSpacing ? `${el.letterSpacing}px` : undefined,
        lineHeight: el.lineHeight || 1.4,
        border: borderCss, borderRadius: el.borderRadius || 0,
        width: '100%', height: '100%', boxSizing: 'border-box',
      };
      body = editing === el.id
        ? <textarea autoFocus value={el.content} onChange={e2 => updEl(el.id, { content: e2.target.value })} onBlur={() => { setEditing(null); commit(); }} onMouseDown={e2 => e2.stopPropagation()} style={{ ...textStyle, resize: 'none', outline: '1px dashed #6366f1', padding: '1px 2px' }}/>
        : <div onDoubleClick={() => { setEditing(el.id); setSelId(el.id); }} style={{ ...textStyle, overflow: 'hidden', whiteSpace: 'pre-wrap', wordBreak: 'break-word', display: 'flex', alignItems: 'center', justifyContent: el.textAlign === 'center' ? 'center' : el.textAlign === 'right' ? 'flex-end' : 'flex-start', padding: '0 2px' }}>{el.content}</div>;
    } else if (el.type === 'box') {
      body = <div style={{ width: '100%', height: '100%', background: el.bgColor, border: borderCss, borderRadius: el.borderRadius || 0 }} />;
    } else if (el.type === 'hline') {
      body = <div style={{ width: '100%', height: '100%', background: el.bgColor || '#d1d5db' }} />;
    } else if (el.type === 'logo') {
      const src = el.src || logoSrc;
      body = (
        <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: el.bgColor || 'transparent' }}>
          {src ? <img src={src} alt="Logo" style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }}/> : (
            <div onMouseDown={e2 => e2.stopPropagation()} onClick={() => logoFileRef.current?.click()} style={{ width: '100%', height: '100%', border: '2px dashed #94a3b8', borderRadius: 6, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', fontSize: 10, color: '#94a3b8', flexDirection: 'column', gap: 4 }}>
              <Upload size={16}/><span>Upload</span>
            </div>
          )}
        </div>
      );
    } else if (el.type === 'table') {
      const c = el.calc || DEFAULT_CALC;
      const rows = Math.max(2, Math.floor((el.h - 32) / 22));
      const subs = c.subjects.slice(0, rows);
      body = (
        <div style={{ width: '100%', height: '100%', overflow: 'hidden', fontSize: el.fontSize }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: el.fontSize }}>
            <thead>
              <tr style={{ background: el.headerColor || '#6366f1' }}>
                <th style={{ padding: '4px 6px', color: el.headerTextColor || '#fff', fontWeight: 700, border: `1px solid ${el.borderColor || '#d1d5db'}`, textAlign: 'left' }}>Subject</th>
                <th style={{ padding: '4px 6px', color: el.headerTextColor || '#fff', fontWeight: 700, border: `1px solid ${el.borderColor || '#d1d5db'}`, textAlign: 'center' }}>Max</th>
                <th style={{ padding: '4px 6px', color: el.headerTextColor || '#fff', fontWeight: 700, border: `1px solid ${el.borderColor || '#d1d5db'}`, textAlign: 'center' }}>Marks</th>
                {c.showPercent && <th style={{ padding: '4px 6px', color: el.headerTextColor || '#fff', fontWeight: 700, border: `1px solid ${el.borderColor || '#d1d5db'}`, textAlign: 'center' }}>%</th>}
                {c.showGrade  && <th style={{ padding: '4px 6px', color: el.headerTextColor || '#fff', fontWeight: 700, border: `1px solid ${el.borderColor || '#d1d5db'}`, textAlign: 'center' }}>Grade</th>}
              </tr>
            </thead>
            <tbody>
              {subs.map((sub, i) => {
                const obt = (c.sampleMarks[i] || 75) + (c.graceMarks || 0);
                const max = c.maxMarks || 100;
                const pct = Math.round((Math.min(obt, max) / max) * 100);
                const grade = gradeOf(pct, c.grades);
                return (
                  <tr key={i} style={{ background: i % 2 === 0 ? (el.bgColor || '#fff') : (c.altRowColor || '#f9fafb') }}>
                    <td style={{ padding: '2px 6px', border: `1px solid ${el.borderColor || '#e5e7eb'}`, color: el.color }}>{sub}</td>
                    <td style={{ padding: '2px 6px', border: `1px solid ${el.borderColor || '#e5e7eb'}`, textAlign: 'center', color: el.color }}>{max}</td>
                    <td style={{ padding: '2px 6px', border: `1px solid ${el.borderColor || '#e5e7eb'}`, textAlign: 'center', color: el.color }}>{c.sampleMarks[i] || 75}</td>
                    {c.showPercent && <td style={{ padding: '2px 6px', border: `1px solid ${el.borderColor || '#e5e7eb'}`, textAlign: 'center', color: el.color }}>{pct}%</td>}
                    {c.showGrade  && <td style={{ padding: '2px 6px', border: `1px solid ${el.borderColor || '#e5e7eb'}`, textAlign: 'center', fontWeight: 700, color: pct >= (c.passMarkPct || 33) ? '#1d4ed8' : '#dc2626' }}>{grade}</td>}
                  </tr>
                );
              })}
              {c.showGrandTotal && (() => {
                const total = subs.reduce((a, _, i) => a + (c.sampleMarks[i] || 75), 0);
                const maxT  = subs.length * (c.maxMarks || 100);
                const pctT  = Math.round((total / maxT) * 100);
                return (
                  <tr style={{ background: `${el.headerColor || '#6366f1'}18`, fontWeight: 700 }}>
                    <td style={{ padding: '2px 6px', border: `1px solid ${el.borderColor || '#e5e7eb'}`, color: el.color }}>Grand Total</td>
                    <td style={{ padding: '2px 6px', border: `1px solid ${el.borderColor || '#e5e7eb'}`, textAlign: 'center', color: el.color }}>{maxT}</td>
                    <td style={{ padding: '2px 6px', border: `1px solid ${el.borderColor || '#e5e7eb'}`, textAlign: 'center', color: el.color }}>{total}</td>
                    {c.showPercent && <td style={{ padding: '2px 6px', border: `1px solid ${el.borderColor || '#e5e7eb'}`, textAlign: 'center', color: pctT >= (c.passMarkPct || 33) ? '#15803d' : '#dc2626' }}>{pctT}%</td>}
                    {c.showGrade  && <td style={{ padding: '2px 6px', border: `1px solid ${el.borderColor || '#e5e7eb'}`, textAlign: 'center', fontWeight: 800, color: pctT >= (c.passMarkPct || 33) ? '#15803d' : '#dc2626' }}>{gradeOf(pctT, c.grades)}</td>}
                  </tr>
                );
              })()}
            </tbody>
          </table>
        </div>
      );
    }

    return (
      <div key={el.id} style={wrapStyle} onMouseDown={e => onElMouseDown(e, el.id)}>
        {body}
        {isSel && (
          <div onMouseDown={e => onResizeMouseDown(e, el.id)} style={{ position: 'absolute', right: -5, bottom: -5, width: 10, height: 10, background: '#6366f1', borderRadius: 2, cursor: 'se-resize', zIndex: 20 }}/>
        )}
      </div>
    );
  };

  // ── Right Panel ──
  const RightPanel = () => {
    if (!selEl) return (
      <div style={{ width: 240, minWidth: 240, background: 'rgba(13,15,35,0.96)', borderLeft: '1px solid rgba(99,102,241,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        <div style={{ textAlign: 'center', padding: 20 }}>
          <div style={{ fontSize: 11, color: '#a5b4fc', lineHeight: 1.6 }}>Click an element<br/>to edit properties</div>
        </div>
      </div>
    );

    const c = selEl.calc || DEFAULT_CALC;

    return (
      <div style={{ width: 240, minWidth: 240, background: 'rgba(13,15,35,0.96)', borderLeft: '1px solid rgba(99,102,241,0.12)', overflowY: 'auto', flexShrink: 0 }}>

        {/* Element type badge */}
        <div style={{ padding: '10px 14px', background: 'rgba(99,102,241,0.1)', borderBottom: '1px solid rgba(99,102,241,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span style={{ fontSize: 11, fontWeight: 700, color: '#818cf8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{selEl.type}</span>
          <div style={{ display: 'flex', gap: 4 }}>
            <button onClick={duplicateSelected} title="Duplicate (Ctrl+D)" style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#6366f1', display: 'flex', padding: 2 }}><Copy size={13}/></button>
            <button onClick={deleteSelected}    title="Delete (Del)"       style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#ef4444', display: 'flex', padding: 2 }}><Trash2 size={13}/></button>
          </div>
        </div>

        {/* Transform */}
        <Sec title="Transform">
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
            <NInput label="X" value={Math.round(selEl.x)} onChange={v => updEl(selId, { x: v })} onBlur={commit}/>
            <NInput label="Y" value={Math.round(selEl.y)} onChange={v => updEl(selId, { y: v })} onBlur={commit}/>
            <NInput label="W" value={Math.round(selEl.w)} onChange={v => updEl(selId, { w: Math.max(20, v) })} onBlur={commit}/>
            <NInput label="H" value={Math.round(selEl.h)} onChange={v => updEl(selId, { h: Math.max(4, v) })} onBlur={commit}/>
          </div>
          <div>
            <Lbl>Opacity {Math.round((selEl.opacity ?? 1) * 100)}%</Lbl>
            <input type="range" min="0" max="100" value={Math.round((selEl.opacity ?? 1) * 100)} onChange={e => updEl(selId, { opacity: Number(e.target.value) / 100 })} onMouseUp={commit} style={{ width: '100%', accentColor: '#6366f1' }}/>
          </div>
        </Sec>

        {/* Layer */}
        <Sec title="Layer">
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 4 }}>
            <IconBtn onClick={() => moveLayer('front')} title="Bring to front"><ChevronsUp size={13}/></IconBtn>
            <IconBtn onClick={() => moveLayer('up')}    title="Move up one"><ChevronUp size={13}/></IconBtn>
            <IconBtn onClick={() => moveLayer('down')}  title="Move down one"><ChevronDown size={13}/></IconBtn>
            <IconBtn onClick={() => moveLayer('back')}  title="Send to back"><ChevronsDown size={13}/></IconBtn>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4, fontSize: 9, color: '#475569', textAlign: 'center' }}>
            <span>Front</span><span>Up</span>
          </div>
        </Sec>

        {/* Text style */}
        {selEl.type === 'text' && (
          <Sec title="Typography">
            <ColorIn label="Text color"   value={selEl.color}   onChange={v => updEl(selId, { color: v })}   onBlur={commit}/>
            <ColorIn label="Background"   value={selEl.bgColor} onChange={v => updEl(selId, { bgColor: v })} onBlur={commit}/>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
              <NInput label="Font Size" value={selEl.fontSize || 13} onChange={v => { updEl(selId, { fontSize: v }); }} onBlur={commit} min={6} max={96}/>
              <div>
                <Lbl>Weight</Lbl>
                <button onClick={() => { updEl(selId, { fontWeight: selEl.fontWeight === 'bold' ? 'normal' : 'bold' }); commit(); }} style={{ ...S, fontWeight: 'bold', color: selEl.fontWeight === 'bold' ? '#a5b4fc' : '#64748b', cursor: 'pointer', background: selEl.fontWeight === 'bold' ? 'rgba(99,102,241,0.2)' : 'rgba(15,17,40,0.7)' }}>B</button>
              </div>
            </div>
            <div>
              <Lbl>Font Family</Lbl>
              <select value={selEl.fontFamily || 'inherit'} onChange={e => { updEl(selId, { fontFamily: e.target.value }); commit(); }} style={{ ...S, cursor: 'pointer' }}>
                <option value="inherit">System Default</option>
                <option value="'Plus Jakarta Sans', sans-serif">Plus Jakarta Sans</option>
                <option value="serif">Serif</option>
                <option value="monospace">Monospace</option>
                <option value="cursive">Cursive</option>
              </select>
            </div>
            <div>
              <Lbl>Align</Lbl>
              <div style={{ display: 'flex', gap: 4 }}>
                {[['left', <AlignLeft size={12}/>], ['center', <AlignCenter size={12}/>], ['right', <AlignRight size={12}/>]].map(([v, icon]) => (
                  <IconBtn key={v} active={selEl.textAlign === v} onClick={() => { updEl(selId, { textAlign: v }); commit(); }}>{icon}</IconBtn>
                ))}
              </div>
            </div>
            <NInput label="Letter Spacing (px)" value={selEl.letterSpacing || 0} step={0.5} onChange={v => updEl(selId, { letterSpacing: v })} onBlur={commit} min={-5} max={20}/>
            <NInput label="Line Height" value={selEl.lineHeight || 1.4} step={0.05} onChange={v => updEl(selId, { lineHeight: v })} onBlur={commit} min={0.8} max={4}/>
          </Sec>
        )}

        {/* Box style */}
        {selEl.type === 'box' && (
          <Sec title="Fill">
            <ColorIn label="Background" value={selEl.bgColor} onChange={v => updEl(selId, { bgColor: v })} onBlur={commit}/>
          </Sec>
        )}

        {/* Line style */}
        {selEl.type === 'hline' && (
          <Sec title="Line">
            <ColorIn label="Color" value={selEl.bgColor} onChange={v => updEl(selId, { bgColor: v })} onBlur={commit}/>
          </Sec>
        )}

        {/* Border (text + box) */}
        {(selEl.type === 'text' || selEl.type === 'box') && (
          <Sec title="Border">
            <ColorIn label="Border color" value={selEl.borderColor} onChange={v => updEl(selId, { borderColor: v })} onBlur={commit}/>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
              <NInput label="Width (px)"  value={selEl.borderWidth  || 0} onChange={v => updEl(selId, { borderWidth: v })}  onBlur={commit} min={0} max={20}/>
              <NInput label="Radius (px)" value={selEl.borderRadius || 0} onChange={v => updEl(selId, { borderRadius: v })} onBlur={commit} min={0} max={100}/>
            </div>
          </Sec>
        )}

        {/* Table style */}
        {selEl.type === 'table' && (
          <Sec title="Table Style">
            <ColorIn label="Header BG"       value={selEl.headerColor     || '#6366f1'} onChange={v => { updEl(selId, { headerColor: v }); }}      onBlur={commit}/>
            <ColorIn label="Header Text"     value={selEl.headerTextColor || '#ffffff'} onChange={v => { updEl(selId, { headerTextColor: v }); }}   onBlur={commit}/>
            <ColorIn label="Row Text"        value={selEl.color           || '#1e293b'} onChange={v => { updEl(selId, { color: v }); }}             onBlur={commit}/>
            <ColorIn label="Row BG"          value={selEl.bgColor         || '#ffffff'} onChange={v => { updEl(selId, { bgColor: v }); }}           onBlur={commit}/>
            <ColorIn label="Alt Row BG"      value={c.altRowColor         || '#f9fafb'} onChange={v => updCalc({ altRowColor: v })}                 onBlur={commit}/>
            <ColorIn label="Grid / Border"   value={selEl.borderColor     || '#d1d5db'} onChange={v => { updEl(selId, { borderColor: v }); }}       onBlur={commit}/>
            <NInput  label="Font Size"       value={selEl.fontSize        || 12}        onChange={v => updEl(selId, { fontSize: v })} onBlur={commit} min={6} max={20}/>
          </Sec>
        )}

        {/* Logo */}
        {selEl.type === 'logo' && (
          <Sec title="Logo">
            <button onClick={() => logoFileRef.current?.click()} style={{ ...S, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6, justifyContent: 'center', color: '#a5b4fc', background: 'rgba(99,102,241,0.1)' }}>
              <Upload size={12}/> Upload Image
            </button>
            <ColorIn label="Background" value={selEl.bgColor || 'transparent'} onChange={v => updEl(selId, { bgColor: v })} onBlur={commit}/>
          </Sec>
        )}

        {/* Calculation Settings (table only) */}
        {selEl.type === 'table' && (
          <Sec title="Calculation Settings">
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
              <NInput label="Pass Mark %" value={c.passMarkPct || 33}  onChange={v => updCalc({ passMarkPct: v })} onBlur={commit} min={0} max={100}/>
              <NInput label="Grace Marks" value={c.graceMarks  || 0}   onChange={v => updCalc({ graceMarks: v })}  onBlur={commit} min={0} max={20}/>
              <NInput label="Max Marks"   value={c.maxMarks    || 100} onChange={v => updCalc({ maxMarks: v })}    onBlur={commit} min={1}/>
            </div>

            {/* Show/hide toggles */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              {[
                ['showPercent',    '% Column'],
                ['showGrade',      'Grade Column'],
                ['showGrandTotal', 'Grand Total Row'],
                ['showResult',     'Result (Pass/Fail)'],
                ['showRank',       'Rank in Class'],
              ].map(([k, label]) => (
                <label key={k} style={{ display: 'flex', alignItems: 'center', gap: 7, cursor: 'pointer', fontSize: 11, color: '#94a3b8' }}>
                  <input type="checkbox" checked={c[k] ?? true} onChange={e => { updCalc({ [k]: e.target.checked }); commit(); }} style={{ accentColor: '#6366f1' }}/>
                  {label}
                </label>
              ))}
            </div>

            {/* Grade scale */}
            <div>
              <Lbl>Grade Scale</Lbl>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                {c.grades.map((g, i) => (
                  <div key={i} style={{ display: 'grid', gridTemplateColumns: '36px 1fr', gap: 4 }}>
                    <input value={g.label} onChange={e => { const gs = [...c.grades]; gs[i] = { ...gs[i], label: e.target.value }; updCalc({ grades: gs }); }} onBlur={commit} style={{ ...S, textAlign: 'center', fontWeight: 700 }}/>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                      <span style={{ fontSize: 10, color: '#475569' }}>≥</span>
                      <input type="number" min="0" max="100" value={g.min} onChange={e => { const gs = [...c.grades]; gs[i] = { ...gs[i], min: Number(e.target.value) }; updCalc({ grades: gs }); }} onBlur={commit} style={{ ...S }}/>
                      <span style={{ fontSize: 10, color: '#475569' }}>%</span>
                    </div>
                  </div>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 4, marginTop: 5 }}>
                <button onClick={() => { updCalc({ grades: [...c.grades, { label: 'New', min: 0 }] }); commit(); }} style={{ ...S, cursor: 'pointer', background: 'rgba(99,102,241,0.1)', color: '#a5b4fc', fontSize: 10 }}>+ Grade</button>
                <button onClick={() => { if (c.grades.length > 1) { updCalc({ grades: c.grades.slice(0, -1) }); commit(); } }} style={{ ...S, cursor: 'pointer', background: 'rgba(239,68,68,0.08)', color: '#f87171', fontSize: 10 }}>− Remove</button>
              </div>
            </div>

            {/* Subjects */}
            <div>
              <Lbl>Subjects &amp; Sample Marks</Lbl>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                {c.subjects.map((sub, i) => (
                  <div key={i} style={{ display: 'grid', gridTemplateColumns: '1fr 44px 18px', gap: 3, alignItems: 'center' }}>
                    <input value={sub} onChange={e => { const s = [...c.subjects]; s[i] = e.target.value; updCalc({ subjects: s }); }} onBlur={commit} style={{ ...S }}/>
                    <input type="number" min="0" max="100" value={c.sampleMarks?.[i] ?? 75} onChange={e => { const m = [...(c.sampleMarks || [])]; m[i] = Number(e.target.value); updCalc({ sampleMarks: m }); }} onBlur={commit} style={{ ...S, textAlign: 'center' }} title="Sample mark"/>
                    <button onClick={() => { const s = c.subjects.filter((_, j) => j !== i); const m = (c.sampleMarks || []).filter((_, j) => j !== i); updCalc({ subjects: s, sampleMarks: m }); commit(); }} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#f87171', fontSize: 14, lineHeight: 1, padding: 0 }}>×</button>
                  </div>
                ))}
              </div>
              <button onClick={() => { updCalc({ subjects: [...c.subjects, 'New Subject'], sampleMarks: [...(c.sampleMarks || []), 75] }); commit(); }} style={{ ...S, cursor: 'pointer', marginTop: 5, background: 'rgba(99,102,241,0.1)', color: '#a5b4fc', fontSize: 10 }}>+ Add Subject</button>
            </div>
          </Sec>
        )}

      </div>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', background: '#0b0e1a', overflow: 'hidden' }}>

      {/* ── Top toolbar ── */}
      <div className="no-print" style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', background: 'rgba(13,15,35,0.98)', borderBottom: '1px solid rgba(99,102,241,0.18)', flexShrink: 0, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 14, fontWeight: 800, color: '#e0e7ff', marginRight: 6, whiteSpace: 'nowrap' }}>Template Editor</span>

        {/* Add elements */}
        <div style={{ display: 'flex', gap: 4, borderRight: '1px solid rgba(99,102,241,0.18)', paddingRight: 10, marginRight: 4, flexWrap: 'wrap' }}>
          {[['text','T Text',<Type size={11}/>],['box','□ Box',<Square size={11}/>],['hline','— Line',<Minus size={11}/>],['table','⊞ Table',<Table2 size={11}/>],['logo','Logo',<Image size={11}/>]].map(([t,,icon]) => (
            <button key={t} onClick={() => addEl(t)} style={{ background:'rgba(30,32,68,0.7)', border:'1px solid rgba(99,102,241,0.22)', borderRadius:7, color:'#c7d2fe', padding:'3px 9px', cursor:'pointer', fontSize:11, display:'flex', alignItems:'center', gap:4 }}>
              {icon} {t.charAt(0).toUpperCase() + t.slice(1)}
            </button>
          ))}
        </div>

        {/* Undo / Redo */}
        <div style={{ display: 'flex', gap: 4, borderRight: '1px solid rgba(99,102,241,0.18)', paddingRight: 10, marginRight: 4 }}>
          <button onClick={undo} disabled={!canUndo} title="Undo (Ctrl+Z)" style={{ background:'rgba(30,32,68,0.7)', border:'1px solid rgba(99,102,241,0.22)', borderRadius:7, color: canUndo ? '#c7d2fe' : '#334155', padding:'3px 9px', cursor: canUndo ? 'pointer' : 'not-allowed', fontSize:11, display:'flex', alignItems:'center', gap:4 }}>
            <Undo2 size={13}/> Undo
          </button>
          <button onClick={redo} disabled={!canRedo} title="Redo (Ctrl+Y)" style={{ background:'rgba(30,32,68,0.7)', border:'1px solid rgba(99,102,241,0.22)', borderRadius:7, color: canRedo ? '#c7d2fe' : '#334155', padding:'3px 9px', cursor: canRedo ? 'pointer' : 'not-allowed', fontSize:11, display:'flex', alignItems:'center', gap:4 }}>
            <Redo2 size={13}/> Redo
          </button>
        </div>

        <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
          <button onClick={handlePrint} style={{ background:'rgba(30,32,68,0.7)', border:'1px solid rgba(99,102,241,0.22)', borderRadius:9, color:'#c7d2fe', padding:'5px 13px', cursor:'pointer', fontSize:12, display:'flex', alignItems:'center', gap:5 }}>
            <Printer size={13}/> Print
          </button>
          <button onClick={save} disabled={saving} style={{ background:'linear-gradient(135deg,#6366f1,#8b5cf6)', border:'none', borderRadius:9, color:'#fff', padding:'5px 14px', cursor:'pointer', fontSize:12, fontWeight:700, display:'flex', alignItems:'center', gap:5, opacity: saving ? 0.7 : 1 }}>
            <Save size={13}/> {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>

      <input ref={logoFileRef} type="file" accept="image/*" className="hidden" onChange={onLogoFile}/>

      {/* ── Main area: canvas + right panel ── */}
      <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>

        {/* Canvas scroll area */}
        <div style={{ flex: 1, overflow: 'auto', display: 'flex', justifyContent: 'center', alignItems: 'flex-start', padding: '24px', background: 'rgba(11,14,26,0.6)' }}>
          {/* Hint */}
          <div className="no-print" style={{ position: 'fixed', bottom: 12, left: '50%', transform: 'translateX(-50%)', fontSize: 10, color: '#a5b4fc', background: 'rgba(13,15,35,0.9)', padding: '4px 12px', borderRadius: 99, border: '1px solid rgba(99,102,241,0.15)', zIndex: 50, pointerEvents: 'none', whiteSpace: 'nowrap' }}>
            Click to select · Drag to move · Double-click text to edit · Drag ■ to resize · Arrow keys to nudge · Del to delete
          </div>

          <div ref={printRef} style={{ flexShrink: 0 }}>
            <div
              ref={canvasRef}
              onClick={e => { if (e.target === canvasRef.current) setSelId(null); }}
              onMouseMove={onMouseMove}
              onMouseUp={onMouseUp}
              onMouseLeave={onMouseUp}
              style={{ position: 'relative', width: CW, height: CH, background: '#ffffff', boxShadow: '0 10px 48px rgba(0,0,0,0.5)', fontFamily: "'Plus Jakarta Sans','Inter',sans-serif", overflow: 'hidden', userSelect: 'none' }}
            >
              {els.map(renderEl)}
            </div>
          </div>
        </div>

        {/* Right properties panel */}
        <RightPanel/>
      </div>
    </div>
  );
}
