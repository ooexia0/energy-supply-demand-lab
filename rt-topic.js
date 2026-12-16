// 选择研究对象和任务。表单只在点击应用时更新当前课题，各工作区保留原稿。
(function(g){
'use strict';
const E=v=>g.RTCore.esc(v);
const order=['nation','industry','company','world','region','people','custom'];
const demo=[
 ['国家','公共利益与治理边界','哪些应用需要统一规则？怎样兼顾创新、问责与公共利益？','治理分工与制度选项','d11'],
 ['行业','制造业竞争格局','谁掌握关键数据和客户渠道？中小企业的进入门槛会怎样变化？','竞争格局与产业链研判','d12'],
 ['公司','业务选择与组织能力','哪些场景值得先试，哪些能力应当自建？由谁负责评估和退出？','项目优先次序与组织安排','d13']
];
function markup(raw,compact=false){
  const S=g.RTScope,s=S.normalize(raw);
  const checkbox=k=>`<label><input type="checkbox" value="${k}" name="level" ${s.levels.includes(k)?'checked':''}><span>${S.levelNames[k]}</span></label>`;
  const form=`<form class="rtt-form" data-rtt-form autocomplete="off">
    <div class="rtt-twocol">
      <label>研究题目<input name="title" type="text" value="${E(s.title)}" maxlength="240" placeholder="例如，人工智能发展对制造业的影响"></label>
      <label>研究目的<select name="aim">${Object.entries(S.aimNames).map(([k,n])=>`<option value="${k}"${k===s.aim?' selected':''}>${n}</option>`).join('')}</select></label>
    </div>
    <fieldset class="rtt-levels"><legend>研究层次 <small>可多选</small></legend>
      ${order.map(checkbox).join('')}<button type="button" class="rt-link" data-rtt-guess>按题目建议层次</button>
      <span class="rtt-hint" role="status" data-rtt-hint></span>
    </fieldset>
    <div class="rtt-twocol rtt-who">
      <label>具体研究对象<input name="subject" type="text" maxlength="160" value="${E(s.subject)}" placeholder="例如，制造业中小企业及其上下游"></label>
      <label>成果供谁使用<input name="audience" type="text" maxlength="160" value="${E(s.audience)}" placeholder="例如，行业主管部门或公司管理层"></label>
    </div>
    <div class="rt-line rtt-actions"><div>${checkbox('power')}<small>可选用电力案例与模型</small></div>
      <div class="rt-toolsrow"><button type="button" class="rt-link" data-rtt-clear>清空设置</button>
      <button type="submit" class="rt-btn main">${compact?'应用课题设置':'查看研究思路'} →</button></div>
    </div>
  </form>`;
  return compact?`<details class="rtt-mini"><summary>${S.hasScope(s)?E(S.summary(s)):'选择当前课题与研究对象'}<span>调整设置</span></summary>${form}</details>`:form
}
function bind(host,apply){
  const form=host.querySelector('[data-rtt-form]');
  const get=name=>form.querySelector('[name="'+name+'"]').value;
  const all=()=>Array.from(form.querySelectorAll('input[name="level"]'));
  form.onsubmit=e=>{
    e.preventDefault();
    apply(g.RTScope.normalize({title:get('title'),subject:get('subject'),audience:get('audience'),aim:get('aim'),levels:all().filter(x=>x.checked).map(x=>x.value)}));
  };
  form.querySelector('[data-rtt-clear]').onclick=()=>apply(g.RTScope.normalize());
  form.querySelector('[data-rtt-guess]').onclick=()=>{
    const rec=g.RTScope.suggestedLevels(get('title')+' '+get('subject'));
    for(const field of all())if(rec.includes(field.value))field.checked=true;
    form.querySelector('[data-rtt-hint]').textContent=rec.length?'已补选'+rec.map(k=>g.RTScope.levelNames[k]).join('、')+'，可按实际需要调整。':'暂时无法判断，按实际课题选择，也可只填具体研究对象。';
  }
}
function samples(scope){
  if(g.RTScope.isPower(scope))return `<section class="rtt-examples">
    <div class="rt-line"><h2>能源体制改革，如何划分各方职责？</h2><a class="rt-btn" href="#methods/compare/reform">多层次研判 · 并排比较 →</a></div>
    <p>以新型经营主体参与市场为例，对照制度要求、行业分工与公司能力。</p>
    <div class="rtt-panels">
      <a href="#methods/framework/f28"><span>国家</span><h3>制度怎样衔接</h3><p>哪些事项需要统一规则？如何处理部门间的职责交叉？</p><b>跨部门政策协调与执行 ↗</b></a>
      <a href="#methods/framework/f21"><span>行业</span><h3>各方如何协作</h3><p>准入、交易与争议处理环节中，各方承担什么责任？</p><b>电力市场机制评价 ↗</b></a>
      <a href="#methods/framework/f35"><span>公司</span><h3>哪些业务需要调整</h3><p>要承接新的职责，现有流程、岗位和专业能力还缺什么？</p><b>组织变革与战略执行 ↗</b></a>
    </div>
    <div class="rt-toolsrow"><a href="#methods/design/d21">查看能源体制改革完整方案 ↗</a><a href="#methods/compare/ai">人工智能发展 ↗</a></div>
  </section>`;
  return `<section class="rtt-examples" aria-label="同题比较">
    <div class="rt-line"><h2>同一课题，三个研究层次</h2><a class="rt-btn" href="#methods/compare/ai">多层次研判 · 并排比较 →</a></div>
    <p>以人工智能发展为例，选择一个层次查看完整研究方案。</p>
    <div class="rtt-panels">${demo.map(([level,t,q,out,id])=>`<a href="#methods/design/${id}"><span>${level}</span><h3>${t}</h3><p>${q}</p><b>${out} ↗</b></a>`).join('')}</div>
    <div class="rt-toolsrow"><small>其他对照示范</small><a href="#methods/compare/chain">全球产业链重构 ↗</a><a href="#methods/compare/reform">能源体制改革 ↗</a></div>
  </section>`;
}
function plan(raw){
  const s=g.RTScope.normalize(raw),recs=g.RTScope.guide(s);
  const notes=recs.map(r=>[r.name,r.question,r.method,'取证方向　'+r.evidence,'预期成果　'+r.output,'适用边界　'+r.boundary].join('\n')).join('\n\n');
  return {fromScope:true,scope:s,title:s.title||s.subject,notes:'研究设计提示（待结合实际课题核实）\n'+notes,
    ...(recs.length===1?{theory:recs[0].theory,framework:recs[0].framework}:{})}
}
function guidance(ctx){
  const S=g.RTScope,s=S.normalize(ctx.scope);
  if(!S.hasScope(s))return '';
  const names=new Map([...ctx.theories,...ctx.frameworks,...ctx.examples].map(x=>[x.id,x.name]));
  const recs=S.guide(s);
  const methods=id=>`<a href="${g.RTCore.resolve(id)}">${E(names.get(id)||id)} ↗</a>`;
  const cases=g.RTDesign.recommend(s.title,s).filter(({id})=>S.isPower(s)||!S.specialised(id));
  return `<section class="rtt-result" tabindex="-1" data-rtt-result>
    <div class="rt-line"><h2>${E(s.title||s.subject||S.aimNames[s.aim])}</h2>
    <div class="rt-toolsrow"><a href="#methods/compare">多层次研判 →</a><button type="button" class="rt-btn main" data-rtt-plan>带入研究方案 →</button></div></div>
    <p>${E([S.aimNames[s.aim],s.audience&&'成果供'+s.audience+'使用',S.isPower(s)&&'能源电力专题'].filter(Boolean).join('　·　'))}　以下为研究提示，需结合实际材料判断。</p>
    ${recs.map(r=>`<article><h3>${E(r.name)}</h3><div><b>${E(r.question)}</b>
    <p>${E(r.method)}</p><dl><dt>调查取证</dt><dd>${E(r.evidence)}</dd><dt>预期成果</dt><dd>${E(r.output)}</dd><dt>判断边界</dt><dd>${E(r.boundary)}</dd></dl>
    <div class="rt-toolsrow">${methods(r.theory)}${methods(r.framework)}</div></div></article>`).join('')}
    ${recs.length>1?'<p class="rtt-bridge">提出跨层次判断时，需核对影响路径、成立条件和反例。证据不足时，可分别列出各层次的判断。</p>':''}
    ${cases.length?`<div class="rt-toolsrow"><small>相关示范方案</small>${cases.map(x=>methods(x.id)).join('')}</div>`:''}
  </section>`
}
const api={markup,bind,samples,plan,guidance};
g.RTTopic=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);
