/* Compact monthly dashboard contract; simulated Chromium/Android bridge only. */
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
    const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
    await page.route('https://appassets.androidplatform.net/**',route=>{
      const name=new URL(route.request().url()).pathname;
      if(name==='/index.html')return route.fulfill({status:200,contentType:'text/html',body:fs.readFileSync(path.join(assets,'index.html'))});
      if(name==='/archivo-latin.woff2')return route.fulfill({status:200,contentType:'font/woff2',body:fs.readFileSync(path.join(assets,'archivo-latin.woff2'))});
      return route.abort();
    });
    await page.addInitScript(()=>{window.__bars=[];window.__exports=[];window.AndroidBridge={saveFile:(filename,text,type)=>window.__exports.push({filename,text,type}),printPage(){},exitApp(){},setSystemBars:(theme,palette)=>window.__bars.push({theme,palette})}});
    await page.goto(url);
    const fixture=await page.evaluate(()=>{
      const date=(month,day,hour=12)=>new Date(2025,month-1,day,hour).toISOString();
      const base={accountId:'',destinationAccountId:'',date:date(6,10),type:'expense',amount:22000,merchant:'Sarapan',categoryId:'food',confidence:1,categoryVia:'kategori terpilih',source:'manual',sources:['manual'],status:'confirmed',reviewReason:'',note:'',externalRef:'',createdAt:date(6,10),updatedAt:date(6,10)};
      return {version:1,demo:false,accounts:[{id:'a',type:'cash',provider:'Tunai',name:'Lama A',openingBalance:100000},{id:'b',type:'bank',provider:'Bank',name:'Lama B',openingBalance:0}],transactions:[
        {...base,id:'e1'}, {...base,id:'e2',merchant:'Belanja',amount:68000,categoryId:'shopping',date:date(6,10,13)},
        {...base,id:'inc',merchant:'Gaji',type:'income',amount:150000,categoryId:'salary',date:date(6,10,14)},
        {...base,id:'pending',merchant:'Belum dibayar',amount:99000,status:'pending',reviewReason:'unmatched',date:date(6,10,15)},
        {...base,id:'transfer',merchant:'Transfer lama',type:'transfer',amount:70000,accountId:'a',destinationAccountId:'b',categoryId:'other',date:date(6,10,16)},
        {...base,id:'adjust',merchant:'Penyesuaian saldo',type:'adjustment',direction:'out',amount:40000,accountId:'a',categoryId:'other',date:date(6,10,17)},
        {...base,id:'may-e',merchant:'Mei keluar',amount:5000,date:date(5,9)},
        {...base,id:'may-i',merchant:'Mei masuk',type:'income',amount:1000,categoryId:'salary',date:date(5,9,13)}],budgets:{},rules:[],goals:[]};
    });
    await page.evaluate(data=>localStorage.setItem('saku-harian-v1',JSON.stringify(data)),fixture);await page.reload();
    const html=page.locator('html'),dialog=page.locator('dialog'),fab=page.locator('.mobile-fab');
    const nav=name=>page.locator('.mobile-nav').getByRole('button',{name,exact:true}).click();
    const chooseMonth=async (year,month)=>{await page.locator('[data-dashboard-year]').selectOption(year);await page.locator('[data-dashboard-month]').selectOption(month)};
    const back=()=>page.evaluate(()=>window.handleAndroidBack());
    assert.equal(await html.getAttribute('data-layout'),'bold');assert.equal(await page.locator('.hero').count(),1);
    await page.getByRole('button',{name:'Setelan',exact:true}).click();
    const barsBefore=await page.evaluate(()=>window.__bars.length);
    await dialog.getByRole('button',{name:'02 / MOSS',exact:true}).click();
    assert.equal(await html.getAttribute('data-layout'),'compact');assert.equal(await dialog.getByRole('button',{name:'02 / MOSS',exact:true}).getAttribute('aria-pressed'),'true');
    assert.equal(await page.locator('.compact-summary-header').count(),1);assert.equal(await page.locator('.hero').count(),0);
    assert.ok(await page.evaluate(()=>window.__bars.length)>barsBefore);
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('saku-appearance-v1')).layout),'compact');
    await dialog.getByRole('button',{name:'Tutup',exact:true}).last().click();
    await chooseMonth('2025','06');
    assert.equal(await page.locator('[data-summary-expense]').textContent(),'90.000');
    assert.equal(await page.locator('[data-summary-income]').textContent(),'150.000');
    assert.equal(await page.locator('[data-summary-balance]').textContent(),'60.000');
    assert.match(await page.locator('.compact-balance-note').textContent(),/bukan saldo bank/);
    assert.match(await page.locator('.compact-day-heading').first().textContent(),/10 Jun/);
    assert.match(await page.locator('.compact-day-heading').first().textContent(),/Pengeluaran: 90\.000/);
    assert.equal(await page.locator('.compact-transaction-row').count(),6);
    assert.match(await page.getByRole('button',{name:'Lihat transaksi Belum dibayar'}).textContent(),/Pending/);
    assert.match(await page.getByRole('button',{name:'Lihat transaksi Sarapan'}).textContent(),/-22\.000/);
    assert.match(await page.getByRole('button',{name:'Lihat transaksi Gaji'}).textContent(),/\+150\.000/);
    assert.equal(await page.locator('.compact-review').count(),1);
    assert.equal(await page.locator('.review-bell .nav-count').textContent(),'1');
    if(process.env.SAKU10_COMPACT_FIRST_SCREENSHOT)await page.screenshot({path:process.env.SAKU10_COMPACT_FIRST_SCREENSHOT});
    await page.getByRole('button',{name:'Lihat transaksi Sarapan'}).click();
    assert.equal(await dialog.locator('[name=amount]').inputValue(),'Rp 22.000');
    await dialog.getByRole('button',{name:'Batal',exact:true}).click();
    await page.locator('.compact-review button').click();assert.match(await page.locator('.content h1').textContent(),/Perlu ditinjau/);
    await back();assert.equal(await page.locator('.compact-summary-header').count(),1);
    assert.equal(await page.locator('[data-dashboard-month]').inputValue(),'06');
    await page.locator('[data-dashboard-month]').selectOption('05');
    assert.equal(await page.locator('[data-summary-expense]').textContent(),'5.000');
    assert.equal(await page.locator('[data-summary-income]').textContent(),'1.000');
    assert.equal(await page.locator('[data-summary-balance]').textContent(),'-4.000');
    assert.equal(await page.getByRole('button',{name:'Lihat transaksi Sarapan'}).count(),0);
    assert.equal(await page.getByRole('button',{name:'Lihat transaksi Mei keluar'}).count(),1);
    await fab.click();assert.equal(await dialog.locator('form').getAttribute('data-form'),'category-picker');await back();
    await page.reload();assert.equal(await html.getAttribute('data-layout'),'compact');
    assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('saku-harian-v1'))),fixture);

    // With >50 rows, render at most 50 but calculate the day total over all rows.
    await page.evaluate(()=>{
      const s=JSON.parse(localStorage.getItem('saku-harian-v1')),base=s.transactions[0];
      s.transactions=Array.from({length:51},(_,i)=>({...base,id:`bulk-${i}`,merchant:`Baris ${i}`,amount:1000,date:new Date(2025,5,10,12,0,i).toISOString()}));
      s.transactions.push({...base,id:'bulk-pending',merchant:'Masih pending',amount:99999,status:'pending',reviewReason:'',date:new Date(2025,5,10,13).toISOString()});
      s.transactions.push({...base,id:'july',merchant:'Bulan Juli',amount:2000,date:new Date(2025,6,1,12).toISOString()});
      localStorage.setItem('saku-harian-v1',JSON.stringify(s));
    });
    await page.reload();await chooseMonth('2025','06');
    assert.equal(await page.locator('.compact-transaction-row').count(),50);
    assert.equal(await page.locator('[data-summary-expense]').textContent(),'51.000');
    assert.equal(await page.locator('[data-summary-balance]').textContent(),'-51.000');
    assert.match(await page.locator('.compact-day-heading').first().textContent(),/Pengeluaran: 51\.000/);
    assert.equal(await page.locator('.compact-status').first().textContent(),'Pending');
    await page.getByRole('button',{name:'Lihat semua',exact:false}).click();
    assert.equal(await page.locator('.mobile-nav .nav-item.active').getAttribute('data-view'),'transactions');
    assert.equal(await page.locator('.full-list .transaction-row').count(),52);
    assert.match(await page.locator('[data-action=clear-month]').textContent(),/Juni 2025/);
    assert.equal(await page.getByRole('button',{name:'Lihat transaksi Bulan Juli'}).count(),0);
    await page.getByRole('button',{name:'Hapus filter bulan'}).click();
    assert.equal(await page.locator('.full-list .transaction-row').count(),53);
    assert.equal(await page.getByRole('button',{name:'Lihat transaksi Bulan Juli'}).count(),1);
    // Two UTC instants straddle local midnight in Jakarta and belong to different months.
    await page.evaluate(()=>{
      const s=JSON.parse(localStorage.getItem('saku-harian-v1')),base=s.transactions[0];
      s.transactions=[
        {...base,id:'local-may',merchant:'Sebelum tengah malam',amount:5000,date:'2025-05-31T16:59:59.000Z'},
        {...base,id:'local-june',merchant:'Sesudah tengah malam',amount:2000,date:'2025-05-31T17:00:01.000Z'},
        {...base,id:'income-only',merchant:'Pemasukan saja',type:'income',categoryId:'salary',amount:1000,date:'2025-06-02T01:00:00.000Z'}
      ];localStorage.setItem('saku-harian-v1',JSON.stringify(s));
    });
    await page.reload();await chooseMonth('2025','06');
    assert.equal(await page.locator('[data-summary-expense]').textContent(),'2.000');
    assert.equal(await page.locator('.compact-transaction-row').count(),2);
    assert.equal(await page.getByRole('button',{name:'Lihat transaksi Sebelum tengah malam'}).count(),0);
    assert.equal(await page.locator('.compact-day-heading').first().locator('b').count(),0); // income-only day
    assert.match(await page.locator('.compact-day-heading').last().textContent(),/Pengeluaran: 2\.000/);
    await page.locator('[data-dashboard-month]').selectOption('05');
    assert.equal(await page.locator('[data-summary-expense]').textContent(),'5.000');
    assert.equal(await page.getByRole('button',{name:'Lihat transaksi Sebelum tengah malam'}).count(),1);
    for(const width of [320,360,390,420,600,900]){
      await page.setViewportSize({width,height:844});
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`overflow ${width}`);
      const header=await page.locator('.compact-summary-header').boundingBox();assert.ok(header.width < width && header.x >= 0 && header.x + header.width <= width, `summary card stays within ${width}px viewport`);
      assert.equal(await page.locator('.app-frame').evaluate(el=>getComputedStyle(el).borderTopWidth),'0px');
      assert.equal(await page.locator('.mobile-fab').isVisible(),true);
    }
    if(process.env.SAKU10_COMPACT_SCREENSHOT)await page.screenshot({path:process.env.SAKU10_COMPACT_SCREENSHOT,fullPage:true});
    assert.deepEqual(errors,[]);
    console.log('PASS: Ghibli dashboard local month/day totals, pending/legacy exclusions, negative balance, edit/review, 50-row limit and month-filtered list');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
