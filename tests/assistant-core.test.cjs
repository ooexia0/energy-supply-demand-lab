const test=require('node:test');
const assert=require('node:assert/strict');
const C=require('../assistant-core.js');
const model=require('../assistant-forecast.js');
const overview=require('../overview-brief.js');
const first='2027年南方五省区分省用电量预测及同比';

test('追问继承所属地区与时间，可重新指定，独立问题不拼接历史',()=>{
  const gd=C.queryFor('广东呢？',first);
  assert.equal(gd,'2027年广东用电量预测及同比');
  assert.match(C.queryFor('如果增速下调0.5个百分点呢？',gd),/^2027年广东.+下调0\.5个百分点/);
  assert.match(C.queryFor('3月呢？',gd),/^2027年3月广东/);
  assert.match(C.queryFor('按月看',gd),/广东逐月/);
  assert.match(C.queryFor('海南呢',gd),/^2027年海南/);
  const q='发改价格〔2025〕136号对新能源上网电价如何规定？';
  assert.equal(C.queryFor(q,gd),q);
  assert.equal(C.queryFor('对规划有什么影响？',q),q+'　追问 对规划有什么影响？');
  assert.equal(C.resume('接着上次的课题做'),true);
  assert.equal(C.resume('接着核实海南项目'),false);
});

test('联合资料明确原文与摘要，地区、数字、内部备注不串入模型请求',async()=>{
  const q='2027年广东用电量预测';
  const m=await model.run(q);
  const r=C.organize(q,m,{items:[{title:'审查办法',text:'公开段落',kind:'政策',verified:true,
    url:'https://example.org',href:'#policy/p',source:'原始机关'},
    {title:'审查办法',text:'公开段落',kind:'政策',verified:true}]});
  assert.equal(r.items.length,1);
  assert.equal(r.items[0].id,'S2');
  const t={question:q,query:q,result:r,refs:[{text:'私人文字'}],source:'已采纳设定',project:'当前研究对象'};
  const request=C.requestFor(t);
  assert.deepEqual(Object.keys(request),['question','sources']);
  assert.deepEqual(request.sources.map(x=>x.id),['S1','S2']);
  assert.match(request.sources[1].text,/原文节选/);
  assert.doesNotMatch(JSON.stringify(request),/私人文字|已采纳设定|当前研究对象|https:|#policy/);
  assert.doesNotMatch(C.exportText([t]),/私人文字|已采纳设定|当前研究对象/);
  t.private=true;
  assert.equal(C.requestFor(t),null);
  assert.equal(C.exportText([t]),'');
});

test('所有分省和分月数据按整行预览，不能静默丢失海南或12月',async()=>{
  for(const q of [first,'2027年广东逐月用电量预测','2027年广东逐月用电量预测，增速上调1个百分点']){
    const m=await model.run(q),r=C.organize(q,m,{items:[]});
    const obj=C.requestFor({question:q,query:q,result:r});
    assert.ok(obj.sources.length<=6);
    for(const [i,s] of obj.sources.entries()){
      assert.equal(s.id,'S'+(i+1));
      assert.ok(s.text.length<=360);
    }
    for(const line of m.rows)assert.ok(obj.sources.some(s=>s.text.includes(line.join(' / '))),line[0]);
  }
});
test('日更按提问分类筛选，规则结果与 DeepSeek 摘要分别标明',()=>{
  const raw=require('../assets/public-data/overview-brief.json');
  const data=overview.prepare(raw);
  const result=C.digest(data,'近30天有哪些政策和项目值得关注？');
  assert.ok(result.items.some(x=>x.kind==='政策'));
  assert.ok(result.items.some(x=>x.kind==='项目'));
  assert.ok(result.items.every(x=>!x.due&&x.kind!=='复核'));
  assert.ok(result.items.every(x=>/政策|项目|复核/.test(x.kind)));
  const pending=structuredClone(raw);
  pending.method='rules';
  assert.equal(C.digest(overview.prepare(pending),'近期动态').label,'站内动态筛选');
  pending.method='deepseek';
  pending.summary={headline:'已核验示例',highlights:[{id:raw.items[0].id,level:'重点',fact:'原文',title:'条目',attention:'核查'}]};
  assert.equal(C.digest(overview.prepare(pending),'近期动态').headline,'已核验示例');
  assert.equal(C.overview('截至2026年10月10日的检修动态'),false);
});

test('模型回复仅允许已发送的编号，不回显异常文本或凭据',()=>{
  const req={sources:[{id:'S1'}]};
  const a={summary:'核查',findings:[{text:'已列明',refs:['S1']}],next:'待核'};
  assert.deepEqual(C.validateAnalysis(a,req),a);
  assert.throws(()=>C.validateAnalysis({...a,findings:[{text:'结果',refs:['S2']}]},req));
  assert.throws(()=>C.validateAnalysis({...a,summary:'<script>alert(1)'},req));
  assert.equal(C.unsafe('API_KEY = 示例'),true);
  assert.equal(C.link('javascript:void(0)'),'');
  assert.equal(C.link('#policy/ok'),'#policy/ok');
  assert.equal(C.link('https://example.org/a'), 'https://example.org/a');
  assert.equal(C.link('https://user:pass@example.org/a'),'');
  assert.equal(C.requestFor({query:'密钥：内容',result:{items:[]}}),null);
});

test('不把行业和单个项目用电问题当成全省预测',async()=>{
  assert.equal(await model.run('2027年广东数据中心的用电量预测'),null);
  assert.equal(await model.run('预测2027年广西铝产业的用电量'),null);
});
test('缺少资料时不推断数据，异常范围没有模型可发送材料',async()=>{
  const r=C.organize('无法识别的提问',null,{items:[]});
  assert.equal(r.empty,true);
  assert.equal(C.requestFor({query:'未知',result:r}),null);
  const q='2030年广东用电量预测';
  const unsupported=C.organize(q,await model.run(q));
  assert.deepEqual(unsupported.model.rows,[]);
  assert.equal(C.requestFor({query:q,result:unsupported}),null);
});
