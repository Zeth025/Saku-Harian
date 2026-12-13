const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
(async()=>{
 const b=await chromium.launch({args:['--no-sandbox']});
 try{
  const p=await b.newPage({viewport:{width:390,height:844},isMobile:true,reducedMotion:'reduce'});
  await p.goto('file://'+path.resolve(__dirname,'../../android/app/src/main/assets/index.html'));
  const d=p.locator('dialog'),state=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('saku-harian-v1')));
  const add=()=>p.locator('.mobile-fab').click();
  await add();await d.getByRole('button',{name:'+ Favorit baru',exact:true}).click();
  await d.locator('[name=name]').fill('Kopi');await d.locator('[name=amount]').fill('18000');
  await d.locator('[name=categoryId]').selectOption('expense:drinks');await d.getByRole('button',{name:'Simpan favorit'}).click();
  assert.equal((await state()).favorites[0].amount,18000);
  await d.locator('[data-action=use-favorite]').click();
  assert.equal((await state()).transactions[0].amount,18000);
  assert.equal((await state()).transactions[0].categoryId,'drinks');
  await p.getByRole('button',{name:'Urungkan',exact:true}).click();assert.equal((await state()).transactions.length,0);
  await p.reload();await add();await d.getByRole('button',{name:'Ubah Kopi',exact:true}).click();
  await d.locator('[name=name]').fill('Teh');await d.getByRole('button',{name:'Simpan favorit'}).click();
  assert.equal((await state()).favorites[0].name,'Teh');
  await d.getByRole('button',{name:'Ubah Teh',exact:true}).click();await d.getByRole('button',{name:'Hapus favorit'}).click();
  assert.equal((await state()).favorites.length,0);
 } finally {await b.close();}
 console.log('PASS: add, quick-post, undo, persist, edit and delete favorites');
})().catch(e=>{console.error(e);process.exitCode=1});
