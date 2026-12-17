// Kleine sleutel-waardeopslag in IndexedDB, voor offline gebruik.
// Sleutels: 'boom' (laatste overzicht), 'r:<pad>' ({sha, data}), 'f:<sha>' (foto-Blob), 'boodschappen'.

let dbBelofte;
function db() {
  if (!dbBelofte) {
    dbBelofte = new Promise((ok, fout) => {
      const req = indexedDB.open('recepten', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('kv');
      req.onsuccess = () => ok(req.result);
      req.onerror = () => fout(req.error);
    });
  }
  return dbBelofte;
}

async function tx(modus, fn) {
  const d = await db();
  return new Promise((ok, fout) => {
    const t = d.transaction('kv', modus);
    const store = t.objectStore('kv');
    const req = fn(store);
    t.oncomplete = () => ok(req?.result);
    t.onerror = () => fout(t.error);
    t.onabort = () => fout(t.error);
  });
}

export const lees = (k) => tx('readonly', (s) => s.get(k));
export const bewaar = (k, v) => tx('readwrite', (s) => s.put(v, k));
export const wis = (k) => tx('readwrite', (s) => s.delete(k));
export const sleutels = () => tx('readonly', (s) => s.getAllKeys());
export const wisAlles = () => tx('readwrite', (s) => s.clear());
