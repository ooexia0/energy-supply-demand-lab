// 历史文件保持原样。只有逐项复算通过且差异集合完全符合版本记录时，才允许确认迁移。
const assert=require('node:assert/strict');
function assertArchive(result,labVersion=0,firstEdition=false){
  const expected=['版本及内容/模型程序','归档内容/气温','归档内容/城市气温'];
  if(result.ledgerPin){
    assert.equal(result.ledgerPin,'2026-12-18');
    expected.push('版本及内容/公开补录','研究信息/资料版本');
    for(const label of ['保供稳健性/稳健性及分省核对表','分省补强/分省逐时归因与配置比较']){
      if(result.rows.some(x=>x.group+'/'+x.label===label&&x.a!=='未测算'))expected.push(label);
    }
  }
  if(labVersion)expected.push('研究工作台/已存参数、成果快照与程序摘要');
  if(firstEdition)expected.push('版本及内容/模型版本');
  const labels=Array.from(result.failed,x=>x.group+'/'+x.label).sort();
  assert.deepEqual(labels,expected.sort());
  assert.equal(result.ok,false);
  assert.equal(result.migration,true);
  assert.equal(result.weatherUpgrade,true);
  assert.equal(result.labVersion,labVersion);
  assert.equal(result.labUpgrade,labVersion!==0);
  assert.ok(result.rows.some(x=>x.group==='原始基准 结果'&&x.ok));
}
async function assertReexport(P,body,env,session=body.session){
  const check=await P.verify(body,env,session);
  const previous=body.snapshot.fingerprints.publicRows===await P.digest([])&&env.publicRows.length>0;
  if(previous)assert.equal(check.ledgerPin,'2026-12-18');
  const restored=previous?{...session,edition:check.ledgerPin}:session;
  const saved=await P.read(await P.save(restored,env));
  assert.equal(await P.digest(saved.session),await P.digest(previous?{...body.session,edition:'2026-12-18'}:body.session));
  assert.equal(await P.digest(saved.snapshot.actuals),await P.digest(body.snapshot.actuals));
  if(previous)assert.equal(await P.digest(saved.snapshot.results),await P.digest(body.snapshot.results));
  const checked=await P.verify(saved,env);
  assert.equal(checked.ok,true);
  assert.equal(checked.migration,false);
  assert.equal(checked.failed.length,0);
}
// 线上 d4e58795 的程序清单。只在模拟“仅工作台升级”时使用，避免用空清单冒充某次发布。
function publishedManifest(){
  const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
  const root=path.resolve(__dirname,'..');
  const known=Object.fromEntries(fs.readdirSync(root).filter(f=>f.endsWith('.js')).map(f=>{
    const hash=createHash('sha256').update(fs.readFileSync(path.join(root,f))).digest('hex').slice(0,12);
    return [f,'./'+f.slice(0,-3)+'.'+hash+'.js'];
  }));
  return {...known,'stage-governance.js':'./stage-governance.08584ef0ec37.js',
    'research-scenarios.js':'./research-scenarios.71e6bb072908.js',
    'rolling-study.js':'./rolling-study.6a631b27e7b1.js','site-check.js':'./site-check.30585ae8e757.js'};
}
module.exports={assertArchive,assertReexport,publishedManifest};
