/* 仅在本地读写内存，使用可追溯的固定教学条件。 */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const R=require('../monthly-register'),S=require('../research-scenarios'),K=require('../peak-risk'),C=require('../peak-calibration');
const F=require('../rolling-forecast'),I=require('../indicator-register'),X=require('../interchange'),P=require('../study-package');
const V=require('../relief'),T=require('../supply-review'),J=require('../forecast-log');
const raw=f=>fs.readFileSync(path.join(__dirname,'..',f));
const read=f=>raw(f).toString('utf8').replace(/^\uFEFF/,''),json=f=>JSON.parse(read(f));
const source=Object.fromEntries(['monthly','national','cities','industry','climate','sector','project'].map(k=>[k,json('data/forecast/'+k+'-study.json')]));
const r=R.load(source,[]),o=S.initial(),bench=json('data/forecast/dual-scale-forecast-benchmarks.json');
const data={hourly:json('data/forecast/source-hourly.json'),generation:json('assets/public-data/generation.json')};
const win={window:{}};vm.runInNewContext(read('batch6-forecast.js'),win);
const api=win.window.LabBatch6Forecast,env={r,o,bench,api,data},ym='2027-07',params=V.defaults();
const only={start:ym,end:ym},date='2026-12-15',routes=X.example(only,date),s=X.replace(K.settings(),routes,only,r);
const initial=JSON.stringify({o,s,params});
const suite=V.compare({...env,s},ym,params),base=V.pick(suite,'base'),joint=V.pick(suite,'joint');
const z=(a,id)=>a.areas.find(q=>q.id===id);
const close=(v,expected)=>assert.ok(Number.isFinite(v)&&Math.abs(v-expected)<1e-6,v+' vs '+expected);
const full=(p,opts=suite.opt)=>K.run(r,opts,bench,api,data,p,'','region');
const row=(report,id='gd',m=ym)=>z(report,id).rows.find(q=>q.ym===m);
const compare=(p,fields={},opts=o)=>V.compare({...env,s:p,o:opts},ym,{...params,...fields});
const archive={source,api,bench,peakData:data,publicRows:[]};
const session=plan=>({study:{name:'跨省保供',version:'V1',purpose:'',notes:''},local:[],edition:'latest',
  book:{active:1,items:S.createBook().list()},reference:0,risks:[{id:1,plan}]});

test('十三个组合均与五省区整套迎峰模型独立重算相符，逐时缺口、待替代与损耗均配平',()=>{
  assert.equal(suite.list.length,13);assert.equal(suite.opt.hydroPreset,'T20yr');assert.equal(suite.opt.summer,45);
  for(const m of suite.list){
    assert.equal(m.disabled,undefined);
    const report=full(m.plan),regional=X.analyse(report,m.plan,r).find(x=>x.ym===ym);
    close(regional.short,m.short);close(regional.min,m.min);close(regional.pending,m.pending);
    close(regional.lossE,m.lossE);close(regional.lossP,m.lossP);close(regional.balance,m.energy);
    close(m.short+m.powerGain,base.short);close(m.pending+m.energyGain,base.pending);
    const values=R.provinces.map(id=>row(report,id).after);
    const deficits=Array.from(values[0].load,(_,i)=>values.reduce((n,v)=>n+Math.max(0,-v.margin[i]-v.load[i]*.05),0));
    close(m.deficit,Math.max(...deficits));assert.ok(m.short+1e-6>=m.deficit);
    for(const a of m.areas){close(a.short,row(report,a.id).after.short);close(a.atWorst,row(report,a.id).after.margin[m.index])}
  }
  assert.equal(JSON.stringify({o,s,params}),initial);
});
test('减送与增送按送端和受端分别计量，广东有增有减，不能按送端差额直接相抵',()=>{
  const yn=V.pick(suite,'yn'),gz=V.pick(suite,'gz'),pair=V.pick(suite,'pair');
  close(z(yn,'yn').netE-z(base,'yn').netE,20);close(z(yn,'gd').netE-z(base,'gd').netE,-19);
  close(z(gz,'gd').netP-z(base,'gd').netP,480);close(z(gz,'gz').netP-z(base,'gz').netP,-500);
  close(z(pair,'gd').netE-z(base,'gd').netE,.2);close(z(pair,'gd').netP-z(base,'gd').netP,52.5);
  assert.ok(yn.worse.includes('gd'));assert.ok(yn.energyGain<0);assert.ok(z(yn,'yn').powerGain>0);
  const changed=pair.plan.exchange.find(x=>x.from==='yn'&&x.to==='gd');
  assert.match(changed.source,/教学假设.*保供试算/);assert.equal(changed.checkE,null);
});
test('贵州增送受通道和扣备用后的送端能力双重约束。不透支电量或顶峰能力',()=>{
  const big=compare(s,{gzP:3500,gzE:200,ynE:500,ynP:5000});
  close(big.gz.usedP,500);close(big.gz.usedE,59.21);close(big.yn.usedP,3200);
  close(big.yn.usedE,big.yn.source.energy);assert.match(big.gz.note,/上限/);
  const tight=K.replaceRows(s,[{id:'gz',ym,peak:15000,water:null,hydro:null,netE:null,netP:null}]);
  const weak=compare(tight,{}, {...o,coalFuelHours:0});
  close(weak.gz.usedE,0);close(weak.gz.usedP,0);
  close(V.pick(weak,'gz').short,V.pick(weak,'base').short);
  const absent=compare({...s,exchange:s.exchange.map(x=>x.from==='gz'?{...x,limit:null}:x)});
  assert.throws(()=>V.pick(absent,'joint'),/可比较/);
  assert.ok(!V.pick(absent,'yn').disabled);assert.ok(!V.pick(absent,'local').disabled);
});
test('缺全量表、增量表或所选日期较早时不自行编造通道，仍可比较广东本地措施',()=>{
  for(const plan of [K.settings(),{...s,exchange:s.exchange.map(x=>({...x,mode:'add'}))}]){
    const v=compare(plan);assert.ok(!v.full);assert.equal(v.list[0].min,null);
    assert.ok(v.list.find(q=>q.key==='pair').disabled);
    const local=V.pick(v,'local'),b=V.pick(v,'base');
    close(local.coalP-b.coalP,372.5);close(local.gasRoom-b.gasRoom,22.6);
    if(plan.exchange){
      // 故意把整张示例错作增量，广东已无不足，再增本地能力不能跨省抵消别处的缺额。
      assert.ok(z(b,'gd').balance>0&&b.short>0);close(local.powerGain,0);close(local.events,0);
    }else assert.ok(local.powerGain>0);
  }
  const old=V.compare({...env,s,r:{...r,edition:'base'}},ym,params);
  assert.ok(!old.full);assert.match(old.yn.reason,/版本/);assert.equal(old.list[0].lossE,null);
});
test('煤气电、响应和储能只影响所选月广东。气源小时不直接转为新增可用容量',()=>{
  const th=V.pick(suite,'thermal'),gas=V.pick(suite,'gas');
  close(th.coalP-base.coalP,372.5);close(th.coalChange,27.714);close(th.gasChange,22.6);
  close(gas.powerGain,0);close(gas.energyGain,22.6);
  const ref=full(s),test=full(V.pick(suite,'local').plan);
  for(const a of test.areas)for(const q of a.rows){
    if(a.id==='gd'&&q.ym===ym)continue;
    const before=row(ref,a.id,q.ym);
    close(q.after.balance,before.after.balance);close(q.after.pending,before.after.pending);
    close(q.coalLimit,before.coalLimit);close(q.gasLimit,before.gasLimit);
  }
  const fixed=C.replace(s,[{ym,id:'gd',key:'coal',name:'',value:6300,delay:0,date,source:'月度已核出力'}]);
  const v=compare(fixed);close(V.pick(v,'coal').coalP,6300);close(V.pick(v,'coal').powerGain,0);
  assert.ok(v.notes.some(t=>t.includes('指定值')));
  const limited=compare(s,{}, {...o,coalFuelHours:300});close(V.pick(limited,'coal').coalRoom,limited.list[0].coalRoom);
});
test('移峰回补、可中断负荷与储能损耗分开核算。综合试算重新寻找最紧时刻',()=>{
  const dr=V.pick(suite,'response'),b=V.pick(suite,'storage');
  close(dr.removed,dr.returned);close(dr.energyGain,0);close(dr.removed,.768);assert.ok(dr.rebound>0);
  close(b.charge-b.release,b.loss);close(b.release,.9*b.charge);close(b.energyGain,-b.loss);
  const cut=V.pick(compare(s,{mode:'cut'}),'response');
  close(cut.returned,0);close(cut.cut,.768);close(cut.energyGain,.768);
  assert.equal(base.day,30);assert.equal(joint.day,23);assert.equal(joint.hour,18);
  assert.ok(joint.atOriginal<joint.short);
  assert.ok(Math.abs(joint.powerGain-['yn','gz','coal','gas','storage','response'].reduce((n,k)=>n+V.pick(suite,k).powerGain,0))>1);
  const hours=V.hours(suite,'joint');assert.equal(hours.length,24);close(hours[18].after,joint.short);
  close(hours[18].before,base.hourly[joint.index].short);
});
test('已有储能不重复计入，重复试算采用当月一组响应，跨月原响应仍保留',()=>{
  const response={id:'gd',from:'2027-01',to:'2027-12',mode:'cut',power:100,rate:80,start:18,duration:2,days:5,back:10,hours:6};
  const v=compare({...s,battery:true,responses:[response]});
  close(V.pick(v,'storage').powerGain,0);close(V.pick(v,'storage').energyGain,0);
  const dr=V.pick(v,'response');assert.deepEqual(dr.plan.responses,[response]);close(dr.cut,0);close(dr.removed,.768);
  assert.ok(v.notes.some(t=>t.includes('不叠加')));
  const next=compare(dr.plan);close(V.pick(next,'response').powerGain,0);assert.equal(V.pick(next,'response').plan.relief.length,1);
});
test('无效响应窗口、越界参数及不完整专项措施整组拦截',()=>{
  for(const x of [{hours:8,back:15},{mode:'unknown'},{ynE:-1},{gzP:Infinity},{coalPct:101},{gasHours:-1},{situation:'toString'},{power:null},{days:0}]){
    assert.throws(()=>compare(s,x));
  }
  const v=joint.plan.relief[0];
  for(const relief of [[],[v,v],[{...v,battery:'是'}],[{...v,response:{...v.response,id:'gz'}}],[{...v,ym:'2027-08'}],[{...v,extra:0}]])
    assert.throws(()=>K.validate({...s,relief}));
  assert.throws(()=>V.compare({...env,s},'2025-07',params),/预测期/);
});
test('同一基准下可切换来水、寒潮和高温。教学试算不污染当前方案，导出三个层次的核对内容',()=>{
  for(const k of Object.keys(V.cases)){
    const v=compare(s,{situation:k});
    assert.equal(v.opt.hydroPreset,k==='current'?o.hydroPreset:K.cases[k][3]);
    assert.equal(v.list[0].plan,s);
  }
  const winter=V.demo({...env,s},'2027-02',{...params,situation:'cold'});
  assert.equal(winter.opt.winter,30);assert.equal(winter.full,true);
  const v=V.demo({...env,r:{...r,edition:date},s:joint.plan},ym,params);close(v.list[0].short,base.short);assert.ok(v.demo&&v.examples);
  const csv=V.csv(v,'joint','测试');assert.match(csv,/含教学假设/);assert.match(csv,/原措施当月送受电计划/);assert.match(csv,/所选方案最紧样本日序/);
  assert.match(V.csv(suite,'local','+不安全标题'),/'\+不安全标题/);
  assert.equal(V.csv(v,'joint','教学算例').replace(/\r/g,''),raw('docs/branch1-relief-example.csv').toString('utf8').replace(/\r/g,''));
  const text=K.csv(full(joint.plan),joint.plan,suite.opt,'试算','latest',[],'gd');assert.match(text,/广东单月保供措施/);
  assert.equal(JSON.stringify({o,s,params}),initial);
});
test('留档保持同月电量、可用率、送受电两端和研究包回读结果，输入变更可追踪',async()=>{
  const project={id:'gd',name:'补充电源',type:'coal',cap:50,start:'2027-01',delay:0};
  const plan={...joint.plan,projects:[project]};
  const frame=await T.freeze(r,suite.opt,plan,bench,api,data);
  const q=frame.areas.gd.find(m=>m.ym===ym);close(q.factor.coal,.95);close(q.netP,z(joint,'gd').netP);
  close(frame.areas.gd.find(m=>m.ym==='2027-06').factor.coal,.9);
  const record=await J.capture(r,suite.opt,{study:'高温特枯',version:'V1',scheme:'联合',type:'trial',note:'示例',supply:frame},{},()=>new Date(date+'T03:00:00Z'));
  const [restored]=await J.read(await J.save([record]));assert.equal(restored.body.supply.plan.relief[0].ym,ym);
  const st=session(joint.plan);st.book.items[0].settings=suite.opt;st.forecasts=[record];
  const body=await P.read(await P.save(st,archive));assert.ok((await P.verify(body,archive)).ok);
  close(body.snapshot.results[1]['广东 2027-07 压力测试 广东保供 储能放电'],joint.release);
  st.risks[0].plan=structuredClone(joint.plan);st.risks[0].plan.relief[0].gasHours=286;
  const changed=await P.verify(body,archive,st);assert.ok(!changed.ok&&!changed.migration);
});
test('只在数值和版本均匹配时允许迁移第二十四轮的四种已知研究包',async()=>{
  const filename=f=>'./'+f+'.'+crypto.createHash('sha256').update(raw(f+'.js')).digest('hex').slice(0,12)+'.js';
  const manifest={'peak-risk.js':filename('peak-risk'),'peak-calibration.js':filename('peak-calibration'),'interchange.js':filename('interchange')};
  const old={...manifest,'peak-risk.js':'./peak-risk.3f9f654c8c64.js'};
  const item={ym,id:'gd',key:'coal',name:'',value:6200,delay:0,date,source:'测试'};
  for(const p of [K.settings(),C.replace(K.settings(),[item]),s,C.replace(s,[item])]){
    const b=await P.read(await P.save(session(p),{...archive,manifest:old}));
    const verified=await P.verify(b,{...archive,manifest});assert.ok(!verified.ok&&verified.migration);
    b.snapshot.results[1][Object.keys(b.snapshot.results[1])[0]]+=1;
    assert.ok(!(await P.verify(b,{...archive,manifest})).migration);
  }
  const fake=await P.read(await P.save(session(joint.plan),{...archive,manifest:old}));
  assert.ok(!(await P.verify(fake,{...archive,manifest})).migration);
});
test('首页直达、调整参数、选择组合与另存对照，原工作方案不被覆盖',async()=>{
  for(const f of ['dashboard.js','scenario-workbench.js','page-directory.js','docs/branch1-pages.csv'])assert.match(read(f),/load\/risk\/relief/);
  assert.match(read('app.js'),/if\(riskPage\)needed.push\('relief.js','peak-risk-ui.js'\)/);
  assert.doesNotMatch(read('relief.js')+read('peak-risk-ui.js'),/localStorage|sessionStorage|sendBeacon|indexedDB/);
  const wrap={isConnected:true},msg={classList:{toggle(){}}};
  const host={isConnected:true,querySelector:k=>k==='.pr'?wrap:null,querySelectorAll:()=>[msg]};
  const ctx={MonthlyRegister:R,ResearchScenarios:S,RollingForecast:F,IndicatorRegister:I,PeakCalibration:C,PeakRisk:{...K,load:async()=>data},
    Interchange:X,LabBatch6Forecast:{...api,loadBenchmarks:async()=>bench},location:{hash:'#load/risk/relief'},confirm:()=>true,
    HydroForecast:{loadWeather:async()=>null},fetch:async p=>({ok:!p.includes('evidence'),json:async()=>json(p),text:async()=>read(p)})};
  vm.createContext(ctx);
  for(const file of ['rolling-study.js','scenario-workbench.js','relief.js','peak-risk-ui.js'])vm.runInContext(read(file),ctx);
  const L=ctx.LabRolling,ui=ctx.LabScenarioUI;
  ui.bar=()=>'';ui.bind=()=>{};
  await L.initialise();ui.risk.set(s);const old=JSON.stringify(ui.workspace.capture());
  const action=(key,attr='prAct')=>wrap.onclick({target:{closest:()=>({dataset:{[attr]:key}})}});
  const change=(pr,value)=>wrap.onchange({target:{dataset:{pr},value,matches:()=>false}});
  const shows=word=>assert.ok(host.innerHTML.includes(word),word+' 未显示 '+(msg.textContent||host.innerHTML.slice(0,180)));
  await ctx.PeakRiskUI.mount(host);shows('跨省保供方案比较');shows('4,374.99');
  action('rvDemo');shows('教学预览');assert.ok(!host.innerHTML.includes('data-pr-act="rvSave"'));
  action('rvDemo');await change('rvWeather','hot');shows('高温');await change('rvWeather','compound');
  await change('rvChoice','gas');shows('广东增加气源');
  const submit=p=>wrap.onsubmit({preventDefault(){},target:{dataset:{prForm:'relief'},elements:Object.entries(p).map(([name,value])=>({
    name,type:typeof value==='number'?'number':'text',value:String(value),valueAsNumber:value}))}});
  submit({...params,gzP:999});shows('受通道送端功率上限限制');
  action('rvPick/joint');assert.equal(JSON.stringify(ui.workspace.capture()),old);
  ctx.confirm=()=>false;action('rvSave');assert.equal(JSON.stringify(ui.workspace.capture()),old);
  ctx.confirm=()=>true;action('rvSave');shows('五省区方案比较');shows('广东当月专项措施');
  assert.equal(L.book.list().length,3);assert.equal(ui.risk.reference(),2);assert.equal(L.book.active,3);
  assert.equal(L.book.list()[0].settings.hydroPreset,'normal');assert.equal(L.book.options.hydroPreset,'T20yr');
  assert.equal(ui.risk.get(2).relief,undefined);assert.equal(ui.risk.get(3).relief.length,1);
  assert.equal(JSON.stringify(ui.risk.get(1)),JSON.stringify(s));
  const state=ui.workspace.capture(),body=await P.read(await P.save(state,archive));
  assert.ok((await P.verify(body,archive)).ok);
  action('rvClear');assert.equal(ui.risk.get().relief,undefined);assert.ok(ui.risk.get().exchange.length);
  ui.workspace.restore(body.session,[]);assert.equal(ui.risk.get().relief[0].ym,ym);
  const count=L.book.list().length;
  ui.risk.saveComparison(L.book.options,ui.risk.get(),ui.risk.get(),'原措施','另一方案');
  assert.equal(L.book.list().length,count+1);assert.equal(ui.risk.reference(),3);
});
