/* 第 54—57 轮。使用归档底表和明确的教学假设。 */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const R=require('../monthly-register.js'),F=require('../stage-forecast.js'),O=require('../stage-outlook.js');
const read=file=>fs.readFileSync(path.resolve(__dirname,'..',file),'utf8').replace(/^\uFEFF/,'');
const source=Object.fromEntries(['monthly','national','industry','sector','climate','cities','project'].map(k=>[k,JSON.parse(read('data/forecast/'+k+'-study.json'))]));
const r=R.load(source,[]),ids=R.provinces;
const close=(a,b,tol=1e-7)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<tol,a+' ≠ '+b);
const sum=(rows,get)=>rows.reduce((s,t)=>s+get(t),0);
const a54=O.defaults(54,r),a55=O.defaults(55,r),a56=O.defaults(56,r),a57=O.defaults(57,r);

test('全国回测两种窗口都排除差分目标，保留完整回放记录',()=>{
  const x=O.audit(r,a54);
  assert.equal(sum(x.all,z=>z.rows.length),1650);
  assert.equal(sum(x.all,z=>z.residual.length),21);
  for(const {fixed,rolling} of x.horizons){
    assert.equal(fixed.rows.length,11);assert.equal(rolling.rows.length,12);
    assert.ok([...fixed.rows,...rolling.rows].every(z=>!z.residual));
  }
  assert.deepEqual(x.focused.fixed.winners,['weather']);
  assert.deepEqual(x.focused.rolling.winners,['auto']);
  close(x.focused.rolling.ranked[0].wape,1.7009639955924567);
  const pair=O.audit(r,{...a54,kind:'pair'}).focused;
  assert.equal(pair.rolling.winners.length,0);
  assert.throws(()=>O.audit(r,{...a54,lead:0}));
});

test('首两月合计固定，份额回放只看更早年份，手动与天数方法均能复算',()=>{
  const current=O.spring(r,a55),manual=O.spring(r,{...a55,split:'manual'}),days=O.spring(r,{...a55,split:'days'});
  for(let i=0;i<6;i++){
    const x=current.rows[i],y=manual.rows[i],d=days.rows[i];
    close(x.total,y.total);close(y.total,d.total);close(y.jan,y.feb);
    close(d.jan/d.total,31/59);
    assert.deepEqual(x.tests.map(t=>t.n),[3,4]);
    assert.ok(x.tests.every(t=>x.years.filter(s=>s.year<t.year).length===t.n));
  }
  close(current.total,sum(current.rows.filter(x=>x.id!=='cn'),x=>x.total));
  close(current.jan-current.change,days.jan-days.change);
  assert.throws(()=>O.spring(r,{...a55,split:'manual',gd:89}));
  const altered=JSON.parse(JSON.stringify(source));
  const history=altered.climate.regions.find(x=>x.id==='gd').spring;
  history.at(-1).jan*=3;
  const rerun=O.spring(R.load(altered,[]),a55);
  close(current.rows[0].tests.at(-1).pred,rerun.rows[0].tests.at(-1).pred);
  assert.notEqual(current.rows[0].tests.at(-1).actual,rerun.rows[0].tests.at(-1).actual);
});

test('四组试算逐月闭合，局部调整不外推至其余省区和全国',()=>{
  const x=O.sensitivity(r,{...a56,scope:'gd',hdd:10,iva:2});
  for(const z of x.rows){
    for(const item of [z.total,...z.months]){
      close(item.delta,item.met+item.iva+item.joint);
      close(item.result,item.base+item.delta);
      if(z.id!=='gd')close(item.delta,0);
    }
  }
  close(x.total.result,sum(x.rows.filter(z=>z.id!=='cn'),z=>z.total.result));
  const y=O.sensitivity(r,a56);
  close(y.total.base,19859.24649963824);close(y.total.delta,136.33,.005);
  assert.throws(()=>O.sensitivity(r,{...a56,cdd:301}));
});

test('分省模型使用一致的基准和权重，向联合情景传递当月变化百分数',()=>{
  const original=O.joint(r,a57);
  assert.equal(original.demand.period,'2027-07');
  close(original.total.base,1921.8039661585367);
  close(original.total.adjusted,1957.5307181598732);
  close(original.total.pct,1.8590216604011944);
  const prior={55:{...a55,split:'manual'},56:{...a56,hdd:10,iva:1}};
  const p={...O.defaults(57,r,prior),gd:'six',gx:'trend',yn:'same',gz:'auto',hn:'weather'};
  const batch=O.joint(r,p,prior),v=batch.demand;
  assert.deepEqual(Object.keys(v.pct),ids);
  for(const id of ids)close(v.adjusted[id],v.base[id]*(1+v.pct[id]/100));
  close(v.pct.gd,0);close(v.pct.gx,0);close(v.pct.yn,0);
  const z=batch.rows.find(x=>x.id==='gz');
  const forecast=F.predict(r,'gz',r.common,prior[56],true).rows.find(t=>t.ym===v.period);
  close(z.adjusted,sum(Object.entries(z.learned.weights),([key,w])=>forecast[key]*w));
  close(batch.total.adjusted,sum(ids,id=>v.adjusted[id]));
  close(batch.total.pct,100*(batch.total.adjusted/batch.total.base-1));
  const jan=O.joint(r,{...p,period:'2027-01'},prior),feb=O.joint(r,{...p,period:'2027-02'},prior);
  close(jan.total.changed+feb.total.changed,0);close(jan.total.adjusted,feb.total.adjusted);
  assert.throws(()=>O.joint(r,p,{}));
  assert.throws(()=>O.joint(r,p,{...prior,56:{...a56,scope:'cn'}}));
  assert.throws(()=>O.joint(r,{...a57,gd:'bad'}));
  assert.throws(()=>O.joint(r,{...a57,period:r.common}));
});

test('统计期、目标期首日与明确日期三种时间要求分别核对，差分目标全部留档',()=>{
  const audit=O.audit(r,a54),expected={period:1629,pre:1451,dated:226};
  for(const [gate,count] of Object.entries(expected)){
    const check=O.review(audit.all,{...a54,gate});
    assert.equal(sum(check.library,s=>s.rows.length),1650);
    assert.equal(sum(check.library,s=>s.rows.filter(x=>!x.reason).length),count);
    assert.ok(check.library.every(s=>s.rows.every(q=>!q.residual||q.reason==='累计差分')));
    if(gate==='period')assert.deepEqual(check.tally,{'下降':9,'上升':45,'持平':0,'样本不足':12,'无可比期':0});
    else assert.equal(check.current.pick.verdict,'无可比期');
    if(gate==='dated')assert.ok(check.library.filter(s=>s.id!=='cn').every(s=>s.rows.every(q=>q.reason)));
  }
  assert.throws(()=>O.validateShadow([], 'invalid'));
});

test('每次起报只用当时可见误差，调换行顺序和改变未来实绩不会改变已有试算和区间',()=>{
  const h=F.replay(r,'gd',r.common),stop='2025-11';
  const base=O.validateShadow(h),changed=O.validateShadow(h.map(x=>x.ym>stop?{...x,actual:x.actual*3}:x));
  assert.deepEqual(O.validateShadow(h.slice().reverse()),base);
  base.forEach((z,i)=>{
    if(z.origin<=stop){
      close(z.adj,changed[i].adj);
      assert.equal(z.low,changed[i].low);assert.equal(z.high,changed[i].high);
    }
    assert.ok(z.prior.length<=12&&z.prior.every(t=>t<=z.origin));
  });
  const last=base.at(-1),t=last.prior.at(-1);
  const edited=h.map(x=>x.ym===t?{...x,published:'2099-01-01',actualAsOf:'2099-01-01'}:x);
  assert.ok(!O.validateShadow(edited).at(-1).prior.includes(t));
});

test('留出样本逐行复算校正系数、经验区间及覆盖，样本不足不标记为改进',()=>{
  const all=O.audit(r,a54).all;
  for(const part of O.review(all,a54).library){
    for(const q of part.rows){
      const h=part.rows.filter(x=>!x.reason&&x.origin<q.origin&&x.ym<=q.origin&&x.actualAsOf<=q.asOf&&
        R.pair(x.ym)===R.pair(q.ym)&&x.lead===q.lead).slice(-12);
      const n=h.length;assert.deepEqual(q.prior,h.map(x=>x.ym));
      if(n<6){assert.equal(q.adj,q.auto);assert.equal(q.covered,null);continue}
      const d=h.map(x=>Math.log(x.actual/x.auto)).sort((a,b)=>a-b);
      const m=(d[Math.floor((n-1)/2)]+d[Math.floor(n/2)])/2;
      close(q.adj,q.auto*Math.min(1.03,Math.max(.97,Math.exp(m*n/(n+12)))));
      const u=h.map(x=>Math.abs(Math.log(x.adj/x.actual))).sort((a,b)=>a-b)[Math.ceil(.8*(n+1))-1];
      close(q.low,q.adj/Math.exp(u));close(q.high,q.adj*Math.exp(u));
      assert.equal(q.covered,q.reason?null:q.actual>=q.low&&q.actual<=q.high);
    }
    for(const cell of part.cells){
      const last=cell.last;
      assert.ok(last.length<=6&&last.every(z=>!z.reason));
      close(cell.gain,100*sum(last,x=>Math.abs(x.auto-x.actual)-Math.abs(x.adj-x.actual))/sum(last,x=>x.actual));
      if(cell.bands<6)assert.equal(cell.verdict,'样本不足');
    }
    if(part.id==='gd'){close(part.pick.adjusted.wape,2.81136877217055);assert.equal(part.pick.verdict,'下降')}
    if(part.id==='cn'){close(part.pick.adjusted.wape,1.880923445208151);assert.equal(part.pick.verdict,'上升')}
  }
});

test('新增审查结果在既有第 54 轮展示，首日筛选无结果时不回退，不改变第 57 轮输入',()=>{
  const before=O.build(57,r,a57).state.demand;
  const old={id:'cn',lead:1,kind:'single',window:12},all=O.build(54,r,old);
  assert.equal(all.state.gate,'period');
  assert.match(all.html,/第 75 轮/);assert.match(all.html,/第 78 轮/);
  assert.ok(all.csv.length>1650);assert.ok(all.csv.some(row=>row.includes('校正学习月份')));
  const strict=O.build(54,r,{...old,gate:'pre'});
  assert.match(strict.report.summary,/没有符合时间要求/);
  assert.ok(!strict.report.metrics.some(m=>m.name.includes('WAPE 改善')));
  assert.deepEqual(O.build(57,r,a57).state.demand,before);
});

test('预览不改动工作台，显式应用后可导出与跨页传参，过期条件不能沿用',async()=>{
  const snapshot=JSON.stringify(source),saved={},results={},files=[];
  const holder={textContent:''},form={querySelector:()=>holder,elements:[]};
  const host={isConnected:true,querySelector:()=>form};
  const ctx={research:async()=>({r}),link:(id,label)=>label,get:id=>saved[id],set:(id,v)=>saved[id]=v,
    results:()=>results,publish:(id,report)=>results[id]=report,csv:(file,rows)=>files.push({file,rows})};
  const click=action=>form.onclick({target:{closest:()=>({dataset:{so:action}})}});
  const submit=()=>form.onsubmit({preventDefault(){}});
  for(const round of [54,55,56,57]){
    ctx.round=round;
    await O.mount(host,ctx);
    assert.ok(!/NaN|undefined|Infinity/.test(host.innerHTML));
    assert.equal(results[round],undefined);assert.equal(saved[round],undefined);
    const p=O.defaults(round,r,saved);
    form.elements=Object.entries(p).map(([name,v])=>({name,value:String(v)}));
    form.oninput();click('csv');assert.equal(files.length,round-54);
    click('preview');assert.equal(saved[round],undefined);
    submit();assert.ok(saved[round]);assert.ok(results[round].source);
    assert.ok(results[round].metrics.every(x=>Number.isFinite(x.value)&&x.unit));
    click('csv');assert.ok(files.at(-1).rows.length>10);
    click('reset');assert.ok(holder.textContent.includes('尚未应用'));
  }
  assert.equal(saved[57].source,'linked');assert.equal(saved[57].spring,'linked');
  const preserved=JSON.stringify(saved[57]);
  results[56].stale=true;await O.mount(host,ctx);
  assert.match(holder.textContent,/不适用/);submit();assert.match(holder.textContent,/请在第 56 轮/);
  assert.equal(JSON.stringify(saved[57]),preserved);assert.equal(JSON.stringify(source),snapshot);
});

test('月前起报条件同样作用于两种模型排名和导出样本，空样本不会显示统计期优选结果',()=>{
  const first={...a54,gate:'pre',lead:1},out=O.build(54,r,first);
  assert.ok(out.report.metrics.every(x=>!x.name.endsWith('WAPE')));
  assert.equal(out.report.metrics.find(x=>x.name==='当前可比样本').value,0);
  assert.match(out.report.summary,/固定窗口有 0 期可比/);
  const statuses=out.csv.filter(t=>t[0]==='全国'&&t[4]===1&&t.length===16);
  assert.ok(statuses.length>0&&statuses.every(t=>t[5]==='否'&&t[6]==='否'));
  const x=O.audit(r,{...a54,gate:'dated',lead:2});
  assert.ok(x.focused.rolling.rows.length>0);
  for(const h of x.horizons)for(const q of [...h.fixed.rows,...h.rolling.rows]){
    assert.ok(F.daysAhead(q)>0&&q.disclosed&&q.published&&!q.residual);
  }
  const gd=O.audit(r,{...a54,id:'gd',gate:'dated',lead:2});
  assert.ok(gd.horizons.every(h=>!h.fixed.rows.length&&!h.rolling.rows.length));
  const h=out.csv.find(row=>row.includes('校正学习月份'));
  assert.ok(h.includes('所选版目标电量（亿千瓦时）'));
  const ix=out.csv.indexOf(h);
  assert.ok(out.csv.slice(ix+1,ix+1651).every(t=>t.length===h.length));
});

test('月前条件按日期重新判定，修改旧标签或缺失依据不能放宽样本条件',()=>{
  const x=F.replay(r,'cn',r.common);
  const first=x.find(q=>q.lead===1&&q.ym==='2026-10'),second=x.find(q=>q.lead===2&&q.ym==='2026-10');
  assert.equal(O.validateShadow([{...first,preStart:true}],'pre')[0].reason,'起报已进入目标期');
  assert.equal(O.validateShadow([{...second,preStart:false}],'dated')[0].reason,'');
  assert.equal(O.validateShadow([{...second,originPublished:null}],'dated')[0].reason,'电量日期不全');
  assert.equal(O.validateShadow([{...second,signalDate:'2027-05-01'}])[0].reason,'模型或学习样本越界');
});

test('春节份额回放只能用目标年度开始前的分月依据',()=>{
  const copy=JSON.parse(JSON.stringify(source)),history=copy.climate.regions.find(x=>x.id==='gd').spring;
  const y=history.at(-1).year;
  history.at(-2).published=y+'-01-15';
  const n=O.spring(R.load(copy,[]),a55).rows[0].tests.at(-1).n;
  assert.equal(n,history.length-2);
});
