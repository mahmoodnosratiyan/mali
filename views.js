// صفحه‌ها
import { html, moneyField, checkbox } from './ui.js';
import { state } from './store.js';
import { category, INCOME_STATUS, OBLIGATION_KINDS, INTERVALS, STAGES, LIQUIDITY, SALE } from './model.js';
import { fa, money, short, num, pct, jdate, jshort, jlong, jmonth, relDay } from './format.js';
import { monthKey, addMonths, monthStart, weekday, toJ, parseKey, monthLength, fromJ, WEEKDAYS } from './jalali.js';
import { sourceTitle } from './forms.js';
import * as F from './finance.js';
import * as I from './insights.js';

export const view = { month: null, day: null };
const D = () => state.data;
const T = () => state.today;
const M = () => view.month || monthKey(T());

export const isIOS = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

const bar = (ratio, tone = '') => html`<div class="bar ${tone}" role="progressbar" aria-valuenow="${Math.round(Math.min(1, ratio) * 100)}" aria-valuemin="0" aria-valuemax="100"><i style="width:${Math.min(100, Math.max(0, ratio * 100))}%"></i></div>`;
const head = (title, { back, action, label } = {}) => html`<header class="top">
  ${back ? html`<a class="back" href="#/${back}" aria-label="بازگشت">›</a>` : ''}<h1>${title}</h1>
  ${action ? html`<button class="btn small primary" data-action="${action}">${label}</button>` : ''}</header>`;
const tabs = (base, cur, list) => html`<nav class="seg-nav">${list.map(([id, t]) => html`<a href="#/${base}/${id}" class="${id === cur ? 'on' : ''}">${t}</a>`)}</nav>`;
const monthNav = () => html`<div class="month-nav">
  <button data-action="month" data-step="-1" aria-label="ماه قبل">›</button><b>${jmonth(M())}</b>
  <button data-action="month" data-step="1" aria-label="ماه بعد">‹</button></div>`;
const empty = text => html`<p class="empty">${text}</p>`;
const stat = (label, value, sub = '', tone = '', href = '') => html`<a class="tile ${tone}" ${href ? html`href="#/${href}"` : ''}><span>${label}</span><b>${value}</b><small>${sub}</small></a>`;

const STATUS = { paid: ['ok', 'پرداخت‌شده'], overdue: ['bad', 'عقب‌افتاده'], partial: ['warn', 'پرداخت جزئی'], due: ['', 'در انتظار'], before: ['', 'پیش از شروع ثبت'] };
function dueRow(i, { showMonth = false } = {}) {
  const [tone, label] = STATUS[i.status];
  const act = i.type === 'debt' ? html`data-action="pay-debt" data-id="${i.id}"` : html`data-action="pay-ob" data-id="${i.id}" data-month="${i.month}"`;
  return html`<button class="row" ${act}>
    <span class="grow"><b>${i.title}</b><small>${jshort(i.date)}${showMonth ? ` ${fa(toJ(i.date).jy)}` : ''}${i.exactDay ? '' : ' (آخر ماه)'} · ${i.status === 'paid' ? 'تسویه' : relDay(T(), i.date)}</small></span>
    <span class="end"><b>${short(i.status === 'paid' ? i.paid : i.remaining)}</b><span class="chip ${tone}">${label}</span></span></button>`;
}

/* ---------- شروع ---------- */
export const installNote = () => html`<div class="banner warn"><b>اول برنامه را نصب کنید</b>
  <p>در Safari دکمه Share و سپس <bdi>Add to Home Screen</bdi> را بزنید و برنامه را از آیکون روی صفحه اصلی باز کنید. اطلاعاتی که اینجا در Safari وارد کنید به نسخه نصب‌شده منتقل نمی‌شود.</p></div>`;

export const onboarding = () => html`<div class="welcome">
  <img src="icon-192.png" alt="" width="96" height="96">
  <h1>مالی من</h1><p>مدیریت مالی شخصی، کاملاً روی گوشی شما. بدون حساب کاربری و بدون سرور.</p>
  ${isIOS() && !isStandalone() ? installNote() : ''}
  <label class="btn primary wide">ورود فایل «اطلاعات اولیه» یا پشتیبان<input type="file" data-import accept=".json,application/json" hidden></label>
  <button class="btn wide" data-action="start-empty">شروع با برنامه خالی</button>
  <p class="muted">فایل اطلاعات اولیه جدا از برنامه به شما داده شده و فقط روی همین گوشی خوانده می‌شود.</p></div>`;

/* ---------- راه‌اندازی اولیه ---------- */
function setupCard() {
  const data = D(), cur = monthKey(T());
  if (data.settings.setupDone) return '';
  const steps = [
    [data.settings.openingBalance != null, 'موجودی نقدی و بانکی فعلی را ثبت کنید', html`data-action="balance"`],
    [!F.recurringPending(data, cur).length, 'اگر حقوق این ماه را گرفته‌اید: «دریافت شد» + «قبلاً حساب شده»', html`data-action="go" data-route="tx/income"`],
    [data.payments.some(p => p.kind === 'obligation'), 'تعهدات پرداخت‌شده این ماه را با «قبلاً پرداخت کرده‌ام» علامت بزنید', html`data-action="go" data-route="due/month"`],
    [data.obligations.length > 0 && data.obligations.every(o => o.dueDay), 'روز سررسید اقساط و اجاره را وارد کنید', html`data-action="go" data-route="due/all"`],
  ];
  return html`<section class="card list setup"><h2>راه‌اندازی اولیه</h2>
    ${steps.map(([done, text, act]) => html`<button class="row" ${act}><span class="tick">${done ? '✓' : '○'}</span><span class="grow">${text}</span></button>`)}
    <button class="row add" data-action="setup-done">انجام شد؛ این کارت را ببند</button></section>`;
}

/* ---------- داشبورد ---------- */
function home() {
  const data = D(), today = T(), m = monthKey(today), s = F.monthSummary(data, m, today);
  const debts = F.debtTotals(data), h = I.health(data, today), rem = I.reminders(data, today);
  const cashSet = data.settings.openingBalance != null, end = F.projectedEndCash(data, today);
  const next = F.overdueItems(data, today)[0] || F.upcomingItems(data, today, 62)[0];
  const goals = [...data.goals].sort((a, b) => a.order - b.order);
  const tips = I.alerts(data, today).slice(0, 3);
  const need = s.forecast < 0;
  return html`
  <header class="top home"><div><h1>مالی من</h1><small>${jlong(today)}</small></div>
    <a class="health ${h.level}" href="#/coach">${h.label}</a></header>
  ${isIOS() && !isStandalone() ? installNote() : ''}
  <section class="hero">
    <span>موجودی نقدی</span>
    <b>${cashSet ? money(F.cashBalance(data)) : 'ثبت نشده'}</b>
    <small>${!cashSet ? 'برای محاسبه درست، موجودی فعلی را یک‌بار وارد کنید.' : end < 0 ? `با پول قطعی، تا آخر ماه ${money(-end)} کم می‌آورید.` : `پیش‌بینی آخر ماه با پول قطعی: ${money(end)}`}</small>
    <button data-action="balance">${cashSet ? 'اصلاح موجودی' : 'ثبت موجودی'}</button>
  </section>
  ${setupCard()}
  <div class="quick"><button class="btn primary" data-action="add-expense">− ثبت هزینه</button><button class="btn" data-action="add-income">+ ثبت درآمد</button></div>
  ${rem.length ? html`<section class="card"><h2>یادآوری‌ها</h2>${rem.slice(0, 5).map(r => html`
    <button class="note ${r.kind}" ${r.act ? html`data-action="${r.act}"` : html`data-action="go" data-route="${r.route}"`}>${r.text}</button>`)}</section>` : ''}
  <div class="tiles">
    ${stat('درآمد ماه (دریافتی)', short(s.received), `در انتظار قطعی: ${short(s.salaryPending + s.confirmedPending)}`, '', 'tx/income')}
    ${stat('هزینه ماه', short(s.expenses), s.livingCap ? `مانده بودجه: ${short(s.livingLeft)}` : 'بودجه تعیین نشده', s.livingCap && s.living > s.livingCap ? 'bad' : '', 'tx/expense')}
    ${stat('تعهدات ماه', short(s.obligationsTotal), `مانده: ${short(s.obligationsRemaining)}`, '', 'due/month')}
    ${stat('بدهی کل', short(debts.total), `شخصی ${short(debts.personal.remaining)} · خانه ${short(debts.house.remaining)}`, '', 'debts')}
    ${stat('مطالبات', short(F.sum(F.receivables(data))), s.potential ? `احتمالی ماه: ${short(s.potential)}` : 'درآمد قطعی وصول‌نشده', '', 'tx/income')}
    ${stat(need ? 'کسری پیش‌بینی ماه' : 'مازاد پیش‌بینی ماه', short(Math.abs(s.forecast)), 'با فرض خرج تا سقف بودجه', need ? 'bad' : 'good', 'coach')}
  </div>
  <section class="card"><h2>نزدیک‌ترین سررسید</h2>${next ? dueRow(next) : empty('سررسیدی ثبت نشده است.')}</section>
  <section class="card"><h2>وضعیت مالی: ${h.label}</h2>
    ${h.reasons.length ? html`<ul class="bullets">${h.reasons.map(r => html`<li>${r.text}</li>`)}</ul>` : empty(h.level === 'unknown' ? 'هنوز داده‌ای ثبت نشده است.' : 'مورد هشداری دیده نمی‌شود.')}
    ${tips.length ? html`<h3>نکته‌های داده‌محور</h3><ul class="bullets">${tips.map(t => html`<li>${t}</li>`)}</ul>` : ''}
    <a class="more-link" href="#/coach">پرسش‌های مربی مالی ‹</a></section>
  ${goals.length ? html`<section class="card"><h2>پیشرفت هدف‌ها</h2>${goals.map(g => { const p = F.goalProgress(data, g, today); return html`
    <a class="goal-mini" href="#/goals"><span>${g.title}</span><b>${pct(p.ratio)}</b>${bar(p.ratio)}</a>`; })}</section>` : ''}`;
}

/* ---------- دخل و خرج ---------- */
function tx(sub = 'expense') {
  const data = D(), m = M(), today = T();
  const nav = html`${head('دخل و خرج', { action: sub === 'expense' ? 'add-expense' : 'add-income', label: sub === 'expense' ? '+ هزینه' : '+ درآمد' })}
    ${tabs('tx', sub, [['expense', 'هزینه‌ها'], ['income', 'درآمدها']])}${monthNav()}`;
  if (sub === 'expense') {
    const list = F.expensesIn(data, m).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
    const living = F.livingOf(list), cap = data.settings.livingCap;
    const days = [...new Set(list.map(e => e.date))];
    return html`${nav}
      <section class="card"><div class="split"><span>جمع هزینه‌ها</span><b>${money(F.sum(list))}</b></div>
        ${cap ? html`<div class="split"><span>هزینه جاری از سقف ${short(cap)}</span><b>${short(living)}</b></div>${bar(living / cap, living > cap ? 'bad' : living > cap * 0.8 ? 'warn' : '')}` : ''}
        <a class="more-link" href="#/budgets">بودجه و سقف دسته‌ها ‹</a></section>
      ${days.length ? days.map(d => html`<h3 class="day">${jlong(d)}</h3><section class="card list">${list.filter(e => e.date === d).map(e => html`
        <button class="row" data-action="edit-expense" data-id="${e.id}"><span class="icon">${category(e.category).icon}</span>
          <span class="grow"><b>${category(e.category).title}</b><small>${e.note || ''}${e.necessity === 'extra' ? ' · غیرضروری' : ''}</small></span>
          <b>${money(e.amount)}</b></button>`)}</section>`) : empty('در این ماه هزینه‌ای ثبت نشده است.')}
      <button class="btn wide" data-action="no-spend">امروز خرجی نداشتم</button>`;
  }
  const received = F.receivedIn(data, m).sort((a, b) => b.receivedDate.localeCompare(a.receivedDate));
  const expected = m === monthKey(today) ? F.recurringPendingSince(data, m) : F.recurringPending(data, m);
  const confirmed = F.receivables(data);
  const potential = data.incomes.filter(i => i.status === 'potential').sort((a, b) => a.date.localeCompare(b.date));
  const row = (i, extra = '') => html`<div class="row"><button class="row-main" data-action="edit-income" data-id="${i.id}">
      <span class="grow"><b>${i.title || sourceTitle(i.source)}</b><small>${i.title && i.title !== sourceTitle(i.source) ? `${sourceTitle(i.source)} · ` : ''}${jdate(i.receivedDate || i.date)} · ${INCOME_STATUS[i.status]}</small></span><b>${short(i.amount)}</b></button>${extra}</div>`;
  const receiveBtn = i => html`<button class="btn small" data-action="receive" data-id="${i.id}">دریافت شد</button>`;
  return html`${nav}
    <section class="card"><div class="split"><span>دریافت‌شده در ${jmonth(m)}</span><b>${money(F.sum(received))}</b></div>
      <div class="split"><span>مطالبات (قطعی، وصول‌نشده)</span><b>${money(F.sum(confirmed))}</b></div>
      <div class="split muted"><span>احتمالی (پول حساب نمی‌شود)</span><b>${money(F.sum(potential))}</b></div></section>
    ${expected.length ? html`<h3 class="day">درآمد ثابتِ در انتظار</h3><section class="card list">${expected.map(p => html`<div class="row">
      <span class="grow"><b>${p.title}</b><small>${jmonth(p.month)}</small></span><b>${short(p.amount)}</b>
      <button class="btn small" data-action="receive-fixed" data-id="${p.r.id}" data-month="${p.month}">دریافت شد</button></div>`)}</section>` : ''}
    ${confirmed.length ? html`<h3 class="day">قطعی‌شده (مطالبات)</h3><section class="card list">${confirmed.map(i => row(i, receiveBtn(i)))}</section>` : ''}
    ${potential.length ? html`<h3 class="day">احتمالی</h3><section class="card list">${potential.map(i => row(i, receiveBtn(i)))}</section>` : ''}
    <h3 class="day">دریافت‌شده</h3><section class="card list">${received.length ? received.map(i => row(i)) : empty('دریافتی ثبت نشده است.')}</section>
    <h3 class="day">تعریف درآمدهای ثابت</h3><section class="card list">${data.recurring.map(r => html`<button class="row" data-action="edit-recurring" data-id="${r.id}">
      <span class="grow"><b>${r.title}</b><small>از ${jmonth(r.startMonth)}</small></span><b>${money(r.amount)}</b></button>`)}
      <button class="row add" data-action="add-recurring">+ درآمد ثابت</button></section>`;
}

/* ---------- سررسیدها ---------- */
function calendar(m) {
  const data = D(), today = T(), items = F.obligationsForMonth(data, m, today);
  for (const d of data.debts) if (d.expectedDate && monthKey(d.expectedDate) === m && F.debtRemaining(data, d) > 0) {
    items.push({ type: 'debt', id: d.id, title: `موعد تسویه: ${d.creditor}`, date: d.expectedDate, remaining: F.debtRemaining(data, d), status: d.expectedDate < today ? 'overdue' : 'due', exactDay: true });
  }
  const [y, mm] = parseKey(m), offset = weekday(monthStart(m));
  const days = Array.from({ length: monthLength(y, mm) }, (_, i) => fromJ(y, mm, i + 1));
  const selected = view.day && monthKey(view.day) === m ? view.day : null;
  const shown = selected ? items.filter(i => i.date === selected) : items;
  return html`<section class="card cal">
    ${WEEKDAYS.map(w => html`<span class="wd">${w[0]}</span>`)}
    ${Array.from({ length: offset }, () => html`<span></span>`)}
    ${days.map((d, i) => { const list = items.filter(x => x.date === d); return html`<button data-action="day" data-date="${d}"
      class="${d === today ? 'today' : ''} ${d === selected ? 'sel' : ''} ${weekday(d) === 6 ? 'fri' : ''}">${fa(i + 1)}
      <i class="${list.some(x => x.status === 'overdue') ? 'bad' : list.some(x => x.status !== 'paid') ? 'due' : list.length ? 'ok' : ''}"></i></button>`; })}
  </section>
  <section class="card list"><h2>${selected ? jlong(selected) : 'همه سررسیدهای ماه'}</h2>${shown.length ? shown.map(i => dueRow(i)) : empty('سررسیدی نیست.')}</section>`;
}
function due(sub = 'month') {
  const data = D(), m = M(), today = T();
  const top = html`${head('سررسیدها', { action: 'add-ob', label: '+ قسط' })}${tabs('due', sub, [['month', 'ماه'], ['calendar', 'تقویم'], ['all', 'همه تعهدات']])}`;
  if (sub === 'all') {
    const cur = monthKey(today);
    return html`${top}<section class="card list">${data.obligations.length ? data.obligations.map(o => {
      const end = F.endMonth(o), paidCount = new Set(data.payments.filter(p => p.kind === 'obligation' && p.refId === o.id && p.settled).map(p => p.month)).size;
      let left = null;
      if (o.count) { left = 0; for (let k = cur; k <= end; k = addMonths(k, 1)) if (F.dueInMonth(o, k) && F.obligationItem(data, o, k, today).status !== 'paid') left++; }
      return html`<button class="row" data-action="edit-ob" data-id="${o.id}"><span class="grow"><b>${o.title}</b>
        <small>${OBLIGATION_KINDS[o.kind]} · ${INTERVALS[o.interval || 1]} · از ${jmonth(o.startMonth)}${end ? ` تا ${jmonth(end)}` : ' · ادامه‌دار'}${o.approx ? ' · تقریبی' : ''}</small>
        <small>${left != null ? `${fa(left)} قسط از این ماه باقی‌مانده · ` : ''}${fa(paidCount)} پرداخت ثبت‌شده</small></span><b>${short(o.amount)}</b></button>`;
    }) : empty('تعهدی ثبت نشده است.')}</section>
    <a class="btn wide" href="#/plan">برنامه ۱۲ ماه آینده</a>`;
  }
  if (sub === 'calendar') return html`${top}${monthNav()}${calendar(m)}`;
  const items = F.obligationsForMonth(data, m, today);
  const past = F.overdueItems(data, today).filter(i => i.month < m && m === monthKey(today));
  return html`${top}${monthNav()}
    <section class="card"><div class="split"><span>جمع تعهدات ماه</span><b>${money(F.sum(items, i => i.paid + i.remaining))}</b></div>
      <div class="split"><span>پرداخت‌شده</span><b>${money(F.sum(items, i => i.paid))}</b></div>
      <div class="split"><span>مانده</span><b>${money(F.sum(items, i => i.remaining))}</b></div></section>
    ${past.length ? html`<h3 class="day">عقب‌افتاده از ماه‌های قبل</h3><section class="card list">${past.map(i => dueRow(i, { showMonth: true }))}</section>` : ''}
    <section class="card list">${items.length ? items.map(i => dueRow(i)) : empty('در این ماه سررسیدی نیست.')}</section>`;
}

/* ---------- بیشتر ---------- */
const LINKS = [['debts', '💳', 'بدهی‌ها'], ['goals', '🎯', 'اهداف'], ['coach', '🧭', 'مربی مالی'], ['plan', '📈', 'برنامه ۱۲ ماه'], ['budgets', '📊', 'بودجه'], ['furnish', '🛋', 'تجهیز خانه'], ['assets', '🏷', 'دارایی‌ها'], ['score', '🏅', 'امتیاز و سطح'], ['reminders', '🔔', 'یادآوری و تقویم'], ['backup', '💾', 'پشتیبان‌گیری'], ['settings', '⚙️', 'تنظیمات'], ['help', '❓', 'راهنما']];
const more = () => html`${head('بیشتر')}<div class="grid">${LINKS.map(([r, i, t]) => html`<a href="#/${r}"><span>${i}</span>${t}</a>`)}</div>`;

function debts() {
  const data = D(), t = F.debtTotals(data);
  const list = kind => data.debts.filter(d => d.kind === kind).sort((a, b) => a.priority - b.priority || a.initial - b.initial);
  const section = (title, kind) => html`<h3 class="day">${title}</h3><section class="card list">${list(kind).length ? list(kind).map(d => {
    const r = F.debtRemaining(data, d);
    return html`<button class="row col" data-action="pay-debt" data-id="${d.id}"><span class="split"><b>${d.creditor}</b><b>${money(r)}</b></span>
      <small>از ${money(d.initial)} · اولویت ${['', 'بالا', 'متوسط', 'پایین'][d.priority] || 'متوسط'}${d.expectedDate ? ` · تسویه احتمالی ${jdate(d.expectedDate)}` : ''}${r === 0 ? ' · تسویه شده ✓' : ''}</small>
      ${bar(d.initial ? 1 - r / d.initial : 0)}</button>`;
  }) : empty('موردی ثبت نشده است.')}</section>`;
  return html`${head('بدهی‌ها', { back: 'more', action: 'add-debt', label: '+ بدهی' })}
    <section class="card"><div class="split"><span>بدهی کل (مانده)</span><b>${money(t.total)}</b></div>
      <div class="split"><span>بدهی شخصی (جمع واقعی)</span><b>${money(t.personal.remaining)}</b></div>
      <div class="split"><span>مبنای محافظه‌کارانه بدهی شخصی</span><b>${money(t.personalPlanning)}</b></div>
      <div class="split"><span>بدهی خانه</span><b>${money(t.house.remaining)}</b></div>
      <p class="muted">بدهی‌ها جدا از اقساط و تجهیز خانه‌اند. برای پرداخت جزئی روی هر بدهی بزنید.</p></section>
    ${section('بدهی خانه', 'house')}${section('بدهی‌های شخصی', 'personal')}`;
}

function assets() {
  const list = D().assets, value = a => a.current ?? a.estimated;
  const known = list.filter(a => a.sale !== 'sold' && value(a) != null);
  return html`${head('دارایی‌ها', { back: 'more', action: 'add-asset', label: '+ دارایی' })}
    <section class="card"><div class="split"><span>نقدشونده و زمان‌بر (ارزش ثبت‌شده)</span><b>${money(F.sum(known.filter(a => a.liquidity !== 'illiquid'), value))}</b></div>
      <div class="split"><span>غیرنقدشونده</span><b>${money(F.sum(known.filter(a => a.liquidity === 'illiquid'), value))}</b></div>
      <p class="muted">ارزش دارایی‌ها در موجودی نقد و پیش‌بینی‌ها حساب نمی‌شود.</p></section>
    <section class="card list">${list.length ? list.map(a => html`<button class="row" data-action="edit-asset" data-id="${a.id}"><span class="grow"><b>${a.title}</b>
      <small>${LIQUIDITY[a.liquidity] || ''} · ${SALE[a.sale] || ''}${a.note ? ` · ${a.note}` : ''}</small></span>
      <b>${value(a) == null ? 'ارزش ثبت نشده' : short(value(a))}</b></button>`) : empty('دارایی ثبت نشده است.')}</section>`;
}

export function simResults(income, living) {
  const sim = F.simulate(D(), T(), { income, living });
  if (!sim.results.length) return empty('هدف مبلغی بازی وجود ندارد.');
  return html`<ul class="history">${sim.results.map(r => html`<li><span>${r.goal.title}<small> ${short(r.total)}</small></span><b>${r.month ? jmonth(r.month) : 'بیش از ۲۰ سال'}</b></li>`)}</ul>
    ${sim.shortfall > 0 ? html`<p class="chip bad">کسری انباشته قبل از رسیدن به مازاد: ${money(sim.shortfall)}</p>` : ''}`;
}
function goals() {
  const data = D(), today = T(), list = [...data.goals].sort((a, b) => a.order - b.order);
  const incomeGoal = data.goals.filter(g => g.type === 'income' && g.target).sort((a, b) => a.target - b.target)[0];
  const income = view.simIncome ?? incomeGoal?.target ?? F.planMonth(data, monthKey(today)).fixedIncome;
  const living = view.simLiving ?? data.settings.livingCap ?? 0;
  const move = data.goals.find(g => g.type === 'move' && g.targetMonth && !g.done);
  const req = move && F.requiredIncome(data, today, move.targetMonth);
  const reqAll = move && F.requiredIncome(data, today, move.targetMonth, F.furnishTotals(data).remaining);
  return html`${head('اهداف', { back: 'more', action: 'add-goal', label: '+ هدف' })}
    <button class="btn wide" data-action="goals-reviewed">✓ مرور هفتگی انجام شد</button>
    ${list.length ? list.map((g, i) => { const p = F.goalProgress(data, g, today); return html`<section class="card goal">
      <div class="split"><button class="link title" data-action="edit-goal" data-id="${g.id}">${g.title}</button><b>${pct(p.ratio)}</b></div>${bar(p.ratio)}
      <div class="split"><small>${p.text}${p.target ? `: ${short(p.current)} از ${short(p.target)}` : ''}${g.targetMonth ? ` · هدف: ${jmonth(g.targetMonth)}` : ''}</small>
      <span class="order"><button data-action="goal-move" data-id="${g.id}" data-step="-1" aria-label="اولویت بالاتر" ${i === 0 ? 'disabled' : ''}>▲</button><button data-action="goal-move" data-id="${g.id}" data-step="1" aria-label="اولویت پایین‌تر" ${i === list.length - 1 ? 'disabled' : ''}>▼</button></span></div></section>`; }) : empty('هدفی ثبت نشده است.')}
    ${req && F.debtTotals(data).house.remaining > 0 ? html`<section class="card"><h2>هدف انتقال تا ${jmonth(move.targetMonth)}</h2>
      <p>برای تسویه بدهی خانه در ${fa(req.months)} ماه، کل درآمد ماهانه باید حداقل <b>${money(req.monthly)}</b> باشد.</p>
      <p>اگر تجهیز کامل خانه هم تا همان موقع باشد: <b>${money(reqAll.monthly)}</b> در ماه.</p>
      <p class="muted">شامل تعهدات ماه‌به‌ماه و خرج جاری تا سقف بودجه؛ بدون حساب فروش دارایی و درآمد احتمالی.</p></section>` : ''}
    <section class="card"><h2>شبیه‌ساز: کی می‌رسم؟</h2>
      <form id="sim">${moneyField('income', 'کل درآمد ماهانه فرضی', income, { mults: false })}${moneyField('living', 'خرج جاری ماهانه', living, { mults: false })}</form>
      <div id="sim-out">${simResults(income, living)}</div>
      <p class="muted">مازاد هر ماه به ترتیب اولویت بالا به هدف‌ها می‌رسد. فرض: بدون تورم، اقساط طبق برنامه، حذف اجاره بعد از تسویه بدهی خانه. موجودی فعلی لحاظ نشده است.</p></section>`;
}

function furnish() {
  const f = F.furnishTotals(D());
  return html`${head('تجهیز خانه', { back: 'more', action: 'add-furnish', label: '+ قلم' })}
    <section class="card"><div class="split"><span>برآورد کل</span><b>${money(f.estimate)}</b></div><div class="split"><span>خرج‌شده</span><b>${money(f.spent)}</b></div>
      <div class="split"><span>هنوز تفکیک‌نشده</span><b>${money(f.unallocated)}</b></div>${bar(f.estimate ? f.spent / f.estimate : 0)}
      <button class="link" data-action="plan-settings">تغییر برآورد کل</button></section>
    ${Object.entries(STAGES).map(([id, title]) => { const list = f.items.filter(i => i.stage === id); return html`<h3 class="day">${title} — ${short(F.sum(list, i => i.estimate))}</h3>
      <section class="card list">${list.length ? list.map(i => html`<button class="row col" data-action="pay-furnish" data-id="${i.id}"><span class="split"><b>${i.title}</b><b>${money(i.estimate)}</b></span><small>خرج‌شده: ${money(i.paid)}</small>${bar(i.estimate ? i.paid / i.estimate : 0)}</button>`) : empty('قلمی ثبت نشده است.')}</section>`; })}`;
}

function budgets() {
  const data = D(), m = M(), s = F.monthSummary(data, m, T()), list = F.budgetStatus(data, m).filter(c => c.limit || c.spent);
  return html`${head('بودجه', { back: 'more', action: 'edit-budgets', label: 'تنظیم سقف‌ها' })}${monthNav()}
    <section class="card"><div class="split"><span>هزینه جاری</span><b>${money(s.living)}</b></div>
      <div class="split"><span>سقف</span><b>${s.livingCap ? money(s.livingCap) : 'تعیین نشده'}</b></div>
      ${s.livingCap ? bar(s.living / s.livingCap, s.living > s.livingCap ? 'bad' : s.living > 0.8 * s.livingCap ? 'warn' : '') : ''}
      ${data.settings.livingTarget ? html`<small>هدف مطلوب: ${money(data.settings.livingTarget)}</small>` : ''}</section>
    <section class="card">${list.length ? list.map(c => html`<div class="budget"><div class="split"><span>${c.icon} ${c.title}</span><b>${short(c.spent)}${c.limit ? ` از ${short(c.limit)}` : ''}</b></div>
      ${c.limit ? bar(c.ratio, c.ratio > 1 ? 'bad' : c.ratio > 0.8 ? 'warn' : '') : ''}${c.limit && c.spent > c.limit ? html`<small class="bad-text">عبور از سقف: ${money(c.spent - c.limit)}</small>` : ''}</div>`) : empty('هزینه یا سقف دسته‌ای ثبت نشده است.')}</section>`;
}

const coach = () => html`${head('مربی مالی', { back: 'more' })}
  <p class="muted">تحلیل آفلاین با قواعد محاسباتی، فقط روی داده‌هایی که ثبت کرده‌اید. هوش مصنوعی آنلاین نیست و تضمین آینده نمی‌دهد.</p>
  ${I.coach(D(), T()).map(c => html`<section class="card"><h2>${c.q}</h2>${c.lines.map(l => html`<p>${l}</p>`)}</section>`)}
  ${I.alerts(D(), T()).length ? html`<section class="card"><h2>نکته‌ها</h2><ul class="bullets">${I.alerts(D(), T()).map(a => html`<li>${a}</li>`)}</ul></section>` : ''}`;

function score() {
  const s = I.scoreCard(D(), T());
  return html`${head('امتیاز انضباط مالی', { back: 'more' })}
    <section class="hero"><span>سطح ${fa(s.levelNo)}: ${s.level}</span><b>${num(s.total)} امتیاز</b>
      <small>${s.next ? `${num(s.next[0] - s.total)} امتیاز تا «${s.next[1]}»` : 'بالاترین سطح'} · ${fa(s.streak)} روز ثبت پیوسته</small>
      ${s.next ? bar((s.total - s.floor) / (s.next[0] - s.floor)) : ''}</section>
    ${s.loggedToday ? html`<p class="chip ok">ثبت امروز انجام شده ✓</p>` : html`<button class="btn wide" data-action="no-spend">امروز خرجی نداشتم</button>`}
    <section class="card"><h2>قواعد</h2><ul class="bullets"><li>هر روز ثبت هزینه (یا اعلام بی‌خرجی): +۵</li><li>پرداخت به‌موقع قسط: +۲۰ · دیرهنگام: −۱۰</li><li>پرداخت بدهی: +۱۰ به‌اضافه ۱ امتیاز برای هر ۵ میلیون</li><li>ماندن در بودجه یک ماه (با حداقل ۱۰ روز ثبت): +۵۰</li><li>خرید غیرضروری: −۲ · عبور از بودجه: −۳۰ · عبور از سقف دسته: −۱۰ · قسط عقب‌افتاده: −۱۵</li></ul><p class="muted">جریمه فقط امتیازی است و هیچ پولی از موجودی کم نمی‌شود.</p></section>
    <section class="card"><h2>تاریخچه</h2>${s.events.length ? html`<ul class="history">${s.events.slice(0, 40).map(e => html`<li><span>${jshort(e.date)} · ${e.text}</span><b class="${e.pts < 0 ? 'bad-text' : 'good-text'}">\u2066${e.pts > 0 ? '+' : '−'}${fa(Math.abs(e.pts))}\u2069</b></li>`)}</ul>` : empty('هنوز رویدادی نیست.')}</section>`;
}

function plan() {
  const rows = F.planSeries(D(), monthKey(T()), 12), max = Math.max(1, ...rows.map(r => r.obligations + r.living));
  return html`${head('برنامه ۱۲ ماه آینده', { back: 'more' })}
    <p class="muted">تعهدات ثبت‌شده به‌اضافه خرج جاری تا سقف بودجه، در برابر درآمد ثابت. بدهی‌های شخصی، بدهی خانه و تجهیز در این جدول نیستند.</p>
    ${rows.map(r => html`<section class="card"><div class="split"><b>${jmonth(r.month)}</b><span class="chip ${r.gap < 0 ? 'bad' : 'ok'}">${r.gap < 0 ? `کسری ${short(-r.gap)}` : `مازاد ${short(r.gap)}`}</span></div>
      ${bar((r.obligations + r.living) / max, 'warn')}<small>تعهدات ${short(r.obligations)} + خرج ${short(r.living)} · درآمد ثابت ${short(r.fixedIncome)}</small></section>`)}`;
}

function reminders() {
  const r = D().settings.reminders;
  return html`${head('یادآوری و تقویم', { back: 'more' })}
    <section class="card"><h2>یادآوری داخل برنامه</h2><p class="muted">هر بار برنامه را باز کنید سررسیدها بررسی می‌شوند. وقتی برنامه بسته است، خودش اعلان نمی‌فرستد.</p>
      <form id="rem">${checkbox('expense', 'ثبت هزینه', r.expense)}${checkbox('goals', 'مرور هفتگی هدف‌ها', r.goals)}${checkbox('debts', 'پرداخت بدهی', r.debts)}${checkbox('budget', 'بررسی بودجه', r.budget)}</form></section>
    <section class="card"><h2>اعلان واقعی با تقویم آیفون</h2><p>فایل تقویم (ICS) سررسیدهای ۱۲ ماه آینده را بسازید و به Calendar اضافه کنید؛ اعلان‌ها را خود آیفون می‌دهد.</p>
      <form id="ics">${checkbox('amounts', 'مبلغ در عنوان رویداد باشد', true)}${checkbox('budget', 'بررسی بودجه (۲۵ هر ماه)', true)}${checkbox('weekly', 'مرور هفتگی هدف‌ها (جمعه‌ها)', true)}${checkbox('daily', 'یادآوری روزانه ثبت هزینه (ساعت ۲۱)', false)}</form>
      <button class="btn primary wide" data-action="ics">ساخت و ذخیره فایل تقویم</button>
      <ol class="bullets"><li>در پنجره اشتراک‌گذاری، Mail را بزنید و برای خودتان بفرستید (یا Save to Files).</li><li>فایل پیوست را باز کنید و Add All را بزنید.</li><li>بهتر است یک تقویم جدا به نام «مالی» بسازید تا پیش از ورود دوباره، آن را پاک کنید.</li></ol>
      <p class="muted">پس از تغییر اقساط یا ثبت پرداخت، تقویم خودکار به‌روز نمی‌شود. اگر تقویم شما با iCloud همگام است، عنوان رویدادها هم همگام می‌شود.</p></section>
    <section class="card"><h2>Push Notification</h2><p>در این نسخه فعال نیست. فقط به‌صورت توسعه اختیاری ممکن است و به اینترنت و یک سرور نیاز دارد. وب‌اپ روی iOS اعلان زمان‌بندی‌شده محلیِ مطمئن مثل اپ Native ندارد.</p></section>`;
}

function backup() {
  const last = D().settings.lastBackupAt;
  return html`${head('پشتیبان‌گیری', { back: 'more' })}
    <p class="banner ${last ? '' : 'warn'}">${last ? `آخرین پشتیبان: ${jdate(last)}` : 'هنوز پشتیبان نگرفته‌اید. پاک کردن آیکون برنامه، داده‌ها را هم پاک می‌کند.'}</p>
    <section class="card"><h2>خروجی کامل JSON</h2><form id="bk">
      <div class="field"><label for="f-pw">رمز فایل (خالی = بدون رمز)</label><input id="f-pw" name="pw" type="password" autocomplete="new-password"></div>
      <div class="field"><label for="f-pw2">تکرار رمز</label><input id="f-pw2" name="pw2" type="password" autocomplete="new-password"></div></form>
      <p class="muted">رمز فراموش‌شده قابل بازیابی نیست.</p>
      <button class="btn primary wide" data-action="backup">ساخت پشتیبان</button><div id="bk-ready"></div></section>
    <section class="card"><h2>خروجی CSV (برای Excel)</h2><button class="btn wide" data-action="csv-tx">تراکنش‌ها</button><button class="btn wide" data-action="csv-bal">تعهدات، بدهی‌ها و دارایی‌ها</button><p class="muted">CSV رمز ندارد و برای بازیابی استفاده نمی‌شود.</p></section>
    <section class="card"><h2>بازیابی / انتقال از گوشی دیگر</h2><label class="btn wide">انتخاب فایل پشتیبان<input type="file" data-import accept=".json,application/json" hidden></label>
      <p class="muted">می‌توانید «ادغام» (بدون تکرار) یا «جایگزینی کامل» را انتخاب کنید.</p></section>`;
}

function settings() {
  const s = D().settings;
  return html`${head('تنظیمات', { back: 'more' })}
    <section class="card"><h2>ظاهر</h2><div class="segmented">${[['system', 'مطابق گوشی'], ['light', 'روشن'], ['dark', 'تیره']].map(([v, t]) => html`<button data-action="theme" data-v="${v}" class="${s.theme === v ? 'on' : ''}">${t}</button>`)}</div></section>
    <section class="card list"><button class="row" data-action="balance">موجودی نقدی</button><button class="row" data-action="edit-budgets">بودجه و سقف هزینه</button><button class="row" data-action="plan-settings">برآورد تجهیز، حاشیه بدهی و منابع درآمد</button></section>
    <section class="card"><h2>وضعیت</h2>
      <div class="split"><span>نصب روی صفحه اصلی</span><b>${isStandalone() ? 'بله' : 'خیر'}</b></div>
      <div class="split"><span>آماده کار آفلاین</span><b id="offline-state">${state.offlineReady ? 'بله ✓' : 'در حال آماده‌سازی / نامشخص'}</b></div>
      <div class="split"><span>ذخیره‌سازی پایدار</span><b>${state.persisted === true ? 'تأیید شده' : 'تأیید نشده'}</b></div>
      <div class="split"><span>نسخه</span><b>${fa('1.0.0')}</b></div>
      <p class="muted">داده‌ها در IndexedDB همین گوشی است. با حذف آیکون برنامه یا پاک کردن داده‌های Safari ممکن است از بین برود؛ مرتب پشتیبان بگیرید.</p></section>
    <button class="btn danger wide" data-action="wipe">پاک کردن همه اطلاعات</button>`;
}

const help = () => html`${head('راهنما', { back: 'more' })}
  <section class="card"><h2>نصب روی آیفون</h2><ol class="bullets"><li>لینک برنامه را در Safari باز کنید.</li><li>دکمه Share را بزنید.</li><li>Add to Home Screen را انتخاب کنید (گزینه Open as Web App روشن باشد).</li><li>برنامه را از آیکون باز کنید و منتظر بمانید «آماده کار آفلاین» در تنظیمات «بله» شود.</li></ol></section>
  <section class="card"><h2>قواعد محاسبه</h2><ul class="bullets"><li>فقط درآمد «دریافت‌شده» پول نقد است.</li><li>اقساط و اجاره را از «سررسیدها» پرداخت کنید، نه از هزینه‌ها.</li><li>هزینه کاری در سقف خرج جاری حساب نمی‌شود.</li><li>خرید تجهیز خانه از «تجهیز خانه» ثبت می‌شود و وارد بودجه جاری نمی‌شود.</li><li>روز سررسید نامشخص = آخر ماه.</li></ul></section>`;

const ROUTES = { home, tx, due, more, debts, assets, goals, furnish, budgets, coach, score, plan, reminders, backup, settings, help };
export const page = (route, sub) => (ROUTES[route] || home)(sub);
