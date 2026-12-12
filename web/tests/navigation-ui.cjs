/* versi awal phase 1 navigation contract in Chromium with a mocked Android bridge.
   Not an Android WebView, installer, or real-device test. */
const {chromium}=require('playwright');
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const assets=path.resolve(__dirname,'../../android/app/src/main/assets');
const url='https://appassets.androidplatform.net/index.html';
(async()=>{
  const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
  try {
    const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,timezoneId:'Asia/Jakarta'});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
    await page.route('https://appassets.androidplatform.net/**',route=>{
      const name=new URL(route.request().url()).pathname;
      if(name==='/index.html')return route.fulfill({status:200,contentType:'text/html',body:fs.readFileSync(path.join(assets,'index.html'))});
      if(name==='/archivo-latin.woff2')return route.fulfill({status:200,contentType:'font/woff2',body:fs.readFileSync(path.join(assets,'archivo-latin.woff2'))});
      return route.abort();
    });
    await page.addInitScript(()=>{window.__prints=0;window.__exits=0;window.AndroidBridge={saveFile(){},printPage(){window.__prints++},exitApp(){window.__exits++}}});
    await page.goto(url);
    await page.getByRole('button',{name:'Mulai dari nol'}).click();
    const dialog=page.locator('dialog'), fab=page.locator('.mobile-fab'), bell=page.getByRole('button',{name:'Tinjau',exact:true});
    const nav=name=>page.locator('.mobile-nav').getByRole('button',{name,exact:true}).click();
    const back=()=>page.evaluate(()=>window.handleAndroidBack());
    const active=()=>page.locator('.mobile-nav .nav-item.active').getAttribute('data-view');
    assert.deepEqual(await page.locator('.mobile-nav .nav-item').allTextContents(),['Ringkasan','Transaksi','Anggaran','Grafik']);
    assert.equal(await page.locator('.mobile-nav').getByRole('button',{name:'Laporan',exact:true}).count(),0);
    assert.equal(await page.locator('.mobile-nav').getByRole('button',{name:'Tinjau',exact:true}).count(),0);
    assert.equal(await page.locator('.top-add').isVisible(),false);
    assert.equal(await page.locator('.settings-button span').isVisible(),false);
    assert.equal(await page.getByRole('button',{name:'Setelan',exact:true}).isVisible(),true);
    let box=await fab.boundingBox();assert.equal(Math.round(box.width),44);assert.equal(Math.round(box.height),44);
    assert.match(await page.locator('.swipe-hint').textContent(),/1\s*\/\s*4/);
    await nav('Grafik');assert.equal(await page.locator('.mobile-nav .nav-item[aria-current=page]').textContent(),'Grafik');assert.match(await page.locator('.swipe-hint').textContent(),/4\s*\/\s*4/);
    await nav('Ringkasan');assert.match(await page.locator('.swipe-hint').textContent(),/1\s*\/\s*4/);
    await page.getByRole('button',{name:'Tutup petunjuk geser'}).click();
    assert.equal(await page.locator('.swipe-hint').count(),0);
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('saku-appearance-v1')).swipeHintSeen),true);
    await page.reload();await page.waitForSelector('.app-frame');assert.equal(await page.locator('.swipe-hint').count(),0);

    // There is exactly one visible add control on each of the four pages.
    for(const [name,view] of [['Ringkasan','dashboard'],['Transaksi','transactions'],['Anggaran','budgets'],['Grafik','charts']]) {
      await nav(name);assert.equal(await active(),view);
      const visible=await page.locator('[data-action=add-transaction]').evaluateAll(els=>els.filter(el=>{const s=getComputedStyle(el);return s.display!=='none'&&s.visibility!=='hidden'&&el.getClientRects().length}).length);
      assert.equal(visible,1,`${name} must have one visible add control`);
      await fab.click();
      assert.equal(await dialog.locator('form').getAttribute('data-form'),'category-picker');
      assert.equal(await fab.isVisible(),false);
      assert.equal(await dialog.getByRole('button',{name:'Scan QRIS'}).count(),1);
      await back();await dialog.waitFor({state:'hidden'});
      assert.equal(await active(),view);assert.equal(await page.evaluate(()=>window.__exits),0);
      assert.equal(await fab.isVisible(),true);
    }
    await nav('Transaksi');
    assert.match(await page.locator('.empty-state').textContent(),/Ketuk \+ di bawah untuk mulai mencatat/);
    assert.equal(await page.locator('.content [data-action=add-transaction]').count(),0);
    assert.equal(await page.locator('.content [data-action=import]').count(),0);
    await fab.click();await dialog.getByRole('button',{name:'Scan QRIS'}).click();
    assert.equal(await dialog.getAttribute('aria-label'),'Scan QRIS');
    assert.equal(await dialog.locator('#qr-payload').count(),1);
    assert.equal(await dialog.locator('[data-form=category-picker]').count(),0);
    await back();await dialog.waitFor({state:'hidden'});assert.equal(await active(),'transactions');
    await page.getByRole('button',{name:'Setelan',exact:true}).click();
    assert.equal(await fab.isVisible(),false);
    assert.equal(await dialog.locator('.data-buttons [data-action=import]').count(),1);
    await dialog.getByRole('button',{name:'Impor CSV'}).click();
    assert.equal(await dialog.locator('form').getAttribute('data-form'),'import');
    await back();await dialog.waitFor({state:'hidden'});assert.equal(await active(),'transactions');
    assert.equal(await bell.locator('.nav-count').count(),0);

    // Check the real review count, its live updates and back-to-caller behavior.
    await page.evaluate(()=>{
      const s=JSON.parse(localStorage.getItem('saku-harian-v1')),d=new Date().toISOString();
      s.transactions=Array.from({length:3},(_,i)=>({id:`review-${i}`,accountId:'',destinationAccountId:'',date:d,type:'expense',amount:1000+i,merchant:`Item ${i}`,categoryId:'food',confidence:1,categoryVia:'kategori terpilih',source:'manual',sources:['manual'],status:'confirmed',reviewReason:'unusual',note:'',externalRef:'',createdAt:d,updatedAt:d}));
      localStorage.setItem('saku-harian-v1',JSON.stringify(s));
    });
    await page.reload();await nav('Anggaran');assert.equal(await bell.locator('.nav-count').textContent(),'3');
    await bell.click();assert.match(await page.locator('.content h1').textContent(),/Perlu ditinjau/);
    await page.getByRole('button',{name:'Setelan',exact:true}).click();
    await back();await dialog.waitFor({state:'hidden'});assert.match(await page.locator('.content h1').textContent(),/Perlu ditinjau/);
    for(const remaining of [2,1,0]) {
      await page.locator('[data-action=dismiss-review]').first().click();
      if(remaining)assert.equal(await bell.locator('.nav-count').textContent(),String(remaining));
      else assert.equal(await bell.locator('.nav-count').count(),0);
    }
    await back();assert.equal(await active(),'budgets');
    await nav('Grafik');
    assert.equal(await page.locator('[data-action=graph-tab][data-value=charts]').getAttribute('aria-pressed'),'true');
    await page.locator('[data-action=graph-tab][data-value=reports]').click();
    assert.equal(await page.locator('[data-action=graph-tab][data-value=reports]').getAttribute('aria-pressed'),'true');
    assert.equal(await page.getByRole('button',{name:'Cetak / PDF'}).isVisible(),true);
    await page.getByRole('button',{name:'Cetak / PDF'}).click();assert.equal(await page.evaluate(()=>window.__prints),1);
    await page.emulateMedia({media:'print'});assert.equal(await page.locator('.graph-section-tabs').isVisible(),false);await page.emulateMedia({media:'screen'});
    await nav('Anggaran');await nav('Grafik');
    assert.equal(await page.locator('[data-action=graph-tab][data-value=reports]').getAttribute('aria-pressed'),'true');
    await bell.click();await back();assert.equal(await active(),'charts');
    assert.equal(await page.locator('[data-action=graph-tab][data-value=reports]').getAttribute('aria-pressed'),'true');
    await page.locator('[data-action=graph-tab][data-value=charts]').click();assert.equal(await page.locator('.graph-card').isVisible(),true);

    await page.evaluate(()=>{
      const s=JSON.parse(localStorage.getItem('saku-harian-v1')),base=s.transactions[0];
      s.transactions=Array.from({length:101},(_,i)=>({...base,id:`many-${i}`,merchant:`Perlu ${i}`,reviewReason:'unusual'}));
      localStorage.setItem('saku-harian-v1',JSON.stringify(s));
    });
    await page.reload();assert.equal(await bell.locator('.nav-count').textContent(),'99+');
    for(const width of [320,360,390,420,900]) {
      await page.setViewportSize({width,height:844});
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`mobile overflow at ${width}`);
      assert.equal(await fab.isVisible(),true);assert.equal(await page.locator('.top-add').isVisible(),false);
      const columns=await page.locator('.mobile-nav').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length);assert.equal(columns,5);
    }
    await page.setViewportSize({width:1000,height:844});
    assert.equal(await page.locator('.mobile-nav').isVisible(),false);
    assert.equal(await page.locator('.side-nav .nav-item').count(),4);
    assert.equal(await page.locator('.top-add').isVisible(),true);
    assert.equal(await page.locator('.settings-button span').isVisible(),true);
    await page.locator('.top-add').click();assert.equal(await dialog.locator('form').getAttribute('data-form'),'category-picker');await back();
    assert.deepEqual(errors,[]);
    console.log('PASS: four-tab navigation, one responsive add, category QRIS, review badge/back, graph/report print and persistence, CSV in settings, swipe-hint dismissal');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
