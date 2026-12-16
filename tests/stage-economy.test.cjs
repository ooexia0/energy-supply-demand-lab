/* 经济监测按实际披露期复算。个别补录参数仅用于验证计算，不代表真实观测。 */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const E=require('../stage-economy'),R=require('../monthly-register');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8').replace(/^\uFEFF/,''),json=f=>JSON.parse(read(f));
const source=Object.fromEntries(['monthly','national','sector','industry','climate','project','cities'].map(k=>[k,json('data/forecast/'+k+'-study.json')]));
const research={source,r:R.load(source,[])},monitor=json('data/econ/power-economy-monitor.json'),annual=json('data/econ/annual-review.json');
const db=E.monthlyBase(research,monitor,json('data/econ/south-monthly-sources.json'),read('data/forecast/national-industry-growth.csv'));
const close=(x,y)=>assert.ok(Number.isFinite(x)&&Math.abs(x-y)<.000001,String(x)+' vs '+String(y));
const gd=E.annualRows(annual).find(x=>x.id==='GD'&&x.period==='2025');
const csv='统计日期,数值,单位,指标代码,指标名称,原始来源\n2026-06-30,4.5,%,M0048824,广东:GDP:累计同比,广东省统计局\n2026-09-30,4.6,%,M0048824,广东:GDP:累计同比,广东省统计局\n';
test('38 · 当月与累计分开，优先采用公布同比，直接披露不足的统计期留空',()=>{
  const cn=E.monthlyRow(db,'cn','2026-10',false);
  close(cn.value,8709);close(cn.rate,1.6);close(cn.gap,-3.2);assert.notEqual(cn.calculated,cn.rate);
  close(E.monthlyRow(db,'cn','2026-10',true).rate,3.7);
  close(E.monthlyRow(db,'gd','2026-10',false).rate,6.81053586);
  close(E.monthlyRow(db,'gx','2026-10',false).rate,7);
  for(const id of ['yn','gz'])assert.equal(E.monthlyRow(db,id,'2026-10',false).rate,null);
  close(E.monthlyRow(db,'yn','2026-10',true).rate,5.3);
  assert.equal(E.monthlyRow(db,'cn','2026-02',false).value,null);
  assert.equal(E.monthlyRow(db,'cn','2025-12',false).rate,null);
});
test('38 · 旬价不合成为月均价，所选月份以外的价格不带入',()=>{
  const rows=E.pricesAt(json('data/energy.json').series,'2026-10');
  const coal=rows.filter(r=>r[0].includes('山西优混'));
  assert.ok(coal.length>=2&&coal.every(x=>x[1].startsWith('2026-10-')));
  assert.equal(coal[0][4],null);assert.ok(rows.every(x=>x[1].startsWith('2026-10')));
});
test('39 · 用公布同比作增速差，未披露同比保留缺项。分项贡献和差额合计回到总差',()=>{
  const a=E.decompose(gd);close(a.gap,1.03);close(a.elastic,4.93/3.9);assert.notEqual(a.energy,gd.ratio);
  close(a.rows[2].contribution,.87357679);close(a.rows.reduce((n,x)=>n+x.contribution,0)+a.residual,a.gap);
  assert.ok(a.rows.every(x=>x.structure===null));
  assert.equal(E.decompose(E.annualRows(annual).find(x=>x.id==='SD'&&x.period==='2025')).gap,null);
  const yn=E.decompose(E.annualRows(annual).find(x=>x.id==='YN'&&x.period==='2025'));
  close(yn.levelDiff,.1);assert.equal(E.elasticity(1,0),null);assert.equal(E.elasticity(1,.001),null);
  const z=E.decompose(gd,{output:[3,4,5]});
  for(const x of z.rows.slice(0,3))close(x.structure+x.intensity,x.contribution);
  assert.equal(z.rows[3].intensity,null);
});
test('39 · 季末累计同比只配同期累计电量，拒绝重复期、其他地区和单位',()=>{
  const series=E.readGDP(csv,'M0048824'),q=E.quarterRows(db,{gd:series});
  assert.equal(q.length,2);close(q[1].electric,7.67203386);close(q[1].gdp,4.6);
  assert.equal(q[1].basis,'月表反算');assert.equal(E.decompose(q[1]).ok,false);assert.ok(E.decompose(q[0]).ok);
  assert.throws(()=>E.readGDP(csv,'M0048862'));assert.throws(()=>E.readGDP(csv.replace('%','亿元'),'M0048824'));
  assert.throws(()=>E.readGDP(csv+csv.split('\n')[1],'M0048824'));
});
test('40 · 产量、细分用电与扩大口径分别处理，广西按上年同期全社会电量计算拉动',()=>{
  const q=E.chainRows(monitor,'2026-10','ev');
  close(q.products[0].rate,17.1);close(q.uses[5].rate,59.4);close(q.uses[5].pull,.80860512);
  assert.equal(q.uses[0].level,null);assert.equal(q.uses[3].pull,null);
  const annual=E.chainRows(monitor,'2025-full','computing').uses[4];
  assert.equal(annual.rate,null);assert.equal(annual.pull,null);assert.ok(annual.raw.includes('1,700'));
  const g=E.gxRows(source.sector.groups.find(x=>x.id==='gx'),research.r.areas.gx,'2026-10');
  assert.equal(g.selected.length,7);close(g.selected[0].pull,2.33840541);close(g.residual,0);
  close(g.selected.concat(g.other).reduce((n,x)=>n+x.pull,0),g.allGrowth);
});
test('补录保留零值，拒绝缺来源、无效基期、只填半组和公式',()=>{
  assert.equal(E.validateExtra(38,{inv:0,source:'工作底稿'}).inv,0);
  assert.throws(()=>E.validateExtra(38,{inv:4,source:'=SUM(A1)'}));
  assert.throws(()=>E.validateExtra(39,{source:'工作底稿',output:[3,4]}));
  assert.throws(()=>E.validateExtra(39,{source:'工作底稿',parts:[1,2,3,4]}));
  assert.throws(()=>E.validateExtra(40,{source:'',name:'样本',current:100,last:90}));
  assert.throws(()=>E.validateExtra(40,{source:'工作底稿',name:'样本',current:50,last:0}));
});
test('参考页读取、筛选、补录、恢复及简报素材互不串期，未打包季度表时保留年度结果',async()=>{
  for(const round of [38,39,40]){
    let saved=null,pub,rows;
    const ctx={round,get:()=>saved,set:(k,v)=>{assert.equal(k,round);saved=v},research:async()=>research,json:async f=>json(f),
      read:async f=>{if(f.startsWith('assets/'))throw Error('无拆分表');return read(f)},link:(n,s)=>s,publish:(k,x)=>{pub=x},csv:(n,r)=>{rows=r}};
    const message={},host={querySelector:()=>message};
    const action=key=>host.onclick({target:{closest:()=>({dataset:{peAction:key}})}});
    await E.mount(host,ctx);
    assert.doesNotMatch(host.innerHTML,/undefined|NaN|Infinity/);assert.equal(pub,undefined);
    if(round===39)assert.match(host.innerHTML,/年度核对仍可使用/);
    const fields=round===38?{inv:'0',source:'核对记录'}:round===39?{g0:'3',g1:'4',g2:'5',source:'核对记录'}:{name:'样本',current:'52',last:'50',source:'核对记录'};
    host.onsubmit({preventDefault(){},target:{hasAttribute:()=>true,elements:Object.entries(fields).map(([name,value])=>({name,value}))}});
    assert.equal(Object.keys(saved.extras).length,1);
    await E.mount(host,ctx);assert.match(host.innerHTML,/核对记录/);
    await action('publish');await action('csv');
    assert.ok(pub.metrics.length&&rows.length);assert.ok(pub.metrics.every(x=>Number.isFinite(x.value)));
    await action('clear');assert.deepEqual(saved.extras,{});
  }
});
test('恢复材料时拦截覆盖已公布数据的分项以及不匹配的补录',async()=>{
  let saved={id:'GD',date:'2025',extras:{'gap/2025/GD':{source:'工作底稿',parts:[1,2,3,4],rates:[1,2,3,4]}}};
  const ctx={round:39,get:()=>saved,set:(n,v)=>{saved=v},research:async()=>research,json:async f=>json(f),
    read:async()=>{throw Error('无拆分表')},link:(n,s)=>s};
  const host={querySelector:()=>({})};
  await E.mount(host,ctx);
  assert.match(host.innerHTML,/未通过校验/);
  assert.doesNotMatch(host.innerHTML,/工作底稿/);
  host.onchange({target:{dataset:{peSelect:'date'},value:'2024'}});
  assert.deepEqual(saved.extras,{});
});
