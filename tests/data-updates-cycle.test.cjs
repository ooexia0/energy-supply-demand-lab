// 第71—74轮使用当前仓库内归档、合成补录及可控时钟。没有外部文件句柄或真实网络访问。
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const R=require('../monthly-register'),Q=require('../data-quality'),A=require('../stage-quality');
const read=name=>fs.readFileSync(path.join(__dirname,'..','data','forecast',name),'utf8').replace(/^\uFEFF/,'');
const source=Object.fromEntries(['monthly','national','industry','sector','project','climate','cities'].map(k=>[k,JSON.parse(read(k+'-study.json'))]));
const env={source,r:R.load(source,[])},day='2026-12-15';
const row=(n,y,date,src='合成补录')=>['用电','广东','2026-11',String(n),String(y),'','','','','','',date,src];
const first=row(810,9490,'2026-12-02'),second=row(815,9491,'2026-12-05'),third=row(825,9494,'2026-12-13');
const csv=(...rows)=>R.encode([R.columns,...rows]);
const empty={source,publicRows:[],local:[]};

test('缺项模板使用原列序，空白不认作零值，填一项可直接导入',()=>{
  const a=A.accounts(env,{},day),b=A.monitor(a,[]),lines=A.missingTemplate(b,R.columns);
  assert.deepEqual(lines[0],R.columns);assert.equal(lines.length,15);
  assert.deepEqual(R.decode(R.encode(lines),source),[]);
  const k=lines.findIndex(x=>x[0]==='用电'&&x[1]==='广东');
  lines[k]=first;
  const decoded=R.decode(R.encode(lines),source);
  assert.equal(decoded.length,1);
  assert.equal(R.load(source,decoded).areas.gd.asOf,'2026-11');
  assert.equal(A.gaps({r:R.load(source,decoded),source},day).list.length,13);
});

test('原始月表按地区、月份、单位、累计差分依据、资料日期和链接核对',()=>{
  const south=read('south-five-monthly.csv'),national=read('national-electricity.csv');
  const tables={south:A.sourceIndex(south),national:A.sourceIndex(national)};
  const a=A.attachSources(A.accounts(env,{},day),tables);
  assert.deepEqual(a.checked,{matched:208,issues:0,missing:0,total:208});
  const gd=a.rows.find(x=>x.id==='gd'&&x.period==='2026-10');
  assert.equal(gd.compare.raw,'9287206');assert.equal(gd.compare.monthly,928.7206);
  assert.equal(gd.compare.day,'');
  const y=a.rows.find(x=>x.id==='cn'&&x.period==='2025-12');
  assert.equal(y.compare.prior,94602);assert.equal(y.compare.monthly,null);
  assert.equal(y.compare.ytd-y.compare.prior,9080);
  assert.equal(A.sourceCompare({...gd,ytd:1},tables).state,'待复核');
  assert.equal(A.sourceCompare({...y,ref:'其他来源'},tables).state,'待复核');
  assert.equal(A.sourceCompare({...y,previous:{ytd:1}},tables).state,'待复核');
  assert.equal(A.sourceCompare(y,{}).state,'未读取');
  assert.equal(A.sourceCompare({...y,source:'补录'},tables).state,'补录另核');
  assert.throws(()=>A.sourceIndex(south.trimEnd()+'\n'+south.split('\n')[1]),/重复/);
  const table=A.matchTable(a);assert.ok(table.every(x=>x.length===table[0].length));
});

test('月表预检分开识别已应用记录、文件内重复、新增和修订，按日期提交',()=>{
  const d=Q.monthlyBatch(csv(second,first,first,row('810.00',9490,'2026-12-02')),empty,day);
  assert.deepEqual(d.counts,{added:1,revised:1,repeat:2,conflict:0});
  const applied=R.decode(d.csvText,source);
  assert.deepEqual(applied.map(x=>x.actual),[810,815]);
  assert.equal(R.load(source,applied).areas.gd.map.get('2026-11').actual,815);
  const ctx={...empty,publicRows:applied.slice(0,1),local:applied.slice(1)};
  const again=Q.monthlyBatch(csv(first,second),ctx,day);
  assert.equal(again.counts.repeat,2);assert.equal(again.csvText,'');
  const part=Q.monthlyBatch(csv(first,second,third),ctx,day);
  assert.equal(R.decode(part.csvText,source).length,1);assert.equal(part.counts.revised,1);
  assert.equal(Q.monthlyReport(part).length,4);
  assert.throws(()=>Q.monthlyBatch(csv(first),{...ctx,pending:true},day),/待核对|完成当前/);
});

test('同日不同值、同日不同来源、早于已有资料日期、未来资料日期整批拦下',()=>{
  const ctx={...empty,local:R.decode(csv(second),source)};
  for(const bad of [first,row(850,9491,'2026-12-05'),row(815,9491,'2026-12-05','来源修改'),row(825,9494,'2026-12-16')]){
    const plan=Q.monthlyBatch(csv(third,bad),ctx,day);
    assert.equal(plan.blocked,true);assert.equal(plan.csvText,'');assert.equal(plan.counts.conflict,1);
  }
  const clash=Q.monthlyBatch(csv(first,row(811,9490,'2026-12-02')),empty,day);
  assert.ok(clash.blocked);assert.equal(ctx.local.length,1);
  assert.throws(()=>Q.monthlyBatch(csv(row(830,9520,'2026-12-01','=1+1')),empty,day),/来源/);
});

test('调整11月累计后可找到12月差分推算的联动影响',()=>{
  const cn=(p,m,y,d)=>['用电','全国',p,m,y,'','','','','','',d,'合成记录'];
  const raw=R.decode(csv(cn('2026-11','8600','98000','2026-12-01'),cn('2026-12','','107000','2027-01-10')),source);
  const delta=R.decode(csv(cn('2026-11','8600','98100','2027-01-15')),source);
  const before=R.load(source,raw),after=R.load(source,[...raw,...delta]);
  const rows=Q.monthlyEffects(before,after,delta);assert.equal(rows.length,2);
  assert.deepEqual(rows[1].slice(0,6),['受上期累计影响','全国','2026-12','累计差分',9000,8900]);
  assert.equal(rows[1][7],null);assert.equal(before.areas.cn.map.get('2026-12').actual,9000);
});

function watchFixture(){
  const clock=new Map(),seen=[],log=[];
  let state={active:true,blocked:false,file:csv(first),count:0};
  const io={pick:async()=>({getFile:async()=>{state.count++;return {name:'月表.csv',size:state.file.length,text:async()=>state.file}}}),
    active:()=>state.active,blocked:()=>state.blocked,
    stage:text=>{seen.push(text);return {message:'预览'}},notify:(...x)=>log.push(x),
    schedule:(fn,delay)=>{assert.equal(delay,60000);const id=Symbol();clock.set(id,fn);return id},
    clear:key=>clock.delete(key)};
  const tick=async()=>{assert.equal(clock.size,1);const [id,fn]=[...clock][0];clock.delete(id);await fn()};
  return {watch:Q.monthlyWatch(io),io,state,clock,tick,seen,log};
}
test('明确选择后才启动，内容相同不重复预览，待核对时暂停，离开页面自动停止',async()=>{
  const {watch,state,clock,tick,seen}=watchFixture();
  assert.equal(state.count,0);await watch.start();assert.deepEqual(seen,[csv(first)]);
  await tick();assert.equal(seen.length,1);
  state.blocked=true;state.file=csv(second);await tick();assert.equal(state.count,2);
  state.blocked=false;await tick();assert.equal(seen[1],csv(second));
  await watch.read();assert.equal(seen.length,3);assert.equal(clock.size,1);
  state.active=false;await tick();assert.equal(watch.active(),false);assert.equal(clock.size,0);
});
test('停止期间返回的旧读取不得提交，权限失效清除定时器',async()=>{
  const {watch,io,clock,seen}=watchFixture();let release;
  io.pick=async()=>({getFile:async()=>({name:'月表.csv',size:10,text:()=>new Promise(resolve=>{release=resolve})})});
  const running=watch.start();await Promise.resolve();await Promise.resolve();
  watch.stop();release(csv(first));await running;assert.equal(seen.length,0);assert.equal(clock.size,0);
  io.pick=async()=>({getFile:async()=>{throw Object.assign(Error('已移除'),{name:'NotFoundError'})}});
  await watch.start();assert.equal(clock.size,0);assert.equal(watch.active(),false);
});
