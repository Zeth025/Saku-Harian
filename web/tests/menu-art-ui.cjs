const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
(async()=>{
 const b=await chromium.launch({args:['--no-sandbox']});
 try{for(const [layout,theme] of [['compact','moss'],['web3','pixel'],['bold','ink']]){
  const p=await b.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'no-preference'});
  await p.addInitScript(layout=>{localStorage.setItem('saku-appearance-v1',JSON.stringify({layout,mode:'dark'}));window.notes=0;window.AudioContext=class{currentTime=0;destination={};resume(){return Promise.resolve()}createOscillator(){return {frequency:{},connect:g=>g,disconnect(){},start(){window.notes++},stop(){}}}createGain(){return {gain:{setValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){}}}}},layout);
  await p.goto('file://'+path.resolve(__dirname,'../../android/app/src/main/assets/index.html'));
  const nav=n=>p.locator('.mobile-nav').getByRole('button',{name:n,exact:true}).tap();
  const labels=new Set();
  for(const name of ['Transaksi','Anggaran','Grafik','Laporan','Setelan']){
   if(name==='Laporan')await p.locator('[data-action=graph-tab][data-value=reports]').tap();else await nav(name);
   const scope=name==='Setelan'?p.locator('dialog'):p.locator('.content');
   const art=scope.locator('.menu-art:visible');
   assert.equal(await art.count(),theme?1:0,`${layout}/${name}`);
   if(!theme)continue;
   assert.ok((await art.boundingBox()).height<=140);
   labels.add(await art.getAttribute('aria-label'));
   const object=art.locator('.menu-art-object'), notes=await p.evaluate(()=>window.notes);
   await art.tap();assert.equal(await object.evaluate(e=>e.getAnimations().length),1);
   await p.waitForFunction(n=>window.notes===n+(document.documentElement.dataset.layout==='bold'?1:2),notes);
   await p.emulateMedia({reducedMotion:'reduce'});
   await object.evaluate(e=>e.getAnimations().forEach(a=>a.cancel()));
   await art.tap();assert.equal(await object.evaluate(e=>e.getAnimations().length),0);
   await p.emulateMedia({reducedMotion:'no-preference'});
  }
  if(theme)assert.equal(labels.size,5);
  await p.close();
 }}finally{await b.close()}
 console.log('PASS: distinct menu illustrations, sound and reduced motion in INK/MOSS/PIXEL');
})().catch(e=>{console.error(e);process.exitCode=1});
