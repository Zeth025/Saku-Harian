/* beta10 phase 1 navigation contract in Chromium with a mocked Android bridge.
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
    const raw='{"data":"sintetis", rusak';
    await page.addInitScript(value=>{if(!sessionStorage.getItem('corrupt-injected')){localStorage.setItem('saku-harian-v1',value);sessionStorage.setItem('corrupt-injected','yes');}},raw);
    await page.addInitScript(()=>{window.AndroidBridge={saveFile(name,text,type){window.__rawExport={name,text,type};}}});
    await page.goto(url);
    await page.getByRole('heading',{name:'Data belum bisa dibaca'}).waitFor();
    assert.equal(await page.locator('.mobile-nav').count(),0);
    await page.getByRole('button',{name:'Ekspor data mentah'}).click();
    assert.equal(await page.evaluate(()=>window.__rawExport.text),raw);
    assert.equal(await page.evaluate(()=>localStorage.getItem('saku-harian-v1')),raw);
    const {emptyState}=await import('../src/lib/ledger.js');
    await page.getByRole('button',{name:'Pulihkan cadangan JSON'}).click();
    const modal=page.locator('dialog');
    await modal.locator('input[type=file]').setInputFiles({name:'cadangan.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(emptyState()))});
    await modal.getByRole('button',{name:'Pulihkan data'}).click();
    await page.locator('.mobile-nav').waitFor();
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('saku-harian-v1')).version),1);
    assert.deepEqual(errors,[]);
    console.log('PASS: raw recovery export and explicit JSON restore');
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
