import React, { useEffect, useState, useRef } from 'react';
import ReactDOM from 'react-dom';
import { Plus, Edit, Trash2, X, Eye, EyeOff, Lock, Unlock, Calendar, RefreshCw, Users } from 'lucide-react';
import api from '../../api';
import toast from 'react-hot-toast';
import DataTable from '../../components/DataTable';
import ConfirmModal from '../../components/ConfirmModal';
import PageToolbar from '../../components/PageToolbar';
import { formatDate } from '../../utils/date';

const EMPTY = { name: '', schoolId: '', address: '', board: '', principalName: '', email: '', phone: '', plan: 'standard', subscriptionExpiry: '', adminUsername: 'admin', adminPassword: '' };
const MODAL_OVERLAY = { position:'fixed',inset:0,zIndex:9999,display:'flex',alignItems:'center',justifyContent:'center',background:'rgba(10,12,30,0.82)' };
const MODAL_BOX = { width:'100%',maxWidth:580,margin:'0 16px',borderRadius:16,overflow:'hidden',boxShadow:'0 25px 60px rgba(0,0,0,0.5)',display:'flex',flexDirection:'column',maxHeight:'90vh',background:'#ffffff' };

export default function SASchools() {
  const [schools, setSchools] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [editId, setEditId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [showPwd, setShowPwd] = useState(false);
  const [detailSchool, setDetailSchool] = useState(null);
  const [schoolTeachers, setSchoolTeachers] = useState([]);
  const [loadingTeachers, setLoadingTeachers] = useState(false);
  const [extendModal, setExtendModal] = useState(null);
  const [extendDays, setExtendDays] = useState(30);
  const [planModal, setPlanModal] = useState(null);
  const [newPlan, setNewPlan] = useState('standard');
  const printRef = useRef();

  const load = () => {
    setLoading(true);
    api.get('/superadmin/schools').then((r) => setSchools(r.data)).catch(() => toast.error('Load failed')).finally(() => setLoading(false));
  };
  useEffect(load, []);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const openAdd = () => { setForm(EMPTY); setEditId(null); setModal(true); };
  const openEdit = (s) => { setForm({ ...s, adminPassword: '' }); setEditId(s.schoolId); setModal(true); };

  const openDetail = async (school) => {
    setDetailSchool(school);
    setLoadingTeachers(true);
    try {
      const r = await api.get(`/superadmin/schools/${school.schoolId}/teachers`);
      setSchoolTeachers(r.data || []);
    } catch {
      setSchoolTeachers([]);
    } finally {
      setLoadingTeachers(false);
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    try {
      if (editId) await api.put(`/superadmin/schools/${editId}`, form);
      else await api.post('/superadmin/schools', form);
      toast.success(editId ? 'School updated' : 'School created');
      setModal(false); load();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Save failed');
    }
  };

  const handleDelete = async () => {
    try {
      await api.delete(`/superadmin/schools/${deleteTarget}`);
      toast.success('School deleted');
      setDeleteTarget(null); load();
    } catch { toast.error('Delete failed'); }
  };

  const toggleBlock = async (school) => {
    try {
      await api.put(`/superadmin/schools/${school.schoolId}`, { ...school, isActive: !school.isActive });
      toast.success(school.isActive ? 'School blocked' : 'School unblocked');
      load();
    } catch { toast.error('Failed'); }
  };

  const handleExtendPlan = async () => {
    if (!extendModal) return;
    try {
      const current = new Date(extendModal.subscriptionExpiry);
      const extended = new Date(current.getTime() + Number(extendDays) * 86400000);
      await api.put(`/superadmin/schools/${extendModal.schoolId}`, { ...extendModal, subscriptionExpiry: extended.toISOString() });
      toast.success(`Plan extended by ${extendDays} days`);
      setExtendModal(null); load();
    } catch { toast.error('Failed'); }
  };

  const handleChangePlan = async () => {
    if (!planModal) return;
    try {
      await api.put(`/superadmin/schools/${planModal.schoolId}`, { ...planModal, plan: newPlan });
      toast.success(`Plan changed to ${newPlan}`);
      setPlanModal(null); load();
    } catch { toast.error('Failed'); }
  };

  const tableColumns = [
    { label: '#', key: 'idx', render: (_, i) => i + 1, sortable: false },
    { label: 'School ID', accessor: 'schoolId' },
    { label: 'Name', accessor: 'name' },
    { label: 'Plan', accessor: 'plan', render: (r) => <span className="badge-blue capitalize">{r.plan}</span> },
    { label: 'Expiry', accessor: 'subscriptionExpiry', render: (r) => formatDate(r.subscriptionExpiry) },
    { label: 'Status', accessor: 'isActive', render: (r) => r.isActive ? <span className="badge-green">Active</span> : <span className="badge-red">Blocked</span> },
    {
      label: 'Actions', key: 'actions', sortable: false,
      render: (r) => (
        <div className="flex gap-1 flex-wrap">
          <button onClick={() => openDetail(r)} title="View Teachers" className="p-1.5 rounded hover:bg-bg-elevated text-slate-400 hover:text-blue-400"><Users size={13}/></button>
          <button onClick={() => openEdit(r)} title="Edit" className="p-1.5 rounded hover:bg-bg-elevated text-slate-400 hover:text-brand"><Edit size={13}/></button>
          <button onClick={() => toggleBlock(r)} title={r.isActive ? 'Block' : 'Unblock'} className={`p-1.5 rounded hover:bg-bg-elevated ${r.isActive ? 'text-slate-400 hover:text-red-400' : 'text-slate-400 hover:text-green-400'}`}>
            {r.isActive ? <Lock size={13}/> : <Unlock size={13}/>}
          </button>
          <button onClick={() => { setExtendModal(r); setExtendDays(30); }} title="Extend Plan" className="p-1.5 rounded hover:bg-bg-elevated text-slate-400 hover:text-yellow-400"><Calendar size={13}/></button>
          <button onClick={() => { setPlanModal(r); setNewPlan(r.plan); }} title="Change Plan" className="p-1.5 rounded hover:bg-bg-elevated text-slate-400 hover:text-purple-400"><RefreshCw size={13}/></button>
          <button onClick={() => setDeleteTarget(r.schoolId)} title="Delete" className="p-1.5 rounded hover:bg-red-500/10 text-slate-400 hover:text-red-400"><Trash2 size={13}/></button>
        </div>
      ),
    },
  ];

  const csvRows = schools.map((s) => [s.schoolId, s.name, s.plan, formatDate(s.subscriptionExpiry), s.isActive ? 'Active' : 'Blocked']);

  const inputStyle = { background:'#f8fafc', border:'1.5px solid #e2e8f0', color:'#1e293b', borderRadius:8, padding:'9px 12px', width:'100%', fontSize:13, outline:'none', boxSizing:'border-box' };
  const labelStyle = { display:'block', fontSize:11, fontWeight:700, color:'#1e293b', marginBottom:6 };

  return (
    <div className="p-6 space-y-5 fade-in" ref={printRef}>
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-200">School Management</h1>
          <p className="text-slate-500 text-sm">Manage all registered schools</p>
        </div>
        <div className="flex gap-3 flex-wrap">
          <PageToolbar printRef={printRef} title="Schools" columns={['School ID','Name','Plan','Expiry','Status']} rows={csvRows} onRefresh={load} supportImport={false} supportJSON={false} />
          <button onClick={openAdd} className="btn-primary flex items-center gap-2"><Plus size={15}/> Add School</button>
        </div>
      </div>

      <DataTable columns={tableColumns} data={schools} loading={loading} emptyMessage="No schools registered yet" />

      {/* Add/Edit Modal */}
      {modal && ReactDOM.createPortal(
        <div onClick={() => setModal(false)} style={MODAL_OVERLAY}>
          <div onClick={e => e.stopPropagation()} style={MODAL_BOX}>
            <div style={{background:'#1a56db',padding:'18px 24px',display:'flex',alignItems:'center',justifyContent:'space-between',flexShrink:0}}>
              <div style={{fontWeight:700,color:'#fff',fontSize:15}}>{editId ? 'Edit School' : 'Add New School'}</div>
              <button onClick={() => setModal(false)} style={{width:32,height:32,borderRadius:8,border:'none',background:'rgba(255,255,255,0.18)',cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'center'}}><X size={15} color="#fff"/></button>
            </div>
            <div style={{overflowY:'auto',flex:1,background:'#f8fafc',padding:'20px 24px'}}>
              <form onSubmit={submit} style={{display:'grid',gap:14}}>
                <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:12}}>
                  <div><label style={labelStyle}>School Name *</label><input style={inputStyle} value={form.name} onChange={set('name')} required/></div>
                  <div><label style={labelStyle}>School ID *</label><input style={inputStyle} value={form.schoolId} onChange={set('schoolId')} required disabled={!!editId} placeholder="no spaces e.g. greenwood_high"/></div>
                  <div><label style={labelStyle}>Board</label><input style={inputStyle} value={form.board} onChange={set('board')} placeholder="CBSE / ICSE / State"/></div>
                  <div><label style={labelStyle}>Plan</label>
                    <select style={inputStyle} value={form.plan} onChange={set('plan')}>
                      <option value="basic">Basic</option><option value="standard">Standard</option><option value="premium">Premium</option>
                    </select>
                  </div>
                  <div><label style={labelStyle}>Principal Name</label><input style={inputStyle} value={form.principalName} onChange={set('principalName')}/></div>
                  <div><label style={labelStyle}>Phone</label><input style={inputStyle} value={form.phone} onChange={set('phone')}/></div>
                  <div><label style={labelStyle}>Email</label><input style={inputStyle} type="email" value={form.email} onChange={set('email')}/></div>
                  <div><label style={labelStyle}>Subscription Expiry *</label><input style={inputStyle} type="date" value={form.subscriptionExpiry?.slice(0,10)} onChange={set('subscriptionExpiry')} required/></div>
                </div>
                <div><label style={labelStyle}>Address</label><input style={inputStyle} value={form.address} onChange={set('address')}/></div>
                {!editId && (
                  <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:12,paddingTop:12,borderTop:'1px solid #e2e8f0'}}>
                    <div><label style={labelStyle}>Admin Username</label><input style={inputStyle} value={form.adminUsername} onChange={set('adminUsername')}/></div>
                    <div>
                      <label style={labelStyle}>Admin Password</label>
                      <div style={{position:'relative'}}>
                        <input style={{...inputStyle,paddingRight:38}} type={showPwd ? 'text' : 'password'} value={form.adminPassword} onChange={set('adminPassword')} placeholder="Default: Admin@123"/>
                        <button type="button" onClick={() => setShowPwd(v => !v)} style={{position:'absolute',right:10,top:'50%',transform:'translateY(-50%)',background:'none',border:'none',cursor:'pointer',color:'#64748b'}}>
                          {showPwd ? <EyeOff size={14}/> : <Eye size={14}/>}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
                <div style={{display:'flex',gap:10,justifyContent:'flex-end',paddingTop:8,borderTop:'1px solid #e2e8f0'}}>
                  <button type="button" onClick={() => setModal(false)} style={{padding:'9px 20px',borderRadius:8,border:'1.5px solid #cbd5e1',background:'#fff',color:'#475569',fontWeight:600,fontSize:13,cursor:'pointer'}}>Cancel</button>
                  <button type="submit" style={{padding:'9px 24px',borderRadius:8,border:'none',background:'#1a56db',color:'#fff',fontWeight:700,fontSize:13,cursor:'pointer'}}>{editId ? 'Save Changes' : 'Create School'}</button>
                </div>
              </form>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Teachers Info Modal */}
      {detailSchool && ReactDOM.createPortal(
        <div onClick={() => setDetailSchool(null)} style={MODAL_OVERLAY}>
          <div onClick={e => e.stopPropagation()} style={{width:'100%',maxWidth:620,margin:'0 16px',borderRadius:16,overflow:'hidden',boxShadow:'0 25px 60px rgba(0,0,0,0.5)',display:'flex',flexDirection:'column',maxHeight:'85vh',background:'#1e2044'}}>
            <div style={{padding:'18px 24px',display:'flex',alignItems:'center',justifyContent:'space-between',borderBottom:'1px solid rgba(99,102,241,0.2)',flexShrink:0}}>
              <div>
                <div style={{fontWeight:700,color:'#1e293b',fontSize:15}}>{detailSchool.name} — Teachers</div>
                <div style={{fontSize:12,color:'#64748b',marginTop:2}}>School ID: {detailSchool.schoolId}</div>
              </div>
              <button onClick={() => setDetailSchool(null)} style={{background:'none',border:'none',cursor:'pointer',color:'#475569'}}><X size={18}/></button>
            </div>
            <div style={{overflowY:'auto',flex:1}}>
              {loadingTeachers ? (
                <div style={{padding:40,textAlign:'center',color:'#64748b'}}>Loading teachers...</div>
              ) : schoolTeachers.length === 0 ? (
                <div style={{padding:40,textAlign:'center',color:'#64748b'}}>No teachers found for this school</div>
              ) : (
                <table style={{width:'100%',borderCollapse:'collapse',fontSize:13}}>
                  <thead>
                    <tr style={{background:'rgba(99,102,241,0.1)'}}>
                      <th style={{padding:'10px 16px',textAlign:'left',color:'#818cf8',fontWeight:600,fontSize:11,textTransform:'uppercase'}}>#</th>
                      <th style={{padding:'10px 16px',textAlign:'left',color:'#818cf8',fontWeight:600,fontSize:11,textTransform:'uppercase'}}>Name</th>
                      <th style={{padding:'10px 16px',textAlign:'left',color:'#818cf8',fontWeight:600,fontSize:11,textTransform:'uppercase'}}>Username</th>
                      <th style={{padding:'10px 16px',textAlign:'left',color:'#818cf8',fontWeight:600,fontSize:11,textTransform:'uppercase'}}>Classes</th>
                      <th style={{padding:'10px 16px',textAlign:'left',color:'#818cf8',fontWeight:600,fontSize:11,textTransform:'uppercase'}}>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {schoolTeachers.map((t, i) => (
                      <tr key={t._id || i} style={{borderBottom:'1px solid rgba(99,102,241,0.08)'}}>
                        <td style={{padding:'10px 16px',color:'#64748b'}}>{i+1}</td>
                        <td style={{padding:'10px 16px',color:'#cbd5e1',fontWeight:500}}>{t.name}</td>
                        <td style={{padding:'10px 16px'}}><code style={{background:'rgba(99,102,241,0.15)',color:'#4f46e5',padding:'2px 8px',borderRadius:4,fontSize:11}}>{t.username}</code></td>
                        <td style={{padding:'10px 16px',color:'#475569',fontSize:12}}>{(t.assignedClasses||[]).join(', ') || '—'}</td>
                        <td style={{padding:'10px 16px'}}>{t.isActive ? <span className="badge-green">Active</span> : <span className="badge-red">Inactive</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Extend Plan Modal */}
      {extendModal && ReactDOM.createPortal(
        <div onClick={() => setExtendModal(null)} style={MODAL_OVERLAY}>
          <div onClick={e => e.stopPropagation()} style={{width:'100%',maxWidth:400,margin:'0 16px',borderRadius:16,overflow:'hidden',boxShadow:'0 25px 60px rgba(0,0,0,0.5)',background:'#ffffff'}}>
            <div style={{background:'#d97706',padding:'18px 24px',display:'flex',alignItems:'center',justifyContent:'space-between'}}>
              <div style={{fontWeight:700,color:'#fff',fontSize:15}}>Extend Plan — {extendModal.name}</div>
              <button onClick={() => setExtendModal(null)} style={{background:'rgba(255,255,255,0.2)',border:'none',borderRadius:8,width:30,height:30,cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'center'}}><X size={14} color="#fff"/></button>
            </div>
            <div style={{padding:'20px 24px',display:'grid',gap:14,background:'#f8fafc'}}>
              <div style={{fontSize:12,color:'#475569'}}>Current expiry: <strong>{formatDate(extendModal.subscriptionExpiry)}</strong></div>
              <div>
                <label style={labelStyle}>Extend by (days)</label>
                <input type="number" min="1" max="3650" value={extendDays} onChange={e => setExtendDays(e.target.value)}
                  style={inputStyle}/>
                {extendDays > 0 && (
                  <div style={{fontSize:12,color:'#16a34a',marginTop:6}}>
                    New expiry: {formatDate(new Date(new Date(extendModal.subscriptionExpiry).getTime() + Number(extendDays)*86400000))}
                  </div>
                )}
              </div>
              <div style={{display:'flex',gap:10,justifyContent:'flex-end'}}>
                <button onClick={() => setExtendModal(null)} style={{padding:'9px 20px',borderRadius:8,border:'1.5px solid #cbd5e1',background:'#fff',color:'#475569',fontWeight:600,fontSize:13,cursor:'pointer'}}>Cancel</button>
                <button onClick={handleExtendPlan} style={{padding:'9px 24px',borderRadius:8,border:'none',background:'#d97706',color:'#fff',fontWeight:700,fontSize:13,cursor:'pointer'}}>Extend Plan</button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Change Plan Modal */}
      {planModal && ReactDOM.createPortal(
        <div onClick={() => setPlanModal(null)} style={MODAL_OVERLAY}>
          <div onClick={e => e.stopPropagation()} style={{width:'100%',maxWidth:380,margin:'0 16px',borderRadius:16,overflow:'hidden',boxShadow:'0 25px 60px rgba(0,0,0,0.5)',background:'#ffffff'}}>
            <div style={{background:'#7c3aed',padding:'18px 24px',display:'flex',alignItems:'center',justifyContent:'space-between'}}>
              <div style={{fontWeight:700,color:'#fff',fontSize:15}}>Change Plan — {planModal.name}</div>
              <button onClick={() => setPlanModal(null)} style={{background:'rgba(255,255,255,0.2)',border:'none',borderRadius:8,width:30,height:30,cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'center'}}><X size={14} color="#fff"/></button>
            </div>
            <div style={{padding:'20px 24px',display:'grid',gap:14,background:'#f8fafc'}}>
              <div style={{fontSize:12,color:'#475569'}}>Current plan: <strong className="capitalize">{planModal.plan}</strong></div>
              <div>
                <label style={labelStyle}>New Plan</label>
                <select value={newPlan} onChange={e => setNewPlan(e.target.value)} style={inputStyle}>
                  <option value="basic">Basic</option><option value="standard">Standard</option><option value="premium">Premium</option>
                </select>
              </div>
              <div style={{display:'flex',gap:10,justifyContent:'flex-end'}}>
                <button onClick={() => setPlanModal(null)} style={{padding:'9px 20px',borderRadius:8,border:'1.5px solid #cbd5e1',background:'#fff',color:'#475569',fontWeight:600,fontSize:13,cursor:'pointer'}}>Cancel</button>
                <button onClick={handleChangePlan} style={{padding:'9px 24px',borderRadius:8,border:'none',background:'#7c3aed',color:'#fff',fontWeight:700,fontSize:13,cursor:'pointer'}}>Change Plan</button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      <ConfirmModal open={!!deleteTarget} title="Delete School" message="This will remove the school record. The school database will NOT be automatically dropped. Are you sure?" onConfirm={handleDelete} onCancel={() => setDeleteTarget(null)} />
    </div>
  );
}
