'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {performance} = require('node:perf_hooks');

function viewer(times) {
  return `<!doctype html><html lang="ru"><meta charset="UTF-8"><title>Просмотр движения</title>
<style>body{margin:1rem;background:#15191c;color:#ecedeb;font:16px system-ui}img{display:block;max-height:80vh;max-width:100%;margin-top:1rem}input{width:42vw}button,select{padding:.5rem}</style>
<button id="play">Пуск</button> <select aria-label="Скорость"><option value=".25">0.25x</option><option value="1">1x</option></select>
<input type="range" min="0" max="${times.length-1}" value="0" aria-label="Кадр"> <output></output>
<img alt="Запись экрана">
<script>
const times=${JSON.stringify(times)}, $=s=>document.querySelector(s), slider=$('input');
let timer;
function show(i){slider.value=i;$('img').src='frame-'+i+'.jpg';$('output').value=(i+1)+' / '+times.length+' · '+times[i]+' мс'}
function pause(){clearTimeout(timer); timer=null; $('#play').textContent='Пуск'}
function run(i){
  show(i);
  if(i===times.length-1)return pause();
  $('#play').textContent='Пауза';
  timer=setTimeout(()=>run(i+1),(times[i+1]-times[i]) / Number($('select').value));
}
$('#play').onclick=()=>timer?pause():run(+slider.value===times.length-1?0:+slider.value);
slider.oninput=()=>{pause();show(+slider.value)};
show(0);
</script></html>`;
}

async function review(page, trigger, target, out, duration=1200) {
  if(!Number.isInteger(duration)||duration<200||duration>5000)throw Error('duration 200..5000');
  fs.mkdirSync(out); // A fresh directory only.
  const button=page.locator(trigger);
  await button.scrollIntoViewIfNeeded({timeout:5000});
  await button.click({trial:true,timeout:5000});
  const sample=await page.evaluateHandle(({trigger,target})=>{
    const rows=[];
    let start, raf;
    const record=t=>{
      const el=document.querySelector(target);
      const r=el?.getBoundingClientRect();
      const style=el&&getComputedStyle(el);
      rows.push({ms:Math.round(t-start),box:r?[r.x,r.y,r.width,r.height]:null,
        opacity:style?.opacity,origin:style?.transformOrigin,
        running:document.getAnimations().filter(a=>a.playState==='running').length});
      raf=requestAnimationFrame(record);
    };
    document.querySelector(trigger).addEventListener('click',()=>{
      start=performance.now();
      record(start);
    },{capture:true,once:true});
    return ()=>{cancelAnimationFrame(raf);return rows};
  },{trigger,target});
  const times=[];
  async function frame(t){
    await page.screenshot({path:path.join(out,'frame-'+times.length+'.jpg'),quality:80,timeout:5000});
    times.push(t);
  }
  await frame(0);
  await button.click({timeout:5000});
  const start=performance.now();
  do{
    await frame(Math.round(performance.now()-start));
    await page.waitForTimeout(16);
  }while(performance.now()-start<duration);
  await frame(Math.round(performance.now()-start));
  const rows=await sample.evaluate(stop=>stop());
  await sample.dispose();
  if(!rows.length||!rows.some(r=>r.box)) throw Error('Click or target not observed');
  const result={times,rows,viewport:page.viewportSize(),reduced:await page.evaluate(()=>matchMedia('(prefers-reduced-motion: reduce)').matches)};
  fs.writeFileSync(path.join(out,'motion.json'),JSON.stringify(result,null,2));
  fs.writeFileSync(path.join(out,'review.html'),viewer(times));
  return result;
}
module.exports={review};
if(require.main===module)(async()=>{
  const [url,trigger,target,out,width='1440',ms='1200',mode='normal']=process.argv.slice(2);
  if(!out||!['normal','reduced'].includes(mode)||!Number.isInteger(+width)||+width<320||+width>3840||!['file:','http:','https:'].includes(new URL(url).protocol))
    throw Error('URL triggerCSS targetCSS newDirectory [width] [ms] [normal|reduced]');
  const browser=await require('playwright')[process.env.AW_BROWSER||'chromium'].launch();
  try{
    const page=await browser.newPage({viewport:{width:+width,height:820},reducedMotion:mode==='reduced'?'reduce':'no-preference'});
    await page.goto(url);
    const result=await review(page,trigger,target,out,+ms);
    console.log(result.times.length,'frames,',result.rows.length,'samples');
  }finally{await browser.close()}
})().catch(err=>{console.error(err.message);process.exitCode=1});
