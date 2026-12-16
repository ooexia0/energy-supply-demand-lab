/* 仅内存合成。沿用上年数值只用于测试换月与跨年，不构成实绩或预测。 */
const test=require('node:test'),assert=require('node:assert/strict');
const {readFileSync}=require('node:fs'),path=require('node:path');
const R=require('../monthly-register.js'),F=require('../rolling-forecast.js');
const m=require('../monthly-core.js'),n=require('../national-core.js');
const sector=require('../sector-core.js'),industry=require('../industry-core.js');
const city=require('../cities-core.js'),projects=require('../project-core.js');
const repo=path.resolve(__dirname,'..'),read=file=>readFileSync(path.join(repo,'data','forecast',file),'utf8');
const src=Object.fromEntries(['monthly','national','climate','industry','cities','project','sector']
  .map(k=>[k,JSON.parse(read(k+'-study.json'))]));
const base=R.load(src,[]),archive=base.base;
const same=(a,b)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<1e-6,a+' != '+b);
const csv=data=>R.encode([R.columns,...data]);
const parse=data=>R.decode(csv(data),src);
function fixture(){
  const data=[];
  for(const id of R.ids){
    const prior=base.areas[id].map;
    for(const ym of ['2026-11','2026-12','2027-02','2027-03']){
      const a=prior.get(R.prev(ym)),total=F.volume(a);
      const prefix=R.names[id],end=[R.shift(ym,1)+'-15','校验样本,非实绩'];
      const row=(kind,fields)=>data.push([kind,prefix,ym,...fields,...end]);
      row('用电',[R.pair(ym)||id==='cn'&&ym.endsWith('12')?'':a.actual,a.ytd,'','','','','','']);
      if(id!=='cn'&&!R.pair(ym))row('工业',['','',2.3,10000,'','','','']);
      const g=src.sector.groups.find(x=>x.id===id);
      if(g)row('分项',['','','','','','','',g.names.map(()=>total/g.names.length).join('|')]);
    }
    const sites=id==='cn'?['十城加权']:src.cities.regions.find(x=>x.id===id).sites.map(x=>x.name);
    for(const ym of ['2026-12','2027-01','2027-02','2027-03'])for(const site of sites)
      data.push(['气温',R.names[id],ym,'','','','',site,5.8,80,'',R.shift(ym,1)+'-15','测试气温']);
  }
  return data;
}
const all=fixture(),batch=parse(all);
test('公开补录表可被读取并逐版本复验',()=>{
  const events=R.decode(read('monthly-updates.csv'),src);
  const reg=R.load(src,events);
  for(const date of reg.editions)R.load(src,events,date);
  for(const id of R.ids)assert.ok(F.predict(reg,id).future>0);
});
test('原期全国与五省区的当年、次年和逐期预测完全可复现',()=>{
  for(const id of [...R.ids,'sum']){
    const x=F.totals(base,id);
    const old=id==='cn'?n.project(src.national):m.project(src.monthly.regions.filter(z=>z.id===id||id==='sum'));
    same(x.current,old.current);same(x.future,old.next);
    x.rows.forEach((q,i)=>same(q.value,old.rows[i].value));
  }
  same(F.projects(base,projects).total.result,20045.25932683371);
  assert.equal(R.decode(R.template(base),src).length,0);
});
test('分批更新只推进资料齐全的范围，其他省份不补零',()=>{
  const some=batch.filter(x=>['cn','gx','gd'].includes(x.id)&&x.ym==='2026-11'&&x.kind==='用电');
  const r=R.load(src,some);
  assert.equal(r.common,archive);assert.equal(r.areas.cn.asOf,'2026-11');
  assert.equal(F.totals(r,'gd').rows[0].ym,'2026-12');
  assert.deepEqual(r.waiting,['yn','gz','hn']);
  assert.equal(F.industrial(r,'gx',industry).need[0],'2026-11');
  assert.equal(F.sectors(r,'cn',sector).need[0],'2026-11');
  assert.equal(F.totals(r).future,F.totals(base).future);
});
for(const [day,end,start,count] of [
  ['2026-12-15','2026-11','2026-12',12],['2027-01-15','2026-12','2027-02',11],
  ['2027-03-15','2027-02','2027-03',21],['2027-04-15','2027-03','2027-04',20]]){
  test('七个模块按资料版本推进至 '+end,()=>{
    const r=R.load(src,batch,day);
    assert.equal(r.common,end);
    for(const id of R.ids){
      const z=F.totals(r,id);assert.equal(z.asOf,end);
      assert.equal(z.rows[0].ym,start);assert.equal(z.rows.length,count);
      assert.ok(!z.rows.some(q=>q.ym.endsWith('-01')));
      assert.equal(z.rows.at(-1).ym,(R.year(end)+1)+'-12');
      assert.ok(Number.isFinite(z.future)&&z.future>0);
      assert.ok(Number.isFinite(F.climate(r,id,end).rest));
      if(id!=='cn'){
        assert.ok(F.industrial(r,id,industry).estimate.fusion>0);
        const x=F.city(r,id,end,'equal',city);
        assert.equal(x.missing.length,0);assert.ok(x.fc.future>0);
      }
      if(['cn','gx','hn'].includes(id)){
        const results=F.sectors(r,id,sector);
        assert.equal(results.need.length,0);
        results.forecasts.forEach(x=>same(x.total,F.sum(x.values)));
      }
    }
    const f=F.totals(r,'sum',1),p=F.projects(r,projects,1);
    same(f.future,p.total.base);same(p.total.base+p.total.net,p.total.result);
    if(end==='2026-12'){
      same(f.current,f.ytd);
      assert.equal(r.areas.cn.map.get(end).residual,true);
    }
  });
}
test('归档不用后来实绩，更新批次保留旧值，修订只在资料日期之后生效',()=>{
  const row=all[0].slice(),copy=row.slice();
  copy[3]=+row[3]+2;copy[11]='2026-12-21';
  const events=parse([copy,row]);
  assert.equal(R.load(src,events,'base').areas.cn.asOf,archive);
  assert.equal(R.load(src,events,'2026-12-15').areas.cn.data.at(-1).actual,row[3]);
  assert.equal(R.load(src,events).areas.cn.data.at(-1).actual,copy[3]);
  assert.equal(R.load(src,batch,'base').chosen.length,0);
});
test('拦截跳月、同日重复、非法日期、错误口径、过量输入及空值',()=>{
  const row=all[0];
  assert.throws(()=>R.load(src,parse([row,row])),/重复/);
  assert.throws(()=>R.load(src,parse([all[2]])),/缺少/);
  for(const [i,v] of [[1,'toString'],[0,'__proto__'],[3,'1e100'],[3,''],[4,'0'],[5,1],[11,'2026-12-33'],[11,'2026-11-20'],[12,'=A1'],[2,'2027-01'],[2,'2026-02']]){
    const z=row.slice();z[i]=v;assert.throws(()=>R.load(src,parse([z])));
  }
  const p=all.find(x=>x[0]==='分项').slice();p[10]='1|2|3|4';
  assert.throws(()=>R.load(src,parse([row,p])),/分项合计/);
});
test('缺气温时明确标记；国家与分省没有跨地区取数',()=>{
  const data=batch.filter(x=>x.kind==='用电');
  const r=R.load(src,data);
  assert.ok(F.city(r,'gd',r.common,'equal',city).missing.length>0);
  assert.equal(F.climate(r,'gd',r.common),null);
  assert.ok(F.predict(r,'cn').missing.length>0);
  assert.equal(F.review(r).length,6);
});
test('实绩修订不覆盖先前预测和首次实绩，五省区须共同期齐备',()=>{
  const area=batch.filter(x=>x.kind==='用电'&&x.ym==='2026-11'&&x.id!=='cn');
  assert.deepEqual(F.playback(src,area.slice(1),'latest','sum'),[]);
  const x=F.playback(src,area,'latest','sum');
  const row=area[0].fields.slice();row[3]=Number(row[3])+0.2;row[11]='2026-12-18';
  const revised=area.concat(parse([row]));
  assert.deepEqual(F.playback(src,revised,'latest','sum'),x);
  same(x[0].value,F.totals(base).rows[0].value);
  same(x[0].actual,F.sum(area,v=>v.actual));
  assert.equal(F.playback(src,batch,'latest','cn').length,4);
});
test('跨年项目与温度场景按相同历史期扣除，改变增速后不丢失基数',()=>{
  for(const method of ['base','trend','normal']){
    const reg=R.load(src,batch),forecast=F.totals(reg,'sum',1,method);
    const net=F.projects(reg,projects,1,method);
    same(forecast.future,net.total.base);
    for(const province of net.rows)for(const r of province.details){
      same(r.full-r.included,r.net);same(r.base+r.net,r.result);
    }
  }
  same(F.projects(base,projects,1).total.base,20265.268849584972);
});
test('兼容常见表格日期，保留原始年末累计差分标记',()=>{
  for(const period of ['2026/11/1','2026年11月','Nov-26']){
    const row=all[0].slice();row[2]=period;row[11]='2026/12/15';
    const event=parse([row])[0];assert.equal(event.ym,'2026-11');assert.equal(event.published,'2026-12-15');
  }
  assert.equal(base.areas.cn.map.get('2025-12').residual,true);
});
