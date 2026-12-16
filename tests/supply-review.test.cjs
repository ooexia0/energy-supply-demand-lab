/* 仅测试假设。正式与事后版本用固定时钟隔离，不写入平台工作会话。 */
const test=require('node:test'),assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),vm=require('node:vm');
const R=require('../monthly-register'),K=require('../peak-risk'),S=require('../research-scenarios'),C=require('../peak-calibration');
const J=require('../forecast-log'),I=require('../indicator-register'),T=require('../supply-review'),P=require('../study-package');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8').replace(/^\uFEFF/,'');
const json=p=>JSON.parse(read(p)),source=Object.fromEntries(['monthly','national','cities','industry','climate','sector','project'].map(k=>[k,json('data/forecast/'+k+'-study.json')]));
const data={hourly:json('data/forecast/source-hourly.json'),generation:json('assets/public-data/generation.json')},bench=json('data/forecast/dual-scale-forecast-benchmarks.json');
const win={window:{}};vm.runInNewContext(read('batch6-forecast.js'),win);
const api=win.window.LabBatch6Forecast,r=R.load(source,[]),o=S.initial(),s=K.settings();
const now='2026-12-15T04:00:00Z',later='2027-05-18',nov='2026-11',mar='2027-03';
const close=(x,y)=>assert.ok(Number.isFinite(x)&&Math.abs(x-y)<1e-6,x+' vs '+y);
const meta={study:'回测样例',version:'V1',scheme:'测试方案',note:'回归验证',type:'formal'};
const plan={...s,projects:[{id:'gd',type:'coal',cap:66,name:'试算1号机组',start:nov,delay:0}]};
async function freeze(p=plan,reg=r,options=o,clock=now,type='formal'){
  const frame=await T.freeze(reg,options,p,bench,api,data);
  frame.asOf=J.day(clock);
  return J.capture(reg,options,{...meta,type,supply:frame},{},()=>new Date(clock));
}
function ref(code,value,ym=nov,date='2026-12-10',plant='',id='gd'){
  const spec=I.definitions.find(x=>x.code===code);
  return [code,spec.name+(plant?'·'+plant:''),R.names[id],ym,''+value,spec.unit,date,'合成样例，仅核对'];
}
function usage(value,ym=nov,when='2026-12-10',id='gd'){
  const prior=r.areas[id].map.get(r.common).ytd;
  return ['用电',R.names[id],ym,ym.endsWith('-02')?'':value,ym.endsWith('-02')?value:prior+value,'','','','','','',when,'模拟月表'].map(String);
}
const monthly=rows=>R.decode(R.encode([R.columns,...rows]),source);
function take(e,ym=nov,inputs=[],events=[],day=later,basis='latest',reg=r){
  return T.ledger([e],reg,events,I.parse(inputs),basis,day).find(x=>x.id==='gd'&&x.ym===ym);
}
test('历史回放与五省区逐月求和一致，分开统计1—2月。用电和水电偏差方向可复算',()=>{
  const raw=T.replay(r,data.generation),out=T.selectReplay(raw);
  assert.equal(raw.length,150);assert.equal(out.dates.length,28);
  assert.equal(T.selectReplay(raw,'blend','pair').dates.length,2);
  assert.equal(T.selectReplay(raw,'normal','single',6).dates.length,6);
  const a=out.areas[0];
  assert.equal(a.methods.find(x=>x.k==='base').offset,21);
  assert.equal(a.methods.find(x=>x.k==='blend').offset,13);
  assert.equal(a.dominant,8);assert.equal(a.demand.wape.toFixed(2),'1.81');
  assert.equal(a.water.wape.toFixed(2),'13.17');assert.equal(a.net.mae.toFixed(2),'68.89');
  for(const q of a.common){
    close(q.error,q.forecast-q.actual+q.observed-q.hydro);
    close(q.error,out.rows.filter(x=>x.ym===q.ym).reduce((n,z)=>n+z.error,0));
    assert.ok(q.ym>q.origin);
  }
  assert.equal(a.list.find(q=>q.ym==='2024-06').error.toFixed(2),'191.42');
  assert.ok(T.replayCSV(out).includes('同样本比较'));
  for(const lead of [3,6,12])assert.ok(T.replay(r,data.generation,lead).every(x=>x.lead===lead));
});
test('起报月之后的水电量只改实绩，缺值不计作零，缺一省不产生区域成绩',()=>{
  const g=structuredClone(data.generation),f=g.frequencies.monthly;
  const run=()=>T.selectReplay(T.replay(r,g));
  const orig=run().areas[0].list.find(q=>q.ym==='2024-06');
  f.metrics.hydro['44'][f.periods.indexOf('2024-06')]+=10;
  const altered=run().areas[0].list.find(q=>q.ym===orig.ym);
  close(altered.hydro,orig.hydro);close(altered.error-orig.error,10);
  f.metrics.hydro['44'][f.periods.indexOf('2024-06')]=null;
  // 2024 年 6 月缺实绩，同时使 2025、2026 年 6 月的五年参照不完整。
  const missing=run();assert.equal(missing.areas[0].net.n,25);
  assert.deepEqual(missing.areas[0].list.filter(z=>z.error===null).map(z=>z.ym),['2024-06','2025-06','2026-06']);
  assert.equal(missing.areas[0].list.find(q=>q.ym===orig.ym).error,null);
  assert.equal(missing.areas[2].net.n,28);
  assert.throws(()=>T.replay(r,{...g,unit:'千瓦时'}),/单位/);
});
test('保留共同起报口径与月峰同刻出力，不用最紧时刻代替。月表按机组类型保留出力系数',async()=>{
  const p={...s,projects:Object.keys(K.technologies).map((type,i)=>({name:'示例'+i,type,id:'gd',cap:10,start:nov,delay:0})),battery:true};
  const opt={...o,method:'blend',summer:15,festival:true,includeProjects:true};
  const e=await freeze(p,r,opt),series=e.body.supply.areas.gd;
  const base=K.run(r,opt,bench,api,data,p,'gd','gd').areas[0].rows;
  assert.equal(series.length,14);assert.ok(Object.isFrozen(series[0]));
  for(const [i,q] of series.entries()){
    const v=base[i].after,at=v.load.indexOf(v.peak);
    close(q.margin,v.margin[at]);close(q.gridPeak,v.peak);
    assert.equal(q.hour,v.peakHour);assert.equal(Object.keys(q.factor).length,6);
    for(const key of ['wind','solar']){
      const old=bench.regionsShortTerm.find(v=>v.id==='gd').peakBalance[key+'CapWanKw'];
      if(v.index===at)close(q.factor[key]*(old+10),base[i][key+'At']);
    }
  }
  const broken=structuredClone(e);broken.body.supply.areas.gd[0].margin+=1;
  assert.throws(()=>J.validate(broken),/余量/);
  const total=structuredClone(e);total.body.supply.areas.gd[0].demand+=1;
  assert.throws(()=>J.validate(total),/共同期/);
  const reg=R.load(source,monthly([usage(805)])),advanced=await freeze(plan,reg);
  assert.equal(advanced.body.regions.gd.cut,nov);assert.equal(advanced.body.supply.areas.gd[0].ym,nov);
});
test('电量、峰时余量与投产进度分别核对。峰前未投、月末投产，不能误作月峰可用',async()=>{
  const e=await freeze(),x=e.body.supply.areas.gd[0];
  const cur=[ref('gridPeak',13000),ref('hydroP',530),ref('localP',13100),ref('netP',3700),ref('hydroE',12),ref('netE',-5),
    ref('unitCap',66,nov,'2026-12-09',plan.projects[0].name),ref('peakCap',0,nov,'2026-12-09',plan.projects[0].name)];
  const v=take(e,nov,cur,monthly([usage(800)])),p=v.power,z=v.energy;
  close(p.actual,13100+3700-13000*1.05);close(p.error,x.margin-p.actual);
  close(p.error,p.load+p.hydro+p.other+p.net);
  close(z.actual,800-12+5);close(z.error,z.consumptionError+z.net+z.hydro);
  close(p.project,59.4);close(p.rest+p.project,p.local);close(v.plants[0].error,0);
  assert.equal(v.state,'事后补算');assert.equal(v.eligible,false);
  assert.equal(take(e,nov,cur.slice(0,-1)).power.project,null);
  const no=take(e,nov,[ref('netP',0),ref('hydroE',0)]);
  close(no.power.net,x.netP);close(no.energy.hydro,-x.hydroE);
  assert.equal(no.power.error,null);assert.equal(no.energy.error,null);
  assert.equal(no.power.load,null);
});
test('来水按留档弹性折算，水电剩余项单列，不与发电量重复计入',async()=>{
  const water=(key,value)=>({id:'gd',ym:nov,key,value,source:'来水假设',date:'2026-11-30',name:'',delay:0});
  const e=await freeze(C.replace(s,[water('inflow',-20),water('sensitivity',.5)]));
  const v=take(e,nov,[ref('inflow',-10),ref('hydroE',20)]),q=v.energy;
  close(q.inflow,v.x.hydroE/.9*.05);close(q.remaining+q.inflow,q.hydro);
  assert.equal(take(e,nov,[ref('hydroE',0)]).energy.inflow,null);
});
test('首次实绩、修订及按日期截断互不覆盖，未到发布日期不参与核对',async()=>{
  const e=await freeze(),inputs=[ref('gridPeak',13300),ref('gridPeak',13400,nov,'2026-12-13')];
  assert.equal(take(e,nov,inputs,[],'2026-12-09').obs.gridPeak,null);
  close(take(e,nov,inputs,[],later,'first').obs.gridPeak.value,13300);
  close(take(e,nov,inputs,[],later,'latest').obs.gridPeak.value,13400);
  close(take(e,nov,inputs,[],later,'latest',{...r,edition:'2026-12-11'}).obs.gridPeak.value,13300);
  assert.equal(take(e,nov,inputs,[],later,'latest',{...r,edition:'base'}).obs.gridPeak,null);
});
test('年初峰值逐月核对，电量按1—2月合计一次。缺1月水电时不出合计',async()=>{
  const e=await freeze(),jan='2027-01',feb='2027-02';
  const months=monthly([usage(1560,feb,'2027-03-11')]);
  const refs=[ref('hydroE',15,jan,'2027-02-10'),ref('hydroE',16,feb,'2027-03-10'),
    ref('netE',130,jan,'2027-02-10'),ref('netE',160,feb,'2027-03-10'),ref('gridPeak',13700,feb,'2027-03-11')];
  const series=take(e,feb,refs,months);
  assert.equal(take(e,jan,refs,months).energy,null);
  assert.equal(take(e,feb,refs.slice(1),months).energy.actual,null);
  close(series.energy.actual,1560-31-290);close(series.energy.demand,e.body.regions.sum.rows.find(x=>x.ym===feb).by[0]);
  const second=await freeze(s,r,o,'2027-01-17T10:00:00Z');
  const febRow=take(second,feb,refs,months);
  assert.equal(febRow.eligible,true);assert.equal(febRow.energyEligible,false);assert.equal(febRow.energyState,'当期估计');
});
test('同起点只采用最早的正式版本，试算和事后补算不参加评分。分月只取最近合格起报期',async()=>{
  const e=await freeze(),second=await freeze(s,r,o,'2026-12-16T04:00:00Z');
  const trial=await freeze(s,r,o,'2026-12-14T10:00:00Z','trial');
  const obs=I.parse([ref('gridPeak',13500,mar,'2027-04-02'),ref('gridPeak',13000)]);
  const rows=T.ledger([second,e,trial],r,[],obs,'latest',later);
  assert.deepEqual(rows.filter(x=>x.eligible&&x.obs.gridPeak).map(q=>q.entry),[e.id]);
  const score=T.scores(rows,'gd');
  assert.equal(score.peak.n,1);assert.equal(score.margin.n,0);assert.equal(score.energy.mae,null);
  const updated=monthly(R.provinces.map((id,i)=>usage([800,220,230,166,52][i],nov,'2026-12-10',id)));
  const newer=await freeze(plan,R.load(source,updated));
  const merged=T.ledger([e,newer],r,[],obs,'latest',later);
  assert.deepEqual(merged.filter(x=>x.eligible&&x.obs.gridPeak).map(q=>q.entry),[newer.id]);
});
test('实绩模板支持有符号交换量、零与同月不同机组，错单位、重复、时间倒置、跨机组误认被拒',async()=>{
  const e=await freeze(),rows=R.parseCSV(R.encode([R.columns])+T.template(e,'gd',nov).slice(1));
  assert.deepEqual(rows.shift(),I.columns);
  for(const q of rows){q[4]=q[0]==='gridPeak'?'16000':q[0]==='netE'?'-23':'0';q[6]='2026-12-12';q[7]='表名，月度口径'}
  const csv=R.encode([I.columns,...rows]),a=I.decode(csv,[],later);
  T.preflight([e],[],a);assert.equal(a.length,9);
  assert.throws(()=>I.decode(csv.replace('万千瓦','千瓦'),[],later),/单位/);
  assert.throws(()=>I.decode(csv,a,later),/重复/);
  assert.throws(()=>I.decode(csv,[],'2026-12-01'),/今天/);
  assert.throws(()=>T.preflight([e],[],I.parse([ref('unitCap',1,nov,'2026-12-10','另一台')])) ,/同名/);
  assert.throws(()=>T.preflight([e],[],I.parse([ref('localP',100),ref('hydroP',101)])),/水电/);
  assert.throws(()=>T.preflight([e],a,I.parse([ref('peakCap',12,nov,'2026-12-13','试算1号机组')])),/不得大于/);
  const cap=I.parse([ref('unitCap',0,nov,'2026-12-10','甲'),ref('unitCap',1,nov,'2026-12-10','乙')]);
  assert.equal(I.selected(cap).length,2);
});
test('研究包、台账、明细全程保存。旧版不补造供需月表，原始参数后改不影响入档，摘要识别修改',async()=>{
  const e=await freeze(),old=await J.capture(r,o,meta,{},()=>new Date('2026-12-14T04:00:00Z'));
  assert.equal(T.ledger([old],r,[],[]).length,0);
  const log=await J.read(await J.save([old,e]));assert.equal(log[1].id,e.id);
  const local=[usage(800)],observations=[ref('netE',123),ref('unitCap',0,nov,'2026-12-10','试算1号机组')];
  const session={study:{name:'核对',version:'V1',purpose:'',notes:''},local,observations,forecasts:log,edition:'latest',book:{active:1,items:S.createBook().list()},reference:0};
  const env={source,api,bench,publicRows:[],peakData:data};
  const file=await P.read(await P.save(session,env));
  assert.ok((await P.verify(file,env)).ok);
  const list=T.ledger(log,r,monthly(local),I.parse(observations));
  const csv=T.ledgerCSV(list,e,'latest','latest');
  for(const text of ['机组核对','月末实投','供需电量核对','统调月最高负荷','模拟月表','试算1号机组','实际纳入的版本'])assert.ok(csv.includes(text),text);
  const tamper=structuredClone(e);tamper.body.supply.areas.gd[0].netE+=10;
  await assert.rejects(J.verify([tamper]),/摘要/);
  const obs=structuredClone(session);obs.observations[0][4]='-2';
  assert.ok(!(await P.verify(file,env,obs)).ok);
  assert.ok(!/localStorage|sessionStorage|indexedDB|sendBeacon/.test(read('supply-review.js')));
});
