// Run on an authorized decorative switch only. Never infer a click from button text.
const fs=require('node:fs'), path=require('node:path');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');

async function compare(page,selector,folder){
 const button=page.locator(selector);
 assert.equal(await button.count(),1,'Expected a single background toggle');
 assert.equal(await button.getAttribute('aria-pressed'),'false','Start from the default scene');
 const shots=[];
 async function sample(label){
  const frames=[];
  for(const [i,fraction] of [0,.5,1].entries()){
   const info=await page.evaluate(f=>{
    const max=document.documentElement.scrollHeight-innerHeight;
    scrollTo({top:max*f,behavior:'instant'});
    return {max,y:scrollY};
   },fraction);
   assert.ok(info.max>80,'Page too short to assess coverage');
   await page.waitForTimeout(250);
   const file=label+'-'+i+'.png';
   const buffer=await page.screenshot({path:folder?path.join(folder,file):undefined});
   frames.push(buffer.toString('base64'));
   shots.push({file,...info});
  }
  await page.evaluate(()=>scrollTo({top:0,behavior:'instant'}));
  return frames;
 }
 const a=await sample('default');
 await button.press('Enter');
 assert.equal(await button.getAttribute('aria-pressed'),'true');
 const b=await sample('alternate');
 await button.press('Space');
 assert.equal(await button.getAttribute('aria-pressed'),'false');
 const restored=await sample('restored');
 const result=await page.evaluate(async sets=>{
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true});
  const get=async data=>{
   const img=new Image();img.src='data:image/png;base64,'+data;await img.decode();
   canvas.width=img.width;canvas.height=img.height;ctx.drawImage(img,0,0);
   return ctx.getImageData(0,0,img.width,img.height).data;
  };
  const rows=[];
  for(let j=0;j<3;j++){
   const [a,b,c]=await Promise.all(sets.map(set=>get(set[j])));
   let n=0,changed=0,drift=0;
   const w=canvas.width,h=canvas.height;
   for(let y=Math.floor(h*.16);y<h;y+=2)for(let x=0;x<w;x+=2){
    if(x>w*.04&&x<w*.96)continue;
    const i=(y*w+x)*4;
    const delta=p=>Math.max(...[0,1,2].map(k=>Math.abs(a[i+k]-p[i+k])));
    n++;if(delta(b)>10)changed++;if(delta(c)>10)drift++;
   }
   rows.push({position:['top','middle','bottom'][j],changed:changed/n,drift:drift/n});
  }
  return rows;
 },[a,b,restored]);
 return {shots,result,pass:result.every(r=>r.changed>.12&&r.changed>r.drift+.08&&r.drift<.08)
  &&shots.every((s,i)=>Math.abs(s.y-shots[i%3].y)<=2)};
}
async function transition(page,selector,layer,duration=1000){
 const button=page.locator(selector);
 assert.equal(await button.getAttribute('aria-pressed'),'false');
 await page.emulateMedia({reducedMotion:'no-preference'});
 const sample=()=>page.locator(layer).evaluate(el=>Number(getComputedStyle(el).opacity));
 const delay=ms=>page.waitForTimeout(ms);
 const base=await sample();
 await button.press('Enter');
 await delay(duration*.38);
 const rising=await sample();
 await button.press('Enter');
 await delay(duration*.16);
 const reversing=await sample();
 await button.press('Enter');
 await delay(duration+180);
 const end=await sample();
 await button.press('Space');
 await delay(duration+180);
 const back=await sample();
 await page.emulateMedia({reducedMotion:'reduce'});
 return {base,rising,reversing,end,back,pass:base<.02&&rising>.02&&rising<.98&&reversing<rising&&end>.98&&back<.02};
}
module.exports={compare,transition};
if(require.main===module)(async()=>{
 const [target,selector,out,width='1440',theme='dark',layer]=process.argv.slice(2);
 if(!out||!selector||!target||!['light','dark'].includes(theme))throw Error('scene.cjs URL_OR_HTML SELECTOR NEW_DIR [WIDTH] [dark|light] [NEW_LAYER]');
 fs.mkdirSync(out);
 const browser=await require('playwright')[process.env.AW_BROWSER||'chromium'].launch();
 try{
  const page=await browser.newPage({viewport:{width:Number(width),height:850},reducedMotion:'reduce',colorScheme:theme});
  await page.goto(/^https?:/.test(target)?target:pathToFileURL(path.resolve(target)).href);
  await page.evaluate(()=>document.fonts.ready);
  const fade=layer?await transition(page,selector,layer):null;
  const data=await compare(page,selector,out);
  if(fade){data.fade=fade;data.pass=data.pass&&fade.pass;console.log(fade)}
  fs.writeFileSync(path.join(out,'scene.json'),JSON.stringify(data,null,2));
  console.table(data.result);
  if(!data.pass)process.exitCode=1;
 }finally{await browser.close()}
})().catch(e=>{console.error(e.message);process.exitCode=1});
