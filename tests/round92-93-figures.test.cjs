// 研究工作台改版的菜单、图示与导出。只读项目内的教学数据，下载用内存对象代替。
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8').replace(/^\uFEFF/,'');
const json=f=>JSON.parse(read(f));
const records=require('../lab-records.js'),resources=require('../stage-resources.js');
const sample=json('docs/branch1-round90-standard.json').body.session.lab;
const db=n=>json('assets/public-data/'+n+'.json');
function setup(){
  const files=[],released=[];
  let next='';
  const env={
    LabRoundRecords:{...records,...records.create()},
    Blob:class{constructor(parts){this.data=parts.join('')}},
    URL:{createObjectURL(file){next=file.data;return 'blob:dryrun'},revokeObjectURL(u){released.push(u)}},
    setTimeout:fn=>fn(),
    document:{createElement(){return {click(){files.push({name:this.download,data:next})}}}}
  };
  vm.runInNewContext(read('lab-workbench.js'),env);
  return {wb:env.LabWorkbench,plots:env.LabWorkbench.plots,env,files,released};
}
function element(){
  const nodes=new Map(),listener={};
  return {isConnected:true,dataset:{},innerHTML:'',value:'',textContent:'',hidden:false,
    querySelector(key){if(!nodes.has(key))nodes.set(key,element());return nodes.get(key)},
    querySelectorAll:()=>[],addEventListener(key,fn){(listener[key]??=[]).push(fn)},
    emit(key,data){for(const fn of listener[key]||[])fn(data)}};
}

test('41 个工作台页面的标题、活动项及子栏目对应，保留原地址和轮次',async()=>{
  const {wb}=setup();
  for(const item of records.rounds){
    const host={querySelector:()=>null};
    await wb.mount(host,'#load/lab/'+item.round,k=>k);
    const html=host.innerHTML;
    assert.ok(html.includes('<h1>'+item.title+'</h1>'));
    assert.ok(html.includes('第 '+item.round+' 轮'));
    assert.ok(html.includes('href="#load/lab/'+item.round+'" aria-current="page"'));
    assert.ok(html.includes('class="lr-subrow"><span>'+item.group+'</span>'));
    assert.doesNotMatch(html,/undefined|NaN/);
  }
});

test('核对表中同名月份表头取原值，跳过说明和后续分项，空缺月份断开曲线',()=>{
  const {plots}=setup();
  const records=[['输入','试算'],[],['月份','融合基准','净增量','调整后电量'],
    ['2027-01',100.00000001,12,112.00000001],['2027-03',104,8,112],[],['其他表'],['2027-04',3,3,4]];
  const card=plots.forecastCard(36,records,{source:'广东 · 核对 <演示> & 试算'});
  assert.equal(card.spec.rows.length,2);assert.equal(plots.plotRows(card)[6][1],100.00000001);
  assert.match(card.svg,/广东 · 计入新增负荷前后的分月用电/);
  assert.match(card.svg,/&lt;演示&gt; &amp; 试算/);
  assert.doesNotMatch(card.svg,/<演示>|NaN|undefined|HREF=|<script/i);
  assert.equal((card.svg.match(/data-lr-point=/g)||[]).length,2);
  assert.match(card.svg,/<path d="M116,[0-9.]+M858,[0-9.]+"/);
  records[4][3]=null;
  assert.equal(plots.forecastCard(36,records,{source:'示例'}),null);
});

test('缺额五项归因方向与原表一致，旧稿、单位不符和合计不符不绘制',()=>{
  const {plots}=setup(),out=sample.results[61];
  const v=n=>out.metrics.find(x=>x.name===n).value;
  const card=plots.resultCard(61,out);
  const impact=card.spec.rows.map(r=>r[1]);
  assert.equal(impact.length,5);
  assert.equal(impact[3],-v('另备电源减少缺额'));assert.equal(impact[4],-v('新增互济减少缺额'));
  assert.ok(Math.abs(v('原窗口未满足电量')+impact.reduce((a,b)=>a+b,0)-v('未满足电量'))<1e-7);
  assert.equal(plots.resultCard(61,{...out,stale:true}),null);
  const alter=(field,value)=>out.metrics.map(m=>m.name==='原窗口未满足电量'?{...m,[field]:value}:m);
  for(const metrics of [alter('unit','万千瓦'),alter('value',0),alter('value',null),[...out.metrics,out.metrics[0]]]){
    assert.equal(plots.resultCard(61,{...out,metrics}),null);
  }
  const wape=plots.resultCard(54,sample.results[54]);
  assert.equal(wape.labels.length,6);assert.doesNotMatch(wape.labels.join(' '),/留出|偏差校正/);
});

test('图表选点、按键、矢量图及数据下载使用同一组数值，导出后释放地址',()=>{
  const {plots,files,released}=setup();
  const card=plots.lines({title:'试算',columns:['原负荷','调节后'],axis:'小时',unit:'万千瓦',
    rows:[['00 时',100,102],['01 时',104,109]],note:'演示',source:'=测试'});
  const mount=element(),find=k=>mount.querySelector(k);
  plots.drawPlot(mount,card);
  const scroll=find('.lr-scroll'),out=()=>find('output').textContent;
  assert.match(out(),/00 时/);
  scroll.onkeydown({key:'ArrowRight',preventDefault(){}});assert.match(out(),/01 时.*109 万千瓦/);
  find('[data-lr-ahead]').onclick();assert.match(out(),/00 时/);
  scroll.onpointerover({target:{closest:()=>({dataset:{lrPoint:'1'}})}});assert.match(out(),/01 时/);
  find('[data-lr-svg]').onclick();find('[data-lr-csv]').onclick();
  assert.equal(released.length,2);
  assert.equal(files[0].data,card.svg);assert.match(files[0].name,/\.svg$/);
  assert.match(files[1].data,/"01 时","104","109"/);assert.match(files[1].data,/"'=测试"/);
  mount.hidden=true;find('[data-lr-svg]').onclick();assert.equal(files.length,2);
});

test('切换年份、省区、指标及通道后，地图和导出共用原投影、南海诸岛、图例、统计期及数值',async()=>{
  const {plots,files}=setup(),host=element(),state={};
  const ctx={plots,round:43,get:()=>state,set:(_,v)=>Object.assign(state,v),publish(){},csv(){},link:(_,s)=>s,
    json:async f=>{if(!f.startsWith('assets/public-data/'))throw Error('可选资料缺失');return json(f)}};
  await resources.mount(host,ctx);
  const change=(sr,value)=>host.onchange({target:{dataset:{sr},value}});
  const click=srAct=>host.onclick({target:{closest:()=>({dataset:{srAct}})}});
  change('base','2024');change('target','2025');change('key','gap');click('loc/53');click('arcs');
  host.onpointerover({target:{dataset:{srCode:'44'}}});
  assert.match(host.querySelector('[data-sr-readout]').textContent,/广东.*2024—2025/);
  click('map');
  const svg=files[0].data,geo=db('china-areas');
  for(const view of [geo.view,geo.inset])assert.ok(svg.includes('viewBox="'+view.join(' ')+'"'));
  const shape=s=>Array.from(s.matchAll(/<path d="([^"]+)"/g),m=>m[1]);
  const source=host.innerHTML.split('<div class="sr-map">')[1].split('南海诸岛')[0];
  assert.deepEqual(shape(svg),shape(source));
  assert.match(svg,/南海诸岛/);assert.match(svg,/2024—2025/);assert.match(svg,/云南/);
  assert.match(svg,/图例（亿千瓦时）/);assert.match(svg,/无可用值/);assert.match(svg,/零值/);
  assert.match(svg,/通道方向/);assert.match(svg,/Ember/);assert.match(svg,/发用电统计口径不同/);
  assert.doesNotMatch(svg,/undefined|NaN|data-sr-code|<script|<foreignObject|<image/);
  assert.equal(state.code,'53');
});

test('已应用图表在输入变化时清除，未提交不能纳入包，重算后恢复',async()=>{
  const {wb,env}=setup(),host=element();
  env.LabRolling={book:{title:'练习'},initialise:async()=>{},packageContext:()=>({publicRows:[]})};
  env.LabTopics={sections:[]};env.LabDirectory={base:()=>[]};
  env.LabScenarioUI={workspace:{installed:()=>({})},refresh(){}};
  env.LabEnsureScripts=async()=>{};
  let ctxRef;
  env.LabStageOutlook={mount(_,ctx){ctxRef=ctx;ctx.publish(54,sample.results[54])}};
  await wb.mount(host,'#load/lab/54',k=>k);
  const pane=host.querySelector('[data-lr-figures]');
  assert.equal(pane.hidden,false);assert.match(pane.querySelector('[data-lr-drawing]').innerHTML,/WAPE/);
  host.querySelector('[data-lr-body]').emit('input',{target:{name:'lead'}});
  assert.equal(pane.hidden,true);assert.equal(host.querySelector('[data-lr-pin]').disabled,true);
  ctxRef.publish(54,sample.results[54]);assert.equal(pane.hidden,false);
});

test('联合调节图只取同一个样本日的24个小时并保留两条曲线',()=>{
  const {plots}=setup(),T=require('../stage-transition.js');
  const sample={period:'2027-07',source:'合成核对样本',limits:'仅用于核对',teaching:true,rows:[],flows:[]};
  for(let hour=0;hour<24;hour++)for(const id of ['gd','gx','yn','gz','hn']){
    const load=id==='gd'&&hour>=18&&hour<22?170:100;
    sample.rows.push({day:24,hour,id,load,supply:180,reserve:10,coal:70,imports:0,exports:0,loss:0,gap:0,surplus:170-load});
  }
  const v=T.build(67,sample,{67:{id:'gd',power:15,capacity:40,eff:90}});
  assert.equal(v.series.day,24);assert.equal(v.series.rows.length,24);
  assert.equal(v.series.rows[0][0],'00 时');assert.equal(v.series.rows.at(-1)[0],'23 时');
  const head=v.csv.findIndex(row=>row[0]==='样本日'&&row[1]==='小时');
  assert.ok(head>0);
  for(let i=0;i<24;i++)assert.deepEqual(v.series.rows[i].slice(1),v.csv[head+1+i].slice(2,4));
  const card=plots.lines({title:'负荷调节',axis:'小时',columns:['原负荷','联合调节后净负荷'],
    rows:v.series.rows,unit:'万千瓦',source:v.record.source,note:v.series.note});
  assert.match(card.svg,/原负荷/);assert.match(card.svg,/联合调节后净负荷/);
  assert.equal(card.labels.length,24);
});
