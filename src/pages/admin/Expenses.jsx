import React, { useEffect, useState, useRef } from 'react';
import ReactDOM from 'react-dom';
import { Plus, X, Trash2, Edit, TrendingDown, IndianRupee, Tag, Calendar, User, FileText } from 'lucide-react';
import api from '../../api';
import toast from 'react-hot-toast';
import DataTable from '../../components/DataTable';
import ConfirmModal from '../../components/ConfirmModal';
import PageToolbar from '../../components/PageToolbar';
import { formatDate } from '../../utils/date';

const CATEGORIES = ['Salaries & Wages','Utilities','Maintenance & Repairs','Office Supplies','Transport','Events & Activities','Examinations','Construction','Other'];
const CAT_COLORS  = { 'Salaries & Wages':'#6366f1','Utilities':'#0891b2','Maintenance & Repairs':'#d97706','Office Supplies':'#059669','Transport':'#7c3aed','Events & Activities':'#db2777','Examinations':'#0284c7','Construction':'#b45309','Other':'#64748b' };
const CAT_BG      = { 'Salaries & Wages':'rgba(99,102,241,0.15)','Utilities':'rgba(8,145,178,0.15)','Maintenance & Repairs':'rgba(217,119,6,0.15)','Office Supplies':'rgba(5,150,105,0.15)','Transport':'rgba(124,58,237,0.15)','Events & Activities':'rgba(219,39,119,0.15)','Examinations':'rgba(2,132,199,0.15)','Construction':'rgba(180,83,9,0.15)','Other':'rgba(100,116,139,0.15)' };

const EMPTY = { date: new Date().toISOString().slice(0,10), category: 'Other', description: '', amount: '', paidBy: '', notes: '' };
const fmt = n => Number(n||0).toLocaleString('en-IN');

const now = new Date();
const MONTHS_LIST = Array.from({length:12},(_,i)=>({ value:i+1, label:new Date(2000,i).toLocaleString('en-IN',{month:'long'}) }));
const YEARS_LIST  = [now.getFullYear()-1, now.getFullYear(), now.getFullYear()+1];

export default function AdminExpenses() {
  const [expenses,   setExpenses]   = useState([]);
  const [loading,    setLoading]    = useState(true);
  const [modal,      setModal]      = useState(false);
  const [form,       setForm]       = useState(EMPTY);
  const [editId,     setEditId]     = useState(null);
  const [del,        setDel]        = useState(null);
  const [filterCat,  setFilterCat]  = useState('');
  const [filterMonth,setFilterMonth]= useState(now.getMonth()+1);
  const [filterYear, setFilterYear] = useState(now.getFullYear());
  const printRef = useRef();

  const load = () => {
    setLoading(true);
    const params = { year: filterYear };
    if (filterMonth) params.month = filterMonth;
    if (filterCat)   params.category = filterCat;
    api.get('/expenses', { params })
      .then(r => setExpenses(r.data || []))
      .catch(() => toast.error('Load failed'))
      .finally(() => setLoading(false));
  };
  useEffect(load, [filterCat, filterMonth, filterYear]);

  const set = k => e => setForm(f => ({ ...f, [k]: e.target.value }));

  const openAdd  = () => { setForm(EMPTY); setEditId(null); setModal(true); };
  const openEdit = ex => { setForm({ date: ex.date?.slice(0,10)||'', category: ex.category||'Other', description: ex.description||'', amount: ex.amount||'', paidBy: ex.paidBy||'', notes: ex.notes||'' }); setEditId(ex._id); setModal(true); };

  const submit = async e => {
    e.preventDefault();
    if (!form.description.trim() || !form.amount) return toast.error('Fill required fields');
    try {
      if (editId) await api.put(`/expenses/${editId}`, form);
      else        await api.post('/expenses', form);
      toast.success(editId ? 'Expense updated' : 'Expense added');
      setModal(false); load();
    } catch (err) { toast.error(err.response?.data?.error || 'Save failed'); }
  };

  const handleDelete = async () => {
    try { await api.delete(`/expenses/${del}`); toast.success('Deleted'); setDel(null); load(); }
    catch { toast.error('Delete failed'); }
  };

  // Summary stats
  const totalAmt     = expenses.reduce((s,e) => s + Number(e.amount||0), 0);
  const catBreakdown = CATEGORIES.map(c => ({ cat: c, total: expenses.filter(e=>e.category===c).reduce((s,e)=>s+Number(e.amount||0),0) })).filter(c=>c.total>0).sort((a,b)=>b.total-a.total);

  const columns = [
    { label:'#',     key:'i',           sortable:false, render:(_,i)=>i+1 },
    { label:'Date',  accessor:'date',   render:r => formatDate(r.date) },
    { label:'Category', accessor:'category', render:r => (
      <span style={{ fontSize:11, fontWeight:700, color: CAT_COLORS[r.category]||'#64748b', background: CAT_BG[r.category]||'rgba(100,116,139,0.1)', padding:'3px 10px', borderRadius:99 }}>{r.category}</span>
    )},
    { label:'Description', accessor:'description', render:r => <span style={{fontWeight:600,color:'#1e293b'}}>{r.description}</span> },
    { label:'Paid By', accessor:'paidBy', render:r=>r.paidBy||'—' },
    { label:'Amount', accessor:'amount', render:r => <span style={{fontWeight:800,color:'#dc2626',fontSize:14}}>₹{fmt(r.amount)}</span> },
    { label:'Actions', key:'a', sortable:false, render:r=>(
      <div className="flex gap-1.5">
        <button onClick={()=>openEdit(r)} className="p-1.5 rounded text-slate-400 hover:text-brand" style={{background:'rgba(99,102,241,0.1)'}}><Edit size={13}/></button>
        <button onClick={()=>setDel(r._id)} className="p-1.5 rounded text-slate-400 hover:text-red-400" style={{background:'rgba(239,68,68,0.08)'}}><Trash2 size={13}/></button>
      </div>
    )},
  ];

  const csvRows = expenses.map(e=>[e.date, e.category, e.description, e.paidBy||'', e.amount]);

  return (
    <div className="p-6 space-y-5 fade-in" ref={printRef}>

      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 style={{fontSize:22,fontWeight:800,color:'#0f172a',letterSpacing:'-0.02em'}}>Expenses</h1>
          <p style={{fontSize:12,color:'#475569',marginTop:2,fontWeight:500}}>{expenses.length} records · Total ₹{fmt(totalAmt)}</p>
        </div>
        <div className="flex gap-3 flex-wrap">
          <PageToolbar printRef={printRef} title="Expenses" columns={['Date','Category','Description','Paid By','Amount']} rows={csvRows} onRefresh={load} supportImport={false} supportJSON={false}/>
          <button onClick={openAdd} className="btn-primary flex items-center gap-2"><Plus size={15}/> Add Expense</button>
        </div>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="card" style={{borderLeft:'3px solid #dc2626'}}>
          <div style={{fontSize:11,fontWeight:700,color:'#64748b',letterSpacing:'0.06em',marginBottom:4}}>TOTAL EXPENSES</div>
          <div style={{fontSize:24,fontWeight:900,color:'#dc2626'}}>₹{fmt(totalAmt)}</div>
          <div style={{fontSize:11,color:'#94a3b8',marginTop:2}}>{filterMonth ? MONTHS_LIST.find(m=>m.value===filterMonth)?.label : 'All'} {filterYear}</div>
        </div>
        <div className="card" style={{borderLeft:'3px solid #6366f1'}}>
          <div style={{fontSize:11,fontWeight:700,color:'#64748b',letterSpacing:'0.06em',marginBottom:4}}>ENTRIES</div>
          <div style={{fontSize:24,fontWeight:900,color:'#4f46e5'}}>{expenses.length}</div>
          <div style={{fontSize:11,color:'#94a3b8',marginTop:2}}>Expense records</div>
        </div>
        <div className="card" style={{borderLeft:'3px solid #f59e0b'}}>
          <div style={{fontSize:11,fontWeight:700,color:'#64748b',letterSpacing:'0.06em',marginBottom:4}}>LARGEST EXPENSE</div>
          <div style={{fontSize:24,fontWeight:900,color:'#d97706'}}>₹{fmt(expenses.length?Math.max(...expenses.map(e=>Number(e.amount||0))):0)}</div>
          <div style={{fontSize:11,color:'#94a3b8',marginTop:2}}>Single transaction</div>
        </div>
        <div className="card" style={{borderLeft:'3px solid #059669'}}>
          <div style={{fontSize:11,fontWeight:700,color:'#64748b',letterSpacing:'0.06em',marginBottom:4}}>TOP CATEGORY</div>
          <div style={{fontSize:15,fontWeight:800,color:'#047857',marginTop:4}}>{catBreakdown[0]?.cat || '—'}</div>
          <div style={{fontSize:11,color:'#94a3b8',marginTop:2}}>{catBreakdown[0] ? `₹${fmt(catBreakdown[0].total)}` : 'No data'}</div>
        </div>
      </div>

      {/* Category breakdown bar */}
      {catBreakdown.length > 0 && (
        <div className="card">
          <div style={{fontSize:12,fontWeight:700,color:'#334155',marginBottom:12,letterSpacing:'0.04em'}}>CATEGORY BREAKDOWN</div>
          <div className="space-y-2">
            {catBreakdown.slice(0,6).map(({cat,total}) => (
              <div key={cat}>
                <div style={{display:'flex',justifyContent:'space-between',marginBottom:4}}>
                  <span style={{fontSize:12,fontWeight:600,color:CAT_COLORS[cat]||'#64748b'}}>{cat}</span>
                  <span style={{fontSize:12,fontWeight:700,color:'#1e293b'}}>₹{fmt(total)} <span style={{color:'#94a3b8',fontWeight:500}}>({totalAmt>0?((total/totalAmt)*100).toFixed(1):0}%)</span></span>
                </div>
                <div style={{height:7,background:'#f1f5f9',borderRadius:99,overflow:'hidden'}}>
                  <div style={{height:'100%',width:`${totalAmt>0?(total/totalAmt)*100:0}%`,background:CAT_COLORS[cat]||'#64748b',borderRadius:99,transition:'width 0.6s ease'}}/>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="flex gap-3 flex-wrap items-center">
        <select value={filterMonth} onChange={e=>setFilterMonth(Number(e.target.value))}
          className="select-filter">
          <option value="">All Months</option>
          {MONTHS_LIST.map(m=><option key={m.value} value={m.value}>{m.label}</option>)}
        </select>
        <select value={filterYear} onChange={e=>setFilterYear(Number(e.target.value))}
          className="select-filter">
          {YEARS_LIST.map(y=><option key={y} value={y}>{y}</option>)}
        </select>
        <select value={filterCat} onChange={e=>setFilterCat(e.target.value)}
          className="select-filter" style={{minWidth:160}}>
          <option value="">All Categories</option>
          {CATEGORIES.map(c=><option key={c} value={c}>{c}</option>)}
        </select>
        {(filterCat) && (
          <button onClick={()=>setFilterCat('')} style={{fontSize:12,color:'#f87171',fontWeight:600,background:'rgba(239,68,68,0.1)',border:'none',borderRadius:7,padding:'6px 12px',cursor:'pointer'}}>✕ Clear</button>
        )}
      </div>

      <DataTable columns={columns} data={expenses} loading={loading} emptyMessage="No expenses found"/>

      {/* Add / Edit Modal */}
      {modal && ReactDOM.createPortal(
        <div onClick={()=>setModal(false)} style={{position:'fixed',inset:0,zIndex:9999,display:'flex',alignItems:'center',justifyContent:'center',background:'rgba(15,23,42,0.6)'}}>
          <div onClick={e=>e.stopPropagation()} style={{width:'100%',maxWidth:520,margin:'0 16px',borderRadius:18,overflow:'hidden',boxShadow:'0 25px 60px rgba(0,0,0,0.4)',display:'flex',flexDirection:'column',maxHeight:'92vh',background:'#fff'}}>
            {/* Header */}
            <div style={{background:'linear-gradient(135deg,#dc2626,#b91c1c)',padding:'18px 24px',display:'flex',alignItems:'center',justifyContent:'space-between',flexShrink:0}}>
              <div style={{display:'flex',alignItems:'center',gap:12}}>
                <div style={{width:38,height:38,borderRadius:10,background:'rgba(255,255,255,0.2)',display:'flex',alignItems:'center',justifyContent:'center'}}>
                  <TrendingDown size={19} color="#fff"/>
                </div>
                <div>
                  <div style={{fontWeight:800,color:'#fff',fontSize:15}}>{editId?'Edit Expense':'Add Expense'}</div>
                  <div style={{color:'#fca5a5',fontSize:11,marginTop:1}}>Record a school expenditure</div>
                </div>
              </div>
              <button onClick={()=>setModal(false)} style={{width:32,height:32,borderRadius:8,border:'none',background:'rgba(255,255,255,0.18)',cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'center'}}>
                <X size={15} color="#fff"/>
              </button>
            </div>
            {/* Form */}
            <form onSubmit={submit} style={{overflowY:'auto',flex:1,padding:'24px',display:'grid',gap:16,background:'#f8fafc'}}>
              <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:14}}>
                <div>
                  <label style={{display:'block',fontSize:11,fontWeight:700,color:'#334155',marginBottom:6}}>Date *</label>
                  <input type="date" value={form.date} onChange={set('date')} required
                    style={{background:'#fff',border:'1.5px solid #e2e8f0',color:'#1e293b',borderRadius:8,padding:'9px 12px',width:'100%',fontSize:13,outline:'none'}}/>
                </div>
                <div>
                  <label style={{display:'block',fontSize:11,fontWeight:700,color:'#334155',marginBottom:6}}>Category *</label>
                  <select value={form.category} onChange={set('category')} required
                    style={{background:'#fff',border:'1.5px solid #e2e8f0',color:'#1e293b',borderRadius:8,padding:'9px 12px',width:'100%',fontSize:13,outline:'none'}}>
                    {CATEGORIES.map(c=><option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <label style={{display:'block',fontSize:11,fontWeight:700,color:'#334155',marginBottom:6}}>Description *</label>
                <input value={form.description} onChange={set('description')} required placeholder="e.g. April electricity bill"
                  style={{background:'#fff',border:'1.5px solid #e2e8f0',color:'#1e293b',borderRadius:8,padding:'9px 12px',width:'100%',fontSize:13,outline:'none'}}/>
              </div>
              <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:14}}>
                <div>
                  <label style={{display:'block',fontSize:11,fontWeight:700,color:'#334155',marginBottom:6}}>Amount (₹) *</label>
                  <input type="number" min="1" value={form.amount} onChange={set('amount')} required placeholder="0"
                    style={{background:'#fff',border:'1.5px solid #e2e8f0',color:'#dc2626',borderRadius:8,padding:'9px 12px',width:'100%',fontSize:14,fontWeight:700,outline:'none'}}/>
                </div>
                <div>
                  <label style={{display:'block',fontSize:11,fontWeight:700,color:'#334155',marginBottom:6}}>Paid By</label>
                  <input value={form.paidBy} onChange={set('paidBy')} placeholder="e.g. Principal"
                    style={{background:'#fff',border:'1.5px solid #e2e8f0',color:'#1e293b',borderRadius:8,padding:'9px 12px',width:'100%',fontSize:13,outline:'none'}}/>
                </div>
              </div>
              <div>
                <label style={{display:'block',fontSize:11,fontWeight:700,color:'#334155',marginBottom:6}}>Notes (optional)</label>
                <input value={form.notes} onChange={set('notes')} placeholder="Any additional details..."
                  style={{background:'#fff',border:'1.5px solid #e2e8f0',color:'#1e293b',borderRadius:8,padding:'9px 12px',width:'100%',fontSize:13,outline:'none'}}/>
              </div>
              <div style={{display:'flex',gap:10,justifyContent:'flex-end',paddingTop:4,borderTop:'1px solid #e2e8f0'}}>
                <button type="button" onClick={()=>setModal(false)} style={{padding:'9px 20px',borderRadius:8,border:'1.5px solid #cbd5e1',background:'#fff',color:'#475569',fontWeight:600,fontSize:13,cursor:'pointer'}}>Cancel</button>
                <button type="submit" style={{padding:'9px 24px',borderRadius:8,border:'none',background:'linear-gradient(135deg,#dc2626,#b91c1c)',color:'#fff',fontWeight:700,fontSize:13,cursor:'pointer'}}>
                  {editId?'Save Changes':'Add Expense'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      <ConfirmModal open={!!del} title="Delete Expense" message="Permanently delete this expense record?" onConfirm={handleDelete} onCancel={()=>setDel(null)}/>
    </div>
  );
}
