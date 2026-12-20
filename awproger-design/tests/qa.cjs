// Regression controls. Run only on synthetic local pages.
const fs=require('node:fs'), path=require('node:path'), os=require('node:os');
const assert=require('node:assert/strict'),{execFileSync}=require('node:child_process');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'aw-qa-'));
function run(name,color,base) {
  const f=path.join(dir,name+'.html'), out=path.join(dir,name);
  fs.writeFileSync(f,'<!doctype html><html lang="ru"><meta charset="utf-8"><title>Контроль</title><body style="background:white;color:'+color+'"><h1>Пример</h1><button aria-label="Пример">+</button><div style="width:530px;height:80px;background:'+color+'"></div></body></html>');
  execFileSync(process.execPath,[path.join(__dirname,'../scripts/qa.cjs'),f,'--out',out,'--sizes','390x844','--themes','light','--reduce',...(base?['--baseline',path.join(dir,base)]:[])]);
  return JSON.parse(fs.readFileSync(path.join(out,'report.json'))).runs[0];
}
const before=run('before','#111');
assert(before.audit.overflowPx>0 && before.audit.checked>0);
assert(!before.audit.issues.some(i=>i.type==='lowContrast'));
const same=run('same','#111','before');
assert(same.shots.length===2 && same.shots.every(s=>s.diff.changed===0));
const changed=run('changed','#ddd','before');
assert(changed.shots.every(s=>s.diff.changed>20000));
assert(changed.audit.issues.some(i=>i.type==='lowContrast'));
console.log('PASS stable and changed pixels, low contrast, overflow',dir);
