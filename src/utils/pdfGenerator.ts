import { jsPDF } from 'jspdf';
import { getCashMemoItemDescription, isExtraChargeMaterial } from '../constants/materials.ts';
import type {
  CashMemo,
  Customer,
  Expense,
  HalkhataSession,
  ShopPaymentAccounts,
  ShopProfile,
  StockItem,
  Supplier,
  SupplierTransaction,
  Transaction,
} from '../types.ts';
import {
  amountToBengaliWords,
  formatAmount,
  formatNumberText,
  formatSerial,
  getAdvanceBalance,
  getRemainingBalance,
  getTodayDateLabel,
} from './bengali.ts';

export interface GeneratedPdfResult {
  blob: Blob;
  url: string;
  fileName: string;
}

export interface HalkhataLedgerPdfOverrides {
  shopName?: string;
  shopProprietor?: string;
  shopAddress?: string;
  shopPhone?: string;
  shopTagline?: string;
  title?: string;
  dateLabel?: string;
  footerNote?: string;
}

export interface CustomerReceiptPdfRow {
  description: string;
  dateStr: string;
  isExtra?: boolean;
  quantity: string;
  rate: string;
  amount: number;
}

export interface CustomerReceiptPdfOverrides {
  shopName?: string;
  shopProprietor?: string;
  shopAddress?: string;
  shopPhone?: string;
  shopTagline?: string;
  badgeTitle?: string;
  serialNoText?: string;
  dateLabel?: string;
  customerName?: string;
  customerMobile?: string;
  customerAddress?: string;
  customerPageNo?: string;
  customRows?: CustomerReceiptPdfRow[];
  openingDueOverride?: number;
  totalPaidOverride?: number;
  returnTotalOverride?: number;
  discountTotalOverride?: number;
  footerMotto?: string;
  customNote?: string;
  showMaterialSummary?: boolean;
  materialSummaryLines?: Array<{
    material: string;
    quantitySummary: string;
    totalAmount: number;
  }>;
  showPaymentHistory?: boolean;
  showPaymentAccounts?: boolean;
  amountWordsOverride?: string;
}

export interface CashMemoChallanPdfOverrides {
  shopName?: string;
  shopProprietor?: string;
  shopAddress?: string;
  shopPhone?: string;
  shopTagline?: string;
  badgeTitle?: string;
  memoNo?: string;
  dateStr?: string;
  customerName?: string;
  customerMobile?: string;
  customerAddress?: string;
  vehicleNo?: string;
  driverName?: string;
  driverMobile?: string;
  note?: string;
  footerMotto?: string;
}

const BN_FONT = '"Noto Sans Bengali", "Anek Bangla", system-ui, sans-serif';
const BN_DISPLAY_FONT = '"Anek Bangla", "Noto Sans Bengali", system-ui, sans-serif';

export const OWNER_SIGNATURE_IMAGE_URL = `${import.meta.env.BASE_URL}assets/owner-signature.png`;

let cachedOwnerSignatureImg: HTMLImageElement | null = null;
let ownerSignatureLoadPromise: Promise<HTMLImageElement | null> | null = null;

function loadOwnerSignatureImage(): Promise<HTMLImageElement | null> {
  if (cachedOwnerSignatureImg) return Promise.resolve(cachedOwnerSignatureImg);
  if (typeof window === 'undefined' || typeof Image === 'undefined') {
    return Promise.resolve(null);
  }
  if (!ownerSignatureLoadPromise) {
    ownerSignatureLoadPromise = new Promise<HTMLImageElement | null>((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        cachedOwnerSignatureImg = img;
        resolve(img);
      };
      img.onerror = () => {
        ownerSignatureLoadPromise = null;
        resolve(null);
      };
      img.src = OWNER_SIGNATURE_IMAGE_URL;
    });
  }
  return ownerSignatureLoadPromise;
}

function drawOwnerSignature(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  bottomY: number,
  maxWidth: number,
  maxHeight: number
): void {
  const img = cachedOwnerSignatureImg;
  if (!img || !img.naturalWidth || !img.naturalHeight) return;
  const aspect = img.naturalWidth / img.naturalHeight;
  let drawW = maxWidth;
  let drawH = drawW / aspect;
  if (drawH > maxHeight) {
    drawH = maxHeight;
    drawW = drawH * aspect;
  }
  const drawX = centerX - drawW / 2;
  const drawY = bottomY - drawH;
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, drawX, drawY, drawW, drawH);
  ctx.restore();
}

async function ensurePdfFontsLoaded(): Promise<void> {
  const sigPromise = loadOwnerSignatureImage();
  if (typeof document === 'undefined' || !document.fonts) {
    await sigPromise;
    return;
  }
  try {
    await Promise.all([
      sigPromise,
      document.fonts.load('500 25px "Noto Sans Bengali"'),
      document.fonts.load('600 25px "Noto Sans Bengali"'),
      document.fonts.load('700 25px "Noto Sans Bengali"'),
      document.fonts.load('700 52px "Anek Bangla"'),
      document.fonts.ready,
    ]);
  } catch {
    await Promise.all([sigPromise, document.fonts.ready]);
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
  overrides?: HalkhataLedgerPdfOverrides;
}): Promise<GeneratedPdfResult> {
  await ensurePdfFontsLoaded();

  const { customers, shop, halkhata, printMode, showRemainingCol, onlyPageIndex, overrides } = options;
  const fmt = shop.numeralFormat;
  const includeRemaining = showRemainingCol;

  const effShopName = overrides?.shopName?.trim() || shop.shopName;
  const effShopProprietor =
    overrides?.shopProprietor !== undefined ? overrides.shopProprietor : shop.shopProprietor;
  const effShopAddress =
    overrides?.shopAddress !== undefined ? overrides.shopAddress : shop.shopAddress;
  const effShopPhone =
    overrides?.shopPhone !== undefined ? overrides.shopPhone : shop.shopPhone;
  const effShopTagline =
    overrides?.shopTagline !== undefined ? overrides.shopTagline : shop.shopTagline;
  const effTitle = overrides?.title?.trim() || halkhata.title;
  const effDateLabel = overrides?.dateLabel?.trim() || halkhata.dateLabel;
  const effFooterNote = overrides?.footerNote?.trim() || '';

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
      effShopProprietor?.trim(),
      effShopPhone ? `মোবাইল: ${formatNumberText(effShopPhone, fmt)}` : '',
    ]
      .filter(Boolean)
      .join('   ·   ');
    const hasTagline = Boolean(effShopTagline?.trim());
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
    ctx.fillText(effShopName, PAGE_W / 2, y);

    if (hasTagline) {
      y += 60;
      ctx.fillStyle = '#1e293b';
      ctx.font = `600 22px ${BN_FONT}`;
      ctx.fillText(fitText(ctx, effShopTagline!.trim(), CONTENT_W - 60), PAGE_W / 2, y);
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
    ctx.fillText(effShopAddress, PAGE_W / 2, y);

    // Sub-bar inside masthead bottom
    const subY = MARGIN_TOP + BANNER_H - 40;
    ctx.fillStyle = '#065f46';
    ctx.font = `700 23px ${BN_FONT}`;
    ctx.textAlign = 'left';
    const pageTag =
      chunks.length > 1
        ? `${formatNumberText(effTitle, fmt)} (পাতা ${formatNumberText(pageIdx + 1, fmt)}/${formatNumberText(chunks.length, fmt)})`
        : formatNumberText(effTitle, fmt);
    ctx.fillText(pageTag, MARGIN_X + 20, subY);

    ctx.fillStyle = '#9f1239';
    ctx.font = `700 24px ${BN_FONT}`;
    ctx.textAlign = 'right';
    ctx.fillText(`তারিখ: ${formatNumberText(effDateLabel, fmt)}`, PAGE_W - MARGIN_X - 20, subY);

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
          const rowRem = getRemainingBalance(c);
          cells.push({
            text: printMode === 'filled' ? formatAmount(rowRem, fmt) : '',
            color: rowRem <= 0 ? '#047857' : '#be123c',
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
          text: printMode === 'filled' ? formatAmount(grandTotals.remaining, fmt) : '',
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

    // Footer + Owner Signature
    const LEDGER_SIG_LINE_Y = PAGE_H - 72;
    const LEDGER_SIG_CENTER_X = PAGE_W - MARGIN_X - 150;
    drawOwnerSignature(ctx, LEDGER_SIG_CENTER_X, LEDGER_SIG_LINE_Y - 4, 210, 74);
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(LEDGER_SIG_CENTER_X - 135, LEDGER_SIG_LINE_Y);
    ctx.lineTo(LEDGER_SIG_CENTER_X + 135, LEDGER_SIG_LINE_Y);
    ctx.stroke();

    ctx.textBaseline = 'top';
    ctx.fillStyle = '#334155';
    ctx.font = `700 21px ${BN_FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('মালিকের স্বাক্ষর', LEDGER_SIG_CENTER_X, LEDGER_SIG_LINE_Y + 8);

    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#065f46';
    ctx.font = `600 21px ${BN_FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText(
      effFooterNote ? `${effShopName} — ${effFooterNote}` : effShopName,
      MARGIN_X,
      PAGE_H - 58
    );
    ctx.fillStyle = '#475569';
    ctx.font = `600 19px ${BN_FONT}`;
    ctx.fillText(`প্রিন্ট তারিখ: ${getTodayDateLabel(fmt)}`, MARGIN_X, PAGE_H - 30);

    const imgData = canvas.toDataURL('image/jpeg', 0.85);
    if (renderIdx > 0) pdf.addPage();
    pdf.addImage(imgData, 'JPEG', 0, 0, pdfW, pdfH);
  }

  const blob = pdf.output('blob');
  const safeDate = effDateLabel.replace(/[^\w\u0980-\u09FF.-]+/g, '_');
  const fileName =
    typeof onlyPageIndex === 'number'
      ? `Bismillah_Halkhata_${safeDate}_Page_${onlyPageIndex + 1}.pdf`
      : `Bismillah_Halkhata_${safeDate}_All.pdf`;
  const url = triggerPdfDownload(blob, fileName);

  return { blob, url, fileName };
}

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawRoundedBox(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fillStyle?: string,
  strokeStyle?: string,
  lineWidth = 2.4
): void {
  traceRoundedRect(ctx, x, y, w, h, r);
  if (fillStyle) {
    ctx.fillStyle = fillStyle;
    ctx.fill();
  }
  if (strokeStyle) {
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

/**
 * Draws crisp vector construction materials (brick, sand mound, cement bags, ribbed rods)
 * directly on canvas — 0 KB external image dependency.
 */
function drawMaterialsEmblem(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  alpha = 1
): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.scale(w / 240, h / 58);

  // Terracotta Brick (base + upright brick)
  ctx.fillStyle = '#ea580c';
  ctx.strokeStyle = '#7c2d12';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(10, 44);
  ctx.lineTo(38, 44);
  ctx.lineTo(44, 50);
  ctx.lineTo(16, 50);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#c2410c';
  ctx.fillRect(10, 44, 28, 7);
  ctx.strokeRect(10, 44, 28, 7);

  ctx.fillStyle = '#dc2626';
  ctx.fillRect(18, 16, 14, 28);
  ctx.strokeRect(18, 16, 14, 28);

  ctx.fillStyle = '#991b1b';
  ctx.beginPath();
  ctx.moveTo(32, 16);
  ctx.lineTo(36, 19);
  ctx.lineTo(36, 44);
  ctx.lineTo(32, 44);
  ctx.closePath();
  ctx.fill();

  // Golden Sand mound
  ctx.fillStyle = '#f59e0b';
  ctx.strokeStyle = '#b45309';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(52, 50);
  ctx.bezierCurveTo(60, 22, 82, 14, 96, 24);
  ctx.bezierCurveTo(106, 32, 112, 42, 116, 50);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = 'rgba(217, 119, 6, 0.55)';
  ctx.beginPath();
  ctx.moveTo(66, 50);
  ctx.bezierCurveTo(74, 34, 86, 24, 98, 30);
  ctx.bezierCurveTo(105, 35, 110, 43, 114, 50);
  ctx.closePath();
  ctx.fill();

  // Stacked cement bags + front standing cement bag
  drawRoundedBox(ctx, 122, 25, 22, 8, 3, '#cbd5e1', '#475569', 1.2);
  drawRoundedBox(ctx, 122, 33, 22, 8, 3, '#e2e8f0', '#475569', 1.2);
  drawRoundedBox(ctx, 122, 41, 22, 9, 3, '#cbd5e1', '#475569', 1.2);

  drawRoundedBox(ctx, 142, 9, 32, 41, 3, '#f8fafc', '#065f46', 1.6);
  drawRoundedBox(ctx, 146, 19, 24, 11, 1.5, '#047857');
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 5.6px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('CEMENT', 158, 25);

  ctx.strokeStyle = '#991b1b';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(147, 36);
  ctx.lineTo(169, 36);
  ctx.stroke();
  ctx.strokeStyle = '#64748b';
  ctx.beginPath();
  ctx.moveTo(150, 41);
  ctx.lineTo(166, 41);
  ctx.stroke();

  // Steel rods
  const rods: Array<[number, number, number, number, string]> = [
    [182, 15, 232, 28, '#334155'],
    [180, 22, 226, 39, '#475569'],
    [178, 30, 216, 48, '#1e3a8a'],
    [178, 39, 200, 51, '#64748b'],
  ];
  rods.forEach(([x1, y1, x2, y2, color]) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = 4.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    ctx.fillStyle = '#e2e8f0';
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(x2, y2, 2.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  });

  ctx.restore();
}

export async function generateCustomerReceiptPdf(options: {
  customer: Customer;
  shop: ShopProfile;
  halkhata: HalkhataSession;
  transactions?: Transaction[];
  paymentAccounts?: ShopPaymentAccounts;
  overrides?: CustomerReceiptPdfOverrides;
}): Promise<GeneratedPdfResult> {
  await ensurePdfFontsLoaded();

  const { customer, shop, paymentAccounts, overrides } = options;
  const customerTransactions = (options.transactions ?? []).filter(
    (t) => t.customerId === customer.id
  );
  const fmt = shop.numeralFormat;

  const effShopName = overrides?.shopName?.trim() || shop.shopName;
  const effShopTagline =
    overrides?.shopTagline !== undefined ? overrides.shopTagline : shop.shopTagline;
  const effShopAddress =
    overrides?.shopAddress !== undefined ? overrides.shopAddress : shop.shopAddress;
  const effShopProprietor =
    overrides?.shopProprietor !== undefined ? overrides.shopProprietor : shop.shopProprietor;
  const effShopPhone =
    overrides?.shopPhone !== undefined ? overrides.shopPhone : shop.shopPhone;
  const effBadgeTitle = overrides?.badgeTitle?.trim() || 'ক্যাশ মেমো';
  const effSerialNoText = overrides?.serialNoText?.trim() || formatSerial(customer.serialNo, fmt);
  const effDateLabel = overrides?.dateLabel?.trim() || getTodayDateLabel(fmt);
  const effCustomerName = overrides?.customerName?.trim() || customer.name;
  const effCustomerMobile =
    overrides?.customerMobile !== undefined ? overrides.customerMobile : customer.mobile;
  const effCustomerAddress =
    overrides?.customerAddress !== undefined ? overrides.customerAddress : customer.address;
  const effCustomerPageNo =
    overrides?.customerPageNo !== undefined ? overrides.customerPageNo : customer.pageNo;
  const effFooterMotto =
    overrides?.footerMotto !== undefined ? overrides.footerMotto : '“নামায কায়েম করুন”';
  const effNote = overrides?.customNote !== undefined ? overrides.customNote : customer.notes || '';
  const showPaymentHistory = overrides?.showPaymentHistory !== false;
  const showPaymentAccountsOpt = overrides?.showPaymentAccounts !== false;

  // Chronological oldest-first order
  const orderedTxs = [...customerTransactions].reverse();
  const dueTxs = orderedTxs.filter((t) => t.type === 'due_added');
  const returnTxs = orderedTxs.filter((t) => t.type === 'return');
  const discountTxs = orderedTxs.filter((t) => t.type === 'discount');
  const paymentTxs = orderedTxs.filter((t) => t.type === 'cash' || t.type === 'bank');

  const rawLoggedDueTotal = dueTxs.reduce((sum, t) => sum + t.amount, 0);
  const rawReturnTotal = returnTxs.reduce((sum, t) => sum + t.amount, 0);
  const rawDiscountTotal = discountTxs.reduce((sum, t) => sum + t.amount, 0);
  const rawNetLoggedDue = Math.max(0, rawLoggedDueTotal - rawReturnTotal - rawDiscountTotal);
  const rawOpeningDue = Math.max(0, customer.totalDue - rawNetLoggedDue);

  interface MemoRow {
    description: string;
    dateStr: string;
    isExtra: boolean;
    quantity: string;
    rate: string;
    amount: number;
  }

  const allMemoRows: MemoRow[] = overrides?.customRows
    ? overrides.customRows.map((r) => ({
        description: formatNumberText(r.description || 'মালামাল', fmt),
        dateStr: r.dateStr ? formatNumberText(r.dateStr, fmt) : '',
        isExtra: Boolean(r.isExtra),
        quantity: r.quantity ? formatNumberText(r.quantity, fmt) : '—',
        rate: r.rate ? formatNumberText(r.rate, fmt) : '—',
        amount: Math.max(0, Number(r.amount) || 0),
      }))
    : dueTxs.map((tx) => ({
        description: formatNumberText(getCashMemoItemDescription(tx), fmt),
        dateStr: tx.dateStr ? formatNumberText(tx.dateStr, fmt) : '',
        isExtra: isExtraChargeMaterial(tx.material),
        quantity: tx.quantity
          ? formatNumberText(tx.unit ? `${tx.quantity} ${tx.unit}` : tx.quantity, fmt)
          : '—',
        rate: tx.unitPrice ? formatAmount(tx.unitPrice, fmt) : '—',
        amount: tx.amount,
      }));

  const loggedDueTotal = allMemoRows.reduce((sum, r) => sum + r.amount, 0);
  const extraChargeTotal = allMemoRows
    .filter((r) => r.isExtra)
    .reduce((sum, r) => sum + r.amount, 0);
  const materialsOnlyTotal = Math.max(0, loggedDueTotal - extraChargeTotal);

  const returnTotal =
    overrides?.returnTotalOverride !== undefined
      ? Math.max(0, overrides.returnTotalOverride)
      : rawReturnTotal;
  const discountTotal =
    overrides?.discountTotalOverride !== undefined
      ? Math.max(0, overrides.discountTotalOverride)
      : rawDiscountTotal;
  const openingDue =
    overrides?.openingDueOverride !== undefined
      ? Math.max(0, overrides.openingDueOverride)
      : rawOpeningDue;

  const hasFinancialOverride =
    overrides?.customRows !== undefined ||
    overrides?.openingDueOverride !== undefined ||
    overrides?.returnTotalOverride !== undefined ||
    overrides?.discountTotalOverride !== undefined;

  const effTotalDue = hasFinancialOverride
    ? Math.max(0, openingDue + loggedDueTotal - returnTotal - discountTotal)
    : customer.totalDue;

  const totalPaid =
    overrides?.totalPaidOverride !== undefined
      ? Math.max(0, overrides.totalPaidOverride)
      : customer.cashPaid + customer.bankPaid;
  const remaining = Math.max(0, effTotalDue - totalPaid);

  const shopPhones = (effShopPhone || '')
    .split(/[,/]+/)
    .map((p) => p.trim())
    .filter(Boolean);

  const amountWordsText =
    overrides?.amountWordsOverride?.trim() ||
    (remaining > 0
      ? totalPaid > 0
        ? `বাকি ${amountToBengaliWords(remaining)} মাত্র।`
        : `${amountToBengaliWords(remaining)} মাত্র।`
      : effTotalDue > 0
      ? `সম্পূর্ণ পরিশোধিত (মোট ${amountToBengaliWords(effTotalDue)} মাত্র)।`
      : 'শূন্য টাকা মাত্র।');

  // A4 portrait at 200 DPI: 1654 x 2339
  const PAGE_W = 1654;
  const PAGE_H = 2339;
  const MX = 64;
  const CW = PAGE_W - MX * 2; // 1526

  // Column geometry matching the printed Cash Memo pad (4 separate rounded columns)
  const COL_GAP = 10;
  const COL_W = [736, 224, 224, 312] as const; // sums + 3*10 = 1526
  const COL_X = [
    MX,
    MX + COL_W[0] + COL_GAP,
    MX + COL_W[0] + COL_W[1] + COL_GAP * 2,
    MX + COL_W[0] + COL_W[1] + COL_W[2] + COL_GAP * 3,
  ] as const;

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

  const payAccountParts =
    showPaymentAccountsOpt && paymentAccounts
      ? [
          paymentAccounts.bkash ? `বিকাশ: ${formatNumberText(paymentAccounts.bkash, fmt)}` : '',
          paymentAccounts.nagad ? `নগদ: ${formatNumberText(paymentAccounts.nagad, fmt)}` : '',
          paymentAccounts.rocket ? `রকেট: ${formatNumberText(paymentAccounts.rocket, fmt)}` : '',
          paymentAccounts.bankDetails ? `ব্যাংক: ${paymentAccounts.bankDetails}` : '',
        ].filter(Boolean)
      : [];
  const hasPayAccounts = payAccountParts.length > 0;

  // Split rows into pages (adjust final page capacity when material summary adds extra footer lines)
  const hasMatSummary =
    Boolean(overrides?.showMaterialSummary) &&
    Boolean(overrides?.materialSummaryLines && overrides.materialSummaryLines.length > 0);
  const ROWS_PER_CONT_PAGE = 19;
  const ROWS_ON_FINAL_PAGE = hasMatSummary ? 11 : 14;
  const rowPages: MemoRow[][] = [];
  if (allMemoRows.length <= ROWS_ON_FINAL_PAGE) {
    rowPages.push(allMemoRows);
  } else {
    let idx = 0;
    while (idx < allMemoRows.length) {
      const remainingCount = allMemoRows.length - idx;
      if (remainingCount <= ROWS_ON_FINAL_PAGE) {
        rowPages.push(allMemoRows.slice(idx));
        break;
      }
      rowPages.push(allMemoRows.slice(idx, idx + ROWS_PER_CONT_PAGE));
      idx += ROWS_PER_CONT_PAGE;
    }
  }
  if (rowPages.length === 0) rowPages.push([]);

  // Original Signature Palette on Crisp Pure White Paper
  const CRIMSON = '#991b1b';
  const EMERALD = '#047857';
  const SKY = '#075985';
  const INDIGO = '#312e81';
  const INK_DEEP = '#0f172a';
  const BORDER_RED = '#b91c1c';

  for (let pIdx = 0; pIdx < rowPages.length; pIdx++) {
    const pageRows = rowPages[pIdx];
    const isLastPage = pIdx === rowPages.length - 1;

    // Pure bright white paper background
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);

    // ---------------------------------------------------------
    // 1. 2-COLUMN SPLIT MASTHEAD (Cash Memo Layout + Original Colors)
    // ---------------------------------------------------------
    const TOP_Y = 58;
    const LEFT_W = 1040;
    const DIVIDER_X = MX + LEFT_W;
    const RIGHT_X = DIVIDER_X + 26;
    const RIGHT_W = PAGE_W - MX - RIGHT_X;

    // Vertical divider line between left shop title and right Cash Memo block
    ctx.strokeStyle = CRIMSON;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(DIVIDER_X, TOP_Y);
    ctx.lineTo(DIVIDER_X, TOP_Y + 216);
    ctx.stroke();

    // Left Column: Royal Crimson Shop Name, Dark Tagline, Sky/Crimson Pill Address
    const leftCenterX = MX + LEFT_W / 2 - 10;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = CRIMSON;
    ctx.font = `800 72px ${BN_DISPLAY_FONT}`;
    ctx.fillText(fitText(ctx, effShopName, LEFT_W - 28), leftCenterX, TOP_Y + 2);

    if (effShopTagline?.trim()) {
      ctx.fillStyle = '#1e293b';
      ctx.font = `600 25px ${BN_FONT}`;
      ctx.fillText(fitText(ctx, effShopTagline.trim(), LEFT_W - 24), leftCenterX, TOP_Y + 94);
    }

    if (effShopAddress?.trim()) {
      ctx.font = `700 25px ${BN_FONT}`;
      const addrText = fitText(ctx, effShopAddress.trim(), LEFT_W - 110);
      const addrPillW = Math.min(LEFT_W - 60, ctx.measureText(addrText).width + 64);
      const addrPillH = 48;
      const addrPillX = leftCenterX - addrPillW / 2;
      const addrPillY = TOP_Y + 136;
      drawRoundedBox(ctx, addrPillX, addrPillY, addrPillW, addrPillH, 24, SKY);
      ctx.fillStyle = '#ffffff';
      ctx.textBaseline = 'middle';
      ctx.fillText(addrText, leftCenterX, addrPillY + addrPillH / 2 + 1);
    }

    // Right Column: Royal Crimson Badge, Emerald Proprietor, Phone icon + numbers
    const rightCenterX = RIGHT_X + RIGHT_W / 2;
    const badgeW = Math.min(RIGHT_W - 12, Math.max(248, effBadgeTitle.length * 18 + 64));
    const badgeH = 48;
    drawRoundedBox(ctx, rightCenterX - badgeW / 2, TOP_Y + 4, badgeW, badgeH, 10, CRIMSON);
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 27px ${BN_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(fitText(ctx, effBadgeTitle, badgeW - 20), rightCenterX, TOP_Y + 29);

    if (effShopProprietor?.trim()) {
      ctx.fillStyle = '#065f46';
      ctx.font = `700 30px ${BN_FONT}`;
      ctx.textBaseline = 'top';
      ctx.fillText(fitText(ctx, effShopProprietor.trim(), RIGHT_W), rightCenterX, TOP_Y + 68);
    }

    if (shopPhones.length > 0) {
      const phoneStartY = TOP_Y + 118;
      const iconR = 20;
      const iconCx = RIGHT_X + 46;
      const iconCy = phoneStartY + (shopPhones.length > 1 ? 30 : 16);
      ctx.fillStyle = EMERALD;
      ctx.beginPath();
      ctx.arc(iconCx, iconCy, iconR, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.font = `700 22px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('☎', iconCx, iconCy + 1);

      ctx.fillStyle = INK_DEEP;
      ctx.font = `800 31px ${BN_FONT}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      shopPhones.slice(0, 2).forEach((ph, idx) => {
        ctx.fillText(
          fitText(ctx, formatNumberText(ph, fmt), RIGHT_W - 84),
          iconCx + 32,
          phoneStartY + idx * 38
        );
      });
    }

    // ---------------------------------------------------------
    // 2. META ROW: ক্রমিক নং + Colorful Vector Materials + Dotted তারিখ
    // ---------------------------------------------------------
    const META_Y = TOP_Y + 236;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#334155';
    ctx.font = `700 25px ${BN_FONT}`;
    ctx.fillText('ক্রমিক নং:', MX + 6, META_Y + 42);

    ctx.fillStyle = CRIMSON;
    ctx.font = `800 38px ${BN_FONT}`;
    ctx.fillText(fitText(ctx, formatNumberText(effSerialNoText, fmt), 260), MX + 150, META_Y + 42);

    // Center construction materials colorful vector emblem
    drawMaterialsEmblem(ctx, PAGE_W / 2 - 220, META_Y - 12, 410, 96, 1);

    // Right date with dotted underline
    const dateLabelX = PAGE_W - MX - 380;
    ctx.fillStyle = '#334155';
    ctx.font = `700 26px ${BN_FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText('তারিখ :', dateLabelX, META_Y + 42);

    ctx.fillStyle = INK_DEEP;
    ctx.font = `700 28px ${BN_FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(fitText(ctx, formatNumberText(effDateLabel, fmt), 275), dateLabelX + 232, META_Y + 34);

    ctx.save();
    ctx.setLineDash([4, 6]);
    ctx.strokeStyle = BORDER_RED;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(dateLabelX + 94, META_Y + 54);
    ctx.lineTo(PAGE_W - MX - 6, META_Y + 54);
    ctx.stroke();
    ctx.restore();

    // ---------------------------------------------------------
    // 3. TWO ROUNDED PILL-TAGGED BUYER BARS (Pure White + Crimson Pill)
    // ---------------------------------------------------------
    const BAR_H = 62;
    const BAR1_Y = META_Y + 96;
    const BAR2_Y = BAR1_Y + BAR_H + 14;
    const TAG_W = 224;

    // Bar 1: ক্রেতার নাম :
    drawRoundedBox(ctx, MX, BAR1_Y, CW, BAR_H, BAR_H / 2, '#ffffff', CRIMSON, 2.4);
    drawRoundedBox(ctx, MX, BAR1_Y, TAG_W, BAR_H, BAR_H / 2, CRIMSON);
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 27px ${BN_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('ক্রেতার নাম :', MX + TAG_W / 2, BAR1_Y + BAR_H / 2 + 1);

    ctx.fillStyle = INK_DEEP;
    ctx.font = `700 30px ${BN_FONT}`;
    ctx.textAlign = 'left';
    const maxNameW = effCustomerMobile ? CW - TAG_W - 390 : CW - TAG_W - 44;
    ctx.fillText(fitText(ctx, effCustomerName, maxNameW), MX + TAG_W + 24, BAR1_Y + BAR_H / 2 + 1);

    if (effCustomerMobile) {
      ctx.fillStyle = EMERALD;
      ctx.font = `700 24px ${BN_FONT}`;
      ctx.textAlign = 'right';
      ctx.fillText(
        `মোবাইল: ${formatNumberText(effCustomerMobile, fmt)}`,
        PAGE_W - MX - 26,
        BAR1_Y + BAR_H / 2 + 1
      );
    }

    // Bar 2: ঠিকানা :
    drawRoundedBox(ctx, MX, BAR2_Y, CW, BAR_H, BAR_H / 2, '#ffffff', CRIMSON, 2.4);
    drawRoundedBox(ctx, MX, BAR2_Y, TAG_W, BAR_H, BAR_H / 2, CRIMSON);
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 27px ${BN_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('ঠিকানা :', MX + TAG_W / 2, BAR2_Y + BAR_H / 2 + 1);

    ctx.fillStyle = '#1e293b';
    ctx.font = `600 27px ${BN_FONT}`;
    ctx.textAlign = 'left';
    const maxAddrW = effCustomerPageNo || rowPages.length > 1 ? CW - TAG_W - 390 : CW - TAG_W - 44;
    ctx.fillText(
      fitText(ctx, effCustomerAddress || '—', maxAddrW),
      MX + TAG_W + 24,
      BAR2_Y + BAR_H / 2 + 1
    );

    const rightBar2Meta = [
      effCustomerPageNo ? `পৃষ্ঠা: ${formatNumberText(effCustomerPageNo, fmt)}` : '',
      rowPages.length > 1
        ? `পাতা ${formatNumberText(pIdx + 1, fmt)}/${formatNumberText(rowPages.length, fmt)}`
        : '',
    ]
      .filter(Boolean)
      .join('  ·  ');
    if (rightBar2Meta) {
      ctx.fillStyle = SKY;
      ctx.font = `700 23px ${BN_FONT}`;
      ctx.textAlign = 'right';
      ctx.fillText(rightBar2Meta, PAGE_W - MX - 26, BAR2_Y + BAR_H / 2 + 1);
    }

    // ---------------------------------------------------------
    // 4. 4-COLUMN ROUNDED CASH MEMO TABLE (Crisp White Columns + Colored Headers)
    // ---------------------------------------------------------
    const HEAD_Y = BAR2_Y + BAR_H + 18;
    const HEAD_H = 58;
    const HEAD_DEFS = [
      { label: 'বিবরণ', bg: CRIMSON },
      { label: 'পরিমাণ', bg: EMERALD },
      { label: 'দর', bg: SKY },
      { label: 'টাকা', bg: INDIGO },
    ] as const;

    HEAD_DEFS.forEach((hd, idx) => {
      drawRoundedBox(
        ctx,
        COL_X[idx],
        HEAD_Y,
        COL_W[idx],
        HEAD_H,
        HEAD_H / 2,
        hd.bg,
        hd.bg,
        2.2
      );
      ctx.fillStyle = '#ffffff';
      ctx.font = `700 27px ${BN_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(hd.label, COL_X[idx] + COL_W[idx] / 2, HEAD_Y + HEAD_H / 2 + 1);
    });

    const BODY_Y = HEAD_Y + HEAD_H + 12;
    const WORDS_BAR_Y = hasPayAccounts ? PAGE_H - 304 : PAGE_H - 250;
    const BODY_H = WORDS_BAR_Y - BODY_Y - 20;

    // Draw the 4 tall rounded pure-white vertical column boxes
    const COL_BORDERS = [CRIMSON, EMERALD, SKY, INDIGO] as const;
    COL_X.forEach((cx, idx) => {
      drawRoundedBox(
        ctx,
        cx,
        BODY_Y,
        COL_W[idx],
        BODY_H,
        26,
        '#ffffff',
        COL_BORDERS[idx],
        2.2
      );
    });

    // Subtle center watermark inside the বিবরণ box
    const wmCenterX = COL_X[0] + COL_W[0] / 2;
    const wmCenterY = BODY_Y + BODY_H * 0.48;
    drawMaterialsEmblem(ctx, wmCenterX - 210, wmCenterY - 88, 420, 102, 0.08);
    ctx.save();
    ctx.globalAlpha = 0.06;
    ctx.fillStyle = CRIMSON;
    ctx.font = `800 44px ${BN_DISPLAY_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(fitText(ctx, effShopName, COL_W[0] - 80), wmCenterX, wmCenterY + 26);
    ctx.restore();

    // Precompute bottom summary & footnote heights on last page
    const summaryRows: Array<{
      label: string;
      pillBg: string;
      valBg: string;
      valBorder: string;
      value: string;
      color: string;
    }> = [];

    if (loggedDueTotal > 0 && openingDue > 0) {
      summaryRows.push({
        label: 'বর্তমান বিল',
        pillBg: '#475569',
        valBg: '#f8fafc',
        valBorder: '#475569',
        value: formatAmount(loggedDueTotal, fmt),
        color: '#0f172a',
      });
    }
    if (openingDue > 0) {
      summaryRows.push({
        label: 'সাবেক',
        pillBg: SKY,
        valBg: '#f0f9ff',
        valBorder: SKY,
        value: formatAmount(openingDue, fmt),
        color: SKY,
      });
    }
    summaryRows.push(
      {
        label: 'সর্বমোট',
        pillBg: INDIGO,
        valBg: '#eef2ff',
        valBorder: INDIGO,
        value: formatAmount(effTotalDue, fmt),
        color: '#1e1b4b',
      },
      {
        label: 'জমা / অগ্রিম',
        pillBg: EMERALD,
        valBg: '#ecfdf5',
        valBorder: EMERALD,
        value: formatAmount(totalPaid, fmt),
        color: '#065f46',
      },
      {
        label: 'অবশিষ্ট বাকি',
        pillBg: remaining > 0 ? CRIMSON : EMERALD,
        valBg: remaining > 0 ? '#fff1f2' : '#ecfdf5',
        valBorder: remaining > 0 ? CRIMSON : EMERALD,
        value: formatAmount(remaining, fmt),
        color: remaining > 0 ? '#b91c1c' : '#065f46',
      }
    );

    const SUMMARY_PILL_H = 54;
    const SUMMARY_GAP = 8;
    const SUMMARY_START_Y =
      BODY_Y +
      BODY_H -
      (SUMMARY_PILL_H * summaryRows.length + SUMMARY_GAP * (summaryRows.length - 1)) -
      10;

    const footLines: Array<{ text: string; color: string; bold: boolean }> = [];
    if (isLastPage) {
      if (hasMatSummary && overrides?.materialSummaryLines) {
        const summaryChunks = overrides.materialSummaryLines.map((m) =>
          m.quantitySummary
            ? `${m.material} (${formatNumberText(m.quantitySummary, fmt)}) ৳${formatAmount(m.totalAmount, fmt)}`
            : `${m.material} ৳${formatAmount(m.totalAmount, fmt)}`
        );
        // Group 2 items per line so every material stays legible inside বিবরণ box
        for (let i = 0; i < summaryChunks.length; i += 2) {
          const prefix = i === 0 ? 'মালামাল মোট: ' : '   ';
          footLines.push({
            text: `${prefix}${summaryChunks.slice(i, i + 2).join('  ·  ')}`,
            color: INDIGO,
            bold: true,
          });
        }
      }
      if (extraChargeTotal > 0 && materialsOnlyTotal > 0) {
        footLines.push({
          text: `মালের দাম: ৳${formatAmount(materialsOnlyTotal, fmt)}  +  গাড়ি ভাড়া ও লেবার: ৳${formatAmount(extraChargeTotal, fmt)}  =  বর্তমান বিল: ৳${formatAmount(loggedDueTotal, fmt)}`,
          color: SKY,
          bold: true,
        });
      }
      if (returnTotal > 0 || discountTotal > 0) {
        const adjParts = [
          returnTotal > 0 ? `মাল ফেরত −৳${formatAmount(returnTotal, fmt)}` : '',
          discountTotal > 0 ? `ছাড়/মওকুফ −৳${formatAmount(discountTotal, fmt)}` : '',
        ].filter(Boolean);
        footLines.push({
          text: `হিসাব সমন্বয়: ${adjParts.join('  ·  ')}`,
          color: CRIMSON,
          bold: true,
        });
      }
      if (showPaymentHistory && totalPaid > 0) {
        if (overrides?.totalPaidOverride !== undefined) {
          footLines.push({
            text: `মোট জমা / অগ্রিম: ৳${formatAmount(totalPaid, fmt)}`,
            color: EMERALD,
            bold: true,
          });
        } else {
          const parts = [
            customer.cashPaid > 0 ? `নগদ ৳${formatAmount(customer.cashPaid, fmt)}` : '',
            customer.bankPaid > 0 ? `ব্যাংক/বিকাশ ৳${formatAmount(customer.bankPaid, fmt)}` : '',
          ].filter(Boolean);
          footLines.push({
            text: `জমা হিসাব: ${parts.join('  ·  ')}`,
            color: EMERALD,
            bold: true,
          });
        }
      }
      if (showPaymentHistory) {
        paymentTxs.slice(-3).forEach((p) => {
          const kind = p.type === 'cash' ? 'নগদ' : 'ব্যাংক';
          const notePart = p.note ? ` — ${p.note}` : '';
          footLines.push({
            text: `• ${formatNumberText(p.dateStr, fmt)} (${kind}): ৳${formatAmount(p.amount, fmt)}${notePart}`,
            color: '#334155',
            bold: false,
          });
        });
      }
      if (effNote.trim()) {
        footLines.push({
          text: `মন্তব্য: ${effNote.trim()}`,
          color: '#78350f',
          bold: false,
        });
      }
    }
    const footH = footLines.length > 0 ? Math.max(88, footLines.length * 33 + 28) : 0;
    const footY = footH > 0 ? BODY_Y + BODY_H - footH - 12 : BODY_Y + BODY_H - 16;

    // Render subtle alternating row fills + horizontal divider lines cleanly across all 4 columns
    const ROW_H = 62;
    const ROW_START_Y = BODY_Y + 12;
    const pageOffset = pIdx * ROWS_PER_CONT_PAGE;

    for (let sIdx = 0; sIdx < pageRows.length; sIdx++) {
      const ry = ROW_START_Y + sIdx * ROW_H;
      const rowData = pageRows[sIdx];
      if (rowData.isExtra || sIdx % 2 === 1) {
        const rowBg = rowData.isExtra ? '#f0f9ff' : '#f8fafc';
        COL_X.forEach((cx, cIdx) => {
          ctx.fillStyle = rowBg;
          ctx.fillRect(cx + 3, ry + 2, COL_W[cIdx] - 6, ROW_H - 3);
        });
      }
      const lineY = ROW_START_Y + (sIdx + 1) * ROW_H;
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.6;
      COL_X.forEach((cx, cIdx) => {
        ctx.beginPath();
        ctx.moveTo(cx + 2, lineY);
        ctx.lineTo(cx + COL_W[cIdx] - 2, lineY);
        ctx.stroke();
      });
    }

    // Render Memo Item Rows cleanly inside the ruled lines
    pageRows.forEach((row, rIdx) => {
      const ry = ROW_START_Y + rIdx * ROW_H;
      const serialItemNo = pageOffset + rIdx + 1;
      const prefixLabel = `${formatNumberText(serialItemNo, fmt)}. ${row.description}`;

      // Col 0: বিবরণ (Serial + Item/Brand on left, subtle date on right)
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = row.isExtra ? SKY : INK_DEEP;
      ctx.font = `700 24px ${BN_FONT}`;
      const maxDescW = row.dateStr ? COL_W[0] - 185 : COL_W[0] - 44;
      ctx.fillText(fitText(ctx, prefixLabel, maxDescW), COL_X[0] + 20, ry + ROW_H / 2 + 1);

      if (row.dateStr) {
        ctx.textAlign = 'right';
        ctx.fillStyle = '#64748b';
        ctx.font = `600 19px ${BN_FONT}`;
        ctx.fillText(row.dateStr, COL_X[0] + COL_W[0] - 18, ry + ROW_H / 2 + 1);
      }

      // Col 1: পরিমাণ
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#065f46';
      drawCellText(
        ctx,
        row.quantity,
        COL_X[1] + COL_W[1] / 2,
        ry + ROW_H / 2,
        COL_W[1] - 20,
        '700',
        22,
        true
      );

      // Col 2: দর
      ctx.textAlign = 'center';
      ctx.fillStyle = SKY;
      drawCellText(
        ctx,
        row.rate,
        COL_X[2] + COL_W[2] / 2,
        ry + ROW_H / 2,
        COL_W[2] - 20,
        '700',
        22,
        false
      );

      // Col 3: টাকা
      ctx.textAlign = 'right';
      ctx.fillStyle = '#1e1b4b';
      drawCellText(
        ctx,
        formatAmount(row.amount, fmt),
        COL_X[3] + COL_W[3] - 22,
        ry + ROW_H / 2,
        COL_W[3] - 36,
        '700',
        25,
        false
      );
    });

    // Bottom of Final Page: Deposit & Charge Breakdown Card inside বিবরণ + Structured Summary Stack
    if (isLastPage) {
      if (footLines.length > 0) {
        drawRoundedBox(
          ctx,
          COL_X[0] + 12,
          footY,
          COL_W[0] - 24,
          footH,
          16,
          '#f8fafc',
          '#cbd5e1',
          1.6
        );

        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        footLines.forEach((line, lIdx) => {
          ctx.fillStyle = line.color;
          ctx.font = `${line.bold ? '700' : '600'} 20px ${BN_FONT}`;
          ctx.fillText(
            fitText(ctx, line.text, COL_W[0] - 56),
            COL_X[0] + 28,
            footY + 14 + lIdx * 33
          );
        });
      }

      summaryRows.forEach((item, sIdx) => {
        const sy = SUMMARY_START_Y + sIdx * (SUMMARY_PILL_H + SUMMARY_GAP);

        drawRoundedBox(
          ctx,
          COL_X[2] + 6,
          sy,
          COL_W[2] - 12,
          SUMMARY_PILL_H,
          SUMMARY_PILL_H / 2,
          item.pillBg
        );
        ctx.fillStyle = '#ffffff';
        ctx.font = `700 22px ${BN_FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(
          fitText(ctx, item.label, COL_W[2] - 24),
          COL_X[2] + COL_W[2] / 2,
          sy + SUMMARY_PILL_H / 2 + 1
        );

        drawRoundedBox(
          ctx,
          COL_X[3] + 6,
          sy,
          COL_W[3] - 12,
          SUMMARY_PILL_H,
          SUMMARY_PILL_H / 2,
          item.valBg,
          item.valBorder,
          2.2
        );
        ctx.fillStyle = item.color;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        drawCellText(
          ctx,
          item.value,
          COL_X[3] + COL_W[3] - 24,
          sy + SUMMARY_PILL_H / 2,
          COL_W[3] - 48,
          '700',
          26,
          false
        );
      });
    } else {
      ctx.fillStyle = CRIMSON;
      ctx.font = `700 22px ${BN_FONT}`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillText('পরবর্তী পাতায় চলমান →', COL_X[3] + COL_W[3] - 18, BODY_Y + BODY_H - 18);
    }

    // ---------------------------------------------------------
    // 5. FULL-WIDTH ROUNDED কথায় : BAR + OPTIONAL PAYMENT ACCOUNTS
    // ---------------------------------------------------------
    const WORDS_BAR_H = 60;
    drawRoundedBox(
      ctx,
      MX,
      WORDS_BAR_Y,
      CW,
      WORDS_BAR_H,
      WORDS_BAR_H / 2,
      '#fef2f2',
      CRIMSON,
      2.4
    );
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = CRIMSON;
    ctx.font = `700 26px ${BN_FONT}`;
    ctx.fillText('কথায় :', MX + 28, WORDS_BAR_Y + WORDS_BAR_H / 2 + 1);

    ctx.fillStyle = INK_DEEP;
    ctx.font = `600 25px ${BN_FONT}`;
    ctx.fillText(
      fitText(ctx, isLastPage ? amountWordsText : 'পরবর্তী পাতায় সর্বমোট হিসাব দেখুন।', CW - 165),
      MX + 132,
      WORDS_BAR_Y + WORDS_BAR_H / 2 + 1
    );

    if (hasPayAccounts) {
      const PAY_BAR_Y = WORDS_BAR_Y + WORDS_BAR_H + 10;
      const PAY_BAR_H = 44;
      drawRoundedBox(ctx, MX, PAY_BAR_Y, CW, PAY_BAR_H, 14, '#ecfdf5', '#a7f3d0', 1.8);
      ctx.fillStyle = '#065f46';
      ctx.font = `700 21px ${BN_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        fitText(ctx, payAccountParts.join('   ·   '), CW - 40),
        PAGE_W / 2,
        PAY_BAR_Y + PAY_BAR_H / 2 + 1
      );
    }

    // ---------------------------------------------------------
    // 6. 3-COLUMN SIGNATURE FOOTER BAR (With “নামায কায়েম করুন”)
    // ---------------------------------------------------------
    const SIG_LINE_Y = PAGE_H - 110;
    drawOwnerSignature(ctx, PAGE_W - MX - 200, SIG_LINE_Y - 4, 224, 74);

    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(MX + 60, SIG_LINE_Y);
    ctx.lineTo(MX + 340, SIG_LINE_Y);
    ctx.moveTo(PAGE_W - MX - 340, SIG_LINE_Y);
    ctx.lineTo(PAGE_W - MX - 60, SIG_LINE_Y);
    ctx.stroke();

    ctx.textBaseline = 'top';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#334155';
    ctx.font = `700 26px ${BN_FONT}`;
    ctx.fillText('ক্রেতার স্বাক্ষর', MX + 200, SIG_LINE_Y + 12);
    ctx.fillText('বিক্রেতার স্বাক্ষর', PAGE_W - MX - 200, SIG_LINE_Y + 12);

    if (effFooterMotto.trim()) {
      ctx.fillStyle = EMERALD;
      ctx.font = `800 30px ${BN_DISPLAY_FONT}`;
      ctx.fillText(fitText(ctx, effFooterMotto.trim(), 540), PAGE_W / 2, SIG_LINE_Y + 4);
    }

    if (pIdx > 0) pdf.addPage();
    pdf.addImage(canvas.toDataURL('image/jpeg', 0.86), 'JPEG', 0, 0, pdfW, pdfH);
  }

  const blob = pdf.output('blob');
  const safeSerial = String(customer.serialNo).padStart(2, '0');
  const fileName = `Cash_Memo_${safeSerial}.pdf`;
  const url = triggerPdfDownload(blob, fileName);

  return { blob, url, fileName };
}

/**
 * Generates an official A4 Cash Memo or Delivery Challan PDF with vehicle/driver
 * logistics and 3 signature lines (ড্রাইভার, ক্রেতা/রিসিভার, বিক্রেতা).
 */
export async function generateCashMemoOrChallanPdf(options: {
  memo: CashMemo;
  shop: ShopProfile;
  overrides?: CashMemoChallanPdfOverrides;
}): Promise<GeneratedPdfResult> {
  await ensurePdfFontsLoaded();

  const { memo, shop, overrides } = options;
  const fmt = shop.numeralFormat;
  const isChallan = memo.docType === 'challan';

  const resolvedShopName = (overrides?.shopName ?? shop.shopName).trim() || shop.shopName;
  const resolvedShopTagline = (overrides?.shopTagline ?? shop.shopTagline ?? '').trim();
  const resolvedShopAddress = (overrides?.shopAddress ?? shop.shopAddress ?? '').trim();
  const resolvedShopProprietor = (overrides?.shopProprietor ?? shop.shopProprietor ?? '').trim();
  const resolvedShopPhone = (overrides?.shopPhone ?? shop.shopPhone ?? '').trim();
  const resolvedBadgeTitle =
    (overrides?.badgeTitle ?? '').trim() || (isChallan ? 'ডেলিভারি চালান' : 'নগদ ক্যাশ মেমো');
  const resolvedMemoNo = (overrides?.memoNo ?? memo.memoNo).trim() || memo.memoNo;
  const resolvedDateStr = (overrides?.dateStr ?? memo.dateStr).trim() || memo.dateStr;
  const resolvedCustomerName = (overrides?.customerName ?? memo.customerName).trim() || memo.customerName;
  const resolvedCustomerMobile = (overrides?.customerMobile ?? memo.customerMobile ?? '').trim();
  const resolvedCustomerAddress = (overrides?.customerAddress ?? memo.customerAddress ?? '').trim();
  const resolvedVehicleNo = (overrides?.vehicleNo ?? memo.vehicleNo ?? '').trim();
  const resolvedDriverName = (overrides?.driverName ?? memo.driverName ?? '').trim();
  const resolvedDriverMobile = (overrides?.driverMobile ?? memo.driverMobile ?? '').trim();
  const resolvedNote = (overrides?.note ?? memo.note ?? '').trim();
  const resolvedFooterMotto = (overrides?.footerMotto ?? '').trim() || '“নামায কায়েম করুন”';

  const PAGE_W = 1654;
  const PAGE_H = 2339;
  const MX = 64;
  const CW = PAGE_W - MX * 2;

  const CRIMSON = '#991b1b';
  const EMERALD = '#047857';
  const SKY = '#075985';
  const INDIGO = '#312e81';
  const INK_DEEP = '#0f172a';
  const PRIMARY = isChallan ? SKY : CRIMSON;

  const canvas = document.createElement('canvas');
  canvas.width = PAGE_W;
  canvas.height = PAGE_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('ক্যানভাস চালু করা যায়নি।');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, PAGE_W, PAGE_H);

  const shopPhones = resolvedShopPhone
    .split(/[,/]+/)
    .map((p) => p.trim())
    .filter(Boolean);

  // 1. 2-Column Masthead
  const TOP_Y = 58;
  const LEFT_W = 1040;
  const DIVIDER_X = MX + LEFT_W;
  const RIGHT_X = DIVIDER_X + 26;
  const RIGHT_W = PAGE_W - MX - RIGHT_X;

  ctx.strokeStyle = PRIMARY;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(DIVIDER_X, TOP_Y);
  ctx.lineTo(DIVIDER_X, TOP_Y + 216);
  ctx.stroke();

  const leftCenterX = MX + LEFT_W / 2 - 10;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = CRIMSON;
  ctx.font = `800 72px ${BN_DISPLAY_FONT}`;
  ctx.fillText(fitText(ctx, resolvedShopName, LEFT_W - 28), leftCenterX, TOP_Y + 2);

  if (resolvedShopTagline) {
    ctx.fillStyle = '#1e293b';
    ctx.font = `600 25px ${BN_FONT}`;
    ctx.fillText(fitText(ctx, resolvedShopTagline, LEFT_W - 24), leftCenterX, TOP_Y + 94);
  }

  if (resolvedShopAddress) {
    ctx.font = `700 25px ${BN_FONT}`;
    const addrText = fitText(ctx, resolvedShopAddress, LEFT_W - 110);
    const addrPillW = Math.min(LEFT_W - 60, ctx.measureText(addrText).width + 64);
    const addrPillH = 48;
    drawRoundedBox(ctx, leftCenterX - addrPillW / 2, TOP_Y + 136, addrPillW, addrPillH, 24, SKY);
    ctx.fillStyle = '#ffffff';
    ctx.textBaseline = 'middle';
    ctx.fillText(addrText, leftCenterX, TOP_Y + 136 + addrPillH / 2 + 1);
  }

  const rightCenterX = RIGHT_X + RIGHT_W / 2;
  const badgeW = 300;
  const badgeH = 48;
  drawRoundedBox(ctx, rightCenterX - badgeW / 2, TOP_Y + 4, badgeW, badgeH, 10, PRIMARY);
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 27px ${BN_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(fitText(ctx, resolvedBadgeTitle, badgeW - 20), rightCenterX, TOP_Y + 29);

  if (resolvedShopProprietor) {
    ctx.fillStyle = '#065f46';
    ctx.font = `700 30px ${BN_FONT}`;
    ctx.textBaseline = 'top';
    ctx.fillText(fitText(ctx, resolvedShopProprietor, RIGHT_W), rightCenterX, TOP_Y + 68);
  }

  if (shopPhones.length > 0) {
    const phoneStartY = TOP_Y + 118;
    const iconCx = RIGHT_X + 46;
    const iconCy = phoneStartY + (shopPhones.length > 1 ? 30 : 16);
    ctx.fillStyle = EMERALD;
    ctx.beginPath();
    ctx.arc(iconCx, iconCy, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 22px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('☎', iconCx, iconCy + 1);

    ctx.fillStyle = INK_DEEP;
    ctx.font = `800 31px ${BN_FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    shopPhones.slice(0, 2).forEach((ph, idx) => {
      ctx.fillText(
        fitText(ctx, formatNumberText(ph, fmt), RIGHT_W - 84),
        iconCx + 32,
        phoneStartY + idx * 38
      );
    });
  }

  // 2. Meta Row
  const META_Y = TOP_Y + 236;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#334155';
  ctx.font = `700 25px ${BN_FONT}`;
  ctx.fillText(isChallan ? 'চালান নং:' : 'মেমো নং:', MX + 6, META_Y + 42);
  ctx.fillStyle = PRIMARY;
  ctx.font = `800 36px ${BN_FONT}`;
  ctx.fillText(formatNumberText(resolvedMemoNo, fmt), MX + 145, META_Y + 42);

  drawMaterialsEmblem(ctx, PAGE_W / 2 - 220, META_Y - 12, 410, 96, 1);

  const dateLabelX = PAGE_W - MX - 380;
  ctx.fillStyle = '#334155';
  ctx.font = `700 26px ${BN_FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText('তারিখ :', dateLabelX, META_Y + 42);
  ctx.fillStyle = INK_DEEP;
  ctx.font = `700 28px ${BN_FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(formatNumberText(resolvedDateStr, fmt), dateLabelX + 232, META_Y + 34);
  ctx.save();
  ctx.setLineDash([4, 6]);
  ctx.strokeStyle = PRIMARY;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(dateLabelX + 94, META_Y + 54);
  ctx.lineTo(PAGE_W - MX - 6, META_Y + 54);
  ctx.stroke();
  ctx.restore();

  // 3. Buyer & Delivery Transport Bars
  const BAR_H = 58;
  const BAR1_Y = META_Y + 96;
  const BAR2_Y = BAR1_Y + BAR_H + 12;
  const hasTransport = Boolean(resolvedVehicleNo || resolvedDriverName || resolvedDriverMobile);
  const BAR3_Y = BAR2_Y + BAR_H + 12;
  const TAG_W = 224;

  // Bar 1: ক্রেতার নাম
  drawRoundedBox(ctx, MX, BAR1_Y, CW, BAR_H, BAR_H / 2, '#ffffff', PRIMARY, 2.2);
  drawRoundedBox(ctx, MX, BAR1_Y, TAG_W, BAR_H, BAR_H / 2, PRIMARY);
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 26px ${BN_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('ক্রেতার নাম :', MX + TAG_W / 2, BAR1_Y + BAR_H / 2 + 1);

  ctx.fillStyle = INK_DEEP;
  ctx.font = `700 28px ${BN_FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText(fitText(ctx, resolvedCustomerName, CW - TAG_W - 380), MX + TAG_W + 24, BAR1_Y + BAR_H / 2 + 1);
  if (resolvedCustomerMobile) {
    ctx.fillStyle = EMERALD;
    ctx.font = `700 24px ${BN_FONT}`;
    ctx.textAlign = 'right';
    ctx.fillText(`মোবাইল: ${formatNumberText(resolvedCustomerMobile, fmt)}`, PAGE_W - MX - 26, BAR1_Y + BAR_H / 2 + 1);
  }

  // Bar 2: ঠিকানা / সাইট
  drawRoundedBox(ctx, MX, BAR2_Y, CW, BAR_H, BAR_H / 2, '#ffffff', PRIMARY, 2.2);
  drawRoundedBox(ctx, MX, BAR2_Y, TAG_W, BAR_H, BAR_H / 2, PRIMARY);
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 26px ${BN_FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(isChallan ? 'সাইট / ঠিকানা :' : 'ঠিকানা :', MX + TAG_W / 2, BAR2_Y + BAR_H / 2 + 1);
  ctx.fillStyle = '#1e293b';
  ctx.font = `600 26px ${BN_FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText(fitText(ctx, resolvedCustomerAddress || '—', CW - TAG_W - 280), MX + TAG_W + 24, BAR2_Y + BAR_H / 2 + 1);

  const payTag =
    memo.paymentMethod === 'cash'
      ? 'নগদ পরিশোধ'
      : memo.paymentMethod === 'bank'
      ? 'ব্যাংক / বিকাশ'
      : 'বাকি চালান';
  ctx.fillStyle = memo.paymentMethod === 'due' ? CRIMSON : EMERALD;
  ctx.font = `700 23px ${BN_FONT}`;
  ctx.textAlign = 'right';
  ctx.fillText(payTag, PAGE_W - MX - 26, BAR2_Y + BAR_H / 2 + 1);

  // Bar 3: পরিবহন ও ড্রাইভার তথ্য (if present or challan)
  if (hasTransport || isChallan) {
    drawRoundedBox(ctx, MX, BAR3_Y, CW, BAR_H, BAR_H / 2, '#f0f9ff', SKY, 2.2);
    drawRoundedBox(ctx, MX, BAR3_Y, TAG_W, BAR_H, BAR_H / 2, SKY);
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 24px ${BN_FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('গাড়ি ও ড্রাইভার :', MX + TAG_W / 2, BAR3_Y + BAR_H / 2 + 1);

    const transportSummary = [
      resolvedVehicleNo ? `গাড়ি নং: ${resolvedVehicleNo}` : '',
      resolvedDriverName ? `ড্রাইভার: ${resolvedDriverName}` : '',
      resolvedDriverMobile ? `ফোন: ${formatNumberText(resolvedDriverMobile, fmt)}` : '',
    ]
      .filter(Boolean)
      .join('   ·   ');

    ctx.fillStyle = INK_DEEP;
    ctx.font = `600 24px ${BN_FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText(
      fitText(ctx, transportSummary || 'নিজস্ব পরিবহন / দোকান থেকে ডেলিভারি', CW - TAG_W - 44),
      MX + TAG_W + 24,
      BAR3_Y + BAR_H / 2 + 1
    );
  }

  // 4. 4-Column Table
  const COL_GAP = 10;
  const COL_W = [736, 224, 224, 312] as const;
  const COL_X = [
    MX,
    MX + COL_W[0] + COL_GAP,
    MX + COL_W[0] + COL_W[1] + COL_GAP * 2,
    MX + COL_W[0] + COL_W[1] + COL_W[2] + COL_GAP * 3,
  ] as const;

  const HEAD_Y = (hasTransport || isChallan ? BAR3_Y : BAR2_Y) + BAR_H + 18;
  const HEAD_H = 58;
  const HEAD_DEFS = [
    { label: 'মালামালের বিবরণ', bg: PRIMARY },
    { label: 'পরিমাণ', bg: EMERALD },
    { label: 'দর (৳)', bg: SKY },
    { label: 'মোট টাকা (৳)', bg: INDIGO },
  ] as const;

  HEAD_DEFS.forEach((hd, idx) => {
    drawRoundedBox(ctx, COL_X[idx], HEAD_Y, COL_W[idx], HEAD_H, HEAD_H / 2, hd.bg, hd.bg, 2.2);
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 26px ${BN_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(hd.label, COL_X[idx] + COL_W[idx] / 2, HEAD_Y + HEAD_H / 2 + 1);
  });

  const BODY_Y = HEAD_Y + HEAD_H + 12;
  const WORDS_BAR_Y = PAGE_H - 255;
  const BODY_H = WORDS_BAR_Y - BODY_Y - 20;
  const COL_BORDERS = [PRIMARY, EMERALD, SKY, INDIGO] as const;

  COL_X.forEach((cx, idx) => {
    drawRoundedBox(ctx, cx, BODY_Y, COL_W[idx], BODY_H, 26, '#ffffff', COL_BORDERS[idx], 2.2);
  });

  // Subtle watermark
  const wmCenterX = COL_X[0] + COL_W[0] / 2;
  const wmCenterY = BODY_Y + BODY_H * 0.45;
  drawMaterialsEmblem(ctx, wmCenterX - 210, wmCenterY - 88, 420, 102, 0.08);

  const ROW_H = 62;
  const ROW_START_Y = BODY_Y + 12;

  memo.items.slice(0, 14).forEach((item, rIdx) => {
    const ry = ROW_START_Y + rIdx * ROW_H;
    const isExtra = isExtraChargeMaterial(item.material);
    if (isExtra || rIdx % 2 === 1) {
      const rowBg = isExtra ? '#f0f9ff' : '#f8fafc';
      COL_X.forEach((cx, cIdx) => {
        ctx.fillStyle = rowBg;
        ctx.fillRect(cx + 3, ry + 2, COL_W[cIdx] - 6, ROW_H - 3);
      });
    }
    const lineY = ry + ROW_H;
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.6;
    COL_X.forEach((cx, cIdx) => {
      ctx.beginPath();
      ctx.moveTo(cx + 2, lineY);
      ctx.lineTo(cx + COL_W[cIdx] - 2, lineY);
      ctx.stroke();
    });

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = isExtra ? SKY : INK_DEEP;
    ctx.font = `700 24px ${BN_FONT}`;
    ctx.fillText(
      fitText(ctx, `${formatNumberText(rIdx + 1, fmt)}. ${item.material}`, COL_W[0] - 44),
      COL_X[0] + 22,
      ry + ROW_H / 2 + 1
    );

    const qtyLabel = item.quantity
      ? formatNumberText(item.unit ? `${item.quantity} ${item.unit}` : item.quantity, fmt)
      : '—';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#065f46';
    drawCellText(ctx, qtyLabel, COL_X[1] + COL_W[1] / 2, ry + ROW_H / 2, COL_W[1] - 20, '700', 22, true);

    ctx.textAlign = 'center';
    ctx.fillStyle = SKY;
    drawCellText(
      ctx,
      item.rate > 0 ? formatAmount(item.rate, fmt) : '—',
      COL_X[2] + COL_W[2] / 2,
      ry + ROW_H / 2,
      COL_W[2] - 20,
      '700',
      22,
      false
    );

    ctx.textAlign = 'right';
    ctx.fillStyle = '#1e1b4b';
    drawCellText(
      ctx,
      formatAmount(item.amount, fmt),
      COL_X[3] + COL_W[3] - 22,
      ry + ROW_H / 2,
      COL_W[3] - 36,
      '700',
      25,
      false
    );
  });

  // Totals stack at bottom of table
  const dueLeft = Math.max(0, memo.totalAmount - memo.paidAmount);
  const memoExtraTotal = memo.items
    .filter((i) => isExtraChargeMaterial(i.material))
    .reduce((sum, i) => sum + i.amount, 0);
  const memoMaterialOnly = Math.max(0, memo.totalAmount - memoExtraTotal);
  const summaryRows: Array<{
    label: string;
    pillBg: string;
    valBg: string;
    valBorder: string;
    value: string;
    color: string;
  }> = [];
  if (memoExtraTotal > 0 && memoMaterialOnly > 0) {
    summaryRows.push(
      { label: 'মালের দাম', pillBg: '#475569', valBg: '#f8fafc', valBorder: '#475569', value: formatAmount(memoMaterialOnly, fmt), color: '#0f172a' },
      { label: 'ভাড়া ও লেবার', pillBg: SKY, valBg: '#f0f9ff', valBorder: SKY, value: formatAmount(memoExtraTotal, fmt), color: SKY }
    );
  }
  summaryRows.push(
    { label: 'সর্বমোট বিল', pillBg: INDIGO, valBg: '#eef2ff', valBorder: INDIGO, value: formatAmount(memo.totalAmount, fmt), color: '#1e1b4b' },
    { label: 'জমা / অগ্রিম', pillBg: EMERALD, valBg: '#ecfdf5', valBorder: EMERALD, value: formatAmount(memo.paidAmount, fmt), color: '#065f46' },
    { label: 'অবশিষ্ট বাকি', pillBg: dueLeft > 0 ? CRIMSON : EMERALD, valBg: dueLeft > 0 ? '#fff1f2' : '#ecfdf5', valBorder: dueLeft > 0 ? CRIMSON : EMERALD, value: formatAmount(dueLeft, fmt), color: dueLeft > 0 ? '#b91c1c' : '#065f46' }
  );

  const SUMMARY_PILL_H = 54;
  const SUMMARY_GAP = 8;
  const SUMMARY_START_Y =
    BODY_Y + BODY_H - (SUMMARY_PILL_H * summaryRows.length + SUMMARY_GAP * (summaryRows.length - 1)) - 12;

  if (resolvedNote) {
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = '#334155';
    ctx.font = `600 22px ${BN_FONT}`;
    ctx.fillText(fitText(ctx, `মন্তব্য: ${resolvedNote}`, COL_W[0] - 44), COL_X[0] + 22, BODY_Y + BODY_H - 22);
  }

  summaryRows.forEach((item, sIdx) => {
    const sy = SUMMARY_START_Y + sIdx * (SUMMARY_PILL_H + SUMMARY_GAP);
    drawRoundedBox(ctx, COL_X[2] + 6, sy, COL_W[2] - 12, SUMMARY_PILL_H, SUMMARY_PILL_H / 2, item.pillBg);
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 22px ${BN_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(fitText(ctx, item.label, COL_W[2] - 24), COL_X[2] + COL_W[2] / 2, sy + SUMMARY_PILL_H / 2 + 1);

    drawRoundedBox(ctx, COL_X[3] + 6, sy, COL_W[3] - 12, SUMMARY_PILL_H, SUMMARY_PILL_H / 2, item.valBg, item.valBorder, 2.2);
    ctx.fillStyle = item.color;
    ctx.textAlign = 'right';
    drawCellText(ctx, item.value, COL_X[3] + COL_W[3] - 24, sy + SUMMARY_PILL_H / 2, COL_W[3] - 48, '700', 25, false);
  });

  // 5. Words bar
  const WORDS_BAR_H = 62;
  drawRoundedBox(ctx, MX, WORDS_BAR_Y, CW, WORDS_BAR_H, WORDS_BAR_H / 2, isChallan ? '#f0f9ff' : '#fef2f2', PRIMARY, 2.4);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = PRIMARY;
  ctx.font = `700 26px ${BN_FONT}`;
  ctx.fillText('কথায় :', MX + 28, WORDS_BAR_Y + WORDS_BAR_H / 2 + 1);
  ctx.fillStyle = INK_DEEP;
  ctx.font = `600 25px ${BN_FONT}`;
  ctx.fillText(
    fitText(ctx, `${amountToBengaliWords(memo.totalAmount)} মাত্র।`, CW - 165),
    MX + 132,
    WORDS_BAR_Y + WORDS_BAR_H / 2 + 1
  );

  // 6. 3 Signature lines (ক্রেতা/রিসিভার, ড্রাইভার, বিক্রেতা)
  const SIG_LINE_Y = PAGE_H - 110;
  drawOwnerSignature(ctx, PAGE_W - MX - 190, SIG_LINE_Y - 4, 224, 74);

  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(MX + 40, SIG_LINE_Y);
  ctx.lineTo(MX + 340, SIG_LINE_Y);
  if (isChallan || hasTransport) {
    ctx.moveTo(PAGE_W / 2 - 150, SIG_LINE_Y);
    ctx.lineTo(PAGE_W / 2 + 150, SIG_LINE_Y);
  }
  ctx.moveTo(PAGE_W - MX - 340, SIG_LINE_Y);
  ctx.lineTo(PAGE_W - MX - 40, SIG_LINE_Y);
  ctx.stroke();

  ctx.textBaseline = 'top';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#334155';
  ctx.font = `700 25px ${BN_FONT}`;
  ctx.fillText(isChallan ? 'ক্রেতা / রিসিভারের স্বাক্ষর' : 'ক্রেতার স্বাক্ষর', MX + 190, SIG_LINE_Y + 12);
  if (isChallan || hasTransport) {
    ctx.fillText('ড্রাইভারের স্বাক্ষর', PAGE_W / 2, SIG_LINE_Y + 12);
  } else {
    ctx.fillStyle = EMERALD;
    ctx.font = `800 28px ${BN_DISPLAY_FONT}`;
    ctx.fillText(fitText(ctx, resolvedFooterMotto, 420), PAGE_W / 2, SIG_LINE_Y + 4);
  }
  ctx.fillStyle = '#334155';
  ctx.font = `700 25px ${BN_FONT}`;
  ctx.fillText('বিক্রেতার স্বাক্ষর', PAGE_W - MX - 190, SIG_LINE_Y + 12);

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pdfW = pdf.internal.pageSize.getWidth();
  const pdfH = pdf.internal.pageSize.getHeight();
  pdf.addImage(canvas.toDataURL('image/jpeg', 0.86), 'JPEG', 0, 0, pdfW, pdfH);

  const blob = pdf.output('blob');
  const safeMemo = resolvedMemoNo.replace(/[^\w\u0980-\u09FF.-]+/g, '_');
  const fileName = isChallan ? `Delivery_Challan_${safeMemo}.pdf` : `Cash_Memo_${safeMemo}.pdf`;
  const url = triggerPdfDownload(blob, fileName);

  return { blob, url, fileName };
}

export interface MonthlyProfitLossReportData {
  month: string; // YYYY-MM
  dueSales: number;
  memoSales: number;
  returnsTotal: number;
  discountsTotal: number;
  netRevenue: number;
  estimatedCogs: number;
  grossProfit: number;
  operatingExpenses: number;
  staffPayrollExtra: number;
  totalExpenses: number;
  netProfit: number;
  cashCollected: number;
  bankCollected: number;
  supplierPurchases: number;
  supplierPaid: number;
  expenseCategories: Array<{ category: string; amount: number }>;
}

export async function generateMonthlyProfitLossPdf(options: {
  shop: ShopProfile;
  report: MonthlyProfitLossReportData;
}): Promise<GeneratedPdfResult> {
  await ensurePdfFontsLoaded();

  const { shop, report } = options;
  const fmt = shop.numeralFormat;

  const PAGE_W = 1654;
  const PAGE_H = 2339;
  const MX = 64;
  const CW = PAGE_W - MX * 2;

  const CRIMSON = '#991b1b';
  const EMERALD = '#047857';
  const SKY = '#075985';
  const INDIGO = '#312e81';
  const AMBER = '#b45309';
  const INK_DEEP = '#0f172a';

  const canvas = document.createElement('canvas');
  canvas.width = PAGE_W;
  canvas.height = PAGE_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('ক্যানভাস চালু করা যায়নি।');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, PAGE_W, PAGE_H);

  // Header Banner
  const BANNER_H = 230;
  drawRoundedBox(ctx, MX, 56, CW, BANNER_H, 24, '#fff1f2', CRIMSON, 3);
  ctx.fillStyle = CRIMSON;
  ctx.fillRect(MX, 56, CW, 14);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = CRIMSON;
  ctx.font = `800 58px ${BN_DISPLAY_FONT}`;
  ctx.fillText(fitText(ctx, shop.shopName, CW - 80), PAGE_W / 2, 86);

  ctx.fillStyle = '#1e293b';
  ctx.font = `600 24px ${BN_FONT}`;
  ctx.fillText(
    fitText(
      ctx,
      [shop.shopAddress, shop.shopPhone ? `মোবাইল: ${formatNumberText(shop.shopPhone, fmt)}` : '']
        .filter(Boolean)
        .join('  ·  '),
      CW - 80
    ),
    PAGE_W / 2,
    158
  );

  drawRoundedBox(ctx, PAGE_W / 2 - 260, 206, 520, 52, 26, CRIMSON);
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 25px ${BN_FONT}`;
  ctx.textBaseline = 'middle';
  ctx.fillText(
    `মাসিক নিট লাভ-ক্ষতি রিপোর্ট · ${formatNumberText(report.month, fmt)}`,
    PAGE_W / 2,
    233
  );

  // 4 Top Summary Cards
  const CARD_Y = 318;
  const CARD_GAP = 18;
  const CARD_W = (CW - CARD_GAP * 3) / 4;
  const CARD_H = 160;
  const cards = [
    {
      label: 'নিট বিক্রি (রাজস্ব)',
      val: `৳ ${formatAmount(report.netRevenue, fmt)}`,
      bg: '#f0f9ff',
      border: SKY,
      color: SKY,
    },
    {
      label: 'আনুমানিক ক্রয়মূল্য',
      val: `৳ ${formatAmount(report.estimatedCogs, fmt)}`,
      bg: '#eef2ff',
      border: INDIGO,
      color: INDIGO,
    },
    {
      label: 'দোকান খরচ ও বেতন',
      val: `৳ ${formatAmount(report.totalExpenses, fmt)}`,
      bg: '#fffbeb',
      border: AMBER,
      color: AMBER,
    },
    {
      label: report.netProfit >= 0 ? 'মাসিক নিট লাভ' : 'মাসিক নিট ক্ষতি',
      val: `৳ ${formatAmount(Math.abs(report.netProfit), fmt)}`,
      bg: report.netProfit >= 0 ? '#ecfdf5' : '#fff1f2',
      border: report.netProfit >= 0 ? EMERALD : CRIMSON,
      color: report.netProfit >= 0 ? EMERALD : CRIMSON,
    },
  ];

  cards.forEach((c, idx) => {
    const cx = MX + idx * (CARD_W + CARD_GAP);
    drawRoundedBox(ctx, cx, CARD_Y, CARD_W, CARD_H, 20, c.bg, c.border, 2.4);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#334155';
    ctx.font = `700 22px ${BN_FONT}`;
    ctx.fillText(c.label, cx + CARD_W / 2, CARD_Y + 28);
    ctx.fillStyle = c.color;
    ctx.font = `800 34px ${BN_DISPLAY_FONT}`;
    ctx.fillText(fitText(ctx, c.val, CARD_W - 24), cx + CARD_W / 2, CARD_Y + 84);
  });

  // Income & Profit Ledger Section
  let y = CARD_Y + CARD_H + 34;
  drawRoundedBox(ctx, MX, y, CW, 58, 14, INDIGO);
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 25px ${BN_FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('১. বিক্রি ও গ্রস লাভের বিবরণ', MX + 24, y + 30);
  y += 70;

  const incomeRows: Array<{ label: string; value: string; color: string; bold?: boolean }> = [
    { label: 'বাকিতে মালামাল বিক্রি (হালখাতা)', value: `+ ৳ ${formatAmount(report.dueSales, fmt)}`, color: INK_DEEP },
    { label: 'নগদ ক্যাশ মেমো ও চালান বিক্রি', value: `+ ৳ ${formatAmount(report.memoSales, fmt)}`, color: INK_DEEP },
    { label: 'বাদ: কাস্টমার মাল ফেরত', value: `− ৳ ${formatAmount(report.returnsTotal, fmt)}`, color: CRIMSON },
    { label: 'বাদ: ছাড় / মওকুফ', value: `− ৳ ${formatAmount(report.discountsTotal, fmt)}`, color: CRIMSON },
    { label: 'মোট নিট বিক্রি', value: `৳ ${formatAmount(report.netRevenue, fmt)}`, color: SKY, bold: true },
    { label: 'বাদ: বিক্রিত মালের আনুমানিক ক্রয়মূল্য (COGS)', value: `− ৳ ${formatAmount(report.estimatedCogs, fmt)}`, color: INDIGO },
    { label: 'মোট গ্রস লাভ (খরচ বাদ দেওয়ার আগে)', value: `৳ ${formatAmount(report.grossProfit, fmt)}`, color: EMERALD, bold: true },
  ];

  const ROW_H = 62;
  drawRoundedBox(ctx, MX, y, CW, incomeRows.length * ROW_H, 16, '#ffffff', '#cbd5e1', 2);
  incomeRows.forEach((row, idx) => {
    const ry = y + idx * ROW_H;
    if (row.bold) {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(MX + 3, ry + 2, CW - 6, ROW_H - 4);
    }
    if (idx > 0) {
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(MX + 16, ry);
      ctx.lineTo(MX + CW - 16, ry);
      ctx.stroke();
    }
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = row.bold ? INK_DEEP : '#334155';
    ctx.font = `${row.bold ? '700' : '600'} 23px ${BN_FONT}`;
    ctx.fillText(row.label, MX + 26, ry + ROW_H / 2 + 1);

    ctx.textAlign = 'right';
    ctx.fillStyle = row.color;
    ctx.font = `${row.bold ? '800' : '700'} 24px ${BN_FONT}`;
    ctx.fillText(row.value, MX + CW - 26, ry + ROW_H / 2 + 1);
  });

  y += incomeRows.length * ROW_H + 34;

  // Expenses & Payroll Section
  drawRoundedBox(ctx, MX, y, CW, 58, 14, CRIMSON);
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 25px ${BN_FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('২. খাতভিত্তিক দোকান খরচ, বেতন ও নিট লাভ', MX + 24, y + 30);
  y += 70;

  const expRows: Array<{ label: string; value: string; color: string; bold?: boolean }> = [
    ...report.expenseCategories.slice(0, 6).map((c) => ({
      label: `খরচ: ${c.category}`,
      value: `− ৳ ${formatAmount(c.amount, fmt)}`,
      color: '#475569',
    })),
    ...(report.staffPayrollExtra > 0
      ? [
          {
            label: 'স্টাফ বেতন ও হাজিরা (খরচে অসংযুক্ত)',
            value: `− ৳ ${formatAmount(report.staffPayrollExtra, fmt)}`,
            color: AMBER,
          },
        ]
      : []),
    { label: 'মোট দোকান খরচ ও বেতন', value: `− ৳ ${formatAmount(report.totalExpenses, fmt)}`, color: CRIMSON, bold: true },
    {
      label: report.netProfit >= 0 ? 'মাস শেষে নিট লাভ' : 'মাস শেষে নিট ক্ষতি',
      value: `৳ ${formatAmount(Math.abs(report.netProfit), fmt)}`,
      color: report.netProfit >= 0 ? EMERALD : CRIMSON,
      bold: true,
    },
  ];

  drawRoundedBox(ctx, MX, y, CW, expRows.length * ROW_H, 16, '#ffffff', '#cbd5e1', 2);
  expRows.forEach((row, idx) => {
    const ry = y + idx * ROW_H;
    if (row.bold) {
      ctx.fillStyle = idx === expRows.length - 1 ? (report.netProfit >= 0 ? '#ecfdf5' : '#fff1f2') : '#f8fafc';
      ctx.fillRect(MX + 3, ry + 2, CW - 6, ROW_H - 4);
    }
    if (idx > 0) {
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(MX + 16, ry);
      ctx.lineTo(MX + CW - 16, ry);
      ctx.stroke();
    }
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = row.bold ? INK_DEEP : '#334155';
    ctx.font = `${row.bold ? '700' : '600'} 23px ${BN_FONT}`;
    ctx.fillText(row.label, MX + 26, ry + ROW_H / 2 + 1);

    ctx.textAlign = 'right';
    ctx.fillStyle = row.color;
    ctx.font = `${row.bold ? '800' : '700'} 24px ${BN_FONT}`;
    ctx.fillText(row.value, MX + CW - 26, ry + ROW_H / 2 + 1);
  });

  // Cashflow & Supplier Footer Strip
  const FOOT_Y = PAGE_H - 306;
  drawRoundedBox(ctx, MX, FOOT_Y, CW, 118, 18, '#f8fafc', '#94a3b8', 2);
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillStyle = INK_DEEP;
  ctx.font = `700 22px ${BN_FONT}`;
  ctx.fillText(
    `এই মাসে নগদ আদায়: ৳ ${formatAmount(report.cashCollected, fmt)}   ·   ব্যাংক/বিকাশ আদায়: ৳ ${formatAmount(report.bankCollected, fmt)}`,
    MX + 28,
    FOOT_Y + 22
  );
  ctx.fillStyle = '#475569';
  ctx.font = `600 21px ${BN_FONT}`;
  ctx.fillText(
    `মহাজন মাল ক্রয়: ৳ ${formatAmount(report.supplierPurchases, fmt)}   ·   মহাজন পরিশোধ: ৳ ${formatAmount(report.supplierPaid, fmt)}`,
    MX + 28,
    FOOT_Y + 66
  );

  // Signature Footer
  const PNL_SIG_LINE_Y = PAGE_H - 86;
  const PNL_SIG_CENTER_X = PAGE_W - MX - 165;
  drawOwnerSignature(ctx, PNL_SIG_CENTER_X, PNL_SIG_LINE_Y - 4, 220, 76);

  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(PNL_SIG_CENTER_X - 150, PNL_SIG_LINE_Y);
  ctx.lineTo(PNL_SIG_CENTER_X + 150, PNL_SIG_LINE_Y);
  ctx.stroke();

  ctx.textBaseline = 'top';
  ctx.fillStyle = '#334155';
  ctx.font = `700 22px ${BN_FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(`মালিকের স্বাক্ষর (${shop.shopProprietor || shop.shopName})`, PNL_SIG_CENTER_X, PNL_SIG_LINE_Y + 10);

  ctx.fillStyle = '#065f46';
  ctx.font = `700 22px ${BN_FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText(shop.shopName, MX, PAGE_H - 96);
  ctx.fillStyle = '#475569';
  ctx.font = `600 20px ${BN_FONT}`;
  ctx.fillText(`প্রিন্ট তারিখ: ${getTodayDateLabel(fmt)}`, MX, PAGE_H - 64);

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pdfW = pdf.internal.pageSize.getWidth();
  const pdfH = pdf.internal.pageSize.getHeight();
  pdf.addImage(canvas.toDataURL('image/jpeg', 0.86), 'JPEG', 0, 0, pdfW, pdfH);

  const blob = pdf.output('blob');
  const fileName = `Profit_Loss_${report.month}.pdf`;
  const url = triggerPdfDownload(blob, fileName);
  return { blob, url, fileName };
}

export async function generateHalkhataInvitePdf(options: {
  shop: ShopProfile;
  halkhata: HalkhataSession;
  eventDate: string;
  eventTime: string;
  venue: string;
  greetingNote?: string;
  customer?: Customer | null;
}): Promise<GeneratedPdfResult> {
  await ensurePdfFontsLoaded();

  const { shop, halkhata, eventDate, eventTime, venue, greetingNote, customer } = options;
  const fmt = shop.numeralFormat;

  const PAGE_W = 1654;
  const PAGE_H = 2339;
  const CRIMSON = '#991b1b';
  const GOLD = '#d97706';
  const EMERALD = '#065f46';
  const INK_DEEP = '#0f172a';

  const canvas = document.createElement('canvas');
  canvas.width = PAGE_W;
  canvas.height = PAGE_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('ক্যানভাস চালু করা যায়নি।');

  // Cream festive card paper
  ctx.fillStyle = '#fffdf7';
  ctx.fillRect(0, 0, PAGE_W, PAGE_H);

  // Double festive crimson & gold border
  drawRoundedBox(ctx, 56, 56, PAGE_W - 112, PAGE_H - 112, 34, '#fffdf7', CRIMSON, 6);
  drawRoundedBox(ctx, 82, 82, PAGE_W - 164, PAGE_H - 164, 24, undefined, GOLD, 3);

  // Bismillah & Top Invitation Pill
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = EMERALD;
  ctx.font = `700 30px ${BN_FONT}`;
  ctx.fillText('বিসমিল্লাহির রাহমানির রাহিম', PAGE_W / 2, 140);

  drawRoundedBox(ctx, PAGE_W / 2 - 300, 206, 600, 68, 34, CRIMSON);
  ctx.fillStyle = '#fde68a';
  ctx.font = `800 34px ${BN_DISPLAY_FONT}`;
  ctx.textBaseline = 'middle';
  ctx.fillText('শুভ হালখাতা দাওয়াত কার্ড', PAGE_W / 2, 241);

  // Shop Title Block
  ctx.textBaseline = 'top';
  ctx.fillStyle = CRIMSON;
  ctx.font = `800 72px ${BN_DISPLAY_FONT}`;
  ctx.fillText(fitText(ctx, shop.shopName, PAGE_W - 260), PAGE_W / 2, 316);

  if (shop.shopTagline?.trim()) {
    ctx.fillStyle = '#334155';
    ctx.font = `600 28px ${BN_FONT}`;
    ctx.fillText(fitText(ctx, shop.shopTagline.trim(), PAGE_W - 260), PAGE_W / 2, 408);
  }

  ctx.fillStyle = INK_DEEP;
  ctx.font = `700 27px ${BN_FONT}`;
  ctx.fillText(
    fitText(ctx, venue || shop.shopAddress || shop.shopName, PAGE_W - 260),
    PAGE_W / 2,
    462
  );

  // Decorative emblem
  drawMaterialsEmblem(ctx, PAGE_W / 2 - 200, 520, 400, 96, 0.9);

  // Divider line
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(220, 646);
  ctx.lineTo(PAGE_W - 220, 646);
  ctx.stroke();

  // Recipient Box
  let y = 690;
  drawRoundedBox(ctx, 150, y, PAGE_W - 300, 128, 22, '#fef2f2', CRIMSON, 2.5);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = CRIMSON;
  ctx.font = `700 26px ${BN_FONT}`;
  ctx.fillText(
    customer ? 'পরম শ্রদ্ধেয় / প্রিয়,' : 'প্রিয় সম্মানিত ক্রেতা ও শুভানুধ্যায়ী,',
    PAGE_W / 2,
    y + 20
  );
  ctx.fillStyle = INK_DEEP;
  ctx.font = `800 38px ${BN_DISPLAY_FONT}`;
  ctx.fillText(
    fitText(
      ctx,
      customer
        ? `${customer.name}${customer.address ? ` (${customer.address})` : ''}`
        : `${formatNumberText(halkhata.title, fmt)} উপলক্ষে আন্তরিক শুভেচ্ছা`,
      PAGE_W - 360
    ),
    PAGE_W / 2,
    y + 64
  );

  // Main Formal Invitation Text
  y += 174;
  ctx.fillStyle = '#1e293b';
  ctx.font = `600 30px ${BN_FONT}`;
  const bodyLines = [
    'আসসালামু আলাইকুম। আপনার ব্যবসা ও পরিবারের কল্যাণ কামনা করছি।',
    `আনন্দের সাথে জানানো যাচ্ছে যে, "${shop.shopName}"-এর ${formatNumberText(halkhata.title, fmt)}`,
    'উপলক্ষে শুভ হালখাতা ও মিষ্টিমুখ অনুষ্ঠানের আয়োজন করা হয়েছে।',
    'উক্ত অনুষ্ঠানে আপনার সদয় উপস্থিতি ও পুরাতন হিসাব নবায়নের জন্য',
    'সবিনয় সাদর আমন্ত্রণ রইলো।',
  ];
  bodyLines.forEach((line, idx) => {
    ctx.fillText(line, PAGE_W / 2, y + idx * 54);
  });

  // Event Schedule Gold Card
  y += bodyLines.length * 54 + 44;
  drawRoundedBox(ctx, 170, y, PAGE_W - 340, 250, 26, '#fffbeb', GOLD, 3);
  ctx.textAlign = 'left';
  ctx.fillStyle = CRIMSON;
  ctx.font = `800 30px ${BN_FONT}`;
  ctx.fillText(`তারিখ:  ${formatNumberText(eventDate || halkhata.dateLabel, fmt)}`, 230, y + 36);
  ctx.fillStyle = EMERALD;
  ctx.font = `700 28px ${BN_FONT}`;
  ctx.fillText(`সময়:  ${formatNumberText(eventTime || 'সকাল ১০টা থেকে রাত ৯টা', fmt)}`, 230, y + 102);
  ctx.fillStyle = INK_DEEP;
  ctx.font = `700 27px ${BN_FONT}`;
  ctx.fillText(
    fitText(ctx, `স্থান:  ${venue || shop.shopAddress || shop.shopName}`, PAGE_W - 460),
    230,
    y + 168
  );

  y += 286;

  // Customer Current Balance Strip (if customer chosen)
  if (customer) {
    const remaining = getRemainingBalance(customer);
    const advance = getAdvanceBalance(customer);
    const paid = customer.cashPaid + customer.bankPaid;
    drawRoundedBox(ctx, 170, y, PAGE_W - 340, 130, 22, '#f8fafc', '#475569', 2);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#334155';
    ctx.font = `700 24px ${BN_FONT}`;
    ctx.fillText(
      `চলতি হিসাব সারাংশ (নং ${formatSerial(customer.serialNo, fmt)})`,
      PAGE_W / 2,
      y + 20
    );
    ctx.fillStyle = remaining > 0 ? CRIMSON : EMERALD;
    ctx.font = `800 30px ${BN_FONT}`;
    ctx.fillText(
      remaining > 0
        ? `মোট পাওনা: ৳${formatAmount(customer.totalDue, fmt)}  ·  জমা: ৳${formatAmount(paid, fmt)}  ·  অবশিষ্ট বাকি: ৳${formatAmount(remaining, fmt)}`
        : advance > 0
        ? `বকেয়া পরিশোধিত  ·  আপনার অগ্রিম জমা: ৳${formatAmount(advance, fmt)}`
        : `সকল হিসাব সম্পূর্ণ পরিশোধিত (ধন্যবাদ ✓)`,
      PAGE_W / 2,
      y + 68
    );
    y += 166;
  }

  // Optional Greeting Note
  if (greetingNote?.trim()) {
    drawRoundedBox(ctx, 170, y, PAGE_W - 340, 110, 20, '#ecfdf5', EMERALD, 2);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = EMERALD;
    ctx.font = `700 26px ${BN_FONT}`;
    ctx.fillText(fitText(ctx, greetingNote.trim(), PAGE_W - 400), PAGE_W / 2, y + 56);
  }

  // Closing Signature Block
  const SIG_Y = PAGE_H - 300;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'center';
  ctx.fillStyle = CRIMSON;
  ctx.font = `700 28px ${BN_FONT}`;
  ctx.fillText('বিনীত নিবেদক / সৌজন্যে,', PAGE_W / 2, SIG_Y);

  drawOwnerSignature(ctx, PAGE_W / 2, SIG_Y + 116, 220, 74);

  ctx.fillStyle = INK_DEEP;
  ctx.font = `800 36px ${BN_DISPLAY_FONT}`;
  ctx.fillText(shop.shopProprietor || shop.shopName, PAGE_W / 2, SIG_Y + 124);

  if (shop.shopPhone) {
    ctx.fillStyle = EMERALD;
    ctx.font = `700 27px ${BN_FONT}`;
    ctx.fillText(`যোগাযোগ: ${formatNumberText(shop.shopPhone, fmt)}`, PAGE_W / 2, SIG_Y + 174);
  }

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pdfW = pdf.internal.pageSize.getWidth();
  const pdfH = pdf.internal.pageSize.getHeight();
  pdf.addImage(canvas.toDataURL('image/jpeg', 0.88), 'JPEG', 0, 0, pdfW, pdfH);

  const blob = pdf.output('blob');
  const safeName = customer
    ? customer.name.replace(/[^\w\u0980-\u09FF.-]+/g, '_').slice(0, 30)
    : 'All';
  const fileName = `Halkhata_Invite_${safeName}.pdf`;
  const url = triggerPdfDownload(blob, fileName);
  return { blob, url, fileName };
}

export interface DailyDaybookSummary {
  openingCash: number;
  cashCollected: number;
  bankCollected: number;
  cashMemoCash: number;
  cashMemoBank: number;
  dueAdded: number;
  expensesTotal: number;
  supplierPaidTotal: number;
  netCashInHand: number;
}

/**
 * Generates an official A4 multi-page Daily Closing & Daybook PDF.
 */
export async function generateDailyDaybookPdf(options: {
  isoDate: string;
  dateLabel: string;
  shop: ShopProfile;
  summary: DailyDaybookSummary;
  transactions: Transaction[];
  cashMemos: CashMemo[];
  expenses: Expense[];
  supplierTransactions: SupplierTransaction[];
}): Promise<GeneratedPdfResult> {
  await ensurePdfFontsLoaded();

  const { isoDate, dateLabel, shop, summary, transactions, cashMemos, expenses, supplierTransactions } = options;
  const fmt = shop.numeralFormat;

  const PAGE_W = 1654;
  const PAGE_H = 2339;
  const MX = 64;
  const CW = PAGE_W - MX * 2;

  const CRIMSON = '#991b1b';
  const EMERALD = '#047857';
  const SKY = '#075985';
  const INDIGO = '#312e81';
  const AMBER = '#b45309';
  const INK_DEEP = '#0f172a';

  type DayRow = {
    tag: string;
    tagColor: string;
    title: string;
    detail: string;
    amountText: string;
    amountColor: string;
  };

  const dayRows: DayRow[] = [];

  transactions.forEach((tx) => {
    const isDue = tx.type === 'due_added';
    const isRet = tx.type === 'return';
    const isDisc = tx.type === 'discount';
    const tag = isDue
      ? 'বাকি বিক্রি'
      : isRet
      ? 'মাল ফেরত'
      : isDisc
      ? 'ছাড়'
      : tx.type === 'bank'
      ? 'ব্যাংক আদায়'
      : 'নগদ আদায়';
    const tagColor = isDue ? CRIMSON : isRet ? SKY : isDisc ? AMBER : tx.type === 'bank' ? INDIGO : EMERALD;
    const detail = [
      tx.material ? `${tx.material}${tx.quantity ? ` (${tx.quantity})` : ''}` : '',
      tx.note || '',
    ]
      .filter(Boolean)
      .join(' · ');
    dayRows.push({
      tag,
      tagColor,
      title: tx.customerName,
      detail: detail || '—',
      amountText: `${isDue ? '+' : tx.type === 'cash' || tx.type === 'bank' ? '+' : '−'} ৳ ${formatAmount(tx.amount, fmt)}`,
      amountColor: tagColor,
    });
  });

  cashMemos.forEach((m) => {
    const label = m.docType === 'challan' ? 'চালান' : 'নগদ মেমো';
    dayRows.push({
      tag: label,
      tagColor: SKY,
      title: `${m.customerName} (${m.memoNo})`,
      detail: m.items.map((i) => i.material).join(', ') || m.note || '—',
      amountText: `+ ৳ ${formatAmount(m.paidAmount, fmt)}`,
      amountColor: EMERALD,
    });
  });

  expenses.forEach((exp) => {
    dayRows.push({
      tag: 'দোকান খরচ',
      tagColor: CRIMSON,
      title: exp.category,
      detail: exp.note || '—',
      amountText: `− ৳ ${formatAmount(exp.amount, fmt)}`,
      amountColor: CRIMSON,
    });
  });

  supplierTransactions.forEach((st) => {
    const isPay = st.type === 'cash_paid' || st.type === 'bank_paid';
    dayRows.push({
      tag: isPay ? (st.type === 'bank_paid' ? 'মহাজন ব্যাংক শোধ' : 'মহাজন পরিশোধ') : 'মহাজন ক্রয়',
      tagColor: isPay ? CRIMSON : INDIGO,
      title: st.supplierName,
      detail: [st.material, st.quantity, st.note].filter(Boolean).join(' · ') || '—',
      amountText: `${isPay ? '−' : ''} ৳ ${formatAmount(st.amount, fmt)}`,
      amountColor: isPay ? CRIMSON : INDIGO,
    });
  });

  const FIRST_PAGE_ROWS = 17;
  const NEXT_PAGE_ROWS = 26;
  const pages: DayRow[][] = [];
  if (dayRows.length === 0) {
    pages.push([]);
  } else {
    pages.push(dayRows.slice(0, FIRST_PAGE_ROWS));
    let offset = FIRST_PAGE_ROWS;
    while (offset < dayRows.length) {
      pages.push(dayRows.slice(offset, offset + NEXT_PAGE_ROWS));
      offset += NEXT_PAGE_ROWS;
    }
  }

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pdfW = pdf.internal.pageSize.getWidth();
  const pdfH = pdf.internal.pageSize.getHeight();

  const totalCashIn = summary.cashCollected + summary.cashMemoCash;
  const totalCashOut = summary.expensesTotal + summary.supplierPaidTotal;
  const totalBankIn = summary.bankCollected + summary.cashMemoBank;

  pages.forEach((pageRows, pIdx) => {
    const canvas = document.createElement('canvas');
    canvas.width = PAGE_W;
    canvas.height = PAGE_H;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('ক্যানভাস চালু করা যায়নি।');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);

    // Header banner
    const TOP_Y = 58;
    drawRoundedBox(ctx, MX, TOP_Y, CW, 178, 24, '#fff8f8', CRIMSON, 2.5);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = CRIMSON;
    ctx.font = `800 54px ${BN_DISPLAY_FONT}`;
    ctx.fillText(fitText(ctx, shop.shopName, CW - 440), MX + 32, TOP_Y + 22);

    ctx.fillStyle = '#334155';
    ctx.font = `600 23px ${BN_FONT}`;
    const subLine = [shop.shopAddress, shop.shopPhone ? `ফোন: ${formatNumberText(shop.shopPhone, fmt)}` : '']
      .filter(Boolean)
      .join('  ·  ');
    ctx.fillText(fitText(ctx, subLine || shop.shopTagline || '', CW - 440), MX + 32, TOP_Y + 96);

    drawRoundedBox(ctx, PAGE_W - MX - 380, TOP_Y + 28, 350, 56, 16, CRIMSON);
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 28px ${BN_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('দৈনিক ক্যাশবুক ও ক্লোজিং', PAGE_W - MX - 205, TOP_Y + 57);

    ctx.fillStyle = INK_DEEP;
    ctx.font = `700 24px ${BN_FONT}`;
    ctx.fillText(`তারিখ: ${formatNumberText(dateLabel, fmt)}`, PAGE_W - MX - 205, TOP_Y + 124);

    let y = TOP_Y + 206;

    if (pIdx === 0) {
      // 4 KPI Cards
      const kpiGap = 18;
      const kpiW = (CW - kpiGap * 3) / 4;
      const kpiH = 148;
      const kpis = [
        { label: 'সকালের ক্যাশ', val: `৳ ${formatAmount(summary.openingCash, fmt)}`, bg: '#f8fafc', border: '#64748b', color: INK_DEEP },
        { label: '+ নগদ আয় (আদায়+মেমো)', val: `৳ ${formatAmount(totalCashIn, fmt)}`, bg: '#ecfdf5', border: EMERALD, color: EMERALD },
        { label: '− খরচ ও মহাজন', val: `৳ ${formatAmount(totalCashOut, fmt)}`, bg: '#fff1f2', border: CRIMSON, color: CRIMSON },
        { label: 'হাতে নিট ক্যাশ', val: `৳ ${formatAmount(summary.netCashInHand, fmt)}`, bg: '#eff6ff', border: SKY, color: SKY },
      ];
      kpis.forEach((k, idx) => {
        const kx = MX + idx * (kpiW + kpiGap);
        drawRoundedBox(ctx, kx, y, kpiW, kpiH, 20, k.bg, k.border, 2.4);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillStyle = '#475569';
        ctx.font = `700 22px ${BN_FONT}`;
        ctx.fillText(fitText(ctx, k.label, kpiW - 24), kx + kpiW / 2, y + 24);
        ctx.fillStyle = k.color;
        ctx.font = `800 36px ${BN_FONT}`;
        ctx.fillText(fitText(ctx, k.val, kpiW - 24), kx + kpiW / 2, y + 74);
      });
      y += kpiH + 18;

      // Secondary strip
      drawRoundedBox(ctx, MX, y, CW, 68, 16, '#f8fafc', '#cbd5e1', 1.8);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = INK_DEEP;
      ctx.font = `700 23px ${BN_FONT}`;
      const secText = `ব্যাংক/বিকাশ আদায়: ৳ ${formatAmount(totalBankIn, fmt)}   |   বাকি বিক্রি: ৳ ${formatAmount(summary.dueAdded, fmt)}   |   দোকান খরচ: ৳ ${formatAmount(summary.expensesTotal, fmt)}   |   মহাজন পরিশোধ: ৳ ${formatAmount(summary.supplierPaidTotal, fmt)}`;
      ctx.fillText(fitText(ctx, secText, CW - 48), MX + 24, y + 35);
      y += 92;
    }

    // Table Header
    const colW = [90, 230, 380, 540, CW - (90 + 230 + 380 + 540)];
    const colX = [
      MX,
      MX + colW[0],
      MX + colW[0] + colW[1],
      MX + colW[0] + colW[1] + colW[2],
      MX + colW[0] + colW[1] + colW[2] + colW[3],
    ];
    const HEAD_H = 56;
    drawRoundedBox(ctx, MX, y, CW, HEAD_H, 14, INDIGO);
    const headers = ['নং', 'ধরন', 'নাম / খাত', 'বিবরণ ও মালামাল', 'টাকা (৳)'];
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 24px ${BN_FONT}`;
    ctx.textBaseline = 'middle';
    headers.forEach((h, i) => {
      ctx.textAlign = i === 0 ? 'center' : i === 4 ? 'right' : 'left';
      const tx = i === 0 ? colX[i] + colW[i] / 2 : i === 4 ? colX[i] + colW[i] - 20 : colX[i] + 16;
      ctx.fillText(h, tx, y + HEAD_H / 2 + 1);
    });
    y += HEAD_H + 6;

    const ROW_H = 60;
    const baseIndex = pIdx === 0 ? 0 : FIRST_PAGE_ROWS + (pIdx - 1) * NEXT_PAGE_ROWS;

    if (pageRows.length === 0) {
      drawRoundedBox(ctx, MX, y + 12, CW, 110, 18, '#f8fafc', '#cbd5e1', 1.8);
      ctx.fillStyle = '#64748b';
      ctx.font = `600 26px ${BN_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('এই তারিখে কোনো লেনদেন, মেমো বা খরচ এন্ট্রি পাওয়া যায়নি।', PAGE_W / 2, y + 68);
    } else {
      pageRows.forEach((row, rIdx) => {
        const ry = y + rIdx * ROW_H;
        ctx.fillStyle = rIdx % 2 === 1 ? '#f8fafc' : '#ffffff';
        ctx.fillRect(MX, ry, CW, ROW_H);
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(MX, ry + ROW_H);
        ctx.lineTo(MX + CW, ry + ROW_H);
        ctx.stroke();

        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#64748b';
        ctx.font = `700 22px ${BN_FONT}`;
        ctx.textAlign = 'center';
        ctx.fillText(formatNumberText(baseIndex + rIdx + 1, fmt), colX[0] + colW[0] / 2, ry + ROW_H / 2 + 1);

        ctx.fillStyle = row.tagColor;
        ctx.font = `700 22px ${BN_FONT}`;
        ctx.textAlign = 'left';
        ctx.fillText(fitText(ctx, row.tag, colW[1] - 24), colX[1] + 16, ry + ROW_H / 2 + 1);

        ctx.fillStyle = INK_DEEP;
        ctx.font = `700 23px ${BN_FONT}`;
        ctx.fillText(fitText(ctx, row.title, colW[2] - 24), colX[2] + 16, ry + ROW_H / 2 + 1);

        ctx.fillStyle = '#475569';
        ctx.font = `500 21px ${BN_FONT}`;
        ctx.fillText(fitText(ctx, row.detail, colW[3] - 24), colX[3] + 16, ry + ROW_H / 2 + 1);

        ctx.fillStyle = row.amountColor;
        ctx.font = `700 24px ${BN_FONT}`;
        ctx.textAlign = 'right';
        ctx.fillText(fitText(ctx, row.amountText, colW[4] - 24), colX[4] + colW[4] - 20, ry + ROW_H / 2 + 1);
      });
    }

    // Footer + Owner Signature
    const FOOT_Y = PAGE_H - 96;
    drawOwnerSignature(ctx, MX + CW - 160, FOOT_Y - 18, 214, 74);

    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(MX, FOOT_Y - 14);
    ctx.lineTo(MX + CW, FOOT_Y - 14);
    ctx.stroke();

    ctx.textBaseline = 'top';
    ctx.fillStyle = '#64748b';
    ctx.font = `600 21px ${BN_FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText(
      `পৃষ্ঠা ${formatNumberText(pIdx + 1, fmt)} / ${formatNumberText(pages.length, fmt)} · প্রিন্ট: ${getTodayDateLabel(fmt)}`,
      MX,
      FOOT_Y
    );
    ctx.textAlign = 'right';
    ctx.fillStyle = INK_DEEP;
    ctx.font = `700 23px ${BN_FONT}`;
    ctx.fillText(`মালিকের স্বাক্ষর (${shop.shopProprietor || shop.shopName})`, MX + CW, FOOT_Y);

    if (pIdx > 0) pdf.addPage();
    pdf.addImage(canvas.toDataURL('image/jpeg', 0.86), 'JPEG', 0, 0, pdfW, pdfH);
  });

  const blob = pdf.output('blob');
  const fileName = `Daybook_${isoDate}.pdf`;
  const url = triggerPdfDownload(blob, fileName);
  return { blob, url, fileName };
}

/**
 * Generates an official A4 multi-page Supplier / Mohajon Statement PDF.
 */
export async function generateSupplierStatementPdf(options: {
  supplier: Supplier;
  transactions: SupplierTransaction[];
  shop: ShopProfile;
}): Promise<GeneratedPdfResult> {
  await ensurePdfFontsLoaded();

  const { supplier, transactions, shop } = options;
  const fmt = shop.numeralFormat;

  const PAGE_W = 1654;
  const PAGE_H = 2339;
  const MX = 64;
  const CW = PAGE_W - MX * 2;

  const CRIMSON = '#991b1b';
  const EMERALD = '#047857';
  const SKY = '#075985';
  const INDIGO = '#312e81';
  const INK_DEEP = '#0f172a';

  const remaining = Math.max(0, supplier.totalPayable - supplier.totalPaid);

  const FIRST_PAGE_ROWS = 17;
  const NEXT_PAGE_ROWS = 26;
  const pages: SupplierTransaction[][] = [];
  if (transactions.length === 0) {
    pages.push([]);
  } else {
    pages.push(transactions.slice(0, FIRST_PAGE_ROWS));
    let offset = FIRST_PAGE_ROWS;
    while (offset < transactions.length) {
      pages.push(transactions.slice(offset, offset + NEXT_PAGE_ROWS));
      offset += NEXT_PAGE_ROWS;
    }
  }

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pdfW = pdf.internal.pageSize.getWidth();
  const pdfH = pdf.internal.pageSize.getHeight();

  pages.forEach((pageRows, pIdx) => {
    const canvas = document.createElement('canvas');
    canvas.width = PAGE_W;
    canvas.height = PAGE_H;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('ক্যানভাস চালু করা যায়নি।');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);

    // Header
    const TOP_Y = 58;
    drawRoundedBox(ctx, MX, TOP_Y, CW, 174, 24, '#f8fafc', INDIGO, 2.5);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = CRIMSON;
    ctx.font = `800 54px ${BN_DISPLAY_FONT}`;
    ctx.fillText(fitText(ctx, shop.shopName, CW - 420), MX + 32, TOP_Y + 20);

    ctx.fillStyle = '#334155';
    ctx.font = `600 23px ${BN_FONT}`;
    ctx.fillText(
      fitText(
        ctx,
        [shop.shopAddress, shop.shopPhone ? `ফোন: ${formatNumberText(shop.shopPhone, fmt)}` : '']
          .filter(Boolean)
          .join('  ·  '),
        CW - 420
      ),
      MX + 32,
      TOP_Y + 94
    );

    drawRoundedBox(ctx, PAGE_W - MX - 360, TOP_Y + 26, 330, 56, 16, INDIGO);
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 28px ${BN_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('মহাজন / ডিলার স্টেটমেন্ট', PAGE_W - MX - 195, TOP_Y + 55);

    ctx.fillStyle = '#475569';
    ctx.font = `700 22px ${BN_FONT}`;
    ctx.fillText(`তারিখ: ${getTodayDateLabel(fmt)}`, PAGE_W - MX - 195, TOP_Y + 122);

    let y = TOP_Y + 198;

    if (pIdx === 0) {
      // Supplier profile card
      drawRoundedBox(ctx, MX, y, CW, 118, 20, '#ffffff', '#cbd5e1', 2);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = INK_DEEP;
      ctx.font = `800 34px ${BN_FONT}`;
      ctx.fillText(
        fitText(ctx, `${supplier.name}${supplier.company ? ` (${supplier.company})` : ''}`, CW - 60),
        MX + 28,
        y + 18
      );
      ctx.fillStyle = '#475569';
      ctx.font = `600 23px ${BN_FONT}`;
      const metaParts = [
        supplier.category ? `ধরন: ${supplier.category}` : '',
        supplier.mobile ? `মোবাইল: ${formatNumberText(supplier.mobile, fmt)}` : '',
        supplier.address ? `ঠিকানা: ${supplier.address}` : '',
      ].filter(Boolean);
      ctx.fillText(fitText(ctx, metaParts.join('   ·   ') || '—', CW - 60), MX + 28, y + 68);
      y += 138;

      // 3 KPI Boxes
      const gap = 18;
      const boxW = (CW - gap * 2) / 3;
      const boxH = 128;
      const boxes = [
        { label: 'মোট মাল ক্রয়', val: `৳ ${formatAmount(supplier.totalPayable, fmt)}`, bg: '#eef2ff', border: INDIGO, color: INDIGO },
        { label: 'মোট পরিশোধ', val: `৳ ${formatAmount(supplier.totalPaid, fmt)}`, bg: '#ecfdf5', border: EMERALD, color: EMERALD },
        {
          label: remaining > 0 ? 'মহাজন পাবে (বাকি)' : 'হিসাব পরিশোধিত',
          val: `৳ ${formatAmount(remaining, fmt)}`,
          bg: remaining > 0 ? '#fff1f2' : '#ecfdf5',
          border: remaining > 0 ? CRIMSON : EMERALD,
          color: remaining > 0 ? CRIMSON : EMERALD,
        },
      ];
      boxes.forEach((b, idx) => {
        const bx = MX + idx * (boxW + gap);
        drawRoundedBox(ctx, bx, y, boxW, boxH, 20, b.bg, b.border, 2.4);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillStyle = '#475569';
        ctx.font = `700 23px ${BN_FONT}`;
        ctx.fillText(b.label, bx + boxW / 2, y + 20);
        ctx.fillStyle = b.color;
        ctx.font = `800 38px ${BN_FONT}`;
        ctx.fillText(fitText(ctx, b.val, boxW - 28), bx + boxW / 2, y + 62);
      });
      y += boxH + 24;
    }

    // Table Header
    const colW = [84, 210, 290, 620, CW - (84 + 210 + 290 + 620)];
    const colX = [
      MX,
      MX + colW[0],
      MX + colW[0] + colW[1],
      MX + colW[0] + colW[1] + colW[2],
      MX + colW[0] + colW[1] + colW[2] + colW[3],
    ];
    const HEAD_H = 56;
    drawRoundedBox(ctx, MX, y, CW, HEAD_H, 14, SKY);
    const headers = ['নং', 'তারিখ', 'ধরন', 'মালামাল / পরিমাণ / বিবরণ', 'টাকা (৳)'];
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 24px ${BN_FONT}`;
    ctx.textBaseline = 'middle';
    headers.forEach((h, i) => {
      ctx.textAlign = i === 0 ? 'center' : i === 4 ? 'right' : 'left';
      const tx = i === 0 ? colX[i] + colW[i] / 2 : i === 4 ? colX[i] + colW[i] - 20 : colX[i] + 16;
      ctx.fillText(h, tx, y + HEAD_H / 2 + 1);
    });
    y += HEAD_H + 6;

    const ROW_H = 60;
    const baseIndex = pIdx === 0 ? 0 : FIRST_PAGE_ROWS + (pIdx - 1) * NEXT_PAGE_ROWS;

    if (pageRows.length === 0) {
      drawRoundedBox(ctx, MX, y + 12, CW, 110, 18, '#f8fafc', '#cbd5e1', 1.8);
      ctx.fillStyle = '#64748b';
      ctx.font = `600 26px ${BN_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('এই মহাজনের কোনো লেনদেন এখনো যুক্ত করা হয়নি।', PAGE_W / 2, y + 68);
    } else {
      pageRows.forEach((tx, rIdx) => {
        const ry = y + rIdx * ROW_H;
        const isPay = tx.type === 'cash_paid' || tx.type === 'bank_paid';
        ctx.fillStyle = rIdx % 2 === 1 ? '#f8fafc' : '#ffffff';
        ctx.fillRect(MX, ry, CW, ROW_H);
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(MX, ry + ROW_H);
        ctx.lineTo(MX + CW, ry + ROW_H);
        ctx.stroke();

        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#64748b';
        ctx.font = `700 22px ${BN_FONT}`;
        ctx.textAlign = 'center';
        ctx.fillText(formatNumberText(baseIndex + rIdx + 1, fmt), colX[0] + colW[0] / 2, ry + ROW_H / 2 + 1);

        ctx.fillStyle = '#334155';
        ctx.font = `600 22px ${BN_FONT}`;
        ctx.textAlign = 'left';
        ctx.fillText(fitText(ctx, formatNumberText(tx.dateStr, fmt), colW[1] - 20), colX[1] + 14, ry + ROW_H / 2 + 1);

        ctx.fillStyle = isPay ? EMERALD : CRIMSON;
        ctx.font = `700 23px ${BN_FONT}`;
        ctx.fillText(
          tx.type === 'bank_paid' ? 'ব্যাংক পরিশোধ' : tx.type === 'cash_paid' ? 'নগদ পরিশোধ' : 'মাল ক্রয়',
          colX[2] + 14,
          ry + ROW_H / 2 + 1
        );

        const desc = [
          tx.material,
          tx.quantity ? `(${tx.quantity}${tx.unit ? ` ${tx.unit}` : ''})` : '',
          tx.note,
        ]
          .filter(Boolean)
          .join(' · ');
        ctx.fillStyle = INK_DEEP;
        ctx.font = `600 22px ${BN_FONT}`;
        ctx.fillText(fitText(ctx, desc || '—', colW[3] - 24), colX[3] + 14, ry + ROW_H / 2 + 1);

        ctx.fillStyle = isPay ? EMERALD : CRIMSON;
        ctx.font = `700 25px ${BN_FONT}`;
        ctx.textAlign = 'right';
        ctx.fillText(
          `${isPay ? '−' : '+'} ৳ ${formatAmount(tx.amount, fmt)}`,
          colX[4] + colW[4] - 20,
          ry + ROW_H / 2 + 1
        );
      });
    }

    // Signatures at bottom
    const SIG_Y = PAGE_H - 110;
    drawOwnerSignature(ctx, PAGE_W - MX - 185, SIG_Y - 4, 224, 74);

    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(MX + 30, SIG_Y);
    ctx.lineTo(MX + 340, SIG_Y);
    ctx.moveTo(PAGE_W - MX - 340, SIG_Y);
    ctx.lineTo(PAGE_W - MX - 30, SIG_Y);
    ctx.stroke();

    ctx.textBaseline = 'top';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#334155';
    ctx.font = `700 23px ${BN_FONT}`;
    ctx.fillText('মহাজন / প্রতিনিধির স্বাক্ষর', MX + 185, SIG_Y + 12);
    ctx.fillText(`দোকান মালিক (${shop.shopProprietor || shop.shopName})`, PAGE_W - MX - 185, SIG_Y + 12);
    ctx.fillStyle = '#64748b';
    ctx.font = `600 20px ${BN_FONT}`;
    ctx.fillText(
      `পৃষ্ঠা ${formatNumberText(pIdx + 1, fmt)} / ${formatNumberText(pages.length, fmt)}`,
      PAGE_W / 2,
      SIG_Y + 12
    );

    if (pIdx > 0) pdf.addPage();
    pdf.addImage(canvas.toDataURL('image/jpeg', 0.86), 'JPEG', 0, 0, pdfW, pdfH);
  });

  const blob = pdf.output('blob');
  const safeName = supplier.name.replace(/[^\w\u0980-\u09FF.-]+/g, '_').slice(0, 30);
  const fileName = `Supplier_Statement_${safeName}.pdf`;
  const url = triggerPdfDownload(blob, fileName);
  return { blob, url, fileName };
}

/**
 * Generates an official A4 multi-page Warehouse Stock & Valuation Report PDF.
 */
export async function generateStockInventoryPdf(options: {
  stockItems: StockItem[];
  stockCosts: Record<string, number>;
  stockSellRates: Record<string, number>;
  shop: ShopProfile;
}): Promise<GeneratedPdfResult> {
  await ensurePdfFontsLoaded();

  const { stockItems, stockCosts, stockSellRates, shop } = options;
  const fmt = shop.numeralFormat;

  const PAGE_W = 1654;
  const PAGE_H = 2339;
  const MX = 64;
  const CW = PAGE_W - MX * 2;

  const CRIMSON = '#991b1b';
  const EMERALD = '#047857';
  const SKY = '#075985';
  const INDIGO = '#312e81';
  const INK_DEEP = '#0f172a';

  const lowCount = stockItems.filter((i) => i.quantity <= i.minThreshold).length;
  let totalBuyValue = 0;
  let totalSellValue = 0;

  const enriched = stockItems.map((item) => {
    const buyRate = stockCosts[item.materialId] || stockCosts[item.label] || 0;
    const sellRate =
      stockSellRates[item.materialId] ||
      stockSellRates[item.label] ||
      shop.materialRates?.[item.materialId] ||
      0;
    const buyVal = Math.round(Math.max(0, item.quantity) * buyRate);
    const sellVal = Math.round(Math.max(0, item.quantity) * sellRate);
    totalBuyValue += buyVal;
    totalSellValue += sellVal;
    return {
      item,
      buyRate,
      sellRate,
      buyVal,
      sellVal,
      isLow: item.quantity <= item.minThreshold,
    };
  });

  const FIRST_PAGE_ROWS = 18;
  const NEXT_PAGE_ROWS = 26;
  const pages: Array<typeof enriched> = [];
  if (enriched.length === 0) {
    pages.push([]);
  } else {
    pages.push(enriched.slice(0, FIRST_PAGE_ROWS));
    let offset = FIRST_PAGE_ROWS;
    while (offset < enriched.length) {
      pages.push(enriched.slice(offset, offset + NEXT_PAGE_ROWS));
      offset += NEXT_PAGE_ROWS;
    }
  }

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pdfW = pdf.internal.pageSize.getWidth();
  const pdfH = pdf.internal.pageSize.getHeight();

  pages.forEach((pageRows, pIdx) => {
    const canvas = document.createElement('canvas');
    canvas.width = PAGE_W;
    canvas.height = PAGE_H;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('ক্যানভাস চালু করা যায়নি।');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);

    // Header
    const TOP_Y = 58;
    drawRoundedBox(ctx, MX, TOP_Y, CW, 174, 24, '#f0f9ff', SKY, 2.5);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = CRIMSON;
    ctx.font = `800 54px ${BN_DISPLAY_FONT}`;
    ctx.fillText(fitText(ctx, shop.shopName, CW - 440), MX + 32, TOP_Y + 20);

    ctx.fillStyle = '#334155';
    ctx.font = `600 23px ${BN_FONT}`;
    ctx.fillText(
      fitText(
        ctx,
        [shop.shopAddress, shop.shopPhone ? `ফোন: ${formatNumberText(shop.shopPhone, fmt)}` : '']
          .filter(Boolean)
          .join('  ·  '),
        CW - 440
      ),
      MX + 32,
      TOP_Y + 94
    );

    drawRoundedBox(ctx, PAGE_W - MX - 380, TOP_Y + 26, 350, 56, 16, SKY);
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 27px ${BN_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('গোডাউন স্টক ও মূল্য রিপোর্ট', PAGE_W - MX - 205, TOP_Y + 55);

    ctx.fillStyle = '#334155';
    ctx.font = `700 22px ${BN_FONT}`;
    ctx.fillText(`তারিখ: ${getTodayDateLabel(fmt)}`, PAGE_W - MX - 205, TOP_Y + 122);

    let y = TOP_Y + 202;

    if (pIdx === 0) {
      const gap = 18;
      const boxW = (CW - gap * 3) / 4;
      const boxH = 136;
      const boxes = [
        { label: 'মোট আইটেম', val: `${formatNumberText(stockItems.length, fmt)} টি`, bg: '#f8fafc', border: '#64748b', color: INK_DEEP },
        { label: 'কম স্টক সতর্কতা', val: `${formatNumberText(lowCount, fmt)} টি`, bg: lowCount > 0 ? '#fff1f2' : '#ecfdf5', border: lowCount > 0 ? CRIMSON : EMERALD, color: lowCount > 0 ? CRIMSON : EMERALD },
        { label: 'মোট ক্রয়মূল্য', val: `৳ ${formatAmount(totalBuyValue, fmt)}`, bg: '#eef2ff', border: INDIGO, color: INDIGO },
        { label: 'মোট বিক্রয়মূল্য', val: `৳ ${formatAmount(totalSellValue, fmt)}`, bg: '#ecfdf5', border: EMERALD, color: EMERALD },
      ];
      boxes.forEach((b, idx) => {
        const bx = MX + idx * (boxW + gap);
        drawRoundedBox(ctx, bx, y, boxW, boxH, 20, b.bg, b.border, 2.4);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillStyle = '#475569';
        ctx.font = `700 22px ${BN_FONT}`;
        ctx.fillText(b.label, bx + boxW / 2, y + 22);
        ctx.fillStyle = b.color;
        ctx.font = `800 34px ${BN_FONT}`;
        ctx.fillText(fitText(ctx, b.val, boxW - 24), bx + boxW / 2, y + 66);
      });
      y += boxH + 24;
    }

    // Table Header
    const colW = [80, 500, 240, 210, 210, CW - (80 + 500 + 240 + 210 + 210)];
    const colX = [
      MX,
      MX + colW[0],
      MX + colW[0] + colW[1],
      MX + colW[0] + colW[1] + colW[2],
      MX + colW[0] + colW[1] + colW[2] + colW[3],
      MX + colW[0] + colW[1] + colW[2] + colW[3] + colW[4],
    ];
    const HEAD_H = 56;
    drawRoundedBox(ctx, MX, y, CW, HEAD_H, 14, INDIGO);
    const headers = ['নং', 'মালামাল / কোম্পানি', 'বর্তমান স্টক', 'কেনা দর', 'বিক্রয় দর', 'মোট মূল্য (৳)'];
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 23px ${BN_FONT}`;
    ctx.textBaseline = 'middle';
    headers.forEach((h, i) => {
      ctx.textAlign = i === 0 ? 'center' : i >= 2 ? 'right' : 'left';
      const tx = i === 0 ? colX[i] + colW[i] / 2 : i >= 2 ? colX[i] + colW[i] - 18 : colX[i] + 16;
      ctx.fillText(h, tx, y + HEAD_H / 2 + 1);
    });
    y += HEAD_H + 6;

    const ROW_H = 60;
    const baseIndex = pIdx === 0 ? 0 : FIRST_PAGE_ROWS + (pIdx - 1) * NEXT_PAGE_ROWS;

    if (pageRows.length === 0) {
      drawRoundedBox(ctx, MX, y + 12, CW, 110, 18, '#f8fafc', '#cbd5e1', 1.8);
      ctx.fillStyle = '#64748b';
      ctx.font = `600 26px ${BN_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('গোডাউনে এখনো কোনো স্টক আইটেম যোগ করা হয়নি।', PAGE_W / 2, y + 68);
    } else {
      pageRows.forEach((row, rIdx) => {
        const ry = y + rIdx * ROW_H;
        ctx.fillStyle = row.isLow ? '#fff1f2' : rIdx % 2 === 1 ? '#f8fafc' : '#ffffff';
        ctx.fillRect(MX, ry, CW, ROW_H);
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(MX, ry + ROW_H);
        ctx.lineTo(MX + CW, ry + ROW_H);
        ctx.stroke();

        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#64748b';
        ctx.font = `700 22px ${BN_FONT}`;
        ctx.textAlign = 'center';
        ctx.fillText(formatNumberText(baseIndex + rIdx + 1, fmt), colX[0] + colW[0] / 2, ry + ROW_H / 2 + 1);

        ctx.fillStyle = row.isLow ? CRIMSON : INK_DEEP;
        ctx.font = `700 23px ${BN_FONT}`;
        ctx.textAlign = 'left';
        const titleLabel = row.isLow ? `${row.item.label} [কম স্টক]` : row.item.label;
        ctx.fillText(fitText(ctx, titleLabel, colW[1] - 24), colX[1] + 16, ry + ROW_H / 2 + 1);

        ctx.fillStyle = row.isLow ? CRIMSON : EMERALD;
        ctx.font = `700 23px ${BN_FONT}`;
        ctx.textAlign = 'right';
        ctx.fillText(
          fitText(ctx, `${formatNumberText(row.item.quantity, fmt)} ${row.item.unit}`, colW[2] - 20),
          colX[2] + colW[2] - 18,
          ry + ROW_H / 2 + 1
        );

        ctx.fillStyle = '#475569';
        ctx.font = `600 22px ${BN_FONT}`;
        ctx.fillText(
          row.buyRate > 0 ? `৳ ${formatAmount(row.buyRate, fmt)}` : '—',
          colX[3] + colW[3] - 18,
          ry + ROW_H / 2 + 1
        );

        ctx.fillStyle = SKY;
        ctx.fillText(
          row.sellRate > 0 ? `৳ ${formatAmount(row.sellRate, fmt)}` : '—',
          colX[4] + colW[4] - 18,
          ry + ROW_H / 2 + 1
        );

        const displayVal = row.sellVal > 0 ? row.sellVal : row.buyVal;
        ctx.fillStyle = INDIGO;
        ctx.font = `700 24px ${BN_FONT}`;
        ctx.fillText(
          displayVal > 0 ? `৳ ${formatAmount(displayVal, fmt)}` : '—',
          colX[5] + colW[5] - 18,
          ry + ROW_H / 2 + 1
        );
      });
    }

    // Footer + Owner Signature
    const FOOT_Y = PAGE_H - 96;
    drawOwnerSignature(ctx, MX + CW - 160, FOOT_Y - 18, 214, 74);

    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(MX, FOOT_Y - 14);
    ctx.lineTo(MX + CW, FOOT_Y - 14);
    ctx.stroke();

    ctx.textBaseline = 'top';
    ctx.fillStyle = '#64748b';
    ctx.font = `600 21px ${BN_FONT}`;
    ctx.textAlign = 'left';
    const estProfit = Math.max(0, totalSellValue - totalBuyValue);
    ctx.fillText(
      `সম্ভাব্য স্টক লাভ: ৳ ${formatAmount(estProfit, fmt)} · পৃষ্ঠা ${formatNumberText(pIdx + 1, fmt)} / ${formatNumberText(pages.length, fmt)}`,
      MX,
      FOOT_Y
    );
    ctx.textAlign = 'right';
    ctx.fillStyle = INK_DEEP;
    ctx.font = `700 23px ${BN_FONT}`;
    ctx.fillText(`মালিকের স্বাক্ষর (${shop.shopProprietor || shop.shopName})`, MX + CW, FOOT_Y);

    if (pIdx > 0) pdf.addPage();
    pdf.addImage(canvas.toDataURL('image/jpeg', 0.86), 'JPEG', 0, 0, pdfW, pdfH);
  });

  const blob = pdf.output('blob');
  const fileName = `Stock_Inventory_${new Date().toISOString().slice(0, 10)}.pdf`;
  const url = triggerPdfDownload(blob, fileName);
  return { blob, url, fileName };
}



