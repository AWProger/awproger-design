'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');
const limits={lcpMs:2500,inpMs:200,cls:0.1};
const metrics=Object.keys(limits);
const devices=['mobile','desktop','tablet'];

function aggregate(rows){
  if(!Array.isArray(rows)||!rows.length) throw Error('Expected a nonempty array');
  const report={source:'provided-input',provenance:'unverified',method:'nearest rank',limits,groups:{}};
  for(const [i,row] of rows.entries()){
    function invalid(){throw Error('Invalid row '+(i+1));}
    if(!row || !devices.includes(row.device) || Object.keys(row).some(k=>k!=='device'&&!metrics.includes(k))) invalid();
    const group=report.groups[row.device]??={visits:0,values:{lcpMs:[],inpMs:[],cls:[]}};
    group.visits++;
    let count=0;
    for(const k of metrics){
      const v=row[k];
      if(v===null||v===undefined) continue;
      if(!Number.isFinite(v)||v<0||(k==='lcpMs'&&v===0)) invalid();
      group.values[k].push(v); count++;
    }
    if(!count) invalid();
  }
  for(const g of Object.values(report.groups)){
    g.coverage={};
    for(const k of metrics){
      const a=g.values[k].sort((x,y)=>x-y);
      const p75=a[Math.ceil(.75*a.length)-1]??null;
      g.coverage[k]=a.length/g.visits;
      g.values[k]={n:a.length,missing:g.visits-a.length,p75,withinTarget:p75===null?null:p75<=limits[k]};
    }
  }
  return report;
}
function test(){
  const input=[9000,1,2500,900].map(lcpMs=>({device:'mobile',lcpMs,cls:0}));
  input.push({device:'desktop',lcpMs:2501,inpMs:200,cls:.1},{device:'tablet',inpMs:201});
  const {mobile,desktop,tablet}=aggregate(input).groups;
  assert.deepEqual(mobile.values.lcpMs,{n:4,missing:0,p75:2500,withinTarget:true});
  assert.equal(mobile.values.cls.p75,0);
  assert.equal(mobile.values.inpMs.p75,null);
  assert.equal(desktop.values.lcpMs.withinTarget,false);
  assert.equal(desktop.values.inpMs.withinTarget,true);
  assert.equal(desktop.values.cls.withinTarget,true);
  assert.equal(tablet.values.inpMs.withinTarget,false);
  assert.equal(aggregate([10,5,3,7,12].map(inpMs=>({device:'mobile',inpMs}))).groups.mobile.values.inpMs.p75,10);
  for(const rows of [[],{},[null],[{device:'other',cls:0}],...[{cls:-1},{cls:Infinity},{cls:'0'},{cls:null},{lcpMs:0},{cls:0,id:1}].map(x=>[{device:'mobile',...x}])]) assert.throws(()=>aggregate(rows));
  return {source:'synthetic',tests:'passed'};
}
async function lab(profile='desktop'){
  const mobile=profile==='mobile';
  const viewport=mobile?{width:390,height:844}:{width:1440,height:900};
  const {chromium}=require('playwright');
  const script=fs.readFileSync(path.join(path.dirname(require.resolve('web-vitals')),'web-vitals.iife.js'),'utf8');
  const browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-background-networking']});
  try{
    const page=await browser.newPage({offline:true,serviceWorkers:'block',viewport,hasTouch:mobile,isMobile:mobile,colorScheme:'dark',reducedMotion:'no-preference'});
    const root=path.resolve(__dirname,'..');
    const allowed=new Map(['components/index.html','components/ui.css','components/ui.js','animations/motion.js'].map(f=>[pathToFileURL(path.join(root,f)).href,f]));
    const files=new Set(),blocked=[],errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{if(allowed.has(r.url()))files.add(allowed.get(r.url()));});
    await page.route('**/*',r=>{
      if(allowed.has(r.request().url()))return r.continue();
      blocked.push('blocked'); return r.abort();
    });
    await page.addInitScript({content:script+'\n;('+instrument.toString()+')();'});
    await page.goto(pathToFileURL(path.join(root,'components/index.html')).href);
    await page.waitForFunction(()=>window.measure?.lcpMs!=null,null,{timeout:6000});
    const cdp=await page.context().newCDPSession(page);
    const before=(await cdp.send('Runtime.getHeapUsage')).usedSize;
    for(const selector of ['[data-view="1"]','[aria-label="В корзину Дюны"]','#open','dialog button','#clear']){
      const target=page.locator(selector);
      if(mobile) await target.tap({timeout:5000});
      else await target.click({timeout:5000});
      if(selector.startsWith('[data-view')) assert.equal(await page.locator('#landscape').textContent(),'Дюны на закате');
      if(selector.startsWith('[aria-label')) assert.equal(await page.locator('#total').textContent(),'80 ₽');
      if(selector==='#open') assert.equal(await page.locator('dialog[open]').count(),1);
      if(selector==='dialog button') assert.equal(await page.locator('dialog[open]').count(),0);
      if(selector==='#clear') assert.equal(await page.locator('#total').textContent(),'0 ₽');
      await page.waitForTimeout(180);
    }
    await page.waitForTimeout(1200);
    const result=await page.evaluate(()=>({...window.measure,dom:document.querySelectorAll('*').length}));
    const after=(await cdp.send('Runtime.getHeapUsage')).usedSize;
    assert.deepEqual(errors,[]);
    assert.equal(blocked.length,0);
    assert.equal(result.clicks,5);
    assert.equal(files.size,allowed.size);
    return {source:'lab-only',browser:browser.version(),profile:mobile?'emulated-touch':'desktop',viewport:viewport.width+'x'+viewport.height,...result,heapBytes:{before,after},fileBytes:Object.fromEntries([...files].map(f=>[f,fs.statSync(path.join(root,f)).size]))};
  }finally{await browser.close();}
}
function instrument(){
  const m=window.measure={lcpMs:null,inpMs:null,cls:null,longTasksMs:[],clicks:0};
  for(const [name,k] of [['LCP','lcpMs'],['INP','inpMs'],['CLS','cls']]){
    webVitals['on'+name](entry=>{m[k]=entry.value;},{reportAllChanges:true});
  }
  addEventListener('click',e=>{if(e.isTrusted)m.clicks++;},true);
  new PerformanceObserver(list=>m.longTasksMs.push(...list.getEntries().map(e=>e.duration))).observe({type:'longtask',buffered:true});
}
async function run(mode,file,...extra){
  if(mode==='field'&&file&&!extra.length){
    if(!/^[a-zA-Z0-9_.-]+\.json$/.test(file)||!fs.lstatSync(file).isFile())throw Error('Use a local JSON filename in the current directory');
    let data;
    try{data=JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));}catch{throw Error('Invalid JSON input');}
    return aggregate(data);
  }
  if(mode==='lab'&&!extra.length&&[undefined,'desktop','mobile'].includes(file))return lab(file);
  if(mode==='test'&&file===undefined)return test();
  throw Error('Use field visits.json | test | lab [desktop|mobile]');
}
module.exports={aggregate};
if(require.main===module)run(...process.argv.slice(2)).then(x=>console.log(JSON.stringify(x,null,2))).catch(e=>{console.error(e.message);process.exitCode=1;});