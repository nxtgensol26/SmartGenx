import React, { useEffect, useState, useRef, useCallback } from 'react';
import ReactDOM from 'react-dom';
import { useSearchParams } from 'react-router-dom';
import {
  Plus, Edit, Trash2, X, User, GraduationCap, Heart, Users, IndianRupee,
  Eye, Phone, MapPin, Calendar, CreditCard, BookOpen, ChevronDown, ChevronRight, Printer,
} from 'lucide-react';
import api, { resolveAssetBase } from '../../api';
import toast from 'react-hot-toast';
import DataTable from '../../components/DataTable';
import ConfirmModal from '../../components/ConfirmModal';
import ImportModal from '../../components/ImportModal';
import PageToolbar from '../../components/PageToolbar';
import { SectionHead } from '../../components/ModalSection';
import DocumentManager from '../../components/DocumentManager';
import ParentAccountManager from '../../components/ParentAccountManager';
import { getSchoolName } from '../../utils/schoolProfile';
import { formatDate, formatDateTime } from '../../utils/date';

const EMPTY = {
  name: '', rollNo: '', class: '', section: '', admissionNo: '',
  gender: '', category: '', dob: '', aadhaarNo: '', address: '',
  parentName: '', parentPhone: '', parentWhatsApp: '', previousSchool: '',
  feeCategory: '', actualFees: 0, concession: 0, admissionDate: '',
  penNo: '', fatherAadhaarNo: '', motherAadhaarNo: '', guardianAadhaarNo: '',
};

// Current-year fees are recorded from the Fees page (Pay Fees) — the
// profile only handles Previous Year Dues, matching Fees.jsx's own
// "Add Previous Due" flow so both entry points create identical records.
const EMPTY_ADD_FEE = { totalDue: '', dueDate: '', academicYear: '' };

/* ─── helpers ─── */
const fmt = (n) => Number(n || 0).toLocaleString('en-IN');
const fmtDate = formatDate;
const statusColor = (s) => s === 'paid' ? '#16a34a' : s === 'partial' ? '#b45309' : '#dc2626';
const statusBg    = (s) => s === 'paid' ? '#f0fdf4' : s === 'partial' ? '#fef9c3' : '#fef2f2';

/* ─── Build printable HTML for student profile + complete fee history ─── */
const buildStudentPrintHTML = (student, fees) => {
  const groups = {};
  fees.forEach(f => {
    const cls = f.class || 'Unknown';
    if (!groups[cls]) groups[cls] = [];
    groups[cls].push(f);
  });
  const sortedClasses = Object.keys(groups).sort((a, b) => Number(a) - Number(b) || a.localeCompare(b));

  const totals = fees.reduce((a, f) => ({
    due:  a.due  + Number(f.totalDue   || 0),
    paid: a.paid + Number(f.totalPaid  || 0),
    conc: a.conc + Number(f.concession || 0),
    bal:  a.bal  + Number(f.balance    || 0),
  }), { due: 0, paid: 0, conc: 0, bal: 0 });

  // Build fee section HTML per class
  const feeSectionHTML = sortedClasses.length === 0
    ? `<div class="empty">No fee records found for this student.</div>`
    : sortedClasses.map(cls => {
        const rows = groups[cls];
        const isPrev = rows.every(r => r.term === 'Previous Year');
        const ct = rows.reduce((a, f) => ({
          due: a.due + Number(f.totalDue||0), paid: a.paid + Number(f.totalPaid||0), bal: a.bal + Number(f.balance||0),
        }), { due:0, paid:0, bal:0 });

        const feeRowsHTML = rows.map(fee => {
          const receiptsHTML = (fee.receipts || []).length === 0
            ? `<tr class="no-rcp"><td colspan="4">No payment receipts recorded.</td></tr>`
            : fee.receipts.map((rc, j) => `
                <tr class="rcp">
                  <td>🧾 ${rc.receiptNo || '#'+(j+1)}</td>
                  <td class="ctr">${formatDate(rc.paidOn)}</td>
                  <td class="ctr up">${(rc.mode||'cash').toUpperCase()}</td>
                  <td class="rt amt">₹${fmt(rc.amount)}</td>
                </tr>`).join('');

          const rcpTotalHTML = (fee.receipts || []).length > 0 ? `
            <tr class="rcp-total">
              <td colspan="3">Total Collected</td>
              <td class="rt">₹${fmt(fee.receipts.reduce((a,rc)=>a+Number(rc.amount||0),0))}</td>
            </tr>` : '';

          return `
            <div class="fee-row">
              <div class="fee-head">
                <div>
                  <span class="status ${fee.status||'unpaid'}">${(fee.status||'unpaid').toUpperCase()}</span>
                  ${fee.term && fee.term !== 'Previous Year' && fee.term !== 'Payment' ? `<span class="term">${fee.term}</span>` : ''}
                  <strong>${fee.feeType || 'Fee'}</strong>
                  ${fee.dueDate ? `<span class="due-date">Due: ${fmtDate(fee.dueDate)}</span>` : ''}
                </div>
                <div class="amts">
                  <span>Due: <b>₹${fmt(fee.totalDue)}</b></span>
                  ${Number(fee.concession)>0 ? `<span class="conc">Concession: ₹${fmt(fee.concession)}</span>` : ''}
                  <span class="paid">Paid: ₹${fmt(fee.totalPaid)}</span>
                  <span class="bal" style="color:${Number(fee.balance)>0?'#dc2626':'#16a34a'}">Balance: ₹${fmt(fee.balance)}</span>
                </div>
              </div>
              <table class="rcp-tbl">
                <thead><tr><th>Receipt No</th><th class="ctr">Date</th><th class="ctr">Mode</th><th class="rt">Amount</th></tr></thead>
                <tbody>${receiptsHTML}${rcpTotalHTML}</tbody>
              </table>
            </div>`;
        }).join('');

        return `
          <div class="cls-grp">
            <div class="cls-head ${isPrev ? 'prev' : ''}">
              <span class="cls-badge">${isPrev ? '⚠ PREVIOUS YEAR DUES' : 'CLASS ' + cls}</span>
              <span class="cls-meta">${rows.length} record${rows.length!==1?'s':''}</span>
              <span class="cls-stats">Paid <b style="color:#16a34a">₹${fmt(ct.paid)}</b> · Balance <b style="color:${ct.bal>0?'#dc2626':'#16a34a'}">₹${fmt(ct.bal)}</b></span>
            </div>
            ${feeRowsHTML}
          </div>`;
      }).join('');

  return `<!DOCTYPE html><html><head><title>Student Profile — ${student.name}</title>
  <style>
    *{box-sizing:border-box;margin:0;padding:0;}
    body{font-family:'Segoe UI',Arial,sans-serif;background:#fff;color:#1e293b;padding:24px;font-size:12px;}
    .doc{max-width:780px;margin:0 auto;}
    .header{text-align:center;border-bottom:3px double #6366f1;padding-bottom:14px;margin-bottom:18px;}
    .school{font-size:20px;font-weight:900;color:#3730a3;letter-spacing:-0.02em;}
    .doc-title{display:inline-block;margin-top:8px;background:#6366f1;color:#fff;font-weight:700;font-size:11px;padding:3px 14px;border-radius:99px;letter-spacing:0.06em;}
    .doc-meta{font-size:10px;color:#64748b;margin-top:6px;}

    .profile{display:flex;gap:18px;background:#f8fafc;border:1.5px solid #e2e8f0;border-radius:10px;padding:16px;margin-bottom:18px;}
    .profile-photo{width:84px;height:84px;border-radius:8px;background:#6366f1;color:#fff;display:flex;align-items:center;justify-content:center;font-size:32px;font-weight:900;overflow:hidden;flex-shrink:0;}
    .profile-photo img{width:100%;height:100%;object-fit:cover;}
    .profile-main{flex:1;}
    .profile-name{font-size:18px;font-weight:800;color:#0f172a;margin-bottom:2px;}
    .profile-sub{font-size:11px;color:#64748b;margin-bottom:8px;}
    .profile-grid{display:grid;grid-template-columns:1fr 1fr;gap:6px 18px;font-size:11px;}
    .profile-grid div{display:flex;justify-content:space-between;border-bottom:1px dashed #e2e8f0;padding:2px 0;}
    .profile-grid b{color:#0f172a;font-weight:600;}
    .profile-grid span{color:#475569;}

    .section-title{font-size:11px;font-weight:800;color:#3730a3;letter-spacing:0.08em;background:#eef2ff;padding:6px 12px;border-radius:6px;margin:18px 0 10px;border-left:3px solid #6366f1;}

    .summary{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:14px;}
    .summary div{background:#f1f5f9;padding:10px 8px;border-radius:8px;text-align:center;border:1px solid #e2e8f0;}
    .summary .lbl{font-size:9px;color:#475569;font-weight:700;letter-spacing:0.07em;}
    .summary .val{font-size:14px;font-weight:900;color:#0f172a;margin-top:2px;}

    .cls-grp{margin-bottom:14px;border:1.5px solid #e2e8f0;border-radius:8px;overflow:hidden;page-break-inside:avoid;}
    .cls-head{background:#1e293b;color:#fff;padding:8px 12px;display:flex;align-items:center;gap:10px;}
    .cls-head.prev{background:#7f1d1d;}
    .cls-badge{font-size:10px;font-weight:800;background:rgba(255,255,255,0.15);padding:2px 9px;border-radius:99px;}
    .cls-meta{font-size:10px;color:#cbd5e1;}
    .cls-stats{margin-left:auto;font-size:10px;color:#fff;}

    .fee-row{border-top:1px solid #f1f5f9;padding:10px 12px;}
    .fee-row:first-child{border-top:none;}
    .fee-head{display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:8px;margin-bottom:6px;}
    .fee-head strong{font-size:13px;color:#0f172a;margin-left:4px;}
    .status{font-size:9px;font-weight:700;padding:2px 8px;border-radius:99px;text-transform:uppercase;}
    .status.paid{background:#f0fdf4;color:#16a34a;}
    .status.partial{background:#fef9c3;color:#b45309;}
    .status.unpaid{background:#fef2f2;color:#dc2626;}
    .term{font-size:9px;font-weight:700;color:#3730a3;background:#eef2ff;padding:2px 8px;border-radius:99px;margin-left:4px;}
    .due-date{font-size:10px;color:#94a3b8;margin-left:6px;}
    .amts{font-size:11px;display:flex;gap:10px;flex-wrap:wrap;}
    .amts b{color:#0f172a;}
    .amts .conc{color:#b45309;}
    .amts .paid{color:#16a34a;font-weight:600;}
    .amts .bal{font-weight:700;}

    .rcp-tbl{width:100%;border-collapse:collapse;margin-top:6px;font-size:11px;}
    .rcp-tbl th{background:#f1f5f9;padding:5px 9px;text-align:left;font-weight:700;color:#475569;font-size:9px;letter-spacing:0.05em;text-transform:uppercase;border:1px solid #e2e8f0;}
    .rcp-tbl td{padding:5px 9px;border:1px solid #e2e8f0;}
    .rcp-tbl .ctr{text-align:center;}
    .rcp-tbl .rt{text-align:right;}
    .rcp-tbl .up{text-transform:uppercase;}
    .rcp-tbl .amt{color:#16a34a;font-weight:700;}
    .rcp-tbl .no-rcp td{color:#94a3b8;font-style:italic;text-align:center;padding:8px;}
    .rcp-tbl .rcp-total td{background:#f0fdf4;color:#16a34a;font-weight:800;}

    .empty{text-align:center;padding:40px 20px;color:#94a3b8;font-size:12px;}

    .footer{text-align:center;font-size:9px;color:#94a3b8;border-top:1px solid #e2e8f0;padding-top:10px;margin-top:18px;}

    @media print{body{padding:0;}.cls-grp{page-break-inside:avoid;}}
  </style></head><body>
    <div class="doc">
      <div class="header">
        <div class="school">${getSchoolName()}</div>
        <div style="font-size:10px;color:#64748b;margin-top:2px;">School Management System — SmartGenX</div>
        <div class="doc-title">STUDENT PROFILE &amp; FEE HISTORY</div>
        <div class="doc-meta">Generated: ${formatDateTime(new Date())}</div>
      </div>

      <div class="profile">
        <div class="profile-photo">
          ${student.photo ? `<img src="${resolveAssetBase()}${student.photo}" alt=""/>` : (student.name||'?').charAt(0).toUpperCase()}
        </div>
        <div class="profile-main">
          <div class="profile-name">${student.name||'—'}</div>
          <div class="profile-sub">Class ${student.class||'—'}${student.section?'-'+student.section:''} · Roll No ${student.rollNo||'—'} · Admission No ${student.admissionNo||'—'}</div>
          <div class="profile-grid">
            <div><span>Date of Birth</span><b>${fmtDate(student.dob)}</b></div>
            <div><span>Gender</span><b>${student.gender||'—'}</b></div>
            <div><span>Category</span><b>${student.category||'General'}</b></div>
            <div><span>Aadhaar No</span><b>${student.aadhaarNo||'—'}</b></div>
            <div><span>Admission Date</span><b>${fmtDate(student.admissionDate)}</b></div>
            <div><span>Fee Category</span><b>${student.feeCategory||'—'}</b></div>
            <div><span>Parent / Guardian</span><b>${student.parentName||'—'}</b></div>
            <div><span>Parent Phone</span><b>${student.parentPhone||'—'}</b></div>
            <div><span>WhatsApp</span><b>${student.parentWhatsApp||'—'}</b></div>
            <div><span>Previous School</span><b>${student.previousSchool||'—'}</b></div>
            <div style="grid-column:1/-1"><span>Address</span><b style="text-align:right">${student.address||'—'}</b></div>
          </div>
        </div>
      </div>

      <div class="section-title">FEE HISTORY — ALL CLASSES (FROM ADMISSION TILL ${formatDate(new Date())})</div>

      <div class="summary">
        <div><div class="lbl">TOTAL DUE</div><div class="val">₹${fmt(totals.due)}</div></div>
        <div><div class="lbl">TOTAL PAID</div><div class="val" style="color:#16a34a">₹${fmt(totals.paid)}</div></div>
        <div><div class="lbl">CONCESSIONS</div><div class="val" style="color:#b45309">₹${fmt(totals.conc)}</div></div>
        <div><div class="lbl">OUTSTANDING</div><div class="val" style="color:${totals.bal>0?'#dc2626':'#16a34a'}">₹${fmt(totals.bal)}</div></div>
      </div>

      ${feeSectionHTML}

      <div class="footer">
        Computer-generated document · No signature required if printed<br/>
        Powered by SmartGenX · NxtGenSol &nbsp;·&nbsp; Verified by school authority
      </div>
    </div>
  </body></html>`;
};

const printStudentProfile = (student, fees) => {
  const html = buildStudentPrintHTML(student, fees);
  const iframe = document.createElement('iframe');
  iframe.style.cssText = 'position:fixed;top:-9999px;left:-9999px;width:900px;height:700px;border:none;';
  document.body.appendChild(iframe);
  iframe.contentDocument.open();
  iframe.contentDocument.write(html);
  iframe.contentDocument.close();
  iframe.contentWindow.focus();
  setTimeout(() => {
    iframe.contentWindow.print();
    setTimeout(() => document.body.removeChild(iframe), 2500);
  }, 500);
};

export default function AdminStudents() {
  /* ── list state ── */
  const [students,    setStudents]    = useState([]);
  const [loading,     setLoading]     = useState(true);
  const [filterClass, setFilterClass] = useState('');
  const [filterSec,   setFilterSec]   = useState('');
  const [searchParams, setSearchParams] = useSearchParams();

  /* ── add/edit modal ── */
  const [modal,       setModal]       = useState(false);
  const [form,        setForm]        = useState(EMPTY);
  const [editId,      setEditId]      = useState(null);
  const [photoFile,   setPhotoFile]   = useState(null);
  const [photoPreview,setPhotoPreview]= useState('');

  /* ── delete ── */
  const [del, setDel] = useState(null);

  /* ── import ── */
  const [importData, setImportData] = useState(null);
  const [importFile, setImportFile] = useState('');

  /* ── student profile view ── */
  const [viewStudent,  setViewStudent]  = useState(null);
  const [viewFees,     setViewFees]     = useState([]);
  const [viewLoading,  setViewLoading]  = useState(false);
  const [expandedFee,  setExpandedFee]  = useState(null); // fee _id whose receipts are open

  /* ── record a fee from the student's profile ── */
  const [addFeeModal, setAddFeeModal] = useState(false);
  const [addFeeForm,  setAddFeeForm]  = useState(EMPTY_ADD_FEE);
  const [addFeeBusy,  setAddFeeBusy]  = useState(false);

  const printRef = useRef();

  /* ── search (section 12): by name/admissionNo/rollNo, mobile, Aadhaar, or PEN ── */
  const [searchMode, setSearchMode] = useState('q');
  const [searchText, setSearchText] = useState('');

  /* ── load ── */
  const load = useCallback(() => {
    setLoading(true);
    const params = {};
    if (searchText.trim()) params[searchMode] = searchText.trim();
    api.get('/students', { params })
      .then(r => setStudents(r.data))
      .catch(() => toast.error('Load failed'))
      .finally(() => setLoading(false));
  }, [searchText, searchMode]);
  // Debounced initial load and re-search as the user types/switches search field.
  useEffect(() => {
    const t = setTimeout(load, 300);
    return () => clearTimeout(t);
  }, [load]);

  /* ── derived lists for filters ── */
  const classList   = [...new Set(students.map(s => s.class).filter(Boolean))].sort((a, b) => Number(a) - Number(b) || a.localeCompare(b));
  const sectionList = [...new Set(
    students.filter(s => !filterClass || s.class === filterClass).map(s => s.section).filter(Boolean)
  )].sort();

  const displayed = students
    .filter(s => !filterClass || s.class === filterClass)
    .filter(s => !filterSec   || s.section === filterSec);

  /* ── open profile view ── */
  const openView = async (student) => {
    setViewStudent(student);
    setViewFees([]);
    setExpandedFee(null);
    setViewLoading(true);
    try {
      const r = await api.get('/fees', { params: { studentId: student._id } });
      setViewFees(r.data || []);
    } catch { setViewFees([]); }
    finally { setViewLoading(false); }
  };

  // Ctrl+K global search deep-links here as /admin/students?view=<id> — fetch the
  // student from the backend and open its profile, then drop the query param.
  useEffect(() => {
    const viewId = searchParams.get('view');
    if (!viewId) return;
    let cancelled = false;
    api.get(`/students/${viewId}`)
      .then(({ data }) => { if (!cancelled && data) openView(data); })
      .catch(() => {});
    const next = new URLSearchParams(searchParams);
    next.delete('view');
    setSearchParams(next, { replace: true });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const submitAddFee = async (e) => {
    e.preventDefault();
    const totalDue = Number(addFeeForm.totalDue);
    if (!totalDue || totalDue <= 0) return toast.error('Enter a valid amount due');
    setAddFeeBusy(true);
    try {
      await api.post('/fees', {
        studentId: viewStudent._id,
        studentName: viewStudent.name,
        class: viewStudent.class,
        term: 'Previous Year',
        feeType: 'Previous Year Dues',
        totalDue,
        totalPaid: 0,
        balance: totalDue,
        dueDate: addFeeForm.dueDate || null,
        status: 'unpaid',
        academicYear: addFeeForm.academicYear || null,
      });
      toast.success('Previous year due recorded');
      setAddFeeModal(false);
      setAddFeeForm(EMPTY_ADD_FEE);
      openView(viewStudent);
    } catch (err) { toast.error(err.response?.data?.error || 'Failed to record due'); }
    finally { setAddFeeBusy(false); }
  };

  /* ── form helpers ── */
  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }));
  // Aadhaar inputs: digits only, capped at 12 chars, with a live validation message.
  const setAadhaar = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value.replace(/\D/g, '').slice(0, 12) }));
  const aadhaarError = (v) => (v && v.length !== 12) ? 'Must be exactly 12 digits' : '';

  const handlePhoto = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setPhotoFile(file);
    setPhotoPreview(URL.createObjectURL(file));
  };

  const closeModal = useCallback(() => setModal(false), []);
  useEffect(() => {
    if (!modal) return;
    const onKey = (e) => { if (e.key === 'Escape') closeModal(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modal, closeModal]);

  const openAdd = () => { setForm(EMPTY); setEditId(null); setPhotoFile(null); setPhotoPreview(''); setModal(true); };
  const openEdit = (s) => {
    // Null/undefined fields from the API (e.g. optional Aadhaar numbers that
    // were never filled in) must fall back to EMPTY's '' defaults, or React
    // logs "controlled input received null" and the field becomes uncontrolled.
    const safe = { ...s };
    for (const k of Object.keys(EMPTY)) {
      if (safe[k] === null || safe[k] === undefined) safe[k] = EMPTY[k];
    }
    setForm({ ...EMPTY, ...safe });
    setEditId(s._id);
    setPhotoFile(null);
    setPhotoPreview(s.photo ? `${resolveAssetBase()}${s.photo}` : '');
    setModal(true);
  };

  const submit = async (e) => {
    e.preventDefault();
    const aadhaarFields = ['aadhaarNo', 'fatherAadhaarNo', 'motherAadhaarNo', 'guardianAadhaarNo'];
    const badAadhaar = aadhaarFields.find(k => aadhaarError(form[k]));
    if (badAadhaar) return toast.error(`${badAadhaar}: must be exactly 12 digits`);
    if (!editId && !form.penNo?.trim()) return toast.error('PEN Number is required');
    try {
      const fd = new FormData();
      Object.entries(form).forEach(([k, v]) => fd.append(k, v ?? ''));
      if (photoFile) fd.append('photo', photoFile);
      if (editId) {
        await api.put(`/students/${editId}`, fd);
      } else {
        const { data: created } = await api.post('/students', fd);
        // Seed the current-year fee due right away so a newly admitted
        // student shows up in Fee Management immediately, without a
        // separate manual step.
        const actualFees = Number(form.actualFees || 0);
        if (actualFees > 0) {
          const concession = Number(form.concession || 0);
          const balance = Math.max(0, actualFees - concession);
          await api.post('/fees', {
            studentId: created._id,
            studentName: created.name,
            class: created.class,
            term: 'Annual',
            feeType: 'Tuition Fee',
            totalDue: actualFees,
            concession,
            totalPaid: 0,
            balance,
            status: balance <= 0 ? 'paid' : 'unpaid',
          }).catch(() => toast.error('Student saved, but the fee record could not be created'));
        }
      }
      toast.success(editId ? 'Student updated' : 'Student added');
      setModal(false); load();
    } catch (err) {
      const detail = err.response?.data?.details?.[0]?.message;
      toast.error(detail || err.response?.data?.error || 'Save failed');
    }
  };

  const handleDelete = async () => {
    try {
      await api.delete(`/students/${del}`);
      toast.success('Student deleted');
      setDel(null); load();
    } catch { toast.error('Delete failed'); }
  };

  const handleImport = async (data, skipDuplicates) => {
    try {
      const r = await api.post('/students/bulk-import', { students: data, skipDuplicates });
      toast.success(`Imported ${r.data.inserted}, skipped ${r.data.skipped}`);
      load();
    } catch { toast.error('Import failed'); }
  };

  /* ── fee summary for profile view ── */
  const feeSummary = viewFees.reduce((acc, f) => {
    acc.totalDue        += Number(f.totalDue  || 0);
    acc.totalPaid       += Number(f.totalPaid || 0);
    acc.totalBalance    += Number(f.balance   || 0);
    acc.totalConcession += Number(f.concession|| 0);
    return acc;
  }, { totalDue: 0, totalPaid: 0, totalBalance: 0, totalConcession: 0 });

  /* ── table columns ── */
  const tableColumns = [
    { label: '#',      key: 'i',      sortable: false, render: (_, i) => i + 1 },
    {
      label: 'Name', accessor: 'name',
      render: r => (
        <button onClick={() => openView(r)}
          title="View profile + complete fee history"
          style={{ display:'inline-flex', alignItems:'center', gap:5, background:'none', border:'none', cursor:'pointer', padding:0, color:'#3730a3', fontWeight:700, fontSize:13, textAlign:'left' }}>
          <span>{r.name}</span>
          <Eye size={11} style={{ opacity:0.5, color:'#6366f1', flexShrink:0 }}/>
        </button>
      ),
    },
    { label: 'Roll No',accessor: 'rollNo' },
    { label: 'Class',  accessor: 'class', render: r => `${r.class}${r.section ? '-' + r.section : ''}` },
    { label: 'Adm No', accessor: 'admissionNo' },
    { label: 'Parent', accessor: 'parentName' },
    { label: 'Phone',  accessor: 'parentPhone' },
    {
      label: 'Actions', key: 'a', sortable: false,
      render: r => (
        <div className="flex gap-1.5">
          <button onClick={() => openView(r)}
            className="p-1.5 rounded text-slate-400 hover:text-indigo-400"
            style={{ background: 'rgba(99,102,241,0.1)' }} title="View Profile">
            <Eye size={13}/>
          </button>
          <button onClick={() => openEdit(r)} className="p-1.5 rounded hover:bg-bg-elevated text-slate-400 hover:text-brand"><Edit size={13}/></button>
          <button onClick={() => setDel(r._id)} className="p-1.5 rounded hover:bg-red-500/10 text-slate-400 hover:text-red-400"><Trash2 size={13}/></button>
        </div>
      ),
    },
  ];

  const csvRows = students.map(s => [s.name, s.rollNo, s.class, s.section, s.admissionNo, s.parentName, s.parentPhone]);

  /* ══════════════════════════════════════════════════ */
  return (
    <div className="p-6 space-y-5 fade-in" ref={printRef}>

      {/* ── Page header ── */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-200">Students</h1>
          <p className="text-slate-500 text-sm">{displayed.length} of {students.length} students</p>
        </div>
        <div className="flex gap-3 flex-wrap">
          <PageToolbar printRef={printRef} title="Students"
            columns={['Name','Roll No','Class','Section','Adm No','Parent','Phone']}
            rows={csvRows} onRefresh={load}
            requiredColumns={['name', 'rollNo', 'class', 'section']}
            templateColumns={['name', 'rollNo', 'class', 'section', 'admissionNo', 'dob', 'parentName', 'parentPhone', 'previousDues', 'currentDue']}
            onImport={(data, name) => { setImportData(data); setImportFile(name); }}
          />
          <button onClick={openAdd} className="btn-primary flex items-center gap-2"><Plus size={15}/> Add Student</button>
        </div>
      </div>

      {/* ── Search (section 12): name/admissionNo/rollNo, mobile, Aadhaar, or PEN ── */}
      <div className="flex gap-2 flex-wrap items-center">
        <select value={searchMode} onChange={e => setSearchMode(e.target.value)} className="select-filter" style={{ minWidth: 150 }}>
          <option value="q">Name / Admission No</option>
          <option value="mobile">Mobile Number</option>
          <option value="aadhaar">Aadhaar Number</option>
          <option value="pen">PEN Number</option>
        </select>
        <input value={searchText} onChange={e => setSearchText(e.target.value)} placeholder="Search…"
          className="input" style={{ minWidth: 220 }} />
        {searchText && (
          <button onClick={() => setSearchText('')}
            style={{ fontSize: 12, color: '#64748b', fontWeight: 600, background: 'rgba(100,116,139,0.1)', border: 'none', borderRadius: 7, padding: '6px 12px', cursor: 'pointer' }}>
            ✕ Clear Search
          </button>
        )}
      </div>

      {/* ── Filters: Class + Section ── */}
      <div className="flex gap-3 flex-wrap items-center">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <label style={{ fontSize: 12, fontWeight: 700, color: '#64748b', whiteSpace: 'nowrap' }}>Filter by Class</label>
          <select
            value={filterClass}
            onChange={e => { setFilterClass(e.target.value); setFilterSec(''); }}
            className="select-filter" style={{ minWidth: 110 }}
          >
            <option value="">All Classes</option>
            {classList.map(c => <option key={c} value={c}>Class {c}</option>)}
          </select>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <label style={{ fontSize: 12, fontWeight: 700, color: '#64748b', whiteSpace: 'nowrap' }}>Section</label>
          <select
            value={filterSec}
            onChange={e => setFilterSec(e.target.value)}
            className="select-filter" style={{ minWidth: 100 }}
          >
            <option value="">All Sections</option>
            {sectionList.map(s => <option key={s} value={s}>Section {s}</option>)}
          </select>
        </div>
        {(filterClass || filterSec) && (
          <button onClick={() => { setFilterClass(''); setFilterSec(''); }}
            style={{ fontSize: 12, color: '#f87171', fontWeight: 600, background: 'rgba(239,68,68,0.1)', border: 'none', borderRadius: 7, padding: '6px 12px', cursor: 'pointer' }}>
            ✕ Clear Filters
          </button>
        )}
        {filterClass && (
          <span style={{ fontSize: 12, color: '#94a3b8' }}>
            {displayed.length} student{displayed.length !== 1 ? 's' : ''} in Class {filterClass}{filterSec ? `-${filterSec}` : ''}
          </span>
        )}
      </div>

      <DataTable columns={tableColumns} data={displayed} loading={loading} emptyMessage="No students found" />

      {/* ══ Student Profile View Modal ══ */}
      {viewStudent && ReactDOM.createPortal(
        <div onClick={() => setViewStudent(null)}
          style={{ position: 'fixed', inset: 0, zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(10,15,30,0.72)' }}>
          <div onClick={e => e.stopPropagation()}
            style={{ width: '100%', maxWidth: 860, margin: '0 16px', borderRadius: 18, overflow: 'hidden', boxShadow: '0 30px 80px rgba(0,0,0,0.6)', display: 'flex', flexDirection: 'column', maxHeight: '92vh', background: '#0f172a' }}>

            {/* ── Header bar ── */}
            <div style={{ background: 'linear-gradient(135deg,#1d4ed8,#6366f1)', padding: '18px 24px', display: 'flex', alignItems: 'center', gap: 16, flexShrink: 0 }}>
              {/* Photo */}
              <div style={{ width: 54, height: 54, borderRadius: '50%', overflow: 'hidden', background: 'rgba(255,255,255,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, border: '2px solid rgba(255,255,255,0.4)' }}>
                {viewStudent.photo
                  ? <img src={`${resolveAssetBase()}${viewStudent.photo}`} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }}/>
                  : <User size={24} color="#fff"/>}
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 800, color: '#fff', fontSize: 17, letterSpacing: '-0.01em' }}>{viewStudent.name}</div>
                <div style={{ color: '#bfdbfe', fontSize: 12, marginTop: 2 }}>
                  Class {viewStudent.class}{viewStudent.section ? `-${viewStudent.section}` : ''} &nbsp;·&nbsp; Roll {viewStudent.rollNo || '—'} &nbsp;·&nbsp; Adm {viewStudent.admissionNo || '—'}
                </div>
                {viewStudent.admissionDate && (
                  <div style={{ color: '#93c5fd', fontSize: 11, marginTop: 2 }}>
                    Admitted: {fmtDate(viewStudent.admissionDate)}
                  </div>
                )}
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button onClick={() => printStudentProfile(viewStudent, viewFees)}
                  title="Print profile + complete fee history"
                  style={{ padding: '7px 14px', borderRadius: 8, border: 'none', background: 'rgba(255,255,255,0.95)', color: '#3730a3', fontWeight: 700, fontSize: 12, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 5 }}>
                  <Printer size={13}/> Print
                </button>
                <button onClick={() => { openEdit(viewStudent); setViewStudent(null); }}
                  style={{ padding: '7px 14px', borderRadius: 8, border: 'none', background: 'rgba(255,255,255,0.18)', color: '#fff', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>
                  Edit
                </button>
                <button onClick={() => setViewStudent(null)}
                  style={{ width: 34, height: 34, borderRadius: 9, border: 'none', background: 'rgba(255,255,255,0.12)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <X size={15} color="#fff"/>
                </button>
              </div>
            </div>

            {/* ── Body: 2 columns ── */}
            <div style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>

              {/* LEFT — student info */}
              <div style={{ width: 260, flexShrink: 0, overflowY: 'auto', background: '#111827', borderRight: '1px solid rgba(255,255,255,0.07)', padding: '16px' }}>

                {/* Personal */}
                <div style={{ marginBottom: 16 }}>
                  <div style={{ fontSize: 9, fontWeight: 700, color: '#475569', letterSpacing: '0.12em', marginBottom: 8 }}>PERSONAL INFO</div>
                  {[
                    [<Calendar size={11}/>, 'DOB',       fmtDate(viewStudent.dob)],
                    [<User size={11}/>,     'Gender',    viewStudent.gender || '—'],
                    [<BookOpen size={11}/>, 'Category',  viewStudent.category || 'General'],
                    [<CreditCard size={11}/>,'Aadhaar',  viewStudent.aadhaarNo || '—'],
                  ].map(([icon, label, val]) => (
                    <div key={label} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, padding: '5px 0', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                      <span style={{ color: '#6366f1', marginTop: 1 }}>{icon}</span>
                      <span style={{ fontSize: 11, color: '#64748b', minWidth: 64 }}>{label}</span>
                      <span style={{ fontSize: 11, color: '#e2e8f0', fontWeight: 500, wordBreak: 'break-word' }}>{val}</span>
                    </div>
                  ))}
                  {viewStudent.address && (
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, padding: '5px 0' }}>
                      <span style={{ color: '#6366f1', marginTop: 1 }}><MapPin size={11}/></span>
                      <span style={{ fontSize: 11, color: '#64748b', minWidth: 64 }}>Address</span>
                      <span style={{ fontSize: 11, color: '#e2e8f0', wordBreak: 'break-word' }}>{viewStudent.address}</span>
                    </div>
                  )}
                </div>

                {/* Parent */}
                <div style={{ marginBottom: 16 }}>
                  <div style={{ fontSize: 9, fontWeight: 700, color: '#475569', letterSpacing: '0.12em', marginBottom: 8 }}>PARENT / GUARDIAN</div>
                  {[
                    [<Users size={11}/>, 'Name',     viewStudent.parentName || '—'],
                    [<Phone size={11}/>, 'Phone',    viewStudent.parentPhone || '—'],
                    [<Phone size={11}/>, 'WhatsApp', viewStudent.parentWhatsApp || '—'],
                  ].map(([icon, label, val]) => (
                    <div key={label} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 0', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                      <span style={{ color: '#10b981', marginTop: 1 }}>{icon}</span>
                      <span style={{ fontSize: 11, color: '#64748b', minWidth: 64 }}>{label}</span>
                      <span style={{ fontSize: 11, color: '#e2e8f0', fontWeight: 500 }}>{val}</span>
                    </div>
                  ))}
                </div>

                {/* Fee category */}
                <div>
                  <div style={{ fontSize: 9, fontWeight: 700, color: '#475569', letterSpacing: '0.12em', marginBottom: 8 }}>FEE PROFILE</div>
                  {[
                    ['Category',   viewStudent.feeCategory || '—'],
                    ['Prev School',viewStudent.previousSchool || '—'],
                    ['Prev Dues',  viewStudent.previousDues > 0 ? `₹${fmt(viewStudent.previousDues)}` : '₹0'],
                  ].map(([label, val]) => (
                    <div key={label} style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 0', fontSize: 11, borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                      <span style={{ color: '#64748b' }}>{label}</span>
                      <span style={{ color: label === 'Prev Dues' && viewStudent.previousDues > 0 ? '#f87171' : '#e2e8f0', fontWeight: 500 }}>{val}</span>
                    </div>
                  ))}
                </div>

                {/* Document checklist (section 11) */}
                <div style={{ marginTop: 16 }}>
                  <div style={{ fontSize: 9, fontWeight: 700, color: '#475569', letterSpacing: '0.12em', marginBottom: 8 }}>DOCUMENTS</div>
                  <DocumentManager studentId={viewStudent._id} />
                </div>

                {/* Parent portal login (section 16 stub) */}
                <div style={{ marginTop: 16 }}>
                  <div style={{ fontSize: 9, fontWeight: 700, color: '#475569', letterSpacing: '0.12em', marginBottom: 8 }}>PARENT PORTAL LOGIN</div>
                  <ParentAccountManager studentId={viewStudent._id} studentName={viewStudent.name} />
                </div>

                {/* Fee summary totals */}
                {viewFees.length > 0 && (
                  <div style={{ marginTop: 16, background: 'rgba(99,102,241,0.1)', border: '1px solid rgba(99,102,241,0.2)', borderRadius: 10, padding: '12px' }}>
                    <div style={{ fontSize: 9, fontWeight: 700, color: '#6366f1', letterSpacing: '0.1em', marginBottom: 8 }}>ALL-TIME SUMMARY</div>
                    {[
                      ['Total Due',      `₹${fmt(feeSummary.totalDue)}`,        '#e2e8f0'],
                      ['Total Paid',     `₹${fmt(feeSummary.totalPaid)}`,       '#4ade80'],
                      ['Concessions',    `₹${fmt(feeSummary.totalConcession)}`, '#fbbf24'],
                      ['Outstanding',    `₹${fmt(feeSummary.totalBalance)}`,    feeSummary.totalBalance > 0 ? '#f87171' : '#4ade80'],
                    ].map(([label, val, color]) => (
                      <div key={label} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, padding: '4px 0', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
                        <span style={{ color: '#94a3b8' }}>{label}</span>
                        <span style={{ fontWeight: 700, color }}>{val}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* RIGHT — fee history grouped by class */}
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', background: '#0f172a' }}>

                {/* History header */}
                <div style={{ padding: '12px 20px', background: '#1e293b', borderBottom: '1px solid rgba(255,255,255,0.07)', display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                  <IndianRupee size={14} color="#a5b4fc"/>
                  <span style={{ fontWeight: 700, color: '#e0e7ff', fontSize: 13 }}>Classes Studied &amp; Fee History</span>
                  <span style={{ fontSize: 11, color: '#475569', marginLeft: 4 }}>
                    {viewFees.length} record{viewFees.length !== 1 ? 's' : ''}
                  </span>
                  {viewLoading && <span style={{ marginLeft: 8, fontSize: 11, color: '#6366f1' }}>Loading…</span>}
                  <button onClick={() => { setAddFeeForm(EMPTY_ADD_FEE); setAddFeeModal(true); }}
                    title="Current-year fees are recorded from the Fees page → Pay Fees"
                    style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 5, padding: '6px 12px', borderRadius: 8, border: 'none', background: '#6366f1', color: '#fff', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>
                    <Plus size={13}/> Add Previous Due
                  </button>
                </div>

                {/* Empty state */}
                {!viewLoading && viewFees.length === 0 && (
                  <div style={{ textAlign: 'center', padding: '48px 24px', color: '#475569' }}>
                    <IndianRupee size={32} style={{ margin: '0 auto 12px', opacity: 0.3 }}/>
                    <div style={{ fontSize: 14, fontWeight: 600 }}>No fee records found</div>
                    <div style={{ fontSize: 12, marginTop: 4 }}>Fee entries will appear here once added</div>
                  </div>
                )}

                {/* Grouped fee rows (scrollable) */}
                {!viewLoading && viewFees.length > 0 && (() => {
                  // group by class
                  const groups = {};
                  viewFees.forEach(f => {
                    const cls = f.class || 'Unknown';
                    if (!groups[cls]) groups[cls] = [];
                    groups[cls].push(f);
                  });
                  const sortedClasses = Object.keys(groups).sort((a, b) => Number(a) - Number(b) || a.localeCompare(b));

                  return (
                    <div style={{ flex: 1, overflowY: 'auto' }}>
                      {sortedClasses.map(cls => {
                        const rows = groups[cls];
                        const isPrevGroup = rows.every(r => r.term === 'Previous Year');
                        const clsTotals = rows.reduce((acc, f) => ({
                          due:  acc.due  + Number(f.totalDue  || 0),
                          paid: acc.paid + Number(f.totalPaid || 0),
                          bal:  acc.bal  + Number(f.balance   || 0),
                        }), { due: 0, paid: 0, bal: 0 });

                        return (
                          <div key={cls}>
                            {/* Class group header */}
                            <div style={{ padding: '9px 20px', background: '#1e293b', display: 'flex', alignItems: 'center', gap: 10, borderBottom: '1px solid rgba(255,255,255,0.08)', position: 'sticky', top: 0, zIndex: 1 }}>
                              <span style={{ fontSize: 10, fontWeight: 800, color: '#fff', background: isPrevGroup ? '#7f1d1d' : '#1d4ed8', padding: '3px 10px', borderRadius: 99 }}>
                                {isPrevGroup ? '⚠ PREV YEAR' : `CLASS ${cls}`}
                              </span>
                              <span style={{ fontSize: 10, color: '#64748b' }}>{rows.length} record{rows.length !== 1 ? 's' : ''}</span>
                              <span style={{ marginLeft: 'auto', fontSize: 10, color: '#4ade80', fontWeight: 700 }}>Paid ₹{fmt(clsTotals.paid)}</span>
                              <span style={{ fontSize: 10, color: clsTotals.bal > 0 ? '#f87171' : '#4ade80', fontWeight: 700 }}>Bal ₹{fmt(clsTotals.bal)}</span>
                            </div>

                            {/* Fee rows in this class */}
                            {rows.map((fee, idx) => {
                              const sc     = statusColor(fee.status);
                              const sb     = statusBg(fee.status);
                              const isOpen = expandedFee === fee._id;
                              const hasR   = fee.receipts?.length > 0;

                              return (
                                <div key={fee._id || idx}
                                  style={{ borderBottom: '1px solid rgba(255,255,255,0.05)', background: idx % 2 === 0 ? 'transparent' : 'rgba(255,255,255,0.015)' }}>

                                  {/* Row — entire row clickable to toggle */}
                                  <div onClick={() => setExpandedFee(isOpen ? null : fee._id)}
                                    style={{ padding: '12px 20px', display: 'flex', alignItems: 'flex-start', gap: 12, cursor: 'pointer' }}>
                                    {/* Expand chevron */}
                                    <div style={{ marginTop: 3, flexShrink: 0, color: '#6366f1' }}>
                                      {isOpen ? <ChevronDown size={14}/> : <ChevronRight size={14}/>}
                                    </div>
                                    <div style={{ flex: 1 }}>
                                      <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginBottom: 4, flexWrap: 'wrap' }}>
                                        <span style={{ fontSize: 9, fontWeight: 700, color: sc, background: sb, padding: '2px 7px', borderRadius: 99, textTransform: 'uppercase' }}>{fee.status || 'unpaid'}</span>
                                        {fee.term && fee.term !== 'Previous Year' && fee.term !== 'Payment' && (
                                          <span style={{ fontSize: 9, fontWeight: 700, color: '#818cf8', background: 'rgba(99,102,241,0.15)', padding: '2px 7px', borderRadius: 99 }}>{fee.term}</span>
                                        )}
                                        {hasR && (
                                          <span style={{ fontSize: 9, fontWeight: 700, color: '#4ade80', background: 'rgba(74,222,128,0.15)', padding: '2px 7px', borderRadius: 99 }}>
                                            {fee.receipts.length} receipt{fee.receipts.length !== 1 ? 's' : ''}
                                          </span>
                                        )}
                                      </div>
                                      <div style={{ fontSize: 13, fontWeight: 700, color: '#e2e8f0' }}>{fee.feeType || 'Fee'}</div>
                                      {fee.dueDate && (
                                        <div style={{ fontSize: 11, color: '#475569', marginTop: 2 }}>Due: {fmtDate(fee.dueDate)}</div>
                                      )}
                                    </div>
                                    <div style={{ textAlign: 'right', flexShrink: 0 }}>
                                      <div style={{ fontSize: 12, color: '#94a3b8' }}>Due: <span style={{ color: '#e2e8f0', fontWeight: 600 }}>₹{fmt(fee.totalDue)}</span></div>
                                      {Number(fee.concession) > 0 && (
                                        <div style={{ fontSize: 11, color: '#fbbf24' }}>Concession: ₹{fmt(fee.concession)}</div>
                                      )}
                                      <div style={{ fontSize: 11, color: '#4ade80' }}>Paid: ₹{fmt(fee.totalPaid)}</div>
                                      <div style={{ fontSize: 12, fontWeight: 800, color: Number(fee.balance) > 0 ? '#f87171' : '#4ade80', marginTop: 2 }}>
                                        Bal: ₹{fmt(fee.balance)}
                                      </div>
                                    </div>
                                  </div>

                                  {/* Expanded receipts panel */}
                                  {isOpen && (
                                    <div style={{ background: 'rgba(0,0,0,0.28)', borderTop: '1px solid rgba(255,255,255,0.06)' }}>
                                      {!hasR ? (
                                        <div style={{ padding: '12px 20px 12px 34px', fontSize: 12, color: '#475569', fontStyle: 'italic' }}>
                                          No payment receipts recorded for this entry.
                                        </div>
                                      ) : (<>
                                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 90px 76px 88px', padding: '6px 20px 6px 34px', fontSize: 10, fontWeight: 700, color: '#475569', letterSpacing: '0.06em', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
                                          <span>RECEIPT NO</span><span style={{ textAlign: 'center' }}>DATE</span><span style={{ textAlign: 'center' }}>MODE</span><span style={{ textAlign: 'right' }}>AMOUNT</span>
                                        </div>
                                        {fee.receipts.map((rc, j) => (
                                          <div key={j} style={{ display: 'grid', gridTemplateColumns: '1fr 90px 76px 88px', padding: '7px 20px 7px 34px', fontSize: 12, borderBottom: '1px solid rgba(255,255,255,0.04)', alignItems: 'center' }}>
                                            <span style={{ color: '#a5b4fc', fontWeight: 600 }}>🧾 {rc.receiptNo || `#${j + 1}`}</span>
                                            <span style={{ color: '#64748b', textAlign: 'center' }}>{formatDate(rc.paidOn)}</span>
                                            <span style={{ color: '#94a3b8', textAlign: 'center', textTransform: 'uppercase', fontSize: 11 }}>{rc.mode || 'cash'}</span>
                                            <span style={{ color: '#4ade80', fontWeight: 800, textAlign: 'right' }}>₹{fmt(rc.amount)}</span>
                                          </div>
                                        ))}
                                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 90px 76px 88px', padding: '7px 20px 7px 34px', borderTop: '1px solid rgba(255,255,255,0.08)', background: 'rgba(74,222,128,0.06)' }}>
                                          <span style={{ fontSize: 11, fontWeight: 700, color: '#4ade80' }}>Total Collected</span>
                                          <span/><span/>
                                          <span style={{ fontSize: 13, fontWeight: 900, color: '#4ade80', textAlign: 'right' }}>₹{fmt(fee.receipts.reduce((a, rc) => a + Number(rc.amount || 0), 0))}</span>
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
                  );
                })()}

                {/* Grand total sticky footer */}
                {viewFees.length > 0 && (
                  <div style={{ flexShrink: 0, background: '#1e293b', borderTop: '2px solid rgba(99,102,241,0.3)', padding: '12px 20px', display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 10 }}>
                    {[
                      ['TOTAL DUE',   `₹${fmt(feeSummary.totalDue)}`,        '#e2e8f0'],
                      ['TOTAL PAID',  `₹${fmt(feeSummary.totalPaid)}`,       '#4ade80'],
                      ['CONCESSION',  `₹${fmt(feeSummary.totalConcession)}`, '#fbbf24'],
                      ['OUTSTANDING', `₹${fmt(feeSummary.totalBalance)}`,    feeSummary.totalBalance > 0 ? '#f87171' : '#4ade80'],
                    ].map(([label, val, color]) => (
                      <div key={label} style={{ textAlign: 'center' }}>
                        <div style={{ fontSize: 9, color: '#475569', fontWeight: 700, letterSpacing: '0.07em', marginBottom: 3 }}>{label}</div>
                        <div style={{ fontSize: 15, fontWeight: 900, color }}>{val}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* ── Add Previous Due Modal — current-year fees are recorded from the Fees page (Pay Fees) instead ── */}
      {addFeeModal && viewStudent && ReactDOM.createPortal(
        <div onClick={() => setAddFeeModal(false)} style={{ position: 'fixed', inset: 0, zIndex: 10000, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(10,15,30,0.72)' }}>
          <div onClick={e => e.stopPropagation()} style={{ width: '100%', maxWidth: 480, margin: '0 16px', borderRadius: 16, overflow: 'hidden', boxShadow: '0 25px 60px rgba(0,0,0,0.5)', display: 'flex', flexDirection: 'column', maxHeight: '92vh', background: '#ffffff' }}>
            <div style={{ background: 'linear-gradient(135deg,#6366f1,#8b5cf6)', padding: '16px 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div>
                <div style={{ fontWeight: 800, color: '#fff', fontSize: 15 }}>Add Previous Year Due — {viewStudent.name}</div>
                <div style={{ color: '#c4b5fd', fontSize: 11, marginTop: 1 }}>Class {viewStudent.class}{viewStudent.section ? `-${viewStudent.section}` : ''}</div>
              </div>
              <button onClick={() => setAddFeeModal(false)} style={{ width: 32, height: 32, borderRadius: 8, border: 'none', background: 'rgba(255,255,255,0.15)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <X size={15} color="#fff"/>
              </button>
            </div>

            <form onSubmit={submitAddFee} style={{ padding: '20px 24px', display: 'grid', gap: 14, background: '#f1f5f9', overflowY: 'auto' }}>
              <div style={{ padding: '10px 14px', background: '#eff4ff', borderRadius: 8, border: '1px solid #c7d2fe', fontSize: 12, color: '#3730a3' }}>
                For current-year fees, use <strong>Fees → Pay Fees</strong> instead — this only records outstanding dues carried over from a previous year.
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#1e293b', marginBottom: 6 }}>Outstanding Amount (₹) *</label>
                  <input type="number" min="1" required value={addFeeForm.totalDue} onChange={e => setAddFeeForm(f => ({ ...f, totalDue: e.target.value }))}
                    placeholder="0"
                    style={{ background: '#fff', border: '1.5px solid #e2e8f0', color: '#1e293b', borderRadius: 8, padding: '9px 12px', width: '100%', fontSize: 13, outline: 'none' }}/>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#1e293b', marginBottom: 6 }}>Due Date</label>
                  <input type="date" value={addFeeForm.dueDate} onChange={e => setAddFeeForm(f => ({ ...f, dueDate: e.target.value }))}
                    style={{ background: '#fff', border: '1.5px solid #e2e8f0', color: '#1e293b', borderRadius: 8, padding: '9px 12px', width: '100%', fontSize: 13, outline: 'none' }}/>
                </div>
                <div style={{ gridColumn: '1 / -1' }}>
                  <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#1e293b', marginBottom: 6 }}>Previous Academic Year</label>
                  <input value={addFeeForm.academicYear} onChange={e => setAddFeeForm(f => ({ ...f, academicYear: e.target.value }))}
                    placeholder="e.g. 2025-2026"
                    style={{ background: '#fff', border: '1.5px solid #e2e8f0', color: '#1e293b', borderRadius: 8, padding: '9px 12px', width: '100%', fontSize: 13, outline: 'none' }}/>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', paddingTop: 8, borderTop: '1px solid #e2e8f0' }}>
                <button type="button" onClick={() => setAddFeeModal(false)} style={{ padding: '9px 20px', borderRadius: 8, border: '1.5px solid #cbd5e1', background: '#fff', color: '#475569', fontWeight: 600, fontSize: 13, cursor: 'pointer' }}>
                  Cancel
                </button>
                <button type="submit" disabled={addFeeBusy} style={{ padding: '9px 24px', borderRadius: 8, border: 'none', background: 'linear-gradient(135deg,#6366f1,#8b5cf6)', color: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6, opacity: addFeeBusy ? 0.7 : 1 }}>
                  <Plus size={14}/> {addFeeBusy ? 'Saving…' : 'Save Due'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* ── Add / Edit Modal ── */}
      {modal && ReactDOM.createPortal(
        <div onClick={closeModal} style={{ position: 'fixed', inset: 0, zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(15,23,42,0.55)' }}>
          <div onClick={e => e.stopPropagation()} style={{ width: '100%', maxWidth: '760px', margin: '0 16px', borderRadius: '20px', overflow: 'hidden', boxShadow: '0 25px 60px rgba(0,0,0,0.35)', display: 'flex', flexDirection: 'column', maxHeight: '92vh', background: '#ffffff' }}>

            <div style={{ background: '#1a56db', padding: '18px 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div style={{ width: 40, height: 40, borderRadius: 12, background: 'rgba(255,255,255,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <User size={20} color="#fff"/>
                </div>
                <div>
                  <div style={{ fontWeight: 700, color: '#fff', fontSize: 16 }}>{editId ? 'Edit Student' : 'Add New Student'}</div>
                  <div style={{ color: '#bfdbfe', fontSize: 12, marginTop: 2 }}>{editId ? 'Update student record' : 'Fill in all required fields below'}</div>
                </div>
              </div>
              <button onClick={() => setModal(false)} style={{ width: 34, height: 34, borderRadius: 8, border: 'none', background: 'rgba(255,255,255,0.18)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <X size={16} color="#fff"/>
              </button>
            </div>

            <div style={{ overflowY: 'auto', flex: 1, background: '#f1f5f9' }}>
              <form onSubmit={submit}>

                {/* ACADEMIC INFO */}
                <div style={{ marginBottom: 2 }}>
                  <SectionHead icon={GraduationCap} label="Academic Info" />
                  <div style={{ background: '#ffffff', padding: '18px 24px 20px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                    <div style={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'center', gap: 20, padding: '14px 16px', background: '#f0f4ff', borderRadius: 12, border: '1.5px dashed #93c5fd' }}>
                      <div style={{ width: 72, height: 72, borderRadius: '50%', overflow: 'hidden', background: '#dbeafe', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, border: '2px solid #93c5fd' }}>
                        {photoPreview ? <img src={photoPreview} alt="preview" style={{ width: '100%', height: '100%', objectFit: 'cover' }}/> : <User size={28} color="#60a5fa"/>}
                      </div>
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 600, color: '#1e40af', marginBottom: 4 }}>Student Photo</div>
                        <div style={{ fontSize: 11, color: '#64748b', marginBottom: 8 }}>JPG or PNG, max 2MB</div>
                        <label htmlFor="studentPhoto" style={{ display: 'inline-block', padding: '6px 14px', background: '#1d4ed8', color: '#fff', borderRadius: 6, fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
                          {photoPreview ? 'Change Photo' : 'Upload Photo'}
                        </label>
                        <input id="studentPhoto" type="file" accept="image/*" onChange={handlePhoto} style={{ display: 'none' }}/>
                        {photoPreview && (
                          <button type="button" onClick={() => { setPhotoFile(null); setPhotoPreview(''); }}
                            style={{ marginLeft: 8, padding: '6px 12px', background: '#fee2e2', color: '#dc2626', border: 'none', borderRadius: 6, fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>Remove</button>
                        )}
                      </div>
                    </div>
                    {[
                      { label: 'Full Name',   key: 'name',        required: true, placeholder: 'e.g. Rahul Sharma' },
                      { label: 'Roll Number', key: 'rollNo',      required: true, placeholder: 'e.g. 42' },
                      { label: 'Class',       key: 'class',       required: true, placeholder: 'e.g. 10' },
                      { label: 'Section',     key: 'section',     placeholder: 'e.g. A' },
                      { label: 'Admission No',key: 'admissionNo' },
                    ].map(f => (
                      <div key={f.key}>
                        <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#475569', marginBottom: 6 }}>{f.label}{f.required && <span style={{ color: '#ef4444' }}> *</span>}</label>
                        <input value={form[f.key]} onChange={set(f.key)} required={f.required} placeholder={f.placeholder || ''}
                          style={{ background: '#f8fafc', border: '1.5px solid #e2e8f0', color: '#1e293b', borderRadius: 8, padding: '9px 12px', width: '100%', fontSize: 13, outline: 'none', boxSizing: 'border-box' }}/>
                      </div>
                    ))}
                    <div>
                      <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#475569', marginBottom: 6 }}>Admission Date</label>
                      <input type="date" value={form.admissionDate?.slice(0, 10)} onChange={set('admissionDate')}
                        style={{ background: '#f8fafc', border: '1.5px solid #e2e8f0', color: '#1e293b', borderRadius: 8, padding: '9px 12px', width: '100%', fontSize: 13, outline: 'none', boxSizing: 'border-box' }}/>
                    </div>
                  </div>
                </div>

                {/* PERSONAL INFO */}
                <div style={{ marginBottom: 2 }}>
                  <SectionHead icon={Heart} label="Personal Info" />
                  <div style={{ background: '#ffffff', padding: '18px 24px 20px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                    <div>
                      <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#475569', marginBottom: 6 }}>Date of Birth</label>
                      <input type="date" value={form.dob?.slice(0, 10)} onChange={set('dob')}
                        style={{ background: '#f8fafc', border: '1.5px solid #e2e8f0', color: '#1e293b', borderRadius: 8, padding: '9px 12px', width: '100%', fontSize: 13, outline: 'none', boxSizing: 'border-box' }}/>
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#475569', marginBottom: 6 }}>Gender</label>
                      <select value={form.gender} onChange={set('gender')}
                        style={{ background: '#f8fafc', border: '1.5px solid #e2e8f0', color: '#1e293b', borderRadius: 8, padding: '9px 12px', width: '100%', fontSize: 13, outline: 'none', boxSizing: 'border-box' }}>
                        <option value="">Select</option><option>Male</option><option>Female</option><option>Other</option>
                      </select>
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#475569', marginBottom: 6 }}>Category</label>
                      <select value={form.category} onChange={set('category')}
                        style={{ background: '#f8fafc', border: '1.5px solid #e2e8f0', color: '#1e293b', borderRadius: 8, padding: '9px 12px', width: '100%', fontSize: 13, outline: 'none', boxSizing: 'border-box' }}>
                        <option value="">General</option><option>SC</option><option>ST</option><option>OBC</option><option>EWS</option>
                      </select>
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#475569', marginBottom: 6 }}>Aadhaar Number (Student)</label>
                      <input value={form.aadhaarNo} onChange={setAadhaar('aadhaarNo')} placeholder="12-digit number" maxLength={12} inputMode="numeric"
                        style={{ background: '#f8fafc', border: '1.5px solid #e2e8f0', color: '#1e293b', borderRadius: 8, padding: '9px 12px', width: '100%', fontSize: 13, outline: 'none', boxSizing: 'border-box' }}/>
                      {aadhaarError(form.aadhaarNo) && <div style={{ fontSize: 10, color: '#dc2626', marginTop: 4 }}>{aadhaarError(form.aadhaarNo)}</div>}
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#475569', marginBottom: 6 }}>PEN Number <span style={{ color: '#ef4444' }}>*</span></label>
                      <input value={form.penNo} onChange={set('penNo')} required placeholder="Permanent Education Number"
                        style={{ background: '#f8fafc', border: '1.5px solid #e2e8f0', color: '#1e293b', borderRadius: 8, padding: '9px 12px', width: '100%', fontSize: 13, outline: 'none', boxSizing: 'border-box' }}/>
                    </div>
                    <div style={{ gridColumn: '1 / -1' }}>
                      <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#475569', marginBottom: 6 }}>Home Address</label>
                      <input value={form.address} onChange={set('address')} placeholder="Street, City, State"
                        style={{ background: '#f8fafc', border: '1.5px solid #e2e8f0', color: '#1e293b', borderRadius: 8, padding: '9px 12px', width: '100%', fontSize: 13, outline: 'none', boxSizing: 'border-box' }}/>
                    </div>
                  </div>
                </div>

                {/* PARENT / GUARDIAN */}
                <div style={{ marginBottom: 2 }}>
                  <SectionHead icon={Users} label="Parent / Guardian" />
                  <div style={{ background: '#ffffff', padding: '18px 24px 20px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                    {[
                      { label: 'Parent/Guardian Name', key: 'parentName',    required: true },
                      { label: 'Phone',                key: 'parentPhone',   required: true, placeholder: '+91 98765 43210' },
                      { label: 'WhatsApp Number',      key: 'parentWhatsApp',placeholder: 'If different from phone' },
                      { label: 'Previous School',      key: 'previousSchool' },
                    ].map(f => (
                      <div key={f.key}>
                        <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#475569', marginBottom: 6 }}>{f.label}{f.required && <span style={{ color: '#ef4444' }}> *</span>}</label>
                        <input value={form[f.key]} onChange={set(f.key)} required={f.required} placeholder={f.placeholder || ''}
                          style={{ background: '#f8fafc', border: '1.5px solid #e2e8f0', color: '#1e293b', borderRadius: 8, padding: '9px 12px', width: '100%', fontSize: 13, outline: 'none', boxSizing: 'border-box' }}/>
                      </div>
                    ))}
                    {[
                      { label: 'Father Aadhaar Number', key: 'fatherAadhaarNo' },
                      { label: 'Mother Aadhaar Number', key: 'motherAadhaarNo' },
                      { label: 'Guardian Aadhaar Number', key: 'guardianAadhaarNo' },
                    ].map(f => (
                      <div key={f.key}>
                        <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#475569', marginBottom: 6 }}>{f.label}</label>
                        <input value={form[f.key]} onChange={setAadhaar(f.key)} placeholder="12-digit number" maxLength={12} inputMode="numeric"
                          style={{ background: '#f8fafc', border: '1.5px solid #e2e8f0', color: '#1e293b', borderRadius: 8, padding: '9px 12px', width: '100%', fontSize: 13, outline: 'none', boxSizing: 'border-box' }}/>
                        {aadhaarError(form[f.key]) && <div style={{ fontSize: 10, color: '#dc2626', marginTop: 4 }}>{aadhaarError(form[f.key])}</div>}
                      </div>
                    ))}
                  </div>
                </div>

                {/* REQUIRED DOCUMENTS — only meaningful once the student exists */}
                {editId && (
                  <div style={{ marginBottom: 2 }}>
                    <SectionHead icon={CreditCard} label="Required Documents" />
                    <div style={{ background: '#ffffff', padding: '18px 24px 20px' }}>
                      <DocumentManager studentId={editId} />
                    </div>
                  </div>
                )}

                {/* FEE DETAILS */}
                <div>
                  <SectionHead icon={IndianRupee} label="Fee Details" />
                  <div style={{ background: '#ffffff', padding: '18px 24px 20px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                    <div>
                      <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#1e293b', marginBottom: 6 }}>Fee Category</label>
                      <input value={form.feeCategory} onChange={set('feeCategory')} placeholder="e.g. Regular"
                        style={{ background: '#f8fafc', border: '1.5px solid #e2e8f0', color: '#1e293b', borderRadius: 8, padding: '9px 12px', width: '100%', fontSize: 13, outline: 'none', boxSizing: 'border-box' }}/>
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#1e293b', marginBottom: 6 }}>Actual Fees (₹)</label>
                      <input type="number" min="0" value={form.actualFees} onChange={set('actualFees')}
                        style={{ background: '#f8fafc', border: '1.5px solid #e2e8f0', color: '#1e293b', borderRadius: 8, padding: '9px 12px', width: '100%', fontSize: 13, outline: 'none', boxSizing: 'border-box' }}/>
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#1e293b', marginBottom: 6 }}>Concession (₹)</label>
                      <input type="number" min="0" value={form.concession} onChange={set('concession')}
                        style={{ background: '#f8fafc', border: '1.5px solid #e2e8f0', color: '#1e293b', borderRadius: 8, padding: '9px 12px', width: '100%', fontSize: 13, outline: 'none', boxSizing: 'border-box' }}/>
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#1e293b', marginBottom: 6 }}>Final Fees (₹)</label>
                      <div style={{ background: '#f0fdf4', border: '1.5px solid #bbf7d0', color: '#166534', borderRadius: 8, padding: '9px 12px', fontSize: 14, fontWeight: 700 }}>
                        ₹{Math.max(0, Number(form.actualFees || 0) - Number(form.concession || 0)).toLocaleString()}
                      </div>
                      <div style={{ fontSize: 10, color: '#64748b', marginTop: 4 }}>= Actual Fees − Concession</div>
                    </div>
                    {!editId && (
                      <div style={{ gridColumn: '1 / -1', padding: '10px 14px', background: '#eff4ff', borderRadius: 8, border: '1px solid #c7d2fe', display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span style={{ fontSize: 16 }}>ℹ️</span>
                        <span style={{ fontSize: 12, color: '#3730a3' }}>Adding Actual Fees here creates this student's current-year fee record automatically — it'll show up in <strong>Fee Management</strong> right after saving.</span>
                      </div>
                    )}
                    <div style={{ gridColumn: '1 / -1', padding: '10px 14px', background: '#fef9ec', borderRadius: 8, border: '1px solid #fde68a', display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ fontSize: 16 }}>ℹ️</span>
                      <span style={{ fontSize: 12, color: '#92400e' }}>Previous year dues are <strong>automatically carried forward</strong> when you use Bulk Promote in Settings.</span>
                    </div>
                  </div>
                </div>

                {/* Footer */}
                <div style={{ background: '#f8fafc', borderTop: '1.5px solid #e2e8f0', padding: '14px 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 }}>
                  <span style={{ fontSize: 12, color: '#475569' }}><span style={{ color: '#ef4444' }}>*</span> Required fields</span>
                  <div style={{ display: 'flex', gap: 10 }}>
                    <button type="button" onClick={() => setModal(false)}
                      style={{ padding: '9px 20px', borderRadius: 8, border: '1.5px solid #cbd5e1', background: '#fff', color: '#475569', fontWeight: 600, fontSize: 13, cursor: 'pointer' }}>Cancel</button>
                    <button type="submit"
                      style={{ padding: '9px 24px', borderRadius: 8, border: 'none', background: '#1a56db', color: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>
                      {editId ? 'Save Changes' : 'Add Student'}
                    </button>
                  </div>
                </div>

              </form>
            </div>
          </div>
        </div>,
        document.body
      )}

      <ImportModal open={!!importData} data={importData} fileName={importFile}
        expectedColumns={['name', 'rollNo', 'class']}
        onConfirm={handleImport} onClose={() => setImportData(null)}
      />
      <ConfirmModal open={!!del} title="Delete Student" message="This will permanently delete this student record."
        onConfirm={handleDelete} onCancel={() => setDel(null)}
      />
    </div>
  );
}
