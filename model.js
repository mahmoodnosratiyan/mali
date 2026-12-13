// ساختار داده، دسته‌بندی‌ها و مقادیر پیش‌فرض. هیچ اطلاعات شخصی در این فایل‌ها نیست.
import { COLLECTIONS } from './db.js';
import { monthKey, todayISO } from './jalali.js';

export const CATEGORIES = [
  { id: 'food', title: 'خوراک و خرید', icon: '🛒', living: true },
  { id: 'transport', title: 'حمل‌ونقل و خودرو', icon: '🚗', living: true },
  { id: 'health', title: 'درمان و سلامت', icon: '💊', living: true },
  { id: 'clothes', title: 'پوشاک', icon: '👕', living: true },
  { id: 'phone', title: 'موبایل و اینترنت', icon: '📱', living: true },
  { id: 'fun', title: 'تفریح و رستوران', icon: '☕️', living: true },
  { id: 'family', title: 'خانواده و هدیه', icon: '🎁', living: true },
  { id: 'education', title: 'آموزش', icon: '📚', living: true },
  { id: 'home', title: 'خانه و تعمیرات', icon: '🔧', living: true },
  { id: 'work', title: 'هزینه کاری', icon: '💼', living: false },
  { id: 'misc', title: 'سایر', icon: '•••', living: true },
];
export const category = id => CATEGORIES.find(c => c.id === id) || CATEGORIES[CATEGORIES.length - 1];

export const INCOME_STATUS = { potential: 'احتمالی', confirmed: 'قطعی‌شده', received: 'دریافت‌شده' };
export const OBLIGATION_KINDS = { rent: 'اجاره', installment: 'قسط', bill: 'قبض و شارژ', other: 'سایر تعهدات' };
export const INTERVALS = { 1: 'ماهانه', 2: 'هر دو ماه', 3: 'هر سه ماه', 6: 'هر شش ماه', 12: 'سالانه' };
export const STAGES = { essential: 'ضروری', important: 'مهم', optional: 'غیرضروری' };
export const LIQUIDITY = { liquid: 'نقدشونده', semi: 'فروش زمان‌بر', illiquid: 'غیرنقدشونده' };
export const SALE = { keep: 'برای فروش نیست', forsale: 'در حال فروش', sold: 'فروخته‌شده' };
export const GOAL_TYPES = {
  'income': 'درآمد ماهانه', 'move': 'انتقال خانه', 'house-debt': 'تسویه بدهی خانه', 'furnish': 'تجهیز خانه',
  'personal-debts': 'تسویه بدهی شخصی', 'emergency': 'صندوق اضطراری', 'freedom': 'استقلال مالی', 'custom': 'هدف دلخواه',
};

export const defaultSettings = () => ({
  id: 'settings',
  openingBalance: null, openingDate: null, openingAt: 0,
  trackingStart: monthKey(todayISO()),
  livingCap: 0, livingTarget: 0,
  furnishEstimate: 0, personalDebtBuffer: 0,
  incomeSources: [
    { id: 'salary', title: 'حقوق' }, { id: 'deal', title: 'معاملات' },
    { id: 'commission', title: 'واسطه‌گری' }, { id: 'other', title: 'سایر درآمدها' },
  ],
  theme: 'system',
  reminders: { expense: true, goals: true, debts: true, budget: true },
  goalsReviewedAt: null, lastBackupAt: null, started: false, setupDone: false,
});

export const emptyData = () => ({ ...Object.fromEntries(COLLECTIONS.map(c => [c, []])), settings: defaultSettings() });

export const uid = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID()
  : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);
