import { categorize, normalizeMerchant, allCategories } from './categories.js';
import { isThisMonth } from './format.js';
export const STORAGE_KEY = 'saku-harian-v1';
export const uid = () => globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
export function emptyState() { return { version: 1, demo: false, accounts: [], transactions: [], budgets: {}, generalBudgets:{month:{},year:{}}, customCategories:[], rules: [], goals: [], bills: [] }; }
function demoDate(offset, hour = 12) { const d = new Date(); d.setDate(Math.max(1, d.getDate() - offset)); d.setHours(hour, 15, 0, 0); return d.toISOString(); }
export function demoState() {
  const state = emptyState(); state.demo = true;
  // The sample is a manual ledger: no bank, wallet, or cash account required.
  const rows = [
    [0, 11, 'expense', 48000, 'Kopi Tuku', 'food'],
    [1, 17, 'expense', 236500, 'Super Indo', 'shopping'],
    [2, 9, 'expense', 35000, 'GrabCar', 'transport'],
    [3, 19, 'expense', 299000, 'Internet rumah', 'bills'],
    [4, 14, 'expense', 125000, 'Tokopedia', 'shopping'],
    [6, 10, 'expense', 69000, 'Netflix', 'fun'],
    [8, 8, 'income', 7500000, 'Gaji bulanan', 'income']
  ];
  state.transactions = rows.map(([day, hour, type, amount, merchant, categoryId], i) => ({ id: `demo-tx-${i}`, accountId:'', destinationAccountId:'', date:demoDate(day,hour), type, amount, merchant, categoryId, confidence:1, source:'manual', sources:['manual'], status:'confirmed', note:'', externalRef:'', createdAt:demoDate(day,hour), updatedAt:demoDate(day,hour) }));
  state.budgets = { food: 1_000_000, transport: 600_000, shopping: 1_200_000 };
  state.goals = [{ id: 'demo-goal', name: 'Liburan akhir tahun', target: 5_000_000, saved: 2_250_000 }];
  return state;
}
export function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY); if (!raw) return demoState();
    const data = JSON.parse(raw);
    if (data?.version !== 1 || !Array.isArray(data.accounts) || !Array.isArray(data.transactions) || !Array.isArray(data.rules) || !Array.isArray(data.goals) || !data.budgets || typeof data.budgets !== 'object') throw new Error('Data tersimpan tidak valid');
    return data;
  } catch (error) { console.warn('Penyimpanan tidak dapat dibaca:', error.message); const state = emptyState(); state.storageError = true; return state; }
}
export function persist(state) {
  const copy = { ...state }; delete copy.storageError;
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(copy)); return true; } catch { return false; }
}
export function accountBalance(state, accountId) {
  const account = state.accounts.find(a => a.id === accountId); if (!account) return 0;
  let total = Number(account.openingBalance) || 0;
  for (const t of state.transactions) {
    if (t.status !== 'confirmed' || !Number.isSafeInteger(t.amount)) continue;
    if (t.type === 'transfer') { if (t.accountId === accountId) total -= t.amount; if (t.destinationAccountId === accountId) total += t.amount; }
    else if (t.accountId === accountId) {
      if (t.type === 'income') total += t.amount;
      if (t.type === 'expense') total -= t.amount;
      if (t.type === 'adjustment') total += t.direction === 'in' ? t.amount : -t.amount;
    }
  }
  return total;
}
export function totals(state, now = new Date()) {
  const monthly = state.transactions.filter(t => t.status === 'confirmed' && isThisMonth(t.date, now));
  return {
    // Keep historical opening balances and account-linked records intact, and
    // add new accountless confirmed records exactly once. Transfers remain net zero.
    balance: state.accounts.reduce((n, a) => n + accountBalance(state, a.id), 0) + state.transactions.reduce((n,t) => {
      if (t.accountId || t.status !== 'confirmed' || !Number.isSafeInteger(t.amount)) return n;
      if (t.type === 'income') return n + t.amount;
      if (t.type === 'expense') return n - t.amount;
      if (t.type === 'adjustment') return n + (t.direction === 'in' ? t.amount : -t.amount);
      return n;
    },0),
    income: monthly.filter(t => t.type === 'income').reduce((n, t) => n + t.amount, 0),
    expense: monthly.filter(t => t.type === 'expense').reduce((n, t) => n + t.amount, 0),
    monthly
  };
}
export function categorySpend(state, id, now = new Date()) { return totals(state, now).monthly.filter(t => t.type === 'expense' && t.categoryId === id).reduce((n,t) => n + t.amount, 0); }
export function learnCategory(state, merchant, categoryId) {
  const pattern = normalizeMerchant(merchant); if (!pattern) return;
  const current = state.rules.find(r => r.pattern === pattern);
  if (current) { current.categoryId = categoryId; current.corrections = (current.corrections || 0) + 1; current.permanent = current.corrections >= 2; }
  else state.rules.push({ id: uid(), pattern, categoryId, corrections: 1, permanent: false, fromCorrection: true });
}

/** Revisit only confirmed expenses previously left unknown by automatic rules.
 * Never alter an explicit choice, an amount, a pending item, or another review reason. */
export function reclassifyUncategorized(state) {
  let changed = 0;
  for (const t of state.transactions) {
    if (!t || t.type !== 'expense' || t.status !== 'confirmed' || t.categoryId !== 'uncategorized' ||
        t.categoryVia !== 'perlu ditinjau' || typeof t.confidence !== 'number' ||
        t.confidence < 0 || t.confidence >= 0.6) continue;
    const result = categorize({ merchant: t.merchant, mcc: t.qrisMcc, type: t.type }, state.rules, state);
    if (['uncategorized', 'income'].includes(result.categoryId) || result.confidence < 0.6) continue;
    t.categoryId = result.categoryId;
    t.confidence = result.confidence;
    t.categoryVia = result.via;
    if (t.reviewReason === 'category') t.reviewReason = '';
    t.updatedAt = new Date().toISOString();
    changed++;
  }
  return changed;
}

export function merchantSimilarity(a, b) {
  a = normalizeMerchant(a); b = normalizeMerchant(b); if (!a || !b) return 0; if (a === b) return 1;
  const grams = s => { s = ` ${s} `; const arr = []; for (let i = 0; i < s.length - 1; i++) arr.push(s.slice(i, i + 2)); return arr; };
  const ga = grams(a), gb = grams(b), bag = [...gb]; let matches = 0;
  for (const gram of ga) { const i = bag.indexOf(gram); if (i >= 0) { matches++; bag.splice(i, 1); } }
  return 2 * matches / (ga.length + gb.length);
}
const minutesApart = (a, b) => Math.abs(new Date(a).valueOf() - new Date(b).valueOf()) / 60000;
const sourcePriority = { agregator: 6, notifikasi: 5, email: 4, import: 3, qris_scan: 2, manual: 1 };
export const isNotification = t => t?.source === 'notifikasi' || (Array.isArray(t?.sources) && t.sources.includes('notifikasi'));
export function fallbackReviewReason(t) {
  if (t.status !== 'confirmed') return isNotification(t) ? 'notification' : 'unmatched';
  return t.categoryId === 'uncategorized' ? 'category' : '';
}
function merge(existing, incoming) {
  const sources = new Set([...(existing.sources || [existing.source]), ...(incoming.sources || [incoming.source])]);
  // A pending notification must never silently overwrite a confirmed record.
  const protectConfirmed = existing.status === 'confirmed' && incoming.status !== 'confirmed' && isNotification(incoming);
  if (!protectConfirmed && (sourcePriority[incoming.source] || 0) > (sourcePriority[existing.source] || 0)) {
    existing.merchant = incoming.merchant || existing.merchant;
    if (incoming.amount !== null && incoming.amount !== undefined) existing.amount = incoming.amount;
    existing.date = incoming.date || existing.date;
    existing.externalRef = incoming.externalRef || existing.externalRef;
    existing.source = incoming.source;
  }
  if (incoming.status === 'confirmed' && existing.status !== 'confirmed') { existing.status = 'confirmed'; existing.amount = incoming.amount; existing.reviewReason = ''; }
  existing.sources = [...sources];
  const captureIds = [...new Set([...(existing.nativeCaptureIds || []), ...(incoming.nativeCaptureIds || [])])];
  if (captureIds.length) existing.nativeCaptureIds = captureIds;
  existing.qrisMcc ||= incoming.qrisMcc || ''; existing.qrisNmid ||= incoming.qrisNmid || ''; existing.updatedAt = new Date().toISOString();
}
export function addTransaction(state, input) {
  const now = new Date().toISOString();
  const t = { ...input, id: input.id || uid(), accountId: input.accountId == null ? '' : input.accountId, createdAt: input.createdAt || now, updatedAt: now, sources: input.sources || [input.source || 'manual'], source: input.source || 'manual', status: input.status || 'confirmed', note: input.note || '', externalRef: input.externalRef || '', destinationAccountId: input.destinationAccountId || '' };
  if (typeof t.accountId !== 'string' || (t.accountId && !state.accounts.some(a => a.id === t.accountId))) throw new Error('Referensi catatan lama tidak ditemukan.');
  if (!['income','expense','transfer','adjustment'].includes(t.type)) throw new Error('Jenis transaksi tidak valid.');
  // Transfer/adjustment entries only exist for previously linked accounts.
  if (['transfer','adjustment'].includes(t.type) && !t.accountId) throw new Error('Catatan lama tidak lengkap.');
  if (isNotification(t) && t.status !== 'pending') throw new Error('Notifikasi harus ditinjau sebelum dikonfirmasi.');
  if (t.amount === null && !(t.status === 'pending' && t.source === 'qris_scan')) throw new Error('Nominal wajib diisi.');
  if (t.amount !== null && (!Number.isSafeInteger(t.amount) || t.amount <= 0 || t.amount > 9_000_000_000_000)) throw new Error('Nominal harus berupa rupiah bulat lebih dari nol.');
  if (Number.isNaN(new Date(t.date).valueOf()) || !String(t.merchant || '').trim()) throw new Error('Tanggal dan keterangan wajib diisi.');
  if (t.type === 'transfer' && (!state.accounts.some(a => a.id === t.destinationAccountId) || t.destinationAccountId === t.accountId)) throw new Error('Akun tujuan transfer tidak valid.');
  if (!t.categoryId || t.categoryId === 'auto') {
    const result = categorize({ merchant: t.merchant, mcc: t.qrisMcc, type: t.type }, state.rules, state);
    t.categoryId = result.categoryId; t.confidence = result.confidence; t.categoryVia = result.via;
  } else { if (!allCategories(state).some(c=>c.id===t.categoryId)) throw new Error('Kategori tidak ditemukan.'); t.confidence = t.confidence ?? 1; t.categoryVia = t.categoryVia || 'kategori terpilih'; }
  if (t.type === 'transfer' || t.type === 'adjustment') { t.categoryId = 'other'; t.confidence = 1; t.categoryVia = 'jenis'; }
  let possible = null;
  if (t.type !== 'transfer' && t.type !== 'adjustment') {
    for (const old of state.transactions) {
      const oldAccount = old.accountId || '';
      const sameAccount = oldAccount === t.accountId;
      const mayBeSame = sameAccount || !oldAccount || !t.accountId;
      if (old.type !== t.type || !mayBeSame || old.status === 'disputed') continue;
      const exactRef = !!(t.externalRef && old.externalRef && t.externalRef === old.externalRef && (old.amount === t.amount || old.amount === null));
      const amountMatches = old.amount === t.amount || (old.status === 'pending' && old.amount === null);
      const sameWindow = minutesApart(old.date, t.date) <= 10;
      const sim = merchantSimilarity(old.merchant, t.merchant);
      const distinctSource = old.source !== t.source || old.status === 'pending';
      const sameImportRow = t.source === 'import' && old.source === 'import' && new Date(old.date).valueOf() === new Date(t.date).valueOf();
      const strongMatch = exactRef || (amountMatches && sameWindow && sim >= 0.90 && (distinctSource || sameImportRow));
      if (strongMatch) {
        // Matching a notification is advisory only, even when the text is identical.
        // User action in the review queue is required before any merge.
        // Across a legacy linked account and a new unassigned record, ask the
        // user rather than silently merging records that may be unrelated.
        if (!sameAccount || isNotification(t) || isNotification(old)) { possible ||= old; continue; }
        merge(old, t); return { kind: 'merged', transaction: old };
      }
      if (amountMatches && sameWindow && sim >= 0.5 && sim < 0.90 && distinctSource) possible ||= old;
    }
  }
  if (possible) { t.reviewReason = 'duplicate'; t.relatedId = possible.id; }
  else if (t.categoryId === 'uncategorized' && t.type !== 'transfer' && t.status === 'confirmed') t.reviewReason = 'category';
  if (!t.reviewReason && t.type === 'expense' && t.status === 'confirmed') {
    const prior = state.transactions.filter(x => x.status === 'confirmed' && x.type === 'expense' && x.categoryId === t.categoryId && x.amount > 0);
    if (prior.length >= 3 && t.amount > 5 * (prior.reduce((n,x) => n + x.amount, 0) / prior.length)) t.reviewReason = 'unusual';
  }
  state.transactions.push(t);
  if (t.status === 'confirmed' && ['income','expense'].includes(t.type) && !['duplicate', 'unusual'].includes(t.reviewReason)) {
    const other = t.accountId && state.transactions.find(x => x.id !== t.id && x.accountId && x.status === 'confirmed' && x.type !== t.type && ['income','expense'].includes(x.type) && x.amount === t.amount && x.accountId !== t.accountId && minutesApart(x.date, t.date) <= 10 && !x.relatedId);
    if (other) { t.reviewReason = 'transfer'; t.relatedId = other.id; }
  }
  return { kind: 'added', transaction: t };
}
export function confirmTransfer(state, transactionId) {
  const t = state.transactions.find(x => x.id === transactionId); const other = state.transactions.find(x => x.id === t?.relatedId);
  if (!t || !other || !t.accountId || !other.accountId || t.status !== 'confirmed' || other.status !== 'confirmed' || t.amount !== other.amount || t.accountId === other.accountId || t.type === other.type || !['income','expense'].includes(t.type) || !['income','expense'].includes(other.type)) throw new Error('Pasangan transfer tidak lagi valid.');
  const out = t.type === 'expense' ? t : other; const incoming = t.type === 'income' ? t : other;
  out.type = 'transfer'; out.destinationAccountId = incoming.accountId; out.categoryId = 'other'; out.reviewReason = ''; out.relatedId = ''; out.sources = [...new Set([...(out.sources || []), ...(incoming.sources || [])])]; out.updatedAt = new Date().toISOString();
  state.transactions = state.transactions.filter(x => x.id !== incoming.id); return out;
}
export function mergeDuplicate(state, transactionId) {
  const t = state.transactions.find(x => x.id === transactionId); const other = state.transactions.find(x => x.id === t?.relatedId);
  if (!t || !other || (t.accountId && other.accountId && t.accountId !== other.accountId) || t.type !== other.type || (other.amount !== t.amount && other.amount !== null && t.amount !== null)) throw new Error('Pasangan duplikat tidak lagi valid.');
  if (!other.accountId && t.accountId) other.accountId = t.accountId;
  merge(other, t); other.reviewReason = fallbackReviewReason(other); state.transactions = state.transactions.filter(x => x.id !== t.id); return other;
}
export function refreshPending(state, now = Date.now()) {
  for (const t of state.transactions) if (t.source === 'qris_scan' && t.status === 'pending' && !isNotification(t)) {
    const hours = (now - new Date(t.createdAt).valueOf()) / 3_600_000;
    if (hours >= 48) { t.status = 'unmatched'; if (t.reviewReason !== 'duplicate') t.reviewReason = 'unmatched'; }
    else if (hours >= 24 && t.amount === null && t.reviewReason !== 'duplicate') t.reviewReason = 'static';
  }
}
export const reviewItems = state => state.transactions.filter(t => t.reviewReason || t.status === 'unmatched');
