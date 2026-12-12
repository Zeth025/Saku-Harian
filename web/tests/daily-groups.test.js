import test from 'node:test';
import assert from 'node:assert/strict';
import { groupByLocalDay } from '../src/lib/daily-groups.js';

const tx=(id,date,type,amount,status='confirmed',extra={})=>({id,date:new Date(date).toISOString(),type,amount,status,accountId:'',...extra});
const localKey=date=>{const d=new Date(date),pad=n=>String(n).padStart(2,'0');return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`};

test('mengelompokkan menurut tengah malam lokal dan mengurutkan hari serta baris terbaru',()=>{
  const midnight=new Date(2026,0,2,0,0,0,0);
  const before=new Date(midnight.valueOf()-1), after=new Date(midnight.valueOf()+1);
  const input=[tx('before',before,'expense',2000),tx('after',after,'expense',3000),tx('later',new Date(2026,0,2,8),'income',5000)];
  const copy=JSON.stringify(input), groups=groupByLocalDay(input);
  assert.equal(groups.length,2);
  assert.deepEqual(groups.map(g=>g.date),[localKey(after),localKey(before)]);
  assert.deepEqual(groups.map(g=>g.transactions.map(t=>t.id)),[['later','after'],['before']]);
  assert.deepEqual(groups.map(g=>g.expense),[3000,2000]);
  assert.equal(JSON.stringify(input),copy); // no mutation or in-place sorting
});

test('total hari memakai ledger: pending, pemasukan, transfer dan penyesuaian tidak menambah pengeluaran',()=>{
  const date=new Date(2026,5,10,12);
  const input=[tx('expense',date,'expense',22000),tx('legacy-account',date,'expense',18000,'confirmed',{accountId:'legacy'}),tx('income',date,'income',50000),tx('pending',date,'expense',90000,'pending'),tx('unmatched',date,'expense',80000,'unmatched'),tx('transfer',date,'transfer',70000),tx('adjustment',date,'adjustment',60000,'confirmed',{direction:'out'})];
  const groups=groupByLocalDay(input);
  assert.equal(groups.length,1);
  assert.equal(groups[0].transactions.length,7); // even pending/legacy entries remain visible
  assert.equal(groups[0].expense,40000);
});

test('batas tahun, tanggal tidak valid dan input kosong aman',()=>{
  const old=new Date(2025,11,31,23,59),next=new Date(2026,0,1,0,1);
  const list=[tx('old',old,'expense',10),tx('new',next,'expense',20),{id:'bad',date:'not-a-date',status:'confirmed',type:'expense',amount:99},null];
  const groups=groupByLocalDay(list);
  assert.deepEqual(groups.map(g=>g.date),[localKey(next),localKey(old)]);
  assert.deepEqual(groups.map(g=>g.expense),[20,10]);
  assert.deepEqual(groupByLocalDay(null),[]);
  assert.deepEqual(groupByLocalDay([]),[]);
});

test('batas waktu pada tanggal perubahan DST tetap memakai hari lokal perangkat',()=>{
  const a=new Date(2026,2,8,0,1),b=new Date(2026,2,8,23,59),c=new Date(2026,2,9,0,1);
  const groups=groupByLocalDay([tx('a',a,'expense',1),tx('b',b,'expense',2),tx('c',c,'expense',3)]);
  assert.deepEqual(groups.map(g=>g.date),[localKey(c),localKey(a)]);
  assert.deepEqual(groups.map(g=>g.expense),[3,3]);
});
