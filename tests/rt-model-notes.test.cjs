'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const notes=require('../rt-model-notes.js');
const models=new Map([...read('app.js').matchAll(/\{id:"([^"]+)",tier:"[^"]+",tab:"([^"]+)"/g)].map(([,id,name])=>[id,name]));
const usage=JSON.parse(read('data/snapshot.js').split(/\r?\n/,1)[0].replace(/^.*?=/,'').replace(/;\s*$/,'')).toolUsage;

test('定量模型卡与主站入口、用途说明逐项对应，浏览器和本地加载结果一致',()=>{
  assert.equal(models.size,26);
  assert.deepEqual(Object.keys(notes).sort(),[...models.keys()].sort());
  const browser={};
  vm.runInNewContext(read('rt-model-notes.js'),browser);
  assert.deepEqual(JSON.parse(JSON.stringify(browser.RTModelNotes)),notes);
  for(const [id,name] of models){
    assert.equal(usage[id]?.name,name,id);
    if(usage[id].level==='暂缓')assert.match(notes[id].limit,/暂缓/,id);
  }
});
test('每个模型都提供独立场景、简明用途、取证要求和适用边界',()=>{
  const items=Object.values(notes);
  assert.equal(new Set(items.map(x=>x.example)).size,items.length);
  assert.ok(new Set(items.map(x=>x.group)).size<=5);
  for(const [id,m] of Object.entries(notes)){
    for(const key of ['group','intro','example','limit'])assert.ok(typeof m[key]==='string'&&m[key].trim(),id+' '+key);
    assert.ok(m.intro.length>=35&&m.intro.length<=70,id);
    assert.ok(m.example.length>=45&&m.example.length<=100,id);
    for(const list of [m.evidence,m.tags]){
      assert.ok(Array.isArray(list)&&list.length>=2&&list.every(v=>typeof v==='string'&&v.trim().length>0),id);
      assert.equal(new Set(list).size,list.length,id);
    }
  }
});
