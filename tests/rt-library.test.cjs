'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const C=require('../rt-core');
for(const part of ['scope','theory-a','theory-b','theory-c','applications','frameworks','general','policy','cases','design','experiments','topic','compare','library'])require('../rt-'+part);
const models=[...read('app.js').matchAll(/\{id:"([^"]+)",tier:"[^"]+",tab:"([^"]+)"/g)].map(([,id,tab])=>({id,tab}));
const ctx=C.context(models);
const all=C.index(ctx);
const geo=JSON.parse(read('data/knowledge-graph.json'));
const catalogue=JSON.parse(read('data/literature/catalog.json'));
const unique=a=>new Set(a);
test('工具箱五类方法可检索且均有独立有效地址',()=>{
  assert.deepEqual(Object.keys(C.sections).map(k=>all.filter(x=>x.kind===k).length),[52,36,10,26,22]);
  assert.equal(unique(all.map(x=>x.href)).size,146);
  for (const x of all) {
    assert.ok(x.name&&x.question&&x.href!=='#methods',x.id);
    assert.equal(C.rank(all,x.name)[0].id,x.id,x.name);
    assert.ok(/^#(?:methods\/(?:theory|framework|design|policy)\/[tfpd]\d\d|tools\/[a-z-]+)$/.test(x.href),x.id);
  }
});
test('双向链接覆盖26个模型，电力专题链接可检索图谱实体及文献，通用分析单独核对方法出处',()=>{
  const ids=unique(ctx.tools.map(x=>x.id));
  assert.equal(ids.size,26);
  assert.deepEqual([...ids].sort(),Object.keys(C.bridges).sort());
  for(const [id,[t,f,why]] of Object.entries(C.bridges)){
    assert.ok(why.length>=12&&ctx.theories.some(x=>x.id===t)&&ctx.frameworks.some(x=>x.id===f),id);
  }
  const power=C.context(models,{levels:['power'],aim:'quant'});
  for(const x of [...power.theories,...power.frameworks,...power.policies])if(!x.general)assert.ok(x.tools.length&&x.tools.every(k=>ids.has(k)),x.id);
  for(const x of [...ctx.theories,...ctx.frameworks,...power.theories,...power.frameworks]){
    if(x.general){
      assert.equal(x.tools.length,0);
      assert.deepEqual(C.resource(x),[]);
      assert.ok(x.refs.length&&x.refs.every(([name,url])=>name.trim()&&C.url(url)),x.id);
      continue;
    }
    const [nodeId,,topic]=C.resource(x);
    assert.ok(geo.nodes.some(v=>v.id===nodeId),nodeId);
    assert.ok(catalogue.papers.some(v=>v.topics?.includes(topic)),topic);
    assert.ok(x.refs.length&&x.refs.every(([name,url])=>name.trim()&&C.url(url)),x.id);
  }
});
test('理论图支持多路径与反馈，工作表维度均有示例和取证提示',()=>{
  assert.ok(unique(ctx.theories.map(x=>x.group)).size>=11);
  assert.equal(unique(C.context(models,{levels:['power']}).theories.map(x=>x.group)).size,11);
  for(const r of ctx.theories){
    assert.equal(r.nodes.length,4);
    assert.equal(unique(r.edges.flatMap(([s,d])=>[s,d])).size,4,r.id);
    for(const [a,b,reason] of r.edges)assert.ok(r.nodes[a]&&r.nodes[b]&&a!==b&&reason.length>=10,r.id);
    assert.ok(r.limit&&r.origin&&r.hypothesis&&r.method&&r.example&&r.evidence.length>=2,r.id);
  }
  for(const g of ['通用框架','电力应用框架'])assert.equal(ctx.frameworks.filter(x=>x.group===g).length,12);
  for (const row of ctx.frameworks) {
    assert.ok(row.dimensions.length>=3&&row.dimensions.every(d=>d.length===4&&d.every(s=>s.trim().length)),row.id);
    const v={format:'research-framework-v2',variant:row.general?'general':'power',id:row.id,...C.blanks(row)};
    v.values[0]=['需核对的结论','测试出处','有依据'];
    assert.equal(C.safeDraft(row,v).values[0][0],v.values[0][0]);
    assert.throws(()=>C.safeDraft(row,{...v,id:'f00'}));
    v.values[0][1]='';assert.throws(()=>C.safeDraft(row,v));
  }
});
test('研究助手按方法匹配，检索不到时不伪造参考条目',()=>{
  assert.equal(C.rank(all,'能源回弹效应')[0].id,'t08');
  assert.equal(C.rank(all,'PESTEL')[0].id,'f01');
  assert.ok(C.rank(all,'午间用电与晚峰').slice(0,8).some(x=>['t11','f20','d01'].includes(x.id)));
  assert.ok(C.suggest('峰荷定价理论',models).links.some(l=>l.href==='#methods/theory/t11'));
  assert.equal(C.rank(all,'xyznotamethod888').length,0);
  assert.equal(C.suggest('xyznotamethod888',models).links[0].href,'#methods/design');
});
test('表格公式、非网页链接和输入文本得到隔离，静态检索不读取私人草稿',()=>{
  assert.equal(C.url('javascript:alert(1)'),'');
  assert.equal(C.url('data:text/html,ok'),'');
  assert.equal(C.url('https://aaa:password@test.com'),'');
  assert.equal(C.esc('<img onerror="x">&'), '&lt;img onerror=&quot;x&quot;&gt;&amp;');
  const text=C.csv([['=A1',' \t@DDE','-1','+1',-12.5,'奥"斯\n特']]);
  assert.equal(text,'\ufeff"\'=A1","\' \t@DDE","\'-1","\'+1","-12.5","奥""斯\n特"');
  for(const f of fs.readdirSync(path.join(__dirname,'..')).filter(s=>/^rt-.*\.js$/.test(s))){
    assert.doesNotMatch(read(f),/(localStorage|sessionStorage|indexedDB|sendBeacon|XMLHttpRequest|new WebSocket|eval\()/,f);
  }
  assert.ok(read('ai-guide.js').includes("field.closest?.('.rt-page')"));
});
