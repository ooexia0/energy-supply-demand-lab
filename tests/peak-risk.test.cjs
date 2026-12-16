/* 只读本地基准。电源、补录和响应均为内存中的假设算例。 */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const R=require('../monthly-register'),S=require('../research-scenarios'),P=require('../study-package'),K=require('../peak-risk');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8').replace(/^\uFEFF/,'');
const json=f=>JSON.parse(read(f));
const source=Object.fromEntries(['monthly','national','cities','industry','climate','sector','project'].map(k=>[k,json('data/forecast/'+k+'-study.json')]));
const r=R.load(source,[]),o=S.initial(),s=K.settings(),bench=json('data/forecast/dual-scale-forecast-benchmarks.json');
const data={hourly:json('data/forecast/source-hourly.json'),generation:json('assets/public-data/generation.json')};
const win={window:{}};vm.runInNewContext(read('batch6-forecast.js'),win);
const api=win.window.LabBatch6Forecast;
const run=(t=s,v=o,id='gd',reg=r)=>K.run(reg,v,bench,api,data,t,id,id);
const list=(t=s,v=o,id='gd',reg=r)=>run(t,v,id,reg).areas[0].rows;
const close=(a,b)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<1e-6,a+' != '+b);
const sum=(a,k)=>a.reduce((u,q)=>u+(k?q[k]:q),0);
const eg=K.sample(r.common,'gd');
const demo={...s,projects:[eg.project],responses:[eg.response]};
const month=(t=demo,v=o,ym='2027-07')=>list(t,v).find(x=>x.ym===ym);
const fixed=(d={})=>({id:'gd',ym:'2027-07',peak:null,water:null,hydro:null,netE:null,netP:null,...d});
test('五省区同月对齐，需求与月度预测一致，分项可复算，功率缺额与备用缺额分列',()=>{
  const opt={...o,method:'blend',festival:true,includeProjects:true,summer:32,winter:21,shift:.5,
    loads:{gd:{year:2027,ai:2,elec:2,ev:5}}};
  const report=run(s,opt,'');
  assert.equal(report.start,'2026-11');assert.equal(report.end,'2027-12');
  assert.equal(report.areas.length,5);
  for(const area of report.areas){
    const forecast=S.monthly(S.calculate(r,opt,area.id),opt);
    assert.equal(area.rows.length,14);
    area.rows.forEach((x,i)=>{
      close(x.demand,forecast[i].value);
      const v=x.after;
      close(v.supply-v.atLoad-v.reserve,v.balance);
      close(v.non+v.coal+v.gas+v.pending-v.excess,v.demand);
      close(x.planned.balance,v.balance);
      assert.ok(v.coal<=x.coalLimit+1e-7&&v.gas<=x.gasLimit+1e-7);
      assert.ok(v.short+1e-7>=v.deficit&&v.tight>=v.lack);
      assert.ok(v.pending<1e-7||v.excess<1e-7);
      assert.equal(x.delayedCap,0);
    });
    assert.equal(area.water.start,2021);assert.equal(area.water.end,2025);
  }
  const synced=K.together(r,opt,bench,api,data,s);
  for(const z of synced){close(z.peak,sum(z.parts));assert.ok(z.peak<=z.sumPeak+1e-7)}
  const v=month(s,o,'2027-06').after;
  assert.ok(v.short>0);close(v.deficit,0);
});
test('单省提前更新不带动共同期。五省区齐备后滚动至新月份，无缺月',()=>{
  const field=id=>['用电',R.names[id],'2026-11','120',(r.areas[id].map.get(r.base).ytd+120).toFixed(6),'','','','','','','2026-12-11','合成核对'];
  const rows=R.decode(R.encode([R.columns,...R.provinces.map(field)]),source);
  const next=R.load(source,rows.slice(0,1)),all=R.load(source,rows);
  const old=list(),early=list(s,o,'gd',next);
  assert.equal(next.areas.gd.asOf,'2026-11');assert.equal(early[0].ym,'2026-11');
  close(old[0].demand,early[0].demand);
  const updated=list(s,o,'gd',all);
  assert.equal(updated.length,13);assert.equal(updated[0].ym,'2026-12');
  assert.ok(updated.every((x,i)=>x.ym===R.shift(all.common,i+1)));
});
test('延迟投产只在受影响的三个月扣减，不能把减少的可供上限当作实际缺口',()=>{
  const z=list(demo),base=list(),affected=z.filter(x=>x.delayedCap);
  assert.deepEqual(affected.map(x=>x.ym),['2027-06','2027-07','2027-08']);
  for(const q of affected){
    close(q.lostEnergy,2.35);close(q.lostPower,92);close(q.delayedCap,100);
    close(q.delayed.balance,base.find(b=>b.ym===q.ym).delayed.balance);
  }
  for(const q of z.filter(x=>!x.delayedCap)){close(q.lostEnergy,0);close(q.lostPower,0)}
  const ample=month({...demo,overrides:[fixed({netE:550})]});
  close(ample.lostEnergy,2.35);close(ample.newPending,0);
  const noDelay=month({...demo,projects:[{...eg.project,delay:0}]});
  close(noDelay.lostPower,0);close(noDelay.newPending,0);
  for(const type of Object.keys(K.technologies)){
    const q=month({...demo,projects:[{...eg.project,type}]});
    assert.ok(q.lostPower>=0&&q.lostEnergy>=0);
  }
});
test('移峰逐日守恒，只有中断减少月电量，集中回补能造成更高的新峰值',()=>{
  const q=month();
  close(q.after.removed,.06);close(q.after.returned,.06);
  close(q.after.demand,q.demand);close(q.after.events,5);
  close(q.delayed.deficit-q.after.deficit,40);close(q.help,42);
  for(let i=0;i<q.after.load.length;i+=24)close(sum(q.after.delta.subarray(i,i+24)),0);
  const cut=month({...demo,responses:[{...eg.response,mode:'cut'}]});
  close(q.demand-cut.after.demand,.06);close(cut.after.returned,0);
  const high=month({...demo,responses:[{...eg.response,back:19,start:16,power:500,hours:1}]});
  assert.ok(high.help<0&&high.after.rebound>0&&high.after.peak>high.grid);
  assert.equal(high.after.hour,19);
  const unavailable=month({...demo,responses:[{...eg.response,rate:0}]});
  close(unavailable.after.removed,0);close(unavailable.after.balance,unavailable.delayed.balance);
});
test('储能仅用当日可充余量，功率和回补边界受限，损耗计入月度电量',()=>{
  const q=month({...demo,battery:true}),a=q.after;assert.ok(a.charge>0);
  close(a.charge*.9,a.release);close(a.demand-q.demand,a.loss);
  for(let i=0;i<a.margin.length;i+=24){
    const hours=a.battery.subarray(i,i+24);
    let charge=0,release=0;
    hours.forEach((v,h)=>{
      assert.ok(Math.abs(v)<=420*.8+1e-7);
      if(v<0){charge-=v;assert.ok(h>=10&&h<16&&a.margin[i+h]>=-1e-6)}
      if(v>0){release+=v;assert.ok(h>=18&&h<22)}
    });
    close(charge*.9,release);
  }
  const empty=month({...demo,battery:true,overrides:[fixed({netP:-28000})]});
  close(empty.after.release,0);close(empty.after.charge,0);
});
test('气象修正只计算一次，枯水同步影响来水和正受入，人工边界优先，电量与容量参数互不冒用',()=>{
  const b=month(s),hot=month(s,K.preset(o,'hot')),dry=month(s,K.preset(o,'dry'));
  close(hot.demand,S.monthly(S.calculate(r,K.preset(o,'hot'),'gd'),K.preset(o,'hot'))[8].value);
  assert.ok(hot.demand>b.demand&&dry.netP<b.netP&&dry.unit.water<b.unit.water);
  close(dry.demand,b.demand);
  const onlyP=month({...s,overrides:[fixed({netP:-100})]});
  close(onlyP.after.pending,b.after.pending);assert.ok(onlyP.after.balance<b.after.balance);
  const onlyE=month({...s,overrides:[fixed({netE:0})]});
  close(onlyE.after.balance,b.after.balance);assert.ok(onlyE.after.pending>b.after.pending);
  const fix=month({...s,overrides:[fixed({peak:17000,hydro:100,water:12,netE:20,netP:500})]},K.preset(o,'compound'));
  close(fix.grid,17000);close(fix.firm.hydro,100);close(fix.unit.water,12);close(fix.netP,500);close(fix.netE,20);
  const zero=month(s,{...o,gasFuelHours:0,coalFuelHours:0});
  close(zero.firm.gas+zero.firm.coal+zero.coalLimit+zero.gasLimit,0);
});
test('参数模板和导出保留零值、负值及来源。无效行、窗口重叠和重复参数被拒绝',()=>{
  const plan=K.replaceRows(demo,[fixed({netP:-100,netE:0})]);
  const report=run(plan,o,'gd'),csv=K.template(report,plan);
  const items=K.decode(csv,report);assert.deepEqual(items,plan.overrides);
  assert.throws(()=>K.decode(csv.replace('-100','坏值'),report),/十进制/);
  assert.throws(()=>K.decode(csv.replace('2027-07','2029-07'),report),/范围/);
  assert.throws(()=>K.replaceRows(plan,[items[0],items[0]]),/重复/);
  assert.throws(()=>K.validate({...demo,projects:[eg.project,eg.project]}),/重复/);
  assert.throws(()=>K.validate({...demo,responses:[{...eg.response,back:19}]}),/重叠/);
  assert.throws(()=>K.validate({...s,overrides:[fixed({hydro:850,water:0})]}),/四小时/);
  assert.throws(()=>K.validate({...s,reserve:NaN}),/备用比例/);
  const text=K.csv(report,plan,o,'=Test','原始归档',K.casesFor(r,o,bench,api,data,plan,'gd'),'gd');
  assert.ok(text.includes("'=Test")&&text.includes('气电延期示例')&&text.includes('高温叠加特枯'));
  assert.doesNotMatch(text,/undefined|NaN|Infinity/);
});
test('不使用截止期后发电资料。时序破损或水电资料缺失时明确阻断',()=>{
  const copy=structuredClone(data),g=copy.generation.frequencies.monthly;
  g.metrics.hydro['44'][g.periods.indexOf('2026-07')]=50000;
  const v=K.run(r,o,bench,api,copy,s,'gd').areas[0].rows[8];close(v.unit.water,month(s).unit.water);
  g.metrics.hydro['44'][g.periods.indexOf('2025-07')]=null;
  assert.throws(()=>K.run(r,o,bench,api,copy,s,'gd'),/水电发电量/);
  const broken=structuredClone(data);broken.hourly.curves.gd.load.pop();
  assert.throws(()=>K.run(r,o,bench,api,broken,s,'gd'),/时序缺失/);
});
test('研究包可恢复不同方案的扩展参数，识别模型、底表、项目和结果变化，不改变旧包摘要',async()=>{
  const book=S.createBook();book.add('复合情景',K.preset(o,'compound'));
  const session={study:{name:'迎峰演练',version:'V1',purpose:'',notes:''},local:[],edition:'latest',book:{active:2,items:book.list()},reference:1};
  const env={source,bench,api,publicRows:[],peakData:data};
  const old=await P.read(await P.save(session,env));
  assert.equal(old.snapshot.fingerprints.riskData,undefined);
  assert.ok((await P.verify(old,env)).ok);
  const extra={...session,risks:[{id:1,plan:s},{id:2,plan:demo}]};
  const body=await P.read(await P.save(extra,env));
  assert.ok((await P.verify(body,env)).ok);
  assert.equal(body.snapshot.results['2']['广东 2027-07 压力测试 延期影响'],92);
  const changed=structuredClone(extra);changed.risks[1].plan.projects[0].delay=1;
  const check=await P.verify(body,env,changed);
  assert.ok(!check.ok&&check.failed.some(x=>x.group==='迎峰风险')&&check.failed.some(x=>x.label.includes('延期影响')));
  const edit=structuredClone(data);edit.generation.frequencies.monthly.metrics.hydro['44'][100]+=1;
  assert.ok(!(await P.verify(body,{...env,peakData:edit})).ok);
  assert.ok(!(await P.verify(body,{...env,manifest:{'peak-risk.js':'alternate.js'}})).ok);
  await assert.rejects(P.save({...session,risks:[{id:3,plan:s}]},env),/方案编号/);
});
