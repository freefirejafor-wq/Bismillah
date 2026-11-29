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
