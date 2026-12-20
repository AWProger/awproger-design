'use strict';
const { chromium } = require('playwright');
const axe = require('axe-core');
const fs = require('node:fs'), path = require('node:path');
const target = process.argv[2] || 'components';
if (!['components','animations'].includes(target)) throw Error('Use components or animations');
const url = require('node:url').pathToFileURL(path.resolve(__dirname,'..',target,'index.html')).href;
const out = fs.mkdtempSync(path.join(require('node:os').tmpdir(),'aw-access-'+target+'-'));
const runs = [];

async function keyboard(page,row) {
  const key = k => page.keyboard.press(k);
  const focus = () => page.evaluate(()=>{
    const el = document.activeElement;
    if(!el || el===document.body) return null;
    const r = el.getBoundingClientRect(),css = getComputedStyle(el);
    const at = document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
    return {
      name:el.id || el.outerHTML.split('>')[0].slice(0,100)+' '+el.textContent.trim().slice(0,50),
      covered:!at || !el.contains(at),visible:el.matches(':focus-visible'),
      outline:css.outlineStyle+' '+css.outlineWidth
    };
  });
  row.tab=[];
  for(let i=0;i<80;i++){
    await key('Tab');
    const item=await focus();
    if(!item) break;
    row.tab.push(item);
  }
  if(!row.tab.length || row.tab.length===80) row.errors.push('Incomplete Tab path');
  if(row.tab.some(t=>t.covered||!t.visible)) row.review.push('Check focus trace');
  await key('Shift+Tab');
  row.reverse=await focus();
  if(!row.reverse || row.reverse.name!==row.tab.at(-1)?.name) row.errors.push('Reverse Tab');
  row.backwards=[row.reverse];
  for(let i=1;i<row.tab.length;i++){
    await key('Shift+Tab');
    const item=await focus();
    row.backwards.push(item);
    if(!item || item.name!==row.tab.at(-i-1).name)row.errors.push('Reverse order '+i);
  }
  row.states={};
  async function inspect(name){
    const tree=await page.locator('body').ariaSnapshot();
    const issues=await page.evaluate(async()=>(await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}})).violations.map(x=>x.id));
    row.states[name]={tree,issues};
    if(issues.length)row.errors.push(name+': '+issues.join(', '));
  }
  if(target==='components'){
    const theme=page.locator('#theme'),before=await theme.isChecked();
    await theme.press('Space');
    if(before===await theme.isChecked()) row.errors.push('Switch');
    await key('Space');
    await page.locator('[data-format=SVG] button').press('Enter');
    await page.locator('#open').press('Enter');
    if(!await page.locator('dialog[open] :focus').count()) row.errors.push('Dialog entry');
    await inspect('dialog');await key('Escape');
    await page.waitForFunction(()=>!document.querySelector('dialog').open);
    if(!await page.locator('#open:focus').count()) row.errors.push('Dialog return');
  }else{
    const toggle=page.locator('#toggle');
    await toggle.press('Enter');
    await key('Tab');
    if(!await page.locator('#note:focus').count()) row.errors.push('Editor focus');await inspect('editor');
    await key('Shift+Tab');
    await key('Space');
    if(await toggle.getAttribute('aria-expanded')!=='false') row.errors.push('Editor collapse');
    const load=page.locator('#load');
    await load.press('Enter');
    await inspect('loading');
    if(!row.states.loading.tree.includes('progressbar')||!await load.evaluate(el=>el===document.activeElement))row.errors.push('Progress or focus missing');
    await page.waitForFunction(()=>document.querySelector('#progress').value===100);
    await inspect('complete');
    if(!row.states.complete.tree.includes('Готово. За'))row.errors.push('Missing result');
    await page.locator('#scatter').press('Space');
    await inspect('details');
    if(!row.states.details.tree.includes('Исходные события'))row.errors.push('Missing details');
  }
}

async function run(browser,font,width,theme){
  const row={font,width,theme,errors:[],review:[]};
  runs.push(row);
  const page=await browser.newPage({offline:true,reducedMotion:'reduce',colorScheme:theme,viewport:{width,height:width===320?568:900}});
  try{
    page.setDefaultTimeout(5000);
    page.on('pageerror',e=>row.errors.push(e.message));
    const cdp=await page.context().newCDPSession(page);
    await cdp.send('Page.setFontSizes',{fontSizes:{standard:font,fixed:font*13/16}});
    row.defaultPx=await page.evaluate(()=>parseFloat(getComputedStyle(document.body).fontSize));
    if(row.defaultPx!==font) row.errors.push('Browser font unchanged');
    await page.goto(url);
    if(target==='components'&&theme==='light') await page.locator('#theme').uncheck();
    await page.evaluate(()=>document.fonts.ready);
    await page.waitForTimeout(250);
    row.layout=await page.evaluate(()=>({
      bodyPx:parseFloat(getComputedStyle(document.body).fontSize),
      textPx:[...document.querySelectorAll("p,button,label,h1,h2")].filter(el=>el.getClientRects().length).map(el=>({name:el.id||el.textContent.trim().slice(0,50),px:parseFloat(getComputedStyle(el).fontSize)})),
      rootPx:parseFloat(getComputedStyle(document.documentElement).fontSize),
      overflow:document.documentElement.scrollWidth-innerWidth,
      tinyRanges:[...document.querySelectorAll('input[type=range]')].filter(el=>el.getClientRects().length && el.clientWidth<80).map(el=>({id:el.id,width:el.clientWidth})),
      clipped:[...document.querySelectorAll('button,a,h1,h2,summary,label')].filter(el=>
        el.clientWidth>0 && (el.scrollWidth>el.clientWidth+1 || el.scrollHeight>el.clientHeight+1))
        .map(el=>el.id||el.textContent.trim().slice(0,60))
    }));
    if(row.layout.overflow>1) row.errors.push('Horizontal overflow');
    if(row.layout.tinyRanges.length) row.review.push('Check slider travel');
    if(row.layout.clipped.length) row.review.push('Inspect clipping');
    const base=runs.find(r=>r.width===width&&r.theme===theme&&r.font===16);
    if(font===32&&row.layout.bodyPx<base.layout.bodyPx*1.99) row.review.push('Body text did not double');
    if(font===32)row.unchangedText=row.layout.textPx.filter(item=>base.layout.textPx.some(old=>old.name===item.name && old.px===item.px));
    row.tree=await page.locator('body').ariaSnapshot();
    if(!row.tree.includes('heading')||!row.tree.includes('button')) row.errors.push('Missing heading or button');
    await page.addScriptTag({content:axe.source});
    row.axe=await page.evaluate(async()=>{
      const a=await window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']},resultTypes:['violations','incomplete']});
      const brief=list=>list.map(r=>({id:r.id,help:r.help,impact:r.impact,nodes:r.nodes.map(n=>({target:n.target,reason:n.failureSummary}))}));
      return {passes:a.passes.length,violations:brief(a.violations),incomplete:brief(a.incomplete)};
    });
    if(row.axe.violations.length) row.errors.push('axe violations');
    if(row.axe.incomplete.length) row.review.push('axe incomplete');
    await page.screenshot({path:path.join(out,[theme,width,font].join('-')+'.png'),fullPage:true});
    await keyboard(page,row);
  }catch(e){row.errors.push(e.message);}
  finally{await page.close();}
  console.log(font,width,theme,JSON.stringify({layout:row.layout,errors:row.errors,review:row.review,violations:row.axe?.violations.map(v=>v.id)}));
}

(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try{
    for(const font of [16,32]) for(const width of [320,1440]) for(const theme of ['dark','light'])
      await run(browser,font,width,theme);
  }finally{
    const report={target,chrome:browser.version(),axe:axe.version,runs};
    fs.writeFileSync(path.join(out,'access.json'),JSON.stringify(report,null,2));
    console.log(out);
    await browser.close();
  }
  if(runs.some(r=>r.errors.length)) process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1;});
