// 在仓库根目录执行 node scripts/check_release_migration.cjs。
// 在内存中用原线上程序保存演示方案，再用工作树中的候选程序逐项回读。
// --before-fix 使用修复前的候选树复现问题。只接受下列已核实的树，禁止访问远端。
'use strict';
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const {createHash, webcrypto} = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname,'..');
const online = 'f36be02de3a697b932dd0dc4e4be67b96efcf03e'; // d4e58795 / 本地基线 24abb5d
const beforeFix = 'eafaf2385da3ebeea15f4b0c2c65c889a01d12a5'; // bbeace1
const fixture = 'docs/branch1-round100-standard.json';
const bench = 'data/forecast/dual-scale-forecast-benchmarks.json';
const inputs = new Set([fixture,bench,'data/forecast/monthly-updates.csv',
  ...['monthly','national','climate','cities','industry','sector','project'].map(s=>'data/forecast/'+s+'-study.json')]);
const clone = x => x === undefined ? undefined : JSON.parse(JSON.stringify(x));
const isModule = f => /^[a-z0-9._-]+\.js$/i.test(f);
const git = (args,input) => execFileSync('git',['--no-replace-objects',...args],{
  cwd:root, input, maxBuffer:64*1024*1024,
  env:{...process.env,GIT_NO_LAZY_FETCH:'1',GIT_ALLOW_PROTOCOL:'',GIT_TERMINAL_PROMPT:'0'}
});

// 用一批原始 blob 构造只读输入，避免检出覆盖工作树或在 Windows 上转换换行。
function archivedFiles(tree) {
  assert.ok(tree===online || tree===beforeFix);
  const list=git(['ls-tree','-rz',tree]).toString().split('\0');
  const blobs=[];
  for(const entry of list) {
    const m=/^100(?:644|755) blob ([a-f0-9]{40})\t(.+)$/.exec(entry);
    if(m && (isModule(m[2]) || inputs.has(m[2])))blobs.push([m[2],m[1]]);
  }
  const raw=git(['cat-file','--batch'],blobs.map(([,oid])=>oid+'\n').join(''));
  let at=0;
  const files=new Map();
  for(const [name,oid] of blobs) {
    const end=raw.indexOf(10,at);
    const [id,kind,n]=raw.toString('ascii',at,end).split(' ');
    assert.ok(id===oid && kind==='blob' && /^\d+$/.test(n),name);
    at=end+1;
    files.set(name,raw.subarray(at,at+Number(n)));
    at+=Number(n);
    assert.equal(raw[at++],10,name);
  }
  assert.equal(at,raw.length);
  return files;
}
function workingFiles() {
  const names=[...fs.readdirSync(root).filter(isModule),...inputs];
  return new Map(names.map(f=>[f,fs.readFileSync(path.join(root,f))]));
}
function build(files) {
  // 保持与 scripts/package_site.py 的 stage_hashed_file 一致。
  const manifest={};
  for(const [name,buf] of files)if(isModule(name)){
    const sha=createHash('sha256').update(buf).digest('hex').slice(0,12);
    manifest[name]='./'+name.slice(0,-3)+'.'+sha+'.js';
  }
  const read=f=>{
    assert.ok(files.has(f),'缺少公开资料或程序 '+f);
    return files.get(f).toString('utf8').replace(/^\uFEFF/,'');
  };
  const scripts=[
    'page-directory','lab-records','lab-workbench','project-core',
    ...(files.has('project-revisions.js')?['tracking-impact','project-revisions']:[]),
    'monthly-register','indicator-register','rolling-forecast','adaptive-forecast','research-scenarios',
    'forecast-review','rolling-study','scenario-workbench','batch6-forecast','peak-calibration',
    'peak-risk','interchange','endurance','cost-study','robustness','reinforcement','relief',
    'study-package','forecast-log','supply-review','exchange-review','study-package-ui'
  ].map(k=>new vm.Script(read(k+'.js'),{filename:k+'.js'}));
  return {scripts,read,manifest};
}

// 只模拟页面宿主、事件和下载。确认、取消、恢复后的核对和另存均走生产代码。
async function dock(bundle) {
  const downloads=[],blobs=new Map(),nodes=new Map(),listeners={};
  const querySelector=k=>{
    if(!nodes.has(k))nodes.set(k,{classList:{toggle(){}},remove(){},addEventListener(){},textContent:'',innerHTML:''});
    return nodes.get(k);
  };
  const hub={inert:false};
  const host={isConnected:true,closest:()=>hub,querySelector,setAttribute(){},removeAttribute(){},
    addEventListener(k,fn){listeners[k]=fn}};
  const context=vm.createContext({
    document:{querySelector:()=>null,querySelectorAll:()=>[],addEventListener(){},createElement(){
      return {click(){downloads.push(blobs.get(this.href))}};
    }},
    Blob:class {constructor(parts){this.text=parts.join('')}},
    URL:{createObjectURL(b){const id='blob:demo/'+downloads.length;blobs.set(id,b.text);return id},
      revokeObjectURL(id){blobs.delete(id)}},
    crypto:webcrypto,TextEncoder,structuredClone:clone,addEventListener(){},removeEventListener(){},setTimeout:fn=>fn(),
    fetch:async url=>{
      const file=url.replace(/^\.\//,'');
      assert.ok(inputs.has(file),'只读公开月表');
      const raw=bundle.read(file);
      return {ok:true,json:async()=>JSON.parse(raw),text:async()=>raw};
    },
    LabScriptManifest:{...bundle.manifest}
  });
  context.window=context;
  for(const script of bundle.scripts)script.runInContext(context);
  const roll=context.LabRolling,ws=context.LabScenarioUI.workspace;
  await roll.initialise();
  const base=JSON.parse(bundle.read(bench));
  const {source,publicRows}=roll.packageContext();
  const env={source,publicRows,bench:base,api:context.LabBatch6Forecast,manifest:context.LabScriptManifest};
  context.LabStudyDock.mount(host,ws,base,()=>ws.refresh());
  return {ws,env,P:context.LabStudyPackage,records:context.LabRoundRecords,downloads,hub,
    click:studyAction=>listeners.click({target:{closest:()=>({dataset:{studyAction}})}}),
    pick:(studyFile,text)=>listeners.change({target:{dataset:{studyFile},
      files:[{size:Buffer.byteLength(text),text:async()=>text}]}}),
    report:()=>querySelector('[data-study-result]').innerHTML,
    notice:()=>querySelector('[data-study-notice]').textContent};
}

function sample(lab,n){
  if(n==='all')return clone(lab);
  const part={version:lab.version,inputs:{},results:{}};
  if(n===70){
    part.inputs[70]={log:{},work:{build:{status:'',date:'',by:'',proof:'仅用于回读测试的验收草稿',version:''}}};
  }else{
    assert.ok(lab.inputs[n]||lab.results[n],'标准样例缺少专题 '+n);
    if(lab.inputs[n])part.inputs[n]=clone(lab.inputs[n]);
    if(lab.results[n])part.results[n]=clone(lab.results[n]);
  }
  return part;
}
async function rejectChanges(ui,archive){
  const {P,ws,env}=ui;
  const initial=ws.stamp();
  // 先验证普通损坏，再对有合法外层摘要的未知程序和内容变化做语义复核。
  const broken=JSON.parse(archive);
  broken.body.session.study.name='改动示例';
  await ui.pick('restore',JSON.stringify(broken));
  assert.match(ui.notice(),/校验失败/);
  for(const change of [
    body=>{body.snapshot.fingerprints.code='0'.repeat(64)},
    body=>{body.snapshot.fingerprints.lab='1'.repeat(64)},
    body=>{body.session.lab.inputs[69].title+='变动'},
    body=>{body.session.lab.results[54].summary+='变动'},
    body=>{body.session.book.items[0].settings.shift=1},
    body=>{
      const row=Object.values(body.snapshot.results)[0];
      const metric=Object.keys(row).find(k=>Number.isFinite(row[k]));
      assert.ok(metric,'演示包没有可供核验的结果字段');
      row[metric]+=1;
    },
    body=>{body.snapshot.fingerprints.inputs.climate='2'.repeat(64)}
  ]){
    const obj=JSON.parse(archive);
    change(obj.body);
    obj.sha256=await P.digest(obj.body);
    const raw=JSON.stringify(obj);
    const check=await P.verify(await P.read(raw),env);
    assert.ok(!check.ok&&!check.migration,'错误放行了已改动的研究包');
    await ui.pick('restore',raw);
    assert.doesNotMatch(ui.report(),/data-study-action="apply"/);
    await ui.click('apply');
    assert.equal(ws.stamp(),initial);
  }
  for(const name of ['research-scenarios.js','rolling-study.js','lab-workbench.js']){
    const manifest={...env.manifest,[name]:'./unknown.js'};
    const check=await P.verify(await P.read(archive),{...env,manifest});
    assert.ok(!check.ok&&!check.migration,'未知候选程序不可迁移 '+name);
  }
}

// 第 54 轮依赖 rolling-study，第 70 轮依赖 site-check。
// 两代程序各自合法，但同一包的模型与工作台必须来自同一版，重算外层摘要也不例外。
async function rejectMixed(ui,archive,fresh,n){
  const {P,env,ws}=ui;
  const old=JSON.parse(archive),latest=JSON.parse(fresh);
  const previous=old.body.snapshot.fingerprints,now=latest.body.snapshot.fingerprints;
  assert.notEqual(previous.code,now.code);
  assert.notEqual(previous.lab,now.lab);
  const stamp=ws.stamp();
  for(const [pkg,lab] of [[old,now.lab],[latest,previous.lab]]){
    pkg.body.snapshot.fingerprints.lab=lab;
    pkg.sha256=await P.digest(pkg.body);
    const raw=JSON.stringify(pkg);
    const result=await P.verify(await P.read(raw),env);
    assert.ok(!result.ok&&!result.migration,'错误放行跨代拼接摘要');
    await ui.pick('restore',raw);
    assert.doesNotMatch(ui.report(),/data-study-action="apply"/);
    await ui.click('apply');
    assert.equal(ws.stamp(),stamp);
  }
  const dependency=n===54?'rolling-study.js':'site-check.js';
  const manifest={...env.manifest,[dependency]:'./unknown.js'};
  const unknown=await P.verify(await P.read(archive),{...env,manifest});
  assert.ok(!unknown.ok&&!unknown.migration,'未知依赖不可迁移 '+dependency);
}

async function examine(previous,next,lab,n){
  const session=clone(previous.ws.installed());
  session.study.name='迁移验收 '+n;
  if(n)session.lab=sample(lab,n);
  const archive=await previous.P.save(session,previous.env);
  const verified=await previous.P.verify(await previous.P.read(archive),previous.env);
  assert.ok(verified.ok,'原版自验失败');
  const ui=await dock(next),{ws,P,env}=ui;
  if(n==='all')await rejectChanges(ui,archive);
  const original=ws.stamp();
  const old=await P.read(archive),preview=await P.verify(old,env);
  await ui.pick('restore',archive);
  assert.equal(ws.stamp(),original,'预检不得写入');
  assert.equal(preview.ok,false,'版本变化时不能报告完全一致');
  if(!preview.migration){
    assert.doesNotMatch(ui.report(),/data-study-action="apply"/);
    throw Error('不能迁移，差异包括'+preview.failed.map(x=>x.label).join('、'));
  }
  assert.match(ui.report(),/确认迁移旧版方案/);
  if(n==='all'){
    await ui.click('cancel');
    assert.equal(ws.stamp(),original,'取消后原会话必须保持不变');
    await ui.pick('restore',archive);
    assert.match(ui.report(),/确认迁移旧版方案/);
  }
  await ui.click('apply');
  assert.equal(ui.hub.inert,false);
  assert.match(ui.report(),/已迁移，请另存新版研究包/);
  assert.deepEqual(clone(ws.installed()),session,'恢复后方案、专题或成果发生变化');
  assert.ok(ws.dirty(),'迁移后仍需另存');
  await ui.click('save');
  assert.equal(ui.downloads.length,1,ui.notice());
  const fresh=ui.downloads[0],body=await P.read(fresh);
  assert.notEqual(fresh,archive);
  assert.deepEqual(clone(body.session),session);
  assert.deepEqual(clone(body.snapshot.results),clone(old.snapshot.results));
  assert.ok((await P.verify(body,env)).ok,'新版复算失败');
  await ui.pick('check',fresh);
  assert.match(ui.report(),/全部一致/);
  assert.equal(ws.dirty(),false);
  const reopened=await dock(next);
  await reopened.pick('restore',fresh);
  assert.match(reopened.report(),/确认恢复/);
  await reopened.click('apply');
  assert.match(reopened.report(),/恢复后核对[^<]*全部一致/);
  assert.deepEqual(clone(reopened.ws.installed()),session);
  if(n===54||n===70)await rejectMixed(reopened,archive,fresh,n);
}

// 标准教学包并未使用每个专题。这一项只覆盖清单组合，空草稿不代表已计算业务成果。
async function allDependencies(previous,next){
  const session=clone(previous.ws.installed());
  const rounds=previous.records.rounds.map(item=>item.round);
  assert.deepEqual(clone(rounds),Array.from({length:41},(_,i)=>i+30));
  const {env,P}=await dock(next);
  for(const group of [...rounds.map(k=>[k]),rounds]){
    const label=group.length===1?'第 '+group[0]+' 轮':'第 30—70 轮合集';
    session.lab={version:1,inputs:Object.fromEntries(group.map(k=>[k,{}])),results:{}};
    const archive=await previous.P.save(session,previous.env);
    assert.ok((await previous.P.verify(await previous.P.read(archive),previous.env)).ok,label+'原程序自验失败');
    const check=await P.verify(await P.read(archive),env);
    assert.ok(!check.ok&&check.migration,label+'未通过旧程序核对');
  }
}

async function main(){
  if(process.argv.length>3||process.argv[2]&&process.argv[2]!=='--before-fix')
    throw Error('请运行 node scripts/check_release_migration.cjs [--before-fix]');
  const baseline=build(archivedFiles(online));
  const next=build(process.argv[2]?archivedFiles(beforeFix):workingFiles());
  const previous=await dock(baseline);
  const lab=(await previous.P.read(baseline.read(fixture))).session.lab;
  const cases=[0,54,58,59,60,66,69,'all',70];
  const failures=[];
  for(const n of cases){
    const name=n==='all'?'整套工作台':n?'第 '+n+' 轮':'普通方案';
    try{
      await examine(previous,next,lab,n);
      console.log(name,'通过');
    }catch(e){
      failures.push(n);
      console.error(name,'失败',String(e.message).slice(0,250));
    }
  }
  console.log('原 8 项通过 '+(8-failures.filter(n=>n!==70).length)+'/8，附加第 70 轮'+(failures.includes(70)?'失败':'通过'));
  await allDependencies(previous,next);
  console.log('第 30—70 轮逐项 41/41 和同包依赖组合核对通过');
  if(failures.length)process.exitCode=1;
}

main().catch(e=>{console.error(e.message);process.exitCode=1});
