/* 第44—46轮。模型输入取自本地归档及显式合成的 24 小时算例，不取外部资料。 */
const test=require('node:test'),assert=require('node:assert/strict');
const C=require('../stage-carbon'),G=require('../assets/public-data/generation.json');
const ok=assert.ok,err=fn=>assert.throws(fn),near=(x,y,tol=1e-6)=>ok(Number.isFinite(x)&&Math.abs(x-y)<tol,x+' 与 '+y+' 不一致');

function fixture(){
 const local={z:{reserve:.05,gasP:500,gasE:12000},h:[]},hourly=[];
 for(let hour=0;hour<24;hour++){
   const off=hour>=12&&hour<14,high=hour>=18&&hour<22,load=high?1600:off?1000:1300;
   const gap=high?30:0,spill=off?300:0,margin=spill-gap-load*.05;
   local.h.push({hour,adjusted:load,missing:gap,spill,margin,reserve:load*.05,gas:200,coal:420,loss:0});
   hourly.push({day:1,hour,gas:0,coal:0,shift:0,back:0,store:0,before:gap,after:gap,regional:gap+30,region:gap+30});
 }
 return {w:{ym:'2027-07',start:24,days:1,gasUse:.19},s:{area:'gd'},reports:[{c:{id:'base',label:'原条件'},m:{local},a:{hourly,ok:true}}],selected:{ok:true},label:'合成样本',example:true,cut:'2026-10'};
}
const q=fixture(),w=C.windowData(q,'base','after');

test('发用电侧分账、区内线损、区外净转入与缺项保护',()=>{

const periods=C.periods(G);ok(periods.length>=140,'归档期限');
for(const k of periods)for(const lossOwner of ['sender','receiver']){
 const x=C.carbon(G,{...C.defaults44(k),lossOwner});
 near(x.all.produced,x.all.consumed);near(x.all.total-x.all.loss,x.all.use);
 near(x.all.imported,x.all.credit);
}
const orig=C.defaults44('2025'),c=C.carbon(G,orig);
near(c.all.total,18018.05);near(c.all.produced,63171.857);near(c.all.loss,84.72);
const trade={from:'yn',to:'gd',mode:'manual',energy:10,loss:10,ef:500};
const a=C.carbon(G,{...orig,routes:[trade]}),b=C.carbon(G,{...orig,lossOwner:'sender',routes:[trade]});
near(a.lines[0].received,9);near(a.lines[0].emission,50);near(b.lines[0].emission,45);
near(a.zones.gd.consumed-b.zones.gd.consumed,5);near(a.zones.yn.consumed-b.zones.yn.consumed,-5);
const e=C.carbon(G,{...orig,routes:[{...trade,from:'out'}]});near(e.all.consumed-e.all.produced,50);near(e.all.use-e.all.total,9);
for (const routes of [[trade,trade],[trade,{...trade,from:'gd',to:'yn'}],[{...trade,from:'out',mode:'mean'}],[{...trade,energy:7000}],[{...trade,ef:-1}],[{...trade,loss:100}],[{...trade,from:'gd'}]])err(()=>C.carbon(G,{...orig,routes}));
err(()=>C.carbon(G,{...orig,period:'2011'}));err(()=>C.carbon(G,{...orig,coal:null}));

});
test('补缺、预留备用与替代分别计量，气量和气流均受限，移峰与充放电守恒',()=>{

const p={...C.defaults45(),coal:800,ef:100,power:100,loss:0,daily:.02,start:18,end:20,floor:0,guard:'load'};
const x=C.substitution(w,p);
near(x.total.fill,60);near(x.total.swap,140);near(x.total.sent,200);near(x.total.cut,1.12);near(x.total.extra,.2);near(x.total.net,.92);
near(x.threshold,560);near(x.total.gap,120);near(x.total.after,60);near(x.peak,30);near(x.after,30);
const guarded=C.substitution(w,{...p,guard:'both'});
near(guarded.total.fill,60);near(guarded.total.hold,140);near(guarded.total.swap,0);near(guarded.total.net,-.06);
const loss=C.substitution(w,{...p,loss:10});near(loss.total.swap,120);near(loss.total.sent,200);
const gas=C.substitution(w,{...p,type:'gas',gasVolume:19,gasFlow:9.5});near(gas.total.fill,60);near(gas.total.swap,40);near(gas.total.sent,100);
near(C.substitution(w,{...p,floor:100}).total.swap,0);
near(C.substitution(w,{...p,daily:0}).total.sent,0);
err(()=>C.substitution(w,{...p,loss:100}));err(()=>C.substitution(w,{...p,end:18}));
const baseline=w.rows.map(h=>({...h}));
const z=C.flexibility(w,C.defaults46());near(z.active.back,250/1.05);near(z.active.out*4+z.loss,z.active.back*2);
near(z.active.effect,120);near(z.active.supplied,0);near(z.active.required,257.25*1.05-250);
const full=C.flexibility(w,{...C.defaults46(),extra:z.active.required});
near(full.active.ratio,1);near(full.active.back,full.down);near(full.active.out,full.up);
for(const v of full.actions)if(v.id!=='battery')near(v.output,v.input);else near(v.output,v.input*.9);
const noRoom={...w,rows:w.rows.map(h=>h.hour===12?{...h,spill:0,margin:-150,physical:100,gap:100,region:120}:h)};
const nothing=C.flexibility(noRoom,C.defaults46());
near(nothing.active.out,0);near(nothing.active.effect,0);
const increased=C.flexibility(noRoom,{...C.defaults46(),extra:nothing.active.required});
near(increased.active.supplied,100);near(increased.active.effect,120);
ok(JSON.stringify(w.rows)===JSON.stringify(baseline),'输入被改变');
const d=C.defaults46();err(()=>C.flexibility(w,{...d,back:18,finish:20}));
err(()=>C.flexibility(w,{...d,efficiency:0}));
err(()=>C.flexibility(w,{...d,groups:d.groups.map(row=>({...row,occupied:200}))}));

});
test('三轮页面可登记结果和导出。跨期清空交换，补强方案可切换，响应额外供给可反推',async()=>{

for(const round of [44,45,46]){
 const host={isConnected:true},message={textContent:''},cache={},report={};
 let fields,filename,output;
 const context={round,get:n=>cache[n]||null,set:(k,v)=>{cache[k]=v},publish:(k,v)=>{report[k]=v},json:async()=>G,
   repair:async mode=>({q,teaching:mode!=='current'}),esc:s=>String(s).replace(/</g,'&lt;'),csv:(f,t)=>{filename=f;output=t},link:(n,t)=>t};
 const form={reportValidity:()=>true,get elements(){return Object.entries(fields).map(([name,value])=>({name,type:typeof value==='number'?'number':'text',value:String(value),valueAsNumber:value}))}};
 host.querySelector=k=>k==='[data-lc-form]'?form:message;
 const click=key=>host.onclick({target:{closest:()=>({dataset:{lc:key}})}});
 await C.mount(host,context);ok(report[round]?.metrics?.length===4,'成果记录');
 ok(!/undefined|NaN|Infinity/.test(host.innerHTML),'数字格式');
 await click('download');ok(filename.endsWith('.csv')&&output.length>8,'本地导出');
 if(round===44){
  fields={...cache[44]};
  for(const [i,v] of fields.routes.entries())for(const [k,n] of Object.entries(v))fields[k+i]=n;
  fields.period='2026-10';await host.onchange({target:{name:'period'}});
  ok(cache[44].routes.length===0,'不可将年计划带入月度');
 }else if(round===45){
  fields={scene:'base',phase:'before',...cache[45].p,type:'solar'};
  await host.onchange({target:{name:'type'}});ok(cache[45].p.ef===0&&cache[45].p.start===10,'电源切换');
  fields={scene:'base',phase:'after',...cache[45].p};await click('current');ok(cache[45].source==='current','当前方案');
 }else{
  fields={scene:'base',phase:'after',...cache[46].p};
  for(const [i,g] of fields.groups.entries())for(const [k,n] of Object.entries(g))fields[k+i]=n;
  await click('cover');ok(cache[46].p.extra>0&&cache[46].p.day==='24','按满额所需电源复算');
 }
}

});
