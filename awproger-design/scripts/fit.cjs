'use strict';
// Inspect rendered labels without mutating customer markup or logging their text.
async function inspectFit(page,options={}){
 return page.evaluate(async cfg=>{
  await document.fonts.ready
  const issues=[], labels=[], secondary=[]
  const shown=q=>[...document.querySelectorAll(q)].filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden')
  for(const [i,e] of shown(cfg.labels||'label').entries()){
   const walk=document.createTreeWalker(e,NodeFilter.SHOW_TEXT), lines=[], chars=[]
   const range=document.createRange()
   let n
   while((n=walk.nextNode())){
    if(n.parentElement.closest('textarea,select,button,option,small,[role=alert],[hidden]'))continue
    for(let j=0;j<n.length;j++){
     if(/\s/.test(n.data[j]))continue
     range.setStart(n,j);range.setEnd(n,j+1)
     const r=range.getBoundingClientRect()
     if(!r.height||!r.width)continue
     const y=r.top+r.height/2
     let line=lines.findIndex(t=>Math.abs(t-y)<r.height*.55)
     if(line<0)line=lines.push(y)-1
     chars.push({line,star:n.data[j]==='*'||n.data[j]==='＊'})
    }
   }
   const last=chars.at(-1),prev=chars.at(-2)
   if(last?.star&&last.line!==prev?.line)issues.push({rule:'detached-required',i})
   if(lines.length>(cfg.maxLines??2))issues.push({rule:'long-label',i,lines:lines.length})
   const s=getComputedStyle(e)
   if((e.scrollWidth>e.clientWidth+1&&['hidden','clip'].includes(s.overflowX))||
      (e.scrollHeight>e.clientHeight+1&&['hidden','clip'].includes(s.overflowY)))issues.push({rule:'clipped-label',i})
   labels.push({lines:lines.length,marker:!!last?.star})
  }
  const ctx=document.createElement('canvas').getContext('2d',{willReadFrequently:true})
  function solid(c){
   const m=c.match(/^rgb\((\d+), (\d+), (\d+)\)$/)
   if(m)return m.slice(1).map(Number)
   if(!ctx||!CSS.supports('color',c))return null
   ctx.clearRect(0,0,1,1)
   ctx.fillStyle=c
   ctx.fillRect(0,0,1,1)
   const [r,g,b,alpha]=ctx.getImageData(0,0,1,1).data
   return alpha===255?[r,g,b]:null
  }
  function luminance(rgb){
   return rgb.map(v=>v/255).reduce((sum,v,i)=>sum+[.2126,.7152,.0722][i]*(v<=.04045?v/12.92:((v+.055)/1.055)**2.4),0)
  }
  function ratio(e){
   const fg=solid(getComputedStyle(e).color)
   if(!fg)return null
   let bg=null
   for(let p=e;p;p=p.parentElement){
    const s=getComputedStyle(p)
    if(+s.opacity<1||s.filter!=='none'||s.mixBlendMode!=='normal')return null
    if(bg)continue
    if(s.backgroundImage!=='none')return null
    if(s.backgroundColor==='rgba(0, 0, 0, 0)')continue
    bg=solid(s.backgroundColor)
    if(!bg)return null
   }
   if(!bg)return null
   const l=[luminance(fg),luminance(bg)].sort((a,b)=>a-b)
   return (l[1]+.05)/(l[0]+.05)
  }
  for(const [i,e] of shown(cfg.secondary||'.meta,.muted,small,[role=status]').entries()){
   if(!e.textContent.trim())continue
   const size=parseFloat(getComputedStyle(e).fontSize), c=ratio(e)
   secondary.push({i,size,contrast:c===null?null:Number(c.toFixed(2))})
   if(size<(cfg.minFont??13))issues.push({rule:'small-secondary',i})
   if(c===null)issues.push({rule:'manual-contrast',i})
   else if(c<(cfg.minContrast??4.5))issues.push({rule:'low-secondary-contrast',i})
  }
  for(const [i,e] of shown('button:disabled,button[aria-disabled=true]').entries()){
   const s=getComputedStyle(e)
   if(s.borderTopStyle==='dashed'&&parseFloat(s.borderTopWidth)>0)issues.push({rule:'dashed-disabled',i})
  }
  for(const [i,e] of shown('input[placeholder],textarea[placeholder]').entries()){
   const s=getComputedStyle(e),hint=getComputedStyle(e,'::placeholder')
   if(hint.color===s.color&&hint.fontStyle===s.fontStyle&&hint.fontWeight===s.fontWeight&&+hint.opacity===1)
    issues.push({rule:'ambiguous-placeholder',i})
  }
  return {labels,secondary,issues}
 },options)
}
async function buttonState(page,selector){
 return page.locator(selector).evaluate(e=>{
  const s=getComputedStyle(e),r=e.getBoundingClientRect()
  return {disabled:e.matches(':disabled,[aria-disabled=true]'),color:s.color,fill:s.backgroundColor,
   image:s.backgroundImage,border:s.border,opacity:s.opacity,width:r.width,height:r.height}
 })
}
function compareButton(off,on){
 const result=[]
 if(!off.disabled||on.disabled)result.push('state-mismatch')
 if(['fill','color','border','opacity','image'].every(k=>off[k]===on[k]))result.push('identical-states')
 else if(off.fill===on.fill&&off.image===on.image)result.push('same-fill')
 if(Math.abs(off.width-on.width)>1||Math.abs(off.height-on.height)>1)result.push('button-shift')
 return result
}
module.exports={inspectFit,buttonState,compareButton}
