const {compare,transition}=require('../scripts/scene.cjs'),assert=require('node:assert/strict');
(async()=>{
 const browser=await require('playwright').chromium.launch();
 try{
  const page=await browser.newPage({viewport:{width:390,height:700},reducedMotion:'reduce'});
  for(const full of [false,true]){
   await page.setContent('<style>body{margin:0;height:340vh;background:#102030}.on '+(full?'main':'header')+'{background:#567abc}header{height:90vh}main{height:100%}</style><main><header><button aria-pressed="false" onclick="this.setAttribute(\'aria-pressed\',document.body.classList.toggle(\'on\'))">Фон</button></header></main>');
   const r=await compare(page,'button');
   assert.equal(r.pass,full);
   assert.ok(r.result[0].changed>.5);
   console.log(full?'PASS whole page':'PASS detected hero-only switch',r.result);
  }
  await page.setContent(`<style>div{opacity:0;transition:opacity 1s ease}button[aria-pressed=true]+div{opacity:1}</style><button aria-pressed="false" onclick="this.ariaPressed=String(this.ariaPressed!=='true')">Фон</button><div>Сияние</div>`);
  assert.ok((await transition(page,'button','div')).pass);
  await page.addStyleTag({content:'div{transition:none}'});
  assert.ok(!(await transition(page,'button','div')).pass);
  console.log('PASS smooth reversal and detected abrupt switch');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
