/* 浏览器资料检索的离线回归。所有样本只读当前仓库，不向公网请求。 */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const script=fs.readFileSync(path.resolve(__dirname,'../assistant-evidence.js'),'utf8');
const safePaths=new Set(['./assets/public-data/rag-corpus.json','./assets/public-data/overview-brief.json',
  './data/chunks/policies.json','./data/policy-text/index.json','./data/tracking/projects.json']);
const raw=file=>JSON.parse(fs.readFileSync(path.resolve(__dirname,'..',file),'utf8'));
function lab(intercept){
  const reads=[];
  const ctx={URL,fetch:async(file,options)=>{
    reads.push(file);
    assert.ok(safePaths.has(file));
    assert.equal(options.mode,'same-origin');
    assert.equal(options.credentials,'omit');
    assert.equal(options.redirect,'error');
    assert.ok(!options.body);
    const data=raw(file);
    if(intercept)await intercept(file,data);
    return {ok:true,json:async()=>data};
  }};
  for(const key of ['document','indexedDB','localStorage','sessionStorage']){
    Object.defineProperty(ctx,key,{get(){throw Error('不得访问个人资料')}});
  }
  vm.runInNewContext(script,ctx);
  const search=async(...args)=>JSON.parse(JSON.stringify(await ctx.LabAssistantEvidence.search(...args)));
  return {reads,search};
}
test('兼容 Node，在用户提问前不读取资料',async()=>{
  const x=require('../assistant-evidence.js');
  assert.equal(typeof x.search,'function');
  const {search,reads}=lab();
  assert.deepEqual((await search('  ')).items,[]);
  assert.deepEqual(reads,[]);
});
test('政策文号严格匹配年份、机关和完整序号，核对官方原文',async()=>{
  const {search,reads}=lab();
  const answer=await search('根据发改价格〔2025〕136号，新能源上网电价如何规定？');
  assert.equal(answer.items.length,1);
  const x=answer.items[0];
  assert.equal(x.id,'renewable-tariff-136');
  assert.equal(x.kind,'政策');
  assert.equal(x.date,'2025-02-09');
  assert.equal(x.href,'#policy/'+x.id);
  assert.equal(x.verified,true);
  assert.match(x.text,/上网电价通过市场交易形成/);
  const original=raw('./data/policy-text/index.json').documents[x.id];
  assert.ok(original.paragraphs.some(p=>p.includes(x.text)));
  assert.equal(x.url,original.url);
  for(const ref of ['发改价格[2025]136号','136号文']){
    assert.deepEqual((await search(ref)).items.map(r=>r.id),[x.id]);
  }
  assert.equal((await search('发改能源〔2025〕136号')).items.length,0);
  assert.equal((await search('发改价格〔2026〕136号')).items.length,0);
  assert.equal((await search('136号文',{asOf:'2025-02-08'})).items.length,0);
  assert.equal(reads.length,2);
});
const gdQuestion='广东如果想要完成明年的碳减排目标，其在核电零碳电力证书方面可以做什么吗？';
test('省级应用问题同时查国家文件、核算附件与本省统计，逐条核对原段和出处',async()=>{
  const {search}=lab();
  const result=await search(gdQuestion),docs=raw('./data/policy-text/index.json').documents;
  const rows=result.items,policies=rows.filter(x=>x.kind==='政策');
  assert.equal(rows.length,6);
  assert.match(rows[0].title,/1770号/);
  assert.match(rows[0].text,/随核电电量划转.*暂不交易/);
  const source=id=>policies.filter(x=>x.title.includes(id)).map(x=>x.text).join('\n');
  assert.match(source('1770号'),/分开统计/);
  assert.match(source('1770号'),/2027年1月1日起施行/);
  assert.match(source('622号'),/核电电力消费量.*电能量交易进行认定/);
  assert.match(source('622号'),/按月取小.*从售电省份相应扣除/);
  assert.equal(new Set(policies.map(x=>x.url+x.text)).size,policies.length);
  for(const p of policies){
    assert.ok(p.verified&&p.text.length<=260);
    assert.match(p.source,/国家政策/);
    const doc=docs[p.id],part=[doc,...(doc.attachments||[])].find(f=>f.url===p.url);
    const index=Number(p.source.match(/第(\d+)段/)[1])-1;
    assert.ok(part.paragraphs[index].includes(p.text));
  }
  assert.match(result.warnings.join(''),/考核口径需另行核实/);
  const history=rows.find(x=>x.kind==='数据');
  assert.equal(history.href,'#demand/cn-44');
  assert.equal(history.verified,false);
  assert.match(history.source,/历史发电量，非消费认定量/);
  assert.match(history.text,/2025.*核电/);
  const subset=await search(gdQuestion,{limit:2});
  assert.deepEqual(subset.items,rows.slice(0,2));
});
test('识别政策主题与发文范围，地方文件清单不混入国家文件或其他省份文件',async()=>{
  const {search}=lab();
  for(const name of ['广东','广西','云南','贵州','海南']){
    const [notice]=(await search(name+'核电零碳电力证书能否交易？')).items;
    assert.match(notice.title,/1770号/);
    assert.match(notice.text,/暂不交易/);
  }
  assert.match((await search('广东核电证书何时生效？')).items[0].text,/2027年1月1日起施行/);
  assert.match((await search('广东核电零碳证书有哪些用途？')).items[0].text,/可用于非化石能源电力消费声明/);
  assert.ok((await search('广东新能源上网电价市场化政策')).items.some(x=>x.id==='renewable-tariff-136'));
  const green=(await search('广东购买省外绿证认定上限')).items;
  assert.match(green[0].text,/认定上限为本省全年受入/);
  assert.ok(!green.some(x=>x.title.includes('核电零碳')));
  for(const q of ['广东省出台的核电零碳电力证书政策','广东能源局发布的核电证书规定','近期广东政策','广东近日发布的核电零碳电力证书规定','只查广东核电证书','广东某不存在领域的政策']){
    assert.deepEqual((await search(q)).items,[],q);
  }
  const fixture=lab((file,data)=>{
    if(!file.includes('chunks/policies'))return;
    const template=data.items.find(x=>x.title.includes('1770号'));
    for(const province of ['广东','广西']){
      data.items.push({...template,id:province==='广东'?'gd-doc':'gx-doc',title:province+'核电证书实施细则',
        issuer:province+'能源局',number:'',url:'https://www.gov.cn/'+(province==='广东'?'gd':'gx')+'/example.html',
        sourceName:province+'能源局',highlights:['核电证书实施细则测试资料。']});
    }
  });
  const local=await fixture.search('广东省发布的核电证书实施细则');
  assert.deepEqual(local.items.map(x=>x.id),['gd-doc']);
  assert.equal(local.items[0].verified,false);
  assert.doesNotMatch(local.items[0].source,/国家政策/);
});
test('政策应用按披露日截断，证书文件缺失、待审或核算附件校验不通过时不作无依据的补充',async()=>{
  const {search}=lab();
  assert.deepEqual((await search(gdQuestion,{asOf:'2026-12-16'})).items,[]);
  const published=await search('截至2026年12月17日，'+gdQuestion);
  assert.ok(published.items.length>0&&published.items.every(x=>x.date<=published.asOf&&x.kind==='政策'));
  assert.ok(published.items.every(x=>!/退役准备/.test(x.title)));
  const pending=lab((file,d)=>{
    if(file.includes('chunks/policies'))d.items.find(x=>x.title.includes('1770号')).reviewStatus='pending';
  });
  assert.deepEqual((await pending.search(gdQuestion)).items,[]);
  const invalid=lab((file,d)=>{
    if(file.includes('policy-text'))d.documents['nonfossil-622'].attachments[0].sha256='';
  });
  const fallback=await invalid.search(gdQuestion);
  assert.ok(fallback.items.some(x=>x.title.includes('1770号')));
  assert.ok(!fallback.items.some(x=>x.id==='nonfossil-622'));
  const missing=lab(file=>{if(file.includes('rag-corpus'))throw Error('无分省资料')});
  const onlyPolicy=await missing.search(gdQuestion);
  assert.ok(onlyPolicy.items.some(x=>x.title.includes('1770号')));
  assert.ok(onlyPolicy.items.every(x=>x.kind==='政策'));
  assert.match(onlyPolicy.warnings.join(''),/分省发电资料暂不可用/);
});
test('附件依据、同号不同年提示及待审排除',async()=>{
  const {search}=lab();
  const x=(await search('发改能源〔2026〕622号省间绿证交易认定上限')).items[0];
  assert.equal(x.id,'nonfossil-622');
  assert.ok(x.verified);
  assert.match(x.source,/附件/);
  assert.match(x.text,/认定上限为本省全年受入/);
  const files=raw('./data/policy-text/index.json').documents[x.id].attachments;
  assert.ok(files.some(f=>f.url===x.url&&f.paragraphs.some(t=>t.includes(x.text))));
  const ambiguous=await search('622号文');
  assert.ok(ambiguous.items.length>=2);
  assert.match(ambiguous.warnings.join(''),/多份文件/);
  const pending=lab((file,v)=>{
    if(file.includes('chunks/policies'))v.items.find(p=>p.id===x.id).reviewStatus='pending';
  });
  assert.equal((await pending.search('发改能源〔2026〕622号')).items.length,0);
});
test('原文校验缺失时仅列已审摘要，不把摘要当作原文',async()=>{
  const {search}=lab((name,v)=>{
    if(name.includes('policy-text'))v.documents['renewable-tariff-136'].pageVerified=false;
  });
  const [x]=(await search('136号文')).items;
  assert.equal(x.verified,false);
  assert.match(x.source,/摘要/);
  const off=lab(file=>{if(file.includes('policy-text'))throw Error('本地异常')});
  const fallback=await off.search('136号文');
  assert.equal(fallback.items[0].verified,false);
  assert.match(fallback.warnings.join(''),/原文暂不可用/);
});
test('项目按当时披露的证据还原。实际停车公告和检修延期同源时合并，未来信息不穿透',async()=>{
  const {search,reads}=lab();
  const earliest=await search('海南凯美特检修',{asOf:'2026-06-26'});
  assert.deepEqual(earliest.items,[]);
  const first=await search('截至2026年9月，海南凯美特检修进度');
  assert.equal(first.asOf,'2026-09-30');
  assert.equal(first.items.length,1);
  assert.match(first.items[0].text,/计划/);
  const progress=await search('截至2026年10月10日，海南凯美特检修进展如何？');
  assert.equal(progress.asOf,'2026-10-10');
  assert.equal(progress.items.length,2);
  assert.ok(progress.items.every(x=>x.date<=progress.asOf&&!x.verified&&x.href==='#hotspot/projects/hn-kaimeite'));
  assert.match(progress.items[0].text,/同步延长/);
  assert.doesNotMatch(JSON.stringify(progress),/已恢复正常生产|2026-11-14/);
  const current=await search('海南凯美特什么时候复产');
  assert.match(current.items[0].text,/已恢复正常生产/);
  assert.deepEqual(reads,['./data/tracking/projects.json']);
  assert.deepEqual((await search('截至2026年02月30日海南凯美特检修')).items,[]);
});
test('区域、行业、同项目去重及无关问题不补位',async()=>{
  const {search}=lab();
  const south=(await search('南方五省区有哪些重大产业项目？',{limit:5})).items;
  assert.equal(south.length,5);
  assert.equal(new Set(south.map(x=>x.source.slice(0,2))).size,5);
  const gd=(await search('广东数据中心项目投产进度')).items;
  assert.ok(gd.some(x=>x.id==='gd-turing-plan'));
  assert.ok(gd.every(x=>x.id.startsWith('gd-')&&x.kind==='项目'&&x.text.length<=260));
  assert.equal(new Set(gd.map(x=>x.href)).size,gd.length);
  for(const q of ['火星量子传送装置','广东不存在的项目什么时候投产？','贵州钢铁关停影响','不相干的随机话题xyz']){
    assert.deepEqual((await search(q)).items,[],q);
  }
});
test('分省和全国区分实绩统计期，保留当月可比范围和方法边界',async()=>{
  const {search}=lab();
  const annual=(await search('广东2025年全社会用电量')).items;
  assert.equal(annual.length,1);
  assert.match(annual[0].text,/9589\.7/);
  assert.equal(annual[0].kind,'数据');
  assert.equal(annual[0].verified,false);
  const monthly=(await search('2026年10月南方五省区全社会用电量')).items;
  assert.deepEqual(monthly.map(x=>x.id),['econ:south5']);
  assert.match(monthly[0].text,/3\/5/);
  const national=(await search('2026年10月全国用电量')).items;
  assert.match(national[0].text,/8709/);
  assert.ok(!national.some(x=>x.text.includes("'current'")));
  const methods=(await search('春节错期用电预测有哪些方法？')).items;
  assert.equal(methods[0].href,'#methods/read/weather-norm');
  assert.equal(methods[0].kind,'方法');
  assert.match(methods[0].text,/事后解释/);
  assert.ok(methods.every(x=>x.text.length<=260));
  assert.equal((await search('广东2025年全社会用电量',{asOf:'2025-01-01'})).items.length,0);
});
test('近期动态保留原链接，排除复核任务和非法地址',async()=>{
  const {search}=lab((file,v)=>{
    if(file.includes('overview-brief'))v.items.unshift({...v.items[1],id:'bad',url:'javascript:alert(1)'});
  });
  const events=(await search('低温雨雪冰冻动态')).items;
  assert.ok(events.length>0);
  assert.ok(events.every(x=>x.id!=='bad'&&x.kind==='动态'&&x.href.startsWith('#')&&/^https:/.test(x.url)));
});
test('近期政策按近30日披露筛选，泛词不引入无关新闻',async()=>{
  const {search}=lab();
  const policy=await search('近期国家政策有哪些重要变化？');
  assert.ok(policy.items.length>0);
  assert.ok(policy.items.every(x=>x.kind==='政策'&&Date.parse(policy.asOf)-Date.parse(x.date)<30*86400000));
  assert.deepEqual(policy.items.map(x=>x.date),policy.items.map(x=>x.date).sort().reverse());
  const mixed=await search('近期政策和动态');
  assert.ok(mixed.items.some(x=>x.kind==='政策'));
  assert.ok(mixed.items.some(x=>x.kind==='动态'));
});
test('取消只作用于当前等待者，同步提问共用请求，取消后不触发后续读取',async()=>{
  let resume;
  const gate=new Promise(resolve=>{resume=resolve});
  const {search,reads}=lab(()=>gate);
  const cancel=new AbortController();
  const cancelled=search('广东数据中心投产进度',{signal:cancel.signal});
  const second=search('海南凯美特检修');
  cancel.abort();
  await assert.rejects(cancelled,{name:'AbortError'});
  await assert.rejects(search('政策原文',{signal:cancel.signal}),{name:'AbortError'});
  resume();
  assert.ok((await second).items.length>0);
  assert.deepEqual(reads,['./data/tracking/projects.json']);
});
