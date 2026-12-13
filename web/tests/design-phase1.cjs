const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
const assets=path.resolve(__dirname,'../../android/app/src/main/assets');
const capture=process.env.SAKU_CAPTURE;
(async()=>{
  const browser=await chromium.launch({args:['--no-sandbox']});
  try {
    for(const layout of ['bold','compact','web3']) for(const mode of ['light','dark']) for(const palette of ['sun','sky','mint']) {
      const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
      try {
        await page.addInitScript(a=>localStorage.setItem('saku-appearance-v1',JSON.stringify(a)),{layout,mode,palette});
        await page.goto(pathToFileURL(path.join(process.env.SAKU_BASELINE || assets,'index.html')).href);
        await page.evaluate(()=>document.fonts.ready);
        for(const [name,id] of [['Ringkasan','dashboard'],['Transaksi','transactions'],['Anggaran','budgets'],['Grafik','charts'],['Setelan','settings']]) {
          await page.locator('.mobile-nav').getByRole('button',{name,exact:true}).click();
          if(!process.env.SAKU_BASELINE){
            assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`${layout}/${mode}/${palette}/${id}`);
            if(id==='dashboard'){
              const focus=await page.locator('.planning-primary').boundingBox();
              const saldo=await page.locator(layout==='bold'?'.balance-number':'[data-summary-balance]').boundingBox();
              const nav=await page.locator('.mobile-nav').boundingBox();
              assert.ok(focus.y<saldo.y && saldo.y+saldo.height<nav.y,JSON.stringify({layout,focus,saldo,nav}));
              assert.match(await page.locator('.planning-primary').textContent(),/Belum diatur.*Atur anggaran/);
            }
            if(id==='transactions')assert.match(await page.locator('.full-list').textContent(),/Belum ada transaksi/);
            if(id==='charts')assert.equal(await page.locator('.graph-picker [data-graph-month]').count(),1);
          }
          if(capture && palette==='sun')await page.screenshot({path:path.join(capture,`${process.env.SAKU_BASELINE?'before':'after'}-${layout}-${mode}-${id}.jpg`),quality:86,animations:'disabled'});
        }
      } finally {await page.close()}
    }
  } finally {await browser.close()}
  console.log('PASS: phase 1 pages/dialog, all layouts × themes × accents at 390px');
})().catch(e=>{console.error(e);process.exitCode=1});
