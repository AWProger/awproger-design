const {verify}=require('../scripts/scene-memory.cjs'), assert=require('node:assert/strict');
(async()=>{
 const b=await require('playwright').chromium.launch();
 try{
  for(const broken of [false,true]){
   const page=await b.newPage();
   await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:`<button aria-pressed="false">Фон</button><div style="opacity:0"></div><script>
    const btn=document.querySelector("button");
    function paint(on){btn.setAttribute('aria-pressed',String(on));document.querySelector('div').style.opacity=on?'1':'0'}
    paint(localStorage.sky==='1');
    btn.onclick=()=>{const on=btn.getAttribute('aria-pressed')!=='true';paint(on);if(!${broken})localStorage.sky=on?'1':'0'};
   </script>`}));
   const run=()=>verify(page,'https://scene.invalid/','/second','button','div');
   if(broken)await assert.rejects(run,/Timeout/);else assert.equal((await run()).length,7);
   await page.close();
  }
  console.log('PASS restored scene, reset, detected lost choice');
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
