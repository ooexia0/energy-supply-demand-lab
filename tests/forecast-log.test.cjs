/* 固定公开底表，补录、修订和测试时钟全部为内存样例。 */
const test=require('node:test'),assert=require('node:assert/strict');
const {readFileSync}=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const R=require('../monthly-register'),F=require('../rolling-forecast'),S=require('../research-scenarios');
const J=require('../forecast-log'),P=require('../study-package');
const read=file=>readFileSync(path.join(__dirname,'..',file),'utf8').replace(/^\uFEFF/,'');
const json=k=>JSON.parse(read('data/forecast/'+k+'.json'));
const source=Object.fromEntries(['monthly','national','climate','industry','cities','project','sector'].map(k=>[k,json(k+'-study')]));
const r=R.load(source,[]),defaults=S.initial();
const meta={study:'合成核对',version:'V1',scheme:'方案一',note:'用于测试',type:'formal'};
const mixed={...defaults,method:'blend',national:'blend',shift:.5,cnShift:-.2,summer:30,winter:-10,
  includeProjects:true,festival:true,loss0:30,loss1:50,lossYear:2026,
  loads:{gd:{year:2027,ai:2,ev:1,elec:3},cn:{year:2027,ai:6,ev:4,elec:2}}};
const close=(x,y)=>assert.ok(Number.isFinite(x)&&Math.abs(x-y)<1e-6,x+' != '+y);
const freeze=(date='2026-12-15T03:00:00Z',o=defaults,reg=r,m=meta)=>J.capture(reg,o,m,{},()=>new Date(date));
function power(id,t,value,ytd,published){
  return ['用电',R.names[id],t,value??'',ytd,'','','','','','',published,'合成核对数据'].map(String);
}
const parts=(id,t,values,published)=>['分项',R.names[id],t,'','','','','','','',values.join('|'),published,'合成行业数据'];
const decode=rows=>R.decode(R.encode([R.columns,...rows]),source);
function south(i,change=0){
  const id=R.provinces[i],value=[800,221,240,165,52][i]+change;
  return power(id,'2026-11',value,(r.areas[id].map.get(r.base).ytd+value).toFixed(6),change?'2026-12-14':'2026-12-11');
}
const china=[
  power('cn','2026-11',8500,98000,'2026-12-12'),
  power('cn','2026-12',null,107000,'2027-01-15'),
  power('cn','2027-02',null,16000,'2027-03-15'),
  power('cn','2027-03',8800,24800,'2027-04-15'),
  power('cn','2027-04',8600,33400,'2027-05-15')];
test('留档固定七个范围、四种方法、原始参数和春节分月值，不受后续改动影响',async()=>{
  const o=structuredClone(mixed),e=await freeze(undefined,o);
  o.loads.cn.ai=1000;o.shift=9;
  assert.equal(e.body.options.loads.cn.ai,6);assert.equal(e.body.options.shift,.5);
  assert.ok(Object.isFrozen(e.body.regions.sum.rows[0].by));
  for(const id of J.ids){
    const a=e.body.regions[id],live=S.calculate(r,mixed,id);
    close(J.totals(a).next,live.future);close(J.totals(a).current,live.current);
    close(a.rows.find(x=>x.jan).jan,S.monthly(live,mixed)[2].value);
    assert.equal(a.rows.length,13);
    for(const k of ['normal','trend','base','blend']){
      const fc=F.totals(r,id,0,k);
      a.rows.forEach((q,i)=>close(q[k],fc.rows[i].value));
    }
    for(const x of a.rows)close(F.sum(J.explain(x)),x.value);
  }
  assert.equal(e.body.regions.sum.rows[0].by.length,5);
  const changed=await freeze('2026-12-15T03:01:00Z');
  const h=J.assess([e,changed],r,[],'sum');
  const deltas=J.compare(h,changed.id,e.id);
  assert.equal(deltas.length,13);
  for(const q of deltas)close(F.sum(q.impacts),q.x.value-q.previous);
});
test('北京时间跨日、当期估计、事后补算、试算与同起点重复版本分开判断',async()=>{
  const a=await freeze(),b=await freeze('2026-12-15T06:00:00Z',mixed);
  const c=await freeze('2026-12-13T03:00:00Z',mixed,r,{...meta,type:'trial'});
  assert.equal(J.issue(a.body,'2026-11'),'事后补算');
  assert.equal(J.issue(a.body,'2026-12'),'当期估计');
  assert.equal(J.issue(a.body,'2027-02'),'事前预测');
  assert.equal(J.issue({...a.body,created:'2026-12-31T16:00:00.000Z'},'2027-02'),'当期估计');
  assert.equal(J.issue({...a.body,created:'2026-12-31T15:59:59.999Z'},'2027-02'),'事前预测');
  const all=J.assess([b,a,c],r,[],'gd');
  assert.equal(all.filter(q=>q.eligible).length,11);
  assert.equal(all.filter(q=>q.state==='同起点后续版').length,11);
  assert.ok(all.filter(q=>q.eligible).every(q=>q.entry===a.id));
  assert.equal(J.scores(all).stats[0].wape,null);
  await assert.rejects(freeze(undefined,defaults,R.load(source,[],'base')),/历史资料/);
  await assert.rejects(freeze('2026-11-01T00:00:00Z'),/最新资料/);
});
test('五省区依共同期资料留档，单省提前更新时合计不偷用最新实绩，缺一省不核算',async()=>{
  const one=decode([south(0)]),early=R.load(source,one);
  const a=await freeze(undefined,mixed,early),b=await freeze(undefined,mixed);
  assert.equal(a.body.regions.gd.cut,'2026-11');assert.equal(a.body.regions.sum.cut,r.common);
  assert.deepEqual(a.body.regions.sum.rows,b.body.regions.sum.rows);
  const partial=J.assess([a],early,one,'sum')[0];
  assert.equal(partial.actual,null);assert.equal(partial.error,null);
  assert.deepEqual(partial.missing,['广西','云南','贵州','海南']);
  const events=decode([south(4),south(0,20),south(0),south(2),south(3),south(1)]);
  const latest=R.load(source,events),before=R.load(source,events,'2026-12-11');
  const f=J.assess([a],latest,events,'sum','first')[0],l=J.assess([a],latest,events,'sum','latest')[0];
  close(f.actual,1478);close(l.actual,1498);close(l.revision,20);close(l.error,f.error-20);
  close(J.assess([a],before,events,'sum')[0].actual,f.actual);
  assert.equal(J.assess([a],R.load(source,events,'base'),events,'sum')[0].actual,null);
  for(const q of [f,l]){
    close(F.sum(q.causes),q.error);close(F.sum(J.byProvince(q),v=>v.error),q.error);
  }
});
test('全国年末累计差分按首次记录时的基数计算，后续修订不回写旧实绩',async()=>{
  const events=decode([...china.slice(0,2),power('cn','2026-11',8550,98050,'2027-01-21')]);
  const reg=R.load(source,events),e=await freeze();
  const list=J.assess([e],reg,events,'cn','first','2027-02-01');
  const dec=list[1];close(dec.obs.first.value,9000);close(dec.obs.latest.value,8950);
  assert.equal(dec.obs.latest.published,'2027-01-21');
  close(J.annual(e,'cn',list)[0].actual,107000);
  assert.equal(J.annual(e,'cn',list)[1].actual,null);
});
test('方法比较按目标期去重，首次与修订口径分离，按提前期筛选，不将未来资料算作成绩',async()=>{
  const a=await freeze(),trial=await freeze('2026-12-15T08:21:00Z',mixed,r,{...meta,type:'trial'});
  const later=await freeze('2027-01-20T08:00:00Z',mixed,R.load(source,decode(china.slice(0,2))));
  const events=decode(china),reg=R.load(source,events);
  const list=J.assess([a,later,trial],reg,events,'cn','first','2027-06-01');
  const all=J.scores(list);
  assert.deepEqual(all.chosen.map(q=>q.ym),['2027-03','2027-04']);
  assert.ok(all.chosen.every(q=>q.entry===later.id));assert.ok(all.stats.every(x=>x.n===2));
  assert.equal(J.scores(list,'single',4).chosen[0].entry,a.id);
  assert.equal(J.scores(list,'single',0,1).chosen[0].ym,'2027-04');
  assert.equal(J.scores(list,'pair').chosen[0].entry,a.id);
  const early=J.assess([a],reg,events,'cn','latest','2026-12-15');
  assert.equal(J.scores(early).chosen.length,0);
  const v=J.metrics([{actual:100,x:{value:110}},{actual:200,x:{value:180}}]);
  close(v.wape,10);close(v.bias,-100/30);close(v.mae,15);close(v.mape,10);
  const delta=J.compare(list,a.id,later.id);
  assert.equal(delta[0].impacts,null);assert.equal(delta[1].previous,null);
});
test('分项预测随原方案留档，分项实绩缺失、修订和新增负荷单列，偏差与总量闭合',async()=>{
  const e=await freeze(undefined,mixed);
  const data=decode([...china.slice(0,3),parts('cn','2027-02',[200,10000,3200,2599],'2027-03-15'),
    parts('cn','2027-02',[200,10002,3198,2600],'2027-03-26')]);
  const first=J.assess([e],R.load(source,data),data,'cn','first','2027-04-01');
  const current=J.assess([e],R.load(source,data),data,'cn','latest','2027-04-01');
  assert.match(J.sectors(first[0]).reason,/尚缺/);
  assert.equal(J.sectors(first[2]).items.length,4);
  close(J.sectors(first[2]).gap,-1);close(J.sectors(current[2]).gap,0);
  for(const q of [first[2],current[2]]){
    const z=J.sectors(q);assert.ok(z.added>0);
    close(F.sum(z.items,x=>x.error)+z.gap+z.added,q.error);
  }
  assert.equal(J.sectors(J.assess([e],r,[],'gd')[0]),null);
  assert.match(J.sectors(J.assess([e],r,[],'gx')[2]).reason,/缺少/);
});
test('台账往返、合并与核对表导出均可复现，重复导入不增加版本，破损和异常数值拒收',async()=>{
  const a=await freeze(undefined,defaults,r,{...meta,note:' =1+2'}),b=await freeze('2026-12-15T03:50:00Z',mixed);
  const raw=await J.save([a,b]),list=await J.read(raw);
  assert.deepEqual(J.merge([a],list),[a,b]);assert.deepEqual(J.merge(list,list),list);
  const corrupt=JSON.parse(raw);corrupt.entries[0].body.regions.cn.rows[0].value+=12;
  await assert.rejects(J.read(JSON.stringify(corrupt)),/校验失败/);
  const edited=structuredClone(a);
  edited.body.regions.gd.rows[0].value=-7;
  await assert.rejects(J.save([edited]),/预测月份或电量/);
  const changed=structuredClone(a);
  changed.body.note='修改了留档备注';
  await assert.rejects(J.save([changed]),/摘要/);
  await assert.rejects(J.save([a,a]),/重复/);
  const txt=J.csv(list,r,[],{id:'sum',basis:'first',mode:'single',lead:0,periods:0,selected:a.id,against:b.id});
  assert.match(txt,/事后补算/);assert.match(txt,/分配估算/);assert.ok(txt.includes("'=1+2"));
  assert.ok(!txt.includes('undefined')&&!txt.includes('NaN'));
});
test('研究包包含多版预测及原参数，和当前台账有差异时不报一致，旧包可继续核对',async()=>{
  const a=await freeze(),b=await freeze('2026-12-15T10:00:00Z',mixed);
  const bag={window:{}};vm.runInNewContext(read('batch6-forecast.js'),bag);
  const env={api:bag.window.LabBatch6Forecast,bench:json('dual-scale-forecast-benchmarks'),source,publicRows:[]};
  const book=S.createBook(),session={study:{name:'月度核对',version:'V1',purpose:'',notes:''},local:[],edition:'latest',
    book:{active:book.active,items:book.list()},reference:0};
  const old=await P.read(await P.save(session,env));
  assert.ok((await P.verify(old,env)).ok);
  const saved=await P.read(await P.save({...session,forecasts:[a,b]},env));
  assert.ok((await P.verify(saved,env)).ok);
  const delta=await P.verify(saved,env,{...session,forecasts:[a]});
  assert.ok(!delta.ok&&delta.failed.some(row=>row.group==='预测台账'));
  await assert.rejects(J.read(await P.save(session,env)),/研究包/);
  const invalid=structuredClone(saved.session);invalid.forecasts[0].body.note='变更';
  await assert.rejects(P.save(invalid,env),/摘要/);
});
