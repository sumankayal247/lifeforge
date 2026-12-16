const DB = 'lifeforge', STORE = 'saves';
function open(): Promise<IDBDatabase> { return new Promise((res, rej) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(STORE); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
export async function putSave(data: ArrayBuffer): Promise<void> { const db = await open(); await new Promise<void>((res, rej) => { const t = db.transaction(STORE, 'readwrite'); t.objectStore(STORE).put(data, 'autosave'); t.oncomplete = () => res(); t.onerror = () => rej(t.error); }); db.close(); }
export async function getSave(): Promise<ArrayBuffer | null> { const db = await open(); const v = await new Promise<ArrayBuffer | null>((res, rej) => { const r = db.transaction(STORE).objectStore(STORE).get('autosave'); r.onsuccess = () => res((r.result as ArrayBuffer) ?? null); r.onerror = () => rej(r.error); }); db.close(); return v; }
export async function clearSave(): Promise<void> { const db = await open(); await new Promise<void>((res) => { const t = db.transaction(STORE, 'readwrite'); t.objectStore(STORE).delete('autosave'); t.oncomplete = () => res(); }); db.close(); }
/** Move an autosave that would not load out of the way instead of destroying it. */
export async function backupSave(): Promise<void> {
  const data = await getSave(); if (!data) return;
  const db = await open();
  await new Promise<void>((res, rej) => { const t = db.transaction(STORE, 'readwrite'); t.objectStore(STORE).put(data, 'autosave-unreadable'); t.objectStore(STORE).delete('autosave'); t.oncomplete = () => res(); t.onerror = () => rej(t.error); });
  db.close();
}
