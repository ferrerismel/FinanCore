import type { FinanCoreState } from '../domain/types';

const DB_NAME = 'financore_offline_db';
const DB_VERSION = 1;
const STORE_NAME = 'ledger_state';
const STATE_KEY = 'primary';
const LS_FALLBACK_KEY = 'financore_state_v1';

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Error opening IndexedDB'));
  });
}

export async function loadPersistedState(): Promise<FinanCoreState | null> {
  // Primary: IndexedDB
  try {
    const db = await openDB();
    const result = await new Promise<FinanCoreState | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(STATE_KEY);
      getReq.onsuccess = () => resolve((getReq.result as FinanCoreState) ?? null);
      getReq.onerror = () => reject(getReq.error);
    });
    db.close();
    if (result && result.schemaVersion && Array.isArray(result.accounts)) {
      return result;
    }
  } catch {
    // Fallback to localStorage below
  }

  try {
    const raw = localStorage.getItem(LS_FALLBACK_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as FinanCoreState;
    if (parsed && parsed.schemaVersion && Array.isArray(parsed.accounts)) {
      return parsed;
    }
  } catch {
    return null;
  }

  return null;
}

export async function savePersistedState(state: FinanCoreState): Promise<void> {
  // Persist synchronously to localStorage for crash/quick-reload safety, and asynchronously to IndexedDB for large capacity.
  try {
    localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(state));
  } catch {
    // Quota exceeded on large ledgers; IndexedDB will hold it.
  }

  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(state, STATE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignored if IndexedDB unavailable
  }
}

export async function clearPersistedState(): Promise<void> {
  try {
    localStorage.removeItem(LS_FALLBACK_KEY);
  } catch {
    // Ignore
  }
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(STATE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore
  }
}
