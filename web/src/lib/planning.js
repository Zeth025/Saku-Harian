import { budgetSummary, periodKey } from './budgets.js';

export function dailyAllowance(state, now = new Date()) {
  const summary = budgetSummary(state, 'month', now);
  if (!summary.limit) return null;
  const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const dailyLimit = Math.floor(summary.limit / days);
  const spentToday = (state.transactions || []).reduce((sum,t) => {
    if(t?.status!=='confirmed'||t.type!=='expense'||!Number.isSafeInteger(t.amount)||t.amount<=0)return sum;
    const date=new Date(t.date);
    return date.getFullYear()===now.getFullYear() && date.getMonth()===now.getMonth() && date.getDate()===now.getDate() ? sum+t.amount : sum;
  },0);
  const dailyRemaining=Math.max(0,dailyLimit-spentToday);
  return {...summary, days, dailyLimit, spentToday, overToday:Math.max(0,spentToday-dailyLimit),
    daily:Math.min(dailyRemaining,Math.max(0,summary.remaining)), monthlyCapped:summary.remaining<dailyRemaining};
}
export const billReference = (bill, now) => `saku-bill:${bill.id}:${periodKey('month', now)}`;
export function monthlyBills(state, now = new Date()) {
  const last = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const paid = new Set(state.transactions.filter(t => t.type === 'expense' && t.status === 'confirmed').map(t => t.externalRef));
  return (state.bills || []).map(bill => {
    const day = Math.min(bill.day, last);
    return {...bill, due: new Date(now.getFullYear(), now.getMonth(), day), days: day - now.getDate(), paid: paid.has(billReference(bill, now))};
  }).sort((a,b) => Number(a.paid)-Number(b.paid) || a.days-b.days);
}
