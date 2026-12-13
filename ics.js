// ساخت فایل تقویم (ICS) برای استفاده از اعلان‌های تقویم آیفون.
import { monthKey, addMonths, addDays, dateInMonth, weekday, toJ } from './jalali.js';
import { short, jmonth } from './format.js';
import * as F from './finance.js';

const d8 = iso => iso.replace(/-/g, '');
const text = v => String(v).replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
function fold(line) {
  const enc = new TextEncoder();
  let out = '', len = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (len + n > 74) { out += '\r\n '; len = 1; }
    out += ch; len += n;
  }
  return out;
}

export function buildICS(data, today, opts = {}) {
  const { months = 12, amounts = true, budget = true, weekly = true, daily = false, now = new Date() } = opts;
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//mali-man//pwa//FA', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
  let count = 0;
  const alarm = (trigger, desc) => ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${text(desc)}`, `TRIGGER:${trigger}`, 'END:VALARM'];
  const event = (uid, date, summary, { rrule, alarms = ['-PT15H', 'PT9H'] } = {}) => {
    lines.push('BEGIN:VEVENT', `UID:${uid}@mali-man`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${d8(date)}`, `DTEND;VALUE=DATE:${d8(addDays(date, 1))}`, `SUMMARY:${text(summary)}`, 'TRANSP:TRANSPARENT');
    if (rrule) lines.push(`RRULE:${rrule}`);
    for (const a of alarms) lines.push(...alarm(a, summary));
    lines.push('END:VEVENT');
    count++;
  };
  const cur = monthKey(today);
  for (let i = 0; i < months; i++) {
    const m = addMonths(cur, i);
    for (const it of F.obligationsForMonth(data, m, today)) {
      if (it.status === 'paid' || it.date < today) continue;
      event(`ob-${it.id}-${m}`, it.date, `سررسید: ${it.title}${amounts ? ` — ${short(it.remaining)}` : ''}${it.exactDay ? '' : ' (تا پایان ماه)'}`);
    }
    const day25 = dateInMonth(m, 25);
    if (budget && day25 >= today) event(`budget-${m}`, day25, `بررسی بودجه ${jmonth(m)}`, { alarms: ['PT9H'] });
  }
  for (const d of data.debts) {
    const rest = F.debtRemaining(data, d);
    if (rest > 0 && d.expectedDate && d.expectedDate >= today) event(`debt-${d.id}`, d.expectedDate, `موعد بدهی: ${d.creditor}${amounts ? ` — ${short(rest)}` : ''}`);
  }
  if (weekly) {
    const friday = addDays(today, (6 - weekday(today) + 7) % 7);
    event('weekly-goals', friday, 'مرور هفتگی هدف‌های مالی', { rrule: 'FREQ=WEEKLY;BYDAY=FR', alarms: ['PT10H'] });
  }
  if (daily) {
    lines.push('BEGIN:VEVENT', 'UID:daily-expense@mali-man', `DTSTAMP:${stamp}`, `DTSTART:${d8(today)}T210000`, 'DURATION:PT10M', 'RRULE:FREQ=DAILY;COUNT=365', `SUMMARY:${text('ثبت هزینه‌های امروز')}`, ...alarm('PT0S', 'ثبت هزینه‌های امروز'), 'END:VEVENT');
    count++;
  }
  lines.push('END:VCALENDAR');
  return { text: lines.map(fold).join('\r\n') + '\r\n', count };
}
