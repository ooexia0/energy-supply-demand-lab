// 只测路由检查器的判定。完整正文由 validate_snapshot_split.py 中的页面切换产生。
const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const check = require('../scripts/check_trial_routes.cjs');
const csv = readFileSync(join(__dirname,'../docs/branch1-pages.csv'),'utf8');
const all = check.index(csv);
const hash = '#load/lab/69';
const row = all.get(hash);
const directory = '<a href="'+hash+'">进入</a>';
const content = '<div class="lr-subrow"><span>任务与成果</span><a href="'+hash+'" aria-current="page">专报</a></div>'+
  '<h1>'+row.title+'</h1><section data-out-preview><button data-out-action="trace"></button><button data-out-action="md"></button></section>';
const state = {hash,title:row.title+' · 能源电力供需研究平台',content};
const result = (patch={},links=directory)=>check.examine(row,{...state,...patch},links)[10];

test('允许按清单顺序独立核对 50 个原有地址和 41 个专题',()=>{
  assert.equal(all.size,91);
  assert.equal([...all.keys()].filter(k=>k.startsWith('#load/lab/')).length,41);
  assert.throws(()=>check.index(csv.replace('#load/monthly','#load/national')),/地址重复/);
  assert.throws(()=>check.index(csv.trim().split(/\r?\n/).slice(0,-1).join('\n')),/91/);
});

test('异步正文为空、错误、错页、标题被覆盖或目录缺链时，均不能通过',()=>{
  assert.equal(result(),'通过');
  assert.equal(result({content:content.split('<section')[0]}),'待核');
  assert.equal(result({content:content+'<a data-lr-retry>重新读取</a>'}),'待核');
  assert.equal(result({content:content.replace('任务与成果','undefined')}),'待核');
  assert.equal(result({content:content.replace('任务与成果','其他栏目')}),'待核');
  assert.equal(result({hash:'#load/lab/68'}),'待核');
  assert.equal(result({title:'供需研究工作台'}),'待核');
  assert.equal(result({},'<a href="'+hash+'/extra">其他</a>'),'待核');
});

test('同名保供页面需核对选中的具体页签，不能仅比标题',()=>{
  const key='#load/risk/cost',item=all.get(key);
  const active='<button data-pr-tab="cost" aria-pressed="true">成本</button><button data-pr-act="costCsv"></button>';
  const status=html=>check.examine(item,{hash:key,title:item.title,content:html},'href="'+key+'"')[10];
  assert.equal(status(active),'通过');
  assert.equal(status(active.replace('true','false')),'待核');
  assert.equal(status(active.replace('costCsv','rbCsv')),'待核');
});

test('样本不足和已有取数异常独立列示，不能代替实机核对',()=>{
  const key='#tools/pe-did/compare',item=all.get(key);
  const sample={hash:key,title:item.title,content:'<section data-mp-card="pe-did">方法核验中</section><button id="b8-did-demo">使用模拟数据演示方法</button>'};
  const data=check.examine(item,sample,'href="'+key+'"');
  assert.equal(data[10],'通过');assert.match(data[11],/样本/);assert.equal(data[12],'未检查');
  const up='#data/updates',update=all.get(up);
  const body='<section data-du-note>量价来源复核 用电资料进度</section><span>取数失败</span>';
  const result=check.examine(update,{hash:up,title:update.title,content:body},'href="'+up+'"');
  assert.equal(result[10],'通过');assert.match(result[11],/1 项来源取数失败/);
});

test('缺少任何页的记录也必须出现在明细中，导出文本不触发表格公式',()=>{
  const input=new Map(all);input.set(hash,{...row,label:'="样本"'});
  const trial=check.report(input,new Map([[hash,state]]),directory);
  assert.equal(trial.data.length,91);assert.equal(trial.issues.length,91);
  assert.equal(trial.issues.filter(r=>r[10]==='未检查').length,90);
  assert.equal(trial.data.find(r=>r[3]===hash)[13],'待核');
  const seen=new Map([[hash,state],['#overview',{content:'href="#load/lab/48"'}],['#load/lab/48',{content:'<a data-lr-hit href="'+hash+'">进入</a>'}]]);
  const found=check.report(input,seen,directory).data.find(r=>r[3]===hash);
  assert.equal(found[10],'通过');assert.equal(found[13],'已列');
  assert.match(trial.csv,/"'=""样本"""/);
});
