/* 第 88—90 轮。在第 70 页按需检查当前本机预览，不读取用户研究包，不改变验收记录。 */
(function(root){
'use strict';
const KiB=1024,cap=5*1024*KiB,deadline=9000;
const good='相符',warn='待核',bad='异常',skip='未检查';
const starters=['data/snapshot.js','map-view.js','hotspot.js','views.js','dashboard.js','app.js','ai-guide.js'];
const stages=['supply','forecast','economy','resources','carbon','governance','quality','outlook','adequacy','industry','transition','outcomes'].map(k=>'stage-'+k+'.js');
const shared=['lab-records.js','lab-workbench.js','page-directory.js','study-package.js','study-package-ui.js','scenario-workbench.js',
  'monthly-register.js','indicator-register.js','rolling-study.js','rolling-forecast.js','adaptive-forecast.js','project-core.js',
  'forecast-review.js','research-scenarios.js','site-check.js','views-detail.js'];
const css=["style.css","dashboard.css","intel.css","series-browser.css","knowledge.css","public-research.css","hotspot.css","dynamic-tracking.css","tracking-projects.css","project-review.css","overview-ticker.css","overview-brief.css","planning-desk.css","research-memory.css","research-memory-dialogue.css","fuel-security.css","park-schedule.css","views.css","layout.css","step1-workbench.css","step2-tools.css","knowledge-graph.css","domain-trends.css","governance-ui.css","gd-fuel.css","load-study.css","match-study.css","monthly-study.css","rolling-study.css","scenario-workbench.css","forecast-log.css","peak-risk.css","data-updates.css","industry-study.css","sector-study.css","climate-study.css","cities-study.css","project-study.css","national-study.css","navigation.css","briefing.css","lab-workbench.css",
  "rt-library.css","rt-experiments.css","rt-policy.css","rt-design.css","rt-compare.css","rt-topic.css","rt-gallery.css","research-assistant.css","business-layout.css"];
const bundle='lab-styles.css';
const ledgers=['monthly','national','industry','cities','climate','sector','project'].map(k=>'data/forecast/'+k+'-study.json');
const extra=['data/forecast/repair-teaching.json','data/forecast/dual-scale-forecast-benchmarks.json',
  'data/forecast/source-hourly.json','data/econ/annual-review.json','assets/public-data/generation.json',
  'assets/public-data/china-areas.json','data/chunks/policies.json','data/policy-text/index.json',
  'assets/lab-series/catalog.json','assets/lab-series/latest-observations.json','assets/lab-series/points/M0048824.csv','data/energy-statistics.csv'];
const fixed=['index.html','release-manifest.json','assets/lab-wordmark-sm.png','assets/lab-wordmark.png','data/forecast/monthly-updates.csv',...ledgers,...extra];
const scripts=[...new Set([...starters,...stages,...shared])];
const pinned=new Set([...css,bundle,...scripts]),allowed=new Set([...pinned,...fixed]);
const own=(x,k)=>!!x&&Object.prototype.hasOwnProperty.call(x,k);
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const list=x=>Array.isArray(x)&&x.length>0;
const requireTrue=(x,message)=>{if(!x)throw Object.assign(Error(message),{checkReason:true})};
const escaped=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const kbytes=n=>Number.isFinite(n)?(n/KiB).toFixed(2)+' KiB':'—';
const clock=env=>typeof env.performance?.now==='function'?env.performance.now():Date.now();
const issue=(scope,label,state,detail)=>({scope,label,state,detail});
function checkOrigin(env){
  requireTrue(typeof env.URL==='function','此浏览器无法核对当前页面地址。');
  const url=new env.URL(env.location.href);
  requireTrue(['http:','https:'].includes(url.protocol)&&['127.0.0.1','[::1]','localhost'].includes(url.hostname)&&
    !url.username&&!url.password,'仅可在本机回环地址运行，请用 start-local.cmd 打开本地预览。');
  const base=new env.URL('./',url).href;
  requireTrue(new env.URL('./',env.document?.baseURI||url).href===base,'文档基址与当前预览目录不一致，已停止读取。');
  return base;
}
// 只有固定清单中的路径可以读取。带摘要的文件名必须还原成同一个原名。
function identify(url){
  if(typeof url!=='string'||!/^\.\/[a-zA-Z0-9/.\-]+$/.test(url))return null;
  const name=url.slice(2);
  if(allowed.has(name))return {name,version:''};
  const part=name.match(/^((?:data\/)?[a-z0-9-]+)\.([a-f0-9]{12})\.(js|css)$/);
  if(!part)return null;
  const base=part[1]+'.'+part[3];
  return pinned.has(base)?{name:base,version:part[2]}:null;
}
function guard(env,base,path,name){
  const id=identify(path);
  requireTrue(id&&id.name===name&&allowed.has(name),'不在本机静态资源清单内，已拒绝读取。');
  requireTrue(checkOrigin(env)===base,'当前页面基址已变更，已停止读取。');
  return new env.URL(path,base).href;
}
function capabilities(env){
  const doc=env.document||{},out=[];
  function test(name,read,desc){
    let ok=false;
    try{ok=!!read()}catch{}
    out.push(issue('浏览器能力',name,ok?good:warn,ok?'已提供相关接口，仅核对可用性。':desc));
  }
  test('本机文件请求',()=>typeof env.fetch==='function'&&typeof env.AbortController==='function'&&typeof env.URL==='function','无法完成响应检查。');
  test('中文与摘要',()=>typeof env.TextDecoder==='function'&&typeof env.TextEncoder==='function'&&typeof env.crypto?.subtle?.digest==='function','不能完整核对程序版本或研究包摘要。');
  test('研究文件读取',()=>typeof env.File?.prototype?.text==='function','需要支持文件文本读取才能导入研究包。');
  test('导出与下载',()=>typeof env.Blob==='function'&&typeof env.URL?.createObjectURL==='function'&&typeof env.URL?.revokeObjectURL==='function'&&'download' in doc.createElement('a'),'请更换支持文件导出的浏览器。');
  test('数据表与图形',()=>typeof doc.createElementNS==='function'&&env.CSS?.supports?.('display','grid'),'图表或布局可能与设计不一致。');
  test('打印专报',()=>typeof env.print==='function','需要另行打开打印版文件。');
  const width=doc.documentElement?.clientWidth,wide=doc.documentElement?.scrollWidth;
  const available=Number.isFinite(width)&&width>0&&Number.isFinite(wide);
  out.push(issue('当前视口','页面横向宽度',!available?skip:wide>width+2?warn:good,available?
    '当前可见宽度 '+width+' 像素，页面宽度 '+wide+' 像素。仅测本页，内部表格独立滚动不计入页面溢出。':'未读取到当前视口尺寸。'));
  return out;
}
function parseIndex(html){
  // 只提取打包脚本约定的字符串和清单，不把返回的 HTML 写入文档，也不执行其中的脚本。
  const boot=[...html.matchAll(/<script\s+defer\s+src="([^"]+)"[^>]*>/gi)].map(x=>x[1]);
  const styles=[...html.matchAll(/<link\s+rel="stylesheet"\s+href="([^"]+)"[^>]*>/gi)].map(x=>x[1]);
  const m=html.match(/window\.LabScriptManifest=(\{.*?\});<\/script>/);
  let map=null;
  if(m)try{map=JSON.parse(m[1])}catch{}
  const version=html.match(/<meta name="policy-text-version" content="([a-f0-9]{12})"/)?.[1]||'';
  return {boot,styles,map,version};
}
function analyzeIndex(index,live,full){
  const refs=new Map(),items=[],todos=[],slots=index.boot.length;
  const count=(kind,title,ok,info)=>items.push(issue(kind,title,ok?good:bad,info));
  count('首页','首屏外部脚本数',slots>=5&&slots<=7,slots+' 个，项目要求 5 至 7 个。');
  for(const kind of ['boot','styles']){
    for(const [i,path] of index[kind].entries()){
      const id=identify(path);
      const ok=id&&(kind==='boot'?starters.includes(id.name):
        css.includes(id.name)||(id.name===bundle&&id.version&&index.styles.length===1));
      if(!ok||refs.has(id.name)){
        items.push(issue('首页', (kind==='boot'?'脚本':'样式')+'第 '+(i+1)+' 项',bad,
          ok?'存在重复引用。':'引用不在本机检查清单或格式异常，未读取。'));continue;
      }
      refs.set(id.name,path);
    }
  }
  const boot=starters.filter(x=>refs.has(x));
  const required=['app.js','dashboard.js','data/snapshot.js'];
  for(const k of required)if(!refs.has(k))items.push(issue('首页',k,bad,'缺少首屏引用。'));
  const packed=refs.has(bundle);
  const inOrder=index.styles.length===css.length&&css.every((name,i)=>refs.get(name)===index.styles[i]);
  count('首页','研究工作台样式',packed||inOrder,packed?'首页引用一份合并样式，完整检查可核对文件摘要。':
    inOrder?'首页样式与清单顺序一致。':'请核对首页样式文件及顺序，应有 '+css.length+' 份，登记 '+index.styles.length+' 份。');
  const validMap=object(index.map)&&object(live);
  const changed=[];
  for(const name of scripts){
    const isBoot=refs.has(name);
    const kind=isBoot?'首屏脚本':stages.includes(name)?'阶段脚本':'按需脚本';
    if(name==='data/snapshot.js'){
      if(isBoot)todos.push({name,path:refs.get(name),kind});continue;
    }
    const idx=own(index.map,name)?index.map[name]:null;
    const actual=own(live,name)?live[name]:null;
    if(!idx||idx!==actual||(isBoot&&idx!==refs.get(name)))changed.push(name);
    const path=refs.get(name)||idx;
    if(!path||identify(path)?.name!==name){
      items.push(issue(kind,name,bad,'缺少对应脚本或清单地址异常，未读取。'));continue;
    }
    todos.push({name,path,kind});
  }
  count('清单','页面与当前脚本清单',validMap&&!changed.length,changed.length?
    '缺少或地址不同的脚本 '+changed.join('、')+'。请检查预览目录与标签页版本。':'核对所列首屏与按需脚本在两份清单中的对应关系。');
  if(full)for(const name of (packed?[bundle]:css))if(refs.has(name))todos.push({name,path:refs.get(name),kind:'样式'});
  for(const name of fixed.slice(2)){
    if(!full&&extra.includes(name))continue;
    todos.push({name,path:'./'+name,kind:name.endsWith('.png')?'标志文件':ledgers.includes(name)?'月表':'配套资料'});
  }
  return {boot,items,todos,stylesCount:index.styles.length,bootComplete:boot.length===slots&&required.every(x=>refs.has(x))};
}
const signature=(v)=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
function shape(name,bytes,env){
  if(name.endsWith('.png')){
    requireTrue([137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v),'响应不是 PNG 标志文件。');
    return {};
  }
  const raw=new env.TextDecoder('utf-8',{fatal:true}).decode(bytes);
  requireTrue(raw.trim().length>0,'收到空文件。');
  if(name==='index.html'){
    requireTrue(/<main\s+id="main-content"/.test(raw)&&raw.includes('data-nav="study"'),'首页缺少研究入口或主内容区。');
    return {index:parseIndex(raw)};
  }
  requireTrue(!/^\s*</.test(raw),'响应疑似页面文本，未取得所需文件。');
  if(name.endsWith('.js')){
    if(name==='data/snapshot.js')requireTrue(raw.startsWith('window.LabIntelData='),'首页快照缺少预期标识。');
    return {};
  }
  if(name.endsWith('.csv')){
    const header=raw.split(/\r?\n/,1)[0].replace(/"/g,'');
    const ok=name.includes('monthly-updates')?header.startsWith('类别,地区,统计期,')&&header.includes('资料日期,来源'):
      name.includes('energy-statistics')?header.startsWith('统计期,地区,指标,单位'):/,M0048824(?:,|$)/m.test(raw.replace(/"/g,'').replace(/\r/g,''));
    requireTrue(ok,'表头或样本指标代码不符。');return {};
  }
  if(!name.endsWith('.json'))return {};
  let data;
  try{data=JSON.parse(raw)}catch{requireTrue(false,'无法解析 JSON 资料。')}
  requireTrue(object(data),'JSON 顶层格式不符。');
  if(name==='release-manifest.json'){
    requireTrue(data.schema===1&&Number.isSafeInteger(data.sequence)&&data.sequence>0&&object(data.files)&&own(data.files,'index.html'),'本机清单格式或版本异常。');
    return {receipt:data};
  }
  if(ledgers.includes(name)){
    const key=name.endsWith('national-study.json')?'rows':name.endsWith('sector-study.json')?'groups':'regions';
    requireTrue(/^\d{4}-(0[1-9]|1[0-2])$/.test(data.asOf)&&list(data[key]),'月表缺少归档月或有记录的 '+key+'。');
    return {month:data.asOf};
  }
  const rules={
    'data/forecast/repair-teaching.json':()=>list(data.book?.items)&&object(data.repair),
    'data/forecast/dual-scale-forecast-benchmarks.json':()=>data.moduleId==='batch6-dual-scale-forecast-workbench',
    'data/forecast/source-hourly.json':()=>object(data.blobs)&&typeof data.source==='string',
    'data/econ/annual-review.json':()=>list(data.rows),
    'assets/public-data/generation.json':()=>list(data.frequencies?.monthly?.periods)&&data.unit==='亿千瓦时',
    'assets/public-data/china-areas.json':()=>list(data.features)&&data.features.some(x=>x.code==='44'),
    'data/chunks/policies.json':()=>list(data.items),
    'data/policy-text/index.json':()=>data.schemaVersion===1&&object(data.documents)&&Object.keys(data.documents).length>0,
    'assets/lab-series/catalog.json':()=>list(data.series)&&data.seriesCount===data.series.length&&data.series.some(x=>x.code==='M0048824'),
    'assets/lab-series/latest-observations.json':()=>own(data,'M0048824')&&typeof data.M0048824?.period==='string'
  };
  if(own(rules,name))requireTrue(rules[name](),'资料缺少预期字段或样本代码。');
  if(name==='data/chunks/policies.json')return {policyIds:data.items.map(x=>x.id).sort()};
  if(name==='data/policy-text/index.json')return {policyIds:Object.keys(data.documents).sort()};
  return {};
}
async function bounded(response){
  const size=response.headers?.get?.('content-length');
  if(size!=null)requireTrue(/^\d+$/.test(size)&&Number(size)<=cap,'响应长度异常或超过 5 MiB。');
  if(typeof response.body?.getReader!=='function'){
    requireTrue(size!=null&&typeof response.arrayBuffer==='function','缺少可限量读取的响应流。');
    const bytes=new Uint8Array(await response.arrayBuffer());
    requireTrue(bytes.length<=cap,'响应超过 5 MiB。');return bytes;
  }
  const reader=response.body.getReader(),parts=[];
  let n=0;
  try{
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      n+=value.byteLength;
      requireTrue(n<=cap,'响应超过 5 MiB。');parts.push(value);
    }
  }catch(e){try{await reader.cancel()}catch{}throw e}
  const bytes=new Uint8Array(n);let offset=0;
  for(const part of parts){bytes.set(part,offset);offset+=part.byteLength}
  return bytes;
}
const rowFor=t=>({...t,state:skip,http:null,bytes:null,ms:null,digest:'',expected:'',detail:'未发起请求。'});
function message(e){
  // 错误不得带出环境路径、端口或页面输入。
  return e?.checkReason===true&&typeof e.message==='string'?
    e.message.slice(0,145):'读取或解析失败。请检查本机预览是否仍运行、文件是否完整及是否存在重定向。';
}
async function readOne(env,base,t,control){
  const row=rowFor(t);let timer,timeout=false,controller;
  if(control.stop)return {row};
  const start=clock(env);
  try{
    const expected=guard(env,base,t.path,t.name);
    controller=new env.AbortController();control.active.add(controller);
    timer=env.setTimeout(()=>{timeout=true;controller.abort()},deadline);
    const response=await env.fetch(t.path,{method:'GET',mode:'same-origin',credentials:'omit',redirect:'error',
      referrerPolicy:'no-referrer',cache:'no-store',signal:controller.signal});
    row.http=response.status;
    requireTrue(response.ok&&response.status===200,'请求返回 HTTP '+row.http+'，请检查打包内容。');
    requireTrue(!response.redirected&&response.url===expected,'响应发生跳转或位置不符。');
    const mime=response.headers?.get?.('content-type')?.toLowerCase().split(';')[0].trim()||'';
    if(t.name!=='index.html')requireTrue(mime!=='text/html','收到 HTML 页面，未取得所需文件。');
    const bytes=await bounded(response);row.bytes=bytes.length;
    requireTrue(bytes.length>0,'本机资源为空。');
    if(env.crypto?.subtle?.digest){
      const sha=await env.crypto.subtle.digest('SHA-256',bytes);
      row.digest=Array.from(new Uint8Array(sha),v=>v.toString(16).padStart(2,'0')).join('');
      requireTrue(signature(row.digest),'未取得有效的 SHA-256 摘要。');
    }
    const parsed=shape(t.name,bytes,env);
    row.state=good;row.detail='响应及基本格式相符。';
    if(!row.digest){row.state=warn;row.detail='浏览器未提供 SHA-256，未核对摘要。'}
    if(t.name.endsWith('.css')&&mime&&mime!=='text/css'||
       t.name.endsWith('.js')&&mime&&!/(?:java|ecma)script$/.test(mime)){
      row.state=warn;row.detail='文件类型声明与程序或样式不符。';
    }
    if(parsed.month)row.month=parsed.month;
    return {row,...parsed};
  }catch(e){
    controller?.abort();
    row.state=control.stop?skip:bad;row.detail=control.stop?'检查已停止。':timeout?'本机读取超过 9 秒。':message(e);
    return {row};
  }finally{
    row.ms=Math.round(max0(clock(env)-start));if(timer!=null)env.clearTimeout(timer);
    if(controller)control.active.delete(controller);
  }
}
const max0=n=>Math.max(0,n);
function verifyFile(row,receipt,index){
  if(row.state===bad||row.state===skip||row.name==='release-manifest.json')return;
  const {name,path,digest}=row,id=identify(path);
  const entry=k=>own(receipt?.files,k)?receipt.files[k]:null;
  const expected=entry(path.slice(2)),alias=entry(name);
  if(signature(expected?.sha256))row.expected=expected.sha256;
  const fail=message=>{row.state=bad;row.detail=message};
  if(pinned.has(name)&&(!id?.version||digest&&!digest.startsWith(id.version)))return fail('文件名版本号缺失或与响应内容不符。');
  if(name==='data/policy-text/index.json'&&(!index?.version||digest&&!digest.startsWith(index.version)))return fail('政策目录与首页登记版本不一致。');
  if(!receipt){row.state=warn;row.detail='未取得有效的本机发布清单，不能核对完整版本。';return}
  if(!row.expected||!expected||!alias||expected.bytes!==row.bytes||alias.bytes!==row.bytes||
    alias.sha256!==row.expected||digest&&row.expected!==digest)return fail('本机清单缺项、文件大小或内容摘要不一致。');
  if(row.state===good)row.detail=(row.month?'归档月 '+row.month+'。':'')+'已对照本机清单的字节数与 SHA-256。';
}
function measures(env,plan,results,full){
  const rows=results.map(x=>x.row),items=[];
  const find=name=>rows.find(x=>x.name===name);
  const valid=r=>r&&[good,warn].includes(r.state)&&Number.isFinite(r.bytes);
  const item=(label,state,detail)=>items.push(issue('开销与一致性',label,state,detail));
  const budget=(label,keys,limit,recommendation)=>{
    const inputs=keys.map(find);
    if(!inputs.length||!inputs.every(valid))return item(label,skip,'部分引用未读到，无法计算完整体积。');
    const bytes=inputs.reduce((n,x)=>n+x.bytes,0),ok=bytes<limit;
    const size=kbytes(bytes)+'，要求小于 '+kbytes(limit)+'。';
    item(label,ok?good:bad,size+(ok?'距上限 '+(limit-bytes).toLocaleString('zh-CN')+' 字节。':'达到或超过上限。')+
      (bytes>=limit*.90?' '+recommendation:''));
  };
  if(plan.bootComplete)budget('首屏程序（不含快照）',plan.boot.filter(x=>x!=='data/snapshot.js'),250*KiB,'优先把低频页面的正文与交互改为按需加载。');
  else item('首屏程序（不含快照）',skip,'脚本引用未完整识别。');
  budget('首页数据快照',['data/snapshot.js'],400*KiB,'建议仅在首页保留导航必需的摘要和分类计数。');
  budget('小尺寸标志',['assets/lab-wordmark-sm.png'],30*KiB,'请使用派生图片并保留原图。');
  const logo=find('assets/lab-wordmark.png');
  item('原标志文件大小',!valid(logo)?skip:logo.bytes===469780?good:bad,'项目登记 469780 字节，本次 '+(logo?.bytes??'未取得')+'。');
  const delayed=rows.filter(r=>r.kind==='按需脚本'||r.kind==='阶段脚本').filter(valid).sort((a,b)=>b.bytes-a.bytes);
  if(delayed.length)item('本次较大的按需程序','建议','已读取的按需文件中体积居前的有 '+delayed.slice(0,3).map(x=>x.name+' '+kbytes(x.bytes)).join('、')+'。仅列优化线索，请结合对应页面实际打开时间判断。');
  const styles=rows.filter(x=>x.kind==='样式');
  const complete=full&&styles.length&&styles.length===plan.stylesCount&&styles.every(valid);
  item('首页外部样式合计',complete?good:skip,complete?
    styles.length+' 份，共 '+kbytes(styles.reduce((s,x)=>s+x.bytes,0))+'。专题样式较多时可按页面拆分，注意避免切换时布局跳动。':
    full?'部分样式未读到。':'请选“含样式与扩展资料”再检查。');
  const monthly=ledgers.map(s=>find(s)?.month);
  item('七份归档表资料期',monthly.some(x=>!x)?skip:new Set(monthly).size===1?good:warn,
    '归档月 '+[...new Set(monthly.map(x=>x||'缺项'))].join('、')+'。未核对研究人员补录。');
  const policies=results.filter(r=>r.policyIds);
  const compared=policies.length===2;
  item('政策摘要与正文索引',compared?JSON.stringify(policies[0].policyIds)===JSON.stringify(policies[1].policyIds)?good:bad:skip,
    compared?'分别为 '+policies[0].policyIds.length+' 和 '+policies[1].policyIds.length+' 项，核对文件编号集合。未逐件读取附件。':
    full?'缺少可比较的政策摘要或正文索引。':'仅在扩展检查中对照。');
  let t;
  try{t=env.performance?.getEntriesByType?.('navigation')?.[0]?.loadEventEnd}catch{}
  item('本页签首次文档加载',Number.isFinite(t)&&t>0?good:skip,Number.isFinite(t)&&t>0?
    '浏览器记录加载结束时刻距开始约 '+Math.round(t)+' 毫秒，含网络和缓存因素。未测页内跳转。':'当前没有可用的文档计时。');
  return items;
}
function session(){
  return {stop:false,active:new Set(),cancel(){
    this.stop=true;for(const c of this.active)c.abort();
  }};
}
const scopeNote='只核对当前预览内列出的静态响应、清单、体积和浏览器接口。未执行打包、整站回归、逐页点击、真实下载或研究包恢复，不能替代人工验收。';
async function inspect(env,full=false,control=session(),progress=()=>{}){
  const started=new Date().toISOString(),tick=clock(env),capability=capabilities(env);
  const report={started,scope:full?'含样式与扩展资料':'核心资源',note:scopeNote,rows:[],items:[...capability],sequence:null};
  let base;
  try{
    base=checkOrigin(env);
    requireTrue(['fetch','AbortController','setTimeout','clearTimeout','TextDecoder'].every(k=>typeof env[k]==='function'),'浏览器不支持安全读取本机文件。');
  }catch(e){
    report.items.push(issue('运行条件','本机预览',skip,message(e)));report.blocked=true;return report;
  }
  const read=t=>readOne(env,base,t,control);
  const [indexRecord,release]=await Promise.all(fixed.slice(0,2).map(name=>read({name,path:'./'+name,kind:'首页与清单'})));
  const index=indexRecord.index,receipt=release.receipt;
  verifyFile(indexRecord.row,receipt,index);
  if(receipt)report.sequence=receipt.sequence;
  const picks=[indexRecord,release];
  if(index&&!control.stop){
    const plan=analyzeIndex(index,env.LabScriptManifest,full);
    report.items.push(...plan.items);
    // 仅与标签页已经声明的相对地址比较，不访问其中的链接。
    const entries=(selector,attr)=>Array.from(env.document?.querySelectorAll?.(selector)||[],x=>x.getAttribute?.(attr));
    const boot=entries('script[defer][src]','src'),styles=entries('link[rel="stylesheet"][href]','href');
    const present=boot.length>0&&styles.length>0;
    const aligned=JSON.stringify([boot,styles])===JSON.stringify([index.boot,index.styles]);
    report.items.push(issue('首页','标签页与本机首页',!present?skip:aligned?good:bad,!present?
      '未能读取标签页的首页脚本和样式引用。':aligned?'初始脚本及样式的引用地址和顺序一致。':
      '初始脚本或样式版本与当前预览不同。请先保存并核对研究包，再刷新页面。'));
    const pending=plan.todos,results=Array.from(pending,t=>({row:rowFor(t)}));
    let next=0,count=2;
    const step=()=>progress(count,pending.length+2);
    step();
    const worker=async()=>{
      while(!control.stop&&next<pending.length){
        const i=next++,out=await read(pending[i]);
        verifyFile(out.row,receipt,index);
        results[i]=out;count++;step();
      }
    };
    await Promise.all([worker(),worker(),worker()]);
    picks.push(...results);
    report.items.push(...measures(env,plan,results,full));
  }else if(!index)report.items.push(issue('运行条件','后续资源',skip,'未取得首页资源清单，后续文件未读取。'));
  report.rows=picks.map(x=>x.row);
  report.cancelled=control.stop;
  report.duration=Math.round(max0(clock(env)-tick));
  return report;
}
const stateLabels=['异常','待核','未检查','建议','相符'];
const order=(a,b)=>stateLabels.indexOf(a.state)-stateLabels.indexOf(b.state);
const byState=rows=>[...rows].sort(order);
const summary=r=>{
  const count=type=>r.rows.filter(x=>x.state===type).length;
  return {all:r.rows.length,done:count(good),bad:count(bad),warn:count(warn),skip:count(skip),size:r.rows.reduce((s,x)=>s+(x.bytes||0),0)};
};
function exportRows(report){
  const s=summary(report);
  return [['供需研究平台本机静态资源自检'],['开始时间（UTC）',report.started],['范围',report.scope],
    ['本机预览序号',report.sequence??'未取得'],['检查过程',report.blocked?'未发起':report.cancelled?'已停止':'本次读取已结束'],
    ['检查用时（毫秒）',report.duration??''],['响应总字节数',s.size],
    ['文件相符',s.done,'异常',s.bad,'待核',s.warn,'未检查',s.skip],['边界',report.note],
    ['说明','响应体积按浏览器读取后的字节数计算。标志文件、样式和快照分别列示。读取用时含本机请求与校验，不等于页面加载时间。'],[],
    ['类别','项目','结果','原因与范围'],...byState(report.items).map(x=>[x.scope,x.label,x.state,x.detail]),[],
    ['类别','资源名','相对地址','核对结果','原因与范围','HTTP','响应字节数','读取与核对毫秒','实测 SHA-256','本机清单 SHA-256'],
    ...byState(report.rows).map(x=>[x.kind,x.name,x.path,x.state,x.detail,x.http??'',x.bytes??'',x.ms??'',x.digest,x.expected])];
}
function output(report){
  const s=summary(report),fmt=n=>Number.isFinite(n)?String(n):'—';
  const table=(head,rows)=>'<div class="lr-scroll" tabindex="0"><table><thead><tr>'+
    head.map(t=>'<th scope="col">'+escaped(t)+'</th>').join('')+'</tr></thead><tbody>'+
    rows.map(row=>'<tr>'+row.map((v,i)=>'<td'+(i===row.length-1?' style="white-space:normal;text-align:left;min-width:13em"':'')+'>'+escaped(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
  const process=report.blocked?'未发起资源读取。':report.cancelled?'检查已停止，报告只反映本次已读内容。':'已完成本次资源读取，仍需复核异常与人工事项。';
  const notice=(text,alert=false)=>'<p class="'+(alert?'lr-alert':'lr-note')+'">'+escaped(text)+'</p>';
  const items=byState(report.items),files=byState(report.rows);
  const time=report.started.slice(0,19).replace('T',' ')+' UTC';
  const details=files.map(x=>[x.kind,x.name,x.state,fmt(x.http),kbytes(x.bytes),fmt(x.ms),x.digest?.slice(0,12)||'—',x.detail]);
  return notice(process+' '+time+'。本机清单序号 '+(report.sequence??'未取得')+'。'+report.scope+'。',report.cancelled||report.blocked)+
    '<div class="lr-cards">'+[['列入文件',s.all],['文件异常',s.bad],['文件待核',s.warn],['文件未检查',s.skip],['响应合计',kbytes(s.size)]].map(([title,v])=>'<div><span>'+title+'</span><strong>'+v+'</strong></div>').join('')+'</div>'+
    '<h4>体积、内容与浏览器能力</h4>'+table(['类别','核对项','结果','原因与范围'],items.map(x=>[x.scope,x.label,x.state,x.detail]))+
    (files.length?'<details'+(s.bad||s.warn?' open':'')+'><summary>响应与摘要明细 · '+s.all+' 项</summary>'+
    notice('完整摘要随核对表导出。每个文件的耗时含读取与校验，文件体积按未压缩响应计算。核对本机清单一致性不能证明其来源可信。')+
    table(['类别','资源','结果','HTTP','体积','毫秒','摘要前 12 位','说明'],details)+'</details>':'')+
    '<div class="lr-actions"><button type="button" data-scx="csv">导出本次核对表</button></div>';
}
function mount(host,ctx){
  if(!host)return;
  const env=root;
  let reason='';
  try{checkOrigin(env)}catch(e){reason=message(e)}
  const disabled=reason?' disabled':'';
  host.innerHTML='<div class="lr-section"><h3>本机资源自检</h3>'+
    '<p>选择范围后，只从本机预览目录读取固定文件。核心检查覆盖入口、程序、月表和标志。扩展检查另读样式、政策索引、地图、分省数据及样本序列。</p>'+
    '<p class="lr-note">'+scopeNote+' 不上传资料，不写入研究包。离开页面前请导出要保留的记录。</p>'+
    '<div class="lr-actions"><button type="button" class="lr-primary" data-scx="core"'+disabled+'>检查核心资源</button>'+
    '<button type="button" data-scx="full"'+disabled+'>含样式与扩展资料</button>'+
    '<button type="button" data-scx="stop" disabled>停止检查</button></div>'+
    '<p class="'+(reason?'lr-alert':'lr-note')+'" data-scx-status role="status" aria-live="polite"></p><div data-scx-result></div></div>';
  const status=host.querySelector('[data-scx-status]'),dest=host.querySelector('[data-scx-result]');
  const btn=k=>host.querySelector('[data-scx="'+k+'"]');
  const active=()=>host.isConnected!==false&&host.querySelector('[data-scx-status]')===status;
  status.textContent=reason||'尚未读取资源。只在点击检查后发起请求。';
  let current=null,report=null;
  function busy(running){
    btn('core').disabled=btn('full').disabled=running||!!reason;btn('stop').disabled=!running;
  }
  host.onclick=async event=>{
    const key=event.target.closest?.('[data-scx]')?.dataset?.scx;
    if(!key||!active())return;
    if(key==='stop'&&current){current.cancel();status.textContent='正在停止…';return}
    if(current||reason)return;
    if(key==='csv'&&report){
      try{
        requireTrue(typeof ctx?.csv==='function','当前页面没有导出接口。');
        ctx.csv('本机资源自检_'+report.started.slice(0,10)+'.csv',exportRows(report));
        status.textContent='已请求导出核对表，请在浏览器中确认下载。';
      }catch(e){status.textContent=message(e)}
      return;
    }
    if(!['core','full'].includes(key))return;
    current=session();report=null;busy(true);dest.innerHTML='';status.textContent='正在读取本机首页及清单…';
    try{
      report=await inspect(env,key==='full',current,(n,total)=>{
        if(!active()){current.cancel();return}
        if(!current.stop)status.textContent='正在核对本机文件 '+n+' / '+total;
      });
      if(active()){
        dest.innerHTML=output(report);
        status.textContent=report.cancelled?'已停止。':report.blocked?'本次未发起请求。':'本次读取与核对共用 '+report.duration+' 毫秒。请查看下方明细。';
      }
    }catch(e){if(active())status.textContent=message(e)}
    finally{current=null;if(active())busy(false)}
  };
}
const api={mount,inspect,identify,checkOrigin,capabilities,parseIndex,analyzeIndex,session,exportRows,output};
if(typeof module==='object'&&module.exports)module.exports=api;
else root.LabSiteCheck=api;
})(typeof window==='object'?window:globalThis);
