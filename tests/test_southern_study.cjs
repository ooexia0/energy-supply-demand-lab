'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
function load(){
  const window={LabIntelData:JSON.parse(read('data/snapshot.js').split(/;\r?\n/)[0].replace(/^window.LabIntelData=/,'').replace(/;\r?$/,''))};
  const events={};
  const env={window,Blob,URL:{createObjectURL(blob){window.blob=blob;return 'blob:csv';},revokeObjectURL(){}},
    document:{createElement(){return {click(){},remove(){}};},body:{append(){}}},setTimeout(){}};
  vm.runInNewContext(read('batch4-econ.js'),env);
  const mount={querySelector(){return {addEventListener(k,f){events[k]=f;}};}};
  return {mount,events,window,env};
}

test('南方月度研究采用同一快照，导出不以云南差分补齐单月或取代经营区累计',async()=>{
  const {window:w,events,mount}=load();
  w.LabBatch4Econ.renderSouthernStudy(mount);
  assert.match(mount.innerHTML,/3\.1个百分点/);assert.match(mount.innerHTML,/3 \/ 5/);
  assert.match(mount.innerHTML,/257\.98/);assert.match(mount.innerHTML,/266\.12/);
  assert.match(mount.innerHTML,/0\.0198/);assert.doesNotMatch(mount.innerHTML,/NaN|undefined/);
  events.click();const lines=(await w.blob.text()).split('\r\n');
  const rows=lines.map(line=>line.slice(1,-1).split('","'));
  assert.ok(rows.every(r=>r.length===15));
  const get=(p,k)=>rows.find(r=>r[0]===p&&r[3]===k);
  assert.deepEqual(get('云南','待补').slice(4,7),['','亿千瓦时','']);
  assert.equal(get('云南','累计差分推算，不参与加总')[4],'266.12');
  assert.equal(get('南方电网经营区','累计同比，未列总量')[6],'6.8');
  assert.equal(get('南方五省区','缺直接记录，不合计')[4],'');
  assert.match(get('广西','初步数据')[14],/t28395499/);
  assert.equal(get('广西','同比，非工业用电')[6],'-1.5');
  assert.match(get('广西','同比，非工业用电')[14],/M0004465\.csv$/);
  assert.equal(rows.find(r=>r[0]==='广西'&&r[2]==='工业用电')[6],'5.4');
  assert.equal(rows.find(r=>r[0]==='广西'&&r[2]==='第三产业用电')[4],'44.8');
  delete w.LabIntelData.southMonthly;w.LabBatch4Econ.renderSouthernStudy(mount);
  assert.match(mount.innerHTML,/未载入/);assert.doesNotMatch(mount.innerHTML,/6\.8%/);
});

test('原油累计卡片固定海关同期发布口径，缺资料不以分月加总替代',async()=>{
  const {window:w,env,mount}=load();
  env.fetch=async uri=>{assert.doesNotMatch(uri,/S0027235/);return {ok:false};};
  vm.runInNewContext(read('hotspot.js'),env);
  await w.LabHotspot.stats(mount,'hormuz-2026');
  assert.match(mount.innerHTML,/15\.1%.*39,989\.5.*english\.customs\.gov\.cn/);
  assert.doesNotMatch(mount.innerHTML,/15\.2%/);
  w.LabIntelData.crudeImports=null;await w.LabHotspot.stats(mount,'hormuz-2026');
  assert.match(mount.innerHTML,/待核/);
});
