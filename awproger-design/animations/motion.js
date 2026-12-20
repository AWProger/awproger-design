(() => {
  'use strict';
  const durations = { fast: 160, normal: 320, scene: 620 };
  const ease = { out: 'cubic-bezier(.2,.75,.2,1)', both: 'cubic-bezier(.45,0,.25,1)' };
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let enabled = true;
  const active = () => enabled && !reduce.matches && !document.hidden;
  const blocks = new Map(), players = new Set();
  const limit = (n,a,b) => Math.min(b,Math.max(a,n));

  function play(el, frames, options = {}) {
    if (!active()) return;
    const player = el.animate(frames, {duration:durations.normal,easing:ease.out,...options});
    players.add(player);
    player.onfinish = player.oncancel = () => players.delete(player);
    return player;
  }

  function mount(el) {
    if (blocks.has(el)) return;
    const canvas = el.matches('canvas[data-particles]');
    const ctx = canvas && el.getContext('2d');
    const light = el.hasAttribute('data-light');
    const icon = el.querySelector('[data-magnet]');
    const tilt = el.querySelector('[data-tilt]');
    const plane = el.querySelector('[data-depth]');
    const original = el.style.backgroundImage;
    const signal = new AbortController();
    const opts = {signal:signal.signal, passive:true};
    let visible = false, frame = 0, x=0, y=0, vx=0, vy=0, tx=0, ty=0;
    let point=null,w=0,h=0,last=0,slow=0,good=0,density=1,inside=false;
    let seed=4589;
    const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
    const dots = ctx ? Array.from({length:160},()=>[rand(),rand(),rand()*6.28]) : [];
    function paint(t, moving) {
      if (!ctx) return;
      const fade = moving ? 1-.75*limit(scrollY/Math.max(innerHeight,1),0,1) : .25;
      const count = Math.ceil(limit(w*h/950,12,160)*density);
      ctx.clearRect(0,0,w,h);
      ctx.fillStyle = getComputedStyle(el).getPropertyValue('--aw-dust').trim() || '#55cbaf';
      for (let i=0;i<count;i++) {
        const [a,b,p]=dots[i];
        let u=a*w+Math.sin(t/950+p)*6, v=b*h+Math.cos(t/1200+p)*8;
        const dx=u-(x+.5)*w, dy=v-(y+.5)*h;
        const k=inside && moving ? Math.max(0,1-Math.hypot(dx,dy)/95) : 0;
        ctx.globalAlpha=(.35+.6*a)*fade;
        ctx.fillRect(u+dx*k,v+dy*k,2+k*3,2+k*3);
      }
    }
    function tick(t) {
      frame=0;
      if (!active() || !visible || !el.isConnected) return stop();
      if(point){
        const rect=source.getBoundingClientRect();
        tx=limit((point.clientX-rect.left)/Math.max(1,rect.width)-.5,-.5,.5);
        ty=limit((point.clientY-rect.top)/Math.max(1,rect.height)-.5,-.5,.5);
        point=null;
      }
      const gap=last?t-last:16, dt=Math.min(gap,32)/1000;
      last=t;
      if (ctx) {
        slow=gap>26 ? slow+1 : 0;
        good=gap<20 ? good+1 : 0;
        if (slow>=10) {density=Math.max(.25,density-.25); slow=0;}
        if (good>=180) {density=Math.min(1,density+.25); good=0;}
      }
      // Damped spring with bounded integration step.
      vx+=((tx-x)*200-vx*24)*dt; vy+=((ty-y)*200-vy*24)*dt;
      x+=vx*dt; y+=vy*dt;
      if (light) {
        el.style.setProperty('--aw-x',(50+x*100)+'%');
        el.style.setProperty('--aw-y',(50+y*100)+'%');
        el.style.backgroundImage='radial-gradient(circle at var(--aw-x) var(--aw-y), var(--aw-glow, #53e4b638), transparent 65%)';
      }
      if(icon) icon.style.translate=x*16+'px '+y*16+'px';
      if(tilt) tilt.style.transform='perspective(750px) rotateX('+(-y*10)+'deg) rotateY('+x*12+'deg)';
      if(plane) plane.style.translate=x*24+'px '+y*24+'px';
      paint(t,true);
      if(ctx || Math.hypot(tx-x,ty-y,vx,vy)>.001) frame=requestAnimationFrame(tick);
      else last=0;
    }
    function start() {
      if(frame || !active() || !visible) return;
      if(ctx) el.dataset.running='true';
      frame=requestAnimationFrame(tick);
    }
    function stop() {
      point=null; cancelAnimationFrame(frame); frame=last=x=y=tx=ty=vx=vy=0; inside=false;
      if(ctx) {el.dataset.running='false'; paint(0,false);}
      if(light) {
        el.style.backgroundImage=original;
        el.style.removeProperty('--aw-x'); el.style.removeProperty('--aw-y');
      }
      if(icon) icon.style.translate='';
      if(plane) plane.style.translate='';
      if(tilt) tilt.style.transform='';
    }
    const source=ctx ? el.parentElement : el;
    source.addEventListener('pointermove', e=>{
      if(!active() || !visible || e.pointerType==='touch') return;
      point=e; inside=true; start();
    },opts);
    source.addEventListener('pointerleave',()=>{point=null;tx=ty=0;inside=false;start();},opts);
    const io=new IntersectionObserver(([entry])=>{
      visible=entry.isIntersecting;
      if(visible && active()) start(); else stop();
    });
    io.observe(el);
    const ro=ctx && new ResizeObserver(([entry])=>{
      w=entry.contentRect.width; h=entry.contentRect.height;
      const scale=Math.min(1.5,devicePixelRatio,Math.sqrt(1500000/Math.max(1,w*h)));
      el.width=Math.round(w*scale); el.height=Math.round(h*scale);
      ctx.setTransform(scale,0,0,scale,0,0);
      paint(0,false);
    });
    if(ro) ro.observe(el);
    blocks.set(el,{start,stop,destroy(){stop();signal.abort();io.disconnect();if(ro)ro.disconnect();blocks.delete(el);}});
  }
  function refresh() {
    if(!active()) for(const p of players) p.cancel();
    for(const b of blocks.values()) active()?b.start():b.stop();
    document.dispatchEvent(new CustomEvent('aw-motion-change'));
  }
  const scan = (root=document)=>root.querySelectorAll('[data-light],canvas[data-particles],[data-motion]').forEach(mount);
  function boot(){
    scan();
    new MutationObserver(()=>{
      for(const [el,b] of blocks) if(!el.isConnected) b.destroy();
    }).observe(document.body,{childList:true,subtree:true});
  }
  reduce.addEventListener('change',refresh);
  document.addEventListener('visibilitychange',refresh);
  window.AWMotion={scan,active,play,durations,ease,enable(value){enabled=!!value;refresh();},
    destroy(root){for(const [el,b] of blocks) if(root===el || root.contains(el)) b.destroy();}};
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',boot,{once:true}); else boot();
})();
