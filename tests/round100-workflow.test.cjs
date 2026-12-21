// 本地试用版回归。文件、下载和浏览器事件仅在内存中模拟。
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const test=require('node:test'),assert=require('node:assert/strict');
const {assertArchive,assertReexport}=require('./legacy-study-check.cjs');
const {webcrypto,createHash}=require('node:crypto'),{TextEncoder:Encoder}=require('node:util');
const clone=x=>x===undefined?x:JSON.parse(JSON.stringify(x));
const root=path.join(__dirname,'..');
const read=f=>fs.readFileSync(path.join(root,f),'utf8').replace(/^\uFEFF/,'');
const json=f=>JSON.parse(read(f));
const baseNames=["page-directory.js","lab-records.js","lab-workbench.js","project-core.js","monthly-register.js","indicator-register.js","rolling-forecast.js","adaptive-forecast.js","research-scenarios.js","forecast-review.js","rolling-study.js","scenario-workbench.js","batch6-forecast.js","peak-calibration.js","peak-risk.js","interchange.js","endurance.js","cost-study.js","robustness.js","reinforcement.js","relief.js","study-package.js"];
const manifest=Object.fromEntries(fs.readdirSync(root).filter(f=>f.endsWith('.js')).map(f=>{
  const hash=createHash('sha256').update(fs.readFileSync(path.join(root,f))).digest('hex').slice(0,12);
  return [f,'./'+f.slice(0,-3)+'.'+hash+'.js'];
}));
const install=(f,b)=>vm.runInNewContext(read(f),b,{filename:f});
// 浏览器文件选择和下载使用内存替身。每次调用 makeDock 相当于一份独立会话。
async function makeDock(){
  const files=[],urls=new Map(),handlers=new Map();
  const doc={querySelector:()=>null,querySelectorAll:()=>[],addEventListener(){},createElement(){return {click(){files.push({name:this.download,content:urls.get(this.href)})}}}};
  class TextBlob{constructor(parts){this.value=parts.join('')}}
  const fileURL={createObjectURL(value){const url='blob:mock/'+files.length;urls.set(url,value.value);return url},revokeObjectURL(url){urls.delete(url)}};
  const env={document:doc,URL:fileURL,Blob:TextBlob,crypto:webcrypto,TextEncoder:Encoder,structuredClone:clone,
    addEventListener:(k,fn)=>handlers.set(k,fn),removeEventListener:k=>handlers.delete(k),setTimeout:fn=>fn(),
    fetch:async url=>({ok:true,json:async()=>json(url.replace(/^\.\//,'')),text:async()=>read(url.replace(/^\.\//,''))}),
    LabScriptManifest:{...manifest}};
  env.window=env;
  for(const f of [...baseNames,'study-package-ui.js'])install(f,env);
  const L=env.LabRolling,D=env.LabStudyDock,ws=env.LabScenarioUI.workspace;
  await L.initialise();
  const listeners={},nodes=new Map(),hub={inert:false};
  const host={isConnected:true,closest:()=>hub,setAttribute(){},removeAttribute(){},addEventListener(k,fn){listeners[k]=fn},
    querySelector(k){if(!nodes.has(k))nodes.set(k,{classList:{toggle(){}},remove(){},addEventListener(){},textContent:'',innerHTML:''});return nodes.get(k)}};
  D.mount(host,ws,json('data/forecast/dual-scale-forecast-benchmarks.json'),()=>ws.refresh());
  const click=studyAction=>listeners.click({target:{closest:()=>({dataset:{studyAction}})}});
  const pick=(studyFile,content)=>listeners.change({target:{dataset:{studyFile},files:[{size:content.length,text:async()=>content}]}});
  const msg=()=>host.querySelector('[data-study-notice]').textContent;
  const report=()=>host.querySelector('[data-study-result]').innerHTML;
  return {L,P:env.LabStudyPackage,api:env.LabBatch6Forecast,Rec:env.LabRoundRecords,R:env.MonthlyRegister,ws,click,pick,msg,report,files,handlers,hub};
}
async function workflow(){
  const a=await makeDock(),{R,L,ws,Rec}=a;
  const y=L.current().areas.gd.map.get('2026-10').ytd;
  const sample=(q,date)=>R.encode([R.columns,['用电','广东','2026-11',String(q),(y+q).toFixed(5),'','','','','','',date,'流程教学数据，禁止用于实际研判']]);
  L.stageFile(sample(800,'2026-12-11'));await a.click('save');
  assert(a.files.length===0&&a.msg().includes('待核对的补录'),'待应用批次应阻止保存');
  L.updateLedger('cancel');assert(L.packageContext().local.length===0,'取消不能写入');
  L.stageFile(sample(800,'2026-12-11'));L.updateLedger('apply');
  L.stageFile(sample(801,'2026-12-12'));L.updateLedger('apply');
  assert(L.current().areas.gd.map.get('2026-11').actual===801,'读取修订值');
  L.updateLedger('edition','2026-12-11');
  assert(L.current().areas.gd.map.get('2026-11').actual===800,'历史版本不得读到后来的修订');
  Object.assign(ws.study,{name:'标准保存恢复测试',version:'V1'});
  const form=Rec.bind(k=>k,()=>ws.refresh());
  form.set(69,{title:'只检查保存和恢复'});assert(ws.dirty(),'未纳入的输入应保持提醒');await a.click('pin-lab');
  await a.click('save');assert(a.files.length===1&&a.files[0].name.endsWith('.json'),a.msg());
  const first=a.files[0].content;assert(ws.dirty()&&a.handlers.has('beforeunload')&&ws.label().includes('待回读'),'下载后仍须提醒');
  await a.pick('check',first.slice(0,-3));assert(ws.dirty()&&a.msg().includes('无法读取'),'损坏文件不能消除提醒');
  await a.pick('check',first);assert(!ws.dirty()&&!a.handlers.has('beforeunload')&&a.report().includes('全部一致'),'当前会话未回读通过 '+a.msg());
  await a.click('save');const second=a.files[1].content;
  assert(first!==second,'两次保存应能区分');
  await a.pick('check',first);assert(ws.dirty()&&a.msg().includes('最近生成'),'旧文件内容即使相同也不能确认新下载');
  ws.study.notes='保存后再次修改';ws.refresh();
  await a.pick('check',second);assert(ws.dirty()&&a.report().includes('项差异'),'识别另一次修改');
  ws.study.notes='';ws.refresh();await a.pick('check',second);assert(!ws.dirty(),'重新选回当前文件');
  await a.click('report');assert(a.files[2].content.includes('当前会话核对'),'核对报告');
  const b=await makeDock();await b.pick('restore',second);assert(b.report().includes('确认恢复')&&b.L.packageContext().local.length===0,'预检不得直接写入');
  await b.click('cancel');assert(!b.L.packageContext().local.length,'取消后保持原会话');
  const changed=JSON.parse(second);changed.body.session.study.name='已被改动';
  await b.pick('restore',JSON.stringify(changed));assert(!b.L.packageContext().local.length&&b.msg().includes('校验失败'),'不接受被改动的原包');
  await b.pick('restore',second);b.ws.study.version='新编辑';b.ws.refresh();await b.click('apply');
  assert(!b.L.packageContext().local.length&&b.msg().includes('会话有变动'),'预检后变动须重新选择');
  await b.pick('restore',second);await b.click('apply');
  assert(b.ws.study.version==='V1'&&b.L.packageContext().local.length===2&&b.hub.inert===false,'恢复两版资料 '+b.msg());
  assert(b.Rec.snapshot().inputs[69].title==='只检查保存和恢复'&&b.L.current().areas.gd.map.get('2026-11').actual===800,'草稿和历史版本');
  assert(b.report().includes('恢复后核对')&&!b.ws.dirty()&&b.report().includes('全部一致'),'独立会话恢复后复算');
  b.L.updateLedger('edition','latest');assert(b.L.current().areas.gd.map.get('2026-11').actual===801,'恢复后还可以切换最新版');
  return [a.files.length,b.L.packageContext().local.length,b.report().replace(/<[^>]*>/g,' ').slice(0,60)];
}

test('预检、应用、修订、切版、保存、回读以及另一标签页恢复',async()=>{
  await workflow();
});

test('旧程序只迁移已核实的历史包，当前包逐项回读，未知摘要不迁移',async()=>{
  const {L,P,ws,api}=await makeDock();
  const {source,publicRows}=L.packageContext();
  const env={manifest,source,publicRows,api,bench:json('data/forecast/dual-scale-forecast-benchmarks.json')};
  for(const [name,version] of [['parallel-study',50],['joint-study',70],['round90-standard',90],['round100-standard',100]]){
    const pkg=await P.read(read('docs/branch1-'+name+'.json')),res=await P.verify(pkg,env);
    assertArchive(res,version);
    assert.equal(res.ledgerPin,'2026-12-18');
    ws.restore({...pkg.session,edition:res.ledgerPin},res.local);
    const post=await P.verify(pkg,env,ws.installed());
    assertArchive(post,version);
    await assertReexport(P,pkg,env,ws.installed());
    pkg.snapshot.fingerprints.lab='0'.repeat(64);
    const altered=await P.verify(pkg,env);assert(!altered.ok&&!altered.migration,'拒绝未知程序');
  }
});

test('全国实绩发布后，历史研究包锁定公布前的资料版本。未知台账、旧结果差异及本地改动不能迁移',async()=>{
  const {L,P,api}=await makeDock();
  const {source,publicRows}=L.packageContext();
  const env={manifest,source,publicRows,api,bench:json('data/forecast/dual-scale-forecast-benchmarks.json')};
  const session=(await P.read(read('docs/branch1-round100-standard.json'))).session;
  const pkg=await P.read(await P.save(session,{...env,publicRows:[]}));
  const original=await P.digest(pkg);
  const result=await P.verify(pkg,env);
  assert.equal(result.ok,false);
  assert.equal(result.migration,true);
  assert.equal(result.ledgerPin,'2026-12-18');
  assert.equal(await P.digest(pkg),original);
  const pinned={...session,edition:result.ledgerPin};
  const next=await P.read(await P.save(pinned,env));
  assert.deepEqual(next.snapshot.actuals,pkg.snapshot.actuals);
  assert.deepEqual(next.snapshot.results,pkg.snapshot.results);
  assert.equal((await P.verify(next,env)).ok,true);
  assert.equal((await P.verify(pkg,{...env,publicRows:publicRows.slice(0,1)})).migration,false);
  assert.equal((await P.verify(pkg,env,{...pinned,study:{...pinned.study,notes:'参数有修改'}})).migration,false);
  pkg.snapshot.results[0]['全国 2026 年用电量']+=1;
  assert.equal((await P.verify(pkg,env)).migration,false);
});

test('变更索引后仅接受已核验的上一版工作台脚本，模型和参数仍逐项核对',async()=>{
  const {L,P,api}=await makeDock();
  const {source,publicRows}=L.packageContext();
  const env={manifest,source,publicRows,api,bench:json('data/forecast/dual-scale-forecast-benchmarks.json')};
  const session=(await P.read(read('docs/branch1-round100-standard.json'))).session;
  const previous={...manifest,'stage-governance.js':'./stage-governance.08584ef0ec37.js'};
  const pkg=await P.read(await P.save(session,{...env,manifest:previous}));
  const check=await P.verify(pkg,env);
  assert.equal(check.migration,true);
  assert.equal(check.failed.length,1);
  assert.equal(check.labVersion,100);
  const other={...manifest,'stage-governance.js':'./stage-governance.unknown.js'};
  const alien=await P.read(await P.save(session,{...env,manifest:other}));
  assert.equal((await P.verify(alien,env)).migration,false);
  assert.equal((await P.verify(pkg,{...env,manifest:other})).migration,false);
});

test('前一版含第70轮验收记录的研究包可核实并重存，清单混搭不能迁移',async()=>{
  const {L,P,api}=await makeDock();
  const {source,publicRows}=L.packageContext();
  const env={manifest,source,publicRows,api,bench:json('data/forecast/dual-scale-forecast-benchmarks.json')};
  const session=(await P.read(read('docs/branch1-round100-standard.json'))).session;
  session.lab.inputs[70]={};
  const previous={...manifest,
    'stage-governance.js':'./stage-governance.08584ef0ec37.js',
    'site-check.js':'./site-check.958d5611c47f.js'};
  const body=await P.read(await P.save(session,{...env,manifest:previous}));
  const res=await P.verify(body,env);
  assert.equal(res.migration,true);
  assert.equal(res.labVersion,100);
  assert.equal(res.failed.length,1);
  await assertReexport(P,body,env);
  const mixed={...previous,'site-check.js':manifest['site-check.js']};
  const other=await P.read(await P.save(session,{...env,manifest:mixed}));
  assert.equal((await P.verify(other,env)).migration,false);
  assert.equal((await P.verify(body,{...env,manifest:mixed})).migration,false);
});

test('试用版检索轮次与原页面一致，目录仍含91项',()=>{
  const records=require('../lab-records'),G=require('../stage-governance');
  const table=f=>read('docs/'+f+'.csv').trim().split(/\r?\n/).slice(1).map(l=>l.slice(1,-1).split('","'));
  const pages=table('branch1-pages').slice(0,50).map(([group,section,title,page,href,description])=>({group,section,title,page,href,description}));
  const rows=G.catalog(pages,records.rounds),guide=table('branch1-round100-pages');
  assert.equal(rows.length,91);assert.equal(records.trialUpdates.length,10);assert.equal(guide.length,10);
  for(const [i,[n,title,paths,op]] of records.trialUpdates.entries()){
    assert.equal(n,i+91);assert.deepEqual(G.filterCatalog(rows,0,'第 '+n+' 轮').map(x=>x.href).sort(),[...paths].sort());
    assert.deepEqual(guide[i],[String(n),title,paths.map(p=>rows.find(x=>x.href===p).title).join('、'),paths.join('、'),op]);
  }
});
