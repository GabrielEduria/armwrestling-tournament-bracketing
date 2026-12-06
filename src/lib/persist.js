// Crash-safe persistence: every action is written to localStorage (synchronously) and IndexedDB,
// with a rolling history of the last 20 snapshots in IndexedDB.
export const LS_KEY = 'awb-state-v1';
const DB_NAME = 'awb-db';
const KV = 'kv';
const HIST = 'history';
export const HISTORY_MAX = 20;

let dbPromise = null;

export function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('IndexedDB unavailable'));
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(KV)) db.createObjectStore(KV);
      if (!db.objectStoreNames.contains(HIST)) db.createObjectStore(HIST, { keyPath: 'hid', autoIncrement: true });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  dbPromise.catch(() => (dbPromise = null));
  return dbPromise;
}

// For tests: forget the cached connection (simulates a page reload).
export function resetDbConnection() {
  if (dbPromise) dbPromise.then((db) => db.close()).catch(() => {});
  dbPromise = null;
}

export function saveLocal(state) {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('aborted'));
  });
}

// Writes current state and appends a history snapshot (unless addHistory is false), trimming to 20.
export async function saveIdb(state, addHistory = true) {
  const db = await openDb();
  // 'strict' makes the browser flush the save to the disk before reporting it done, so a power cut
  // right after a result can't lose it (Chrome's default only hands it to the operating system).
  let tx;
  try {
    tx = db.transaction([KV, HIST], 'readwrite', { durability: 'strict' });
  } catch {
    tx = db.transaction([KV, HIST], 'readwrite');
  }
  const plain = JSON.parse(JSON.stringify(state));
  tx.objectStore(KV).put(plain, 'current');
  if (addHistory) {
    const hs = tx.objectStore(HIST);
    hs.add({ savedAt: state.savedAt, version: state.version, lastAction: state.lastAction, state: plain });
    const keysReq = hs.getAllKeys();
    keysReq.onsuccess = () => {
      const keys = keysReq.result;
      // getAllKeys runs before the add is counted in some engines; trim using count + 1 safety
      const extra = keys.length - HISTORY_MAX;
      for (let i = 0; i < extra; i++) hs.delete(keys[i]);
    };
  }
  await txDone(tx);
  return true;
}

function readLocal() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

async function readIdb() {
  try {
    const db = await openDb();
    const tx = db.transaction(KV, 'readonly');
    const req = tx.objectStore(KV).get('current');
    return await new Promise((res, rej) => {
      req.onsuccess = () => res(req.result || null);
      req.onerror = () => rej(req.error);
    });
  } catch {
    return null;
  }
}

export const newer = (a, b) => {
  if (!a) return b;
  if (!b) return a;
  if ((a.savedAt || 0) !== (b.savedAt || 0)) return (a.savedAt || 0) > (b.savedAt || 0) ? a : b;
  return (a.version || 0) >= (b.version || 0) ? a : b;
};

// Reads both stores and returns the newest valid copy: {state, source} or null.
export async function loadState() {
  const ls = readLocal();
  const idb = await readIdb();
  const best = newer(ls, idb);
  if (!best) return null;
  return { state: best, source: best === ls ? 'localStorage' : 'IndexedDB' };
}

export async function listHistory() {
  try {
    const db = await openDb();
    const tx = db.transaction(HIST, 'readonly');
    const req = tx.objectStore(HIST).getAll();
    const all = await new Promise((res, rej) => {
      req.onsuccess = () => res(req.result || []);
      req.onerror = () => rej(req.error);
    });
    return all.sort((a, b) => b.hid - a.hid);
  } catch {
    return [];
  }
}

export async function requestPersistence() {
  try {
    if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist();
  } catch {
    /* ignore */
  }
  return false;
}

const pad = (n) => String(n).padStart(2, '0');
export function backupFileName(state, reason, date = new Date()) {
  const n = state.divisions.reduce((s, d) => s + (d.rounds || []).flatMap((r) => r.matches).filter((m) => m.kind === 'result' || m.kind === 'noshow').length, 0);
  const stamp = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}_${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}`;
  return `tournament-backup_${stamp}_${reason || `after-result-${n}`}.json`;
}

export function downloadJson(state, reason) {
  const name = backupFileName(state, reason);
  const blob = new Blob([JSON.stringify(state, null, 1)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return name;
}

export const fmtTime = (t) => {
  if (!t) return '--:--:--';
  const d = new Date(t);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
};

// ---- Backup folder (Chrome / Edge on a computer) -------------------------------------------
// The organiser picks a folder once; backup files are then written into it silently instead of
// showing up as downloads. The folder handle is remembered in IndexedDB. After the page reloads
// the browser may ask for permission again (one tap).
export const folderSupported = () => typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';

async function kvGet(key) {
  try {
    const db = await openDb();
    const req = db.transaction(KV, 'readonly').objectStore(KV).get(key);
    return await new Promise((res, rej) => {
      req.onsuccess = () => res(req.result ?? null);
      req.onerror = () => rej(req.error);
    });
  } catch {
    return null;
  }
}
async function kvSet(key, value) {
  const db = await openDb();
  const tx = db.transaction(KV, 'readwrite');
  if (value == null) tx.objectStore(KV).delete(key);
  else tx.objectStore(KV).put(value, key);
  await new Promise((res, rej) => {
    tx.oncomplete = res;
    tx.onerror = () => rej(tx.error);
  });
}

export const getBackupFolder = () => kvGet('backupDir');
export const forgetBackupFolder = () => kvSet('backupDir', null);

export async function pickBackupFolder() {
  const dir = await window.showDirectoryPicker({ id: 'awb-backups', mode: 'readwrite', startIn: 'documents' });
  await kvSet('backupDir', dir);
  return dir;
}

// 'granted' | 'prompt' | 'denied'. With ask=true it shows the browser prompt (needs a tap).
export async function folderPermission(dir, ask = false) {
  if (!dir?.queryPermission) return 'denied';
  const opts = { mode: 'readwrite' };
  let p = await dir.queryPermission(opts);
  if (p !== 'granted' && ask) p = await dir.requestPermission(opts);
  return p;
}

export async function writeBackupToFolder(dir, state, reason) {
  const name = backupFileName(state, reason);
  const file = await dir.getFileHandle(name, { create: true });
  const w = await file.createWritable();
  await w.write(JSON.stringify(state, null, 1));
  await w.close();
  return name;
}

// Certificates folder (separate from the backup folder), remembered like the backup folder.
// Certificate designs uploaded on this laptop (a new export from Canva): {blob, name, at}.
export const getCertDesign = (key) => kvGet(`certDesign:${key}`);
export const setCertDesign = (key, value) => kvSet(`certDesign:${key}`, value);

export const getCertFolder = () => kvGet('certDir');
export async function pickCertFolder() {
  const dir = await window.showDirectoryPicker({ id: 'awb-certificates', mode: 'readwrite', startIn: 'documents' });
  await kvSet('certDir', dir);
  return dir;
}
