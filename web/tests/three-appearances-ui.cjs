/* Three layouts and distinct in-app mobile nav bars. Chromium simulation, not Android WebView. */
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
      const base=state.transactions[0],date=(month,day)=>new Date(2025,month-1,day,12).toISOString();
      state.demo=false;
      state.transactions=[
        {...base,id:'e',merchant:'Sarapan',type:'expense',categoryId:'food',amount:90000,status:'confirmed',reviewReason:'',date:date(6,10)},
        {...base,id:'i',merchant:'Gaji',type:'income',categoryId:'salary',amount:150000,status:'confirmed',reviewReason:'',date:date(6,10)},
        {...base,id:'p',merchant:'Belum dibayar',type:'expense',categoryId:'food',amount:99000,status:'pending',reviewReason:'unmatched',date:date(6,11)},
        {...base,id:'t',merchant:'Transfer lama',type:'transfer',categoryId:'other',amount:50000,status:'confirmed',reviewReason:'',date:date(6,10)},
        {...base,id:'m',merchant:'Mei',type:'expense',categoryId:'food',amount:5000,status:'confirmed',reviewReason:'',date:date(5,9)}
      ];
      localStorage.setItem('saku-harian-v1',JSON.stringify(state));
    });
    await page.reload();
    const state=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('saku-harian-v1')));
    const before=await state();
    const dialog=page.locator('dialog'),html=page.locator('html'),nav=page.locator('.mobile-nav'),fab=page.locator('.mobile-fab');
    const navButton=name=>nav.getByRole('button',{name,exact:true});
    const back=()=>page.evaluate(()=>window.handleAndroidBack());
    const labels=[['Ringkasan','dashboard'],['Transaksi','transactions'],['Anggaran','budgets'],['Grafik','charts']];
    const seen={};
    for(const [layout,label] of [['bold','01 / INK'],['compact','02 / MOSS'],['web3','03 / PIXEL']]){
      await page.getByRole('button',{name:'Setelan',exact:true}).click();
      assert.deepEqual(await dialog.locator('[data-action=appearance-layout]').allTextContents(),['01 / INK','02 / MOSS','03 / PIXEL']);
      assert.equal(await dialog.getByRole('button',{name:'Bold',exact:true}).count(),0);
      assert.equal(await dialog.getByRole('button',{name:'Ringkas',exact:true}).count(),0);
      await dialog.getByRole('button',{name:'Kuning',exact:true}).click();
      await dialog.getByRole('button',{name:'Terang',exact:true}).click();
      await dialog.getByRole('button',{name:label,exact:true}).click();
      assert.equal(await html.getAttribute('data-layout'),layout);
      assert.equal(await dialog.getByRole('button',{name:label,exact:true}).getAttribute('aria-pressed'),'true');
      assert.equal(await dialog.locator('[data-action=appearance-layout][aria-pressed=true]').count(),1);
      assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('saku-appearance-v1')).layout),layout);
      await dialog.getByRole('button',{name:'Tutup',exact:true}).last().click();
      assert.deepEqual(await state(),before);
      await navButton('Ringkasan').click();
      assert.deepEqual(await nav.locator('button').evaluateAll(es=>es.map(e=>e.getAttribute('aria-label')||e.textContent.trim())),['Ringkasan','Transaksi','Tambah transaksi','Anggaran','Grafik','Setelan']);
      seen[layout]=await nav.evaluate(el=>{const s=getComputedStyle(el),f=getComputedStyle(el.querySelector('.mobile-fab'));return {radius:s.borderRadius,border:s.borderTopWidth,fab:f.backgroundColor}});
      assert.equal(await navButton('Ringkasan').getAttribute('aria-current'),'page');
      if(layout!=='bold'){
        assert.equal(await page.locator(`.${layout==='compact'?'moss':'web3'}-scene`).count(),1);
        const image=page.locator(layout==='compact'?'.moss-bear':'.theme-scene-art');
        if(layout==='compact') assert.equal(await image.count(),1);
        else {await image.evaluate(el=>el.decode()); assert.equal(await image.evaluate(el=>el.complete&&el.naturalWidth>0&&el.currentSrc.startsWith('blob:')),true);}
        const mascot=page.locator('.theme-scene [data-action=play-mascot]');
        await mascot.tap();
        assert.equal(await image.evaluate(el=>el.getAnimations().length),0,'reduced motion');
        await page.emulateMedia({reducedMotion:'no-preference'});
        await mascot.tap();
        assert.equal(await image.evaluate(el=>el.getAnimations().length),1,'mascot animates on tap');
        await page.emulateMedia({reducedMotion:'reduce'});
        await page.locator('[data-dashboard-year]').selectOption('2025');await page.locator('[data-dashboard-month]').selectOption('06');
        assert.equal(await page.locator('[data-summary-expense]').textContent(),'90.000');
        assert.equal(await page.locator('[data-summary-income]').textContent(),'150.000');
        assert.equal(await page.locator('[data-summary-balance]').textContent(),'60.000');
        assert.match(await page.locator('.compact-balance-note').textContent(),/bukan saldo bank/);
        assert.match(await page.getByRole('button',{name:'Lihat transaksi Belum dibayar'}).textContent(),/Pending/);
        assert.match(await page.locator('.compact-day-heading').last().textContent(),/Pengeluaran: 90\.000/);
        await page.getByRole('button',{name:'Lihat transaksi Sarapan'}).click();
        assert.equal(await dialog.locator('[name=amount]').inputValue(),'Rp 90.000');await back();
        assert.equal(await page.locator('[data-dashboard-month]').inputValue(),'06');
        await page.getByRole('button',{name:'Lihat semua',exact:false}).click();
        assert.equal(await nav.locator('.nav-item.active').getAttribute('data-view'),'transactions');
        assert.match(await page.locator('[data-action=clear-month]').textContent(),/Juni 2025/);
        assert.equal(await page.getByRole('button',{name:'Lihat transaksi Mei'}).count(),0);
      }
      for(const [name,view] of labels){
        await navButton(name).click();
        assert.equal(await nav.locator('.nav-item.active').getAttribute('data-view'),view);
        assert.equal(await navButton(name).getAttribute('aria-current'),'page');
        await fab.click();assert.equal(await dialog.locator('form').getAttribute('data-form'),'category-picker');
        await fab.waitFor({state:'hidden'});assert.equal(await dialog.getByRole('button',{name:'Scan QRIS'}).count(),0);
        await back();await dialog.waitFor({state:'hidden'});await fab.waitFor({state:'visible'});
        assert.equal(await nav.locator('.nav-item.active').getAttribute('data-view'),view);
      }
      await navButton('Ringkasan').click();
      for(const width of [300,320,360,390,420,600,900]){
        await page.setViewportSize({width,height:740});
        for(const [name] of labels){
          await navButton(name).click();
          assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth),`${label}/${name}: horizontal overflow at ${width}`);
          await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
          const footer=await page.locator('.app-footer').boundingBox(),bar=await nav.boundingBox();
          assert.ok(footer.y+footer.height<=bar.y+1,`${label}/${name}: footer obscured by nav at ${width}`);
        }
        for(const button of await nav.locator('button').all()){
          const box=await button.boundingBox();assert.ok(box && box.width>=44 && box.height>=44,`${label}: touch target at ${width}: ${JSON.stringify(box)} ${await button.textContent()}`);
          assert.ok(box.x>=0 && box.x+box.width<=width+1,`${label}: button out of viewport at ${width}`);
        }
        await page.getByRole('button',{name:'Setelan',exact:true}).click();
        assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1),`${label}: settings overflows at ${width}`);
        await dialog.getByRole('button',{name:'Tutup',exact:true}).last().click();
      }
      await page.setViewportSize({width:1024,height:768});
      assert.equal(await nav.locator('.nav-settings').isVisible(),true);assert.equal(await page.locator('.side-nav .nav-item').count(),4);
      assert.equal(await page.locator('.top-add').isVisible(),true);
      await page.setViewportSize({width:390,height:844});
      await page.reload();assert.equal(await html.getAttribute('data-layout'),layout);assert.deepEqual(await state(),before);
    }
    assert.equal(new Set(Object.values(seen).map(x=>JSON.stringify(x))).size,3,`navigation styles must be distinct: ${JSON.stringify(seen)}`);
    assert.notEqual(seen.bold.fab,seen.compact.fab);assert.notEqual(seen.compact.fab,seen.web3.fab);assert.notEqual(seen.bold.fab,seen.web3.fab);
    await page.getByRole('button',{name:'Setelan',exact:true}).click();await dialog.getByRole('button',{name:'02 / MOSS',exact:true}).click();
    const fabColor=async()=>{await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));return fab.evaluate(el=>getComputedStyle(el).backgroundColor)};
    const sun=await fabColor();
    await dialog.getByRole('button',{name:'Biru',exact:true}).click();const sky=await fabColor();
    await dialog.getByRole('button',{name:'Mint',exact:true}).click();const mint=await fabColor();
    assert.equal(new Set([sun,sky,mint]).size,3,`MOSS nav reflects the accent choice: ${[sun,sky,mint].join(', ')}`);
    assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
    console.log('PASS: INK/MOSS/PIXEL styles, offline illustrations, distinct responsive accessible navigation, preserved data and monthly accounting');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
