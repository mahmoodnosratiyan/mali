// اعداد فارسی و مبالغ. همه مبالغ عدد صحیح و به «تومان» هستند.
import { toJ, MONTHS, WEEKDAYS, weekday, parseKey, diffDays } from './jalali.js';

export const fa = v => String(v).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);
export const en = v => String(v)
  .replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
  .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));

/** ورودی کاربر (فارسی/لاتین، با جداکننده یا اعشار) → عدد؛ نامعتبر = NaN */
export function parseNum(v) {
  const s = en(v ?? '').replace(/[٬,،\s‌‎‏]/g, '').replace(/[٫/]/g, '.');
  if (s === '' || !/^-?(\d+(\.\d*)?|\.\d+)$/.test(s)) return NaN;
  return Number(s);
}
const group = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '٬');
const neg = (n, s) => (n < 0 ? `⁦−${s}⁩` : s);

export const num = n => neg(n, fa(group(Math.abs(Math.round(n)))));
export const money = n => `${num(n)} تومان`;

/** خلاصه برای کارت‌ها: ۱٫۶۱ میلیارد */
export function short(n) {
  const a = Math.abs(n);
  const f = (v, unit) => neg(n, `${fa(String(Number(v.toFixed(2))).replace('.', '٫'))} ${unit}`);
  if (a >= 1e9) return f(a / 1e9, 'میلیارد');
  if (a >= 1e6) return f(a / 1e6, 'میلیون');
  if (a >= 1e3) return f(a / 1e3, 'هزار');
  return num(n);
}

/** خوانش دقیق برای جلوگیری از خطای صفرها: «۶ میلیون و ۵۰۰ هزار تومان» */
export function words(n) {
  n = Math.round(Math.abs(n));
  if (!n) return 'صفر تومان';
  const parts = [];
  for (const [v, u] of [[1e9, 'میلیارد'], [1e6, 'میلیون'], [1e3, 'هزار'], [1, '']]) {
    const q = Math.floor(n / v);
    if (q) parts.push(`${fa(q)}${u ? ' ' + u : ''}`);
    n %= v;
  }
  return `${parts.join(' و ')} تومان`;
}

export const pct = r => `${fa(Math.round(Math.max(0, r) * 100))}٪`;
export const jdate = iso => { const j = toJ(iso); return `${fa(j.jd)} ${MONTHS[j.jm - 1]} ${fa(j.jy)}`; };
export const jshort = iso => { const j = toJ(iso); return `${fa(j.jd)} ${MONTHS[j.jm - 1]}`; };
export const jlong = iso => `${WEEKDAYS[weekday(iso)]} ${jdate(iso)}`;
export const jmonth = k => { const [y, m] = parseKey(k); return `${MONTHS[m - 1]} ${fa(y)}`; };
export function relDay(today, iso) {
  const d = diffDays(today, iso);
  if (d === 0) return 'امروز';
  if (d === 1) return 'فردا';
  if (d === -1) return 'دیروز';
  return d > 0 ? `${fa(d)} روز دیگر` : `${fa(-d)} روز گذشته`;
}
