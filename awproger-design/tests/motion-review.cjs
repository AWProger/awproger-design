'use strict';
const {review}=require('../scripts/motion-review.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {pathToFileURL}=require('node:url');
(async()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'motion-review-'));
  const browser=await require('playwright')[process.env.AW_BROWSER||'chromium'].launch();
  try{
    for(const reduced of [false,true]){
      const page=await browser.newPage({reducedMotion:reduced?'reduce':'no-preference'});
      await page.setContent('<style>div{width:40px;height:40px;background:red} @media(prefers-reduced-motion:no-preference){div{transition:transform .3s linear}}</style><button onclick="document.querySelector(\'div\').style.transform=\'translateX(100px)\'">Go</button><div></div>');
      const dir=path.join(root,String(reduced));
      const {rows,times}=await review(page,'button','div',dir,600);
      assert.ok(times.length>=3);
      assert.equal(rows.at(-1).box[0]-rows[0].box[0],100);
      assert.equal(rows.some(r=>r.running>0),!reduced);
      await assert.rejects(review(page,'button','div',dir),/EEXIST/);
      await page.goto(pathToFileURL(path.join(dir,'review.html')).href);
      await page.click('#play');
      await page.waitForFunction(()=>document.querySelector('input').valueAsNumber>0);
      await page.waitForFunction(()=>document.images[0].naturalWidth>0);
      await page.close();
    }
    console.log('PASS geometry, animation count, reduced motion, replay and overwrite protection');
  }finally{await browser.close();fs.rmSync(root,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1});
