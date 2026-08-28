const { jsPDF } = require('jspdf');
const autoTable = require('jspdf-autotable');
const { formatDate, formatDateTime } = require('./dateFormat');

const addHeader = (doc, schoolName, title) => {
  doc.setFillColor(13, 13, 13);
  doc.rect(0, 0, 210, 25, 'F');
  doc.setTextColor(0, 255, 178);
  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.text(schoolName || 'SmartGenX', 14, 10);
  doc.setFontSize(10);
  doc.setTextColor(200, 200, 200);
  doc.text(title, 14, 17);
  doc.setFontSize(8);
  doc.text(`Generated: ${formatDateTime(new Date())}`, 140, 17);
};

const addFooter = (doc, pageCount) => {
  const pageHeight = doc.internal.pageSize.height;
  doc.setFontSize(8);
  doc.setTextColor(100, 100, 100);
  doc.text('Powered by NxtGenSol', 14, pageHeight - 8);
  doc.text(`Page ${pageCount}`, 190, pageHeight - 8, { align: 'right' });
};

const generateTablePDF = (title, columns, rows, schoolName) => {
  const doc = new jsPDF();
  addHeader(doc, schoolName, title);

  autoTable(doc, {
    head: [columns],
    body: rows,
    startY: 30,
    theme: 'grid',
    headStyles: { fillColor: [0, 255, 178], textColor: [13, 13, 13], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [245, 245, 255] },
    styles: { fontSize: 9, cellPadding: 3 },
    margin: { left: 14, right: 14 },
  });

  addFooter(doc, doc.internal.getNumberOfPages());
  return doc.output('arraybuffer');
};

const generateReportCard = (student, marks, template, schoolProfile) => {
  const doc = new jsPDF();
  const headerColor = template.headerColor || '#00FFB2';
  const [r, g, b] = hexToRgb(headerColor);

  doc.setFillColor(r, g, b);
  doc.rect(0, 0, 210, 30, 'F');
  doc.setTextColor(13, 13, 13);
  doc.setFontSize(18);
  doc.setFont('helvetica', 'bold');
  doc.text(schoolProfile.name || 'School Name', 105, 12, { align: 'center' });

  if (template.headerFields?.boardName) {
    doc.setFontSize(10);
    doc.text(template.headerFields.boardName, 105, 19, { align: 'center' });
  }
  if (template.headerFields?.address && schoolProfile.address) {
    doc.setFontSize(8);
    doc.text(schoolProfile.address, 105, 25, { align: 'center' });
  }

  doc.setTextColor(0, 0, 0);
  doc.setFontSize(12);
  doc.setFont('helvetica', 'bold');
  doc.text('REPORT CARD', 105, 40, { align: 'center' });

  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  let y = 50;
  doc.text(`Student Name: ${student.name}`, 14, y);
  doc.text(`Class: ${student.class} - ${student.section || ''}`, 130, y);
  y += 7;
  if (template.studentFields?.rollNo) {
    doc.text(`Roll No: ${student.rollNo}`, 14, y);
  }
  if (template.studentFields?.dob && student.dob) {
    doc.text(`DOB: ${formatDate(student.dob)}`, 130, y);
  }
  y += 10;

  const marksRows = marks.map((m) => [
    m.subject, m.maxMarks, m.marksObtained,
    Math.round((m.marksObtained / m.maxMarks) * 100) + '%',
    computeGrade(m.marksObtained, m.maxMarks, template),
    m.remarks || '',
  ]);

  autoTable(doc, {
    head: [['Subject', 'Max Marks', 'Marks Obtained', 'Percentage', 'Grade', 'Remarks']],
    body: marksRows,
    startY: y,
    theme: 'grid',
    headStyles: { fillColor: [r, g, b], textColor: [13, 13, 13], fontStyle: 'bold' },
    styles: { fontSize: 9 },
    margin: { left: 14, right: 14 },
  });

  const tableResult = doc.lastAutoTable;
  let afterTable = (tableResult ? tableResult.finalY : y + 30) + 15;

  if (template.showRemarks) {
    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.text('Remarks:', 14, afterTable);
    doc.setFont('helvetica', 'normal');
    doc.text(template.defaultRemarks || 'Good Performance', 50, afterTable);
    afterTable += 15;
  }

  if (template.signatures?.principal)    doc.text('Principal Signature: ___________', 14, afterTable);
  if (template.signatures?.classTeacher) doc.text('Class Teacher: ___________', 90, afterTable);
  if (template.signatures?.parent)       doc.text('Parent Signature: ___________', 155, afterTable);

  const pageHeight = doc.internal.pageSize.height;
  if (template.footerText) {
    doc.setFontSize(8);
    doc.setTextColor(100, 100, 100);
    doc.text(template.footerText, 105, pageHeight - 15, { align: 'center' });
  }
  doc.setFontSize(7);
  doc.setTextColor(150, 150, 150);
  doc.text('Powered by NxtGenSol', 105, pageHeight - 8, { align: 'center' });

  return doc.output('arraybuffer');
};

const computeGrade = (obtained, max, template) => {
  const pct = (obtained / max) * 100;
  if (template.gradingType === 'custom' && template.customGrades?.length) {
    const g = template.customGrades.find((g) => pct >= g.min && pct <= g.max);
    return g ? g.label : 'F';
  }
  if (pct >= 90) return 'A+';
  if (pct >= 80) return 'A';
  if (pct >= 70) return 'B+';
  if (pct >= 60) return 'B';
  if (pct >= 50) return 'C';
  if (pct >= 33) return 'D';
  return 'F';
};

const hexToRgb = (hex) => {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return result
    ? [parseInt(result[1], 16), parseInt(result[2], 16), parseInt(result[3], 16)]
    : [0, 255, 178];
};

module.exports = { generateTablePDF, generateReportCard };
