// 只读取站内快照，用少量合成变体核对缺项、版本与图版交互。
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8').replace(/^\uFEFF/,'');
const source=read('dashboard.js'),layout=read('dashboard.css');
const actual=()=>JSON.parse(read('data/snapshot.js').split(/;\r?\n/)[0].split('window.LabIntelData=')[1]);

function openHome(data){
  const shell={LabIntelData:data,document:{addEventListener(){}},LabMap:{render(){}},location:{hash:'#overview'}};
  shell.window=shell;
  vm.runInNewContext(source,shell);
  const nodes={};
  const slot=()=>({dataset:{},innerHTML:'',querySelector(k){return nodes[k]??=slot()},querySelectorAll(){return []},addEventListener(k,f){this[k]=f}});
  const root=slot();
  shell.LabDashboard.render(root,[],null,()=>'',null);
  const html=root.innerHTML,month=html.match(/data-plate-fig="month">([\s\S]*?)<\/details>/)?.[1]||'';
  const row=key=>month.split('<tr><th scope="row">'+key)[1]?.split('</tr>')[0]||'';
  return {html,month,row,nav:shell.LabTopics.panel(),hero:nodes['#home-editorial-hero']};
}

test('首页使用站内同期数据，未列单月的省区不填零，累计经营区不按分省相加',()=>{
  const data=actual(),s=data.southMonthly,{html,month,nav,row}=openHome(data);
  assert.match(html,/data-plate="month"/);
  assert.equal((month.match(/scope="row"/g)||[]).length,6);
  assert.ok(month.includes(s.sources.nea.date));assert.ok(month.includes(s.sources.csg.date));
  assert.ok(month.includes(s.region.scope));assert.ok(month.includes(s.asOf));
  assert.ok(row('全国').includes(s.national.monthly.value.toLocaleString('zh-CN')));
  if(s.period==='2026-10'){
    assert.match(row('广西'),/初步/);assert.match(row('云南'),/推算.*266\.12.*0\.75%/);
    assert.equal((row('贵州').match(/—/g)||[]).length,3);
    assert.match(month,/同比增长6\.8%，比全国高3\.1个百分点/);
  }
  assert.doesNotMatch(html,/NaN|undefined|Infinity/);
  assert.match(html,/data-brief-print/);assert.match(html,/href="#hotspot\/hormuz-2026"/);
  for(const path of ['econ','econ/south','load/monthly','load/lab/68','load/scenarios','data/updates'])assert.ok(html.includes('href="#'+path+'"'));
  const href=Array.from(nav.matchAll(/href="([^"]+)"/g),m=>m[1]);
  assert.equal(new Set(href).size,href.length);assert.ok(href.length>=63);assert.ok(nav.includes('id="lr-lookup"'));
});

test('错期、重复、错误差分和累计不可比时不拼接结果',()=>{
  const data=actual(),s=data.southMonthly;
  const find=name=>s.rows.find(r=>r.province===name);
  find('广东').monthly={periodId:'1900-01',value:8888,yoy:99};
  find('广西').ytd={periodId:'1900-01_10',yoy:99};
  s.rows.push({...find('海南')});s.region.periodId='1900-01_10';
  find('云南').monthly=null;
  if(s.delta?.inputs?.length)s.delta.inputs[0].value+=1;
  const {row,month}=openHome(data);
  for(const name of ['广东','广西','云南','海南'])assert.match(row(name),/—/);
  assert.doesNotMatch(row('云南'),/推算/);assert.doesNotMatch(month,/个百分点/);
});

test('同比正负方向、零值、异常来源文本和待核日期分别处理',()=>{
  const data=actual(),s=data.southMonthly;
  const gd=s.rows.find(r=>r.province==='广东');
  gd.monthly={periodId:s.period,value:55,yoy:-2.5,source:'trial'};
  s.sources.trial={title:'<img src=x>'};s.rows.find(r=>r.province==='海南').monthly={periodId:s.period,value:10,yoy:0};
  const {row,month}=openHome(data);
  assert.match(row('广东'),/right:50%.*-2\.5%/);assert.match(row('海南'),/>0%/);
  assert.match(month,/&lt;img src=x&gt;.*日期待核/);assert.doesNotMatch(month,/<img/);
  assert.ok(layout.includes('#home-plates .month-grid td i{display:none}'));
});

test('研究图版保留，并可切回月表',()=>{
  const {hero}=openHome(actual());
  const items=['month','framework','panorama'].map(k=>({dataset:{plateFig:k,heroPlate:k},classList:{toggle(){}},setAttribute(k,v){this[k]=v}}));
  hero.querySelectorAll=()=>items;
  for(const key of ['framework','panorama','month']){
    const active=items.find(x=>x.dataset.heroPlate===key);
    hero.click({target:{closest:k=>k==='[data-hero-plate]'?active:null}});
    assert.equal(hero.dataset.plate,key);assert.equal(active['aria-pressed'],'true');
    assert.deepEqual(items.filter(x=>!x.hidden),[active]);
  }
});

test('缺少分省快照或全国提要不完整时仍可打开原研究框架及工作台',()=>{
  const data=actual();delete data.southMonthly;data.metaStats.economicPulse.rows=[];
  const {month,html}=openHome(data);
  assert.equal(month,'');assert.match(html,/data-plate="framework"/);
  assert.match(html,/data-hero-plate="framework" aria-pressed="true"/);
  assert.match(html,/id="lr-lookup"/);assert.doesNotMatch(html,/NaN|undefined/);
});
