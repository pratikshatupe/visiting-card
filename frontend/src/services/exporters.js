import * as XLSX from 'xlsx';
import { saveAs } from 'file-saver';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import JSZip from 'jszip';
import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  HeadingLevel,
  AlignmentType,
  Table,
  TableRow,
  TableCell,
  WidthType,
  BorderStyle,
  PageBreak,
  Footer,
  Header,
  PageNumber,
  ImageRun,
} from 'docx';
import { imageUrl } from '../api';

export const BRAND = {
  name: 'Visiting Card Scanner',
  tagline: 'Smart Business Contact Management',
  support: 'support@company.com',
  website: 'www.company.com',
  primary: '#2563eb',
  primaryDark: '#1e40af',
  ink: '#0f172a',
};

export const EXPORT_COLUMNS = [
  { key: 'fullName', label: 'Name' },
  { key: 'designation', label: 'Designation' },
  { key: 'company', label: 'Company' },
  { key: 'phone', label: 'Phone' },
  { key: 'email', label: 'Email' },
  { key: 'website', label: 'Website' },
  { key: 'address', label: 'Address' },
  { key: 'city', label: 'City' },
  { key: 'state', label: 'State' },
  { key: 'country', label: 'Country' },
  { key: 'notes', label: 'Notes' },
  { key: 'createdAt', label: 'Created Date' },
];

function joinArr(v) {
  return Array.isArray(v) ? v.filter(Boolean).join(', ') : (v || '');
}

function fmtDate(d) {
  if (!d) return '';
  const date = new Date(d);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function fmtDateShort(d) {
  if (!d) return '';
  const date = new Date(d);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: '2-digit' });
}

export function normalizeCard(c) {
  return {
    fullName: c.fullName || '',
    designation: c.designation || '',
    company: c.company || '',
    phone: joinArr(c.phones),
    email: joinArr(c.emails),
    website: c.website || '',
    address: c.address || '',
    city: c.city || '',
    state: c.state || '',
    country: c.country || '',
    notes: c.notes || c.rawText?.slice(0, 200) || '',
    createdAt: fmtDate(c.createdAt),
    _raw: c,
  };
}

export function buildSummary(cards) {
  const total = cards.length;
  const withEmail = cards.filter((c) => (c.emails || []).length > 0).length;
  const withPhone = cards.filter((c) => (c.phones || []).length > 0).length;
  const sent = cards.filter((c) => c.emailStatus === 'sent').length;
  const companies = new Set(cards.map((c) => c.company).filter(Boolean)).size;
  return { total, withEmail, withPhone, sent, companies };
}

function makeFilename(base, ext) {
  const ts = new Date()
    .toISOString()
    .replace(/[:.]/g, '-')
    .replace('T', '_')
    .slice(0, 19);
  return `${base}_${ts}.${ext}`;
}

function blobSize(blob) {
  const bytes = blob.size;
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function downloadBlob(blob, filename, onProgress) {
  onProgress?.(90, 'Saving file…');
  saveAs(blob, filename);
  onProgress?.(100, 'Download started');
  return { filename, size: blobSize(blob), bytes: blob.size };
}

/* =========================================================================
 *  CSV
 * ========================================================================= */
function csvEscape(v) {
  const s = String(v ?? '');
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export async function exportCSV(cards, opts = {}, onProgress = () => {}) {
  onProgress(10, 'Preparing rows…');
  const rows = cards.map(normalizeCard);
  const headers = EXPORT_COLUMNS.map((c) => c.label);
  onProgress(40, 'Building CSV…');
  const lines = [headers.map(csvEscape).join(',')];
  for (const r of rows) {
    lines.push(EXPORT_COLUMNS.map((c) => csvEscape(r[c.key])).join(','));
  }
  const blob = new Blob(['﻿' + lines.join('\r\n')], {
    type: 'text/csv;charset=utf-8',
  });
  onProgress(80, 'Finalizing…');
  return downloadBlob(blob, opts.filename || makeFilename('visiting-cards', 'csv'), onProgress);
}

/* =========================================================================
 *  Excel (.xlsx) — formatted, with metadata sheet
 * ========================================================================= */
export async function exportExcel(cards, opts = {}, onProgress = () => {}) {
  onProgress(10, 'Preparing rows…');
  const rows = cards.map(normalizeCard);

  const aoa = [
    EXPORT_COLUMNS.map((c) => c.label),
    ...rows.map((r) => EXPORT_COLUMNS.map((c) => r[c.key])),
  ];

  onProgress(35, 'Building workbook…');
  const ws = XLSX.utils.aoa_to_sheet(aoa);

  // Auto column widths
  const widths = EXPORT_COLUMNS.map((c, idx) => {
    const max = Math.max(
      c.label.length,
      ...rows.map((r) => String(r[c.key] ?? '').length),
    );
    return { wch: Math.min(Math.max(max + 2, 12), 50) };
  });
  ws['!cols'] = widths;
  ws['!freeze'] = { xSplit: 0, ySplit: 1 };
  ws['!autofilter'] = {
    ref: XLSX.utils.encode_range({
      s: { r: 0, c: 0 },
      e: { r: rows.length, c: EXPORT_COLUMNS.length - 1 },
    }),
  };

  // Bold header styling (XLSX styling support in community build is limited;
  // we still set !cols freeze/filter which most viewers honor)
  const headerRange = XLSX.utils.decode_range(ws['!ref']);
  for (let c = headerRange.s.c; c <= headerRange.e.c; c++) {
    const addr = XLSX.utils.encode_cell({ r: 0, c });
    if (ws[addr]) {
      ws[addr].s = {
        font: { bold: true, color: { rgb: 'FFFFFF' } },
        fill: { fgColor: { rgb: '2563EB' } },
        alignment: { horizontal: 'left', vertical: 'center' },
      };
    }
  }

  onProgress(60, 'Adding metadata sheet…');
  const summary = buildSummary(cards);
  const meta = XLSX.utils.aoa_to_sheet([
    [BRAND.name],
    [BRAND.tagline],
    [],
    ['Generated', fmtDate(new Date())],
    ['Total cards', summary.total],
    ['Cards with email', summary.withEmail],
    ['Cards with phone', summary.withPhone],
    ['Emails sent', summary.sent],
    ['Unique companies', summary.companies],
    [],
    ['Support', BRAND.support],
    ['Website', BRAND.website],
  ]);
  meta['!cols'] = [{ wch: 22 }, { wch: 36 }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Contacts');
  XLSX.utils.book_append_sheet(wb, meta, 'Export Info');

  onProgress(85, 'Writing file…');
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array', cellStyles: true });
  const blob = new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  return downloadBlob(blob, opts.filename || makeFilename('visiting-cards', 'xlsx'), onProgress);
}

/* =========================================================================
 *  PDF — professional report with header, summary, table, page numbers
 * ========================================================================= */
function hexToRgb(hex) {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [0, 0, 0];
}

export async function exportPDF(cards, opts = {}, onProgress = () => {}) {
  onProgress(10, 'Generating PDF…');
  const doc = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'landscape' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const summary = buildSummary(cards);

  const primary = hexToRgb(BRAND.primary);
  const ink = hexToRgb(BRAND.ink);

  // Header bar
  doc.setFillColor(...primary);
  doc.rect(0, 0, pageWidth, 64, 'F');

  // Logo block
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(32, 18, 32, 32, 6, 6, 'F');
  doc.setTextColor(...primary);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('VC', 48, 39, { align: 'center' });

  // Brand name
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.text(BRAND.name, 76, 32);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.text(BRAND.tagline, 76, 48);

  // Right-hand date
  doc.setFontSize(10);
  doc.text(
    `Generated  ${fmtDate(new Date())}`,
    pageWidth - 32,
    32,
    { align: 'right' },
  );
  doc.text(`Total cards  ${summary.total}`, pageWidth - 32, 48, { align: 'right' });

  // Report title
  doc.setTextColor(...ink);
  doc.setFontSize(20);
  doc.setFont('helvetica', 'bold');
  doc.text('Business Contacts Report', 32, 100);

  // Summary tiles
  onProgress(30, 'Drawing summary…');
  const tiles = [
    { label: 'Total Cards', value: summary.total },
    { label: 'With Email', value: summary.withEmail },
    { label: 'With Phone', value: summary.withPhone },
    { label: 'Companies', value: summary.companies },
  ];
  const tileW = (pageWidth - 64 - 36) / 4;
  tiles.forEach((t, i) => {
    const x = 32 + i * (tileW + 12);
    doc.setFillColor(241, 245, 249);
    doc.roundedRect(x, 116, tileW, 56, 8, 8, 'F');
    doc.setTextColor(100, 116, 139);
    doc.setFontSize(9);
    doc.setFont('helvetica', 'bold');
    doc.text(t.label.toUpperCase(), x + 12, 134);
    doc.setTextColor(...ink);
    doc.setFontSize(20);
    doc.setFont('helvetica', 'bold');
    doc.text(String(t.value), x + 12, 160);
  });

  // Table
  onProgress(60, 'Building table…');
  const cols = EXPORT_COLUMNS.filter((c) =>
    ['fullName', 'designation', 'company', 'phone', 'email', 'website', 'city', 'createdAt'].includes(c.key),
  );
  const rows = cards.map(normalizeCard).map((r) => cols.map((c) => r[c.key]));

  autoTable(doc, {
    startY: 192,
    head: [cols.map((c) => c.label)],
    body: rows,
    margin: { left: 32, right: 32 },
    styles: { fontSize: 9, cellPadding: 6, overflow: 'linebreak', valign: 'middle' },
    headStyles: {
      fillColor: primary,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 10,
    },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    didDrawPage: (data) => {
      // Footer
      const total = doc.internal.pages.length - 1;
      const current = doc.getCurrentPageInfo().pageNumber;
      doc.setFontSize(9);
      doc.setTextColor(100, 116, 139);
      doc.text(
        `${BRAND.name} · ${BRAND.tagline}`,
        32,
        pageHeight - 18,
      );
      doc.text(
        `Page ${current} of ${total}`,
        pageWidth - 32,
        pageHeight - 18,
        { align: 'right' },
      );
    },
  });

  onProgress(90, 'Saving file…');
  const blob = doc.output('blob');
  return downloadBlob(blob, opts.filename || makeFilename('visiting-cards', 'pdf'), onProgress);
}

/* =========================================================================
 *  Bulk Business Cards PDF Report — one card per page with image
 * ========================================================================= */
async function fetchImageDataUrl(filename) {
  try {
    const res = await fetch(imageUrl(filename));
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export async function exportBulkCardReport(cards, opts = {}, onProgress = () => {}) {
  onProgress(5, 'Starting report…');
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const primary = hexToRgb(BRAND.primary);
  const ink = hexToRgb(BRAND.ink);

  // Cover
  doc.setFillColor(...primary);
  doc.rect(0, 0, pageW, pageH, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(36);
  doc.text(BRAND.name, pageW / 2, pageH / 2 - 40, { align: 'center' });
  doc.setFontSize(14);
  doc.setFont('helvetica', 'normal');
  doc.text(BRAND.tagline, pageW / 2, pageH / 2 - 12, { align: 'center' });
  doc.setFontSize(22);
  doc.setFont('helvetica', 'bold');
  doc.text('Bulk Business Cards Report', pageW / 2, pageH / 2 + 36, { align: 'center' });
  doc.setFontSize(12);
  doc.setFont('helvetica', 'normal');
  doc.text(
    `${cards.length} contact${cards.length === 1 ? '' : 's'} · ${fmtDateShort(new Date())}`,
    pageW / 2,
    pageH / 2 + 60,
    { align: 'center' },
  );

  for (let i = 0; i < cards.length; i++) {
    const c = cards[i];
    const r = normalizeCard(c);
    onProgress(
      Math.round(10 + (i / cards.length) * 80),
      `Rendering card ${i + 1} of ${cards.length}…`,
    );

    doc.addPage();
    // Header bar
    doc.setFillColor(...primary);
    doc.rect(0, 0, pageW, 50, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text(BRAND.name, 32, 30);
    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    doc.text(`Card ${i + 1} of ${cards.length}`, pageW - 32, 30, { align: 'right' });

    // Card image
    const img = await fetchImageDataUrl(c.filename);
    let y = 80;
    if (img) {
      try {
        const imgW = 220;
        const imgH = 140;
        doc.setDrawColor(226, 232, 240);
        doc.roundedRect(32, y, imgW, imgH, 6, 6, 'S');
        doc.addImage(img, 'JPEG', 33, y + 1, imgW - 2, imgH - 2, undefined, 'FAST');
      } catch {
        /* swallow image errors and continue */
      }
    }

    // Details
    const dx = 280;
    doc.setTextColor(...ink);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(20);
    doc.text(r.fullName || 'Unnamed contact', dx, y + 18);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(11);
    doc.setTextColor(100, 116, 139);
    const sub = [r.designation, r.company].filter(Boolean).join(' · ');
    if (sub) doc.text(sub, dx, y + 36);

    const fields = [
      ['Phone', r.phone],
      ['Email', r.email],
      ['Website', r.website],
      ['City', r.city],
      ['Address', r.address],
      ['Created', r.createdAt],
    ];
    let fy = y + 64;
    fields.forEach(([k, v]) => {
      if (!v) return;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(100, 116, 139);
      doc.text(k.toUpperCase(), dx, fy);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(11);
      doc.setTextColor(...ink);
      const wrapped = doc.splitTextToSize(String(v), pageW - dx - 32);
      doc.text(wrapped, dx, fy + 14);
      fy += 14 + wrapped.length * 13 + 6;
    });

    // Footer
    doc.setTextColor(148, 163, 184);
    doc.setFontSize(9);
    doc.text(`${BRAND.tagline}`, 32, pageH - 18);
    doc.text(`${i + 2} / ${cards.length + 1}`, pageW - 32, pageH - 18, { align: 'right' });
  }

  onProgress(95, 'Saving file…');
  const blob = doc.output('blob');
  return downloadBlob(blob, opts.filename || makeFilename('business-cards-report', 'pdf'), onProgress);
}

/* =========================================================================
 *  Word (.docx)
 * ========================================================================= */
function docxCell(text, opts = {}) {
  return new TableCell({
    width: opts.width ? { size: opts.width, type: WidthType.PERCENTAGE } : undefined,
    shading: opts.shading ? { fill: opts.shading } : undefined,
    children: [
      new Paragraph({
        children: [
          new TextRun({
            text: String(text ?? ''),
            bold: !!opts.bold,
            color: opts.color || (opts.bold ? 'FFFFFF' : '0F172A'),
            size: opts.size || 20,
          }),
        ],
        alignment: opts.align || AlignmentType.LEFT,
      }),
    ],
  });
}

export async function exportWord(cards, opts = {}, onProgress = () => {}) {
  onProgress(10, 'Building document…');
  const rows = cards.map(normalizeCard);
  const summary = buildSummary(cards);

  const cover = [
    new Paragraph({ children: [new TextRun({ text: '' })], spacing: { before: 2400 } }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [
        new TextRun({ text: BRAND.name, bold: true, size: 56, color: '2563EB' }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 200 },
      children: [new TextRun({ text: BRAND.tagline, size: 24, color: '64748B' })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 1200 },
      children: [
        new TextRun({ text: 'Business Contacts Report', bold: true, size: 40, color: '0F172A' }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 240 },
      children: [
        new TextRun({
          text: `${summary.total} contact${summary.total === 1 ? '' : 's'} · ${fmtDateShort(new Date())}`,
          size: 24,
          color: '475569',
        }),
      ],
    }),
    new Paragraph({ children: [new PageBreak()] }),
  ];

  // Summary section
  onProgress(35, 'Adding summary…');
  const summarySection = [
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      children: [new TextRun({ text: 'Summary', bold: true, color: '0F172A' })],
    }),
    new Paragraph({
      spacing: { before: 200, after: 200 },
      children: [
        new TextRun({ text: `Total cards: `, bold: true }),
        new TextRun({ text: `${summary.total}\n` }),
        new TextRun({ text: `Cards with email: `, bold: true }),
        new TextRun({ text: `${summary.withEmail}\n` }),
        new TextRun({ text: `Cards with phone: `, bold: true }),
        new TextRun({ text: `${summary.withPhone}\n` }),
        new TextRun({ text: `Unique companies: `, bold: true }),
        new TextRun({ text: `${summary.companies}` }),
      ],
    }),
  ];

  // Contacts table
  onProgress(60, 'Rendering contact table…');
  const cols = EXPORT_COLUMNS.filter((c) =>
    ['fullName', 'designation', 'company', 'phone', 'email', 'website', 'city', 'createdAt'].includes(c.key),
  );
  const headerRow = new TableRow({
    tableHeader: true,
    children: cols.map((c) =>
      docxCell(c.label, { bold: true, shading: '2563EB', color: 'FFFFFF', size: 20 }),
    ),
  });
  const bodyRows = rows.map(
    (r, i) =>
      new TableRow({
        children: cols.map((c) =>
          docxCell(r[c.key], { shading: i % 2 === 0 ? 'F8FAFC' : 'FFFFFF', size: 18 }),
        ),
      }),
  );
  const table = new Table({
    rows: [headerRow, ...bodyRows],
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: { style: BorderStyle.SINGLE, size: 4, color: 'E2E8F0' },
      bottom: { style: BorderStyle.SINGLE, size: 4, color: 'E2E8F0' },
      left: { style: BorderStyle.SINGLE, size: 4, color: 'E2E8F0' },
      right: { style: BorderStyle.SINGLE, size: 4, color: 'E2E8F0' },
      insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: 'EEF2F7' },
      insideVertical: { style: BorderStyle.SINGLE, size: 4, color: 'EEF2F7' },
    },
  });

  const headerFooter = {
    headers: {
      default: new Header({
        children: [
          new Paragraph({
            alignment: AlignmentType.RIGHT,
            children: [
              new TextRun({ text: BRAND.name, bold: true, size: 18, color: '64748B' }),
            ],
          }),
        ],
      }),
    },
    footers: {
      default: new Footer({
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [
              new TextRun({ text: BRAND.tagline + '  ·  Page ', size: 18, color: '94A3B8' }),
              new TextRun({ children: [PageNumber.CURRENT], size: 18, color: '94A3B8' }),
              new TextRun({ text: ' of ', size: 18, color: '94A3B8' }),
              new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 18, color: '94A3B8' }),
            ],
          }),
        ],
      }),
    },
  };

  const doc = new Document({
    creator: BRAND.name,
    title: 'Business Contacts Report',
    description: BRAND.tagline,
    sections: [
      { ...headerFooter, children: [...cover, ...summarySection, table] },
    ],
  });

  onProgress(85, 'Packing document…');
  const blob = await Packer.toBlob(doc);
  return downloadBlob(blob, opts.filename || makeFilename('visiting-cards', 'docx'), onProgress);
}

/* =========================================================================
 *  JSON
 * ========================================================================= */
export async function exportJSON(cards, opts = {}, onProgress = () => {}) {
  onProgress(20, 'Serializing…');
  const data = {
    meta: {
      brand: BRAND.name,
      tagline: BRAND.tagline,
      generatedAt: new Date().toISOString(),
      total: cards.length,
    },
    contacts: cards.map(normalizeCard).map(({ _raw, ...r }) => r),
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: 'application/json',
  });
  return downloadBlob(blob, opts.filename || makeFilename('visiting-cards', 'json'), onProgress);
}

/* =========================================================================
 *  XML
 * ========================================================================= */
function xmlEscape(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export async function exportXML(cards, opts = {}, onProgress = () => {}) {
  onProgress(20, 'Building XML…');
  const lines = ['<?xml version="1.0" encoding="UTF-8"?>', '<contacts>'];
  lines.push(`  <meta>`);
  lines.push(`    <brand>${xmlEscape(BRAND.name)}</brand>`);
  lines.push(`    <generatedAt>${new Date().toISOString()}</generatedAt>`);
  lines.push(`    <total>${cards.length}</total>`);
  lines.push(`  </meta>`);
  for (const c of cards.map(normalizeCard)) {
    lines.push('  <contact>');
    for (const col of EXPORT_COLUMNS) {
      lines.push(`    <${col.key}>${xmlEscape(c[col.key])}</${col.key}>`);
    }
    lines.push('  </contact>');
  }
  lines.push('</contacts>');
  const blob = new Blob([lines.join('\n')], { type: 'application/xml' });
  return downloadBlob(blob, opts.filename || makeFilename('visiting-cards', 'xml'), onProgress);
}

/* =========================================================================
 *  TXT
 * ========================================================================= */
export async function exportTXT(cards, opts = {}, onProgress = () => {}) {
  onProgress(20, 'Building text file…');
  const rows = cards.map(normalizeCard);
  const lines = [
    BRAND.name,
    BRAND.tagline,
    '='.repeat(60),
    `Generated: ${fmtDate(new Date())}`,
    `Total cards: ${cards.length}`,
    '='.repeat(60),
    '',
  ];
  for (const r of rows) {
    lines.push(`Name        : ${r.fullName}`);
    lines.push(`Designation : ${r.designation}`);
    lines.push(`Company     : ${r.company}`);
    lines.push(`Phone       : ${r.phone}`);
    lines.push(`Email       : ${r.email}`);
    lines.push(`Website     : ${r.website}`);
    lines.push(`Address     : ${r.address}`);
    lines.push(`City        : ${r.city}`);
    lines.push(`Created     : ${r.createdAt}`);
    lines.push('-'.repeat(60));
  }
  const blob = new Blob([lines.join('\r\n')], { type: 'text/plain;charset=utf-8' });
  return downloadBlob(blob, opts.filename || makeFilename('visiting-cards', 'txt'), onProgress);
}

/* =========================================================================
 *  VCF (vCard)
 * ========================================================================= */
function vcardEscape(s) {
  return String(s ?? '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
}

export function buildVCard(c) {
  const r = normalizeCard(c);
  const lines = ['BEGIN:VCARD', 'VERSION:3.0'];
  if (r.fullName) {
    lines.push(`FN:${vcardEscape(r.fullName)}`);
    const parts = r.fullName.split(/\s+/);
    const last = parts.length > 1 ? parts.pop() : '';
    lines.push(`N:${vcardEscape(last)};${vcardEscape(parts.join(' '))};;;`);
  }
  if (r.company) lines.push(`ORG:${vcardEscape(r.company)}`);
  if (r.designation) lines.push(`TITLE:${vcardEscape(r.designation)}`);
  (c.phones || []).forEach((p) => lines.push(`TEL;TYPE=CELL:${vcardEscape(p)}`));
  (c.emails || []).forEach((e) => lines.push(`EMAIL;TYPE=INTERNET:${vcardEscape(e)}`));
  if (r.website) lines.push(`URL:${vcardEscape(r.website)}`);
  if (r.address || r.city) {
    lines.push(`ADR;TYPE=WORK:;;${vcardEscape(r.address)};${vcardEscape(r.city)};${vcardEscape(r.state)};;${vcardEscape(r.country)}`);
  }
  lines.push('END:VCARD');
  return lines.join('\r\n');
}

export async function exportVCF(cards, opts = {}, onProgress = () => {}) {
  onProgress(20, 'Building vCards…');
  const body = cards.map(buildVCard).join('\r\n');
  const blob = new Blob([body], { type: 'text/vcard;charset=utf-8' });
  return downloadBlob(blob, opts.filename || makeFilename('visiting-cards', 'vcf'), onProgress);
}

/* =========================================================================
 *  Outlook contacts CSV
 *  Uses Outlook-recognized headers so users can import directly.
 * ========================================================================= */
export async function exportOutlook(cards, opts = {}, onProgress = () => {}) {
  onProgress(15, 'Mapping Outlook fields…');
  const headers = [
    'First Name',
    'Last Name',
    'Company',
    'Job Title',
    'Business Phone',
    'Mobile Phone',
    'E-mail Address',
    'Web Page',
    'Business Street',
    'Business City',
    'Business State',
    'Business Country/Region',
    'Notes',
  ];
  const rows = cards.map(normalizeCard).map((r) => {
    const nameParts = (r.fullName || '').trim().split(/\s+/);
    const first = nameParts.slice(0, -1).join(' ') || nameParts[0] || '';
    const last = nameParts.length > 1 ? nameParts[nameParts.length - 1] : '';
    return [
      first,
      last,
      r.company,
      r.designation,
      r.phone,
      r.phone,
      r.email,
      r.website,
      r.address,
      r.city,
      r.state,
      r.country,
      r.notes,
    ];
  });
  const lines = [headers.map(csvEscape).join(',')];
  for (const r of rows) lines.push(r.map(csvEscape).join(','));
  const blob = new Blob(['﻿' + lines.join('\r\n')], {
    type: 'text/csv;charset=utf-8',
  });
  return downloadBlob(
    blob,
    opts.filename || makeFilename('outlook-contacts', 'csv'),
    onProgress,
  );
}

/* =========================================================================
 *  Google Sheets — emit CSV and open Google Sheets importer
 * ========================================================================= */
export async function exportGoogleSheets(cards, opts = {}, onProgress = () => {}) {
  onProgress(20, 'Generating CSV for Google Sheets…');
  const result = await exportCSV(cards, {
    filename: opts.filename || makeFilename('visiting-cards-for-google-sheets', 'csv'),
  }, onProgress);
  onProgress(95, 'Opening Google Sheets…');
  // Open a new blank Sheet; user can File → Import the just-downloaded CSV.
  try {
    window.open('https://docs.google.com/spreadsheets/create', '_blank', 'noopener');
  } catch {
    /* popup blocked is fine */
  }
  return { ...result, note: 'In the new Google Sheet, choose File → Import → Upload the downloaded CSV.' };
}

/* =========================================================================
 *  ZIP archive — everything in one bundle
 * ========================================================================= */
export async function exportZIP(cards, opts = {}, onProgress = () => {}) {
  onProgress(5, 'Preparing archive…');
  const zip = new JSZip();
  const rows = cards.map(normalizeCard);

  // CSV
  onProgress(15, 'Adding CSV…');
  const headers = EXPORT_COLUMNS.map((c) => c.label);
  const csv =
    '﻿' +
    [
      headers.map(csvEscape).join(','),
      ...rows.map((r) => EXPORT_COLUMNS.map((c) => csvEscape(r[c.key])).join(',')),
    ].join('\r\n');
  zip.file('contacts.csv', csv);

  // JSON
  onProgress(30, 'Adding JSON…');
  zip.file(
    'contacts.json',
    JSON.stringify(
      {
        meta: {
          brand: BRAND.name,
          generatedAt: new Date().toISOString(),
          total: cards.length,
        },
        contacts: rows.map(({ _raw, ...r }) => r),
      },
      null,
      2,
    ),
  );

  // VCF
  onProgress(45, 'Adding vCards…');
  zip.file('contacts.vcf', cards.map(buildVCard).join('\r\n'));

  // README
  zip.file(
    'README.txt',
    [
      `${BRAND.name} — Export Bundle`,
      BRAND.tagline,
      '',
      `Generated: ${fmtDate(new Date())}`,
      `Total contacts: ${cards.length}`,
      '',
      'Files:',
      '  - contacts.csv   (spreadsheet-friendly)',
      '  - contacts.json  (structured data)',
      '  - contacts.vcf   (import to phone contacts)',
      '  - images/*       (original visiting card images)',
      '',
      `Support: ${BRAND.support}`,
      `Website: ${BRAND.website}`,
    ].join('\r\n'),
  );

  // Images
  onProgress(60, 'Adding visiting card images…');
  const imagesFolder = zip.folder('images');
  let added = 0;
  for (const c of cards) {
    if (!c.filename) continue;
    try {
      const res = await fetch(imageUrl(c.filename));
      if (res.ok) {
        const buf = await res.arrayBuffer();
        imagesFolder.file(c.filename, buf);
        added += 1;
      }
    } catch {
      /* skip unreachable images */
    }
    onProgress(
      Math.round(60 + ((added + 1) / Math.max(cards.length, 1)) * 25),
      `Image ${added}/${cards.length}…`,
    );
  }

  onProgress(90, 'Compressing…');
  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  return downloadBlob(blob, opts.filename || makeFilename('visiting-cards-bundle', 'zip'), onProgress);
}

/* =========================================================================
 *  Public registry — used by the ExportCenter UI
 * ========================================================================= */
export const EXPORT_FORMATS = [
  { id: 'xlsx', label: 'Excel', ext: '.xlsx', icon: 'sheet', desc: 'Formatted spreadsheet with filters', run: exportExcel },
  { id: 'csv', label: 'CSV', ext: '.csv', icon: 'csv', desc: 'Comma-separated values', run: exportCSV },
  { id: 'pdf', label: 'PDF Report', ext: '.pdf', icon: 'pdf', desc: 'Professional landscape report', run: exportPDF },
  { id: 'docx', label: 'Word', ext: '.docx', icon: 'doc', desc: 'DOCX with cover page', run: exportWord },
  { id: 'json', label: 'JSON', ext: '.json', icon: 'code', desc: 'Structured data', run: exportJSON },
  { id: 'xml', label: 'XML', ext: '.xml', icon: 'code', desc: 'XML feed', run: exportXML },
  { id: 'txt', label: 'Text', ext: '.txt', icon: 'txt', desc: 'Plain text dump', run: exportTXT },
  { id: 'gsheet', label: 'Google Sheets', ext: '.csv', icon: 'sheet', desc: 'CSV + open Google Sheets', run: exportGoogleSheets },
  { id: 'zip', label: 'ZIP Archive', ext: '.zip', icon: 'zip', desc: 'CSV + JSON + VCF + images', run: exportZIP },
  { id: 'vcf', label: 'Contact List', ext: '.vcf', icon: 'contact', desc: 'vCard for phone / Apple Contacts', run: exportVCF },
  { id: 'outlook', label: 'Outlook Contacts', ext: '.csv', icon: 'contact', desc: 'Outlook-compatible CSV', run: exportOutlook },
  { id: 'bulkPdf', label: 'Bulk Cards PDF', ext: '.pdf', icon: 'pdf', desc: 'One page per card with image', run: exportBulkCardReport },
];
