import React, { useEffect, useState, useRef } from 'react';
import { Upload, Eye, Download, RefreshCw, Trash2, CheckCircle2, XCircle } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';

const DOC_LABELS = {
  student_aadhaar: 'Student Aadhaar Card',
  photo: 'Passport Size Photo',
  transfer_certificate: 'Transfer Certificate (optional)',
};

// Upload / preview / download / replace / delete for one student's required
// admission documents (section 8/10/11). Files are never public — every
// read goes through the authenticated GET .../file route, fetched as a
// blob so the JWT can be attached (a plain <a href> can't carry auth headers).
export default function DocumentManager({ studentId }) {
  const [docs, setDocs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyType, setBusyType] = useState(null);
  const fileRefs = useRef({});

  const load = () => {
    setLoading(true);
    api.get(`/students/${studentId}/documents`).then(r => setDocs(r.data || []))
      .catch(() => toast.error('Failed to load documents'))
      .finally(() => setLoading(false));
  };
  useEffect(load, [studentId]);

  const upload = async (docType, file) => {
    if (!file) return;
    setBusyType(docType);
    try {
      const fd = new FormData();
      fd.append('file', file);
      await api.post(`/students/${studentId}/documents/${docType}`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      toast.success('Document uploaded');
      load();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Upload failed');
    } finally { setBusyType(null); }
  };

  const openFile = async (docType, download) => {
    try {
      const r = await api.get(`/students/${studentId}/documents/${docType}/file`, { responseType: 'blob' });
      const url = URL.createObjectURL(r.data);
      if (download) {
        const a = document.createElement('a');
        a.href = url; a.download = docs.find(d => d.docType === docType)?.originalFilename || docType;
        a.click();
      } else {
        window.open(url, '_blank');
      }
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch {
      toast.error('Failed to open document');
    }
  };

  const remove = async (docType) => {
    if (!window.confirm('Delete this document?')) return;
    try {
      await api.delete(`/students/${studentId}/documents/${docType}`);
      toast.success('Document deleted');
      load();
    } catch { toast.error('Delete failed'); }
  };

  if (loading) return <div style={{ fontSize: 12, color: '#94a3b8' }}>Loading documents…</div>;

  return (
    <div style={{ display: 'grid', gap: 10 }}>
      {docs.map(d => (
        <div key={d.docType} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', borderRadius: 8, border: '1.5px solid #e2e8f0', background: '#f8fafc' }}>
          {d.uploaded
            ? <CheckCircle2 size={16} color="#16a34a" style={{ flexShrink: 0 }} />
            : <XCircle size={16} color={d.mandatory ? '#dc2626' : '#cbd5e1'} style={{ flexShrink: 0 }} />}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 12.5, fontWeight: 600, color: '#1e293b' }}>
              {DOC_LABELS[d.docType] || d.docType}{d.mandatory && !d.uploaded && <span style={{ color: '#ef4444' }}> *</span>}
            </div>
            {d.uploaded && <div style={{ fontSize: 10.5, color: '#64748b', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.originalFilename}</div>}
          </div>
          <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
            {d.uploaded && (
              <>
                <button type="button" onClick={() => openFile(d.docType, false)} title="Preview"
                  style={{ padding: 6, borderRadius: 6, border: 'none', background: 'rgba(99,102,241,0.1)', color: '#6366f1', cursor: 'pointer', display: 'flex' }}><Eye size={13} /></button>
                <button type="button" onClick={() => openFile(d.docType, true)} title="Download"
                  style={{ padding: 6, borderRadius: 6, border: 'none', background: 'rgba(99,102,241,0.1)', color: '#6366f1', cursor: 'pointer', display: 'flex' }}><Download size={13} /></button>
                <button type="button" onClick={() => remove(d.docType)} title="Delete"
                  style={{ padding: 6, borderRadius: 6, border: 'none', background: 'rgba(239,68,68,0.1)', color: '#ef4444', cursor: 'pointer', display: 'flex' }}><Trash2 size={13} /></button>
              </>
            )}
            <button type="button" onClick={() => fileRefs.current[d.docType]?.click()} disabled={busyType === d.docType} title={d.uploaded ? 'Replace' : 'Upload'}
              style={{ padding: '6px 10px', borderRadius: 6, border: 'none', background: '#6366f1', color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 700, opacity: busyType === d.docType ? 0.6 : 1 }}>
              {d.uploaded ? <RefreshCw size={12} /> : <Upload size={12} />} {busyType === d.docType ? '…' : d.uploaded ? 'Replace' : 'Upload'}
            </button>
            <input ref={el => (fileRefs.current[d.docType] = el)} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" style={{ display: 'none' }}
              onChange={e => { upload(d.docType, e.target.files[0]); e.target.value = ''; }} />
          </div>
        </div>
      ))}
    </div>
  );
}
