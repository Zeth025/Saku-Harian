import test from 'node:test';
import assert from 'node:assert/strict';
import { CATEGORIES, CATEGORY_ICON_IDS, CATEGORY_COLORS, allCategories, categoriesForType, transactionCategories, category, categoryOptions, categorize, isValidCustomCategory } from '../src/lib/categories.js';
import { hasIcon } from '../src/ui/icons.js';
import { emptyState, addTransaction, learnCategory, reclassifyUncategorized } from '../src/lib/ledger.js';
import { chartBreakdown } from '../src/lib/charts.js';
import { parseCSV, prepareCSV, exportCSV } from '../src/lib/csv.js';
import { validateBackup } from '../src/lib/backup.js';

const clone=x=>JSON.parse(JSON.stringify(x));
const own={id:'custom-test-123',name:'Hobi <Kucing> & Buku',type:'expense',color:'#588CF9',icon:'paw'};
const income={id:'custom-income-123',name:'Bonus proyek',type:'income',color:'#42C96B',icon:'briefcase'};
const stateWithCustom=()=>{const s=emptyState();s.customCategories=[clone(own),clone(income)];return s;};
const add=(s,overrides={})=>addTransaction(s,{date:new Date(2026,3,15,12).toISOString(),type:'expense',amount:25000,merchant:'Kucing tetangga',categoryId:own.id,source:'manual',status:'confirmed',...overrides}).transaction;

test('kategori bawaan lama tetap dan setiap ikon benar-benar tersedia',()=>{
  for(const id of ['food','transport','shopping','bills','fun','income','other','uncategorized'])assert.ok(CATEGORIES.some(c=>c.id===id));
  for(const id of ['food-only','drinks','books','education','beauty','health','pets','travel','donation','salary'])assert.ok(CATEGORIES.some(c=>c.id===id));
  assert.ok(CATEGORIES.length>=35);assert.ok(CATEGORY_ICON_IDS.length>=30);assert.ok(CATEGORY_COLORS.length>=15);
  assert.deepEqual([...new Set([...CATEGORY_ICON_IDS,...CATEGORIES.map(c=>c.icon)])].filter(x=>!hasIcon(x)),[]);
});

test('pilihan dan saran kategori kustom menjaga jenis dan menghindari injeksi HTML',()=>{
  const s=stateWithCustom();assert.ok(isValidCustomCategory(own));
  assert.equal(category(own.id,s).name,own.name);
  assert.ok(categoriesForType(s,'expense').some(c=>c.id===own.id));
  assert.ok(!categoriesForType(s,'income').some(c=>c.id===own.id));
  assert.ok(categoriesForType(s,'income').some(c=>c.id===income.id));
  const options=categoryOptions(own.id,{state:s,type:'expense'});
  assert.match(options,/Hobi &lt;Kucing&gt; &amp; Buku/);assert.doesNotMatch(options,/<Kucing>/);
  learnCategory(s,'KUCING tetangga',own.id);
  assert.equal(categorize({merchant:'kucing-tetangga',type:'expense'},s.rules,s).categoryId,own.id);
  assert.equal(categorize({merchant:'kucing-tetangga',type:'income'},s.rules,s).categoryId,'income');
  const a=add(s,{categoryId:'auto'});assert.equal(a.categoryId,own.id);assert.equal(a.categoryVia,'aturan pengguna');
  assert.throws(()=>add(s,{categoryId:'custom-missing'}),/Kategori/);
  const old={type:'expense',status:'confirmed',merchant:'Kucing tetangga',categoryId:'uncategorized',categoryVia:'perlu ditinjau',confidence:0.3,reviewReason:'category'};
  s.transactions.push(old);assert.equal(reclassifyUncategorized(s),1);assert.equal(old.categoryId,own.id);
});

test('grafik dan CSV memakai kategori kustom, warna aman, dan mendukung nama Unicode',()=>{
  const s=stateWithCustom();const t=add(s);
  const chart=chartBreakdown(s.transactions,'2026-04','expense',s);
  assert.equal(chart.total,25000);assert.deepEqual([chart.items[0].id,chart.items[0].name,chart.items[0].icon,chart.items[0].color],[own.id,own.name,'paw','#588CF9']);
  const csv=exportCSV(s);assert.ok(csv.includes(own.name));
  const imported=prepareCSV(parseCSV(csv),s);
  assert.equal(imported.valid.length,1);assert.equal(imported.valid[0].categoryId,own.id);
  const dangerous=stateWithCustom();dangerous.customCategories.push({id:'custom-formula',name:'=2+3',type:'expense',color:'#588CF9',icon:'book'});
  add(dangerous,{merchant:'Toko lain',categoryId:'custom-formula'});
  const protectedCsv=exportCSV(dangerous);assert.match(protectedCsv,/"'=2\+3"/);
  assert.ok(prepareCSV(parseCSV(protectedCsv),dangerous).valid.some(x=>x.categoryId==='custom-formula'));
  dangerous.customCategories.push({id:'custom-symbol',name:'☕',type:'expense',color:'#588CF9',icon:'coffee'});
  const blank=prepareCSV(parseCSV('tanggal,jenis,jumlah,merchant,kategori\n2026-04-10,pengeluaran,1000,X,'),dangerous);
  assert.equal(blank.valid[0].categoryId,'uncategorized');
  const symbol=prepareCSV(parseCSV('tanggal,jenis,jumlah,merchant,kategori\n2026-04-10,pengeluaran,1000,X,☕'),dangerous);
  assert.equal(symbol.valid[0].categoryId,'custom-symbol');
  assert.equal(t.accountId,'');
});

test('cadangan lama tetap valid; kategori, aturan dan anggaran baru pulih utuh',()=>{
  const s=stateWithCustom();add(s);learnCategory(s,'Kucing tetangga',own.id);
  s.budgets[own.id]=100000;s.budgets.food=250000;
  s.generalBudgets={month:{'2026-04':500000},year:{'2026':6000000}};
  assert.deepEqual(validateBackup(clone(s)),s);
  const legacy=emptyState();delete legacy.customCategories;delete legacy.generalBudgets;legacy.budgets.food=100;
  assert.deepEqual(validateBackup(clone(legacy)),legacy);
  const cases=[
    x=>x.customCategories[0].color='url(javascript:alert(1))',
    x=>x.customCategories[0].icon='<svg onload=alert(1)>',
    x=>x.customCategories[0].id='food',
    x=>x.customCategories.push(clone(x.customCategories[0])),
    x=>x.customCategories=[],
    x=>x.generalBudgets.month['2026-13']=100,
    x=>x.generalBudgets.year['2026']=-1,
    x=>x.generalBudgets.week={},
    x=>x.budgets[own.id]=1.2
  ];
  for(const mutate of cases){const bad=clone(s);mutate(bad);assert.throws(()=>validateBackup(bad));}
});

test('grid transaksi mengikuti urutan referensi dan menyembunyikan hanya dua ikon lama',()=>{
  const s=stateWithCustom();
  const expenses=transactionCategories(s,'expense');
  assert.deepEqual(expenses.slice(0,8).map(c=>c.id),['transfer-out','books','shopping','food-only','phone','fun','education','beauty']);
  assert.ok(expenses.some(c=>c.id==='fruit'));
  assert.ok(expenses.some(c=>c.id===own.id));
  assert.ok(!expenses.some(c=>c.id===income.id));
  const incomes=transactionCategories(s,'income');
  assert.ok(incomes.some(c=>c.id===income.id));
  assert.ok(!incomes.some(c=>c.id===own.id));
  for(const type of ['expense','income']) {
    assert.ok(!transactionCategories(s,type).some(c=>['other','uncategorized'].includes(c.id)));
    assert.ok(categoriesForType(s,type).some(c=>c.id==='other'));
    assert.ok(categoriesForType(s,type).some(c=>c.id==='uncategorized'));
  }
  assert.deepEqual(transactionCategories(s,'transfer'),[]);
  assert.equal(category('other',s).name,'Lainnya');
  assert.equal(category('uncategorized',s).name,'Belum dikategorikan');
});

test('kategori Buah buatan beta07 tidak tertukar dengan Buah bawaan di grid, backup atau CSV',()=>{
  const s=emptyState();
  const oldFruit={id:'custom-fruit-old',name:'Buah',type:'expense',color:'#42C96B',icon:'carrot'};
  const reserved={id:'custom-other-fruit',name:'Buah (bawaan)',type:'expense',color:'#FF6B70',icon:'gift'};
  s.customCategories=[oldFruit,reserved];
  // A deterministic fallback name avoids collisions even with unusual old names.
  assert.equal(category('fruit',s).name,'Buah (bawaan 2)');
  assert.equal(category(oldFruit.id,s).name,'Buah');
  const picker=transactionCategories(s,'expense');
  assert.ok(picker.some(c=>c.id===oldFruit.id));
  assert.ok(!picker.some(c=>c.id==='fruit'));
  assert.equal(picker.findIndex(c=>c.id===oldFruit.id),28);
  const base={date:new Date(2026,3,15,12).toISOString(),type:'expense',amount:3000,source:'manual',status:'confirmed'};
  addTransaction(s,{...base,merchant:'Buah lama',categoryId:oldFruit.id});
  // Even if an imported backup contains both IDs, neither is lost or confused.
  addTransaction(s,{...base,merchant:'Buah baru',categoryId:'fruit'});
  addTransaction(s,{...base,merchant:'Buah cadangan',categoryId:reserved.id});
  assert.deepEqual(validateBackup(clone(s)),s);
  const recovered=prepareCSV(parseCSV(exportCSV(s)),s);
  assert.equal(recovered.errors.length,0);
  for(const t of s.transactions)assert.equal(recovered.valid.find(x=>x.merchant===t.merchant).categoryId,t.categoryId);
  const oldCsv='tanggal,jenis,jumlah,merchant,kategori\n2026-04-15,pengeluaran,3000,Asal beta07,Buah';
  assert.equal(prepareCSV(parseCSV(oldCsv),s).valid[0].categoryId,oldFruit.id);
});
