// Exercise the real single-file distribution in a DOM test double; the suite makes no network requests.
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {execFileSync}=require('node:child_process');
const root=path.join(__dirname,'..');
const html=process.env.RT_CHECK_FILE?fs.readFileSync(path.resolve(root,process.env.RT_CHECK_FILE),'utf8'):
  execFileSync(process.platform==='win32'?'python':'python3',['-B','-X','utf8','-c','from scripts.package_research_tools import build;print(build())'],
    {cwd:root,encoding:'utf8',maxBuffer:12*1024*1024});
function open(){
  const script=fs.readFileSync(path.join(root,'scripts/validate_snapshot_split.py'),'utf8');
  const sandbox={console,URL,location:{hash:'#methods'},listeners:{},setTimeout:()=>1,clearTimeout(){},scrollTo(){},
    addEventListener(event,fn){sandbox.listeners[event]=fn},MutationObserver:class{observe(){}},fetch(){throw Error('unexpected network call')}};
  sandbox.window=sandbox;
  vm.createContext(sandbox);
  vm.runInContext(script.slice(script.indexOf('class MiniClassList'),script.indexOf("const mainEl = new MiniElement"))+
    '\nthis.document = new MiniElement("html"); this.mount=new MiniElement("div","model-mount"); document.appendChild(mount);',sandbox);
  const scripts=[...html.matchAll(/<script>([\s\S]*?)<\/script>/gi)];
  assert.equal(scripts.length,22);
  for(const [,body] of scripts)vm.runInContext(body,sandbox);
  function load(hash){
    sandbox.location.hash=hash;
    sandbox.listeners.hashchange();
    return sandbox.mount.innerHTML;
  }
  return {sandbox,load}
}
test('单文件工具箱没有外链脚本或远程依赖，包含政策正文、地方摘编和文献目录',()=>{
  assert.doesNotMatch(html,/<script\s+src|<link\b[^>]*stylesheet/ig);
  assert.ok(html.includes("connect-src 'none'"));
  const {sandbox:s}=open();
  const a=s.RTEmbedded;
  assert.ok(s.mount.innerHTML.includes('研究方法库'));
  assert.ok(a['data/literature/catalog.json'].papers.length);
  assert.equal(a['data/planning/china-15fyp-panorama.json'].provinces31.length,31);
  const docs=a['data/policy-text/index.json'].documents;
  assert.equal(a['data/chunks/policies.json'].items.length,Object.keys(docs).length);
  assert.ok(a['data/chunks/policies.json'].items.every(x=>Object.hasOwn(docs,x.id)))
});
test('独立版逐项加载120个研究条目，四个试算可访问，映射到26个定量模型',()=>{
  const {load,sandbox:s}=open();
  const ctx=s.RTCore.context(vm.runInContext('modelDirectory',s));
  const methods=s.RTCore.index(ctx);
  assert.equal(methods.length,146);
  for(const x of methods){
    const body=load(x.kind==='model'?'#methods/links/'+x.id:x.href);
    assert.ok(body.includes(x.name),x.id);
    assert.doesNotMatch(body,/\[object Object\]|>undefined<|>NaN</,x.id);
    if(s.RTExperiments.ids.includes(x.id))assert.ok(body.includes('rtx-'),x.id);
  }
});
test('能源电力政策传导工作表能将教学标记和证据要求带入方案，跨页返回保留填写',()=>{
  const {load,sandbox:s}=open();
  load('#methods/framework/f20');
  const find=(node,t)=>node.children.find(c=>c._innerHTML.includes(t))||node.children.map(n=>find(n,t)).find(Boolean);
  const section=find(s.mount,'data-rt-import');
  const child=selector=>section.children.find(x=>x._selector===selector);
  child('[data-rt-fill]').onclick();
  assert.ok(section.innerHTML.includes('【教学假设】'));
  child('[data-rt-compose]').onclick();
  assert.equal(s.location.hash,'#methods/design');
  const report=load(s.location.hash);
  assert.match(report,/广东工商业用户午间价格变化与晚峰响应/);
  assert.match(report,/需补证/);
  assert.match(load('#methods/framework/f20'),/【教学假设】/);
});
function selectTopic(s,values){
  const view=s.mount.querySelector('[data-rtt-view]'),form=view.querySelector('[data-rtt-form]');
  const query=form.querySelector.bind(form);
  form.querySelector=key=>{
    const m=/^\[name="(.+)"\]$/.exec(key);
    return m?{value:values[m[1]]||''}:query(key);
  };
  form.querySelectorAll=()=>values.levels.map(value=>({value,checked:true}));
  form.onsubmit({preventDefault(){}});
  return s.mount.innerHTML;
}
test('离线版可从国家、行业、公司三层研判转入个人方案，个人填写不进入网址',()=>{
  const {load,sandbox:s}=open();
  load('#methods/studio');
  const conf={levels:['nation','industry','company'],title:'智能制造创新',subject:'工业企业智能化转型',audience:'相关行业主管部门',aim:'rules'};
  let page=selectTopic(s,conf);
  assert.ok(page.includes('跨层')&&page.includes('行业主管部门'));
  assert.ok(!page.includes('试算峰荷定价'));
  assert.equal(s.location.hash,'#methods/studio');
  s.mount.querySelector('[data-rtt-view]').querySelector('[data-rtt-plan]').onclick();
  assert.equal(s.location.hash,'#methods/design');
  page=load(s.location.hash);
  for(const term of [conf.title,conf.subject,conf.audience,'核实层次间联系'])assert.ok(page.includes(term),term);
  assert.ok(!page.includes('带入失败'));
  for(const id of ['ai','chain','reform']){
    const body=load('#methods/compare/'+id);
    assert.ok(body.includes('rtc-board')&&body.includes('跨层传导'));
    assert.ok(!body.includes('>undefined<'));
  }
});
test('能源治理与定量测算各有示例，工作表按当前课题分开保存',()=>{
  const {load,sandbox:s}=open();
  load('#methods/studio');
  const conf={levels:['company','power'],title:'组织职责调整',aim:'rules'};
  const a=selectTopic(s,conf);
  assert.ok(a.includes('能源体制改革')&&!a.includes('试算峰荷定价'));
  const lookup=el=>el._innerHTML.includes('data-rt-import')?el:el.children.map(lookup).find(Boolean);
  const enter=()=>{
    const html=load('#methods/framework/f33');
    const section=lookup(s.mount);
    return {html,section};
  };
  const {section}=enter();
  section.oninput({target:{hasAttribute:n=>n==='data-rt-title',value:'仅供方案甲核实'}});
  load('#methods/studio');
  assert.ok(selectTopic(s,{...conf,aim:'quant'}).includes('试算峰荷定价'));
  assert.ok(!enter().html.includes('仅供方案甲核实'));
  load('#methods/studio');
  selectTopic(s,conf);
  assert.ok(enter().html.includes('仅供方案甲核实'));
});

test('浏览首页不展示表单，134 项方法卡及 22 项应用案例均可打开',()=>{
  const {load,sandbox:s}=open();
  const cat=s.RTGallery.catalogue(s.RTCore.context(vm.runInContext('modelDirectory',s)));
  assert.equal(cat.rows.length,134);
  assert.equal(cat.cases.length,22);
  assert.equal(cat.byId.size,156);
  assert.match(s.mount.innerHTML,/输入课题选方法/);
  assert.doesNotMatch(s.mount.innerHTML,/data-rtt-form|研究目的<select|data-rtd-title/);
  assert.equal(s.RTGallery.search(cat.rows,'比较案例研究')[0].id,'m04');
  for(const x of cat.byId.values()){
    assert.ok(x.example&&x.intro&&x.limit&&x.evidence?.length,x.id);
    const page=load('#methods/read/'+x.id);
    assert.ok(page.includes(s.RTCore.esc(x.name))&&page.includes(s.RTCore.esc(x.limit)),x.id);
    assert.doesNotMatch(page,/>undefined<|\[object Object\]|>null</,x.id);
  }
});
test('离线选法、补充条件、加入组合与带入研究方案连续可用',()=>{
  const {load,sandbox:s}=open();
  load('#methods/chat');
  const host=s.mount.querySelector('[data-rtt-view]');
  assert.ok(host.innerHTML.includes('https://ooexia0.github.io/energy-supply-demand-lab/downloads/research-assistant.zip'));
  assert.ok(!host.innerHTML.includes('type="password"'));
  const ask=text=>{
    host.querySelector('[data-rc-input]').value=text;
    host.querySelector('[data-rc-form]').onsubmit({preventDefault(){}});
    return s.mount.innerHTML;
  };
  const click=(rcAct,n)=>host.onclick({target:{closest:()=>({dataset:{rcAct,n}})}});
  assert.ok(ask('人工智能怎样改变制造业竞争格局，报告供公司领导参考').includes('五力模型'));
  assert.ok(ask('只看公司，只有访谈记录').includes('半结构化访谈'));
  click('all','1');
  assert.ok(s.RTGallery.state.selected.has('m03'));
  click('plan');
  assert.equal(s.location.hash,'#methods/design');
  const p=load(s.location.hash);
  assert.match(p,/半结构化访谈/);
  assert.match(p,/公司领导/);
  assert.doesNotMatch(p,/带入失败/);
  assert.ok(load('#methods/chat').includes('五力模型'));
});
test('AI 只接收最近的提问和公开方法编号，过滤未知推荐及超出范围的字段',()=>{
  const {sandbox:s}=open();
  const cat=s.RTGallery.catalogue(s.RTCore.context(vm.runInContext('modelDirectory',s)));
  const requests=Array.from({length:7},(_,i)=>({user:'问题'+i,scope:{title:'私人草稿'},notes:'其他资料',picks:[{id:'f32'},{id:'<aside>'}]}));
  const input=s.RTDialogue.payload(requests,new Set(['m02','t43','d11']),cat);
  assert.deepEqual([...input.selected],['m02','t43']);
  assert.deepEqual([...input.shortlist],['f32']);
  assert.equal(input.turns.length,6);
  assert.doesNotMatch(JSON.stringify(input),/问题0|私人草稿|其他资料|aside/);
  const out=s.RTDialogue.normalizeAnswer({summary:'建议',picks:[{id:'f32',why:'甲',how:'乙'},{id:'bad',why:'丙',how:'丁'}]},cat);
  assert.deepEqual([...out.picks].map(x=>x.id),['f32']);
  assert.throws(()=>s.RTDialogue.normalizeAnswer({summary:'无可用编号',picks:[{id:'unknown'}]},cat));
});
test('按用户要求分解用电与 GDP 增速差异，缺少资料时保留非定量研究路径',()=>{
  const {sandbox:s}=open();
  const ctx=s.RTCore.context(vm.runInContext('modelDirectory',s));
  const q='南方五省用电增速与GDP增速差异分解';
  const IDs=arr=>s.RTMatch.suggest(arr,ctx).picks.map(x=>x.id);
  assert.ok(IDs([q]).includes('pe-gap-elasticity'));
  assert.ok(!IDs([q,'没有数据，先做访谈']).includes('pe-gap-elasticity'));
});

test('启用本地接口时，只有确认发送才发出一次请求，回复可转入研究方案',async()=>{
  const {load,sandbox:s}=open();
  const query=s.document.querySelector.bind(s.document);
  s.location.hostname='127.0.0.1';
  s.location.protocol='http:';
  s.AbortController=AbortController;
  s.document.querySelector=k=>k.startsWith('meta[name="research-')?{content:k.includes('token')?'unit-session':'本地模拟'}:query(k);
  const requests=[];
  s.fetch=async(path,opt)=>{
    requests.push([path,opt]);
    return {ok:true,json:async()=>({summary:'模拟建议',picks:[{id:'m03',why:'对照各方经历',how:'分别访谈'}],outline:'对照访谈和执行记录',next:'有无试点记录？'})};
  };
  load('#methods/chat');
  const host=s.mount.querySelector('[data-rtt-view]');
  const act=(rcAct,n)=>host.onclick({target:{closest:()=>({dataset:{rcAct,n}})}});
  act('start','0');
  assert.ok(s.mount.innerHTML.includes('用 AI 深入分析'));
  assert.ok(!s.mount.innerHTML.includes('下载 AI 本机版'));
  assert.equal(requests.length,0);
  act('ai');assert.match(s.mount.innerHTML,/确认发送并分析/);
  act('cancel');assert.equal(requests.length,0);
  act('ai');act('confirm');act('confirm');
  await new Promise(r=>setImmediate(r));
  assert.equal(requests.length,1);
  const [path,options]=requests[0];
  assert.equal(path,'/analysis');
  assert.equal(options.mode,'same-origin');
  assert.equal(options.redirect,'error');
  assert.equal(options.headers['X-Research-Session'],'unit-session');
  assert.equal(options.headers.Authorization,undefined);
  assert.deepEqual(Object.keys(JSON.parse(options.body)).sort(),['selected','shortlist','turns']);
  assert.ok(s.mount.innerHTML.includes('模拟建议'));
  act('all','1');act('plan');
  assert.equal(s.location.hash,'#methods/design');
  const plan=load(s.location.hash);
  assert.match(plan,/半结构化访谈/);
  assert.match(plan,/对照访谈和执行记录/);
});
