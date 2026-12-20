// One viewport, independent of the report and its visibility.
(()=>{
 const c=document.querySelector('#terrain'),ctx=c.getContext('2d');
 const light=matchMedia('(prefers-color-scheme:light)'),m=AWMotion;
 const events=new AbortController(),on=(el,name,fn)=>el.addEventListener(name,fn,{passive:true,signal:events.signal});
 const {sin,cos,PI,abs,min,max,exp}=Math;
 let w,h,frame,last=0,time=0,x=.5,y=.5,tx=x,ty=y,step=0,phase=0,dim=0;
 let seed=85;
 function random(){seed=seed*16807%2147483647;return seed/2147483647}
 const dots=Array.from({length:960},()=>[random(),random(),random(),random()]);
 function paint(){
  const day=light.matches, u=phase*2*PI/3, hue=32+128*sin(u)**2+82*sin(u);
  const tone=(a,l=70,d=31,offset=0)=>'hsla('+(hue+offset)+',80%,'+(day?d:l)+'%,'+a+')';
  const cx=w*x,cy=h*y,short=w<650;
  const burst=abs(sin(phase*PI));
  ctx.clearRect(0,0,w,h);
  function glow(px,py,r,alpha){
   const g=ctx.createRadialGradient(px,py,0,px,py,r);
   g.addColorStop(0,tone(alpha));g.addColorStop(1,tone(0));
   ctx.fillStyle=g;ctx.fillRect(px-r,py-r,r*2,r*2);
  }
  glow(cx,cy,min(w,h)*.34,.105);
  const horizon=h*(short?.64:.55);
  glow(w*.09,horizon,w*.34,.23);glow(w*.91,horizon,w*.34,.21);
  ctx.lineWidth=1;ctx.strokeStyle=tone(.085);
  ctx.beginPath();
  for(let k=-6;k<=6;k++){
   const px=w*.5+k*max(90,w/10);
   ctx.moveTo(px,0);ctx.lineTo(px,h);
  }
  for(let py=74;py<h;py+=112){ctx.moveTo(0,py);ctx.lineTo(w,py)}
  ctx.stroke();
  // Broken orbital scales behind the ridge.
  ctx.save();ctx.translate(w*.5+(x-.5)*26,horizon+(y-.5)*16);
  const r=min(w*.405,h*.45);
  for(let i=0;i<3;i++){
   ctx.beginPath();ctx.setLineDash(i===1?[1,7]:[]);
   ctx.strokeStyle=tone(i===1?.44:.19);
   ctx.arc(0,0,r+i*13,PI*.9,PI*2.1);ctx.stroke();
  }
  for(let i=0;i<5;i++){
   const a=PI*(1.5+.47*sin(time*.14+i*2.5));
   const px=cos(a)*(r+26),py=sin(a)*(r+26);
   ctx.fillStyle=tone(.95,86);ctx.beginPath();ctx.arc(px,py,2+i%2,0,PI*2);ctx.fill();
  }
  ctx.restore();
  const n=short?36:64,cols=Math.ceil(w/9),amp=min(h*.29,w*.25);
  for(let j=0;j<n;j++){
   const z=j/n,b=z*6+u,offset=time*.49+z*2;
   ctx.beginPath();
   for(let k=0;k<=cols;k++){
    const p=k/cols,px=p*w,edge=abs(2*p-1);
    const near=exp(-((px-cx)**2)/25000);
    const peak=sin(8*p+offset+u)*.39+cos(16*p-b+time*.34)*.27+sin(23*p+b+time*.32)*.15;
    const py=horizon+amp*(.65+z*.95-edge*(1.15+.32*cos(b)+peak))+(cy-h*.65)*near*.18*edge;
    ctx.lineTo(px,py);
    if(j%4===0&&k%2===0){
     const d=dots[(j*17+k)%dots.length];
     ctx.fillStyle=tone(.3+d[2]*.7,85);
     ctx.fillRect(px+burst*(d[0]-.5)*190,py+burst*(d[1]-.5)*320,2,2);
    }
   }
   ctx.strokeStyle=tone((1-burst*.94)*(.16+.48*(1-z)),82-z*32,36,10-30*z);
   ctx.lineWidth=j%8===0?1.45:.72;ctx.stroke();
  }
  for(let k=0;k<min(960,w*.62);k++){
   const [a,b,s,q]=dots[k],px=a*w+sin(b*84+time*.35)*12+(x-.5)*s*36,py=((b+2-time*.012*(s+.23))%1+1)%1*h;
   const size=.6+1.9*s*s,alpha=.45+.29*sin(q*73+time*1.5);
   ctx.fillStyle=tone(alpha,88);ctx.fillRect(px,py,size,size);
   if(q>.967){ctx.fillRect(px-3,py,8,.7);ctx.fillRect(px,py-3,.7,8)}
  }
   // Keep a quiet reading zone regardless of the wave phase.
  ctx.save();
  ctx.globalCompositeOperation='destination-out';
  ctx.translate(w/2,h*.37+26);
  ctx.scale(min(w*.62,500),max(210,h*.33));
  const mask=ctx.createRadialGradient(0,0,.4,0,0,1);
  mask.addColorStop(0,'rgba(0,0,0,.84)');mask.addColorStop(1,'transparent');
  ctx.fillStyle=mask;ctx.fillRect(-1,-1,2,2);ctx.restore();
 }
 function tick(now){
  if(!c.isConnected){events.abort();c.dataset.running='false';return}
  frame=requestAnimationFrame(tick);
  if(now-last<(dim>.9?60:31))return;
  const dt=min(64,now-last)/1000;last=now;time+=dt;
  x+=(tx-x)*dt*6;y+=(ty-y)*dt*6;
  phase=min(step,phase+dt*1.1);
  paint();
 }
 function sync(){
  document.body.style.setProperty('--ink',(light.matches?['#853a19','#15516b','#644023']:['#ffca91','#92dffe','#ffe3bf'])[step%3]);
  cancelAnimationFrame(frame);
  document.dispatchEvent(new Event("aw-palette"));
  c.dataset.running=String(m.active());
  if(!m.active()){phase=step;x=y=tx=ty=.5}
  if(document.hidden)return;
  fade();paint();if(m.active())frame=requestAnimationFrame(tick);
 }
 function resize(){
  w=c.clientWidth;h=c.clientHeight;
  const scale=min(devicePixelRatio,1.5,Math.sqrt(1800000/max(1,w*h)));
  c.width=Math.round(w*scale);c.height=Math.round(h*scale);
  ctx.setTransform(scale,0,0,scale,0,0);fade();sync();
 }
 function fade(){dim=min(1,max(0,scrollY/(h*.78)));c.style.opacity=m.active()?1-.79*dim:.32}
 on(window,'pointermove',e=>{if(m.active()&&!e.target.closest('section,header,button,input')){tx=e.clientX/w;ty=e.clientY/h;c.dataset.x=tx.toFixed(2)}});
 on(document.documentElement,'pointerleave',()=>{tx=ty=.5});
 on(window,'scroll',fade);on(window,'resize',resize);
 on(light,'change',sync);on(document,'aw-motion-change',sync);
 on(document.querySelector('#next'),'click',()=>{
  phase=step++;document.querySelector('#preset').textContent=['01 / Золотой час','02 / Полярная ночь','03 / Утренний туман'][step%3];
  sync();
 });
 const io=new IntersectionObserver(entries=>{for(const e of entries)if(e.isIntersecting){
  io.unobserve(e.target);m.play(e.target,[{opacity:.65},{opacity:1}],{duration:430});
 }});
 document.querySelectorAll('section').forEach(el=>io.observe(el));
 resize();
})();
