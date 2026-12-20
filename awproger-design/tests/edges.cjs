const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
(async()=>{
 const chrome=await chromium.launch({channel:'chrome'});
 try {
 const page=await chrome.newPage({viewport:{width:320,height:568},hasTouch:true,reducedMotion:'reduce'});
 page.setDefaultTimeout(4500);
 const open=()=>page.goto(pathToFileURL(path.join(__dirname,'../components/index.html')).href);
 await open();
 await page.locator('aside summary').tap();
 for(const target of ['shop','stats']){
  await page.locator('aside a[href="#'+target+'"]').tap();
  assert.equal(new URL(page.url()).hash,'#'+target);
 }
 await page.evaluate(()=>{
   document.querySelector('h1').textContent='Длинное русское название раздела для предварительной проверки адаптивности';
   document.querySelector('article h3').textContent='СверхширокоформатнаяПанорама'.repeat(3);
   document.querySelector('article button').textContent='Добавить выбранную обложку в корзину';
 });
 for(const width of [320,389,391,703,704,705,991,992,993,1366]){
   await page.setViewportSize({width,height:680});
   const delta=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
   assert(delta<=1,'long text overflow '+width+' '+delta);
 }
 await page.setViewportSize({width:390,height:844});
 await page.addStyleTag({content:'html{font-size:200%} body.aw{font-family:system-ui}'});
 const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
 assert(overflow<=1,'large font overflow '+overflow);
 await open();
 for(const n of [1,10,1000]){
  await page.evaluate(count=>{
    const body=document.querySelector('tbody'), row=body.rows[0].cloneNode(true);
    body.replaceChildren();
    const rows=document.createDocumentFragment();
    for(let i=1;i<=count;i++){
      const copy=row.cloneNode(true);
      copy.querySelector('th').textContent=i===2?'':'Обложка '+i;
      rows.appendChild(copy);
    }
    body.appendChild(rows);
  },n);
  const last=page.locator('tbody tr').last();
  await last.scrollIntoViewIfNeeded();
  assert((await last.innerText()).includes('Обложка '+n));
  assert(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth<=1));
 }
 console.log('PASS phone menu, long Russian labels, breakpoint edges, 200% CSS font proxy, 1/10/1000 fixture rows');
 } finally {await chrome.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
