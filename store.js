// وضعیت برنامه در حافظه + نوشتن همزمان در IndexedDB
import * as db from './db.js';
import { emptyData, defaultSettings } from './model.js';
import { todayISO } from './jalali.js';

export const state = { data: emptyData(), today: todayISO(), persisted: null };
let listener = () => {};
export const onChange = f => { listener = f; };

export async function load() {
  const d = await db.loadAll();
  state.data = { ...d, settings: { ...defaultSettings(), ...(d.settings || {}) } };
}

export const put = (store, rec) => ({ store, put: { ...rec, updatedAt: Date.now() } });
export const del = (store, id) => ({ store, del: id });
export const settingsOp = patch => ({ store: 'meta', put: { ...state.data.settings, ...patch, id: 'settings' } });

export async function commit(ops) {
  await db.write(ops);
  for (const o of ops) {
    if (o.store === 'meta') { state.data.settings = o.put; continue; }
    const list = state.data[o.store];
    const id = o.put ? o.put.id : o.del;
    const i = list.findIndex(r => r.id === id);
    if (o.put) { if (i >= 0) list[i] = o.put; else list.push(o.put); } else if (i >= 0) list.splice(i, 1);
  }
  askPersist();
  listener();
}

export async function replaceData(data) {
  await db.replaceAll(data);
  await load();
  askPersist();
  listener();
}

export async function askPersist() {
  try {
    if (!navigator.storage?.persist) return;
    state.persisted = (await navigator.storage.persisted()) || (await navigator.storage.persist());
  } catch { /* مرورگر پشتیبانی نمی‌کند */ }
}
