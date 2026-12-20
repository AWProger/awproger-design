(() => {
  const {play,active,durations,ease}=AWMotion;
  const toggles=new WeakMap();
  function reveal(button,panel,event){
    const opening=button.getAttribute('aria-expanded')!=='true';
    button.setAttribute('aria-expanded',String(opening));
    panel.inert=!opening;
    const old=toggles.get(panel);
    if(old && active()){ old.reverse(); return; }
    panel.hidden=false;
    const r=panel.getBoundingClientRect();
    const spot=event?.detail ? (event.clientX-r.left)+'px '+(event.clientY-r.top)+'px' : '50% 0%';
    const frames=[{clipPath:'circle(0px at '+spot+')'},{clipPath:'circle('+Math.ceil(Math.hypot(r.width,r.height)+Math.hypot(button.offsetWidth,button.offsetHeight)+64)+'px at '+spot+')'}];
    const p=play(panel,opening?frames:frames.reverse(),{easing:ease.both});
    if(!p){panel.hidden=!opening;return;}
    toggles.set(panel,p);
    p.finished.then(done,done);
    function done(){
      if(toggles.get(panel)!==p)return;
      panel.hidden=button.getAttribute('aria-expanded')==='false';
      toggles.delete(panel);
    }
  }
  function count(el,n) {
    const from=Number(el.textContent)||0;
    const format=v=>String(Math.round(v));
    const start=performance.now();
    let id;
    function finish(){
      cancelAnimationFrame(id); el.textContent=format(n);
      document.removeEventListener('aw-motion-change',finish);
      el.removeEventListener('aw-count',finish);
    }
    el.dispatchEvent(new Event('aw-count'));
    el.addEventListener('aw-count',finish);
    document.addEventListener('aw-motion-change',finish);
    function step(t){
      const k=Math.min(1,(t-start)/durations.scene);
      if(!active() || !el.isConnected || k>=1 || !el.checkVisibility()) return finish();
      el.textContent=format(from+(n-from)*(1-(1-k)**3));
      id=requestAnimationFrame(step);
    }
    step(start);
  }
  function draw(el){
    el.setAttribute('pathLength','1');
    return play(el,[{strokeDasharray:'1',strokeDashoffset:1},{strokeDasharray:'1',strokeDashoffset:0}],{duration:durations.scene});
  }
  function sequence(items){
    Array.from(items).forEach((el,i)=>play(el,[{opacity:0,translate:'0 6px'},{opacity:1,translate:'0 0'}],{delay:Math.min(i,4)*45,fill:'backwards'}));
  }
  function success(el){
    return play(el,[{scale:1},{scale:1.05},{scale:1}],{duration:durations.fast});
  }
  function change(update) {
    if(!active() || !document.startViewTransition) return update();
    return document.startViewTransition(update);
  }
  function shimmer(el){
    return play(el,[{backgroundPosition:'100% 0'},{backgroundPosition:'0% 0'}],{duration:durations.scene});
  }
  function speed(el){
    let prev=scrollY, time=performance.now(), id=0, current;
    function read(t){
      id=0;
      const v=Math.abs(scrollY-prev)/Math.max(1,t-time);
      time=t; prev=scrollY;
      current?.cancel();
      current=play(el,[{scale:Math.min(6,1+v)+' 1'},{scale:'1 1'}]);
    }
    function onScroll(){if(active() && !id) id=requestAnimationFrame(read);}
    addEventListener('scroll',onScroll,{passive:true});
    return ()=>{cancelAnimationFrame(id);current?.cancel();removeEventListener('scroll',onScroll);};
  }
  Object.assign(AWMotion,{reveal,count,draw,sequence,success,change,shimmer,speed});
})();