// The particles connect the edges of the active panel. The actual UI stays usable.
(()=>{
 const $=id=>document.getElementById(id), c=$('dust'),ctx=c.getContext('2d'),hud=$('hud');
 let detail=false,animation=0,started,visible=true;
 const particles=Array.from({length:340},(_,i)=>({
  x:((i*83)%347)/347,y:((i*59)%337)/337,d:(i%23)/23
 }));
 function finish(){
  cancelAnimationFrame(animation);animation=0;
  ctx.clearRect(0,0,c.width,c.height);
  c.dataset.state=detail?'detail':'summary';
 }
 function frame(t){
  const k=Math.min(1,(t-started)/750);
  if(!AWMotion.active()||!visible||k>=1)return finish();
  const f=1-(1-k)**3;
  ctx.clearRect(0,0,c.width,c.height);
  ctx.fillStyle=getComputedStyle(hud).color;
  for(const {x,y,d} of particles){
   const side=x<.5?-1:1;
   const px=(x-.5)*c.width*(1-f)+side*(Math.min(hud.offsetWidth*.5,c.width*.43)+d*16)*f;
   const py=(y-.5)*c.height*(1-f)+(y-.5)*hud.offsetHeight*f;
   ctx.globalAlpha=Math.sin(k*Math.PI)*(.35+d*.65);
   ctx.fillRect(c.width/2+px,c.height/2+py,1+d*2,1+d*2);
  }
  animation=requestAnimationFrame(frame);
 }
 $('scatter').onclick=()=>{
  finish();detail=!detail;
  $('mode').textContent=detail?'Детали':'Сводка';
  $('readout').inert=detail;$('detail').inert=!detail;
  if(!visible||!AWMotion.active())return finish();
  c.width=c.clientWidth;c.height=c.clientHeight;
  c.dataset.state='moving';started=performance.now();
  const content=detail?$('detail'):$('readout');
  content.getAnimations().forEach(p=>p.cancel());
  AWMotion.play(content,[{opacity:.35,filter:'blur(3px)'},{opacity:1,filter:'blur(0)'}],{duration:360});
  animation=requestAnimationFrame(frame);
 };
 new IntersectionObserver(([e])=>{visible=e.isIntersecting;if(!visible)finish()}).observe(c);
 document.addEventListener('aw-motion-change',finish);
 finish();
})();
