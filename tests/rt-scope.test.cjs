'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
for(const name of ['scope','core','theory-a','theory-b','theory-c','applications','frameworks','general','policy','cases','design','topic','compare'])require('../rt-'+name);
const {RTScope:S,RTCore:C,RTDesign:D,RTTopic:T}=globalThis;
const ctx=C.context([]);
const newscope={levels:['nation','industry','company'],title:'人工智能发展',aim:'rules',subject:'制造业中小企业',audience:'行业主管部门'};
test('按实际对象设计课题，使用者独立，输入只作文本',()=>{
  const s=S.normalize({...newscope,levels:['nation','nation','abc','company',null,'constructor','power']});
  assert.deepEqual(S.levels(s),['nation','company']);
  assert.ok(S.isPower(s));
  assert.deepEqual(S.suggestedLevels('国家产业政策与企业创新能力'),['nation','industry','company']);
  assert.equal(S.normalize({aim:'__proto__'}).aim,'open');
  assert.deepEqual(S.normalize(5).levels,[]);
  const bad={...newscope,subject:'<script>',title:'" onfocus="evil()',audience:'<img onerror="hi">'};
  const text=T.markup(bad)+T.guidance(C.context([],bad));
  assert.doesNotMatch(text,/<script>|<img| onfocus="evil/);
  assert.ok(text.includes('&lt;script&gt;')&&text.includes('&lt;img'));
});
test('同题三层分开取证、选方法、形成成果；不将教学示例问题混进用户自己的方案',()=>{
  const rows=S.guide(newscope);
  for(const k of ['question','output','method','evidence','boundary','framework'])assert.equal(new Set(rows.map(x=>x[k])).size,3,k);
  const d=D.fromIncoming(T.plan(newscope),ctx);
  assert.deepEqual(d.choices.tools,[]);
  assert.equal(D.bridges(d.scope).length,2);
  assert.match(d.values.survey,/国家与行业/);
  assert.match(d.values.output,/行业主管部门/);
  assert.match(d.values.question,/制造业中小企业/);
  assert.ok(d.choices.frameworks.includes('f35'));
  const c={...newscope,levels:['company'],aim:'strategy',subject:'科技企业自建研发平台'};
  const alone=D.fromIncoming(T.plan(c),ctx);
  assert.match(alone.values.question,/科技企业自建研发平台/);
  assert.doesNotMatch(alone.values.question,/电量|组织架构示例/);
  assert.ok(alone.choices.theories.includes('t49')&&alone.choices.frameworks.includes('f33'));
  assert.ok(!alone.values.question.includes(ctx.theories.find(x=>x.id==='t49').question));
  assert.deepEqual(D.recommend('人工智能',{levels:['company']}).map(x=>x.id),['d13']);
});
test('七个层次、七项目的均可独立使用，能源电力专题不增加层次或强制附带测算',()=>{
  for(const key of Object.keys(S.levelNames).filter(k=>k!=='power')){
    for(const aim of Object.keys(S.aimNames)){
      const s={...newscope,levels:[key],aim},[r]=S.guide(s);
      assert.ok(ctx.theories.some(x=>x.id===r.theory&&x.general),r.theory);
      assert.ok(ctx.frameworks.some(x=>x.id===r.framework&&x.general),r.framework);
      const d=D.fromIncoming(T.plan(s),ctx);
      assert.deepEqual(d.choices.tools,[]);
      assert.ok(D.validate(d,ctx));
      const energy={...s,levels:[key,'power']};
      assert.equal(D.bridges(energy).length,0);
      if(aim!=='quant'){
        const ep=D.fromIncoming(T.plan(energy),C.context([],energy));
        assert.deepEqual(ep.choices.tools,[]);
        assert.ok(!ep.path.includes('核实层次间联系'));
      }
    }
  }
  assert.ok(T.samples({levels:['power']}).includes('#methods/compare/reform'));
  assert.ok(T.samples().includes('#methods/compare/ai'));
});
test('通用条目和原电力示例可双向切换，旧版工作表按应用场景恢复',()=>{
  assert.equal(ctx.theories.filter(t=>t.general).length,40);
  assert.equal(ctx.frameworks.filter(t=>t.general).length,24);
  const power={levels:['power']},energy=C.context([],power);
  for(const group of ['theories','frameworks'])for(const item of ctx[group]){
    const source=energy[group].find(x=>x.id===item.id);
    assert.equal(S.adapt(item,power).question,source.question,item.id);
    assert.equal(S.adapt(source,{}).question,item.question,item.id);
    if(!S.specialised(item.id)&&/^t(?:0\d|[1-3]\d|40)$/.test(item.id)){
      assert.notEqual(item.question,source.question,item.id);
      assert.doesNotMatch(item.question,/电量|供需平衡|负荷|电价/);
    }
  }
  const eng=energy.frameworks[0],gen=ctx.frameworks[0];
  const v1={...C.blanks(eng),id:eng.id,format:'energy-framework-v1'};
  assert.throws(()=>C.safeDraft(gen,v1),/电力工作表/);
  assert.ok(C.safeDraft(eng,v1));
  const v2={...C.blanks(gen),format:'research-framework-v2',variant:'general',id:gen.id};
  assert.throws(()=>C.safeDraft(eng,v2),/应用场景/);
  assert.ok(C.safeDraft(gen,v2));
});
test('检索通用方法不绑定供需模型，仍能显式检索电力推演',()=>{
  const models=Object.keys(C.bridges).map(id=>({id,tab:id}));
  for(const q of ['国家人工智能治理','企业资源基础观','行业竞争格局与五力模型','全球价值链']){
    const answer=C.suggest(q,models);
    assert.ok(answer.links.length>0);
    assert.ok(answer.links.every(x=>!x.href.startsWith('#tools/')&&!S.specialised(x.href.split('/').pop())),q);
  }
  assert.equal(C.suggest('峰荷定价理论',models).links[0].href,'#methods/theory/t11');
});
