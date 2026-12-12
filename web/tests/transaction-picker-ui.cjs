/* Direct category grid, drafts and Android-back paths in mobile Chromium.
   This mocks the Android bridge and is not a physical-device/WebView test. */
const {chromium}=require('playwright');
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const assets=path.resolve(__dirname,'../../android/app/src/main/assets');
const url='https://appassets.androidplatform.net/index.html';
(async()=>{
  const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
  try{
    const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,timezoneId:'Asia/Jakarta'});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
    await page.route('https://appassets.androidplatform.net/**',route=>{
      const name=new URL(route.request().url()).pathname;
      if(name==='/index.html')return route.fulfill({status:200,contentType:'text/html',body:fs.readFileSync(path.join(assets,'index.html'))});
      if(name==='/archivo-latin.woff2')return route.fulfill({status:200,contentType:'font/woff2',body:fs.readFileSync(path.join(assets,'archivo-latin.woff2'))});
      return route.abort();
    });
    await page.addInitScript(()=>{window.__exitCount=0;window.AndroidBridge={saveFile(){},printPage(){},exitApp(){window.__exitCount++}}});
    await page.goto(url);await page.getByRole('button',{name:'Mulai dari nol'}).click();
    const dialog=page.locator('dialog');
    const state=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('saku-harian-v1')));
    const topAdd=()=>page.locator('.mobile-fab').click();
    const form=()=>dialog.locator('form').getAttribute('data-form');
    const pick=id=>dialog.locator(`[data-action=pick-category][data-id="${id}"]`).click();
    const back=()=>page.evaluate(()=>window.handleAndroidBack());
    const nav=name=>page.locator('.mobile-nav').getByRole('button',{name,exact:true}).click();
    await topAdd();
    assert.equal(await form(),'category-picker');
    assert.equal(await dialog.getAttribute('aria-label'),'Pilih objek transaksi');
    assert.equal(await dialog.locator('[name=amount]').count(),0); // no intermediary form
    assert.deepEqual((await dialog.locator('[data-action=pick-category]').all()).slice(0,8).length,8);
    assert.deepEqual((await dialog.locator('.category-choice[data-action=pick-category]').evaluateAll(els=>els.slice(0,8).map(e=>e.dataset.id))),['transfer-out','books','shopping','food-only','phone','fun','education','beauty']);
    for(const id of ['other','uncategorized'])assert.equal(await dialog.locator(`[data-action=pick-category][data-id="${id}"]`).count(),0);
    assert.equal(await dialog.getByRole('button',{name:'Pengaturan: tambah objek'}).count(),1);
    assert.equal(await dialog.locator('[data-action=picker-type][data-value=transfer]').count(),0);
    for(const width of [320,360,390,420,600,800]){
      await page.setViewportSize({width,height:844});
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,`document at ${width}`);
      assert.equal(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true,`dialog at ${width}`);
      assert.equal(await dialog.locator('.category-choice-grid').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length),4,`four columns at ${width}`);
      assert.equal(await dialog.locator('.category-choice').evaluateAll(els=>els.every(el=>el.getBoundingClientRect().width>=44)),true,`touch target at ${width}`);
    }
    await page.setViewportSize({width:390,height:844});
    await dialog.getByRole('button',{name:'Pengaturan: tambah objek'}).scrollIntoViewIfNeeded();
    assert.equal(await dialog.locator('.picker-screen-head').evaluate(el=>Math.round(el.getBoundingClientRect().top)),0); // sticky while scrolling
    await dialog.locator('[data-action=category-back]').click();await dialog.waitFor({state:'hidden'});
    assert.equal((await state()).transactions.length,0);
    await topAdd();await back();await dialog.waitFor({state:'hidden'});
    await topAdd();await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
    assert.equal(await page.evaluate(()=>window.__exitCount),0);

    // Reproduce the reported bug: Parfum/Belanja was not saved, then choose Makanan.
    await topAdd();await pick('shopping');assert.equal(await form(),'transaction');
    await dialog.locator('[name=amount]').fill('3000');await dialog.locator('[name=merchant]').fill('Parfum');
    await dialog.locator('[name=date]').fill('2001-01-01T01:01');await dialog.locator('[name=note]').fill('Catatan parfum');
    await dialog.locator('[data-action=transaction-back]').click();assert.equal(await form(),'category-picker'); // X button
    await pick('food-only');assert.equal(await form(),'transaction');
    for(const name of ['amount','merchant','note'])assert.equal(await dialog.locator(`[name=${name}]`).inputValue(),'');
    assert.notEqual(await dialog.locator('[name=date]').inputValue(),'2001-01-01T01:01');
    assert.match(await dialog.locator('[name=date]').inputValue(),/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
    assert.equal((await state()).transactions.length,0);

    // Re-selecting the same object, browsing type tabs without choosing, or backing
    // out of the picker preserves a draft; selecting another object resets it.
    await dialog.locator('[name=amount]').fill('25000');await dialog.locator('[name=merchant]').fill('Kebutuhan hewan');
    await dialog.locator('[name=date]').fill('2001-01-01T01:01');await dialog.locator('[name=note]').fill('Draf tetap ada');
    await back();assert.equal(await form(),'category-picker');
    assert.equal(await dialog.locator('[data-id=food-only]').getAttribute('aria-pressed'),'true');
    await pick('food-only');assert.equal(await dialog.locator('[name=merchant]').inputValue(),'Kebutuhan hewan');
    await dialog.locator('[data-action=open-category-picker]').click();
    await dialog.locator('[data-action=picker-type][data-value=income]').click();
    await dialog.locator('[data-action=picker-type][data-value=expense]').click();
    assert.equal(await dialog.locator('[data-id=food-only]').getAttribute('aria-pressed'),'true');
    await pick('food-only');
    for(const [name,value] of [['amount','Rp 25.000'],['merchant','Kebutuhan hewan'],['date','2001-01-01T01:01'],['note','Draf tetap ada']])assert.equal(await dialog.locator(`[name=${name}]`).inputValue(),value);
    await back();await pick('pets');assert.equal(await form(),'transaction');
    for(const name of ['amount','merchant','note'])assert.equal(await dialog.locator(`[name=${name}]`).inputValue(),'');
    assert.notEqual(await dialog.locator('[name=date]').inputValue(),'2001-01-01T01:01');
    assert.equal(await dialog.locator('[name=categoryId]').inputValue(),'pets');
    await dialog.locator('[name=amount]').fill('25000');await dialog.locator('[name=merchant]').fill('Kebutuhan hewan');
    await dialog.locator('[name=date]').fill('2001-01-01T01:01');await dialog.locator('[name=note]').fill('Draf tetap ada');
    await dialog.locator('[data-action=open-category-picker]').click();
    await dialog.locator('[data-action=picker-type][data-value=income]').click();
    assert.equal(await dialog.locator('[data-action=pick-category][data-id=pets]').count(),0);
    await back();assert.equal(await form(),'transaction');
    assert.equal(await dialog.locator('[name=type]').inputValue(),'expense');
    assert.equal(await dialog.locator('[name=categoryId]').inputValue(),'pets');
    assert.equal(await dialog.locator('[name=note]').inputValue(),'Draf tetap ada');
    // The Ganti button also clears an unsaved new transaction on a different tile.
    await dialog.locator('[data-action=open-category-picker]').click();await dialog.locator('[data-action=picker-type][data-value=income]').click();await pick('salary');
    assert.equal(await dialog.locator('[name=type]').inputValue(),'income');
    assert.equal(await dialog.locator('[name=categoryId]').inputValue(),'salary');
    for(const name of ['amount','merchant','note'])assert.equal(await dialog.locator(`[name=${name}]`).inputValue(),'');
    assert.notEqual(await dialog.locator('[name=date]').inputValue(),'2001-01-01T01:01');
    await dialog.locator('[name=amount]').fill('25000');await dialog.locator('[name=merchant]').fill('Gaji baru');
    await dialog.getByRole('button',{name:'Simpan transaksi'}).click();await dialog.waitFor({state:'hidden'});
    let saved=await state();assert.equal(saved.transactions.length,1);assert.equal(saved.transactions[0].categoryId,'salary');assert.equal(saved.transactions[0].type,'income');
    // 'auto' exists in both tabs: a change of type must still start a new draft.
    await topAdd();await pick('auto');await dialog.locator('[name=merchant]').fill('Isi otomatis lama');await dialog.locator('[name=amount]').fill('10000');
    await dialog.locator('[data-action=open-category-picker]').click();await dialog.locator('[data-action=picker-type][data-value=income]').click();await pick('auto');
    assert.equal(await dialog.locator('[name=type]').inputValue(),'income');
    assert.equal(await dialog.locator('[name=merchant]').inputValue(),'');assert.equal(await dialog.locator('[name=amount]').inputValue(),'');
    await dialog.getByRole('button',{name:'Batal',exact:true}).click();await dialog.waitFor({state:'hidden'});

    // The plus tile uses the existing custom editor; a storage error cannot silently save.
    await topAdd();await dialog.getByRole('button',{name:'Pengaturan: tambah objek'}).click();
    assert.equal(await form(),'category-create');
    await dialog.locator('[name=name]').fill('Hobi merajut');
    await dialog.locator('[data-action=category-icon][data-value=fruit]').click();
    await dialog.locator('[data-action=category-color][data-value="#42C96B"]').click();
    await page.evaluate(()=>{window.__realSet=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k==='saku-harian-v1')throw new DOMException('full','QuotaExceededError');return window.__realSet.call(this,k,v)}});
    await dialog.getByRole('button',{name:'Simpan kategori'}).click();
    assert.match(await dialog.locator('.form-error.visible').textContent(),/belum dapat disimpan/);
    assert.equal((await state()).customCategories.length,0);
    await page.evaluate(()=>{Storage.prototype.setItem=window.__realSet});
    await dialog.getByRole('button',{name:'Simpan kategori'}).click();assert.equal(await form(),'transaction');
    saved=await state();const own=saved.customCategories.find(c=>c.name==='Hobi merajut');
    assert.ok(own);assert.equal(own.icon,'fruit');assert.equal(own.color,'#42C96B');
    assert.equal(await dialog.locator('[name=categoryId]').inputValue(),own.id);
    await dialog.getByRole('button',{name:'Batal',exact:true}).click();await dialog.waitFor({state:'hidden'});
    await topAdd();assert.equal(await dialog.locator(`[data-id="${own.id}"]`).count(),1);
    assert.equal(await dialog.locator(`[data-id="${own.id}"] .category-choice-icon`).evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(66, 201, 107)');
    await pick(own.id);await dialog.locator('[name=amount]').fill('7200');await dialog.locator('[name=merchant]').fill('Benang');
    await page.evaluate(()=>{Storage.prototype.setItem=function(k,v){if(k==='saku-harian-v1')throw new DOMException('full','QuotaExceededError');return window.__realSet.call(this,k,v)}});
    await dialog.getByRole('button',{name:'Simpan transaksi'}).click();
    assert.match(await dialog.locator('.form-error.visible').textContent(),/belum dapat disimpan/);
    assert.equal(await dialog.locator('[name=merchant]').inputValue(),'Benang');
    assert.ok(!(await state()).transactions.some(t=>t.merchant==='Benang'));
    await dialog.locator('[data-action=open-category-picker]').click();await back();
    assert.equal(await dialog.locator('[name=amount]').inputValue(),'Rp 7.200'); // retry keeps the draft
    await page.evaluate(()=>{Storage.prototype.setItem=window.__realSet});
    await dialog.getByRole('button',{name:'Simpan transaksi'}).click();await dialog.waitFor({state:'hidden'});
    saved=await state();assert.equal(saved.transactions.find(t=>t.merchant==='Benang').categoryId,own.id);
    await nav('Transaksi');await page.getByRole('button',{name:'Lihat transaksi Benang'}).click();
    await dialog.locator('[name=amount]').fill('9900');await dialog.locator('[data-action=open-category-picker]').click();await pick('pets');
    assert.equal(await dialog.locator('[name=merchant]').inputValue(),'Benang');assert.equal(await dialog.locator('[name=amount]').inputValue(),'Rp 9.900');
    await page.evaluate(()=>{Storage.prototype.setItem=function(k,v){if(k==='saku-harian-v1')throw new DOMException('full','QuotaExceededError');return window.__realSet.call(this,k,v)}});
    await dialog.getByRole('button',{name:'Simpan perubahan'}).click();assert.match(await dialog.locator('.form-error.visible').textContent(),/belum dapat disimpan/);
    await page.evaluate(()=>{Storage.prototype.setItem=window.__realSet});await dialog.getByRole('button',{name:'Batal',exact:true}).click();
    await page.getByRole('button',{name:'Lihat transaksi Benang'}).click();
    assert.equal(await dialog.locator('[name=amount]').inputValue(),'Rp 7.200');assert.equal(await dialog.locator('[name=categoryId]').inputValue(),own.id);
    await dialog.getByRole('button',{name:'Batal',exact:true}).click();
    saved=await state();assert.equal(saved.rules.find(r=>r.pattern==='benang').categoryId,own.id);
    // Changing the object of a saved transaction must retain its existing fields.
    await page.getByRole('button',{name:'Lihat transaksi Benang'}).click();
    await dialog.locator('[data-action=open-category-picker]').click();await pick('pets');
    assert.equal(await dialog.locator('[name=amount]').inputValue(),'Rp 7.200');assert.equal(await dialog.locator('[name=merchant]').inputValue(),'Benang');
    await dialog.getByRole('button',{name:'Simpan perubahan'}).click();await dialog.waitFor({state:'hidden'});
    saved=await state();assert.equal(saved.transactions.find(t=>t.merchant==='Benang').categoryId,'pets');assert.equal(saved.transactions.find(t=>t.merchant==='Benang').amount,7200);

    // Pending QRIS transactions cannot be converted into income via the new controls.
    await page.evaluate(()=>{const s=JSON.parse(localStorage.getItem('saku-harian-v1')),d=new Date().toISOString();s.transactions.push({id:'pending-qr',accountId:'',destinationAccountId:'',type:'expense',merchant:'QR pending test',amount:null,date:d,categoryId:'food',confidence:1,categoryVia:'kategori terpilih',source:'qris_scan',sources:['qris_scan'],status:'pending',reviewReason:'unmatched',note:'',externalRef:'',createdAt:d,updatedAt:d});localStorage.setItem('saku-harian-v1',JSON.stringify(s))});
    await page.reload();await nav('Transaksi');
    await page.getByRole('button',{name:'Lihat transaksi QR pending test'}).click();
    await dialog.locator('[data-action=open-category-picker]').click();
    const incomeTab=dialog.locator('[data-action=picker-type][data-value=income]');assert.equal(await incomeTab.isDisabled(),true);
    await incomeTab.evaluate(el=>{el.disabled=false;el.click()});
    assert.equal(await dialog.locator('[data-action=picker-type][data-value=expense]').getAttribute('aria-pressed'),'true');
    await dialog.getByRole('button',{name:'Pengaturan: tambah objek'}).click();
    const incomeRadio=dialog.locator('[name=categoryType][value=income]');assert.equal(await incomeRadio.isDisabled(),true);
    await incomeRadio.evaluate(el=>{el.disabled=false;el.checked=true});await dialog.locator('[name=name]').fill('Tidak boleh untuk QR');
    await dialog.getByRole('button',{name:'Simpan kategori'}).click();assert.match(await dialog.locator('.form-error.visible').textContent(),/QRIS pending/);
    assert.ok(!(await state()).customCategories.some(c=>c.name==='Tidak boleh untuk QR'));
    await back();assert.equal(await form(),'category-picker');await back();assert.equal(await form(),'transaction');
    assert.equal(await dialog.locator('[name=type]').inputValue(),'expense');
    await dialog.getByRole('button',{name:'Simpan perubahan'}).click();await dialog.waitFor({state:'hidden'});
    saved=await state();const qr=saved.transactions.find(t=>t.id==='pending-qr');assert.equal(qr.type,'expense');assert.equal(qr.status,'pending');assert.equal(qr.amount,null);

    // A dark theme and small screen keep the same four-column picker usable.
    await page.getByRole('button',{name:'Setelan'}).click();await dialog.getByRole('button',{name:'Gelap',exact:true}).click();await dialog.getByRole('button',{name:'Tutup',exact:true}).last().click();
    await page.setViewportSize({width:320,height:740});await topAdd();assert.equal(await form(),'category-picker');
    assert.equal(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
    assert.equal(await dialog.locator('.category-choice-grid').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length),4);
    assert.deepEqual(errors,[]);
    console.log('PASS: Parfum/Belanja -> Makanan regression, new vs saved transaction drafts, back/Ganti/type/custom selections, storage failure and QRIS safety');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
