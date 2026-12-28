const {run}=require('../scripts/inspect.cjs');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'inspect-test-'));
 const file=path.join(dir,'page.html');
 const build=h=>fs.writeFileSync(file,`<!doctype html><meta charset=utf-8><style>
 body{color:black;background:white} @media(prefers-color-scheme:dark){body{background:black}}
 button{height:${h}px}h1{font-size:90px;margin-top:250px}main,button,section{border-radius:4px}
 section{background:linear-gradient(${h===32?"red":"green"},blue)}aside{height:350px}
 </style><main><div><small>hello</small><h1>Generic</h1></div><section><p>Новый уровень</p></section><section><p>100%</p></section><section><p>x</p></section>
 <button>A</button><button style="height:47px">B</button><aside aria-hidden="true"></aside></main>`);
 const entry={url:file,regions:{cta:'button:first-of-type',fixed:'h1',color:'section:first-of-type'},text:{title:'h1'}};
 const cfg={widths:[390],components:{cta:'button'},palette:{dark:['#fff']},interval:1,brand:['example'],pages:[{id:'a',...entry},{id:'b',...entry,text:{}}]};
 build(32);
 const before=path.join(dir,'before');
 const first=await run(cfg,before);
 assert.equal(first.rows.length,4);
 const flags=first.rows[0].flags.map(x=>x.rule);
 for(const key of ['repeated-blocks','generic-copy','title-scale','gap','effect','decoration','same-radius','eyebrow','verify-claim','brand-check'])assert(flags.includes(key),key);
 assert(first.review.some(r=>r.rule==='component-drift'));
 assert(first.review.some(r=>r.rule==='same-layout'));
 const dark=first.rows.find(r=>r.theme==='dark'&&r.id==='a');
 assert(dark.colors.length);
 assert.equal(dark.text[0].min,1);
 assert.equal(first.rows[0].text[0].ratios.length,5);
 assert.equal(first.rows[0].text[0].min,21);
 build(42);
 const next=await run(cfg,path.join(dir,'after'),before);
 assert(next.rows.every(r=>r.regions[0].diff.resized));
 assert(next.rows.every(r=>r.regions[1].diff.changed===0 && r.regions[2].diff.changed>0));
 console.log('PASS 10 heuristics, layout, component drift, palette, 5 contrast samples per theme, resized regions');
})().catch(e=>{console.error(e);process.exitCode=1});
