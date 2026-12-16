'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
for(const part of ['scope','core','applications','general','theory-a','theory-b','theory-c','policy','frameworks','design','cases'])require('../rt-'+part);
for(const part of ['methods','model-notes'])if(fs.existsSync(path.join(__dirname,'..','rt-'+part+'.js')))require('../rt-'+part);
const {suggest}=require('../rt-match');
const raw=[...fs.readFileSync(path.join(__dirname,'..','app.js'),'utf8').matchAll(/\{id:"([^"]+)",tier:"[^"]+",tab:"([^"]+)"/g)].map(([,id,tab])=>({id,tab}));
const ctx=RTCore.context(raw);
const box=globalThis;
function run(...turns){return suggest(turns,ctx)}
const ids=r=>r.picks.map(x=>x.id);
const known=new Set([...ctx.theories,...ctx.frameworks,...ctx.tools,...ctx.policies,...(box.RTMethods||[])].map(x=>x.id));
const hasModel=r=>ids(r).some(id=>ctx.tools.some(x=>x.id===id));
test('同一研究主题按层次切换，成果使用者不作为研究对象',()=>{
  for(const [lens,primary,frame,sample] of [['国家','t40','f28','d11'],['行业','t42','f32','d12'],['公司','t49','f33','d13']]){
    const r=run('人工智能发展','只看'+lens);
    assert.equal(ids(r)[0],primary);assert.ok(ids(r).includes(frame));assert.equal(r.sample,sample);
    assert.ok(!r.scope.levels.includes('power')&&!hasModel(r));
  }
  const r=run('人工智能如何改变制造业竞争格局，报告供公司领导参考');
  assert.deepEqual(r.scope.levels,['industry']);assert.equal(r.scope.audience,'公司领导');
  assert.equal(r.sample,'d12');
  const many=run('人工智能发展，从国家、行业、公司三个层面如何研究');
  assert.deepEqual(many.scope.levels,['nation','industry','company']);assert.deepEqual(ids(many).slice(0,3),['f27','f32','f35']);
  assert.deepEqual(run('公司战略','给主管部门决策用').scope.levels,['company']);
});
test('资料限制优先于测算请求，后续恢复数据才推荐定量方法',()=>{
  const first='月度用电量预测怎么考虑春节和气温';
  const r=run(first);
  assert.ok(ids(r).includes('forecast')&&ids(r).includes('weather-norm'));
  const q=run(first,'没有数据，先做访谈');
  assert.ok(!hasModel(q));assert.ok(q.summary.includes('访谈'));
  if(box.RTMethods)assert.equal(ids(q)[0],'m03');
  const v=run(first,'没有数据，先做访谈','再用什么数据验证？');
  assert.ok(v.summary.includes('气温')&&!hasModel(v));
  const w=run(first,'没有数据，先做访谈','现在有月度数据，可以做回测');
  assert.ok(ids(w).includes('forecast'));
  const z=run('分时电价调整对午间消纳和晚峰的影响，只有政策文件');
  assert.ok(!hasModel(z));if(box.RTMethods)assert.equal(ids(z)[0],'m02');
});
test('支持换一批、切换课题、按名字和缩写查询原有目录',()=>{
  const q='科技成果转化',a=run(q),b=run(q,'换一批');
  assert.ok(ids(a).every(x=>!ids(b).includes(x)));
  assert.equal(a.scope.title,b.scope.title);assert.equal(a.sample,b.sample);
  const r=run(q,'换个课题：新能源汽车竞争格局');
  assert.equal(r.sample,'d17');assert.ok(!r.scope.levels.includes('power'));
  for(const [name,id] of [['VRIO','f33'],['SWOT','f02'],['五力模型','f32'],['多源流理论','t01'],['峰荷定价理论','t11'],['LMDI','lmdi-econ'],['双重差分','pe-did']])assert.equal(ids(run(name))[0],id,name);
});
test('无关与空问题先追问，不拼凑研究结论',()=>{
  for(const q of ['','你好','怎么选方法？','讲个笑话','明天的天气怎么样','xyz5467821','<img src=x onerror=x>']){
    const r=run(q);assert.equal(r.picks.length,0,q);assert.ok(r.next.endsWith('？'));
  }
});
test('四套入口示例均可直接生成方法组合，资料约束与研究题目分开',()=>{
  const company=run('电网公司如何确定人工智能应用的优先次序？只有少量试点材料，可以做访谈。');
  assert.equal(company.scope.aim,'strategy');assert.ok(!company.scope.title.includes('试点材料'));
  assert.equal(company.sample,'d13');
  const industry=run('人工智能怎样改变制造业的竞争格局和上下游议价能力？');
  assert.ok(ids(industry).includes('f32')&&!hasModel(industry));
  const policy=run('如何判断国家科技创新政策是否解决了中试成果走向市场的难题？');
  assert.ok(ids(policy).includes('f11')&&ids(policy).includes('p08'));assert.equal(policy.scope.aim,'impact');
  const peak=run('怎样测算分时电价能否减轻广东晚峰供电压力？我有用户分时负荷数据。');
  assert.ok(ids(peak).includes('flex-demand')&&!peak.scope.title.includes('我有'));
});
test('各业务方向的推荐都能回到目录，每项说明用途和核查办法',()=>{
  const cases=[
    ['国家治理体系','f28'],['政策工具如何协调','t02'],['如何评价政策实施效果','p08'],['地方试点推广','f30'],
    ['全国统一大市场的制度衔接','f12'],['全球产业链重构','f26'],['国际经验借鉴','f25'],['产业转移与制造业布局','f29'],
    ['国企科技成果转化','t22'],['国家创新体系','t43'],['公司战略落地与组织保障','f35'],['公共服务数字化与公平','f36'],
    ['职业教育与制造业人才培养','f34'],['双碳政策','f06'],['人工智能应用场景选择对电网公司的意义','f33'],
    ['迎峰保供与电源延期','f15'],['能源体制改革','f21'],['需求侧资源与虚拟电厂','f19'],['来水偏枯时的水电送出','t27'],
    ['国际天然气价格冲击','f23'],['经济增长与用电增速差异','f17'],['2035年用电量预测','midlong-forecast'],
    ['数据中心用电需求测算','aidc-forecast'],['产业布局与电力协同规划','f18'],['工业电气化','t07'],['绿证与电力碳排放','f22'],
    ['能源转型的取舍','t26'],['电动重卡的负荷变化','f24'],['分时电价影响测算','flex-demand'],['企业战略','f33']
  ];
  for(const [title,id] of cases){
    const r=run(title);assert.ok(ids(r).includes(id),title+' '+ids(r));
    assert.ok(r.picks.length>=3&&r.picks.length<=4,title);assert.equal(new Set(ids(r)).size,r.picks.length);
    for(const p of r.picks)assert.ok(known.has(p.id)&&p.why&&p.how,p.id);
    if(r.sample)assert.ok(ctx.examples.some(x=>x.id===r.sample),r.sample);
  }
});
