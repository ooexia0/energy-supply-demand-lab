'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const src=fs.readFileSync(require.resolve('../overview-ticker.js'),'utf8');
const feed=[{id:7,title:'广东产业动态',kind:'项目',region:'广东',date:'2026-12-18'},
  {id:'p2',title:'政策调整',kind:'政策',level:'重点',date:'2026-12-19'}];

// 用可控时钟和最小 DOM 验证脚本，不需要联网、安装浏览器或等待真实时间。
function fixture(reduced=false){
  const timers=new Map(),events=[],listeners={},observers=new Set();
  let serial=0;
  class El{
    constructor(){this.children=[];this.attrs={};this.controls={};this.isConnected=true}
    setAttribute(k,v){this.attrs[k]=v}
    set innerHTML(value){
      this.html=value;
      for(const selector of ['.ovt-item','.ovt-count','[data-ot="play"]']){
        if(value.includes(selector.replace(/[.\[\]]/g,'')))this.controls[selector]=new El();
      }
    }
    get firstElementChild(){return this.children[0]}
    querySelector(k){return this.controls[k]}
    append(node){this.children.push(node);node.parent=this}
    remove(){this.isConnected=false;this.parent.children=this.parent.children.filter(x=>x!==this)}
    replaceChildren(...list){this.children=[];for(const node of list)this.append(node)}
    contains(node){return Object.values(this.controls).includes(node)}
    dispatchEvent(event){events.push(event)}
  }
  const host=new El();
  host.ownerDocument={documentElement:{},createElement:()=>new El(),addEventListener(k,fn){listeners[k]=fn},removeEventListener(k){delete listeners[k]}};
  const motion={matches:reduced,addEventListener(k,fn){listeners.motion=fn},removeEventListener(){delete listeners.motion}};
  const window={
    matchMedia:()=>motion,
    setTimeout(fn,delay){timers.set(++serial,{fn,delay});return serial},
    clearTimeout(id){timers.delete(id)},
    CustomEvent:class{constructor(type,o){this.type=type;Object.assign(this,o)}},
    MutationObserver:class{constructor(fn){this.fn=fn}observe(){observers.add(this)}disconnect(){observers.delete(this)}}
  };
  vm.runInNewContext(src,{window});
  const mount=items=>window.LabOverviewTicker.mount(host,items);
  const panel=()=>host.firstElementChild;
  const click=ot=>panel().onclick({target:{closest:()=>({dataset:{ot}})}});
  const item=()=>panel().querySelector('.ovt-item');
  const count=()=>panel().querySelector('.ovt-count')?.textContent;
  function step(){
    assert.equal(timers.size,1);
    const [id,task]=timers.entries().next().value;
    assert.ok(task.delay>=5000);timers.delete(id);task.fn();
  }
  return {mount,host,timers,events,listeners,motion,observers,panel,item,click,count,step};
}

test('空列表不显示占位资讯，单条不轮播，外部标题按纯文本呈现',()=>{
  const t=fixture();
  t.mount([null,{},{id:'',title:'标题'},{id:'a',title:' '}]);
  assert.equal(t.host.children.length,0);
  const plain='<img src="x" onerror="alert(1)">';
  t.mount([{id:0,title:plain},{id:0,title:'二次转载'}]);
  assert.equal(t.item().firstElementChild.children.at(-1).textContent,plain);
  assert.equal(t.timers.size,0);
  assert.equal(t.count(),undefined);
  t.click('detail');
  assert.equal(t.events[0].detail.id,0);
});
test('逐条循环、反向切换和原编号解读，全清单事件均可冒泡',()=>{
  const t=fixture();t.mount(feed);
  assert.equal(t.count(),'1 / 2');
  t.click('detail');t.step();
  assert.equal(t.count(),'2 / 2');
  assert.match(t.item().title,/重点/);
  t.click('detail');t.step();t.click('prev');
  assert.equal(t.count(),'2 / 2');
  t.click('next');t.click('all');
  assert.deepEqual(t.events.map(e=>[e.type,e.bubbles,e.detail?.id]),
    [['overview:detail',true,7],['overview:detail',true,'p2'],['overview:all',true,undefined]]);
  assert.equal(t.count(),'1 / 2');
});
test('悬停、键盘焦点、后台标签和手动暂停互相独立',()=>{
  const t=fixture();t.mount(feed);
  const bar=t.panel();
  bar.onmouseenter();assert.equal(t.timers.size,0);
  bar.onfocusin({target:t.item()});bar.onmouseleave();
  assert.equal(t.timers.size,0);
  bar.onkeydown({key:'ArrowRight',preventDefault(){}});
  assert.equal(t.count(),'2 / 2');
  bar.onfocusout({relatedTarget:t.item()});assert.equal(t.timers.size,0);
  bar.onfocusout({relatedTarget:null});assert.equal(t.timers.size,1);
  t.host.ownerDocument.hidden=true;t.listeners.visibilitychange();
  assert.equal(t.timers.size,0);
  t.click('play');t.host.ownerDocument.hidden=false;t.listeners.visibilitychange();
  assert.equal(t.timers.size,0);
  t.click('play');t.step();assert.equal(t.count(),'1 / 2');
});
test('减少动效默认停播，可手动切换和恢复，设置改变时停止',()=>{
  const t=fixture(true);t.mount(feed);
  assert.equal(t.timers.size,0);
  t.click('next');assert.equal(t.count(),'2 / 2');
  t.click('play');t.step();assert.equal(t.count(),'1 / 2');
  t.listeners.motion();assert.equal(t.timers.size,0);
});
test('重挂不叠加计时器，离开页面或显式清理时解除监听',()=>{
  const t=fixture();const old=t.mount(feed);const cleanup=t.mount(feed);old();
  assert.equal(t.timers.size,1);assert.equal(t.observers.size,1);
  t.panel().isConnected=false;
  for(const obs of t.observers)obs.fn();
  assert.equal(t.timers.size,0);assert.equal(t.observers.size,0);
  assert.deepEqual(Object.keys(t.listeners),[]);
  cleanup();
  t.mount(feed)();assert.equal(t.host.children.length,0);
});
