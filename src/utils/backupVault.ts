export interface AutoBackupSnapshot {
  id: string;
  isoDate: string;
  timestamp: number;
  label: string;
  customerCount: number;
  transactionCount: number;
  supplierCount: number;
  memoCount: number;
  payloadJson: string;
}

const DB_NAME = 'halkhata_backup_vault_v1';
const STORE_NAME = 'snapshots';
const MAX_SNAPSHOTS = 7;

function localKey(uid: string): string {
  return `halkhata_auto_backups_v1_${uid}`;
}

function openVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'uid' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

function readLocalFallback(uid: string): AutoBackupSnapshot[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(localKey(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as AutoBackupSnapshot[]) : [];
  } catch {
    return [];
  }
}

function writeLocalFallback(uid: string, list: AutoBackupSnapshot[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    // Keep only last 2 in localStorage fallback to respect 5MB quota
    localStorage.setItem(localKey(uid), JSON.stringify(list.slice(0, 2)));
  } catch {
    // Ignore quota errors
  }
}

export async function loadAutoBackupSnapshots(uid: string): Promise<AutoBackupSnapshot[]> {
  if (!uid) return [];
  try {
    const db = await openVaultDb();
    const result = await new Promise<AutoBackupSnapshot[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(uid);
      req.onsuccess = () => {
        const rec = req.result as { uid: string; list?: AutoBackupSnapshot[] } | undefined;
        resolve(Array.isArray(rec?.list) ? rec.list : []);
      };
      req.onerror = () => reject(req.error ?? new Error('Read failed'));
    });
    db.close();
    return result;
  } catch {
    return readLocalFallback(uid);
  }
}

export async function saveAutoBackupSnapshot(
  uid: string,
  snapshot: AutoBackupSnapshot,
  options?: { replaceToday?: boolean }
): Promise<AutoBackupSnapshot[]> {
  if (!uid) return [];
  const existing = await loadAutoBackupSnapshots(uid);
  const filtered = options?.replaceToday
    ? existing.filter((s) => !(s.isoDate === snapshot.isoDate && s.id.startsWith('auto_')))
    : existing.filter((s) => s.id !== snapshot.id);
  const next = [snapshot, ...filtered]
    .sort((a, b) => b.timestamp - a.timestamp)
    .slice(0, MAX_SNAPSHOTS);

  try {
    const db = await openVaultDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put({ uid, list: next });
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error ?? new Error('Write failed'));
    });
    db.close();
  } catch {
    writeLocalFallback(uid, next);
  }
  return next;
}
