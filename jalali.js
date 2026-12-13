// تبدیل تاریخ شمسی ↔ میلادی (الگوریتم jalaali). تاریخ‌ها در پایگاه داده به شکل ISO میلادی ذخیره می‌شوند.
const BREAKS = [-61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181, 1210, 1635, 2060, 2097, 2192, 2262, 2324, 2394, 2456, 3178];
const div = (a, b) => Math.trunc(a / b);
const mod = (a, b) => a - Math.trunc(a / b) * b;

function jalCal(jy) {
  const gy = jy + 621;
  let leapJ = -14, jp = BREAKS[0], jump = 0;
  for (let i = 1; i < BREAKS.length; i++) {
    const jm = BREAKS[i];
    jump = jm - jp;
    if (jy < jm) break;
    leapJ += div(jump, 33) * 8 + div(mod(jump, 33), 4);
    jp = jm;
  }
  let n = jy - jp;
  leapJ += div(n, 33) * 8 + div(mod(n, 33) + 3, 4);
  if (mod(jump, 33) === 4 && jump - n === 4) leapJ += 1;
  const leapG = div(gy, 4) - div((div(gy, 100) + 1) * 3, 4) - 150;
  const march = 20 + leapJ - leapG;
  if (jump - n < 6) n = n - jump + div(jump + 4, 33) * 33;
  let leap = mod(mod(n + 1, 33) - 1, 4);
  if (leap === -1) leap = 4;
  return { leap, gy, march };
}
function g2d(gy, gm, gd) {
  const d = div((gy + div(gm - 8, 6) + 100100) * 1461, 4) + div(153 * mod(gm + 9, 12) + 2, 5) + gd - 34840408;
  return d - div(div(gy + 100100 + div(gm - 8, 6), 100) * 3, 4) + 752;
}
function d2g(jdn) {
  let j = 4 * jdn + 139361631;
  j = j + div(div(4 * jdn + 183187720, 146097) * 3, 4) * 4 - 3908;
  const i = div(mod(j, 1461), 4) * 5 + 308;
  const gd = div(mod(i, 153), 5) + 1;
  const gm = mod(div(i, 153), 12) + 1;
  return { gy: div(j, 1461) - 100100 + div(8 - gm, 6), gm, gd };
}
function j2d(jy, jm, jd) {
  const r = jalCal(jy);
  return g2d(r.gy, 3, r.march) + (jm - 1) * 31 - div(jm, 7) * (jm - 7) + jd - 1;
}
function d2j(jdn) {
  const gy = d2g(jdn).gy;
  let jy = gy - 621;
  const r = jalCal(jy);
  let k = jdn - g2d(gy, 3, r.march);
  if (k >= 0) {
    if (k <= 185) return { jy, jm: 1 + div(k, 31), jd: mod(k, 31) + 1 };
    k -= 186;
  } else {
    jy -= 1;
    k += 179;
    if (r.leap === 1) k += 1;
  }
  return { jy, jm: 7 + div(k, 30), jd: mod(k, 30) + 1 };
}

export const MONTHS = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];
export const WEEKDAYS = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'];
const pad = n => String(n).padStart(2, '0');

export const isoOfDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayISO = () => isoOfDate(new Date());
const isoToJdn = iso => { const [y, m, d] = iso.split('-').map(Number); return g2d(y, m, d); };
const jdnToIso = jdn => { const g = d2g(jdn); return `${g.gy}-${pad(g.gm)}-${pad(g.gd)}`; };
export const toJ = iso => d2j(isoToJdn(iso));
export const isLeap = jy => jalCal(jy).leap === 0;
export const monthLength = (jy, jm) => (jm <= 6 ? 31 : jm <= 11 ? 30 : isLeap(jy) ? 30 : 29);
export const fromJ = (jy, jm, jd) => jdnToIso(j2d(jy, jm, Math.min(jd, monthLength(jy, jm))));
export const addDays = (iso, n) => jdnToIso(isoToJdn(iso) + n);
export const diffDays = (from, to) => isoToJdn(to) - isoToJdn(from);
/** ۰ = شنبه */
export const weekday = iso => mod(isoToJdn(iso) + 2, 7);

// کلید ماه شمسی به شکل "1405-09"
export const mkey = (jy, jm) => `${jy}-${pad(jm)}`;
export const parseKey = k => k.split('-').map(Number);
export const monthKey = iso => { const j = toJ(iso); return mkey(j.jy, j.jm); };
export const addMonths = (k, n) => {
  const [y, m] = parseKey(k);
  const t = y * 12 + (m - 1) + n;
  return mkey(Math.floor(t / 12), (t % 12) + 1);
};
export const monthDiff = (a, b) => {
  const [ay, am] = parseKey(a), [by, bm] = parseKey(b);
  return (by - ay) * 12 + (bm - am);
};
/** تاریخ سررسید در یک ماه؛ اگر روز مشخص نباشد آخر ماه در نظر گرفته می‌شود */
export const dateInMonth = (k, day) => {
  const [y, m] = parseKey(k);
  return fromJ(y, m, day || monthLength(y, m));
};
export const monthStart = k => dateInMonth(k, 1);
export const monthEnd = k => dateInMonth(k, null);
export const monthName = k => { const [y, m] = parseKey(k); return `${MONTHS[m - 1]} ${y}`; };
