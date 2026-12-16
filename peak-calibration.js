/* 五省区迎峰资料。保留资料日期和口径，只有确认纳入方案的记录参与计算。 */
(function(root){
'use strict';
const node=typeof module==='object'&&module.exports;
const R=node?require('./monthly-register'):root.MonthlyRegister;
const {names,provinces,shift}=R;
const power='万千瓦',energy='亿千瓦时';
const tech={coal:'煤电',gas:'气电',nuclear:'核电',hydro:'水电',wind:'风电',solar:'光伏'};
const defs={
  measured:['历史统调月峰值',power,.01,50000],proxy:['历史系统峰值参照',power,.01,50000],
  peak:['预测统调峰值',power,.01,50000],netP:['净受入电力',power,-50000,50000],netE:['净受入电量',energy,-50000,50000],
  inflow:['来水较常年偏差','%',-100,300],sensitivity:['水电量对来水的弹性','倍',0,1],
  water:['水电发电量',energy,0,50000],hydro:['水电顶峰能力',power,0,50000]
};
for(const [k,t] of Object.entries(tech)){
  if(k!=='hydro')defs[k]=[t+(['wind','solar'].includes(k)?'出力上限':'可用出力'),power,0,50000];
  defs['add_'+k]=['新增'+t+'装机',power,.01,20000];
}
const columns=['省区','年月','指标','数值','单位','资料日期','资料来源及口径','项目名称','推迟月数'];
const fields=['id','ym','key','value','date','source','name','delay'];
const project=x=>x.key.startsWith('add_');
const history=x=>['measured','proxy'].includes(x.key);
const identity=x=>x.id+'/'+(project(x)?'项目/'+x.name:x.ym+'/'+(history(x)?'峰值记录':x.key));
const dateOk=v=>typeof v==='string'&&/^20\d\d-\d\d-\d\d$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const month=v=>typeof v==='string'&&/^20\d\d-(0[1-9]|1[0-2])$/.test(v);
const days=ym=>new Date(Date.UTC(+ym.slice(0,4),+ym.slice(5),0)).getUTCDate();
const today=()=>new Date(Date.now()+8*3600000).toISOString().slice(0,10);
const cutoff=r=>r.edition==='latest'?today():r.edition==='base'?r.source.monthly.sourceUpdated:r.edition;
const check=(ok,why)=>{if(!ok)throw Error(why)};
const safe=(s,n)=>typeof s==='string'&&s&&s.trim()===s&&s.length<=n&&!/[\x00-\x1f<>\uFFFD]|^[=+\-@]/.test(s);
function checkEntry(x,tag){
  check(x&&typeof x==='object'&&Object.keys(x).length===fields.length&&fields.every(k=>Object.hasOwn(x,k)),tag+'校准记录字段不全');
  check(provinces.includes(x.id)&&month(x.ym)&&typeof x.key==='string'&&Object.hasOwn(defs,x.key),tag+'请核对省区、年月和指标');
  const [title,,lo,hi]=defs[x.key];
  check(Number.isFinite(x.value)&&x.value>=lo&&x.value<=hi,tag+title+'应为 '+lo+' 至 '+hi);
  check(dateOk(x.date)&&x.date<=today(),tag+'资料日期应为有效日期且不能晚于今天');
  check(safe(x.source,360),tag+'请填资料来源和口径，最多 360 字');
  if(history(x))check(x.date>=x.ym+'-'+days(x.ym),tag+'历史峰值须待当月结束后核对');
  if(project(x))check(safe(x.name,40)&&Number.isInteger(x.delay)&&x.delay>=0&&x.delay<=36,tag+'项目须有名称，推迟 0 至 36 个整月');
  else check(x.name===''&&x.delay===0,tag+'仅新增装机填写项目名称和推迟月数');
}
function validate(s){
  const rows=s.calibration;
  check(Array.isArray(rows)&&rows.length>0&&rows.length<=2400,'请保留 1 至 2400 条校准记录');
  const seen=new Set(),projects=new Set(s.projects.map(p=>p.id+'/'+p.name.trim())),pairs=new Map();
  for(const [i,x] of rows.entries()){
    checkEntry(x,'第 '+(i+1)+' 条');
    const tag=names[x.id]+' '+x.ym+' ';
    check(!seen.has(identity(x)),tag+'校准指标或项目重复');
    seen.add(identity(x));
    if(project(x)){
      const k=x.id+'/'+x.name;
      check(!projects.has(k),tag+'同名项目已列入电源清单，请核对是否重复');
      projects.add(k);continue;
    }
    const fix=s.overrides.find(v=>v.id===x.id&&v.ym===x.ym);
    check(fix?.[x.key]==null&&!(x.key==='inflow'&&fix?.water!=null),tag+'已有分月参数，请先清除同项输入');
    const k=x.id+x.ym;
    if(!pairs.has(k))pairs.set(k,{});
    pairs.get(k)[x.key]=x;
  }
  check(projects.size<=60,'每个方案合计最多保留 60 个增量电源项目');
  for(const a of pairs.values()){
    check(!!a.inflow===!!a.sensitivity&&a.inflow?.date===a.sensitivity?.date,'同一省区、月份的来水偏差和水电量弹性须成对填写，资料日期相同');
    check(!a.inflow||!a.water,'已有水电发电量时，请勿再用来水修正同月水电量');
  }
}
function replace(s,rows){
  const old=new Map((s.calibration||[]).map(x=>[identity(x),x])),batch=new Set();
  for(const [i,x] of rows.entries()){
    checkEntry(x,'第 '+(i+1)+' 条');
    const k=identity(x);
    check(!batch.has(k),'同一批校准指标或项目重复');batch.add(k);
    check(!old.has(k)||old.get(k).date<=x.date,'已有较新资料，不能用较早版本覆盖');
    old.set(k,x);
  }
  const plan={...s,calibration:[...old.values()]};
  validate(plan);return plan;
}
function remove(s,index){
  const {calibration:rows,...rest}=s;
  if(index===undefined)return rest;
  const x=rows[index],pair=['inflow','sensitivity'];
  const left=rows.filter(y=>x!==y&&!(x.id===y.id&&x.ym===y.ym&&pair.includes(x.key)&&pair.includes(y.key)));
  return left.length?{...rest,calibration:left}:rest;
}
function line(x){
  const [label,unit]=defs[x.key];
  return [names[x.id],x.ym,label,x.value,unit,x.date,x.source,x.name,project(x)?x.delay:''];
}
function encode(rows){return R.encode([columns,...rows.map(line)])}
function template(report){
  const out=[columns];
  for(const a of report.areas){
    for(const q of a.rows){
      for(const [key,[title,unit]] of Object.entries(defs)){
        if(key==='proxy'||(key.startsWith('add_')&&q!==a.rows[0]))continue;
        const ym=key==='measured'?(+report.cut.slice(0,4)-(q.ym.slice(5)>report.cut.slice(5)?1:0))+'-'+q.ym.slice(5):q.ym;
        if(key==='measured'&&(ym.endsWith('-01')||ym.endsWith('-02')||out.some(z=>z[0]===names[a.id]&&z[1]===ym&&z[2]===title)))continue;
        out.push([names[a.id],ym,title,'',unit,'','','','']);
      }
    }
  }
  return R.encode(out);
}
function eligible(x,r,report){
  if(x.date>cutoff(r))return '晚于所选资料版本';
  if(history(x)){
    if(x.ym>r.common)return '晚于五省区共同截止月';
    if(!(r.areas[x.id].map.get(x.ym)?.actual>0))return '缺少同月独立电量，不能拆分累计值';
    if(!report.areas.some(a=>a.rows.some(q=>q.ym.slice(5)===x.ym.slice(5)&&q.ym>x.ym&&shift(q.ym,-60)<=x.ym)))return '预测期没有近五年可比同月';
  }else if(x.ym>report.end||(!project(x)&&x.ym<report.start))return '超出当前预测期';
  return '';
}
function decode(text,r,report){
  const [header,...rows]=R.parseCSV(R.encode([R.columns])+text.replace(/^\uFEFF/,''));
  check(header?.length===columns.length&&columns.every((t,i)=>header[i]===t),'请保留迎峰校准模板表头和单位');
  const out=[];
  for(const [i,row] of rows.entries()){
    const tag='第 '+(i+2)+' 行';
    check(row.length===columns.length,tag+'列数不符');
    const [area,ym,title,raw,unit,date,source,name,delay]=row;
    if(!raw&&!date&&!source&&!name&&!delay)continue;
    const id=provinces.find(k=>names[k]===area),key=Object.keys(defs).find(k=>defs[k][0]===title);
    check(key&&defs[key][1]===unit,tag+'请核对指标与单位');
    check(/^-?\d+(\.\d+)?$/.test(raw)&&(!delay||/^\d+$/.test(delay)),tag+'请填写十进制数值，推迟月数填整数');
    const x={id,ym,key,value:Number(raw),date,source,name,delay:Number(delay)};
    checkEntry(x,tag);
    const issue=eligible(x,r,report);check(!issue,tag+issue);out.push(x);
  }
  check(out.length,'请至少填写一条资料');return out;
}
// 项目只在计算副本中并入增量清单。资料日期超出当前版本的原记录保留在方案中。
function prepare(s,r){
  if(!s.calibration)return s;
  const list=s.calibration.filter(x=>x.date<=cutoff(r));
  const added=list.filter(project).map(x=>({id:x.id,name:x.name,cap:x.value,type:x.key.slice(4),start:x.ym,delay:x.delay}));
  return {...s,projects:s.projects.concat(added),inputs:list,register:r};
}
function forMonth(z,s,q,manual,original){
  if(!s.inputs)return {fix:manual};
  const {ym}=q,id=z.id,r=s.register;
  const monthly=s.inputs.filter(x=>x.id===id&&x.ym===ym&&!history(x)&&!project(x));
  const additions=s.inputs.filter(x=>x.id===id&&project(x)&&x.ym<=ym);
  const params=Object.fromEntries(monthly.map(x=>[x.key,x.value]));
  const fix={...params};
  for(const [k,v] of Object.entries(manual||{}))if(v!=null)fix[k]=v;
  let anchor;
  if(fix.peak==null){
    // 同一月序只取最近一条，优先真实统调口径。时序、基准峰均比在同月比值中相消。
    const ref=s.inputs.filter(x=>x.id===id&&history(x)&&x.ym<=r.common&&x.ym>=shift(ym,-60)&&
      x.ym.slice(5)===ym.slice(5)&&r.areas[id].map.get(x.ym)?.actual>0)
      .sort((a,b)=>a.key===b.key?b.ym.localeCompare(a.ym):a.key==='measured'?-1:1)[0];
    if(ref){
      const energy=r.areas[id].map.get(ref.ym).actual;
      const scale=(q.value/days(ym))/(energy/days(ref.ym));
      fix.peak=ref.value*scale;
      anchor={ym:ref.ym,key:ref.key,observed:ref.value,energy,model:original/scale,multiplier:fix.peak/original};
    }
  }
  if(!anchor&&!monthly.length&&!additions.length)return {fix:manual};
  if(params.inflow!=null)fix.water=z.water.totals[ym.slice(5)]*days(ym)*(1+params.inflow/100*params.sensitivity);
  const tag=names[id]+' '+ym+' ';
  for(const k of ['coal','gas','wind','solar','nuclear']){
    if(params[k]!=null)check(params[k]<=z.pb[k+'CapWanKw'],tag+defs[k][0]+'超过基准装机，请单列增量项目');
  }
  if(fix.hydro!=null&&fix.water!=null)check(fix.hydro*4*days(ym)<=fix.water*10000+1e-7,tag+'水电量不足以维持所填四小时顶峰能力');
  const keys=[...monthly.map(x=>x.key),...(anchor?[anchor.key]:[]),...additions.map(x=>x.key)];
  return {fix,applied:{keys,anchor,original,params,manual:!!manual}};
}
// 保留同月历史发电量的年份。按日均值对齐天数，不将发电量解释为流域来水。
function samples(data,area,code,target,cut){
  const f=data.generation.frequencies.monthly;
  const mm=target.slice(-2),result=[];
  for(let y=area.water.start;y<=+cut.slice(0,4)&&y<=+f.periods.at(-1).slice(0,4);y++){
    const ym=y+'-'+mm;
    if(ym>cut||ym>=target)break;
    const row=f.metrics.hydro[code]?.[f.periods.indexOf(ym)];
    if(Number.isFinite(row)&&row>=0)result.push({ym,raw:row,adjusted:row/days(ym)*days(target),full:y<=area.water.end});
  }
  return result;
}
function waterRows(data,area,code,report,target,kind){
  const list=kind==='year'?area.rows:area.rows.filter(q=>q.ym===target);
  return list.map(q=>{
    const sample=samples(data,area,code,q.ym,report.cut);
    const point=kind==='median'?sample.filter(x=>x.full).sort((a,b)=>a.adjusted-b.adjusted)[2]:
      kind==='year'?sample.find(x=>x.ym.startsWith(target+'-')):sample.at(-1);
    check(point,'本期缺少对应的历史水电发电量');
    const source='Ember 中国分省发电量 · '+point.ym+' '+point.raw+' 亿千瓦时 · '+(kind==='median'?'五年同月中位数':kind==='year'?'选定年度同月':'最近已知同月')+
      '，按目标月天数折算，资料日期为试算日。'+data.generation.source;
    return {id:area.id,ym:q.ym,key:'water',value:+point.adjusted.toFixed(6),date:today(),source,name:'',delay:0};
  });
}
function changes(before,after){
  const out=[];
  for(const [i,a] of after.areas.entries())for(const [j,q] of a.rows.entries()){
    const old=before.areas[i].rows[j];
    check(a.id===before.areas[i].id&&q.ym===old.ym,'两次试算的省区或月份不一致');
    if([old.grid-q.grid,old.after.balance-q.after.balance,old.after.pending-q.after.pending,old.after.source-q.after.source,
      old.planned.balance-q.planned.balance,old.lostPower-q.lostPower,old.unit.water-q.unit.water,old.netP-q.netP,old.netE-q.netE].some(n=>Math.abs(n)>1e-7))out.push({id:a.id,ym:q.ym,old,q});
  }
  return out;
}
const api={tech,defs,samples,waterRows,today,columns,history,project,identity,cutoff,validate,replace,remove,line,encode,template,eligible,decode,prepare,forMonth,changes};
if(node)module.exports=api;else root.PeakCalibration=api;
})(globalThis);
