/* 51—53 轮仅使用仓库内归档及合成补录验证。 */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const R=require('../monthly-register.js'),Q=require('../stage-quality.js');
const read=k=>fs.readFileSync(path.join(__dirname,'..','data','forecast',k+'-study.json'),'utf8').replace(/^\uFEFF/,'');
const source=Object.fromEntries(['monthly','national','cities','industry','sector','project','climate'].map(k=>[k,JSON.parse(read(k))]));
const day='2026-12-15',env={source,r:R.load(source,[])};
const archive=Q.accounts(env,{},day);
const row=(id,period,a=archive)=>a.rows.find(x=>x.id===id&&x.period===period);
const ref={reviewer:'甲',reviewed:day,publisher:'合成来源',source:'测试年报第八页',note:'合成示例供测试',issued:'2024-06-21'};
const revision=(m,y,d,origin)=>['用电','广东','2026-11',String(m),String(y),'','','','','','',d,origin];
const events=R.decode(R.encode([R.columns,revision(820,9490,'2026-12-01','模拟首报'),revision(830,9520,'2026-12-06','模拟修订'),
  revision(830,9520,'2026-12-09','模拟修订新出处')]),source);

const local=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8').replace(/^\uFEFF/,'');
function checked(records={},parts={},at=day){
  const tables={national:Q.sourceIndex(local('data/forecast/national-electricity.csv')),
    south:Q.sourceIndex(local('data/forecast/south-five-monthly.csv')),
    southEvidence:JSON.parse(local('data/econ/south-monthly-sources.json')),annual:JSON.parse(local('data/econ/annual-review.json')),...parts};
  return Q.attachSources(Q.accounts(env,records,at),tables);
}
test('62 条差额与 155 条缺日期重合 35 条，另列 4 条累计差分，保留 208 条全量记录',()=>{
  const a=checked(),b=Q.monitor(a,[]);
  assert.deepEqual(Q.coverage(a),{priority:12,delta:62,missing:155,both:35,residual:4,leads:7,leadDates:7,sector:56,annual:10,split:27});
  const queries=['large','delta','date','both','clues','residual','all'];
  assert.deepEqual(queries.map(status=>Q.taskSelection(b,{status}).length),[12,62,155,35,7,4,186]);
  assert.equal(Q.taskSelection(b,{status:'both',region:'hn'}).length,17);
  assert.equal(Q.taskSelection(b,{status:'clues',region:'yn',year:'2025'}).length,2);
  const full=Q.completeRows(a,b),q=Q.verifyRows(b);
  assert.equal(full.length,209);assert.deepEqual(full.slice(0,187),q);
  assert.equal(new Set(full.slice(1).map(r=>r[1]+'|'+r[2])).size,208);
  assert.ok(full.every(r=>r.length===full[0].length));
  const x=row('gx','2025-06',a),keep=Q.entry(51,x,{...ref,kind:'keep',issued:'2025-07-30'},day);
  const next=checked({51:{records:{'gx|2025-06':keep}}});
  assert.equal(Q.coverage(next).priority,11);assert.equal(Q.coverage(next).missing,155);
  assert.equal(Q.monitor(next,[]).tasks.length,186);assert.equal(Q.coverage(next).both,34);
});

test('全国差额按四项与剩余量核对，分项不符时停用分解，省区不套用全国分项',()=>{
  const a=checked(),cn=a.flags.filter(x=>x.id==='cn');
  const large=cn.filter(x=>Math.abs(x.delta)>=10);assert.equal(large.length,9);
  assert.ok(large.every(x=>x.evidence.parts.top==='第二产业'));
  for(const x of cn){
    const p=x.evidence.parts;
    assert.equal(p.values.reduce((s,v)=>s+v,0)+p.residual,x.delta);
  }
  assert.deepEqual(row('cn','2024-05',a).evidence.parts.values,[1,-153,0,-1]);
  assert.equal(row('cn','2026-08',a).evidence.parts.residual,-2);
  assert.equal(row('gd','2024-04',a).evidence.next,-14);
  assert.equal(row('gd','2025-07',a).evidence.next,-10.813011);
  assert.equal(row('gx','2025-06',a).evidence.sector.gap,.005);
  assert.equal(row('gx','2025-06',a).evidence.parts,null);
  assert.equal(row('gx','2025-02',a).evidence.sector,null);
  assert.equal(row('hn','2025-02',a).evidence.sector,null);
  const national=Q.sourceIndex(local('data/forecast/national-electricity.csv'));
  national.get('2024-05').secondary='';
  assert.equal(row('cn','2024-05',checked({},{national})).evidence.parts,null);
  national.get('2024-04').ytd='1';
  assert.equal(row('cn','2024-05',checked({},{national})).compare.state,'待复核');
});

test('旁证日期按地区、统计期及资料时点匹配，不回填首次发布日期，另表缺失时保留原待核事项',()=>{
  const a=checked(),x=row('gx','2026-10',a);
  assert.equal(x.evidence.leads.length,2);assert.equal(x.evidence.leads[0].date,'2026-11-30');
  assert.equal(x.published,'');assert.equal(a.manualDates.length,0);
  assert.equal(row('gx','2026-09',a).evidence.leads.length,0);
  assert.equal(row('gx','2026-10',checked({}, {},'2026-11-29')).evidence.leads.length,0);
  assert.equal(row('gd','2026-10',a).evidence.leads[0].text.includes('仅有增速'),true);
  const doc=JSON.parse(local('data/econ/south-monthly-sources.json'));
  doc.sources.gx.url='javascript:alert(1)';
  assert.equal(row('gx','2026-10',checked({},{southEvidence:doc})).evidence.leads.length,0);
  const empty=checked({},{southEvidence:null,annual:null});
  assert.equal(empty.referenceGaps.length,2);assert.equal(Q.coverage(empty).leads,0);
  assert.equal(Q.monitor(empty,[]).tasks.length,186);
});

test('用电复核可按任务类型切换，导出筛选、全项和全部待办，离开前保留未登记提醒',async()=>{
  const host={innerHTML:'',querySelector:()=>({})},files=[],editing=[];
  const ctx={get:()=>null,publish:()=>{},link:()=>'',research:async()=>env,read:async f=>local(f),
    editing:value=>editing.push(value),csv:(_name,rows)=>files.push(rows)};
  const click=qty=>host.onclick({target:{closest:()=>({dataset:{qty}})}});
  await Q.mount(host,{...ctx,round:53});
  assert.match(host.innerHTML,/#load\/lab\/51\/cn\/2024-05/);
  assert.match(host.innerHTML,/#load\/lab\/52\/gx\/2025-06/);
  host.onchange({target:{dataset:{qFilter:'status'},value:'clues'}});
  click('export');click('complete');click('tasks');
  assert.deepEqual(files.map(f=>f.length),[8,209,187]);
  await Q.mount(host,{...ctx,round:51});
  host.oninput({target:{dataset:{qEntry:'note'}}});click('cancel');
  assert.deepEqual(editing,[true,false]);
});

test('月表按差额绝对值排序，与累计反推、首两月合计分列',()=>{
  const a=archive;
  assert.deepEqual([a.rows.length,a.flags.length,a.undated.length],[208,62,155]);
  assert.equal(Q.filtered(51,a,{status:'large'}).length,12);
  assert.deepEqual([a.flags[0].place,a.flags[0].period,a.flags[0].delta],['全国','2024-05',-153]);
  assert.ok(a.flags.every((x,i)=>!R.pair(x.period)&&x.type==='单月列报'&&(!i||Math.abs(x.delta)<=Math.abs(a.flags[i-1].delta))));
  assert.equal(Q.filtered(52,a,{status:'residual'}).length,4);
  assert.equal(row('cn','2025-12').change,9080);
  assert.equal(row('cn','2025-02').change,null);
  assert.ok(row('cn','2023-05').monthURL);
  assert.equal(Q.filtered(52,a,{region:'gd',year:'2024',status:'absent'}).length,11);
});

test('纠偏建议保留原始单月及累计，并检查相邻下期变化',()=>{
  const x=row('cn','2024-05'),snapshot=JSON.stringify(x);
  const month=Q.entry(51,x,{...ref,kind:'month',value:'7598'},day);
  assert.equal(month.value,7598);
  const testMonth=Q.estimate(x,'month',7598),testTotal=Q.estimate(x,'total',38523);
  assert.equal(testMonth.delta,0);assert.equal(testMonth.nextDelta,null);
  assert.equal(testTotal.delta,0);assert.equal(testTotal.nextDelta,-153);
  assert.equal(Q.estimate(row('cn','2024-11'),'total',89685).nextEstimate,8836);
  const saved={51:{records:{'cn|2024-05':month}}};
  const a=Q.accounts(env,saved,day);
  assert.equal(a.flags.length,62);assert.equal(a.flags[0].review.value,7598);
  assert.equal(a.flags[0].actual,7751);assert.equal(JSON.stringify(x),snapshot);
  const changed={...x,previous:{...x.previous,ytd:x.previous.ytd+1}};
  assert.notEqual(month.version,Q.entry(51,changed,{...ref,kind:'month',value:7598},day).version);
});

test('校验必需依据、复核日期、建议值与来源，待查事项可单独留痕',()=>{
  const x=archive.flags[0];
  for(const bad of [{source:''},{source:'javascript:alert(1)'},{publisher:'待核'},{issued:'2024-05-31'},
    {reviewed:'2024-06-19'},{value:'-1'},{value:'7751'},{value:'7598.0000001'},{kind:'keep'}]){
    assert.throws(()=>Q.entry(51,x,{...ref,kind:'month',value:7598,...bad},day));
  }
  assert.throws(()=>Q.estimate(x,'total',x.following.ytd));
  assert.throws(()=>Q.estimate(row('cn','2025-12'),'month',9123));
  assert.throws(()=>Q.entry(52,x,{...ref,kind:'initial'},day),/晚于原记录/);
  assert.throws(()=>Q.entry(52,x,{...ref,kind:'source'},day),/发布日期/);
  assert.equal(Q.entry(51,x,{kind:'wait',reviewer:'甲',reviewed:day,note:'追查原文'},day).source,'');
});

test('证据分为出处、首次发布日期和修订日期，过期记录不计入已补全',()=>{
  const x=row('gd','2024-05');
  const register=kind=>Q.entry(52,x,{...ref,kind,issued:kind==='source'?'':ref.issued},day);
  for(const kind of ['initial','revision','source']){
    const a=Q.accounts(env,{52:{records:{'gd|2024-05':register(kind)}}},day);
    assert.equal(a.undated.length,155);
    assert.equal(a.manualDates.length,kind==='initial'?1:0);
    assert.equal(row('gd','2024-05',a).published,'');
  }
  const mismatch=Q.accounts(env,{52:{records:{'gd|2024-05':{...register('initial'),version:'旧版记录'}}}},day);
  assert.equal(mismatch.stale.length,1);assert.equal(mismatch.manualDates.length,0);
  assert.equal(Q.filtered(52,mismatch,{status:'stale'}).length,1);
});

test('差异、日期缺项和累计推算逐期去重，两类登记独立处理',()=>{
  const tasks=storage=>Q.monitor(Q.accounts(env,storage,day),[]).tasks;
  const x=row('gd','2024-05'),review=Q.entry(51,x,{...ref,kind:'keep'},day),trace=Q.entry(52,x,{...ref,kind:'initial'},day);
  const states={51:{records:{'gd|2024-05':review}},52:{records:{'gd|2024-05':trace}}};
  assert.equal(tasks({}).length,186);
  assert.equal(tasks({51:states[51]}).length,186);
  assert.equal(tasks({52:states[52]}).length,186);
  assert.equal(tasks(states).length,185);
  states[51].records['gd|2024-05']=Q.entry(51,x,{...ref,kind:'month',value:x.change.toFixed(6)},day);
  assert.equal(tasks(states).length,186);
});

test('增量监控按当前版和已结束月份列示，后版不得进入前版对照',()=>{
  const a=Q.gaps(env,day);assert.equal(a.closed,'2026-11');assert.equal(a.list.length,14);
  assert.deepEqual(['用电','分项','工业','气温'].map(k=>a.list.filter(x=>x.kind===k).length),[6,3,5,0]);
  const initial=R.load(source,events,'2026-12-01'),second=R.load(source,events,'2026-12-06'),third=R.load(source,events);
  assert.equal(Q.gaps({r:initial,source},day).list.length,13);
  assert.equal(Q.changes(initial,events,day)[0].status,'首次补录');
  assert.equal(Q.changes(second,events,day)[0].status,'数值修订');
  assert.equal(Q.changes(third,events,day)[0].status,'来源调整');
  assert.equal(Q.changes(third,events,day)[0].priorDate,'2026-12-06');
  assert.equal(Q.changes(third,events,'2026-12-07')[0].status,'日期异常');
  assert.equal(Q.gaps({r:third,source},'2026-12-07').list.length,14);
  const jan=Q.gaps(env,'2027-02-15'),feb=Q.gaps(env,'2027-03-15');
  assert.ok(jan.list.some(x=>x.kind==='气温'&&x.period==='2027-01'));
  assert.ok(jan.list.filter(x=>x.period==='2027-01').every(x=>x.kind==='气温'));
  assert.equal(feb.list.filter(x=>x.period==='2027-02'&&x.kind==='工业').length,0);
  assert.equal(feb.list.filter(x=>x.period==='2027-02'&&x.kind==='用电').length,6);
});

test('工作台页面处理未登记修改、核对、导出、回读及只读旧证据',async()=>{
  const nodes=new Map(),items={},results={},files=[];
  const host={isConnected:true,innerHTML:'',querySelector(k){if(!nodes.has(k))nodes.set(k,{value:''});return nodes.get(k)}};
  const ctx={get:n=>items[n]||null,set:(n,v)=>items[n]=v,publish:(n,v)=>results[n]=v,
    link:(k,label)=>'<a href="#load/lab/'+k+'">'+label+'</a>',research:async()=>env,csv:(name,rows)=>files.push({name,rows})};
  const render=async round=>Q.mount(host,{...ctx,round});
  const set=(k,v)=>{host.querySelector('[data-q-entry="'+k+'"]').value=String(v)};
  const click=(cmd,target='')=>host.onclick({target:{closest:()=>({dataset:{qty:cmd,target}})}});
  const receipt=()=>host.querySelector('[data-q-message]').textContent;
  await render(51);assert.match(host.innerHTML,/差额清单/);
  Object.entries({...ref,kind:'month',value:'7598',reviewed:'2024-06-22',note:'<strong>核对示例</strong>'}).forEach(([k,v])=>set(k,v));
  host.oninput({target:{dataset:{qEntry:'value'}}});
  click('export');assert.equal(files.length,0);assert.match(receipt(),/登记/);
  click('save');assert.equal(items[51].records['cn|2024-05'].value,7598);
  assert.ok(!host.innerHTML.includes('<strong>核对示例</strong>'));
  click('export');click('records');assert.deepEqual(files.map(x=>x.rows.length),[63,2]);
  await render(52);assert.match(host.innerHTML,/逐期来源清单/);click('export');assert.equal(files.at(-1).rows.length,209);
  await render(53);assert.ok(host.innerHTML.includes('#data/updates'));
  click('tasks');assert.equal(files.at(-1).rows.length,187);
  assert.ok(files.every(x=>x.rows.every(r=>r.length===x.rows[0].length)));
  assert.ok([51,52,53].every(i=>results[i].metrics.length&&results[i].source&&results[i].limits));
});
