import test from 'node:test';
import assert from 'node:assert/strict';
import { periodKey, periodLabel, budgetSummary, setGeneralBudget } from '../src/lib/budgets.js';

const at=(y,m,d,h=12)=>new Date(y,m-1,d,h,0,0).toISOString();
const tx=(type,amount,date,status='confirmed')=>({type,amount,date,status,categoryId:'food'});

test('anggaran umum bulan dan tahun mencakup hanya pengeluaran terkonfirmasi pada periode lokal',()=>{
  const state={budgets:{food:700000},transactions:[
    tx('expense',30000,at(2026,12,1)),
    tx('expense',20000,at(2026,12,31,23)),
    tx('expense',70000,at(2026,1,10)),
    tx('expense',400000,at(2025,12,31,23)),
    tx('expense',90000,at(2026,12,5),'pending'),
    tx('expense',60000,at(2026,12,5),'unmatched'),
    tx('expense',60000,at(2026,12,5),'disputed'),
    tx('income',100000,at(2026,12,5)),
    tx('transfer',80000,at(2026,12,5)),
    tx('adjustment',40000,at(2026,12,5)),
    tx('expense',null,at(2026,12,5)),
    tx('expense',100,'bukan tanggal')
  ]};
  const now=new Date(2026,11,15);
  assert.equal(periodKey('month',now),'2026-12');assert.equal(periodKey('year',now),'2026');
  assert.match(periodLabel('month',now),/Desember 2026/i);
  assert.deepEqual(budgetSummary(state,'month',now),{period:'month',key:'2026-12',limit:0,spent:50000,remaining:-50000,percent:0});
  assert.equal(budgetSummary(state,'year',now).spent,120000);
  setGeneralBudget(state,'month',40000,now);assert.equal(budgetSummary(state,'month',now).remaining,-10000);assert.equal(budgetSummary(state,'month',now).percent,125);
  setGeneralBudget(state,'month',100000,now);setGeneralBudget(state,'year',1000000,now);
  assert.deepEqual(budgetSummary(state,'month',now),{period:'month',key:'2026-12',limit:100000,spent:50000,remaining:50000,percent:50});
  assert.deepEqual(budgetSummary(state,'year',now),{period:'year',key:'2026',limit:1000000,spent:120000,remaining:880000,percent:12});
  assert.deepEqual(state.budgets,{food:700000});
});

test('batas disimpan per periode dan pergantian bulan/tahun tidak menimpa data lama',()=>{
  const state={budgets:{food:500000},transactions:[]};
  const dec=new Date(2026,11,31,23,59),jan=new Date(2027,0,1,0,1);
  setGeneralBudget(state,'month',1000,dec);setGeneralBudget(state,'year',12000,dec);
  assert.equal(budgetSummary(state,'month',jan).limit,0);assert.equal(budgetSummary(state,'year',jan).limit,0);
  setGeneralBudget(state,'month',2000,jan);setGeneralBudget(state,'year',24000,jan);
  assert.equal(state.generalBudgets.month['2026-12'],1000);assert.equal(state.generalBudgets.month['2027-01'],2000);
  assert.equal(state.generalBudgets.year['2026'],12000);assert.equal(state.generalBudgets.year['2027'],24000);
  setGeneralBudget(state,'month',0,jan);
  assert.equal(state.generalBudgets.month['2027-01'],undefined);assert.equal(state.generalBudgets.month['2026-12'],1000);
  assert.deepEqual(state.budgets,{food:500000});
  for(const amount of [-1,1.5,Infinity,9000000000001,'1']) assert.throws(()=>setGeneralBudget(state,'month',amount,jan));
  assert.throws(()=>setGeneralBudget(state,'week',100,jan));
  assert.equal(periodKey('month',new Date('invalid')),'');
});

test('waktu UTC di sekitar tengah malam dihitung menurut zona lokal perangkat',()=>{
  // These instants are created from local dates, so the assertion holds in Jakarta,
  // UTC, and negative-offset time zones rather than assuming the machine's zone.
  const late=new Date(2026,11,31,23,59), early=new Date(2027,0,1,0,1);
  const state={transactions:[tx('expense',1,late.toISOString()),tx('expense',2,early.toISOString())]};
  assert.equal(budgetSummary(state,'month',late).spent,1);
  assert.equal(budgetSummary(state,'year',late).spent,1);
  assert.equal(budgetSummary(state,'month',early).spent,2);
  assert.equal(budgetSummary(state,'year',early).spent,2);
});
