/* 离线验证。各算例比较明细、总量及对照组。 */
'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const path=require('node:path');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const model={window:{}};
for(const f of ['match-core','flex-core','match-study','flex-study'])vm.runInNewContext(read(f+'.js'),model);
const {FlexCore:F,MatchCore:M,FlexStudy:U}=model.window;
const parse=p=>JSON.parse(read(p));
const d=parse('data/forecast/source-hourly.json');
const regions=parse('data/forecast/dual-scale-forecast-benchmarks.json').regionsMidLong;
const vp=F.params(parse('data/literature/verified-parameters.json'));
const gd=regions.find(r=>r.id==='GD');
const near=(a,b,t=1e-6)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<t,a+' 与 '+b+' 不符');
const sum=(a,k)=>a.reduce((v,r)=>v+r[k],0);
const levels=[30,15,20,10,25];
function audit(z){
  const r=z.rows;
  for(const [i,row] of r.entries()){
    near(row.after,row.load-row.out-row.cut+row.back);
    assert.ok(row.after>=0&&row.back>=-1e-8&&row.back<=z.bound+1e-7);
    if(i%24<18||i%24>=22)near(row.out+row.cut,0);
    else near(row.back,0);
    for(const k of ['out','cut','loss','back','blocked','cross','overlap'])near(sum(row.parts,k),row[k]);
  }
  near(sum(r,'load')+sum(r,'loss'),sum(r,'after')+sum(r,'cut'),1e-5);
  near(sum(r,'back'),sum(r,'out')+sum(r,'loss'));
  for(const v of z.totals)near(v.back,v.out+v.loss);
  const top=k=>Math.max(...r.map(w=>w[k]));
  near(z.delta,top('load')-top('after'));assert.ok(z.error<1e-5);
}
{
  const s=F.defaults();s.rates=[0,0,0,0,0];
  const a=F.benchmark(gd,s,vp);
  audit(a.shift);near(a.total+a.share+a.annual+a.shift.delta,0);
  s.rates[0]=55;
  const b=F.benchmark(gd,s,vp);
  // 2030 广东慢充，独立使用基期参数和 18—22 时四个系数。
  const kw=gd.scenarios.baseline.ev2030YiKwh*.45*10000/1150*.22*.55*.72*.90;
  near(kw,171.82,.005);near(b.total,kw);
  near(b.shift.total.out,kw*(.65+1+.85+.5));
  near(b.shift.total.back,kw*3);near(b.annual,kw*3*145/10000);audit(b.shift);
  assert.ok(U.fdCSV(s,gd,b).length>40);
  s.days=0;near(F.benchmark(gd,s,vp).annual,0);
  const c=F.benchmark(gd,F.defaults(),vp);
  near(c.total,698.07,.01);near(c.shift.delta,669.42,.01);
  assert.ok(c.total>c.shift.delta);
  for(const reg of regions)for(const horizonYear of [2026,2030,2035])for(const season of ['summer','winter']){
    const p=F.benchmark(reg,{...F.defaults(),horizonYear,season},vp);
    audit(p.shift);near(p.annual,p.shift.total.back*145/10000);assert.ok(p.cost.every(Number.isFinite));
  }
  assert.ok(!read('batch7-advanced-tools.js').includes('满足发改运行需求侧响应能力要求'));
}
{
  const flat=Array(48).fill(100),opts={...F.base(),cap:100};
  const z=F.split(flat,[0,0,10,0,0],{...opts,window:'next'});
  audit(z);near(z.total.out,40);near(z.total.cross,40);
  near(z.daily[0].back,0);near(z.daily[1].out,0);near(z.daily[1].blocked,40);
  // 平负荷向凌晨转移会抬高全天峰值，不能把负值改写为降峰量。
  near(z.delta,-40/6);
  const rest=F.split(flat,levels,{...opts,cap:0});
  near(rest.total.out+rest.total.back,0);assert.ok(rest.total.blocked>0);
  const clip=F.split(flat,[0,0,50,0,0],{...opts,window:'noon',cap:2});
  audit(clip);near(clip.total.out,24);near(clip.total.blocked,376);
  const cut=F.split(flat,[0,0,0,0,10],{...opts,cut:50,extra:10});
  audit(cut);near(cut.total.cut,34);near(cut.total.out,34);near(cut.total.loss,3.4);
  near(cut.total.back,37.4);
  const noRoom=F.split(flat,levels,opts,[],flat);near(noRoom.total.out,0);
  for(const bad of [-1,101,NaN,Infinity])assert.throws(()=>F.split(flat,levels,{...opts,cap:bad}));
  assert.throws(()=>F.split(flat.slice(0,-1),levels,opts));
  assert.throws(()=>F.split(flat,levels,{...opts,window:'unknown'}));
}
{
  const x=M.defaults(d),ip=M.series(d,x),y=M.compare(ip,x);
  for(const side of ['a','b']){
    const same=F.joint(ip,x,y.set.both,side,levels.map(()=>0),F.base());
    near(same.avoided,0);near(same.supply,0);near(same.late,0);
    const sh=F.joint(ip,x,y.set.both,side,levels,F.base());
    audit(sh.shifted);near(sh.shifted.total.out,2275);
    for(let i=0;i<ip.days*24;i++){
      const r=sh.withFlex.rows[i],original=y.set.both.rows[i],p=sh.shifted.rows[i];
      near(r[side].floor,original[side].floor);near(r[side].load,p.after);
      const other=side==='a'?'b':'a';near(r[other].load,original[other].load);
      p.parts.forEach((w,j)=>assert.ok(w.back<=levels[j]+1e-7));
      near(r.a.send+r.b.send,r.a.receive+r.b.receive+r.a.lineLoss+r.b.lineLoss);
      for(const z of [r.a,r.b]){
        near(z.wind+z.pv,z.direct+z.send+z.charge+z.spill);
        near(z.load,z.matched+z.initialOut+z.rest);
        near(z.begin+z.charge,z.end+z.release+z.batLoss);
      }
    }
    near(sh.withFlex.total.load,y.set.both.total.load);
    near(sh.avoided,sh.supply+sh.withFlex.total.batLoss+sh.withFlex.total.lineLoss+sh.withFlex.final-
      y.set.both.total.batLoss-y.set.both.total.lineLoss-y.set.both.final);
    if(side==='b')near(sh.avoided,0);
    assert.ok(U.jointCSV(y,x,sh,'算例').length>500);
  }
  const july={...x,start:'2024-07-01'},i=M.series(d,july),s=M.run(i,july);
  const result=F.sensitivity(i,july,s,100);
  for(const [k,n] of [0,3,7].entries())near(result[k].any,n);
  near(result[1].full,0);near(result[1].late,154.519,.001);near(result[2].late,1192.34,.01);
  near(F.coverage(s,1).full,3);assert.throws(()=>F.coverage(s,0));
  const z=F.joint(i,july,s,'a',levels,F.base());
  assert.ok(z.shifted.total.back>0);near(z.avoided,0);
  // 固定最低出力超出负荷时不凭空增加可移功率。
  const blocked={...x,a:{...x.a,minGen:100000}};
  const g=M.run(ip,blocked);near(F.joint(ip,blocked,g,'a',levels,F.base()).shifted.total.out,0);
  assert.ok(g.rows[0].a.excess>0);
  const single=M.parse(rootCSV());
  const config={...x,a:{...x.a,floor:0,power:0}};
  const base=M.run(single,config);
  assert.throws(()=>F.joint(single,config,base,'b',levels,F.base()));
  const jl=F.joint(single,config,base,'a',[0,0,10,0,0],{...F.base(),window:'noon',cap:100});
  near(jl.avoided,40);near(jl.supply,40);near(jl.shifted.total.overlap,40);
  function rootCSV(){
    return Array.from({length:24},(_,h)=>'2025-01-01 '+String(h).padStart(2,'0')+':00,100,0,'+(h>=10&&h<16?120:0)).join('\n');
  }
}
console.log('需求响应复验通过 · 11 地区 66 组典型日、零响应、单项慢充、跨日回补、工业中断、功率上限、两地同时平衡及支撑时长。');
