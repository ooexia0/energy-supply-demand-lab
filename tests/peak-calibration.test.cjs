/* 只读本地底表和已存公开资料。未注明来源的参数为回归测试假设。 */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const R=require('../monthly-register'),S=require('../research-scenarios'),K=require('../peak-risk'),C=require('../peak-calibration'),P=require('../study-package');
const raw=f=>fs.readFileSync(path.join(__dirname,'..',f));
const read=f=>raw(f).toString('utf8').replace(/^\uFEFF/,'');
const json=f=>JSON.parse(read(f));
const source=Object.fromEntries(['monthly','national','cities','industry','climate','sector','project'].map(k=>[k,json('data/forecast/'+k+'-study.json')]));
const r=R.load(source,[]),o=S.initial(),s=K.settings(),bench=json('data/forecast/dual-scale-forecast-benchmarks.json');
const data={hourly:json('data/forecast/source-hourly.json'),generation:json('assets/public-data/generation.json')};
const evidence=json('data/forecast/peak-evidence.json');
const win={window:{}};vm.runInNewContext(read('batch6-forecast.js'),win);
const api=win.window.LabBatch6Forecast;
const run=(t=s,id='',reg=r,v=o)=>K.run(reg,v,bench,api,data,t,id,id);
const report=run(),ym='2027-07',id='gd';
const area=(out,k=id)=>out.areas.find(a=>a.id===k);
const row=(out,k=id,month=ym)=>area(out,k).rows.find(x=>x.ym===month);
const item=(key,value,extra={})=>({id,ym,key,value,name:'',delay:0,date:'2026-12-01',source:'假设值，仅作测试',...extra});
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,String(a)+' 与 '+b);
const scenario=(...items)=>C.replace(s,items);
const july=item('proxy',16500,{ym:'2025-07',source:'广东系统峰值，代理'});
const plant=item('add_coal',66,{id:'gx',name:'百色超元1号机组',ym:'2027-03',delay:3});
const water=[item('inflow',-25,{id:'yn'}),item('sensitivity',.6,{id:'yn'})];
const env={source,bench,api,publicRows:[],peakData:data};
const session=plan=>({study:{name:'迎峰校准',version:'V1',purpose:'',notes:''},local:[],edition:'latest',
  book:{active:1,items:S.createBook().list()},reference:0,risks:[{id:1,plan}]});

test('数据校准、总览与情景共用同一路由，来源和计算模块按需加载',()=>{
  for(const f of ['peak-risk-ui.js','peak-calibration.js','peak-risk.js','study-package.js'])assert.doesNotThrow(()=>new vm.Script(read(f)));
  assert.ok(read('app.js').includes('const study=scenarioPage||riskPage||logPage;'));
  assert.ok(read('app.js').includes("if(study)needed.push('peak-calibration.js','peak-risk.js')"));
  for(const f of ['scenario-workbench.js','data-updates.js'])assert.match(read(f),/load\/risk\/calibration/);
  assert.doesNotMatch(read('peak-calibration.js')+read('peak-risk-ui.js'),/localStorage|sessionStorage|indexedDB|sendBeacon/);
  assert.deepEqual(new Set(evidence.entries.filter(e=>/负荷|峰值/.test(e.label)).map(e=>e.id)),new Set(R.provinces));
  for(const e of evidence.entries){
    const ref=evidence.sources[e.ref];
    assert.ok(/^https:\/\//.test(ref.url)&&ref.publisher&&ref.date<=evidence.asOf&&e.note&&e.display);
    if(e.also)assert.ok(evidence.sources[e.also]);
    if(e.key){
      const x=item(e.key,e.value,{id:e.id,name:e.name||'',ym:e.period,date:ref.date,source:ref.publisher});
      assert.equal(C.eligible(x,r,report),'');K.validate(scenario(x));assert.ok(C.changes(report,run(scenario(x))).length);
    }
  }
  assert.equal(evidence.entries.filter(e=>e.key).length,4);
  const inputs=C.decode(read('docs/branch1-peak-calibration-example.csv'),r,report);
  assert.deepEqual(inputs.map(x=>[x.id,x.ym,x.value,x.key]),evidence.entries.filter(x=>x.key).map(x=>[x.id,x.period,x.value,x.key]));
  const example=run(scenario(...inputs));
  assert.equal(C.changes(report,example).length,12);
  close(row(example,'gx','2027-06').after.balance-row(report,'gx','2027-06').after.balance,118.8);
  assert.match(read('dashboard.js'),/#load\/risk\/calibration/);
});

test('历史峰值只校准同一省区同一月序，保留需求电量和全社会峰值，同步负荷一起更新',()=>{
  const plan=scenario(july),next=run(plan),old=row(report),now=row(next),obs=r.areas.gd.map.get(july.ym).actual;
  close(now.grid,july.value*old.demand/obs);
  close(now.applied.anchor.model,old.grid*obs/old.demand);
  close(now.applied.anchor.multiplier,july.value/now.applied.anchor.model);
  assert.equal(now.whole,old.whole);assert.equal(now.demand,old.demand);
  assert.equal(now.applied.anchor.key,'proxy');
  assert.deepEqual(C.changes(report,next).map(x=>x.id+x.ym),['gd2027-07']);
  const combined=t=>K.together(r,o,bench,api,data,t).find(x=>x.ym===ym);
  close(combined(plan).sumPeak-combined(s).sumPeak,now.grid-old.grid);
  const measured=item('measured',15800,{ym:'2024-07'});
  assert.equal(row(run(scenario(july,measured),id)).applied.anchor.ym,'2024-07');
  close(row(run(scenario(july,item('peak',15000)),id)).grid,15000);
  const earlier={...r,edition:'2026-11-30'};
  assert.equal(C.changes(report,run(plan,'',earlier)).length,0);
  assert.throws(()=>C.decode(C.encode([july]),earlier,report),/资料版本/);
  for(const month of ['2026-01','2026-02'])assert.throws(()=>C.decode(C.encode([{...july,ym:month}]),r,report),/累计/);
  assert.throws(()=>C.decode(C.encode([{...july,ym:'2026-11'}]),r,report),/共同截止月/);
});

test('分月受送电区分正负与零值。只填电力不会改写电量，分月参数同项不能重复',()=>{
  const old=row(report),p=item('netP',-210),e=item('netE',0);
  const z=row(run(scenario(p),id));
  close(z.after.balance-old.after.balance,p.value-old.netP);assert.equal(z.netE,old.netE);
  const v=row(run(scenario(e),id));
  close(v.after.balance,old.after.balance);close(v.netE,0);
  const fix={id,ym,peak:14500,netP:null,netE:null,water:null,hydro:null};
  const both=K.replaceRows(scenario(p),[fix]);
  close(row(run(both,id)).grid,14500);close(row(run(both,id)).netP,-210);
  assert.throws(()=>K.replaceRows(scenario(p),[{...fix,netP:0}]),/已有分月参数/);
  assert.deepEqual(C.remove(both),{...s,overrides:[fix]});
});

test('来水偏差和弹性成对纳入。水电量按五年同月日均值修正，无重复水情折减',()=>{
  const plan=scenario(...water),dry=S.initial();dry.hydroPreset='T10yr';
  const expected=area(report,'yn').water.totals['07']*31*.85;
  for(const v of [dry,o])close(row(run(plan,'yn',r,v),'yn').unit.water,expected);
  assert.throws(()=>scenario(water[0]),/成对/);
  assert.throws(()=>scenario(...water,item('water',200,{id:'yn'})),/再用来水/);
  assert.throws(()=>scenario(water[0],{...water[1],date:'2026-11-30'}),/日期相同/);
  assert.deepEqual(C.remove(plan,0),s);
  assert.throws(()=>run(scenario(item('water',1),item('hydro',500)),id),/四小时/);
  const noWater=row(run(scenario(item('water',0)),id));
  assert.equal(noWater.firm.hydro,0);assert.ok(noWater.hydroLimited);
});

test('历史水电参照覆盖五省区，按日均对齐闰月，已归档的最新同月独列',()=>{
  for(const a of report.areas){
    const code=K.codes[a.id],samples=C.samples(data,a,code,ym,report.cut);
    assert.equal(samples.filter(x=>x.full).length,5);
    assert.equal(samples.at(-1).ym,'2026-07');
    assert.equal(C.samples(data,a,code,ym,'2025-12').at(-1).ym,'2025-07');
    const records=C.waterRows(data,a,code,report,'2024','year');
    assert.equal(records.length,a.rows.length);
    const f=data.generation.frequencies.monthly;
    close(records.find(x=>x.ym==='2027-02').value,f.metrics.hydro[code][f.periods.indexOf('2024-02')]*28/29);
    const z=row(run(scenario(...records),a.id),a.id);
    close(z.unit.water,records.find(x=>x.ym===ym).value);
    close(C.waterRows(data,a,code,report,ym,'median')[0].value,samples.filter(x=>x.full).map(x=>x.adjusted).sort((u,v)=>u-v)[2]);
    close(C.waterRows(data,a,code,report,ym,'recent')[0].value,samples.at(-1).adjusted);
  }
});

test('分电源可用出力影响功率和电量，燃料和风光时序仍是约束。增量单列',()=>{
  const keys=['coal','gas','nuclear','wind','solar','hydro','water'];
  const settings=scenario(...keys.map(k=>item(k,0)));
  const z=row(run(settings,id));
  assert.equal(z.coalLimit+z.gasLimit+z.firm.coal+z.firm.gas+z.firm.nuclear+z.unit.nuclear+z.unit.wind+z.unit.solar+z.unit.water,0);
  close(z.after.source,z.netE);
  const gas={id,name:'新增气电',type:'gas',cap:100,start:ym,delay:0};
  const extra=row(run({...settings,projects:[gas]},id));
  close(extra.firm.gas,92);
  const limited=row(run(scenario(item('gas',2200)),id,r,{...o,gasFuelHours:60}));
  close(limited.gasLimit,Math.min(2200*31*24,area(report).capacity.gasCapWanKw*60)/10000);
  const cap=row(run(scenario(item('wind',10),item('solar',15)),id));
  assert.ok(cap.hours.every(h=>h.wind<=10&&h.solar<=15));assert.ok(cap.unit.wind<=10*744/10000);
  assert.throws(()=>run(scenario(item('coal',50000)),id),/超过基准装机/);
  assert.throws(()=>run(scenario(item('nuclear',1,{id:'yn'})),'yn'),/超过基准装机/);
});

test('有来源的机组逐月进入投产清单，推迟期间只在按期方案增加。项目去重且不改写原清单',()=>{
  const t=scenario(plant),a=run(t,'gx'),base=area(report,'gx');
  for(const [i,z] of area(a,'gx').rows.entries()){
    const month=z.ym;
    close(z.planned.balance-base.rows[i].planned.balance,month<'2027-03'?0:59.4);
    close(z.after.balance-base.rows[i].after.balance,month<'2027-06'?0:59.4);
    close(z.lostPower,month>='2027-03'&&month<'2027-06'?59.4:0);
  }
  assert.equal(t.projects.length,0);
  assert.throws(()=>K.validate({...t,projects:[{id:'gx',name:plant.name,type:'coal',cap:66,start:plant.ym,delay:1}]}),/同名/);
  assert.equal(C.replace(t,[{...plant,delay:2}]).calibration.length,1);
  assert.equal(t.calibration[0].delay,3);
});

test('批量模板能回读。错误日期、非法来源、错单位、重复及冲突整批阻断',()=>{
  const rows=[july,plant,...water,item('netP',-15,{source:'试算, “峰值” "非实绩"'})];
  const t=scenario(...rows);
  assert.deepEqual(C.decode(C.encode(rows),r,report),rows);
  assert.throws(()=>C.decode(C.template(report),r,report),/至少/);
  const template=R.parseCSV(R.encode([R.columns])+C.template(report).slice(1));
  const dataRow=template.find(z=>z[0]==='广东'&&z[1]===ym&&z[2]==='净受入电量');
  dataRow[3]='0';dataRow[5]='2026-12-01';dataRow[6]='条件假设';
  assert.deepEqual(C.decode(R.encode(template),r,report),[item('netE',0,{source:'条件假设'})]);
  assert.throws(()=>C.decode(C.encode(rows).replace('万千瓦','千瓦'),r,report),/单位/);
  assert.throws(()=>C.replace(t,[july,july]),/重复/);
  assert.throws(()=>C.replace(t,[{...july,date:'2026-01-01'}]),/较早/);
  for(const patch of [{date:'2026-02-29'},{date:'2025-07-01'},{source:'=1+2'},{name:'未列项目'},{value:NaN},{key:'constructor'}]){
    assert.throws(()=>C.replace(t,[item('netE',50),{...july,...patch}]));
    assert.deepEqual(t.calibration,rows);
  }
  const csv=K.csv(run(t),t,o,'校准试算','最新',[],'gd');
  for(const title of ['校准资料原表','历史系统峰值参照','百色超元1号机组','同月系数','水电量对来水的弹性'])assert.ok(csv.includes(title));
});

test('研究包锁定校准程序、数值与资料来源，回读后逐项复算，资料改名也会发现差异',async()=>{
  const t=scenario(july,plant,...water,item('netE',0));
  const body=await P.read(await P.save(session(t),env));
  assert.ok((await P.verify(body,env)).ok);
  assert.equal(body.snapshot.results[1]['广东 2027-07 压力测试 校准 净受入电量'],0);
  const clone=structuredClone(t);
  clone.calibration[0].source='另一来源';
  const changed=await P.verify(body,env,session(clone));
  assert.equal(changed.ok,false);assert.ok(changed.failed.some(x=>x.label==='方案参数摘要'));
  const mismatch=await P.verify(body,{...env,manifest:{'peak-calibration.js':'changed.js'}});
  assert.ok(!mismatch.ok&&!mismatch.migration);
});

test('仅上轮已知程序且全部输入和复算数值一致时允许迁移。未知摘要与资料变化不得迁移',async()=>{
  const filename='./peak-risk.'+crypto.createHash('sha256').update(raw('peak-risk.js')).digest('hex').slice(0,12)+'.js';
  const current={...env,manifest:{'peak-risk.js':filename}};
  const previous={...env,manifest:{'peak-risk.js':'./peak-risk.d0b9a2aab48f.js'}};
  const body=await P.read(await P.save(session(s),previous));
  const check=await P.verify(body,current);
  assert.ok(!check.ok&&check.migration);assert.equal(check.failed.length,1);
  const other=structuredClone(body);other.snapshot.fingerprints.riskData='unknown';
  assert.ok(!(await P.verify(other,current)).migration);
  const changed=structuredClone(data);changed.generation.frequencies.monthly.metrics.hydro['44'][53]+=1;
  assert.ok(!(await P.verify(body,{...current,peakData:changed})).migration);
  const result=body.snapshot.results[1];result[Object.keys(result)[0]]+=.1;
  assert.ok(!(await P.verify(body,current)).migration);
});
