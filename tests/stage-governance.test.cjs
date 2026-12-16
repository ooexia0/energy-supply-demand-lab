/* 第47—50轮数据核查、栏目检索、草稿追溯与记录边界。 */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const R=require('../monthly-register'),G=require('../stage-governance');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8').replace(/^\uFEFF/,'');
const source=Object.fromEntries(['monthly','national','industry','cities','climate','project','sector']
  .map(k=>[k,JSON.parse(read('data/forecast/'+k+'-study.json'))]));
const r=R.load(source,R.decode(read('data/forecast/monthly-updates.csv'),source));
const env={source,r};
const fixturePages=[{href:'#load/risk/repair',title:'分省补强',page:'迎峰分析',description:'核对燃料需求'},
  {href:'#tools/fuel',title:'燃料成本',page:'广东气电',description:'价格变动'},
  {href:'#data/updates',title:'统一数据更新中心',page:'更新',description:'资料版本'}];
const registry=Array.from({length:21},(_,i)=>({round:30+i,title:'研究专题'+(30+i),stage:1+[33,37,40,43,46].filter(k=>i+30>k).length}));
const ctxFor=(results={},draft=null)=>({pages:fixturePages,rounds:registry,get:n=>n===49?draft:null,results:()=>results});
const reportRow={title:'测试栏目',source:'受控演示',limits:'教学假设',savedAt:'2026-12-15T10:00:00.000Z',summary:'示例正文',
  metrics:[{name:'变化',value:0,unit:'万千瓦'}]};
test('逐个统计期核对单月与累计，将缺发布日期、反推及合并统计期分别处理',()=>{
  const a=G.auditLedger(env);
  assert.equal(a.details.length,Object.values(r.areas).reduce((n,x)=>n+x.data.length,0));
  assert.ok(!a.flags.some(x=>x.period.endsWith('-02')||x.type==='累计差分'));
  assert.ok(a.details.every(x=>!x.period.endsWith('-02')||x.change==null));
  assert.ok(a.undated.some(x=>x.id==='gd'));
  const list=G.inventory(env,a);assert.equal(list.length,7);
  assert.equal(list.find(x=>x.k==='climate').problems,0);
  const slots=[{ym:'2025-02',actual:null,ytd:100,origin:'代码'},
    {ym:'2025-03',actual:50,ytd:150.01,origin:'代码',published:'2025-05-01'},
    {ym:'2025-05',actual:3,ytd:250,origin:''}];
  const b=G.auditLedger({r:{areas:{gd:{data:slots}}}},.01,'2025-04-01');
  assert.equal(b.flags.length,1);assert.equal(b.flags[0].delta,.01);
  assert.ok(b.issues.some(x=>x.bad.includes('缺期或顺序异常')));
  assert.ok(b.issues.some(x=>x.bad.includes('资料日期异常')));
  assert.equal(b.details.at(-1).change,null);assert.equal(G.auditLedger({r:{areas:{gd:{data:slots}}}},1).flags.length,0);
  assert.throws(()=>G.auditLedger(env,NaN),/筛选值/);
});
test('重放排除非独立单月和未来期输入，修订记录只与相同指标早期值相比',()=>{
  const a=G.auditLedger(env);
  assert.ok(a.models.every(m=>m.usable>0&&m.usable<=m.n));
  assert.ok(a.examples.some(x=>x.place==='全国'&&x.period==='2025-12'&&x.note.includes('无独立')));
  const row={ym:'2026-03',actual:10,ytd:21,origin:'代码'};
  const fake={r:{areas:{cn:{data:[row]}}},source:{national:{tests:[{ym:row.ym,actual:10,predTrend:10,predWeatherCal:11,apePct:10,trendMonths:['2026-04']}]}}};
  assert.ok(G.auditLedger(fake).examples[0].note.includes('越界'));
  const event=(key,n,v)=>({kind:'用电',id:'gd',key,ym:'2026-11',published:'2026-12-'+n,fields:['','','',v],origin:'示例'});
  const revision=G.revisions({chosen:[event('a',15,107)]},[event('a',10,100),event('a',13,102),event('b',14,103),event('a',16,110)]);
  assert.equal(revision[0][5],'102');assert.equal(revision[0][7],'107');
});
test('八个栏目带业务地址，按栏目、关键词与地址交叉筛选',()=>{
  const list=G.catalog(fixturePages,registry);
  assert.equal(list.length,24);assert.equal(new Set(list.map(x=>x.href)).size,24);
  assert.equal(G.filterCatalog(list,5,'补强 燃料')[0].href,'#load/risk/repair');
  assert.equal(G.filterCatalog(list,4,'广东')[0].href,'#tools/fuel');
  assert.equal(G.filterCatalog(list,8,'#load/lab/50').length,1);
  assert.equal(G.filterCatalog(list,1,'#load/lab/50').length,0);
  assert.ok(G.groups.every((n,i)=>G.filterCatalog(list,i+1,'').length>0));
});
test('简报只纳入新鲜业务结果，来源、边界、时间、零值均保留，过期文字不混入',()=>{
  const results={30:reportRow,31:{...reportRow,stale:true},32:{...reportRow,source:''},48:reportRow,49:reportRow,50:reportRow};
  const rows=G.evidence(results,registry),draft=G.configureDraft(null,rows);
  assert.deepEqual(Object.keys(draft.sections),['30']);
  draft.sections[30].body='<img src=x>行业|用电';
  const brief=G.reportData(draft,rows),html=G.reportHTML(brief);
  assert.ok(!html.includes('<img'));assert.ok(html.includes('&lt;img'));
  assert.ok(html.includes('2026-12-15 18:00'));
  assert.ok(G.reportMD(brief).includes('教学假设'));assert.ok(G.reportMD(brief).includes('行业\\|用电'));
  assert.equal(G.briefTable(brief)[1][3],0);
  assert.throws(()=>G.reportData(draft,G.evidence({30:{...reportRow,summary:'修订'}},registry)),/重新取数/);
  assert.throws(()=>G.reportData(draft,G.evidence({30:{...reportRow,stale:true}},registry)),/重新取数/);
  assert.throws(()=>G.reportData(draft,G.evidence({},registry)),/重新取数/);
});
test('验收面板不把缺少版本清单或过期人工记录当作检查通过',()=>{
  const ctx=ctxFor({30:reportRow}),info=G.inspect(env,ctx,{});
  assert.ok(info.rows.some(a=>a[0]==='阶段脚本清单'&&a[1]==='待核'));
  assert.equal(G.acceptance(info,{})[0][1],'尚无完整记录');
  const history={build:{outcome:'pass',date:'2020-01-01',reviewer:'复核员',proof:'示例',version:info.version}};
  assert.ok(G.acceptance(info,history)[0][1].includes('待查证'));
  const changed=G.inspect(env,ctxFor({30:{...reportRow,summary:'更新后的结果'}}),{});
  assert.notEqual(changed.version,info.version);assert.ok(G.acceptance(changed,history)[0][1].includes('需复核'));
});

test('47至50轮输出与已保存草稿联动，切换栏目后可检索和保存核查记录', async()=>{
  const ht=()=>{
    const nodes=new Map();
    return {innerHTML:'',isConnected:true,querySelector(k){if(!nodes.has(k))nodes.set(k,{value:'',classList:{toggle(){}}});return nodes.get(k)},querySelectorAll:()=>[]};
  };
  const holder=ht(),items={},results={},files=[];
  const fake={...ctxFor(results),publish:(i,o)=>results[i]={...o,stale:false,savedAt:'2026-12-15T10:00:00Z'},category:4,
    get:i=>items[i]||null,set:(i,o)=>items[i]=o,research:async()=>env,link:(n,t)=>'<a href="#load/lab/'+n+'">'+t+'</a>',csv:(name,rows)=>files.push({name,rows})};
  const button=(k,b={})=>holder.onclick({target:{closest:()=>({dataset:{gov:k},...b})}});
  const set=(key,v)=>holder.querySelector('[data-gov-field="'+key+'"]').value=v;
  const page=async n=>G.mount(holder,{...fake,round:n});
  await page(47);assert.ok(holder.innerHTML.includes('单月电量与累计差分核对'));assert.ok(results[47].source);
  button('auditCSV');assert.ok(files[0].rows.length>100);
  await page(48);assert.ok(holder.querySelector('[data-gov-results]').innerHTML.includes('广东气电'));
  set('search','广东');holder.oninput({target:{dataset:{govField:'search'}}});button('index');assert.equal(files.at(-1).rows.length,2);
  await page(49);assert.ok(holder.innerHTML.includes('第 47 轮'));
  set('title','测试简报');set('title47','月表');set('body47','已核对');holder.querySelector('[data-gov-check="47"]').checked=true;
  button('save');assert.equal(items[49].title,'测试简报');
  button('preview');assert.ok(holder.querySelector('[data-gov-preview]').innerHTML.includes('已核对'));
  button('metrics');assert.equal(files.at(-1).rows[1][0],47);
  await page(50);assert.ok(holder.innerHTML.includes('本地研究版核对清单'));
  set('outbuild','pass');set('whobuild','试验者');set('daybuild','2020-01-01');set('proofbuild','示例核对单');
  button('log-build',{closest:()=>null});assert.equal(items[50].build.outcome,'pass');
  button('report');assert.ok(files.at(-1).rows.some(row=>row.includes('试验者')));
});
