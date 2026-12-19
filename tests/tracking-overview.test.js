/* 日期比较、二次报道、提醒到期和供需边界。 */
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {changes,reviewPlan,focusItems,day}=require('../dynamic-tracking.js');
const data=require('../data/tracking/projects.json');
const review=require('../data/tracking/candidates.json');

test('贵安土建验收后的重复报道只补来源，跨期只记一次事件',()=>{
  const find=(after,until)=>changes(data,after,until)
    .filter(x=>x.p.id==='gz-telecom'&&x.e.date==='2026-09-20');
  assert.equal(find('2026-09-21','2026-09-21').length,0);
  const first=find('2026-09-21','2026-10-31');
  assert.equal(first.length,1);
  assert.equal(first[0].extra,false);
  assert.equal(first[0].sources.length,1);
  const next=find('2026-11-30','2026-12-01');
  assert.equal(next.length,1);
  assert.equal(next[0].extra,true);
  assert.equal(next[0].published,'2026-12-01');
  const all=find('2026-09-21','2026-12-01');
  assert.equal(all.length,1);
  assert.equal(all[0].sources.length,2);
});

test('发生和披露分开，公告没有明确的日期不得外推',()=>{
  const rows=changes(data,'2026-10-10','2026-11-14').filter(x=>x.p.id==='hn-kaimeite');
  assert.equal(rows.length,1);
  assert.equal(rows[0].e.type,'复产');
  assert.equal(rows[0].e.date,null);
  assert.equal(rows[0].previous.type,'延期');
  assert.equal(changes(data,'2026-10-11','2026-10-13').filter(x=>x.p.id==='yn-muguang').length,0);
  assert.ok(day('2028-02-29'));assert.ok(!day('2027-02-29'));
});

test('到期提醒不会修改项目状态，按月计划以月初提醒且不改变原始精度',()=>{
  const project={id:'sample',events:[{type:'计划',planned:'2027-02'}]};
  const input={asOf:'2026-12-19',projects:[project]};
  const order=reviewPlan(input,{},'2027-02-01');
  assert.equal(order[0].due,true);assert.equal(order[0].date,'2027-02-01');
  assert.deepEqual(project.events,[{type:'计划',planned:'2027-02'}]);
  const plan=reviewPlan(data,review,review.asOf);
  assert.equal(plan.length,review.reviews.length);
  assert.deepEqual(plan.filter(x=>x.due).map(r=>r.p.id),review.reviews.filter(x=>x.due).map(r=>r.projectId));
});

test('电源工程与市场分栏检索，不改原始动态字段',()=>{
  const items=[{title:'电厂机组退役',topics:['电力工程']},{title:'交易方案',topics:['政策','电力市场']},
    {title:'企业产线增产',topics:['电力供需']}];
  const digest={days:[{date:'2026-12-11',items}]},copy=JSON.stringify(digest);
  assert.deepEqual(focusItems(digest,'supply').map(x=>x.item.title),['电厂机组退役']);
  assert.deepEqual(focusItems(digest,'market').map(x=>x.item.title),['交易方案']);
  assert.equal(copy,JSON.stringify(digest));
});
