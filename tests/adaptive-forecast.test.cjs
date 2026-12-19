/* 只读取冻结的本地底表。补录和情景增量均为内存中的合成样例。 */
const test=require('node:test'),assert=require('node:assert/strict');
const {assertArchive,assertReexport}=require('./legacy-study-check.cjs');
const {readFileSync}=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const R=require('../monthly-register'),F=require('../rolling-forecast'),S=require('../research-scenarios');
const A=require('../adaptive-forecast'),V=require('../forecast-review'),P=require('../study-package');
const read=file=>readFileSync(path.join(__dirname,'..',file),'utf8').replace(/^\uFEFF/,'');
const json=k=>JSON.parse(read('data/forecast/'+k+'.json'));
const source=Object.fromEntries(['monthly','national','climate','industry','cities','project','sector'].map(k=>[k,json(k+'-study')]));
const r=R.load(source,[]),t=r.base;
const close=(a,b)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<1e-6,a+' != '+b);
const mixed=()=>({...S.initial(),method:'blend',national:'blend',festival:true,includeProjects:true,summer:35,winter:-12,
  shift:.5,cnShift:.7,loss0:23,loss1:31,lossYear:2026,anchor:true,
  loads:{gd:{year:2027,ai:2,ev:3,elec:5},gx:{year:2027,ai:0,ev:1,elec:1},cn:{year:2027,ai:8,ev:2,elec:10}}});
const sum=(xs,key)=>F.sum(xs,v=>v[key]);
const win={window:{}};
vm.runInNewContext(read('batch6-forecast.js'),win);
const env={source,publicRows:[],bench:json('dual-scale-forecast-benchmarks'),api:win.window.LabBatch6Forecast};

test('归档交叉期口径一致，拟合截止不晚于起报期，五省区逐期相加',()=>{
  for(const id of R.ids){
    for(const x of source.climate.regions.find(x=>x.id===id).records){
      const y=r.areas[id].map.get(x.ym);
      if(y)close(F.volume(y),x.a);
    }
    const z=A.trace(r,id,t);
    assert.equal(z.filter(x=>x.lead===1&&!R.pair(x.ym)).length,28);
    for(const x of z){
      assert.ok(x.fitEnd<=x.origin&&x.ym>x.origin);
      assert.ok(x.mix.n<=12);
      close(F.sum(Object.values(x.mix.values)),1);
      assert.ok(Object.values(x.mix.values).every(v=>v>0));
    }
  }
  const h=A.trace(r,'sum',t);
  h.forEach((q,i)=>{
    for(const k of ['actual','normal','trend','blend'])close(q[k],F.sum(R.provinces,id=>A.trace(r,id,t)[i][k]));
  });
});
test('改变目标期及以后的电量、气温、经济和行业实绩，不改变此前起报预测与权重',()=>{
  const altered=structuredClone(source),cut='2025-08',id='gx';
  const group=altered.climate.regions.find(q=>q.id===id);
  for(const x of group.records)if(x.ym>cut){x.a*=1.5;x.iva=55}
  for(const x of altered.monthly.regions.find(q=>q.id===id).history)if(x.ym>cut)x.monthly*=1.5;
  for(const x of altered.industry.regions.find(q=>q.id===id).facts)if(x.ym>cut){x.iva=30;x.output*=10}
  for(const x of altered.sector.groups.find(q=>q.id===id).history)if(x.ym>cut)x.values=x.values.map(v=>v*3);
  group.dd.forEach((x,i)=>{if(R.shift(altered.climate.start,i)>cut)x[0]+=500});
  group.fit[0]=8;
  const changed=R.load(altered,[]);
  assert.deepEqual(A.estimate(changed,id,cut).rows,A.estimate(r,id,cut).rows);
  assert.notEqual(A.estimate(changed,id,t).rows[0].blend,A.estimate(r,id,t).rows[0].blend);
});
test('原方法的当前模拟与主预测逐期一致，统计期和自然月分开处理',()=>{
  for(const id of R.ids){
    const rows=A.estimate(r,id,t).rows;
    for(const [method,key] of [['base','baseModel'],['trend','trendModel'],['normal','normal'],['blend','blend']]){
      const fc=F.predict(r,id,t,0,method);
      fc.rows.forEach((q,i)=>close(q.value,rows[i][key]));
    }
    const a=A.diagnostics(r,id,t);
    assert.deepEqual(a.windows.map(q=>q.count),[3,6,12]);
    assert.equal(!!a.mix.values.sector,['cn','gx','hn'].includes(id));
    assert.ok(a.eco.ym<=t);
  }
});
test('经验区间仅使用等步长同口径误差，按时间逐次检验，合并期及样本不足时不报',()=>{
  const h=A.trace(r,'sum',t);
  const b=A.interval(h,'blend',1,false);
  assert.equal(b.n,28);assert.equal(b.checked,18);assert.ok(b.width>0);
  assert.equal(A.interval(h,'blend',3,true).width,null);
  assert.equal(A.interval(h,'blend',99,false).width,null);
  const other=h.map(x=>x.lead===1&&!R.pair(x.ym)?x:{...x,actual:x.actual*9});
  assert.deepEqual(A.interval(other,'blend',1,false),b);
  const o=mixed(),p=S.calculate(r,o,'sum'),d=V.recheck(r,p,o);
  assert.deepEqual(d.leads.map(x=>x[1]),[28,26,23,20,18]);
  for(const [i,m] of d.months.entries()){
    assert.ok(m.low<=m.value&&m.value<=m.high);
    if(!R.pair(m.period))close(m.ref,S.calculate(r,{...S.initial(),method:'blend'},'sum').rows[m.lead-1].value);
    else assert.equal(m.upper,null);
    if(m.lower!==null)assert.ok(m.lower<=m.ref&&m.upper>=m.ref);
    assert.equal(m.ym,R.shift(t,i+1));
  }
});
test('逐月电量、分省加总、按天分摊的线损、项目、行业和次年贡献可逐项复核',()=>{
  const o=mixed(),p=S.calculate(r,o),d=V.recheck(r,p,o),ms=d.months;
  assert.equal(ms.length,14);
  const by=R.provinces.map(k=>S.monthly(S.calculate(r,o,k),o));
  for(const [i,m] of ms.entries()){
    for(const key of ['value','weather','project','added'])close(m[key],F.sum(by,a=>a[i][key]));
    close(m.value,m.trend+m.weather+m.project+m.added);
  }
  close(p.current,p.ytd+sum(ms.slice(0,2),'value'));
  close(p.future,sum(ms.slice(2),'value'));
  close(sum(ms.slice(2),'regional'),p.future+31);
  close(sum(ms.slice(2),'added'),12);
  close(S.calculate(r,o,'cn').added,20);
  close(p.project,S.calculate(r,o,'gd').project);
  for(const row of d.drivers)close(F.sum(row.slice(1,-1)),row.at(-1));
  for(const row of d.revision.rows){
    close(row[1]+row[2]+row[3],row[4]);
    close(row[7]+row[8]+row[9],row[10]);close(row[6]-row[5],row[10]);
  }
  for(const a of [p,S.calculate(r,o,'cn')])for(const g of V.parts(r,a))for(const row of g.rows){
    if(row[1]==null){assert.notEqual(g.name,'全国');assert.match(row[0],/1—2/)}
    else {close(row[3],0);close(F.sum(row.slice(4)),row[2])}
  }
  const plain=S.calculate(r,{...o,loads:{}});
  close(p.future-plain.future,12);
  close(p.project,plain.project);
  assert.deepEqual(V.losses(o,2027),[null,null]);
});
test('春节按地区拆分，合计不变，已知项目按月份计入，迎峰与研究页一致',()=>{
  const o=mixed(),gd=S.calculate(r,o,'gd'),cn=S.calculate(r,o,'cn');
  assert.notEqual(gd.list[0].janShare,cn.list[0].janShare);
  assert.equal(A.spring(r,'gd',2034),null);
  for(const id of R.ids){
    const fc=S.calculate(r,o,id),ms=S.monthly(fc,o);
    const q=fc.rows.find(x=>R.pair(x.ym)),both=ms.filter(m=>R.pair(m.period));
    close(sum(both,'value'),q.value);
    close(sum(both,'project'),q.project);
    close(sum(both,'added'),q.added);
    const power=S.supply(r,o,id);
    power.months.forEach((v,i)=>close(v.forecastYiKwh,ms[i].value));
    close(fc.future,S.calculate(r,{...o,festival:false,janShare:42},id).future);
  }
  const a=S.monthly(gd,o);
  close(a[2].project,0);assert.ok(a[3].project>0);
  close(S.mediumState(r,o,env.bench.regionsMidLong.find(x=>x.id==='GD'),env.api).bridge.future,gd.standard);
});
test('换月、跨年、补录缺失及共同期资料不齐时仅使用截止期以内数据',()=>{
  function event(id,ym,v,ytd){return ['用电',R.names[id],ym,v,ytd,'','','','','','',R.shift(ym,1)+'-10','合成核对'].map(String)}
  const o=mixed(),events=[];
  for(const id of ['gd','gx']){
    let n=r.areas[id].map.get(t).ytd;
    for(const [m,v] of [['2026-11',800],['2026-12',810],['2027-02',1440],['2027-03',805]]){
      const x=id==='gd'?v:v/4;
      n=R.pair(m)?x:n+x;
      events.push(event(id,m,R.pair(m)?'':x,n));
    }
  }
  const after=R.load(source,R.decode(R.encode([R.columns,...events]),source));
  assert.equal(after.common,t);
  close(S.calculate(after,o).future,S.calculate(r,o).future);
  const fc=S.calculate(after,o,'gx'),d=V.recheck(after,fc,o);
  assert.equal(d.months.length,21);assert.equal(d.points[0].eco,null);
  assert.equal(d.points[0].parts,false);
  assert.ok(fc.missing.length>0);close(fc.added,0);
  const dec=S.calculate(after,o,'gd','2026-12');
  assert.equal(V.recheck(after,dec,o).months.length,12);
  const feb=S.calculate(after,o,'gd','2027-02');
  assert.equal(V.recheck(after,feb,o).revision.rows[0][5],null);
});
test('增量仅随指定方案保存，切换、清除与输入校验不会污染其他方案',()=>{
  const book=S.createBook();book.add('试算',mixed());
  assert.equal(book.options.loads.gd.ai,2);
  book.select(1);assert.equal(book.options.loads,undefined);assert.equal(book.options.festival,undefined);
  V.setLoad(book.options,'gd',2027,'ev',5);
  V.setLoad(book.options,'gd',2027,'ev',0);
  assert.equal(book.options.loads,undefined);
  assert.throws(()=>V.setLoad(book.options,'sum',2027,'ev',1));
  for(const loads of [[],{gd:{}},{gd:{ai:-1,ev:0,elec:0,year:2027}},{cn:{year:2027,ev:1,ai:0,elec:0,extra:1}}])
    assert.throws(()=>S.validate({...S.initial(),loads}));
  book.select(2);book.reset();assert.deepEqual(book.options,S.initial());
});
test('两份历史气象资料必须配套，修订仅限已核实版本，重新封装和重算不得污染底表',async()=>{
  const file=read('docs/branch1-study-example.json');
  const old=await P.read(file);
  const stamp=await P.digest(source);
  const fresh=await P.read(await P.save(old.session,env));
  const current=fresh.snapshot.fingerprints.inputs;
  for(const field of ['climate','cities']){
    for(const hash of ['0'.repeat(64),current[field]]){
      const copy=JSON.parse(file);
      copy.body.snapshot.fingerprints.inputs[field]=hash;
      copy.sha256=await P.digest(copy.body);
      const result=await P.verify(await P.read(JSON.stringify(copy)),env);
      assert.ok(!result.ok&&!result.migration,field+' 单表替换必须拒绝');
    }
    const changed=structuredClone(source[field]);
    const row=field==='climate'?changed.regions.find(x=>x.id==='gx').dd[430]:
      changed.regions.flatMap(x=>x.sites).find(x=>x.name==='南宁').dd[214];
    row[0]+=.01;
    const drift=await P.verify(old,{...env,source:{...source,[field]:changed}});
    assert.ok(!drift.ok&&!drift.migration,field+' 新资料有额外修改');
  }
  const extra=structuredClone(old);
  extra.snapshot.fingerprints.unrecognised='0'.repeat(64);
  assert.equal((await P.verify(extra,env)).migration,false);
  assertArchive(await P.verify(old,env),0,true);
  assert.equal(await P.digest(source),stamp);
  assert.deepEqual(old,JSON.parse(file).body);
});

test('研究包完整回算，程序变动可检出，首版包须同时核对版本、程序和两份气象资料',async()=>{
  const old=await P.read(read('docs/branch1-study-example.json'));
  const first=await P.verify(old,env);
  assertArchive(first,0,true);
  await assertReexport(P,old,env);
  const broken=structuredClone(old);
  broken.snapshot.fingerprints.code='unknown';
  assert.equal((await P.verify(broken,env)).migration,false);
  const env2={...env,manifest:{'adaptive-forecast.js':'adaptive-forecast.changed.js'}};
  assert.equal((await P.verify(old,env2)).migration,false);
  const manifest={};
  for(const id of ['monthly-register','rolling-forecast','adaptive-forecast','project-core','research-scenarios','batch6-forecast']){
    const key=id+'.js',hash=require('node:crypto').createHash('sha256').update(readFileSync(path.join(__dirname,'..',key))).digest('hex');
    manifest[key]='./'+id+'.'+hash.slice(0,12)+'.js';
  }
  assertArchive(await P.verify(old,{...env,manifest}),0,true);
  const changed=structuredClone(old);
  const target=changed.snapshot.results['0'];
  target[Object.keys(target)[0]]+=1;
  assert.equal((await P.verify(changed,env)).migration,false);
  const s=structuredClone(old.session);
  Object.assign(s.book.items[0].settings,mixed());
  const body=await P.read(await P.save(s,env));
  assert.ok((await P.verify(body,env)).ok);
  const updated=await P.verify(body,env2);
  assert.ok(!updated.ok&&!updated.migration);
});
