// Lab smoke, no network, no claim of field metrics.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
(async()=>{
 const browser=await chromium.launch({channel:'chrome'});
 try{
 const page=await browser.newPage({viewport:{width:390,height:700}});
 const url=pathToFileURL(path.join(__dirname,'../components/index.html')).href;
 const delayed=r=>setTimeout(()=>r.continue(),800);
 await page.route('**/motion.js',delayed);
 await page.goto(url,{waitUntil:'commit'});
 await page.locator('#query').fill('дюн');
 await page.waitForLoadState('load');
 assert.equal(await page.locator('article:visible').count(),1);
 await page.unroute('**/motion.js');
 await page.route('**/motion.js',r=>r.abort());
 await page.reload();
 await page.locator('[data-format=PNG] button').click();
 assert.equal(await page.locator('#total').textContent(),'80 ₽');
 await page.unroute('**/motion.js');
 await page.reload();
 const lab=[];
 for(const enabled of [false,true,false,true,false,true]){
   await page.evaluate(on=>window.AWMotion.enable(on),enabled);
   const sample=await page.evaluate(async()=>{
     const start=performance.now(), times=[];
     let last=start;
     for(let i=0;i<75;i++){
       const t=await new Promise(requestAnimationFrame);
       if(i>1)times.push(t-last);
       last=t;
       scrollTo(0,Math.round((1-Math.cos(i*Math.PI/37))*340));
     }
     times.sort((a,b)=>a-b);
     return {p95:+times[Math.floor(times.length*.95)].toFixed(2),max:+times.at(-1).toFixed(2),dom:document.querySelectorAll('*').length};
   });
   lab.push({enabled,...sample});
 }
 console.log('PASS delayed/missing decorative resource',JSON.stringify(lab));
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
