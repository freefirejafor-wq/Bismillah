import { jsPDF } from 'jspdf';
import { CONSTRUCTION_MATERIALS, formatMaterialSummary } from '../constants/materials.ts';
import type { Customer, HalkhataSession, ShopProfile, Transaction } from '../types.ts';
import {
  formatAmount,
  formatNumberText,
  formatSerial,
  getRemainingBalance,
  getTodayDateLabel,
} from './bengali.ts';

export interface GeneratedPdfResult {
  blob: Blob;
  url: string;
  fileName: string;
}

const BN_FONT = '"Noto Sans Bengali", "Hind Siliguri", system-ui, sans-serif';
const BN_DISPLAY_FONT = '"Tiro Bangla", "Noto Sans Bengali", "Hind Siliguri", serif';

async function ensurePdfFontsLoaded(): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts) return;
  try {
    await Promise.all([
      document.fonts.load('500 25px "Noto Sans Bengali"'),
      document.fonts.load('600 25px "Noto Sans Bengali"'),
      document.fonts.load('700 25px "Noto Sans Bengali"'),
      document.fonts.load('700 52px "Tiro Bangla"'),
      document.fonts.ready,
    ]);
  } catch {
    await document.fonts.ready;
  }
}

function fitText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (!text) return '';
  if (ctx.measureText(text).width <= maxWidth) return text;
  let trimmed = text;
  while (trimmed.length > 1 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed}…`;
}

function splitIntoLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

function drawCellText(
  ctx: CanvasRenderingContext2D,
  text: string,
  textX: number,
  centerY: number,
  maxWidth: number,
  weight: string,
  baseSize: number,
  allowWrap: boolean
): void {
  if (!text) return;

  ctx.font = `${weight} ${baseSize}px ${BN_FONT}`;
  if (ctx.measureText(text).width <= maxWidth) {
    ctx.fillText(text, textX, centerY + 1);
    return;
  }

  if (allowWrap) {
    const candidateSizes = [22, 20, 18, 16];
    for (const fontSize of candidateSizes) {
      ctx.font = `${weight} ${fontSize}px ${BN_FONT}`;
      const lines = splitIntoLines(ctx, text, maxWidth);
      if (lines.length <= 2 && lines.every((l) => ctx.measureText(l).width <= maxWidth)) {
        const step = fontSize + 5;
        if (lines.length === 1) {
          ctx.fillText(lines[0], textX, centerY + 1);
        } else {
          ctx.fillText(lines[0], textX, centerY - step / 2 + 1);
          ctx.fillText(lines[1], textX, centerY + step / 2 + 1);
        }
        return;
      }
    }

    // Fallback for 3+ lines or unspaced long strings: wrap at 17px up to 2 lines
    ctx.font = `${weight} 17px ${BN_FONT}`;
    const lines = splitIntoLines(ctx, text, maxWidth);
    if (lines.length >= 2) {
      const step = 22;
      const line1 = fitText(ctx, lines[0], maxWidth);
      const line2 = fitText(ctx, lines.slice(1).join(' '), maxWidth);
      ctx.fillText(line1, textX, centerY - step / 2 + 1);
      ctx.fillText(line2, textX, centerY + step / 2 + 1);
      return;
    }
  } else {
    for (const fontSize of [23, 21, 19]) {
      ctx.font = `${weight} ${fontSize}px ${BN_FONT}`;
      if (ctx.measureText(text).width <= maxWidth) {
        ctx.fillText(text, textX, centerY + 1);
        return;
      }
    }
  }

  ctx.fillText(fitText(ctx, text, maxWidth), textX, centerY + 1);
}

export function triggerPdfDownload(blob: Blob, fileName: string): string {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  setTimeout(() => {
    document.body.removeChild(link);
  }, 1500);
  return url;
}

export async function generateHalkhataLedgerPdf(options: {
  customers: Customer[];
  shop: ShopProfile;
  halkhata: HalkhataSession;
  printMode: 'filled' | 'blank_deposit';
  showRemainingCol: boolean;
  onlyPageIndex?: number;
}): Promise<GeneratedPdfResult> {
  await ensurePdfFontsLoaded();

  const { customers, shop, halkhata, printMode, showRemainingCol, onlyPageIndex } = options;
  const fmt = shop.numeralFormat;
  const includeRemaining = showRemainingCol;

  // A4 at 200 DPI: 1654 x 2339
  const PAGE_W = 1654;
  const PAGE_H = 2339;
  const MARGIN_X = 52;
  const MARGIN_TOP = 54;
  const CONTENT_W = PAGE_W - MARGIN_X * 2; // 1550
  const ROWS_PER_PAGE = 18;

  const chunks: Customer[][] = [];
  for (let i = 0; i < customers.length; i += ROWS_PER_PAGE) {
    chunks.push(customers.slice(i, i + ROWS_PER_PAGE));
  }
  if (chunks.length === 0) chunks.push([]);

  const grandTotals = customers.reduce(
    (acc, c) => {
      acc.totalDue += c.totalDue;
      acc.cashPaid += c.cashPaid;
      acc.bankPaid += c.bankPaid;
      acc.remaining += getRemainingBalance(c);
      return acc;
    },
    { totalDue: 0, cashPaid: 0, bankPaid: 0, remaining: 0 }
  );

  interface ColDef {
    label: string;
    width: number;
    align: 'left' | 'center' | 'right';
    headerBg: string;
    cellBg?: string;
    allowWrap?: boolean;
  }

  const cols: ColDef[] = includeRemaining
    ? [
        { label: 'নং', width: 50, align: 'center', headerBg: '#064e3b' },
        { label: 'পৃষ্ঠা', width: 64, align: 'center', headerBg: '#064e3b' },
        { label: 'নাম', width: 366, align: 'left', headerBg: '#064e3b', allowWrap: true },
        { label: 'ঠিকানা', width: 164, align: 'left', headerBg: '#064e3b', allowWrap: true },
        { label: 'মোবাইল', width: 178, align: 'left', headerBg: '#064e3b' },
        { label: 'টাকা', width: 150, align: 'right', headerBg: '#312e81', cellBg: '#eef2ff' },
        { label: 'জমা নগদ', width: 180, align: 'right', headerBg: '#047857', cellBg: '#ecfdf5' },
        { label: 'জমা ব্যাংক', width: 178, align: 'right', headerBg: '#075985', cellBg: '#f0f9ff' },
        { label: 'বাকি', width: 220, align: 'right', headerBg: '#9f1239', cellBg: '#fff1f2' },
      ]
    : [
        { label: 'নং', width: 50, align: 'center', headerBg: '#064e3b' },
        { label: 'পৃষ্ঠা', width: 64, align: 'center', headerBg: '#064e3b' },
        { label: 'নাম', width: 416, align: 'left', headerBg: '#064e3b', allowWrap: true },
        { label: 'ঠিকানা', width: 186, align: 'left', headerBg: '#064e3b', allowWrap: true },
        { label: 'মোবাইল', width: 184, align: 'left', headerBg: '#064e3b' },
        { label: 'টাকা', width: 160, align: 'right', headerBg: '#312e81', cellBg: '#eef2ff' },
        { label: 'জমা নগদ', width: 245, align: 'right', headerBg: '#047857', cellBg: '#ecfdf5' },
        { label: 'জমা ব্যাংক', width: 245, align: 'right', headerBg: '#075985', cellBg: '#f0f9ff' },
      ];

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pdfW = pdf.internal.pageSize.getWidth();
  const pdfH = pdf.internal.pageSize.getHeight();

  const canvas = document.createElement('canvas');
  canvas.width = PAGE_W;
  canvas.height = PAGE_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('ক্যানভাস চালু করা যায়নি।');
  }

  const targetIndices =
    typeof onlyPageIndex === 'number' && onlyPageIndex >= 0 && onlyPageIndex < chunks.length
      ? [onlyPageIndex]
      : chunks.map((_, idx) => idx);

  for (let renderIdx = 0; renderIdx < targetIndices.length; renderIdx++) {
    const pageIdx = targetIndices[renderIdx];
    const pageRows = chunks[pageIdx];
    const isLastPage = pageIdx === chunks.length - 1;

    // White page background
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);

    // Official Shop Letterhead Banner
    const propPhoneLine = [
      shop.shopProprietor?.trim(),
      shop.shopPhone ? `মোবাইল: ${formatNumberText(shop.shopPhone, fmt)}` : '',
    ]
      .filter(Boolean)
      .join('   ·   ');
    const hasTagline = Boolean(shop.shopTagline?.trim());
    const hasPropPhone = Boolean(propPhoneLine);
    const BANNER_H = 166 + (hasTagline ? 30 : 0) + (hasPropPhone ? 32 : 0);
    ctx.fillStyle = '#ecfdf5';
    ctx.fillRect(MARGIN_X, MARGIN_TOP, CONTENT_W, BANNER_H);
    ctx.strokeStyle = '#065f46';
    ctx.lineWidth = 3;
    ctx.strokeRect(MARGIN_X, MARGIN_TOP, CONTENT_W, BANNER_H);

    // Top accent strip inside masthead
    ctx.fillStyle = '#065f46';
    ctx.fillRect(MARGIN_X, MARGIN_TOP, CONTENT_W, 10);

    let y = MARGIN_TOP + 24;
    ctx.fillStyle = '#064e3b';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.font = `bold 52px ${BN_DISPLAY_FONT}`;
    ctx.fillText(shop.shopName, PAGE_W / 2, y);

    if (hasTagline) {
      y += 60;
      ctx.fillStyle = '#1e293b';
      ctx.font = `600 22px ${BN_FONT}`;
      ctx.fillText(fitText(ctx, shop.shopTagline!.trim(), CONTENT_W - 60), PAGE_W / 2, y);
      y += 32;
    } else {
      y += 62;
    }

    if (hasPropPhone) {
      ctx.fillStyle = '#047857';
      ctx.font = `700 23px ${BN_FONT}`;
      ctx.fillText(fitText(ctx, propPhoneLine, CONTENT_W - 60), PAGE_W / 2, y);
      y += 32;
    }

    ctx.fillStyle = '#0f172a';
    ctx.font = `600 24px ${BN_FONT}`;
    ctx.fillText(shop.shopAddress, PAGE_W / 2, y);

    // Sub-bar inside masthead bottom
    const subY = MARGIN_TOP + BANNER_H - 40;
    ctx.fillStyle = '#065f46';
    ctx.font = `700 23px ${BN_FONT}`;
    ctx.textAlign = 'left';
    const pageTag =
      chunks.length > 1
        ? `${formatNumberText(halkhata.title, fmt)} (পাতা ${formatNumberText(pageIdx + 1, fmt)}/${formatNumberText(chunks.length, fmt)})`
        : formatNumberText(halkhata.title, fmt);
    ctx.fillText(pageTag, MARGIN_X + 20, subY);

    ctx.fillStyle = '#9f1239';
    ctx.font = `700 24px ${BN_FONT}`;
    ctx.textAlign = 'right';
    ctx.fillText(`তারিখ: ${formatNumberText(halkhata.dateLabel, fmt)}`, PAGE_W - MARGIN_X - 20, subY);

    y = MARGIN_TOP + BANNER_H + 18;

    // Colored Table Header
    const HEADER_H = 64;
    let hx = MARGIN_X;
    cols.forEach((col) => {
      ctx.fillStyle = col.headerBg;
      ctx.fillRect(hx, y, col.width, HEADER_H);
      hx += col.width;
    });

    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.strokeRect(MARGIN_X, y, CONTENT_W, HEADER_H);

    let x = MARGIN_X;
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold 25px ${BN_FONT}`;
    ctx.textBaseline = 'middle';

    cols.forEach((col, colIdx) => {
      if (colIdx > 0) {
        ctx.strokeStyle = 'rgba(255,255,255,0.35)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + HEADER_H);
        ctx.stroke();
      }
      ctx.textAlign = col.align;
      const textX =
        col.align === 'center'
          ? x + col.width / 2
          : col.align === 'right'
          ? x + col.width - 12
          : x + 12;
      ctx.fillText(col.label, textX, y + HEADER_H / 2 + 1);
      x += col.width;
    });

    y += HEADER_H;

    // Table Rows (18 rows per page, taller cells for handwriting)
    const ROW_H = 96;
    if (pageRows.length === 0) {
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(MARGIN_X, y, CONTENT_W, 120);
      ctx.fillStyle = '#64748b';
      ctx.font = `600 25px ${BN_FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText('কোনো কাস্টমার তথ্য পাওয়া যায়নি', PAGE_W / 2, y + 60);
      y += 120;
    } else {
      pageRows.forEach((c, rowIdx) => {
        const zebraBg = rowIdx % 2 === 1 ? '#f8fafc' : '#ffffff';

        // Column background fills first
        let bgX = MARGIN_X;
        cols.forEach((col) => {
          ctx.fillStyle = col.cellBg ?? zebraBg;
          ctx.fillRect(bgX, y, col.width, ROW_H);
          bgX += col.width;
        });

        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 1.4;
        ctx.strokeRect(MARGIN_X, y, CONTENT_W, ROW_H);

        const cells: Array<{ text: string; color: string; bold?: boolean; size?: number }> = [
          { text: formatSerial(c.serialNo, fmt), color: '#064e3b', bold: true, size: 25 },
          { text: c.pageNo ? formatNumberText(c.pageNo, fmt) : '—', color: '#334155', bold: true, size: 24 },
          { text: c.name, color: '#0f172a', bold: true, size: 25 },
          { text: c.address, color: '#1e293b', bold: false, size: 24 },
          { text: c.mobile ? formatNumberText(c.mobile, fmt) : '—', color: '#0f172a', bold: true, size: 24 },
          { text: formatAmount(c.totalDue, fmt), color: '#1e1b4b', bold: true, size: 25 },
          {
            text: printMode === 'filled' && c.cashPaid > 0 ? formatAmount(c.cashPaid, fmt) : '',
            color: '#065f46',
            bold: true,
            size: 25,
          },
          {
            text: printMode === 'filled' && c.bankPaid > 0 ? formatAmount(c.bankPaid, fmt) : '',
            color: '#075985',
            bold: true,
            size: 25,
          },
        ];
        if (includeRemaining) {
          cells.push({
            text: '',
            color: '#be123c',
            bold: true,
            size: 25,
          });
        }

        let cx = MARGIN_X;
        cols.forEach((col, colIdx) => {
          if (colIdx > 0) {
            ctx.strokeStyle = '#475569';
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.moveTo(cx, y);
            ctx.lineTo(cx, y + ROW_H);
            ctx.stroke();
          }
          const cell = cells[colIdx];
          ctx.fillStyle = cell.color;
          ctx.textAlign = col.align;
          const textX =
            col.align === 'center'
              ? cx + col.width / 2
              : col.align === 'right'
              ? cx + col.width - 10
              : cx + 10;
          drawCellText(
            ctx,
            cell.text,
            textX,
            y + ROW_H / 2,
            col.width - 18,
            cell.bold ? '700' : '600',
            cell.size ?? 25,
            Boolean(col.allowWrap)
          );
          cx += col.width;
        });

        y += ROW_H;
      });
    }

    // Colored Grand Totals row on last page
    if (isLastPage && customers.length > 0) {
      const TOTAL_H = 76;
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(MARGIN_X, y, CONTENT_W, TOTAL_H);
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2;
      ctx.strokeRect(MARGIN_X, y, CONTENT_W, TOTAL_H);

      const labelSpanWidth = cols.slice(0, 5).reduce((s, col) => s + col.width, 0);
      ctx.fillStyle = '#ffffff';
      ctx.font = `700 25px ${BN_FONT}`;
      ctx.textAlign = 'right';
      ctx.fillText(
        `সর্বমোট (${formatNumberText(customers.length, fmt)} জন):`,
        MARGIN_X + labelSpanWidth - 14,
        y + TOTAL_H / 2 + 1
      );

      let tx = MARGIN_X + labelSpanWidth;
      const totalValues = [
        { text: formatAmount(grandTotals.totalDue, fmt), color: '#c7d2fe' },
        {
          text: printMode === 'filled' ? formatAmount(grandTotals.cashPaid, fmt) : '',
          color: '#6ee7b7',
        },
        {
          text: printMode === 'filled' ? formatAmount(grandTotals.bankPaid, fmt) : '',
          color: '#7dd3fc',
        },
      ];
      if (includeRemaining) {
        totalValues.push({
          text: '',
          color: '#fcd34d',
        });
      }

      cols.slice(5).forEach((col, i) => {
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(tx, y);
        ctx.lineTo(tx, y + TOTAL_H);
        ctx.stroke();

        const tv = totalValues[i];
        ctx.fillStyle = tv.color;
        ctx.textAlign = 'right';
        drawCellText(
          ctx,
          tv.text,
          tx + col.width - 12,
          y + TOTAL_H / 2,
          col.width - 20,
          '700',
          25,
          false
        );
        tx += col.width;
      });
    }

    // Footer
    ctx.fillStyle = '#065f46';
    ctx.font = `600 21px ${BN_FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText(shop.shopName, MARGIN_X, PAGE_H - 44);
    ctx.fillStyle = '#475569';
    ctx.textAlign = 'right';
    ctx.fillText(`প্রিন্ট তারিখ: ${getTodayDateLabel(fmt)}`, PAGE_W - MARGIN_X, PAGE_H - 44);

    const imgData = canvas.toDataURL('image/jpeg', 0.85);
    if (renderIdx > 0) pdf.addPage();
    pdf.addImage(imgData, 'JPEG', 0, 0, pdfW, pdfH);
  }

  const blob = pdf.output('blob');
  const safeDate = halkhata.dateLabel.replace(/[^\w\u0980-\u09FF.-]+/g, '_');
  const fileName =
    typeof onlyPageIndex === 'number'
      ? `Bismillah_Halkhata_${safeDate}_Page_${onlyPageIndex + 1}.pdf`
      : `Bismillah_Halkhata_${safeDate}_All.pdf`;
  const url = triggerPdfDownload(blob, fileName);

  return { blob, url, fileName };
}

export async function generateCustomerReceiptPdf(options: {
  customer: Customer;
  shop: ShopProfile;
  halkhata: HalkhataSession;
  transactions?: Transaction[];
}): Promise<GeneratedPdfResult> {
  await ensurePdfFontsLoaded();

  const { customer, shop, halkhata } = options;
  const customerTransactions = (options.transactions ?? []).filter(
    (t) => t.customerId === customer.id
  );
  const fmt = shop.numeralFormat;
  const remaining = getRemainingBalance(customer);
  const totalPaid = customer.cashPaid + customer.bankPaid;

  // Build serial material breakdown (ordered by standard construction materials)
  const matMap = new Map<
    string,
    { label: string; count: number; totalAmount: number; quantities: string[] }
  >();
  customerTransactions.forEach((tx) => {
    if (tx.type !== 'due_added' || !tx.material) return;
    const key = tx.material.trim();
    if (!key) return;
    const existing = matMap.get(key) ?? { label: key, count: 0, totalAmount: 0, quantities: [] };
    existing.count += 1;
    existing.totalAmount += tx.amount;
    if (tx.quantity) {
      existing.quantities.push(tx.unit ? `${tx.quantity} ${tx.unit}` : tx.quantity);
    }
    matMap.set(key, existing);
  });

  const orderIndex = new Map<string, number>(
    CONSTRUCTION_MATERIALS.map((m, idx) => [m.id, idx])
  );
  const materialSummary = Array.from(matMap.values()).sort((a, b) => {
    const idxA = orderIndex.get(a.label) ?? 999;
    const idxB = orderIndex.get(b.label) ?? 999;
    if (idxA !== idxB) return idxA - idxB;
    return a.label.localeCompare(b.label, 'bn');
  });

  const loggedDueTotal = customerTransactions
    .filter((t) => t.type === 'due_added')
    .reduce((sum, t) => sum + t.amount, 0);
  const loggedPaidTotal = customerTransactions
    .filter((t) => t.type === 'cash' || t.type === 'bank')
    .reduce((sum, t) => sum + t.amount, 0);
  const openingDue = Math.max(0, customer.totalDue - loggedDueTotal);

  // A4 portrait at 200 DPI: 1654 x 2339
  const PAGE_W = 1654;
  const PAGE_H = 2339;
  const MX = 66;
  const CW = PAGE_W - MX * 2; // 1522
  const BOTTOM_SAFE_Y = PAGE_H - 125;

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pdfW = pdf.internal.pageSize.getWidth();
  const pdfH = pdf.internal.pageSize.getHeight();

  const canvas = document.createElement('canvas');
  canvas.width = PAGE_W;
  canvas.height = PAGE_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('ক্যানভাস চালু করা যায়নি।');
  }

  let pageNumber = 1;
  let y = 56;

  const drawFooter = (pageNo: number) => {
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(MX, PAGE_H - 76);
    ctx.lineTo(PAGE_W - MX, PAGE_H - 76);
    ctx.stroke();

    ctx.textBaseline = 'top';
    ctx.fillStyle = '#991b1b';
    ctx.font = `700 20px ${BN_FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText(`${shop.shopName} · কাস্টমার স্টেটমেন্ট (${customer.name})`, MX, PAGE_H - 60);

    ctx.fillStyle = '#475569';
    ctx.font = `600 20px ${BN_FONT}`;
    ctx.textAlign = 'right';
    ctx.fillText(
      `পাতা ${formatNumberText(pageNo, fmt)} · প্রিন্ট: ${getTodayDateLabel(fmt)}`,
      PAGE_W - MX,
      PAGE_H - 60
    );
  };

  const commitPageAndStartNext = () => {
    drawFooter(pageNumber);
    if (pageNumber > 1) pdf.addPage();
    pdf.addImage(canvas.toDataURL('image/jpeg', 0.85), 'JPEG', 0, 0, pdfW, pdfH);

    pageNumber += 1;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);

    // Compact continuation header
    ctx.fillStyle = '#fef2f2';
    ctx.fillRect(MX, 52, CW, 74);
    ctx.strokeStyle = '#991b1b';
    ctx.lineWidth = 2;
    ctx.strokeRect(MX, 52, CW, 74);

    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#991b1b';
    ctx.font = `700 24px ${BN_FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText(`${shop.shopName} — ${customer.name} (চলমান স্টেটমেন্ট)`, MX + 20, 89);

    ctx.fillStyle = '#334155';
    ctx.font = `600 21px ${BN_FONT}`;
    ctx.textAlign = 'right';
    ctx.fillText(
      `পাতা ${formatNumberText(pageNumber, fmt)} · ${formatNumberText(halkhata.dateLabel, fmt)}`,
      PAGE_W - MX - 20,
      89
    );

    y = 148;
  };

  // Start Page 1
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, PAGE_W, PAGE_H);

  // Royal Crimson Official Shop Letterhead Banner
  const stmtPropPhoneLine = [
    shop.shopProprietor?.trim(),
    shop.shopPhone ? `মোবাইল: ${formatNumberText(shop.shopPhone, fmt)}` : '',
  ]
    .filter(Boolean)
    .join('   ·   ');
  const stmtHasTagline = Boolean(shop.shopTagline?.trim());
  const stmtHasPropPhone = Boolean(stmtPropPhoneLine);
  const BANNER_H = 166 + (stmtHasTagline ? 30 : 0) + (stmtHasPropPhone ? 32 : 0);
  ctx.fillStyle = '#fef2f2';
  ctx.fillRect(MX, y, CW, BANNER_H);
  ctx.strokeStyle = '#991b1b';
  ctx.lineWidth = 3;
  ctx.strokeRect(MX, y, CW, BANNER_H);

  ctx.fillStyle = '#991b1b';
  ctx.fillRect(MX, y, CW, 12);

  let hy = y + 24;
  ctx.fillStyle = '#991b1b';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.font = `bold 50px ${BN_DISPLAY_FONT}`;
  ctx.fillText(shop.shopName, PAGE_W / 2, hy);

  if (stmtHasTagline) {
    hy += 58;
    ctx.fillStyle = '#1e293b';
    ctx.font = `600 22px ${BN_FONT}`;
    ctx.fillText(fitText(ctx, shop.shopTagline!.trim(), CW - 60), PAGE_W / 2, hy);
    hy += 31;
  } else {
    hy += 60;
  }

  if (stmtHasPropPhone) {
    ctx.fillStyle = '#065f46';
    ctx.font = `700 22px ${BN_FONT}`;
    ctx.fillText(fitText(ctx, stmtPropPhoneLine, CW - 60), PAGE_W / 2, hy);
    hy += 31;
  }

  ctx.fillStyle = '#0f172a';
  ctx.font = `600 23px ${BN_FONT}`;
  ctx.fillText(shop.shopAddress, PAGE_W / 2, hy);

  const subY = y + BANNER_H - 38;
  ctx.fillStyle = '#7f1d1d';
  ctx.font = `700 22px ${BN_FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText(
    `কাস্টমারের বিস্তারিত হিসাব স্টেটমেন্ট (${formatNumberText(halkhata.title, fmt)})`,
    MX + 22,
    subY
  );
  ctx.fillStyle = '#0f172a';
  ctx.textAlign = 'right';
  ctx.fillText(`তারিখ: ${getTodayDateLabel(fmt)}`, PAGE_W - MX - 22, subY);

  y += BANNER_H + 22;

  // Customer Identity Box
  const INFO_H = 128;
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(MX, y, CW, INFO_H);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  ctx.strokeRect(MX, y, CW, INFO_H);

  ctx.textBaseline = 'top';
  ctx.fillStyle = '#0f172a';
  ctx.font = `700 32px ${BN_FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText(`কাস্টমার: ${customer.name}`, MX + 24, y + 20);

  ctx.fillStyle = '#475569';
  ctx.font = `700 23px ${BN_FONT}`;
  ctx.textAlign = 'right';
  ctx.fillText(
    `ক্রমিক নং: ${formatSerial(customer.serialNo, fmt)}   |   খাতার পৃষ্ঠা: ${
      customer.pageNo ? formatNumberText(customer.pageNo, fmt) : '—'
    }`,
    PAGE_W - MX - 24,
    y + 26
  );

  ctx.fillStyle = '#334155';
  ctx.font = `600 23px ${BN_FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText(`ঠিকানা / এলাকা: ${customer.address || '—'}`, MX + 24, y + 74);

  ctx.fillStyle = '#0f172a';
  ctx.font = `700 23px ${BN_FONT}`;
  ctx.textAlign = 'right';
  ctx.fillText(
    `মোবাইল: ${customer.mobile ? formatNumberText(customer.mobile, fmt) : '—'}`,
    PAGE_W - MX - 24,
    y + 74
  );

  y += INFO_H + 22;

  // 4-Column Financial Summary Strip
  const summaryCards = [
    {
      label: 'মোট পাওনা',
      value: `৳ ${formatAmount(customer.totalDue, fmt)}`,
      bg: '#eef2ff',
      border: '#c7d2fe',
      color: '#1e1b4b',
    },
    {
      label: 'জমা (নগদ)',
      value: `৳ ${formatAmount(customer.cashPaid, fmt)}`,
      bg: '#ecfdf5',
      border: '#a7f3d0',
      color: '#065f46',
    },
    {
      label: 'জমা (ব্যাংক/বিকাশ)',
      value: `৳ ${formatAmount(customer.bankPaid, fmt)}`,
      bg: '#f0f9ff',
      border: '#bae6fd',
      color: '#075985',
    },
    {
      label: remaining <= 0 ? 'অবস্থা (পরিশোধ)' : 'বর্তমান অবশিষ্ট বাকি',
      value: `৳ ${formatAmount(remaining, fmt)}`,
      bg: remaining <= 0 ? '#ecfdf5' : '#fff1f2',
      border: remaining <= 0 ? '#6ee7b7' : '#fecdd3',
      color: remaining <= 0 ? '#047857' : '#b91c1c',
    },
  ];

  const CARD_GAP = 14;
  const CARD_W = (CW - CARD_GAP * 3) / 4;
  const CARD_H = 112;
  summaryCards.forEach((card, idx) => {
    const cx = MX + idx * (CARD_W + CARD_GAP);
    ctx.fillStyle = card.bg;
    ctx.fillRect(cx, y, CARD_W, CARD_H);
    ctx.strokeStyle = card.border;
    ctx.lineWidth = 2;
    ctx.strokeRect(cx, y, CARD_W, CARD_H);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#475569';
    ctx.font = `700 20px ${BN_FONT}`;
    ctx.fillText(card.label, cx + CARD_W / 2, y + 18);

    ctx.fillStyle = card.color;
    ctx.font = `700 30px ${BN_FONT}`;
    ctx.fillText(fitText(ctx, card.value, CARD_W - 20), cx + CARD_W / 2, y + 54);
  });

  y += CARD_H + 28;

  // Section A: Serial Material Breakdown (if customer has materials)
  if (materialSummary.length > 0) {
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#991b1b';
    ctx.font = `700 25px ${BN_FONT}`;
    ctx.fillText('মালামাল অনুযায়ী মোট হিসাব (সিরিয়াল তালিকা)', MX, y);
    y += 38;

    const matCols = [
      { label: 'নং', width: 82, align: 'center' as const },
      { label: 'মালামালের নাম', width: 320, align: 'left' as const },
      { label: 'মোট পরিমাণ', width: 690, align: 'left' as const },
      { label: 'বার', width: 130, align: 'center' as const },
      { label: 'মোট টাকা (৳)', width: 300, align: 'right' as const },
    ];

    const M_HEAD_H = 54;
    ctx.fillStyle = '#991b1b';
    ctx.fillRect(MX, y, CW, M_HEAD_H);
    ctx.strokeStyle = '#7f1d1d';
    ctx.lineWidth = 1.8;
    ctx.strokeRect(MX, y, CW, M_HEAD_H);

    let mx = MX;
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 22px ${BN_FONT}`;
    ctx.textBaseline = 'middle';
    matCols.forEach((col, cIdx) => {
      if (cIdx > 0) {
        ctx.strokeStyle = 'rgba(255,255,255,0.3)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(mx, y);
        ctx.lineTo(mx, y + M_HEAD_H);
        ctx.stroke();
      }
      ctx.textAlign = col.align;
      const tx =
        col.align === 'center'
          ? mx + col.width / 2
          : col.align === 'right'
          ? mx + col.width - 14
          : mx + 14;
      ctx.fillText(col.label, tx, y + M_HEAD_H / 2 + 1);
      mx += col.width;
    });
    y += M_HEAD_H;

    const M_ROW_H = 56;
    materialSummary.forEach((item, rIdx) => {
      if (y + M_ROW_H > BOTTOM_SAFE_Y) {
        commitPageAndStartNext();
      }
      ctx.fillStyle = rIdx % 2 === 1 ? '#f8fafc' : '#ffffff';
      ctx.fillRect(MX, y, CW, M_ROW_H);
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(MX, y, CW, M_ROW_H);

      const vals = [
        formatNumberText(rIdx + 1, fmt),
        item.label,
        item.quantities.length > 0 ? formatNumberText(item.quantities.join(', '), fmt) : '—',
        `${formatNumberText(item.count, fmt)} বার`,
        `৳ ${formatAmount(item.totalAmount, fmt)}`,
      ];

      let cx = MX;
      matCols.forEach((col, cIdx) => {
        if (cIdx > 0) {
          ctx.strokeStyle = '#e2e8f0';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(cx, y);
          ctx.lineTo(cx, y + M_ROW_H);
          ctx.stroke();
        }
        ctx.textAlign = col.align;
        ctx.fillStyle = cIdx === 4 ? '#b91c1c' : cIdx === 1 ? '#0f172a' : '#334155';
        const tx =
          col.align === 'center'
            ? cx + col.width / 2
            : col.align === 'right'
            ? cx + col.width - 14
            : cx + 14;
        drawCellText(
          ctx,
          vals[cIdx],
          tx,
          y + M_ROW_H / 2,
          col.width - 24,
          cIdx === 1 || cIdx === 4 ? '700' : '600',
          22,
          cIdx === 2
        );
        cx += col.width;
      });
      y += M_ROW_H;
    });

    y += 28;
  }

  // Section B: Full Dated Transaction History (ONLY this customer)
  if (y + 160 > BOTTOM_SAFE_Y) {
    commitPageAndStartNext();
  }

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#0f172a';
  ctx.font = `700 25px ${BN_FONT}`;
  ctx.fillText(
    `তারিখসহ বিস্তারিত মালামাল ও জমার তালিকা (${formatNumberText(customerTransactions.length, fmt)}টি লেনদেন)`,
    MX,
    y
  );
  y += 38;

  const txCols = [
    { label: 'নং', width: 76, align: 'center' as const, headerBg: '#1e293b' },
    { label: 'তারিখ', width: 196, align: 'center' as const, headerBg: '#1e293b' },
    { label: 'মালামাল ও বিবরণ', width: 730, align: 'left' as const, headerBg: '#1e293b' },
    { label: 'দিলাম / বাকি (৳)', width: 260, align: 'right' as const, headerBg: '#991b1b' },
    { label: 'পেলাম / জমা (৳)', width: 260, align: 'right' as const, headerBg: '#047857' },
  ];

  const drawTxTableHeader = () => {
    const T_HEAD_H = 58;
    let hx = MX;
    txCols.forEach((col) => {
      ctx.fillStyle = col.headerBg;
      ctx.fillRect(hx, y, col.width, T_HEAD_H);
      hx += col.width;
    });
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.8;
    ctx.strokeRect(MX, y, CW, T_HEAD_H);

    let cx = MX;
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 22px ${BN_FONT}`;
    ctx.textBaseline = 'middle';
    txCols.forEach((col, cIdx) => {
      if (cIdx > 0) {
        ctx.strokeStyle = 'rgba(255,255,255,0.3)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(cx, y);
        ctx.lineTo(cx, y + T_HEAD_H);
        ctx.stroke();
      }
      ctx.textAlign = col.align;
      const textX =
        col.align === 'center'
          ? cx + col.width / 2
          : col.align === 'right'
          ? cx + col.width - 14
          : cx + 14;
      ctx.fillText(col.label, textX, y + T_HEAD_H / 2 + 1);
      cx += col.width;
    });
    y += T_HEAD_H;
  };

  drawTxTableHeader();

  // Optional opening balance row if customer started with prior due before logged transactions
  const TX_ROW_H = 68;
  let serialCounter = 1;

  if (openingDue > 0) {
    ctx.fillStyle = '#fffbeb';
    ctx.fillRect(MX, y, CW, TX_ROW_H);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(MX, y, CW, TX_ROW_H);

    const openCells = [
      '—',
      formatNumberText(halkhata.dateLabel, fmt),
      'পূর্বের খাতার জের / প্রাথমিক পাওনা',
      `৳ ${formatAmount(openingDue, fmt)}`,
      '',
    ];
    let cx = MX;
    txCols.forEach((col, cIdx) => {
      if (cIdx > 0) {
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(cx, y);
        ctx.lineTo(cx, y + TX_ROW_H);
        ctx.stroke();
      }
      ctx.textAlign = col.align;
      ctx.fillStyle = cIdx === 3 ? '#92400e' : '#334155';
      const textX =
        col.align === 'center'
          ? cx + col.width / 2
          : col.align === 'right'
          ? cx + col.width - 14
          : cx + 14;
      drawCellText(
        ctx,
        openCells[cIdx],
        textX,
        y + TX_ROW_H / 2,
        col.width - 24,
        cIdx === 3 ? '700' : '600',
        21,
        cIdx === 2
      );
      cx += col.width;
    });
    y += TX_ROW_H;
  }

  if (customerTransactions.length === 0 && openingDue === 0) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(MX, y, CW, 80);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(MX, y, CW, 80);
    ctx.fillStyle = '#64748b';
    ctx.font = `600 22px ${BN_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('এখনো কোনো বিস্তারিত লেনদেন এন্ট্রি করা হয়নি', PAGE_W / 2, y + 40);
    y += 80;
  } else {
    // Oldest-first order reads naturally on a printed statement
    const orderedTxs = [...customerTransactions].reverse();
    orderedTxs.forEach((tx, idx) => {
      if (y + TX_ROW_H > BOTTOM_SAFE_Y) {
        commitPageAndStartNext();
        drawTxTableHeader();
      }

      const isDue = tx.type === 'due_added';
      const typeLabel =
        tx.type === 'cash'
          ? 'নগদ জমা'
          : tx.type === 'bank'
          ? 'ব্যাংক / বিকাশ জমা'
          : tx.material
          ? `মালামাল: ${tx.material}`
          : 'বাকি যোগ';

      const matDetail = formatMaterialSummary(tx);
      const rawDesc = tx.note
        ? tx.note.includes(tx.material || '___')
          ? tx.note
          : `${typeLabel} — ${tx.note}`
        : matDetail || typeLabel;
      const descText = formatNumberText(rawDesc, fmt);

      ctx.fillStyle = idx % 2 === 1 ? '#f8fafc' : '#ffffff';
      ctx.fillRect(MX, y, CW, TX_ROW_H);

      // Subtle tint on numeric columns
      ctx.fillStyle = isDue ? '#fff1f2' : idx % 2 === 1 ? '#f8fafc' : '#ffffff';
      ctx.fillRect(MX + txCols[0].width + txCols[1].width + txCols[2].width, y, txCols[3].width, TX_ROW_H);
      ctx.fillStyle = !isDue ? '#ecfdf5' : idx % 2 === 1 ? '#f8fafc' : '#ffffff';
      ctx.fillRect(
        MX + txCols[0].width + txCols[1].width + txCols[2].width + txCols[3].width,
        y,
        txCols[4].width,
        TX_ROW_H
      );

      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(MX, y, CW, TX_ROW_H);

      const rowCells = [
        formatNumberText(serialCounter++, fmt),
        formatNumberText(tx.dateStr, fmt),
        descText,
        isDue ? `৳ ${formatAmount(tx.amount, fmt)}` : '',
        !isDue ? `৳ ${formatAmount(tx.amount, fmt)}` : '',
      ];

      let cx = MX;
      txCols.forEach((col, cIdx) => {
        if (cIdx > 0) {
          ctx.strokeStyle = '#e2e8f0';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(cx, y);
          ctx.lineTo(cx, y + TX_ROW_H);
          ctx.stroke();
        }
        ctx.textAlign = col.align;
        ctx.fillStyle =
          cIdx === 3 ? '#b91c1c' : cIdx === 4 ? '#047857' : cIdx === 2 ? '#0f172a' : '#334155';
        const textX =
          col.align === 'center'
            ? cx + col.width / 2
            : col.align === 'right'
            ? cx + col.width - 14
            : cx + 14;
        drawCellText(
          ctx,
          rowCells[cIdx],
          textX,
          y + TX_ROW_H / 2,
          col.width - 24,
          cIdx >= 3 ? '700' : '600',
          21,
          cIdx === 2
        );
        cx += col.width;
      });
      y += TX_ROW_H;
    });
  }

  // Totals Footer Row of Transaction Table
  if (y + 72 > BOTTOM_SAFE_Y) {
    commitPageAndStartNext();
  }
  const TOTAL_ROW_H = 66;
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(MX, y, CW, TOTAL_ROW_H);
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2;
  ctx.strokeRect(MX, y, CW, TOTAL_ROW_H);

  const labelSpan = txCols[0].width + txCols[1].width + txCols[2].width;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 22px ${BN_FONT}`;
  ctx.textAlign = 'right';
  ctx.fillText('সর্বমোট হিসাব:', MX + labelSpan - 16, y + TOTAL_ROW_H / 2 + 1);

  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(MX + labelSpan, y);
  ctx.lineTo(MX + labelSpan, y + TOTAL_ROW_H);
  ctx.moveTo(MX + labelSpan + txCols[3].width, y);
  ctx.lineTo(MX + labelSpan + txCols[3].width, y + TOTAL_ROW_H);
  ctx.stroke();

  ctx.fillStyle = '#fda4af';
  ctx.font = `700 24px ${BN_FONT}`;
  ctx.fillText(
    `৳ ${formatAmount(customer.totalDue, fmt)}`,
    MX + labelSpan + txCols[3].width - 14,
    y + TOTAL_ROW_H / 2 + 1
  );

  ctx.fillStyle = '#6ee7b7';
  ctx.fillText(
    `৳ ${formatAmount(Math.max(totalPaid, loggedPaidTotal), fmt)}`,
    MX + CW - 14,
    y + TOTAL_ROW_H / 2 + 1
  );

  y += TOTAL_ROW_H + 24;

  // Final Net Remaining Strip
  if (y + 210 > BOTTOM_SAFE_Y) {
    commitPageAndStartNext();
  }

  ctx.fillStyle = remaining <= 0 ? '#ecfdf5' : '#fff1f2';
  ctx.fillRect(MX, y, CW, 70);
  ctx.strokeStyle = remaining <= 0 ? '#059669' : '#b91c1c';
  ctx.lineWidth = 2.2;
  ctx.strokeRect(MX, y, CW, 70);

  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#0f172a';
  ctx.font = `700 25px ${BN_FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText(
    remaining <= 0 ? 'সর্বশেষ অবস্থা: সম্পূর্ণ পরিশোধ' : 'সর্বশেষ অবশিষ্ট পাওনা / বাকি:',
    MX + 24,
    y + 36
  );

  ctx.fillStyle = remaining <= 0 ? '#047857' : '#b91c1c';
  ctx.font = `700 32px ${BN_FONT}`;
  ctx.textAlign = 'right';
  ctx.fillText(`৳ ${formatAmount(remaining, fmt)}`, PAGE_W - MX - 24, y + 36);

  y += 90;

  if (customer.notes) {
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#92400e';
    ctx.font = `600 21px ${BN_FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText(fitText(ctx, `মন্তব্য: ${customer.notes}`, CW), MX, y);
    y += 38;
  }

  // Signatures near bottom of final page
  const sigY = Math.max(y + 90, PAGE_H - 175);
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(MX + 40, sigY);
  ctx.lineTo(MX + 340, sigY);
  ctx.moveTo(PAGE_W - MX - 340, sigY);
  ctx.lineTo(PAGE_W - MX - 40, sigY);
  ctx.stroke();

  ctx.textBaseline = 'top';
  ctx.fillStyle = '#334155';
  ctx.font = `700 22px ${BN_FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText('কাস্টমারের স্বাক্ষর', MX + 190, sigY + 14);
  ctx.fillText('দোকানদারের স্বাক্ষর', PAGE_W - MX - 190, sigY + 14);

  // Commit final page
  drawFooter(pageNumber);
  if (pageNumber > 1) pdf.addPage();
  pdf.addImage(canvas.toDataURL('image/jpeg', 0.85), 'JPEG', 0, 0, pdfW, pdfH);

  const blob = pdf.output('blob');
  const safeSerial = String(customer.serialNo).padStart(2, '0');
  const fileName = `Customer_Statement_${safeSerial}.pdf`;
  const url = triggerPdfDownload(blob, fileName);

  return { blob, url, fileName };
}
