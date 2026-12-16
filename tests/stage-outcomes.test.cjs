/* 仅对本地目录和合成结果做回归。人工核查仍需真实页面与日志。 */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const O=require('../stage-outcomes'),G=require('../stage-governance'),R=require('../lab-records');
const pages=fs.readFileSync(path.join(__dirname,'../docs/branch1-pages.csv'),'utf8').trim().split(/\r?\n/).slice(1,51).map(l=>{
  const [,,title,page,href,description]=l.slice(1,-1).split('","');return {title,page,href,description};
});
const manifest=Object.fromEntries(O.scripts.map(x=>[x,'./'+x.slice(0,-3)+'.12345678abcd.js']));
const row=(n,other={})=>({
  title:'研究'+n,summary:'第'+n+'项的分析结果。',source:'本地归档',limits:'仅供核查',savedAt:'2026-12-15T10:30:00Z',
  metrics:[{name:'用电增量',value:0,unit:'亿千瓦时'}],...other
});
function fixture(results={}){
  const state={},exports=[],editing=[],nodes=new Map(),ctx={
    pages,rounds:R.rounds,results:()=>results,get:n=>state[n],set:(n,data)=>{state[n]=JSON.parse(JSON.stringify(data))},
    csv:(name,data)=>exports.push({name,data}),editing:v=>editing.push(v),
    link:(n,label)=>'<a href="#load/lab/'+n+'">'+label+'</a>'
  };
  const host={innerHTML:'',isConnected:true,querySelector(k){
    if(!nodes.has(k))nodes.set(k,{innerHTML:'',textContent:''});return nodes.get(k);
  }};
  const page=async round=>{nodes.clear();await O.mount(host,{...ctx,round});assert.doesNotMatch(host.innerHTML,/无法读取研究记录|undefined|NaN/)};
  const field=(outField,value)=>host.oninput({target:{dataset:{outField},value,checked:value}});
  const entry=(outLog,value)=>host.oninput({target:{dataset:{outLog},value}});
  const click=(outAction,params={})=>host.onclick({target:{closest:()=>({dataset:{outAction,...params}})}});
  return {ctx,state,host,page,exports,editing,field,entry,click,message:()=>host.querySelector('[data-out-msg]').textContent};
}
test('7 条路径恰好覆盖 35 个业务专题，待复核与未生成分开统计',()=>{
  const ids=O.flows.flatMap(x=>x[2]);
  assert.equal(ids.length,35);assert.equal(new Set(ids).size,35);
  assert.deepEqual(ids.slice().sort((a,b)=>a-b),R.rounds.map(x=>x.round).filter(k=>k<=47||k>=51&&k<=67));
  const {ctx}=fixture({57:row(57),58:row(58,{stale:true}),59:row(59,{source:''}),69:row(69)});
  const progress=O.progress(O.records(ctx));
  assert.equal(progress.fresh.length,1);assert.equal(progress.expired.length,2);
  assert.equal(progress.active.next,58);assert.equal(progress.active.count,1);
  assert.equal(O.progress(O.records(fixture(Object.fromEntries(ids.map(k=>[k,row(k)]))).ctx)).active.next,69);
});
test('8 个专题均有记录时仍分别核对同月承接、独立温升及基准模式',async()=>{
  const results=Object.fromEntries(O.flows[0][2].map(n=>[n,row(n)]));
  results[58].source='教学包 · 2027-07 · 样本第 24 至 30 天';
  const f=fixture(results),state=f.state;
  state[57]={demand:{period:'2027-07'}};state[58]={mode:'heat'};
  const info=O.inspect(f.ctx,manifest);
  assert.equal(info.joined.length,8);assert.equal(info.demand.linked,false);
  await f.page(68);assert.match(f.host.innerHTML,/独立按温升试算/);
  state[58].mode='base';await f.page(70);assert.match(f.host.innerHTML,/不追加负荷变化/);
  state[58].mode='demand';assert.equal(O.handoff(f.ctx).linked,true);
  assert.ok(O.checklist(O.inspect(f.ctx,manifest),{}).some(r=>r.includes('已承接')));
  state[57].demand.period='2027-08';assert.equal(O.handoff(f.ctx).linked,false);
  state[57].demand.period='2027-07';results[58].stale=true;
  assert.equal(O.handoff(f.ctx).linked,false);
});
test('自动提要只摘录有效结果，区分教学和回测，指标为零时保留原数及单位',()=>{
  const {ctx}=fixture({57:row(57),61:row(61,{source:'教学包'}),54:row(54),66:row(66,{stale:true}),67:row(67,{limits:''})});
  const rows=O.records(ctx),draft=O.draftFor(null,rows);
  assert.deepEqual(Object.keys(draft.sections),['54','57','61']);
  draft.sections[57].body='<script>文本</script> | 样本';
  const report=O.report(draft,rows);
  assert.match(report.intro,/教学试算/);assert.match(report.intro,/历史回测/);
  assert.doesNotMatch(report.intro,/第66项|第67项/);
  assert.ok(!G.reportHTML(report).includes('<script>'));assert.ok(G.reportMD(report).includes('\\|'));
  assert.equal(G.briefTable(report)[1][3],0);assert.equal(G.briefTable(report)[1][4],'亿千瓦时');
  draft.highlights=false;assert.doesNotMatch(O.report(draft,rows).intro,/第57项/);
});
test('已选素材更新、删除或过期会拦截导出，后来新增的结果不会擅自加入旧稿',()=>{
  const results={57:row(57),61:row(61)};
  const {ctx}=fixture(results),draft=O.draftFor(null,O.records(ctx));
  results[66]=row(66);
  assert.equal(O.draftFor(draft,O.records(ctx)).sections[66].selected,false);
  results[61]=row(61,{summary:'调整后的互济条件。'});
  assert.throws(()=>O.report(draft,O.records(ctx)),/重新取数/);
  results[61]=row(61,{stale:true});assert.throws(()=>O.report(draft,O.records(ctx)),/过期/);
  delete results[61];assert.throws(()=>O.report(draft,O.records(ctx)),/过期/);
  draft.sections[61].selected=false;
  assert.equal(O.report(draft,O.records(ctx)).sections.length,1);
  draft.sections[57].selected=false;assert.throws(()=>O.report(draft,O.records(ctx)),/至少选择/);
});
test('切换任务、即时暂存、离页恢复、重新取数、取消选用和数值导出',async()=>{
  const results={57:row(57),61:row(61)};
  const f=fixture(results);
  await f.page(68);f.click('flow',{flow:'1'});assert.ok(f.host.innerHTML.includes('#load/lab/54'));
  f.click('export');assert.equal(f.exports[0].data.length,36);
  await f.page(69);f.field('title','供需联动试算');f.field('body-57','已修改的分析');f.field('selected-61',false);
  assert.equal(f.state[69].sections[57].body,'已修改的分析');assert.equal(f.state[69].sections[61].selected,false);
  assert.deepEqual(f.editing,[true,false,true,false,true,false]);
  await f.page(68);await f.page(69);assert.ok(f.host.innerHTML.includes('供需联动试算'));
  f.click('preview');assert.ok(f.host.querySelector('[data-out-preview]').innerHTML.includes('已修改的分析'));
  results[57]=row(57,{summary:'已调整。'});f.click('metrics');assert.match(f.message(),/重新取数/);assert.equal(f.exports.length,1);
  f.click('refresh',{id:'57'});f.click('metrics');assert.equal(f.exports[1].data.length,2);
  assert.equal(f.state[69].sections[57].body,'已调整。');
  f.click('none');f.click('metrics');assert.match(f.message(),/至少选择/);
});
test('91 项地址、8 个栏目及脚本标识逐项核对，缺地址、重复登记和异常版本不得误判',()=>{
  const {ctx}=fixture(),ok=O.inspect(ctx,manifest);
  assert.equal(ok.catalog.length,91);assert.equal(ok.groups.length,8);assert.equal(ok.files.length,20);
  assert.ok(ok.auto.every(x=>x[1]==='登记相符'));
  const broken={...ctx,pages:ctx.pages.map((p,i)=>i===3?ctx.pages[0]:p)};
  assert.equal(O.inspect(broken,{}).invalid.length,1);
  const bad=O.inspect({...ctx,rounds:ctx.rounds.filter(x=>x.round!==67)},{"app.js":"./app.CCCC.js"});
  assert.deepEqual(bad.missing,[67]);assert.equal(bad.files.filter(x=>x.valid).length,0);
  assert.ok(bad.auto.some(x=>x[1]==='待复核'));
  assert.ok(O.manualRows(ok,{}).every(a=>a[1]==='未登记'));
  assert.equal(O.checklist(ok,{}).filter(a=>String(a[2]).startsWith('#')).length,91);
});
test('人工登记需要证据，检查范围随目录版本和成果变化区分，草稿不算实测',()=>{
  const results={61:row(61)}, {ctx}=fixture(results),info=O.inspect(ctx,manifest);
  const state={work:{build:{version:info.code,status:'pass',by:'试验员',date:'2020-01-01',proof:''}}};
  assert.throws(()=>O.register(info,state,'build'),/证据/);
  state.work.build.proof='构建记录';state.work.build.date='2999-01-01';
  assert.throws(()=>O.register(info,state,'build'),/日期/);
  state.work.build.date='2020-01-01';
  const next=O.register(info,state,'build');
  next.work.energy={...state.work.build,status:'issue',proof:'待核示例',version:info.version};
  const saved=O.register(info,next,'energy');
  assert.ok(O.manualRows(info,saved)[0][1].includes('待核证据'));
  results[61].summary='互济方案变化';
  const moved=O.manualRows(O.inspect(ctx,manifest),saved);
  assert.ok(moved[0][1].includes('待核证据'));assert.ok(moved.some(x=>x[1].includes('版本变化')));
  assert.ok(O.manualRows(O.inspect(ctx,{}),saved)[0][1].includes('版本变化'));
});
test('验收登记暂存与明确登记分离，导出含证据的核查清单',async()=>{
  const f=fixture();await f.page(70);
  f.entry('status','issue');f.entry('by','研究员');f.entry('proof','示例待核事项');f.entry('date','2020-02-01');
  assert.equal(f.state[70].log.build,undefined);
  f.click('register');assert.equal(f.state[70].log.build.status,'issue');
  assert.equal(f.state[70].work.build,undefined);
  f.click('checklist');assert.ok(f.exports[0].data.some(x=>x.includes('示例待核事项')));
});

const metric=(name,value,unit='亿千瓦时')=>({name,value,unit});
const impactNames=['原窗口未满足电量','需求变化导致缺额增量','水情变化导致缺额增量','电源延期导致缺额增量','另备电源减少缺额','新增互济减少缺额','措施前未满足电量','减少未满足电量','未满足电量','措施联动增益','逐步归因闭合差'];
const impact=(values=[10,5,-2,1,3,2,14,5,9,9.81,0])=>impactNames.map((name,i)=>metric(name,values[i]));
function diagnosis(n,metrics){
  const f=fixture({[n]:row(n,{metrics})});
  return O.diagnose(O.records(f.ctx).find(x=>x.round===n));
}
test('第85轮按同一时窗逐步拆分缺额，增益单列，正负和零值均可复核',()=>{
  const r=diagnosis(61,impact());
  assert.equal(r[0].kind,'parts');assert.deepEqual(r[0].effects.map(x=>x[1]),[5,-2,1,-3,-2]);
  assert.match(r[0].detail,/联动增益为 9\.81/);assert.match(r[0].detail,/减少 1 亿千瓦时/);
  assert.equal(r[1].kind,'watch');
  const flat=diagnosis(61,impact(Array(11).fill(0)));
  assert.equal(flat.length,1);assert.equal(flat[0].kind,'parts');
  assert.equal(diagnosis(61,impact().slice(1))[0].kind,'missing');
  const mixed=impact();mixed[0].unit='万千瓦';assert.equal(diagnosis(61,mixed)[0].kind,'invalid');
  assert.equal(diagnosis(61,[...impact(),impact()[1]])[0].kind,'invalid');
});
test('缺额合计或闭合值不符时停止归因并拦截选中的专报，允许导出核查底稿',async()=>{
  const values=impact();values[8].value=20;
  const f=fixture({61:row(61,{metrics:values})});await f.page(69);
  f.click('preview');assert.match(f.message(),/口径冲突/);
  f.click('metrics');assert.equal(f.exports.length,0);
  f.click('trace');assert.ok(f.exports[0].data.some(line=>line.includes('口径冲突')));
  const residual=impact();residual[10].value=.00001;
  assert.equal(diagnosis(61,residual)[0].kind,'invalid');
});
test('经济、气象与电碳均独立核对，不将未分配差额和两端电量重复计入',()=>{
  const effect=diagnosis(56,[metric('气象单独影响',6),metric('工业单独影响',-4),metric('交互项',3),metric('净变化',5)]);
  assert.deepEqual(effect[0].effects.map(x=>x[1]),[6,-4,3]);
  const pp=(k,x)=>metric(k,x,'个百分点');
  const economy=diagnosis(63,[pp('经济增速影响',1),pp('单位 GDP 用电影响',-3),pp('用电增速差',-2),pp('分项未分配差额',.4)]);
  assert.equal(economy[0].effects.length,2);assert.equal(economy[1].kind,'watch');
  const sent=diagnosis(65,[metric('互济送出',10),metric('受端到达',9),metric('线损',2)]);
  assert.equal(sent[0].kind,'invalid');
  const change=diagnosis(66,[metric('新增到达',10),metric('用于补缺',8),metric('实际替代煤电',2),metric('两端合计净减排',-30,'万吨二氧化碳')]);
  assert.match(change[0].detail,/增加 30/);assert.equal(change[0].kind,'watch');
});
test('第86轮只在同一回测区域、提前期及窗口做比较，留出期不全不判断校正效果',()=>{
  const input=[metric('当前可比样本',12,'期'),metric('加冷暖度日 WAPE',1.7,'%'),metric('分步滚动组合 WAPE',1.71,'%')];
  const extra=(values=[10,10,1.9,2.2,-.3,70,3])=>['留出样本','可校正样本','基准 WAPE','偏差校正 WAPE','WAPE 改善','80%区间覆盖率','区间外目标'].map((v,i)=>metric('全国提前 1 期'+v,values[i],['期','期','%','%','个百分点','%','期'][i]));
  const all=diagnosis(54,[...input,...extra()]);
  assert.deepEqual(all.map(x=>x.kind),['watch','watch','watch']);assert.match(all[1].detail,/增加 0\.3/);
  const partial=diagnosis(54,[...input,...extra([10,5,1.9,2.2,-.3,80,1])]);
  assert.equal(partial[1].kind,'missing');
  const other=extra();other[3].name='广东提前 1 期偏差校正 WAPE';
  assert.equal(diagnosis(54,[...input,...other])[1].kind,'missing');
  const mismatch=extra();mismatch[6].value=9;
  assert.equal(diagnosis(54,[...input,...mismatch])[2].kind,'invalid');
  input[0].value=5;assert.equal(diagnosis(54,input)[0].kind,'missing');
});
test('第87轮保留已有编辑，自动文字显式采用，过期材料不可导出或用于异常判断',async()=>{
  const results={61:row(61,{metrics:impact()})},f=fixture(results);
  await f.page(68);assert.match(f.host.innerHTML,/因素分解与异常核对/);
  f.click('filter',{mode:'attention'});
  assert.match(f.host.querySelector('[data-out-findings]').innerHTML,/建议复核/);
  f.click('audit');assert.ok(f.exports[0].data.some(line=>line.includes('措施联动增益')));
  await f.page(69);f.field('body-61','请保留的旧稿');await f.page(69);
  assert.match(f.host.innerHTML,/请保留的旧稿/);
  f.click('adopt',{id:'61'});assert.match(f.state[69].sections[61].body,/联动增益/);
  f.click('trace');assert.equal(f.exports.length,2);
  results[61].stale=true;f.click('trace');assert.equal(f.exports.length,2);
  assert.equal(O.findings(O.records(f.ctx)).length,0);
});
test('第70轮的附加站点核查独立挂载，人工登记不会覆盖它，失败时原页面仍可用',async()=>{
  const prior=globalThis.LabSiteCheck,loader=globalThis.LabEnsureScripts;
  let mounted=0;
  try{
    delete globalThis.LabSiteCheck;
    globalThis.LabEnsureScripts=async names=>{
      assert.deepEqual(names,['site-check.js']);
      globalThis.LabSiteCheck={mount:(area,ctx)=>{assert.equal(ctx.round,70);mounted++;area.innerHTML='站点附加检查'}};
    };
    const f=fixture();await f.page(70);assert.equal(mounted,1);
    f.entry('status','issue');f.entry('by','复核员');f.entry('proof','合成说明');f.click('register');
    assert.equal(f.host.querySelector('[data-site-check]').innerHTML,'站点附加检查');
    delete globalThis.LabSiteCheck;
    globalThis.LabEnsureScripts=async()=>{throw Error('未安装')};
    await f.page(70);assert.match(f.host.querySelector('[data-site-check]').innerHTML,/附加核查暂不可用/);
    assert.match(f.host.innerHTML,/人工复核登记/);
  }finally{
    if(prior===undefined)delete globalThis.LabSiteCheck;else globalThis.LabSiteCheck=prior;
    if(loader===undefined)delete globalThis.LabEnsureScripts;else globalThis.LabEnsureScripts=loader;
  }
});

test('第70轮的资料组件缺失时仍可打开独立站点核查，第69轮不加载附加容器',async()=>{
  const calls=[],f=fixture(),box={};
  box.LabEnsureScripts=async names=>{
    calls.push(names[0]);
    if(names[0]==='stage-governance.js')throw Error('模拟资料组件缺失');
    if(names[0]==='site-check.js')box.LabSiteCheck={mount(area){area.innerHTML='独立核查'}};
  };
  require('node:vm').runInNewContext(fs.readFileSync(path.join(__dirname,'../stage-outcomes.js'),'utf8'),box);
  await box.LabStageOutcomes.mount(f.host,{...f.ctx,round:70});
  assert.deepEqual(calls,['stage-governance.js','site-check.js']);
  assert.match(f.host.innerHTML,/模拟资料组件缺失/);
  assert.equal(f.host.querySelector('[data-site-check]').innerHTML,'独立核查');
  await box.LabStageOutcomes.mount(f.host,{...f.ctx,round:69});
  assert.doesNotMatch(f.host.innerHTML,/data-site-check/);
});

// 第97轮。月度台账用本地归档，逐时核对只用自构的两天样本。
const A=require('../stage-adequacy'),T=require('../stage-transition');
const MR=require('../monthly-register'),S=require('../research-scenarios');
function crossArchive(){
  const read=name=>JSON.parse(fs.readFileSync(path.join(__dirname,'../data/forecast/'+name+'-study.json'),'utf8').replace(/^\uFEFF/,''));
  const source=Object.fromEntries(['monthly','national','cities','industry','sector','project','climate'].map(k=>[k,read(k)]));
  return {r:MR.load(source,[],'base'),o:S.initial(),edition:'base'};
}
function crossSample(A,T,joined=false){
 const ids=['gd','gx','yn','gz','hn'],z={period:'2027-07',days:2,start:10,rows:[],source:'合成核对',valid:true,teaching:true};
 for(let i=0;i<48;i++)for(const id of ids){
   const hour=i%24,day=z.start+Math.floor(i/24),baseLoad=100+(hour===ids.indexOf(id)?10:0);
   z.rows.push({id,day,hour,baseLoad,baseSupply:id==='gd'?40:id==='gx'?210:100,
     hydro:20,hydroCap:25,ratio:.1,coal:10,gas:0,included:{coal:10,gas:0,other:10}});
 }
 const frame='sample/11/2027-07/10/2/gd',state=Object.fromEntries([58,59,60,61].map(k=>[k,A.defaults(k)]));
 state[58].mode=joined?'demand':'base';
 let demand;
 if(joined){
   demand={period:z.period,pct:{},base:{},adjusted:{}};
   for(const id of ids){demand.base[id]=100;demand.pct[id]=id==='gd'?2:0;demand.adjusted[id]=100+demand.pct[id]}
   state[57]={demand,period:z.period};
 }
 for(const id of ids){
   state[59].areas[id].water=0;state[60].areas[id].capacity=0;state[61].areas[id].backup=0;
 }
 for(const k of [59,60,61])state[k].frame=frame;
 const stored={};
 const stamp=record=>({...record,savedAt:'2026-12-16T00:30:00Z'});
 if(joined)stored[57]=stamp({title:'合成月表',source:'教学',summary:'按同月分摊',limits:'测试用',metrics:ids.map(id=>({name:id,value:demand.pct[id],unit:'%'}))});
 for(const n of [58,59,60,61]){
   const point=A.calculate(z,state,n,demand);
   stored[n]=stamp(A.output(n,point).record);
 }
 const joint={...A.calculate(z,state,61,demand),key:frame};
 for(const n of [65,66,67]){
   state[n]={...T.defaults(n),frame};
   stored[n]=stamp(T.build(n,joint,state).record);
 }
 return {joint,state,stored};
}

test('第97轮全国与五省区保留不同范围，按自然月还原预测，首两月只计一次',()=>{
  const env=crossArchive(),rows=O.checkMonthly(env,S);
  assert.equal(rows.filter(x=>x.status==='separate').length,1);
  assert.equal(rows.filter(x=>x.status==='match'&&x.limit===1e-7).length,7);
  assert.equal(rows.filter(x=>x.limit===.01).length,12);
  const time=env.r.areas.cn.asOf;
  env.r.areas.cn.data.push(env.r.areas.cn.data.at(-1));
  const bad=O.checkMonthly(env,S);
  assert.equal(bad.find(x=>x.name==='年内累计用电量').status,'absent');
  assert.equal(bad.find(x=>x.name==='全国当年预测').status,'absent');
  env.r.areas.cn.data.pop();
  env.r.areas.gd.asOf=time.slice(0,4)+'-05';
  assert.ok(O.checkMonthly(env,S).some(x=>x.name==='各地最新资料期'&&x.status==='scope'));
  const mock={...S,monthly(fc,o){const d=S.monthly(fc,o);d.at(-1).value+=3;return d}};
  env.r.areas.gd.asOf=time;
  const injected=O.checkMonthly(env,mock);
  assert.ok(injected.some(x=>x.name==='全国次年预测'&&x.status==='diff'&&Math.abs(x.delta+3)<1e-7));
});
test('第97轮累计差分无法验证独立单月，缺期或累计出现首两月重复值不误判相符',()=>{
  const env=crossArchive(),zone=env.r.areas.cn;
  const year=+zone.asOf.slice(0,4)-1,period=year+' 年全年';
  const select=()=>O.checkMonthly(env,S).find(x=>x.scope===period&&x.name==='全国列报与累计');
  const group=zone.data.filter(x=>x.ym.slice(0,4)===String(year));
  group.at(-1).ytd=group[0].ytd+group.slice(1).reduce((s,x)=>s+x.actual,0);
  group.at(-1).residual=true;
  assert.equal(select().status,'absent');assert.match(select().note,/无法独立验证/);
  group[0].actual=group[0].ytd;assert.equal(select().status,'scope');
  group[0].actual=null;group[1].actual=null;assert.equal(select().status,'absent');
});
test('第97轮按小时复算电量与同时峰值，逐项核对需求增幅、互济送受和增送调节净减排',async()=>{
  const {joint,state,stored}=crossSample(A,T,true),f=fixture(stored);
  Object.assign(f.state,state);const env=crossArchive();f.ctx.research=async()=>env;
  const modules={joint:async()=>joint,transition:async()=>T,scenario:S};
  const run=async()=>O.crossCheck(f.ctx,modules);
  const fingerprint=JSON.stringify([state,stored]);
  const one=await run(),checks=one.rows.filter(x=>['电量与负荷','保供与电碳'].includes(x.group));
  assert.equal(checks.length,25);assert.ok(checks.every(x=>x.status==='match'));
  assert.equal(JSON.stringify([state,stored]),fingerprint);
  assert.ok(checks.find(x=>x.name==='区域同时最高负荷').saved<Object.values(joint.areas).reduce((s,k)=>s+k.loadPeak,0));
  assert.ok(checks.some(x=>x.name==='两环节净减排'&&x.saved<0));
  const carbon=stored[67].metrics.find(x=>x.name==='调节环节净减排');
  carbon.value+=.1;
  const conflict=(await run()).rows.filter(x=>x.status==='diff'&&x.group==='保供与电碳');
  assert.deepEqual(conflict.map(x=>x.name),['调节净减排','两环节净减排']);
  carbon.unit='吨';
  assert.equal((await run()).rows.find(x=>x.name==='调节净减排').status,'scope');
  stored[67].stale=true;
  assert.ok(!(await run()).rows.some(x=>x.name==='两环节净减排'));
  stored[67].stale=false;
  f.state[65].frame='不相同';
  assert.ok((await run()).rows.some(x=>x.group==='保供与电碳'&&x.status==='scope'));
  stored[57].stale=true;let invoked=false;
  const stale=await O.crossCheck(f.ctx,{...modules,joint:async()=>{invoked=true;return joint}});
  assert.equal(invoked,false);assert.ok(stale.rows.some(x=>x.links.includes(57)&&x.status==='absent'));
});
test('第97轮独立温升不借用分省情景，单位或时点不明时不按零值复算',async()=>{
  const {joint,state,stored}=crossSample(A,T),f=fixture(stored);
  Object.assign(f.state,state);f.ctx.research=async()=>{throw Error('先处理补录')};
  const modules={joint:async()=>joint,transition:async()=>T,scenario:S};
  const run=async()=>O.crossCheck(f.ctx,modules);
  const independent=await run();
  assert.equal(independent.rows.find(x=>x.name==='月度用电情景与负荷样本').status,'scope');
  assert.equal(independent.rows.find(x=>x.name==='两环节净减排').status,'match');
  stored[58].metrics[0].unit='万千瓦时';
  assert.equal((await run()).rows.find(x=>x.name==='逐时积分与窗口用电量').status,'scope');
  joint.rows.pop();
  const broken=await run();
  assert.ok(!broken.rows.some(x=>x.status==='match'));
});
test('第97轮点击后才计算并导出，过期后拦截旧表，验收版本提示不改变人工登记',async()=>{
  const f=fixture();let reads=0;const env=crossArchive();
  f.ctx.research=async()=>{reads++;return env};
  await f.page(68);assert.equal(reads,0);assert.match(f.host.innerHTML,/跨模型一致性核对/);
  await f.click('cross');assert.equal(reads,1);
  const shown=f.host.querySelector('[data-out-cross]');
  assert.match(shown.innerHTML,/不可加总/);assert.match(shown.innerHTML,/#load\/lab\/51/);
  await f.click('cross-csv');
  assert.equal(f.exports.length,1);assert.ok(f.exports[0].data.every(x=>x.length===13));
  assert.ok(f.exports[0].data.some(x=>x.includes('资料不足')));
  f.state[58]={mode:'heat'};await f.click('cross-csv');
  assert.equal(f.exports.length,1);assert.match(shown.innerHTML,/重新核对/);
  await f.page(70);assert.match(f.host.innerHTML,/V1.0 公开试用版/);
  assert.equal(f.state[70],undefined);
});
