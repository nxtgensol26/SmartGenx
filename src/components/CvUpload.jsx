import React, { useRef, useState } from 'react';
import { Upload, Eye, Download, RefreshCw, Trash2, FileText } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';

// Single-file CV/resume upload for a teacher record. Stored securely (not
// under the public /uploads path) — reads go through an authenticated route.
export default function CvUpload({ teacherId, cvOriginalFilename, onChange }) {
  const [busy, setBusy] = useState(false);
  const fileRef = useRef();

  const upload = async (file) => {
    if (!file) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const r = await api.post(`/teachers/${teacherId}/cv`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      toast.success('CV uploaded');
      onChange?.(r.data);
    } catch (err) {
      toast.error(err.response?.data?.error || 'Upload failed');
    } finally { setBusy(false); }
  };

  const openFile = async (download) => {
    try {
      const r = await api.get(`/teachers/${teacherId}/cv/file`, { responseType: 'blob' });
      const url = URL.createObjectURL(r.data);
      if (download) {
        const a = document.createElement('a');
        a.href = url; a.download = cvOriginalFilename || 'cv';
        a.click();
      } else window.open(url, '_blank');
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch { toast.error('Failed to open CV'); }
  };

  const remove = async () => {
    if (!window.confirm('Delete this CV?')) return;
    try {
      await api.delete(`/teachers/${teacherId}/cv`);
      toast.success('CV deleted');
      onChange?.({ cvPath: null, cvOriginalFilename: null });
    } catch { toast.error('Delete failed'); }
  };

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', borderRadius: 8, border: '1.5px solid #e2e8f0', background: '#f8fafc' }}>
      <FileText size={16} color={cvOriginalFilename ? '#16a34a' : '#94a3b8'} style={{ flexShrink: 0 }} />
      <div style={{ flex: 1, minWidth: 0, fontSize: 12.5, fontWeight: 600, color: '#1e293b', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {cvOriginalFilename || 'No CV uploaded'}
      </div>
      <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
        {cvOriginalFilename && (
          <>
            <button type="button" onClick={() => openFile(false)} title="Preview" style={{ padding: 6, borderRadius: 6, border: 'none', background: 'rgba(99,102,241,0.1)', color: '#6366f1', cursor: 'pointer', display: 'flex' }}><Eye size={13} /></button>
            <button type="button" onClick={() => openFile(true)} title="Download" style={{ padding: 6, borderRadius: 6, border: 'none', background: 'rgba(99,102,241,0.1)', color: '#6366f1', cursor: 'pointer', display: 'flex' }}><Download size={13} /></button>
            <button type="button" onClick={remove} title="Delete" style={{ padding: 6, borderRadius: 6, border: 'none', background: 'rgba(239,68,68,0.1)', color: '#ef4444', cursor: 'pointer', display: 'flex' }}><Trash2 size={13} /></button>
          </>
        )}
        <button type="button" onClick={() => fileRef.current?.click()} disabled={busy}
          style={{ padding: '6px 10px', borderRadius: 6, border: 'none', background: '#6366f1', color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 700, opacity: busy ? 0.6 : 1 }}>
          {cvOriginalFilename ? <RefreshCw size={12} /> : <Upload size={12} />} {busy ? '…' : cvOriginalFilename ? 'Replace' : 'Upload'}
        </button>
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" style={{ display: 'none' }}
          onChange={e => { upload(e.target.files[0]); e.target.value = ''; }} />
      </div>
    </div>
  );
}
