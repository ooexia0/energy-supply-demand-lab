'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {readFileSync}=require('node:fs'),path=require('node:path');
const D=require('../rt-design');
const C=require('../rt-core');
require('../rt-scope');
require('../rt-methods');
require('../rt-theory-a');
require('../rt-theory-b');
const added=require('../rt-theory-c');
require('../rt-frameworks');
require('../rt-policy');
const app=readFileSync(path.join(__dirname,'../app.js'),'utf8');
const models=[...app.matchAll(/\{id:"([^"]+)",tier:"[^"]+",tab:"([^"]+)"/g)].map(m=>({id:m[1],tab:m[2]}));
const ctx=C.context(models);
for(const row of added)if(!ctx.theories.some(x=>x.id===row.id))ctx.theories.push(row);

test('22个示范课题的五环节可编辑，方法链接均在正式目录中',async()=>{
  assert.equal(D.items.length,22);
  assert.equal(new Set(D.items.map(t=>t.values.test)).size,22);
  assert.equal(models.length,26);
  for(const it of D.items){
    assert.equal(D.recommend(it.name)[0].id,it.id);
    const d=D.draft(it.id);
    assert.equal(Object.keys(d.values).length,11);
    assert.equal(d.path.length,5);
    assert.ok(Object.values(d.values).every(v=>v?.trim().length>12),it.name);
    for(const [k,ids] of Object.entries(d.choices)){
      if(Number(it.id.slice(1))<=10||k==='theories'||k==='frameworks')assert.ok(ids.length);
      if(Number(it.id.slice(1))>10&&k==='tools')assert.deepEqual(ids,[]);
      assert.ok(ids.every(id=>ctx[k].some(rec=>rec.id===id)),it.name+' / '+ids.join(','));
      for(const id of ids)assert.equal(D.methodURL(k,id),C.resolve(id));
    }
    d.values.question='改写后的核心问题';
    d.path[1]='补充异地访谈';
    assert.notEqual(D.draft(it.id).path[1],d.path[1]);
    assert.notEqual(D.draft(it.id).values.question,d.values.question);
    assert.deepEqual(await D.read(await D.save(d,ctx),ctx),d);
    const printed=D.printable(d,ctx);
    for(const title of ['研究选题','调查研究','研究设计','研究建构','成果应用','补充异地访谈','方法参考文献'])assert.ok(printed.includes(title),title);
  }
});
test('题目推荐解释命中词，含糊问题不强行套用，没有匹配时能手工选方法',()=>{
  for(const term of ['能源电力供需研究','电力产业经济','宏观研究','广东电价','',null])assert.deepEqual(D.recommend(term),[]);
  const [first]=D.recommend('粤港澳大湾区 AIDC 负荷');
  assert.equal(first.id,'d03');
  assert.ok(first.hits.includes('AIDC'));
  assert.equal(D.recommend('用电增速和ＧＤＰ的关系')[0].id,'d09');
  assert.equal(D.recommend('广东电价信号与晚峰之间的关系')[0].id,'d01');
  const d=D.draft('','其他研究问题');
  d.choices.theories.push('t01');d.choices.tools.push('security');
  assert.ok(D.validate(d,ctx));
  assert.match(D.exportText(d,ctx),/待补充/);
});
test('每种方法可带入，保留用户笔记，使用实际目录提供参考文献',()=>{
  for(const [k,p] of [['theories','theory'],['frameworks','framework'],['policies','policy'],['tools','tool']]){
    for(const rec of ctx[k]){
      const d=D.fromIncoming({[p]:rec.id,notes:'来源待核'},ctx);
      D.validate(d,ctx);
      assert.ok(d.choices[k].includes(rec.id));
      assert.ok(d.title.length>0);
      assert.equal(d.notes,'来源待核');
      if(rec.refs?.length)assert.ok(D.exportText(d,ctx).includes(rec.refs[0][1]));
    }
  }
});
test('手动选择方法可预览资料和验证思路，已写的假设和调查记录不会被覆盖',()=>{
  const d=D.draft('','临时课题');
  assert.deepEqual(D.prompts(d,ctx),[]);
  d.choices.theories=['t11','t06'];d.choices.frameworks=['f20'];d.values.hypothesis='自拟的命题';d.notes='本次访谈记录';
  const before=JSON.stringify(d),seeds=D.prompts(d,ctx);
  assert.equal(before,JSON.stringify(d));
  assert.ok(seeds.some(x=>x.key==='materials'));
  assert.ok(seeds.some(x=>x.key==='test'));
  assert.ok(seeds.every(x=>!['hypothesis','notes'].includes(x.key)));
});
test('校验后才能重开文件，拒绝损坏内容、无效编号和超限文本，打印版转义输入',async()=>{
  const d=D.draft('d06','<script>alert(1)</script>');
  d.notes='</p><img src=x onerror=alert(2)>';
  d.values.question='&<"测试">';
  const html=D.printable(d,ctx);
  assert.doesNotMatch(html,/<script|<img\b/);
  assert.match(html,/&amp;&lt;&quot;测试&quot;&gt;/);
  assert.equal(D.methodURL('tools','../../'), '');
  const saved=await D.save(d,ctx);
  assert.deepEqual(await D.read('\uFEFF'+saved,ctx),d);
  await assert.rejects(()=>D.read(saved.replace('alert(1)','alert(7)'),ctx),/校验不通过/);
  await assert.rejects(()=>D.read(saved.replace('"t10"','"t99"'),ctx),/编号/);
  await assert.rejects(()=>D.read(saved.replace('"t10"','"t33"'),ctx),/编号/);
  await assert.rejects(()=>D.read('{',ctx),/损坏/);
  await assert.rejects(()=>D.read('a'.repeat(2097153),ctx),/2 MB/);
  await assert.rejects(()=>D.read(saved.replace('"format"','"__proto__":{},"format"'),ctx),/字段/);
  d.notes='x'.repeat(64001);
  await assert.rejects(()=>D.save(d,ctx),/超长/);
});
test('同页切换保留原有编辑，带入另一份方案不会覆盖前一稿；清理时移除监听',()=>{
  const listeners=new Map(),label={};
  const host={
    addEventListener(k,f){listeners.set(k,f);},removeEventListener(k){listeners.delete(k);},
    querySelector(){return label;},contains(){return true;}
  };
  let cleanup=D.render(host,'d01',ctx);
  const mock={id:'rtd-title',value:'自定义标题<script>',dataset:{}};
  listeners.get('input')({target:mock});
  cleanup();
  assert.equal(listeners.size,0);
  cleanup=D.render(host,'',{...ctx,incoming:{framework:'f08',title:'电力供需机制',notes:'另存的调研记录'}});
  assert.ok(host.innerHTML.includes('自定义标题&lt;script&gt;'));
  assert.ok(host.innerHTML.includes('另存的调研记录'));
  cleanup();
  cleanup=D.render(host,'d01',ctx);
  assert.ok(host.innerHTML.includes('value="自定义标题&lt;script&gt;"'));
  cleanup();
  cleanup=D.render(host,'',{...ctx,incoming:{title:'工业电气化发展潜力'}});
  assert.ok(host.innerHTML.includes('按此思路新建'));
  assert.ok(host.innerHTML.includes('仅补充方法'));
  cleanup();
});
test('同一人工智能课题可按国家、行业与公司区分路径，且不附加电力模型',()=>{
  const records=[];
  for(const [level,id] of [['nation','d11'],['industry','d12'],['company','d13']]){
    const scope={levels:[level],title:'人工智能',subject:'人工智能',aim:'strategy',audience:'专题研究组'};
    const item=D.recommend('人工智能',scope)[0];
    assert.equal(item.id,id);
    assert.ok(item.reasons.length>0);
    const d=D.fromIncoming({scope},ctx);
    const proposed=D.proposedDraft(d,ctx);
    D.validate(proposed,ctx);
    assert.deepEqual(proposed.choices.tools,[]);
    assert.ok(proposed.choices.theories.length>0&&proposed.choices.frameworks.length>0);
    assert.doesNotMatch(D.exportText(proposed,ctx),/电力|电价|负荷|用电|定量模型/);
    assert.equal(d.values.materials,'');
    records.push(proposed);
  }
  for(const k of ['question','materials','test','output'])assert.equal(new Set(records.map(d=>d.values[k])).size,3);
  assert.equal(new Set(records.map(d=>d.path[0])).size,3);
  assert.deepEqual(D.recommend('plain chain'),[]);
});
test('跨层次研究检查衔接证据，原有内容不被补写覆盖，边界进入下载件',async()=>{
  const scope={levels:['nation','industry','company'],title:'新产业标准执行效果',subject:'质量管理体系',audience:'集团质量部门',aim:'rules'};
  const d=D.fromIncoming({scope,notes:'访谈记录'},ctx);
  d.values.question='手动填写的核心问题';
  const proposed=D.proposedDraft(d,ctx);
  assert.equal(proposed.values.question,d.values.question);
  assert.equal(proposed.notes,d.notes);
  assert.equal(D.bridges(scope).length,2);
  for(const out of [D.exportText(proposed,ctx),D.printable(proposed,ctx)]){
    for(const word of ['研究边界','国家','行业与产业链','公司与组织','质量管理体系','集团质量部门','制度与治理','跨层论证','同口径行业变化'])assert.ok(out.includes(word),word);
  }
  const stored=await D.save(proposed,ctx);
  assert.equal(JSON.parse(stored).format,'lab-research-design-v3');
  assert.deepEqual((await D.read(stored,ctx)).scope,scope);
  await assert.rejects(()=>D.read(stored.replace('集团质量部门','集团经营部门'),ctx),/校验不通过/);
  await assert.rejects(()=>D.read(stored.replace('"nation"','"company"'),ctx),/层次/);
  await assert.rejects(()=>D.read(stored.replace('"rules"','"constructor"'),ctx),/目的/);
});
test('旧版摘要按原始内容核对，保留档案，与新研究边界隔离',async()=>{
  const body=D.draft('d01');
  delete body.scope;
  delete body.choices.methods;
  const sha256=require('node:crypto').createHash('sha256').update(JSON.stringify(body)).digest('hex');
  const raw=JSON.stringify({format:'lab-research-design-v1',body,sha256});
  const restored=await D.read(raw,ctx);
  assert.deepEqual(restored.scope,{levels:[],aim:'open',title:body.title,subject:'',audience:''});
  const {scope,...original}=restored;
  assert.deepEqual(original,{...body,choices:{...body.choices,methods:[]}});
  await assert.rejects(()=>D.read(raw.replace('分时电价','另一标题'),ctx),/校验不通过/);
  assert.deepEqual(await D.read(await D.save(restored,ctx),ctx),restored);
});
test('浏览器并发加载顺序无关，首次带入全局课题，设为当前课题前不会写回',()=>{
  const rt={RTScope:require('../rt-scope')};
  require('node:vm').runInNewContext(readFileSync(path.join(__dirname,'../rt-design.js'),'utf8'),rt);
  assert.equal(rt.RTDesign.items.length,10);
  rt.RTCases=require('../rt-cases');
  assert.equal(rt.RTDesign.items.length,22);
  const listeners=new Map(),label={remove(){}};
  const host={addEventListener(k,f){listeners.set(k,f);},removeEventListener(k){listeners.delete(k);},
    querySelector(){return label;},contains(){return true;}};
  const scope={levels:['nation'],title:'人工智能',subject:'跨部门协调',audience:'研究部门',aim:'rules'};
  let current=null;
  const cfg={...ctx,scope,setScope:x=>{current=x;}};
  let close=rt.RTDesign.render(host,'',cfg);
  assert.match(host.innerHTML,/跨部门协调/);
  listeners.get('input')({target:{id:'rtd-title',value:'企业协同',dataset:{}}});
  listeners.get('input')({target:{value:'<img src=x>',dataset:{rtdMeta:'subject'}}});
  listeners.get('change')({target:{value:'company',checked:true,dataset:{},hasAttribute:k=>k==='data-rtd-level'}});
  listeners.get('change')({target:{value:'trend',dataset:{},hasAttribute:k=>k==='data-rtd-aim'}});
  assert.equal(current,null);
  assert.equal(scope.title,'人工智能');
  assert.doesNotMatch(host.innerHTML,/<img/);
  listeners.get('click')({target:{closest:()=>({dataset:{rtdAct:'publishScope'}})}});
  assert.equal(current.title,'企业协同');
  assert.equal(current.aim,'trend');
  assert.equal(current.subject,'<img src=x>');
  assert.equal(current.levels.join(','),'nation,company');
  close();
  close=rt.RTDesign.render(host,'',{...cfg,scope:{...scope,title:'外部新题'}});
  assert.ok(host.innerHTML.includes('value="企业协同"'));
  close();
});

test('v2 草稿可恢复，选法对话新增的调查方法可独立保存、回读及列入方法来源',async()=>{
  const body=D.draft('d13');
  delete body.choices.methods;
  const sha256=require('node:crypto').createHash('sha256').update(JSON.stringify(body)).digest('hex');
  const legacy=await D.read(JSON.stringify({format:'lab-research-design-v2',body,sha256}),ctx);
  assert.deepEqual(legacy.choices.methods,[]);
  legacy.choices.methods.push('m03','m05');
  const saved=await D.read(await D.save(legacy,ctx),ctx);
  assert.deepEqual(saved.choices.methods,['m03','m05']);
  assert.ok(D.exportText(saved,ctx).includes('半结构化访谈'));
  assert.ok(D.exportText(saved,ctx).includes('过程追踪'));
  assert.ok(D.exportText(saved,ctx).includes(ctx.methods.find(x=>x.id==='m03').refs[0][1]));
});
