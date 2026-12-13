const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
(async()=>{
  const browser=await chromium.launch({args:['--no-sandbox']});
  try {
    const page=await browser.newPage({viewport:{width:320,height:800},isMobile:true,hasTouch:true});
    await page.addInitScript(()=>{window.notes=0;window.AudioContext=class{currentTime=0;destination={};resume(){return Promise.resolve()}createOscillator(){return {frequency:{},connect:g=>g,disconnect(){},start(){window.notes++},stop(){}}}createGain(){return {gain:{setValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){}}}}});
    await page.goto('file://'+path.resolve(__dirname,'../../android/app/src/main/assets/index.html'));
    const nav=page.locator('.mobile-nav'), gear=nav.getByRole('button',{name:'Setelan'}), dialog=page.locator('dialog');
    const close=()=>dialog.getByRole('button',{name:'Tutup',exact:true}).last().click();
    for (const label of ['01 / INK','02 / MOSS','03 / PIXEL']) {
      await gear.tap(); await dialog.getByRole('button',{name:label,exact:true}).tap(); await close();
      for (const id of ['food-only','drinks'])assert.equal(await page.locator(`.content [data-category="${id}"]`).count(),1);
      assert.equal(await page.locator('.content [data-category="food"],.review-bell,[data-view="review"]').count(),0);
      const b=await nav.locator('.mobile-fab').boundingBox(); assert.ok(Math.abs(b.x+b.width/2-160)<=2);
      const gearBox=await gear.boundingBox(), chartBox=await nav.locator('[data-view=charts]').boundingBox();assert.ok(gearBox.x>=chartBox.x+chartBox.width-1);
      if(label!=='01 / INK') {
        const before=await page.evaluate(()=>window.notes);
        await page.locator('.theme-scene [data-action=play-mascot]').tap();
        await page.waitForFunction(before=>window.notes===before+2,before);
      }
    }
    await nav.locator('[data-view=transactions]').tap();
    assert.equal(await nav.locator('.tab-icon-pop[aria-current=page]').count(),1);
    assert.equal(await nav.locator('[data-view=dashboard] svg').getAttribute('fill'),'none');
    const before=await page.evaluate(()=>window.notes);
    await nav.locator('.mobile-fab').tap();await dialog.locator('[data-action=pick-category][data-id=drinks]').tap();
    await dialog.locator('[name=merchant]').fill('Es teh');await dialog.locator('[name=amount]').fill('7500');
    await dialog.getByRole('button',{name:'Simpan transaksi'}).tap();
    await page.waitForFunction(before=>window.notes===before+2,before);
    await gear.tap();await dialog.locator('[data-action=toggle-sound]').tap();await close();await page.reload();
    await gear.tap();assert.equal(await dialog.locator('[data-action=toggle-sound]').getAttribute('aria-pressed'),'false');
    console.log('PASS: split summary, bottom settings, no review shortcuts, tab transform, sound triggers and mute');
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
