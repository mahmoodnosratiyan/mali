// محاسبات مالی — توابع خالص و قابل آزمون. ورودی: data و تاریخ امروز (ISO).
import { monthKey, addMonths, monthDiff, dateInMonth, addDays, diffDays } from './jalali.js';
import { CATEGORIES, category } from './model.js';

export const sum = (arr, f = x => x.amount) => arr.reduce((t, x) => t + (f(x) || 0), 0);

/* ---------- اقساط و تعهدات ---------- */
export function dueInMonth(o, m) {
  const d = monthDiff(o.startMonth, m);
  const iv = o.interval || 1;
  if (d < 0 || d % iv) return false;
  return o.count ? d / iv < o.count : true;
}
export const endMonth = o => (o.count ? addMonths(o.startMonth, (o.count - 1) * (o.interval || 1)) : null);

export function obligationItem(data, o, m, today) {
  const pays = data.payments.filter(p => p.kind === 'obligation' && p.refId === o.id && p.month === m);
  const paid = sum(pays);
  const settled = pays.some(p => p.settled) || (o.amount > 0 && paid >= o.amount);
  const date = dateInMonth(m, o.dueDay);
  // ماه‌های قبل از شروع ثبت، بدهی عقب‌افتاده حساب نمی‌شوند
  const before = m < (data.settings.trackingStart || m);
  const status = settled ? 'paid' : before ? 'before' : date < today ? 'overdue' : paid > 0 ? 'partial' : 'due';
  return { type: 'obligation', id: o.id, o, month: m, title: o.title, amount: o.amount, paid, remaining: settled || before ? 0 : Math.max(0, o.amount - paid), date, exactDay: !!o.dueDay, status, pays };
}

export const obligationsForMonth = (data, m, today) => data.obligations
  .filter(o => dueInMonth(o, m))
  .map(o => obligationItem(data, o, m, today))
  .sort((a, b) => a.date.localeCompare(b.date) || b.amount - a.amount);

/** سررسیدهای گذشته و پرداخت‌نشده از ماه شروع ثبت تا امروز */
export function overdueItems(data, today) {
  const cur = monthKey(today), out = [];
  for (let m = data.settings.trackingStart || cur; m <= cur; m = addMonths(m, 1)) {
    out.push(...obligationsForMonth(data, m, today).filter(i => i.status === 'overdue'));
  }
  return out;
}

export function upcomingItems(data, today, days = 31) {
  const until = addDays(today, days), out = [];
  for (let m = monthKey(today); m <= monthKey(until); m = addMonths(m, 1)) {
    out.push(...obligationsForMonth(data, m, today).filter(i => i.status !== 'paid' && i.date >= today && i.date <= until));
  }
  for (const d of data.debts) {
    const remaining = debtRemaining(data, d);
    if (remaining > 0 && d.expectedDate && d.expectedDate >= today && d.expectedDate <= until) {
      out.push({ type: 'debt', id: d.id, title: `موعد تسویه: ${d.creditor}`, date: d.expectedDate, amount: remaining, remaining, status: 'due', exactDay: true });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/* ---------- بدهی ---------- */
export const debtPayments = (data, d) => data.payments.filter(p => p.kind === 'debt' && p.refId === d.id);
export const debtRemaining = (data, d) => Math.max(0, d.initial - sum(debtPayments(data, d)));
export function debtTotals(data) {
  const of = kind => data.debts.filter(d => d.kind === kind);
  const part = kind => {
    const list = of(kind);
    return { initial: sum(list, d => d.initial), remaining: sum(list, d => debtRemaining(data, d)) };
  };
  const personal = part('personal'), house = part('house');
  return {
    personal, house,
    total: personal.remaining + house.remaining,
    personalPlanning: personal.remaining > 0 ? personal.remaining + (data.settings.personalDebtBuffer || 0) : 0,
  };
}

/* ---------- تجهیز خانه ---------- */
export const furnishPaid = (data, item) => sum(data.payments.filter(p => p.kind === 'furnish' && p.refId === item.id));
export function furnishTotals(data) {
  const items = data.furnish.map(i => ({ ...i, paid: furnishPaid(data, i) }));
  const listed = sum(items, i => i.estimate);
  const spent = sum(data.payments.filter(p => p.kind === 'furnish'));
  const estimate = Math.max(data.settings.furnishEstimate || 0, listed);
  return { items, listed, spent, estimate, unallocated: Math.max(0, estimate - listed), remaining: Math.max(0, estimate - spent) };
}

/* ---------- موجودی نقد ---------- */
export function affectsCash(settings, date, at) {
  if (!settings.openingDate) return true;
  return date > settings.openingDate || (date === settings.openingDate && (at || 0) > settings.openingAt);
}
export function cashBalance(data) {
  const s = data.settings;
  let bal = s.openingBalance || 0;
  for (const i of data.incomes) if (i.status === 'received' && i.affectsCash !== false && affectsCash(s, i.receivedDate, i.cashAt)) bal += i.amount;
  for (const e of data.expenses) if (e.affectsCash !== false && affectsCash(s, e.date, e.createdAt)) bal -= e.amount;
  for (const p of data.payments) if (p.affectsCash !== false && affectsCash(s, p.date, p.createdAt)) bal -= p.amount;
  return bal;
}

/* ---------- درآمد ---------- */
export function recurringPending(data, m) {
  return data.recurring
    .filter(r => r.amount > 0 && r.startMonth <= m && !data.incomes.some(i => i.recurringId === r.id && i.month === m))
    .map(r => ({ r, month: m, amount: r.amount, title: r.title, date: dateInMonth(m, r.day) }));
}
/** درآمدهای ثابت ثبت‌نشده از ماه شروع ثبت تا ماه داده‌شده */
export function recurringPendingSince(data, cur) {
  const out = [];
  for (let m = data.settings.trackingStart || cur; m <= cur; m = addMonths(m, 1)) out.push(...recurringPending(data, m));
  return out;
}
export const receivedIn = (data, m) => data.incomes.filter(i => i.status === 'received' && monthKey(i.receivedDate) === m);
export const receivables = data => data.incomes.filter(i => i.status === 'confirmed').sort((a, b) => a.date.localeCompare(b.date));

/* ---------- خلاصه ماه ---------- */
export const expensesIn = (data, m) => data.expenses.filter(e => monthKey(e.date) === m);
export const livingOf = list => sum(list.filter(e => category(e.category).living));

export function monthSummary(data, m, today) {
  const received = sum(receivedIn(data, m));
  const exp = expensesIn(data, m);
  const expenses = sum(exp), living = livingOf(exp);
  const obligations = obligationsForMonth(data, m, today);
  const obligationsPaid = sum(obligations, i => i.paid);
  const obligationsRemaining = sum(obligations, i => i.remaining);
  const obligationsTotal = obligationsPaid + obligationsRemaining;
  const pays = data.payments.filter(p => monthKey(p.date) === m);
  const debtPaid = sum(pays.filter(p => p.kind === 'debt'));
  const furnishSpent = sum(pays.filter(p => p.kind === 'furnish'));
  const salaryPending = sum(recurringPending(data, m));
  const confirmedPending = sum(data.incomes.filter(i => i.status === 'confirmed' && monthKey(i.date) === m));
  const potential = sum(data.incomes.filter(i => i.status === 'potential' && monthKey(i.date) === m));
  const cap = data.settings.livingCap || 0;
  const livingLeft = Math.max(0, cap - living);
  const certainIn = received + salaryPending + confirmedPending;
  const plannedOut = obligationsTotal + Math.max(living, cap) + (expenses - living) + debtPaid + furnishSpent;
  return {
    month: m, received, expenses, living, livingCap: cap, livingLeft, obligations, obligationsPaid, obligationsRemaining, obligationsTotal,
    debtPaid, furnishSpent, salaryPending, confirmedPending, potential, certainIn, plannedOut,
    forecast: certainIn - plannedOut,
    actualNet: received - expenses - sum(pays),
  };
}

/** موجودی پیش‌بینی‌شده آخر ماه: فقط پول قطعی؛ درآمد احتمالی حساب نمی‌شود */
export function projectedEndCash(data, today) {
  if (data.settings.openingBalance == null) return null;
  const s = monthSummary(data, monthKey(today), today);
  const overdueBefore = sum(overdueItems(data, today).filter(i => i.month < s.month), i => i.remaining);
  return cashBalance(data) + s.salaryPending + s.confirmedPending - s.obligationsRemaining - overdueBefore - s.livingLeft;
}

export function budgetStatus(data, m) {
  const exp = expensesIn(data, m);
  return CATEGORIES.map(c => {
    const limit = data.budgets.find(b => b.id === c.id)?.limit || 0;
    const spent = sum(exp.filter(e => category(e.category).id === c.id));
    return { ...c, limit, spent, ratio: limit ? spent / limit : 0 };
  });
}

/* ---------- برنامه ماه‌های آینده و شبیه‌سازی ---------- */
export function planMonth(data, m, { skipRent = false } = {}) {
  const fixedIncome = sum(data.recurring.filter(r => r.startMonth <= m));
  const obligations = sum(data.obligations.filter(o => dueInMonth(o, m) && !(skipRent && o.kind === 'rent')));
  const living = data.settings.livingCap || 0;
  return { month: m, fixedIncome, obligations, living, gap: fixedIncome - obligations - living };
}
export const planSeries = (data, from, n) => Array.from({ length: n }, (_, i) => planMonth(data, addMonths(from, i)));

const MONEY_GOALS = ['house-debt', 'furnish', 'personal-debts', 'emergency', 'custom', 'freedom'];
export function goalNeed(data, g) {
  if (g.done) return 0;
  const d = debtTotals(data);
  if (g.type === 'house-debt') return d.house.remaining;
  if (g.type === 'personal-debts') return d.personalPlanning;
  if (g.type === 'furnish') return furnishTotals(data).remaining;
  return Math.max(0, (g.target || 0) - (g.saved || 0));
}

/** فرض: درآمد و هزینه ماهانه ثابت؛ مازاد به ترتیب اولویت هدف‌ها خرج می‌شود */
export function simulate(data, today, { income, living, months = 240, rentStops = true }) {
  const queue = [...data.goals].filter(g => MONEY_GOALS.includes(g.type) && goalNeed(data, g) > 0)
    .sort((a, b) => a.order - b.order).map(g => ({ goal: g, need: goalNeed(data, g), month: null }));
  const results = [...queue];
  const houseDebt = debtTotals(data).house.remaining;
  let pool = 0, lowest = 0, rentGone = rentStops && houseDebt === 0 && data.debts.some(d => d.kind === 'house');
  const cur = monthKey(today);
  for (let i = 1; i <= months && queue.length; i++) {
    const m = addMonths(cur, i);
    const obligations = sum(data.obligations.filter(o => dueInMonth(o, m) && !(rentGone && o.kind === 'rent')));
    pool += income - obligations - living;
    lowest = Math.min(lowest, pool);
    while (pool > 0 && queue.length) {
      const q = queue[0];
      const pay = Math.min(pool, q.need);
      q.need -= pay; pool -= pay;
      if (q.need <= 0) {
        q.month = m; queue.shift();
        if (rentStops && q.goal.type === 'house-debt') rentGone = true;
      }
    }
  }
  return { results: results.map(r => ({ goal: r.goal, month: r.month, total: goalNeed(data, r.goal) })), shortfall: lowest < 0 ? -lowest : 0 };
}

/** درآمد ماهانه لازم تا تسویه بدهی خانه در ماه هدف */
export function requiredIncome(data, today, targetMonth, extra = 0) {
  const cur = monthKey(today);
  const n = monthDiff(cur, targetMonth);
  if (n <= 0) return null;
  let need = debtTotals(data).house.remaining + extra;
  for (let i = 1; i <= n; i++) {
    const p = planMonth(data, addMonths(cur, i));
    need += p.obligations + p.living;
  }
  return { months: n, monthly: Math.ceil(need / n) };
}

/* ---------- پیشرفت هدف‌ها ---------- */
export function goalProgress(data, g, today) {
  const clamp = r => Math.max(0, Math.min(1, r));
  const d = debtTotals(data), f = furnishTotals(data);
  const houseRatio = d.house.initial ? 1 - d.house.remaining / d.house.initial : 0;
  if (g.done) return { ratio: 1, text: 'انجام شد' };
  switch (g.type) {
    case 'income': {
      const got = sum(receivedIn(data, monthKey(today)));
      return { ratio: clamp(g.target ? got / g.target : 0), current: got, target: g.target, text: 'دریافتی این ماه' };
    }
    case 'house-debt': return { ratio: clamp(houseRatio), current: d.house.initial - d.house.remaining, target: d.house.initial, text: 'پرداخت‌شده' };
    case 'personal-debts': return { ratio: clamp(d.personal.initial ? 1 - d.personal.remaining / d.personal.initial : 0), current: d.personal.initial - d.personal.remaining, target: d.personal.initial, text: 'پرداخت‌شده' };
    case 'furnish': return { ratio: clamp(f.estimate ? f.spent / f.estimate : 0), current: f.spent, target: f.estimate, text: 'خرج‌شده' };
    case 'move': {
      const ess = f.items.filter(i => i.stage === 'essential');
      const essRatio = ess.length ? clamp(sum(ess, i => Math.min(i.paid, i.estimate)) / (sum(ess, i => i.estimate) || 1)) : null;
      return { ratio: clamp(essRatio == null ? houseRatio : (houseRatio + essRatio) / 2), text: essRatio == null ? 'بر اساس تسویه بدهی خانه' : 'میانگین تسویه بدهی خانه و خرید ضروری‌ها' };
    }
    default: return { ratio: clamp(g.target ? (g.saved || 0) / g.target : 0), current: g.saved || 0, target: g.target || 0, text: g.target ? 'کنار گذاشته‌شده' : 'مبلغ هدف تعیین نشده' };
  }
}

export const daysLeftInMonth = today => diffDays(today, dateInMonth(monthKey(today), null)) + 1;
