/**
 * Minimal dependency-free PDF writer for invoices (A4, Helvetica, text + lines).
 * Produces a valid PDF 1.4 document with a correct xref table.
 */
export interface PdfText { x: number; y: number; text: string; size?: number; bold?: boolean }
export interface PdfLine { x1: number; y1: number; x2: number; y2: number }

function esc(s: string) {
  // WinAnsi-safe: replace rupee sign and non-latin chars
  return s.replace(/₹/g, 'Rs.').replace(/[^\x20-\x7E]/g, '?').replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

export function buildPdf(texts: PdfText[], lines: PdfLine[] = []): Buffer {
  const H = 842;
  const ops: string[] = [];
  for (const l of lines) ops.push(`0.8 G ${l.x1} ${H - l.y1} m ${l.x2} ${H - l.y2} l S`);
  ops.push('0 g');
  for (const t of texts) ops.push(`BT /${t.bold ? 'F2' : 'F1'} ${t.size ?? 10} Tf ${t.x} ${H - t.y} Td (${esc(t.text)}) Tj ET`);
  const stream = ops.join('\n');
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
    `<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream`,
  ];
  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  objs.forEach((o, i) => { offsets.push(Buffer.byteLength(out, 'latin1')); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = Buffer.byteLength(out, 'latin1');
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}
