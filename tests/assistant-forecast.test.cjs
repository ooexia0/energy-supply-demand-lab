/* 仅用仓库的公开资料。离线复算月表与研究助手的数值，禁止触及私人会话。 */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const A=require('../assistant-forecast.js'),R=require('../monthly-register.js'),F=require('../rolling-forecast.js');
const root=path.join(__dirname,'..');
const source=Object.fromEntries(['monthly','national','climate','cities','industry','sector','project']
  .map(name=>[name,require('../data/forecast/'+name+'-study.json')]));
const header=fs.readFileSync(path.join(root,'data/forecast/monthly-updates.csv'),'utf8').split('\n')[0];
const reg=R.load(source,R.decode(header,source));
const y=Number(reg.common.slice(0,4)),next=y+1;
const pub=async url=>{
  const match=url.match(/^\.\/data\/forecast\/([a-z]+)-study\.json$/);
  if(match&&source[match[1]])return {ok:true,json:async()=>source[match[1]]};
  assert.equal(url,'./data/forecast/monthly-updates.csv');
  return {ok:true,text:async()=>header};
};
const read=(q,opts={})=>A.run(q,{fetch:pub,...opts});
const numeric=s=>Number(s.replace(/[,％%]/g,''));
function near(s,n){assert.ok(Math.abs(numeric(s)-n)<=.005001,s+' vs '+n)}
function shape(out){
  assert.equal(out.asOf,reg.common);
  for(const k of ['title','summary','note'])assert.ok(typeof out[k]==='string'&&out[k]);
  assert.ok(out.columns.length<=6&&out.rows.length<=12);
  for(const row of out.rows){
    assert.equal(row.length,out.columns.length);
    for(const value of row)assert.equal(typeof value,'string');
  }
  assert.ok(out.links.every(x=>x.label&&x.href.startsWith('#load/')));
}
test('五省区预测与滚动页公开参数一致，合计取共同实绩期',async()=>{
  const out=await read(next+'年南方五省区用电量预测及分省同比');
  shape(out);
  assert.equal(out.rows.length,6);
  assert.match(out.note,/未另计西电东送线损/);
  for(const [i,id] of ['sum',...R.provinces].entries()){
    const row=out.rows[i],p=F.totals(reg,id);
    assert.equal(row[0],R.names[id]||'五省区合计');
    assert.equal(row[1],'预测');
    near(row[2],p.future);near(row[3],p.current);near(row[4],F.rate(p.future,p.current));
    near(row[5],p.future-p.current);
  }
});
test('年初累计取发布值，全国和五省区分别计算，年内只补齐未发布月份',async()=>{
  const out=await read(y+'年1—10月全国和南方五省区用电量同比');
  shape(out);
  const s=F.totals(reg,'sum'),n=F.totals(reg,'cn');
  near(out.rows[0][2],s.ytd);near(out.rows[1][2],n.ytd);
  assert.equal(out.rows[1][1],'实绩');
  assert.ok(out.links.some(x=>x.href==='#load/national'));
  const compare=await read(y+'—'+next+'年全国用电量');
  shape(compare);
  near(compare.rows[0][1],n.current);near(compare.rows[0][3],n.future);
  assert.match(compare.summary,/实绩＋预测/);
  const single=await read(y+'年全年广东用电量预测');
  near(single.rows[0][2],F.totals(reg,'gd').current);
});
test('逐月时1—2月合并，季度实绩和跨年区间无重复计算',async()=>{
  const monthly=await read(next+'年广东逐月用电量预测');
  shape(monthly);
  assert.equal(monthly.rows.length,11);assert.match(monthly.rows[0][0],/1—2月/);
  const gd=F.totals(reg,'gd'),forecast=gd.rows.filter(r=>r.ym.startsWith(next+'-'));
  monthly.rows.forEach((row,i)=>near(row[2],forecast[i].value));
  const feb=await read(next+'年二月广东全社会用电量');
  assert.match(feb.note,/只能|只提供/);near(feb.rows[0][2],forecast[0].value);
  const all=await read(next+'年南方五省区分省逐月用电量预测');
  shape(all);assert.equal(all.columns.length,6);near(all.rows[0][1],forecast[0].value);
  const q=await read(y+'年第一季度广东用电量');
  near(q.rows[0][2],reg.areas.gd.map.get(y+'-03').ytd);
  const mix=await read(y+'年11月至'+next+'年3月广东用电预测');
  near(mix.rows[0][2],F.sum(gd.rows.filter(p=>p.ym<=next+'-03'),v=>v.value));
});
test('下调、上调和上下浮动重跑原模型，不以全年电量简单相乘',async()=>{
  for(const [phrase,change] of [['上调1个百分点',1],['下调0.5个百分点',-.5],['增加一个百分点',1]]){
    const out=await read('如果增速'+phrase+'，'+next+'年云南用电量变化多少？');
    shape(out);
    const a=F.totals(reg,'yn'),b=F.totals(reg,'yn',change);
    near(out.rows[0][1],a.future);near(out.rows[0][3],b.future);near(out.rows[0][5],b.future-a.future);
  }
  const highLow=await read(next+'年云南用电量对增速的敏感性');
  near(highLow.rows[0][2],F.totals(reg,'yn',-1).future);
  near(highLow.rows[0][3],F.totals(reg,'yn',1).future);
});
test('追问仅继承显式提供的前一问题，切换省份和月份不串用其他会话',async()=>{
  const previousQuery=next+'年南方五省区用电量预测';
  const gd=await read('广东呢？',{previousQuery});
  assert.equal(gd.rows.length,1);near(gd.rows[0][2],F.totals(reg,'gd').future);
  const march=await read('云南3月呢？',{previousQuery});
  near(march.rows[0][2],F.totals(reg,'yn').rows.find(r=>r.ym===next+'-03').value);
  const adjust=await read('上调1个百分点呢？',{previousQuery:next+'年广东用电预测'});
  near(adjust.rows[0][3],F.totals(reg,'gd',1).future);
  assert.equal(await read('广东呢？'),null);
  assert.equal(await read('政策依据呢？',{previousQuery}),null);
});
test('超界、无单月基数、缺少实绩或不规范情景均不输出虚构值',async()=>{
  for(const q of [next+1+'年广东用电量预测',next+'年2—5月广东用电量',next+'年5月广东用电实绩',
    next+'年海南用电量预测增速上调11个百分点',next+'年广东用电量预测增速上调1%',
    next+'年13月广东用电量','2021年全国全社会用电量','2026年9—8月广东用电量']){
    const out=await read(q);shape(out);assert.deepEqual(out.rows,[],q);
  }
  const first=await read('2024年3月广东用电量');
  assert.equal(first.rows[0][3],'—');assert.equal(first.rows[0][4],'—');
});
test('无关提问、地区和行业超出范围时不读取任何文件',async()=>{
  let requests=0;
  for(const q of ['政策原文','湖南2027年用电量','居民用电量','变电站选址','广东用电量预测方法有哪些','北京和广东用电量比较','深圳用电量','']){
    assert.equal(await read(q,{fetch:()=>{requests++}}),null,q);
  }
  assert.equal(requests,0);
});
test('受限浏览器只读取公开脚本和同源月表，不访问私人台账或持久化接口',async()=>{
  const calls=[],resources=[],unwanted=[];
  const box={LabEnsureScripts:async names=>{
    calls.push(...names);box.MonthlyRegister=R;box.RollingForecast=F;
  },fetch:(url,opts)=>{
    assert.equal(opts.mode,'same-origin');assert.equal(opts.credentials,'omit');assert.equal(opts.redirect,'error');
    resources.push(url);return pub(url);
  }};
  for(const key of ['document','localStorage','sessionStorage','indexedDB','LabRolling','LabMemoryUI','LabScenarioUI']){
    Object.defineProperty(box,key,{get(){unwanted.push(key);throw Error('禁止读取')}});
  }
  vm.runInNewContext(fs.readFileSync(path.join(root,'assistant-forecast.js'),'utf8'),box);
  const question='测试私有文字'+next+'年广东用电量预测';
  const out=await box.LabAssistantForecast.run(question);
  shape(out);assert.deepEqual(unwanted,[]);assert.deepEqual(calls,['monthly-register.js','rolling-forecast.js']);
  await box.LabAssistantForecast.run(question);
  assert.equal(resources.length,8);assert.ok(resources.every(x=>x.startsWith('./data/forecast/')));
  assert.ok(!JSON.stringify(out).includes('测试私有文字'));
});
test('公开资料不可用时停算，重试恢复，取消请求不生成答复',async()=>{
  const q=next+'年广东用电量预测';
  const missing=await read(q,{fetch:async()=>({ok:false})});assert.deepEqual(missing.rows,[]);
  assert.match(missing.summary,/暂不可用/);
  const out=await read(q);near(out.rows[0][2],F.totals(reg,'gd').future);
  const ctrl=new AbortController();ctrl.abort();
  await assert.rejects(()=>read(q,{signal:ctrl.signal}),e=>e.name==='AbortError');
});
