import { totals } from './ledger.js';

/** Group valid transactions by the device's local calendar day, newest first.
 * Daily spending is delegated to the same confirmed/monthly ledger calculation
 * used throughout the app; every member of a local day is in the same month.
 * The returned arrays are new; the supplied records are never mutated. */
export function groupByLocalDay(transactions) {
  if (!Array.isArray(transactions)) return [];
  const groups = new Map();
  for (const transaction of transactions) {
    if (!transaction || typeof transaction !== 'object') continue;
    const date = new Date(transaction.date);
    if (Number.isNaN(date.valueOf())) continue;
    const pad = value => String(value).padStart(2,'0');
    const key = `${String(date.getFullYear()).padStart(4,'0')}-${pad(date.getMonth()+1)}-${pad(date.getDate())}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(transaction);
  }
  return [...groups].sort(([a],[b]) => b.localeCompare(a)).map(([date, rows]) => {
    rows.sort((a,b) => new Date(b.date).valueOf() - new Date(a.date).valueOf());
    const expense = totals({accounts:[], transactions:rows}, new Date(rows[0].date)).expense;
    return {date, transactions:rows, expense};
  });
}
