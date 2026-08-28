import React, { useState, useEffect, useCallback } from 'react';
import ReactDOM from 'react-dom';
import { MessageSquare, Send, Users, User, X, Clock, CheckCircle2 } from 'lucide-react';
import api from '../../api';
import toast from 'react-hot-toast';

const MODAL_OVERLAY = { position:'fixed',inset:0,zIndex:9999,display:'flex',alignItems:'center',justifyContent:'center',background:'rgba(10,12,30,0.80)' };

export default function AdminMessages() {
  const [students, setStudents] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [history, setHistory] = useState([]);
  const [compose, setCompose] = useState(false);
  const [recipientType, setRecipientType] = useState('selected'); // 'selected' | 'bulk_students' | 'bulk_teachers' | 'all'
  const [selectedIds, setSelectedIds] = useState([]);
  const [message, setMessage] = useState('');
  const [channel, setChannel] = useState('sms');
  const [sending, setSending] = useState(false);
  const [activeTab, setActiveTab] = useState('history'); // 'history' | 'compose'
  const [searchQuery, setSearchQuery] = useState('');

  const load = () => {
    api.get('/students').then(r => setStudents(r.data)).catch(() => {});
    api.get('/teachers').then(r => setTeachers(r.data)).catch(() => {});
    api.get('/messages').then(r => setHistory(r.data)).catch(() => {
      setHistory([]);
    });
  };

  useEffect(load, []);

  const filteredStudents = students.filter(s =>
    s.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    String(s.class).toLowerCase().includes(searchQuery.toLowerCase())
  );

  const toggleId = useCallback((id) => {
    setSelectedIds(ids => ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]);
  }, []);

  const selectAll = (list) => setSelectedIds(list.map(x => x._id));
  const clearAll = () => setSelectedIds([]);

  const sendMessage = async () => {
    if (!message.trim()) return toast.error('Enter a message');
    const isAll = recipientType === 'bulk_students' || recipientType === 'bulk_teachers' || recipientType === 'all';
    if (!isAll && selectedIds.length === 0) return toast.error('Select at least one recipient');
    setSending(true);
    try {
      let recipients = [];
      if (recipientType === 'selected') {
        recipients = [...students, ...teachers].filter(x => selectedIds.includes(x._id)).map(x => ({
          id: x._id, name: x.name, phone: x.parentPhone || x.phone || '',
        }));
      } else if (recipientType === 'bulk_students') {
        recipients = students.map(s => ({ id: s._id, name: s.name, phone: s.parentPhone || '' }));
      } else if (recipientType === 'bulk_teachers') {
        recipients = teachers.map(t => ({ id: t._id, name: t.name, phone: t.phone || '' }));
      } else {
        recipients = [
          ...students.map(s => ({ id: s._id, name: s.name, phone: s.parentPhone || '' })),
          ...teachers.map(t => ({ id: t._id, name: t.name, phone: t.phone || '' })),
        ];
      }
      await api.post('/messages/send', { recipients, message, channel });
      toast.success(`Message sent to ${recipients.length} recipients`);
      setMessage(''); setSelectedIds([]); setCompose(false);
      load();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Send failed');
    } finally { setSending(false); }
  };

  const recipientList = recipientType === 'bulk_teachers' ? teachers : students;

  return (
    <div style={{display:'flex',flexDirection:'column',height:'100vh',overflow:'hidden'}}>
      {/* Top Bar */}
      <div style={{padding:'16px 24px',display:'flex',alignItems:'center',justifyContent:'space-between',borderBottom:'1px solid rgba(99,102,241,0.15)',flexShrink:0}}>
        <div style={{display:'flex',alignItems:'center',gap:12}}>
          <MessageSquare size={22} style={{color:'#818cf8'}}/>
          <div>
            <div style={{fontSize:18,fontWeight:800,color:'#1e293b'}}>Messages</div>
            <div style={{fontSize:12,color:'#475569'}}>Send to students, parents, or teachers</div>
          </div>
        </div>
        <button onClick={() => setCompose(true)} className="btn-primary flex items-center gap-2">
          <Send size={14}/> Compose Message
        </button>
      </div>

      {/* Content */}
      <div style={{flex:1,overflow:'hidden',display:'flex',flexDirection:'column',padding:'16px 24px',gap:16}}>
        {/* Stats Row */}
        <div style={{display:'grid',gridTemplateColumns:'repeat(3,1fr)',gap:12,flexShrink:0}}>
          {[
            { label:'Total Students', value:students.length, icon:Users, color:'#6366f1' },
            { label:'Teachers', value:teachers.length, icon:User, color:'#0f766e' },
            { label:'Messages Sent', value:history.length, icon:CheckCircle2, color:'#16a34a' },
          ].map(({ label, value, icon: Icon, color }) => (
            <div key={label} className="card" style={{display:'flex',alignItems:'center',gap:14,padding:'14px 18px'}}>
              <div style={{width:42,height:42,borderRadius:12,background:`${color}22`,display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0}}>
                <Icon size={20} style={{color}}/>
              </div>
              <div>
                <div style={{fontSize:22,fontWeight:800,color:'#1e293b'}}>{value}</div>
                <div style={{fontSize:11,color:'#64748b'}}>{label}</div>
              </div>
            </div>
          ))}
        </div>

        {/* History */}
        <div className="card" style={{flex:1,overflow:'hidden',display:'flex',flexDirection:'column',padding:0}}>
          <div style={{padding:'14px 18px',borderBottom:'1px solid rgba(99,102,241,0.12)',display:'flex',alignItems:'center',gap:8}}>
            <Clock size={15} style={{color:'#818cf8'}}/>
            <span style={{fontWeight:600,color:'#1e293b',fontSize:14}}>Message History</span>
            <span style={{marginLeft:'auto',fontSize:11,color:'#64748b'}}>{history.length} messages</span>
          </div>
          <div style={{overflowY:'auto',flex:1}}>
            {history.length === 0 && (
              <div style={{padding:40,textAlign:'center',color:'#64748b'}}>
                <MessageSquare size={40} style={{margin:'0 auto 12px',opacity:0.3}}/>
                <div>No messages sent yet</div>
              </div>
            )}
            {history.map((h, i) => (
              <div key={h._id || i} style={{padding:'12px 18px',borderBottom:'1px solid rgba(99,102,241,0.06)',display:'flex',gap:12}}>
                <div style={{width:36,height:36,borderRadius:'50%',background:'rgba(99,102,241,0.15)',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0}}>
                  <Send size={14} style={{color:'#818cf8'}}/>
                </div>
                <div style={{flex:1}}>
                  <div style={{display:'flex',alignItems:'center',gap:8,marginBottom:4}}>
                    <span style={{fontSize:12,fontWeight:600,color:'#1e293b'}}>{h.message?.slice(0,80)}{h.message?.length > 80 ? '...' : ''}</span>
                    <span style={{marginLeft:'auto',fontSize:10,color:'#64748b'}}>{h.createdAt ? new Date(h.createdAt).toLocaleString() : ''}</span>
                  </div>
                  <div style={{display:'flex',gap:6}}>
                    <span className="badge-blue" style={{fontSize:10}}>{h.channel?.toUpperCase() || 'SMS'}</span>
                    <span className="badge-green" style={{fontSize:10}}>{h.recipientCount || h.recipients?.length || 0} recipients</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Compose Modal */}
      {compose && ReactDOM.createPortal(
        <div onClick={() => setCompose(false)} style={MODAL_OVERLAY}>
          <div onClick={e => e.stopPropagation()} style={{width:'100%',maxWidth:640,margin:'0 16px',borderRadius:16,overflow:'hidden',boxShadow:'0 25px 60px rgba(0,0,0,0.5)',display:'flex',flexDirection:'column',maxHeight:'90vh',background:'#ffffff'}}>
            {/* Header */}
            <div style={{background:'#1a56db',padding:'18px 24px',display:'flex',alignItems:'center',justifyContent:'space-between',flexShrink:0}}>
              <div style={{display:'flex',alignItems:'center',gap:12}}>
                <div style={{width:38,height:38,borderRadius:10,background:'rgba(255,255,255,0.2)',display:'flex',alignItems:'center',justifyContent:'center'}}>
                  <Send size={18} color="#fff"/>
                </div>
                <div>
                  <div style={{fontWeight:700,color:'#fff',fontSize:15}}>Compose Message</div>
                  <div style={{color:'#bfdbfe',fontSize:12,marginTop:1}}>Send to selected or bulk recipients</div>
                </div>
              </div>
              <button onClick={() => setCompose(false)} style={{width:32,height:32,borderRadius:8,border:'none',background:'rgba(255,255,255,0.18)',cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'center'}}>
                <X size={15} color="#fff"/>
              </button>
            </div>

            {/* Body */}
            <div style={{overflowY:'auto',flex:1,background:'#f8fafc',padding:'20px 24px',display:'grid',gap:16}}>
              {/* Recipient Type */}
              <div>
                <label style={{display:'block',fontSize:11,fontWeight:700,color:'#1e293b',marginBottom:8}}>Send To</label>
                <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8}}>
                  {[
                    { key:'selected', label:'Selected Students/Teachers' },
                    { key:'bulk_students', label:'All Students (Parents)' },
                    { key:'bulk_teachers', label:'All Teachers' },
                    { key:'all', label:'Everyone (Bulk)' },
                  ].map(opt => (
                    <button key={opt.key} type="button" onClick={() => { setRecipientType(opt.key); clearAll(); }}
                      style={{padding:'10px 14px',borderRadius:8,border:`2px solid ${recipientType===opt.key?'#1a56db':'#e2e8f0'}`,background:recipientType===opt.key?'#eff6ff':'#fff',color:recipientType===opt.key?'#1a56db':'#475569',fontWeight:600,fontSize:12,cursor:'pointer',textAlign:'left'}}>
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Selected list */}
              {recipientType === 'selected' && (
                <div>
                  <div style={{display:'flex',alignItems:'center',gap:8,marginBottom:8}}>
                    <label style={{fontSize:11,fontWeight:700,color:'#1e293b'}}>Choose Recipients ({selectedIds.length} selected)</label>
                    <button type="button" onClick={() => selectAll([...students,...teachers])} style={{marginLeft:'auto',fontSize:11,color:'#1a56db',background:'none',border:'none',cursor:'pointer',fontWeight:600}}>Select All</button>
                    {selectedIds.length > 0 && <button type="button" onClick={clearAll} style={{fontSize:11,color:'#ef4444',background:'none',border:'none',cursor:'pointer',fontWeight:600}}>Clear</button>}
                  </div>
                  <input value={searchQuery} onChange={e => setSearchQuery(e.target.value)} placeholder="Search by name or class..."
                    style={{background:'#fff',border:'1.5px solid #e2e8f0',color:'#1e293b',borderRadius:8,padding:'8px 12px',width:'100%',fontSize:13,outline:'none',boxSizing:'border-box',marginBottom:8}}/>
                  <div style={{background:'#fff',border:'1.5px solid #e2e8f0',borderRadius:8,maxHeight:200,overflowY:'auto'}}>
                    {teachers.length > 0 && (
                      <div style={{padding:'6px 10px',background:'#f1f5f9',fontSize:11,fontWeight:700,color:'#64748b',letterSpacing:'0.05em'}}>TEACHERS</div>
                    )}
                    {teachers.map(t => (
                      <label key={t._id} style={{display:'flex',alignItems:'center',gap:8,padding:'7px 12px',cursor:'pointer',background:selectedIds.includes(t._id)?'#eff6ff':'transparent'}}>
                        <input type="checkbox" checked={selectedIds.includes(t._id)} onChange={() => toggleId(t._id)} style={{accentColor:'#1a56db'}}/>
                        <span style={{fontSize:13,color:'#1e293b'}}>{t.name}</span>
                        <span style={{fontSize:11,color:'#64748b',marginLeft:'auto'}}>Teacher</span>
                      </label>
                    ))}
                    {filteredStudents.length > 0 && (
                      <div style={{padding:'6px 10px',background:'#f1f5f9',fontSize:11,fontWeight:700,color:'#64748b',letterSpacing:'0.05em'}}>STUDENTS</div>
                    )}
                    {filteredStudents.map(s => (
                      <label key={s._id} style={{display:'flex',alignItems:'center',gap:8,padding:'7px 12px',cursor:'pointer',background:selectedIds.includes(s._id)?'#eff6ff':'transparent'}}>
                        <input type="checkbox" checked={selectedIds.includes(s._id)} onChange={() => toggleId(s._id)} style={{accentColor:'#1a56db'}}/>
                        <span style={{fontSize:13,color:'#1e293b'}}>{s.name}</span>
                        <span style={{fontSize:11,color:'#64748b',marginLeft:'auto'}}>Class {s.class}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {(recipientType === 'bulk_students' || recipientType === 'bulk_teachers' || recipientType === 'all') && (
                <div style={{padding:'10px 14px',background:'#fef9ec',border:'1px solid #fde68a',borderRadius:8,fontSize:12,color:'#92400e'}}>
                  {recipientType === 'bulk_students' && `Will send to all ${students.length} student parents`}
                  {recipientType === 'bulk_teachers' && `Will send to all ${teachers.length} teachers`}
                  {recipientType === 'all' && `Will send to all ${students.length + teachers.length} recipients (students + teachers)`}
                </div>
              )}

              {/* Channel */}
              <div>
                <label style={{display:'block',fontSize:11,fontWeight:700,color:'#1e293b',marginBottom:8}}>Channel</label>
                <div style={{display:'flex',gap:8}}>
                  {[['sms','SMS'],['whatsapp','WhatsApp']].map(([k,l]) => (
                    <button key={k} type="button" onClick={() => setChannel(k)}
                      style={{padding:'8px 18px',borderRadius:8,border:`2px solid ${channel===k?'#1a56db':'#e2e8f0'}`,background:channel===k?'#eff6ff':'#fff',color:channel===k?'#1a56db':'#475569',fontWeight:600,fontSize:13,cursor:'pointer'}}>
                      {l}
                    </button>
                  ))}
                </div>
              </div>

              {/* Message */}
              <div>
                <label style={{display:'block',fontSize:11,fontWeight:700,color:'#1e293b',marginBottom:6}}>Message *</label>
                <textarea rows={5} value={message} onChange={e => setMessage(e.target.value)} placeholder="Type your message here..."
                  style={{background:'#fff',border:'1.5px solid #e2e8f0',color:'#1e293b',borderRadius:8,padding:'10px 12px',width:'100%',fontSize:13,outline:'none',resize:'vertical',boxSizing:'border-box'}}/>
                <div style={{textAlign:'right',fontSize:11,color:'#475569',marginTop:4}}>{message.length} chars</div>
              </div>

              <div style={{display:'flex',gap:10,justifyContent:'flex-end',paddingTop:8,borderTop:'1px solid #e2e8f0'}}>
                <button type="button" onClick={() => setCompose(false)}
                  style={{padding:'9px 20px',borderRadius:8,border:'1.5px solid #cbd5e1',background:'#fff',color:'#475569',fontWeight:600,fontSize:13,cursor:'pointer'}}>Cancel</button>
                <button onClick={sendMessage} disabled={sending}
                  style={{padding:'9px 24px',borderRadius:8,border:'none',background:'#1a56db',color:'#fff',fontWeight:700,fontSize:13,cursor:'pointer',display:'flex',alignItems:'center',gap:8,opacity:sending?0.7:1}}>
                  <Send size={14}/>{sending ? 'Sending...' : 'Send Message'}
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
