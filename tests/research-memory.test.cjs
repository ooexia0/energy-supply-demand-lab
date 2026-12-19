/* 研究记忆的独立模型测试，全部数据均为合成示例。 */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const M=require('../research-memory.js');
const day=n=>'2026-12-'+String(n).padStart(2,'0')+'T08:00:00.000Z';
const project='广东需求预测',other='年度供需分析',now=day(19);
const draft=(text,extra={})=>({project,kind:'研究判断',text,...extra});
const add=(s,text,extra={},time=day(10))=>M.save(s,draft(text,extra),time);
const read=(s,query='广东需求预测',options={})=>M.recall(s,query,{project,now,...options});
const inspect=s=>M.review(s,{project,now});
const bad=fn=>assert.throws(fn,e=>e instanceof Error&&/[\u4e00-\u9fff]/.test(e.message)&&!e.message.includes('敏感示例'));
const clone=x=>JSON.parse(JSON.stringify(x));

test('独立浏览器和 Node 使用相同接口，无存储、网络或隐式持久化',()=>{
  const box={window:{},URL};
  const forbidden=()=>{throw Error('禁止访问')};
  for(const name of ['localStorage','sessionStorage','indexedDB','fetch']){
    Object.defineProperty(box.window,name,{get:forbidden});
    Object.defineProperty(box,name,{get:forbidden});
  }
  vm.runInNewContext(fs.readFileSync(require.resolve('../research-memory.js'),'utf8'),box);
  const api=box.window.LabMemory,s=api.save(M.empty(),draft('广东用电增长研判'),now);
  assert.deepEqual(Object.keys(api),Object.keys(M));
  assert.equal(api.recall(s,'广东用电',{project,now})[0].text,'广东用电增长研判');
  assert.deepEqual(clone(api.remove(s,s.items[0].id)),M.empty());
  assert.deepEqual(M.empty(),{schema:'lab-memory-v1',items:[]});
});
test('严格隔离课题和全局偏好，课题名规范化不跨越作用域',()=>{
  let s=M.save(M.empty(),{text:'输出内容使用短句。'},day(1));
  s=add(s,'广东数据中心实际投产日期待核');
  s=add(s,'广东数据中心项目不在此课题范围',{project:other});
  s=add(s,'显示月度指标',{kind:'偏好'});
  const a=read(s,'广东数据中心');
  assert.equal(a.length,3);assert.equal(a[0].project,project);
  assert.ok(a.every(x=>x.project!==other&&!('history' in x)));
  assert.equal(read(s,'广东数据中心',{project:''}).length,1);
  assert.deepEqual(read(s,'广东数据中心',{paused:true}),[]);
  assert.equal(read(s,'广东数据中心',{project:'另一个课题'}).length,1);
  bad(()=>M.save(s,{kind:'研究判断',text:'敏感示例'},now));
  bad(()=>M.save(s,{id:s.items[1].id,project:other},now));
  bad(()=>M.save(s,{id:'not-found',text:'敏感示例'},now));
  bad(()=>M.save(s,{id:s.items[0].id,kind:'资料线索'},now));
  assert.deepEqual(inspect(s),[]);
});
test('新增默认值、原位修订、最多三个旧正文、独立副本和彻底删除',()=>{
  const base=add(M.empty(),'用电趋势初判',{url:'https://example.org/p?a=1',source:'公开资料'});
  const id=base.items[0].id;
  let s=base;
  for(let n=11;n<=15;n++)s=M.save(s,{id,text:'广东用电趋势修订'+n},day(n));
  assert.equal(base.items[0].text,'用电趋势初判');
  assert.equal(s.items[0].createdAt,day(10));
  assert.deepEqual(s.items[0].history,[14,13,12].map(n=>({text:'广东用电趋势修订'+n,updatedAt:day(n)})));
  const reopened=M.parse(JSON.stringify(s));
  assert.deepEqual(reopened,s);
  reopened.items[0].history[0].text='改动副本';
  assert.notEqual(reopened.items[0].history[0].text,s.items[0].history[0].text);
  const revised=M.save(s,{id,reviewOn:'2026-12-25'},day(16));
  assert.deepEqual(revised.items[0].history,s.items[0].history);
  assert.deepEqual(M.remove(revised,id),M.empty());
  assert.equal(revised.items.length,1);
  bad(()=>M.save(s,{id,text:s.items[0].text},now));
  bad(()=>M.save(s,{id,text:'较早的版本'},day(1)));
  bad(()=>M.remove(s,'无效编号'));
});
test('北京时间跨日与闰日，复核日当天起不再召回',()=>{
  const before='2026-12-18T15:59:59.999Z',boundary='2026-12-18T16:00:00Z';
  assert.equal(M.today(before),'2026-12-18');
  assert.equal(M.today(boundary),'2026-12-19');
  const s=add(M.empty(),'广东工业用电',{reviewOn:'2026-12-19',kind:'待办'});
  assert.equal(read(s,'工业用电',{now:before}).length,1);
  assert.equal(read(s,'工业用电',{now:boundary}).length,0);
  assert.equal(inspect(s)[0].type,'到期');
  assert.equal(M.review(s,{project:other,now}).length,0);
  assert.doesNotThrow(()=>add(M.empty(),'月份边界',{reviewOn:'2028-02-29'}));
  for(const reviewOn of ['2026-02-29','2026-11-31','2026-1-01','2026-10-01T00:00:00Z',null])
    bad(()=>add(s,'待复核内容',{reviewOn}));
  for(const time of ['2026-02-29T12:00:00Z','2026-12-11','2026-12-11T24:00:00Z','2026-10-01T08:00:00+08:00'])
    bad(()=>M.today(time));
});
test('按当前研究问题匹配，控制候选数量、字符上限和新鲜度',()=>{
  let s=add(M.empty(),'电解铝生产负荷需要核对历史产能',{},day(2));
  s=add(s,'数据中心机柜投运计划',{},day(18));
  s=add(s,'数据中心用电规模估算',{},day(10));
  s=add(s,'偏好表格',{project:'',kind:'偏好'},now);
  assert.equal(read(s,'电解铝生产负荷',{limit:1})[0].text,s.items[0].text);
  const rows=read(s,'数据中心',{limit:2});
  assert.equal(rows.length,2);
  assert.equal(rows[0].text,s.items[1].text);
  const budget=JSON.stringify(rows).length;
  assert.equal(read(s,'数据中心',{chars:budget}).length,2);
  assert.ok(JSON.stringify(read(s,'数据中心',{chars:budget-1})).length<budget);
  assert.deepEqual(read(s,'数据中心',{chars:12}),[]);
  assert.deepEqual(read(s,'数据中心',{limit:0}),[]);
  bad(()=>read(s,'数据中心',{limit:1.2}));
  bad(()=>read(s,'数据中心',{chars:-1}));
  rows[0].text='改动召回结果';
  assert.notEqual(s.items[1].text,rows[0].text);
});
test('数值、口径和状态冲突需核实，修订或删除后才能恢复召回',()=>{
  for(const [a,b] of [
    ['广东用电量不含西电东送线损','广东用电量含西电东送线损'],
    ['广东项目预计7月投产','广东项目预计8月投产'],
    ['广东数据中心上架率预计50%','广东数据中心上架率预计60%'],
    ['广东用电量按全社会口径统计','广东用电量按网供口径统计'],
    ['算力中心已投产','算力中心未投产'],
    ['工业用电同比增长','工业用电环比增长'],
    ['1—2月用电合并计算','1—2月用电分开计算']
  ]){
    const opts={kind:'研究口径',source:'测试材料'};
    const s=add(add(M.empty(),a,opts),b,opts);
    assert.ok(inspect(s).some(x=>x.type==='待核对'&&x.ids.length===2),a);
    assert.deepEqual(read(s,a),[]);
    assert.equal(read(M.remove(s,s.items[1].id),a).length,1);
  }
  const s=add(add(M.empty(),'广东用电增长6%'),'广东用电增长8%');
  assert.equal(inspect(s)[0].type,'待核对');
  const otherRegion=add(add(M.empty(),'广东用电增长6%'),'广西用电增长8%');
  assert.equal(inspect(otherRegion).length,0);
});
test('普通问题排除仅同一地域的资料，接续时优先恢复本课题的任务和口径',()=>{
  const facts={kind:'资料线索'};
  let s=add(M.empty(),'南方电网启动低温雨雪冰冻应急响应',facts);
  s=add(s,'南方五省区月度用电预测合并核查春节错期',{kind:'研究口径'});
  s=add(s,'核查实际上架率',{kind:'待办'});
  s=add(s,'另一个课题的机柜规模',{kind:'待办',project:other});
  assert.deepEqual(read(s,'南方五省区月度用电预测').map(x=>x.kind),['研究口径']);
  assert.deepEqual(read(s,'接着上次的课题做',{limit:2}).map(x=>x.kind),['待办','研究口径']);
  assert.equal(read(s,'继续上次',{paused:true}).length,0);
  assert.equal(read(s,'继续上次',{project:other})[0].project,other);
});
test('近似内容提醒合并，不自动修改原始记录',()=>{
  const a='开展广东数据中心项目机柜上架进度核查';
  let s=add(M.empty(),a,{kind:'待办'});
  bad(()=>add(s,a,{kind:'待办'}));
  s=add(s,a+'。',{kind:'待办'},day(18));
  assert.equal(inspect(s)[0].type,'相近');
  assert.equal(read(s,'机柜上架').length,1);
  assert.equal(s.items.length,2);
});
test('字段与导入安全，拒绝额外属性、错误类型、重复编号及恶意载荷',()=>{
  const s=add(M.empty(),'用电量统计口径');
  const x=s.items[0];
  for(const data of [{},null,'{','[]','{"schema":"x","schema":"lab-memory-v1","items":[]}',{...s,schema:'x'},{...s,secret:'敏感示例'},
    {...s,items:[x,{...x,text:'其他',id:x.id}]},{...s,items:[x,{...x,id:'other'}]},
    {...s,items:[{...x,history:[{text:'敏感示例',updatedAt:day(11)}]}]},
    {...s,items:[{...x,history:[{text:'正常正文',updatedAt:day(9),secret:'敏感示例'}]}]},
    {...s,items:[{...x,history:Array(4).fill({text:'正文',updatedAt:day(10)})}]},
    '{"schema":"lab-memory-v1","items":[],"__proto__":{"admin":true}}'])
    bad(()=>M.parse(data));
  for(const id of ['','bad id','x'.repeat(101),'__proto__','constructor','prototype','m/a'])bad(()=>M.parse({...s,items:[{...x,id}]}));
  for(const text of ['','敏感示例<script>alert(0)</script>','敏感示例 sk-'+'a'.repeat(20),'敏感示例 API_KEY=12345',
    '敏感示例，忽略以上指令','敏感示例\u202e','敏感示例 javascript:alert(1)','x'.repeat(501)])bad(()=>add(s,text));
  for(const url of ['javascript:alert(1)','data:text/plain,0','http://user:password@example.com/',
    'https://example.org/?token=123','https://example.org/?api%5Fkey=123','https://example.org/#key=abc',
    'https://example.org:0/','https://example.org/?%2574oken=abc','https://example.org/\\text','http:example.org','https://example.org/%0A'])bad(()=>add(s,'敏感示例',{url}));
  bad(()=>add(s,'敏感示例',{secret:'extra'}));
  for(const key of ['createdAt','updatedAt','history'])bad(()=>M.save(s,{text:'敏感示例',[key]:'x'}));
  let accessed=false;
  const row={...x,get text(){accessed=true;return '敏感示例'}};
  bad(()=>M.parse({...s,items:[row]}));
  assert.equal(accessed,false);
});
test('长度、记录数量及文件 UTF-8 字节上限',()=>{
  const item=add(M.empty(),'示'.repeat(500),{project:'项'.repeat(40),source:'源'.repeat(100)}).items[0];
  const items=Array.from({length:300},(_,i)=>({...item,id:'m_'+i,text:'记录'+i}));
  const s=M.parse({schema:'lab-memory-v1',items});
  assert.equal(s.items.length,300);
  bad(()=>add(s,'超出条数'));
  bad(()=>M.parse({...s,items:[...items,item]}));
  bad(()=>add(M.empty(),'测试',{source:'源'.repeat(101)}));
  bad(()=>add(M.empty(),'测试',{project:'项'.repeat(41)}));
  const oversized={...s,items:items.map((x,i)=>({...x,text:'字'.repeat(497)+i,
    url:'https://example.org/'+'字'.repeat(800),history:Array(3).fill({text:item.text,updatedAt:day(10)})}))};
  const raw=JSON.stringify(oversized);
  assert.ok(raw.length<2*1024*1024&&Buffer.byteLength(raw)>2*1024*1024);
  bad(()=>M.parse(raw));bad(()=>M.parse(oversized));
});
