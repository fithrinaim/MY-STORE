// Simpanan dalam phone. Setiap panggilan ialah satu transaksi: semua masuk atau tiada langsung.
let conn;
function open() {
  return conn ||= new Promise((ok, no) => {
    const q = indexedDB.open('my-store', 1);
    q.onupgradeneeded = () => { for (const s of ['baju', 'rekod', 'tetapan']) q.result.createObjectStore(s, { keyPath: 'id' }); };
    q.onsuccess = () => ok(q.result); q.onerror = () => { conn = null; no(q.error); };
  });
}
async function tx(stores, mode, fn) {
  const db = await open();
  return new Promise((ok, no) => {
    const t = db.transaction(stores, mode); const out = fn(t);
    t.oncomplete = () => ok(out); t.onerror = t.onabort = () => no(t.error);
  });
}
export async function loadAll() {
  const q = await tx(['baju', 'rekod', 'tetapan'], 'readonly', t => ['baju', 'rekod', 'tetapan'].map(s => t.objectStore(s).getAll()));
  return { baju: q[0].result, rekod: q[1].result, tetapan: Object.fromEntries(q[2].result.map(x => [x.id, x.value])) };
}
export const save = writes => tx([...new Set(writes.map(w => w[0]))], 'readwrite', t => { for (const [s, v] of writes) t.objectStore(s).put(v); });
export const replaceAll = (baju, rekod) => tx(['baju', 'rekod'], 'readwrite', t => {
  for (const [s, list] of [['baju', baju], ['rekod', rekod]]) { const o = t.objectStore(s); o.clear(); for (const v of list) o.put(v); }
});
