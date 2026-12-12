/* Browser-level test of the Android bundle with a mocked native bridge.
   This is not an Android-device, installer, or WebView integration test. */
const { chromium } = require('playwright');
const QRCode = require('qrcode');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const assets = path.resolve(__dirname, '../../android/app/src/main/assets');
const tlv = (tag, value) => tag + String(Buffer.byteLength(value)).padStart(2, '0') + value;
function crc16(data) {
  let crc = 0xffff;
  for (const byte of Buffer.from(data)) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) crc = ((crc & 0x8000) ? (crc << 1) ^ 0x1021 : crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}
function sampleQris() {
  const account = tlv('00','ID.CO.QRIS.WWW') + tlv('02','ID123456789');
  const body = tlv('00','01') + tlv('01','12') + tlv('51',account) + tlv('52','5812') +
    tlv('53','360') + tlv('54','28000.00') + tlv('58','ID') + tlv('59','KOPI TUKU') + tlv('60','JAKARTA') + '6304';
  return body + crc16(body);
}
(async () => {
  const browser = await chromium.launch({ headless:true, args:['--no-sandbox'] });
  try {
    const page = await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    const errors = [];
    page.on('pageerror', e => { errors.push(e.message); console.error('PAGE ERROR:', e.stack || e.message); });
    page.on('dialog', d => d.accept());
    await page.route('https://appassets.androidplatform.net/**', async route => {
      const pathname = new URL(route.request().url()).pathname;
      if (pathname === '/index.html') return route.fulfill({status:200,contentType:'text/html',body:fs.readFileSync(path.join(assets,'index.html'))});
      if (pathname === '/archivo-latin.woff2') return route.fulfill({status:200,contentType:'font/woff2',body:fs.readFileSync(path.join(assets,'archivo-latin.woff2'))});
      return route.abort();
    });
    await page.addInitScript(() => {
      window.__exports = []; window.__printCount = 0; window.__exitCount = 0;
      window.AndroidBridge = {saveFile:(filename,text,type) => window.__exports.push({filename,text,type}),printPage:() => window.__printCount++,exitApp:() => window.__exitCount++};
    });
    await page.goto('https://appassets.androidplatform.net/index.html');
    await page.waitForSelector('.app-frame');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth),390);
    assert.equal(await page.evaluate(() => typeof window.sakuSyncNotifications),'undefined');
    const dialog = page.locator('dialog');
    const nav = name => page.locator('.mobile-nav').getByRole('button',{name,exact:true}).click();
    const getState = () => page.evaluate(() => JSON.parse(localStorage.getItem('saku-harian-v1')));
    assert.equal(await page.locator('.mobile-nav').getByRole('button',{name:'Akun',exact:true}).count(),0);
    assert.equal(await page.locator('.mobile-nav').getByRole('button',{name:'Grafik',exact:true}).count(),1);
    await page.getByRole('button',{name:'Mulai dari nol'}).click();
    assert.deepEqual((await getState()).accounts,[]);
    await nav('Transaksi');
    async function addTx(type,merchant,amount) {
      await page.locator('.mobile-fab').click();
      assert.equal(await dialog.locator('form').getAttribute('data-form'),'category-picker');
      assert.equal(await dialog.locator('[data-action=picker-type][data-value=transfer]').count(),0);
      if(type==='income') await dialog.locator('[data-action=picker-type][data-value=income]').click();
      await dialog.locator('[data-action=pick-category][data-id=auto]').click();
      assert.equal(await dialog.locator('[name=type]').inputValue(),type);
      assert.equal(await dialog.locator('[name=accountId]').count(),0);
      assert.equal(await dialog.locator('[name=destinationAccountId]').count(),0);
      await dialog.locator('[name=amount]').fill(String(amount));
      await dialog.locator('[name=merchant]').fill(merchant);
      await dialog.getByRole('button',{name:'Simpan transaksi'}).click();
      await dialog.waitFor({state:'hidden'});
    }
    await addTx('expense','Sarapan',15000);
    await addTx('expense','Indomaret',45000);
    await addTx('income','Gaji',200000);
    let state = await getState();
    assert.equal(state.transactions.length,3);assert.ok(state.transactions.every(t=>t.accountId===''));
    await nav('Grafik');
    assert.match(await page.locator('.graph-donut-center').textContent(),/60\.000/);
    assert.equal(await page.locator('.graph-donut svg circle').count(),3); // track plus two slices
    assert.match(await page.locator('.graph-legend').textContent(),/Belanja/);
    assert.match(await page.locator('.graph-legend').textContent(),/75,00%/);
    assert.match(await page.locator('.graph-legend').textContent(),/25,00%/);
    assert.equal(await page.locator('.graph-category').count(),2);
    if (process.env.SAKU_GRAPH_SCREENSHOT) await page.screenshot({path:process.env.SAKU_GRAPH_SCREENSHOT,fullPage:true});
    await page.getByRole('button',{name:'Pemasukan',exact:true}).click();
    assert.match(await page.locator('.graph-donut-center').textContent(),/200\.000/);
    assert.match(await page.locator('.graph-legend').textContent(),/100,00%/);
    await page.getByRole('button',{name:'Pengeluaran',exact:true}).click();
    const currentMonth = await page.locator('[data-graph-month]').inputValue();
    await page.getByRole('button',{name:'Bulan sebelumnya'}).click();
    assert.match(await page.locator('.graph-empty').textContent(),/Belum ada data/);
    await page.getByRole('button',{name:'Bulan berikutnya'}).click();
    assert.equal(await page.locator('[data-graph-month]').inputValue(),currentMonth);
    assert.match(await page.locator('.graph-donut-center').textContent(),/60\.000/);
    await page.locator('[data-graph-month]').fill('2020-04');
    assert.match(await page.locator('.graph-empty').textContent(),/Belum ada data/);
    await page.locator('[data-graph-month]').fill(currentMonth);
    assert.match(await page.locator('.graph-donut-center').textContent(),/60\.000/);
    // Graph remains readable when the user changes both theme and accent.
    await page.getByRole('button',{name:'Setelan'}).click();
    await dialog.getByRole('button',{name:'Gelap',exact:true}).click();
    await dialog.getByRole('button',{name:'Mint'}).click();
    await dialog.getByRole('button',{name:'Tutup',exact:true}).last().click();
    assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
    assert.equal(await page.locator('html').getAttribute('data-palette'),'mint');
    assert.match(await page.locator('.graph-legend').textContent(),/75,00%/);
    if (process.env.SAKU_GRAPH_DARK_SCREENSHOT) await page.screenshot({path:process.env.SAKU_GRAPH_DARK_SCREENSHOT,fullPage:true});
    for (const width of [320,360,390,420]) {
      await page.setViewportSize({width,height:844});
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`graph overflow at ${width}px`);
      assert.ok(await page.locator('.graph-card').evaluate(el=>el.scrollWidth<=el.clientWidth),`card overflow at ${width}px`);
    }
    await page.setViewportSize({width:390,height:844});
    await nav('Ringkasan');
    await page.locator('.mobile-fab').click();
    await dialog.getByRole('button',{name:'Scan QRIS'}).click();
    const png = await QRCode.toBuffer(sampleQris(),{width:600,margin:4});
    await dialog.locator('#qr-image').setInputFiles({name:'qris.png',mimeType:'image/png',buffer:png});
    await dialog.getByText('CRC VALID · QRIS').waitFor({timeout:20000});
    assert.equal(await dialog.locator('#qr-account').count(),0);
    await dialog.getByRole('button',{name:'Simpan pending'}).click();
    await dialog.waitFor({state:'hidden'});
    state = await getState();assert.equal(state.transactions.length,4);assert.equal(state.transactions[3].status,'pending');assert.equal(state.transactions[3].accountId,'');
    await nav('Grafik');assert.match(await page.locator('.graph-donut-center').textContent(),/60\.000/);
    await nav('Transaksi');
    await page.getByRole('button',{name:'Setelan'}).click();
    await dialog.getByRole('button',{name:'Impor CSV'}).click();
    assert.equal(await dialog.locator('[name=fallbackAccountId]').count(),0);
    const date=await page.evaluate(()=>{const d=new Date(),p=n=>String(n).padStart(2,'0');return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`});
    const csv=`tanggal,jenis,jumlah,merchant,akun,status\n${date},pengeluaran,28000,KOPI TUKU,Unknown,confirmed\n${date},transfer,9999,Transfer,BCA,confirmed\n${date},pengeluaran,9999,Belum bayar,BCA,pending`;
    await dialog.locator('input[type=file]').setInputFiles({name:'mutasi.csv',mimeType:'text/csv',buffer:Buffer.from(csv)});
    await dialog.getByRole('button',{name:'Tinjau file'}).click();
    await dialog.getByRole('heading',{name:'Periksa hasil impor'}).waitFor();
    assert.match(await dialog.textContent(),/2 baris dilewati/);
    await dialog.getByRole('button',{name:'Impor 1 baris'}).click();
    await dialog.waitFor({state:'hidden'});
    state = await getState();assert.equal(state.transactions.length,4);assert.equal(state.transactions[3].status,'confirmed');
    assert.deepEqual(state.transactions[3].sources.slice().sort(),['import','qris_scan']);
    await nav('Grafik');assert.match(await page.locator('.graph-donut-center').textContent(),/88\.000/);
    await nav('Anggaran');
    await page.locator('[data-action=new-budget]').first().click();
    await dialog.locator('[name=categoryId]').selectOption('food');
    await dialog.locator('[name=amount]').fill('500000');
    await dialog.getByRole('button',{name:'Simpan anggaran'}).click();
    assert.equal((await getState()).budgets.food,500000);
    await nav('Grafik');
    await page.locator('[data-action=graph-tab][data-value=reports]').click();
    await page.getByRole('button',{name:'Ekspor CSV'}).click();
    await page.getByRole('button',{name:'Cetak / PDF'}).click();
    assert.equal(await page.evaluate(() => window.__printCount),1);
    assert.equal((await page.evaluate(() => window.__exports[0])).type,'text/csv');
    await page.getByRole('button',{name:'Setelan'}).click();
    await dialog.getByRole('button',{name:'Cadangkan JSON'}).click();
    const backup = await page.evaluate(() => window.__exports.find(x => x.type === 'application/json'));
    assert.equal(JSON.parse(backup.text).transactions.length,4);assert.deepEqual(JSON.parse(backup.text).accounts,[]);
    await dialog.getByRole('button',{name:'Pulihkan JSON'}).click();
    const input = dialog.locator('input[type=file]');
    await input.setInputFiles({name:'rusak.json',mimeType:'application/json',buffer:Buffer.from('{"version":1,"accounts":"invalid"}')});
    await dialog.getByRole('button',{name:'Pulihkan data'}).click();
    await dialog.locator('.form-error.visible').waitFor();assert.equal((await getState()).transactions.length,4);
    await input.setInputFiles({name:'saku.json',mimeType:'application/json',buffer:Buffer.from(backup.text)});
    await dialog.getByRole('button',{name:'Pulihkan data'}).click();
    await dialog.waitFor({state:'hidden'});
    await page.reload({waitUntil:'domcontentloaded'});
    assert.equal((await getState()).transactions.length,4);
    await page.evaluate(() => window.handleAndroidBack());assert.equal(await page.evaluate(() => window.__exitCount),1);
    assert.deepEqual(errors,[]);
    console.log('PASS: accountless manual/QR/CSV flows, monthly chart, responsive layout, budget, export, backup/restore and Android back with a mock bridge');
  } finally {await browser.close();}
})().catch(e => {console.error(e);process.exit(1)});
