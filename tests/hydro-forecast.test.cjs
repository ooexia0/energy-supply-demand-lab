/* 流域天气、水电预测、回放与方案保存。仅读取项目归档，故障与异常值在副本中构造。 */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const R=require('../monthly-register'),S=require('../research-scenarios'),K=require('../peak-risk'),C=require('../peak-calibration');
const T=require('../supply-review'),J=require('../forecast-log'),P=require('../study-package'),H=require('../hydro-forecast');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8').replace(/^\uFEFF/,'');
const json=f=>JSON.parse(read(f));
const source=Object.fromEntries(['monthly','national','cities','industry','climate','sector','project'].map(k=>[k,json('data/forecast/'+k+'-study.json')]));
const r=R.load(source,[]),o=S.initial(),s=K.settings(),bench=json('data/forecast/dual-scale-forecast-benchmarks.json');
const data={hourly:json('data/forecast/source-hourly.json'),generation:json('assets/public-data/generation.json')};
const win={window:{}};vm.runInNewContext(read('batch6-forecast.js'),win);
const api=win.window.LabBatch6Forecast,run=(plan=s,options=o)=>K.run(r,options,bench,api,data,plan);
const g=data.generation,text=read('data/weather/monthly-degree-days.csv'),w=H.parseWeather(text),engine=H.create(g,w);
const report=run(),projection=engine.project(report),month=report.start;
const close=(a,b,tol=1e-6)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<tol,a+' vs '+b);
const pick=(rows,id)=>rows.find(x=>x.id===id).list;
const item=(id,key,value)=>({id,ym:month,key,value,date:'2026-12-01',source:'研究假设',delay:0,name:''});
function usage(id,method='short'){return engine.forecast(id,r.common,month,method)}
test('使用完整降水月及固定常年值，无本地流域的省区不套用送端降水',()=>{
  assert.equal(w.last,'2026-11');assert.equal(engine.last,'2026-10');
  assert.equal(H.rainAt(w,'gz','2026-12',1),null);
  const st=w.stations.basin_hongshui;
  const mm=['08','09','10'],a=mm.reduce((n,m)=>n+st.series.get('2026-'+m),0);
  const base=mm.reduce((n,m)=>n+Array.from({length:30},(_,i)=>st.series.get((1991+i)+'-'+m)).reduce((s,x)=>s+x)/30,0);
  close(H.rainAt(w,'gx',r.common,3),a/base-1);
  for(const id of ['gd','hn']){
    const q=usage(id);assert.equal(q.rain,null);assert.equal(q.used,'recent');assert.deepEqual(q.prior.rain,[null,null]);
  }
  for(const id of ['yn','gx','gz'])assert.equal(usage(id).used,'rain');
  const missing=structuredClone(w);missing.stations.basin_jinsha.series.delete('2026-09');
  assert.equal(H.create(g,missing).forecast('yn',r.common,month,'short').used,'recent');
  const dry=structuredClone(w);dry.stations.basin_hongshui.series.set(r.common,0);
  assert.equal(H.rainAt(dry,'gx',r.common,1),-1);
  assert.throws(()=>H.parseWeather(text+'\n'+text.trim().split('\n').at(-1)),/重复/);
  assert.throws(()=>H.parseWeather('abc'),/字段/);
});
test('修改起报期以后的降水、发电量不改变模型、选模、常年参照和情景值',()=>{
  const cutoff='2024-05',next='2024-06',future=structuredClone(g),weather=structuredClone(w);
  const f=future.frequencies.monthly;
  for(let j=0;j<f.periods.length;j++)if(f.periods[j]>cutoff)f.metrics.hydro['53'][j]=5000;
  for(const st of Object.values(weather.stations))for(const t of st.series.keys())if(t>cutoff)st.series.set(t,5000);
  const changed=H.create(future,weather);
  for(const method of Object.keys(H.methods)){
    assert.deepEqual(changed.forecast('yn',cutoff,next,method),engine.forecast('yn',cutoff,next,method));
    assert.deepEqual(changed.forecast('yn',cutoff,'2025-03',method),engine.forecast('yn',cutoff,'2025-03',method));
  }
  const weather2=structuredClone(w);weather2.stations.basin_lancang.series.set(cutoff,0);
  const now=H.create(g,weather2);
  assert.notEqual(now.forecast('yn',cutoff,next,'rain').central,engine.forecast('yn',cutoff,next,'rain').central);
  close(now.forecast('yn',cutoff,next,'recent').central,engine.forecast('yn',cutoff,next,'recent').central);
});
test('五年同月基准对齐闰月，短期修正不延伸到远期，源表落后时不使用更晚天气',()=>{
  const feb=engine.forecast('yn','2023-12','2024-02','base');
  let total=0,days=0;
  for(let y=2019;y<=2023;y++){const t=y+'-02';days+=K.days(t);total+=engine.observed('yn',t)}
  close(feb.central,total/days*29);
  for(const a of projection)for(const [i,z] of a.list.entries()){
    const ref=report.areas.find(x=>x.id===a.id).rows[i];
    close(z.base,ref.unit.water);
    if(i>0){close(z.central,z.base);assert.equal(z.used,'base')}
    assert.ok(0<=z.dry&&z.dry<=z.central&&z.central<=z.wet&&z.wet<=z.cap+1e-8);
  }
  const missing=structuredClone(g);missing.frequencies.monthly.metrics.hydro['53'][120]=null;
  assert.equal(H.create(missing,w).forecast('yn',r.common,month,'rain').used,'base');
  const late=engine.forecast('gx','2026-11','2026-12','short');
  assert.equal(late.cut,'2026-10');assert.equal(late.used,'base');
  const lowCap=engine.forecast('gz',r.common,month,'rain',1);
  assert.ok(lowCap.capped);close(lowCap.central,1*30*24/10000);
  assert.throws(()=>engine.forecast('gx',month,month),/起报月份/);
});
test('择优只对同一提前月数回看，训练和替换样本不足时回退，不用目标月选择方法',()=>{
  assert.equal(engine.forecast('gx','2021-12','2022-01','rain').used,'base');
  for(const a of engine.project(report,'auto'))for(const q of a.list){
    let choice='base';
    for(const z of q.comparisons){
      assert.equal(z.against,choice);assert.ok(z.n<=24);
      if(z.pass){assert.ok(z.n>=12&&z.mae<=z.reference*.95);choice=z.key}
    }
    assert.equal(q.used,choice);
  }
  assert.equal(usage('yn','auto').used,'recent');
  assert.equal(usage('gx','auto').used,'rain');
});
test('五省区先相加再统计，1—2月按同一起报期合并；回测与供需归因使用相同的模型结果',()=>{
  for(const lead of [1,3,6,12]){
    const h=H.replay(engine,r,lead,'short'),raw=T.replay(r,g,lead);
    const updated=H.substitute(raw,engine,'short');
    for(const mode of ['single','pair']){
      const v=T.selectReplay(updated,'blend',mode);
      for(const a of v.areas){
        const m=H.scores(h,a.id,mode);assert.equal(m.base.n,a.water.n);
        if(m.base.n){close(m.base.wape,a.waterBase.wape);close(m.selected.wape,a.water.wape)}
      }
      if(lead===1&&mode==='single'){
        assert.equal(v.areas[0].water.wape.toFixed(2),'8.08');
        assert.equal(v.areas[0].net.mae.toFixed(2),'49.45');
        assert.equal(v.areas[0].netBase.mae.toFixed(2),'68.89');
        assert.equal(v.areas[0].waterBase.wape.toFixed(2),'13.17');
        assert.ok(T.replayCSV(v).includes('所选水电预测'));
      }
    }
    assert.ok(raw.every(x=>!Object.hasOwn(x,'hydroBase')));
  }
  const block=engine.testPeriod('yn','2025-12','2026-02','short');
  close(block.value,engine.forecast('yn','2025-12','2026-01','short').central+engine.forecast('yn','2025-12','2026-02','base').central);
  assert.equal(block.used,'rain/base');
});
test('丰枯量来自同月经验分位差，年度表把当年剩余月份和下一完整年度分列',()=>{
  const q=usage('gx'),vals=Array.from({length:5},(_,i)=>engine.observed('gx',(2021+i)+'-11')).sort((a,b)=>a-b);
  close(q.dry,q.central-vals[2]+.2*vals[0]+.8*vals[1]);
  close(q.wet,q.central-vals[2]+.8*vals[3]+.2*vals[4]);
  const sums=H.annual(projection);
  assert.deepEqual(sums.filter(x=>x.id==='sum').map(x=>x.months),[2,12]);
  const whole=sums.filter(x=>x.year===2027);
  close(whole[0].central,whole.slice(1).reduce((n,x)=>n+x.central,0));
  close(whole[0].base,whole[0].central);
  assert.ok(whole.every(x=>x.dry<=x.central&&x.central<=x.wet));
});
test('只生成可用月度参数，保留分月指定、人工水电量、来水与弹性以及顶峰能力约束',()=>{
  const manual=C.replace({...s,overrides:[{id:'gd',ym:month,water:17,hydro:null,netE:null,netP:null,peak:null}]},
    [item('gx','water',31),item('gz','inflow',-20),item('gz','sensitivity',.4),{...item('hn','hydro',50),ym:'2027-07'}]);
  const candidate=H.proposed(manual,r,projection,'dry');
  assert.equal(candidate.skipped.length,4);assert.equal(candidate.rows.length,66);
  assert.ok(candidate.skipped.some(x=>x.id==='hn'&&x.reason.includes('顶峰')));
  const accepted=C.replace(manual,candidate.rows);
  assert.deepEqual(H.clear(accepted),manual);assert.equal(H.proposed(accepted,r,projection,'dry').rows.length,0);
  const before=structuredClone(s);
  const trial=H.simulate(r,o,bench,api,data,s,report,projection);
  assert.deepEqual(s,before);assert.equal(trial.length,4);
  const province=H.proposed(s,r,projection,'dry','yn');
  assert.equal(province.rows.length,14);assert.ok(province.rows.every(x=>x.id==='yn'&&H.autoRow(x)));
  assert.equal(H.proposed(s,{...r,edition:'base'},projection,'wet').canApply,false);
  assert.deepEqual(C.decode(C.encode(province.rows),r,report),province.rows);
});
test('采用后不重复扣减既有水情，新增水电仅按投产月计入一次，取消只撤回本栏生成值',()=>{
  const project={id:'yn',name:'试算水电',type:'hydro',start:'2027-05',delay:1,cap:50};
  const setting={...s,projects:[project]};
  const accepted=C.replace(setting,H.proposed(setting,r,projection,'dry','yn').rows);
  const area=run(accepted,{...o,hydroPreset:'T10yr'}).areas.find(a=>a.id==='yn');
  const forecast=pick(projection,'yn');
  for(const [i,q] of area.rows.entries()){
    const fraction=q.ym<'2027-06'?1:1+50/area.capacity.hydroCapWanKw;
    close(q.unit.water,forecast[i].dry*fraction);
  }
  assert.deepEqual(H.clear(accepted,'yn'),setting);
  assert.deepEqual(H.clear(accepted,'gd'),accepted);
  const replaced=C.replace(accepted,H.proposed(accepted,r,projection,'wet','yn').rows);
  assert.equal(replaced.calibration.length,14);
  assert.ok(replaced.calibration.every(x=>x.source.includes('｜偏丰｜')));
});
test('水电月表、来源和程序随台账与研究包冻结，修改原方案不改变留档',async()=>{
  const accepted=C.replace(s,H.proposed(s,r,projection,'wet').rows);
  const snapshot=await T.freeze(r,o,accepted,bench,api,data);
  const entry=await J.capture(r,o,{study:'水电试算',version:'V1',scheme:'方案一',note:'水电条件试算',type:'trial',supply:snapshot},{});
  const list=await J.read(await J.save([entry]));
  assert.equal(list[0].body.supply.plan.calibration.length,70);
  close(list[0].body.supply.areas.gx[0].hydroE,usage('gx').wet);
  const session={study:{name:'研究回读',version:'V1',purpose:'',notes:''},local:[],forecasts:list,edition:'latest',
    book:{active:1,items:S.createBook().list()},reference:0,risks:[{id:1,plan:accepted}]};
  const env={source,bench,api,peakData:data,publicRows:[]};
  const file=await P.read(await P.save(session,env));
  assert.ok((await P.verify(file,env)).ok);
  accepted.calibration[0].source='已改变';
  assert.ok(!(await P.verify(file,env,session)).ok);
  assert.match(list[0].body.supply.plan.calibration[0].source,/水电月预测V1/);
});
test('页面按需加载，导出含基准、场景、滚动检验和机组影响，未使用浏览器持久化',()=>{
  for(const f of ['hydro-forecast.js','peak-risk-ui.js','forecast-log-ui.js'])assert.doesNotThrow(()=>new vm.Script(read(f)));
  assert.match(read('app.js'),/riskPage\|\|logPage\)needed.push\('hydro-forecast.js'\)/);
  assert.match(read('dashboard.js'),/#load\/risk\/hydro/);
  assert.doesNotMatch(read('hydro-forecast.js'),/localStorage|indexedDB|sessionStorage|sendBeacon/);
  const batch=H.proposed(s,r,projection,'central');
  const comparison=H.compareMethods(engine,r);
  const rain=comparison.find(x=>x.id==='sum'&&x.method==='rain');
  const before=comparison.find(x=>x.id==='sum'&&x.method==='recent');
  assert.equal(before.selected.wape.toFixed(2),'8.13');assert.equal(rain.selected.wape.toFixed(2),'8.08');
  const out=H.csv(projection,H.replay(engine,r,1), 'central',batch.notes,H.simulate(r,o,bench,api,data,s,report,projection),comparison);
  for(const field of ['按自然年汇总','偏枯','滚动择优','迎峰试算','降水距平','发电与降水修正','红水河','合计'])assert.ok(out.includes(field));
});
test('单月预览只变更该省当月，其他月份及其他省保留，按自然年核对合计',()=>{
  const draft=H.proposed(s,r,projection,'dry','yn','2027-01');
  assert.equal(draft.rows.length,1);
  assert.equal(draft.rows[0].ym,'2027-01');assert.equal(draft.rows[0].id,'yn');
  assert.ok(!s.calibration);
  const applied=C.replace(s,draft.rows);
  const changes=C.changes(report,run(applied));
  assert.deepEqual(changes.map(x=>[x.id,x.ym]),[['yn','2027-01']]);
  assert.deepEqual(H.clear(applied,'yn'),s);
  const chosen=H.annual(projection).find(q=>q.id==='sum'&&q.year===2027);
  for(const k of ['dry','central','wet']){
    let expected=0;
    for(const {list} of projection)for(const q of list)if(q.ym.startsWith('2027-'))expected+=q[k];
    close(chosen[k],expected);
  }
  assert.equal(H.proposed(s,r,projection,'central','gd','2025-11').rows.length,0);
  assert.throws(()=>H.proposed(s,r,projection,'central','gd','2027-15'),/月份无效/);
});
