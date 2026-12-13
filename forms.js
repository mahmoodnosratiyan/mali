// فرم‌های ثبت، ویرایش و حذف. هیچ پرداختی بدون تأیید کاربر ثبت نمی‌شود.
import { html, openSheet, confirmBox, toast, textField, moneyField, selectField, segmented, checkbox, dateField, monthField, val, isChecked, readMoney, readInt, readDate, readMonth } from './ui.js';
import { state, commit, put, del, settingsOp } from './store.js';
import { uid, CATEGORIES, category, INCOME_STATUS, OBLIGATION_KINDS, INTERVALS, STAGES, LIQUIDITY, SALE, GOAL_TYPES } from './model.js';
import { money, fa, jdate, jmonth, short } from './format.js';
import { monthKey } from './jalali.js';
import * as F from './finance.js';

const data = () => state.data;
const notFuture = (d, label) => { if (d > state.today) throw new Error(`${label} نمی‌تواند در آینده باشد`); };
const sources = () => data().settings.incomeSources.map(s => [s.id, s.title]);
export const sourceTitle = id => data().settings.incomeSources.find(s => s.id === id)?.title || 'سایر';

async function remove(store, rec, message) {
  if (!(await confirmBox(message || 'این مورد حذف شود؟', { ok: 'حذف', danger: true }))) return false;
  await commit([del(store, rec.id)]);
  toast('حذف شد', { label: 'برگرداندن', run: () => commit([put(store, rec)]) });
  return true;
}
const removeAction = (store, rec, message) => (rec ? [{ label: 'حذف', danger: true, run: () => remove(store, rec, message) }] : []);

/* ---------- هزینه ---------- */
export function expenseForm(rec) {
  openSheet({
    title: rec ? 'ویرایش هزینه' : 'ثبت هزینه',
    body: html`${moneyField('amount', 'مبلغ', rec?.amount)}
      <fieldset class="field"><legend>دسته</legend><div class="cats">
        ${CATEGORIES.map(c => html`<label><input type="radio" name="category" value="${c.id}" ${c.id === (rec?.category || 'food') ? 'checked' : ''}><span><b>${c.icon}</b>${c.title}</span></label>`)}
      </div></fieldset>
      ${segmented('necessity', 'نوع خرید', [['need', 'ضروری'], ['extra', 'غیرضروری']], rec?.necessity || 'need')}
      ${dateField('date', 'تاریخ', rec?.date || state.today)}
      ${textField('note', 'توضیح (اختیاری)', rec?.note)}
      <p class="hint live"></p>
      <p class="muted">اجاره و اقساط را از «سررسیدها» پرداخت کنید تا دوباره‌شماری نشود.</p>`,
    onMount: form => {
      const live = () => {
        const amount = Number(form.elements.amount.value.replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٬]/g, '').replace('٫', '.')) || 0;
        const cat = category(val(form, 'category')), m = monthKey(state.today), lines = [];
        const others = F.expensesIn(data(), m).filter(e => e.id !== rec?.id);
        if (val(form, 'necessity') === 'extra') lines.push('⚠️ خرید غیرضروری است؛ ۲ امتیاز انضباط کم می‌شود (پولی کسر نمی‌شود).');
        const cap = data().settings.livingCap;
        if (cap && cat.living) {
          const left = cap - F.livingOf(others) - amount;
          lines.push(left >= 0 ? `بعد از این ثبت، ${money(left)} از بودجه ماه می‌ماند.` : `⚠️ با این ثبت ${money(-left)} از سقف بودجه ماه عبور می‌کنید.`);
        }
        const limit = data().budgets.find(b => b.id === cat.id)?.limit;
        if (limit && F.sum(others.filter(e => e.category === cat.id)) + amount > limit) lines.push(`⚠️ سقف دسته «${cat.title}» رد می‌شود.`);
        form.querySelector('.live').textContent = lines.join('\n');
      };
      form.addEventListener('input', live); form.addEventListener('change', live); form.addEventListener('click', () => setTimeout(live));
      live();
      if (!rec) form.elements.amount.focus();
    },
    onSubmit: async form => {
      const amount = readMoney(form, 'amount'), date = readDate(form, 'date');
      notFuture(date, 'تاریخ هزینه');
      const e = { ...rec, id: rec?.id || uid(), amount, date, category: val(form, 'category'), necessity: val(form, 'necessity'), note: val(form, 'note'), createdAt: rec?.createdAt || Date.now() };
      if (!rec && data().expenses.some(x => x.amount === amount && x.date === date && x.category === e.category && (x.note || '') === e.note)
        && !(await confirmBox('هزینه‌ای با همین مبلغ، تاریخ و دسته قبلاً ثبت شده. دوباره ثبت شود؟', { ok: 'بله، ثبت کن' }))) return false;
      await commit([put('expenses', e)]);
      toast(`هزینه ${short(amount)} ثبت شد`);
    },
    actions: removeAction('expenses', rec, 'این هزینه حذف شود؟'),
  });
}

/* ---------- درآمد ---------- */
export function incomeForm(rec, preset = {}) {
  // ثبت دستی معمولاً درآمد متغیر است؛ حقوق از دکمه «دریافت شد» ثبت می‌شود
  const fixed = new Set(data().recurring.map(x => x.source));
  const r = rec || { source: data().settings.incomeSources.find(s => !fixed.has(s.id))?.id, ...preset };
  openSheet({
    title: rec ? 'ویرایش درآمد' : 'ثبت درآمد',
    body: html`${moneyField('amount', 'مبلغ', r.amount)}
      ${selectField('source', 'منبع', sources(), r.source)}
      ${segmented('status', 'وضعیت', Object.entries(INCOME_STATUS), r.status || 'received')}
      ${dateField('date', 'تاریخ (دریافت، یا تاریخ مورد انتظار)', r.status === 'received' ? r.receivedDate : r.date || state.today)}
      ${textField('title', 'عنوان معامله (اختیاری)', r.title)}
      ${textField('note', 'توضیح (اختیاری)', r.note)}
      ${checkbox('counted', 'این مبلغ قبلاً در موجودی فعلی حساب شده است', r.affectsCash === false)}
      <p class="muted">فقط «دریافت‌شده» پول نقد حساب می‌شود. «قطعی‌شده» جزو مطالبات است و «احتمالی» در هیچ محاسبه‌ای پول نیست.</p>`,
    onSubmit: async form => {
      const amount = readMoney(form, 'amount'), date = readDate(form, 'date'), status = val(form, 'status');
      if (status === 'received') notFuture(date, 'تاریخ دریافت');
      const e = { ...rec, id: rec?.id || uid(), amount, source: val(form, 'source'), status, date: status === 'received' ? rec?.date || date : date, title: val(form, 'title'), note: val(form, 'note') };
      if (status === 'received') {
        e.receivedDate = date;
        e.cashAt = rec?.status === 'received' ? rec.cashAt : Date.now();
        e.affectsCash = !isChecked(form, 'counted');
      } else { delete e.receivedDate; delete e.cashAt; delete e.affectsCash; }
      if (!rec && data().incomes.some(x => x.amount === amount && x.source === e.source && x.status === status && (x.receivedDate || x.date) === date)
        && !(await confirmBox('درآمدی با همین مبلغ، تاریخ و منبع قبلاً ثبت شده. دوباره ثبت شود؟', { ok: 'بله، ثبت کن' }))) return false;
      await commit([put('incomes', e)]);
      toast('درآمد ذخیره شد');
    },
    actions: removeAction('incomes', rec, 'این درآمد حذف شود؟'),
  });
}

/** تأیید دریافت: از حقوقِ در انتظار (pending) یا از یک طلب/درآمد احتمالی */
export function receiveForm({ income, pending }) {
  const expected = income?.amount ?? pending.amount;
  openSheet({
    title: `دریافت ${income ? income.title || sourceTitle(income.source) : pending.title}`,
    submit: 'تأیید دریافت',
    body: html`${moneyField('amount', 'مبلغ دریافت‌شده', expected)}
      ${dateField('date', 'تاریخ دریافت', state.today)}
      ${checkbox('rest', 'اگر کمتر دریافت شد، باقی‌مانده به‌عنوان طلب بماند', true)}
      ${checkbox('counted', 'این مبلغ قبلاً در موجودی فعلی حساب شده است')}`,
    onSubmit: async form => {
      const amount = readMoney(form, 'amount'), date = readDate(form, 'date');
      notFuture(date, 'تاریخ دریافت');
      const base = income || { id: `${pending.r.id}:${pending.month}`, source: pending.r.source, title: pending.title, date: pending.date, recurringId: pending.r.id, month: pending.month };
      const ops = [put('incomes', { ...base, amount, status: 'received', receivedDate: date, cashAt: Date.now(), affectsCash: !isChecked(form, 'counted') })];
      if (amount < expected && isChecked(form, 'rest')) {
        const { recurringId, month, ...rest } = base;
        ops.push(put('incomes', { ...rest, id: uid(), amount: expected - amount, status: 'confirmed', note: 'باقی‌مانده دریافت' }));
      }
      await commit(ops);
      toast(`دریافت ${short(amount)} ثبت شد`);
    },
  });
}

export function recurringForm(rec) {
  openSheet({
    title: rec ? 'ویرایش درآمد ثابت' : 'درآمد ثابت جدید',
    body: html`${textField('title', 'عنوان', rec?.title)}${moneyField('amount', 'مبلغ ماهانه', rec?.amount)}
      ${selectField('source', 'منبع', sources(), rec?.source)}
      ${textField('day', 'روز واریز در ماه (اختیاری)', rec?.day ? fa(rec.day) : '', { placeholder: 'مثلاً ۳۰' })}
      ${monthField('start', 'از ماه', rec?.startMonth || monthKey(state.today))}`,
    onSubmit: async form => {
      if (!val(form, 'title')) throw new Error('عنوان را وارد کنید');
      await commit([put('recurring', { ...rec, id: rec?.id || uid(), title: val(form, 'title'), amount: readMoney(form, 'amount', { allowZero: true }), source: val(form, 'source'), day: readInt(form, 'day', { label: 'روز', min: 1, max: 31 }), startMonth: readMonth(form, 'start') })]);
    },
    actions: removeAction('recurring', rec, 'این درآمد ثابت حذف شود؟ دریافت‌های ثبت‌شده باقی می‌مانند.'),
  });
}

/* ---------- اقساط و تعهدات ---------- */
export function obligationForm(rec) {
  openSheet({
    title: rec ? 'ویرایش تعهد / قسط' : 'قسط یا تعهد جدید',
    body: html`${textField('title', 'عنوان', rec?.title, { placeholder: 'مثلاً قسط وام' })}
      ${selectField('kind', 'نوع', Object.entries(OBLIGATION_KINDS), rec?.kind || 'installment')}
      ${moneyField('amount', 'مبلغ هر سررسید', rec?.amount)}
      ${selectField('interval', 'تکرار', Object.entries(INTERVALS), rec?.interval || 1)}
      ${monthField('start', 'اولین ماه پرداخت', rec?.startMonth || monthKey(state.today))}
      ${textField('count', 'تعداد اقساط (خالی = ادامه‌دار)', rec?.count ? fa(rec.count) : '')}
      ${textField('day', 'روز سررسید در ماه (۱ تا ۳۱)', rec?.dueDay ? fa(rec.dueDay) : '', { placeholder: 'اگر خالی باشد: آخر ماه' })}
      <p class="hint live"></p>
      ${textField('note', 'توضیح', rec?.note)}
      ${checkbox('approx', 'تاریخ یا تعداد تقریبی است', rec?.approx)}`,
    onMount: form => {
      const live = () => {
        try {
          const o = { startMonth: readMonth(form, 'start'), count: readInt(form, 'count', { label: 'تعداد', min: 1, max: 600 }), interval: Number(val(form, 'interval')) };
          form.querySelector('.live').textContent = o.count ? `تاریخ پایان: ${jmonth(F.endMonth(o))}` : 'تاریخ پایان: ندارد (ادامه‌دار)';
        } catch (e) { form.querySelector('.live').textContent = e.message; }
      };
      form.addEventListener('input', live); form.addEventListener('change', live); live();
    },
    onSubmit: async form => {
      if (!val(form, 'title')) throw new Error('عنوان را وارد کنید');
      await commit([put('obligations', {
        ...rec, id: rec?.id || uid(), title: val(form, 'title'), kind: val(form, 'kind'), amount: readMoney(form, 'amount'),
        interval: Number(val(form, 'interval')), startMonth: readMonth(form, 'start'), count: readInt(form, 'count', { label: 'تعداد اقساط', min: 1, max: 600 }),
        dueDay: readInt(form, 'day', { label: 'روز سررسید', min: 1, max: 31 }), note: val(form, 'note'), approx: isChecked(form, 'approx'),
      })]);
      toast('ذخیره شد');
    },
    actions: removeAction('obligations', rec, 'این تعهد حذف شود؟ سابقه پرداخت‌ها و اثر آن‌ها بر موجودی باقی می‌ماند. اگر فقط تمام شده، بهتر است تعداد اقساط را تنظیم کنید.'),
  });
}

export function payObligationForm(obligationId, month) {
  const o = data().obligations.find(x => x.id === obligationId);
  if (!o) return;
  const it = F.obligationItem(data(), o, month, state.today);
  const history = it.pays.map(p => html`<li><span>${jdate(p.date)} — ${money(p.amount)}${p.backfill ? ' (قبلاً)' : ''}</span><button type="button" class="link danger" data-undo="${p.id}">لغو</button></li>`);
  openSheet({
    title: `${o.title} — ${jmonth(month)}`,
    submit: 'تأیید پرداخت',
    body: html`<p>مبلغ: <b>${money(o.amount)}</b> · سررسید ${jdate(it.date)}${it.exactDay ? '' : ' (روز دقیق ثبت نشده)'}</p>
      ${history.length ? html`<ul class="history">${history}</ul>` : ''}
      ${it.status === 'paid' ? html`<p class="chip ok">این سررسید تسویه شده است</p>` : html`
        ${moneyField('amount', 'مبلغ پرداخت', it.remaining)}
        ${dateField('date', 'تاریخ پرداخت', state.today)}
        ${checkbox('settle', 'این سررسید کاملاً تسویه شد (حتی اگر مبلغ فرق دارد)')}
        ${checkbox('counted', 'قبلاً پرداخت کرده‌ام و در موجودی فعلی حساب شده (امتیاز ندارد)')}`}`,
    onMount: (form, close) => form.querySelectorAll('[data-undo]').forEach(b => b.addEventListener('click', async () => {
      if (!(await confirmBox('این ثبت پرداخت لغو شود؟', { ok: 'لغو پرداخت', danger: true }))) return;
      const ops = [del('payments', b.dataset.undo)];
      for (const p of it.pays) if (p.id !== b.dataset.undo && p.settled) ops.push(put('payments', { ...p, settled: F.sum(it.pays.filter(x => x.id !== b.dataset.undo)) >= o.amount }));
      await commit(ops); close();
    })),
    onSubmit: it.status === 'paid' ? null : async form => {
      const amount = readMoney(form, 'amount'), date = readDate(form, 'date');
      notFuture(date, 'تاریخ پرداخت');
      if (amount > it.remaining && !(await confirmBox(`مبلغ از مانده این سررسید (${money(it.remaining)}) بیشتر است. ادامه می‌دهید؟`, { ok: 'بله' }))) return false;
      const counted = isChecked(form, 'counted');
      await commit([put('payments', { id: uid(), kind: 'obligation', refId: o.id, month, amount, date, settled: isChecked(form, 'settle') || it.paid + amount >= o.amount, affectsCash: !counted, backfill: counted, createdAt: Date.now() })]);
      toast('پرداخت ثبت شد');
    },
    actions: [{ label: 'ویرایش تعهد', run: () => { setTimeout(() => obligationForm(o)); } }],
  });
}

/* ---------- بدهی ---------- */
export function debtForm(rec) {
  openSheet({
    title: rec ? 'ویرایش بدهی' : 'بدهی جدید',
    body: html`${textField('creditor', 'طلبکار / عنوان', rec?.creditor)}
      ${segmented('kind', 'نوع', [['personal', 'بدهی شخصی'], ['house', 'بدهی خانه']], rec?.kind || 'personal')}
      ${moneyField('initial', 'مبلغ اولیه', rec?.initial)}
      ${rec ? html`<p>مانده فعلی: <b>${money(F.debtRemaining(data(), rec))}</b></p>` : ''}
      ${selectField('priority', 'اولویت', [[1, 'بالا'], [2, 'متوسط'], [3, 'پایین']], rec?.priority || 2)}
      ${dateField('expected', 'تاریخ تسویه احتمالی (اختیاری)', rec?.expectedDate, { optional: true })}
      ${textField('note', 'توضیح', rec?.note)}`,
    onSubmit: async form => {
      if (!val(form, 'creditor')) throw new Error('نام طلبکار یا عنوان را وارد کنید');
      const initial = readMoney(form, 'initial');
      if (rec && initial < F.sum(F.debtPayments(data(), rec))) throw new Error('مبلغ اولیه نمی‌تواند از مجموع پرداخت‌ها کمتر باشد');
      await commit([put('debts', { ...rec, id: rec?.id || uid(), creditor: val(form, 'creditor'), kind: val(form, 'kind'), initial, priority: Number(val(form, 'priority')), expectedDate: readDate(form, 'expected', { optional: true }), note: val(form, 'note') })]);
      toast('ذخیره شد');
    },
    actions: removeAction('debts', rec, 'این بدهی حذف شود؟ اثر پرداخت‌های قبلی بر موجودی باقی می‌ماند.'),
  });
}

export function payDebtForm(id) {
  const d = data().debts.find(x => x.id === id);
  if (!d) return;
  const remaining = F.debtRemaining(data(), d), pays = F.debtPayments(data(), d).sort((a, b) => b.date.localeCompare(a.date));
  openSheet({
    title: d.creditor, submit: 'تأیید پرداخت',
    body: html`<p>مانده: <b>${money(remaining)}</b> از ${money(d.initial)}</p>
      ${pays.length ? html`<ul class="history">${pays.map(p => html`<li><span>${jdate(p.date)} — ${money(p.amount)}</span><button type="button" class="link danger" data-undo="${p.id}">لغو</button></li>`)}</ul>` : ''}
      ${remaining ? html`${moneyField('amount', 'مبلغ پرداخت (جزئی یا کامل)', null)}${dateField('date', 'تاریخ پرداخت', state.today)}
        ${checkbox('counted', 'قبلاً پرداخت کرده‌ام و در موجودی فعلی حساب شده')}` : html`<p class="chip ok">تسویه شده</p>`}`,
    onMount: (form, close) => form.querySelectorAll('[data-undo]').forEach(b => b.addEventListener('click', async () => {
      if (await confirmBox('این ثبت پرداخت لغو شود؟', { ok: 'لغو پرداخت', danger: true })) { await commit([del('payments', b.dataset.undo)]); close(); }
    })),
    onSubmit: remaining ? async form => {
      const amount = readMoney(form, 'amount'), date = readDate(form, 'date');
      notFuture(date, 'تاریخ پرداخت');
      if (amount > remaining) throw new Error(`مبلغ از مانده (${money(remaining)}) بیشتر است`);
      const counted = isChecked(form, 'counted');
      await commit([put('payments', { id: uid(), kind: 'debt', refId: d.id, amount, date, affectsCash: !counted, backfill: counted, createdAt: Date.now() })]);
      toast(amount === remaining ? 'بدهی تسویه شد' : 'پرداخت ثبت شد');
    } : null,
    actions: [{ label: 'ویرایش بدهی', run: () => { setTimeout(() => debtForm(d)); } }],
  });
}

/* ---------- دارایی ---------- */
export function assetForm(rec) {
  openSheet({
    title: rec ? 'ویرایش دارایی' : 'دارایی جدید',
    body: html`${textField('title', 'عنوان', rec?.title)}
      ${moneyField('estimated', 'ارزش تخمینی (اختیاری)', rec?.estimated)}
      ${moneyField('current', 'ارزش روز (اختیاری)', rec?.current)}
      ${selectField('liquidity', 'نقدشوندگی', Object.entries(LIQUIDITY), rec?.liquidity || 'semi')}
      ${selectField('sale', 'وضعیت فروش', Object.entries(SALE), rec?.sale || 'keep')}
      ${textField('note', 'توضیح', rec?.note)}
      <p class="muted">اگر دارایی را فروختید، پول دریافتی را در «درآمد» هم ثبت کنید.</p>`,
    onSubmit: async form => {
      if (!val(form, 'title')) throw new Error('عنوان را وارد کنید');
      await commit([put('assets', { ...rec, id: rec?.id || uid(), title: val(form, 'title'), estimated: readMoney(form, 'estimated', { optional: true, allowZero: true }), current: readMoney(form, 'current', { optional: true, allowZero: true }), liquidity: val(form, 'liquidity'), sale: val(form, 'sale'), note: val(form, 'note') })]);
    },
    actions: removeAction('assets', rec),
  });
}

/* ---------- هدف ---------- */
export function goalForm(rec) {
  openSheet({
    title: rec ? 'ویرایش هدف' : 'هدف جدید',
    body: html`${textField('title', 'عنوان', rec?.title)}
      ${selectField('type', 'نوع', Object.entries(GOAL_TYPES), rec?.type || 'custom')}
      ${moneyField('target', 'مبلغ هدف (برای درآمد، اضطراری، دلخواه)', rec?.target)}
      ${moneyField('saved', 'مبلغ کنار گذاشته‌شده تا امروز', rec?.saved || null)}
      ${monthField('month', 'ماه هدف (اختیاری)', rec?.targetMonth, { optional: true })}
      ${checkbox('done', 'این هدف انجام شده است', rec?.done)}
      ${rec?.type === 'emergency' || !rec ? html`<p class="muted">پیشنهاد صندوق اضطراری: سه ماه تعهدات و خرج جاری، حدود ${money(3 * (() => { const p = F.planMonth(data(), monthKey(state.today)); return p.obligations + p.living; })())}.</p>` : ''}`,
    onSubmit: async form => {
      if (!val(form, 'title')) throw new Error('عنوان را وارد کنید');
      await commit([put('goals', { ...rec, id: rec?.id || uid(), title: val(form, 'title'), type: val(form, 'type'), target: readMoney(form, 'target', { optional: true }), saved: readMoney(form, 'saved', { optional: true, allowZero: true }) || 0, targetMonth: readMonth(form, 'month', { optional: true }), done: isChecked(form, 'done'), order: rec?.order ?? data().goals.length + 1 })]);
    },
    actions: removeAction('goals', rec),
  });
}

/* ---------- تجهیز خانه ---------- */
export function furnishForm(rec) {
  openSheet({
    title: rec ? 'ویرایش قلم' : 'قلم جدید تجهیز',
    body: html`${textField('title', 'عنوان', rec?.title, { placeholder: 'مثلاً یخچال' })}
      ${segmented('stage', 'مرحله', Object.entries(STAGES), rec?.stage || 'essential')}
      ${moneyField('estimate', 'برآورد قیمت', rec?.estimate)}`,
    onSubmit: async form => {
      if (!val(form, 'title')) throw new Error('عنوان را وارد کنید');
      await commit([put('furnish', { ...rec, id: rec?.id || uid(), title: val(form, 'title'), stage: val(form, 'stage'), estimate: readMoney(form, 'estimate') })]);
    },
    actions: removeAction('furnish', rec, 'این قلم حذف شود؟ اثر خریدهای ثبت‌شده بر موجودی باقی می‌ماند.'),
  });
}
export function payFurnishForm(id) {
  const item = data().furnish.find(x => x.id === id);
  if (!item) return;
  const pays = data().payments.filter(p => p.kind === 'furnish' && p.refId === id);
  openSheet({
    title: `خرید: ${item.title}`, submit: 'تأیید خرید',
    body: html`<p>برآورد: ${money(item.estimate)} · خرج‌شده: ${money(F.sum(pays))}</p>
      ${pays.length ? html`<ul class="history">${pays.map(p => html`<li><span>${jdate(p.date)} — ${money(p.amount)}</span><button type="button" class="link danger" data-undo="${p.id}">لغو</button></li>`)}</ul>` : ''}
      ${moneyField('amount', 'مبلغ پرداختی', Math.max(0, item.estimate - F.sum(pays)) || null)}${dateField('date', 'تاریخ', state.today)}
      ${checkbox('counted', 'قبلاً پرداخت کرده‌ام و در موجودی فعلی حساب شده')}`,
    onMount: (form, close) => form.querySelectorAll('[data-undo]').forEach(b => b.addEventListener('click', async () => {
      if (await confirmBox('این ثبت لغو شود؟', { ok: 'لغو', danger: true })) { await commit([del('payments', b.dataset.undo)]); close(); }
    })),
    onSubmit: async form => {
      const amount = readMoney(form, 'amount'), date = readDate(form, 'date');
      notFuture(date, 'تاریخ');
      const counted = isChecked(form, 'counted');
      await commit([put('payments', { id: uid(), kind: 'furnish', refId: id, amount, date, affectsCash: !counted, backfill: counted, createdAt: Date.now() })]);
    },
    actions: [{ label: 'ویرایش قلم', run: () => { setTimeout(() => furnishForm(item)); } }],
  });
}

/* ---------- تنظیمات مالی ---------- */
export function balanceForm() {
  const s = data().settings, current = s.openingBalance == null || F.cashBalance(data()) < 0 ? null : F.cashBalance(data());
  openSheet({
    title: 'موجودی نقدی فعلی', submit: 'تأیید موجودی',
    body: html`${moneyField('amount', 'الان مجموعاً چقدر پول نقد و بانکی دارید؟', current)}
      <p class="muted">از همین لحظه، دریافت‌ها و پرداخت‌های ثبت‌شده روی این عدد اثر می‌گذارند. ثبت‌های با تاریخ قبل از امروز فقط سابقه‌اند.</p>`,
    onSubmit: async form => {
      await commit([settingsOp({ openingBalance: readMoney(form, 'amount', { allowZero: true }), openingDate: state.today, openingAt: Date.now() })]);
      toast('موجودی ثبت شد');
    },
  });
}

export function budgetsForm() {
  const s = data().settings;
  openSheet({
    title: 'بودجه و سقف هزینه',
    body: html`${moneyField('cap', 'سقف هزینه جاری ماهانه', s.livingCap || null)}
      ${moneyField('target', 'هدف مطلوب هزینه جاری', s.livingTarget || null)}
      <h3>سقف هر دسته (اختیاری)</h3>
      ${CATEGORIES.map(c => moneyField(`c_${c.id}`, `${c.icon} ${c.title}`, data().budgets.find(b => b.id === c.id)?.limit ?? null, { mults: true }))}`,
    onSubmit: async form => {
      const ops = [settingsOp({ livingCap: readMoney(form, 'cap', { optional: true, allowZero: true }) || 0, livingTarget: readMoney(form, 'target', { optional: true, allowZero: true }) || 0 })];
      for (const c of CATEGORIES) {
        const limit = readMoney(form, `c_${c.id}`, { optional: true, allowZero: true });
        if (limit) ops.push(put('budgets', { id: c.id, limit }));
        else if (data().budgets.some(b => b.id === c.id)) ops.push(del('budgets', c.id));
      }
      await commit(ops);
      toast('بودجه ذخیره شد');
    },
  });
}

export function planSettingsForm() {
  const s = data().settings;
  openSheet({
    title: 'برآوردها و منابع درآمد',
    body: html`${moneyField('furnish', 'برآورد کل تجهیز خانه', s.furnishEstimate || null)}
      ${moneyField('buffer', 'حاشیه احتیاط روی بدهی شخصی', s.personalDebtBuffer || null, { hint: 'به جمع واقعی اضافه می‌شود تا مبنای برنامه‌ریزی محتاطانه باشد.' })}
      <div class="field"><label for="f-src">منابع درآمد (هر خط یکی)</label><textarea id="f-src" name="src" rows="8">${s.incomeSources.map(x => x.title).join('\n')}</textarea></div>`,
    onSubmit: async form => {
      const titles = [...new Set(val(form, 'src').split('\n').map(t => t.trim()).filter(Boolean))];
      if (!titles.length) throw new Error('حداقل یک منبع لازم است');
      const incomeSources = titles.map((t, i) => s.incomeSources.find(x => x.title === t) || { id: s.incomeSources[i] && !titles.includes(s.incomeSources[i].title) ? s.incomeSources[i].id : uid(), title: t });
      await commit([settingsOp({ furnishEstimate: readMoney(form, 'furnish', { optional: true, allowZero: true }) || 0, personalDebtBuffer: readMoney(form, 'buffer', { optional: true, allowZero: true }) || 0, incomeSources })]);
    },
  });
}
