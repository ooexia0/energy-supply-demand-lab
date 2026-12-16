'use strict';
const fs=require('node:fs'),vm=require('node:vm');
const ctx={window:{}};
for (const file of ['load-metrics.js','load-study.js']) vm.runInNewContext(fs.readFileSync(file,'utf8'),ctx,{filename:file});
const M=ctx.window.LoadMetrics,V=ctx.window.LoadStudy;
const read=path=>JSON.parse(fs.readFileSync(path,'utf8'));
const pub=path=>read('assets/public-data/'+path+'.json');
const data=read('data/forecast/load-study.json');
let count=0;
function ok(v,label){if(!v)throw Error(label);count++}
function eq(a,b,label,tol=1e-6){ok(Math.abs(a-b)<tol,label+' '+a+' vs '+b)}
function reject(task,label){let bad=false;try{task()}catch(e){bad=true}ok(bad,label)}
const h=pub('hvac-load'),id='eu_germany_when2heat';
const german=M.profile(h,id,'winter','hvacVal');
eq(Math.max(...german),1,'德国冬季采暖');
reject(()=>M.profile({profiles:h.profiles.filter(r=>r.id!==id)},id,'winter','hvacVal'),'K09 不允许使用法国替代');
reject(()=>M.profile({profiles:h.profiles.concat(h.profiles.find(r=>r.id===id))},id,'winter','hvacVal'),'重复模板');
const sim=Array.from({length:24},(_,i)=>({day:'2025-07-01',ts:3600*i,hour:i,
  gross:i===15?970:i===20?906:500,solar:i===15?100:0,wind:i===15?50:4,net:i===15?820:i===20?902:496}));
const sample=M.diagnostics(sim,800);
eq(sample.all.hour,15,'K09 全天峰');eq(sample.night.hour,20,'K09 晚峰');
eq(sample.all.available,950,'全天峰同期');eq(sample.night.available,804,'晚峰同期');
eq(sample.all.margin,-20,'全天峰余量');eq(sample.night.margin,-102,'晚峰余量');
eq(sample.ramp.diff,406,'爬坡');eq(sample.ramp.to,20,'爬坡终点');
const broken=M.diagnostics(sim.filter(p=>p.hour!==18),800);
ok(!broken.day24 && broken.ramp.diff!==406,'不可跨缺测点');
const valid=sim.map(p=>p.gross).join('\n');
eq(M.parseLocal(valid).values.length,24,'不扩展典型日');
for(const text of [valid.replace('500',''),valid+'\n500',valid.replace('500','0'),
 sim.map(p=>'2025-07-01 '+M.pad(p.hour===8?7:p.hour)+':00,'+p.gross).join('\n')])reject(()=>M.parseLocal(text),'中断或无效输入');
const cat=pub('manifest');
const clocks=cat.series.filter(r=>r.id==='caiso'||r.id==='smard'||r.id==='aemo');
for(const net of clocks){
 const months=net.months.filter(m=>m.id.startsWith('2025-'));
 const src=months.map(m=>pub('curves/'+net.id+'/'+m.id));
 const tt=M.hourly(net,months,src);
 eq(tt.length,8760,'全年完整小时');
 const byDay=new Map();
 for(const x of tt){
   if(!byDay.has(x.day))byDay.set(x.day,[]);
   byDay.get(x.day).push(x.hour);
 }
 eq([...byDay.values()].filter(a=>a.length===23).length,net.id==='aemo'?0:1,'春季短日');
 eq([...byDay.values()].filter(a=>a.length===25).length,net.id==='aemo'?0:1,'秋季长日');
 ok(byDay.get('2025-03-31').every((x,i)=>i===x),'春季跳时后恢复本地时间');
 if(net.id==='smard'){
    const corrupt={...src[0],values:src[0].values.slice()};corrupt.values[3]=null;
    const first=M.hourly(net,[months[0]],[corrupt])[0];
    eq(first.hour,1,'不按残余采样点填齐一小时');
 }
}
eq(data.series.length,23,'5+18');eq(new Set(data.series.map(x=>x.id)).size,23,'唯一匹配');
for(const r of data.series){
  eq(r.audit.full,r.profiles.reduce((a,b)=>a+b[2],0),'日数逐月核对 '+r.id);
  for(const m of [0,1,7,12])for(const k of [-1,0,1])for(const norm of ['peak','mean']){
    const c=V.compare(r,m,k,norm);
    eq(norm==='mean'?M.mean(c.a):Math.max(...c.a),100,'标准化');
    ok(c.peak<=23&&c.noon>=11&&c.noon<=14&&c.night>=18&&c.night<=21&&c.end>=16&&c.end<=22,'时窗');
  }
}
for(const method of ['noon','midnight','stagger'])for(const pct of [0,50,100])for(const value of [2,8,15]){
 const z=M.charge(sim.map(p=>p.gross),pct,method,value);
 eq(M.mean(z.before),M.mean(z.after),'等电量');
 eq(z.before[18]-z.after[18],value*pct/100,'移出');
 eq(z.after[0]-z.before[0],method==='midnight'?value*pct/25:method==='stagger'?value*pct/100:0,'移入');
}
const t=data.test;
eq(t.dates.length+t.skipped.length,334,'检验日期');eq(t.dates.length,320,'共同有效日');
for(const key of ['caiso','smard']){
 const a=M.runs(t,key),truth=t.regions[key].scores;
 eq(a.rows.length,7680,'样本');eq(a.nightWeek.n,1280,'晚峰');
 eq(a.week.mae,truth[0][0],'上周同小时MAE',.0001);
 eq(a.med.mae,truth[1][0],'近四周MAE',.0001);
 eq(a.week.wape,truth[0][1],'上周同小时WAPE',.00001);
 eq(a.med.wape,truth[1][1],'中位数WAPE',.00001);
 const first=a.rows[0], hist=t.regions[key].days;
 const prev=[7,14,21,28].map(n=>hist[M.shift(first.day,-n)][0]);
 eq(first.week,prev[0],'前七日');
 eq(first.med,(prev.reduce((s,n)=>s+n,0)-Math.max(...prev)-Math.min(...prev))/2,'同类日中位数');
 const save=hist[first.day][0];hist[first.day][0]=save+500;
 const z=M.runs(t,key).rows[0];
 eq(z.week,first.week,'无当日泄漏');eq(z.med,first.med,'无目标值泄漏');
 hist[first.day][0]=save;
}
console.log('负荷研究通过',count,'项核对，K09、时区、缺测、时窗、移峰电量与留出样本均已验证。');
