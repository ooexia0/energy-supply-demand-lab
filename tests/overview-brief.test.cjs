const assert=require('node:assert/strict'),test=require('node:test');
const {prepare,filter,next}=require('../overview-brief');
const asOf='2026-12-19';
const item={id:'a',kind:'供需',title:'南方电网应对寒潮',region:'南方区域',date:asOf,published:asOf,
  fact:'开展覆冰监测。',attention:'核查晚峰负荷。',url:'https://example.org/primary',route:'#hotspot/daily'};
const policy={...item,id:'b',kind:'政策',title:'新办法征求意见',date:'2026-12-01',published:'2026-12-01'};
const due={...item,id:'c',kind:'复核',title:'某园区',date:'2026-12-22',reviewOn:'2026-12-22',route:'#hotspot/projects/yn-honghe'};
const input={version:1,asOf,method:'rules',items:[item,policy,due],ticker:['a','b','c']};
test('近期披露、近30日政策与未来复核分别计数，日期到达不能确认进展',()=>{
  const data=prepare(input);
  assert.equal(data.seven.length,1);assert.equal(data.pool.length,2);
  assert.deepEqual(filter(data,'review').map(t=>t.id),['c']);
  assert.equal(filter(data,'政策','南方 意见').length,1);
  assert.match(data.ticker.at(-1).title,/建议复核/);
});
test('模型只改变提炼和排序，不决定地区、日期和原文，也不允许虚构编号',()=>{
  const h={id:'b',title:'核对政策范围',fact:policy.fact,attention:'核对政策适用范围。',level:'重点',
    date:'2028-01-01',url:'https://example.net/forged',region:'不存在'};
  const data=prepare({...input,method:'deepseek',summary:{headline:'政策范围待核',highlights:[{...h,id:'bad'},h,h]}});
  assert.equal(data.ranked.length,1);assert.equal(data.ticker[0].id,'b');
  assert.equal(data.focus[0].url,policy.url);assert.equal(data.focus[0].date,policy.date);
  assert.equal(data.focus[0].region,policy.region);
});
test('本地规则版无模型总结，忽略未来披露、未知地址和重复事件',()=>{
  const bad=[{...item,date:'2026-12-20',id:'f'},{...item,id:'g',route:'javascript:alert(1)'},
    {...item,id:'h',kind:'待核线索'},{...item,id:'i',date:'2026-11-02'}];
  const result=prepare({...input,items:[item,...bad,item],summary:{headline:'不应显示'}});
  assert.equal(result.headline,'');assert.equal(result.ticker.length,1);
  assert.equal(prepare({...input,items:[{...item,url:'javascript:alert(1)'}]}).items[0].url,'');
  assert.throws(()=>prepare({...input,asOf:'2026-02-31'}));
});
test('规划任务按分析问题分流，项目入口保持台账编号',()=>{
  assert.equal(next(due)[0],'demand');
  assert.equal(next({...item,title:'算力中心机柜投运'})[0],'compute');
  assert.equal(next({...item,title:'产业搬迁'})[0],'industry');
  assert.equal(next({...item,title:'制造业用电量'})[0],'economy');
});
test('非模型版本保留完整原文与提示，资料为空时不伪造卡片',()=>{
  const blank=prepare({...input,items:[]});
  assert.equal(blank.ticker.length,0);assert.equal(blank.focus.length,0);
  const d=prepare(input);assert.equal(d.items[0].attention,item.attention);
  assert.equal(d.focus[0].ai,false);
});
