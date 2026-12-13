// ابزارهای رابط کاربری: قالب امن HTML، پنجره‌های پایین‌صفحه و فیلدهای فرم
import { fa, en, parseNum, words, jmonth } from './format.js';
import { MONTHS, toJ, fromJ, monthLength, parseKey, mkey, todayISO } from './jalali.js';

class Safe { constructor(s) { this.s = s; } toString() { return this.s; } }
export const esc = v => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const out = v => (v instanceof Safe ? v.s : Array.isArray(v) ? v.map(out).join('') : v === false || v == null ? '' : esc(v));
/** همه مقادیر درون‌قالبی به‌صورت خودکار ایمن‌سازی می‌شوند */
export const html = (strings, ...values) => new Safe(strings.reduce((a, s, i) => a + s + (i < values.length ? out(values[i]) : ''), ''));
export const render = (el, safe) => { el.innerHTML = out(safe); };

/* ---------- پیام کوتاه ---------- */
let toastTimer;
export function toast(message, action, ms = action ? 6000 : 3200) {
  const t = document.getElementById('toast');
  render(t, html`<span>${message}</span>${action ? html`<button type="button">${action.label}</button>` : ''}`);
  t.classList.add('show');
  if (action) t.querySelector('button').onclick = () => { t.classList.remove('show'); action.run(); };
  clearTimeout(toastTimer);
  if (ms) toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}

/* ---------- پنجره پایین‌صفحه ---------- */
const stack = [];
export function openSheet({ title, body, submit = 'ذخیره', onSubmit, actions = [], onMount }) {
  const wrap = document.createElement('div');
  wrap.className = 'sheet-wrap';
  render(wrap, html`<div class="backdrop"></div>
    <form class="sheet" role="dialog" aria-modal="true" aria-label="${title}" novalidate>
      <header><h2>${title}</h2><button type="button" class="x" aria-label="بستن">✕</button></header>
      <div class="sheet-body">${body}<p class="error" role="alert"></p></div>
      <footer>
        ${onSubmit ? html`<button type="submit" class="btn primary">${submit}</button>` : ''}
        ${actions.map((a, i) => html`<button type="button" class="btn ${a.danger ? 'danger' : ''}" data-i="${i}">${a.label}</button>`)}
      </footer>
    </form>`);
  document.body.append(wrap);
  document.body.classList.add('locked');
  const t = document.getElementById('toast');
  if (!t.querySelector('button')) t.classList.remove('show');
  const form = wrap.querySelector('form');
  const close = () => {
    const i = stack.indexOf(close);
    if (i >= 0) stack.splice(i, 1);
    wrap.remove();
    if (!stack.length) document.body.classList.remove('locked');
  };
  stack.push(close);
  wrap.querySelector('.backdrop').onclick = close;
  wrap.querySelector('.x').onclick = close;
  const showError = msg => { const e = form.querySelector('.error'); e.textContent = msg || ''; if (msg) e.scrollIntoView({ block: 'nearest' }); };
  let busy = false;
  form.addEventListener('submit', async ev => {
    ev.preventDefault();
    if (busy || !onSubmit) return;
    busy = true; showError('');
    try {
      if ((await onSubmit(form, close)) !== false) close();
    } catch (e) { showError(e.message || String(e)); }
    busy = false;
  });
  actions.forEach((a, i) => wrap.querySelector(`[data-i="${i}"]`).addEventListener('click', async () => {
    try { if ((await a.run(form, close)) !== false) close(); } catch (e) { showError(e.message || String(e)); }
  }));
  wireFields(form);
  onMount?.(form, close);
  return close;
}
export const closeAllSheets = () => [...stack].reverse().forEach(c => c());

export function confirmBox(message, { ok = 'تأیید', danger = false, title = 'تأیید' } = {}) {
  return new Promise(resolve => {
    let answer = false;
    const wrap = openSheet({
      title, body: html`<p class="confirm-text">${message}</p>`,
      actions: [{ label: ok, danger, run: () => { answer = true; resolve(true); } }, { label: 'انصراف', run: () => { resolve(false); } }],
      onMount: form => {
        form.closest('.sheet-wrap').classList.add('confirm');
        const no = () => { if (!answer) resolve(false); };
        form.querySelector('.x').addEventListener('click', no);
        form.closest('.sheet-wrap').querySelector('.backdrop').addEventListener('click', no);
      },
    });
    return wrap;
  });
}

/* صفحه‌کلید iOS روی عناصر fixed می‌نشیند؛ پنجره را داخل ناحیه قابل‌دید نگه می‌داریم */
export function trackViewport() {
  const vv = globalThis.visualViewport;
  if (!vv) return;
  const fit = () => {
    const st = document.documentElement.style;
    st.setProperty('--vvt', `${Math.max(0, vv.offsetTop)}px`);
    st.setProperty('--kb', `${Math.max(0, innerHeight - vv.height - vv.offsetTop)}px`);
    st.setProperty('--vvh', `${vv.height}px`);
  };
  vv.addEventListener('resize', fit);
  vv.addEventListener('scroll', fit);
  fit();
}

/* ---------- فیلدها ---------- */
const formatTyped = v => {
  if (v === '' || v == null) return '';
  const s = String(v).replace(/[٬,،\s]/g, '').replace(/[.]/g, '٫');
  const [int, ...dec] = s.split('٫');
  const g = fa(en(int).replace(/\B(?=(\d{3})+(?!\d))/g, '٬'));
  return dec.length ? `${g}٫${fa(dec.join(''))}` : g;
};

export const textField = (name, label, value = '', { placeholder = '', type = 'text' } = {}) => html`
  <div class="field"><label for="f-${name}">${label}</label>
  <input id="f-${name}" name="${name}" type="${type}" value="${value ?? ''}" placeholder="${placeholder}" autocomplete="off" maxlength="200"></div>`;

export const moneyField = (name, label, value, { hint = '', mults = true } = {}) => html`
  <div class="field money"><label for="f-${name}">${label}</label>
    <div class="money-row"><input id="f-${name}" name="${name}" data-money inputmode="decimal" autocomplete="off" value="${value == null ? '' : formatTyped(value)}" placeholder="مبلغ به تومان"><span>تومان</span></div>
    ${mults ? html`<div class="mults"><button type="button" data-mult="1000">× هزار</button><button type="button" data-mult="1000000">× میلیون</button><button type="button" data-mult="1000000000">× میلیارد</button></div>` : ''}
    <small class="words"></small>${hint ? html`<small>${hint}</small>` : ''}</div>`;

export const selectField = (name, label, options, value) => html`
  <div class="field"><label for="f-${name}">${label}</label><select id="f-${name}" name="${name}">
  ${options.map(([v, t]) => html`<option value="${v}" ${String(v) === String(value ?? '') ? 'selected' : ''}>${t}</option>`)}</select></div>`;

export const segmented = (name, label, options, value) => html`
  <fieldset class="field"><legend>${label}</legend><div class="segmented">
  ${options.map(([v, t]) => html`<label><input type="radio" name="${name}" value="${v}" ${v === value ? 'checked' : ''}><span>${t}</span></label>`)}</div></fieldset>`;

export const checkbox = (name, label, checked = false) => html`
  <label class="check"><input type="checkbox" name="${name}" ${checked ? 'checked' : ''}><span>${label}</span></label>`;

const years = sel => {
  const now = toJ(todayISO()).jy;
  const lo = Math.min(now - 5, sel || now), hi = Math.max(now + 15, sel || now);
  return Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
};
const options = (list, sel) => list.map(([v, t]) => html`<option value="${v}" ${v === sel ? 'selected' : ''}>${t}</option>`);
const blank = optional => (optional ? [['', '—']] : []);

export function dateField(name, label, iso, { optional = false } = {}) {
  const j = iso ? toJ(iso) : optional ? null : toJ(todayISO());
  return html`<fieldset class="field"><legend>${label}</legend><div class="date-row">
    <select name="${name}.d" aria-label="${label} روز">${options([...blank(optional), ...Array.from({ length: 31 }, (_, i) => [i + 1, fa(i + 1)])], j?.jd ?? '')}</select>
    <select name="${name}.m" aria-label="${label} ماه">${options([...blank(optional), ...MONTHS.map((m, i) => [i + 1, m])], j?.jm ?? '')}</select>
    <select name="${name}.y" aria-label="${label} سال">${options([...blank(optional), ...years(j?.jy).map(y => [y, fa(y)])], j?.jy ?? '')}</select>
  </div></fieldset>`;
}
export function monthField(name, label, key, { optional = false } = {}) {
  const [y, m] = key ? parseKey(key) : optional ? [null, null] : [toJ(todayISO()).jy, toJ(todayISO()).jm];
  return html`<fieldset class="field"><legend>${label}</legend><div class="date-row two">
    <select name="${name}.m" aria-label="${label} ماه">${options([...blank(optional), ...MONTHS.map((t, i) => [i + 1, t])], m ?? '')}</select>
    <select name="${name}.y" aria-label="${label} سال">${options([...blank(optional), ...years(y).map(v => [v, fa(v)])], y ?? '')}</select>
  </div></fieldset>`;
}

/* ---------- خواندن مقادیر ---------- */
export const val = (form, name) => (form.elements[name]?.value ?? '').trim();
export const isChecked = (form, name) => !!form.elements[name]?.checked;

export function readMoney(form, name, { label = 'مبلغ', optional = false, allowZero = false, allowNegative = false } = {}) {
  const raw = val(form, name);
  if (!raw) { if (optional) return null; throw new Error(`${label} را وارد کنید`); }
  const n = Math.round(parseNum(raw));
  if (!Number.isSafeInteger(n) || (n < 0 && !allowNegative) || (n === 0 && !allowZero)) throw new Error(`${label} معتبر نیست`);
  return n;
}
export function readInt(form, name, { label, min, max, optional = true }) {
  const raw = val(form, name);
  if (!raw) { if (optional) return null; throw new Error(`${label} را وارد کنید`); }
  const n = parseNum(raw);
  if (!Number.isInteger(n) || n < min || n > max) throw new Error(`${label} باید عددی بین ${fa(min)} و ${fa(max)} باشد`);
  return n;
}
export function readDate(form, name, { optional = false, label = 'تاریخ' } = {}) {
  const [d, m, y] = ['d', 'm', 'y'].map(p => Number(val(form, `${name}.${p}`)));
  if (!d && !m && !y && optional) return null;
  if (!d || !m || !y) throw new Error(`${label} را کامل انتخاب کنید`);
  if (d > monthLength(y, m)) throw new Error(`${MONTHS[m - 1]} ${fa(y)} فقط ${fa(monthLength(y, m))} روز دارد`);
  return fromJ(y, m, d);
}
export function readMonth(form, name, { optional = false, label = 'ماه' } = {}) {
  const m = Number(val(form, `${name}.m`)), y = Number(val(form, `${name}.y`));
  if (!m && !y && optional) return null;
  if (!m || !y) throw new Error(`${label} را کامل انتخاب کنید`);
  return mkey(y, m);
}

/* ---------- رفتار فیلدها ---------- */
export function wireFields(root) {
  const update = input => {
    const box = input.closest('.money');
    const n = parseNum(input.value);
    box.querySelector('.words').textContent = input.value && !Number.isNaN(n) ? words(n) : '';
  };
  root.querySelectorAll('input[data-money]').forEach(input => {
    update(input);
    input.addEventListener('input', ev => {
      const typed = ev.data === ',' ? input.value.replace(/,/, '٫') : input.value;
      const clean = typed.replace(/[^\d۰-۹٠-٩.٫/]/g, '').replace(/[٠-٩]/g, d => '۰۱۲۳۴۵۶۷۸۹'['٠١٢٣٤٥٦٧٨٩'.indexOf(d)]).replace(/\//g, '٫');
      input.value = formatTyped(clean);
      update(input);
    });
  });
  root.querySelectorAll('[data-mult]').forEach(b => b.addEventListener('click', () => {
    const input = b.closest('.money').querySelector('input');
    const n = parseNum(input.value);
    if (Number.isNaN(n) || !n) return;
    const v = Math.round(n * Number(b.dataset.mult));
    if (!Number.isSafeInteger(v)) return;
    input.value = formatTyped(v);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }));
}
export { jmonth };
