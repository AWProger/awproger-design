'use strict'
const assert=require('node:assert/strict')
const {inspectLayout,triage}=require('../scripts/stability.cjs')
;(async()=>{
 const browser=await require('playwright')[process.env.AW_BROWSER||'chromium'].launch()
 try{
  const p=await browser.newPage({viewport:{width:1024,height:768}})
  await p.setContent('<style>body{font:16px monospace}h2{width:6ch;font:inherit}#go{display:block}select{width:630px}.n{margin-left:500px}aside{position:fixed;inset:0;background:#333}</style><h2>Long title</h2>'.concat('<h2>Long title</h2>'.repeat(2),'<h2 style="white-space:nowrap;overflow:hidden">Long title</h2><select></select><button id="go">Go</button><span class="n">7</span><aside></aside>'))
  const cfg={titles:'h2',filter:'select',action:'#go',count:'.n',primary:'#go'}
  const broken=await inspectLayout(p,cfg)
  const report=triage({issues:[{rule:'smaller-target'},{rule:'smaller-target'}],flow:false,delta:{full:-1}},broken)
  assert.deepEqual(report.blockers.sort(),['covered-primary','failed-flow','truncated-title'])
  assert.deepEqual(report.review.sort(),['frequent-wrap','lost-density','remote-count','smaller-target','split-tools','wide-filter'])
  await p.addStyleTag({content:'h2{width:18ch}#go{display:inline-block}select{width:130px}.n{margin:0}aside{display:none}'})
  assert.deepEqual((await inspectLayout(p,cfg)).issues,[])
  const missing=await inspectLayout(p,{primary:'#absent'})
  assert.equal(missing.issues[0].rule,'missing-primary')
  assert.deepEqual(triage({issues:[{rule:'disabled-fill-changed'}]}),{blockers:[],review:[]})
  await p.setContent('<style>tr{display:grid;grid-template-columns:18px 1fr}input{margin:0;width:32px;height:28px}</style><table><tr><td><input type=checkbox></td><td>Order 4800</td></tr></table>')
  const overlap=await inspectLayout(p)
  assert.deepEqual(triage({issues:[]},overlap).blockers,['checkbox-text-overlap'])
  await p.addStyleTag({content:'tr{grid-template-columns:40px 1fr}'})
  assert.deepEqual((await inspectLayout(p)).issues,[])
  const path=require('node:path')
  const fixtures=path.resolve(__dirname,'fixtures')
  const url=require('node:url').pathToFileURL(fixtures+path.sep).href
  const css=path.join(fixtures,'balance.css')
  const {inspectFit}=require('../scripts/fit.cjs')
  const {measure}=require('../scripts/density.cjs')
  for(const colorScheme of ['light','dark']){
   await p.emulateMedia({colorScheme,reducedMotion:'reduce'})
   for(const name of ['orders','form','catalog']){
    await p.goto(url+name+'.html')
    await p.addStyleTag({path:css})
    if(name==='form')await p.evaluate(()=>document.querySelectorAll('label').forEach(e=>{
     e.firstChild.data=e.firstChild.data.replace(/ +\*$/,'\u00a0*')
    }))
    for(const width of [320,390,640,641,768,799,800,1024,1440,1920]){
     await p.setViewportSize({width,height:width<600?844:900})
     const layout=await inspectLayout(p,{titles:'.sound strong',primary:'[data-accent]',filter:'#filter',action:'#apply',count:'#status'})
     const fit=await inspectFit(p)
     const sample=await measure(p,{items:'[data-unit]'})
     const problems=[...sample.issues,...fit.issues,...layout.issues].filter(i=>i.rule!=='manual-contrast')
     assert.deepEqual(problems,[],JSON.stringify({name,width,colorScheme,problems:problems.slice(0,3)}))
    }
   }
  }
  console.log('PASS stability + 60 reference states')
 }finally{await browser.close()}
})()
