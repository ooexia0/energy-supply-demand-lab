const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const read = path => fs.readFileSync(require('node:path').resolve(__dirname, '..', path), 'utf8');

// Run the actual guide with an isolated document, an in-memory corpus and a mock transport.
function guide({delayed = false, liveIndex = false, viewport} = {}) {
  const nodes = new Map(), events = {}, sent = [];
  function node(id) {
    if (!nodes.has(id)) nodes.set(id, {
      value: '', hidden: false, textContent: '', innerHTML: '', dataset: {}, style: {}, children: [],
      classList: {add(){}, remove(){}, toggle(){}}, setAttribute(){}, appendChild(e){e.parentElement=this;this.children.push(e)}, remove(){}, focus(){},
      querySelector: node, querySelectorAll(){return []}, addEventListener(type, fn){this[type]=fn}
    });
    return nodes.get(id);
  }
  const marker = 'PRIVATE-9123.4';
  const document = {documentElement:viewport,body: node('body'),createElement: node,querySelector: node,
    getElementById(){return {querySelectorAll:sel=>sel==='table' ? [] : [{textContent:marker}], textContent:marker}},
    addEventListener(type, fn){ (events[type] ||= []).push(fn) }};
  let release;
  const wait = new Promise(resolve => { release=resolve });
  const corpus = liveIndex ? JSON.parse(read('assets/public-data/rag-corpus.json')) : {chunks: [{i:'nav:architecture',m:'catalog',t:'用电',b:'公开资料',k:'用电',r:'#overview',c:'检索'}]};
  const window = {location: {hash:'#tools/forecast'}, addEventListener(){}, LabRagCorpus: delayed ? undefined : corpus};
  async function fetch(url,options={}) {
    if (options.method==='POST') { sent.push(options.body); return {ok:true,json:async()=>({choices:[{message:{content:'仅测试'}}]})} }
    assert.equal(url,'./assets/public-data/rag-corpus.json');
    if (delayed) await wait;
    return {ok:true,json:async()=>corpus};
  }
  const guideCode=read('ai-guide.js').replace('function y(e,t=18){', 'window.ranked = y; function y(e,t=18){')
    .replace('function guideCardOffset(', 'window.cardOffset=guideCardOffset;function guideCardOffset(');
  vm.runInNewContext(guideCode, {window,document,fetch,AbortController,clearInterval,setTimeout,console});
  function enter(localSelector, parent='tool') {
    const target={matches:sel=>sel.includes(localSelector),closest:sel=>sel.includes(parent)||sel.includes('#hs-tool')&&parent!=='other'?{}:null,files:[{}],value:marker};
    for (const handler of events[localSelector.includes('file')?'change':'input'] || []) handler({target});
  }
  function connect(){node('#aig-key-input').value='test-only-placeholder';return node('#aig-key-save').click()}
  function send(text){node('#aig-input').value=text;node('#aig-form').submit({preventDefault(){}})}
  return {node,enter,connect,send,sent,release,marker,offset:window.cardOffset,rank:q=>window.ranked(q,4)[0]?.ch};
}
const flush = () => new Promise(resolve=>setImmediate(resolve));
test('跨栏目查找对照组、连续限气、导出研究包与版本核对，保留资料限制和本地处理',async()=>{
  const g=guide({liveIndex:true});
  await g.connect();
  for(const [query,route,part] of [
    ['怎么做政策效应的对照组设计','#methods/read/p08','事前走势'],
    ['连续多日限气保供去哪测算','#load/risk/endurance','日供气量'],
    ['怎么导出研究包','#load/scenarios','保存研究包'],
    ['版本核对在哪里','#load/lab/70','核对'],
    ['打开第61轮工作台','#load/lab/61','互济']
  ]){
    g.send(query);await flush();
    assert.equal(g.rank(query).r,route);
    assert.ok(g.node('.aig-bot-text').innerHTML.includes(part),query);
    assert.ok(g.node('.aig-jump-wrap').innerHTML.includes('href="'+route+'"'),query);
  }
  assert.equal(g.sent.length,0);
  assert.equal(g.rank('气价上涨会导致晚峰电力缺口吗').i,'scope:unavailable');
  assert.equal(g.rank('平台验收与版本核对').r,'#load/lab/50');
  assert.equal(g.rank('八个业务栏目与功能索引').r,'#load/lab/48');
  const subject='南方五省区用电与经济增速差异的行业归因';
  g.send(subject);await flush();
  assert.equal(g.rank(subject).i,'scope:unavailable');
  assert.match(g.node('.aig-jump-wrap').innerHTML,/#methods\/read\/d09/);
  assert.equal(g.sent.length,0);
});
test('联网只发送提问和站内检索信息，不读取用户页面表格',async()=>{
  const g=guide();await g.connect();g.send('全社会用电');await flush();
  assert.equal(g.sent.length,1);assert.ok(!g.sent[0].includes(g.marker));
});
test('研究助手收起后使用页眉空间，不在图表上悬浮；减少动态效果时移除通道动画',()=>{
  const g=guide(),top=g.node('.topbar .top-inner');
  assert.ok(top.children.some(e=>e.id==='aig-restore-pill' && e.parentElement===top));
  assert.match(read('governance-ui.css'),/@media \(prefers-reduced-motion:reduce\)\s*\{[^}]*\.at-corridor-arc[^}]*animation:none !important/);
});
test('助手展开、拖到边角或改变屏宽时，输入和收起操作不越出可视区域',()=>{
  const {offset}=guide();
  for(const [width,height] of [[305,568],[375,800],[625,375],[715,620],[1265,800]]) {
    const cw=Math.min(width-16,346),ch=Math.min(height-56,524);
    for (const x of [6,width-210,Math.floor(width/2)-100]) for(const y of [6,height-316]) {
      const [left,top]=offset(x,y,width,height,cw,ch);
      assert.ok(x+left>=6 && x+left+cw<=width-6 && y+top>=6 && y+top+ch<=height-6,
        `screen ${width}x${height}, stage ${x},${y}, card ${left},${top}`);
    }
  }
  assert.match(read('governance-ui.css'),/@media screen\s*\{\s*\.top-inner #aig-restore-pill\s*\{\s*position:static/);
});
test('横屏展开设置时即刻复位，不依赖异步的尺寸通知',()=>{
  const {node}=guide({viewport:{clientWidth:625,clientHeight:375}});
  const drawer=node('#aig-key-drawer'),card=node('#aig-card');
  drawer.hidden=true;
  node('aside').getBoundingClientRect=()=>({left:417,top:60});
  card.getBoundingClientRect=()=>({width:326,height:drawer.hidden?257:323});
  node('.topbar .top-inner').children.find(el=>el.id==='aig-restore-pill').click();
  const bottom=()=>60+parseFloat(card.style.inset)+card.getBoundingClientRect().height;
  assert.ok(bottom()<=367);
  node('#aig-btn-key').click();
  assert.equal(drawer.hidden,false);
  assert.ok(bottom()<=367,`drawer bottom ${bottom()}`);
});
test('本地证据和单位一次写全，不被下一条提问中断',async()=>{
  const g=guide({liveIndex:true});
  g.send('南方五省区2026年10月全社会用电量同比多少？'); await flush();
  const result=g.node('.aig-bot-text').innerHTML;
  assert.match(result,/海南51.11亿千瓦时.*广西为初步数据，云南累计差分不纳入/);
  assert.doesNotMatch(read('ai-guide.js'),/typeTimer|R\(s\.slice\(0,l\)\)/);
});
test('导入或粘贴后清除联网设置，切页或重新接入也不能发送',async()=>{
  for (const field of ['file','textarea']) {
    const g=guide();await g.connect();g.enter(field);
    assert.equal(g.node('#aig-btn-key').disabled,true);
    assert.equal(g.node('#aig-key-input').value,'');
    await g.connect();g.send(g.marker);await flush();assert.equal(g.sent.length,0);
  }
});
test('专题自填供气、园区参数及时刻后关闭外部问答，普通滑块不触发',async()=>{
  for(const [selector,parent] of [['number','.fuel-security'],['number','.park-schedule'],['datetime-local','.park-schedule']]){
    const g=guide();await g.connect();g.enter('range',parent);assert.equal(g.node('#aig-key-input').value,'test-only-placeholder');
    g.enter(selector,parent);assert.equal(g.node('#aig-key-input').value,'');
    await g.connect();g.send(g.marker);await flush();assert.equal(g.sent.length,0);
  }
});
test('检索等待期间导入，异步恢复时也不得发起外部请求',async()=>{
  const g=guide({delayed:true});const pending=g.connect();g.send('用电');g.enter('file');g.release();await pending;await flush();
  assert.equal(g.sent.length,0);
});
test('26 个工具用途与导航、检索条目逐一对应',()=>{
  const catalog = JSON.parse(read('data/knowledge/tool-usage.json'));
  const tools = Array.from(read('app.js').matchAll(/\{id:"([\w-]+)",tier:"[^"]+",tab:"([^"]+)"/g));
  assert.equal(tools.length,26);assert.equal(Object.keys(catalog).length,26);
  const corpus = JSON.parse(read('assets/public-data/rag-corpus.json'));
  const count = {};
  for (const [,id,title] of tools){
    assert.equal(catalog[id].name,title);
    const level = catalog[id].level;count[level]=(count[level]||0)+1;
    const match=corpus.chunks.find(c=>c.i==='tool:'+id);
    assert.equal(match?.r,'#tools/'+id);assert.equal(match?.t,title);assert.ok(match.b.includes(catalog[id].note));
  }
  assert.deepEqual(count,{'核算':7,'情景':8,'示范':6,'暂缓':5});
});

test('高温不自动抬高存量可靠容量，风电折减与枯水分别计入',()=>{
  const code=read('step2-tools.js');
  const scope={};
  const block=code.slice(code.indexOf('function estimateFirmSupply('),code.indexOf('  async function renderLoadBalance('));
  vm.runInNewContext(block,scope);
  const state={extremeMode:'heat_calm',addSolarMW:12000,addWindMW:6000};
  const load=[{mw:157280},{mw:138000}];
  const hot=scope.estimateFirmSupply(load,state);
  assert.equal(hot.basePeak,157280);
  assert.equal(Math.round(hot.totalFirmCap-172779),-2137);
  const normal=scope.estimateFirmSupply(load,{...state,extremeMode:'normal'});
  assert.equal(hot.baseFirmCap,normal.baseFirmCap);
  assert.equal(normal.totalFirmCap-hot.totalFirmCap,480);
  const dry=scope.estimateFirmSupply(load,{...state,extremeMode:'dry_heat_compound'});
  assert.ok(Math.abs(hot.totalFirmCap-dry.totalFirmCap-157280*0.095)<1e-6);
});

test('实际向导排序：26 项全名均居首位，关键业务问句命中同口径资料',async()=>{
  const g=guide({liveIndex:true}); await g.connect();
  const catalog=JSON.parse(read('data/knowledge/tool-usage.json'));
  for(const [id,row] of Object.entries(catalog)) assert.equal(g.rank(row.name)?.r, '#tools/'+id);
  assert.match(g.rank('十四五南方五省区用电增速比全国高多少？').b,/基本同步/);
  assert.match(g.rank('10月当月互联网数据服务用电同比增长多少？').b,/34\.7%/);
  assert.equal(g.sent.length,0);
});

test('南方区域独立情景与五省区加总分列，缺省、重复或缺参数不出数',()=>{
  const code=read('batch6-forecast.js'), scope={};
  vm.runInNewContext(code.slice(code.indexOf('  function computeMidLongTrajectory('),code.indexOf('  async function renderMidLongForecast(')),scope);
  const rows=JSON.parse(read('data/forecast/dual-scale-forecast-benchmarks.json')).regionsMidLong;
  const result=scope.southernReconciliation(rows);
  assert.equal(result.base.totalDemandYiKwh,0);
  // 原版分项独立估算，当前版按五省区分项加总，分别验算。
  const history=JSON.parse(read('data/forecast/fixed-origin.json')).regionsMidLong;
  assert.equal(scope.southernReconciliation(history).base.secondaryTotalYiKwh.toFixed(2),'224.02');
  assert.ok(Math.abs(result.base.secondaryTotalYiKwh)<1e-7);
  assert.match(rows.find(r=>r.id==='CSG').base2025.sectorBasis,/五省区分项加总/);
  assert.equal(result.base.stock2025AidcYiKwh,11.5);
  for(const [year,delta] of [[2030,['95.30','58.44','-34.56']],[2035,['117.94','105.47','3.73']]]){
    assert.deepEqual(Array.from(result.cases).filter(r=>r.year===year).map(r=>r.gap.toFixed(2)),delta);
  }
  const single=rows.find(r=>r.id==='HI');
  assert.equal(scope.southernReconciliation(rows.filter(r=>r.id!=='HI')),null);
  assert.equal(scope.southernReconciliation([...rows,single]),null);
  single.scenarios.baseline.aidc2030YiKwh=null;
  assert.equal(scope.southernReconciliation(rows),null);
});

test('供需问句先说明统计差额、区域缺数和容量考核适用范围',async()=>{
  const g=guide({liveIndex:true}); await g.connect();
  const gd=g.rank('2025年广东发用电差额是不是实际净受入？');
  assert.equal(gd.i,'prov:44'); assert.match(gd.b.slice(0,230),/2118\.73.*非跨省净受入/);
  const csg=g.rank('2026年10月南方五省区全社会用电同比');
  assert.equal(csg.i,'econ:south5');assert.match(csg.b.slice(0,230),/3\/5.*云南、贵州.*不能.*广东928\.72.*广西257\.98.*海南51\.11/);
  const rule=g.rank('1501号文煤电容量考核，三次未达申报出力扣多少？');
  assert.equal(rule.i,'mech:MECH-07');assert.match(rule.b.slice(0,360),/待人工终审.*两次.*10%.*三次.*50%.*四次及以上.*100%.*114号.*省级/);
  assert.match(g.rank('2026年1—10月互联网数据服务用电累计增速').b.slice(0,230),/累计.*892亿.*40\.8%/);
  assert.equal(g.sent.length,0);
});

test('100 MW IT 与进线总表分别折算；PUE 不可重复叠加，投运为零不补数',()=>{
  const code=read('park-schedule.js'), scope={};
  vm.runInNewContext(code.slice(code.indexOf('function parkPowerEstimate('),code.indexOf('function aidcTool(')),scope);
  const input={basis:'it',itMW:100,util:60,occupancy:80,pue:1.25};
  const it=scope.parkPowerEstimate(input);
  assert.equal(it.annual.toFixed(2),'5.26');assert.equal(it.meanMW,60);
  const meter=scope.parkPowerEstimate({...input,basis:'meter'});
  assert.equal(meter.annual.toFixed(2),'4.20');assert.equal(meter.meanMW,48);
  assert.equal(scope.parkPowerEstimate({...input,basis:'meter',pue:1.4}).annual,meter.annual);
  assert.equal(scope.parkPowerEstimate({...input,occupancy:0}).annual,0);
  assert.equal(scope.parkPowerEstimate({...input,basis:null}),null);
  assert.equal(scope.parkPowerEstimate({...input,util:110}),null);
});

test('限定统计期：无同口径资料时不拼接其他年份、当月和累计，也不发起外部问答',async()=>{
  const g=guide({liveIndex:true});await g.connect();
  for (const text of ['互联网数据服务2025年10月当月增速','南方五省区与全国相比，2026年增速高多少？',
    '2026年9月南方五省区全社会用电同比','2026年9月互联网数据服务当月用电同比','2026年1—9月南方五省区累计用电同比']) {
    assert.equal(g.rank(text)?.i,'scope:unavailable');g.send(text);await flush();
  }
  assert.equal(g.sent.length,0);
  assert.match(g.rank('2026年1—9月互联网数据服务累计用电同比').b,/累计.*793亿.*41\.6%/);
  assert.match(g.rank('2026年10月互联网数据服务用电当月及累计同比').b,/当月.*34\.7%.*累计.*40\.8%/);
  assert.match(g.rank('2020—2025年南方五省区用电量增速与全国相比').b,/基本同步/);
});


test('南方当月与累计用不同记录；累计只引用经营区公布值，原油采用海关公报',async()=>{
  const g=guide({liveIndex:true}); await g.connect();
  for(const q of ['2026年1—10月南方五省区累计用电同比','南方电网经营区前十个月全社会用电量增速','南方五省区2026年1月至10月用电量']){
    const r=g.rank(q);assert.equal(r.i,'econ:south5:ytd');assert.match(r.b,/累计.*经营区.*6\.8%.*全国.*3\.7%.*3\.1个百分点.*不是五省区加总/);
  }
  const r=g.rank('2026年10月南方五省区用电当月及累计增速');assert.match(r.b,/3\/5.*不能计算.*累计.*6\.8%/);
  for(const q of ['南方五省区2026年4—10月用电量','2026年南方五省区11月用电增速','2025年1—10月南方五省区全社会用电增长','2026年1—9月进口原油累计同比']) assert.equal(g.rank(q).i,'scope:unavailable');
  const oil=g.rank('2026年1—10月中国原油进口量累计同比');assert.equal(oil.i,'hotspot:oil:2026-10');assert.match(oil.b,/39,989\.5.*15\.1%.*40,044.*54\.5.*待核/);
  assert.equal(g.sent.length,0);
});

test('从容量问答直达制度卡，待审标识与正文先于现货长表；总入口仍保留所有筛选',async()=>{
  const nodes={},window={},cards=JSON.parse(read('data/knowledge/mechanism-cards.json'));
  const mount={isConnected:true,addEventListener(){},querySelector(s){return nodes[s]??={addEventListener(){}}}};
  vm.runInNewContext(read('batch1-hub.js'),{window,fetch:async url=>({ok:true,json:async()=>url.includes('mechanism-cards')?cards:{}})});
  for(const id of ['MECH-07','']){
    window.LabBatch1Hub.renderKnowledgeMechanisms(mount,id);await new Promise(r=>setImmediate(r));
    const doc=mount.innerHTML,html=nodes['#b2-mech-list'].innerHTML;
    assert.doesNotMatch(doc,/全部 15 张.*定稿签发/);assert.match(doc,/须.*终审.*不代表.*签发/);
    assert.match(html,/本次修订待人工终审/);assert.match(html,/1501号/);assert.match(doc,/b2-mech-q/);
    assert.equal((html.match(/<article /g)||[]).length,id?1:15);
    assert.equal((doc.match(/id="b2-spot-ledger-box"/g)||[]).length,1);
    assert.equal(doc.indexOf('id="b2-mech-list"')<doc.indexOf('id="b2-spot-ledger-box"'),!!id);
  }
});

test('研究、规划、制度资料不沿用实测数据标签，监测与合成标签保留',()=>{
  const s=read('app.js'),start=s.indexOf('function evidenceLabel(');assert.notEqual(start,-1);
  const c={};vm.runInNewContext(s.slice(start,s.indexOf('function mast(',start)),c);
  for(const [page,focus,expected]of [['knowledge','mechanisms-MECH-07','制度依据'],['policy','15fyp','规划资料'],['briefs','','研究材料'],['short-term','ST-CN-01','研究材料'],['econ','south','研究材料'],['econ','',''],['supply','','']])assert.equal(c.evidenceLabel(page,focus),expected);
  assert.match(s,/实测数据.*合成示例/);
});
