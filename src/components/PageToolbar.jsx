import React, { useRef, useState } from 'react';
import ReactDOM from 'react-dom';
import { Printer, FileDown, FileText, FileJson, Upload, RefreshCw, Eye, X, Table2, Download, FolderOpen, AlertTriangle, CheckCircle2, FileSpreadsheet } from 'lucide-react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import toast from 'react-hot-toast';
import { getSchoolName } from '../utils/schoolProfile';
import { formatDateTime } from '../utils/date';

/**
 * Build a clean printable HTML for tabular data.
 * Used by both Print and Print Preview to ensure they show identical output.
 */
const buildPrintHTML = ({ title, columns, rows, schoolName }) => {
  const tableRows = rows.map((row, i) => `
    <tr${i % 2 === 0 ? '' : ' class="alt"'}>
      ${row.map(cell => `<td>${cell == null ? '' : String(cell)}</td>`).join('')}
    </tr>`).join('');

  return `<!DOCTYPE html><html><head><title>${title}</title>
    <meta charset="utf-8"/>
    <style>
      *{box-sizing:border-box;margin:0;padding:0;}
      body{font-family:'Segoe UI',Arial,sans-serif;background:#fff;color:#1e293b;padding:24px;}
      .header{text-align:center;border-bottom:3px double #6366f1;padding-bottom:14px;margin-bottom:18px;}
      .school{font-size:22px;font-weight:900;color:#3730a3;letter-spacing:-0.02em;}
      .doc-title{display:inline-block;margin-top:8px;background:#6366f1;color:#fff;font-weight:700;font-size:12px;padding:4px 16px;border-radius:99px;letter-spacing:0.06em;text-transform:uppercase;}
      .meta{font-size:11px;color:#64748b;margin-top:6px;}
      table{width:100%;border-collapse:collapse;margin-top:8px;font-size:12px;}
      thead th{background:#3730a3;color:#fff;padding:8px 10px;text-align:left;font-weight:700;font-size:10px;letter-spacing:0.05em;text-transform:uppercase;border:1px solid #312e81;}
      tbody td{padding:7px 10px;border:1px solid #e2e8f0;color:#1e293b;}
      tbody .alt td{background:#f8fafc;}
      .footer{text-align:center;font-size:10px;color:#94a3b8;border-top:1px solid #e2e8f0;padding-top:12px;margin-top:18px;}
      .summary{display:flex;justify-content:space-between;background:#f1f5f9;padding:10px 14px;border-radius:8px;margin-bottom:12px;font-size:11px;}
      .summary b{color:#3730a3;}
      @media print{body{padding:0;}thead{display:table-header-group;}tr{page-break-inside:avoid;}}
    </style></head><body>
      <div class="header">
        <div class="school">${schoolName}</div>
        <div style="font-size:11px;color:#64748b;margin-top:2px;">School Management System — SmartGenX</div>
        <div class="doc-title">${title}</div>
        <div class="meta">Generated: ${formatDateTime(new Date())}</div>
      </div>
      <div class="summary">
        <span><b>Total Records:</b> ${rows.length}</span>
        <span><b>Columns:</b> ${columns.length}</span>
        <span><b>Document:</b> ${title}</span>
      </div>
      ${columns.length === 0 || rows.length === 0
        ? `<div style="text-align:center;padding:48px;color:#94a3b8;">No data to display</div>`
        : `<table>
            <thead><tr>${columns.map(c => `<th>${c}</th>`).join('')}</tr></thead>
            <tbody>${tableRows}</tbody>
           </table>`}
      <div class="footer">
        Computer-generated · Powered by SmartGenX · NxtGenSol<br/>
        Verified by school authority
      </div>
    </body></html>`;
};

/**
 * Print directly via a hidden iframe — most reliable across browsers,
 * avoids react-to-print's portal/modal quirks.
 */
const directPrint = (html) => {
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

export default function PageToolbar({
  printRef,            // kept for backward-compat (no longer used)
  title = 'Export',
  columns = [],
  rows = [],
  schoolName,
  onImport,
  importTemplate,
  importTitle,
  requiredColumns = [],
  templateColumns,
  onRefresh,
  supportPDF = true,
  supportCSV = true,
  supportJSON = true,
  supportImport = true,
  supportPrint = true,
  supportPreview = true,
}) {
  const fileRef = useRef();
  const [previewOpen, setPreviewOpen] = useState(false);
  const [excelPreviewOpen, setExcelPreviewOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [pickedFile, setPickedFile] = useState(null);
  const [dragOver, setDragOver] = useState(false);

  const resolvedSchool = schoolName || getSchoolName();
  const resolvedImportTitle = importTitle || `Import ${title} via CSV`;
  const tmplCols = (templateColumns && templateColumns.length)
    ? templateColumns
    : (requiredColumns.length ? requiredColumns : columns);

  // Build the formatted PDF document (shared by Print and PDF export).
  const buildPDFDoc = () => {
    const doc = new jsPDF();
    // Header band
    doc.setFillColor(55, 48, 163);  // #3730a3
    doc.rect(0, 0, 210, 22, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(14);
    doc.setFont('helvetica', 'bold');
    doc.text(resolvedSchool, 14, 10);
    doc.setFontSize(9);
    doc.setTextColor(220, 220, 240);
    doc.text(title, 14, 17);
    doc.text(formatDateTime(new Date()), 150, 17);

    if (columns.length && rows.length) {
      autoTable(doc, {
        head: [columns],
        body: rows.map(r => r.map(c => c == null ? '' : String(c))),
        startY: 28,
        theme: 'grid',
        headStyles: { fillColor: [55, 48, 163], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 9 },
        alternateRowStyles: { fillColor: [248, 250, 252] },
        styles: { fontSize: 8, cellPadding: 2.5, textColor: [30, 41, 59] },
        margin: { left: 14, right: 14 },
      });
    } else {
      doc.setTextColor(120, 120, 120);
      doc.setFontSize(11);
      doc.text('No data to display', 105, 60, { align: 'center' });
    }

    const pageH = doc.internal.pageSize.height;
    doc.setFontSize(7);
    doc.setTextColor(120, 120, 120);
    doc.text('Powered by SmartGenX · NxtGenSol', 105, pageH - 6, { align: 'center' });
    return doc;
  };

  const handlePrint = () => {
    try {
      // Print the document via a hidden iframe — this reliably sends to the
      // printer in both a browser and the desktop wrapper. (The desktop wrapper
      // can't render a preview in the OS print dialog — that's a platform
      // limitation — so the in-app "Preview" button covers previewing.)
      const html = buildPrintHTML({ title, columns, rows, schoolName: resolvedSchool });
      directPrint(html);
    } catch (e) {
      toast.error('Print failed: ' + e.message);
    }
  };

  const handlePreview = () => setPreviewOpen(true);

  const exportPDF = () => {
    try {
      const doc = buildPDFDoc();
      doc.save(`${title.replace(/\s+/g, '_')}_${Date.now()}.pdf`);
      toast.success(`PDF exported (${rows.length} rows)`);
    } catch (e) {
      console.error(e);
      toast.error('PDF export failed: ' + e.message);
    }
  };

  const exportCSV = () => {
    try {
      if (!columns.length) { toast.error('No columns defined'); return; }
      const ws = XLSX.utils.aoa_to_sheet([columns, ...rows]);
      // Auto-size columns based on header + cells
      ws['!cols'] = columns.map((col, i) => {
        const maxLen = Math.max(
          String(col).length,
          ...rows.map(r => String(r[i] || '').length)
        );
        return { wch: Math.min(maxLen + 2, 50) };
      });
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, title.slice(0, 31).replace(/[^\w\s-]/g, ''));
      XLSX.writeFile(wb, `${title.replace(/\s+/g, '_')}_${Date.now()}.xlsx`);
      toast.success(`Excel exported (${rows.length} rows)`);
    } catch (e) {
      console.error(e);
      toast.error('Excel export failed: ' + e.message);
    }
  };

  const exportJSON = () => {
    try {
      const data = rows.map((row) =>
        Object.fromEntries(columns.map((col, i) => [col, row[i]]))
      );
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${title.replace(/\s+/g, '_')}_${Date.now()}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      toast.success(`JSON exported (${rows.length} rows)`);
    } catch (e) {
      console.error(e);
      toast.error('JSON export failed: ' + e.message);
    }
  };

  // Validate + stage a file (from the picker or a drag-drop) without parsing yet.
  const acceptFile = (file) => {
    if (!file) return;
    const ext = file.name.split('.').pop().toLowerCase();
    if (!['xlsx', 'xls', 'csv', 'json'].includes(ext)) {
      toast.error('Unsupported file type. Use .xlsx, .csv, or .json');
      return;
    }
    setPickedFile(file);
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    acceptFile(file);
  };

  // Parse the staged file and hand the rows off to the page for preview.
  const proceedImport = () => {
    if (!pickedFile) return;
    if (!onImport) { toast.error('Import not supported on this page'); return; }
    const file = pickedFile;
    const ext = file.name.split('.').pop().toLowerCase();
    const reader = new FileReader();
    reader.onerror = () => toast.error('Failed to read file');
    reader.onload = (ev) => {
      try {
        let data;
        if (ext === 'json') {
          data = JSON.parse(ev.target.result);
          if (!Array.isArray(data)) throw new Error('JSON must be an array of objects');
        } else {
          const wb = XLSX.read(ev.target.result, { type: 'array' });
          const ws = wb.Sheets[wb.SheetNames[0]];
          data = XLSX.utils.sheet_to_json(ws, { defval: '' });
        }
        if (!data.length) { toast.error('File contains no data rows'); return; }
        onImport(data, file.name);
        toast.success(`Loaded ${data.length} rows from ${file.name}`);
        closeImport();
      } catch (err) {
        toast.error('Parse failed: ' + err.message);
      }
    };
    if (ext === 'json') reader.readAsText(file);
    else reader.readAsArrayBuffer(file);
  };

  const closeImport = () => { setImportOpen(false); setPickedFile(null); setDragOver(false); };

  // Download a fill-in template: a single header row built from the page's columns.
  const downloadTemplate = () => {
    try {
      if (importTemplate) {
        const a = document.createElement('a');
        a.href = importTemplate; a.download = ''; a.click();
        return;
      }
      if (!tmplCols.length) { toast.error('No template columns defined'); return; }
      const ws = XLSX.utils.aoa_to_sheet([tmplCols]);
      ws['!cols'] = tmplCols.map((c) => ({ wch: Math.max(14, String(c).length + 4) }));
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Template');
      XLSX.writeFile(wb, `${title.replace(/\s+/g, '_')}_Template.xlsx`);
      toast.success('Template downloaded');
    } catch (e) {
      toast.error('Template failed: ' + e.message);
    }
  };

  const btnStyle = { display: 'inline-flex', alignItems: 'center', gap: 6, padding: '7px 12px', borderRadius: 8, border: '1.5px solid rgba(99,102,241,0.25)', background: 'rgba(99,102,241,0.06)', color: '#3730a3', fontWeight: 600, fontSize: 12, cursor: 'pointer', whiteSpace: 'nowrap' };

  return (
    <>
      <div className="no-print" style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
        {supportPrint && (
          <button onClick={handlePrint} style={btnStyle} title="Print directly">
            <Printer size={13} /> Print
          </button>
        )}
        {supportPreview && (
          <button onClick={handlePreview} style={btnStyle} title="Preview before printing">
            <Eye size={13} /> Preview
          </button>
        )}
        {supportPDF && (
          <button onClick={exportPDF} style={btnStyle} title="Download as PDF">
            <FileText size={13} /> PDF
          </button>
        )}
        {supportCSV && (
          <>
            <button onClick={() => setExcelPreviewOpen(true)} style={btnStyle} title="Preview before Excel download">
              <Table2 size={13} /> Excel Preview
            </button>
            <button onClick={exportCSV} style={btnStyle} title="Download as Excel/CSV">
              <FileDown size={13} /> Excel
            </button>
          </>
        )}
        {supportJSON && (
          <button onClick={exportJSON} style={btnStyle} title="Download as JSON">
            <FileJson size={13} /> JSON
          </button>
        )}
        {supportImport && onImport && (
          <>
            <button onClick={() => setImportOpen(true)} style={btnStyle} title="Import .xlsx / .csv / .json">
              <Upload size={13} /> Import
            </button>
            <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv,.json" style={{ display: 'none' }} onChange={handleFileChange} />
          </>
        )}
        {onRefresh && (
          <button onClick={onRefresh} style={btnStyle} title="Refresh data">
            <RefreshCw size={13} /> Refresh
          </button>
        )}
      </div>

      {/* ── Import (pre-upload) Modal ── */}
      {importOpen && ReactDOM.createPortal(
        <div onClick={closeImport}
          style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(2,6,23,0.62)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div onClick={(e) => e.stopPropagation()}
            style={{ width: '100%', maxWidth: 660, background: '#fff', borderRadius: 18, boxShadow: '0 30px 80px rgba(0,0,0,0.45)', maxHeight: '92vh', overflowY: 'auto', padding: 28 }}>

            {/* Header */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div style={{ width: 40, height: 40, borderRadius: 10, background: 'rgba(99,102,241,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <FileSpreadsheet size={22} color="#4f46e5" />
                </div>
                <h3 style={{ margin: 0, fontSize: 21, fontWeight: 800, color: '#1e293b', letterSpacing: '-0.01em' }}>{resolvedImportTitle}</h3>
              </div>
              <button onClick={closeImport}
                style={{ width: 34, height: 34, borderRadius: 9, border: 'none', background: '#f1f5f9', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <X size={17} color="#64748b" />
              </button>
            </div>

            {/* Info banner */}
            <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: 12, padding: '13px 16px', marginBottom: 18, fontSize: 13.5, lineHeight: 1.55, color: '#1d4ed8' }}>
              Upload your <strong>Excel (.xlsx)</strong> or CSV file directly — or download the template to fill in. Dates must be in <strong>YYYY-MM-DD</strong> format.
            </div>

            {/* Action buttons */}
            <div style={{ display: 'flex', gap: 12, marginBottom: 18, flexWrap: 'wrap' }}>
              <button onClick={downloadTemplate}
                style={{ flex: 1, minWidth: 200, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 9, padding: '11px 16px', borderRadius: 11, border: '1.5px solid #e2e8f0', background: '#fff', color: '#334155', fontWeight: 700, fontSize: 13.5, cursor: 'pointer' }}
                onMouseEnter={(e) => { e.currentTarget.style.borderColor = '#c7d2fe'; e.currentTarget.style.background = '#f8fafc'; }}
                onMouseLeave={(e) => { e.currentTarget.style.borderColor = '#e2e8f0'; e.currentTarget.style.background = '#fff'; }}>
                <Download size={16} /> Download Template
              </button>
              <button onClick={() => fileRef.current?.click()}
                style={{ flex: 1, minWidth: 200, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 9, padding: '11px 16px', borderRadius: 11, border: '1.5px solid #e2e8f0', background: '#fff', color: '#334155', fontWeight: 700, fontSize: 13.5, cursor: 'pointer' }}
                onMouseEnter={(e) => { e.currentTarget.style.borderColor = '#c7d2fe'; e.currentTarget.style.background = '#f8fafc'; }}
                onMouseLeave={(e) => { e.currentTarget.style.borderColor = '#e2e8f0'; e.currentTarget.style.background = '#fff'; }}>
                <FolderOpen size={16} /> Choose Excel / CSV File
              </button>
            </div>

            {/* Drop zone */}
            <div
              onClick={() => fileRef.current?.click()}
              onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={(e) => { e.preventDefault(); setDragOver(false); }}
              onDrop={(e) => { e.preventDefault(); setDragOver(false); acceptFile(e.dataTransfer.files?.[0]); }}
              style={{
                border: `2px dashed ${dragOver ? '#6366f1' : pickedFile ? '#86efac' : '#cbd5e1'}`,
                borderRadius: 14, padding: '38px 20px', textAlign: 'center', cursor: 'pointer',
                background: dragOver ? 'rgba(99,102,241,0.05)' : pickedFile ? 'rgba(34,197,94,0.05)' : '#f8fafc',
                transition: 'all 0.15s', marginBottom: 18,
              }}>
              {pickedFile ? (
                <>
                  <CheckCircle2 size={40} color="#22c55e" style={{ marginBottom: 10 }} />
                  <div style={{ fontSize: 15, fontWeight: 700, color: '#15803d', wordBreak: 'break-all' }}>{pickedFile.name}</div>
                  <div style={{ fontSize: 12.5, color: '#64748b', marginTop: 4 }}>
                    {(pickedFile.size / 1024).toFixed(1)} KB · click to choose a different file
                  </div>
                </>
              ) : (
                <>
                  <FileText size={40} color="#94a3b8" style={{ marginBottom: 10 }} />
                  <div style={{ fontSize: 15, fontWeight: 700, color: '#475569' }}>
                    {dragOver ? 'Drop the file here' : 'No file selected'}
                  </div>
                  <div style={{ fontSize: 12.5, color: '#94a3b8', marginTop: 4 }}>
                    Download the template above, fill it, then choose the file to upload
                  </div>
                </>
              )}
            </div>

            {/* Required columns note */}
            {requiredColumns.length > 0 && (
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 9, background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 12, padding: '12px 15px', fontSize: 13, lineHeight: 1.5, color: '#92400e' }}>
                <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>Required columns: <strong>{requiredColumns.join(', ')}</strong>. All other columns are optional.</span>
              </div>
            )}

            {/* Footer (only once a file is staged) */}
            {pickedFile && (
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 20 }}>
                <button onClick={closeImport}
                  style={{ padding: '10px 18px', borderRadius: 10, border: '1.5px solid #e2e8f0', background: '#fff', color: '#475569', fontWeight: 600, fontSize: 13.5, cursor: 'pointer' }}>
                  Cancel
                </button>
                <button onClick={proceedImport}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '10px 22px', borderRadius: 10, border: 'none', background: '#6366f1', color: '#fff', fontWeight: 700, fontSize: 13.5, cursor: 'pointer' }}>
                  <Upload size={15} /> Continue to Preview
                </button>
              </div>
            )}
          </div>
        </div>,
        document.body
      )}

      {/* ── Excel Preview Modal ── */}
      {excelPreviewOpen && ReactDOM.createPortal(
        <div onClick={() => setExcelPreviewOpen(false)}
          style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(10,15,30,0.78)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
          <div onClick={e => e.stopPropagation()}
            style={{ width: '100%', maxWidth: 960, height: '88vh', background: '#0f172a', borderRadius: 14, overflow: 'hidden', display: 'flex', flexDirection: 'column', boxShadow: '0 30px 80px rgba(0,0,0,0.7)', border: '1px solid rgba(99,102,241,0.25)' }}>
            {/* Header */}
            <div style={{ background: '#1e293b', padding: '12px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0, borderBottom: '1px solid rgba(99,102,241,0.2)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Table2 size={16} color="#a5b4fc" />
                <span style={{ color: '#e0e7ff', fontWeight: 700, fontSize: 14 }}>Excel Preview</span>
                <span style={{ color: '#64748b', fontSize: 11 }}>{title} · {rows.length} rows · {columns.length} columns</span>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  onClick={() => { exportCSV(); setExcelPreviewOpen(false); }}
                  style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '7px 14px', borderRadius: 8, border: 'none', background: '#22c55e', color: '#fff', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>
                  <FileDown size={13} /> Download Excel
                </button>
                <button onClick={() => setExcelPreviewOpen(false)}
                  style={{ width: 32, height: 32, borderRadius: 8, border: 'none', background: 'rgba(255,255,255,0.08)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <X size={15} color="#94a3b8" />
                </button>
              </div>
            </div>
            {/* Table */}
            <div style={{ flex: 1, overflow: 'auto', padding: 0 }}>
              {columns.length === 0 || rows.length === 0 ? (
                <div style={{ textAlign: 'center', padding: 60, color: '#475569', fontSize: 13 }}>No data to preview</div>
              ) : (
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                  <thead style={{ position: 'sticky', top: 0, zIndex: 2 }}>
                    <tr style={{ background: '#1e3a5f' }}>
                      <th style={{ padding: '10px 12px', color: '#94a3b8', fontWeight: 700, fontSize: 10, textAlign: 'center', borderBottom: '2px solid rgba(99,102,241,0.3)', minWidth: 40, borderRight: '1px solid rgba(99,102,241,0.1)' }}>#</th>
                      {columns.map((col, i) => (
                        <th key={i} style={{ padding: '10px 14px', color: '#a5b4fc', fontWeight: 700, fontSize: 11, textAlign: 'left', textTransform: 'uppercase', letterSpacing: '0.04em', borderBottom: '2px solid rgba(99,102,241,0.3)', borderRight: '1px solid rgba(99,102,241,0.1)', whiteSpace: 'nowrap', background: '#1e3a5f' }}>{col}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row, ri) => (
                      <tr key={ri} style={{ background: ri % 2 === 0 ? 'rgba(15,23,42,0.8)' : 'rgba(30,41,59,0.5)', transition: 'background 0.1s' }}
                        onMouseEnter={e => e.currentTarget.style.background = 'rgba(99,102,241,0.1)'}
                        onMouseLeave={e => e.currentTarget.style.background = ri % 2 === 0 ? 'rgba(15,23,42,0.8)' : 'rgba(30,41,59,0.5)'}>
                        <td style={{ padding: '8px 12px', color: '#475569', fontSize: 10, textAlign: 'center', borderBottom: '1px solid rgba(99,102,241,0.08)', borderRight: '1px solid rgba(99,102,241,0.08)', fontWeight: 600 }}>{ri + 1}</td>
                        {row.map((cell, ci) => (
                          <td key={ci} style={{ padding: '8px 14px', color: '#cbd5e1', borderBottom: '1px solid rgba(99,102,241,0.08)', borderRight: '1px solid rgba(99,102,241,0.08)', maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={cell == null ? '' : String(cell)}>
                            {cell == null ? <span style={{ color: '#334155' }}>—</span> : String(cell)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            {/* Footer */}
            <div style={{ background: '#1e293b', padding: '8px 20px', flexShrink: 0, borderTop: '1px solid rgba(99,102,241,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ color: '#475569', fontSize: 11 }}>Showing all {rows.length} rows · {columns.length} columns</span>
              <span style={{ color: '#334155', fontSize: 10 }}>Powered by SmartGenX</span>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* ── Print Preview Modal ── */}
      {previewOpen && ReactDOM.createPortal(
        <div onClick={() => setPreviewOpen(false)}
          style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(10,15,30,0.78)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
          <div onClick={e => e.stopPropagation()}
            style={{ width: '100%', maxWidth: 900, height: '90vh', background: '#fff', borderRadius: 14, overflow: 'hidden', display: 'flex', flexDirection: 'column', boxShadow: '0 30px 80px rgba(0,0,0,0.6)' }}>
            {/* Toolbar */}
            <div style={{ background: '#1e293b', padding: '12px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Eye size={16} color="#a5b4fc" />
                <span style={{ color: '#e0e7ff', fontWeight: 700, fontSize: 14 }}>Print Preview</span>
                <span style={{ color: '#64748b', fontSize: 11 }}>{title} · {rows.length} rows</span>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button onClick={() => { handlePrint(); }}
                  style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '7px 14px', borderRadius: 8, border: 'none', background: '#6366f1', color: '#fff', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>
                  <Printer size={13} /> Print Now
                </button>
                <button onClick={() => setPreviewOpen(false)}
                  style={{ width: 32, height: 32, borderRadius: 8, border: 'none', background: 'rgba(255,255,255,0.1)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <X size={15} color="#94a3b8" />
                </button>
              </div>
            </div>
            {/* Iframe preview */}
            <iframe
              srcDoc={buildPrintHTML({ title, columns, rows, schoolName: resolvedSchool })}
              title="Print preview"
              style={{ flex: 1, width: '100%', border: 'none', background: '#f1f5f9' }}
            />
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
