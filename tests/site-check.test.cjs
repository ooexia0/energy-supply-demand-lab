/* 本机页面自检回归，响应全部由合成内存数据提供。 */
const test=require('node:test'),{ok,equal:eq}=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {createHash,webcrypto}=require('node:crypto');
const A=require('../site-check.js');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const encode=text=>new TextEncoder().encode(text);
const browser={URL,TextDecoder,TextEncoder,AbortController,setTimeout,clearTimeout,crypto:webcrypto,Blob,File:class {text(){}}};
function browserModule(env){
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'..','site-check.js'),'utf8'),env);
  return env.LabSiteCheck;
}
const names=['app','dashboard','hotspot','views','map-view','ai-guide','lab-records','lab-workbench','page-directory','study-package','study-package-ui','scenario-workbench','monthly-register','indicator-register','rolling-study','rolling-forecast','adaptive-forecast','project-core','forecast-review','research-scenarios','site-check','views-detail',
  ...['supply','forecast','economy','resources','carbon','governance','quality','outlook','adequacy','industry','transition','outcomes'].map(n=>'stage-'+n)];
const fullPath='http://127.0.0.1:19077/';
function site(mod={}){
  const data={},files={},manifest={},calls=[],core=['data/snapshot','map-view','hotspot','views','dashboard','app','ai-guide'];
  function add(name,value){
    const bytes=typeof value==='string'?encode(value):value;
    data['./'+name]=bytes;
    const digest=sha(bytes);
    files[name]={bytes:bytes.length,sha256:digest};return digest.slice(0,12)
  }
  function version(name,value){
    const hash=add(name,value),path=name.replace(/\.([a-z]+)$/,'.'+hash+'.$1');
    files[path]=files[name];data['./'+path]=data['./'+name];return './'+path;
  }
  for(const n of names)manifest[n+'.js']=version(n+'.js',n==='app'&&mod.large?' '.repeat(250*1024)+'void 0;':'/* '+n+' */');
  const snapshot=version('data/snapshot.js','window.LabIntelData={};');
  const style=version('lab-styles.css','div{display:block}');
  const policyVersion=add('data/policy-text/index.json',JSON.stringify({schemaVersion:1,documents:{p1:{}}}));
  if(mod.inject)manifest['site-check.js']=mod.inject;
  const index='<head><meta name="policy-text-version" content="'+policyVersion+'"><script>window.LabScriptManifest='+JSON.stringify(manifest)+';</script>'+
    '<link rel="stylesheet" href="'+style+'">'+core.map(n=>'<script defer src="'+(n==='data/snapshot'?snapshot:manifest[n+'.js'])+'"></script>').join('')+
    '</head><a data-nav="study"></a><main id="main-content"></main>';
  add('index.html',index);
  for(const n of ['monthly','national','industry','cities','climate','sector','project'])add('data/forecast/'+n+'-study.json',JSON.stringify({
    rows:[1],groups:[1],regions:[1],asOf:'2026-10'
  }));
  for(const n of [24,469780]){
    const bytes=new Uint8Array(n);bytes.set([137,80,78,71,13,10,26,10]);
    add('assets/lab-wordmark'+(n===24?'-sm':'')+'.png',bytes)
  }
  add('data/forecast/monthly-updates.csv','类别,地区,统计期,资料日期,来源');
  add('data/energy-statistics.csv','统计期,地区,指标,单位,数值');
  add('assets/lab-series/points/M0048824.csv','日期,值,单位,代码,来源\n2025-12-31,1,%,M0048824,合成');
  const extras={'data/forecast/repair-teaching.json':{book:{items:[1]},repair:{}},
    'data/forecast/dual-scale-forecast-benchmarks.json':{moduleId:'batch6-dual-scale-forecast-workbench'},
    'data/forecast/source-hourly.json':{blobs:{},source:'合成'},'data/econ/annual-review.json':{rows:[1]},
    'assets/public-data/generation.json':{unit:'亿千瓦时',frequencies:{monthly:{periods:[1]}}},
    'assets/public-data/china-areas.json':{features:[{code:'44'}]},'data/chunks/policies.json':{items:[{id:mod.other?'p2':'p1'}]},
    'assets/lab-series/catalog.json':{series:[{code:'M0048824'}],seriesCount:1},
    'assets/lab-series/latest-observations.json':{M0048824:{period:'2025-12'}}};
  for(const [k,v] of Object.entries(extras))add(k,JSON.stringify(v));
  const release={schema:1,sequence:4,files};
  add('release-manifest.json',JSON.stringify(release));
  const env={...browser,location:{href:fullPath+'#load/lab/70'},document:{baseURI:fullPath,documentElement:{clientWidth:970,scrollWidth:970},
    createElement:()=>({download:''}),createElementNS:()=>({}),
    querySelectorAll:sel=>(sel.startsWith('script')?core.map(k=>k==='data/snapshot'?snapshot:manifest[k+'.js']):[style]).map(path=>({getAttribute:()=>path}))},CSS:{supports:()=>true},print(){},performance:{now:()=>1,getEntriesByType:()=>[{loadEventEnd:42}]},
    LabScriptManifest:{...manifest},fetch:async(k,opts)=>{
      calls.push({path:k,options:opts});
      const bytes=data[k];
      const response={ok:!!bytes,status:bytes?200:404,redirected:false,url:new browser.URL(k,fullPath).href,headers:{get:n=>n==='content-length'&&bytes?String(bytes.length):null},
        arrayBuffer:async()=>bytes.buffer};
      return mod.reply?mod.reply(k,response,opts):response;
    }};
  return {env,data,manifest,calls};
}
test('只接受本机回环，拒绝远程页面、被外部基址接管的目录、文件协议和越界资源',async()=>{
  for(const [href,baseURI] of [
    ['https://host.invalid/#load/lab/70','https://host.invalid/'],
    [fullPath,'https://host.invalid/'],['file:///index.html','file:///index.html'],
    ['https://localhost.invalid/a/','https://localhost.invalid/a/']
  ]){
    const {env,calls}=site();env.location.href=href;env.document.baseURI=baseURI;
    const report=await A.inspect(env);ok(report.blocked);eq(calls.length,0);
  }
  for(const s of ['../app.js','./../app.js','https://host.invalid/app.js','./app.js?q','./app.js#x','./%2e%2e/app.js','./not-listed.js','./data/old.js'])eq(A.identify(s),null);
  eq(A.identify('./app.0123456789ab.js').name,'app.js');
});

test('源站按序接受全部首页样式，发布版只接受带摘要的单一合并样式',()=>{
  const raw=A.parseIndex(fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8'));
  const check=styles=>A.analyzeIndex({...raw,styles},null,true);
  const summary=styles=>check(styles).items.find(x=>x.label==='研究工作台样式').state;
  eq(summary(raw.styles),'相符');
  eq(check(raw.styles).todos.filter(x=>x.kind==='样式').length,raw.styles.length);
  eq(raw.styles.filter(x=>x.startsWith('./rt-')).length,7);
  eq(summary(raw.styles.slice(0,-1)),'异常');
  eq(summary(raw.styles.slice().reverse()),'异常');
  const bundle='./lab-styles.012345abcdef.css';
  eq(summary([bundle]),'相符');
  for(const styles of [[bundle,raw.styles[0]],['./lab-styles.css'],['./rt-unknown.css'],['./lab-styles.bad.css']])
    eq(summary(styles),'异常');
});

test('核对入口、摘要、清单、月表及扩展资料，只发同源只读请求',async()=>{
  const {env,calls}=site(),report=await A.inspect(env,true);
  eq(report.sequence,4);eq(calls.length,report.rows.length);
  eq(new Set(calls.map(x=>x.path)).size,calls.length);
  for(const {path,options:q} of calls){
    ok(A.identify(path));eq(q.method,'GET');eq(q.cache,'no-store');eq(q.credentials,'omit');
    eq(q.mode,'same-origin');eq(q.redirect,'error');eq(q.referrerPolicy,'no-referrer');ok(!q.body);
  }
  for(const r of report.rows){eq(r.state,'相符');eq(r.digest.length,64);if(r.name!=='release-manifest.json')eq(r.digest,r.expected)}
  eq(report.rows.filter(x=>x.kind==='阶段脚本').length,12);
  eq(report.rows.filter(x=>x.kind==='首屏脚本').length,7);
  ok(report.items.some(x=>x.label==='政策摘要与正文索引'&&x.state==='相符'));
  ok(A.exportRows(report).some(row=>row.includes('stage-outlook.js')));
  ok(!A.output(report).includes('127.0.0.1'));ok(!/undefined|NaN/.test(A.output(report)));
});

test('脚本清单不能增加新请求或替换成另一资源，缺清单时不报告版本相符',async()=>{
  const a=site({inject:'https://host.invalid/a.js'});
  const r=await A.inspect(a.env);ok(a.calls.every(x=>x.path.startsWith('./')));
  ok(r.items.some(x=>x.label==='site-check.js'&&x.state==='异常'));
  const b=site();delete b.data['./release-manifest.json'];const s=await A.inspect(b.env);
  ok(s.rows.some(x=>x.name==='release-manifest.json'&&x.http===404));
  ok(s.rows.every(x=>x.state!=='相符'));
});

test('拒绝跳转、HTML 兜底、异常大小、断档、摘要错配与浏览器侧脚本版本不一致',async()=>{
  const m=site({reply:(k,r)=>{
    if(k.includes('dashboard.'))return {...r,redirected:true};
    if(k.includes('site-check.'))return {...r,url:'https://host.invalid/wrong.js'};
    if(k.includes('stage-supply.'))return {...r,headers:{get:()=>String(6*1024*1024)}};
    return r;
  }});
  m.data[m.manifest['stage-forecast.js']]=encode('<!doctype html><html></html>');
  m.data[m.manifest['stage-economy.js']]=encode('/* changed */');
  delete m.data[m.manifest['stage-governance.js']];
  m.env.LabScriptManifest['stage-carbon.js']='./stage-carbon.0123456789ab.js';
  m.env.document.querySelectorAll=()=>[{getAttribute:()=>'./old.html'}];
  const r=await A.inspect(m.env);
  ok(r.items.some(x=>x.label==='标签页与本机首页'&&x.state==='异常'));
  for(const k of ['dashboard','site-check','stage-supply','stage-forecast','stage-economy','stage-governance'])
    ok(r.rows.some(x=>x.name===k+'.js'&&x.state==='异常'),k);
  ok(r.items.some(x=>x.label==='页面与当前脚本清单'&&x.state==='异常'));
});

test('首屏预算覆盖临界体积，缺 SHA-256 时不把字节数相等当作版本相同',async()=>{
  const first=site({large:true,other:true}),r=await A.inspect(first.env,true);
  ok(r.items.some(x=>x.label.includes('首屏程序')&&x.state==='异常'));
  ok(r.items.some(x=>x.label==='政策摘要与正文索引'&&x.state==='异常'));
  const second=site();second.env.crypto=null;
  const s=await A.inspect(second.env);ok(s.rows.every(x=>x.state!=='相符'));
  ok(s.items.some(x=>x.label==='中文与摘要'&&x.state==='待核'));
});

test('用户停止后不继续排队，也不将未读文件标为通过',async()=>{
  const {env,calls}=site(),control=A.session();
  const r=await A.inspect(env,false,control,()=>control.cancel());
  eq(calls.length,2);ok(r.cancelled);ok(r.rows.slice(2).every(x=>x.state==='未检查'));
});

test('第 70 页挂载和导出不发请求，只有主动检查才读取文件',async()=>{
  const {env,calls}=site(),api=browserModule(env);
  const nodes=new Map(),host={isConnected:true,querySelector(k){
    if(!nodes.has(k))nodes.set(k,{textContent:'',innerHTML:'',disabled:false});
    return nodes.get(k);
  }};
  let exported=[];
  await api.mount(host,{csv:(name,rows)=>{exported=rows},set:()=>{throw Error('不能改写研究包')}});
  const click=scx=>host.onclick({target:{closest:()=>({dataset:{scx}})}});
  eq(calls.length,0);await click('core');ok(calls.length>2);
  const count=calls.length;ok(!calls.some(c=>c.path.includes('data/chunks/')));
  await click('csv');eq(calls.length,count);ok(exported.some(row=>row.includes('app.js')));
  ok(host.querySelector('[data-scx-result]').innerHTML.includes('响应与摘要明细'));
});
