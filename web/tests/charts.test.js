import test from 'node:test';
import assert from 'node:assert/strict';
import { chartBreakdown, monthKey, parseMonth, shiftMonth, monthText, percentText } from '../src/lib/charts.js';

const item=(type,amount,categoryId,status='confirmed',date='2026-04-12T12:00:00')=>({type,amount,categoryId,status,date});
test('bulan berpindah melewati tahun, dan nilai tidak valid ditolak',()=>{
  assert.equal(monthKey(new Date(2026,0,15)),'2026-01');
  assert.equal(shiftMonth('2026-01',-1),'2025-12');assert.equal(shiftMonth('2026-12',1),'2027-01');
  assert.equal(shiftMonth('1900-01',-1),'1900-01');
  assert.equal(parseMonth('2026-13'),null);assert.equal(parseMonth('not-a-month'),null);assert.equal(parseMonth('1899-12'),null);
  assert.match(monthText('2026-04'),/April 2026/i);
});
test('grafik hanya menjumlahkan tipe, bulan lokal, dan status terkonfirmasi yang dipilih',()=>{
  const tx=[item('expense',267500,'shopping'),item('expense',216000,'food'),item('expense',12000,'food'),item('income',1000000,'income'),item('expense',90000,'bills','pending'),item('expense',30000,'food','unmatched'),item('transfer',45000,'other'),item('adjustment',12000,'other'),item('expense',8000,'shopping','confirmed','2026-03-15T12:00:00'),item('expense',null,'other','confirmed'),item('expense',20000,'other','confirmed','bad-date')];
  const out=chartBreakdown(tx,'2026-04','expense');assert.equal(out.total,495500);assert.deepEqual(out.items.map(x=>[x.id,x.amount,x.count]),[['shopping',267500,1],['food',228000,2]]);
  assert.equal(percentText(out.items[0].percent),'53,99%');assert.ok(Math.abs(out.items.reduce((n,x)=>n+x.percent,0)-100)<0.0001);
  const income=chartBreakdown(tx,'2026-04','income');assert.equal(income.total,1000000);assert.equal(income.items[0].id,'income');assert.equal(income.items[0].percent,100);
  assert.deepEqual(chartBreakdown(tx,'2026-05','expense'),{total:0,items:[]});
  assert.deepEqual(chartBreakdown(tx,'2026-04','transfer'),{total:0,items:[]});
});
test('kategori tidak dikenal digabung secara aman dan disusun menurut nominal',()=>{
  const out=chartBreakdown([item('expense',100,'missing'),item('expense',300,'other'),item('expense',200,'missing')],'2026-04','expense');
  assert.equal(out.total,600);assert.equal(out.items.find(x=>x.id==='uncategorized').amount,300);assert.equal(out.items.find(x=>x.id==='other').amount,300);
  assert.equal(percentText(0),'0,00%');
});
