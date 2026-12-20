// Use only a known reversible switch in a fresh Playwright context.
const assert=require('node:assert/strict');
async function verify(page,home,other,button,layer){
 const link=new URL(other,home);
 assert.equal(link.origin,new URL(home).origin);
 assert.notEqual(link.pathname,new URL(home).pathname);
 const rows=[];
 const toggle=page.locator(button);
 async function check(name,on,main){
  await page.waitForFunction(({layer,on})=>{
    const el=document.querySelector(layer);
    return el&&Number(getComputedStyle(el).opacity)===(on?1:0);
  },{layer,on},{timeout:5000});
  assert.equal(await page.locator(layer).count(),1,name+' duplicate scene');
  if(main)assert.equal(await toggle.getAttribute('aria-pressed'),String(on),name);
  rows.push({name,on,path:new URL(page.url()).pathname});
 }
 await page.goto(home);
 await check('default',false,true);
 await toggle.press('Enter');
 await page.reload();
 await check('reload during fade',true,true);
 await page.goto(link.href);
 await check('other route',true,false);
 await page.reload();
 await check('other reload',true,false);
 await page.goBack();
 await check('back',true,true);
 await toggle.press('Space');
 await page.reload();
 await check('reset',false,true);
 await page.goto(link.href);
 await check('reset on other route',false,false);
 return rows;
}
module.exports={verify};
if(require.main===module)(async()=>{
 const [home,other,button,layer]=process.argv.slice(2);
 if(!layer)throw Error('scene-memory.cjs HOME_URL OTHER_PATH BUTTON_SELECTOR LAYER_SELECTOR');
 const browser=await require('playwright')[process.env.AW_BROWSER||'chromium'].launch();
 try{
  const page=await browser.newPage({reducedMotion:'no-preference'});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  console.table(await verify(page,home,other,button,layer));
  assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e.message);process.exitCode=1});
