const pad = n => String(n).padStart(2,'0');

/** A general limit belongs to one calendar period, not every future period. */
export function periodKey(period, now = new Date()) {
  if (!(now instanceof Date) || Number.isNaN(now.valueOf())) return '';
  const year=now.getFullYear();
  if (year<1900 || year>9999) return '';
  if (period==='month') return `${year}-${pad(now.getMonth()+1)}`;
  if (period==='year') return String(year);
  return '';
}
export function periodLabel(period, now = new Date()) {
  if (!periodKey(period,now)) return '';
  return period==='month' ? new Intl.DateTimeFormat('id-ID',{month:'long',year:'numeric'}).format(now) : `Tahun ${now.getFullYear()}`;
}
export function budgetSummary(state, period, now = new Date()) {
  const key=periodKey(period,now);
  if (!key) return {period,key:'',limit:0,spent:0,remaining:0,percent:0};
  const saved=state.generalBudgets?.[period]?.[key];
  const limit=Number.isSafeInteger(saved) && saved>0 && saved<=9_000_000_000_000 ? saved : 0;
  let spent=0;
  for (const t of state.transactions || []) {
    if (t?.status!=='confirmed' || t.type!=='expense' || !Number.isSafeInteger(t.amount) || t.amount<=0) continue;
    const date=new Date(t.date);
    if (Number.isNaN(date.valueOf()) || date.getFullYear()!==now.getFullYear() || (period==='month' && date.getMonth()!==now.getMonth())) continue;
    spent+=t.amount;
  }
  return {period,key,limit,spent,remaining:limit-spent,percent:limit ? spent/limit*100 : 0};
}
/** Zero clears just this period and keeps every other period intact. */
export function setGeneralBudget(state, period, amount, now = new Date()) {
  const key=periodKey(period,now);
  if (!key || !Number.isSafeInteger(amount) || amount<0 || amount>9_000_000_000_000) throw new Error('Batas anggaran tidak valid.');
  const existing=state.generalBudgets && typeof state.generalBudgets==='object' ? state.generalBudgets : {};
  const bucket=existing[period] && typeof existing[period]==='object' ? {...existing[period]} : {};
  if (amount===0) delete bucket[key]; else bucket[key]=amount;
  state.generalBudgets={...existing,[period]:bucket};
  return budgetSummary(state,period,now);
}
