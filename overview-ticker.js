/* 总览动态提醒。自动切换时不打断屏幕阅读器。 */
(function(root){
'use strict';
const mounted=new WeakMap();
function mount(el,items){
  mounted.get(el)?.();
  const seen=new Set(),rows=[];
  for(const item of Array.isArray(items)?items:[]){
    if(!item||!String(item.id??'').trim()||!String(item.title??'').trim()||seen.has(item.id))continue;
    rows.push(item);seen.add(item.id);
  }
  const n=rows.length;
  if(!n){el.replaceChildren();return ()=>{}}
  const doc=el.ownerDocument,reduce=root.matchMedia?.('(prefers-reduced-motion: reduce)');
  let active=0,paused=root.LabStudio?.quiet?.()??!!reduce?.matches,hover=false,focus=false,dead=false,timer,observer;
  const panel=doc.createElement('section');
  panel.className='ovt';
  panel.setAttribute('aria-label','动态提醒');
  const svg=d=>'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+d+'"/></svg>';
  const control=(key,text,path)=>'<button type="button" data-ot="'+key+'" aria-label="'+text+'" title="'+text+'">'+svg(path)+'</button>';
  panel.innerHTML='<strong>'+svg('M5 11a7 7 0 1 1 14 0c0 4 2 4 2 6H3c0-2 2-2 2-6M10 20q2 2 4 0')+'动态提醒</strong>'+
    '<button class="ovt-item" type="button" data-ot="detail" aria-live="off" aria-atomic="true"></button>'+
    '<div class="ovt-controls">'+(n>1?'<span class="ovt-count"></span>'+control('prev','上一条提醒','M6 15l6-6 6 6')+
    control('play','暂停滚动','M8 5v14M16 5v14')+control('next','下一条提醒','M6 9l6 6 6-6'):'')+
    '<button class="ovt-all" type="button" data-ot="all">全部提醒'+svg('M9 6l6 6-6 6')+'</button></div>';
  el.replaceChildren(panel);
  const item=panel.querySelector('.ovt-item'),play=panel.querySelector('[data-ot="play"]'),count=panel.querySelector('.ovt-count');
  function draw(step=0){
    active=(active+step+n)%n;
    const v=rows[active],meta=[v.region,v.kind].filter(Boolean).join(' · ');
    const line=doc.createElement('span');
    line.className='ovt-line';
    for(const [tag,text] of [['time',v.date],['b',meta],['em',v.level==='重点'?'重点':''],['span',v.title]]){
      if(!text)continue;
      const node=doc.createElement(tag);
      node.textContent=text;
      line.append(node);
    }
    const label=[v.date,meta,v.level==='重点'?'重点':'',v.title].filter(Boolean).join('　');
    item.setAttribute('aria-label',label);
    item.title=label;
    if(count)count.textContent=(active+1)+' / '+n;
    const old=item.firstElementChild;
    item.replaceChildren(line);
    if(step&&old&&!reduce?.matches&&!root.LabStudio?.quiet?.()&&line.animate){
      old.setAttribute('aria-hidden','true');
      item.append(old);
      const style={duration:360,easing:'cubic-bezier(.25,.6,.25,1)'};
      const y=x=>({transform:'translateY('+x+'%)'});
      line.animate([y(step*100),y(0)],style);
      old.animate([y(0),y(-step*100)],style).onfinish=()=>old.remove();
    }
  }
  function schedule(){
    root.clearTimeout(timer);
    if(dead||paused||hover||focus||doc.hidden||n<2)return;
    timer=root.setTimeout(()=>{
      if(!panel.isConnected)return cleanup();
      draw(1);schedule();
    },7500);
  }
  function toggle(stop){
    paused=stop;
    if(play){
      play.title=paused?'开始滚动':'暂停滚动';
      play.setAttribute('aria-label',play.title);
      play.innerHTML=svg(paused?'M7 4l12 8-12 8Z':'M8 5v14M16 5v14');
    }
    schedule();
  }
  const motion=()=>toggle(!!reduce.matches);
  function fire(type,detail){
    el.dispatchEvent(new root.CustomEvent('overview:'+type,{bubbles:true,detail}));
  }
  panel.onclick=e=>{
    const k=e.target.closest('[data-ot]')?.dataset.ot;
    if(k==='detail')return fire('detail',{id:rows[active].id});
    if(k==='all')return fire('all');
    if(k==='play'){
      if(paused)focus=false;
      return toggle(!paused);
    }
    if(k==='next'||k==='prev'){draw(k==='next'?1:-1);schedule()}
  };
  panel.onkeydown=e=>{
    if(n===1||e.altKey||e.ctrlKey||e.metaKey)return;
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
      e.preventDefault();draw(e.key==='ArrowLeft'?-1:1);schedule();
    }
  };
  panel.onmouseenter=()=>{hover=true;schedule()};
  panel.onmouseleave=()=>{hover=false;schedule()};
  panel.onfocusin=e=>{
    focus=e.target.matches?.(':focus-visible')!==false;
    item.setAttribute('aria-live','polite');schedule();
  };
  panel.onfocusout=e=>{
    if(panel.contains(e.relatedTarget))return;
    focus=false;item.setAttribute('aria-live','off');schedule();
  };
  function cleanup(){
    if(dead)return;
    dead=true;root.clearTimeout(timer);
    observer?.disconnect();
    doc.removeEventListener('visibilitychange',schedule);
    reduce?.removeEventListener?.('change',motion);
    panel.remove();mounted.delete(el);
  }
  mounted.set(el,cleanup);
  draw();toggle(paused);
  doc.addEventListener('visibilitychange',schedule);
  reduce?.addEventListener?.('change',motion);
  if(root.MutationObserver){
    observer=new root.MutationObserver(()=>{if(!panel.isConnected)cleanup()});
    observer.observe(doc.documentElement,{childList:true,subtree:true});
  }
  return cleanup;
}
root.LabOverviewTicker={mount};
})(typeof window==='undefined'?globalThis:window);
