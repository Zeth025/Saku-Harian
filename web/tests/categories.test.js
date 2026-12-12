import test from 'node:test';
import assert from 'node:assert/strict';
import { categorize } from '../src/lib/categories.js';
import { emptyState, addTransaction, reclassifyUncategorized, accountBalance } from '../src/lib/ledger.js';

const choose = (merchant, opts = {}, rules = []) => categorize({merchant, type:'expense', ...opts}, rules);

test('pengeluaran makanan dan minuman dikenali dari keterangan Indonesia', () => {
  for (const name of ['es teh', 'Es Teh Manis', 'ES-TEH', 'EsTeh Jumbo', 'teh tarik', 'boba', 'jus mangga', 'nasi goreng', 'bakso', 'mie ayam', 'sarapan', 'roti']) {
    assert.equal(choose(name).categoryId, 'food', name);
  }
  assert.equal(choose('PARKIR motor').categoryId, 'transport');
  assert.equal(choose('tagihan INTERNET').categoryId, 'bills');
  assert.equal(choose('TOKO TIDAK DIKENAL').categoryId, 'uncategorized');
  assert.equal(choose('perusahaan teknologi').categoryId, 'uncategorized');
});

test('aturan pengguna dan MCC tetap lebih utama; pemasukan bukan pengeluaran', () => {
  const rules = [{pattern:'es teh',categoryId:'shopping'}];
  assert.equal(choose('ES-TEH', {}, rules).categoryId, 'shopping');
  assert.equal(choose('Es Teh', {mcc:'5411'}).categoryId, 'shopping');
  assert.equal(choose('Es Teh', {type:'income'}).categoryId, 'income');
  assert.equal(choose('Es Teh', {mcc:'5812'}).categoryId, 'food');
});

test('transaksi Es Teh otomatis tersimpan dalam Makanan & Minuman', () => {
  const state = emptyState();
  state.accounts.push({id:'a',name:'Dompet',openingBalance:100000});
  const tx = addTransaction(state,{accountId:'a',date:new Date().toISOString(),type:'expense',amount:5000,merchant:'Es Teh',categoryId:'auto',source:'manual',status:'confirmed'}).transaction;
  assert.equal(tx.categoryId,'food');
  assert.equal(tx.categoryVia,'merchant');
  assert.equal(tx.reviewReason || '', '');
  assert.equal(accountBalance(state,'a'),95000);
});

test('migrasi hanya memperbaiki pengeluaran lama yang otomatis belum dikenal', () => {
  const state = emptyState();
  state.accounts.push({id:'a',name:'Dompet',openingBalance:100000});
  const original = {id:'old1',accountId:'a',date:'2026-12-01T00:00:00Z',type:'expense',amount:5000,merchant:'Es Teh',categoryId:'uncategorized',categoryVia:'perlu ditinjau',confidence:0.3,source:'manual',status:'confirmed',reviewReason:'category'};
  state.transactions = [
    {...original},
    {...original,id:'manual',categoryVia:'kategori terpilih',confidence:1},
    {...original,id:'manual-old',confidence:1},
    {...original,id:'pending',status:'pending'},
    {...original,id:'unknown',merchant:'XYZ tidak dikenal'},
    {...original,id:'existing',categoryId:'shopping',confidence:1},
    {...original,id:'income',type:'income'},
    {...original,id:'duplicate',reviewReason:'duplicate',relatedId:'existing'}
  ];
  const balance = accountBalance(state,'a');
  assert.equal(reclassifyUncategorized(state),2);
  assert.equal(state.transactions[0].categoryId,'food');
  assert.equal(state.transactions[0].reviewReason,'');
  assert.equal(state.transactions[0].amount,5000);
  assert.equal(state.transactions[1].categoryId,'uncategorized');
  assert.equal(state.transactions[2].categoryId,'uncategorized');
  assert.equal(state.transactions[3].categoryId,'uncategorized');
  assert.equal(state.transactions[4].categoryId,'uncategorized');
  assert.equal(state.transactions[5].categoryId,'shopping');
  assert.equal(state.transactions[6].categoryId,'uncategorized');
  assert.equal(state.transactions[7].categoryId,'food');
  assert.equal(state.transactions[7].reviewReason,'duplicate');
  assert.equal(state.transactions[7].relatedId,'existing');
  assert.equal(accountBalance(state,'a'),balance);
  assert.equal(reclassifyUncategorized(state),0);
});

test('migrasi menghormati koreksi pengguna sebelumnya', () => {
  const state=emptyState();
  state.rules=[{pattern:'es teh',categoryId:'shopping'}];
  state.transactions=[{type:'expense',status:'confirmed',merchant:'Es Teh',categoryId:'uncategorized',categoryVia:'perlu ditinjau',confidence:0.3,reviewReason:'category'}];
  assert.equal(reclassifyUncategorized(state),1);
  assert.equal(state.transactions[0].categoryId,'shopping');
  assert.equal(state.transactions[0].categoryVia,'aturan pengguna');
});
