import { category, categoryHex } from './categories.js';
export function monthKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}`;
}
export function parseMonth(value) {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(String(value || ''));
  if (!m || Number(m[1]) < 1900) return null;
  return {year:Number(m[1]), month:Number(m[2])};
}
export function shiftMonth(value, offset) {
  const parsed=parseMonth(value);
  if (!parsed || !Number.isInteger(offset) || Math.abs(offset)>1200) return value;
  const date=new Date(parsed.year,parsed.month-1+offset,1);
  const shifted=monthKey(date);
  return parseMonth(shifted) ? shifted : value;
}
export function monthText(value, format = 'long') {
  const parsed=parseMonth(value);
  if (!parsed) return '';
  return new Intl.DateTimeFormat('id-ID',{month:format,year:'numeric'}).format(new Date(parsed.year,parsed.month-1,1));
}
export function chartBreakdown(transactions, selectedMonth, selectedType, stateOrCustom) {
  const target=parseMonth(selectedMonth);
  if (!target || !['expense','income'].includes(selectedType) || !Array.isArray(transactions)) return {total:0,items:[]};
  const groups=new Map();
  for (const t of transactions) {
    if (!t || t.status!=='confirmed' || t.type!==selectedType || !Number.isSafeInteger(t.amount) || t.amount<=0) continue;
    const d=new Date(t.date);
    if (Number.isNaN(d.valueOf()) || d.getFullYear()!==target.year || d.getMonth()+1!==target.month) continue;
    const c=category(t.categoryId,stateOrCustom);
    if (!groups.has(c.id)) groups.set(c.id,{id:c.id,name:c.name,icon:c.icon,color:categoryHex(c),amount:0,count:0});
    const group=groups.get(c.id); group.amount+=t.amount; group.count++;
  }
  const items=[...groups.values()].sort((a,b)=>b.amount-a.amount || a.name.localeCompare(b.name,'id'));
  const total=items.reduce((sum,item)=>sum+item.amount,0);
  return {total,items:items.map(item=>({...item,percent:total ? item.amount/total*100 : 0}))};
}
export function percentText(value) {
  return `${Number(value || 0).toLocaleString('id-ID',{minimumFractionDigits:2,maximumFractionDigits:2})}%`;
}

// Current month compares equal calendar-day windows; past months compare full months.
export function spendingIncrease(state, selectedMonth, now = new Date()) {
  if (!parseMonth(selectedMonth) || selectedMonth>monthKey(now)) return null;
  const previousMonth=shiftMonth(selectedMonth,-1);
  if(previousMonth===selectedMonth)return null;
  const through=selectedMonth===monthKey(now)?now.getDate():null;
  const source=through===null?state.transactions:state.transactions.filter(t=>new Date(t.date).getDate()<=through);
  const current=chartBreakdown(source,selectedMonth,'expense',state);
  const previous=chartBreakdown(source,previousMonth,'expense',state);
  if(!previous.total)return null;
  const before=new Map(previous.items.map(c=>[c.id,c.amount]));
  const gains=current.items.map(c=>({...c,delta:c.amount-(before.get(c.id)||0)})).filter(c=>c.delta>0).sort((a,b)=>b.delta-a.delta);
  return gains.length?{...gains[0],through,selectedMonth,previousMonth}:null;
}
