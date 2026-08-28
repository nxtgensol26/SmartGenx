import React, { useState } from 'react';
import ReactDOM from 'react-dom';
import { X, CheckCircle, AlertCircle } from 'lucide-react';
import toast from 'react-hot-toast';

export default function ImportModal({ open, onClose, data, fileName, onConfirm, expectedColumns = [] }) {
  const [skipDuplicates, setSkipDuplicates] = useState(true);

  if (!open || !data) return null;

  const rows = data.slice(0, 10);
  const cols = data.length > 0 ? Object.keys(data[0]) : [];
  const missingCols = expectedColumns.filter((c) => !cols.includes(c));

  const handleConfirm = () => {
    if (missingCols.length > 0) {
      toast.error(`Missing columns: ${missingCols.join(', ')}`);
      return;
    }
    onConfirm(data, skipDuplicates);
    onClose();
  };

  return ReactDOM.createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 fade-in" style={{ padding: 16 }}>
      <div className="card w-full max-w-3xl mx-4 shadow-2xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="font-semibold text-slate-200">Import Preview</h3>
            <p className="text-xs text-slate-500">{fileName} — {data.length} rows detected</p>
          </div>
          <button onClick={onClose}><X size={18} className="text-slate-400 hover:text-slate-200" /></button>
        </div>

        {missingCols.length > 0 && (
          <div className="flex items-center gap-2 p-3 bg-red-500/10 border border-red-500/30 rounded-lg mb-3 text-sm text-red-400">
            <AlertCircle size={16} />
            Missing required columns: <strong>{missingCols.join(', ')}</strong>
          </div>
        )}
        {missingCols.length === 0 && (
          <div className="flex items-center gap-2 p-3 bg-brand/10 border border-brand/30 rounded-lg mb-3 text-sm text-brand">
            <CheckCircle size={16} />
            All required columns found. Ready to import.
          </div>
        )}

        <div className="overflow-auto flex-1 min-h-0 mb-4">
          <table className="table-base">
            <thead>
              <tr>
                {cols.map((c) => (
                  <th key={c} className={`th ${missingCols.includes(c) ? 'text-red-400' : ''}`}>{c}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <tr key={i} className="tr-hover">
                  {cols.map((c) => <td key={c} className="td text-xs">{String(row[c] ?? '')}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
          {data.length > 10 && (
            <p className="text-xs text-slate-500 mt-2 px-3">...and {data.length - 10} more rows</p>
          )}
        </div>

        <div className="flex items-center justify-between">
          <label className="flex items-center gap-2 text-sm text-slate-400 cursor-pointer">
            <input
              type="checkbox"
              checked={skipDuplicates}
              onChange={(e) => setSkipDuplicates(e.target.checked)}
              className="accent-brand"
            />
            Skip duplicates (by Roll No / ID)
          </label>
          <div className="flex gap-3">
            <button onClick={onClose} className="btn-secondary">Cancel</button>
            <button onClick={handleConfirm} className="btn-primary" disabled={missingCols.length > 0}>
              Import {data.length} Records
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
