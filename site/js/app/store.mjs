// 共通書式（空のひな形）だけを、このブラウザの IndexedDB に覚えておく。
// 入力した事件の情報（state）は扱わない。覚えるのは、利用者が読み込ませた共通書式のうち、
// 入力欄が空であることを確かめたもの（kyotsu.mjs の checkTemplate）だけ。
const DB = 'hokendaii-template', STORE = 'files', KEY = 'kyotsu';

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function tx(mode, fn) {
  return openDb().then((db) => new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const req = fn(t.objectStore(STORE));
    t.oncomplete = () => { db.close(); resolve(req.result); };
    t.onerror = () => { db.close(); reject(t.error); };
  }));
}

export const templateStoreAvailable = () => { try { return typeof indexedDB !== 'undefined'; } catch { return false; } };
// { name, buf, savedAt } か null
export async function loadTemplate() {
  if (!templateStoreAvailable()) return null;
  const v = await tx('readonly', (s) => s.get(KEY));
  return v && v.buf instanceof ArrayBuffer ? { name: String(v.name), buf: v.buf, savedAt: String(v.savedAt) } : null;
}
export function saveTemplate(name, buf) {
  return tx('readwrite', (s) => s.put({ name: String(name), buf, savedAt: new Date().toISOString().slice(0, 10) }, KEY));
}
export function forgetTemplate() {
  return tx('readwrite', (s) => s.delete(KEY));
}
