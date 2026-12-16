/* 送受端、版本、研究包、留档与页面交互。所有分月计划均为合成算例。 */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const R=require('../monthly-register'),S=require('../research-scenarios'),K=require('../peak-risk'),C=require('../peak-calibration');
const X=require('../interchange'),P=require('../study-package'),T=require('../supply-review'),J=require('../forecast-log');
const raw=f=>fs.readFileSync(path.join(__dirname,'..',f));
const read=f=>raw(f).toString('utf8').replace(/^\uFEFF/,''),json=f=>JSON.parse(read(f));
const source=Object.fromEntries(['monthly','national','cities','industry','climate','sector','project'].map(k=>[k,json('data/forecast/'+k+'-study.json')]));
const r=R.load(source,[]),o=S.initial(),s=K.settings(),bench=json('data/forecast/dual-scale-forecast-benchmarks.json');
const data={hourly:json('data/forecast/source-hourly.json'),generation:json('assets/public-data/generation.json')};
const win={window:{}};vm.runInNewContext(read('batch6-forecast.js'),win);
const api=win.window.LabBatch6Forecast,env={source,bench,api,publicRows:[],peakData:data};
const run=(p=s,reg=r)=>K.run(reg,o,bench,api,data,p,'','region');
const report=run(),baseline=X.analyse(report,s,r),ym='2027-07',date='2026-12-15';
const first={ym,mode:'full',from:'yn',to:'gd',energy:20,power:500,lossE:4,lossP:3,limit:600,checkE:19.2,checkP:485,date,source:'假设，测试 "双端"'};
const annual={year:2027,mode:'add',from:'yn',to:'gx',energy:100,start:5,end:10,share:65,wet:350,dry:180,lossE:4,lossP:3,limit:600,date,source:'假设'};
const demo=X.example(report,date),plan=X.replace(s,demo,report,r),full=run(plan),months=X.analyse(full,plan,r);
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' vs '+b);
const row=(out,id='gd',month=ym)=>out.areas.find(a=>a.id===id).rows.find(q=>q.ym===month);
const session=plan=>({study:{name:'五省区送受核对',version:'V1',purpose:'',notes:''},local:[],edition:'latest',
  book:{active:1,items:S.createBook().list()},reference:0,risks:[{id:1,plan}]});
const total=(list,key)=>list.reduce((a,q)=>a+q[key],0);

test('原方案差额单列，不自动认作区外电力或使用通道示意数据',()=>{
  assert.equal(baseline.length,14);
  for(const q of baseline){
    close(q.diffE,37.18);close(q.diffP,715);close(q.externalP,0);close(q.lossE,0);
    assert.equal(q.mode,'');assert.equal(q.help,0);
  }
  assert.deepEqual(X.remove(plan),s);
  assert.deepEqual(K.results(run(X.remove(plan))),K.results(report));
  assert.ok(!Object.hasOwn(s,'exchange'));
});
test('丰枯期分摊按全年天数、跨年和闰月计算，预测窗口不会截留全年总量',()=>{
  const yearly=X.seasonal(annual,report);
  close(total(yearly,'energy'),100);close(total(yearly.filter(x=>x.power===350),'energy'),65);
  const partial=X.seasonal({...annual,year:2026},report);
  assert.deepEqual(partial.map(x=>x.ym),['2026-11','2026-12']);close(total(partial,'energy'),35*61/181);
  const leap=X.seasonal({...annual,start:11,end:2,year:2028},{start:'2028-01',end:'2028-12'});
  close(leap[1].energy,65*29/121);assert.equal(leap[10].power,350);assert.equal(leap[2].power,180);
  assert.throws(()=>X.seasonal({...annual,start:1,end:12},report),/至少一个月/);
});
test('双端、上限、电量日历、日期、来源及重复方向逐笔校验，错误批次不生效',()=>{
  assert.deepEqual(X.decode(X.encode([first]),r,report),[first]);
  assert.throws(()=>X.decode(X.template(report),r,report),/分月送受电计划/);
  for(const bad of [{power:601},{energy:45},{from:'gd'},{from:'cn'},{checkP:484.99},{checkE:19.21},{lossP:-1},{lossE:100},
    {power:null},{checkE:''},{limit:0},{date:'2026-02-29'},{ym:'2026-10'},{date:'2099-01-01'},{source:'=1'},{source:''},{extra:'x'}]){
    assert.throws(()=>X.replace(s,[{...first,...bad}],report,r));
  }
  assert.throws(()=>X.decode(X.encode([first,{...first,from:'gd',to:'yn'}]),r,report),/净方向/);
  assert.throws(()=>X.validate([first,{...first,from:'gz',mode:'add'}]),/口径/);
  assert.throws(()=>X.replace(plan,[{...first,date:'2026-12-14'}],report,r),/较新/);
  assert.throws(()=>X.replace(plan,[{...first,mode:'add'}],report,r),/口径/);
  assert.throws(()=>X.decode(X.encode([first]).replace('送出电量','发电量'),r,report),/表头/);
  assert.doesNotThrow(()=>X.validate([{...first,limit:null,checkE:19.205}]));
  assert.deepEqual(plan.exchange.length,60);
});
test('全量执行只在覆盖月替换原净额。内部损耗单计，区外输入输出只计区内交接',()=>{
  const ext={...first,from:'out',to:'gx'},exp={...first,from:'hn',to:'out',energy:10,checkE:9.6};
  const p=X.replace(s,[first,ext,exp]),t=run(p),m=X.analyse(t,p,r).find(x=>x.ym===ym);
  close(row(t,'gd').netE,19.2);close(row(t,'yn').netE,-20);close(row(t,'gz').netP,0);
  close(row(t,'gx').netP,485);close(row(t,'hn').netP,-500);
  close(m.lossE,.8);close(m.lossP,15);close(m.externalE,9.2);close(m.externalP,-15);
  close(m.netE,8.4);close(m.netP,-30);close(m.diffE,0);close(m.diffP,0);
  close(m.balance,total(m.areas,'energyRoom'));
  close(row(t,'gd','2027-06').netP,row(report,'gd','2027-06').netP);
  const p2=X.replace(p,[{...first,from:'gd',to:'yn'}]);
  assert.equal(p2.exchange.length,3);close(row(run(p2)).netP,-500);
  assert.deepEqual(X.remove(p2,ym),s);
});
test('增量叠加后保留原差额，手填或校准的零值可恢复，与水电和备用参数兼容',()=>{
  const base=C.replace(s,[{id:'gd',ym,key:'netP',value:0,date,source:'测试',name:'',delay:0}]);
  const b=K.replaceRows(base,[{id:'gd',ym,netE:0,netP:null,water:null,hydro:null,peak:null}]);
  const p=X.replace(b,[{...first,mode:'add'}]),t=run(p),q=row(t);
  close(q.netP,485);close(q.netE,19.2);close(q.exchange.baseE,0);close(q.exchange.baseP,0);
  close(row(t,'yn').netP,row(report,'yn').netP-500);
  const m=X.analyse(t,p,r).find(x=>x.ym===ym);
  close(m.diffP,715-4300);close(m.diffE,37.18-223.6);
  assert.deepEqual(X.remove(p),b);close(row(run(X.remove(p))).netP,0);
  close(row(t).unit.water,row(report).unit.water);
  assert.equal(K.together(r,o,bench,api,data,p).length,14);
});
test('切回旧版资料时按月整批停用，切回最新版重新生效，保留原分省基准',()=>{
  const earlier={...r,edition:'2026-12-12'};
  const p=X.replace(s,[first,{...first,date:'2026-12-10',from:'gz'}]);
  const old=run(p,earlier),q=X.analyse(old,p,earlier).find(x=>x.ym===ym);
  assert.equal(q.inactive,true);close(q.diffP,715);close(row(old).netP,4300);
  close(row(run(p)).netP,970);assert.throws(()=>X.decode(X.encode([first]),earlier,report),/版本/);
  assert.equal(p.exchange.length,2);
});
test('同一时点按已列方向互济，扣备用余量、通道上限和电量，不重复分配或倒送',()=>{
  const areas=[['gd',-80],['gx',-70],['yn',100],['gz',40],['hn',25]].map(([id,margin])=>({id,margin,energyRoom:1}));
  const a={...first,lossP:10},b={...a,to:'gx'};
  let x=X.support([a,b],areas,ym);
  close(x.help,90);close(x.remaining,60);close(x.moves[0].receive,80);close(total(x.moves,'send'),100);
  assert.deepEqual(x,X.support([b,a],areas,ym));
  x=X.support([{...a,limit:null},{...b,limit:b.power},{...a,from:'out'},{...a,from:'gd',to:'yn'}],areas,ym);
  close(x.help,0);
  areas[2].energyRoom=.002;close(X.support([a,b],areas,ym).help,18);
  close(X.support([{...a,energy:(600*744-5)/10000}],areas,ym).help,4.5);
  areas[2].energyRoom=-1;close(X.support([a,b],areas,ym).help,0);
});
test('同步最小余量与分省同刻不足分别核算，不能把不同小时的缺口叠加',()=>{
  const series=[[-4,3],[1,-6],[5,4],[2,1],[1,1]];
  const mock={areas:R.provinces.map((id,i)=>({id,rows:[{ym,netE:0,netP:0,after:{margin:series[i],source:8,demand:1,pending:0}}]}))};
  const [m]=X.analyse(mock,s,r);
  close(m.short,6);close(m.min,3);assert.equal(m.hour,1);close(m.remaining,6);
  mock.areas[1].rows[0].after.margin=[10];
  assert.throws(()=>X.analyse(mock,s,r),/时标/);
});
test('全年五条教学方向两端配平，联动月度供需和试送，输出可回读，不改写分省风险',()=>{
  assert.deepEqual(X.decode(read('docs/branch1-interchange-example.csv'),r,report),plan.exchange);
  assert.ok(read('docs/branch1-interchange-balance.csv').includes('送端外送条件核对'));
  assert.equal(demo.length,60);assert.equal(months.filter(x=>x.mode==='full').length,12);
  for(const m of months.filter(x=>x.mode==='full')){
    close(m.diffE,0);close(m.diffP,0);close(m.short,m.help+m.remaining);close(m.balance,total(m.areas,'energyRoom'));
    assert.ok(m.remaining>=0);
  }
  close(total(months,'lossE'),91.15);close(total(months,'externalE'),201.6);
  const july=months.find(x=>x.ym===ym);
  assert.equal(X.senderStatus(july.areas.find(x=>x.id==='yn')),'需核对顶峰及备用');
  assert.equal(X.senderStatus(july.areas.find(x=>x.id==='gz')),'满足本方案假设');
  close(july.areas.find(x=>x.id==='yn').powerRoom,row(full,'yn').after.balance);
  close(july.help,480);close(july.moves[0].send,500);close(july.moves[0].loss,20);
  assert.ok(july.balance>0&&july.pending>0&&july.min<0);
  assert.equal(july.moves[0].from,'gz');assert.equal(july.moves[0].to,'gd');
  close(row(full).netP,4207.2);close(row(full,'gz').netP,-900);
  const csv=X.csv(months,plan,full,'+教学',date);
  assert.match(csv,/'\+教学/);assert.match(csv,/教学假设/);assert.match(csv,/仅在各月不足/);
  assert.deepEqual(X.decode(X.encode(plan.exchange),r,report),plan.exchange);
  assert.match(K.csv(full,plan,o,'算例','latest',[],'gd'),/跨省送受电计划/);
  assert.equal(X.remove(plan,ym).exchange.length,55);
});
test('研究包通过回读与复算，修改输入备注或改变送受电程序会被发现',async()=>{
  const body=await P.read(await P.save(session(plan),env));
  assert.ok((await P.verify(body,env)).ok);
  close(body.snapshot.results[1]['广东 2027-07 压力测试 送受电 净受入电力'],4207.2);
  const edited=structuredClone(plan);edited.exchange[0].source='另一假设';
  const res=await P.verify(body,env,session(edited));
  assert.ok(!res.ok&&!res.migration&&res.failed.some(x=>x.label==='方案参数摘要'));
  const changed=await P.verify(body,{...env,manifest:{'interchange.js':'changed.js'}});
  assert.ok(!changed.ok&&!changed.migration);
  const frame=await T.freeze(r,o,plan,bench,api,data);
  assert.equal(frame.through,date);close(frame.areas.gd.find(x=>x.ym===ym).netP,4207.2);
  const meta={study:'送受电',version:'V1',scheme:'测试',note:'回归',type:'formal',supply:frame};
  // A latest-edition frame carries today's date. Check both sides of the filing boundary.
  const stamp=Date.parse(frame.asOf+'T04:00:00Z');
  await assert.rejects(J.capture(r,o,meta,{},()=>new Date(stamp-86400000)),/晚于留档|晚于.*日/);
  const record=await J.capture(r,o,meta,{},()=>new Date(stamp));
  T.validate(record.body);assert.equal(record.body.supply.plan.exchange.length,60);
  const restored=await J.read(await J.save([record]));
  assert.equal(restored[0].body.supply.plan.exchange.length,60);
});
test('只允许已知上轮打包版本在原表和结果均未改变时迁移，含校准与未校准分别核对',async()=>{
  const filename=f=>'./'+f+'.'+crypto.createHash('sha256').update(raw(f+'.js')).digest('hex').slice(0,12)+'.js';
  const old={'peak-risk.js':'./peak-risk.2968f455bb24.js','peak-calibration.js':filename('peak-calibration')};
  const now={...old,'peak-risk.js':filename('peak-risk')};
  for(const p of [s,C.replace(s,[{id:'gd',ym,key:'netE',value:13,date,source:'测试',name:'',delay:0}])]){
    const body=await P.read(await P.save(session(p),{...env,manifest:old}));
    const check=await P.verify(body,{...env,manifest:now});
    assert.ok(!check.ok&&check.migration);assert.equal(check.failed.length,1);
    body.snapshot.results[1][Object.keys(body.snapshot.results[1])[0]]+=1;
    assert.ok(!(await P.verify(body,{...env,manifest:now})).migration);
  }
});
test('首页直达跨省栏目，检查内存中的表单、预览、取消、确认、跳月、撤回与切换栏目',async()=>{
  for(const f of ['dashboard.js','scenario-workbench.js','data-updates.js'])assert.match(read(f),/load\/risk\/exchange/);
  for(const f of ['page-directory.js','docs/branch1-pages.csv'])assert.match(read(f),/跨省送受电/);
  assert.match(read('app.js'),/if\(study\)needed.push\('interchange.js'\)/);
  assert.doesNotMatch(read('interchange.js')+read('peak-risk-ui.js'),/localStorage|sessionStorage|indexedDB|sendBeacon/);
  let kept=null;
  const wrap={isConnected:true},msg={classList:{toggle(){}}};
  const host={isConnected:true,querySelector:k=>k==='.pr'?wrap:null,querySelectorAll:()=>[msg]};
  const ctx={MonthlyRegister:R,ResearchScenarios:S,PeakCalibration:C,PeakRisk:{...K,load:async()=>data},
    LabRolling:{initialise:async()=>{},current:()=>r,book:{options:o,active:1,list:()=>[],title:'测试'}},
    LabScenarioUI:{bar:()=>'',bind:()=>{},risk:{reference:()=>0,get:id=>id===0?null:kept,set:p=>{kept=p}}},
    LabBatch6Forecast:{...api,loadBenchmarks:async()=>bench},location:{hash:'#load/risk/exchange'},
    HydroForecast:{loadWeather:async()=>null},fetch:async()=>({ok:false}),confirm:()=>true};
  vm.createContext(ctx);
  for(const f of ['interchange.js','peak-risk-ui.js'])vm.runInContext(read(f),ctx);
  await ctx.PeakRiskUI.mount(host);
  const action=(key,prop='prAct')=>wrap.onclick({target:{closest:()=>({dataset:{[prop]:key}})}});
  const shows=title=>assert.ok(host.innerHTML.includes(title),msg.textContent||host.innerHTML.slice(0,220));
  shows('试看丰枯季算例');shows('37.18');shows('715.00');
  action('xSample');shows('尚未采用');shows('教学假设');assert.equal(kept,null);
  action('xCancel');assert.equal(kept,null);shows('待核电量差额');
  const submit=(key,value)=>wrap.onsubmit({preventDefault(){},target:{dataset:{prForm:key},elements:Object.entries(value).map(([name,v])=>
    ({name,type:typeof v==='number'?'number':'text',value:String(v),valueAsNumber:v}))}});
  submit('xSeason',annual);shows('确认采用增量');action('xCancel');
  submit('xMonth',first);shows('将一并归零');action('xCancel');
  await wrap.onchange({target:{matches:k=>k==='[data-pr-file]',dataset:{prFile:'exchange'},files:[{size:999,text:async()=>X.encode([first])}]}});
  shows('确认按表替换相应月份');action('xCancel');
  action('xSample');action('xAccept');assert.equal(kept.exchange.length,60);
  shows('2027-07 · 全量');shows('送端能否支撑计划外送');shows('需核对顶峰及备用');shows('480.00');shows('1,839.38');shows('按全量计划核对');
  action('xJump/2027-02');shows('2027-02 · 全量');
  action('xRemove/2027-02');assert.equal(kept.exchange.length,55);shows('2027-02 · 分省设定');
  action('xPeak');shows('2027-07 · 全量');action('xRemove');assert.equal(kept.exchange,undefined);
  action('inspect','prTab');shows('五省区方案比较');
});
