export interface MaterialPreset {
  id: string;
  label: string;
  defaultUnit: string;
  units: string[];
}

export const ALL_MATERIAL_UNITS: string[] = [
  'পিস',
  'কেজি',
  'ফুট',
  'লিটার',
  'বস্তা',
  'হাজার',
  'গাড়ি',
  'ট্রলি',
  'টন',
  'সেট',
  'মিটার',
  'গজ',
  'বর্গফুট',
  'সিএফটি',
  'ড্রাম',
  'বোতল',
  'প্যাকেট',
];

export const CONSTRUCTION_MATERIALS: MaterialPreset[] = [
  { id: 'ইট', label: 'ইট', defaultUnit: 'হাজার', units: ['হাজার', 'পিস', 'গাড়ি', 'ফুট'] },
  { id: 'বালু', label: 'বালু', defaultUnit: 'গাড়ি', units: ['গাড়ি', 'ফুট', 'সিএফটি', 'ট্রলি'] },
  { id: 'রড', label: 'রড', defaultUnit: 'কেজি', units: ['কেজি', 'টন', 'পিস', 'ফুট'] },
  { id: 'সিমেন্ট', label: 'সিমেন্ট', defaultUnit: 'বস্তা', units: ['বস্তা', 'কেজি', 'পিস'] },
  { id: 'কনক্রিট', label: 'কনক্রিট', defaultUnit: 'গাড়ি', units: ['গাড়ি', 'ফুট', 'সিএফটি', 'ট্রলি'] },
  { id: 'রিং', label: 'রিং', defaultUnit: 'পিস', units: ['পিস', 'কেজি', 'সেট', 'ফুট'] },
  { id: 'অন্যান্য', label: 'অন্যান্য', defaultUnit: 'পিস', units: ['পিস', 'কেজি', 'ফুট', 'লিটার', 'বস্তা', 'গাড়ি'] },
];

export function getUnitOptionsForMaterial(
  materialId?: string,
  currentUnit?: string
): string[] {
  const preset = materialId
    ? CONSTRUCTION_MATERIALS.find((m) => m.id === materialId)
    : undefined;
  const combined = [
    ...(currentUnit?.trim() ? [currentUnit.trim()] : []),
    ...(preset?.units ?? []),
    ...ALL_MATERIAL_UNITS,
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
