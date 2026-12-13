// مربی مالی آفلاین، ارزیابی سلامت، یادآوری‌ها و امتیاز انضباط — همه فقط از روی داده‌های ثبت‌شده.
import { monthKey, addMonths, monthDiff, dateInMonth, addDays, diffDays, toJ, isoOfDate } from './jalali.js';
import { fa, short, money, jmonth, jshort, relDay } from './format.js';
import { category } from './model.js';
import * as F from './finance.js';
const { sum } = F;

export function health(data, today) {
  if (!data.obligations.length && !data.expenses.length && !data.incomes.length && !data.debts.length) {
    return { level: 'unknown', label: 'داده کافی نیست', reasons: [] };
  }
  const m = monthKey(today), s = F.monthSummary(data, m, today), reasons = [];
  const od = F.overdueItems(data, today);
  if (od.length) reasons.push({ w: 2, text: `${fa(od.length)} سررسید گذشته و ثبت‌نشده (${short(sum(od, i => i.remaining))})` });
  const end = F.projectedEndCash(data, today);
  if (end != null && end < 0) reasons.push({ w: 2, text: `پول قطعی برای تعهدات و بودجه این ماه ${short(-end)} کم است` });
  if (s.forecast < 0) reasons.push({ w: 1, text: `پیش‌بینی این ماه ${short(-s.forecast)} کسری دارد (بدون درآمد احتمالی)` });
  const worst = F.planSeries(data, addMonths(m, 1), 6).reduce((a, b) => (b.gap < a.gap ? b : a));
  if (worst.gap < 0) reasons.push({ w: 1, text: `درآمد ثابت، ${jmonth(worst.month)} را پوشش نمی‌دهد: ${short(-worst.gap)} کسری ساختاری` });
  if (s.livingCap && s.living > s.livingCap) reasons.push({ w: 1, text: 'هزینه جاری از سقف بودجه گذشته است' });
  const monthly = worst.obligations + worst.living, debt = F.debtTotals(data).total;
  if (monthly && debt > monthly * 12) reasons.push({ w: 1, text: `بدهی (${short(debt)}) بیشتر از یک سال مخارج ماهانه است` });
  const w = sum(reasons, r => r.w);
  const [level, label] = w >= 5 ? ['critical', 'بحرانی'] : w >= 2 ? ['risk', 'پرریسک'] : w === 1 ? ['watch', 'نیازمند توجه'] : ['good', 'پایدار'];
  return { level, label, reasons, incomplete: data.settings.openingBalance == null };
}

/* ---------- مقایسه با ماه قبل (تا همین روز از ماه) ---------- */
export function compareMonths(data, today) {
  const day = toJ(today).jd, cur = monthKey(today), prev = addMonths(cur, -1);
  const cut = m => {
    const upto = dateInMonth(m, day);
    return {
      income: sum(F.receivedIn(data, m).filter(i => i.receivedDate <= upto)),
      expenses: F.expensesIn(data, m).filter(e => e.date <= upto),
    };
  };
  const a = cut(cur), b = cut(prev);
  const hasPrev = F.expensesIn(data, prev).length > 0 || F.receivedIn(data, prev).length > 0;
  return { hasPrev, day, cur: { income: a.income, expense: sum(a.expenses), list: a.expenses }, prev: { income: b.income, expense: sum(b.expenses), list: b.expenses } };
}

/** میانگین واقعی حداکثر سه ماه کامل گذشته */
export function actualAverage(data, today) {
  const cur = monthKey(today), start = data.settings.trackingStart || cur, months = [];
  for (let k = 1; k <= 3; k++) {
    const m = addMonths(cur, -k);
    if (m >= start && F.receivedIn(data, m).length && F.expensesIn(data, m).length) months.push(m);
  }
  if (!months.length) return null;
  return {
    months: months.length,
    income: Math.round(sum(months, m => sum(F.receivedIn(data, m))) / months.length),
    living: Math.round(sum(months, m => F.livingOf(F.expensesIn(data, m))) / months.length),
  };
}

export function scenarios(data, today) {
  const living = data.settings.livingCap || 0;
  const fixed = F.planMonth(data, addMonths(monthKey(today), 1)).fixedIncome;
  const list = [];
  const avg = actualAverage(data, today);
  if (avg) list.push({ title: `میانگین واقعی ${fa(avg.months)} ماه اخیر`, income: avg.income, living: Math.max(avg.living, data.settings.livingTarget || 0) });
  if (fixed) list.push({ title: 'فقط درآمد ثابت', income: fixed, living });
  for (const g of data.goals.filter(g => g.type === 'income' && g.target).sort((a, b) => a.target - b.target)) {
    list.push({ title: `درآمد ماهانه ${short(g.target)}`, income: g.target, living });
  }
  return list;
}

/** گروه‌بندی ماه‌های پشت‌سرهم با کسری یکسان */
export function incomeNeedPhases(data, today, n = 12) {
  const out = [];
  for (const p of F.planSeries(data, addMonths(monthKey(today), 1), n)) {
    const need = Math.max(0, -p.gap), last = out[out.length - 1];
    if (last && last.need === need && last.obligations === p.obligations) last.to = p.month;
    else out.push({ from: p.month, to: p.month, need, obligations: p.obligations });
  }
  return out;
}

export function coach(data, today) {
  const m = monthKey(today), s = F.monthSummary(data, m, today), out = [];
  const add = (id, q, lines) => out.push({ id, q, lines: lines.filter(Boolean) });

  const od = F.overdueItems(data, today);
  const todays = F.upcomingItems(data, today, 0);
  add('today', 'امروز چه پرداختی دارم؟', [
    ...todays.map(i => `امروز: ${i.title} — ${money(i.remaining)}`),
    od.length && `سررسیدهای گذشته و ثبت‌نشده: ${fa(od.length)} مورد، جمعاً ${money(sum(od, i => i.remaining))}`,
    !todays.length && !od.length && 'برای امروز پرداخت ثبت‌نشده‌ای ندارید.',
  ]);

  const next = F.upcomingItems(data, today, 62)[0];
  add('next', 'تا سررسید بعدی چقدر مانده؟', [
    next ? `${next.title}: ${relDay(today, next.date)} (${jshort(next.date)})، مبلغ ${money(next.remaining)}` : 'سررسیدی در دو ماه آینده ثبت نشده است.',
    next && !next.exactDay && 'روز دقیق این سررسید ثبت نشده و آخر ماه فرض شده است.',
  ]);

  const days = F.daysLeftInMonth(today);
  const over = F.budgetStatus(data, m).filter(c => c.limit && c.spent > c.limit);
  add('budget', 'از بودجه این ماه چقدر مانده؟', [
    s.livingCap
      ? (s.living <= s.livingCap
        ? `${money(s.livingCap - s.living)} از ${money(s.livingCap)}؛ یعنی روزی حدود ${money(Math.floor((s.livingCap - s.living) / days))} برای ${fa(days)} روز باقی‌مانده.`
        : `سقف هزینه جاری ${money(s.living - s.livingCap)} رد شده است.`)
      : 'هنوز سقف بودجه تعیین نشده است.',
    s.living === 0 && 'هنوز هزینه‌ای در این ماه ثبت نشده؛ این عدد خرج‌های ثبت‌نشده را در بر ندارد.',
    ...over.map(c => `دسته «${c.title}» ${money(c.spent - c.limit)} از سقف گذشته است.`),
  ]);

  const phases = incomeNeedPhases(data, today);
  const move = data.goals.find(g => g.type === 'move' && g.targetMonth && !g.done);
  const req = move && F.requiredIncome(data, today, move.targetMonth);
  const furnish = F.furnishTotals(data);
  const reqAll = move && F.requiredIncome(data, today, move.targetMonth, furnish.remaining);
  const endCash = F.projectedEndCash(data, today);
  add('need', 'چقدر باید درآمد ایجاد کنم؟', [
    s.forecast < 0 && endCash != null && endCash >= 0 ? `این ماه خرج از درآمد ${money(-s.forecast)} بیشتر است، ولی موجودی فعلی آن را پوشش می‌دهد (حدود ${money(endCash)} تا آخر ماه می‌ماند).`
      : s.forecast < 0 ? `این ماه: ${money(-s.forecast)} درآمد قطعی دیگر لازم است.` : `این ماه با پول قطعی ${money(s.forecast)} مازاد پیش‌بینی می‌شود.`,
    ...phases.slice(0, 4).map(p => `${jmonth(p.from)}${p.to !== p.from ? ` تا ${jmonth(p.to)}` : ''}: ${p.need ? `علاوه بر درآمد ثابت، ماهی ${money(p.need)}` : 'درآمد ثابت کافی است'}`),
    req && F.debtTotals(data).house.remaining > 0 && `برای تسویه بدهی خانه تا ${jmonth(move.targetMonth)}: کل درآمد ماهانه حداقل ${money(req.monthly)}.`,
    reqAll && furnish.remaining > 0 && `اگر کل تجهیز خانه هم تا همان موقع باشد: ماهانه ${money(reqAll.monthly)}.`,
  ]);

  const exp = F.expensesIn(data, m);
  const byCat = Object.entries(exp.reduce((o, e) => { const c = category(e.category); if (c.living) o[c.id] = (o[c.id] || 0) + e.amount; return o; }, {})).sort((a, b) => b[1] - a[1]);
  const extra = sum(exp.filter(e => e.necessity === 'extra'));
  const cmp = compareMonths(data, today);
  const grew = cmp.hasPrev ? byCat.map(([id, v]) => [id, v - sum(cmp.prev.list.filter(e => category(e.category).id === id))]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1])[0] : null;
  add('cut', 'کدام هزینه را کم کنم؟', exp.length ? [
    extra > 0 ? `اول خریدهای غیرضروری: ${money(extra)} در این ماه.` : 'در این ماه خرید غیرضروری علامت نخورده است.',
    byCat[0] && `بزرگ‌ترین دسته: ${category(byCat[0][0]).title} با ${money(byCat[0][1])} (${fa(Math.round(byCat[0][1] * 100 / (s.living || 1)))}٪ هزینه جاری).`,
    grew && `بیشترین رشد نسبت به ماه قبل: ${category(grew[0]).title}، ${money(grew[1])} بیشتر.`,
    s.livingCap && data.settings.livingTarget && s.living > data.settings.livingTarget && `هزینه جاری از هدف ${money(data.settings.livingTarget)} بالاتر است.`,
  ] : ['هنوز هزینه‌ای برای این ماه ثبت نشده؛ بدون داده پیشنهادی نمی‌دهم.']);

  const delta = (a, b) => (a === b ? 'بدون تغییر' : `${money(Math.abs(a - b))} ${a > b ? 'بیشتر' : 'کمتر'}`);
  add('compare', 'این ماه نسبت به ماه قبل چطور بوده؟', cmp.hasPrev ? [
    `مقایسه تا روز ${fa(cmp.day)} هر دو ماه:`,
    `درآمد دریافتی: ${delta(cmp.cur.income, cmp.prev.income)}`,
    `هزینه‌ها: ${delta(cmp.cur.expense, cmp.prev.expense)}`,
  ] : ['برای ماه قبل داده‌ای ثبت نشده است. مقایسه از ماه بعد ممکن می‌شود.']);

  const sc = scenarios(data, today);
  const lines = [];
  for (const c of sc.slice(0, 4)) {
    const sim = F.simulate(data, today, { income: c.income, living: c.living });
    const parts = sim.results.map(r => `${r.goal.title}: ${r.month ? jmonth(r.month) : 'بیش از ۲۰ سال / نامشخص'}`);
    lines.push(`${c.title} ← ${parts.join(' | ') || 'هدف مبلغی بازی وجود ندارد'}`);
    if (sim.shortfall > 0 && sim.results.some(r => r.month)) lines.push(`در این حالت ابتدا ${money(sim.shortfall)} کسری انباشته دارید که باید از منبع دیگری تأمین شود.`);
  }
  add('when', 'کی به هدف‌هایم می‌رسم؟', lines.length ? [...lines, 'فرض‌ها: مبلغ‌ها ثابت (بدون تورم)، مازاد به ترتیب اولویت هدف‌ها، حذف اجاره بعد از تسویه بدهی خانه.'] : ['برای پیش‌بینی، درآمد و هدف ثبت کنید.']);
  return out;
}

export function alerts(data, today) {
  const cur = monthKey(today), out = [];
  for (const o of data.obligations) {
    if (o.startMonth > cur && monthDiff(cur, o.startMonth) <= 6) out.push(`از ${jmonth(o.startMonth)} «${o.title}» اضافه می‌شود: ${money(o.amount)}.`);
    const end = F.endMonth(o);
    if (end && end >= cur && monthDiff(cur, end) <= 8) out.push(`«${o.title}» بعد از ${jmonth(end)} تمام می‌شود و ${money(o.amount)} آزاد می‌کند.`);
  }
  const potential = sum(data.incomes.filter(i => i.status === 'potential'));
  if (potential) out.push(`${money(potential)} درآمد احتمالی دارید که در هیچ محاسبه‌ای پول حساب نشده است.`);
  const old = F.receivables(data).filter(i => diffDays(i.date, today) > 30);
  if (old.length) out.push(`${fa(old.length)} طلب بیش از ۳۰ روز است وصول نشده: ${money(sum(old))}.`);
  const noDay = data.obligations.filter(o => !o.dueDay && (!F.endMonth(o) || F.endMonth(o) >= cur)).length;
  if (noDay) out.push(`روز سررسید ${fa(noDay)} تعهد ثبت نشده؛ برای یادآوری دقیق تکمیلشان کنید.`);
  const approx = data.obligations.filter(o => o.approx).length;
  if (approx) out.push(`تاریخ شروع یا تعداد ${fa(approx)} تعهد تقریبی است؛ با قرارداد تطبیق دهید.`);
  return out;
}

/* ---------- یادآوری داخل برنامه ---------- */
export function reminders(data, today, hour = new Date().getHours()) {
  const on = data.settings.reminders || {}, out = [], cur = monthKey(today);
  const od = F.overdueItems(data, today);
  if (od.length) out.push({ kind: 'bad', text: `${fa(od.length)} سررسید گذشته ثبت نشده است.`, route: 'due' });
  for (const i of F.upcomingItems(data, today, 3)) out.push({ kind: 'warn', text: `${i.title}: ${relDay(today, i.date)} — ${short(i.remaining)}`, route: i.type === 'debt' ? 'debts' : 'due' });
  for (const p of F.recurringPendingSince(data, cur).filter(p => p.date <= today)) out.push({ kind: 'warn', text: `دریافت «${p.title}» (${jmonth(p.month)}) ثبت نشده است.`, route: 'tx/income' });
  if (on.expense) {
    const logged = d => data.expenses.some(e => e.date === d) || data.checkins.some(c => c.id === d);
    const y = addDays(today, -1);
    if (data.expenses.length && !logged(y) && !logged(today)) out.push({ kind: 'info', text: 'از دیروز هزینه‌ای ثبت نکرده‌اید.', act: 'add-expense' });
    else if (hour >= 19 && !logged(today)) out.push({ kind: 'info', text: 'هزینه‌های امروز را ثبت کنید.', act: 'add-expense' });
  }
  if (on.debts) for (const d of data.debts) {
    if (d.expectedDate && d.expectedDate < today && F.debtRemaining(data, d) > 0) out.push({ kind: 'warn', text: `موعد تسویه «${d.creditor}» گذشته است.`, route: 'debts' });
  }
  if (on.budget) {
    const s = F.monthSummary(data, cur, today);
    if (s.livingCap && s.living >= 0.8 * s.livingCap) out.push({ kind: s.living > s.livingCap ? 'bad' : 'warn', text: s.living > s.livingCap ? 'از سقف بودجه عبور کرده‌اید.' : 'بیش از ۸۰٪ بودجه مصرف شده است.', route: 'budgets' });
    else if (toJ(today).jd >= 25) out.push({ kind: 'info', text: 'آخر ماه است؛ بودجه ماه بعد را بررسی کنید.', route: 'budgets' });
  }
  const last = data.settings.goalsReviewedAt;
  if (on.goals && data.goals.length && (!last || diffDays(last, today) >= 7)) out.push({ kind: 'info', text: 'مرور هفتگی هدف‌ها', route: 'goals' });
  const records = data.expenses.length + data.incomes.length + data.payments.length;
  const lb = data.settings.lastBackupAt;
  if (records >= 5 && (!lb || diffDays(lb, today) >= 14)) out.push({ kind: 'warn', text: lb ? 'بیش از دو هفته است پشتیبان نگرفته‌اید.' : 'هنوز پشتیبان نگرفته‌اید.', route: 'backup' });
  return out;
}

/* ---------- امتیاز انضباط (هیچ مبلغی از موجودی کم نمی‌شود) ---------- */
export const LEVELS = [[0, 'شروع'], [100, 'ثبت‌کننده'], [300, 'منضبط'], [700, 'مدیر مالی'], [1500, 'استاد']];

export function scoreCard(data, today) {
  const events = [];
  const add = (date, pts, text) => events.push({ date, pts, text });
  const days = new Set(data.checkins.map(c => c.id));
  for (const e of data.expenses) {
    // ثبت‌های خیلی دیرهنگام امتیاز روزانه نمی‌گیرند
    if (Math.abs(diffDays(e.date, isoOfDate(new Date(e.createdAt || 0)))) <= 2) days.add(e.date);
    if (e.necessity === 'extra') add(e.date, -2, `خرید غیرضروری${e.note ? `: ${e.note}` : ''}`);
  }
  for (const d of days) add(d, 5, 'ثبت منظم روزانه');
  let streak = 0;
  for (let d = days.has(today) ? today : addDays(today, -1); days.has(d); d = addDays(d, -1)) streak++;

  for (const p of data.payments) {
    if (p.backfill) continue;
    if (p.kind === 'obligation' && p.settled) {
      const o = data.obligations.find(o => o.id === p.refId);
      if (!o) continue;
      const onTime = p.date <= dateInMonth(p.month, o.dueDay);
      add(p.date, onTime ? 20 : -10, `${onTime ? 'پرداخت به‌موقع' : 'پرداخت دیرهنگام'}: ${o.title}`);
    }
    if (p.kind === 'debt') add(p.date, Math.min(60, 10 + Math.floor(p.amount / 5e6)), 'کاهش بدهی');
  }
  for (const i of F.overdueItems(data, today)) add(i.date, -15, `سررسید عقب‌افتاده: ${i.title}`);

  const cur = monthKey(today), cap = data.settings.livingCap || 0;
  for (const m of new Set(data.expenses.map(e => monthKey(e.date)))) {
    const living = F.livingOf(F.expensesIn(data, m)), end = dateInMonth(m, null);
    const when = end < today ? end : today;
    if (cap && living > cap) add(when, -30, `عبور از بودجه ${jmonth(m)}`);
    for (const c of F.budgetStatus(data, m)) if (c.limit && c.spent > c.limit) add(when, -10, `عبور از سقف ${c.title}`);
    if (cap && m < cur && living <= cap && [...days].filter(d => monthKey(d) === m).length >= 10) add(end, 50, `ماندن در بودجه ${jmonth(m)}`);
  }
  const total = Math.max(0, sum(events, e => e.pts));
  let idx = 0;
  LEVELS.forEach(([min], i) => { if (total >= min) idx = i; });
  events.sort((a, b) => b.date.localeCompare(a.date));
  return { total, level: LEVELS[idx][1], levelNo: idx + 1, next: LEVELS[idx + 1] || null, floor: LEVELS[idx][0], streak, events, loggedToday: days.has(today) };
}
