import test from 'node:test';
import assert from 'node:assert/strict';
import { validateBackup } from '../src/lib/backup.js';
import { demoState, emptyState, addTransaction } from '../src/lib/ledger.js';

const clone = x => JSON.parse(JSON.stringify(x));
const account = (id='a') => ({id,type:'bank',provider:'BCA',name:`BCA ${id}`,last4:'',openingBalance:100000});
const transaction = (extra={}) => ({date:'2026-04-04T10:00:00.000Z',type:'expense',amount:5000,merchant:'Warung',categoryId:'auto',source:'manual',status:'confirmed',...extra});
test('cadangan manual tanpa akun dan data versi lama sama-sama valid',()=>{
  const demo=demoState(); assert.equal(demo.accounts.length,0); assert.equal(validateBackup(clone(demo)).version,1);
  const manual=emptyState(); addTransaction(manual,transaction());
  assert.equal(validateBackup(clone(manual)).transactions[0].accountId,'');
  const legacy=emptyState();legacy.accounts.push(account('a'),account('b'));
  addTransaction(legacy,transaction({accountId:'a'}));
  addTransaction(legacy,transaction({accountId:'a',destinationAccountId:'b',type:'transfer',merchant:'Transfer lama'}));
  addTransaction(legacy,transaction({accountId:'a',type:'adjustment',direction:'in',merchant:'Penyesuaian lama'}));
  const n=addTransaction(legacy,transaction({accountId:'a',merchant:'Lain',source:'notifikasi',status:'pending',reviewReason:'notification'})).transaction;
  n.nativeCaptureIds=['a'.repeat(64)];
  const recovered=validateBackup(clone(legacy));
  assert.equal(recovered.accounts.length,2);assert.equal(recovered.transactions.length,4);
  assert.equal(recovered.transactions[1].destinationAccountId,'b');
  // The unassigned field may be absent in compatible JSON, and must not be fabricated.
  const noField=clone(manual);delete noField.transactions[0].accountId;
  assert.equal(validateBackup(noField).transactions[0].accountId,undefined);
});
test('menolak data rusak atau transfer/penyesuaian tanpa akun lama sebelum mengganti data',()=>{
  const original=demoState(); original.accounts.push(account());
  let x=clone(original);x.accounts[0].openingBalance=1.5;assert.throws(()=>validateBackup(x),/Akun/);
  x=clone(original);x.transactions[0].accountId='missing';assert.throws(()=>validateBackup(x),/Transaksi/);
  x=clone(original);x.transactions[0].type='transfer';x.transactions[0].destinationAccountId='a';assert.throws(()=>validateBackup(x),/Transaksi/);
  x=clone(original);x.transactions[0].type='adjustment';x.transactions[0].direction='in';assert.throws(()=>validateBackup(x),/Transaksi/);
  x=clone(original);x.transactions[0].sources=['manual',{}];assert.throws(()=>validateBackup(x),/Transaksi/);
  x=clone(original);x.transactions[0].nativeCaptureIds={broken:true};assert.throws(()=>validateBackup(x),/Transaksi/);
  x=clone(original);x.transactions[0].amount=null;x.transactions[0].status='confirmed';assert.throws(()=>validateBackup(x),/Transaksi/);
  x=clone(original);x.budgets.food=-1;assert.throws(()=>validateBackup(x),/Anggaran/);
  assert.equal(original.accounts[0].openingBalance,100000);
});

test('cadangan versi 1 menerima favorit opsional dan menolak id duplikat',()=>{
  const state=emptyState();
  assert.equal(validateBackup(state),state);
  const favorite={id:'kopi',name:'Kopi',amount:18000,type:'expense',categoryId:'drinks'};
  assert.equal(validateBackup({...state,favorites:[favorite]}).favorites[0].amount,18000);
  assert.throws(()=>validateBackup({...state,favorites:[favorite,favorite]}),/Favorit/);
});
