/* Mobile Chromium touch tests against bundled Android UI, with a mocked bridge.
   These are NOT a replacement for testing on an Android device. */
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const assets = path.resolve(__dirname, '../../android/app/src/main/assets');
const rootUrl = 'https://appassets.androidplatform.net/index.html';

(async () => {
  const browser = await chromium.launch({headless:true,args:['--no-sandbox']});
  try {
    const page = await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
    const errors = [];
    page.on('pageerror', e => {errors.push(e.message); console.error('PAGE ERROR:',e.stack || e.message);});
    page.on('dialog', d => d.accept());
    await page.route('https://appassets.androidplatform.net/**', async route => {
      const pathname = new URL(route.request().url()).pathname;
      if (pathname === '/index.html') return route.fulfill({status:200,contentType:'text/html',body:fs.readFileSync(path.join(assets,'index.html'))});
      if (pathname === '/archivo-latin.woff2') return route.fulfill({status:200,contentType:'font/woff2',body:fs.readFileSync(path.join(assets,'archivo-latin.woff2'))});
      return route.abort();
    });
    await page.addInitScript(() => { window.AndroidBridge = {saveFile(){}, printPage(){}, exitApp(){}}; });
    await page.goto(rootUrl);
    await page.waitForSelector('.app-frame');
    const when = new Date().toISOString();
    const old = {id:'old-teh',accountId:'cash',date:when,type:'expense',amount:5000,merchant:'Es Teh',categoryId:'uncategorized',categoryVia:'perlu ditinjau',confidence:0.3,source:'manual',sources:['manual'],status:'confirmed',reviewReason:'category',note:'',externalRef:'',createdAt:when,updatedAt:when};
    const fixture = {version:1,demo:false,accounts:[{id:'cash',type:'cash',provider:'Tunai',name:'Dompet',last4:'',openingBalance:100000,method:'manual'}],transactions:[old,{...old,id:'manual-choice',merchant:'Es Teh lain',amount:8000,confidence:1,categoryVia:'kategori terpilih'}],rules:[],budgets:{},goals:[]};
    await page.evaluate(data => localStorage.setItem('saku-harian-v1',JSON.stringify(data)), fixture);
    await page.reload();
    await page.waitForFunction(() => typeof window.handleAndroidBack === 'function');
    const state = () => page.evaluate(() => JSON.parse(localStorage.getItem('saku-harian-v1')));
    let current = await state();
    assert.equal(current.transactions[0].categoryId,'food');
    assert.equal(current.transactions[0].reviewReason,'');
    assert.equal(current.transactions[0].amount,5000);
    assert.equal(current.transactions[1].categoryId,'uncategorized');
    assert.match(await page.locator('#toast').textContent(),/1 kategori transaksi lama diperbarui/);
    assert.equal(await page.locator('.swipe-hint').isVisible(),true);

    const client = await page.context().newCDPSession(page);
    async function drag(x1,y1,x2,y2) {
      await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:x1,y:y1,id:1}]});
      await client.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x1+(x2-x1)/3,y:y1+(y2-y1)/3,id:1}]});
      await client.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x2,y:y2,id:1}]});
      await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    }
    async function active(view) {
      await page.waitForFunction(expected => document.querySelector('.mobile-nav .nav-item.active')?.dataset.view===expected,view,{timeout:3000});
    }
    const nav = name => page.locator('.mobile-nav').getByRole('button',{name,exact:true}).click();
    const dialog = page.locator('dialog');
    await active('dashboard');
    assert.match(await page.locator('.swipe-hint').textContent(),/1\s*\/\s*4/);
    const leftBox = await page.locator('.mobile-nav .nav-item').first().boundingBox();
    const rightBox = await page.locator('.mobile-nav .nav-item').last().boundingBox();
    const left = leftBox.x + leftBox.width/2, right = rightBox.x + rightBox.width/2;
    const navY = leftBox.y + leftBox.height/2;
    await drag(right,180,left,180); // content never changes tabs
    await active('dashboard');
    const fabBox = await page.locator('.mobile-fab').boundingBox();
    await drag(fabBox.x + fabBox.width/2, fabBox.y + fabBox.height/2, left, fabBox.y + fabBox.height/2);
    await active('dashboard');
    await drag(left,navY,right,navY); // an unsuccessful edge swipe does not hide the hint
    await active('dashboard');
    assert.equal(await page.locator('.swipe-hint').isVisible(),true);
    await drag(right,navY,left,navY);
    await active('transactions');
    assert.equal(await page.locator('.swipe-hint').count(),0);
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('saku-appearance-v1')).swipeHintSeen),true);
    for (const view of ['budgets','charts']) {
      await drag(right,navY,left,navY);
      await active(view);
    }
    await drag(right,navY,left,navY); // last tab must not wrap
    await active('charts');
    for (const view of ['budgets','transactions','dashboard']) {
      await drag(left,navY,right,navY);
      await active(view);
    }
    await drag(left,navY,right,navY); // first tab must not wrap
    await active('dashboard');
    await page.evaluate(() => scrollTo(0,0));
    await drag(200,620,200,190); // normal vertical scrolling, not tab navigation
    await page.waitForFunction(() => scrollY > 20,null,{timeout:3000});
    await active('dashboard');
    // Let the simulated vertical fling settle, then return to the header.
    await page.waitForTimeout(1000);
    await page.evaluate(() => { window.scrollTo({top:0,behavior:'instant'}); document.querySelectorAll('.touch-feedback').forEach(el=>el.remove()); });

    // An actual touch emits visual feedback, then the button still opens the form.
    const topAdd = page.locator('.mobile-fab');
    await topAdd.scrollIntoViewIfNeeded();
    const box = await topAdd.boundingBox();
    const tx = box.x+box.width/2, ty = box.y+box.height/2;
    assert.ok(ty >= 0 && ty < 844);
    await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:tx,y:ty,id:1}]});
    assert.ok(await page.locator('.touch-feedback').count() >= 1);
    await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await dialog.waitFor({state:'visible'});
    assert.equal(await dialog.locator('form').getAttribute('data-form'),'category-picker');
    await dialog.locator('[data-action=pick-category][data-id=auto]').click();
    await dialog.locator('[name=merchant]').fill('Es Teh');
    assert.equal(await dialog.locator('#category-suggestion-text').textContent(),'Otomatis: Makanan & Minuman');
    assert.equal(await dialog.locator('[name=categoryId]').inputValue(),'auto');
    if (process.env.SAKU_CATEGORY_SCREENSHOT) await page.screenshot({path:process.env.SAKU_CATEGORY_SCREENSHOT});
    await dialog.locator('[name=amount]').fill('6000');
    await dialog.getByRole('button',{name:'Simpan transaksi'}).click();
    await dialog.waitFor({state:'hidden'});
    current = await state();
    assert.equal(current.transactions.find(t=>t.amount===6000).categoryId,'food');

    // An explicit correction is remembered for the same normalized merchant.
    await topAdd.click();
    await dialog.locator('[data-action=pick-category][data-id=auto]').click();
    await dialog.locator('[name=merchant]').fill('Bakso Baru');
    assert.match(await dialog.locator('#category-suggestion-text').textContent(),/Makanan & Minuman/);
    await dialog.locator('[data-action=open-category-picker]').click();
    await dialog.locator('[data-action=pick-category][data-id=shopping]').click();
    assert.equal(await dialog.locator('[name=merchant]').inputValue(),''); // different object starts a fresh draft
    assert.match(await dialog.locator('#category-suggestion-text').textContent(),/Kategori dipilih: Belanja/);
    await dialog.locator('[name=merchant]').fill('Bakso Baru');
    await dialog.locator('[name=amount]').fill('7000');
    await dialog.getByRole('button',{name:'Simpan transaksi'}).click();
    await dialog.waitFor({state:'hidden'});
    current = await state();
    assert.equal(current.rules.find(r=>r.pattern==='bakso baru').categoryId,'shopping');
    await topAdd.click();
    await dialog.locator('[data-action=pick-category][data-id=auto]').click();
    await dialog.locator('[name=merchant]').fill('BAKSO-BARU');
    assert.equal(await dialog.locator('#category-suggestion-text').textContent(),'Otomatis: Belanja');
    assert.equal(await dialog.locator('[name=accountId]').count(),0);
    await dialog.locator('[data-action=open-category-picker]').click();
    assert.equal(await dialog.locator('[data-action=picker-type][data-value=transfer]').count(),0);
    await dialog.locator('[data-action=picker-type][data-value=income]').click();
    assert.equal(await dialog.locator('[data-id=shopping]').count(),0);
    await dialog.locator('[data-action=pick-category][data-id=auto]').click();
    assert.equal(await dialog.locator('[name=type]').inputValue(),'income');
    assert.equal(await dialog.locator('[name=merchant]').inputValue(),'');
    await dialog.locator('[name=merchant]').fill('Penghasilan baru');
    assert.equal(await dialog.locator('#category-field').isVisible(),true);
    await dialog.locator('[data-action=open-category-picker]').click();
    await dialog.locator('[data-action=picker-type][data-value=expense]').click();
    await dialog.locator('[data-action=pick-category][data-id=auto]').click();
    assert.equal(await dialog.locator('[name=merchant]').inputValue(),'');
    const activeBefore = await page.locator('.mobile-nav .nav-item.active').getAttribute('data-view');
    await page.evaluate(() => { document.querySelector('dialog').scrollTop=0; });
    const d = await dialog.boundingBox();
    await drag(d.x+d.width-35,d.y+30,d.x+35,d.y+30);
    assert.equal(await dialog.isVisible(),true);
    assert.equal(await page.locator('.mobile-nav .nav-item.active').getAttribute('data-view'),activeBefore);
    await dialog.getByRole('button',{name:'Batal'}).click();
    await dialog.waitFor({state:'hidden'});

    // A drag starting on a category card neither navigates nor triggers its click.
    await page.evaluate(() => scrollTo(0,0));
    const categoryButton = page.locator('.category-grid .folder-card').first();
    await categoryButton.scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollBy(0,100));
    const ab = await categoryButton.boundingBox();
    await drag(ab.x+ab.width-10,ab.y+ab.height/2,Math.max(2,ab.x-80),ab.y+ab.height/2);
    await active('dashboard');
    assert.equal(await dialog.isVisible(),false);
    assert.equal(await page.locator('[data-action=clear-category]').count(),0);

    await nav("Transaksi");
    // Search input keeps its normal touch interaction; no swipe while typing.
    const search = page.locator('.search-control input');
    await search.focus();
    const sb = await search.boundingBox();
    await drag(sb.x+sb.width-20,sb.y+sb.height/2,sb.x+20,sb.y+sb.height/2);
    await active('transactions');
    await search.blur();

    // Reduced-motion preference removes visual animation but not navigation.
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.evaluate(() => scrollTo(0,0));
    await drag(left,navY,right,navY);
    await active('dashboard');
    assert.equal(await page.locator('.content').evaluate(el=>el.classList.contains('page-enter-prev')),false);
    await page.evaluate(() => document.querySelectorAll('.touch-feedback').forEach(el=>el.remove()));
    const reducedBox=await page.locator('.mobile-fab').boundingBox();
    await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:reducedBox.x+reducedBox.width/2,y:reducedBox.y+reducedBox.height/2,id:1}]});
    assert.equal(await page.locator('.touch-feedback').count(),0);
    await client.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});
    assert.deepEqual(errors,[]);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth),390);
    console.log('PASS: touch swipe, vertical scroll, modal/input safety, ripple, reduced motion, live Es Teh category, user override and safe legacy migration');
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exit(1); });
