// 首页、业务索引和原功能清单的交互。本组检查不连接外部服务。
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const records=require('../lab-records'),G=require('../stage-governance');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8').replace(/^\uFEFF/,'');
const pages=read('docs/branch1-pages.csv').trim().split(/\r?\n/).slice(1,51).map(line=>{
  const [group,section,title,page,href,description]=line.slice(1,-1).split('","');
  return {group,section,title,page,href,description};
});
const fixtures=()=>{
  const listeners={};
  const shell={LabRoundRecords:records,LabIntelData:{energy:{sync:{sources:[{status:'error'}]}},provinces:{}},
    document:{addEventListener:(k,fn)=>listeners[k]=fn},location:{hash:'#overview'}};
  shell.window=shell;
  vm.runInNewContext(read('dashboard.js').split('})();')[0]+'})();',shell);
  vm.runInNewContext(read('page-directory.js'),shell);
  vm.runInNewContext(read('lab-workbench.js'),shell);
  return {shell,listeners,home:shell.LabTopics.panel()};
};
const routes=s=>[...s.matchAll(/href="([^"]+)"/g)].map(x=>x[1]);

test('首页原栏目、研究路径、专题链接和月度更新入口保持可用',()=>{
  const {home,shell}=fixtures(),href=routes(home);
  assert.equal(href.length,new Set(href).size);
  for(const x of shell.LabTopics.sections.flatMap(s=>s.links.map(([key])=>'#'+key)))assert.ok(href.includes(x),x);
  for(const n of [30,37,39,43,44,47,48,49,53,57,61,67,68,69,70])assert.ok(href.includes('#load/lab/'+n));
  for(const n of [1,2,3,4,5,6,7,8])assert.ok(href.includes('#load/lab/48/'+n));
  for(const x of ['#directory','#data/updates','#load/scenarios','#load/updates','#load/tracking/execution','#load/risk/repair'])assert.ok(href.includes(x));
  assert.match(home,/data-rr-home/);assert.match(home,/量价来源待核 1 项/);
  const base=shell.LabDirectory.base(shell.LabTopics.sections,k=>k);
  assert.deepEqual(Array.from(base,x=>x.href),pages.map(x=>x.href));
});

test('检索留在页内，传递空格和特殊字符，其他表单提交不受影响',()=>{
  const {shell,listeners}=fixtures();
  const q='广东 燃料 #1&<1/2?';
  let prevented=false;
  const submit=id=>listeners.submit({target:{id,querySelector:()=>({value:q})},preventDefault(){prevented=true}});
  submit('other');assert.equal(prevented,false);
  submit('lr-lookup');assert.ok(prevented);
  assert.equal(shell.location.hash.replace(/^#/,''),'load/lab/48/0?q='+encodeURIComponent(q));
  const parsed=shell.LabWorkbench.parse(shell.location.hash);
  assert.equal(parsed.query,q);assert.equal(parsed.category,0);assert.equal(parsed.current.round,48);
});

test('全角、同义词、轮次、地址和栏目交叉过滤',()=>{
  const list=G.catalog(pages,records.rounds);
  const has=(query,route,category=0)=>G.filterCatalog(list,category,query).some(x=>x.href===route);
  assert.ok(has('ＧＤＰ 归因','#load/lab/63',2));
  assert.ok(has('第 ５９ 轮','#load/lab/59',5));
  assert.ok(has('数据中心 增量','#load/lab/64',2));
  assert.ok(has('省间 互济','#load/lab/61',5));assert.ok(has('省间 互济','#load/lab/65',6));
  assert.ok(has('广东、燃料','#tools/fuel',4));assert.ok(!has('电煤','#tools/fuel',4));
  assert.ok(has('#load/lab/48','#load/lab/48',8));assert.ok(!has('#load/lab/48','#load/lab/48',4));
});

async function directory(query='',category=0){
  const cache=new Map(),s={events:[],hits:[],csv:null};
  const node=k=>({value:'',dataset:{},setAttribute(n,v){this[n]=v},classList:{toggle(){}},
    querySelector:()=>null,querySelectorAll:()=>s.hits,click(){s.events.push('open '+k)},focus(){s.events.push('focus '+k)}});
  const host=s.host={isConnected:true,querySelector(k){if(!cache.has(k))cache.set(k,node(k));return cache.get(k)},querySelectorAll:()=>[]};
  const results=host.querySelector('[data-gov-results]');
  Object.defineProperty(results,'innerHTML',{set(html){
    s.html=html;s.hits=[...html.matchAll(/data-lr-hit href="([^"]+)"/g)].map(x=>node(x[1]));
  }});
  s.action=(gov,item)=>host.onclick({target:{closest:()=>({dataset:{gov,item}})}});
  s.field=host.querySelector('[data-gov-field="search"]');s.field.dataset.govField='search';
  s.type=v=>{s.field.value=v;host.oninput({target:s.field})};
  s.key=(key,target=s.field,other={})=>host.querySelector('[data-lr-browse]').onkeydown({key,target,preventDefault(){},...other});
  await G.mount(host,{pages,rounds:records.rounds,round:48,query,category,csv:(name,rows)=>s.csv=rows});
  return s;
}
test('第48轮键盘移动、输入法、空结果、选择链接与导出清单一致',async()=>{
  const s=await directory('第 59 轮',5);
  assert.equal(s.hits.length,1);
  s.key('Enter',s.field,{isComposing:true});assert.equal(s.events.length,0);
  s.key('Enter');s.key('ArrowDown');s.key('ArrowUp',s.hits[0]);
  assert.equal(s.events[0],'open #load/lab/59');assert.equal(s.events[1],'focus #load/lab/59');
  assert.match(s.events[2],/search/);
  s.action('group',4);assert.equal(s.hits.length,0);assert.match(s.html,/在全部栏目查看/);
  s.action('widen');assert.equal(s.hits.length,1);s.action('index');
  assert.equal(s.csv.length,2);assert.equal(s.csv[1][4],'#load/lab/59');
  s.type('"><img src=x onerror=alert(1)>');assert.doesNotMatch(s.html,/<img/);
  assert.equal(s.host.querySelector('[data-gov="index"]').disabled,true);
  const href=s.host.querySelector('[data-lr-filter-link]').href;assert.match(href,/^#load\/lab\/48\/0\?q=/);
  assert.doesNotMatch(href,/[<>"]/);
  s.key('Escape');assert.equal(s.hits.length,pages.length+records.rounds.length);
  s.action('all');assert.equal(s.field.value,'');
});

test('原功能与页面索引仍可多词筛选、重置及跳转业务索引',()=>{
  const {shell}=fixtures(),map=new Map();
  const mount={querySelector(k){
    if(!map.has(k))map.set(k,{value:'',focus(){},setAttribute(n,v){this[n]=v},addEventListener(name,fn){this[name]=fn}});
    return map.get(k);
  },querySelectorAll:()=>[]};
  shell.LabDirectory.render(mount,shell.LabTopics.sections,k=>k);
  const field=mount.querySelector('input[type="search"]'),results=mount.querySelector('#page-results');
  const all=new Set(routes(results.innerHTML));
  for(const page of pages)assert.ok(all.has(page.href),page.href);
  for(const item of records.rounds)assert.ok(all.has('#load/lab/'+item.round));
  assert.ok(all.has('#hotspot/daily')&&all.has('#hotspot/review')&&all.has('#data/sources-nav'));
  assert.equal(all.size,shell.LabDirectory.registry().length);
  field.value='第 63 轮 归因';field.input();
  assert.deepEqual([...new Set(routes(results.innerHTML))],['#load/lab/63']);
  assert.equal(mount.querySelector('[data-business]').href,'#load/lab/48/0?q='+encodeURIComponent(field.value));
  mount.querySelector('[data-clear]').click();
  assert.equal(field.value,'');assert.equal(new Set(routes(results.innerHTML)).size,all.size);
});
