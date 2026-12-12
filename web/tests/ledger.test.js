import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyState, addTransaction, accountBalance, totals, learnCategory, confirmTransfer, mergeDuplicate } from '../src/lib/ledger.js';
const setup=()=>{const s=emptyState();s.accounts=[{id:'a',name:'Bank',openingBalance:100000},{id:'b',name:'Wallet',openingBalance:10000}];return s;};
const tx=(overrides={})=>({accountId:'a',date:new Date().toISOString(),type:'expense',amount:20000,merchant:'Kopi Tuku',categoryId:'auto',source:'manual',status:'confirmed',...overrides});
test('pembayaran pending tidak mengurangi saldo dan impor cocok mengonfirmasinya',()=>{const s=setup();addTransaction(s,tx({amount:null,source:'qris_scan',status:'pending'}));assert.equal(accountBalance(s,'a'),100000);const result=addTransaction(s,tx({source:'import'}));assert.equal(result.kind,'merged');assert.equal(s.transactions.length,1);assert.equal(s.transactions[0].status,'confirmed');assert.equal(accountBalance(s,'a'),80000);assert.deepEqual(s.transactions[0].sources.sort(),['import','qris_scan']);});
test('transfer manual memindahkan saldo antarcatatan tanpa pemasukan/pengeluaran',()=>{const s=setup();addTransaction(s,tx({type:'transfer',destinationAccountId:'b',merchant:'Top up'}));assert.equal(accountBalance(s,'a'),80000);assert.equal(accountBalance(s,'b'),30000);assert.equal(totals(s).income,0);assert.equal(totals(s).expense,0);});
test('calon transfer diminta konfirmasi lalu digabung',()=>{const s=setup();addTransaction(s,tx({merchant:'Top up keluar'}));const inTx=addTransaction(s,tx({accountId:'b',type:'income',merchant:'Top up masuk'})).transaction;assert.equal(inTx.reviewReason,'transfer');confirmTransfer(s,inTx.id);assert.equal(s.transactions.length,1);assert.equal(totals(s).income,0);assert.equal(totals(s).expense,0);assert.equal(accountBalance(s,'b'),30000);});
test('koreksi kategori membuat aturan dan menjadi permanen setelah dua koreksi',()=>{const s=setup();learnCategory(s,'Toko Baru','fun');learnCategory(s,'Toko Baru','fun');assert.equal(s.rules[0].permanent,true);const t=addTransaction(s,tx({merchant:'TOKO BARU'})).transaction;assert.equal(t.categoryId,'fun');});
test('duplikat meragukan tidak digabung sebelum konfirmasi',()=>{const s=setup();addTransaction(s,tx({merchant:'Kopi Tuku Jakarta'}));const t=addTransaction(s,tx({source:'import',merchant:'Kopi Tuku Jkt'})).transaction;assert.equal(t.reviewReason,'duplicate');assert.equal(s.transactions.length,2);mergeDuplicate(s,t.id);assert.equal(s.transactions.length,1);});
test('dua transaksi manual identik tidak otomatis digabung',()=>{const s=setup();addTransaction(s,tx());addTransaction(s,tx());assert.equal(s.transactions.length,2);});

test('notifikasi yang cocok dengan transaksi terkonfirmasi tetap terpisah dan pending',()=>{
  const s=setup(), confirmed=addTransaction(s,tx()).transaction;
  const original={...confirmed};
  const n=addTransaction(s,tx({source:'notifikasi',status:'pending',reviewReason:'notification'})).transaction;
  n.nativeCaptureIds=['a'.repeat(64)];
  assert.equal(s.transactions.length,2);assert.equal(n.reviewReason,'duplicate');assert.equal(n.status,'pending');assert.equal(accountBalance(s,'a'),80000);assert.deepEqual(confirmed,original);
  mergeDuplicate(s,n.id);assert.equal(s.transactions.length,1);assert.equal(s.transactions[0].status,'confirmed');assert.equal(s.transactions[0].merchant,original.merchant);assert.equal(accountBalance(s,'a'),80000);assert.deepEqual(s.transactions[0].nativeCaptureIds,['a'.repeat(64)]);
});
test('notifikasi dan QRIS tidak digabung otomatis dan hasil gabungan eksplisit tetap pending',()=>{
  const s=setup();const qr=addTransaction(s,tx({amount:null,source:'qris_scan',status:'pending'})).transaction;
  const n=addTransaction(s,tx({source:'notifikasi',status:'pending',reviewReason:'notification'})).transaction;
  assert.equal(s.transactions.length,2);assert.equal(n.reviewReason,'duplicate');assert.equal(accountBalance(s,'a'),100000);
  mergeDuplicate(s,n.id);assert.equal(s.transactions.length,1);assert.equal(qr.status,'pending');assert.equal(qr.amount,20000);assert.equal(qr.reviewReason,'notification');assert.equal(accountBalance(s,'a'),100000);
});
test('transaksi impor tidak otomatis mengonfirmasi kandidat notifikasi yang cocok',()=>{
  const s=setup();const n=addTransaction(s,tx({source:'notifikasi',status:'pending',reviewReason:'notification'})).transaction;
  const imported=addTransaction(s,tx({source:'import'})).transaction;
  assert.equal(s.transactions.length,2);assert.equal(n.status,'pending');assert.equal(imported.reviewReason,'duplicate');assert.equal(accountBalance(s,'a'),80000);
  mergeDuplicate(s,imported.id);assert.equal(s.transactions.length,1);assert.equal(n.status,'confirmed');assert.equal(accountBalance(s,'a'),80000);
});
test('notifikasi tidak dapat dibuat langsung berstatus terkonfirmasi',()=>{
  const s=setup();assert.throws(()=>addTransaction(s,tx({source:'notifikasi',status:'confirmed'})),/ditinjau/);assert.equal(s.transactions.length,0);assert.equal(accountBalance(s,'a'),100000);
});
test('transfer tidak dapat mengonfirmasi pasangan yang masih pending',()=>{
  const s=setup();const n=addTransaction(s,tx({source:'notifikasi',status:'pending',reviewReason:'notification'})).transaction;
  const t=addTransaction(s,tx({accountId:'b',type:'income'})).transaction;t.relatedId=n.id;
  assert.throws(()=>confirmTransfer(s,t.id),/tidak lagi valid/);assert.equal(n.status,'pending');assert.equal(accountBalance(s,'a'),100000);
});

test('pemasukan dan pengeluaran baru tidak memerlukan akun, pending belum dihitung',()=>{
  const s=emptyState();
  addTransaction(s,tx({accountId:undefined,type:'income',amount:100000,merchant:'Gaji',categoryId:'auto'}));
  addTransaction(s,tx({accountId:'',type:'expense',amount:20000,merchant:'Sarapan'}));
  addTransaction(s,tx({accountId:null,source:'qris_scan',status:'pending',amount:30000,merchant:'Kopi'}));
  assert.deepEqual(s.accounts,[]);assert.ok(s.transactions.every(t=>t.accountId===''));
  assert.equal(totals(s).balance,80000);assert.equal(totals(s).income,100000);assert.equal(totals(s).expense,20000);
});
test('data awal, transaksi, transfer dan penyesuaian lama tetap terbaca bersama catatan baru',()=>{
  const s=setup();
  addTransaction(s,tx({amount:30000,merchant:'Sarapan'}));
  addTransaction(s,tx({type:'transfer',amount:10000,destinationAccountId:'b',merchant:'Transfer lama'}));
  addTransaction(s,tx({type:'adjustment',direction:'in',amount:5000,merchant:'Penyesuaian lama'}));
  addTransaction(s,tx({accountId:'b',type:'income',amount:40000,merchant:'Gaji lama'}));
  addTransaction(s,tx({accountId:'',type:'income',amount:80000,merchant:'Gaji baru'}));
  addTransaction(s,tx({accountId:'',amount:20000,merchant:'Belanja baru'}));
  const sum=totals(s);assert.equal(sum.balance,185000);assert.equal(sum.income,120000);assert.equal(sum.expense,50000);
  assert.equal(s.accounts.length,2);assert.equal(s.transactions.length,6);
});
test('duplikat lintas data akun lama dan catatan baru hanya digabung atas persetujuan',()=>{
  const s=setup(),old=addTransaction(s,tx({merchant:'Kopi Tuku'})).transaction;
  const incoming=addTransaction(s,tx({accountId:'',source:'import',merchant:'Kopi Tuku'}));
  assert.equal(incoming.kind,'added');assert.equal(incoming.transaction.reviewReason,'duplicate');assert.equal(s.transactions.length,2);
  mergeDuplicate(s,incoming.transaction.id);assert.equal(s.transactions.length,1);assert.equal(s.transactions[0].accountId,old.accountId);
  assert.equal(totals(s).balance,90000);
});
test('transfer dan penyesuaian tanpa referensi akun lama ditolak',()=>{
  const s=emptyState();assert.throws(()=>addTransaction(s,tx({accountId:'',type:'transfer',destinationAccountId:'x'})),/tidak lengkap/);
  assert.throws(()=>addTransaction(s,tx({accountId:'',type:'adjustment'})),/tidak lengkap/);assert.equal(s.transactions.length,0);
});
