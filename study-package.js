/* 研究包 v1：本地文件包含会话数据和可独立比对的结果。平台代码及公开数据只核对版本，不执行文件中的代码。 */
(function(root){
'use strict';
const node=typeof module==='object'&&module.exports;
const R=node?require('./monthly-register'):root.MonthlyRegister;
const S=node?require('./research-scenarios'):root.ResearchScenarios;
const I=node?require('./indicator-register'):root.IndicatorRegister;
const peak=()=>node?require('./peak-risk'):root.PeakRisk;
const deliveries=()=>node?require('./exchange-review'):root.ExchangeReview;
const endurance=()=>node?require('./endurance'):root.Endurance;
const cost=()=>node?require('./cost-study'):root.CostStudy;
const robust=()=>node?require('./robustness'):root.Robustness;
const repair=()=>node?require('./reinforcement'):root.Reinforcement;
const lab=()=>node?require('./lab-records'):root.LabRoundRecords;
const journal=()=>node?require('./forecast-log'):root.ForecastLog;
const format='lab-study-v1',model='rolling-2026.12/2',limit=16*1024*1024;
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const check=(ok,msg)=>{if(!ok)throw Error(msg)};
const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
function exact(o,fields,label){
  check(record(o)&&Object.keys(o).length===fields.length&&fields.every(k=>own(o,k)),label+'字段不完整或格式不兼容');
}
const metaLabels={name:'研究名称',version:'研究版本',purpose:'研究目的',notes:'调整说明'};
const maxChars={name:60,version:24,purpose:300,notes:500};
function validateStudy(s){
  exact(s,Object.keys(metaLabels),'研究说明');
  for(const [k,max] of Object.entries(maxChars)){
    const a=s[k];
    check(typeof a==='string'&&a.length<=max&&!/[\u0000-\u0008\u000b-\u001f]/.test(a),metaLabels[k]+'内容无效或过长');
    if(k==='name'||k==='version')check(a.trim()&&!/[\n<>]|^\s*[=+\-@]/.test(a),'请填写有效的'+metaLabels[k]);
  }
}
const bytes=s=>new TextEncoder().encode(s);
// 保留数组顺序，消除对象字段顺序对内容摘要的影响。
function canonical(value,depth=0){
  check(depth<32,'研究包层级过多');
  if(Array.isArray(value))return '['+value.map(v=>canonical(v,depth+1)).join(',')+']';
  if(record(value)){
    const keys=Object.keys(value).sort();
    check(!keys.some(k=>['__proto__','constructor','prototype'].includes(k)),'研究包存在无效字段');
    return '{'+keys.map(k=>JSON.stringify(k)+':'+canonical(value[k],depth+1)).join(',')+'}';
  }
  check(value===null||typeof value==='boolean'||typeof value==='string'||Number.isFinite(value),'研究包存在无效数值');
  return JSON.stringify(value);
}
async function digest(value){
  const subtle=(node?require('node:crypto').webcrypto:root.crypto)?.subtle;
  check(subtle,'当前环境无法核对文件，请用 start-local.cmd 打开本地平台。');
  const data=await subtle.digest('SHA-256',bytes(canonical(value)));
  return Array.from(new Uint8Array(data),v=>v.toString(16).padStart(2,'0')).join('');
}
function validateSession(s){
  const keys=['study','edition','local','book','reference'];
  let actualTransfers=[];
  if(record(s)&&own(s,'risks'))keys.push('risks');
  if(record(s)&&own(s,'endurance'))keys.push('endurance');
  if(record(s)&&own(s,'cost'))keys.push('cost');
  if(record(s)&&own(s,'robust'))keys.push('robust');
  if(record(s)&&own(s,'repair'))keys.push('repair');
  if(record(s)&&own(s,'lab')){keys.push('lab');lab().validate(s.lab)}
  if(record(s)&&own(s,'forecasts')){
    keys.push('forecasts');
    check(Array.isArray(s.forecasts)&&s.forecasts.length<=journal().max,'预测台账数量无效');
  }
  if(record(s)&&own(s,'observations')){
    keys.push('observations');
    check(Array.isArray(s.observations)&&s.observations.length<=30000,'参考指标数量无效');
    I.parse(s.observations);
  }
  if(record(s)&&own(s,'deliveries')){
    keys.push('deliveries');
    actualTransfers=deliveries().parse(s.deliveries);
  }
  exact(s,keys,'研究会话');
  validateStudy(s.study);
  exact(s.book,['active','items'],'工作方案');
  check(Array.isArray(s.book.items)&&s.book.items.length>0&&s.book.items.length<=200,'研究包应包含 1 至 200 个方案');
  for(const item of s.book.items)exact(item,['id','title','settings'],'方案');
  S.createBook().restore(s.book);
  if(own(s,'risks'))peak().validateBook(s.risks,s.book);
  if(own(s,'endurance'))endurance().validateBook(s.endurance,s.risks);
  if(own(s,'cost'))cost().validate(s.cost);
  if(own(s,'repair')){
    check(own(s,'robust'),'分省补强需要稳健性设置');repair().validate(s.repair);
  }
  if(own(s,'robust')){
    check(own(s,'cost'),'稳健性分析缺少计价和目标');
    robust().validate(s.robust);
  }
  check(s.reference===0||(s.reference!==s.book.active&&s.book.items.some(x=>x.id===s.reference)),'对照方案无效');
  check(typeof s.edition==='string'&&/^(base|latest|20\d\d-\d\d-\d\d)$/.test(s.edition),'资料版本无效');
  check(Array.isArray(s.local)&&s.local.length<=30000&&s.local.every(r=>
    Array.isArray(r)&&r.length===R.columns.length&&r.every(v=>typeof v==='string'&&v.length<2048)),'补录行格式或数量无效');
  return actualTransfers;
}
function register(s,env){
  const actualTransfers=validateSession(s);
  const local=[];
  for(let i=0;i<s.local.length;i+=1000){
    const batch=s.local.slice(i,i+1000);
    const items=R.decode(R.encode([R.columns,...batch]),env.source);
    check(items.length===batch.length&&items.every((it,j)=>it.fields.every((v,k)=>v===batch[j][k])),'补录表中有空行或字段不规范');
    local.push(...items);
  }
  const events=env.publicRows.concat(local);
  const r=I.versions(R.load(env.source,events,s.edition),[]);
  const obs=I.parse(s.observations||[]);
  check(['base','latest'].includes(s.edition)||r.editions.includes(s.edition)||obs.some(x=>x.published===s.edition)||actualTransfers.some(x=>x.published===s.edition),'所选资料日期不在台账内');
  // 每个历史批次都必须能单独回看。限制异常文件的重放规模。
  check(r.editions.length*Math.max(1,events.length)<5e6,'补录批次过多，请检查资料日期');
  for(const date of r.editions)if(date!==s.edition)R.load(env.source,events,date);
  return {r,local,obs,actualTransfers};
}
const modelFiles=['monthly-register','rolling-forecast','adaptive-forecast','project-core','research-scenarios','batch6-forecast'];
async function program(manifest={},revisions=false){
  const files=revisions?[...modelFiles,'tracking-impact','project-revisions']:modelFiles;
  return digest(files.map(k=>manifest[k+'.js']||k+'.js'));
}
async function fingerprints(s,r,env){
  const inputs={};
  for(const [k,v] of Object.entries(env.source))inputs[k]=await digest(v);
  return {
    model,code:await program(env.manifest||{},s.book.items.some(v=>v.settings.projectRevisions)),coefficients:await digest(env.bench),
    inputs,publicRows:await digest(env.publicRows.map(x=>x.fields)),
    local:await digest(s.local),selected:await digest(r.chosen.map(x=>x.fields)),
    parameters:await digest(s.book)
  };
}
function actuals(r){
  const cells={};
  for(const id of R.ids){
    const area=r.areas[id];cells[area.name+' 截止月']=area.asOf;
    for(const x of area.data){
      const t=area.name+' '+x.ym;
      if(x.actual!=null)cells[t+' 单月']=x.actual;
      if(x.ytd!=null)cells[t+' 累计']=x.ytd;
    }
  }
  cells['五省区共同期']=r.common;
  return cells;
}
const sum=rows=>rows.reduce((a,v)=>a+v,0);
const power='（万千瓦）';
function results(r,o,env,activeSupply){
  const out={};
  for(const id of ['sum',...R.ids]){
    const z=S.calculate(r,o,id),y=R.year(z.asOf),name=id==='sum'?'五省区合计':R.names[id];
    out[name+' '+y+' 年用电量']=z.current;
    out[name+' '+(y+1)+' 年用电量']=z.future;
    out[name+' 次年冷暖偏移']=z.ambient;
    out[name+' 次年项目净修正']=z.project;
    if(o.loads)out[name+' 次年新增负荷']=z.added;
    if(o.loads||o.festival||o.method==='blend'||o.national==='blend'){
      for(const m of S.monthly(z,o))out[name+' '+m.ym+' 自然月电量']=m.value;
    }
    for(const m of z.rows){
      const key=name+' '+(R.pair(m.ym)?m.ym.slice(0,4)+' 年 1—2 月':m.ym);
      out[key+' 用电量']=m.value;
      out[key+' 原预测']=m.original;
      out[key+' 冷暖偏移']=m.ambient;
      out[key+' 项目净修正']=m.project;
    }
    if(id==='sum'&&o.lossYear===y){
      if(o.loss0!=='')out[name+' '+y+' 年含另计线损']=z.current+o.loss0;
      if(o.loss1!=='')out[name+' '+(y+1)+' 年含另计线损']=z.future+o.loss1;
    }
  }
  // 对照也按当前方案的迎峰地区重算；同时留存各方案自己的迎峰地区。
  for(const id of new Set([o.supply,activeSupply])){
    const a=S.energyBalance(r,o,env.bench,env.api,id),n=R.names[id]+' ';
    for(const m of a.fcRows){
      const t=n+m.ym+' 迎峰';
      out[t+'电量']=m.forecastYiKwh;
      out[t+'非火电及净受入']=m.energy.other;
      out[t+'待替代']=m.energy.coal.pending;
      out[t+'待消纳']=m.energy.excess;
      out[t+'气电']=m.energy.gas.supplied;
      out[t+'煤电']=m.energy.coal.supplied;
    }
    out[n+'12 个月待替代电量']=sum(a.fcRows.map(m=>m.energy.coal.pending));
    const t=n+a.summerYear+' 年夏季晚峰';
    out[t+'有效供应'+power]=a.totalEffectiveSupplyWanKw;
    out[t+'负荷'+power]=a.projPeakLoadWanKw;
    out[t+'备用'+power]=a.reserveReqWanKw;
    out[t+'余量'+power]=a.effectiveBalanceGapWanKw;
  }
  const mid=S.regional(r,o,env.bench,env.api);
  for(const q of mid.comparison){
    const k=q.year+' 年';
    out[k+'区域用电量']=q.area;out[k+'分省合计']=q.five;out[k+'区域减分省']=q.gap;
    ['传统用电','算力','充电','电能替代','绿氢'].forEach((t,i)=>{out[k+t+'差额']=q.components[i]});
  }
  for(const [id,z] of Object.entries(mid.models)){
    const name=id==='CSG'?'南方区域':R.names[S.midIds[id]];
    for(const q of z.years){
      const t=name+' '+q.year+' 年中长期';
      out[t+'电量']=q.totalDemandYiKwh;
      out[t+'全社会最高负荷'+power]=q.wholeSocietyPeakWanKw;
      out[t+'统调最高负荷'+power]=q.dispatchPeakWanKw;
    }
  }
  check(Object.values(out).every(Number.isFinite),'存在无效的测算结果');
  return out;
}
async function compute(s,env,reports){
  const {r,local,obs,actualTransfers}=register(s,env);
  const fingerprintsNow=await fingerprints(s,r,env);
  if(s.lab){
    fingerprintsNow.lab=await workbenchDigest(s.lab,workbenchFiles(s.lab,currentFiles),env.manifest);
  }
  if(s.forecasts?.length){
    await journal().verify(s.forecasts);
    fingerprintsNow.forecasts=await digest(s.forecasts);
  }
  if(s.deliveries?.length){
    const D=deliveries();
    fingerprintsNow.deliveries=await digest(s.deliveries);
    fingerprintsNow.executionResults=await digest(D.checks(actualTransfers,s.edition,s.forecasts,obs));
    fingerprintsNow.execution=await digest(D.selected(actualTransfers,s.edition).map(x=>x.fields));
  }
  if(obs.length)fingerprintsNow.observations=await digest(s.observations);
  if(s.cost)fingerprintsNow.cost=await digest({inputs:s.cost,reference:s.reference,
    scripts:['cost-study.js','relief.js','endurance.js'].map(f=>env.manifest?.[f]||f)});
  if(s.robust)fingerprintsNow.robust=await digest({settings:s.robust,base:fingerprintsNow.cost,
    script:env.manifest?.['robustness.js']||'robustness.js'});
  if(s.repair)fingerprintsNow.repair=await digest({settings:s.repair,base:fingerprintsNow.robust,
    script:env.manifest?.['reinforcement.js']||'reinforcement.js'});
  const byId={},active=s.book.items.find(x=>x.id===s.book.active);
  for(const row of [...s.book.items,{id:0,settings:S.initial()}]){
    byId[row.id]=results(r,row.settings,env,active.settings.supply);
  }
  if(s.risks?.length){
    const k=peak(),data=env.peakData||await k.load();
    fingerprintsNow.riskData=await digest({hourly:data.hourly,hydro:data.generation.frequencies.monthly.metrics.hydro,
      periods:data.generation.frequencies.monthly.periods,script:env.manifest?.['peak-risk.js']||'peak-risk.js',
      ...(s.risks.some(x=>x.plan.exchange)?{exchange:env.manifest?.['interchange.js']||'interchange.js'}:{}),
      ...(s.risks.some(x=>x.plan.calibration)?{calibration:env.manifest?.['peak-calibration.js']||'peak-calibration.js'}:{})});
    fingerprintsNow.riskPlans=await digest(s.risks);
    if(s.endurance)fingerprintsNow.endurance=await digest({conditions:s.endurance,script:env.manifest?.['endurance.js']||'endurance.js'});
    for(const {id,plan} of s.risks){
      const o=s.book.items.find(x=>x.id===id).settings;
      const params=s.endurance?.find(x=>x.id===id)?.params;
      const result=k.run(r,o,env.bench,env.api,data,plan,'',params?'region':'');
      Object.assign(byId[id],k.results(result));
      if(params){
        const active=params.ym>=result.start&&params.ym<=result.end;
        byId[id]['连续保供 月份在预测期内']=Number(active);
        if(active){
          const t=endurance().run(result,plan,params,r);
          Object.assign(byId[id],endurance().values(t));
          if(s.cost&&id===s.book.active){
            const items=s.book.items.map(x=>({key:x.id,label:x.title,settings:x.settings,plan:s.risks.find(y=>y.id===x.id)?.plan}));
            const envNow={r,o,bench:env.bench,api:env.api,data,s:plan};
            const trial=cost().live(t,envNow,items,s.reference,id);
            Object.assign(byId[id],cost().values(cost().assess(trial,s.cost)));
            if(s.robust){
              const ctx=robust().context(trial,envNow,items);
              const analysis=robust().analyze(ctx,s.cost,s.robust);
              Object.assign(byId[id],robust().values(analysis));
              const robustCsv=robust().csv(analysis);
              if(reports)reports.robustReport=robustCsv;
              fingerprintsNow.robustReport=await digest(robustCsv);
              if(s.repair){
                const available=analysis.ranked.some(x=>String(x.key)===s.repair.plan);
                byId[id]['补强 方案可用']=Number(available);
                if(available){
                  const view=repair().solve(repair().context(analysis,envNow,items),s.repair);
                  Object.assign(byId[id],repair().values(view));
                  const repairCsv=repair().csv(view);
                  if(reports)reports.repairReport=repairCsv;
                  fingerprintsNow.repairReport=await digest(repairCsv);
                }
              }
            }
          }
        }
      }
    }
  }
  return {local,snapshot:{fingerprints:fingerprintsNow,actuals:actuals(r),results:byId}};
}
async function seal(body){
  const text=JSON.stringify({format,body,sha256:await digest(body)});
  check(bytes(text).length<=limit,'研究包超过 16 MB，请精简方案或分批保存');
  return text;
}
async function save(session,env){
  const {snapshot}=await compute(session,env);
  return seal({created:new Date().toISOString(),session,snapshot});
}
async function read(text){
  check(typeof text==='string'&&bytes(text).length<=limit,'研究包不能超过 16 MB');
  let file;
  try{file=JSON.parse(text.replace(/^\uFEFF/,''))}catch{throw Error('无法读取研究包，请检查文件是否完整。')}
  if(file?.format==='lab-scenario-v1')throw Error('这是单个方案，请使用下方的“导入参数”。');
  check(file?.format===format,'研究包格式或版本不支持，请选择本平台保存的研究包。');
  exact(file,['format','body','sha256'],'文件');
  const b=file.body;
  exact(b,['created','session','snapshot'],'文件内容');
  check(await digest(b)===file.sha256,'文件内容校验失败，可能已损坏或被修改。请重新选择原文件。');
  check(typeof b.created==='string'&&Number.isFinite(Date.parse(b.created))&&new Date(b.created).toISOString()===b.created,'保存时间无效');
  validateSession(b.session);
  if(b.session.forecasts?.length)await journal().verify(b.session.forecasts);
  exact(b.snapshot,['fingerprints','actuals','results'],'核对记录');
  check(Object.values(b.snapshot).every(record)&&record(b.snapshot.fingerprints.inputs)&&
    Object.values(b.snapshot.results).every(record),'记录格式无效');
  return b;
}
const title=(s,id)=>id===0?'原始基准':s.book.items.find(x=>x.id===id)?.title;
const fpNames={model:'模型版本',code:'模型程序',coefficients:'模型参数底表',publicRows:'公开补录',local:'本地补录内容',selected:'本次采用的补录',parameters:'全部方案参数'};
const inputs={monthly:'分省电量',national:'全国电量',sector:'分项',industry:'工业',project:'项目',climate:'气温',cities:'城市气温'};
const params={projectRevisions:'逐项项目修正及依据',shift:'分省增速调整',cnShift:'全国增速调整',method:'分省方法',national:'全国方法',region:'电量对比范围',supply:'迎峰地区',
  summer:'制冷度日',winter:'采暖度日',util:'项目利用率',delay:'推迟月数',includeProjects:'项目净修正',janShare:'1 月占比',
  path:'中长期预设',anchor:'中长期衔接',hydroPreset:'水情',coalAvailablePct:'煤电可用率',coalFuelHours:'供煤小时',gasFuelHours:'供气小时',
  eveningPvPct:'晚峰光伏系数',windPeakPct:'风电系数',netImportAdjPct:'受送电调整',regional:'中长期分区调整',sector:'分项地区',city:'城市权重',
  festival:'按各地春节分配',loads:'额外净增量',loss0:'当年线损',loss1:'次年线损',lossYear:'线损起始年'};
function same(a,b){
  if(typeof a==='number'&&typeof b==='number')return Math.abs(a-b)<=1e-6;
  return a===b;
}
function compare(body,session,snapshot){
  const stored=body.session,base=body.snapshot,rows=[];
  function add(group,label,a,b){
    check([a,b].every(x=>x==null||['number','boolean','string'].includes(typeof x)),'核对值格式无效');
    const ok=a!==undefined&&b!==undefined&&same(a,b);
    const diff=typeof a==='number'&&typeof b==='number'?b-a:'';
    if(diff!=='')check(Number.isFinite(diff),'差额超出计算范围');
    rows.push({group,label,a:a??(a===null?'未设':'缺失'),b:b??(b===null?'未设':'缺失'),diff,ok});
  }
  const keys=(a,b)=>new Set([...Object.keys(a),...Object.keys(b)]);
  const value=(o,k)=>own(o,k)?o[k]:undefined;
  function compareMap(group,left,right,labels={}){
    for(const k of keys(left,right))add(group,value(labels,k)||k,value(left,k),value(right,k));
  }
  compareMap('研究信息',stored.study,session.study,metaLabels);
  for(const [name,select] of [['资料版本',s=>s.edition],['补录行数',s=>s.local.length+(s.observations?.length||0)+(s.deliveries?.length||0)],['方案数',s=>s.book.items.length],
    ['当前方案',s=>title(s,s.book.active)],['对照方案',s=>title(s,s.reference)]]){
    add('研究信息',name,select(stored),select(session));
  }
  const left=base.fingerprints,right=snapshot.fingerprints;
  for(const [k,t] of Object.entries(fpNames))add('版本及内容',t,left[k],right[k]);
  compareMap('归档内容',left.inputs,right.inputs,inputs);
  if(left.riskData||right.riskData||stored.risks?.length||session.risks?.length){
    add('迎峰风险','发电量、曲线与程序摘要',left.riskData||'无',right.riskData||'无');
    add('迎峰风险','方案参数摘要',left.riskPlans||'无',right.riskPlans||'无');
    const specs=s=>Object.fromEntries((s.risks||[]).map(x=>['方案 '+x.id,canonical(x.plan)]));
    compareMap('迎峰风险',specs(stored),specs(session));
  }
  if(stored.lab||session.lab||left.lab||right.lab){
    add('研究工作台','已存参数、成果快照与程序摘要',left.lab||'无',right.lab||'无');
    for(const x of lab().rounds)for(const [kind,name] of [['inputs','设置'],['results','结果快照']]){
      const a=stored.lab?.[kind]?.[x.round],b=session.lab?.[kind]?.[x.round];
      if(a!==undefined||b!==undefined)add('研究工作台',x.title+' · '+name,a===undefined?'无':lab().token(a),b===undefined?'无':lab().token(b));
    }
  }
  if(stored.repair||session.repair||left.repair||right.repair){
    add('分省补强','补强条件及程序摘要',left.repair||'无',right.repair||'无');
    add('分省补强','分省逐时归因与配置比较',left.repairReport||'未测算',right.repairReport||'未测算');
    compareMap('分省补强',stored.repair||{},session.repair||{});
  }
  if(stored.robust||session.robust||left.robust||right.robust){
    add('保供稳健性','压力情景、计价与程序摘要',left.robust||'无',right.robust||'无');
    add('保供稳健性','稳健性及分省核对表',left.robustReport||'未测算',right.robustReport||'未测算');
    compareMap('保供稳健性',stored.robust||{},session.robust||{});
  }
  if(stored.cost||session.cost||left.cost||right.cost){
    add('保供成本','计价、对照与程序摘要',left.cost||'无',right.cost||'无');
    compareMap('保供成本',stored.cost||{},session.cost||{});
  }
  if(stored.endurance||session.endurance||left.endurance||right.endurance){
    add('连续保供','连续保供条件与程序摘要',left.endurance||'无',right.endurance||'无');
    const conditions=s=>Object.fromEntries((s.endurance||[]).map(x=>['方案 '+x.id,canonical(x.params)]));
    compareMap('连续保供',conditions(stored),conditions(session));
  }
  if(stored.observations?.length||session.observations?.length||left.observations||right.observations){
    add('版本及内容','参考指标全部批次',left.observations||'无',right.observations||'无');
    const obs=s=>Object.fromEntries(I.selected(I.parse(s.observations||[]),s.edition)
      .map(x=>[I.regions[x.id]+' '+x.ym+' '+x.name+'（'+x.unit+'）',x.value]));
    compareMap('参考指标',obs(stored),obs(session));
  }
  if(stored.deliveries?.length||session.deliveries?.length||left.deliveries||right.deliveries){
    add('送受电执行','全部实绩批次',left.deliveries||'无',right.deliveries||'无');
    add('送受电执行','协议执行和分省影响复算',left.executionResults||'无',right.executionResults||'无');
    add('送受电执行','本版采用记录',left.execution||'无',right.execution||'无');
    const D=deliveries();
    const ledger=s=>Object.fromEntries(D.selected(D.parse(s.deliveries||[]),s.edition).map(x=>
      [x.ym+' '+D.name(x),canonical(x.fields)]));
    compareMap('送受电执行',ledger(stored),ledger(session));
  }
  if(stored.forecasts?.length||session.forecasts?.length||left.forecasts||right.forecasts){
    add('预测台账','全部版本摘要',left.forecasts||'无',right.forecasts||'无');
    add('预测台账','版本数',stored.forecasts?.length||0,session.forecasts?.length||0);
    const ledger=s=>Object.fromEntries((s.forecasts||[]).map((e,i)=>['版本 '+(i+1),e.id]));
    compareMap('预测台账',ledger(stored),ledger(session));
  }
  compareMap('用电底表',base.actuals,snapshot.actuals);
  const index=s=>Object.fromEntries(s.book.items.map(x=>[x.id,x]));
  const a=index(stored),b=index(session);
  for(const id of keys(a,b)){
    const group='方案 '+id;
    add(group,'方案名称',a[id]?.title,b[id]?.title);
    if(!a[id]||!b[id])continue;
    const formatSettings=o=>({...o,regional:canonical(o.regional),loads:canonical(o.loads||{}),...(o.projectRevisions?{projectRevisions:canonical(o.projectRevisions)}:{})});
    compareMap(group+' 参数',formatSettings(a[id].settings),formatSettings(b[id].settings),params);
  }
  for(const id of keys(base.results,snapshot.results)){
    const label=id==='0'?'原始基准':a[id]?.title||b[id]?.title||'未知方案';
    compareMap(label+' 结果',value(base.results,id)||{},value(snapshot.results,id)||{});
  }
  const failed=rows.filter(x=>!x.ok);
  return {rows,failed,ok:!failed.length};
}
// 第 50 轮已核对的本地打包版。仅按已知脚本逐项重建旧摘要，未知版本不得自动迁移。
const previousWorkbench=Object.freeze({
  "lab-records.js": "./lab-records.2ed661789ce2.js",
  "lab-workbench.js": "./lab-workbench.b998568c577e.js",
  "stage-supply.js": "./stage-supply.ec6889e505a1.js",
  "stage-forecast.js": "./stage-forecast.6d605e0922a0.js",
  "stage-economy.js": "./stage-economy.dfb10b9a3770.js",
  "stage-resources.js": "./stage-resources.130c31ec7718.js",
  "stage-carbon.js": "./stage-carbon.c9f0565ee51e.js",
  "stage-governance.js": "./stage-governance.5eda7bb6793c.js"
});
// 第 70 轮打包时采用的脚本路径及引用顺序。迁移只放行已识别的记录，不把旧结果判作新计算结果。
const workbench70=Object.freeze({
  "lab-records.js": "./lab-records.be1bac93f848.js",
  "lab-workbench.js": "./lab-workbench.1f86b638a790.js",
  "stage-supply.js": "./stage-supply.ec6889e505a1.js",
  "stage-forecast.js": "./stage-forecast.be79cefd793f.js",
  "stage-economy.js": "./stage-economy.dfb10b9a3770.js",
  "stage-resources.js": "./stage-resources.130c31ec7718.js",
  "stage-carbon.js": "./stage-carbon.c9f0565ee51e.js",
  "stage-governance.js": "./stage-governance.7167d4b9dc86.js",
  "stage-quality.js": "./stage-quality.22fe55c15c8c.js",
  "stage-outlook.js": "./stage-outlook.22e97f19e964.js",
  "stage-adequacy.js": "./stage-adequacy.b5bc384c8404.js",
  "stage-industry.js": "./stage-industry.f2302a5ff3e4.js",
  "stage-transition.js": "./stage-transition.a2457c27f4b1.js",
  "stage-outcomes.js": "./stage-outcomes.c819ef603e1d.js",
  "peak-risk.js": "./peak-risk.3bedc66664a2.js",
  "endurance.js": "./endurance.83f7cdf3019e.js",
  "cost-study.js": "./cost-study.01f7d3b194e4.js",
  "robustness.js": "./robustness.3c775e49fcf0.js",
  "interchange.js": "./interchange.5145d125bd84.js",
  "relief.js": "./relief.a561b0601990.js",
  "reinforcement.js": "./reinforcement.b33a3104befd.js"
});
function workbench70Files(x){
  const f=[x.file];
  if([7,12].includes(x.stage))f.push('stage-governance.js');
  if(x.stage===9||x.stage===11)f.push('stage-outlook.js');
  if(x.stage===11)f.push('stage-adequacy.js');
  if([8,9,11].includes(x.stage))f.push('stage-forecast.js');
  if([1,9,11].includes(x.stage)||[45,46].includes(x.round))f.push('peak-risk.js','endurance.js','cost-study.js','robustness.js','interchange.js','relief.js','reinforcement.js');
  return f;
}
// 兼容第 90 轮本地打包版。旧版本的依赖按保存时的顺序取值，与当前脚本清单分开。
const workbench90=Object.freeze({
  "lab-records.js": "./lab-records.39186e9a4e57.js",
  "lab-workbench.js": "./lab-workbench.bd5ecc012cdd.js",
  "stage-supply.js": "./stage-supply.ec6889e505a1.js",
  "stage-forecast.js": "./stage-forecast.1a8834c3b800.js",
  "stage-economy.js": "./stage-economy.dfb10b9a3770.js",
  "stage-resources.js": "./stage-resources.130c31ec7718.js",
  "stage-carbon.js": "./stage-carbon.c9f0565ee51e.js",
  "stage-governance.js": "./stage-governance.bf3b899ebe5e.js",
  "stage-quality.js": "./stage-quality.e33757ea4ace.js",
  "stage-outlook.js": "./stage-outlook.5054dc3a2c18.js",
  "stage-adequacy.js": "./stage-adequacy.14e021237622.js",
  "stage-industry.js": "./stage-industry.f2302a5ff3e4.js",
  "stage-transition.js": "./stage-transition.40ae0aa5f758.js",
  "stage-outcomes.js": "./stage-outcomes.5536fbae4b6f.js",
  "peak-risk.js": "./peak-risk.3bedc66664a2.js",
  "endurance.js": "./endurance.83f7cdf3019e.js",
  "cost-study.js": "./cost-study.01f7d3b194e4.js",
  "robustness.js": "./robustness.3c775e49fcf0.js",
  "interchange.js": "./interchange.5145d125bd84.js",
  "relief.js": "./relief.a561b0601990.js",
  "reinforcement.js": "./reinforcement.b33a3104befd.js",
  "site-check.js": "./site-check.c2eb315e0f85.js"
});
function workbench90Files(x){
  const f=workbench70Files(x);
  if(x.round===70)f.push('site-check.js');
  return f;
}
// 线上 d4e58795 和候选版按实际用到的专题文件核验。不能用不受信任的包指定依赖或版本。
const publishedWorkbench=Object.freeze({...workbench90,
  'stage-transition.js':'./stage-transition.132dbec91434.js',
  'stage-outcomes.js':'./stage-outcomes.645c62ec9b2e.js',
  'stage-resources.js':'./stage-resources.6b6f0316a71b.js',
  'lab-records.js':'./lab-records.34dfc2e44773.js',
  'lab-workbench.js':'./lab-workbench.f166080c777c.js',
  'stage-forecast.js':'./stage-forecast.45f60594533c.js',
  'stage-governance.js':'./stage-governance.08584ef0ec37.js',
  'stage-outlook.js':'./stage-outlook.1cc6ee24692b.js',
  'stage-quality.js':'./stage-quality.5c7686c8dc26.js',
  'rolling-study.js':'./rolling-study.6a631b27e7b1.js',
  'site-check.js':'./site-check.30585ae8e757.js'
});
const previousIndex=Object.freeze({...publishedWorkbench,
  'rolling-study.js':'./rolling-study.a42c1c66835b.js',
  'site-check.js':'./site-check.958d5611c47f.js'
});
// 第 48 轮索引与第 70 轮样式清单均有更新。按实际使用的文件逐项核对两版清单。
const currentWorkbench=Object.freeze({...previousIndex,
  'site-check.js':'./site-check.b885c45124ef.js',
  'stage-governance.js':'./stage-governance.f73b1b93017c.js'
});
const projectCode='eaf2ebd5ec97b46b945a8a787d3026c2bf3aa37eaeca815e5fe197e34ef99eed';
const publishedCode='896feb5b9f3e0c30100425a042a460fe8e6ac7719207ac0375ba579ac2700ed2';
const currentCode='0c3ae019c1087a374610e4b1457c9393c41067dcc7f3e234942e8bd922958adb';
function workbenchFiles(records,select){
  const used=lab().rounds.filter(x=>own(records.inputs,x.round)||own(records.results,x.round));
  return [...new Set(['lab-records.js','lab-workbench.js',...used.flatMap(select)])];
}
const currentFiles=x=>lab().filesFor(x.round);
function workbenchDigest(records,files,manifest){
  return digest({records,files:files.map(f=>manifest?.[f]||f)});
}
// 同时验证原记录和两份清单。程序升级时，即便包中工作台摘要恰好等于新版，也要核对其旧版来源。
async function workbenchOrigin(body,manifest,changed,target){
  const records=body.session.lab;
  if(!records)return changed?null:0;
  const destination=target===publishedCode?publishedWorkbench:currentWorkbench;
  const active=workbenchFiles(records,currentFiles);
  if(!active.every(f=>own(destination,f)&&manifest?.[f]===destination[f]))return null;
  const used=lab().rounds.filter(x=>own(records.inputs,x.round)||own(records.results,x.round));
  const versions=body.snapshot.fingerprints.code===target&&target!==publishedCode?
    [[100,previousIndex,currentFiles]]:[
    [100,publishedWorkbench,currentFiles],
    [90,workbench90,workbench90Files],
    [70,workbench70,workbench70Files],
    [50,previousWorkbench,x=>[x.file]]
  ];
  for(const [version,programs,references] of versions){
    if(used.some(x=>x.round>version))continue;
    const files=workbenchFiles(records,references);
    if(files.every(f=>own(programs,f))&&body.snapshot.fingerprints.lab===await workbenchDigest(records,files,programs)){
      return changed?version:0;
    }
  }
  return null;
}
const codeRow=x=>x.group==='版本及内容'&&x.label==='模型程序';
const labRow=x=>x.group==='研究工作台'&&x.label==='已存参数、成果快照与程序摘要';
function supportedProgram(fp,next,session){
  return fp.model===model&&next.model===model&&fp.code===publishedCode&&next.code===currentCode&&
    session.book.items.every(x=>!own(x.settings,'projectRevisions'));
}
// 早期单方案包只兼容旧版没有的设置均未启用的情况。
function firstEdition(fp,next,s,failed){
  return !s.risks?.length&&!s.forecasts?.length&&!s.lab&&fp.model==='rolling-2026.12/1'&&
    fp.code==='65bfe8b1ad6b3417e11631687ff99c9425a1237868200a2e8fdcc9aceaacda42'&&next.model===model&&
    [publishedCode,'d275df1fb1a5dcec6cb91da9708442a143954b23e1f61cdab904cda6126a2b4d',currentCode].includes(next.code)&&
    s.book.items.every(({settings:o})=>!own(o,'loads')&&!own(o,'festival')&&!own(o,'projectRevisions')&&o.method!=='blend'&&o.national!=='blend')&&
    failed.length===2&&failed.every(x=>x.group==='版本及内容'&&['模型版本','模型程序'].includes(x.label));
}
// ef17fd9 与 d4e58795 之间，2026 年 11 月的度日数及均温有一次公开修订。
// 只在两个完整的源表摘要和当前表摘要全部匹配时，用副本还原当时的资料。
// 两次复算均要与包内核对值一致；保留差异和人工确认，不把旧表装入工作区。
const weatherPair={
  climate:['c9116fef677feb8bf5cff5e0b2b27b77f11bdef9925626d2eda7ae6c1ce98049','07cda7ca0a24fa6c0bead49ab6775503bb2293be89724d123edd16bb614c1bf9'],
  cities:['7321782c81f9200e4ee47d85ee3bdd572da72c53318aa0b684cc17099e6ac10b','3819dbf2c0af6c3a501ee984d230d69b7e93bc818031a22e68e2966fce720c21']
};
const metRow=x=>x.group==='归档内容'&&['气温','城市气温'].includes(x.label);
function priorWeather(source){
  // 分省表为制冷度日、采暖度日、均温，城市表为均温、制冷度日、采暖度日。
  const provinces={cn:[4.8,150.6,14],gx:[5.8,21.3,19.58],yn:[0,178.2,12.26],gz:[0,209.2,11.03]};
  const stations={'南宁':[19.58,5.8,21.3],'百色':[19.02,4,30],'昆明':[12.26,0,178.2],'贵阳':[11.03,0,209.2],'遵义':[11.83,0,185.1]};
  const climate=JSON.parse(JSON.stringify(source.climate)),cities=JSON.parse(JSON.stringify(source.cities));
  for(const r of climate.regions)if(own(provinces,r.id))r.dd[430]=provinces[r.id];
  for(const r of cities.regions)for(const v of r.sites)if(own(stations,v.name))v.dd[214]=stations[v.name];
  return {...source,climate,cities};
}
async function replayWeather(body,env,session,snapshot){
  const before=body.snapshot.fingerprints.inputs,after=snapshot.fingerprints.inputs;
  if(!Object.entries(weatherPair).every(([k,[a,b]])=>before[k]===a&&after[k]===b))return false;
  const source=priorWeather(env.source);
  for(const k of Object.keys(weatherPair))if(await digest(source[k])!==before[k])return false;
  const replay=await compute(session,{...env,source});
  // 只允许气象版本变化，所有实际电量、分省预测、结果表及其他摘要须保持可比。
  const diff=compare({session,snapshot:replay.snapshot},session,snapshot).failed;
  return diff.length===2&&diff.every(metRow)&&compare(body,session,replay.snapshot).failed.every(x=>
    codeRow(x)||labRow(x)||(x.group==='版本及内容'&&x.label==='模型版本'));
}
async function migrationPlan(body,session,env,snapshot,failed){
  if(!failed.length||canonical(body.session)!==canonical(session))return null;
  const fp=body.snapshot.fingerprints,next=snapshot.fingerprints;
  const met=failed.filter(metRow),other=failed.filter(x=>!metRow(x));
  const earlier=firstEdition(fp,next,session,other);
  let labVersion=0;
  if(!earlier){
    const programChanged=other.some(codeRow),labChanged=other.some(labRow);
    if(!other.every(x=>codeRow(x)||labRow(x)))return null;
    if(programChanged){
      if(!supportedProgram(fp,next,session))return null;
    }else{
      if(fp.model!==model||next.model!==model||fp.code!==next.code)return null;
      // 仅允许已发布版本，或当前模型与原目录组合的单一界面差异。
      if(fp.code!==publishedCode&&(!labChanged||met.length||![currentCode,projectCode].includes(fp.code)))return null;
    }
    labVersion=await workbenchOrigin(body,env.manifest,labChanged,next.code);
    if(labVersion===null)return null;
  }
  // 对照真实字段，避免把多出的摘要或重名的显示标签当成已获准的差异。
  const expected={...next,model:fp.model,code:fp.code};
  if(labVersion)expected.lab=fp.lab;
  if(met.length)expected.inputs={...next.inputs,climate:fp.inputs.climate,cities:fp.inputs.cities};
  if(canonical(fp)!==canonical(expected))return null;
  if(met.length&&(met.length!==2||!await replayWeather(body,env,session,snapshot)))return null;
  return {labVersion,weatherUpgrade:!!met.length};
}
// 公开月表从空表首次增加全国实绩时，旧包里的 latest 需保留此前已生效的研究假设。
// 只识别已验收的整批台账。分别按旧台账和锁定后的当前台账复算，不修改原文件。
const novemberLedger='8b4f35c333f7934bd8546df5e81aba59b681296f986845098be50640550e4bbf';
async function verify(body,env,session=body.session){
  const saved=body.session,prior=body.snapshot.fingerprints.publicRows;
  if(env.publicRows.length&&['base','latest'].includes(saved.edition)&&!saved.local.length&&
     prior===await digest([])&&await digest(env.publicRows.map(r=>r.fields))===novemberLedger){
    const pinned={...saved,edition:saved.edition==='base'?'base':I.preNovember};
    if(canonical(session)===canonical(saved)||canonical(session)===canonical(pinned)){
      const oldEnv={...env,publicRows:[]};
      const priorReports={},pinnedReports={};
      const before=await compute(saved,oldEnv,priorReports);
      const original=await verifyVersion(body,oldEnv,saved,before);
      if(original.ok||original.migration){
        const after=await compute(pinned,env,pinnedReports);
        // 两种逐时导出表都在第二行写入资料版本。逐字核对整份表，仅表头的版本值可以不同。
        const headerOnly=key=>{
          if(!priorReports[key]||!pinnedReports[key])return false;
          const lines=priorReports[key].split('\n');
          lines[1]=lines[1].replace('"资料版本","latest"','"资料版本","'+pinned.edition+'"');
          return lines.join('\n')===pinnedReports[key];
        };
        const changes=compare({session:saved,snapshot:before.snapshot},pinned,after.snapshot).failed;
        if(changes.every(x=>(x.group==='版本及内容'&&x.label==='公开补录')||
                           (x.group==='研究信息'&&x.label==='资料版本')||
                           (x.group==='保供稳健性'&&x.label==='稳健性及分省核对表'&&headerOnly('robustReport'))||
                           (x.group==='分省补强'&&x.label==='分省逐时归因与配置比较'&&headerOnly('repairReport')))){
          return {...original,...compare(body,pinned,after.snapshot),local:after.local,
                  ledgerPin:pinned.edition,migration:true};
        }
      }
    }
  }
  return verifyVersion(body,env,session,await compute(session,env));
}
async function verifyVersion(body,env,session,{snapshot,local}){
  const result=compare(body,session,snapshot);
  const fp=body.snapshot.fingerprints;
  const plan=await migrationPlan(body,session,env,snapshot,result.failed);
  // 只接受已复验的旧打包版和当前版组合。资料、其他程序或任一结果改变时仍须重核。
  // 分别核对原始、仅带校准、仅带送受电、两者兼有的版本。前一项是本次程序摘要。
  const peaks=[
    ['72ca4f41440f572a5558a4ff4dff599aa3aafdaf84215c7bfbcf90af02a4665b',
     '11fa5bdd060e6e91f43bebe1653275fe8a233d2a2d46bcece6dbda5782ee4007',
     'f73afb0151f42d595600457ec9efab82222a6b5c8f83ba7f08f2f6e5d298fadd',
     'ebab9c1c06131ccc7e6acb8f8cd0d1078afb35c134c687ec4f47a7245a78e9ce'],
    ['24b42df91e049c0793d58936595231e95125ac2e5a44439993e73173b28a2d2f',
     'f172e20f37a554bebbbd6b78dd00fc5060823e479bf2c1e9f866e949cb599b87',
     '9bee3e4e9bfb18720f7832cf4b013bb64803a3df74cc872c46482b0e16503755'],
    ['a5fe9b5f887fd87e40d81674b67039830992146b94ed1ce277626122d8e32dc7',
     'f64833ad0aedb117316e8da802f90fc79a037d8ff5991b7bf3d02f453142dc39'],
    ['4e6e1a7a6fc8d4402c002deee1f087e16628877b985fc2959f0433e25e29921d',
     '32beea8cb5374384f38590c63d2bac808adaeea75bd73462076002da17f3e46f']
  ];
  const hasPlan=k=>body.session.risks?.some(x=>own(x.plan,k));
  const [currentPeak,...previousPeak]=peaks[(hasPlan('exchange')?2:0)+(hasPlan('calibration')?1:0)];
  const peakUpgrade=!!body.session.risks?.length&&!body.session.endurance&&!hasPlan('relief')&&
    fp.model===model&&previousPeak.includes(fp.riskData)&&snapshot.fingerprints.riskData===currentPeak&&
    result.failed.length===1&&result.failed[0].group==='迎峰风险'&&result.failed[0].label==='发电量、曲线与程序摘要';
  const labVersion=plan?.labVersion||0;
  return {...result,local,labVersion,labUpgrade:!!labVersion,weatherUpgrade:!!plan?.weatherUpgrade,
    migration:!!plan||peakUpgrade};
}
const csvText=x=>{
  const s=String(x??'');
  return typeof x==='string'&&/^\s*[=+\-@]/.test(s)?"'"+s:s;
};
function report(body,checkResult,mode,stale=false){
  const s=body.session;
  const rows=[['研究包核对报告',mode],['研究名称',s.study.name],['研究版本',s.study.version],
    ['研究目的',s.study.purpose],['调整说明',s.study.notes],['保存时间',body.created],['核对时间',checkResult.time||new Date().toISOString()],
    ['结论',checkResult.ok?'一致':'存在差异'],['差异项',checkResult.failed.length],['合计项',checkResult.rows.length],
    ['说明',stale?'核对后会话已更改，请重新核对。':'电量单位为亿千瓦时，负荷和余量单位为万千瓦。数值容差 0.000001。'],
    [],['分组','核对项','包内记录',mode==='当前会话核对'?'当前值':'复算值','后者减包内','结论']];
  if(checkResult.ledgerPin)rows.splice(-2,0,['资料版本','全国实绩已更新。恢复时锁定原资料版本 '+checkResult.ledgerPin+'，采用新实绩需另行切换资料版本。']);
  for(const q of [...checkResult.failed,...checkResult.rows.filter(q=>q.ok)])rows.push([q.group,q.label,q.a,q.b,q.diff,q.ok?'一致':'差异']);
  return R.encode(rows.map(row=>row.map(csvText)));
}
const api={save,read,verify,report,model,program,validateStudy,maxChars,limit,title,digest,format};
if(node)module.exports=api;
else root.LabStudyPackage=api;
})(globalThis);
