/* Coverage regression: all views, dialogs and grids follow the chosen appearance.
   Chromium + mock Android bridge, not a real Android WebView or installation. */
const {chromium}=require('playwright');
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const assets=path.resolve(__dirname,'../../android/app/src/main/assets');
const url='https://appassets.androidplatform.net/index.html';
(async()=>{
  const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
  try{
    const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,timezoneId:'Asia/Jakarta',reducedMotion:'reduce'});
    const errors=[],unexpected=[];
    page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
    await page.route('https://appassets.androidplatform.net/**',route=>{
      const name=new URL(route.request().url()).pathname;
      if(name==='/index.html')return route.fulfill({status:200,contentType:'text/html',body:fs.readFileSync(path.join(assets,'index.html'))});
      if(name==='/archivo-latin.woff2')return route.fulfill({status:200,contentType:'font/woff2',body:fs.readFileSync(path.join(assets,'archivo-latin.woff2'))});
      unexpected.push(name);return route.abort();
    });
    await page.addInitScript(()=>{window.AndroidBridge={getSystemTheme:()=> 'light',setSystemBars(){},saveFile(){},printPage(){},exitApp(){}}});
    await page.goto(url);
    await page.evaluate(()=>{
      const state=JSON.parse(localStorage.getItem('saku-harian-v1'));
      state.demo=false;state.budgets={food:2000000,transport:800000};
      state.transactions[0].reviewReason='unusual';
      localStorage.setItem('saku-harian-v1',JSON.stringify(state));
      localStorage.setItem('saku-appearance-v1',JSON.stringify({layout:'bold',mode:'light',palette:'sun',swipeHintSeen:true}));
    });
    await page.reload();
    const before=await page.evaluate(()=>JSON.parse(localStorage.getItem('saku-harian-v1')));
    const dialog=page.locator('dialog'),nav=page.locator('.mobile-nav');
    const openSettings=()=>page.getByRole('button',{name:'Setelan',exact:true}).click();
    const closeSettings=()=>dialog.getByRole('button',{name:'Tutup',exact:true}).last().click();
    const go=view=>nav.locator(`[data-view=${view}]`).click();
    const back=()=>page.evaluate(()=>window.handleAndroidBack());
    const signature=async locator=>locator.first().evaluate(el=>{const s=getComputedStyle(el);return [s.backgroundColor,s.borderTopWidth,s.borderRadius,s.boxShadow].join('|')});
    const signatures={},categoryOrders={},labels={};
    for(const [layout,label] of [['bold','Neo'],['compact','Hifi'],['web3','Web 3']]){
      await openSettings();await dialog.getByRole('button',{name:label,exact:true}).click();
      signatures[layout]={settings:await signature(dialog.locator('.settings-group'))};
      await closeSettings();
      await go('transactions');
      signatures[layout].intro=await signature(page.locator('.page-intro'));
      signatures[layout].transaction=await signature(page.locator('.full-list .transaction-row'));
      labels[layout]=await page.locator('.full-list .transaction-row').allTextContents();
      await go('budgets');
      signatures[layout].budget=await signature(page.locator('.general-budget'));
      signatures[layout].budgetCell=await signature(page.locator('.general-amounts>div'));
      assert.ok(await page.locator('.budget-grid .folder-body').count()>0);
      signatures[layout].budgetGrid=await signature(page.locator('.budget-grid .folder-body'));
      await go('charts');await page.locator('[data-action=graph-tab][data-value=charts]').click();
      signatures[layout].chart=await signature(page.locator('.graph-card'));
      assert.ok(await page.locator('.graph-category').count()>0);
      signatures[layout].chartRow=await signature(page.locator('.graph-category'));
      await page.locator('[data-action=graph-tab][data-value=reports]').click();
      signatures[layout].report=await signature(page.locator('.report-stat'));
      await page.locator('.review-bell').click();
      assert.ok(await page.locator('.review-card').count()>0);
      signatures[layout].review=await signature(page.locator('.review-card'));
      await page.locator('.mobile-fab').click();
      assert.equal(await dialog.locator('form').getAttribute('data-form'),'category-picker');
      signatures[layout].picker=await signature(dialog.locator('.category-choice').first());
      signatures[layout].pickerIcon=await signature(dialog.locator('.category-choice-icon').first());
      categoryOrders[layout]=await dialog.locator('[data-action=pick-category][data-id]').evaluateAll(es=>es.map(e=>e.dataset.id));
      await dialog.locator('[data-action=pick-category][data-id=food-only]').click();
      signatures[layout].input=await signature(dialog.locator('[name=amount]'));
      signatures[layout].selectedObject=await signature(dialog.locator('.selected-object'));
      await back();assert.equal(await dialog.locator('form').getAttribute('data-form'),'category-picker');
      await dialog.locator('[data-action=create-category]').click();
      signatures[layout].customIcon=await signature(dialog.locator('.category-icon-choice'));
      await back();await back();await dialog.waitFor({state:'hidden'});
      assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('saku-harian-v1'))),before,`${label} changed ledger data while merely changing appearance`);
    }
    for(const key of Object.keys(signatures.bold)){
      const values=['bold','compact','web3'].map(layout=>signatures[layout][key]);
      assert.equal(new Set(values).size,3,`${key} must be visibly distinct across Neo/Hifi/Web 3: ${JSON.stringify(values)}`);
    }
    assert.deepEqual(categoryOrders.bold,categoryOrders.compact);assert.deepEqual(categoryOrders.bold,categoryOrders.web3);
    assert.deepEqual(labels.bold,labels.compact);assert.deepEqual(labels.bold,labels.web3);

    // Category-grid tiles remain tappable and within the viewport on small phones.
    for(const [layout,label] of [['bold','Neo'],['compact','Hifi'],['web3','Web 3']]){
      await openSettings();await dialog.getByRole('button',{name:label,exact:true}).click();await closeSettings();
      for(const width of [300,320,360,390,420,600]){
        await page.setViewportSize({width,height:740});await page.locator('.mobile-fab').click();
        assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1),`${label} picker horizontal overflow at ${width}`);
        const geometry=await dialog.locator('.category-choice').evaluateAll(es=>es.map(e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,width:r.width,height:r.height}}));
        assert.ok(geometry.length>10);
        assert.ok(geometry.every(r=>r.width>=44&&r.height>=44&&r.left>=-1&&r.right<=width+1),`${label} grid touch area or bounds at ${width}: ${JSON.stringify(geometry.slice(0,4))}`);
        await back();await dialog.waitFor({state:'hidden'});
      }
      await page.setViewportSize({width:390,height:844});
    }

    // Dark-mode reports remain readable and free of decorative shadows when printed.
    for(const label of ['Hifi','Web 3']){
      await openSettings();await dialog.getByRole('button',{name:label,exact:true}).click();
      await dialog.getByRole('button',{name:'Gelap',exact:true}).click();await closeSettings();
      await go('charts');await page.locator('[data-action=graph-tab][data-value=reports]').click();
      await page.emulateMedia({media:'print'});
      // Chromium can apply emulated print media after a few frames on a busy
      // machine. Wait for the actual print style rather than racing a frame.
      await page.waitForFunction(()=>matchMedia('print').matches && getComputedStyle(document.querySelector('.page-intro .period')).color==='rgb(17, 17, 17)',null,{timeout:5000});
      assert.equal(await page.locator('.page-intro .period').evaluate(el=>getComputedStyle(el).color),'rgb(17, 17, 17)');
      assert.equal(await page.locator('.report-stat').first().evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(255, 255, 255)');
      assert.equal(await page.locator('.report-stat').first().evaluate(el=>getComputedStyle(el).boxShadow),'none');
      await page.emulateMedia({media:'screen'});
    }

    // Swapping accents updates the actual offline landscape immediately and
    // does not rerender the page or disturb a draft/ledger.
    await go('dashboard');await openSettings();await dialog.getByRole('button',{name:'Terang',exact:true}).click();await dialog.getByRole('button',{name:'Hifi',exact:true}).click();
    await page.locator('.hifi-art').evaluate(el=>el.dataset.sentinel='same-node');
    const snapshots={};
    for(const name of ['Kuning','Biru','Mint','Kuning']){
      await dialog.getByRole('button',{name,exact:true}).click();
      const shot=await page.locator('.hifi-art').evaluate(async image=>{
        await image.decode();
        const c=document.createElement('canvas');c.width=1;c.height=1;
        const context=c.getContext('2d');context.drawImage(image,30,30,1,1,0,0,1,1);
        return {src:image.currentSrc,pixel:[...context.getImageData(0,0,1,1).data].slice(0,3),sentinel:image.dataset.sentinel};
      });
      assert.equal(shot.sentinel,'same-node','accent swap must not rerender the page');
      assert.ok(shot.src.startsWith('blob:'));
      if(name==='Kuning' && snapshots.Kuning)assert.equal(shot.src,snapshots.Kuning.src,'cached artwork reused');
      snapshots[name]=shot;
    }
    assert.equal(new Set(Object.values(snapshots).map(s=>s.src)).size,3);
    assert.equal(new Set(Object.values(snapshots).map(s=>s.pixel.join(','))).size,3);
    assert.ok(snapshots.Kuning.pixel[0]>snapshots.Kuning.pixel[2]);
    assert.ok(snapshots.Biru.pixel[2]>snapshots.Biru.pixel[0]);
    assert.ok(snapshots.Mint.pixel[1]>snapshots.Mint.pixel[0]);
    await dialog.getByRole('button',{name:'Mint',exact:true}).click();await dialog.getByRole('button',{name:'Web 3',exact:true}).click();
    await dialog.getByRole('button',{name:'Hifi',exact:true}).click();
    const image=page.locator('.hifi-art');await image.evaluate(el=>el.decode());
    assert.equal(await image.evaluate(el=>el.currentSrc),snapshots.Mint.src,'Hifi initial render should use the stored accent');
    assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('saku-harian-v1'))),before);
    await closeSettings();await page.reload();
    assert.equal(await page.locator('html').getAttribute('data-layout'),'compact');
    assert.equal(await page.locator('html').getAttribute('data-palette'),'mint');
    assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('saku-harian-v1'))),before);
    assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
    console.log('PASS: style-specific cards, grids, forms and all views; same data/actions/order; offline Hifi artwork changes instantly with each accent');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
