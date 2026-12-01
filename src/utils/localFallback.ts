/**
 * Scoped local storage persistence helper used as a seamless fallback
 * if Firestore security rules for newly added collections have not yet
 * been deployed on a shared/remixed Firebase project.
 */

export function isPermissionDeniedError(err: unknown): boolean {
  if (!err) return false;
  const code = (err as { code?: string })?.code ?? '';
  const msg = err instanceof Error ? err.message : String(err);
  return (
    code === 'permission-denied' ||
    msg.toLowerCase().includes('missing or insufficient permissions') ||
    msg.toLowerCase().includes('permission-denied')
  );
}

export function loadLocalList<T>(uid: string, key: string): T[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(`halkhata_v2_${uid}_${key}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

export function saveLocalList<T>(uid: string, key: string, list: T[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(`halkhata_v2_${uid}_${key}`, JSON.stringify(list));
  } catch {
    // Ignore quota errors
  }
}

export function loadLocalMap<T>(uid: string, key: string): Record<string, T> {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(`halkhata_v2_${uid}_${key}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, T>)
      : {};
  } catch {
    return {};
  }
}

export function saveLocalMap<T>(uid: string, key: string, map: Record<string, T>): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(`halkhata_v2_${uid}_${key}`, JSON.stringify(map));
  } catch {
    // Ignore quota errors
  }
}

export function loadLocalPinConfig(
  uid: string
): { pinEnabled: boolean; pinHash: string; pinSalt: string } | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(`halkhata_v2_${uid}_pin`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      pinEnabled?: boolean;
      pinHash?: string;
      pinSalt?: string;
    };
    if (typeof parsed.pinEnabled !== 'boolean') return null;
    return {
      pinEnabled: parsed.pinEnabled,
      pinHash: parsed.pinHash ?? '',
      pinSalt: parsed.pinSalt ?? '',
    };
  } catch {
    return null;
  }
}

export function saveLocalPinConfig(
  uid: string,
  config: { pinEnabled: boolean; pinHash: string; pinSalt: string }
): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(`halkhata_v2_${uid}_pin`, JSON.stringify(config));
  } catch {
    // Ignore quota errors
  }
}
