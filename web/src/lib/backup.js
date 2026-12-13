import { CATEGORIES, isValidCustomCategory } from './categories.js';

const MAX_AMOUNT = 9_000_000_000_000;
const validId = v => typeof v === 'string' && /^[A-Za-z0-9-]{1,100}$/.test(v);
const validAmount = v => Number.isSafeInteger(v) && v >= 0 && v <= MAX_AMOUNT;
const validSignedAmount = v => Number.isSafeInteger(v) && Math.abs(v) <= MAX_AMOUNT;
const validText = (v, max) => typeof v === 'string' && v.length <= max;
const optionalText = (v, max) => v === undefined || v === null || validText(v, max);
const validDate = v => validText(v, 64) && v.length > 0 && !Number.isNaN(new Date(v).valueOf());
const optionalDate = v => v === undefined || v === null || v === '' || validDate(v);
const bad = detail => { throw new Error(`${detail} dalam cadangan tidak valid.`); };

/** Validate a version-1 Saku Harian backup before replacing any local data. */
export function validateBackup(x) {
  if (!x || typeof x !== 'object' || Array.isArray(x) || x.version !== 1 ||
      !Array.isArray(x.accounts) || x.accounts.length > 100 ||
      !Array.isArray(x.transactions) || x.transactions.length > 10000 ||
      !Array.isArray(x.rules) || x.rules.length > 10000 ||
      !Array.isArray(x.goals) || x.goals.length > 500 ||
      !x.budgets || typeof x.budgets !== 'object' || Array.isArray(x.budgets)) {
    throw new Error('Struktur cadangan tidak didukung.');
  }
  // Optional fields keep version-1 backups from beta01–beta06 valid.
  const categoryIds=new Set(CATEGORIES.map(c=>c.id));
  if (x.customCategories !== undefined) {
    if (!Array.isArray(x.customCategories) || x.customCategories.length>200) bad('Kategori');
    for (const c of x.customCategories) {
      if (!isValidCustomCategory(c) || categoryIds.has(c.id)) bad('Kategori');
      categoryIds.add(c.id);
    }
  }
  const validCategory = id => typeof id==='string' && categoryIds.has(id);
  if (x.generalBudgets !== undefined) {
    if (!x.generalBudgets || typeof x.generalBudgets!=='object' || Array.isArray(x.generalBudgets) || Object.keys(x.generalBudgets).some(k=>!['month','year'].includes(k))) bad('Anggaran umum');
    for (const period of ['month','year']) {
      const bucket=x.generalBudgets[period];
      if (bucket===undefined) continue;
      if (!bucket || typeof bucket!=='object' || Array.isArray(bucket) || Object.keys(bucket).length>1200) bad('Anggaran umum');
      for (const [key,amount] of Object.entries(bucket)) {
        const validKey=period==='month' ? /^(?:19\d{2}|[2-9]\d{3})-(?:0[1-9]|1[0-2])$/.test(key) : /^(?:19\d{2}|[2-9]\d{3})$/.test(key);
        if (!validKey || !validAmount(amount)) bad('Anggaran umum');
      }
    }
  }
  const accounts = new Set();
  for (const a of x.accounts) {
    if (!a || !validId(a.id) || accounts.has(a.id) ||
        !['bank','ewallet','cash','qris_merchant'].includes(a.type) ||
        !validText(a.name,70) || !a.name.trim() || !validText(a.provider,50) || !a.provider.trim() ||
        !validSignedAmount(a.openingBalance) ||
        (a.last4 !== undefined && a.last4 !== null && a.last4 !== '' && (typeof a.last4 !== 'string' || !/^\d{4}$/.test(a.last4))) ||
        (a.reportedBalance !== undefined && a.reportedBalance !== null && !validSignedAmount(a.reportedBalance))) bad('Akun');
    accounts.add(a.id);
  }
  const transactions = new Set();
  for (const t of x.transactions) {
    if (!t || !validId(t.id) || transactions.has(t.id) ||
        !(t.accountId === '' || t.accountId === undefined || t.accountId === null || accounts.has(t.accountId)) ||
        !['income','expense','transfer','adjustment'].includes(t.type) ||
        !['pending','confirmed','unmatched','disputed'].includes(t.status) ||
        !((validAmount(t.amount) && t.amount > 0) || (t.amount === null && ['pending','unmatched'].includes(t.status))) ||
        !validDate(t.date) || !validText(t.merchant,150) || !t.merchant.trim() || !validCategory(t.categoryId) ||
        (t.type === 'transfer' && (!accounts.has(t.accountId) || !accounts.has(t.destinationAccountId) || t.accountId === t.destinationAccountId)) ||
        (t.type === 'adjustment' && (!accounts.has(t.accountId) || !['in','out'].includes(t.direction))) ||
        !optionalText(t.note,500) || !optionalText(t.externalRef,100) || !optionalText(t.source,30) ||
        !optionalText(t.reviewReason,40) || !optionalText(t.categoryVia,60) ||
        !optionalText(t.qrisMcc,10) || !optionalText(t.qrisNmid,100) ||
        (t.relatedId !== undefined && t.relatedId !== null && t.relatedId !== '' && !validId(t.relatedId)) ||
        !optionalDate(t.createdAt) || !optionalDate(t.updatedAt) ||
        (t.sources !== undefined && (!Array.isArray(t.sources) || t.sources.length > 20 || !t.sources.every(v => validText(v,30)))) ||
        (t.nativeCaptureIds !== undefined && (!Array.isArray(t.nativeCaptureIds) || t.nativeCaptureIds.length > 2000 || !t.nativeCaptureIds.every(v => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v))))) bad('Transaksi');
    transactions.add(t.id);
  }
  for (const [id, value] of Object.entries(x.budgets)) if (!validCategory(id) || !validAmount(value)) bad('Anggaran');
  if (x.favorites !== undefined) {
    if (!Array.isArray(x.favorites) || x.favorites.length > 100) bad('Favorit');
    const ids = new Set();
    for (const f of x.favorites) {
      if (!f || !validId(f.id) || ids.has(f.id) || !validText(f.name,80) || !f.name.trim() ||
          !validAmount(f.amount) || !f.amount || !['expense','income'].includes(f.type) || !validCategory(f.categoryId)) bad('Favorit');
      ids.add(f.id);
    }
  }
  if (x.bills !== undefined) {
    if (!Array.isArray(x.bills) || x.bills.length > 200) bad('Tagihan');
    const ids = new Set();
    for (const b of x.bills) {
      if (!b || !validId(b.id) || ids.has(b.id) || !validText(b.name,80) || !b.name.trim() ||
          !validAmount(b.amount) || !b.amount || !Number.isInteger(b.day) || b.day<1 || b.day>31 || !validCategory(b.categoryId)) bad('Tagihan');
      ids.add(b.id);
    }
  }
  const goals = new Set();
  for (const g of x.goals) {
    if (!g || !validId(g.id) || goals.has(g.id) || !validText(g.name,80) || !g.name.trim() ||
        !validAmount(g.target) || g.target === 0 || !validAmount(g.saved)) bad('Target');
    goals.add(g.id);
  }
  for (const r of x.rules) {
    if (!r || !validText(r.pattern,150) || !r.pattern.trim() || !validCategory(r.categoryId) ||
        (r.id !== undefined && !validId(r.id)) ||
        (r.corrections !== undefined && (!Number.isSafeInteger(r.corrections) || r.corrections < 0 || r.corrections > 1000000)) ||
        (r.permanent !== undefined && typeof r.permanent !== 'boolean')) bad('Aturan kategori');
  }
  return x;
}
