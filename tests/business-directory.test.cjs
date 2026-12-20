const test=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const read=f=>fs.readFileSync(path.resolve(__dirname,'..',f),'utf8');
const records=require('../lab-records.js');
const window={LabRoundRecords:records};
vm.runInNewContext(read('page-directory.js'),{window});
const D=window.LabDirectory;
test('业务和栏目检索共用登记表，原试用版91项仍能逐一核查',()=>{
  assert.equal(typeof D.registry,'function');
  const list=D.registry(), keys=new Set(list.map(r=>r.key));
  assert.equal(keys.size,list.length);
  assert.ok(keys.size>=169);
  for(const row of read('docs/branch1-pages.csv').trim().split(/\r?\n/).slice(1)){
    const href=row.split('","')[4];
    assert.ok(keys.has(href.slice(1)),href);
  }
  assert.equal(list.filter(r=>r.round).length,41);
  assert.equal(list.filter(r=>r.kind==='模型').length,26);
  assert.equal(new Set(list.map(r=>r.top)).size,11);
  for(const r of list){
    assert.ok(r.label&&r.note&&r.group&&r.kind&&r.title,r.key);
    assert.ok(keys.has(r.target),r.target);
    assert.ok(r.task>=1&&r.task<=8,r.label);
    assert.match(r.key,/^[a-zA-Z0-9_/-]+$/);
  }
  const by=Object.fromEntries(list.map(r=>[r.key,r]));
  assert.equal(by['hotspot/projects/due'].target,'hotspot/projects');
  assert.equal(by['tools/fuel/peak'].target,'tools/fuel');
  assert.equal(by['hotspot/planning/compute'].top,'研究');
  assert.ok(by['load/lab/48'].aliases.includes('#workbench'));
  assert.ok(!keys.has('workbench')&&!keys.has('verify'));
  for(const key of ['hotspot/review','hotspot/assessment','hotspot/daily','graph','ontology','hotspot/grid-storage-15fyp-2026'])
    assert.ok(keys.has(key),key);
});
test('模型目录与工具实际登记项一致，参数和对照视图不重复记为模型',()=>{
  assert.ok(D.registry);
  const modelIds=[...read('app.js').matchAll(/\{id:"([^"]+)",tier:"[^"]+",tab:"([^"]+)"/g)].map(m=>'tools/'+m[1]);
  assert.deepEqual(Array.from(D.registry().filter(x=>x.kind==='模型'),x=>x.key).sort(),modelIds.sort());
});
