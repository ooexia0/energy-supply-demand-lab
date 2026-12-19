'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {snapshot,filtered,csv}=require('../tracking-projects.js');

const source=(published,title='已披露资料')=>({published,title,url:'https://example.org/record'});
const event=(id,published,status,extra={})=>({
  id,published,status,type:status,summary:status,sources:[source(published)],...extra
});
const data={asOf:'2026-12-19',projects:[
  {id:'a',region:'hn',city:'儋州',name:'甲厂',industry:'化工',aliases:['新别名'],reviewOn:'2026-12-19',
    next:'当前才知道的待核事项',scope:'全厂',planning:'当前规划建议',forecast:'当前预测建议',events:[
      event('a1','2026-06-27','检修',{planned:'2026-06-28',sources:[source('2026-06-27'),source('2026-11-14','后续报道')]}),
      event('a2','2026-10-10','延期',{date:'2026-06-28'}),
      event('a3','2026-11-14','复产'),
      event('a4',null,'核查',{summary:'未注明日期的记录'})]},
  {id:'b',region:'gd',city:'广州',name:'乙园区',industry:'算力',reviewOn:'2027-02-01',
    events:[event('b1','2026-09-07','计划',{planned:'2027-02'})]},
  {id:'c',region:'yn',city:'玉溪',name:'丙厂',industry:'钢铁',events:[
    event('c1','2026-10-14','退出',{date:'2025-12'})]}
]};

test('以披露日回看，防止实际发生较早的事后信息及当前复核意见混入',()=>{
  const initial=JSON.stringify(data);
  const view=snapshot(data,{},'2026-10-10');
  const {rows}=filtered(view,{region:'hn'});
  assert.deepEqual(rows[0].events.map(e=>e.id),['a2','a1']);
  assert.equal(rows[0].events[1].sources.length,1);
  assert.equal(rows[0].events[1].planned,'2026-06-28');
  assert.equal(filtered(view,{search:'新别名'}).rows.length,0);
  assert.equal(filtered(view,{type:'退出'}).rows.length,0);
  assert.doesNotMatch(csv(view,rows),/后续报道|当前|复产|未注明日期/);
  assert.equal(JSON.stringify(data),initial);
  assert.equal(snapshot(data,{},'2025-12-31').projects.length,0);
  assert.throws(()=>snapshot(data,{},'2026-02-30'));
  assert.throws(()=>snapshot(data,{},'2027-01-01'));
});
test('未知日期单列在已披露事件后，筛选地域、行业、类型和关键字保留事件全貌',()=>{
  const view=snapshot(data);
  const found=filtered(view,{region:'hn',industry:'化工',type:'检修',search:'儋州 甲厂'});
  assert.equal(found.counts.hn,1);
  assert.equal(found.rows[0].events[0].type,'复产');
  assert.equal(found.rows[0].events.at(-1).published,'');
  assert.deepEqual(found.rows[0].matches.map(e=>e.id),['a1']);
  assert.equal(filtered(view,{region:'yn',search:'2025-12'}).rows[0].id,'c');
  assert.doesNotMatch(csv(view,found.rows),/a2|a3|a4/);
});
test('同一披露日多个事件，按原表顺序展示最后的实际进度，历史原表不变',()=>{
  const d=structuredClone(data);
  const p=d.projects.find(x=>x.id==='c');
  p.events.push(event('c2','2026-10-14','拆除',{date:'2026-05'}));
  const row=filtered(snapshot(d),{region:'yn'}).rows[0];
  assert.deepEqual(row.events.map(e=>e.id),['c2','c1']);
  assert.deepEqual(p.events.map(e=>e.id),['c1','c2']);
});
test('到期只提示复核，日期到达后仍为计划，候选不生成正式事件',()=>{
  assert.deepEqual(filtered(snapshot(data),{due:true}).rows.map(p=>p.id),['a']);
  const view=snapshot(data,{asOf:'2027-02-10',candidates:[{projectId:'b',type:'投产'}]});
  const row=filtered(view,{due:true,region:'gd'}).rows[0];
  assert.equal(row.events.length,1);
  assert.equal(row.events[0].type,'计划');
  assert.equal(row.events[0].date,undefined);
});
test('无指定复核日，按最新计划月份的首日提醒。后续有实绩时取消原计划提醒',()=>{
  const d=structuredClone(data),p=d.projects.find(item=>item.id==='b');
  p.reviewOn=null;
  const items=()=>filtered(snapshot(d,{asOf:'2027-02-01'}),{region:'gd',due:true}).rows;
  assert.equal(items()[0].reviewOn,'2027-02-01');
  p.events.push(event('b2','2027-02-01','投产'));
  assert.equal(items().length,0);
});
test('导出保留月度精度、中文和引号，并防止公式与不安全链接写入表格',()=>{
  const view=snapshot(data);
  const {rows}=filtered(view,{region:'yn'});
  rows[0].name=' +SUM(A1:A5)';
  rows[0].matches[0].summary='=X,"Y"';
  rows[0].matches[0].sources=[{title:'@ATTACK',url:'javascript:alert(1)'}];
  const result=csv(view,rows);
  assert.ok(result.startsWith('\uFEFF'));
  assert.ok(result.includes('2025-12'));
  assert.ok(result.includes("' +SUM(A1:A5)"));
  assert.ok(result.includes('=X,""Y""'));
  assert.match(result,/"'@ATTACK/);
  assert.doesNotMatch(result,/javascript:/);
});
