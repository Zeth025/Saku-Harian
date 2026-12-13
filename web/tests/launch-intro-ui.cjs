const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
(async()=>{
 const b=await chromium.launch({args:['--no-sandbox']});
 const url='file://'+path.resolve(__dirname,'../../android/app/src/main/assets/index.html');
 try{
  const p=await b.newPage({reducedMotion:'no-preference'});
  await p.goto(url,{waitUntil:'domcontentloaded'});
  const intro=p.locator('.launch-intro');
  assert.equal(await intro.count(),1);
  assert.equal(await intro.getAttribute('aria-hidden'),'true');
  assert.equal(await intro.evaluate(e=>getComputedStyle(e).pointerEvents),'none');
  assert.equal(await p.locator('.planning-primary').count(),1);
  await intro.waitFor({state:'detached',timeout:2000});
  await p.reload();assert.equal(await intro.count(),0);
  const reduced=await b.newPage({reducedMotion:'reduce'});
  await reduced.goto(url);assert.equal(await reduced.locator('.launch-intro').count(),0);
  assert.equal(await reduced.locator('.planning-primary').count(),1);
 } finally {await b.close();}
 console.log('PASS: cold launch logo, nonblocking render, reload and reduced motion');
})().catch(e=>{console.error(e);process.exitCode=1});
