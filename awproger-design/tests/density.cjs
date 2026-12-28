'use strict';
const {measure,compare,run}=require('../scripts/density.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'density-'));
function fixture(name,space,color){
 const f=path.join(dir,name+'.html');
 fs.writeFileSync(f,'<!doctype html><meta charset="utf-8"><style>body{margin:0}header{height:'+space+'px}button{width:100px;height:40px;background:'+color+'}@media(prefers-color-scheme:dark){button{background:#aaf}}.item{height:50px}</style><header><button id="go">Go</button><button id="buy">Buy</button></header>'+('<div class="item">Row</div>').repeat(10));
 return f;
}
(async()=>{
 const cfg={items:'.item',accent:'#go',before:fixture('old',200,'blue'),after:fixture('new',100,'red'),widths:[320],height:500,roles:{button:{selector:'button',maxHeight:48},banner:{selector:'header',maxShare:.3}}};
 const [light,dark]=await run(cfg);
 assert.equal(light.before.full,6);assert.equal(light.before.coverage,60);
 assert.equal(light.after.full,8);assert.equal(light.after.coverage,80);
 assert.equal(light.delta.firstY,-100);assert.equal(light.delta.density,1.25);
 assert(light.before.issues.some(r=>r.rule==='oversize'&&r.role==='banner'));
 assert(light.issues.some(r=>r.rule==='accent-changed'));
 assert(!dark.issues.length);
 assert.throws(()=>compare(light.before,dark.after),/theme/);
 const browser=await require('playwright').chromium.launch();
 try{
  const p=await browser.newPage({viewport:{width:320,height:500},colorScheme:'light'});
  await p.goto(require('node:url').pathToFileURL(cfg.after).href);
  await p.addStyleTag({content:'#buy{display:none}#go{height:20px;pointer-events:none}.item:first-of-type{overflow:hidden;height:5px}'});
  const result=compare(light.after,await measure(p,cfg));
  for(const name of ['smaller-target','missing-action','small-target','disabled-action','clipped-item'])
   assert(result.issues.some(x=>x.rule===name),name);
  assert(result.requiresReview);
  await p.setContent('<style>body{margin:0}.item{height:100px}</style><div class="item"><div class="item">nested</div></div>');
  assert.equal((await measure(p,{items:'.item'})).coverage,20);
 }finally{await browser.close()}
 console.log('PASS density, first useful item, union area, role caps, clipping, target shrinkage, lost/disabled action, accent in both themes');
})().catch(err=>{console.error(err);process.exitCode=1});
