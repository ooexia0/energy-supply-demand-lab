/* 真实资料和模型的只读回归。沿用浏览器的查询与发送路径，不访问公网。 */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const C=require('../assistant-core.js'),F=require('../assistant-forecast.js');
const read=url=>fs.readFileSync(path.join(__dirname,'..',url),'utf8');
const fetch=async(url,init={})=>{
  assert.match(url,/^\.\/(?:data\/(?:chunks\/policies\.json|policy-text\/index\.json|tracking\/projects\.json|forecast\/(?:\w+-study\.json|monthly-updates\.csv))|assets\/public-data\/(?:rag-corpus|overview-brief)\.json)$/);
  assert.equal(init.body,undefined);
  return {ok:true,json:()=>JSON.parse(read(url)),text:()=>read(url)};
};
const context={fetch,URL};
vm.runInNewContext(read('assistant-evidence.js'),context);
const {search}=context.LabAssistantEvidence;
const forecast=(q,opts)=>F.run(q,{...opts,fetch});
const lookup=(q,options={})=>C.lookup(q,{forecast,search,...options});
const aiQuestion='如何对人工智能时代下的电力需求进行预测';
test('研究方法问法匹配实际方法库与站内工具，不触发默认五省区预测',async()=>{
  const corpus=JSON.parse(read('./assets/public-data/rag-corpus.json')).chunks;
  let modelCalls=0;
  for(const query of [aiQuestion,'AI时代下如何预测电力需求？','如何估算智算中心用电量？',
    '广东数据中心用电需求预测要考虑哪些因素？','人工智能发展会怎样影响电力需求？']){
    assert.equal(C.focus(query),'方法');
    assert.equal(C.researchPlan(query).model,'');
    const result=await lookup(query,{forecast(){modelCalls++}});
    assert.equal(result.model,null);
    const data=C.requestFor({query,result},{allowMethod:true});
    assert.equal(data.question,query);
    assert.ok(data.sources.every(x=>/站内研究方法库|站内项目台账说明/.test(x.title)));
    const snippets=data.sources.map(x=>x.text).join(' ');
    for(const topic of ['训练','推理','基期','上游','行业比重','PUE'])assert.ok(snippets.includes(topic),topic);
    assert.doesNotMatch(snippets,/五省区合计|20,044\.86|10,859\.12/);
    const links=C.recommendations(query,result,{findings:[{refs:['S1','S2']}]});
    assert.deepEqual(links.map(x=>x.href),['#tools/aidc-forecast','#tools/midlong-forecast','#hotspot/projects']);
    assert.deepEqual(links.map(x=>x.cited),[true,true,false]);
    assert.ok(links.every(x=>corpus.some(entry=>entry.r===x.href)));
  }
  assert.equal(modelCalls,0);
});
test('方法追问延续研究对象，区分用 AI 预测和预测 AI 用电，数值问题独立测算',async()=>{
  for(const q of ['换成广西呢？','需要哪些数据？','如何避免重复计算？','有哪些工具？']){
    const full=C.queryFor(q,aiQuestion);
    assert.ok(full.includes('人工智能')&&C.focus(full)==='方法');
    assert.match((await lookup(full)).items[0].title,/算力/);
  }
  for(const [q,expected] of [
    ['如何用人工智能预测电力需求？','#load/monthly'],
    ['如何对春节错期下的用电量进行预测？','#tools/weather-norm'],
    ['如何分解用电和GDP增速差？','#tools/pe-gap-elasticity'],
    ['如何估算新增项目投产后的电量？','#hotspot/projects'],
    ['如何分析迎峰度夏的保供风险？','#tools/security']]){
    const res=await lookup(q);
    assert.equal(res.kind,'方法');assert.ok(!res.model&&res.items.length);
    assert.equal(C.recommendations(q,res)[0].href,expected);
    assert.ok(!res.items.some(x=>/暂缓正式引用/.test(x.text)));
  }
  const q='2027年广东全社会用电量预测是多少？';
  assert.equal(C.queryFor(q,aiQuestion),q);
  assert.match((await lookup(q)).model.summary,/10,859\.12/);
  const ctl=new AbortController();ctl.abort();
  await assert.rejects(lookup(aiQuestion,{signal:ctl.signal}),{name:'AbortError'});
});
const failed='2027年广东全社会用电量预测是多少？结合核电零碳电力证书的划转规则，说明为什么不能直接用这一预测值计算广东的减排量。';
const before='2027年广东全社会用电量预测是多少？结合核电零碳电力证书的划转和消费认定，说明这个预测值能否直接用于计算减排量。';
const phrases=[/随核电电量划转.*暂不交易/,/核电电力消费量.*电能量交易进行认定/,/分开统计/,/按月取小/,/2027年1月1日起施行/];

test('拆句、倒装、别称和两份文号均保留模型与证书归属、认定、施行条款',async()=>{
  for(const query of [failed,before,'结合核电零碳证书的归属，广西2027年预计用电量为多少？能否计入减排考核？',
    '核电证书归谁？预测2027年贵州全社会用电量，能用它抵扣碳目标吗？',
    '对照发改能源〔2026〕1770号和发改能源〔2026〕622号，广东2027年全社会用电量是多少？核电电量如何认定？']){
    const result=await lookup(query),data=C.requestFor({query,result});
    assert.equal(data.question,query);
    assert.equal(data.sources.length,6);
    assert.match(data.sources[0].title,new RegExp('2027年.*'+query.match(/广东|广西|贵州/)[0]));
    for(const re of phrases)assert.ok(data.sources.slice(1).some(s=>re.test(s.text)),query+' '+re);
    assert.ok(result.items.every(x=>x.verified&&x.url.startsWith('https://www.ndrc.gov.cn/')));
    assert.deepEqual(data.sources.map(s=>s.id),['S1','S2','S3','S4','S5','S6']);
  }
});
test('保留单一文号和本省发文限制，政策年份不改变测算期',async()=>{
  const one=await lookup('按发改能源〔2026〕1770号核对划转规则，广东2027年全社会用电量预测及核电证书用途。');
  assert.match(one.model.title,/2027年.*广东/);
  assert.ok(one.items.length&&one.items.every(x=>x.title.includes('1770号')));
  const tariff=await lookup('对照发改价格〔2025〕136号预测2027年广东全社会用电量及风电上网电价政策');
  assert.match(tariff.model.title,/2027年.*广东/);
  assert.match(tariff.items[0].text,/通过市场交易形成/);
  const none=await lookup('广东2027年全社会用电量预测，结合广东省出台的核电零碳电力证书规则，分析怎么减排');
  assert.ok(none.model.rows.length);
  assert.equal(none.items.length,0);
  assert.match(none.warnings.join(''),/未匹配到对应的政策/);
});
test('跟进省别、年份、认定口径和增速，切换独立课题时清除上轮语境',async()=>{
  const gx=C.queryFor('那广西呢？',failed);
  assert.doesNotMatch(gx,/广东/);
  const next=C.queryFor('这类证书归谁？',gx);
  assert.match(next,/广西.*核电零碳.*追问 这类证书归谁/);
  const result=await lookup(next);
  assert.equal(result.model.rows[0][0],'广西');
  assert.match(result.items[0].text,/划转至电力用户账户/);
  const third=C.queryFor('按月取小怎么理解？',next);
  assert.doesNotMatch(third,/这类证书归谁/);
  assert.match(third,/划转规则.*追问 按月取小/);
  assert.match(C.queryFor('2028年呢？',gx),/2028年广西.*核电/);
  assert.match(C.queryFor('按月看',gx),/逐月.*划转规则/);
  const scenario=await lookup(C.queryFor('增速上调1个百分点呢？',failed));
  assert.match(JSON.stringify(scenario.model),/10,977\.13/);
  assert.ok(scenario.items.some(x=>x.title.includes('622号')));
  assert.match(C.queryFor('结合核电证书，能把这个预测值直接换算成减排量吗？','2027年广东用电量预测'),/^2027年广东用电量预测，结合/);
  for(const q of ['2027年海南用电量预测','海南凯美特什么时候复产？','发改价格〔2025〕136号的政策原文','广西分时电价怎么执行？']){
    assert.equal(C.queryFor(q,failed),q);
  }
});
test('回看时不带入后续文件或最新模型，单一项目、行业不套用全社会预测',async()=>{
  const noModel=async()=>{throw Error('不应触发')};
  const prior=await lookup('截至2026年12月16日，'+failed,{forecast:noModel});
  assert.equal(prior.model,null);
  assert.ok(prior.items.every(x=>x.date<='2026-12-16'&&!x.title.includes('1770号')));
  assert.doesNotMatch(prior.warnings.join(''),/模型暂时不可用/);
  const atDate=await lookup('截至2026年10月10日，海南凯美特检修进度和节能审查政策。');
  assert.ok(atDate.items.some(x=>/检修延期/.test(x.title)));
  assert.ok(atDate.items.every(x=>x.date<='2026-10-10'&&!x.text.includes('恢复正常生产')));
  for(const q of ['广东数据中心项目用电量预测，结合节能审查政策','2027年广东工业用电量预测，结合新能源上网电价政策']){
    const r=await lookup(q);
    assert.equal(r.model,null);
  }
});
test('模型、项目时间线、政策并查，任一类失败保留其他资料，并可取消',async()=>{
  const q='2027年广东全社会用电量预测，结合数据中心投产进展和节能审查政策核对。';
  const result=await lookup(q);
  assert.ok(result.items.some(x=>x.kind==='政策'&&x.verified&&x.title.includes('节能审查')));
  assert.ok(result.items.some(x=>x.kind==='项目'&&/预计.*不高于/.test(x.text)));
  assert.match(result.model.note,/未叠加项目修正/);
  assert.ok(result.items.some(x=>x.title.includes('图灵新智运')));
  const joint=await lookup('2027年广东全社会用电量预测，考虑数据中心投产、节能审查政策和核电零碳证书划转规则。');
  assert.ok(joint.items.some(x=>x.kind==='项目'));
  for(const key of ['节能审查','1770号','622号'])assert.ok(joint.items.some(x=>x.verified&&x.title.includes(key)),key);
  assert.match(joint.warnings.join(''),/最多选用六段/);
  const maintenance=await lookup('海南凯美特检修进度，2027年海南全社会用电量预测怎么调整？');
  assert.equal(maintenance.model.rows[0][0],'海南');
  assert.match(maintenance.items[0].text,/已恢复正常生产/);
  assert.ok(maintenance.items[0].date>maintenance.items.at(-1).date);
  const partial=await lookup(q,{search:(s,o)=>{if(o.kind==='项目')throw Error('测试断开');return search(s,o)}});
  assert.match(partial.warnings.join(''),/项目资料暂时/);
  assert.ok(partial.items.length&&partial.items.every(x=>x.kind==='政策'));
  assert.ok(partial.model.rows.length);
  const ctl=new AbortController();ctl.abort();
  await assert.rejects(lookup(q,{signal:ctl.signal}),{name:'AbortError'});
});
test('引文统计区分模型表、文号及勾选范围，缺少的证据不计入引用，未勾选的资料不能被引用',async()=>{
  const result=await lookup(failed);
  const sentIds=['S1','S2','S3','S5'];
  const request=C.requestFor({query:failed,result});
  request.sources=request.sources.filter(x=>sentIds.includes(x.id));
  const analysis={summary:'需核对。',findings:[{text:'核对口径。',refs:['S1','S2','S2']}],next:'查合同。'};
  const use=C.sourceUse(result,sentIds,C.validateAnalysis(analysis,request));
  assert.equal(use.count,2);assert.equal(use.total,4);
  assert.deepEqual(use.missing,['政策原文 · 622号']);
  assert.match(C.exportText([{question:failed,query:failed,result,analysis,sentIds}]),/未引用.*622号/);
  analysis.findings[0].refs=['S6'];
  assert.throws(()=>C.validateAnalysis(analysis,request));
});
