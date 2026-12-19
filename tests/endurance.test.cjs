/* 连续保供回归。只用本地资料与合成条件，不启动站点或访问外部资源。 */
const test=require('node:test'),assert=require('node:assert/strict');
const {assertArchive,assertReexport}=require('./legacy-study-check.cjs');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const R=require('../monthly-register'),S=require('../research-scenarios'),K=require('../peak-risk'),C=require('../peak-calibration');
const F=require('../rolling-forecast'),I=require('../indicator-register'),X=require('../interchange'),P=require('../study-package');
const V=require('../relief'),U=require('../endurance');
const raw=f=>fs.readFileSync(path.join(__dirname,'..',f));
const read=f=>raw(f).toString('utf8').replace(/^\uFEFF/,''),json=f=>JSON.parse(read(f));
const source=Object.fromEntries(['monthly','national','cities','industry','climate','sector','project'].map(k=>[k,json('data/forecast/'+k+'-study.json')]));
const bench=json('data/forecast/dual-scale-forecast-benchmarks.json'),data={hourly:json('data/forecast/source-hourly.json'),generation:json('assets/public-data/generation.json')};
const win={window:{}};vm.runInNewContext(read('batch6-forecast.js'),win);
const api=win.window.LabBatch6Forecast,r=R.load(source,[]),o=S.initial(),s=K.settings(),ym='2027-07';
const env={r,o,s,api,bench,data},p=U.defaults(ym),v=V.demo(env,ym,V.defaults()),joint=V.pick(v,'joint').plan;
const run=(plan,opt=v.opt)=>K.run(r,opt,bench,api,data,plan,'','region');
const report=run(joint),t=U.run(report,joint,p,r),plain=run(s,o);
const compare=U.reference(t,run(v.base),v.base,r);
const close=(a,b,tol=1e-6)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<tol,String(a)+' vs '+b);
const sum=(xs,f)=>xs.reduce((n,x)=>n+f(x),0);
const sample=(load=100,fixed=0)=>({load:Array(24).fill(load),fixed:Array(24).fill(fixed),hydro:0});
const zone=(n,options={})=>({id:'gd',coalP:0,gasP:0,coalE:0,gasE:0,stock:0,arrival:0,gas:0,flow:0,power:0,batteryE:0,
  prior:0,reserve:0,dr:null,days:Array.from({length:n},()=>sample()),...options});
const manifest=Object.fromEntries(['monthly-register','rolling-forecast','adaptive-forecast','project-core','research-scenarios','batch6-forecast',
  'peak-risk','peak-calibration','interchange','endurance'].map(f=>[f+'.js','./'+f+'.'+crypto.createHash('sha256').update(raw(f+'.js')).digest('hex').slice(0,12)+'.js']));
const archive={source,api,bench,peakData:data,publicRows:[],manifest};

test('自动选择完整连续窗口，五地同一时标的不足与已发生缺口、首次新增和恢复日分别核算',()=>{
  assert.equal(t.start,24);assert.equal(t.results.sum.days.length,7);
  const a=t.results.sum,b=t.results.gd;
  assert.equal(a.continuous,0);assert.deepEqual(a.firstAdded,{day:2,hour:0});
  assert.deepEqual(b.firstAdded,{day:2,hour:7});assert.equal(b.firstFlags.coal,4);assert.equal(b.firstFlags.gas,2);
  assert.equal(a.recovered,6);assert.equal(t.results.gx.continuous,168);assert.equal(t.results.gx.first,null);
  assert.equal(t.results.gz.firstAdded,null);
  close(a.total,50.7474,.001);close(a.normalTotal,28.508,.001);close(a.relief,.1008);
  close(a.total,sum(R.provinces,id=>t.results[id].total));
  for(const d of a.days)for(const x of d.hourly){
    close(x.missing,sum(R.provinces,id=>t.results[id].days[d.day-1].hourly[x.hour].missing));
    close(x.short,sum(R.provinces,id=>t.results[id].days[d.day-1].hourly[x.hour].short));
  }
  assert.equal(compare.start,t.start);
  for(const id of R.provinces)for(const k of ['arrival','stock','gas','flow'])close(t.zones[id][k],compare.zones[id][k]);
  close(compare.results.sum.total,55.79068,.00001);
});
test('库存和可放电量不逐日重置，小时电力、燃料和移峰回补均可配平',()=>{
  for(const id of R.provinces){
    const z=t.zones[id];
    let stock=z.stock,soc=z.batteryE*p.soc/100;
    const q=report.areas.find(a=>a.id===id).rows.find(x=>x.ym===ym);
    close(sum(z.net,x=>x)*31/1e4,q.netE);
    for(const d of t.results[id].days){
      close(d.initial,soc);close(d.stock,stock);
      close(d.end,stock+d.arrival-d.used);close(d.used,d.coal*p.coalUse/1e6);
      close(d.gasUsed,d.gas*p.gasUse);assert.ok(d.gasUsed<=d.gasIn+1e-6);
      close(d.soc,soc+d.charge-d.loss-d.discharge);assert.ok(d.hydro<=z.water+1e-6);
      close(sum(d.hourly,x=>x.load-x.adjusted),d.dr.removed-d.dr.returned);
      for(const x of d.hourly){
        close(x.fixed+x.coal+x.gas+x.release+x.missing,x.adjusted+x.charge+x.spill);
        assert.ok(x.short+1e-6>=x.missing&&x.gas*p.gasUse<=d.flow+1e-6&&x.coal<=z.coalP+1e-6);
        assert.ok(x.soc>=0&&x.soc<=z.batteryE+1e-6&&!(x.charge&&x.release));
      }
      stock=d.end;soc=d.soc;
    }
  }
  assert.deepEqual(t.results.gd.days.map(x=>x.dr.amount),[240,216,0,240,216,0,240]);
  close(t.results.gd.moreCoal,43.94026875);close(t.results.gd.moreGas,12632.670968);
});
test('两天煤量第三天才受限，日初到煤可恢复；保持常态发电所需的追加煤量不重复计算',()=>{
  const m={...p,days:6,stressFrom:1,stressDays:4,coalPct:0};
  const z=zone(6,{stock:1.44,arrival:.72,coalE:2400,coalP:100});
  const stress=U.sequence(z,m),normal=U.sequence(z,m,false),a=U.assess(stress,normal,stress,m);
  U.replenishment(a,normal,z,m);
  assert.equal(a.continuous,48);assert.equal(a.firstFlags.coal,3);assert.equal(a.recovered,5);close(a.days[1].end,0);
  close(a.total,.48);close(a.moreCoal,1.44);close(a.requiredStock,2.88);
  close(a.days[2].moreCoal,.72);close(a.days[3].moreCoal,.72);close(a.days[4].moreCoal,0);
  const longer=U.sequence(z,{...m,stressDays:6});
  assert.equal(U.assess(longer,normal,longer,{...m,stressDays:6}).recovered,null);
});
test('日气量不跨日，小时流量单独限发，不能把两项缺额相加',()=>{
  const config={...p,days:2,stressFrom:2,stressDays:1,gasPct:50,flowPct:100};
  const z=zone(2,{gasE:2400,gasP:100,gas:456,flow:19,days:[sample(0),sample()]});
  const a=U.sequence(z,config);
  close(a.days[0].gasUsed,0);close(a.days[1].gasUsed,228);close(a.peak,50);assert.equal(a.firstFlags.gas,2);assert.equal(a.firstFlags.flow,null);
  const b=U.sequence(z,{...config,gasPct:100,flowPct:25});
  assert.equal(b.firstFlags.flow,2);assert.equal(b.firstFlags.gas,null);close(b.peak,75);close(b.days[1].gasUsed,114);
  U.replenishment(b,U.sequence(z,config,false),z,config);close(b.moreGas,0);close(b.moreFlow,14.25);
});
test('储能可跨日接续，充电用煤另扣，停用时不计初始储能',()=>{
  const params={...p,soc:0,stressDays:0};
  const days=[sample(0),sample(0),sample(0)];days[1].load[19]=20;days[2].load[20]=20;
  const z=zone(3,{power:10,batteryE:20,coalP:10,coalE:100,stock:100,days});
  const a=U.sequence(z,params);
  close(a.days[0].charge,20/.9);close(a.days[0].used,20/.9*300/1e6);close(a.days[0].soc,20);
  close(a.days[1].initial,20);close(a.days[1].discharge,10);close(a.days[1].soc,10);close(a.days[2].initial,10);close(a.peak,0);
  const off=U.sequence(z,{...params,soc:100},true,false);close(off.days[0].initial,0);close(off.peak,10);
});
test('响应按连续天数衰减，恢复后再启，达到月度次数即停，移峰电量严格回补',()=>{
  const dr={start:18,duration:2,power:100,rate:80,days:4,mode:'cut',back:10,hours:4};
  const z=zone(6,{dr,prior:1}),cfg={...p,rest:2};
  const a=U.sequence(z,cfg);assert.deepEqual(a.days.map(x=>x.dr.amount),[80,72,0,0,80,0]);
  assert.equal(a.firstFlags.rest,3);assert.equal(a.firstFlags.quota,6);close(a.days[1].dr.removed,144);
  const b=U.sequence({...z,dr:{...dr,mode:'shift'}},cfg);
  close(b.days[0].dr.returned,160);close(b.days[0].hourly[10].adjusted,140);
  close(b.total,6*24*100/10000);
});
test('同刻核对备用与实际不足，不把备用不达标算作缺口电量',()=>{
  const z=zone(2,{reserve:.05,days:[sample(100,103),sample(100,106)]});
  const a=U.sequence(z,p);close(a.total,0);close(a.peak,0);close(a.short,2);assert.equal(a.tight,24);assert.equal(a.first,null);
  assert.deepEqual(a.firstReserve,{day:1,hour:0});
});
test('所有预测月份可逐日计算，手选窗口不跨月、不重复缺失日，零值与缺填分别处理',()=>{
  for(const m of plain.areas[0].rows){
    const x=U.run(plain,s,{...U.defaults(m.ym),stressDays:0},r);
    close(x.results.sum.delta,0);assert.equal(x.results.sum.firstAdded,null);assert.ok(x.warnings.length);
    assert.ok(x.start+6<=x.count);if(m.ym==='2027-02')assert.equal(x.count,28);if(m.ym==='2027-12')assert.equal(x.count,30);
  }
  const input=U.defaults(ym);input.areas.gd={stock:0,arrival:0,gas:0,flow:0,prior:0};
  const x=U.run(report,joint,{...input,start:2,days:1,stressFrom:1,stressDays:0},r);
  assert.equal(x.start,2);close(x.results.gd.days[0].coal,0);close(x.results.gd.days[0].gas,0);
  assert.ok(x.zones.gz.stock>0);
  for(const v of [{start:26},{days:0},{days:3},{ym:'2027-12',start:25},{stressFrom:0},{stressDays:7},{gasUse:0},{soc:101},
    {consecutive:.5},{rest:-1},{efficiency:0},{coalPct:-1},{source:'=0'},{areas:{}},{extra:0}])assert.throws(()=>U.validate({...p,...v}));
  assert.throws(()=>U.run(report,joint,{...p,ym:'2025-08'},r),/预测期/);
  assert.throws(()=>U.validateBook([{id:2,params:p}],[{id:1,plan:s}]),/缺失/);
  assert.throws(()=>U.validateBook([{id:1,params:p},{id:1,params:p}],[{id:1},{id:2}]),/重复/);
});
test('各项资源均可独立关闭，重复运行不改变上一轮月度结果',()=>{
  const before=K.results(report);
  const x=U.run(report,joint,{...p,storage:'off'},r);
  close(x.results.gd.days[0].initial,0);assert.equal(x.results.gd.firstFlags.battery,null);
  const y=U.run(report,joint,{...p,storage:'on',soc:0},r);
  for(const id of R.provinces)assert.ok(y.zones[id].power>0);
  assert.deepEqual(K.results(report),before);assert.deepEqual(U.values(U.run(report,joint,p,r)),U.values(t));
  const csv=U.csv(t,'=标题',{label:'原措施',t:compare});assert.match(csv,/'=标题/);
  assert.match(csv,/本日需补煤/);assert.match(csv,/逐日耗用/);assert.match(csv,/同窗口方案比较/);
});
test('固定样本、期初煤量和实物供气后，累计电量和最大不足两种排序分开',()=>{
  const all=U.plans(t,{...env,o:v.opt},v.list);
  assert.equal(all.length,13);close(all[0].total,compare.results.sum.total);
  close(all.at(-1).total,t.results.sum.total);close(all.at(-1).peak,t.results.sum.peak);
  assert.ok(all[2].peak<all.at(-1).peak&&all[2].total>all.at(-1).total);
  assert.equal(all[0].coal,5);assert.equal(all.at(-1).coal,4);
  assert.ok(all[0].gdPeak<all.at(-1).gdPeak);
  assert.match(U.csv(t,'教学',null,all),/同窗口多方案复算/);
});
test('旧版研究包可复核迁移。新包检查条件、版本、输出数值及越过预测期后的留存',async()=>{
  const old=await P.read(read('docs/branch1-relief-study.json'));
  assertArchive(await P.verify(old,archive));await assertReexport(P,old,archive);
  const session={study:old.session.study,local:[],edition:'latest',book:{active:13,items:old.session.book.items.slice(-1)},reference:0,
    risks:old.session.risks.slice(-1),endurance:[{id:13,params:p}]};
  const body=await P.read(await P.save(session,archive));assert.ok((await P.verify(body,archive)).ok);
  close(body.snapshot.results[13]['连续保供 广东 补充标煤'],t.results.gd.moreCoal);
  const tamper=structuredClone(session);tamper.endurance[0].params.coalDays=0;
  const result=await P.verify(body,archive,tamper);assert.ok(!result.ok&&result.failed.some(x=>x.group==='连续保供'));
  const drift=await P.verify(body,{...archive,manifest:{...manifest,'endurance.js':'changed.js'}});
  assert.ok(!drift.ok&&!drift.migration);
  tamper.endurance[0].params.ym='2025-07';
  const held=await P.read(await P.save(tamper,archive));assert.equal(held.snapshot.results[13]['连续保供 月份在预测期内'],0);
  tamper.endurance[0].params.coalDays=-1;
  await assert.rejects(P.save(tamper,archive),/存煤/);
});
test('首页入口、教学隔离、参数调整、从上轮组合接续、切换日序、方案保存与恢复',async()=>{
  for(const file of ['dashboard.js','scenario-workbench.js','page-directory.js','docs/branch1-pages.csv'])assert.match(read(file),/load\/risk\/endurance/);
  assert.match(read('app.js'),/if\(study\)needed.push\('endurance.js'\)/);
  assert.doesNotMatch(read('endurance.js')+read('peak-risk-ui.js'),/localStorage|sessionStorage|indexedDB|sendBeacon/);
  const wrap={isConnected:true},msg={classList:{toggle(){}}};
  const host={isConnected:true,querySelector:k=>k==='.pr'?wrap:null,querySelectorAll:()=>[msg]};
  const ctx={MonthlyRegister:R,ResearchScenarios:S,RollingForecast:F,IndicatorRegister:I,PeakCalibration:C,PeakRisk:{...K,load:async()=>data},Interchange:X,
    LabBatch6Forecast:{...api,loadBenchmarks:async()=>bench},location:{hash:'#load/risk/endurance'},confirm:()=>true,
    HydroForecast:{loadWeather:async()=>null},fetch:async f=>({ok:!f.includes('evidence'),json:async()=>json(f),text:async()=>read(f)})};
  vm.createContext(ctx);
  for(const name of ['rolling-study.js','scenario-workbench.js','endurance.js','relief.js','peak-risk-ui.js'])vm.runInContext(read(name),ctx);
  const L=ctx.LabRolling,ui=ctx.LabScenarioUI;
  ui.bar=()=>'';ui.bind=()=>{};
  await L.initialise();
  const action=(key,attr='prAct')=>wrap.onclick({target:{closest:()=>({dataset:{[attr]:key}})}});
  const change=(pr,value)=>wrap.onchange({target:{dataset:{pr},value,matches:()=>false}});
  const shows=w=>assert.ok(host.innerHTML.includes(w),w+' 未显示 '+(msg.textContent||host.innerHTML.slice(0,250)));
  await ctx.PeakRiskUI.mount(host);shows('连续多日保供能力评估');shows('调整窗口');
  const stamp=ui.workspace.stamp();action('enDemo');shows('试算补给');shows('50.75');shows('同天气原措施');shows('独立预览');
  assert.doesNotMatch(host.innerHTML,/data-pr-act="enSave"/);
  action('enAll');shows('同一窗口下各方案表现');shows('55.79');shows('9,243.51');
  action('enGo/gd/4');shows('广东 · 第 4 天');shows('逐日煤气收支');
  assert.equal(ui.workspace.stamp(),stamp);
  action('enDemo');shows('纳入当前方案');
  const {areas,...params}=U.defaults(ym);params.days=8;params.start=3;
  for(const [id,obj] of Object.entries(areas))for(const [k,val] of Object.entries(obj))params[id+'_'+k]=val;
  wrap.onsubmit({preventDefault(){},target:{dataset:{prForm:'endurance'},elements:Object.entries(params).map(([name,v])=>
    ({name,type:typeof v==='string'?'text':'number',value:String(v??''),valueAsNumber:v}))}});
  shows('样本第 3 至 10 天');action('enSave');assert.equal(ui.risk.conditions().days,8);
  assert.ok(ui.dirty());const saved=ui.workspace.capture();assert.equal(saved.endurance.length,1);
  action('enClear');assert.equal(ui.risk.conditions(),null);ui.workspace.restore(saved,[]);
  assert.equal(ui.risk.conditions().start,3);
  action('relief','prTab');action('rvDemo');action('enFrom');shows('连续多日保供能力评估');shows('50.75');
  await change('enArea','yn');shows('云南 · 第');action('enReturn');shows('跨省保供方案比较');
  assert.equal(ui.risk.conditions().start,3);
});
test('随附教学包与核对表逐项回读，13 组共用同一窗口，补给与逐时明细一致',async()=>{
  const doc=await P.read(read('docs/branch1-endurance-study.json')),verified=await P.verify(doc,archive);
  assertArchive(verified);await assertReexport(P,doc,archive);assert.equal(doc.session.endurance.length,13);assert.equal(doc.session.book.active,13);
  const plans=doc.session.book.items.map(x=>({label:x.title,plan:doc.session.risks.find(y=>y.id===x.id).plan}));
  const params=doc.session.endurance.find(x=>x.id===13).params;
  for(const item of doc.session.endurance)assert.deepEqual(item.params,params);
  const eval13=U.run(report,joint,params,r),all=U.plans(eval13,{...env,o:v.opt},plans);
  for(const [i,m] of all.entries())close(m.total,doc.snapshot.results[i+1]['连续保供 五省区 缺口电量']);
  const active=plans[12].label+' · '+S.water[v.opt.hydroPreset]+' · 制冷 45、采暖 0 ℃·日';
  const result=U.csv(eval13,active,{label:'对照方案“'+plans[0].label+'”',t:compare},all);
  const clean=data=>data.replace(/\r/g,'');
  assert.ok(clean(result)===clean(raw('docs/branch1-endurance-example.csv').toString('utf8')));
});
