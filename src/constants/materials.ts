export interface MaterialPreset {
  id: string;
  label: string;
  defaultUnit: string;
  units: string[];
}

export const ALL_MATERIAL_UNITS: string[] = [
  'পিস',
  'হাজার',
  'ফুট',
  'বস্তা',
  'কেজি',
  'গাড়ি',
];

export const CONSTRUCTION_MATERIALS: MaterialPreset[] = [
  { id: 'ইট', label: 'ইট', defaultUnit: 'পিস', units: ['পিস', 'হাজার'] },
  { id: 'বালু', label: 'বালু', defaultUnit: 'ফুট', units: ['ফুট'] },
  { id: 'রড', label: 'রড', defaultUnit: 'কেজি', units: ['কেজি'] },
  { id: 'সিমেন্ট', label: 'সিমেন্ট', defaultUnit: 'বস্তা', units: ['বস্তা'] },
  { id: 'কনক্রিট', label: 'কনক্রিট', defaultUnit: 'ফুট', units: ['ফুট'] },
  { id: 'রিং', label: 'রিং', defaultUnit: 'কেজি', units: ['কেজি'] },
  { id: 'অন্যান্য', label: 'অন্যান্য', defaultUnit: 'পিস', units: ['পিস', 'হাজার', 'ফুট', 'বস্তা', 'কেজি', 'গাড়ি'] },
];

export function resolveMaterialPreset(materialId?: string): MaterialPreset | undefined {
  const clean = (materialId || '').trim();
  if (!clean) return undefined;
  const exact = CONSTRUCTION_MATERIALS.find((m) => m.id === clean);
  if (exact) return exact;
  if (clean.includes('সিমেন্ট')) return CONSTRUCTION_MATERIALS.find((m) => m.id === 'সিমেন্ট');
  if (clean.includes('ইট')) return CONSTRUCTION_MATERIALS.find((m) => m.id === 'ইট');
  if (clean.includes('বালু')) return CONSTRUCTION_MATERIALS.find((m) => m.id === 'বালু');
  if (clean.includes('কনক্রিট') || clean.includes('খোয়া')) {
    return CONSTRUCTION_MATERIALS.find((m) => m.id === 'কনক্রিট');
  }
  if (clean.includes('রড')) return CONSTRUCTION_MATERIALS.find((m) => m.id === 'রড');
  if (clean.includes('রিং')) return CONSTRUCTION_MATERIALS.find((m) => m.id === 'রিং');
  return undefined;
}

export function getUnitOptionsForMaterial(
  materialId?: string,
  currentUnit?: string
): string[] {
  const preset = resolveMaterialPreset(materialId);
  if (preset && preset.id !== 'অন্যান্য') {
    return [...preset.units];
  }
  const combined = [
    ...(currentUnit?.trim() ? [currentUnit.trim()] : []),
    ...(preset?.units ?? ALL_MATERIAL_UNITS),
  ];
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const unit of combined) {
    if (unit && !seen.has(unit)) {
      seen.add(unit);
      unique.push(unit);
    }
  }
  return unique;
}

export function sanitizeMaterialUnitsMap(raw: Record<string, string>): Record<string, string> {
  const next: Record<string, string> = {};
  for (const [key, val] of Object.entries(raw || {})) {
    const cleanVal = typeof val === 'string' ? val.trim() : '';
    const preset = resolveMaterialPreset(key);
    if (preset && preset.id !== 'অন্যান্য') {
      next[key] = preset.units.includes(cleanVal) ? cleanVal : preset.defaultUnit;
    } else if (cleanVal) {
      next[key] = cleanVal;
    }
  }
  return next;
}

export const CEMENT_BRAND_PRESETS: string[] = [
  'শাহ সিমেন্ট',
  'বসুন্ধরা সিমেন্ট',
  'ফ্রেশ সিমেন্ট',
  'সেভেন রিংস সিমেন্ট',
  'প্রিমিয়ার সিমেন্ট',
  'আকিজ সিমেন্ট',
  'হোলসিম সিমেন্ট',
  'স্ক্যান সিমেন্ট',
  'ক্রাউন সিমেন্ট',
  'টাইগার সিমেন্ট',
];

export const ROD_BRAND_PRESETS: string[] = [
  'বিএসআরএম রড',
  'একেএস রড',
  'কেএসআরএম রড',
  'জিপিএইচ রড',
  'আরএসআরএম রড',
];

export const TRANSPORT_CHARGE_LABEL = 'গাড়ি ভাড়া';
export const LABOR_CHARGE_LABEL = 'লেবার / মজুরি';

export function isExtraChargeMaterial(materialName?: string): boolean {
  const clean = (materialName || '').trim();
  return (
    clean === TRANSPORT_CHARGE_LABEL ||
    clean === LABOR_CHARGE_LABEL ||
    clean.startsWith('গাড়ি ভাড়া') ||
    clean.startsWith('লেবার') ||
    clean.startsWith('মজুরি')
  );
}

export function isTransportChargeMaterial(materialName?: string): boolean {
  const clean = (materialName || '').trim();
  return clean === TRANSPORT_CHARGE_LABEL || clean.startsWith('গাড়ি ভাড়া');
}

export function buildBrandStockName(category: string, brandInput: string): string {
  const cat = category.trim();
  const brand = brandInput.trim();
  if (!brand) return cat;
  if (brand.includes(cat)) return brand.slice(0, 40);
  const combined = `${brand} ${cat}`;
  return combined.length <= 40 ? combined : `${cat} - ${brand}`.slice(0, 40);
}

export function matchesStockCategory(
  stock: { materialId: string; label: string },
  categoryId: string
): boolean {
  if (categoryId === 'অন্যান্য') return true;
  const mat = stock.materialId.trim();
  const lbl = stock.label.trim();
  if (mat === categoryId || lbl === categoryId) return true;
  if (mat.includes(categoryId) || lbl.includes(categoryId)) return true;
  if (categoryId === 'সিমেন্ট') {
    return CEMENT_BRAND_PRESETS.some((b) => lbl.includes(b) || mat.includes(b));
  }
  return false;
}

export function findMatchingStockItem<T extends { id: string; materialId: string; label: string }>(
  stockItems: T[],
  materialName?: string,
  stockItemId?: string
): T | undefined {
  if (stockItemId) {
    const byId = stockItems.find((s) => s.id === stockItemId);
    if (byId) return byId;
  }
  const clean = (materialName || '').trim();
  if (!clean) return undefined;
  const exact = stockItems.find((s) => s.materialId === clean || s.label === clean);
  if (exact) return exact;

  // Handle formatted names like "সিমেন্ট (শাহ সিমেন্ট)" or "সিমেন্ট - শাহ সিমেন্ট"
  const parenMatch = clean.match(/\(([^)]+)\)/);
  if (parenMatch) {
    const inner = parenMatch[1].trim();
    const byInner = stockItems.find((s) => s.materialId === inner || s.label === inner);
    if (byInner) return byInner;
  }
  if (clean.includes(' - ')) {
    const afterDash = clean.split(' - ').slice(1).join(' - ').trim();
    const byDash = stockItems.find((s) => s.materialId === afterDash || s.label === afterDash);
    if (byDash) return byDash;
  }
  return undefined;
}

export function formatMaterialSummary(tx: {
  material?: string;
  quantity?: string;
  unit?: string;
  unitPrice?: number;
}): string {
  const parts: string[] = [];
  if (tx.material) parts.push(tx.material);
  if (tx.quantity) {
    parts.push(tx.unit ? `${tx.quantity} ${tx.unit}` : tx.quantity);
  }
  if (typeof tx.unitPrice === 'number' && tx.unitPrice > 0) {
    parts.push(`দর ${tx.unitPrice}৳`);
  }
  return parts.join(' · ');
}

/**
 * Returns a clean single-line Cash Memo item title for the "বিবরণ" column
 * without repeating quantity or unit rate (which already have dedicated columns).
 */
export function getCashMemoItemDescription(tx: {
  material?: string;
  quantity?: string;
  unit?: string;
  unitPrice?: number;
  note?: string;
}): string {
  const mat = (tx.material || '').trim();
  const rawNote = (tx.note || '').trim();

  if (mat) {
    if (!rawNote) return mat;

    const autoDetail = formatMaterialSummary(tx).trim();
    // If note is just the auto-generated summary (e.g. "সিমেন্ট · 20 বস্তা · দর 570৳"), show only the material name
    if (autoDetail && rawNote === autoDetail) {
      return mat;
    }

    // If note has a user-entered suffix appended after "autoDetail — ", keep only the extra remark
    if (autoDetail && rawNote.startsWith(`${autoDetail} — `)) {
      const extraRemark = rawNote.slice(`${autoDetail} — `.length).trim();
      return extraRemark ? `${mat} (${extraRemark})` : mat;
    }

    // Also strip any legacy auto-formatted "material · qty · দর ..." pattern
    if (rawNote.startsWith(`${mat} · `)) {
      const dashIdx = rawNote.indexOf(' — ');
      if (dashIdx !== -1) {
        const extraRemark = rawNote.slice(dashIdx + 3).trim();
        return extraRemark ? `${mat} (${extraRemark})` : mat;
      }
      return mat;
    }

    if (rawNote === mat) return mat;
    return `${mat} (${rawNote})`;
  }

  return rawNote || 'বাকি';
}

/**
 * Extracts only the user-written custom remark from a transaction note,
 * stripping auto-generated "material · qty · দর X৳" prefixes so editing
 * a transaction never duplicates or leaves stale material metadata.
 */
export function extractUserRemarkFromNote(tx: {
  material?: string;
  quantity?: string;
  unit?: string;
  unitPrice?: number;
  note?: string;
}): string {
  const rawNote = (tx.note || '').trim();
  if (!rawNote) return '';
  const mat = (tx.material || '').trim();
  if (!mat) return rawNote;

  const autoDetail = formatMaterialSummary(tx).trim();
  if (autoDetail && rawNote === autoDetail) return '';
  if (autoDetail && rawNote.startsWith(`${autoDetail} — `)) {
    return rawNote.slice(`${autoDetail} — `.length).trim();
  }
  if (rawNote.startsWith(`${mat} · `)) {
    const dashIdx = rawNote.indexOf(' — ');
    return dashIdx !== -1 ? rawNote.slice(dashIdx + 3).trim() : '';
  }
  if (rawNote === mat) return '';
  return rawNote;
}

export interface MaterialBreakdownGroup<T extends {
  id?: string;
  type: string;
  amount: number;
  material?: string;
  quantity?: string;
  unit?: string;
  unitPrice?: number;
  dateStr?: string;
  note?: string;
}> {
  material: string;
  totalAmount: number;
  count: number;
  quantitySummary: string;
  unitTotals: Array<{ unit: string; total: number }>;
  entries: T[];
}

function parseQtyNumber(qty?: string): number {
  if (!qty) return 0;
  const bnToEn = qty.replace(/[০-৯]/g, (ch) => String('০১২৩৪৫৬৭৮৯'.indexOf(ch)));
  const m = bnToEn.replace(/,/g, '').match(/\d+(\.\d+)?/);
  if (!m) return 0;
  const n = Number(m[0]);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * Groups `due_added` transactions by material, summing numeric quantities per unit
 * (e.g., "2 বস্তা" + "4 বস্তা" + "10 বস্তা" -> "16 বস্তা") while keeping each
 * dated entry accessible for expandable detailed inspection.
 */
export function buildMaterialBreakdownGroups<
  T extends {
    id?: string;
    type: string;
    amount: number;
    material?: string;
    quantity?: string;
    unit?: string;
    unitPrice?: number;
    dateStr?: string;
    note?: string;
  },
>(
  transactions: T[],
  formatDigits: (val: string | number) => string = (v) => String(v)
): MaterialBreakdownGroup<T>[] {
  const map = new Map<
    string,
    {
      totalAmount: number;
      count: number;
      unitSums: Map<string, number>;
      unparsedQtys: string[];
      entries: T[];
    }
  >();

  for (const tx of transactions) {
    if (tx.type !== 'due_added') continue;
    const key = tx.material?.trim() || 'অন্যান্য বাকি';
    let entry = map.get(key);
    if (!entry) {
      entry = {
        totalAmount: 0,
        count: 0,
        unitSums: new Map(),
        unparsedQtys: [],
        entries: [],
      };
      map.set(key, entry);
    }
    entry.totalAmount += tx.amount;
    entry.count += 1;
    entry.entries.push(tx);

    if (tx.quantity && tx.quantity.trim()) {
      const parsed = parseQtyNumber(tx.quantity);
      if (parsed > 0) {
        const unitKey = (tx.unit || '').trim();
        entry.unitSums.set(unitKey, (entry.unitSums.get(unitKey) ?? 0) + parsed);
      } else {
        entry.unparsedQtys.push(
          tx.unit ? `${tx.quantity.trim()} ${tx.unit.trim()}` : tx.quantity.trim()
        );
      }
    }
  }

  return Array.from(map.entries())
    .map(([material, data]) => {
      const unitTotals: Array<{ unit: string; total: number }> = [];
      const parts: string[] = [];
      for (const [unit, sum] of data.unitSums.entries()) {
        const cleanNum = Math.round(sum * 100) / 100;
        unitTotals.push({ unit, total: cleanNum });
        const numText = formatDigits(cleanNum);
        parts.push(unit ? `${numText} ${unit}` : numText);
      }
      for (const raw of data.unparsedQtys) {
        parts.push(formatDigits(raw));
      }
      return {
        material,
        totalAmount: data.totalAmount,
        count: data.count,
        quantitySummary: parts.join(' + '),
        unitTotals,
        entries: data.entries,
      };
    })
    .sort((a, b) => b.totalAmount - a.totalAmount);
}
