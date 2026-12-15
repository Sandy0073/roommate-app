// Export helpers. Heavy libraries are loaded on demand so they never slow the main app.
export type Table = { name: string; head: string[]; rows: (string | number)[][] };

// Prevent spreadsheet formula injection from user-entered text such as "=HYPERLINK(...)".
const safe = (v: string | number): string | number => (typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? `'${v}` : v);

export function toCsv(t: Table): string {
  const esc = (v: string | number) => { const s = String(safe(v)); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return '﻿' + [t.head, ...t.rows].map((r) => r.map(esc).join(',')).join('\r\n');
}
function download(blob: Blob, filename: string) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
export const downloadCsv = (t: Table, file: string) => download(new Blob([toCsv(t)], { type: 'text/csv;charset=utf-8' }), `${file}.csv`);

export async function downloadExcel(tables: Table[], file: string) {
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook(); wb.creator = 'RoomMate';
  for (const t of tables) {
    const ws = wb.addWorksheet(t.name.slice(0, 30));
    ws.addRow(t.head).font = { bold: true };
    t.rows.forEach((r) => ws.addRow(r.map((v) => safe(v))));
    ws.columns.forEach((c, i) => { c.width = Math.min(40, Math.max(12, ...[t.head[i], ...t.rows.map((r) => String(r[i] ?? ''))].map((s) => String(s).length + 2))); });
  }
  const buf = await wb.xlsx.writeBuffer();
  download(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${file}.xlsx`);
}

export async function downloadPdf(title: string, tables: Table[], file: string) {
  const { jsPDF } = await import('jspdf'); const autoTable = (await import('jspdf-autotable')).default;
  const doc = new jsPDF({ unit: 'pt', format: 'a4' }); let y = 48;
  doc.setFontSize(18); doc.text(title, 40, y); y += 18; doc.setFontSize(9); doc.setTextColor(120); doc.text(`Generated ${new Date().toLocaleString('en-IN')}`, 40, y); y += 12;
  for (const t of tables) {
    if (!t.rows.length) continue;
    doc.setTextColor(30); doc.setFontSize(12); doc.text(t.name, 40, y + 18);
    autoTable(doc, { startY: y + 26, head: [t.head], body: t.rows.map((r) => r.map(String)), styles: { fontSize: 8, cellPadding: 3 }, headStyles: { fillColor: [79, 70, 229] }, margin: { left: 40, right: 40 } });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
    if (y > 760) { doc.addPage(); y = 40; }
  }
  doc.save(`${file}.pdf`);
}
