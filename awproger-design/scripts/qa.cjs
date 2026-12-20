'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {parseArgs} = require('node:util');
const sizes = '320x568,360x800,375x812,390x844,412x915,430x932,768x1024,1024x768,1280x720,1366x768,1440x900,1536x864,1920x1080,2560x1440,3440x1440,3840x2160';
const usage = 'node qa.cjs URL_OR_HTML --out NEW_DIR [--baseline OLD_DIR] [--sizes all|390x844,1440x900] [--themes light,dark] [--browsers chrome,chromium,firefox,webkit] [--reduce]';

function observe() {
  const available = PerformanceObserver.supportedEntryTypes || [];
  const lab = window.__awLab = {available, lcpMs:null, inpMs:null,
    cls:available.includes('layout-shift') ? 0 : null, longTasksMs:[], maxInteractionMs:null};
  let start = -Infinity, last = -Infinity, score = 0;
  for (const type of ['largest-contentful-paint','layout-shift','longtask','event']) {
    if (!available.includes(type)) continue;
    new PerformanceObserver(list => {
      for (const e of list.getEntries()) {
        if (type === 'largest-contentful-paint') lab.lcpMs = e.startTime;
        if (type === 'longtask') lab.longTasksMs.push(Math.round(e.duration));
        if (type === 'event' && e.interactionId) lab.maxInteractionMs = Math.max(lab.maxInteractionMs || 0,e.duration);
        if (type === 'layout-shift' && !e.hadRecentInput) {
          if (e.startTime-last >= 1000 || e.startTime-start >= 5000) {
            start = e.startTime;
            score = 0;
          }
          last = e.startTime;
          lab.cls = Math.max(lab.cls,score += e.value);
        }
      }
    }).observe({type, buffered:true, ...(type === 'event' ? {durationThreshold:16} : {})});
  }
}

function inspect() {
  const issues = [], nodes = Array.from(document.querySelectorAll('*'));
  let checked = 0, manual = 0, filters = 0;
  function luminance(s) {
    const m = /^rgb\((\d+), (\d+), (\d+)\)$/.exec(s);
    if (!m) return null;
    return m.slice(1).reduce((sum,n,i) => {
      const v = n/255;
      return sum + [0.2126,0.7152,0.0722][i]*(v<=0.04045 ? v/12.92 : ((v+0.055)/1.055)**2.4);
    },0);
  }
  function contrast(el, style) {
    const fg = luminance(style.color);
    let bg = null;
    for (let n = el; n; n = n.parentElement) {
      const s = getComputedStyle(n);
      if (+s.opacity !== 1 || s.filter !== 'none' || s.mixBlendMode !== 'normal') return null;
      if (bg === null) {
        if (s.backgroundImage !== 'none') return null;
        if (s.backgroundColor !== 'rgba(0, 0, 0, 0)') {
          bg = luminance(s.backgroundColor);
          if (bg === null) return null;
        }
      }
    }
    return bg === null || fg === null ? null : (Math.max(fg,bg)+.05)/(Math.min(fg,bg)+.05);
  }
  for (const [i,el] of nodes.entries()) {
    const r = el.getBoundingClientRect(), s = getComputedStyle(el);
    if ((el.checkVisibility && !el.checkVisibility()) || !r.width || !r.height || s.visibility !== 'visible') continue;
    const issue = (type,detail={}) => issues.push({type,tag:el.localName,index:i,y:Math.round(r.top+scrollY),...detail});
    if (s.filter !== 'none' || (s.backdropFilter && s.backdropFilter !== 'none')) filters++;
    if (el.matches('img:not([alt])')) issue('missingAlt');
    if (el.matches('a[href],button,input,select,textarea,[role=button],[role=switch]') &&
        !(el.getAttribute('aria-label')?.trim() || el.getAttribute('aria-labelledby') || el.labels?.length ||
          el.title || el.innerText?.trim() || el.alt || el.querySelector('img[alt]') ||
          el.matches('input[type=submit],input[type=reset],input[type=button][value]'))) issue('checkName');
    if (![...el.childNodes].some(n=>n.nodeType===3 && n.data.trim())) continue;
    if (el.scrollWidth > el.clientWidth+1 && ['hidden','clip'].includes(s.overflowX)) issue('checkClipping');
    const ratio = contrast(el,s);
    if (ratio === null) { manual++; continue; }
    checked++;
    const min = parseFloat(s.fontSize) >= (Number(s.fontWeight)>=700 ? 18.667 : 24) ? 3 : 4.5;
    if (ratio < min) issue('lowContrast',{ratio:+ratio.toFixed(3),min});
  }
  const root = document.documentElement;
  return {dom:nodes.length, overflowPx:Math.max(0,root.scrollWidth-root.clientWidth),
    height:root.scrollHeight, darkMedia:matchMedia('(prefers-color-scheme: dark)').matches,
    background:getComputedStyle(document.body).backgroundColor,
    lang:!!root.lang, title:!!document.title, h1:document.querySelectorAll('h1').length,
    running:document.getAnimations().filter(a=>a.playState==='running').length,
    filters, checked, manual, issues};
}

async function diff(browser,oldFile,newFile) {
  if (!fs.existsSync(oldFile)) return {missing:true};
  const blank = await browser.newPage();
  try {
    const result = await blank.evaluate(async pair=>{
      const [a,b] = await Promise.all(pair.map(async src=>{
        const img = new Image();
        img.src = 'data:image/png;base64,'+src;
        await img.decode();
        return img;
      }));
      if (a.width!==b.width || a.height!==b.height) return {resized:[[a.width,a.height],[b.width,b.height]]};
      const c = document.createElement('canvas');
      c.width = a.width;
      c.height = a.height;
      const ctx = c.getContext('2d',{willReadFrequently:true});
      function pixels(img) {
        ctx.drawImage(img,0,0);
        return ctx.getImageData(0,0,c.width,c.height);
      }
      const before = pixels(a).data, after = pixels(b), data = after.data;
      let changed = 0;
      for(let i=0;i<data.length;i+=4) {
        if(Math.max(Math.abs(before[i]-data[i]), Math.abs(before[i+1]-data[i+1]),Math.abs(before[i+2]-data[i+2]))>12) {
          changed++;
          data[i]=255; data[i+1]=0; data[i+2]=128;
        } else data[i]=data[i+1]=data[i+2]=data[i+1]*.45;
      }
      ctx.putImageData(after,0,0);
      return {changed,fraction:changed/(c.width*c.height),image:changed ? c.toDataURL().split(',')[1] : null};
    },[oldFile,newFile].map(f=>fs.readFileSync(f,'base64')));
    if(result.image) fs.writeFileSync(newFile+'.diff.png',Buffer.from(result.image,'base64'));
    delete result.image;
    return result;
  } finally { await blank.close(); }
}

async function run(browser,opts,url,row) {
  const {width,height,theme,engine} = row;
  const page = await browser.newPage({viewport:{width,height},colorScheme:theme,
    reducedMotion:opts.reduce?'reduce':'no-preference',deviceScaleFactor:1});
  page.setDefaultTimeout(15000);
  try {
    const errors = row.errors = [];
    page.on('console',m=>{if(m.type()==='error') errors.push('console:'+m.text().slice(0,180));});
    page.on('pageerror',e=>errors.push('page:'+e.message.slice(0,180)));
    page.on('requestfailed',r=>errors.push(r.resourceType()+':'+r.failure()?.errorText));
    page.on('response',r=>{if(r.status()>=400) errors.push(r.request().resourceType()+':'+r.status());});
    await page.addInitScript(observe);
    const response = await page.goto(url,{waitUntil:'load',timeout:30000});
    if(response && response.status()>=400) throw Error('HTTP '+response.status());
    await page.waitForFunction(()=>document.fonts.status==='loaded');
    await page.waitForTimeout(300);
    row.initial = await page.evaluate(()=>({heapBytes:performance.memory?.usedJSHeapSize??null,
      dom:document.querySelectorAll('*').length, y:scrollY, lcpMs:window.__awLab.lcpMs}));
    const snap = async fullPage=>{
      const name = [engine,width+'x'+height,theme,opts.reduce?'reduced':'normal',fullPage?'full':'first'].join('-')+'.png';
      const file = path.join(opts.out,name);
      await page.screenshot({path:file,fullPage,caret:'hide'});
      row.shots.push({name,diff:opts.baseline?await diff(browser,path.join(opts.baseline,name),file):null});
    };
    await snap(false);
    await page.mouse.move(1,1);
    await page.evaluate(()=>{
      const ticks=[];
      window.__awTicks=ticks;
      function tick(t){ if(window.__awTicks) { ticks.push(t); requestAnimationFrame(tick); } }
      requestAnimationFrame(tick);
    });
    await page.mouse.move(width*.65,height*.45,{steps:8});
    const count = Math.min(30,Math.ceil(await page.evaluate(()=>document.documentElement.scrollHeight)/(height*.85)));
    for (const dir of [1,-1]) {
      for(let i=0;i<count;i++) {
        await page.mouse.wheel(0,dir*Math.ceil(height*.85));
        await page.waitForTimeout(85);
      }
      if(dir===1) row.maxReachedY = await page.evaluate(()=>scrollY);
    }
    await page.waitForTimeout(250);
    row.metrics = await page.evaluate(()=>{
      const ts=window.__awTicks;
      window.__awTicks=null;
      const gaps=ts.slice(1).map((v,i)=>v-ts[i]).sort((a,b)=>a-b);
      const entries=[...performance.getEntriesByType('navigation'),...performance.getEntriesByType('resource')];
      return {...window.__awLab,heapBytes:performance.memory?.usedJSHeapSize??null,
        resources:entries.length, transferBytes:entries.reduce((s,e)=>s+e.transferSize,0),
        encodedBytes:entries.reduce((s,e)=>s+e.encodedBodySize,0),
        zeroTransfer:entries.filter(e=>!e.transferSize).length,frames:ts.length,
        gapsOver50:gaps.filter(d=>d>50).length,p95GapMs:gaps[Math.floor(.95*gaps.length)]??null,
        maxGapMs:gaps.at(-1)??null};
    });
    await page.evaluate(()=>scrollTo({top:0,behavior:'instant'}));
    await page.waitForTimeout(250);
    row.audit=await page.evaluate(inspect);
    row.scrollCoverage = row.maxReachedY+height >= row.audit.height-2;
    await snap(true);
    row.tab=[];
    for(const key of ['Tab','Tab','Shift+Tab']) {
      await page.keyboard.press(key);
      row.tab.push(await page.evaluate(()=>{
        const el=document.activeElement,r=el.getBoundingClientRect();
        return {tag:el.localName,index:Array.from(document.querySelectorAll('*')).indexOf(el),
          visibleFocus:el.matches(':focus-visible'),inside:r.top>=0&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth};
      }));
    }
  } finally { await page.close(); }
}

async function main(){
  const {values:o,positionals:p}=parseArgs({allowPositionals:true,options:{
    out:{type:'string'},baseline:{type:'string'},themes:{type:'string',default:'light,dark'},
    browsers:{type:'string',default:'chrome'},sizes:{type:'string',default:'320x568,390x844,768x1024,1024x768,1440x900,1920x1080'},
    reduce:{type:'boolean',default:false},help:{type:'boolean'}
  }});
  if(o.help) return console.log(usage);
  if(!o.out || p.length!==1) throw Error(usage);
  const url=/^(https?|file):/i.test(p[0])?new URL(p[0]).href:pathToFileURL(fs.realpathSync(p[0])).href;
  const dimensions=(o.sizes==='all'?sizes:o.sizes).split(',');
  const themes=o.themes.split(','), browsers=o.browsers.split(',');
  if(dimensions.some(x=>!/^[1-9]\d{2,3}x[1-9]\d{2,3}$/.test(x)) ||
     themes.some(x=>!['light','dark'].includes(x)) ||
     browsers.some(x=>!['chrome','chromium','firefox','webkit'].includes(x))) throw Error(usage);
  const pw=require('playwright');
  fs.mkdirSync(o.out);
  const report={timestamp:new Date().toISOString(),reduced:o.reduce,unavailable:[],runs:[]};
  const save=()=>fs.writeFileSync(path.join(o.out,'report.json'),JSON.stringify(report,null,2));
  for(const engine of browsers) {
    let browser;
    try {
      browser = engine==='chrome' ? await pw.chromium.launch({channel:'chrome'}) : await pw[engine].launch();
    } catch(e) {
      report.unavailable.push({engine,reason:e.message.split('\n')[0]});
      process.exitCode=2; save(); continue;
    }
    try {
      for(const d of dimensions) for(const theme of themes){
        const [width,height]=d.split('x').map(Number);
        const row={engine,version:browser.version(),width,height,theme,shots:[]};
        report.runs.push(row);
        try { await run(browser,o,url,row); }
        catch(e) {row.failure=e.message.slice(0,600); process.exitCode=2;}
        console.log(engine,d,theme,row.failure||('issues '+row.audit.issues.length+', errors '+row.errors.length));
        save();
      }
    } finally {await browser.close();}
  }
}
main().catch(e=>{console.error(e.message); process.exitCode=2;});
