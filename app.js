// راه‌اندازی، مسیریابی و رویدادها
import { html, render, toast, confirmBox, openSheet, closeAllSheets, wireFields, trackViewport } from './ui.js';
import { state, load, commit, put, settingsOp, replaceData, onChange, askPersist } from './store.js';
import * as db from './db.js';
import * as forms from './forms.js';
import { page, view, onboarding, simResults, isIOS } from './views.js';
import { todayISO, monthKey, addMonths, toJ } from './jalali.js';
import { fa, money, short, parseNum, jshort } from './format.js';
import * as F from './finance.js';
import * as B from './backup.js';
import { buildICS } from './ics.js';

const app = document.getElementById('app');
const nav = document.getElementById('nav');
const route = () => (location.hash.replace(/^#\//, '') || 'home').split('/');
const data = () => state.data;
const isFresh = () => !data().settings.started && ![...db.COLLECTIONS].some(c => data()[c].length);

function applyTheme() {
  const t = data().settings.theme;
  if (t === 'system') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t;
  const dark = t === 'dark' || (t === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.querySelector('meta[name="theme-color"]').content = dark ? '#0b0f1a' : '#f2f4f9';
}

function draw() {
  applyTheme();
  if (isFresh()) { nav.hidden = true; render(app, onboarding()); return; }
  nav.hidden = false;
  const [r, sub] = route();
  render(app, page(r, sub));
  wireFields(app);
  const current = ['home', 'tx', 'due'].includes(r) ? r : 'more';
  nav.querySelectorAll('a').forEach(a => a.classList.toggle('on', a.dataset.r === current));
}

/* ---------- فایل‌ها ---------- */
const stamp = () => { const j = toJ(state.today); return `${j.jy}-${String(j.jm).padStart(2, '0')}-${String(j.jd).padStart(2, '0')}`; };
async function saveFile(name, content, type) {
  const file = new File([content], name, { type });
  if (isIOS() && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true; }
    catch (e) { if (e.name === 'AbortError') return false; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file); a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  return true;
}

/* ---------- ورود پشتیبان ---------- */
const askPassword = () => new Promise(resolve => {
  openSheet({
    title: 'فایل رمزدار است', submit: 'باز کردن',
    body: html`<div class="field"><label for="f-p">رمز</label><input id="f-p" name="p" type="password"></div>`,
    onSubmit: form => { resolve(form.elements.p.value); },
    actions: [{ label: 'انصراف', run: () => resolve(null) }],
  });
});

async function importFile(file) {
  try {
    if (file.size > 20e6) throw new Error('فایل بیش از حد بزرگ است');
    let obj = B.parseFile(await file.text());
    if (obj.encrypted) {
      const pw = await askPassword();
      if (pw == null) return;
      obj = await B.decryptBackup(obj, pw);
    }
    const { data: incoming, dropped } = B.sanitize(obj.data);
    const note = dropped ? ` (${fa(dropped)} رکورد نامعتبر نادیده گرفته شد)` : '';
    if (isFresh()) {
      await replaceData(incoming);
      location.hash = '#/home';
      toast(`اطلاعات وارد شد${note}`);
      return;
    }
    openSheet({
      title: 'بازیابی اطلاعات',
      body: html`<p>تاریخ فایل: ${jshort(String(obj.exportedAt || '').slice(0, 10) || state.today)}</p>
        <p><b>ادغام:</b> فقط موارد تازه اضافه و موارد جدیدتر به‌روز می‌شوند؛ تکراری ساخته نمی‌شود (ممکن است موارد حذف‌شده برگردند).</p>
        <p><b>جایگزینی:</b> همه اطلاعات فعلی پاک و محتوای فایل جای آن می‌نشیند.</p>`,
      actions: [
        { label: 'ادغام بدون تکرار', run: async () => {
          const r = B.mergeData(data(), incoming);
          await commit(r.ops);
          toast(`${fa(r.added)} مورد اضافه، ${fa(r.updated)} به‌روز، ${fa(r.skipped)} بدون تغییر${note}`);
        } },
        { label: 'جایگزینی کامل', danger: true, run: async () => {
          if (!(await confirmBox('همه اطلاعات فعلی پاک شود و فایل جایگزین شود؟', { ok: 'جایگزین کن', danger: true }))) return false;
          await replaceData(incoming);
          toast(`بازیابی شد${note}`);
        } },
      ],
    });
  } catch (e) { toast(e.message || 'خطا در خواندن فایل'); }
}

/* ---------- عملیات دکمه‌ها ---------- */
const find = (store, id) => data()[store].find(x => x.id === id);
const actions = {
  'quick': () => openSheet({ title: 'ثبت سریع', body: html``, actions: [{ label: '− هزینه', run: () => { setTimeout(() => forms.expenseForm()); } }, { label: '+ درآمد', run: () => { setTimeout(() => forms.incomeForm()); } }] }),
  'add-expense': () => forms.expenseForm(),
  'edit-expense': el => forms.expenseForm(find('expenses', el.dataset.id)),
  'add-income': () => forms.incomeForm(),
  'edit-income': el => forms.incomeForm(find('incomes', el.dataset.id)),
  'receive': el => forms.receiveForm({ income: find('incomes', el.dataset.id) }),
  'receive-fixed': el => {
    const pending = F.recurringPending(data(), el.dataset.month).find(p => p.r.id === el.dataset.id);
    if (pending) forms.receiveForm({ pending });
  },
  'add-recurring': () => forms.recurringForm(),
  'edit-recurring': el => forms.recurringForm(find('recurring', el.dataset.id)),
  'add-ob': () => forms.obligationForm(),
  'edit-ob': el => forms.obligationForm(find('obligations', el.dataset.id)),
  'pay-ob': el => forms.payObligationForm(el.dataset.id, el.dataset.month),
  'add-debt': () => forms.debtForm(),
  'pay-debt': el => forms.payDebtForm(el.dataset.id),
  'add-asset': () => forms.assetForm(),
  'edit-asset': el => forms.assetForm(find('assets', el.dataset.id)),
  'add-goal': () => forms.goalForm(),
  'edit-goal': el => forms.goalForm(find('goals', el.dataset.id)),
  'add-furnish': () => forms.furnishForm(),
  'pay-furnish': el => forms.payFurnishForm(el.dataset.id),
  'balance': () => forms.balanceForm(),
  'edit-budgets': () => forms.budgetsForm(),
  'plan-settings': () => forms.planSettingsForm(),
  'go': el => { location.hash = `#/${el.dataset.route}`; },
  'month': el => { view.month = addMonths(view.month || monthKey(state.today), Number(el.dataset.step)); view.day = null; draw(); },
  'day': el => { view.day = view.day === el.dataset.date ? null : el.dataset.date; draw(); },
  'no-spend': async () => {
    if (data().checkins.some(c => c.id === state.today)) return toast('امروز قبلاً ثبت شده است');
    await commit([put('checkins', { id: state.today })]);
    toast('ثبت شد: امروز بدون خرج');
  },
  'goal-move': async el => {
    const list = [...data().goals].sort((a, b) => a.order - b.order);
    const i = list.findIndex(g => g.id === el.dataset.id), j = i + Number(el.dataset.step);
    if (i < 0 || j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    await commit(list.map((g, k) => put('goals', { ...g, order: k + 1 })));
  },
  'setup-done': async () => commit([settingsOp({ setupDone: true })]),
  'goals-reviewed': async () => { await commit([settingsOp({ goalsReviewedAt: state.today })]); toast('ثبت شد'); },
  'start-empty': async () => { await commit([settingsOp({ started: true })]); location.hash = '#/home'; },
  'theme': async el => commit([settingsOp({ theme: el.dataset.v })]),
  'wipe': async () => {
    if (!(await confirmBox('همه اطلاعات مالی از این گوشی پاک می‌شود. پشتیبان گرفته‌اید؟', { ok: 'ادامه', danger: true }))) return;
    if (!(await confirmBox('این کار برگشت‌پذیر نیست. مطمئنید؟', { ok: 'پاک کن', danger: true }))) return;
    await db.wipe();
    await load();
    try { localStorage.removeItem('missed'); } catch { /* نادیده */ }
    view.simIncome = view.simLiving = undefined;
    location.hash = '#/home';
    draw();
  },
  'ics': async () => {
    const f = document.getElementById('ics').elements;
    const r = buildICS(data(), state.today, { amounts: f.amounts.checked, budget: f.budget.checked, weekly: f.weekly.checked, daily: f.daily.checked });
    if (await saveFile('mali-reminders.ics', r.text, 'text/calendar')) toast(`${fa(r.count)} رویداد در فایل قرار گرفت`);
  },
  'backup': async el => {
    const f = document.getElementById('bk').elements, pw = f.pw.value;
    if (pw !== f.pw2.value) return toast('تکرار رمز یکی نیست');
    if (pw && pw.length < 6) return toast('رمز حداقل ۶ نویسه باشد');
    el.disabled = true; el.textContent = 'در حال آماده‌سازی…';
    let obj = B.makeBackup(data());
    if (pw) obj = await B.encryptBackup(obj, pw);
    el.disabled = false; el.textContent = 'ساخت پشتیبان';
    // دکمه جدا: اشتراک‌گذاری در iOS باید مستقیماً با لمس کاربر شروع شود
    const box = document.getElementById('bk-ready');
    render(box, html`<button class="btn primary wide">ذخیره / ارسال فایل${pw ? ' (رمزدار)' : ''}</button>`);
    box.firstElementChild.onclick = async () => {
      if (await saveFile(`mali-backup-${stamp()}.json`, JSON.stringify(obj), 'application/json')) {
        await commit([settingsOp({ lastBackupAt: state.today })]);
        toast('فایل پشتیبان آماده شد؛ مطمئن شوید در Files ذخیره شده است');
      }
    };
  },
  'csv-tx': () => saveFile(`mali-transactions-${stamp()}.csv`, B.transactionsCSV(data()), 'text/csv'),
  'csv-bal': () => saveFile(`mali-balances-${stamp()}.csv`, B.balancesCSV(data()), 'text/csv'),
};

document.addEventListener('click', async e => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  e.preventDefault();
  try { await actions[el.dataset.action]?.(el); } catch (err) { console.error(err); toast(`خطا: ${err.message}`); }
});
document.addEventListener('change', async e => {
  if (e.target.matches('input[data-import]')) {
    const file = e.target.files[0];
    e.target.value = '';
    if (file) await importFile(file);
  }
  if (e.target.closest('#rem')) {
    const f = document.getElementById('rem').elements;
    await commit([settingsOp({ reminders: { expense: f.expense.checked, goals: f.goals.checked, debts: f.debts.checked, budget: f.budget.checked } })]);
  }
});
// فرم‌های داخل صفحه هیچ‌وقت ارسال نمی‌شوند
document.addEventListener('submit', e => { if (e.target.closest('#app')) e.preventDefault(); });
document.addEventListener('input', e => {
  if (!e.target.closest('#sim')) return;
  const f = document.getElementById('sim').elements;
  view.simIncome = parseNum(f.income.value) || 0;
  view.simLiving = parseNum(f.living.value) || 0;
  render(document.getElementById('sim-out'), simResults(view.simIncome, view.simLiving));
});

function showMissed() {
  if (isFresh()) return;
  const od = F.overdueItems(data(), state.today);
  if (!od.length) return;
  try { if (localStorage.getItem('missed') === state.today) return; localStorage.setItem('missed', state.today); } catch { /* نادیده */ }
  openSheet({
    title: 'سررسیدهای ازدست‌رفته',
    body: html`<p>${fa(od.length)} سررسید گذشته و پرداختشان ثبت نشده است (جمع ${money(F.sum(od, i => i.remaining))}). اگر پرداخت کرده‌اید، در سررسیدها ثبت کنید.</p>
      <ul class="history">${od.slice(0, 8).map(i => html`<li><span>${i.title} — ${jshort(i.date)}</span><b>${short(i.remaining)}</b></li>`)}</ul>`,
    actions: [{ label: 'رفتن به سررسیدها', run: () => { location.hash = '#/due/month'; } }, { label: 'بعداً', run: () => {} }],
  });
}

/* ---------- سرویس ورکر ---------- */
async function setupSW() {
  if (!('serviceWorker' in navigator)) return;
  const hadController = !!navigator.serviceWorker.controller;
  const reg = await navigator.serviceWorker.register('./sw.js');
  const offer = worker => toast('نسخه تازه برنامه آماده است', { label: 'به‌روزرسانی', run: () => worker.postMessage('skipWaiting') }, 0);
  if (reg.waiting && hadController) offer(reg.waiting);
  reg.addEventListener('updatefound', () => {
    const w = reg.installing;
    w?.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w); });
  });
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !reloading) { reloading = true; location.reload(); } });
  await navigator.serviceWorker.ready;
  state.offlineReady = true;
  const el = document.getElementById('offline-state');
  if (el) el.textContent = 'بله ✓';
}

async function start() {
  try {
    await load();
    await askPersist();
  } catch (e) {
    render(app, html`<div class="welcome"><h1>ذخیره‌سازی در دسترس نیست</h1><p>مرورگر اجازه استفاده از IndexedDB نمی‌دهد. حالت Private را خاموش کنید و دوباره باز کنید.</p><p class="muted">${e.message}</p></div>`);
    return;
  }
  trackViewport();
  onChange(draw);
  addEventListener('hashchange', () => { closeAllSheets(); view.month = null; view.day = null; draw(); scrollTo(0, 0); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || state.today === todayISO()) return;
    state.today = todayISO(); draw(); showMissed();
  });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
  draw();
  showMissed();
  setupSW().catch(e => console.warn('SW', e));
}
start();
