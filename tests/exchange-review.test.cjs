/* 独立的本地假设，复核月度、时点、区域收支和保存恢复。 */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const R=require('../monthly-register'),S=require('../research-scenarios'),F=require('../rolling-forecast'),K=require('../peak-risk');
const I=require('../indicator-register'),D=require('../exchange-review'),X=require('../interchange'),P=require('../study-package');
const T=require('../supply-review'),J=require('../forecast-log');
const read=name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8').replace(/^\uFEFF/,'');
const json=f=>JSON.parse(read(f));
const source=Object.fromEntries(['monthly','national','cities','industry','climate','sector','project'].map(k=>[k,json('data/forecast/'+k+'-study.json')]));
const bench=json('data/forecast/dual-scale-forecast-benchmarks.json'),data={hourly:json('data/forecast/source-hourly.json'),generation:json('assets/public-data/generation.json')};
const win={window:{}};vm.runInNewContext(read('batch6-forecast.js'),win);
const r=R.load(source,[]),api=win.window.LabBatch6Forecast,env={source,bench,api,publicRows:[],peakData:data};
const ym='2026-11',today='2026-12-15',d='2026-12-08',time='2026-11-18 19:00';
const base={ym,from:'yn',to:'gd',energy:100,power:2000,lossE:5,lossP:5,limit:2500,mode:'full',date:'2026-10-29',checkE:null,checkP:null,source:'试算给定'};
const plans=new Map([[ym,[base]]]);
const line=(o={})=>{
  const a={ym,from:'云南',to:'广东',contractE:'98',sentE:'90',receivedE:'84.6',waterE:'-6',limitE:'-3',aidE:'2',
    time,contractP:'1950',sentP:'1800',receivedP:'1692',waterP:'-100',limitP:'-80',aidP:'50',
    published:d,source:'测试 "双端",记录',evidence:'合成样本，非真实实绩',...o};
  return D.codes.map(k=>a[k]??'');
};
const parse=(...rows)=>D.parse(rows,[],today);
const review=(list,p=plans,obs=[])=>D.review(p,list,'latest','latest',obs,today)[0];
const close=(a,b)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<1e-6,a+' 对 '+b);
const region=(x,id)=>x.regional.areas.find(a=>a.id===id);
const noP={time:'',contractP:'',sentP:'',receivedP:'',waterP:'',limitP:'',aidP:''};
const unattributed={waterE:'',limitE:'',aidE:'',contractE:'',...noP,evidence:''};
const revised=line({published:'2026-12-14',sentE:'92',receivedE:'86'});
test('双端导入逐行校验物理关系、资料日期、时点和依据，不放行未结束月份或公式',()=>{
  assert.deepEqual(D.decode(D.encode(parse(line())),[],today)[0].fields,line());
  for(const bad of [{from:'广东'},{to:'南方区域'},{ym:'2026-12'},{ym:'2026-00'},{receivedE:'91'},{receivedE:''},{sentP:'-1'},
    {receivedP:'1801'},{source:'=1'},{source:'教学假设 · 演示'},{evidence:''},{evidence:'<来源>'},{time:''},{time:'2026-11-31 02:00'},
    {time:'2026-11-20 24:00'},{time:'2026-10-28 19:00'},{limitE:'4'},{contractE:''},{published:'2026-11-29'},{published:'2026-12-16'}]){
    assert.throws(()=>parse(line(bad)),/第 2 行/);
  }
  assert.throws(()=>parse(line(),line({from:'广东',to:'云南'})),/重复|同月/);
  assert.throws(()=>parse(line(),line({...noP,published:'2026-12-10'})),/整行/);
  assert.throws(()=>D.decode(D.template(plans,ym),[],today),/填写/);
  assert.throws(()=>D.decode(X.encode([base]),[],today),/实绩模板/);
  assert.throws(()=>D.decode(D.encode(parse(line())).replace('亿千瓦时','万千瓦时'),[],today),/实绩模板/);
});
test('留档、确认协议、实绩三者分开，来水、受限、临时互济、损耗和余项精确还原两端差异',()=>{
  const {E,P}=review(parse(line())),x=E.rows[0];
  close(E.ratio,90/98*100);assert.equal(E.rate,null);close(x.revision,-2);close(x.execution,-8);close(x.other,-1);close(x.loss,-.4);
  close(x.receiveGap,-10.4);close(region(E,'yn').change,10);close(region(E,'gd').change,-10.4);
  close(region(E,'yn').water,6);close(region(E,'gd').limit,-3);close(E.regional.change,-.4);
  close(P.rows[0].other,-20);close(P.regional.change,-8);
  assert.equal(P.time,time);
  for(const m of [E,P])for(const q of m.regional.areas)close(D.factors.reduce((s,k)=>s+(q[k]??0),0),q.change);
});
test('确认执行量与实际送出分开，不能把临时互济或缺少的确认记录当作原协议执行',()=>{
  const one=line({confirmedE:'88',confirmedP:'1750'});
  const extra=line({from:'广西',contractE:'0',sentE:'2',receivedE:'1.94',waterE:'',limitE:'',aidE:'2',...noP});
  const {E}=review(parse(one,extra));
  close(E.confirmed,88);close(E.rate,88/98*100);close(E.ratio,92/98*100);
  close(E.rows[0].rate,88/98*100);assert.equal(E.rows[1].rate,null);
  for(const bad of [{confirmedE:'91'},{confirmedP:'-50'},{confirmedE:'abc'},{confirmedP:'17',...noP},{confirmedE:'1',contractE:'0'}])
    assert.throws(()=>parse(line(bad)),/协议内确认/);
  const two=review(parse(one,line({from:'贵州'}))).E;
  assert.equal(two.rate,null);assert.equal(two.confirmed,null);
});
test('协议缺失、显式零送电、无留档和计划外互济分别核算，不以空值代零',()=>{
  const raw=review(parse(line(unattributed)));
  assert.equal(raw.E.rate,null);assert.equal(raw.E.rows[0].revision,null);close(raw.E.rows[0].other,-10);
  assert.equal(raw.P.regional,null);assert.equal(region(raw.E,'gd').water,null);
  const standalone=review(parse(line()),new Map());
  assert.equal(standalone.E.rows[0].receiveGap,null);close(standalone.E.rows[0].execution,-8);assert.equal(standalone.E.regional,null);
  const extra=line({from:'广西',contractE:'0',sentE:'2',receivedE:'1.94',waterE:'',limitE:'',aidE:'2',...noP});
  const q=review(parse(line(),extra)).E;
  assert.equal(q.rows[1].rate,null);close(q.rows[1].start,0);close(q.rows[1].receiveGap,1.94);close(q.ratio,92/98*100);assert.equal(q.rate,null);
  const zero=review(parse(line({...unattributed,contractE:'100',sentE:'0',receivedE:'0'}))).E;
  close(zero.ratio,0);assert.equal(zero.rate,null);close(zero.rows[0].receiveGap,-95);
});
test('不同北京时间不能合成区域电力，缺一条实绩不汇总区域，电量仍按各自月份独立核对',()=>{
  const p=new Map([[ym,[base,{...base,from:'gz'}]]]);
  const half=review(parse(line()),p);
  assert.equal(half.E.regional,null);assert.equal(half.E.rate,null);assert.equal(half.E.matched,1);
  const mixed=review(parse(line(),line({from:'贵州',time:'2026-11-18 20:00'})),p);
  assert.ok(mixed.E.regional);assert.equal(mixed.P.regional,null);assert.equal(mixed.P.rate,null);assert.match(mixed.P.reason,/时点/);
  close(mixed.P.rows[1].execution,-150);
});
test('反向送电换端取负，区外交换只在区内计量，核对全口径实绩而不改写独立台账',()=>{
  const obs=I.parse([['netE','全口径月净受入电量','广东',ym,'-88','亿千瓦时',d,'试算独立数']]);
  const e=review(parse(line({from:'广东',to:'云南'})),plans,obs).E;
  const x=e.rows[0];assert.equal(x.reverse,true);close(x.start,-95);close(x.finish,-100);close(x.receiveGap,184.6);
  close(region(e,'gd').actual,-90);close(region(e,'gd').unmatched,2);close(obs[0].value,-88);close(e.regional.change,-.4);
  const inbound=review(parse(line({from:'区外'})),new Map([[ym,[{...base,from:'out'}]]])).E;
  close(inbound.regional.external,84.6);close(inbound.regional.loss,0);close(inbound.regional.change,-10.4);
  const outbound=review(parse(line({to:'区外'})),new Map([[ym,[{...base,to:'out'}]]])).E;
  close(outbound.regional.external,-90);close(outbound.regional.change,10);
});
test('同月多版本按首次、最新及资料日期切换，不改写最初记录',()=>{
  const items=parse(line(),revised);
  const check=(edition,basis)=>D.review(plans,items,edition,basis,[],today)[0].E;
  close(check('latest','latest').sent,92);close(check('latest','first').sent,90);close(check(d,'latest').sent,90);
  assert.equal(check('base','latest').matched,0);assert.equal(check('2026-12-07','latest').matched,0);
  assert.throws(()=>D.parse([line()],items,today),/修订/);close(items[0].E.sent,90);
  assert.deepEqual(D.decode(D.encode(items),[],today),items);
});
async function logged(){
  const plan=X.replace(K.settings(),[base]);
  const supply=await T.freeze(r,S.initial(),plan,bench,api,data);
  const meta={supply,study:'双端复盘',version:'V1',scheme:'测试',note:'试算',type:'trial'};
  return J.capture(r,S.initial(),meta,{},()=>new Date(today+'T04:00:00Z'));
}
test('按留档时的版本取计划，排除增量、期外和同月部分停用计划，标注当期和事后版本',async()=>{
  const entry=await logged(),p=D.schedule(entry);
  assert.equal(p.size,1);close(p.get(ym)[0].energy,100);assert.equal(D.status(entry,ym),'研究试算');
  const copy=structuredClone(entry),f=copy.body.supply;
  copy.body.type='formal';
  assert.equal(D.status(copy,ym),'事后留档');assert.equal(D.status(copy,'2026-12'),'当期留档');
  assert.equal(D.status(copy,'2027-01'),'事前留档');
  f.plan.exchange.push({...base,from:'gz',date:'2026-12-14'});
  f.asOf='2026-12-10';assert.equal(D.schedule(copy).size,0);
  f.plan.exchange=[{...base,mode:'add'},{...base,ym:'2025-11'}];assert.equal(D.schedule(copy).size,0);
  close(review(parse(line()),p).E.rows[0].receiveGap,-10.4);
  f.plan.exchange=[{...base,source:'教学假设 · 模拟方向'}];
  assert.equal(D.status(copy,ym),'含教学计划');
});
test('研究包回读、指定版次复算、历史修订及来源核对，双端实绩与留档分开保存',async()=>{
  const entry=await logged();
  const s={study:{name:'双端核对',version:'V1',purpose:'',notes:''},local:[],edition:d,
    book:{active:1,items:S.createBook().list()},reference:0,forecasts:[entry],deliveries:[line(),revised]};
  const body=await P.read(await P.save(s,env));
  assert.ok((await P.verify(body,env)).ok);
  assert.deepEqual(body.session.deliveries,s.deliveries);
  assert.match(body.snapshot.fingerprints.executionResults,/^[a-f0-9]{64}$/);
  const check=structuredClone(body);check.snapshot.fingerprints.executionResults='changed';
  assert.ok((await P.verify(check,env)).failed.some(x=>x.label==='协议执行和分省影响复算'));
  const changed=structuredClone(s);changed.deliveries[1][17]='另一来源';
  const result=await P.verify(body,env,changed);
  assert.ok(!result.ok&&result.failed.some(x=>x.label==='全部实绩批次'));
  assert.ok(!result.failed.some(x=>x.label==='本版采用记录'));
  changed.edition='latest';
  const now=await P.verify(body,env,changed);assert.ok(now.failed.some(x=>x.label==='本版采用记录'));
  assert.equal((await J.read(await J.save([entry])))[0].id,entry.id);
  const invalid=structuredClone(s);invalid.deliveries[0][5]='10000';
  await assert.rejects(P.save(invalid,env),/收到/);
});
test('教学复盘六个方向均配平，可追溯至单条和省级，导出防止方案名称变成公式',()=>{
  const [m]=D.example(),e=m.E;
  close(e.total,157);close(e.sent,156);close(e.ratio,156/157*100);close(e.confirmed,147);close(e.rate,147/157*100);close(e.regional.change,-.66);close(m.P.regional.change,-13.5);
  close(region(e,'gd').change,-3.66);assert.equal(e.matched,6);
  const csv=D.csv([m],'+教学假设','教学算例','latest');
  assert.equal(D.csv([m],'教学假设 · 非实绩','教学算例','latest').slice(1),read('docs/branch1-execution-example.csv'));
  assert.throws(()=>D.decode(read('docs/branch1-execution-template.csv')),/填写/);
  assert.match(csv,/'\+教学/);assert.match(csv,/实际收到减留档/);assert.match(csv,/临时互济/);
  assert.throws(()=>D.decode(csv),/实绩模板/);
});
test('本地入口、空状态、算例隔离、单条和批量预览、修订回读与清除，原计划保持不变',async()=>{
  for(const f of ['dashboard.js','page-directory.js','docs/branch1-pages.csv','peak-risk-ui.js','data-updates.js','scenario-workbench.js'])assert.match(read(f),/load\/tracking\/execution/);
  assert.match(read('app.js'),/supply-review\.js","exchange-review\.js"/);
  assert.doesNotMatch(read('exchange-review.js')+read('forecast-log-ui.js'),/localStorage|sessionStorage|indexedDB|sendBeacon/);
  const form={},message={textContent:'',classList:{toggle(){}}};
  const host={isConnected:true,querySelector:k=>k==='.fl'?wrap:k==='[data-fl-status]'?message:null};
  const wrap={isConnected:true,querySelector:k=>k==='[data-ex-form]'?form:null,querySelectorAll:()=>[],setAttribute(){},removeAttribute(){},addEventListener(){}};
  const ctx={location:{hash:'#load/tracking/execution'},MonthlyRegister:R,ResearchScenarios:S,RollingForecast:F,
    IndicatorRegister:I,PeakRisk:K,Interchange:X,SupplyReview:T,ForecastLog:J,LabBatch6Forecast:api,confirm:()=>true,
    fetch:async p=>({ok:!p.includes('generation.json'),text:async()=>read(p),json:async()=>json(p)})};
  vm.createContext(ctx);
  for(const name of ['rolling-study.js','scenario-workbench.js','exchange-review.js','forecast-log-ui.js'])vm.runInContext(read(name),ctx);
  const L=ctx.LabRolling,ws=ctx.LabScenarioUI.workspace;
  ctx.LabScenarioUI.bar=()=>'';ctx.LabScenarioUI.bind=()=>{};
  const action=key=>wrap.onclick({target:{closest:()=>({dataset:{flAct:key}})}});
  const shows=s=>assert.ok(host.innerHTML.includes(s),s+' 未显示 '+message.textContent+' '+host.innerHTML.slice(0,160));
  const upload=text=>wrap.onchange({target:{dataset:{},matches:k=>k==='[data-ex-file]',files:[{size:999,text:async()=>text}]}});
  await ctx.ForecastLogUI.mount(host);
  shows('试看 11 月教学复盘');shows('还没有可核对的记录');
  await action('ex-demo');shows('99.36%');shows('93.63%');shows('广东净受入较留档减少 3.66');assert.equal(ws.capture().deliveries,undefined);
  await action('ex-live');
  const entry=await logged();L.addForecasts([entry]);
  await ctx.ForecastLogUI.mount(host);shows('下载本月方向模板');shows('待补实绩');
  form.elements=line().map((value,i)=>({name:String(i),value}));
  form.onsubmit({preventDefault(){}});shows('尚未采用');await action('ex-cancel');assert.equal(ws.capture().deliveries,undefined);
  await upload(D.encode(parse(line())));shows('尚未采用');await action('ex-apply');shows('91.84%');shows('-10.40');
  assert.equal(L.packageContext().deliveries.length,1);assert.ok(ctx.LabScenarioUI.dirty());
  await upload(D.encode(parse(revised)));shows('原记录');await action('ex-apply');shows('93.88%');
  await wrap.onchange({target:{matches:()=>false,dataset:{ex:'basis'},value:'first'}});shows('91.84%');
  L.updateLedger('edition',d);assert.ok(L.current().editions.includes(d));
  const saved=ws.capture();assert.equal(saved.deliveries.length,2);assert.equal(saved.edition,d);
  await action('ex-clear');assert.equal(ws.capture().deliveries,undefined);
  ws.restore(saved,[]);assert.equal(ws.capture().deliveries.length,2);assert.equal(ws.capture().forecasts[0].id,entry.id);
});
