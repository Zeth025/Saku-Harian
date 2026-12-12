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
    await page.goto(url);
    await page.getByRole('button',{name:'Mulai dari nol'}).click();
    const modal=page.locator('dialog');
    const button=name=>modal.getByRole('button',{name,exact:true});
    await page.getByRole('button',{name:'Kelola tagihan'}).click();
    await button('Tambah tagihan').click();
    await modal.locator('[name=name]').fill('Internet rumah');
    const amount=modal.locator('[name=amount]');
    await amount.click();
    assert.equal(await amount.getAttribute('inputmode'),'none');
    const keypad=modal.getByRole('region',{name:'Keypad rupiah'});
    for(const key of ['1','2','5','00','0']) await keypad.getByRole('button',{name:key,exact:true}).click();
    assert.equal(await amount.inputValue(),'Rp 125.000');
    await keypad.getByRole('button',{name:'Hapus satu angka'}).click();
    assert.equal(await amount.inputValue(),'Rp 12.500');
    await keypad.getByRole('button',{name:'0',exact:true}).click();
    await keypad.getByRole('button',{name:'Selesai'}).click();
    assert.equal(await keypad.isVisible(),false);
    await button('Simpan jadwal').click();
    await button('Catat pembayaran').click();
    await button('Konfirmasi pembayaran').click();
    await modal.getByText('Sudah dicatat bulan ini',{exact:false}).waitFor();
    assert.equal(await button('Catat pembayaran').count(),0);
    await button('Batal').click();
    await page.getByRole('button',{name:'Kelola target'}).click();
    await button('Tambah target').click();
    await modal.locator('[name=name]').fill('Dana darurat');
    await modal.locator('[name=amount]').fill('1000000');
    await button('Simpan target').click();
    await button('Catat setoran').click();
    await modal.locator('[name=amount]').fill('250000');
    await button('Simpan setoran').click();
    await modal.locator('progress[value="250000"]').waitFor();
    await button('Batal').click();
    await page.reload();
    const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('saku-harian-v1')));
    assert.equal(saved.transactions.length,1);
    assert.equal(saved.transactions[0].amount,125000);
    assert.equal(saved.goals[0].saved,250000);
    await page.evaluate(()=>{
      const key='saku-harian-v1',s=JSON.parse(localStorage.getItem(key)), current=s.transactions[0], now=new Date();
      s.transactions.push({...current,id:'previous-bill',merchant:'Internet bulan lalu',date:new Date(now.getFullYear(),now.getMonth()-1,1,12).toISOString(),amount:25000,externalRef:''});
      localStorage.setItem(key,JSON.stringify(s));
    });
    await page.reload();
    await page.locator('.mobile-nav').getByRole('button',{name:'Grafik',exact:true}).click();
    await page.locator('.graph-insight').getByText(/naik Rp 100.000/).waitFor();
    await page.locator('.graph-insight').click();
    await page.locator('.full-list').getByText('Internet rumah',{exact:true}).click();
    await button('Hapus').click();
    await page.getByRole('button',{name:'Urungkan'}).click();
    await page.locator('.full-list').getByText('Internet rumah',{exact:true}).waitFor();
    const restored=await page.evaluate(()=>JSON.parse(localStorage.getItem('saku-harian-v1')).transactions);
    assert.deepEqual(restored.find(t=>t.id===saved.transactions[0].id),saved.transactions[0]);
    assert.deepEqual(errors,[]);
    console.log('PASS: bill confirmation, duplicate guard, savings progress without transactions, reload persistence');
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
