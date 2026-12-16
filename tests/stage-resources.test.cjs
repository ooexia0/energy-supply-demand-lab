/* 只对照仓库内文件，不请求站外数据。 */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const api=require('../stage-resources.js');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8').replace(/^\uFEFF/,'');
const json=f=>JSON.parse(read(f));
const e=json('data/energy.json'),prov=json('data/provinces.json'),catalog=json('data/chunks/policies.json');
const docs=json('data/policy-text/index.json'),plans=json('data/planning/china-15fyp-panorama.json');
const demand=json('assets/public-data/electricity-demand.json').china,gen=json('assets/public-data/generation.json').frequencies.yearly;
const geo=json('assets/public-data/china-areas.json'),atlas=json('assets/public-data/provincial-supply-demand-atlas.json');
const close=(a,b)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<1e-6,a+' vs '+b);
const st={base:'2020',target:'2025',key:'demand',mode:'delta',code:'44'};
test('年度、月度按期间结束日截断，前次观测不冒充同比',()=>{
  const s={points:[{period:'2023',value:0},{period:'2024',value:30},{period:'2025',value:60}]};
  assert.equal(api.observe(s,'2023-12-30').last,undefined);
  const v=api.observe(s,'2025-06-30');
  assert.equal(v.last.value,30);assert.equal(v.rate,null);assert.equal(v.yoy,null);
  assert.equal(api.observe(s,'2025-12-31').yoy,100);
  const monthly={points:[{period:'2024-02',value:40},{period:'2025-04',value:60}]};
  assert.equal(api.observe(monthly,'2024-02-28').last,undefined);
  assert.equal(api.observe(monthly,'2024-02-29').last.value,40);
  const moved=api.observe(monthly,'2025-04-30');
  assert.equal(moved.rate,50);assert.equal(moved.yoy,null);
});
test('量价归档按指标代码、单位、记录数、起止日及观测顺序校验',()=>{
  const meta={code:'S0010000',unit:'元/吨',frequency:'月',start:'2025-01-31',end:'2026-01-31',count:2};
  const csv='\uFEFF日期,数值,单位,代码\n2025-01-31,0,元/吨,S0010000\n2026-01-31,100,元/吨,S0010000';
  const obs=api.seriesCsv(csv,meta);
  assert.deepEqual(obs.map(x=>x.period),['2025-01','2026-01']);assert.equal(obs[0].value,0);
  for(const v of [csv.replace('元/吨','吨'),csv.replace('2026','2025'),csv.replace('100,','NaN,'),csv.replace('100,',' ,'),csv.replace('S0010000','S0000000')])assert.throws(()=>api.seriesCsv(v,meta));
  assert.throws(()=>api.seriesCsv(csv,{...meta,count:3}));
  assert.throws(()=>api.seriesCsv(csv.replace('2025-01-31','2025-02-31'),{...meta,start:'2025-02-31'}));
  const observed=api.observe(e.series.find(x=>x.id==='cn-price-coal'),'2026-11-30');
  close(observed.rate,-1);close(observed.last.value,1009.8);
  const price=api.energyTable(e.series.concat(prov.series),{fuel:'煤炭',kind:'price',region:'south',cut:'2026-11-30'});
  assert.ok(price.some(x=>x.series.region==='云南'));assert.ok(price.every(x=>x.series.scope==='province'));
});
test('政策正文、附件与省级摘编分开核验，支持条款定位',()=>{
  const entries=api.policyRows(catalog,docs,plans),national=entries.filter(x=>x.level==='国家文件');
  assert.equal(national.length,catalog.items.length);
  assert.equal(entries.length,national.length+plans.provinces31.length);
  assert.ok(national.every(x=>x.hasDoc));
  assert.ok(entries.filter(x=>x.level==='省级规划摘要').every(x=>!x.reviewed&&!x.hasDoc&&!x.url));
  const query='接网工程项目均核准',row=api.filterPolicies(entries,{query}).find(x=>x.id==='grid-openness-52');
  assert.ok(row);assert.match(api.snippet(row,query).location,/第 \d+ 段/);
  assert.ok(api.filterPolicies(entries,{review:'待人工核对'}).every(x=>!x.reviewed));
  assert.equal(api.filterPolicies(entries,{year:'1991',query}).length,0);
  const broken=api.policyRows({items:[{id:'a',title:'标题',url:'javascript:void(0)'}]},null,null);
  assert.equal(broken[0].url,'');assert.ok(!broken[0].hasDoc);
});
test('分省用电、发电及统计差额按省码和年度匹配，保留缺失值和零值',()=>{
  const rows=api.mapRows(demand,gen,st),gd=rows.find(x=>x.code==='44');
  assert.equal(rows.filter(x=>Number.isFinite(x.value)).length,31);close(gd.delta,2664.7);
  const comparison=api.mapRows(demand,gen,{...st,base:'2024'});
  assert.equal(comparison.filter(x=>Number.isFinite(x.value)).length,20);
  assert.equal(comparison.find(x=>x.code==='15').value,null);
  const gaps=api.mapRows(demand,gen,{...st,key:'gap'}),diff=gaps.find(x=>x.code==='44');
  close(diff.b,2118.73);assert.equal(diff.growth,null);
  const nuclear=api.mapRows(demand,gen,{...st,key:'nuclear',mode:'growth'}).find(x=>x.code==='11');
  assert.equal(nuclear.a,0);assert.equal(nuclear.value,null);
  const svg=api.mapSvg(geo,rows,st,atlas.corridors.filter(x=>x.to==='44'));
  assert.equal((svg.match(/data-sr-code="/g)||[]).length,31);assert.match(svg,/南海诸岛/);
  assert.match(svg,/stroke-dasharray/);
});
test('页面挂载与交互不依赖外网，目录未打包时明确提示缺项',async()=>{
  const data={},results={},files={};
  const ctx=round=>({round,get:k=>data[k],set:(k,v)=>data[k]=v,publish:(k,v)=>results[k]=v,csv:(f,rows)=>files[f]=rows,
    link:(k,t)=>'<a href="#load/lab/'+k+'">'+t+'</a>',json:async f=>json(f),read:async()=>{throw Error('同源 CSV 未载入')}});
  const host={isConnected:true,querySelector:()=>null};
  const click=key=>host.onclick({target:{closest:()=>({dataset:{srAct:key}})}});
  const change=(k,value)=>host.onchange({target:{dataset:{sr:k},value}});
  const previous=globalThis.LabIntelData;
  try{
    globalThis.LabIntelData={energy:e,provinces:prov};
    await api.mount(host,ctx(41));assert.match(host.innerHTML,/目录未载入/);click('list');click('series');
    await api.mount(host,ctx(42));click('a/grid-openness-52');assert.match(host.innerHTML,/接网工程项目均核准/);
    host.onsubmit({target:{hasAttribute:()=>true,elements:{q:{value:'接网工程项目均核准'}}},preventDefault(){}});
    assert.match(host.innerHTML,/首个命中段落/);click('compare');
    assert.match(files['政策条款对照.csv'][1].at(-1),/接网工程项目均核准/);
    host.onsubmit({target:{hasAttribute:()=>true,elements:{q:{value:'<svg onload=a>'}}},preventDefault(){}});
    assert.doesNotMatch(host.innerHTML,/<svg onload=a>/);click('compare');
    data[43]={code:44,base:2020,target:2025};
    await api.mount(host,ctx(43));assert.equal(data[43].code,'44');change('base','2024');assert.match(host.innerHTML,/20 \/ 31/);
    click('loc/53');change('key','gap');click('arcs');assert.match(host.innerHTML,/云南→广东/);click('export');
    assert.equal(data[43].code,'53');assert.equal(Object.keys(results).length,3);assert.equal(Object.keys(files).length,4);
    assert.equal(files['分省供需_2024_2025.csv'].length,32);
  }finally{if(previous===undefined)delete globalThis.LabIntelData;else globalThis.LabIntelData=previous}
});
