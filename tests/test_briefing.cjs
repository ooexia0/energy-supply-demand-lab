'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const read = f => fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const data = f => JSON.parse(read('data/'+f+'.json'));
const window = {};
vm.runInNewContext(read('briefing.js'), {window});
const {sheet} = window.LabBriefing;
const short = data('short-term/short-term-reports').reports;
const monthly = data('briefs/monthly-power-econ-briefs').briefs;
const weekly = data('briefs/weekly-reference-briefs').briefs;
const special = data('briefs/special-research-reports').briefs;
const trends = data('trends/domain-trends').cards;
const south = JSON.parse(read('data/snapshot.js').split(/;\r?\n/)[0].split('window.LabIntelData=')[1]).southMonthly;
function check(type, issue) {
  const h = sheet(type,issue);
  assert.match(h,/data-briefing=/);
  assert.match(h,/待.*核/);
  assert.match(h,/data-brief-limit/);
  assert.match(h,/data-brief-sources/);
  assert.match(h,/<a href=/);
  assert.doesNotMatch(h,/资料不足，暂停|NaN|undefined|null|Infinity|已审定|审核通过/);
  return h;
}
test('all selected issues, including short reports and all 49 trend cards, carry evidence and limits',()=>{
  for (const [type,issues] of Object.entries({short,monthly,weekly,special,trend:trends,south:[south]})) {
    for (const b of issues) {
      const h=check(type,b);
      assert.ok(h.includes(b.cardId || b.briefId || b.id || b.period),type);
    }
  }
});
test('monthly pull uses signed rows, not growth rates; swapped audit periods or missing values suppress the summary',()=>{
  const b=structuredClone(monthly.find(x=>x.targetMonth==='2026-10'));
  const h=check('monthly',b);
  for(const v of ['8,709','89,442','1.6%','3.7%','−0.86','+1.19','2026-11-23']) assert.ok(h.includes(v),v);
  assert.equal((h.match(/data-brief-bar/g)||[]).length,4);
  const copy=structuredClone(b);copy.numericAudit.checks[0].periodId='2026-09';
  for(const bad of [copy,{...b,sources:[]},{...b,briefId:'BRIEF-ECON-2026-09'}]) assert.doesNotMatch(sheet('monthly',bad),/data-brief-bar|8,709/);
  b.sections[1].sectorPullTable.find(x=>x.id==='residential').pullPp=null;
  assert.doesNotMatch(sheet('monthly',b),/data-brief-bar|−0.86/);
});
test('annual benchmark is recalculated only with four same-scope endpoints, separate from the cumulative pilot',()=>{
  const t=structuredClone(trends.find(x=>x.cardId==='TREND-CHN-DEMAND'));
  const h=check('trend',t);
  for(const v of ['6.63%','6.66%','0.034','13,056','103,682','基本同步']) assert.ok(h.includes(v),v);
  assert.equal((h.match(/<a href=/g)||[]).length,4);
  t.regionalComparison.observations[0].year=2021;
  assert.doesNotMatch(sheet('trend',t),/6.63%|基本同步/);
  const pilot=check('south',south);assert.match(pilot,/3\.1个百分/);assert.match(pilot,/0\.0198/);assert.doesNotMatch(pilot,/6.63%/);
  const jp=check('trend',trends.find(c=>c.cardId==='TREND-JPN-ENERGY'));
  assert.match(jp,/撤去一次能源消费量预测点值/);assert.doesNotMatch(jp,/4,500/);
});
test('short-term: variable scope, missing observations, revisions, and different dates are not forced onto one scale',()=>{
  const render=id=>check('short',short.find(x=>x.id===id));
  assert.match(render('ST-CSG-02'),/经营区.*6.8%.*全国.*3.7%/s);
  assert.match(render('ST-GD-03'),/633.24.*729.07/s);
  assert.match(render('ST-YN-05'),/累计差分.*266\.12/s);
  assert.match(render('ST-GZ-06'),/缺.*直接记录/);
  assert.doesNotMatch(render('ST-INTL-10'),/data-brief-bar/);
  const b=structuredClone(short[1]);b.keyMetrics[0].periodId='2026-10';
  assert.doesNotMatch(sheet('short',b),/data-brief-bar|3.1个百分点/);
});
test('national planning: no assumed installed capacity, local tariffs, or mixed-scope targets',()=>{
  const plan=structuredClone(trends.find(x=>x.cardId==='TREND-CHN-PLANNING'));
  const h=check('trend',plan);
  assert.match(h,/预期提高80%/);assert.match(h,/不能据此推算实际并网/);assert.match(h,/专栏1第8项/);
  assert.equal((h.match(/<a href=/g)||[]).length,4);
  plan.computedAnchors[0].unit='亿千瓦时';assert.doesNotMatch(sheet('trend',plan),/提高80%/);
});
test('weekly history and scope are never inferred from the date or empty arrays',()=>{
  const a=weekly.find(x=>x.historyStatus==='snapshot'),b=weekly.find(x=>x.historyStatus==='incomplete');
  assert.match(check('weekly',a),/c413591b/);
  const h=check('weekly',b);assert.match(h,/不完整/);assert.doesNotMatch(h,/c413591b|18.6|22.4|0项/);
  const bad=structuredClone(a);bad.curatedDynamics[0].sourceDate='2100-01-01';
  assert.match(sheet('weekly',bad),/资料不足，暂停/);
  assert.match(sheet('weekly',{...a,sourceVersion:''}),/资料不足，暂停/);
});
test('sector swaps, an inflated provincial count and a changed ranking must stop the chart',()=>{
  const b=structuredClone(monthly.find(x=>x.targetMonth==='2026-10'));
  const rows=b.sections[1].sectorPullTable;
  const x=rows.find(r=>r.id==='secondary'), y=rows.find(r=>r.id==='residential');
  [x.pullPp,y.pullPp]=[y.pullPp,x.pullPp];
  assert.match(sheet('monthly',b),/资料不足，暂停/);
  assert.match(sheet('south',{...south,coverage:5}),/资料不足，暂停/);
  const changed=structuredClone(south);changed.region.sectors[0].yoy=10.1;
  assert.match(sheet('south',changed),/资料不足，暂停/);
});
test('a chart cannot inherit a different province, source or month from a summary',()=>{
  for(const [id,field,value] of [['ST-GD-03','scope','广西'],['ST-GD-03','periodId','2026-01_10'],
    ['ST-CSG-02','sourceIds',['nea']],['ST-HN-07','kind','derived']]) {
    const b=structuredClone(short.find(t=>t.id===id));b.keyMetrics[0][field]=value;
    assert.match(sheet('short',b),/资料不足，暂停/,id+field);
  }
});
test('weekly count does not include off-window views, missing sources or a later original',()=>{
  const issue=weekly.find(x=>x.historyStatus==='snapshot');
  for(const mutate of [b=>b.pressAndAgencyViews[0].date='2026-12-11',b=>b.pressAndAgencyViews[0].url='',
    b=>b.curatedDynamics.at(-1).sourceDate='2026-12-10', b=>b.windowStart='2026-12-00',
    b=>b.compiledDate='2026-12-09', b=>b.briefId='WEEKLY-2026-W49']) {
    const b=structuredClone(issue);mutate(b);assert.match(sheet('weekly',b),/资料不足，暂停/,String(mutate));
  }
  const one=check('weekly',{...issue,curatedDynamics:issue.curatedDynamics.slice(0,1)});
  assert.doesNotMatch(one,/以下两条/);
});
test('no summaries of missing reports, untrusted markup or links; zero remains a valid observation',()=>{
  for(const type of ['short','monthly','weekly','special','trend','south']) assert.equal(sheet(type,null),'');
  const b=structuredClone(short[2]);b.headlineJudgment='<img onerror=1>';b.keyMetrics[1].priorAmount=0;
  const h=check('short',b);assert.doesNotMatch(h,/<img onerror/);assert.match(h,/&lt;img/);assert.match(h,/>0(?:\.00)?</);
  b.evidenceSources.gen.url='javascript:alert(1)';assert.doesNotMatch(sheet('short',b),/javascript:|data-brief-bar/);
});

test('周报摘要不能仅凭签核字符串和姓名显示已完成复核',()=>{
  const issue=structuredClone(weekly.find(x=>x.historyStatus==='snapshot'));
  Object.assign(issue,{reviewStatus:'approved',reviewer:'资料编辑',preparedOn:'2026-12-11',reviewedOn:'2026-12-12',approvedSha256:'a'.repeat(64)});
  const html=sheet('weekly',issue);assert.doesNotMatch(html,/归档复核日期|通过审核|已签发/);assert.match(html,/复核|审签记录/);
});

test('五份审校稿与正文同版，错地区、原文变更、伪签发及附表改写均不沿用',()=>{
  const snap=JSON.parse(read('data/snapshot.js').split(/;\r?\n/)[0].split('window.LabIntelData=')[1]);
  const local={LabIntelData:snap}; vm.runInNewContext(read('briefing.js'),{window:local});
  const api=local.LabBriefing;
  assert.equal(typeof api.reading,'function');
  for(const [type,row,uid] of [['short',short[0],'ST-CN-01'],['short',short[1],'ST-CSG-02'],['short',short[2],'ST-GD-03'],['monthly',monthly.find(b=>b.targetMonth==='2026-10'),'BRIEF-ECON-2026-10'],['south',south,'SOUTH-2026-10']]){
    const note=api.reading(type,row);assert.equal(note?.id,uid);
    const h=api.sheet(type,row);assert.ok(h.includes(note.title)&&h.includes(note.takeaway)&&h.includes(note.limit));assert.match(h,/审校稿.*待.*核/);
    assert.match(api.analysis(note),/data-decision-table/);assert.ok(api.analysis(note).includes(note.action));
    const old=structuredClone(row);if(type==='south')old.region.yoy=8;else if(type==='monthly')old.sections[0].paragraphs[0]='变动';else old.sections[0].body='变动';
    assert.equal(api.reading(type,old),null);assert.doesNotMatch(api.sheet(type,old),/data-briefing=/);
    const copy=structuredClone(snap.decisionReadings[uid]);
    for(const kind of ['signature','title','table','cross','missing']){
      const a=structuredClone(copy);
      if(kind==='signature')a.reviewStatus='approved';if(kind==='title')a.title='已审定';if(kind==='table')a.rows[1][1]='33.33';if(kind==='cross')a.id='ST-YN-05';
      snap.decisionReadings[uid]=kind==='missing'?null:a;
      assert.equal(api.reading(type,row),null);assert.doesNotMatch(api.sheet(type,row),/data-briefing=/);
    }snap.decisionReadings[uid]=copy;
  }
  assert.equal(api.reading('short',short[3]),null);assert.doesNotMatch(api.sheet('short',short[3]),/审校稿/);
  assert.doesNotMatch(api.sheet('monthly',monthly.find(b=>b.targetMonth==='2026-09')),/审校稿/);
});
