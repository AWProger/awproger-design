'use strict';
const assert=require('node:assert/strict');
const {aggregate}=require('../scripts/vitals.cjs');
const {execFileSync}=require('node:child_process');
const script=require.resolve('../scripts/vitals.cjs');
const run=(...args)=>JSON.parse(execFileSync(process.execPath,[script,...args],{encoding:'utf8'}));
assert.equal(run('test').source,'synthetic');
// Rank boundaries, external order and a partial sample for each metric.
for(const [i,rank] of [1,2,3,3,4,5,6,6,7,8,9,9].entries()){
  const rows=Array.from({length:i+1},(_,k)=>({device:'desktop',inpMs:i+1-k}));
  rows.push({device:'desktop',inpMs:null,cls:0},{device:'mobile',lcpMs:2510});
  const result=aggregate(rows);
  assert.equal(result.provenance,'unverified');
  const g=result.groups.desktop;
  assert.equal(g.values.inpMs.p75,rank);
  assert.equal(g.values.inpMs.missing,1);
  assert.equal(g.coverage.inpMs,(i+1)/(i+2));
  assert.equal(g.values.lcpMs.withinTarget,null);
  assert.equal(g.values.cls.p75,0);
  assert.deepEqual(aggregate(rows.reverse()).groups,result.groups);
}
const group=aggregate([0,.11,.11,1].map(cls=>({device:'tablet',cls}))).groups.tablet;
assert.equal(group.values.cls.p75,.11);
assert.equal(group.values.cls.withinTarget,false);
assert.throws(()=>aggregate([{device:'mobile',cls:0,source:'lab-only'}]));
console.log('PASS synthetic p75, 12 sizes, missing measurements, device isolation, invalid input');
if(process.argv.includes('--lab')){
  for(const profile of ['desktop','mobile']){
    const result=run('lab',profile);
    assert.equal(result.source,'lab-only');
    assert.equal(result.clicks,5);
    console.log(JSON.stringify(result));
  }
}
