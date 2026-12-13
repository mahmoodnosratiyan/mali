// پشتیبان‌گیری: JSON (اختیاری رمزگذاری‌شده با AES-256-GCM)، CSV، اعتبارسنجی و ادغام بدون تکرار.
import { COLLECTIONS } from './db.js';
import { defaultSettings, category, INCOME_STATUS } from './model.js';
import { toJ } from './jalali.js';
import * as F from './finance.js';

const APP = 'mali-man';
const ITERATIONS = 600000;

export const makeBackup = data => ({
  app: APP, format: 1, exportedAt: new Date().toISOString(),
  data: { ...Object.fromEntries(COLLECTIONS.map(c => [c, data[c] || []])), settings: data.settings },
});

const b64 = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

async function deriveKey(password, salt, iterations) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function encryptBackup(backup, password) {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt, ITERATIONS);
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(backup))));
  return { app: APP, format: 1, encrypted: true, iterations: ITERATIONS, salt: b64(salt), iv: b64(iv), payload: b64(cipher) };
}

export async function decryptBackup(box, password) {
  const iterations = Number(box.iterations);
  if (!(iterations >= 1000 && iterations <= 5e6)) throw new Error('فایل رمزشده معتبر نیست');
  try {
    const key = await deriveKey(password, unb64(box.salt), iterations);
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv) }, key, unb64(box.payload));
    return JSON.parse(new TextDecoder().decode(plain));
  } catch { throw new Error('رمز اشتباه است یا فایل آسیب دیده'); }
}

export function parseFile(text) {
  let obj;
  try { obj = JSON.parse(text.replace(/^\uFEFF/, '')); } catch { throw new Error('این فایل JSON معتبر نیست'); }
  if (!obj || obj.app !== APP) throw new Error('این فایل، پشتیبان این برنامه نیست');
  if (obj.format > 1) throw new Error('این پشتیبان با نسخه جدیدتری ساخته شده است');
  return obj;
}

/* ---------- اعتبارسنجی ---------- */
const isDate = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
const isMonth = v => typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);
const isAmount = v => Number.isSafeInteger(v) && v >= 0;
const RULES = {
  incomes: r => isDate(r.date) && isAmount(r.amount) && r.status in INCOME_STATUS && (r.status !== 'received' || isDate(r.receivedDate)),
  recurring: r => isAmount(r.amount) && isMonth(r.startMonth),
  expenses: r => isDate(r.date) && isAmount(r.amount),
  budgets: r => isAmount(r.limit),
  obligations: r => isAmount(r.amount) && isMonth(r.startMonth) && (r.count == null || (Number.isInteger(r.count) && r.count > 0))
    && (r.dueDay == null || (Number.isInteger(r.dueDay) && r.dueDay >= 1 && r.dueDay <= 31)) && [1, 2, 3, 6, 12].includes(r.interval || 1),
  payments: r => ['obligation', 'debt', 'furnish'].includes(r.kind) && typeof r.refId === 'string' && isDate(r.date) && isAmount(r.amount),
  debts: r => ['personal', 'house'].includes(r.kind) && isAmount(r.initial) && (r.expectedDate == null || isDate(r.expectedDate)),
  assets: r => (r.estimated == null || isAmount(r.estimated)) && (r.current == null || isAmount(r.current)),
  goals: r => typeof r.type === 'string' && (r.target == null || isAmount(r.target)) && (r.targetMonth == null || isMonth(r.targetMonth)),
  furnish: r => isAmount(r.estimate),
  checkins: r => isDate(r.id),
};

export function sanitize(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('فایل پشتیبان داده‌ای ندارد');
  const data = {}; let dropped = 0;
  for (const c of COLLECTIONS) {
    const list = Array.isArray(raw[c]) ? raw[c] : [];
    data[c] = list.filter(r => r && typeof r.id === 'string' && r.id && RULES[c](r));
    dropped += list.length - data[c].length;
  }
  const d = defaultSettings(), s = raw.settings || {}, out = { ...d };
  for (const k of ['openingAt', 'livingCap', 'livingTarget', 'furnishEstimate', 'personalDebtBuffer']) if (isAmount(s[k])) out[k] = s[k];
  if (Number.isSafeInteger(s.openingBalance)) out.openingBalance = s.openingBalance;
  for (const k of ['openingDate', 'goalsReviewedAt', 'lastBackupAt']) if (isDate(s[k])) out[k] = s[k];
  if (isMonth(s.trackingStart)) out.trackingStart = s.trackingStart;
  if (['system', 'light', 'dark'].includes(s.theme)) out.theme = s.theme;
  if (Array.isArray(s.incomeSources) && s.incomeSources.length) out.incomeSources = s.incomeSources.filter(x => x && typeof x.id === 'string' && typeof x.title === 'string');
  if (s.reminders && typeof s.reminders === 'object') out.reminders = { ...d.reminders, ...s.reminders };
  out.started = true;
  out.setupDone = s.setupDone === true;
  data.settings = out;
  return { data, dropped };
}

/* ---------- ادغام بدون داده تکراری ---------- */
const PRINT = {
  recurring: r => [r.title, r.amount], obligations: r => [r.title, r.amount, r.startMonth], debts: r => [r.kind, r.creditor, r.initial],
  furnish: r => [r.title, r.estimate], assets: r => [r.title], goals: r => [r.type, r.title, r.target],
  incomes: r => [r.date, r.amount, r.source, r.status, r.title, r.note, r.month], expenses: r => [r.date, r.amount, r.category, r.note],
  payments: r => [r.kind, r.refId, r.month, r.date, r.amount],
};
// والدها اول تا ارجاع‌ها درست بازنویسی شوند
const ORDER = ['recurring', 'obligations', 'debts', 'furnish', 'assets', 'goals', 'budgets', 'checkins', 'incomes', 'expenses', 'payments'];

export function mergeData(current, incoming) {
  const ops = [], idMap = new Map();
  let added = 0, updated = 0, skipped = 0;
  for (const c of ORDER) {
    const byId = new Map(current[c].map(r => [r.id, r]));
    const incomingIds = new Set((incoming[c] || []).map(r => r.id));
    const free = new Map(); // رکوردهای فعلی که همتای هم‌شناسه ندارند
    if (PRINT[c]) for (const r of current[c]) if (!incomingIds.has(r.id)) {
      const k = JSON.stringify(PRINT[c](r));
      if (!free.has(k)) free.set(k, []);
      free.get(k).push(r);
    }
    for (const original of incoming[c] || []) {
      const r = { ...original };
      if (c === 'payments' && idMap.has(r.refId)) r.refId = idMap.get(r.refId);
      if (c === 'incomes' && idMap.has(r.recurringId)) r.recurringId = idMap.get(r.recurringId);
      const same = byId.get(r.id);
      if (same) {
        if ((r.updatedAt || 0) > (same.updatedAt || 0)) { ops.push({ store: c, put: r }); updated++; } else skipped++;
        continue;
      }
      const twin = PRINT[c] && free.get(JSON.stringify(PRINT[c](r)))?.shift();
      if (twin) { idMap.set(r.id, twin.id); skipped++; continue; }
      ops.push({ store: c, put: r }); added++;
    }
  }
  const merged = mergeSettings(current.settings, incoming.settings);
  if (merged) ops.push({ store: 'meta', put: merged });
  return { ops, added, updated, skipped };
}

/** فقط جاهای خالی تنظیمات فعلی را پر می‌کند؛ مقدار واردشده کاربر دست نمی‌خورد */
export function mergeSettings(cur, inc) {
  if (!inc) return null;
  const next = { ...cur, id: 'settings' };
  for (const k of ['livingCap', 'livingTarget', 'furnishEstimate', 'personalDebtBuffer']) if (!next[k] && inc[k]) next[k] = inc[k];
  if (next.openingBalance == null && inc.openingBalance != null) Object.assign(next, { openingBalance: inc.openingBalance, openingDate: inc.openingDate, openingAt: inc.openingAt });
  if (inc.trackingStart && inc.trackingStart < next.trackingStart) next.trackingStart = inc.trackingStart;
  const pristine = JSON.stringify(cur.incomeSources) === JSON.stringify(defaultSettings().incomeSources);
  const base = pristine ? inc.incomeSources : cur.incomeSources;
  const extra = (pristine ? cur.incomeSources : inc.incomeSources).filter(s => !base.some(b => b.id === s.id || b.title === s.title));
  next.incomeSources = pristine ? base : [...base, ...extra];
  next.started = true;
  return JSON.stringify(next) === JSON.stringify({ ...cur, id: 'settings' }) ? null : next;
}

/* ---------- CSV ---------- */
const cell = v => {
  let s = String(v ?? '');
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`; // جلوگیری از اجرای فرمول در اکسل
  return `"${s.replace(/"/g, '""')}"`;
};
const csv = rows => '\uFEFF' + rows.map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';
const jd = iso => { if (!iso) return ''; const j = toJ(iso); return `${j.jy}/${String(j.jm).padStart(2, '0')}/${String(j.jd).padStart(2, '0')}`; };

export function transactionsCSV(data) {
  const rows = [];
  const src = id => data.settings.incomeSources.find(s => s.id === id)?.title || id || '';
  for (const i of data.incomes) rows.push(['درآمد', i.status === 'received' ? i.receivedDate : i.date, src(i.source), i.title, i.amount, INCOME_STATUS[i.status], i.note]);
  for (const e of data.expenses) rows.push(['هزینه', e.date, category(e.category).title, '', e.amount, e.necessity === 'extra' ? 'غیرضروری' : 'ضروری', e.note]);
  const names = { obligation: ['پرداخت تعهد', 'obligations', 'title'], debt: ['پرداخت بدهی', 'debts', 'creditor'], furnish: ['تجهیز خانه', 'furnish', 'title'] };
  for (const p of data.payments) {
    const [type, store, key] = names[p.kind];
    rows.push([type, p.date, data[store].find(x => x.id === p.refId)?.[key] || '(حذف‌شده)', '', p.amount, 'پرداخت‌شده', p.note]);
  }
  rows.sort((a, b) => a[1].localeCompare(b[1]));
  return csv([['نوع', 'تاریخ شمسی', 'تاریخ میلادی', 'دسته/منبع', 'عنوان', 'مبلغ (تومان)', 'وضعیت', 'توضیح'],
    ...rows.map(([t, d, a, b, amt, st, n]) => [t, jd(d), d, a, b, amt, st, n])]);
}

export function balancesCSV(data) {
  const rows = [['نوع', 'عنوان', 'مبلغ (تومان)', 'مانده (تومان)', 'شروع', 'پایان', 'روز سررسید']];
  for (const o of data.obligations) rows.push(['تعهد دوره‌ای', o.title, o.amount, '', o.startMonth, F.endMonth(o) || 'ادامه‌دار', o.dueDay || '']);
  for (const d of data.debts) rows.push([d.kind === 'house' ? 'بدهی خانه' : 'بدهی شخصی', d.creditor, d.initial, F.debtRemaining(data, d), '', jd(d.expectedDate), '']);
  for (const a of data.assets) rows.push(['دارایی', a.title, a.current ?? a.estimated ?? '', '', '', '', '']);
  return csv(rows);
}
