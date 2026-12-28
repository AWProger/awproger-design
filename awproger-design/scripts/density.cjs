'use strict';
// Screen geometry is sampled at the current scroll position. No clicks or writes.
const assert=require('node:assert/strict');

async function measure(page,config){
 assert(config?.items,'Set items to a selector for equivalent units of useful content');
 return page.evaluate(async cfg=>{
  await document.fonts.ready;
  const width=innerWidth,height=innerHeight,area=width*height,issues=[];
  const round=n=>Math.round(n*100)/100;
  const rect=e=>e.getBoundingClientRect();
  const shown=e=>rect(e).width>0&&rect(e).height>0&&getComputedStyle(e).visibility==='visible'&&
    (!e.checkVisibility||e.checkVisibility({opacityProperty:true,visibilityProperty:true}));
  const select=q=>[...document.querySelectorAll(q)].filter(shown);
  const items=select(cfg.items), actions=select(cfg.actions??'button,a[href],input,select,textarea,[role="button"],[role="switch"],summary');
  const limits=cfg.minTarget??24;
  const theme=cfg.theme|| (matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light');
  const clipped=new Set();
  function clip(e){
   if(clipped.has(e))return true;
   const s=getComputedStyle(e);
   if((e.scrollWidth>e.clientWidth+1&&['hidden','clip'].includes(s.overflowX))||
      (e.scrollHeight>e.clientHeight+1&&['hidden','clip'].includes(s.overflowY))){
    clipped.add(e);return true;
   }
   return false;
  }
  const actionRows=[],counts=new Map();
  actions.forEach((e,i)=>{
   const r=rect(e),s=getComputedStyle(e);
   const id=e.dataset.action||e.id||e.getAttribute('aria-label')||e.name||e.innerText?.trim()||e.tagName;
   const key=id+'#'+(counts.get(id)||0);
   counts.set(id,(counts.get(id)||0)+1);
   const blocked=s.pointerEvents==='none'||e.matches(':disabled,[aria-disabled=true]')||!!e.closest('[inert]');
   actionRows.push({key,width:round(r.width),height:round(r.height),blocked});
   if(Math.min(r.width,r.height)<limits)issues.push({rule:'small-target',i});
   if(clip(e))issues.push({rule:'clipped-action',i});
   if(r.left>=0&&r.top>=0&&r.right<=width&&r.bottom<=height&&!blocked&&!e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))
    issues.push({rule:'covered-action',i});
  });
  const boxes=[];
  items.forEach((e,i)=>{
   const r=rect(e);
   const cut=[e,...e.querySelectorAll('*')].some(n=>shown(n)&&clip(n));
   if(cut)issues.push({rule:'clipped-item',i});
   if(cut||r.left<-.1||r.top<-.1||r.right>width+.1||r.bottom>height+.1)return;
   for(let p=e.parentElement;p&&p!==document.body;p=p.parentElement){
    const s=getComputedStyle(p),b=rect(p);
    if((s.overflowX!=='visible'&&(r.left<b.left-.5||r.right>b.right+.5))||
       (s.overflowY!=='visible'&&(r.top<b.top-.5||r.bottom>b.bottom+.5)))return;
   }
   if(!e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))return;
   boxes.push(r);
  });
  // Union of rectangles by vertical strips. Nested or overlapping DOM does not inflate area.
  const xs=[...new Set(boxes.flatMap(b=>[b.left,b.right]))].sort((a,b)=>a-b);
  let union=0;
  for(let i=1;i<xs.length;i++){
   let y=-Infinity;
   for(const b of boxes.filter(b=>b.left<xs[i]&&b.right>xs[i-1]).sort((a,b)=>a.top-b.top)){
    union+=Math.max(0,b.bottom-Math.max(y,b.top))*(xs[i]-xs[i-1]);y=Math.max(y,b.bottom);
   }
  }
  const roles={};
  for(const [role,limit] of Object.entries(cfg.roles||{})){
   const found=select(limit.selector);
   if(!found.length)issues.push({rule:'missing-role',role});
   roles[role]=found.map((e,i)=>{
    const r=rect(e), font=parseFloat(getComputedStyle(e).fontSize), share=r.width*r.height/area;
    if(r.height>limit.maxHeight||r.width>limit.maxWidth||font>limit.maxFont||share>limit.maxShare)
     issues.push({rule:'oversize',role,i});
    return {height:round(r.height),width:round(r.width),font:round(font),share:round(100*share)};
   });
  }
  const mark=cfg.accent&&select(cfg.accent)[0];
  const accent=mark?getComputedStyle(mark).getPropertyValue(cfg.accentProperty||'background-color').trim():null;
  if(cfg.accent&&!accent)issues.push({rule:'missing-accent'});
  if(!items.length)issues.push({rule:'no-items'});
  if(document.documentElement.scrollWidth>width+1)issues.push({rule:'overflow'});
  return {width,height,theme,scrollY,full:boxes.length,total:items.length,firstY:items.length?round(Math.min(...items.map(e=>rect(e).top))):null,
   coverage:round(100*union/area),density:round(100000*boxes.length/area),accent,roles,actions:actionRows,issues};
 },config);
}

function compare(before,after){
 for(const prop of ['width','height','theme','scrollY'])assert.equal(before[prop],after[prop],'Different '+prop);
 const issues=[...after.issues],actions=new Map(after.actions.map(x=>[x.key,x]));
 if(before.total!==after.total)issues.push({rule:'different-items'});
 if(before.accent!==after.accent)issues.push({rule:'accent-changed'});
 before.actions.forEach((a,i)=>{
  const b=actions.get(a.key);
  if(!b)issues.push({rule:'missing-action',i});
  else {
   if(!a.blocked&&b.blocked)issues.push({rule:'disabled-action',i});
   if(b.width<a.width-1||b.height<a.height-1)issues.push({rule:'smaller-target',i,width:b.width,height:b.height,blocked:b.blocked});
  }
 });
 const delta={};
 for(const k of ['full','coverage','density','firstY'])
  delta[k]=before[k]==null||after[k]==null?null:Math.round((after[k]-before[k])*100)/100;
 return {delta,issues,requiresReview:issues.length>0||before.issues.length>0||delta.full<0};
}

async function run(cfg){
 const {chromium}=require('playwright'),{pathToFileURL}=require('node:url');
 const b=await chromium.launch(),rows=[];
 try{
 for(const width of cfg.widths||[320,390,768,1024,1440,1920])for(const theme of ['light','dark']){
  const pair=[];
  for(const target of [cfg.before,cfg.after]){
   const page=await b.newPage({viewport:{width,height:cfg.height||900},colorScheme:theme,reducedMotion:'reduce',serviceWorkers:'block'});
   const raw=typeof target==='string'?target:target[theme];
   assert(raw,'Missing URL');
   const res=await page.goto(/^(https?:|file:)/i.test(raw)?raw:pathToFileURL(raw).href,{timeout:15000});
   if(res&&!res.ok())throw Error('HTTP '+res.status());
   if(cfg.ready)await page.waitForSelector(cfg.ready,{timeout:10000});
   pair.push(await measure(page,{...cfg,theme}));
   await page.close();
  }
  const [before,after]=pair;
  rows.push({before,after,...compare(before,after)});
 }
 return rows;
 }finally{await b.close()}
}
module.exports={measure,compare,run};
if(require.main===module){
 const fs=require('node:fs');
 run(JSON.parse(fs.readFileSync(process.argv[2],'utf8'))).then(rows=>{
  fs.writeFileSync(process.argv[3],JSON.stringify(rows,null,2),{flag:'wx'});
  console.log(rows.length,'pairs, review:',rows.filter(r=>r.requiresReview).length);
 }).catch(e=>{console.error(e.message);process.exitCode=1});
}
