'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const C=require('../rt-compare.js'),core=require('../rt-core.js');
const csv=doc=>core.csv(C.exportRows(doc));

test('研究对象独立于专题与使用者，题目相近仍不自动套用示范',()=>{
  const s={title:'人工智能发展',levels:['world','company','power','people','company','__proto__','all'],audience:'行业协会',subject:'人工智能与分工',aim:'impact'};
  const d=C.create(s);
  assert.deepEqual(d.scope.levels,['world','company','people']);
  assert.equal(d.demo,'');assert.equal(d.links.length,0);
  assert.equal(d.rows.company.question,'');
  assert.equal(C.choose(d,'power'),false);
  assert.deepEqual(C.plan(d).scope,{...s,levels:['world','company','people','power']});
  assert.doesNotMatch(C.plan(d).notes,/智能质检|晚峰|用电量|自动判定/);
  const single=C.create({levels:['custom']});
  assert.equal(C.choose(single,'custom'),false);
  assert.equal(C.addLink(single,'custom','nation'),false);
  assert.equal(C.addLink(single,'custom','custom'),false);
  assert.equal(C.create({aim:'constructor'},'toString').scope.aim,'open');
});

test('三项示范按对象分别提供问题、证据、反例、行动与使用者，默认只列待核假设',()=>{
  assert.deepEqual(C.items.map(x=>x.id),['ai','chain','reform']);
  for(const {id,name} of C.items){
    const d=C.create({title:'完全不同的问题'},id);
    assert.equal(d.scope.title,name);
    assert.ok(d.scope.levels.length>=3);
    assert.equal(new Set(d.scope.levels.map(k=>d.rows[k].question)).size,d.scope.levels.length);
    assert.ok(d.links.length>=2);
    for(const gap of C.gaps(d))assert.deepEqual(gap.issues,['待核实']);
    assert.equal(C.gaps(d).length,d.scope.levels.length+d.links.length);
    assert.match(C.plan(d).notes,/教学示范/);
    assert.doesNotMatch(C.plan(d).notes,/得分|自动认定|用电量/);
    const rows=C.exportRows(d);
    assert.equal(new Set(rows.map(r=>r.length)).size,1);
    assert.ok(rows.some(r=>r[0]==='比较维度'&&r.slice(1,4).every(Boolean)));
  }
  const a=C.create({},'ai');
  assert.deepEqual(a.scope.levels.map(k=>a.rows[k].object),['国家治理','制造业竞争','公司应用']);
  C.edit(a,'nation','question','另一个问题');
  assert.notEqual(C.create({},'ai').rows.nation.question,'另一个问题');
});

test('隐藏的对象及关联假设不进入对照表和研究方案，选回后可恢复',()=>{
  const d=C.create({},'chain');
  C.edit(d,'world','question','只在全球列显示的内容');
  C.edit(d,0,'mechanism','隐藏的传导假设');
  C.choose(d,'world');
  assert.doesNotMatch(csv(d)+C.plan(d).notes,/只在全球列显示的内容|隐藏的传导假设/);
  assert.equal(C.gaps(d).length,3);
  C.choose(d,'world');
  assert.match(C.plan(d).notes,/只在全球列显示的内容/);
  assert.match(csv(d),/隐藏的传导假设/);
  assert.equal(C.gaps(d).length,5);
  assert.ok(C.addLink(d,'company','world'));
  assert.ok(!C.edit(d,2,'from','world'));
  assert.ok(!C.edit(d,2,'from','power'));
  assert.ok(C.edit(d,2,'to','industry'));
  assert.equal(d.links[2].to,'industry');
});

test('缺失证据不能标记已核，修改依据或跨层条件后撤销原核对标记',()=>{
  const d=C.create({},'ai');
  C.edit(d,'industry','evidence','');
  assert.ok(!C.edit(d,'industry','status','checked'));
  assert.ok(C.gaps(d).some(z=>z.issues.includes('缺少事实依据')));
  C.edit(d,'industry','evidence','访谈纪要甲');
  for(const k of [...d.scope.levels,0,1])C.edit(d,k,'status','checked');
  assert.equal(C.gaps(d).length,0);
  C.edit(d,'industry','condition','新适用范围');
  assert.equal(C.gaps(d).length,3);
  assert.equal(d.links[0].status,'pending');assert.equal(d.links[1].status,'pending');
  C.edit(d,'industry','status','conflict');
  assert.match(csv(d),/证据有分歧/);
  assert.equal(C.edit(d,'industry','__proto__','注入'),false);
  assert.equal(C.edit(d,99,'condition','越界'),false);
});

test('CSV 公式防护及最满场景的方案长度',()=>{
  const d=C.create({levels:['world','nation','industry','region','company','people','custom','power']});
  C.edit(d,'world','change','   =HYPERLINK("x")');
  assert.ok(csv(d).includes('"\'=HYPERLINK(""x"")"'));
  const fill='甲'.repeat(440);
  for(const key of d.scope.levels)for(const f of Object.keys(d.rows[key]))if(f!=='status')C.edit(d,key,f,fill);
  for(let i=0;i<20;i++){
    assert.ok(C.addLink(d,'company','people'));
    for(const field of ['mechanism','condition','evidence'])C.edit(d,i,field,fill);
  }
  assert.ok(!C.addLink(d,'company','people'));
  assert.ok(C.plan(d).notes.length<64000);
  assert.equal(C.exportRows(d)[0].length,8);
});

// 极简挂载替身，核对跨页内存、示范切换和宿主的导出协议。
function session(scope,id) {
  const events={},actions=[];
  const el=()=>({innerHTML:'',textContent:'',open:false,focus(){},scrollIntoView(){}});
  const host={
    set innerHTML(s){
      this.html=s;
      const nodes={};
      this.root={contains:()=>true,querySelectorAll:()=>[],querySelector:q=>nodes[q]??(nodes[q]=el())};
    },
    querySelector(){return this.root;},
    addEventListener(k,fn){events[k]=fn;},
    removeEventListener(k){delete events[k];}
  };
  const ctx={scope,csv:core.csv,download:(name,content)=>actions.push({name,content}),openPlan:p=>actions.push(p)};
  const cleanup=C.render(host,id,ctx);
  const click=(key,extra={})=>events.click({target:{closest(){return {dataset:{rtcAction:key,...extra}};}}});
  const type=(fields,value)=>events.input({type:'input',target:{tagName:'INPUT',dataset:fields,value}});
  return {host,events,actions,cleanup,click,type};
}
test('编辑、切换示范和导出后回复自填稿，重挂载不覆盖，表格转义安全',()=>{
  const s={title:'<img src=x onerror=alert()>',levels:['nation','company']};
  const a=session(s);
  assert.doesNotMatch(a.host.html,/<img /);
  assert.match(a.host.html,/&lt;img /);
  a.type({rtcMeta:'title'},'企业管理');
  a.type({rtcKey:'company',rtcField:'question'},'</textarea><script>test</script>');
  a.click('add');a.click('remove',{rtcAt:'0'});a.click('restore');
  a.click('demo',{rtcId:'ai'});
  a.click('plan');
  assert.equal(a.actions[0].title,'人工智能发展');
  a.click('blank');
  assert.match(a.host.html,/&lt;\/textarea&gt;&lt;script&gt;/);
  a.click('csv');
  assert.match(a.actions[1].content,/企业管理/);
  assert.match(a.actions[1].content,/国家 → 公司/);
  assert.doesNotMatch(a.actions[1].content,/智能质检/);
  a.cleanup();
  assert.deepEqual(a.events,{});
  const b=session(s);
  b.click('plan');
  assert.equal(b.actions[0].title,'企业管理');
  assert.deepEqual(b.actions[0].scope.levels,['nation','company']);
  b.cleanup();
});
