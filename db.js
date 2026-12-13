// لایه ذخیره‌سازی IndexedDB. همه نوشتن‌ها تراکنشی هستند.
export const COLLECTIONS = ['incomes', 'recurring', 'expenses', 'budgets', 'obligations', 'payments', 'debts', 'assets', 'goals', 'furnish', 'checkins'];
const NAME = 'mali-man', VERSION = 1;
let dbp = null;

function open() {
  dbp ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const s of [...COLLECTIONS, 'meta']) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: 'id' });
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => { db.close(); dbp = null; };
      db.onclose = () => { dbp = null; };
      resolve(db);
    };
    req.onerror = () => { dbp = null; reject(req.error); };
  });
  return dbp;
}

async function tx(stores, mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(stores, mode);
    const out = fn(t);
    t.oncomplete = () => resolve(out);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('تراکنش لغو شد'));
  });
}

export async function loadAll() {
  const all = [...COLLECTIONS, 'meta'];
  const reqs = {};
  await tx(all, 'readonly', t => { for (const s of all) reqs[s] = t.objectStore(s).getAll(); });
  const data = {};
  for (const s of COLLECTIONS) data[s] = reqs[s].result;
  data.settings = reqs.meta.result.find(x => x.id === 'settings') || null;
  return data;
}

/** ops: [{store, put}] یا [{store, del}] — همه با هم انجام می‌شوند یا هیچ‌کدام */
export async function write(ops) {
  if (!ops.length) return;
  const stores = [...new Set(ops.map(o => o.store))];
  await tx(stores, 'readwrite', t => {
    for (const o of ops) {
      const s = t.objectStore(o.store);
      if (o.put) s.put(o.put); else s.delete(o.del);
    }
  });
}

export async function replaceAll(data) {
  const all = [...COLLECTIONS, 'meta'];
  await tx(all, 'readwrite', t => {
    for (const s of all) t.objectStore(s).clear();
    for (const s of COLLECTIONS) for (const r of data[s] || []) t.objectStore(s).put(r);
    if (data.settings) t.objectStore('meta').put({ ...data.settings, id: 'settings' });
  });
}

export const wipe = () => replaceAll({});
