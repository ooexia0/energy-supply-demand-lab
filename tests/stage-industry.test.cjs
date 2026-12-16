// 第 62—64 轮。仅用本地资料，移除观测、参数变动和模拟补录只用于边界核对。
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const J=require('../stage-industry'),R=require('../monthly-register');
const read=f=>fs.readFileSync(path.resolve(__dirname,'..',f),'utf8').replace(/^\uFEFF/,''),json=f=>JSON.parse(read(f));
const source=Object.fromEntries(['monthly','national','sector','industry','climate','project','cities'].map(k=>[k,json('data/forecast/'+k+'-study.json')]));
const research={source,r:R.load(source,[])};
const annual=J.annualRows(json('data/econ/annual-review.json'));
const monitor=json('data/econ/power-economy-monitor.json'),south=json('data/econ/south-monthly-sources.json');
const db=J.buildData(research,monitor,south,read('data/forecast/national-industry-growth.csv'));
const near=(a,b)=>assert.ok(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<1e-7,a+' vs '+b);
const plan={type:'charging',period:'2026-10',basePower:869.5028,target:.1,first:1,util:20,mw:100,pue:1.2,overlap:0,retired:0};

test('异动只取选定期以前的同月可比记录，累计差分、仅有累计的月份及缺项不算零',()=>{
  const gd=J.pulse(db,'gd','2026-10',6,3);
  near(gd.delta,-2.70067324268);assert.equal(gd.alert,'未越线');
  assert.equal(J.pulse(db,'gd','2026-10',6,2).alert,'差值偏低');
  for(const id of ['yn','gz'])assert.equal(J.pulse(db,id,'2026-10').delta,null);
  assert.equal(J.pulse(db,'cn','2025-12').energy,null);
  for(const id of R.ids)for(const t of db.dates)for(const n of [3,6,12]){
    const row=J.pulse(db,id,t,n);
    assert.ok(row.pool.every(x=>x.t<t&&!R.pair(x.t)&&Number.isFinite(x.gap)));
    if(row.delta==null){assert.ok(row.pool.length<n||row.gap==null);continue}
    const values=row.pool.map(x=>x.energy-x.iva).sort((a,b)=>a-b);
    assert.equal(values.length,n);
    near(row.delta,row.energy-row.iva-(values[Math.floor(n/2)]+values[Math.ceil(n/2)-1])/2);
  }
});
test('工业和用电补录按区域和批次读取。异常筛选使用原值反算，公布同比另列',()=>{
  const item=J.observation(db,'gx','2026-10');
  near(item.energy,6.960592534);near(item.official,7);
  const updates=[
    {id:'gd',kind:'工业',ym:'2026-11',published:'2026-12-10',key:'行业',origin:'合成工业',iva:3,output:9},
    {id:'gd',kind:'用电',ym:'2026-11',published:'2026-12-09',key:'用电',origin:'合成用电',actual:800,ytd:9488.684612}
  ];
  const next=J.buildData({source,r:R.load(source,updates)},monitor,south);
  const q=J.observation(next,'gd','2026-11');
  near(q.iva,3);near(q.value,800);assert.match(q.source,/合成工业/);
  assert.equal(J.observation(next,'gx','2026-11').energy,null);
  assert.equal(J.observation(db,'gd','2026-11').energy,null);
});
test('同年跨地区、同地跨年两种归因相互独立，各自计入差额后回到总增速差',()=>{
  const get=(id,year='2025')=>annual.find(x=>x.id===id&&x.year===year);
  const gd=J.bridge(get('GD'),get('CN'));
  near(gd.economy,-1.105452358);near(gd.use,1.035452358);near(gd.difference,-.07);
  near(gd.residual,.0176566612);
  assert.equal(J.bridge(get('GD'),get('GD','2024')).complete,false);
  assert.equal(J.bridge(get('SD'),get('CN')).available,false);
  assert.equal(J.bridge(get('GD'),undefined).difference,null);
  for(const x of annual)for(const y of annual){
    if((x.year!==y.year||x.id===y.id)&&!(x.id===y.id&&+x.year===+y.year+1))continue;
    const q=J.bridge(x,y);
    if(q.available){
      near(q.economy+q.use,q.difference);near(q.economy,-J.bridge(y,x).economy);
      near(q.equivalent,q.scaleEconomy+q.scaleUse);
    }
    if(q.complete){
      near(q.parts.reduce((s,x)=>s+x.change,q.residual),q.difference);
      q.parts.forEach(x=>near(x.weight+x.growth,x.change));
    }else assert.ok(q.parts.every(x=>x.change==null));
  }
});
test('充换电条件与数据服务分开，产品产量不能顶替用电实绩',()=>{
  const v=J.emerging(db,'2026-10','charging'),w=J.emerging(db,'2026-10','computing');
  near(v.increment,69.31242158);near(v.pull,.808605125);near(v.related[0].growth,17.1);
  near(w.level,99);near(w.growth,34.7);
  const empty=J.emerging({...db,source:{...source,sector:{focus:[]}}},'2026-10','charging');
  assert.equal(empty.pull,null);assert.equal(empty.increment,null);near(empty.related[0].growth,17.1);
});
test('MW 换算、投运日、迁移与重复扣除、利用率边界及目标反推',()=>{
  const a=J.reverseLoad(plan);
  near(a.net,.1488);near(a.required,584.34327957);
  const b=J.reverseLoad({...plan,type:'computing',first:31,retired:20,overlap:50});
  near(b.gross,100*24*.2*1.2/100000);near(b.net,b.gross*.8*.5);
  near(J.reverseLoad({...plan,mw:a.required}).pull,.1);
  assert.equal(J.reverseLoad({...plan,overlap:100}).required,null);
  assert.equal(J.reverseLoad({...plan,util:0}).required,null);
  assert.equal(J.reverseLoad({...plan,basePower:null}).pull,null);
  assert.throws(()=>J.reverseLoad({...plan,period:'2026-09',first:31}));
  assert.throws(()=>J.reverseLoad({...plan,type:'computing',pue:.9}));
  assert.throws(()=>J.reverseLoad({...plan,util:101}));
});
test('三轮均支持重算、导出、加入简报、恢复。未提交的输入和无效旧参数不能覆盖已保存结果',async()=>{
  for(const round of [62,63,64]){
    let params,record,file;
    const status={},host={querySelector:()=>status};
    const ctx={round,set:(k,v)=>{assert.equal(k,round);params=v},get:()=>params,read:async f=>read(f),json:async f=>json(f),
      csv:(name,rows)=>file={name,rows},link:(k,v)=>v,research:async()=>research,publish:(k,v)=>record=v};
    const click=key=>host.onclick({target:{closest:()=>({dataset:{indAction:key}})}});
    await J.mount(host,ctx);assert.doesNotMatch(host.innerHTML,/undefined|Infinity|NaN/);
    await click('publish');await click('csv');
    assert.ok(record.summary&&record.source&&record.limits);
    assert.ok(record.metrics.every(x=>Number.isFinite(x.value)));assert.ok(file.rows.length>6);
    const v={...params,id:round===63?'YN':'yn'};
    file=null;record=null;host.oninput();await click('csv');await click('publish');
    assert.equal(file,null);assert.equal(record,null);
    host.onsubmit({preventDefault(){},target:{elements:Object.entries(v).map(([name,value])=>({name,value:String(value)}))}});
    assert.equal(params.id,v.id);
    await J.mount(host,ctx);await click('publish');assert.match(record.summary,/云南/);
    params={id:'不存在的代码'};record=null;await J.mount(host,ctx);
    assert.match(status.textContent,/不匹配/);await click('publish');assert.equal(record,null);
    await click('reset');await click('publish');assert.ok(record);
  }
});
