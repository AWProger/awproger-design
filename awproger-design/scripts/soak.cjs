'use strict';
const {chromium} = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {promisify} = require('node:util');
const exec = promisify(require('node:child_process').execFile);

async function gpu(pid) {
  if (!pid || process.platform !== 'win32') return {unavailable:'Windows Chrome GPU process required'};
  try {
    const {stdout} = await exec(process.env.AW_QA_PWSH || 'powershell.exe',['-NoProfile','-NonInteractive','-File',
      path.join(__dirname,'gpu.ps1'),'-ChromeGpuPid',String(pid)],{windowsHide:true,timeout:8000});
    return JSON.parse(stdout.trim());
  } catch(e) { return {pid,unavailable:e.message.slice(0,300)}; }
}

async function main() {
  const [, , file, duration='180'] = process.argv;
  const seconds=Number(duration);
  if (!file || !Number.isInteger(seconds) || seconds<10 || seconds>3600)
    throw Error('node soak.cjs NEW_REPORT.json [seconds 10..3600]');
  const report = {seconds,started:new Date().toISOString(),samples:[],errors:[],complete:false};
  const save = ()=>fs.writeFileSync(file,JSON.stringify(report,null,2));
  fs.writeFileSync(file,'{}',{flag:'wx'});
  const browser=await chromium.launch({channel:'chrome'});
  try {
    report.chrome=browser.version();
    const page=await browser.newPage({viewport:{width:1280,height:800},colorScheme:'dark',serviceWorkers:'block'});
    page.setDefaultTimeout(5000);
    page.on('pageerror',e=>report.errors.push(e.message));
    await page.context().setOffline(true);
    await page.route(/^https?:/,route=>route.abort());
    const controller=await browser.newBrowserCDPSession();
    const client=await page.context().newCDPSession(page);
    await client.send('Performance.enable');
    await page.goto(pathToFileURL(path.join(__dirname,'../components/index.html')).href);
    let cycles=0;
    async function cycle() {
      for (const view of [1,0]) {
        await page.locator('[data-view="'+view+'"]').click();
        await page.locator('#theme').click();
        await page.mouse.move(200,300);
        await page.mouse.move(900,350,{steps:10});
        await page.mouse.wheel(0,650);
        await page.locator('[data-price] button').first().click();
        await page.locator('#open').click();
        await page.locator('dialog[open] button').click();
        await page.locator('#clear').click();
        await page.mouse.wheel(0,-3000);
        await page.waitForTimeout(300);
      }
      if (!await page.evaluate(()=>document.querySelector('#open').disabled &&
        document.querySelector('[data-view="0"]').getAttribute('aria-pressed')==='true' &&
        document.querySelector('#theme').checked && !document.querySelector('dialog[open]')))
        throw Error('Cycle did not restore expected UI');
      cycles++;
    }
    await cycle();
    cycles=0;
    const begin=performance.now();
    let prev;
    async function sample() {
      await client.send('HeapProfiler.collectGarbage');
      const {usedSize}=await client.send('Runtime.getHeapUsage');
      const dom=await client.send('Memory.getDOMCounters');
      const metrics=Object.fromEntries((await client.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]));
      const {processInfo}=await controller.send('SystemInfo.getProcessInfo');
      const elapsedMs=Math.round(performance.now()-begin);
      const gpuPid=processInfo.find(p=>p.type.toLowerCase()==='gpu')?.id;
      const processes=processInfo.map(({id,type,cpuTime})=>{
        const old=prev?.processes.find(p=>p.id===id && p.type===type);
        return {id,type,cpuTime,corePct:old?+(100000*(cpuTime-old.cpuTime)/(elapsedMs-prev.elapsedMs)).toFixed(2):null};
      });
      const row={elapsedMs,cycles,heapAfterGcBytes:usedSize,...dom,layoutCount:metrics.LayoutCount,
        taskSeconds:metrics.TaskDuration,processes,gpu:await gpu(gpuPid)};
      prev=row;
      report.samples.push(row);
      save();
      console.log(elapsedMs,cycles,usedSize,dom.nodes,dom.jsEventListeners,row.gpu.maxEnginePct??'GPU unavailable');
    }
    await sample();
    let next=10000;
    while(performance.now()-begin < seconds*1000) {
      await cycle();
      if(performance.now()-begin>=next) {
        await sample();
        next+=10000;
      }
    }
    if(prev.cycles!==cycles) await sample();
    report.complete=true;
  } catch(e) {report.errors.push(e.message);throw e;}
  finally {save();await browser.close();}
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
