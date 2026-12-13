/* 3 layouts × 3 theme modes × 3 accents, with system light/dark simulated.
   Contrast checks inspect rendered text in Chromium, not a real Android device. */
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
    await page.addInitScript(()=>{
      window.__nativeTheme='light';window.__bars=[];window.__exits=0;
      window.AndroidBridge={getSystemTheme:()=>window.__nativeTheme,setSystemBars:(theme,palette)=>window.__bars.push({theme,palette}),saveFile(){},printPage(){},exitApp(){window.__exits++}};
    });
    await page.goto(url);
    await page.evaluate(()=>{
      const s=JSON.parse(localStorage.getItem('saku-harian-v1')),t={type:'expense',amount:28000,categoryId:'food',date:new Date().toISOString(),source:'manual',status:'confirmed'};
      s.transactions.push({...t,id:'review-contrast',merchant:'Perlu diperiksa',reviewReason:'unusual'});
      localStorage.setItem('saku-harian-v1',JSON.stringify(s));
    });await page.reload();
    const dialog=page.locator('dialog'),html=page.locator('html');
    const nav=name=>page.locator('.mobile-nav').getByRole('button',{name,exact:true}).click();
    const back=()=>page.evaluate(()=>window.handleAndroidBack());
    async function contrast(scope,label){
      // Let the browser resolve inherited color-scheme/styles for the next paint.
      await page.waitForFunction(()=>{const r=document.documentElement;return r.dataset.theme==='dark' ? getComputedStyle(document.body).color==='rgb(242, 241, 234)' : getComputedStyle(document.body).color===(r.dataset.layout==='compact'?'rgb(41, 45, 34)':'rgb(10, 10, 10)')});
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      const failures=await page.evaluate(scope=>{
        const container=scope==='dialog'?document.querySelector('dialog'):document.querySelector('#app');
        const parse=s=>{const a=(s.match(/[\d.]+/g)||[]).map(Number);return [a[0]||0,a[1]||0,a[2]||0,a.length>3?a[3]:1]};
        const blend=(top,bottom)=>top.slice(0,3).map((x,i)=>x*top[3]+bottom[i]*(1-top[3]));
        const bg=el=>{const stack=[];for(let p=el;p;p=p.parentElement){const c=parse(getComputedStyle(p).backgroundColor);if(c[3]>0)stack.push(c)}let color=[255,255,255];for(let i=stack.length-1;i>=0;i--)color=blend(stack[i],color);return color};
        const lum=color=>{const c=color.map(x=>{x/=255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4});return .2126*c[0]+.7152*c[1]+.0722*c[2]};
        const visible=el=>{
          if(el.closest('.sr-only, [aria-hidden=true], [disabled], option'))return false;
          for(let p=el;p;p=p.parentElement){const s=getComputedStyle(p);if(s.display==='none'||s.visibility==='hidden'||Number(s.opacity)<.99)return false}
          return el.getClientRects().length>0;
        };
        const bad=[];
        for(const el of container.querySelectorAll('*')){
          const direct=[...el.childNodes].filter(n=>n.nodeType===Node.TEXT_NODE).map(n=>n.textContent).join('').trim();
          if(!direct || !visible(el))continue;
          const background=bg(el),fg=parse(getComputedStyle(el).color),foreground=blend(fg,background),a=lum(foreground),b=lum(background),ratio=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
          if(ratio<4.5)bad.push({element:el.tagName+'.'+String(el.className||''),text:direct.slice(0,55),ratio:+ratio.toFixed(2),color:getComputedStyle(el).color,bg:background.map(Math.round)});
        }
        return bad;
      },scope);
      assert.deepEqual(failures,[],`${label} low-contrast rendered text: ${JSON.stringify(failures.slice(0,12))}`);
    }
    for(const [layout,layoutLabel] of [['bold','Neo'],['compact','Ghibli'],['web3','Web 3']]){
      for(const [mode,modeLabel] of [['system','Sistem'],['light','Terang'],['dark','Gelap']]){
        for(const [palette,paletteLabel] of [['sun','Kuning'],['sky','Biru'],['mint','Mint']]){
          await page.getByRole('button',{name:'Setelan',exact:true}).click();
          await dialog.getByRole('button',{name:layoutLabel,exact:true}).click();
          await dialog.getByRole('button',{name:modeLabel,exact:true}).click();
          await dialog.getByRole('button',{name:paletteLabel,exact:true}).click();
          assert.equal(await html.getAttribute('data-layout'),layout);
          assert.equal(await html.getAttribute('data-palette'),palette);
          assert.deepEqual(await page.evaluate(()=>{const p=JSON.parse(localStorage.getItem('saku-appearance-v1'));return {layout:p.layout,mode:p.mode,palette:p.palette}}),{layout,mode,palette});
          for(const theme of mode==='system'?['light','dark']:[mode]){
            if(mode==='system')await page.evaluate(t=>{window.__nativeTheme=t;window.sakuSystemThemeChanged(t)},theme);
            assert.equal(await html.getAttribute('data-theme'),theme);
            assert.deepEqual(await page.evaluate(()=>window.__bars.at(-1)),{theme,palette});
            await contrast('dialog',`${layout}/${mode}/${theme}/${palette} settings`);
            await dialog.getByRole('button',{name:'Tutup',exact:true}).last().click();
            for(const [name,selector] of [['Ringkasan',layout!=='bold'?'.compact-summary-header':'.hero'],['Transaksi','.full-list'],['Anggaran','.general-budget'],['Grafik','.graph-card']]){
              await nav(name);assert.equal(await page.locator(selector).count(),1,`${layout}/${theme}/${name}`);
              assert.equal(await page.locator('.mobile-fab').isVisible(),true);assert.equal(await page.locator('.review-bell').isVisible(),true);
              await contrast('page',`${layout}/${mode}/${theme}/${palette}/${name}`);
            }
            await page.locator('[data-action=graph-tab][data-value=reports]').click();
            await contrast('page',`${layout}/${mode}/${theme}/${palette}/Laporan`);
            await page.locator('[data-action=graph-tab][data-value=charts]').click();
            await page.locator('.review-bell').click();assert.match(await page.locator('.content h1').textContent(),/Perlu ditinjau/);
            await contrast('page',`${layout}/${mode}/${theme}/${palette}/Tinjau`);await back();
            assert.equal(await page.locator('.mobile-nav .nav-item.active').getAttribute('data-view'),'charts');
            await page.locator('.mobile-fab').click();assert.equal(await dialog.locator('form').getAttribute('data-form'),'category-picker');
            await page.locator('.mobile-fab').waitFor({state:'hidden'});
            await contrast('dialog',`${layout}/${mode}/${theme}/${palette}/picker`);
            await dialog.locator('[data-action=pick-category][data-id=food-only]').click();
            await contrast('dialog',`${layout}/${mode}/${theme}/${palette}/form`);
            await back();assert.equal(await dialog.locator('form').getAttribute('data-form'),'category-picker');
            await dialog.locator('[data-action=create-category]').click();
            await contrast('dialog',`${layout}/${mode}/${theme}/${palette}/category editor`);
            await back();assert.equal(await dialog.locator('form').getAttribute('data-form'),'category-picker');
            assert.equal(await dialog.locator('[data-action=scan]').count(),0);await back();
            if(mode==='system' && theme==='light')await page.getByRole('button',{name:'Setelan',exact:true}).click();
          }
        }
      }
    }
    await page.reload();assert.equal(await html.getAttribute('data-layout'),'web3');assert.equal(await html.getAttribute('data-theme'),'dark');assert.equal(await html.getAttribute('data-palette'),'mint');
    assert.deepEqual(errors,[]);
    console.log('PASS: all three layouts × system/light/dark × three accents (including both system themes), four pages, contrast, FAB/review and native bars');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
