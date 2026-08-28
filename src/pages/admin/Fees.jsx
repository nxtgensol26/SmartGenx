import React, { useEffect, useState, useRef } from 'react';
import ReactDOM from 'react-dom';
import { Plus, X, Receipt, Trash2, AlertCircle, IndianRupee, Printer, Eye, ChevronDown, ChevronRight, User, CheckCircle2, MessageCircle, RotateCcw } from 'lucide-react';
import api from '../../api';
import toast from 'react-hot-toast';
import DataTable from '../../components/DataTable';
import ConfirmModal from '../../components/ConfirmModal';
import ImportModal from '../../components/ImportModal';
import PageToolbar from '../../components/PageToolbar';
import { getSchoolName } from '../../utils/schoolProfile';
import { formatDate } from '../../utils/date';

const EMPTY_COLLECT = { studentId: '', studentName: '', class: '', feeType: 'Tuition Fee', paidAmount: '', concession: '', paidDate: new Date().toISOString().slice(0,10), mode: 'cash', remark: '', paymentDetails: {} };
const EMPTY_RECEIPT = { amount: '', mode: 'cash', remark: '', paidDate: new Date().toISOString().slice(0,10), paymentDetails: {} };
const EMPTY_PREV = { studentId: '', studentName: '', class: '', previousYear: (new Date().getFullYear()-1)+'-'+new Date().getFullYear(), feeType: 'Previous Year Dues', totalDue: '', note: '' };

const MODAL_OVERLAY = { position:'fixed',inset:0,zIndex:9999,display:'flex',alignItems:'center',justifyContent:'center',background:'rgba(10,12,30,0.75)' };
const MODAL_BOX = { width:'100%',maxWidth:560,margin:'0 16px',borderRadius:16,overflow:'hidden',boxShadow:'0 25px 60px rgba(0,0,0,0.5)',display:'flex',flexDirection:'column',maxHeight:'92vh',background:'#ffffff' };
const WIDE_BOX  = { width:'100%',maxWidth:900,margin:'0 16px',borderRadius:16,overflow:'hidden',boxShadow:'0 25px 60px rgba(0,0,0,0.5)',display:'flex',flexDirection:'column',maxHeight:'92vh',background:'#ffffff' };

const TABS = ['Current Fees', 'Previous Year Dues', 'Collected Fees'];

// Dynamic payment-method fields (section 4). Cash needs nothing extra; every
// other mode has mandatory method-specific fields, matching the backend's
// REQUIRED_PAYMENT_FIELDS in backend/routes/fees.js.
const PAYMENT_FIELDS = {
  cash: [],
  upi: [
    { key: 'transactionId', label: 'Transaction ID', type: 'text' },
  ],
  online: [ // labeled "Card" in the UI
    { key: 'transactionId', label: 'Transaction ID', type: 'text' },
    { key: 'bankName', label: 'Bank Name', type: 'text' },
  ],
  cheque: [
    { key: 'chequeNumber', label: 'Cheque Number', type: 'text' },
    { key: 'bankName', label: 'Bank Name', type: 'text' },
    { key: 'branchName', label: 'Branch Name', type: 'text' },
    { key: 'chequeDate', label: 'Cheque Date', type: 'date' },
  ],
  dd: [
    { key: 'chequeNumber', label: 'DD Number', type: 'text' },
    { key: 'bankName', label: 'Bank Name', type: 'text' },
    { key: 'branchName', label: 'Branch Name', type: 'text' },
    { key: 'chequeDate', label: 'DD Date', type: 'date' },
  ],
};

const missingPaymentFields = (mode, details) => (PAYMENT_FIELDS[mode] || [])
  .filter(f => !details?.[f.key] || !String(details[f.key]).trim())
  .map(f => f.label);

// Renders only the fields relevant to the selected payment mode — hides
// everything else, per the "dynamic form" requirement.
function PaymentDetailFields({ mode, values, onChange }) {
  const fields = PAYMENT_FIELDS[mode] || [];
  if (!fields.length) return null;
  return (
    <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:12 }}>
      {fields.map(f => (
        <div key={f.key} style={fields.length % 2 === 1 && f === fields[fields.length-1] ? { gridColumn:'1/-1' } : undefined}>
          <label style={{ display:'block', fontSize:11, fontWeight:700, color:'#1e293b', marginBottom:6 }}>{f.label} *</label>
          <input
            type={f.type}
            value={values?.[f.key] || ''}
            onChange={e => onChange(f.key, e.target.value)}
            required
            style={{ background:'#fff', border:'1.5px solid #e2e8f0', color:'#1e293b', borderRadius:8, padding:'9px 12px', width:'100%', fontSize:13, outline:'none' }}
          />
        </div>
      ))}
    </div>
  );
}

export default function AdminFees() {
  const [tab, setTab] = useState(0);
  const [fees, setFees] = useState([]);
  const [prevFees, setPrevFees] = useState([]);
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [collectModal, setCollectModal] = useState(false);
  const [prevModal, setPrevModal] = useState(false);
  const [receiptModal, setReceiptModal] = useState(null);
  const [collectForm, setCollectForm] = useState(EMPTY_COLLECT);
  const [prevForm, setPrevForm] = useState(EMPTY_PREV);
  const [receipt, setReceipt] = useState(EMPTY_RECEIPT);
  const [del, setDel] = useState(null);
  const [importData, setImportData] = useState(null);
  const [importFile, setImportFile] = useState('');
  const [filter, setFilter] = useState({ status: '', class: '' });
  const [collectedFilter, setCollectedFilter] = useState({ class: '', fromDate: '', toDate: '' });
  const [studentFeeSummary, setStudentFeeSummary] = useState(null);
  const [receiptPreview, setReceiptPreview] = useState(null);
  const [sendingWA, setSendingWA] = useState(false);
  // student all-time fee history popup
  const [sHistory, setSHistory] = useState(null); // { studentId, studentName, studentClass, fees:[], loading }
  const [expandedHist, setExpandedHist] = useState(null); // fee._id whose receipts are expanded
  const printRef = useRef();
  const receiptRef = useRef();

  const showReceipt = (data) => {
    setReceiptPreview({ ...data, receiptNo: data.receiptNo || `RCP-${Date.now()}`, schoolName: getSchoolName() });
  };

  const sendWhatsAppReceipt = async () => {
    if (!receiptPreview?.feeId) { toast.error('Cannot send — missing fee reference'); return; }
    setSendingWA(true);
    try {
      await api.post(`/fees/${receiptPreview.feeId}/whatsapp-receipt`, {
        amount: receiptPreview.amount,
        mode: receiptPreview.mode,
        paidDate: receiptPreview.paidDate,
        receiptNo: receiptPreview.receiptNo,
      });
      toast.success('Receipt sent via WhatsApp');
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to send WhatsApp receipt');
    } finally { setSendingWA(false); }
  };

  const openStudentHistory = async (studentId, studentName, studentClass) => {
    setSHistory({ studentId, studentName, studentClass, fees: [], loading: true });
    setExpandedHist(null);
    try {
      const r = await api.get('/fees', { params: { studentId } });
      setSHistory({ studentId, studentName, studentClass, fees: r.data || [], loading: false });
    } catch {
      setSHistory(h => ({ ...h, fees: [], loading: false }));
    }
  };

  const doPrint = () => {
    const el = receiptRef.current;
    if (!el) return;
    const html = `<!DOCTYPE html><html><head><title>Fee Receipt</title>
    <style>
      *{box-sizing:border-box;margin:0;padding:0;}
      body{font-family:'Segoe UI',Arial,sans-serif;background:#fff;color:#1e293b;padding:32px;}
      .receipt{max-width:520px;margin:0 auto;padding:32px;border:2px solid #e2e8f0;}
      .header{text-align:center;border-bottom:3px double #6366f1;padding-bottom:16px;margin-bottom:20px;}
      .school{font-size:22px;font-weight:900;color:#3730a3;letter-spacing:-0.02em;}
      .subtitle{font-size:12px;color:#64748b;margin-top:2px;}
      .receipt-title{font-size:13px;font-weight:700;background:#6366f1;color:#fff;display:inline-block;padding:3px 16px;border-radius:99px;margin-top:10px;letter-spacing:0.06em;}
      .meta{display:flex;justify-content:space-between;font-size:12px;color:#475569;margin-bottom:20px;}
      .meta span{font-weight:600;color:#1e293b;}
      table{width:100%;border-collapse:collapse;margin-bottom:20px;}
      th{background:#f1f5f9;padding:8px 12px;text-align:left;font-size:11px;font-weight:700;color:#475569;text-transform:uppercase;letter-spacing:0.05em;border:1px solid #e2e8f0;}
      td{padding:10px 12px;font-size:13px;border:1px solid #e2e8f0;color:#1e293b;}
      .amt td{font-weight:900;font-size:16px;color:#16a34a;}
      .footer{text-align:center;font-size:11px;color:#94a3b8;border-top:1px solid #e2e8f0;padding-top:14px;margin-top:8px;}
      .stamp{display:inline-block;border:3px solid #16a34a;border-radius:8px;padding:4px 20px;color:#16a34a;font-weight:900;font-size:20px;letter-spacing:0.1em;transform:rotate(-8deg);margin:12px 0;}
      .sign{margin-top:32px;display:flex;justify-content:space-between;font-size:11px;color:#475569;}
    </style></head><body><div class="receipt">${el.innerHTML}</div></body></html>`;
    const iframe = document.createElement('iframe');
    iframe.style.cssText = 'position:fixed;top:-9999px;left:-9999px;width:800px;height:600px;border:none;';
    document.body.appendChild(iframe);
    iframe.contentDocument.open();
    iframe.contentDocument.write(html);
    iframe.contentDocument.close();
    iframe.contentWindow.focus();
    setTimeout(() => {
      iframe.contentWindow.print();
      setTimeout(() => document.body.removeChild(iframe), 2000);
    }, 400);
  };

  const load = () => {
    setLoading(true);
    const params = {};
    if (filter.status) params.status = filter.status;
    if (filter.class)  params.class  = filter.class;
    Promise.all([
      api.get('/fees', { params }),
      api.get('/students'),
    ]).then(([f, s]) => {
      const all = f.data;
      setFees(all.filter(r => r.term !== 'Previous Year'));
      setPrevFees(all.filter(r => r.term === 'Previous Year'));
      setStudents(s.data);
    }).catch(() => toast.error('Load failed')).finally(() => setLoading(false));
  };
  useEffect(load, [filter]);

  const setC  = (k) => (e) => setCollectForm(f => ({ ...f, [k]: e.target.value }));
  const setP = (k) => (e) => setPrevForm(f => ({ ...f, [k]: e.target.value }));

  const submitCollect = async (e) => {
    e.preventDefault();
    const missing = missingPaymentFields(collectForm.mode, collectForm.paymentDetails);
    if (missing.length) return toast.error(`Required for this payment method: ${missing.join(', ')}`);
    try {
      const concAmt = Number(collectForm.concession) || 0;
      const paidAmt = Number(collectForm.paidAmount) || 0;
      const totalDueAmt = studentFeeSummary ? studentFeeSummary.totalOutstanding : paidAmt + concAmt;
      const payload = {
        studentId: collectForm.studentId,
        studentName: collectForm.studentName,
        class: collectForm.class,
        term: 'Payment',
        feeType: collectForm.feeType,
        totalDue: totalDueAmt,
        totalPaid: paidAmt,
        balance: Math.max(0, totalDueAmt - concAmt - paidAmt),
        concession: concAmt,
        status: paidAmt >= (totalDueAmt - concAmt) ? 'paid' : 'partial',
        paidDate: collectForm.paidDate,
        mode: collectForm.mode,
        remark: collectForm.remark,
        paymentDetails: collectForm.paymentDetails,
      };
      const res = await api.post('/fees', payload);
      toast.success('Payment recorded!');
      setCollectModal(false);
      showReceipt({
        feeId: res.data?._id,
        studentName: collectForm.studentName,
        studentClass: collectForm.class,
        feeType: collectForm.feeType,
        totalDue: studentFeeSummary?.totalOutstanding,
        concession: concAmt,
        amount: paidAmt,
        mode: collectForm.mode,
        paidDate: collectForm.paidDate,
        remark: collectForm.remark,
        receiptNo: res.data?._id ? `RCP-${res.data._id.slice(-6).toUpperCase()}` : undefined,
      });
      setCollectForm(EMPTY_COLLECT);
      setStudentFeeSummary(null);
      load();
    } catch (err) { toast.error(err.response?.data?.error || 'Save failed'); }
  };

  const submitPrev = async (e) => {
    e.preventDefault();
    try {
      const payload = { ...prevForm, isPreviousYear: true, term: 'Previous Year', balance: Number(prevForm.totalDue), concession: 0 };
      await api.post('/fees', payload);
      toast.success('Previous year due added'); setPrevModal(false); load();
    } catch (err) { toast.error(err.response?.data?.error || 'Save failed'); }
  };

  const handleReceipt = async (e) => {
    e.preventDefault();
    const missing = missingPaymentFields(receipt.mode, receipt.paymentDetails);
    if (missing.length) return toast.error(`Required for this payment method: ${missing.join(', ')}`);
    try {
      const feeRow = [...fees, ...prevFees].find(f => f._id === receiptModal);
      await api.post(`/fees/${receiptModal}/receipt`, receipt);
      toast.success('Payment recorded!');
      showReceipt({
        feeId: receiptModal,
        studentName: feeRow?.studentName,
        studentClass: feeRow?.class,
        feeType: feeRow?.feeType || feeRow?.term,
        amount: receipt.amount,
        mode: receipt.mode,
        paidDate: receipt.paidDate,
        remark: receipt.remark,
        receiptNo: `RCP-${receiptModal.slice(-6).toUpperCase()}`,
      });
      setReceiptModal(null); setReceipt(EMPTY_RECEIPT); load();
    } catch (err) { toast.error(err.response?.data?.error || 'Failed'); }
  };

  const reversePayment = async (feeId, receiptNo) => {
    if (!window.confirm('Reverse this payment? This cannot be undone.')) return;
    try {
      await api.post(`/fees/${feeId}/receipts/${receiptNo}/reverse`);
      toast.success('Payment reversed');
      load();
    } catch (err) { toast.error(err.response?.data?.error || 'Failed to reverse payment'); }
  };

  const setR = (k) => (e) => setReceipt(r => ({ ...r, [k]: e.target.value }));
  const setReceiptDetail = (k, v) => setReceipt(r => ({ ...r, paymentDetails: { ...r.paymentDetails, [k]: v } }));
  const setCollectDetail = (k, v) => setCollectForm(f => ({ ...f, paymentDetails: { ...f.paymentDetails, [k]: v } }));

  const statusBadge = (s) => {
    if (s === 'paid')    return <span className="badge-green">Paid</span>;
    if (s === 'partial') return <span className="badge-yellow">Partial</span>;
    return <span className="badge-red">Unpaid</span>;
  };

  const studentCell = (r) => (
    <button onClick={() => openStudentHistory(r.studentId || r.student_id, r.studentName, r.class)}
      style={{ display:'flex', alignItems:'center', gap:6, background:'none', border:'none', cursor:'pointer', padding:0, textAlign:'left' }}>
      <span style={{ color:'#a5b4fc', fontWeight:700, fontSize:13 }}>{r.studentName}</span>
      <Eye size={12} color="#6366f1" style={{ opacity:0.6, flexShrink:0 }}/>
    </button>
  );

  const baseColumns = [
    { label: '#', key: 'i', render: (_, i) => i+1, sortable:false },
    { label: 'Student', accessor: 'studentName', render: r => studentCell(r) },
    { label: 'Class',   accessor: 'class' },
    { label: 'Term',    accessor: 'term' },
    { label: 'Due',     accessor: 'totalDue',  render: r => `₹${Number(r.totalDue||0).toLocaleString('en-IN')}` },
    { label: 'Paid',    accessor: 'totalPaid', render: r => `₹${Number(r.totalPaid||0).toLocaleString('en-IN')}` },
    { label: 'Balance', accessor: 'balance',   render: r => <span style={{ color:r.balance>0?'#f87171':'#4ade80', fontWeight:700 }}>₹{Number(r.balance||0).toLocaleString('en-IN')}</span> },
    { label: 'Due Date',accessor: 'dueDate',   render: r => formatDate(r.dueDate) },
    { label: 'Status',  accessor: 'status',    render: r => statusBadge(r.status) },
    {
      label: 'Actions', key:'a', sortable:false,
      render: r => (
        <div className="flex gap-1">
          <button onClick={() => setReceiptModal(r._id)} title="Add Payment" className="p-1.5 rounded text-slate-400 hover:text-brand" style={{ background:'rgba(99,102,241,0.1)' }}><Receipt size={13}/></button>
          <button onClick={() => setDel(r._id)} className="p-1.5 rounded text-slate-400 hover:text-red-400" style={{ background:'rgba(239,68,68,0.08)' }}><Trash2 size={13}/></button>
        </div>
      ),
    },
  ];

  const prevColumns = [
    { label: '#', key:'i', render:(_,i)=>i+1, sortable:false },
    { label: 'Student',       accessor: 'studentName', render: r => studentCell(r) },
    { label: 'Class',         accessor: 'class' },
    { label: 'Academic Year', accessor: 'previousYear' },
    { label: 'Total Due',     accessor: 'totalDue',  render: r => <span style={{ color:'#f87171', fontWeight:700 }}>₹{Number(r.totalDue||0).toLocaleString('en-IN')}</span> },
    { label: 'Paid',          accessor: 'totalPaid', render: r => `₹${Number(r.totalPaid||0).toLocaleString('en-IN')}` },
    { label: 'Balance',       accessor: 'balance',   render: r => <span style={{ color:r.balance>0?'#f87171':'#4ade80', fontWeight:700 }}>₹{Number(r.balance||0).toLocaleString('en-IN')}</span> },
    { label: 'Status',        accessor: 'status',    render: r => statusBadge(r.status) },
    {
      label:'Actions', key:'a', sortable:false,
      render: r => (
        <div className="flex gap-1">
          <button onClick={() => setReceiptModal(r._id)} title="Record Payment" className="p-1.5 rounded text-slate-400 hover:text-brand" style={{ background:'rgba(99,102,241,0.1)' }}><Receipt size={13}/></button>
          <button onClick={() => setDel(r._id)} className="p-1.5 rounded text-slate-400 hover:text-red-400" style={{ background:'rgba(239,68,68,0.08)' }}><Trash2 size={13}/></button>
        </div>
      ),
    },
  ];

  const csvRows = fees.map(f => [f.studentName, f.class, f.term, f.totalDue, f.totalPaid||0, f.balance||0, f.status]);
  const totalPrev = prevFees.reduce((acc, f) => acc + (f.balance||0), 0);

  // Flatten every fee record's receipts into individual payment rows for the
  // "Collected Fees" report — one row per receipt, not per fee record.
  const collectedRows = [...fees, ...prevFees]
    .flatMap(f => (f.receipts || []).map(r => ({
      feeId: f._id,
      receiptNo: r.receiptNo,
      date: r.paidOn,
      studentName: f.studentName,
      admissionNo: students.find(s => s._id === (f.studentId || f.student_id))?.admissionNo || '—',
      class: f.class,
      amount: r.amount,
      mode: r.mode,
      paidFor: f.term === 'Previous Year' ? 'Previous' : 'Current',
    })))
    .filter(r => {
      if (collectedFilter.class && r.class !== collectedFilter.class) return false;
      if (collectedFilter.fromDate && new Date(r.date) < new Date(collectedFilter.fromDate)) return false;
      if (collectedFilter.toDate && new Date(r.date) > new Date(`${collectedFilter.toDate}T23:59:59`)) return false;
      return true;
    })
    .sort((a, b) => new Date(b.date) - new Date(a.date));

  const totalCollected = collectedRows.reduce((sum, r) => sum + Number(r.amount || 0), 0);

  const collectedColumns = [
    { label: 'Date Paid',    accessor: 'date',       render: r => formatDate(r.date) },
    { label: 'Student',      accessor: 'studentName' },
    { label: 'Adm No',       accessor: 'admissionNo' },
    { label: 'Class',        accessor: 'class' },
    { label: 'Amount Paid',  accessor: 'amount',     render: r => <span style={{ color:'#16a34a', fontWeight:700 }}>₹{Number(r.amount||0).toLocaleString('en-IN')}</span> },
    { label: 'Mode',         accessor: 'mode',       render: r => (r.mode || '').toUpperCase() },
    { label: 'Paid For',     accessor: 'paidFor',    render: r => <span className={r.paidFor === 'Current' ? 'badge-blue' : 'badge-yellow'}>{r.paidFor}</span> },
    { label: 'Receipt No',   accessor: 'receiptNo' },
    {
      label: 'Action', key: 'a', sortable: false,
      render: r => (
        <button onClick={() => reversePayment(r.feeId, r.receiptNo)}
          style={{ display:'flex', alignItems:'center', gap:4, padding:'5px 10px', borderRadius:6, border:'1px solid rgba(239,68,68,0.3)', background:'rgba(239,68,68,0.08)', color:'#dc2626', fontSize:11, fontWeight:700, cursor:'pointer' }}>
          <RotateCcw size={11}/> Reverse
        </button>
      ),
    },
  ];

  return (
    <div className="p-6 space-y-5 fade-in" ref={printRef}>
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 style={{ fontSize:22, fontWeight:800, color:'#1e293b', letterSpacing:'-0.02em' }}>Fee Management</h1>
          <p style={{ fontSize:12, color:'#64748b', marginTop:2 }}>{fees.length} current records · {prevFees.length} previous year dues</p>
        </div>
        <div className="flex gap-3 flex-wrap">
          <PageToolbar printRef={printRef} title="Fees" columns={['Student','Class','Term','Due','Paid','Balance','Status']} rows={csvRows} onRefresh={load} requiredColumns={['studentName','class','term','totalDue']} templateColumns={['studentName','class','term','totalDue','totalPaid','status']} onImport={(d,n) => { setImportData(d); setImportFile(n); }} />
          {tab === 0
            ? <button onClick={() => { setCollectForm(EMPTY_COLLECT); setStudentFeeSummary(null); setCollectModal(true); }} className="btn-primary flex items-center gap-2"><IndianRupee size={15}/> Pay Fees</button>
            : tab === 1
            ? <button onClick={() => setPrevModal(true)} className="btn-primary flex items-center gap-2"><Plus size={15}/> Add Previous Due</button>
            : null
          }
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-2" style={{ borderBottom:'1px solid rgba(99,102,241,0.12)', paddingBottom:12 }}>
        {TABS.map((t, i) => (
          <button key={t} onClick={() => setTab(i)}
            className={`tab-btn ${tab===i?'active':''}`}>
            {t}
            {i===1 && prevFees.length > 0 && (
              <span style={{ marginLeft:6, background:'rgba(239,68,68,0.2)', color:'#f87171', borderRadius:99, padding:'1px 7px', fontSize:10, fontWeight:700 }}>
                {prevFees.length}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Previous Year Summary Banner */}
      {tab===1 && totalPrev > 0 && (
        <div className="flex items-center gap-3 p-4 rounded-xl" style={{ background:'rgba(239,68,68,0.08)', border:'1px solid rgba(239,68,68,0.2)' }}>
          <AlertCircle size={18} style={{ color:'#f87171', flexShrink:0 }} />
          <div>
            <div style={{ fontSize:13, fontWeight:700, color:'#fca5a5' }}>Total Outstanding Previous Year Dues</div>
            <div style={{ fontSize:20, fontWeight:900, color:'#f87171' }}>₹{totalPrev.toLocaleString()}</div>
          </div>
          <div style={{ marginLeft:'auto', fontSize:11, color:'#64748b' }}>Automatically carried from last year on promotion</div>
        </div>
      )}

      {/* Filters (only current) */}
      {tab===0 && (
        <div className="flex gap-3 flex-wrap">
          <select className="input w-40" value={filter.status} onChange={e => setFilter(f => ({ ...f, status:e.target.value }))}>
            <option value="">All Status</option><option value="unpaid">Unpaid</option><option value="partial">Partial</option><option value="paid">Paid</option>
          </select>
          <input className="input w-36" placeholder="Filter by class" value={filter.class} onChange={e => setFilter(f => ({ ...f, class:e.target.value }))}/>
        </div>
      )}

      {/* Filters + summary (Collected Fees) */}
      {tab===2 && (
        <>
          <div className="flex gap-3 flex-wrap items-end">
            <div>
              <label style={{ display:'block', fontSize:11, fontWeight:700, color:'#475569', marginBottom:4 }}>Class</label>
              <select className="input w-36" value={collectedFilter.class} onChange={e => setCollectedFilter(f => ({ ...f, class:e.target.value }))}>
                <option value="">All Classes</option>
                {[...new Set(students.map(s => s.class).filter(Boolean))].sort().map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label style={{ display:'block', fontSize:11, fontWeight:700, color:'#475569', marginBottom:4 }}>From Date</label>
              <input type="date" className="input w-40" value={collectedFilter.fromDate} onChange={e => setCollectedFilter(f => ({ ...f, fromDate:e.target.value }))}/>
            </div>
            <div>
              <label style={{ display:'block', fontSize:11, fontWeight:700, color:'#475569', marginBottom:4 }}>To Date</label>
              <input type="date" className="input w-40" value={collectedFilter.toDate} onChange={e => setCollectedFilter(f => ({ ...f, toDate:e.target.value }))}/>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="card">
              <div style={{ fontSize:11, fontWeight:700, color:'#64748b', letterSpacing:'0.04em' }}>TOTAL COLLECTED</div>
              <div style={{ fontSize:24, fontWeight:900, color:'#16a34a', marginTop:6 }}>₹{totalCollected.toLocaleString('en-IN')}</div>
            </div>
            <div className="card">
              <div style={{ fontSize:11, fontWeight:700, color:'#64748b', letterSpacing:'0.04em' }}>NO. OF PAYMENTS</div>
              <div style={{ fontSize:24, fontWeight:900, color:'#1e293b', marginTop:6 }}>{collectedRows.length}</div>
            </div>
          </div>
        </>
      )}

      <DataTable
        columns={tab===0 ? baseColumns : tab===1 ? prevColumns : collectedColumns}
        data={tab===0 ? fees : tab===1 ? prevFees : collectedRows}
        loading={loading}
        emptyMessage={tab===0 ? "No fee records found" : tab===1 ? "No previous year dues recorded" : "No payments collected yet"}
      />

      {/* Collect Fees Modal */}
      {collectModal && ReactDOM.createPortal(
        <div onClick={() => setCollectModal(false)} style={MODAL_OVERLAY}>
          <div onClick={e => e.stopPropagation()} style={collectForm.studentId ? WIDE_BOX : MODAL_BOX}>
            {/* Header */}
            <div style={{background:'linear-gradient(135deg,#0f766e,#0891b2)',padding:'16px 24px',display:'flex',alignItems:'center',justifyContent:'space-between',flexShrink:0}}>
              <div style={{display:'flex',alignItems:'center',gap:12}}>
                <div style={{width:38,height:38,borderRadius:10,background:'rgba(255,255,255,0.18)',display:'flex',alignItems:'center',justifyContent:'center'}}>
                  <IndianRupee size={19} color="#fff"/>
                </div>
                <div>
                  <div style={{fontWeight:800,color:'#fff',fontSize:15}}>Pay Fees</div>
                  <div style={{color:'#99f6e4',fontSize:11,marginTop:1}}>
                    {collectForm.studentName ? `Student: ${collectForm.studentName} — Class ${collectForm.class}` : 'Select a student to begin'}
                  </div>
                </div>
              </div>
              <button onClick={() => { setCollectModal(false); setStudentFeeSummary(null); }} style={{width:32,height:32,borderRadius:8,border:'none',background:'rgba(255,255,255,0.15)',cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'center'}}>
                <X size={15} color="#fff"/>
              </button>
            </div>

            {/* Body — 2 panel when student selected, single column otherwise */}
            <div style={{display:'flex',flex:1,overflow:'hidden'}}>

              {/* ── LEFT PANEL: Transaction History (only when student selected) ── */}
              {collectForm.studentId && (
                <div style={{width:340,flexShrink:0,display:'flex',flexDirection:'column',borderRight:'1px solid #e2e8f0',background:'#f8fafc',overflow:'hidden'}}>
                  {/* Summary strip */}
                  <div style={{background:'#0284c7',padding:'10px 16px',flexShrink:0}}>
                    <div style={{display:'flex',justifyContent:'space-between',alignItems:'center'}}>
                      <span style={{fontSize:12,fontWeight:700,color:'#fff'}}>Fee Summary</span>
                      <span style={{fontSize:11,color:'#bae6fd'}}>Class {collectForm.class}</span>
                    </div>
                    {studentFeeSummary && (<>
                      <div style={{display:'flex',justifyContent:'space-between',fontSize:11,color:'#e0f2fe',marginTop:4}}>
                        <span>Total Due</span>
                        <span style={{fontWeight:700}}>₹{(studentFeeSummary.totalDue||0).toLocaleString('en-IN')}</span>
                      </div>
                      {(studentFeeSummary.prevRows?.length > 0 || studentFeeSummary.prevDuesOnRecord > 0) && (
                        <div style={{display:'flex',justifyContent:'space-between',fontSize:11,color:'#fca5a5',marginTop:2}}>
                          <span>⚠️ Prev Year Outstanding</span>
                          <span style={{fontWeight:700}}>₹{((studentFeeSummary.prevRows||[]).reduce((a,r)=>a+(Number(r.balance)||0),0)+(studentFeeSummary.prevDuesOnRecord||0)).toLocaleString('en-IN')}</span>
                        </div>
                      )}
                      {studentFeeSummary.totalPaid > 0 && (
                        <div style={{display:'flex',justifyContent:'space-between',fontSize:11,color:'#6ee7b7',marginTop:2}}>
                          <span>Already Paid</span>
                          <span style={{fontWeight:700}}>₹{(studentFeeSummary.totalPaid||0).toLocaleString('en-IN')}</span>
                        </div>
                      )}
                      <div style={{display:'flex',justifyContent:'space-between',fontSize:13,fontWeight:800,color:'#fff',marginTop:6,paddingTop:6,borderTop:'1px solid rgba(255,255,255,0.25)'}}>
                        <span>Outstanding</span>
                        <span>₹{(studentFeeSummary.totalOutstanding||0).toLocaleString('en-IN')}</span>
                      </div>
                    </>)}
                  </div>

                  {/* Transaction History list */}
                  <div style={{flex:1,overflowY:'auto',padding:'0'}}>
                    <div style={{padding:'8px 16px 4px',fontSize:10,fontWeight:700,color:'#94a3b8',letterSpacing:'0.08em',background:'#f1f5f9',borderBottom:'1px solid #e2e8f0',display:'flex',alignItems:'center',gap:6}}>
                      <Receipt size={11}/>
                      TRANSACTION HISTORY
                      <span style={{marginLeft:'auto',color:'#64748b',fontWeight:600}}>{(studentFeeSummary?.allRows||[]).length} records</span>
                    </div>

                    {studentFeeSummary?.allRows?.length === 0 && (
                      <div style={{padding:'24px 16px',textAlign:'center',fontSize:12,color:'#94a3b8'}}>No fee records yet for this student.</div>
                    )}

                    {(studentFeeSummary?.allRows||[]).map((r, i) => {
                      const isPrev = r.term === 'Previous Year';
                      const sc = r.status==='paid'?'#16a34a':r.status==='partial'?'#b45309':'#dc2626';
                      const sb = r.status==='paid'?'#f0fdf4':r.status==='partial'?'#fef9c3':'#fef2f2';
                      return (
                        <div key={r._id||i} style={{padding:'10px 16px',borderBottom:'1px solid #f1f5f9',background:isPrev?'#fff8f8':i%2===0?'#fff':'#f8fafc'}}>
                          {/* Row header */}
                          <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',gap:6}}>
                            <div>
                              <div style={{display:'flex',alignItems:'center',gap:4,flexWrap:'wrap',marginBottom:2}}>
                                {isPrev && <span style={{fontSize:9,fontWeight:700,color:'#dc2626',background:'#fee2e2',padding:'1px 6px',borderRadius:99}}>PREV YEAR</span>}
                                <span style={{fontSize:9,fontWeight:700,color:sc,background:sb,padding:'1px 6px',borderRadius:99,textTransform:'uppercase'}}>{r.status||'unpaid'}</span>
                              </div>
                              <div style={{fontSize:12,fontWeight:700,color:'#1e293b'}}>{r.feeType||'Fee'}</div>
                              {r.term && r.term!=='Payment' && r.term!=='Previous Year' && (
                                <div style={{fontSize:10,color:'#64748b'}}>{r.term}</div>
                              )}
                              {r.dueDate && <div style={{fontSize:10,color:'#94a3b8'}}>Due: {formatDate(r.dueDate)}</div>}
                            </div>
                            <div style={{textAlign:'right',flexShrink:0}}>
                              <div style={{fontSize:11,color:'#94a3b8'}}>Due: ₹{Number(r.totalDue||0).toLocaleString('en-IN')}</div>
                              <div style={{fontSize:11,color:'#16a34a'}}>Paid: ₹{Number(r.totalPaid||0).toLocaleString('en-IN')}</div>
                              <div style={{fontSize:12,fontWeight:800,color:Number(r.balance||0)>0?'#dc2626':'#16a34a'}}>Bal: ₹{Number(r.balance||0).toLocaleString('en-IN')}</div>
                            </div>
                          </div>
                          {/* Receipt sub-rows */}
                          {r.receipts?.length > 0 && (
                            <div style={{marginTop:6,paddingLeft:8,borderLeft:`2px solid ${isPrev?'#fca5a5':'#6ee7b7'}`}}>
                              {r.receipts.map((rc,j) => (
                                <div key={j} style={{display:'flex',justifyContent:'space-between',fontSize:10,color:'#475569',padding:'2px 0',gap:4}}>
                                  <span style={{overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>
                                    🧾 {rc.receiptNo} · {(rc.mode||'cash').toUpperCase()}
                                    {rc.paidOn && <span style={{color:'#94a3b8'}}> · {formatDate(rc.paidOn)}</span>}
                                  </span>
                                  <span style={{fontWeight:700,color:'#16a34a',flexShrink:0}}>₹{Number(rc.amount||0).toLocaleString('en-IN')}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}

                    {/* Prev dues on record warning */}
                    {(studentFeeSummary?.prevDuesOnRecord||0) > 0 && (
                      <div style={{margin:12,padding:'8px 12px',background:'#fef9c3',border:'1px solid #fde68a',borderRadius:8,fontSize:11,color:'#92400e'}}>
                        ⚠️ ₹{(studentFeeSummary.prevDuesOnRecord||0).toLocaleString('en-IN')} from promotion not yet added as a fee entry.
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* ── RIGHT PANEL: Payment Form ── */}
              <div style={{flex:1,overflowY:'auto',background:'#f1f5f9',padding:'20px 24px'}}>
            <form onSubmit={submitCollect} style={{display:'grid',gap:16}}>
                {/* Student Select */}
                <div>
                  <label style={{display:'block',fontSize:11,fontWeight:700,color:'#1e293b',marginBottom:6}}>Student *</label>
                  <select value={collectForm.studentId} onChange={e => {
                    const s = students.find(st => st._id === e.target.value);
                    const sId = e.target.value;
                    setCollectForm(f => ({ ...f, studentId: sId, studentName: s?.name||'', class: s?.class||'', concession: '', paidAmount: '' }));
                    if (sId) {
                      const currentRows = fees.filter(r => r.studentId === sId || r.student_id === sId);
                      const prevRows    = prevFees.filter(r => r.studentId === sId || r.student_id === sId);
                      const allRows     = [...prevRows, ...currentRows];
                      const prevDuesOnRecord = prevRows.length === 0 ? Number(s?.previousDues || s?.previous_dues || 0) : 0;
                      const prevOutstanding  = prevRows.reduce((a, r) => a + (Number(r.balance) || 0), 0);
                      const currOutstanding  = currentRows.reduce((a, r) => a + (Number(r.balance) || 0), 0);
                      const totalOutstanding = currOutstanding + prevOutstanding + prevDuesOnRecord;
                      const totalDue         = allRows.reduce((a, r) => a + (Number(r.totalDue) || 0), 0) + prevDuesOnRecord;
                      const totalPaid        = allRows.reduce((a, r) => a + (Number(r.totalPaid) || 0), 0);
                      const totalConcession  = allRows.reduce((a, r) => a + (Number(r.concession) || 0), 0);
                      setStudentFeeSummary({ totalDue, totalPaid, totalConcession, totalOutstanding, prevDuesOnRecord, prevRows, currentRows, allRows });
                      setCollectForm(f => ({ ...f, studentId: sId, studentName: s?.name||'', class: s?.class||'', paidAmount: String(totalOutstanding || ''), concession: '' }));
                    } else {
                      setStudentFeeSummary(null);
                    }
                  }} required style={{background:'#fff',border:'1.5px solid #e2e8f0',color:'#1e293b',borderRadius:8,padding:'9px 12px',width:'100%',fontSize:13,outline:'none'}}>
                    <option value="">Select student</option>
                    {students.map(s => <option key={s._id} value={s._id}>{s.name} — Class {s.class}{s.section?'-'+s.section:''}</option>)}
                  </select>
                </div>

                {/* Concession + Net Payable (right panel only, when student selected) */}
                {collectForm.studentName && studentFeeSummary && (
                  <div style={{borderRadius:10,overflow:'hidden',border:'1.5px solid #bae6fd'}}>
                    <div style={{background:'#f0f9ff',padding:'12px 14px',display:'grid',gap:8}}>
                      {(studentFeeSummary.totalDue > 0 || studentFeeSummary.prevDuesOnRecord > 0) ? (<>
                        <div style={{display:'flex',justifyContent:'space-between',fontSize:13,color:'#1e293b',fontWeight:600}}>
                          <span>Total Outstanding</span>
                          <span style={{color:'#dc2626',fontWeight:800}}>₹{(studentFeeSummary.totalOutstanding||0).toLocaleString('en-IN')}</span>
                        </div>
                        <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',fontSize:12,color:'#475569',paddingTop:6,borderTop:'1px dashed #bae6fd'}}>
                          <span>Concession (this payment)</span>
                          <div style={{display:'flex',alignItems:'center',gap:4}}>
                            <span style={{color:'#b45309',fontWeight:700}}>- ₹</span>
                            <input type="number" min="0" value={collectForm.concession}
                              onChange={e => {
                                const conc = Number(e.target.value)||0;
                                const net = Math.max(0, (studentFeeSummary?.totalOutstanding||0) - conc);
                                setCollectForm(f => ({ ...f, concession: e.target.value, paidAmount: String(net) }));
                              }}
                              placeholder="0"
                              style={{width:90,padding:'4px 8px',borderRadius:6,border:'1.5px solid #7dd3fc',fontSize:12,color:'#b45309',fontWeight:700,outline:'none',background:'#fff',textAlign:'right'}}/>
                          </div>
                        </div>
                        <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',background:'#0284c7',borderRadius:8,padding:'10px 12px'}}>
                          <span style={{fontSize:13,fontWeight:700,color:'#fff'}}>Net Payable</span>
                          <span style={{fontSize:18,fontWeight:900,color:'#fff'}}>
                            ₹{Math.max(0,(studentFeeSummary.totalOutstanding||0)-(Number(collectForm.concession)||0)).toLocaleString('en-IN')}
                          </span>
                        </div>
                      </>) : (
                        <div style={{fontSize:12,color:'#0369a1',textAlign:'center',padding:'4px 0'}}>No outstanding fees — entering a fresh payment.</div>
                      )}
                    </div>
                  </div>
                )}

                <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:12}}>
                  <div>
                    <label style={{display:'block',fontSize:11,fontWeight:700,color:'#1e293b',marginBottom:6}}>Fee Type *</label>
                    <select value={collectForm.feeType} onChange={setC('feeType')} style={{background:'#fff',border:'1.5px solid #e2e8f0',color:'#1e293b',borderRadius:8,padding:'9px 12px',width:'100%',fontSize:13,outline:'none'}}>
                      {['Tuition Fee','Transport Fee','Library Fee','Lab Fee','Sports Fee','Annual Fee','Hostel Fee','Exam Fee','Other'].map(t=><option key={t}>{t}</option>)}
                    </select>
                  </div>
                  <div>
                    <label style={{display:'block',fontSize:11,fontWeight:700,color:'#1e293b',marginBottom:6}}>Amount Paying (₹) *</label>
                    <input type="number" min="1" value={collectForm.paidAmount} onChange={setC('paidAmount')} required placeholder="0"
                      style={{background:'#fff',border:'1.5px solid #e2e8f0',color:'#1e293b',borderRadius:8,padding:'9px 12px',width:'100%',fontSize:13,outline:'none'}}/>
                  </div>
                  <div>
                    <label style={{display:'block',fontSize:11,fontWeight:700,color:'#1e293b',marginBottom:6}}>Payment Date *</label>
                    <input type="date" value={collectForm.paidDate} onChange={setC('paidDate')} required
                      style={{background:'#fff',border:'1.5px solid #e2e8f0',color:'#1e293b',borderRadius:8,padding:'9px 12px',width:'100%',fontSize:13,outline:'none'}}/>
                  </div>
                  <div>
                    <label style={{display:'block',fontSize:11,fontWeight:700,color:'#1e293b',marginBottom:6}}>Payment Mode</label>
                    <select value={collectForm.mode} onChange={e => setCollectForm(f => ({ ...f, mode: e.target.value, paymentDetails: {} }))} style={{background:'#fff',border:'1.5px solid #e2e8f0',color:'#1e293b',borderRadius:8,padding:'9px 12px',width:'100%',fontSize:13,outline:'none'}}>
                      <option value="cash">Cash</option><option value="upi">UPI</option><option value="online">Card</option><option value="cheque">Cheque</option><option value="dd">DD</option>
                    </select>
                  </div>
                </div>
                <PaymentDetailFields mode={collectForm.mode} values={collectForm.paymentDetails} onChange={setCollectDetail} />
                <div>
                  <label style={{display:'block',fontSize:11,fontWeight:700,color:'#1e293b',marginBottom:6}}>Remark (optional)</label>
                  <input value={collectForm.remark} onChange={setC('remark')} placeholder="e.g. April tuition payment"
                    style={{background:'#fff',border:'1.5px solid #e2e8f0',color:'#1e293b',borderRadius:8,padding:'9px 12px',width:'100%',fontSize:13,outline:'none'}}/>
                </div>
                <div style={{display:'flex',gap:10,justifyContent:'flex-end',paddingTop:8,borderTop:'1px solid #e2e8f0'}}>
                  <button type="button" onClick={() => setCollectModal(false)}
                    style={{padding:'9px 20px',borderRadius:8,border:'1.5px solid #cbd5e1',background:'#fff',color:'#475569',fontWeight:600,fontSize:13,cursor:'pointer'}}>Cancel</button>
                  <button type="submit"
                    style={{padding:'9px 24px',borderRadius:8,border:'none',background:'#0f766e',color:'#fff',fontWeight:700,fontSize:13,cursor:'pointer',display:'flex',alignItems:'center',gap:6}}>
                    <Printer size={14}/> Pay &amp; Print Receipt</button>
                </div>
              </form>
            </div>{/* end right panel */}
          </div>{/* end 2-panel flex row */}
        </div>{/* end WIDE_BOX */}
      </div>,
      document.body
    )}

    {/* Add Previous Year Due Modal */}
      {prevModal && ReactDOM.createPortal(
        <div onClick={() => setPrevModal(false)} style={MODAL_OVERLAY}>
          <div onClick={e => e.stopPropagation()} style={{...MODAL_BOX, background:'#1e2044'}}>
            <div style={{padding:'18px 24px',display:'flex',alignItems:'center',justifyContent:'space-between',borderBottom:'1px solid rgba(255,255,255,0.1)'}}>
              <div>
                <div style={{fontWeight:700,color:'#1e293b',fontSize:15}}>Add Previous Year Due</div>
                <div style={{fontSize:11,color:'#475569',marginTop:2}}>Record unpaid fee carried from previous academic year</div>
              </div>
              <button onClick={() => setPrevModal(false)} style={{background:'none',border:'none',cursor:'pointer',color:'#475569'}}><X size={18}/></button>
            </div>
            <form onSubmit={submitPrev} style={{padding:'20px 24px',display:'grid',gap:14}}>
              <div>
                <label style={{display:'block',fontSize:11,fontWeight:700,color:'#475569',marginBottom:6}}>Student *</label>
                <select className="input" value={prevForm.studentId} onChange={e => {
                  const s = students.find(st => st._id===e.target.value);
                  setPrevForm(f => ({ ...f, studentId:e.target.value, studentName:s?.name||'', class:s?.class||'' }));
                }} required>
                  <option value="">Select promoted student</option>
                  {students.map(s => <option key={s._id} value={s._id}>{s.name} — Class {s.class}</option>)}
                </select>
              </div>
              <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:12}}>
                <div><label style={{display:'block',fontSize:11,fontWeight:700,color:'#475569',marginBottom:6}}>Previous Academic Year</label><input className="input" value={prevForm.previousYear} onChange={setP('previousYear')} placeholder="2024-2025"/></div>
                <div><label style={{display:'block',fontSize:11,fontWeight:700,color:'#475569',marginBottom:6}}>Fee Type</label><input className="input" value={prevForm.feeType} onChange={setP('feeType')}/></div>
                <div style={{gridColumn:'1/-1'}}><label style={{display:'block',fontSize:11,fontWeight:700,color:'#475569',marginBottom:6}}>Outstanding Amount (₹) *</label><input className="input" type="number" value={prevForm.totalDue} onChange={setP('totalDue')} required/></div>
              </div>
              <div><label style={{display:'block',fontSize:11,fontWeight:700,color:'#475569',marginBottom:6}}>Note (optional)</label><input className="input" value={prevForm.note} onChange={setP('note')} placeholder="e.g. Carried from Class 9 promotion"/></div>
              <div style={{display:'flex',gap:10,justifyContent:'flex-end'}}>
                <button type="button" onClick={() => setPrevModal(false)} className="btn-secondary">Cancel</button>
                <button type="submit" style={{padding:'9px 24px',borderRadius:10,border:'none',background:'linear-gradient(135deg,#ef4444,#b91c1c)',color:'#fff',fontWeight:700,fontSize:13,cursor:'pointer'}}>Add Due</button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Receipt Modal */}
      {receiptModal && ReactDOM.createPortal(
        <div onClick={() => setReceiptModal(null)} style={MODAL_OVERLAY}>
          <div onClick={e => e.stopPropagation()} style={{...MODAL_BOX, maxWidth:420}}>
            <div style={{background:'#6366f1',padding:'18px 24px',display:'flex',alignItems:'center',justifyContent:'space-between'}}>
              <div style={{fontWeight:700,color:'#fff',fontSize:15}}>Record Payment</div>
              <button onClick={() => setReceiptModal(null)} style={{background:'rgba(255,255,255,0.18)',border:'none',borderRadius:8,width:32,height:32,cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'center'}}><X size={15} color="#fff"/></button>
            </div>
            <form onSubmit={handleReceipt} style={{padding:'20px 24px',display:'grid',gap:14,background:'#f1f5f9'}}>
              <div><label style={{display:'block',fontSize:11,fontWeight:700,color:'#1e293b',marginBottom:6}}>Amount (₹) *</label><input style={{background:'#fff',border:'1.5px solid #e2e8f0',color:'#1e293b',borderRadius:8,padding:'9px 12px',width:'100%',fontSize:13,outline:'none'}} type="number" value={receipt.amount} onChange={setR('amount')} required/></div>
              <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:12}}>
                <div><label style={{display:'block',fontSize:11,fontWeight:700,color:'#1e293b',marginBottom:6}}>Mode</label>
                  <select style={{background:'#fff',border:'1.5px solid #e2e8f0',color:'#1e293b',borderRadius:8,padding:'9px 12px',width:'100%',fontSize:13,outline:'none'}} value={receipt.mode} onChange={e => setReceipt(r => ({ ...r, mode: e.target.value, paymentDetails: {} }))}>
                    <option value="cash">Cash</option><option value="upi">UPI</option><option value="online">Card</option><option value="cheque">Cheque</option><option value="dd">DD</option>
                  </select>
                </div>
                <div><label style={{display:'block',fontSize:11,fontWeight:700,color:'#1e293b',marginBottom:6}}>Paid Date</label>
                  <input type="date" style={{background:'#fff',border:'1.5px solid #e2e8f0',color:'#1e293b',borderRadius:8,padding:'9px 12px',width:'100%',fontSize:13,outline:'none'}} value={receipt.paidDate} onChange={setR('paidDate')}/>
                </div>
              </div>
              <PaymentDetailFields mode={receipt.mode} values={receipt.paymentDetails} onChange={setReceiptDetail} />
              <div><label style={{display:'block',fontSize:11,fontWeight:700,color:'#1e293b',marginBottom:6}}>Remark</label><input style={{background:'#fff',border:'1.5px solid #e2e8f0',color:'#1e293b',borderRadius:8,padding:'9px 12px',width:'100%',fontSize:13,outline:'none'}} value={receipt.remark} onChange={setR('remark')}/></div>
              <div style={{display:'flex',gap:10,justifyContent:'flex-end'}}>
                <button type="button" onClick={() => setReceiptModal(null)} style={{padding:'9px 20px',borderRadius:8,border:'1.5px solid #cbd5e1',background:'#fff',color:'#475569',fontWeight:600,fontSize:13,cursor:'pointer'}}>Cancel</button>
                <button type="submit" style={{padding:'9px 24px',borderRadius:8,border:'none',background:'#6366f1',color:'#fff',fontWeight:700,fontSize:13,cursor:'pointer',display:'flex',alignItems:'center',gap:6}}><Printer size={14}/> Pay &amp; Print Receipt</button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      <ImportModal open={!!importData} data={importData} fileName={importFile} expectedColumns={['studentName','class','term','totalDue']} onConfirm={() => { toast.info('Import processed'); setImportData(null); }} onClose={() => setImportData(null)} />
      <ConfirmModal open={!!del} title="Delete Fee Record" message="This will permanently delete this fee record." onConfirm={async () => { await api.delete(`/fees/${del}`); setDel(null); load(); toast.success('Deleted'); }} onCancel={() => setDel(null)} />

      {/* ── Receipt Preview Modal ── */}
      {receiptPreview && ReactDOM.createPortal(
        <div style={{...MODAL_OVERLAY, zIndex:10000, alignItems:'center'}}>
          <div style={{width:'100%',maxWidth:560,margin:'0 16px',borderRadius:16,overflow:'hidden',boxShadow:'0 25px 60px rgba(0,0,0,0.6)',display:'flex',flexDirection:'column',maxHeight:'95vh',background:'#fff'}}>
            {/* Modal toolbar */}
            <div style={{background:'#1e293b',padding:'12px 20px',display:'flex',alignItems:'center',justifyContent:'space-between',flexShrink:0, flexWrap:'wrap', gap:8}}>
              <div style={{display:'flex',alignItems:'center',gap:10}}>
                <CheckCircle2 size={18} color="#4ade80"/>
                <span style={{color:'#e0e7ff',fontWeight:700,fontSize:14}}>Payment Successful</span>
                <span style={{color:'#64748b',fontSize:12}}>{receiptPreview.receiptNo}</span>
              </div>
              <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
                <button onClick={doPrint}
                  style={{display:'flex',alignItems:'center',gap:6,padding:'7px 16px',borderRadius:8,border:'none',background:'#6366f1',color:'#fff',fontWeight:700,fontSize:13,cursor:'pointer'}}>
                  <Printer size={14}/> Print Receipt
                </button>
                <button onClick={sendWhatsAppReceipt} disabled={sendingWA}
                  style={{display:'flex',alignItems:'center',gap:6,padding:'7px 16px',borderRadius:8,border:'none',background:'#16a34a',color:'#fff',fontWeight:700,fontSize:13,cursor:'pointer',opacity:sendingWA?0.7:1}}>
                  <MessageCircle size={14}/> {sendingWA ? 'Sending…' : 'Send Receipt on WhatsApp'}
                </button>
                <button onClick={() => setReceiptPreview(null)}
                  style={{width:32,height:32,borderRadius:8,border:'none',background:'rgba(255,255,255,0.1)',cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'center'}}>
                  <X size={15} color="#94a3b8"/>
                </button>
              </div>
            </div>

            {/* Receipt content (visible + used for print) */}
            <div style={{overflowY:'auto',flex:1,background:'#f8fafc',padding:'24px',display:'flex',justifyContent:'center'}}>
              <div ref={receiptRef} style={{width:'100%',maxWidth:480,background:'#fff',borderRadius:10,border:'2px solid #e2e8f0',padding:'28px',fontFamily:"'Segoe UI',Arial,sans-serif",color:'#1e293b'}}>
                {/* Header */}
                <div style={{textAlign:'center',borderBottom:'3px double #6366f1',paddingBottom:14,marginBottom:18}}>
                  <div style={{fontSize:20,fontWeight:900,color:'#3730a3',letterSpacing:'-0.02em'}}>{receiptPreview.schoolName}</div>
                  <div style={{fontSize:11,color:'#64748b',marginTop:2}}>School Management System — SmartGenX</div>
                  <div style={{display:'inline-block',marginTop:8,background:'#6366f1',color:'#fff',fontWeight:700,fontSize:11,padding:'3px 14px',borderRadius:99,letterSpacing:'0.06em'}}>FEE RECEIPT</div>
                </div>
                {/* Meta */}
                <div style={{display:'flex',justifyContent:'space-between',fontSize:12,color:'#475569',marginBottom:18}}>
                  <span>Receipt No: <strong style={{color:'#1e293b'}}>{receiptPreview.receiptNo}</strong></span>
                  <span>Date: <strong style={{color:'#1e293b'}}>{formatDate(receiptPreview.paidDate || new Date())}</strong></span>
                </div>
                {/* Table */}
                <table style={{width:'100%',borderCollapse:'collapse',marginBottom:18,fontSize:13}}>
                  <thead>
                    <tr style={{background:'#f1f5f9'}}>
                      <th style={{padding:'8px 12px',textAlign:'left',fontWeight:700,color:'#475569',fontSize:11,textTransform:'uppercase',letterSpacing:'0.05em',border:'1px solid #e2e8f0'}}>Particulars</th>
                      <th style={{padding:'8px 12px',textAlign:'left',fontWeight:700,color:'#475569',fontSize:11,textTransform:'uppercase',letterSpacing:'0.05em',border:'1px solid #e2e8f0'}}>Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr><td style={{padding:'9px 12px',border:'1px solid #e2e8f0'}}>Student Name</td><td style={{padding:'9px 12px',border:'1px solid #e2e8f0',fontWeight:700}}>{receiptPreview.studentName || '—'}</td></tr>
                    <tr style={{background:'#f8fafc'}}><td style={{padding:'9px 12px',border:'1px solid #e2e8f0'}}>Class</td><td style={{padding:'9px 12px',border:'1px solid #e2e8f0'}}>{receiptPreview.studentClass || '—'}</td></tr>
                    <tr><td style={{padding:'9px 12px',border:'1px solid #e2e8f0'}}>Fee Type</td><td style={{padding:'9px 12px',border:'1px solid #e2e8f0'}}>{receiptPreview.feeType || 'Fee Payment'}</td></tr>
                    <tr style={{background:'#f8fafc'}}><td style={{padding:'9px 12px',border:'1px solid #e2e8f0'}}>Payment Mode</td><td style={{padding:'9px 12px',border:'1px solid #e2e8f0'}}>{(receiptPreview.mode||'cash').toUpperCase()}</td></tr>
                    {receiptPreview.remark && <tr><td style={{padding:'9px 12px',border:'1px solid #e2e8f0'}}>Remark</td><td style={{padding:'9px 12px',border:'1px solid #e2e8f0'}}>{receiptPreview.remark}</td></tr>}
                    {receiptPreview.totalDue > 0 && <tr style={{background:'#f8fafc'}}><td style={{padding:'9px 12px',border:'1px solid #e2e8f0'}}>Total Fee Due</td><td style={{padding:'9px 12px',border:'1px solid #e2e8f0'}}>₹{Number(receiptPreview.totalDue).toLocaleString('en-IN')}</td></tr>}
                    {receiptPreview.concession > 0 && <tr><td style={{padding:'9px 12px',border:'1px solid #e2e8f0'}}>Concession</td><td style={{padding:'9px 12px',border:'1px solid #e2e8f0',color:'#b45309',fontWeight:600}}>- ₹{Number(receiptPreview.concession).toLocaleString('en-IN')}</td></tr>}
                    {receiptPreview.totalDue > 0 && receiptPreview.concession > 0 && <tr style={{background:'#f8fafc'}}><td style={{padding:'9px 12px',border:'1px solid #e2e8f0',fontWeight:700}}>Net Payable</td><td style={{padding:'9px 12px',border:'1px solid #e2e8f0',fontWeight:700}}>₹{(Number(receiptPreview.totalDue)-Number(receiptPreview.concession)).toLocaleString('en-IN')}</td></tr>}
                    <tr style={{background:'#f0fdf4'}}><td style={{padding:'10px 12px',border:'1px solid #e2e8f0',fontWeight:900,fontSize:15,color:'#16a34a'}}>Amount Paid</td><td style={{padding:'10px 12px',border:'1px solid #e2e8f0',fontWeight:900,fontSize:15,color:'#16a34a'}}>₹{Number(receiptPreview.amount).toLocaleString('en-IN')}</td></tr>
                  </tbody>
                </table>
                {/* Stamp */}
                <div style={{textAlign:'center',margin:'4px 0 16px'}}>
                  <span style={{display:'inline-block',border:'3px solid #16a34a',borderRadius:8,padding:'4px 20px',color:'#16a34a',fontWeight:900,fontSize:18,letterSpacing:'0.1em',transform:'rotate(-8deg)'}}>PAID</span>
                </div>
                {/* Signatures */}
                <div style={{display:'flex',justifyContent:'space-between',marginTop:28,fontSize:11,color:'#64748b'}}>
                  <div>Student / Parent Signature<br/><br/><span style={{borderTop:'1px solid #94a3b8',display:'block',width:150,marginTop:4}}></span></div>
                  <div style={{textAlign:'right'}}>Authorised Signatory<br/><br/><span style={{borderTop:'1px solid #94a3b8',display:'block',width:150,marginTop:4}}></span></div>
                </div>
                {/* Footer */}
                <div style={{textAlign:'center',fontSize:10,color:'#94a3b8',borderTop:'1px solid #e2e8f0',paddingTop:12,marginTop:16}}>
                  Computer-generated receipt · No signature required if printed<br/>Powered by SmartGenX · NxtGenSol
                </div>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* ══ Student All-Time Fee History Popup ══ */}
      {sHistory && ReactDOM.createPortal(
        <div onClick={() => setSHistory(null)}
          style={{ position:'fixed', inset:0, zIndex:10001, display:'flex', alignItems:'center', justifyContent:'center', background:'rgba(5,8,20,0.82)' }}>
          <div onClick={e => e.stopPropagation()}
            style={{ width:'100%', maxWidth:820, margin:'0 16px', borderRadius:18, overflow:'hidden', boxShadow:'0 30px 80px rgba(0,0,0,0.7)', display:'flex', flexDirection:'column', maxHeight:'92vh', background:'#0f172a' }}>

            {/* Header */}
            <div style={{ background:'linear-gradient(135deg,#1e3a8a,#4f46e5)', padding:'16px 24px', display:'flex', alignItems:'center', gap:14, flexShrink:0 }}>
              <div style={{ width:44, height:44, borderRadius:'50%', background:'rgba(255,255,255,0.15)', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
                <User size={22} color="#fff"/>
              </div>
              <div style={{ flex:1 }}>
                <div style={{ fontWeight:800, color:'#fff', fontSize:16 }}>{sHistory.studentName}</div>
                <div style={{ color:'#bfdbfe', fontSize:12, marginTop:2 }}>
                  Current Class {sHistory.studentClass || '—'} &nbsp;·&nbsp; All-time fee history
                </div>
              </div>
              <button onClick={() => setSHistory(null)}
                style={{ width:34, height:34, borderRadius:9, border:'none', background:'rgba(255,255,255,0.15)', cursor:'pointer', display:'flex', alignItems:'center', justifyContent:'center' }}>
                <X size={15} color="#fff"/>
              </button>
            </div>

            {/* Loading */}
            {sHistory.loading && (
              <div style={{ textAlign:'center', padding:'48px', color:'#6366f1', fontSize:14 }}>
                Loading fee records…
              </div>
            )}

            {/* No records */}
            {!sHistory.loading && sHistory.fees.length === 0 && (
              <div style={{ textAlign:'center', padding:'48px 24px', color:'#475569' }}>
                <IndianRupee size={36} style={{ margin:'0 auto 12px', opacity:0.3 }}/>
                <div style={{ fontSize:14, fontWeight:600, color:'#64748b' }}>No fee records found for this student</div>
              </div>
            )}

            {/* Content — grouped by class */}
            {!sHistory.loading && sHistory.fees.length > 0 && (() => {
              // group fees by class
              const groups = {};
              sHistory.fees.forEach(f => {
                const cls = f.class || 'Unknown';
                if (!groups[cls]) groups[cls] = [];
                groups[cls].push(f);
              });
              const sortedClasses = Object.keys(groups).sort((a,b) => Number(a)-Number(b) || a.localeCompare(b));

              // grand totals
              const gt = sHistory.fees.reduce((a, f) => ({
                due:  a.due  + Number(f.totalDue  ||0),
                paid: a.paid + Number(f.totalPaid ||0),
                conc: a.conc + Number(f.concession||0),
                bal:  a.bal  + Number(f.balance   ||0),
              }), { due:0, paid:0, conc:0, bal:0 });

              const fmt = n => Number(n||0).toLocaleString('en-IN');

              return (
                <div style={{ display:'flex', flexDirection:'column', flex:1, overflow:'hidden' }}>

                  {/* Scrollable body */}
                  <div style={{ flex:1, overflowY:'auto' }}>
                    {sortedClasses.map(cls => {
                      const rows = groups[cls];
                      const isPrevGroup = rows.every(r => r.term === 'Previous Year');
                      const clsTotals = rows.reduce((a,f) => ({
                        due:  a.due  + Number(f.totalDue  ||0),
                        paid: a.paid + Number(f.totalPaid ||0),
                        bal:  a.bal  + Number(f.balance   ||0),
                      }), { due:0, paid:0, bal:0 });

                      return (
                        <div key={cls}>
                          {/* Class group header */}
                          <div style={{ padding:'10px 24px', background:'#1e293b', display:'flex', alignItems:'center', gap:10, borderBottom:'1px solid rgba(255,255,255,0.08)', position:'sticky', top:0, zIndex:1 }}>
                            <span style={{ fontSize:11, fontWeight:800, color:'#fff', background: isPrevGroup ? '#7f1d1d' : '#1d4ed8', padding:'3px 12px', borderRadius:99 }}>
                              {isPrevGroup ? '⚠ PREV YEAR' : `CLASS ${cls}`}
                            </span>
                            <span style={{ fontSize:11, color:'#64748b' }}>{rows.length} record{rows.length!==1?'s':''}</span>
                            <span style={{ marginLeft:'auto', fontSize:11, color:'#4ade80', fontWeight:700 }}>Paid ₹{fmt(clsTotals.paid)}</span>
                            <span style={{ fontSize:11, color: clsTotals.bal>0?'#f87171':'#4ade80', fontWeight:700 }}>Bal ₹{fmt(clsTotals.bal)}</span>
                          </div>

                          {/* Fee rows inside this class */}
                          {rows.map((fee, idx) => {
                            const sc = fee.status==='paid'?'#16a34a':fee.status==='partial'?'#b45309':'#dc2626';
                            const sb = fee.status==='paid'?'#f0fdf4':fee.status==='partial'?'#fef9c3':'#fef2f2';
                            const isOpen = expandedHist === fee._id;
                            const hasR = fee.receipts?.length > 0;

                            return (
                              <div key={fee._id||idx} style={{ borderBottom:'1px solid rgba(255,255,255,0.05)', background: idx%2===0?'transparent':'rgba(255,255,255,0.015)' }}>
                                {/* Fee row — click anywhere to expand */}
                                <div onClick={() => setExpandedHist(isOpen ? null : fee._id)}
                                  style={{ padding:'12px 24px', display:'flex', alignItems:'flex-start', gap:12, cursor:'pointer' }}>
                                  {/* Expand chevron */}
                                  <div style={{ marginTop:3, flexShrink:0, color:'#6366f1' }}>
                                    {isOpen ? <ChevronDown size={14}/> : <ChevronRight size={14}/>}
                                  </div>
                                  <div style={{ flex:1 }}>
                                    <div style={{ display:'flex', alignItems:'center', gap:6, marginBottom:4, flexWrap:'wrap' }}>
                                      <span style={{ fontSize:10, fontWeight:700, color:sc, background:sb, padding:'2px 8px', borderRadius:99, textTransform:'uppercase' }}>{fee.status||'unpaid'}</span>
                                      {fee.term && fee.term!=='Payment' && fee.term!=='Previous Year' && (
                                        <span style={{ fontSize:10, fontWeight:700, color:'#818cf8', background:'rgba(99,102,241,0.15)', padding:'2px 8px', borderRadius:99 }}>{fee.term}</span>
                                      )}
                                      {hasR && (
                                        <span style={{ fontSize:10, fontWeight:700, color:'#4ade80', background:'rgba(74,222,128,0.15)', padding:'2px 8px', borderRadius:99 }}>
                                          {fee.receipts.length} receipt{fee.receipts.length!==1?'s':''}
                                        </span>
                                      )}
                                    </div>
                                    <div style={{ fontSize:13, fontWeight:700, color:'#e2e8f0' }}>{fee.feeType || 'Fee'}</div>
                                    {fee.dueDate && <div style={{ fontSize:11, color:'#475569', marginTop:2 }}>Due: {formatDate(fee.dueDate)}</div>}
                                  </div>
                                  <div style={{ textAlign:'right', flexShrink:0 }}>
                                    <div style={{ fontSize:12, color:'#94a3b8' }}>Due: <strong style={{ color:'#e2e8f0' }}>₹{fmt(fee.totalDue)}</strong></div>
                                    {Number(fee.concession)>0 && <div style={{ fontSize:11, color:'#fbbf24' }}>Concession: ₹{fmt(fee.concession)}</div>}
                                    <div style={{ fontSize:11, color:'#4ade80' }}>Paid: ₹{fmt(fee.totalPaid)}</div>
                                    <div style={{ fontSize:13, fontWeight:800, color:Number(fee.balance)>0?'#f87171':'#4ade80' }}>Bal: ₹{fmt(fee.balance)}</div>
                                  </div>
                                </div>

                                {/* Expanded receipts panel */}
                                {isOpen && (
                                  <div style={{ background:'rgba(0,0,0,0.3)', borderTop:'1px solid rgba(255,255,255,0.07)' }}>
                                    {!hasR ? (
                                      <div style={{ padding:'12px 24px 12px 40px', fontSize:12, color:'#475569', fontStyle:'italic' }}>
                                        No payment receipts recorded for this entry.
                                      </div>
                                    ) : (<>
                                      <div style={{ display:'grid', gridTemplateColumns:'1fr 110px 80px 100px', padding:'7px 24px 7px 40px', fontSize:10, fontWeight:700, color:'#475569', letterSpacing:'0.06em', borderBottom:'1px solid rgba(255,255,255,0.07)' }}>
                                        <span>RECEIPT NO</span><span style={{textAlign:'center'}}>DATE</span><span style={{textAlign:'center'}}>MODE</span><span style={{textAlign:'right'}}>AMOUNT</span>
                                      </div>
                                      {fee.receipts.map((rc,j) => (
                                        <div key={j} style={{ display:'grid', gridTemplateColumns:'1fr 110px 80px 100px', padding:'8px 24px 8px 40px', fontSize:12, borderBottom:'1px solid rgba(255,255,255,0.04)', alignItems:'center' }}>
                                          <span style={{ color:'#a5b4fc', fontWeight:600 }}>🧾 {rc.receiptNo||`#${j+1}`}</span>
                                          <span style={{ color:'#64748b', textAlign:'center' }}>{formatDate(rc.paidOn)}</span>
                                          <span style={{ color:'#94a3b8', textAlign:'center', textTransform:'uppercase', fontSize:11 }}>{rc.mode||'cash'}</span>
                                          <span style={{ color:'#4ade80', fontWeight:800, textAlign:'right' }}>₹{fmt(rc.amount)}</span>
                                        </div>
                                      ))}
                                      <div style={{ display:'grid', gridTemplateColumns:'1fr 110px 80px 100px', padding:'8px 24px 8px 40px', background:'rgba(74,222,128,0.07)', borderTop:'1px solid rgba(255,255,255,0.08)' }}>
                                        <span style={{ fontSize:11, fontWeight:700, color:'#4ade80' }}>Receipt Total</span>
                                        <span/><span/>
                                        <span style={{ fontSize:13, fontWeight:900, color:'#4ade80', textAlign:'right' }}>₹{fmt(fee.receipts.reduce((a,rc)=>a+Number(rc.amount||0),0))}</span>
                                      </div>
                                    </>)}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>

                  {/* Grand total footer */}
                  <div style={{ flexShrink:0, background:'#1e293b', borderTop:'2px solid rgba(99,102,241,0.35)', padding:'14px 24px', display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:8 }}>
                    {[
                      ['TOTAL DUE',   `₹${fmt(gt.due)}`,  '#e2e8f0'],
                      ['TOTAL PAID',  `₹${fmt(gt.paid)}`, '#4ade80'],
                      ['CONCESSION',  `₹${fmt(gt.conc)}`, '#fbbf24'],
                      ['OUTSTANDING', `₹${fmt(gt.bal)}`,  gt.bal>0?'#f87171':'#4ade80'],
                    ].map(([lbl,val,col]) => (
                      <div key={lbl} style={{ textAlign:'center' }}>
                        <div style={{ fontSize:9, fontWeight:700, color:'#475569', letterSpacing:'0.08em', marginBottom:4 }}>{lbl}</div>
                        <div style={{ fontSize:16, fontWeight:900, color:col }}>{val}</div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
