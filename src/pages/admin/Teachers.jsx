import React, { useEffect, useState, useRef, useCallback } from 'react';
import ReactDOM from 'react-dom';
import { Plus, Edit, Trash2, X, Lock, Unlock, Eye, EyeOff, RefreshCw, History, User, CreditCard, BookOpen, Shield, FileText } from 'lucide-react';
import api, { resolveAssetBase } from '../../api';
import toast from 'react-hot-toast';
import DataTable from '../../components/DataTable';
import { SectionHead } from '../../components/ModalSection';
import ConfirmModal from '../../components/ConfirmModal';
import PageToolbar from '../../components/PageToolbar';
import Toggle from '../../components/Toggle';
import CvUpload from '../../components/CvUpload';
import { formatDate } from '../../utils/date';

const EMPTY = { name: '', username: '', password: '', assignedClasses: '', assignedSubjects: '', permissions: { attendance: true, marks: true, homework: true }, bankName: '', accountNo: '', ifscCode: '', branchName: '' };

export default function AdminTeachers() {
  const [teachers, setTeachers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [editId, setEditId] = useState(null);
  const [del, setDel] = useState(null);
  const [showPwd, setShowPwd] = useState(false);
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState('');
  const [resetModal, setResetModal] = useState(null);
  const [newPwd, setNewPwd] = useState('');
  const [logModal, setLogModal] = useState(null);
  const [bulkLockConfirm, setBulkLockConfirm] = useState(null);
  const printRef = useRef();

  const load = () => {
    setLoading(true);
    api.get('/teachers').then((r) => setTeachers(r.data)).catch(() => toast.error('Load failed')).finally(() => setLoading(false));
  };
  useEffect(load, []);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: typeof e === 'object' && e.target ? e.target.value : e }));
  const setPerm = (k) => (v) => setForm((f) => ({ ...f, permissions: { ...f.permissions, [k]: v } }));

  const handlePhoto = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setPhotoFile(file);
    setPhotoPreview(URL.createObjectURL(file));
  };

  const closeModal = useCallback(() => { setModal(false); }, []);

  useEffect(() => {
    if (!modal) return;
    const onKey = (e) => { if (e.key === 'Escape') closeModal(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modal, closeModal]);

  const openAdd = () => { setForm(EMPTY); setEditId(null); setPhotoFile(null); setPhotoPreview(''); setModal(true); };
  const openEdit = (t) => {
    // Null/undefined fields from the API (e.g. bank details never filled in)
    // must fall back to EMPTY's '' defaults, or React logs "controlled input
    // received null" and the field becomes uncontrolled.
    const safe = { ...t };
    for (const k of Object.keys(EMPTY)) {
      if (safe[k] === null || safe[k] === undefined) safe[k] = EMPTY[k];
    }
    setForm({ ...EMPTY, ...safe, password: '', assignedClasses: t.assignedClasses?.join(', ') || '', assignedSubjects: t.assignedSubjects?.join(', ') || '' });
    setEditId(t._id);
    setPhotoFile(null);
    setPhotoPreview(t.photo ? `${resolveAssetBase()}${t.photo}` : '');
    setModal(true);
  };

  const submit = async (e) => {
    e.preventDefault();
    try {
      const fd = new FormData();
      fd.append('name', form.name);
      fd.append('username', form.username);
      if (form.password) fd.append('password', form.password);
      fd.append('assignedClasses', JSON.stringify(form.assignedClasses.split(',').map(s => s.trim()).filter(Boolean)));
      fd.append('assignedSubjects', JSON.stringify(form.assignedSubjects.split(',').map(s => s.trim()).filter(Boolean)));
      fd.append('permissions', JSON.stringify(form.permissions));
      fd.append('bankName', form.bankName || '');
      fd.append('accountNo', form.accountNo || '');
      fd.append('ifscCode', form.ifscCode || '');
      fd.append('branchName', form.branchName || '');
      if (photoFile) fd.append('photo', photoFile);
      if (editId) await api.put(`/teachers/${editId}`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      else await api.post('/teachers', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      toast.success(editId ? 'Teacher updated' : 'Teacher added');
      setModal(false); load();
    } catch (err) {
      // Show the exact field problem (e.g. "Username contains invalid characters")
      // instead of a generic "Validation failed".
      const d = err.response?.data;
      toast.error(d?.details?.[0]?.message || d?.error || 'Save failed');
    }
  };

  const togglePerm = async (teacherId, perm, value) => {
    const teacher = teachers.find(t => t._id === teacherId);
    if (!teacher) return;
    try {
      await api.patch(`/teachers/${teacherId}/permissions`, {
        permissions: { ...teacher.permissions, [perm]: value },
      });
      setTeachers(ts => ts.map(t => t._id === teacherId ? { ...t, permissions: { ...t.permissions, [perm]: value } } : t));
    } catch { toast.error('Update failed'); }
  };

  const toggleStatus = async (teacherId, isActive) => {
    try {
      await api.patch(`/teachers/${teacherId}/status`, { isActive });
      setTeachers(ts => ts.map(t => t._id === teacherId ? { ...t, isActive } : t));
      toast.success(isActive ? 'Teacher activated' : 'Teacher deactivated');
    } catch { toast.error('Update failed'); }
  };

  const handleBulkLock = async (lock) => {
    try {
      await api.post('/teachers/bulk-lock', { lock });
      toast.success(lock ? 'All teachers locked (exam mode)' : 'All teachers unlocked');
      setBulkLockConfirm(null); load();
    } catch { toast.error('Failed'); }
  };

  const handleDelete = async () => {
    try { await api.delete(`/teachers/${del}`); toast.success('Deleted'); setDel(null); load(); }
    catch { toast.error('Delete failed'); }
  };

  const handleResetPassword = async () => {
    if (!newPwd) return toast.error('Enter new password');
    try {
      await api.post(`/teachers/${resetModal}/reset-password`, { newPassword: newPwd });
      toast.success('Password reset'); setResetModal(null); setNewPwd('');
    } catch { toast.error('Failed'); }
  };

  const tableColumns = [
    { label: '#', key: 'i', render: (_, i) => i + 1, sortable: false },
    {
      label: 'Photo', key: 'photo', sortable: false,
      render: (r) => r.photo
        ? <img src={`${resolveAssetBase()}${r.photo}`} alt="" style={{width:32,height:32,borderRadius:'50%',objectFit:'cover',border:'2px solid #4f46e5'}}/>
        : <div style={{width:32,height:32,borderRadius:'50%',background:'#312e81',display:'flex',alignItems:'center',justifyContent:'center'}}><User size={14} color="#4f46e5"/></div>,
    },
    { label: 'Name', accessor: 'name' },
    { label: 'Username', accessor: 'username', render: (r) => <code className="text-brand text-xs bg-brand/10 px-1.5 py-0.5 rounded">{r.username}</code> },
    { label: 'Classes', accessor: 'assignedClasses', render: (r) => (r.assignedClasses||[]).join(', ') || '—' },
    { label: 'Subjects', accessor: 'assignedSubjects', render: (r) => (r.assignedSubjects||[]).join(', ') || '—' },
    {
      label: 'Attendance', key: 'att', sortable: false,
      render: (r) => <Toggle checked={r.permissions?.attendance} onChange={(v) => togglePerm(r._id, 'attendance', v)} />,
    },
    {
      label: 'Marks', key: 'marks', sortable: false,
      render: (r) => <Toggle checked={r.permissions?.marks} onChange={(v) => togglePerm(r._id, 'marks', v)} />,
    },
    {
      label: 'Homework', key: 'hw', sortable: false,
      render: (r) => <Toggle checked={r.permissions?.homework} onChange={(v) => togglePerm(r._id, 'homework', v)} />,
    },
    {
      label: 'Status', key: 'status', sortable: false,
      render: (r) => (
        <button onClick={() => toggleStatus(r._id, !r.isActive)}>
          {r.isActive ? <span className="badge-green">Active</span> : <span className="badge-red">Inactive</span>}
        </button>
      ),
    },
    {
      label: 'Last Login', accessor: 'lastLogin',
      render: (r) => r.lastLogin ? formatDate(r.lastLogin) : <span className="text-slate-600">Never</span>,
    },
    {
      label: 'Actions', key: 'a', sortable: false,
      render: (r) => (
        <div className="flex gap-1">
          <button onClick={() => openEdit(r)} title="Edit" className="p-1.5 rounded hover:bg-bg-elevated text-slate-400 hover:text-brand"><Edit size={13}/></button>
          <button onClick={() => setResetModal(r._id)} title="Reset Password" className="p-1.5 rounded hover:bg-bg-elevated text-slate-400 hover:text-yellow-400"><RefreshCw size={13}/></button>
          <button onClick={() => setLogModal(r)} title="Activity Log" className="p-1.5 rounded hover:bg-bg-elevated text-slate-400 hover:text-blue-400"><History size={13}/></button>
          <button onClick={() => setDel(r._id)} title="Delete" className="p-1.5 rounded hover:bg-red-500/10 text-slate-400 hover:text-red-400"><Trash2 size={13}/></button>
        </div>
      ),
    },
  ];

  const csvRows = teachers.map((t) => [t.name, t.username, (t.assignedClasses||[]).join(';'), (t.assignedSubjects||[]).join(';'), t.isActive ? 'Active' : 'Inactive']);

  return (
    <div className="p-6 space-y-5 fade-in" ref={printRef}>
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-200">Teacher Control</h1>
          <p className="text-slate-500 text-sm">{teachers.length} teachers</p>
        </div>
        <div className="flex gap-3 flex-wrap">
          <PageToolbar printRef={printRef} title="Teachers" columns={['Name','Username','Classes','Subjects','Status']} rows={csvRows} onRefresh={load} supportImport={false} />
          <button onClick={() => setBulkLockConfirm('lock')} className="btn-danger flex items-center gap-2"><Lock size={14}/> Lock All</button>
          <button onClick={() => setBulkLockConfirm('unlock')} className="btn-secondary flex items-center gap-2"><Unlock size={14}/> Unlock All</button>
          <button onClick={openAdd} className="btn-primary flex items-center gap-2"><Plus size={15}/> Add Teacher</button>
        </div>
      </div>

      <DataTable columns={tableColumns} data={teachers} loading={loading} emptyMessage="No teachers added yet" />

      {/* Add/Edit Modal — portal */}
      {modal && ReactDOM.createPortal(
        <div onClick={closeModal} style={{position:'fixed',inset:0,zIndex:9999,display:'flex',alignItems:'center',justifyContent:'center',background:'rgba(15,23,42,0.55)'}}>
          <div onClick={(e) => e.stopPropagation()} style={{width:'100%',maxWidth:620,margin:'0 16px',borderRadius:20,overflow:'hidden',boxShadow:'0 25px 60px rgba(0,0,0,0.35)',display:'flex',flexDirection:'column',maxHeight:'92vh',background:'#ffffff'}}>

            {/* Header */}
            <div style={{background:'#4f46e5',padding:'18px 24px',display:'flex',alignItems:'center',justifyContent:'space-between',flexShrink:0}}>
              <div style={{display:'flex',alignItems:'center',gap:12}}>
                <div style={{width:40,height:40,borderRadius:12,background:'rgba(255,255,255,0.2)',display:'flex',alignItems:'center',justifyContent:'center'}}>
                  <User size={20} color="#fff"/>
                </div>
                <div>
                  <div style={{fontWeight:700,color:'#fff',fontSize:16}}>{editId ? 'Edit Teacher' : 'Add New Teacher'}</div>
                  <div style={{color:'#c7d2fe',fontSize:12,marginTop:2}}>{editId ? 'Update teacher record' : 'Fill in required fields'}</div>
                </div>
              </div>
              <button onClick={() => setModal(false)} style={{width:34,height:34,borderRadius:8,border:'none',background:'rgba(255,255,255,0.18)',cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'center'}}>
                <X size={16} color="#fff"/>
              </button>
            </div>

            <div style={{overflowY:'auto',flex:1,background:'#f1f5f9'}}>
              <form onSubmit={submit}>

                {/* PHOTO + BASIC INFO */}
                <div style={{marginBottom:2}}>
                  <SectionHead icon={User} label="Basic Info" />
                  <div style={{background:'#ffffff',padding:'18px 24px 20px',display:'grid',gridTemplateColumns:'1fr 1fr',gap:16}}>
                    {/* Photo upload */}
                    <div style={{gridColumn:'1 / -1',display:'flex',alignItems:'center',gap:20,padding:'14px 16px',background:'#eef2ff',borderRadius:12,border:'1.5px dashed #4f46e5'}}>
                      <div style={{width:72,height:72,borderRadius:'50%',overflow:'hidden',background:'#1e293b',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0,border:'2px solid #4f46e5'}}>
                        {photoPreview
                          ? <img src={photoPreview} alt="preview" style={{width:'100%',height:'100%',objectFit:'cover'}}/>
                          : <User size={28} color="#818cf8"/>}
                      </div>
                      <div>
                        <div style={{fontSize:13,fontWeight:600,color:'#3730a3',marginBottom:4}}>Teacher Photo</div>
                        <div style={{fontSize:11,color:'#64748b',marginBottom:8}}>JPG or PNG, max 2MB</div>
                        <label htmlFor="teacherPhoto" style={{display:'inline-block',padding:'6px 14px',background:'#4f46e5',color:'#fff',borderRadius:6,fontSize:12,fontWeight:600,cursor:'pointer'}}>
                          {photoPreview ? 'Change Photo' : 'Upload Photo'}
                        </label>
                        <input id="teacherPhoto" type="file" accept="image/*" onChange={handlePhoto} style={{display:'none'}}/>
                        {photoPreview && (
                          <button type="button" onClick={() => { setPhotoFile(null); setPhotoPreview(''); }}
                            style={{marginLeft:8,padding:'6px 12px',background:'#fee2e2',color:'#dc2626',border:'none',borderRadius:6,fontSize:12,fontWeight:600,cursor:'pointer'}}>Remove</button>
                        )}
                      </div>
                    </div>

                    <div>
                      <label style={{display:'block',fontSize:11,fontWeight:600,color:'#475569',marginBottom:6}}>Full Name <span style={{color:'#ef4444'}}>*</span></label>
                      <input value={form.name} onChange={set('name')} required placeholder="e.g. Priya Sharma"
                        style={{background:'#f8fafc',border:'1.5px solid #e2e8f0',color:'#1e293b',borderRadius:8,padding:'9px 12px',width:'100%',fontSize:13,outline:'none',boxSizing:'border-box'}}/>
                    </div>
                    <div>
                      <label style={{display:'block',fontSize:11,fontWeight:600,color:'#475569',marginBottom:6}}>Username <span style={{color:'#ef4444'}}>*</span></label>
                      <input value={form.username} onChange={set('username')} required placeholder="e.g. priya.sharma"
                        onBlur={() => !form.username && setForm(f => ({ ...f, username: f.name.toLowerCase().replace(/\s+/g, '.') }))}
                        style={{background:'#f8fafc',border:'1.5px solid #e2e8f0',color:'#1e293b',borderRadius:8,padding:'9px 12px',width:'100%',fontSize:13,outline:'none',boxSizing:'border-box'}}/>
                    </div>
                    {!editId && (
                      <div style={{gridColumn:'1 / -1'}}>
                        <label style={{display:'block',fontSize:11,fontWeight:600,color:'#475569',marginBottom:6}}>Password <span style={{color:'#ef4444'}}>*</span></label>
                        <div style={{position:'relative'}}>
                          <input type={showPwd ? 'text' : 'password'} value={form.password} onChange={set('password')} required placeholder="Min 8 characters"
                            style={{background:'#f8fafc',border:'1.5px solid #e2e8f0',color:'#1e293b',borderRadius:8,padding:'9px 36px 9px 12px',width:'100%',fontSize:13,outline:'none',boxSizing:'border-box'}}/>
                          <button type="button" onClick={() => setShowPwd(v => !v)}
                            style={{position:'absolute',right:10,top:'50%',transform:'translateY(-50%)',background:'none',border:'none',cursor:'pointer',color:'#64748b'}}>
                            {showPwd ? <EyeOff size={15}/> : <Eye size={15}/>}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* ASSIGNMENT */}
                <div style={{marginBottom:2}}>
                  <SectionHead icon={BookOpen} label="Assignment" />
                  <div style={{background:'#ffffff',padding:'18px 24px 20px',display:'grid',gridTemplateColumns:'1fr',gap:16}}>
                    <div>
                      <label style={{display:'block',fontSize:11,fontWeight:600,color:'#475569',marginBottom:6}}>Assigned Classes <span style={{color:'#475569'}}>(comma separated)</span></label>
                      <input value={form.assignedClasses} onChange={set('assignedClasses')} placeholder="e.g. 9-A, 10-B, 11-C"
                        style={{background:'#f8fafc',border:'1.5px solid #e2e8f0',color:'#1e293b',borderRadius:8,padding:'9px 12px',width:'100%',fontSize:13,outline:'none',boxSizing:'border-box'}}/>
                    </div>
                    <div>
                      <label style={{display:'block',fontSize:11,fontWeight:600,color:'#475569',marginBottom:6}}>Assigned Subjects <span style={{color:'#475569'}}>(comma separated)</span></label>
                      <input value={form.assignedSubjects} onChange={set('assignedSubjects')} placeholder="e.g. Mathematics, Physics"
                        style={{background:'#f8fafc',border:'1.5px solid #e2e8f0',color:'#1e293b',borderRadius:8,padding:'9px 12px',width:'100%',fontSize:13,outline:'none',boxSizing:'border-box'}}/>
                    </div>
                  </div>
                </div>

                {/* PERMISSIONS */}
                <div style={{marginBottom:2}}>
                  <SectionHead icon={Shield} label="Permissions" />
                  <div style={{background:'#ffffff',padding:'18px 24px 20px',display:'grid',gridTemplateColumns:'1fr 1fr 1fr',gap:12}}>
                    {['attendance','marks','homework'].map((p) => (
                      <div key={p} style={{display:'flex',alignItems:'center',justifyContent:'space-between',padding:'12px 16px',background:'#f8fafc',borderRadius:10,border:'1.5px solid #e2e8f0'}}>
                        <span style={{fontSize:13,fontWeight:600,color:'#374151',textTransform:'capitalize'}}>{p}</span>
                        <Toggle checked={form.permissions[p]} onChange={setPerm(p)}/>
                      </div>
                    ))}
                  </div>
                </div>

                {/* BANKING DETAILS */}
                <div>
                  <SectionHead icon={CreditCard} label="Banking Details" />
                  <div style={{background:'#ffffff',padding:'18px 24px 20px',display:'grid',gridTemplateColumns:'1fr 1fr',gap:16}}>
                    {[
                      {label:'Bank Name',key:'bankName',placeholder:'e.g. State Bank of India'},
                      {label:'Account Number',key:'accountNo',placeholder:'e.g. 1234567890'},
                      {label:'IFSC Code',key:'ifscCode',placeholder:'e.g. SBIN0001234'},
                      {label:'Branch Name',key:'branchName',placeholder:'e.g. Main Branch'},
                    ].map(f => (
                      <div key={f.key}>
                        <label style={{display:'block',fontSize:11,fontWeight:600,color:'#1e293b',marginBottom:6}}>{f.label}</label>
                        <input value={form[f.key]||''} onChange={set(f.key)} placeholder={f.placeholder}
                          style={{background:'#f8fafc',border:'1.5px solid #e2e8f0',color:'#1e293b',borderRadius:8,padding:'9px 12px',width:'100%',fontSize:13,outline:'none',boxSizing:'border-box'}}/>
                      </div>
                    ))}
                    <div style={{gridColumn:'1 / -1',padding:'10px 14px',background:'#f0fdfa',borderRadius:8,border:'1px solid #99f6e4',display:'flex',alignItems:'center',gap:8}}>
                      <span style={{fontSize:12,color:'#0f766e'}}>Teacher accounts can only be created by school management. Teachers cannot self-register.</span>
                    </div>
                  </div>
                </div>

                {/* CV / RESUME */}
                <div>
                  <SectionHead icon={FileText} label="CV / Resume" />
                  <div style={{background:'#ffffff',padding:'18px 24px 20px'}}>
                    {editId ? (
                      <CvUpload teacherId={editId} cvOriginalFilename={form.cvOriginalFilename}
                        onChange={(updated) => setForm(f => ({ ...f, cvOriginalFilename: updated.cvOriginalFilename }))}/>
                    ) : (
                      <div style={{ padding: '10px 14px', background: '#eff6ff', borderRadius: 8, border: '1px solid #bfdbfe', fontSize: 12, color: '#1d4ed8' }}>
                        Save this teacher first — CV upload becomes available once the record is created.
                      </div>
                    )}
                  </div>
                </div>

                {/* Footer */}
                <div style={{background:'#f8fafc',borderTop:'1.5px solid #e2e8f0',padding:'14px 24px',display:'flex',alignItems:'center',justifyContent:'space-between'}}>
                  <span style={{fontSize:12,color:'#475569'}}><span style={{color:'#ef4444'}}>*</span> Required fields</span>
                  <div style={{display:'flex',gap:10}}>
                    <button type="button" onClick={() => setModal(false)}
                      style={{padding:'9px 20px',borderRadius:8,border:'1.5px solid #cbd5e1',background:'#fff',color:'#475569',fontWeight:600,fontSize:13,cursor:'pointer'}}>Cancel</button>
                    <button type="submit"
                      style={{padding:'9px 24px',borderRadius:8,border:'none',background:'#4f46e5',color:'#fff',fontWeight:700,fontSize:13,cursor:'pointer'}}>
                      {editId ? 'Save Changes' : 'Add Teacher'}
                    </button>
                  </div>
                </div>

              </form>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Reset Password Modal */}
      {resetModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm fade-in">
          <div className="card w-full max-w-sm mx-4">
            <div className="flex justify-between mb-4"><h3 className="font-semibold text-slate-200">Reset Password</h3><button onClick={() => setResetModal(null)}><X size={18} className="text-slate-400"/></button></div>
            <div><label className="label">New Password</label><input className="input" type="password" value={newPwd} onChange={e => setNewPwd(e.target.value)} placeholder="Enter new password"/></div>
            <div className="flex gap-3 justify-end mt-4">
              <button onClick={() => setResetModal(null)} className="btn-secondary">Cancel</button>
              <button onClick={handleResetPassword} className="btn-primary">Reset</button>
            </div>
          </div>
        </div>
      )}

      {/* Activity Log Modal */}
      {logModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm fade-in">
          <div className="card w-full max-w-lg mx-4 max-h-[80vh] flex flex-col">
            <div className="flex justify-between mb-4">
              <h3 className="font-semibold text-slate-200">Activity Log — {logModal.name}</h3>
              <button onClick={() => setLogModal(null)}><X size={18} className="text-slate-400"/></button>
            </div>
            <div className="overflow-y-auto space-y-2 flex-1">
              {(logModal.activityLog || []).length === 0
                ? <p className="text-slate-500 text-sm">No activity recorded yet.</p>
                : [...logModal.activityLog].reverse().map((l, i) => (
                    <div key={i} className="flex items-start gap-3 p-3 bg-bg-elevated rounded-lg">
                      <div className="w-2 h-2 rounded-full bg-brand mt-1.5 shrink-0"/>
                      <div>
                        <div className="text-sm text-slate-300">{l.action}</div>
                        <div className="text-xs text-slate-500">{new Date(l.timestamp).toLocaleString()}</div>
                      </div>
                    </div>
                  ))
              }
            </div>
          </div>
        </div>
      )}

      <ConfirmModal open={bulkLockConfirm === 'lock'} title="Lock All Teachers" message="This will disable Attendance and Marks for ALL teachers (Exam Mode). Homework will remain enabled." danger onConfirm={() => handleBulkLock(true)} onCancel={() => setBulkLockConfirm(null)} />
      <ConfirmModal open={bulkLockConfirm === 'unlock'} title="Unlock All Teachers" message="This will re-enable Attendance and Marks for ALL teachers." danger={false} onConfirm={() => handleBulkLock(false)} onCancel={() => setBulkLockConfirm(null)} />
      <ConfirmModal open={!!del} title="Delete Teacher" message="This will permanently delete this teacher account." onConfirm={handleDelete} onCancel={() => setDel(null)} />


    </div>
  );
}
