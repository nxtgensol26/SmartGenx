import React, { useEffect, useState, useRef } from 'react';
import { Save, Download, MessageSquare, Phone, ArrowUpCircle, ArrowDownCircle, MoveRight, FileText, Printer, ChevronUp, ChevronDown, Camera, X, Zap } from 'lucide-react';
import api from '../../api';
import toast from 'react-hot-toast';
import { getSchoolName } from '../../utils/schoolProfile';
import { formatDate } from '../../utils/date';

const nextClass = (cls) => { const n = parseInt(cls); return isNaN(n) ? cls : String(n + 1); };
const prevClass = (cls) => { const n = parseInt(cls); return isNaN(n) || n <= 1 ? cls : String(n - 1); };

const printTC = (student) => {
  const html = `<!DOCTYPE html><html><head><title>Transfer Certificate</title>
  <style>
    *{box-sizing:border-box;margin:0;padding:0;}
    body{font-family:'Segoe UI',Arial,sans-serif;background:#fff;color:#1e293b;padding:32px;}
    .tc{max-width:680px;margin:0 auto;border:2px solid #1e293b;padding:32px;}
    .header{text-align:center;border-bottom:3px double #1e293b;padding-bottom:16px;margin-bottom:20px;}
    .school{font-size:22px;font-weight:900;} .tc-title{font-size:16px;font-weight:800;letter-spacing:.12em;margin:10px 0 4px;text-decoration:underline;}
    .tc-no{font-size:12px;color:#475569;}
    .row{display:flex;gap:8px;margin-bottom:12px;font-size:13px;}
    .lbl{min-width:220px;font-weight:600;color:#475569;}
    .val{flex:1;border-bottom:1px solid #cbd5e1;padding-bottom:2px;}
    .sign{margin-top:48px;display:flex;justify-content:space-between;font-size:12px;}
    .footer{text-align:center;font-size:10px;color:#94a3b8;margin-top:20px;border-top:1px solid #e2e8f0;padding-top:12px;}
  </style></head><body><div class="tc">
    <div class="header">
      <div class="school">${getSchoolName()}</div>
      <div style="font-size:12px;color:#64748b;margin-top:4px;">Affiliated to CBSE / State Board</div>
      <div class="tc-title">TRANSFER CERTIFICATE</div>
      <div class="tc-no">TC No: TC-${student._id?.slice(-6).toUpperCase() || Date.now()}&nbsp;|&nbsp;Date: ${formatDate(new Date())}</div>
    </div>
    <div class="row"><span class="lbl">1. Student's Full Name</span><span class="val">${student.name||''}</span></div>
    <div class="row"><span class="lbl">2. Father's / Guardian's Name</span><span class="val">${student.parentName||''}</span></div>
    <div class="row"><span class="lbl">3. Date of Birth</span><span class="val">${student.dob?formatDate(student.dob):''}</span></div>
    <div class="row"><span class="lbl">4. Gender</span><span class="val">${student.gender||''}</span></div>
    <div class="row"><span class="lbl">5. Category</span><span class="val">${student.category||'General'}</span></div>
    <div class="row"><span class="lbl">6. Aadhaar Number</span><span class="val">${student.aadhaarNo||''}</span></div>
    <div class="row"><span class="lbl">7. Admission Number</span><span class="val">${student.admissionNo||''}</span></div>
    <div class="row"><span class="lbl">8. Date of Admission</span><span class="val">${student.admissionDate?formatDate(student.admissionDate):''}</span></div>
    <div class="row"><span class="lbl">9. Class Last Studied</span><span class="val">Class ${student.class||''}${student.section?'-'+student.section:''}</span></div>
    <div class="row"><span class="lbl">10. Date of Leaving</span><span class="val">${formatDate(new Date())}</span></div>
    <div class="row"><span class="lbl">11. Reason for Leaving</span><span class="val">Transfer / Completion of Studies</span></div>
    <div class="row"><span class="lbl">12. Conduct &amp; Character</span><span class="val">Good</span></div>
    <div class="row"><span class="lbl">13. Fee Dues Cleared</span><span class="val">Yes</span></div>
    <div class="row"><span class="lbl">14. Eligible for Admission to</span><span class="val">Class ${nextClass(student.class||'0')}</span></div>
    <div class="sign">
      <div>Class Teacher<br/><br/><span style="border-top:1px solid #1e293b;display:block;width:160px;margin-top:4px;"></span></div>
      <div style="text-align:center">Principal / HM<br/><br/><span style="border-top:1px solid #1e293b;display:block;width:160px;margin-top:4px;"></span></div>
      <div style="text-align:right">School Seal<br/><br/><span style="border-top:1px solid #1e293b;display:block;width:160px;margin-top:4px;"></span></div>
    </div>
    <div class="footer">Computer-generated TC · Valid only with seal and principal signature · SmartGenX · NxtGenSol</div>
  </div></body></html>`;
  const iframe = document.createElement('iframe');
  iframe.style.cssText = 'position:fixed;top:-9999px;left:-9999px;width:900px;height:700px;border:none;';
  document.body.appendChild(iframe);
  iframe.contentDocument.open(); iframe.contentDocument.write(html); iframe.contentDocument.close();
  iframe.contentWindow.focus();
  setTimeout(() => { iframe.contentWindow.print(); setTimeout(() => document.body.removeChild(iframe), 2000); }, 400);
};

export default function AdminSettings() {
  const [school, setSchool] = useState({ name: '', address: '', board: '', phone: '', email: '', academicYear: '', website: '', automationWebhookUrl: '' });
  const [logoPreview, setLogoPreview] = useState(null); // current logo URL
  const [logoFile, setLogoFile]       = useState(null); // new file to upload
  const logoInputRef = useRef();
  const [twilio, setTwilio] = useState({ sid: '', token: '', phone: '' });
  const [whatsapp, setWhatsapp] = useState({
    metaPhoneNumberId: '', metaAccessToken: '', metaTemplateName: '', metaTemplateLang: 'en',
    number: '', businessName: '',
  });
  const [waTestTo, setWaTestTo] = useState('');
  const [waTesting, setWaTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savingWA, setSavingWA] = useState(false);
  const [backing, setBacking] = useState(false);

  // Automations — scheduled reminders/alerts run by the server automatically
  const [auto, setAuto] = useState({
    feeReminders:     { enabled: false, time: '08:00' },
    attendanceAlerts: { enabled: false, time: '10:30' },
    examReminders:    { enabled: false, time: '08:00', daysBefore: 3 },
    holidayNotices:   { enabled: false, time: '17:00' },
    autoReceipt:      { enabled: false },
  });
  const [savingAuto, setSavingAuto] = useState(false);

  // Promote / Demote / TC state
  const [students, setStudents] = useState([]);
  const [ptTab, setPtTab]         = useState('promote');
  const [ptScope, setPtScope]     = useState('single');
  const [ptClass, setPtClass]     = useState('');
  const [ptToClass, setPtToClass] = useState('');
  const [ptStudent, setPtStudent] = useState('');
  const [ptNewClass, setPtNewClass]     = useState('');
  const [ptNewSection, setPtNewSection] = useState('');
  const [ptBusy, setPtBusy] = useState(false);

  useEffect(() => {
    api.get('/settings/school').then(r => {
      if (r.data) {
        setSchool({
          name: r.data.name || '', address: r.data.address || '', board: r.data.board || '',
          phone: r.data.phone || '', email: r.data.email || '',
          academicYear: r.data.academicYear || r.data.academic_year || '',
          website: r.data.website || '',
          automationWebhookUrl: r.data.automationWebhookUrl || r.data.automation_webhook_url || '',
        });
        if (r.data.logo) setLogoPreview(r.data.logo);
        if (r.data.twilioConfig) {
          const c = r.data.twilioConfig;
          setTwilio({ sid: c.sid || '', token: c.token || '', phone: c.phone || '' });
          setWhatsapp({
            metaPhoneNumberId: c.metaPhoneNumberId || '', metaAccessToken: c.metaAccessToken || '',
            metaTemplateName: c.metaTemplateName || '', metaTemplateLang: c.metaTemplateLang || 'en',
            number: c.whatsapp || '', businessName: c.whatsappBusinessName || '',
          });
        }
      }
    }).catch(() => {});
    api.get('/settings/automations').then(r => {
      if (r.data && Object.keys(r.data).length) setAuto(a => ({ ...a, ...r.data }));
    }).catch(() => {});
    api.get('/students').then(r => setStudents(r.data || [])).catch(() => {});
  }, []);

  const saveAutomations = async (e) => {
    e.preventDefault();
    setSavingAuto(true);
    try {
      await api.put('/settings/automations', auto);
      toast.success('Automations saved — they run automatically at the set times');
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to save automations');
    } finally { setSavingAuto(false); }
  };

  const setAutoField = (job, field) => (e) => {
    const value = field === 'enabled' ? e.target.checked : e.target.value;
    setAuto(a => ({ ...a, [job]: { ...a[job], [field]: value } }));
  };

  const classList = [...new Set(students.map(s => s.class).filter(Boolean))].sort((a,b) => parseInt(a)-parseInt(b));

  const runPromotion = async () => {
    setPtBusy(true);
    try {
      if (ptTab === 'promote') {
        if (ptScope === 'all') {
          const r = await api.post('/students/promote-all', {});
          toast.success(`✅ Promoted ${r.data.updated} students (all classes +1)`);
        } else {
          if (!ptClass) { toast.error('Select a class'); return; }
          const to = ptToClass || nextClass(ptClass);
          const r = await api.post('/students/bulk-promote', { fromClass: ptClass, toClass: to });
          toast.success(`✅ Promoted ${r.data.updated} students: Class ${ptClass} → ${to}`);
        }
      } else if (ptTab === 'demote') {
        const r = await api.post('/students/demote', { fromClass: ptScope==='all' ? undefined : ptClass, all: ptScope==='all' });
        toast.success(`✅ Demoted ${r.data.updated} students`);
      } else if (ptTab === 'manual') {
        if (!ptNewClass) { toast.error('Enter new class'); return; }
        const payload = ptStudent
          ? { studentId: ptStudent, newClass: ptNewClass, newSection: ptNewSection }
          : { fromClass: ptClass,   newClass: ptNewClass, newSection: ptNewSection };
        const r = await api.post('/students/manual-move', payload);
        toast.success(`✅ Moved ${r.data.updated} student(s) to Class ${ptNewClass}`);
      }
      api.get('/students').then(r => setStudents(r.data || [])).catch(() => {});
      setPtClass(''); setPtToClass(''); setPtStudent(''); setPtNewClass(''); setPtNewSection('');
    } catch (err) { toast.error(err.response?.data?.error || 'Action failed'); }
    finally { setPtBusy(false); }
  };

  const saveSchool = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (logoFile) {
        const fd = new FormData();
        Object.entries(school).forEach(([k, v]) => fd.append(k, v));
        fd.append('logo', logoFile);
        const res = await api.put('/settings/school', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
        if (res.data?.logo) setLogoPreview(res.data.logo);
        setLogoFile(null);
      } else {
        await api.put('/settings/school', school);
      }
      toast.success('School profile saved');
    } catch { toast.error('Save failed'); }
    finally { setSaving(false); }
  };

  const saveTwilio = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.put('/settings/twilio', { ...twilio, whatsapp: whatsapp.number });
      toast.success('Twilio SMS config saved');
    } catch { toast.error('Save failed'); }
    finally { setSaving(false); }
  };

  const saveWhatsApp = async (e) => {
    e.preventDefault();
    setSavingWA(true);
    try {
      await api.put('/settings/twilio', {
        whatsapp: whatsapp.number, whatsappBusinessName: whatsapp.businessName,
        metaPhoneNumberId: whatsapp.metaPhoneNumberId, metaAccessToken: whatsapp.metaAccessToken,
        metaTemplateName: whatsapp.metaTemplateName, metaTemplateLang: whatsapp.metaTemplateLang,
      });
      toast.success('WhatsApp config saved');
    } catch { toast.error('Save failed'); }
    finally { setSavingWA(false); }
  };

  const sendWaTest = async () => {
    if (!waTestTo.trim()) return toast.error('Enter a phone number to send the test to');
    setWaTesting(true);
    try {
      const r = await api.post('/settings/whatsapp-test', { to: waTestTo.trim() });
      toast.success(r.data.message);
    } catch (err) {
      toast.error(err.response?.data?.error || 'Test failed');
    } finally { setWaTesting(false); }
  };

  const backup = async () => {
    setBacking(true);
    try {
      const res = await api.post('/settings/backup', {}, { responseType: 'blob' });
      const url = URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement('a');
      a.href = url;
      a.download = `backup-${Date.now()}.json`;
      a.click();
      toast.success('Backup downloaded');
    } catch { toast.error('Backup failed'); }
    finally { setBacking(false); }
  };

  const setS = (k) => (e) => setSchool(s => ({ ...s, [k]: e.target.value }));
  const setT = (k) => (e) => setTwilio(t => ({ ...t, [k]: e.target.value }));
  const setWA = (k) => (e) => setWhatsapp(w => ({ ...w, [k]: e.target.value }));

  return (
    <div className="p-6 space-y-6 fade-in">
      <h1 className="text-2xl font-bold text-slate-200">Settings</h1>

      {/* School Profile */}
      <form onSubmit={saveSchool} className="card space-y-4">
        <h2 className="font-semibold text-slate-200">School Profile</h2>

        {/* Logo Upload */}
        <div style={{ display:'flex', alignItems:'center', gap:16 }}>
          {/* Logo preview */}
          <div style={{ width:72, height:72, borderRadius:14, border:'2px dashed rgba(99,102,241,0.4)', overflow:'hidden', display:'flex', alignItems:'center', justifyContent:'center', background:'rgba(99,102,241,0.06)', flexShrink:0, cursor:'pointer', position:'relative' }}
            onClick={() => logoInputRef.current?.click()}>
            {(logoFile ? URL.createObjectURL(logoFile) : logoPreview)
              ? <img src={logoFile ? URL.createObjectURL(logoFile) : `/api${logoPreview}`} alt="logo"
                  style={{ width:'100%', height:'100%', objectFit:'cover' }}
                  onError={e => { e.target.style.display='none'; }}/>
              : <Camera size={24} style={{ color:'#6366f1', opacity:0.5 }}/>
            }
          </div>
          <div style={{ flex:1 }}>
            <div style={{ fontSize:13, fontWeight:700, color:'#1e293b', marginBottom:4 }}>School Logo</div>
            <div style={{ fontSize:11, color:'#64748b', marginBottom:8 }}>JPEG, PNG or WebP · max 2 MB · displayed on receipts and reports</div>
            <div style={{ display:'flex', gap:8 }}>
              <button type="button" onClick={() => logoInputRef.current?.click()}
                style={{ padding:'6px 14px',borderRadius:8,border:'1.5px solid rgba(99,102,241,0.4)',background:'rgba(99,102,241,0.08)',color:'#6366f1',fontWeight:700,fontSize:12,cursor:'pointer',display:'flex',alignItems:'center',gap:5 }}>
                <Camera size={13}/> {logoFile ? 'Change' : 'Upload Logo'}
              </button>
              {(logoFile || logoPreview) && (
                <button type="button" onClick={() => { setLogoFile(null); setLogoPreview(null); if(logoInputRef.current) logoInputRef.current.value=''; }}
                  style={{ padding:'6px 10px',borderRadius:8,border:'1.5px solid rgba(220,38,38,0.3)',background:'rgba(220,38,38,0.06)',color:'#dc2626',fontWeight:700,fontSize:12,cursor:'pointer',display:'flex',alignItems:'center',gap:4 }}>
                  <X size={12}/> Remove
                </button>
              )}
            </div>
          </div>
          <input ref={logoInputRef} type="file" accept="image/jpeg,image/png,image/webp" style={{ display:'none' }}
            onChange={e => {
              const file = e.target.files?.[0];
              if (!file) return;
              if (file.size > 2 * 1024 * 1024) { toast.error('Logo must be under 2 MB'); return; }
              setLogoFile(file);
            }}/>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div><label className="label">School Name</label><input className="input" value={school.name} onChange={setS('name')}/></div>
          <div><label className="label">Board</label><input className="input" value={school.board} onChange={setS('board')} placeholder="CBSE / ICSE / State"/></div>
          <div><label className="label">Phone</label><input className="input" value={school.phone} onChange={setS('phone')}/></div>
          <div><label className="label">Email</label><input className="input" type="email" value={school.email} onChange={setS('email')}/></div>
          <div><label className="label">Website</label><input className="input" value={school.website} onChange={setS('website')} placeholder="https://myschool.edu"/></div>
          <div><label className="label">Current Academic Year</label><input className="input" value={school.academicYear} onChange={setS('academicYear')} placeholder="e.g. 2025-2026"/></div>
        </div>
        <div><label className="label">Address</label><input className="input" value={school.address} onChange={setS('address')}/></div>
        <div className="flex justify-end">
          <button type="submit" disabled={saving} className="btn-primary flex items-center gap-2"><Save size={14}/> {saving ? 'Saving…' : 'Save Profile'}</button>
        </div>
      </form>

      {/* Twilio SMS Config */}
      <form onSubmit={saveTwilio} className="card space-y-4">
        <div className="flex items-center gap-2">
          <Phone size={18} className="text-blue-400"/>
          <h2 className="font-semibold text-slate-200">Twilio SMS Configuration</h2>
        </div>
        <p className="text-xs text-slate-500">Used for sending SMS fee reminders to parents. Get credentials from <span className="text-brand">twilio.com</span></p>
        <div className="grid grid-cols-2 gap-3">
          <div><label className="label">Account SID</label><input className="input" type="password" value={twilio.sid} onChange={setT('sid')} placeholder="ACxx..."/></div>
          <div><label className="label">Auth Token</label><input className="input" type="password" value={twilio.token} onChange={setT('token')} placeholder="••••••••"/></div>
          <div className="col-span-2"><label className="label">Twilio SMS Phone Number</label><input className="input" value={twilio.phone} onChange={setT('phone')} placeholder="+1234567890"/></div>
        </div>
        <div className="flex justify-end">
          <button type="submit" disabled={saving} className="btn-primary flex items-center gap-2"><Save size={14}/> Save SMS Config</button>
        </div>
      </form>

      {/* WhatsApp Config */}
      <form onSubmit={saveWhatsApp} className="card space-y-4">
        <div className="flex items-center gap-2">
          <MessageSquare size={18} className="text-green-400"/>
          <h2 className="font-semibold text-slate-200">WhatsApp Configuration</h2>
        </div>
        <p className="text-xs text-slate-500">
          Used for automated fee reminders, absence alerts and payment receipts to parents —
          via the <b>Meta WhatsApp Cloud API</b> (developers.facebook.com), directly, no Twilio needed.
        </p>
        <div className="p-3 rounded-lg bg-green-500/8 border border-green-500/20 text-xs text-slate-500 space-y-1">
          <div className="font-semibold text-green-600 mb-1">Setup Guide (Meta for Developers)</div>
          <div>1. Create an app at developers.facebook.com → add the <b>WhatsApp</b> product</div>
          <div>2. Copy the <b>Phone Number ID</b> from WhatsApp → API Setup</div>
          <div>3. Generate a <b>permanent access token</b> (System User → Generate Token, whatsapp_business_messaging permission)</div>
          <div>4. To message parents who haven't messaged you first, create an approved <b>template</b> whose body is just <code>{'{{1}}'}</code> and enter its name below</div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className="label">Phone Number ID</label><input className="input" value={whatsapp.metaPhoneNumberId} onChange={setWA('metaPhoneNumberId')} placeholder="e.g. 123456789012345"/></div>
          <div><label className="label">Access Token (permanent)</label><input className="input" type="password" value={whatsapp.metaAccessToken} onChange={setWA('metaAccessToken')} placeholder="EAAG…"/></div>
          <div><label className="label">Template Name (recommended)</label><input className="input" value={whatsapp.metaTemplateName} onChange={setWA('metaTemplateName')} placeholder="e.g. school_notice"/></div>
          <div><label className="label">Template Language</label><input className="input" value={whatsapp.metaTemplateLang} onChange={setWA('metaTemplateLang')} placeholder="en"/></div>
          <div><label className="label">WhatsApp Number (display)</label><input className="input" value={whatsapp.number} onChange={setWA('number')} placeholder="+919876543210"/></div>
          <div><label className="label">Business / Display Name</label><input className="input" value={whatsapp.businessName} onChange={setWA('businessName')} placeholder="My School Name"/></div>
        </div>
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2">
            <input className="input" style={{width:180,padding:'8px 10px',fontSize:13}} value={waTestTo}
              onChange={e => setWaTestTo(e.target.value)} placeholder="Test number (+91…)"/>
            <button type="button" onClick={sendWaTest} disabled={waTesting} className="btn-secondary" style={{fontSize:12.5}}>
              {waTesting ? 'Sending…' : 'Send Test'}
            </button>
          </div>
          <button type="submit" disabled={savingWA} className="btn-primary flex items-center gap-2" style={{ background: 'linear-gradient(135deg,#25d366,#128c7e)', color: 'white' }}>
            <MessageSquare size={14}/> {savingWA ? 'Saving...' : 'Save WhatsApp Config'}
          </button>
        </div>
      </form>

      {/* Fee Receipt Automation (n8n webhook) */}
      <form onSubmit={saveSchool} className="card space-y-4">
        <div className="flex items-center gap-2">
          <MessageSquare size={18} className="text-green-400"/>
          <h2 className="font-semibold text-slate-200">Fee Receipt WhatsApp Automation</h2>
        </div>
        <p className="text-xs text-slate-500">
          When staff click "Send Receipt on WhatsApp" after a payment, the receipt details are POSTed as JSON
          to this webhook — your n8n workflow (or any automation tool) takes it from there and sends the WhatsApp
          message. This app never talks to a WhatsApp provider directly.
        </p>
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2">
            <label className="label">Automation Webhook URL (n8n)</label>
            <input className="input" value={school.automationWebhookUrl} onChange={setS('automationWebhookUrl')} placeholder="https://your-n8n-instance/webhook/fee-receipt"/>
          </div>
        </div>
        <div className="flex justify-end">
          <button type="submit" disabled={saving} className="btn-primary flex items-center gap-2"><Save size={14}/> {saving ? 'Saving…' : 'Save Webhook URL'}</button>
        </div>
      </form>

      {/* ── Automations — scheduled reminders & alerts ── */}
      <form onSubmit={saveAutomations} className="card space-y-4">
        <div className="flex items-center gap-2">
          <Zap size={18} className="text-yellow-400"/>
          <h2 className="font-semibold text-slate-200">Automations</h2>
        </div>
        <p className="text-xs text-slate-500">
          These run automatically every day at the times you set (the app must be open on this computer).
          Notifications always appear in the app's bell; WhatsApp messages to parents are also sent
          when WhatsApp is configured above (Meta Cloud API or Twilio).
        </p>

        {[
          { key: 'feeReminders',     label: 'Fee due reminders',    desc: 'Daily summary of pending fees + WhatsApp reminder to each defaulter\'s parent' },
          { key: 'attendanceAlerts', label: 'Absence alerts',       desc: 'Daily list of absent students + WhatsApp alert to their parents' },
          { key: 'examReminders',    label: 'Exam reminders',       desc: 'Notify everyone about exams coming up in the next few days' },
          { key: 'holidayNotices',   label: 'Holiday notices',      desc: 'Evening-before notice when tomorrow is a holiday' },
        ].map(({ key, label, desc }) => (
          <div key={key} className="flex items-center justify-between gap-3 py-2 border-b border-slate-700/40 flex-wrap">
            <div className="min-w-0">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={!!auto[key]?.enabled} onChange={setAutoField(key, 'enabled')} className="accent-indigo-500 w-4 h-4"/>
                <span className="text-sm font-medium text-slate-200">{label}</span>
              </label>
              <p className="text-[11px] text-slate-500 ml-6">{desc}</p>
            </div>
            <div className="flex items-center gap-2 flex-shrink-0">
              {key === 'examReminders' && (
                <>
                  <input type="number" min="1" max="30" value={auto.examReminders?.daysBefore ?? 3}
                    onChange={setAutoField('examReminders', 'daysBefore')}
                    className="input" style={{width:64,padding:'6px 8px',fontSize:13}} title="Days before exam"/>
                  <span className="text-[11px] text-slate-500">days before, at</span>
                </>
              )}
              <input type="time" value={auto[key]?.time || '08:00'} onChange={setAutoField(key, 'time')}
                className="input" style={{width:110,padding:'6px 8px',fontSize:13}}/>
            </div>
          </div>
        ))}

        <div className="flex items-center justify-between gap-3 py-2 flex-wrap">
          <div className="min-w-0">
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={!!auto.autoReceipt?.enabled} onChange={setAutoField('autoReceipt', 'enabled')} className="accent-indigo-500 w-4 h-4"/>
              <span className="text-sm font-medium text-slate-200">Auto WhatsApp receipt on every payment</span>
            </label>
            <p className="text-[11px] text-slate-500 ml-6">The moment a fee is collected, the receipt is WhatsApped to the parent — no clicks needed (requires Twilio WhatsApp)</p>
          </div>
        </div>

        <div className="flex justify-end">
          <button type="submit" disabled={savingAuto} className="btn-primary flex items-center gap-2">
            <Save size={14}/> {savingAuto ? 'Saving…' : 'Save Automations'}
          </button>
        </div>
      </form>

      {/* Backup */}
      <div className="card">
        <h2 className="font-semibold text-slate-200 mb-3">Database Backup</h2>
        <p className="text-sm text-slate-400 mb-4">Download a full JSON backup of your school's data.</p>
        <button onClick={backup} disabled={backing} className="btn-secondary flex items-center gap-2">
          <Download size={14}/> {backing ? 'Preparing...' : 'Download Backup'}
        </button>
      </div>

      {/* ── Student Promotion / Demotion / TC ── */}
      <div className="card" style={{padding:0,overflow:'hidden'}}>
        {/* Card header */}
        <div style={{background:'linear-gradient(135deg,#6366f1,#8b5cf6)',padding:'14px 20px',display:'flex',alignItems:'center',gap:10}}>
          <ArrowUpCircle size={18} color="#fff"/>
          <div>
            <div style={{fontWeight:800,color:'#fff',fontSize:15}}>Student Promotion / Demotion / TC</div>
            <div style={{fontSize:11,color:'#c4b5fd',marginTop:1}}>Promote, demote, manually move classes, or generate Transfer Certificates</div>
          </div>
        </div>

        {/* Tabs */}
        <div style={{display:'flex',borderBottom:'2px solid #e2e8f0',background:'#f8fafc'}}>
          {[
            { id:'promote', icon:ArrowUpCircle,   label:'Promote',     color:'#16a34a' },
            { id:'demote',  icon:ArrowDownCircle,  label:'Demote',      color:'#dc2626' },
            { id:'manual',  icon:MoveRight,        label:'Manual Move', color:'#0891b2' },
            { id:'tc',      icon:FileText,          label:'Issue TC',    color:'#7c3aed' },
          ].map(({ id, icon: Icon, label, color }) => (
            <button key={id} onClick={() => { setPtTab(id); setPtClass(''); setPtStudent(''); setPtNewClass(''); setPtScope('single'); }}
              style={{flex:1,padding:'10px 4px',border:'none',background:'transparent',cursor:'pointer',
                borderBottom: ptTab===id ? `3px solid ${color}` : '3px solid transparent',
                fontWeight: ptTab===id ? 700 : 500, fontSize:12,
                color: ptTab===id ? color : '#64748b',
                display:'flex',flexDirection:'column',alignItems:'center',gap:4,transition:'all .15s'}}>
              <Icon size={15}/>{label}
            </button>
          ))}
        </div>

        <div style={{padding:'20px',background:'#f8fafc',display:'grid',gap:14}}>

          {/* PROMOTE */}
          {ptTab === 'promote' && (<>
            <div style={{background:'#f0fdf4',border:'1px solid #bbf7d0',borderRadius:8,padding:'10px 14px',fontSize:12,color:'#166534'}}>
              Moves students up by 1 class. Outstanding fees are carried forward as previous dues automatically.
            </div>
            <div>
              <label className="label">Scope</label>
              <div style={{display:'flex',gap:8}}>
                {[['single','Single Class'],['all','All Classes']].map(([v,l]) => (
                  <button key={v} type="button" onClick={() => setPtScope(v)}
                    style={{flex:1,padding:'8px',borderRadius:8,border:`2px solid ${ptScope===v?'#16a34a':'#e2e8f0'}`,background:ptScope===v?'#f0fdf4':'#fff',color:ptScope===v?'#16a34a':'#475569',fontWeight:700,fontSize:12,cursor:'pointer'}}>
                    {l}
                  </button>
                ))}
              </div>
            </div>
            {ptScope === 'single' ? (<>
              <div>
                <label className="label">From Class *</label>
                <select value={ptClass} onChange={e => { setPtClass(e.target.value); setPtToClass(nextClass(e.target.value)); }} className="input">
                  <option value="">Select class</option>
                  {classList.map(c => <option key={c} value={c}>Class {c} — {students.filter(s=>s.class===c).length} students</option>)}
                </select>
              </div>
              <div>
                <label className="label">Promote To Class <span style={{color:'#94a3b8',fontWeight:400}}>(auto-filled, editable)</span></label>
                <input className="input" value={ptToClass || (ptClass ? nextClass(ptClass) : '')} onChange={e => setPtToClass(e.target.value)} placeholder={ptClass ? `Auto: ${nextClass(ptClass)}` : '—'}/>
              </div>
              {ptClass && (
                <div style={{background:'#fff',border:'1.5px solid #bbf7d0',borderRadius:8,padding:'12px 14px',fontSize:13}}>
                  <span style={{color:'#16a34a',fontWeight:700}}>{students.filter(s=>s.class===ptClass).length} students</span>
                  <span style={{color:'#475569'}}> in Class {ptClass} will be promoted to Class {ptToClass || nextClass(ptClass)}</span>
                </div>
              )}
            </>) : (
              <div style={{background:'#fff',border:'1.5px solid #e2e8f0',borderRadius:8,padding:'12px 14px'}}>
                <div style={{fontSize:12,fontWeight:700,color:'#1e293b',marginBottom:8}}>All classes will be promoted:</div>
                {classList.map(c => (
                  <div key={c} style={{display:'flex',justifyContent:'space-between',fontSize:12,padding:'4px 0',borderBottom:'1px solid #f1f5f9'}}>
                    <span style={{color:'#475569'}}>Class {c} ({students.filter(s=>s.class===c).length})</span>
                    <span style={{color:'#16a34a',fontWeight:700,display:'flex',alignItems:'center',gap:4}}><ChevronUp size={12}/> Class {nextClass(c)}</span>
                  </div>
                ))}
                <div style={{marginTop:8,fontSize:13,fontWeight:700,color:'#16a34a'}}>Total: {students.length} students</div>
              </div>
            )}
          </>)}

          {/* DEMOTE */}
          {ptTab === 'demote' && (<>
            <div style={{background:'#fef2f2',border:'1px solid #fecaca',borderRadius:8,padding:'10px 14px',fontSize:12,color:'#991b1b'}}>
              Moves students down by 1 class. Students in Class 1 are skipped.
            </div>
            <div>
              <label className="label">Scope</label>
              <div style={{display:'flex',gap:8}}>
                {[['single','Single Class'],['all','All Classes']].map(([v,l]) => (
                  <button key={v} type="button" onClick={() => setPtScope(v)}
                    style={{flex:1,padding:'8px',borderRadius:8,border:`2px solid ${ptScope===v?'#dc2626':'#e2e8f0'}`,background:ptScope===v?'#fef2f2':'#fff',color:ptScope===v?'#dc2626':'#475569',fontWeight:700,fontSize:12,cursor:'pointer'}}>
                    {l}
                  </button>
                ))}
              </div>
            </div>
            {ptScope === 'single' && (
              <div>
                <label className="label">Class to Demote *</label>
                <select value={ptClass} onChange={e => setPtClass(e.target.value)} className="input">
                  <option value="">Select class</option>
                  {classList.filter(c=>parseInt(c)>1).map(c => (
                    <option key={c} value={c}>Class {c} → Class {prevClass(c)} ({students.filter(s=>s.class===c).length} students)</option>
                  ))}
                </select>
              </div>
            )}
            {ptScope === 'all' && (
              <div style={{background:'#fff',border:'1.5px solid #fecaca',borderRadius:8,padding:'12px 14px'}}>
                {classList.filter(c=>parseInt(c)>1).map(c => (
                  <div key={c} style={{display:'flex',justifyContent:'space-between',fontSize:12,padding:'4px 0',borderBottom:'1px solid #fef2f2'}}>
                    <span style={{color:'#475569'}}>Class {c} ({students.filter(s=>s.class===c).length})</span>
                    <span style={{color:'#dc2626',fontWeight:700,display:'flex',alignItems:'center',gap:4}}><ChevronDown size={12}/> Class {prevClass(c)}</span>
                  </div>
                ))}
              </div>
            )}
          </>)}

          {/* MANUAL MOVE */}
          {ptTab === 'manual' && (<>
            <div style={{background:'#f0f9ff',border:'1px solid #bae6fd',borderRadius:8,padding:'10px 14px',fontSize:12,color:'#0369a1'}}>
              Manually set any student or entire class to any class and section.
            </div>
            <div>
              <label className="label">Move</label>
              <div style={{display:'flex',gap:8}}>
                {[['student','Single Student'],['class','Entire Class']].map(([v,l]) => (
                  <button key={v} type="button" onClick={() => setPtScope(v)}
                    style={{flex:1,padding:'8px',borderRadius:8,border:`2px solid ${ptScope===v?'#0891b2':'#e2e8f0'}`,background:ptScope===v?'#f0f9ff':'#fff',color:ptScope===v?'#0891b2':'#475569',fontWeight:700,fontSize:12,cursor:'pointer'}}>
                    {l}
                  </button>
                ))}
              </div>
            </div>
            {ptScope === 'student' ? (
              <div>
                <label className="label">Select Student *</label>
                <select value={ptStudent} onChange={e => setPtStudent(e.target.value)} className="input">
                  <option value="">Select student</option>
                  {students.map(s => <option key={s._id} value={s._id}>{s.name} — Class {s.class}{s.section?'-'+s.section:''}</option>)}
                </select>
              </div>
            ) : (
              <div>
                <label className="label">From Class *</label>
                <select value={ptClass} onChange={e => setPtClass(e.target.value)} className="input">
                  <option value="">Select class</option>
                  {classList.map(c => <option key={c} value={c}>Class {c} ({students.filter(s=>s.class===c).length} students)</option>)}
                </select>
              </div>
            )}
            <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:12}}>
              <div>
                <label className="label">New Class *</label>
                <input className="input" value={ptNewClass} onChange={e => setPtNewClass(e.target.value)} placeholder="e.g. 6"/>
              </div>
              <div>
                <label className="label">New Section (optional)</label>
                <input className="input" value={ptNewSection} onChange={e => setPtNewSection(e.target.value)} placeholder="e.g. A"/>
              </div>
            </div>
          </>)}

          {/* TC */}
          {ptTab === 'tc' && (<>
            <div style={{background:'#faf5ff',border:'1px solid #e9d5ff',borderRadius:8,padding:'10px 14px',fontSize:12,color:'#6b21a8'}}>
              Generate and print a Transfer Certificate for any student.
            </div>
            <div>
              <label className="label">Select Student *</label>
              <select value={ptStudent} onChange={e => setPtStudent(e.target.value)} className="input">
                <option value="">Select student</option>
                {students.map(s => <option key={s._id} value={s._id}>{s.name} — Class {s.class}{s.section?'-'+s.section:''}</option>)}
              </select>
            </div>
            {ptStudent && (() => {
              const s = students.find(st => st._id === ptStudent);
              return s ? (
                <div style={{background:'#fff',border:'1.5px solid #e9d5ff',borderRadius:8,padding:'14px',fontSize:12}}>
                  <div style={{fontWeight:700,fontSize:13,color:'#1e293b',marginBottom:8}}>{s.name}</div>
                  {[['Class',`${s.class}${s.section?'-'+s.section:''}`],['Parent',s.parentName||'—'],['Phone',s.parentPhone||'—'],['DOB',formatDate(s.dob)],['Adm No',s.admissionNo||'—']].map(([l,v]) => (
                    <div key={l} style={{display:'flex',justifyContent:'space-between',padding:'3px 0',borderBottom:'1px solid #f3e8ff'}}>
                      <span style={{color:'#7c3aed',fontWeight:600}}>{l}</span>
                      <span style={{color:'#1e293b'}}>{v}</span>
                    </div>
                  ))}
                </div>
              ) : null;
            })()}
          </>)}

          {/* Action button */}
          <div style={{display:'flex',justifyContent:'flex-end',paddingTop:4,borderTop:'1px solid #e2e8f0'}}>
            {ptTab === 'tc' ? (
              <button onClick={() => { const s = students.find(st=>st._id===ptStudent); if(!s) return toast.error('Select a student'); printTC(s); }}
                style={{padding:'9px 22px',borderRadius:8,border:'none',background:'#7c3aed',color:'#fff',fontWeight:700,fontSize:13,cursor:'pointer',display:'flex',alignItems:'center',gap:6}}>
                <Printer size={14}/> Print TC
              </button>
            ) : (
              <button onClick={runPromotion} disabled={ptBusy}
                style={{padding:'9px 22px',borderRadius:8,border:'none',fontWeight:700,fontSize:13,cursor:'pointer',display:'flex',alignItems:'center',gap:6,
                  background: ptTab==='promote'?'#16a34a':ptTab==='demote'?'#dc2626':'#0891b2', color:'#fff',
                  opacity: ptBusy ? 0.7 : 1}}>
                {ptBusy ? 'Processing…' : ptTab==='promote' ? '↑ Promote Students' : ptTab==='demote' ? '↓ Demote Students' : '→ Move Students'}
              </button>
            )}
          </div>
        </div>
      </div>

    </div>
  );
}
