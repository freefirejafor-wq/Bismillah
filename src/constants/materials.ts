export interface MaterialPreset {
  id: string;
  label: string;
  defaultUnit: string;
  units: string[];
}

export const CONSTRUCTION_MATERIALS: MaterialPreset[] = [
  { id: 'ইট', label: 'ইট', defaultUnit: 'হাজার', units: ['হাজার', 'পিস', 'গাড়ি'] },
  { id: 'বালু', label: 'বালু', defaultUnit: 'গাড়ি', units: ['গাড়ি', 'ফুট', 'ট্রলি'] },
  { id: 'রড', label: 'রড', defaultUnit: 'কেজি', units: ['কেজি', 'টন', 'পিস'] },
  { id: 'সিমেন্ট', label: 'সিমেন্ট', defaultUnit: 'বস্তা', units: ['বস্তা'] },
  { id: 'কনক্রিট', label: 'কনক্রিট', defaultUnit: 'গাড়ি', units: ['গাড়ি', 'ফুট', 'ট্রলি'] },
  { id: 'রিং', label: 'রিং', defaultUnit: 'পিস', units: ['পিস', 'সেট'] },
  { id: 'অন্যান্য', label: 'অন্যান্য', defaultUnit: 'পিস', units: ['পিস', 'বস্তা', 'গাড়ি', 'কেজি'] },
];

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
