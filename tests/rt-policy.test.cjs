// 本地离线运行，使用内存中的容器替身，无浏览器、联网或磁盘写入。
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const p=require('../rt-policy.js');
const read=name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8');
const rows=(id,...a)=>a.map(values=>p.blank(id,values));
const asJson=file=>JSON.parse(read(file));

test('政策研究十项工具均具备问题、独立结果、空白记录和可用模型入口',()=>{
  const app=read('app.js');
  const trial=p.createBook(true),personal=p.createBook(false);
  assert.deepEqual(p.items.map(x=>x.id),Array.from({length:10},(_,i)=>'p'+String(i+1).padStart(2,'0')));
  for(const {id,question,tools} of p.items){
    assert(question.length>8&&tools.length);
    for(const key of tools)assert(app.includes('id:"'+key+'"'),key);
    const result=p.summarize(id,trial.rows[id]);
    assert(result.body.length>1,id);
    for(const line of result.body)assert.equal(line.length,result.headers.length,id);
    assert.match(p.resultMarkup(id,trial.rows[id]),/rtp-table|rtp-path/);
    assert.equal(p.summarize(id,personal.rows[id]).count,0,id);
    assert(p.csvRows(trial,id).every((row,i,a)=>row.length===a[0].length));
    assert.equal(p.editorMarkup(id,personal.rows[id][0]).match(/data-rtp-field=/g).length,p.configs[id].fields.length);
  }
});

test('制发、公开和施行分开记录，未知或不存在的日期置于末尾',()=>{
  const list=rows('p01',['待核',''],['实施','2027-01-01','施行日'],['公布','2026-09-05','公开日'],['错误日期','2026-02-29']);
  const x=p.summarize('p01',list);
  assert.deepEqual(x.body.map(v=>v[2]),['公布','实施','待核','错误日期']);
  assert.equal(x.body[2][0],'日期待核');
  assert.equal(list[0].v[0],'待核');
  assert.equal(p.validDate('2024-02-29'),true);
});

test('未分类措施单列，交叉矩阵不覆盖同一目标措施的不同意见',()=>{
  const coded=p.summarize('p02',rows('p02',['新增计量','供给型'],['待分类']));
  assert.deepEqual(coded.bars.map(x=>x[1]),[1,0,0]);
  assert.match(coded.summary,/待编码 1 项/);
  const matrix=p.summarize('p03',rows('p03',['保供','响应','直接支撑'],['保供','响应','待验证'],['消纳','']));
  assert.deepEqual(matrix.body,[['保供','意见不一'],['消纳','']]);
  assert.match(matrix.summary,/保供、消纳/);
});

test('地方资料缺失时不沿用“一致”，措施对和主体均需完整条件',()=>{
  const against=p.summarize('p04',rows('p04',['甲','时段','国家要求','','一致']));
  assert.equal(against.body[0][4],'待补资料');
  const rel=p.summarize('p05',rows('p05',['响应','补贴','','可能重复'],['响应','补贴','晚峰','可能重复']));
  assert.equal(rel.body[0][1],'交集待核');
  assert.match(rel.summary,/1 组可能/);
  const actors=p.summarize('p06',rows('p06',['甲','较高','较低'],['乙','较低','较高'],['丙','较高']));
  assert.deepEqual(actors.body,[['影响力较高','','甲'],['影响力较低','乙','']]);
  assert.match(actors.summary,/1 项未归类/);
});

test('影响传导同时检查验证与反证，建议检查缺项，不给出实施评级',()=>{
  const r=p.summarize('p07',rows('p07',['价格','约束','错峰','晚峰下降','账单','']));
  assert.match(r.summary,/1 条待补/);
  const suggest=p.summarize('p10',rows('p10',['核验晚峰负荷','园区','有权限','分时电量','计量成本','净减量','']));
  assert.equal(suggest.body[0][4],'调整或退出条件');
});

test('实施效果显示两组变化及差值，不以缺失代零，也不把差值当作实际政策成效',()=>{
  assert.deepEqual(p.effect(['','','48','42','45','43']),{participant:-6,control:-2,delta:-4});
  assert.deepEqual(p.effect(['','','0.3','0.2','0.1','0']),{participant:-0.1,control:-0.1,delta:0});
  for(const v of ['','   ','-1','1e3','0.00555','NaN','Infinity','1200000000','12MW','12,000']){
    assert.equal(p.effect(['','',v,'0','45','43']),null,v);
  }
  const r=p.summarize('p08',rows('p08',['案例','','0','0','0','0'],['待核']));
  assert.deepEqual(r.body.map(x=>x[3]),['0','数据待补']);
  assert.match(r.summary,/不能直接认定/);
});

test('相同午间增量可对应不同晚峰净减，回补超过转出量时保留负号',()=>{
  assert.deepEqual(p.scenario(['A','20','80','3']),{addition:20,shifted:16,net:13});
  assert.deepEqual(p.scenario(['B','20','10','4']),{addition:20,shifted:2,net:-2});
  assert.equal(p.scenario(['C','0.3','10','0.03']).net,0);
  assert.equal(p.scenario(['D','0','100','0']).net,0);
  for(const v of ['100.01','-10','',null,'55%'])assert.equal(p.scenario(['E','20',v,'0']),null);
  const trial=p.createBook(true);trial.selected.p09=3;
  const packet=p.proposal(trial,'p09');
  assert.equal(packet.policy,'p09');
  assert.match(packet.title,/教学/);
  assert.match(packet.notes,/晚峰净减量.*-2/);
  assert(p.csvRows(trial,'p09').some(x=>x[0]==='出现集中回补'&&x[3]===-2));
});

test('真实目录可检索附件段落，保留文号和原始链接，省级规划仅作为摘编',()=>{
  const catalog=asJson('data/chunks/policies.json'),plans=asJson('data/planning/china-15fyp-panorama.json');
  const docs=p.catalogue(catalog,asJson('data/policy-text/index.json'),plans);
  assert.equal(docs.length,catalog.items.length+plans.provinces31.length);
  const d=p.filterDocs(docs,'电力中长期市场基本规则 分时电价水平','国家文件').find(q=>q.anchor==='#policy/longterm-1656');
  assert(d);
  const hit=p.matches(d,'分时电价水平').find(line=>line.text.includes('第三十五条'));
  assert(hit&&hit.locator.includes('第 '));
  const s=p.cite(d,hit),record=p.blank('p01');
  assert.match(s.url,/^https?:/);
  assert(p.addSource(record,s,'p01'));
  assert(!p.addSource(record,s,'p01'));
  assert.equal(record.v[0],d.title);
  assert.notEqual(record.v[2],'施行日');
  const gd=p.filterDocs(docs,'广东','省级规划摘编').find(x=>x.region==='广东');
  const ref=p.cite(gd,gd.lines[0]);
  assert.equal(ref.status,'待核摘编');
  const comparison=p.blank('p04');
  p.addSource(comparison,ref,'p04');
  assert.equal(comparison.v[0],'广东');
  assert.equal(comparison.v[3],'');
  assert.equal(ref.dateType,'资料更新日');
});

test('逐表转入保留依据，不覆盖已填记录，关联出处与研究记录一起导出',()=>{
  const book=p.createBook(false);
  const s={title:'模拟文号',locator:'附件第1段',anchor:'#policy/test',status:'待核',url:'',level:'国家文件'};
  book.rows.p01[0]=p.blank('p01',['试点','2027-01-01','施行日','用户','调节服务'],[s]);
  book.rows.p02[0].v[0]='手工录入';
  assert.equal(p.transfer(book,'p01',book.rows.p01[0]),'p02');
  assert.equal(book.rows.p02[0].v[0],'手工录入');
  assert.equal(book.rows.p02[1].v[0],'调节服务');
  book.rows.p02[1].sources.pop();
  assert.equal(book.rows.p01[0].sources.length,1);
  assert.match(JSON.stringify(p.csvRows(book)),/附件第1段/);
  for(let i=1;i<p.items.length-1;i++){
    const id=p.items[i].id;
    assert.equal(p.transfer(book,id,p.createBook(true).rows[id][0]),p.items[i+1].id);
  }
  assert.equal(p.transfer(book,'p10',book.rows.p10[0]),null);
});

test('文本、链接和 CSV 导出均防止用户输入变成可执行内容',()=>{
  const docs=p.catalogue({items:[{id:'x',title:'<b>条款</b>',url:'javascript:alert(1)'}]},
    {documents:{x:{paragraphs:['</blockquote><img onerror="alert(1)">']}}});
  const book=p.createBook(false),host={};
  p.renderPicker(host,book,{docs,missing:[]},'p01');
  assert.doesNotMatch(host.innerHTML,/<img|javascript:alert|<b>条款/);
  for(const {id} of p.items){
    const r=book.rows[id][0];
    r.v[0]='</textarea><img src=x>';
    assert.doesNotMatch(p.editorMarkup(id,r)+p.resultMarkup(id,[r]),/<img/);
    r.v[0]=' =SUM(2,3)';
    assert(p.csvRows(book,id).some(row=>row.includes("' =SUM(2,3)")));
  }
});

test('用户界面按步骤更新，切换教学与我的课题保持独立，重复挂载时清理监听器',()=>{
  const refs=new Map(),listeners=new Map(),host={
    querySelector(selector){
      if(!refs.has(selector))refs.set(selector,{innerHTML:'',setAttribute(){},focus(){},scrollIntoView(){}});
      return refs.get(selector);
    },
    addEventListener(k,fn){assert(!listeners.has(k));listeners.set(k,fn)},
    removeEventListener(k){listeners.delete(k)}
  };
  const click=rtpAct=>listeners.get('click')({target:{closest:()=>({dataset:{rtpAct}})}});
  const put=(ix,value)=>listeners.get('input')({target:{dataset:{rtpField:String(ix)},value}});
  const outputs=[];
  const ctx={download:(name,body)=>outputs.push([name,body]),csv:JSON.stringify,openPlan:data=>outputs.push(data)};
  p.render(host,'p09',ctx);
  assert.match(host.innerHTML,/教学示例/);
  click('personal');
  assert.match(refs.get('[data-rtp-results]').innerHTML,/0 条记录/);
  put(0,'自填试算');put(1,'10');put(2,'80');put(3,'2');
  click('add');put(0,'另一个情景');click('remove');click('undo');click('save');
  assert.match(outputs[0][1],/另一个情景/);
  click('demo');click('save');assert.doesNotMatch(outputs[1][1],/另一个情景/);
  const dispose=p.render(host,'p05',ctx);click('personal');click('all');
  assert.match(outputs[2][1],/自填试算/);
  click('plan');assert.equal(outputs[3].policy,'p05');
  dispose();assert.equal(listeners.size,0);
});

const unrelated=/电力|用电|晚峰|电价|兆瓦|移峰|电量|#tools\//;
test('国家、制造业和公司案例分别覆盖十个步骤，通用课题没有预填电力结论',()=>{
  const expected={nation:'治理',industry:'制造业',company:'客服'};
  for(const key of Object.keys(expected)){
    const scope=p.demoScope(key),b=p.createBook(true,scope);
    assert.equal(b.scope.levels[0],key);
    assert(b.title.includes(expected[key]));
    assert.equal(b.items.length,10);
    const exported=p.csvRows(b);
    assert.equal(exported.filter(row=>row[0]==='工具').length,10);
    assert.match(JSON.stringify(exported),/教学假设/);
    assert.doesNotMatch(JSON.stringify(exported),unrelated);
    for(const item of b.items){
      const id=item.id,first=b.rows[id][0],spec=b.config[id];
      assert.equal(item.tools.length,0);
      assert.equal(first.v.length,spec.fields.length);
      assert(p.summarize(id,b.rows[id]).count>=2);
      for(const row of b.rows[id])spec.fields.forEach((f,i)=>{
        if(f.options&&row.v[i])assert(f.options.includes(row.v[i]),key+id+row.v[i]);
      });
      assert.doesNotMatch(p.editorMarkup(id,first)+p.resultMarkup(id,b.rows[id]),unrelated);
      const plan=p.proposal(b,id);
      assert.equal(plan.scope.aim,scope.aim);
      assert(plan.notes.includes(scope.subject)&&plan.notes.includes(scope.audience));
      assert.doesNotMatch(plan.notes,unrelated);
    }
  }
  const names=p.itemsFor({}).map(t=>t.name);
  assert.equal(new Set(names).size,10);
  const power=p.createBook(true,p.demoScope('power'));
  assert.match(p.proposal(power,'p09').notes,/兆瓦/);
  assert.equal(p.summarize('p09',power.rows.p09).body[3][3],'-2');
});

test('国际、区域、社会、行业和自定义的单项与组合研究均支持定性证据和反证',()=>{
  for(const levels of [['world'],['region'],['people'],['custom'],['world','region','people','industry']]){
    const b=p.createBook(false,{levels,title:'公共文化服务可及性',subject:'图书馆服务差异',audience:'研究团队',aim:'impact'});
    const row=b.rows.p08[0];row.v[0]='开放时间延长后是否扩大覆盖';row.v[3]='出现更多首次登记人员';
    const r=p.summarize('p08',b.rows.p08);
    assert.match(r.summary,/缺对照 1 项/);
    assert.match(r.summary,/缺替代解释或补证办法 1 项/);
    row.v[5]='同期节假日增加';
    assert.equal(p.transfer(b,'p08',row),'p09');
    assert.equal(b.rows.p09[0].v[5],'同期节假日增加');
    b.rows.p09[0].v[6]='单独比较同类工作日';
    const draft=p.proposal(b,'p09');
    assert.deepEqual(draft.scope.levels,levels);
    assert.equal(draft.scope.aim,'impact');
    assert.match(draft.notes,/同期节假日增加/);
    assert.match(draft.notes,/单独比较同类工作日/);
    assert.doesNotMatch(JSON.stringify(p.csvRows(b)),unrelated);
    assert.equal(p.transfer(b,'p09',b.rows.p09[0]),'p10');
    assert.equal(b.rows.p10[0].v[0],'单独比较同类工作日');
  }
});

test('草稿按研究范围隔离，切换示范和工具时保留输入及出处',()=>{
  const a={levels:['company'],title:'组织协作',subject:'研发团队',audience:'经理',aim:'path'};
  const state=p.sessionFor(a),book=p.selectBook(state,'personal');
  const row=book.rows.p07[0];row.v[0]='一线沟通';
  row.sources.push({manual:true,title:'走访记录',issuer:'研究团队',locator:'三月访谈第 3 条',url:'javascript:alert(1)',note:'<img src=x onerror=1>'});
  assert.doesNotMatch(p.sourceMarkup(row),/<img|href="javascript:/);
  assert.equal(p.transfer(book,'p07',row),'p08');
  book.rows.p08[0].sources[0].title='复核稿';
  assert.equal(row.sources[0].title,'走访记录');
  const nation=p.selectBook(state,'nation');nation.rows.p07[0].v[0]='示范修改';
  assert.notEqual(p.selectBook(state,'industry').rows.p07[0].v[0],'示范修改');
  assert.equal(p.selectBook(state,'nation').rows.p07[0].v[0],'示范修改');
  assert.equal(p.sessionFor({...a,levels:['people']}).personal.rows.p07[0].v[0],'');
  assert.equal(p.sessionFor({...a,aim:'strategy'}).personal.rows.p07[0].v[0],'');
  assert.equal(p.sessionFor(a).personal.rows.p07[0].v[0],'一线沟通');
  assert.match(JSON.stringify(p.csvRows(book)),/三月访谈第 3 条/);
  assert.match(p.proposal(book,'p08').notes,/复核稿/);
  assert.deepEqual(a,{levels:['company'],title:'组织协作',subject:'研发团队',audience:'经理',aim:'path'});
});

test('通用界面保留手工记录和课题方向，转入研究方案时携带层次与依据',()=>{
  const refs=new Map(),listeners=new Map(),packets=[],host={
    querySelector(selector){
      if(!refs.has(selector))refs.set(selector,{innerHTML:'',setAttribute(){},focus(){},scrollIntoView(){}});
      return refs.get(selector);
    },addEventListener(k,fn){listeners.set(k,fn)},removeEventListener(k){listeners.delete(k)}
  };
  const scope={levels:['industry','company'],aim:'strategy',title:'服装行业品牌定位',subject:'服装业',audience:'管理层'};
  const ctx={scope,tools:[{id:'flex-demand',name:'不应出现'}],openPlan:x=>packets.push(x),csv:JSON.stringify,download:(_,s)=>packets.push(s)};
  const press=(rtpAct,extra)=>listeners.get('click')({target:{closest:()=>({dataset:{rtpAct,...extra}})}});
  const edit=(field,value)=>listeners.get('input')({target:{dataset:field,value}});
  const dispose=p.render(host,'p09',ctx);
  assert.match(host.innerHTML,/服装行业品牌定位/);
  assert.doesNotMatch(host.innerHTML,/不应出现|关联试算|兆瓦/);
  assert.match(refs.get('[data-rtp-editor]').innerHTML,/手工记录资料/);
  edit({rtpField:'0'},'渠道合作');
  press('manual');edit({rtpSource:'title',i:'0'},'经销商记录');edit({rtpSource:'note',i:'0'},'渠道成本变化');
  press('demo');press('example',{demo:'company'});assert.match(host.innerHTML,/人工智能辅助客服/);
  press('personal');press('plan');press('all');
  assert.deepEqual(packets[0].scope,scope);
  assert.match(packets[0].notes,/经销商记录/);
  assert.match(packets[1],/渠道成本变化/);
  assert.doesNotMatch(packets[1],unrelated);
  dispose();
});

test('仅选电力领域仍可做制度研究，切到分时测算后分别保留定性与定量记录',()=>{
  const b=p.createBook(false,{levels:['nation','power'],aim:'rules',title:'市场准入要求变更'});
  assert.equal(b.power,false);
  assert.equal(b.items[7].tools.length,0);
  b.rows.p08[0].v[0]='申请程序是否简化';
  assert.doesNotMatch(p.editorMarkup('p08',b.rows.p08[0]),/兆瓦/);
  assert.equal(p.setAim(b,'quant'),true);
  assert.equal(b.power,true);
  assert.match(p.editorMarkup('p08',b.rows.p08[0]),/兆瓦/);
  b.rows.p08[0].v=['实测组','同类日期','10','9','8','8','需检查订单变化'];
  assert.equal(p.summarize('p08',b.rows.p08).body[0][3],'-1');
  assert.equal(p.setAim(b,'impact'),true);
  assert.equal(b.rows.p08[0].v[0],'申请程序是否简化');
  assert.equal(p.proposal(b,'p08').scope.aim,'impact');
  assert.doesNotMatch(JSON.stringify(p.csvRows(b)),/实测组|兆瓦/);
  p.setAim(b,'quant');
  assert.equal(b.rows.p08[0].v[0],'实测组');
  assert.equal(p.createBook(false,{levels:['industry'],aim:'quant'}).power,false);
});
