'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');

// Heuristics collect candidates only. Never store text or rewrite the inspected page.
function scan({components={},palette=[],phrases=[],brand=[]}){
 const visible=e=>e.getClientRects().length && getComputedStyle(e).visibility==='visible' && e.offsetWidth && e.offsetHeight;
 const find=q=>Array.from(document.querySelectorAll(q)).filter(visible);
 const label=e=>{
  const a=[];
  while(e && e!==document.body){
   a.unshift(e.localName+':nth-child('+(Array.from(e.parentNode.children).indexOf(e)+1)+')');
   e=e.parentElement;
  }
  return 'body'+(a.length?'>'+a.join('>'):'');
 };
 const flags=[],parts=[],radii=new Map(),colors=new Set();
 const flag=(rule,e,value)=>flags.push({rule,at:label(e),value});
 const normal=t=>t.toLowerCase().replace(/\s+/g,' ').trim();
 const samples=['innovative solution','unlock the power','революционное решение','новый уровень',...phrases].map(normal);
 const probe=document.createElement('canvas').getContext('2d');
 function color(x){probe.fillStyle=x;return probe.fillStyle}
 const allowed=new Set(palette.map(x=>{assertColor(x);return color(x)}));
 function assertColor(x){if(!CSS.supports('color',x))throw Error('Invalid palette color')}
 for(const e of find('body *')){
  const s=getComputedStyle(e),t=e.matches('p,h1,h2,h3,button,a,blockquote,li,span,strong,small,div:not(:has(*))')?normal(e.innerText||''):'';
  const shape=[...e.children].filter(visible).map(c=>c.localName+'('+[...c.children].map(x=>x.localName).join(',')+')');
  if(shape.length>=3 && e.matches('main,section,div,ul,ol')){ const counts=new Map();for(const item of shape)if(!item.endsWith('()'))counts.set(item,(counts.get(item)||0)+1);for(const count of counts.values())if(count>=3)flag('repeated-blocks',e,count); }
  if(/gradient/.test(s.backgroundImage)||s.backdropFilter!=='none'||s.boxShadow!=='none')flag('effect',e);
  if(e.matches('[aria-hidden=true],img[alt=""],canvas') && e.offsetWidth*e.offsetHeight>innerWidth*innerHeight*.12)flag('decoration',e);
  if(e.matches('h1,h2') && (parseFloat(s.fontSize)>Math.min(80,innerWidth*.14)||e.offsetHeight>innerHeight*.45))flag('title-scale',e);
  if(Math.max(parseFloat(s.marginTop),parseFloat(s.paddingTop),parseFloat(s.paddingBottom))>innerHeight*.2)flag('gap',e);
  if(e.matches('h1,h2,h3') && e.previousElementSibling?.innerText?.trim().length<40)flag('eyebrow',e);
  if(t){
   if(samples.some(x=>x&&t.includes(x)))flag('generic-copy',e);
   if(e.matches('blockquote')||/\d[\d., ]*(%|\+|тыс|млн|★|million|users)/i.test(t))flag('verify-claim',e);
  }
  if(parseFloat(s.borderTopLeftRadius)>0){
   const r=s.borderTopLeftRadius;
   if(!radii.has(r))radii.set(r,new Set());
   radii.get(r).add(e.localName);
  }
  for(const c of [s.color,s.backgroundColor,...(parseFloat(s.borderTopWidth)?[s.borderTopColor]:[])])
   if(c!=='rgba(0, 0, 0, 0)' && allowed.size && !allowed.has(color(c)))colors.add(c);
 }
 for(const [radius,tags] of radii)if(tags.size>=3)flag('same-radius',document.body,{radius,tags:[...tags]});
 const headings=find('h1,h2,h3').map(e=>normal(e.innerText));
 if(brand.length && !headings.some(t=>brand.some(b=>t.includes(normal(b)))))flag('brand-check',document.body);
 for(const [name,q] of Object.entries(components))for(const e of find(q)){
  const s=getComputedStyle(e);
  parts.push({name,at:label(e),height:e.offsetHeight,padding:s.padding,margin:s.margin,radius:s.borderRadius,gap:s.gap,font:s.fontSize});
 }
 const layout=find('main > *,body > header,body > footer').map(e=>[e.localName,...Array.from(e.children).map(c=>c.localName)].join('/'));
 return {flags,parts,colors:[...colors],layout,scheme:getComputedStyle(document.documentElement).colorScheme};
}

// Decode in a separate blank document so a site's CSP does not alter the comparison.
async function pixels({images,ink}){
 const canvas=document.createElement('canvas');
 async function decode(src){
  const img=new Image();img.src='data:image/png;base64,'+src;await img.decode();
  canvas.width=img.width;canvas.height=img.height;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0);
  return ctx.getImageData(0,0,img.width,img.height);
 }
 const a=await decode(images[0]);
 if(ink){
  function lum(channels){
   const [r,g,b]=channels.map(c=>c/255).map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4);
   return .2126*r+.7152*g+.0722*b;
  }
  const fg=lum(ink);let min=Infinity;
  for(let i=0;i<a.data.length;i+=4){
   const bg=lum([...a.data.subarray(i,i+3)]);
   min=Math.min(min,(Math.max(fg,bg)+.05)/(Math.min(fg,bg)+.05));
  }
  return min;
 }
 const b=await decode(images[1]);
 if(a.width!==b.width||a.height!==b.height)return {resized:true,from:[a.width,a.height],to:[b.width,b.height]};
 let count=0;
 for(let i=0;i<a.data.length;i+=4)
  if(Math.max(...[0,1,2].map(d=>Math.abs(a.data[i+d]-b.data[i+d])))>16)count++;
 return {changed:count/(a.width*a.height)};
}

async function run(cfg,dir,base){
 assert(cfg.pages?.length && dir,'Expected pages and new output folder');
 fs.mkdirSync(dir);
 const browser=await chromium.launch();
 try{
  const decoder=await browser.newPage(),rows=[],review=[];
  for(const width of cfg.widths||[320,390,768,1024,1440,1920])for(const theme of ['light','dark']){
   const groups=new Map(),templates=new Map();
   for(const entry of cfg.pages){
    const {id,regions={},text={}}=entry;
    assert(/^[a-z0-9_-]+$/i.test(id)&&typeof id==='string'&&Object.keys(regions).length,'Use a page id and named regions');
    const raw=entry[theme]||entry.url;
    const url=/^https?:|^file:/i.test(raw)?raw:pathToFileURL(path.resolve(raw)).href;
    const page=await browser.newPage({viewport:{width,height:cfg.height||900},colorScheme:theme,serviceWorkers:'block'});
    page.setDefaultTimeout(10000);
    try{
     const response=await page.goto(url,{waitUntil:'load'});
     if(response&&!response.ok())throw Error('HTTP '+response.status());
     await page.evaluate(()=>document.fonts.ready.then(()=>true));
     const data=await page.evaluate(scan,{components:cfg.components,palette:cfg.palette?.[theme],phrases:cfg.phrases,brand:cfg.brand});
     const row={id,width,theme,...data,regions:[],text:[]};rows.push(row);
     const key=data.layout.join('|');
     if(data.layout.length>=2 && templates.has(key))review.push({rule:'same-layout',theme,width,pages:[templates.get(key),id]});
     templates.set(key,id);
     for(const {name,at,...style} of data.parts){
      const signature=JSON.stringify(style);
      if(!groups.has(name))groups.set(name,new Map());
      const variants=groups.get(name);
      if(!variants.has(signature))variants.set(signature,[]);
      variants.get(signature).push({id,at});
     }
     for(const [name,q] of Object.entries(regions)){
      const file=[id,width,theme,name].join('.')+'.png';
      assert(/^[a-z0-9_-]+$/i.test(name)&&!fs.existsSync(path.join(dir,file)));
      const shot=await page.locator(q).screenshot({path:path.join(dir,file)});
      const old=base&&path.join(base,file);
      const diff=!base?null:!fs.existsSync(old)?{missing:true}:await decoder.evaluate(pixels,{images:[fs.readFileSync(old,'base64'),shot.toString('base64')]});
      row.regions.push({name,q,file,diff});
     }
     for(const [name,q] of Object.entries(text)){
      const el=page.locator(q);
      const ink=await el.evaluate(e=>{
       const s=getComputedStyle(e);
       if(e.childElementCount||!e.textContent.trim()||s.webkitTextFillColor!==s.color)return null;
       for(let n=e;n;n=n.parentElement){
        const cs=getComputedStyle(n);
        if(+cs.opacity!==1||cs.filter!=='none'||cs.mixBlendMode!=='normal')return null;
       }
       return s.color.match(/^rgb\((\d+), (\d+), (\d+)\)$/)?.slice(1).map(Number)||null;
      });
      if(!ink){row.text.push({name,q,manual:true});continue}
      const style=await el.getAttribute('style'),ratios=[];
      try{
       await el.evaluate(e=>e.style.setProperty('-webkit-text-fill-color','transparent','important'));
       if(!await el.evaluate(e=>getComputedStyle(e).webkitTextFillColor==='rgba(0, 0, 0, 0)'))throw Error('Text probe unavailable');
       for(let i=0;i<5;i++){
        if(i)await page.waitForTimeout(cfg.interval||160);
        const bg=await el.screenshot();
        ratios.push(await decoder.evaluate(pixels,{images:[bg.toString('base64')],ink}));
       }
      }finally{await el.evaluate((e,s)=>s===null?e.removeAttribute('style'):e.setAttribute('style',s),style)}
      row.text.push({name,q,ratios,min:Math.min(...ratios)});
     }
    }finally{await page.close()}
   }
   for(const [name,variants] of groups)if(variants.size>1)
    review.push({rule:'component-drift',name,width,theme,variants:[...variants].map(([style,locations])=>({style:JSON.parse(style),locations}))});
  }
  const result={browser:browser.version(),rows,review};
  fs.writeFileSync(path.join(dir,'inspect.json'),JSON.stringify(result,null,2));
  return result;
 }finally{await browser.close()}
}
module.exports={run};
if(require.main===module){
 const [file,out,base]=process.argv.slice(2);
 run(JSON.parse(fs.readFileSync(file,'utf8')),out,base).catch(e=>{console.error(e.message);process.exitCode=1});
}
