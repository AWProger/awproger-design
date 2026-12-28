'use strict';
// node tests/blind.cjs NEW_EXTERNAL_FOLDER [CSS_A CSS_B ...]
// Review trusted local CSS only. Keep the key and measurements away from judges.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {pathToFileURL}=require('node:url'),{randomInt,createHash}=require('node:crypto')
const {measure,compare}=require('../scripts/density.cjs')
const {inspectFit,buttonState,compareButton}=require('../scripts/fit.cjs')
const {inspectLayout,triage}=require('../scripts/stability.cjs')
const [dest,...args]=process.argv.slice(2)
const markerArg=args.find(a=>a.startsWith('--markers='))
const groupArg=args.find(a=>a.startsWith('--groups='))
const groups=Number(groupArg?.slice(9)??2)
const paths=args.filter(a=>a!==markerArg&&a!==groupArg)
assert([2,3,4].includes(groups),'Expected 2, 3 or 4 groups')
const bind=new Set(markerArg?markerArg.split('=')[1].split(',').map(Number):[])
assert([...bind].every(i=>Number.isInteger(i)&&i>0&&i<=paths.length),'Invalid marker entry')
const cases=['catalog','orders','form']
async function exercise(p,name){
 const count=q=>p.locator(q).count()
 if(name==='catalog'){
  assert.equal(await count('.sound button:disabled'),3)
  await p.fill('#search','Дождь')
  await p.click('[data-accent]')
  assert.equal(await count('.sound:visible'),1)
  await p.fill('#search','xx000')
  assert.equal(await count('.sound:visible'),0)
  await p.fill('#search','')
  assert.equal(await count('.sound:visible'),12)
 }else if(name==='orders'){
  await p.selectOption('#filter','new')
  assert.equal(await count('tbody tr'),30)
  await p.check('#all')
  assert.equal(await count('tbody input:checked'),30)
  await p.uncheck('#all')
  assert.equal(await count('tbody input:checked'),0)
  assert(await p.isDisabled('#apply'))
  for(let i=0;i<5;i++)await p.locator('tbody input').nth(i).check()
  await p.click('#apply')
  assert.match(await p.innerText('#status'),/4804/)
  assert.equal(await count('tbody input:checked'),1)
  await p.click('#retry')
  assert(await p.locator('#filter').evaluate(e=>e===document.activeElement))
  await p.selectOption('#filter','done')
  assert.equal(await count('tbody tr'),15)
 }else{
  await p.click('#save')
  assert(await p.locator('#name').evaluate(e=>e===document.activeElement))
  await p.fill('#name','Север')
  await p.click('#save')
  assert(await p.locator('#project').evaluate(e=>e===document.activeElement))
  await p.fill('#project','СМ-248')
  await p.click('#save')
  assert.match(await p.innerText('#status'),/приняты/)
  assert.equal(await p.inputValue('#name'),'Север')
 }
}
async function main(){
 assert(dest&&paths.length<=40,'Specify a new folder and up to 40 stylesheet paths')
 const dir=path.resolve(dest)
 assert(!dir.startsWith(path.resolve(__dirname,'..')+path.sep),'Store outside the skill')
 const css=paths.map(f=>fs.readFileSync(f,'utf8'))
 const keys={},rows=[]
 const hashes=css.map(t=>createHash('sha256').update(t).digest('hex'))
 const shuffled=css.map((_,i)=>i)

 const engine=process.env.AW_BROWSER||'chromium'
 const browser=await require('playwright')[engine].launch()
 try{
  fs.mkdirSync(dir);fs.mkdirSync(path.join(dir,'shots'))
  const page=await browser.newPage({reducedMotion:'reduce',serviceWorkers:'block'})
  page.setDefaultTimeout(3000)
  const errors=[]
  page.on('pageerror',e=>errors.push(String(e)))
  const root=pathToFileURL(path.resolve(__dirname,'fixtures')+path.sep).href
  await page.route('**/*',r=>r.request().url().startsWith(root)?r.continue():r.abort())
  for(const name of cases){
   for(let i=shuffled.length-1;i>0;i--){const j=randomInt(i+1);[shuffled[i],shuffled[j]]=[shuffled[j],shuffled[i]]}
   const labels=['source',...css.map((_,i)=>(i>=26?'A':'')+String.fromCharCode(65+i%26))]
   const ids=[-1,...shuffled]
   keys[name]=Object.fromEntries(labels.slice(1).map((l,i)=>[l,ids[i+1]+1]))
   for(const width of [390,1440,320,768,1024,1920])for(const theme of ['light','dark']){
    const height=width<600?844:900
    await page.setViewportSize({width,height})
    await page.emulateMedia({colorScheme:theme})
    let base,enabledBase
    for(const [i,label] of labels.entries()){
     const key=name+'-'+label+'-'+theme+'-'+width
     await page.goto(root+name+'.html')
     if(i)await page.addStyleTag({content:css[ids[i]]})
     if(name==='form'&&bind.has(ids[i]+1))await page.evaluate(()=>{
      for(const f of document.querySelectorAll('#print [required]')){
       const t=f.parentElement.firstChild
       t.data=t.data.replace(/ +\*$/,'\u00a0*')
      }
     })
     await page.evaluate(()=>window.scrollTo(0,0))
     const sample=await measure(page,{items:'[data-unit]',accent:'[data-accent]',theme,roles:{
      primary:{selector:'[data-accent]',maxHeight:56,maxFont:20},title:{selector:'h1',maxFont:width<600?34:44},
      row:{selector:'[data-unit]',maxShare:.23}}})
     if(!i)base=sample
     const {delta,issues}=compare(base,sample)
     // The order action starts disabled. Compare brand color after selection.
     if(name==='orders')for(const issue of issues)
      if(issue.rule==='accent-changed')issue.rule='disabled-fill-changed'
     const row={key,name,label,width,theme,total:sample.total,full:sample.full,coverage:sample.coverage,firstY:sample.firstY,
       density:sample.density,accent:sample.accent,delta,issues}
     const fit=await inspectFit(page,{secondary:'.meta,.intro,#status,.sound strong,td:last-child'})
     row.fit=fit
     issues.push(...fit.issues)
     row.layout=await inspectLayout(page,{
      titles:'.sound strong',filter:'#filter',action:'#apply',count:'#status',primary:'[data-accent]'
     })
     rows.push(row)
     if([390,1440].includes(width))await page.screenshot({path:path.join(dir,'shots',key+'.png')})
     if(name==='orders'){
      const off=await buttonState(page,'#apply')
      const first=page.locator('tbody input').first()
      await first.check()
      const on=await buttonState(page,'#apply')
      if(!i)enabledBase=on.fill
      row.enabledAccent=on.fill
      row.states={off,on}
      if(enabledBase!==on.fill)issues.push({rule:'active-accent-changed'})
      issues.push(...compareButton(off,on).map(rule=>({rule})))
      if([390,1440].includes(width))await page.screenshot({path:path.join(dir,'shots','selected-'+key+'.png')})
      await first.uncheck()
      await page.evaluate(()=>window.scrollTo(0,0))
     }
     if([320,390,1440].includes(width)){
      try{await exercise(page,name);row.flow=true}catch(e){row.flow=false;row.error=String(e).slice(0,240)}
     }
     row.review=triage(row,row.layout)
    }
   }
   console.log(engine,name,rows.length)
  }
  fs.writeFileSync(path.join(dir,'key.json'),JSON.stringify({keys,hashes,groups,markers:[...bind]},null,2))
  fs.writeFileSync(path.join(dir,'report.json'),JSON.stringify({engine,rows,errors,unique: new Set(hashes).size},null,2))
  assert(!errors.length && !rows.some(r=>r.flow===false),'See report for failed flows')
 }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
