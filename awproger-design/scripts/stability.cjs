'use strict'
// Measurements only. Caller supplies selectors and drives any state transitions.
async function inspectLayout(page, options={}) {
 return page.evaluate(async cfg=>{
  await document.fonts.ready
  const issues=[]
  const visible=sel=>sel?[...document.querySelectorAll(sel)].filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility==='visible'):[]
  // A wide desktop checkbox cell can protrude from its mobile grid track.
  for(const [i,row] of visible(cfg.rows||'table tr').entries()){
   const control=row.querySelector('input[type=checkbox]')
   if(!control||!control.getClientRects().length)continue
   const box=control.getBoundingClientRect()
   const walker=document.createTreeWalker(row,NodeFilter.SHOW_TEXT)
   const range=document.createRange()
   let node
   while((node=walker.nextNode())){
    if(!node.data.trim()||getComputedStyle(node.parentElement).visibility!=='visible')continue
    range.setStart(node,node.data.search(/\S/))
    range.setEnd(node,node.data.trimEnd().length)
    const overlaps=[...range.getClientRects()].some(r=>
     Math.min(box.right,r.right)-Math.max(box.left,r.left)>1&&
     Math.min(box.bottom,r.bottom)-Math.max(box.top,r.top)>1)
    if(overlaps){issues.push({rule:'checkbox-text-overlap',i});break}
   }
  }
  const titles=visible(cfg.titles)
  let wrapped=0
  for(const [i,e] of titles.entries()){
   const range=document.createRange()
   range.selectNodeContents(e)
   const rects=[...range.getClientRects()].filter(r=>r.width>0&&r.height>0)
   if(rects.length&&rects.some(r=>r.top>=rects[0].bottom-1))wrapped++
   if(e.scrollWidth>e.clientWidth+1&&['clip','hidden'].includes(getComputedStyle(e).overflowX))
    issues.push({rule:'truncated-title',i})
  }
  if(titles.length>=3&&wrapped/titles.length>(cfg.wrapShare??.25))
   issues.push({rule:'frequent-wrap',wrapped,total:titles.length})
  const [filter]=visible(cfg.filter),[action]=visible(cfg.action),[count]=visible(cfg.count)
  const gap=(x,y)=>Math.max(0,x.left-y.right,y.left-x.right,x.top-y.bottom,y.top-x.bottom)
  if(filter&&action){
   const f=filter.getBoundingClientRect(),a=action.getBoundingClientRect()
   if(innerWidth>=768&&f.width>(cfg.filterWidth??420))issues.push({rule:'wide-filter',width:Math.round(f.width)})
   if(innerWidth>=768&&(f.bottom<=a.top||a.bottom<=f.top||gap(f,a)>48))issues.push({rule:'split-tools'})
   if(count){
    const range=document.createRange()
    range.selectNodeContents(count)
    const r=range.getBoundingClientRect()
    if(r.width&&gap(r,a)>(cfg.countGap??120))issues.push({rule:'remote-count'})
   }
  }
  if(cfg.primary){
   const [e]=visible(cfg.primary)
   if(!e)issues.push({rule:'missing-primary'})
   else{
    const r=e.getBoundingClientRect()
    if(r.bottom>innerHeight||r.top<0)issues.push({rule:'primary-outside'})
    else if(!e.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)))
     issues.push({rule:'covered-primary'})
   }
  }
  return {issues,wrapped,total:titles.length}
 },options)
}

function triage(row,layout={issues:[]}){
 const stop=new Set(['checkbox-text-overlap','missing-action','active-accent-changed','accent-changed','overflow','disabled-action','clipped-action','clipped-label','detached-required','missing-primary','covered-primary','truncated-title','identical-states','state-mismatch'])
 const info=new Set(['disabled-fill-changed'])
 const codes=new Set([...row.issues,...layout.issues].map(i=>i.rule))
 if(row.flow===false)codes.add('failed-flow')
 if(row.delta?.full<0)codes.add('lost-density')
 const blockers=[],review=[]
 for(const code of codes){
  if(code==='failed-flow'||stop.has(code))blockers.push(code)
  else if(!info.has(code))review.push(code)
 }
 return {blockers,review}
}
module.exports={inspectLayout,triage}
