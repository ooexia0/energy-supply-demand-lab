/* 第68—70轮。按任务定位有效成果，保留研究专报草稿，登记本地复核证据。 */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(root,require('./stage-governance.js'));
  else root.LabStageOutcomes=factory(root);
})(globalThis,function(root,standalone){
'use strict';
const toolsForReports=()=>standalone||root.LabStageGovernance;
const list=x=>Array.isArray(x)?x:[];
const text=x=>typeof x==='string'?x.trim():'';
const cut=(x,n)=>typeof x==='string'?x.slice(0,n):'';
const inline=x=>String(x??'').replace(/\s+/g,' ').trim();
const copy=v=>JSON.parse(JSON.stringify(v));
const esc=v=>String(v??'').replace(/[&<>"']/g,t=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[t]));
const num=x=>Number.isFinite(x)?(x&&Math.abs(x)<.001?String(+x.toPrecision(3)):x.toLocaleString('zh-CN',{maximumFractionDigits:4})):inline(x);
const stamp=d=>Number.isFinite(Date.parse(d))?new Date(Date.parse(d)+28800000).toISOString().slice(0,16).replace('T',' '):'—';
const today=()=>new Date(Date.now()+28800000).toISOString().slice(0,10);
const validDate=d=>/^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d&&d<=today();
const must=(ok,msg)=>{if(!ok)throw Error(msg)};
const box=(title,body)=>'<section class="lr-section"><h3>'+esc(title)+'</h3>'+body+'</section>';
const note=(msg,bad=false)=>'<p class="'+(bad?'lr-alert':'lr-note')+'">'+esc(msg)+'</p>';
const bar=content=>'<div class="lr-actions">'+content+'</div>';
const cards=items=>'<div class="lr-cards">'+items.map(([k,v,h])=>'<div><small>'+esc(k)+'</small><strong>'+esc(v)+'</strong><span>'+esc(h)+'</span></div>').join('')+'</div>';
const fold=(title,body,open=false)=>'<details'+(open?' open':'')+'><summary>'+esc(title)+'</summary>'+body+'</details>';
const table=(keys,rows,cell=esc)=>'<div class="lr-scroll" tabindex="0"><table><thead><tr>'+keys.map(k=>'<th scope="col">'+esc(k)+'</th>').join('')+'</tr></thead><tbody>'+
  rows.map(line=>'<tr>'+line.map((v,j)=>'<td>'+cell(v,j,line)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
const btn=(action,label,main=false,attrs='')=>'<button type="button" data-out-action="'+esc(action)+'"'+(main?' class="lr-primary"':'')+attrs+'>'+esc(label)+'</button>';
const saveLink='<a href="#load/scenarios">保存与核对研究包</a>';
const receipt='<p role="status" aria-live="polite" data-out-msg></p>';
function say(host,msg,bad=false){
  const el=host.querySelector('[data-out-msg]');
  if(el){el.textContent=msg;el.className=bad?'lr-alert':'lr-note'}
}
function onClick(host,fn){
  host.onclick=e=>{
    const b=e.target.closest?.('button[data-out-action]');
    if(!b||b.disabled||host.isConnected===false)return;
    try{return fn(b.dataset.outAction,b)}catch(error){say(host,error.message,true)}
  };
}
function download(name,data,type){
  const url=URL.createObjectURL(new Blob([data],{type:type+';charset=utf-8'})),a=document.createElement('a');
  a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),2500);
}
function csv(ctx,name,rows){
  ctx.csv(name+'.csv',rows.map(row=>row.map(v=>typeof v==='string'&&/^\s*[=+\-@]/.test(v)?"'"+v:v)));
}
function retain(ctx,id,data){
  ctx.editing?.(true);
  ctx.set(id,copy(data));
  ctx.editing?.(false);
}
const flows=[
  ['供需联合推演','分省需求、天气、来水、投产、互济和用电调节',[57,58,59,60,61,65,66,67]],
  ['用电预测','拆分首两月，比较模型及其适用范围',[34,35,36,37,54,55,56]],
  ['电力看经济','核对用电、经济增长和重点产业变化',[38,39,40,62,63,64]],
  ['保供复盘','核对资源条件、受限时段和事件实绩',[30,31,32,33]],
  ['能源与政策','比较能源量价、政策文件和分省数据',[41,42,43]],
  ['双碳与需求侧','核对排放划转、煤电替代和负荷回补',[44,45,46]],
  ['资料更新','核对月度台账、差异、逐期来源和修订',[47,51,52,53]]
];
const business=flows.flatMap(f=>f[2]);
const byNumber=(rows,n)=>rows.find(x=>x.round===n);
function records(ctx){
  const rows=toolsForReports().evidence(ctx.results(true),ctx.rounds);
  return business.map(n=>{
    const row=byNumber(rows,n);
    const label=byNumber(list(ctx.rounds),n)?.title||row?.label||'第 '+n+' 轮';
    if(!row)return {round:n,label,present:false,ready:false,problem:['尚无登记']};
    return {...row,label,...(n===62?{threshold:ctx.get?.(62)?.threshold}:{})};
  });
}
const current=row=>row.ready?'可用':row.stale?'待更新':row.present?'证据待补':'待生成';
function progress(rows,focus=0){
  const i=Number.isInteger(focus)&&flows[focus]?focus:0;
  const tasks=flows.map(([name,tip,ids])=>{
    const steps=ids.map(n=>byNumber(rows,n)).filter(Boolean);
    return {name,tip,steps,count:steps.filter(x=>x.ready).length,next:steps.find(x=>!x.ready)?.round||69};
  });
  return {tasks,active:tasks[i],focus:i,fresh:rows.filter(x=>x.ready),expired:rows.filter(x=>x.present&&!x.ready)};
}
function handoff(ctx,rows=records(ctx)){
  const mode=ctx.get(58)?.mode,period=ctx.get(57)?.demand?.period;
  const missing=[57,58].filter(n=>!byNumber(rows,n)?.ready);
  const method=mode==='heat'?'第 58 轮独立按温升试算。':mode==='base'?'第 58 轮不追加负荷变化。':'';
  if(missing.length)return {linked:false,label:'承接待核',reason:method+'第 '+missing.join('、')+' 轮结果缺失、过期或证据不足，请先核对。'};
  if(mode!=='demand')return {linked:false,label:'未承接',reason:(method||'第 58 轮未选用月度需求。')+'请将两组结果分开解读。联动时在第 58 轮选用第 57 轮电量变化后重算。'};
  const sample=byNumber(rows,58)?.x?.source?.match(/(\d{4}-\d{2})\s*·\s*样本/)?.[1];
  if(!/^\d{4}-(?:0[1-9]|1[0-2])$/.test(period)||sample&&period!==sample)
    return {linked:false,label:'月份待核',reason:'请核对第 57 轮用电月份和第 58 轮的样本窗口，统一后再重算。'};
  return {linked:true,label:'已承接',reason:'第 58 轮按第 57 轮 '+period+' 月度用电变化分时分配。月度电量变化率不能直接视作峰值变化率。'};
}
const notice=h=>note('第 58 轮与第 57 轮同月情景　'+h.label+'。'+h.reason,!h.linked);
function archiveState(){
  const rec=root.LabRoundRecords,ws=root.LabScenarioUI?.workspace;
  if(rec?.changed?.())return ['有改动未纳入','纳入后再下载研究包'];
  if(!rec?.has?.())return ['无工作台记录入包','专题计算后可纳入'];
  if(ws?.dirty?.())return ['研究包待保存','下载后选回文件核对'];
  return ['记录已纳入','本页不检查磁盘文件'];
}
function updated(row){return row.ready?row.x.summary:row.present?list(row.problem).join('、'):'尚未形成结果'}
function issueList(draft,rows){
  return Object.entries(draft?.sections||{}).filter(([id,s])=>{
    if(s?.selected!==true)return false;
    const row=byNumber(rows,+id);
    return !row?.ready||row.key!==s.key;
  }).map(([id])=>+id);
}

// 第85—87轮。每条判断仅引用同一专题的有效结果，按指标全名和原单位取数。
const kwh='亿千瓦时',pp='个百分点',carbon='万吨二氧化碳',abs=Math.abs;
const valueText=x=>x!==0&&abs(x)<1e-5?x.toExponential(2):x.toLocaleString('zh-CN',{maximumFractionDigits:6});
const direction=(x,unit)=>abs(x)<1e-10?'持平':(x>0?'增加':'减少')+' '+valueText(abs(x))+' '+unit;
const kinds={parts:'因素分解',info:'口径核对',watch:'建议复核',missing:'资料待补',invalid:'口径冲突'};
const attention=x=>['watch','missing','invalid'].includes(x.kind);
const modelNames=['上年同期','近六期趋势','趋势与基数修正','加冷暖度日','再加滞后工业指标','分步滚动组合'];
function drivers(effects,unit,tolerance){
  const lines=[];
  for(const sign of [1,-1]){
    const amount=Math.max(...effects.map(([,v])=>v*sign));
    if(amount<=tolerance)continue;
    const top=effects.filter(([,v])=>abs(v*sign-amount)<=tolerance).map(([name])=>name);
    lines.push(top.join('、')+(top.length>1?'各':'')+(sign>0?'推高':'压低')+' '+valueText(amount)+' '+unit);
  }
  return lines.length?'其中，'+lines.join('，')+'。':'各项影响在计算精度内均为零。';
}
function diagnose(row){
  if(!row?.ready||row.stale||row.x?.stale)return [];
  const n=row.round,metrics=list(row.x?.metrics),out=[];
  const match=(title,fields,rule,fn)=>{
    const used=[],missing=[],bad=[];
    for(const [name,unit] of fields){
      const hits=metrics.filter(m=>m?.name===name);
      if(!hits.length){missing.push(name);continue}
      if(hits.length!==1||hits[0].unit!==unit||!Number.isFinite(hits[0].value)){bad.push(name);continue}
      used.push(hits[0]);
    }
    const push=(kind,detail,next='',effects=[])=>out.push({round:n,title,kind,detail,next,rule,used,effects});
    if(bad.length)return push('invalid',bad.join('、')+'存在重名、非数值或单位不一致。','回原页检查原值和单位后重新计算。');
    if(missing.length)return push('missing','缺少'+missing.join('、')+'，暂不作本项判断。','请在原专题核对统计范围和数据版本。');
    const fail=detail=>push('invalid',detail,'保留原记录，核对分项与合计后重新计算。');
    return fn(used.map(m=>m.value),push,fail);
  };
  const fields=(names,unit=kwh)=>names.map(name=>[name,unit]);
  const exists=name=>metrics.some(m=>m.name===name);
  const validCount=x=>Number.isInteger(x)&&x>=0;
  if(n===61){
    match('保供措施前后的缺额变化',fields(['原窗口未满足电量','需求变化导致缺额增量','水情变化导致缺额增量','电源延期导致缺额增量',
      '另备电源减少缺额','新增互济减少缺额','措施前未满足电量','减少未满足电量','未满足电量','措施联动增益','逐步归因闭合差']),
      '原缺额加需求、水情和延期影响，减另备电源、互济减少的缺额，应等于最终缺额。按上述顺序逐项测算，允许差额为 0.0000001 亿千瓦时。措施联动增益只作对照。',
      ([start,d,w,p,b,i,before,reduced,end,extra,residual],push,fail)=>{
        const tol=1e-7,pre=start+d+w+p,final=pre-b-i;
        if(Math.min(start,before,end)<-tol||Math.max(abs(pre-before),abs(b+i-reduced),abs(final-end),abs(residual))>tol)
          return fail('逐步复算缺额为 '+valueText(final)+' 亿千瓦时，记录为 '+valueText(end)+' 亿千瓦时。措施前后或逐步合计未能核平。');
        const effects=[['需求变化',d],['来水变化',w],['电源延期',p],['另备电源',-b],['新增互济',-i]];
        push('parts','相对原窗口，情景下未满足电量'+direction(end-start,kwh)+'。'+drivers(effects,kwh,tol)+
          '两项措施并用相对于分别实施的联动增益为 '+valueText(extra)+' 亿千瓦时，未重复计入。','按同一样本窗口核对措施顺序及可用资源。',effects);
        if(end>tol)push('watch','措施实施后仍有 '+valueText(end)+' 亿千瓦时未满足电量。','按省区和小时核对剩余缺额，不将样本缺口外推全年。');
      });
  }
  if(n===56){
    match('气象与工业因素对用电的影响',fields(['气象单独影响','工业单独影响','交互项','净变化']),
      '净变化等于气象单独影响、工业单独影响和交互项之和，允许差额为 0.000001 亿千瓦时。',
      ([a,b,c,v],push,fail)=>{
        if(abs(a+b+c-v)>1e-6)return fail('气象、工业与交互项合计和用电净变化不一致。');
        const effects=[['气象因素',a],['工业因素',b],['交互项',c]];
        push('parts','按模型分解，情景用电量相对基准'+direction(v,kwh)+'。'+drivers(effects,kwh,1e-6),
          '核对气象与工业假设。交互项保留在总变化中。',effects);
      });
  }
  if(n===63){
    match('用电增速差的两项影响',fields(['用电增速差','经济增速影响','单位 GDP 用电影响'],pp),
      '两项影响的和应等于用电增速差，容许取整差额 0.000001 个百分点。分产业未分配差额另列。',
      ([delta,a,b],push,fail)=>{
        if(abs(delta-a-b)>1e-6)return fail('用电增速差与经济、单位 GDP 用电量两项影响之和不一致。');
        const effects=[['经济增速差',a],['单位 GDP 用电量变化',b]];
        push('parts','相对选定参照，用电增速差为 '+valueText(delta)+' 个百分点。'+drivers(effects,pp,1e-6),
          '两项分解用于解释差额构成，不能直接推断因果关系。',effects);
      });
    if(exists('分项未分配差额'))match('分产业未分配差额',[['分项未分配差额',pp]],
      '绝对值达到 0.01 个百分点提示核对。这是本页筛选值，不是数据错误判据。',([x],push)=>{
        if(abs(x)>=.01)push('watch','分产业分解仍有 '+valueText(x)+' 个百分点未分配。','核对分项及总量的可比口径，此项不得再加到两因素分解中。');
      });
  }
  if(n===62){
    if(exists('差值偏离'))match('本地用电与工业增速偏离',[['用电量同比（反算）','%'],['工业同比','%'],['差值偏离',pp]],
      '差值为用电同比减规上工业增加值同比，偏离为当期差值减历史中位数。采用原页筛选值。',
      ([a,b,d],push)=>{
        const limit=row.threshold;
        if(!Number.isFinite(limit)||limit<=0)return push('missing','缺少本次研究设定的筛选值，未判定本地是否异常。','回原专题核对历史窗口和筛选条件。');
        const hit=abs(d)>=limit;
        push(hit?'watch':'info','当期用电与工业增速相差 '+valueText(a-b)+' 个百分点，较历史中位数'+direction(d,pp)+'，'+(hit?'达到':'未达到')+'所设的 '+valueText(limit)+' 个百分点筛选值。','全社会用电与工业增加值覆盖范围不同，不据此判定工业能效。');
      });
    match('用电与工业增速差的地区异动',[['五省区可比地区','个'],['达到筛选值的省区','个']],
      '沿用原页筛选条件，以各地区用电与规上工业增速之差相对历史中位数的绝对偏离筛选。未形成可比序列的地区另列。',
      ([all,hits],push,fail)=>{
        if(![all,hits].every(validCount)||hits>all||all>5)return fail('达到筛选值的地区数量或可比地区数量超出范围。');
        if(!all)return push('missing','本期没有可比地区，无法判断异常。','请先核对同期工业与用电资料。');
        push(hits||all<5?'watch':'info','五省区中有 '+all+' 个地区可比，其中 '+hits+' 个达到本次筛选值。'+
          (all<5?'其余 '+(5-all)+' 个地区不作判断。':''),'请区分产业、气温和居民用电影响，不能直接认定工业能效变化。');
      });
  }
  if(n===64){
    const net=metrics.filter(m=>m.name.endsWith('情景用电净增量'));
    if(net.length===1)match('新增负荷的统计边界',[[net[0].name,kwh]],'仅列示选定地区净增量。全国历史增量与地区情景增量分开统计。',
      ([x],push)=>push('info',net[0].name+'为 '+valueText(x)+' 亿千瓦时。','核对利用率、存量迁移和与基准预测重复的部分。'));
  }
  if(n===37||n===54){
    const count=n===54?'当前可比样本':'共同检验样本';
    const models=modelNames.map(s=>s+' WAPE').filter(exists);
    match('同一回测窗口的模型误差',[[count,'期'],...fields(models,'%')],
      '对同一地区、同一提前期和同一窗口的加权绝对百分比误差（WAPE）排序。少于 6 期不优选，前两名差距不超过 0.1 个百分点时提示复核。',
      ([size,...rates],push,fail)=>{
        if(!validCount(size)||rates.some(v=>v<0))return fail('样本期数或绝对百分比误差超出有效范围。');
        if(size<6||rates.length<2)return push('missing','可比样本 '+size+' 期，有效模型 '+rates.length+' 个，暂不比较优劣。','扩大同口径样本后再比较。');
        const [a,b]=rates.map((v,i)=>[models[i].replace(/ WAPE$/,''),v]).sort((a,b)=>a[1]-b[1]);
        const difference=b[1]-a[1],close=difference<=.1+1e-10;
        push(close?'watch':'info',a[0]+'与'+b[0]+'在当前窗口的 WAPE 分别为 '+valueText(a[1])+'% 和 '+valueText(b[1])+'%，相差 '+valueText(difference)+' 个百分点。'+
          (close?'两者误差接近，不据此调整默认方法。':''),'0.1 个百分点仅作研究筛选。历史模拟受原始发布版本和样本期限制。');
      });
  }
  if(n===54){
    // 留出样本只在地域及提前期前缀完全相同时比较，不混用全样本 WAPE。
    const suffix='基准 WAPE';
    const scopes=[...new Set(metrics.filter(m=>m.name.endsWith(suffix)).map(m=>m.name.slice(0,-suffix.length)).filter(Boolean))];
    for(const prefix of scopes){
      const k=label=>prefix+label;
      match(inline(prefix)+' · 留出样本误差',[[k('留出样本'),'期'],[k('可校正样本'),'期'],[k(suffix),'%'],[k('偏差校正 WAPE'),'%'],[k('WAPE 改善'),pp]],
        '改善等于基准 WAPE 减校正 WAPE。负值表示同一组留出样本的误差上升。',
        ([total,used,a,b,v],push,fail)=>{
          if(!validCount(total)||!validCount(used)||used>total||Math.min(a,b)<0||abs(a-b-v)>1e-5)return fail('留出样本数或校正前后误差不一致。');
          if(total<6||used!==total)return push('missing',inline(prefix)+'留出 '+total+' 期，其中 '+used+' 期可校正。样本不足或覆盖不全，不判断校正效果。','至少需要 6 个全部可校正的同口径留出期。');
          push(v<-1e-8?'watch':'info',inline(prefix)+'的留出检验中，可校正 '+used+' 期，校正后误差'+direction(b-a,pp)+'。','按相同起报点检查偏差方向。缺逐期初值时，历史回放不能代表真实事前预测。');
        });
      if(exists(k('80%区间覆盖率')))match(inline(prefix)+' · 区间覆盖',[[k('80%区间覆盖率'),'%'],[k('区间外目标'),'期'],[k('可校正样本'),'期']],
        '对照名义 80% 区间与留出样本覆盖率。低于 80% 时提示复查，不能直接推断未来覆盖率。',
        ([coverage,miss,samples],push,fail)=>{
          if(coverage<0||coverage>100||!validCount(miss)||!validCount(samples)||!samples||miss>samples||abs(100*(1-miss/samples)-coverage)>1e-5)return fail('覆盖率与区间外目标数、可校正样本数不一致。');
          push(coverage<80?'watch':'info',inline(prefix)+'的 80% 区间在留出样本中覆盖 '+valueText(coverage)+'%，区间外目标 '+miss+' 期。','请核对目标期及用于构造区间的历史误差数量。');
        });
    }
  }
  if(n===51||n===52){
    const title=n===51?'达到 10 亿千瓦时':'缺项中仍需追溯首次日期';
    match(n===51?'月表大额差异':'资料可用日期',[[title,'条']],n===51?'单月列报与累计差分的绝对差额达到 10 亿千瓦时优先核对。':'资料可用日期缺失时，不能按统计期末替代。',
      ([count],push,fail)=>{
        if(!validCount(count))return fail('资料条数无效。');
        if(count)push('watch',n===51?'本版台账中有 '+count+' 条大额差异记录。':'原始记录中仍有 '+count+' 条需追溯首次发布日期。',n===51?'核对原表、修订版和已登记的差额结论，不能直接归为错数。':'核对原始发布日期和修订版本，保留未核实标识。');
        else push('info','本项筛查未发现符合条件的记录。');
      });
  }
  if(n===57)match('月度情景增量',fields(['基准电量','情景电量','情景增量']),'同月情景电量减基准电量，应等于情景增量。',
    ([a,b,d],push,fail)=>{
      if(a<=0||b<0||abs(b-a-d)>1e-6)return fail('基准值、情景值与增量未能核平。');
      push('info','所选月份试算电量较基准'+direction(d,kwh)+'。','月度电量变化率不能直接当作峰值变化率。');
    });
  if(n===65)match('省间送受电量平衡',fields(['互济送出','受端到达','线损']),'同一窗口内，送出电量应等于受端到达电量与线损之和。',
    ([a,b,c],push,fail)=>{
      if(Math.min(a,b,c)<-1e-7||abs(a-b-c)>1e-7)return fail('省间互济送出、到达及损耗不平衡。');
      push('info','同一笔互济电量送出 '+valueText(a)+' 亿千瓦时，受端到达 '+valueText(b)+' 亿千瓦时。','送端与受端电量不可加总。');
    });
  if(n===66)match('新增受入电量与净减排',[...fields(['新增到达','用于补缺','实际替代煤电']),['两端合计净减排',carbon]],'实际新增到达量应等于补缺量和替代量之和。两端合计净减排为负，表示总排放增加。',
    ([a,b,c,v],push,fail)=>{
      if(Math.min(a,b,c)<-1e-7||abs(a-b-c)>1e-7)return fail('受入电量与实际补缺、煤电替代合计未能核平。');
      push(v<0?'watch':'parts','新增到达电量中，'+valueText(b)+' 亿千瓦时用于补缺，'+valueText(c)+' 亿千瓦时实际替代煤电。计入送受两端后，排放'+direction(-v,carbon)+'。','检查送端增发与线损，避免将补缺电量计入替代量。');
    });
  if(n===67)match('移峰后的负荷与缺额',[['窗口最高负荷下降','万千瓦'],['缺口电量减少',kwh],['调节环节净减排',carbon]],'最高负荷下降、缺口电量减少或净减排为负时，检查负荷转移和回补时段。三者分开判断。',
    ([peak,gap,emission],push)=>push(Math.min(peak,gap,emission)<0?'watch':'info','调节后，窗口最高负荷'+direction(-peak,'万千瓦')+'，缺口电量'+direction(-gap,kwh)+'，调节环节排放'+direction(-emission,carbon)+'。','核对移峰回补、充放电量及储能期末电量。'));
  return out;
}

function draftText(row,items=diagnose(row)){
  const original=text(row.x?.summary);
  if(items.some(x=>x.kind==='invalid'))return original;
  const factors=items.find(x=>x.kind==='parts');
  const sentences=[original];
  if(factors&&row.round!==66)sentences.push(factors.detail);
  const compare=items.find(x=>x.title==='同一回测窗口的模型误差'&&x.kind!=='missing');
  if(compare)sentences.push(compare.detail);
  if(row.round===62&&items[0]?.kind!=='missing')sentences.push(items[0]?.detail);
  if(row.round===64&&items[0]?.kind==='info')sentences.push(items[0].detail);
  const further=items.find(x=>x.title.endsWith('留出样本误差')&&['info','watch'].includes(x.kind));
  if(further)sentences.push(further.detail);
  const follow=items.find(x=>x.kind==='watch'&&x.next);
  if(follow)sentences.push(follow.next);
  return [...new Set(sentences.filter(Boolean))].join('');
}
function findings(rows){
  return rows.flatMap(row=>diagnose(row).map(x=>({...x,row})));
}
function evidenceTable(rows){
  const header=['专题编号','页内地址','专题','结果性质','判定','核对事项','计算关系或筛选条件','指标','原始数值','单位','分析结论','复核建议','原结果摘要','来源','适用范围','生成时间（东八区）'];
  return [header,...findings(rows).flatMap(x=>(x.used.length?x.used:[{}]).map(m=>[
    x.round,'#load/lab/'+x.round,x.row.label,tag(x.row),kinds[x.kind],x.title,x.rule,m.name||'',m.value??'',m.unit||'',
    x.detail,x.next,x.row.x.summary,x.row.x.source,x.row.x.limits,stamp(x.row.x.savedAt)
  ]))];
}
function bars(effects,unit){
  if(!effects.length)return '';
  const max=Math.max(...effects.map(x=>abs(x[1])))||1;
  return effects.map(([title,v])=>{
    const width=Math.min(50,50*abs(v)/max),color=v<0?'#237e72':'#a96828';
    const style='left:'+(v<0?50-width:50)+'%;width:'+width+'%;background:'+color;
    return '<div style="display:grid;grid-template-columns:minmax(80px,1.1fr) 2fr minmax(95px,1.35fr);align-items:center;gap:8px;font-size:14px;padding:5px 0"><span>'+esc(title)+
      '</span><div aria-hidden="true" style="height:14px;background:#edf2f3;position:relative;border-radius:3px"><i style="position:absolute;left:50%;height:100%;border-left:1px solid #70868c"></i><i style="position:absolute;height:100%;'+style+'"></i></div>'+
      '<span style="text-align:right">'+(v>0?'+':'')+esc(valueText(v))+' '+esc(unit)+'</span></div>';
  }).join('');
}
function auditContents(rows,mode='all'){
  const rules=findings(rows),selected=rules.filter(x=>mode==='attention'?attention(x):mode==='parts'?x.kind==='parts':true)
    .sort((x,y)=>['invalid','watch','parts','missing','info'].indexOf(x.kind)-['invalid','watch','parts','missing','info'].indexOf(y.kind));
  if(!rules.length)return note('还没有可按规则核对的有效结果。可先生成预测回测、保供方案或经济归因材料。');
  if(!selected.length)return note('当前筛选范围没有匹配项。未形成结果的专题未纳入筛选。');
  return selected.map(x=>{
    const title='第 '+x.round+' 轮　'+kinds[x.kind]+' · '+x.title;
    const evidence=table(['参与核对的指标','原值','单位'],x.used.map(m=>[m.name,m.value,m.unit]));
    return fold(title,'<p><strong>'+esc(tag(x.row))+'</strong>　'+esc(x.row.x.summary)+'</p>'+
      note(x.detail,attention(x))+bars(x.effects,x.used[0]?.unit)+(x.next?'<p>'+esc(x.next)+'</p>':'')+
      '<p>核对口径　'+esc(x.rule)+'</p>'+ (x.used.length?evidence:'')+
      '<small>来源　'+esc(x.row.x.source)+'<br>适用范围　'+esc(x.row.x.limits)+'<br>生成时间　'+esc(stamp(x.row.x.savedAt))+'（东八区）</small>'+
      bar('<a href="#load/lab/'+x.round+'">查看分析与原始参数 →</a>'),x.kind==='invalid'||x.kind==='parts'&&x.effects.length>0);
  }).join('');
}
function reviewPanel(rows,mode){
  const data=findings(rows),counts=filter=>data.filter(filter).length;
  return box('因素分解与异常核对',cards([
    ['已取数专题',new Set(data.map(x=>x.round)).size+' 项','按有效记录逐项复算'],
    ['可分解',counts(x=>x.kind==='parts')+' 项','影响量只在同一结果内比较'],
    ['建议复核',counts(x=>x.kind==='watch')+' 项','含误差接近、供需缺额等提示'],
    ['缺项或冲突',counts(x=>x.kind==='missing'||x.kind==='invalid')+' 项','不推算缺失值']
  ])+note('分析范围为当前工作台中具有对应核对规则的有效结果。点击各项查看原数、算法和出处。筛选条件只供研究复核，不据此确定数据有误或认定实际缺电。')+
    bar([['all','全部'],['parts','仅看分解'],['attention','待核事项']].map(([k,label])=>btn('filter',label,false,' data-mode="'+k+'" aria-pressed="'+(mode===k)+'"')).join('')+
      btn('audit','导出全部分析依据',false,data.length?'':' disabled'))+
    '<div data-out-findings>'+auditContents(rows,mode)+'</div>');
}

// 第97轮。只读核对，不把中间试算写入研究记录。
const areaNames={gd:'广东',gx:'广西',yn:'云南',gz:'贵州',hn:'海南'};
const five=Object.keys(areaNames),areas={cn:'全国',...areaNames};
const present=Number.isFinite,periodOk=v=>typeof v==='string'&&/^\d{4}-(0[2-9]|1[0-2])$/.test(v);
const statuses={match:'相符',diff:'超差待核',absent:'资料不足',scope:'口径不同',separate:'不可加总'};
const crossNav={51:'月表差异',57:'分省需求',58:'负荷压力',59:'水情',60:'投产',61:'保供方案',65:'电碳划转',66:'煤电替代',67:'联合调节',
  monthly:'分省预测',national:'全国预测',scenarios:'情景参数',updates:'资料版本'};
const routeOf=id=>typeof id==='number'?'#load/lab/'+id:'#load/'+id;
const sumBy=(xs,f)=>xs.reduce((s,x)=>s+f(x),0);
function crossLog(){
  const rows=[];
  const add=(group,name,scope,links,status,note,values={})=>rows.push({group,name,scope,links,status,note,...values});
  const compare=(group,name,scope,links,saved,replay,unit,note,limit=1e-7)=>{
    if(!present(saved)||!present(replay))return add(group,name,scope,links,'absent','对照量缺失、重复或单位不符。'+note);
    const d=saved-replay;
    const delta=abs(d)<1e-10?0:d;
    add(group,name,scope,links,abs(delta)>limit?'diff':'match',note,{saved,replay,unit,limit,delta});
  };
  return {rows,add,compare};
}
const group1='全国与五省区',group2='自然月与年度',group3='电量与负荷',group4='保供与电碳';
function checkMonthly(env,S,a=crossLog()){
  const r=env?.r,series=r?.areas,refs=[51,'monthly','national'];
  const ends=Object.keys(areas).map(id=>series?.[id]?.asOf);
  if(!ends.every(periodOk)){
    a.add(group1,'共同资料期','月表',refs,'absent','需全国和五省区各自最新的统计期。');
    a.add(group2,'年度预测','月表',refs,'absent','缺统一起报时点，暂不比较。');
    return a.rows;
  }
  const end=ends.slice().sort()[0],month=Number(end.slice(-2)),year=Number(end.slice(0,4));
  const read=(id,t)=>{const rows=list(series[id].data).filter(x=>x.ym===t);return rows.length===1?rows[0]:null};
  const main='共同截止 '+end;
  if(ends.some(t=>t!==end))a.add(group1,'各地最新资料期',main,refs,'scope',
    Object.keys(areas).map((id,i)=>areas[id]+' '+ends[i]).join('、')+'。只比较同一期。');
  const actual=Object.keys(areas).map(id=>read(id,end)?.ytd);
  if(actual.every(x=>present(x)&&x>0)){
    const total=actual[0],part=sumBy(actual.slice(1),x=>x);
    a.add(group1,'年内累计用电量',main,refs,'separate','五省区为全国的一部分。五省区合计 '+num(part)+' 亿千瓦时，全国 '+num(total)+' 亿千瓦时，同期比值 '+num(100*part/total)+'%。不另加跨区线损。');
    if(part>total)a.add(group1,'累计范围异常',main,refs,'diff','五省区合计超过全国累计，核对单位、地区和版本。');
  }else a.add(group1,'年内累计用电量',main,refs,'absent','共同期的累计值缺失、重复或无效。');
  // 1—2 月为一个统计期。历史只复核最近完整年和本年累计，避免把部分年度当作全年。
  for(const yr of [year-1,year])for(const [id,label] of Object.entries(areas)){
    const last=yr===year?month:12,dates=Array.from({length:last-1},(_,i)=>yr+'-'+String(i+2).padStart(2,'0'));
    const items=dates.map(t=>read(id,t)),vals=items.map((x,i)=>i?x?.actual:x?.ytd);
    const scope=yr+' 年'+(last===12?'全年':' 1—'+last+' 月累计'),name=label+'列报与累计';
    const links=[51,id==='cn'?'national':'monthly'];
    if(items[0]?.actual!=null||list(series[id].data).some(v=>v.ym===yr+'-01')){
      a.add(group2,name,scope,links,'scope','台账按 1—2 月合计取数，首两月又列单月时应先核对是否重复。');continue;
    }
    if(last<=2||!vals.every(v=>present(v)&&v>0)||!present(items.at(-1)?.ytd)||items.at(-1).ytd<=0){
      a.add(group2,name,scope,links,'absent','缺单月或累计、存在重复期，或只有首两月合计，不能独立核对。');continue;
    }
    const residual=items.filter(x=>x.residual).map(x=>x.ym);
    const computed=sumBy(vals,x=>x),delta=items.at(-1).ytd-computed;
    const method='期末累计减去首两月合计与后续各单月之和。差额达到 0.01 亿千瓦时需复核，原值保留。';
    const reason=residual.length?'其中 '+residual.join('、')+' 为累计差分，无法独立验证。':'';
    const status=abs(delta)>=.01-1e-9?'diff':residual.length?'absent':'match';
    a.add(group2,name,scope,links,status,method+reason,{saved:items.at(-1).ytd,replay:computed,delta:abs(delta)<1e-10?0:delta,unit:kwh,limit:.01});
  }
  for(const id of ['sum','cn']){
    const label=id==='sum'?'五省区合计':'全国',ids=id==='sum'?five:['cn'];
    const links=[id==='sum'?'monthly':'national','scenarios'];
    try{
      must(S?.calculate&&S?.monthly&&env.o,'缺少本次方案的分月计算条件。');
      const f=S.calculate(r,env.o,id,end),natural=S.monthly(f,env.o);
      const lookup=(xs,t)=>{const found=list(xs).filter(p=>p.ym===t);return found.length===1?found[0].value:null};
      const index=ids.map(key=>list(f.list).find(z=>z.id===key));
      must(f.asOf===end&&f.list.length===ids.length&&index.every(x=>x?.asOf===end),'分省或全国起报点不一致。');
      const days=Array.from({length:24-month},(_,i)=>year+Math.floor((month+i)/12)+'-'+String(1+(month+i)%12).padStart(2,'0'));
      const periods=days.filter(ym=>!ym.endsWith('-01'));
      must(natural.length===days.length&&f.rows.length===periods.length&&index.every(p=>p.rows?.length===periods.length)&&
        days.every(t=>lookup(natural,t)>0&&present(lookup(natural,t)))&&periods.every(t=>[f,...index].every(p=>lookup(p.rows,t)>0&&present(lookup(p.rows,t)))),
        '统计期或自然月缺项、重复，或存在无效电量。');
      const pair=(year+1)+'-02';
      a.compare(group2,label+'首两月拆分',main,links,lookup(f.rows,pair),lookup(natural,(year+1)+'-01')+lookup(natural,pair),kwh,'次年首两月统计值与自然月拆分合计。');
      if(id==='sum'){
        const largest=periods.map(t=>({t,roll:lookup(f.rows,t),parts:sumBy(index,p=>lookup(p.rows,t))})).sort((x,y)=>abs(y.roll-y.parts)-abs(x.roll-x.parts))[0];
        a.compare(group1,'五省区逐期合计',main,links,largest.roll,largest.parts,kwh,'共同起报后共 '+periods.length+' 个统计期，列示差额绝对值最大的一期 '+largest.t+'。不含另列的区域线损。');
      }
      const baseline=ids.map(key=>read(key,end)?.ytd);
      a.compare(group2,label+'当年预测',main,links,f.current,baseline.every(v=>present(v)&&v>0)?
        sumBy(baseline,x=>x)+sumBy(natural.filter(p=>+p.ym.slice(0,4)===year),p=>p.value):null,kwh,'共同截止累计加当年剩余月预测。');
      a.compare(group2,label+'次年预测',main,links,f.future,sumBy(natural.filter(p=>+p.ym.slice(0,4)===year+1),p=>p.value),kwh,'次年 12 个自然月只计一次。');
    }catch(error){a.add(group2,label+'年度预测',main,links,'absent','未完成核算。'+error.message)}
  }
  return a.rows;
}

const workIds=[57,58,59,60,61,65,66,67];
function workTag(ctx,rows=records(ctx)){
  const L=root.LabRolling,meta=L?.packageContext?.();
  return hash([meta?.edition,meta?.revision,meta?.pending,L?.book?.active,L?.book?.options,
    workIds.map(n=>[ctx.get(n),byNumber(rows,n)?.key,byNumber(rows,n)?.ready])]);
}
// 用保存的参数重算，核对逐时曲线与各页已保存指标，不把缺值和过期记录带入比较。
async function checkSample(ctx,rows,a,modules){
  let scope='当前窗口';
  const first=ctx.get(58),joined=first?.mode==='demand';
  const need=joined?[57,58,59,60,61]:[58,59,60,61];
  const absent=ids=>ids.filter(n=>!byNumber(rows,n)?.ready||!ctx.get(n));
  const skip=(group,name,ids,note)=>a.add(group,name,scope,ids,'absent',note);
  const missing=absent(need);
  if(missing.length){
    skip(group3,'逐时功率与电量',missing,'先按当前条件重算缺失、证据不足或过期的专题。');
    skip(group4,'跨页缺额与排放',[61,65,66,67],'供需窗口尚未核对，暂不合并电碳结果。');return;
  }
  const mode=joined?handoff(ctx,rows):null;
  if(joined&&!mode.linked){
    a.add(group3,'分省需求与分时负荷',scope,[57,58],'scope',mode.reason);
    skip(group4,'跨页缺额与排放',[61,65,66,67],'请先核对分省需求与负荷样本时段。');return;
  }
  const badUnit=Symbol('单位不同');
  const get=(n,key,unit=kwh)=>{
    const ms=list(byNumber(rows,n)?.metrics).filter(m=>m.name===key);
    if(ms.length===1&&ms[0].unit!==unit)return badUnit;
    const item=ms.length===1?ms[0]:null;
    return present(item?.value)?item.value:null;
  };
  const same=(group,name,ids,record,value,reason,unit=kwh)=>record===badUnit?
    a.add(group,name,scope,ids,'scope','原结果的单位与 '+unit+' 不一致，请回原页复核。'):
    a.compare(group,name,scope,ids,record,value,unit,reason);
  const joint=await modules.joint(ctx);
  const {key,chain,period,days,start}=joint;
  scope=(joint.teaching?'教学样本':'当前研究包')+' · '+period+' · 第 '+start+' 至 '+(start+days-1)+' 天';
  if(!key||[59,60,61].some(n=>ctx.get(n)?.frame!==key)||list(chain?.defaultsUsed).length||list(chain?.stale).length||
    (joined&&ctx.get(57)?.demand?.period!==period)){
    a.add(group3,'逐时窗口',scope,need,'scope','原参数与当前逐时窗口不同，不能按默认值核对。请从分省需求或负荷压力页逐项重算。');
    skip(group4,'跨页缺额与排放',[61,65,66,67],'请先统一参考窗口与上游参数。');return;
  }
  const byHour=new Map();
  const base={},monthly={};
  for(const k of five){base[k]=0;monthly[k]=0}
  for(const h of joint.rows){
    const time=(h.day-start)*24+h.hour;
    must(five.includes(h.id)&&Number.isInteger(h.hour)&&h.hour>=0&&h.hour<24&&Number.isInteger(h.day)&&time>=0&&time<days*24&&
      present(h.load)&&h.load>=0&&present(h.baseLoad)&&h.baseLoad>=0,'逐时负荷或统计时点不完整。');
    const values=byHour.get(time)||new Map();
    must(!values.has(h.id),'逐时负荷存在重复省区小时。');
    values.set(h.id,h.load);byHour.set(time,values);
    base[h.id]+=h.baseLoad;monthly[h.id]+=h.load;
  }
  const hours=[...byHour.values()];
  must(Number.isInteger(days)&&days>0&&days<=31&&hours.length===24*days&&hours.every(x=>x.size===5),'需五省区同时段的完整逐时记录。');
  const load=hours.map(slot=>sumBy(five,id=>slot.get(id)));
  same(group3,'逐时积分与窗口用电量',[58,61],get(58,'窗口用电量'),sumBy(load,x=>x)/10000,'五省区按小时合计功率（万千瓦），累加 '+hours.length+' 小时再除以 10,000。');
  same(group3,'区域同时最高负荷',[58,61],get(58,'区域同时最高负荷','万千瓦'),Math.max(...load),'先同一时刻相加再取最大值，分省峰值不可直接相加。','万千瓦');
  if(joined){
    const d=ctx.get(57).demand;
    for(const [id,title] of Object.entries(areaNames)){
      const u=d?.base?.[id],v=d?.adjusted?.[id];
      same(group3,title+'同月增幅与窗口增幅',[57,58],present(u)&&u>0&&present(v)?100*(v/u-1):null,
        base[id]>0?100*(monthly[id]/base[id]-1):null,'比较月电量和窗口电量相对各自基准的变化率，不能套用于最高负荷。','%');
    }
  }else a.add(group3,'月度用电情景与负荷样本',scope,[57,58],'scope',first.mode==='heat'?'本次独立按温升试算，未采用分省月度情景增幅。':'本次按基准负荷试算，未采用分省月度情景增幅。');
  const omission=absent([65,66,67]);
  const attr=joint.attribution?.total;
  for(const [n,key,fields] of [[58,'需求变化后',['base','demand']],[59,'水情变化后',['base','demand','water']],[60,'电源延期后',['base','demand','water','delay']],[61,'追加措施后',['end']]]){
    same(group4,key+'未满足电量',n===61?[61]:[n,61],get(n,'未满足电量'),fields.every(k=>present(attr?.[k]))?sumBy(fields,k=>attr[k]):null,'用保供方案逐时分解结果还原各环节缺额。');
  }
  if(omission.length){skip(group4,'电碳与调节',omission,'缺少有效结果或完整原参数，请依次重算。');return}
  if([65,66,67].some(n=>ctx.get(n)?.frame!==key)){
    a.add(group4,'电碳与调节',scope,[61,65,66,67],'scope','保供与电碳参数不属于同一方案或同一时段。');return;
  }
  const T=await modules.transition();
  for(const n of [65,66,67]){
    if(Object.keys(T.defaults(n)).some(k=>!Object.hasOwn(ctx.get(n),k))){
      skip(group4,'电碳与调节',[n],'该页已保存的参数不完整，未按初值补算。');return;
    }
  }
  const trade=T.exchange(joint,ctx.get(65)),swap=T.replaceCoal(trade,ctx.get(66)),flex=T.coordinate(swap,ctx.get(67));
  const audit=T.bridge(joint,trade,swap,flex);
  for(const [metric,partner,field] of [['增量送出','互济送出','sent'],['增量受入','受端到达','received'],['新增网损','线损','loss']]){
    const raw=trade.totals[field]/10000;
    same(group4,'保供方案 · '+metric,[61,65],get(61,metric),raw,'从逐时互济记录按方向汇总，线损不另增受入。');
    same(group4,'排放归属 · '+partner,[61,65],get(65,partner),raw,'按同一笔互济电量复算，两端不重复统计。');
  }
  same(group4,'原互济排放划转',[61,65],get(65,'省间划转排放',carbon),trade.totals.transfer,'按送端因子与线损归属计算。区域内部转出转入相抵，不计为减排。',carbon);
  same(group4,'新增到达量',[65,66],get(66,'新增到达'),swap.totals.received/10000,'原互济占用通道后，只核对额外到达量。');
  same(group4,'补缺电量',[61,66],get(66,'用于补缺'),(audit.gaps.base-audit.gaps.after)/10000,'增送前后区域未满足电量之差。');
  same(group4,'实际煤电替代',[65,66],get(66,'实际替代煤电'),swap.totals.swap/10000,'扣除补缺，备用预留不计为实际送电。');
  same(group4,'调节减少缺口',[66,67],get(67,'缺口电量减少'),(audit.gaps.after-audit.gaps.final)/10000,'联合调节前后区域缺口之差，保留负值。');
  const x=get(66,'两端合计净减排',carbon),y=get(67,'调节环节净减排',carbon);
  same(group4,'增送净减排',[65,66],x,swap.totals.localAvoided-swap.totals.sourceAdded,'受端替代煤电减排扣除送端新增排放。',carbon);
  same(group4,'调节净减排',[66,67],y,flex.totals.sideNet,'按充放电、响应回补后的本省指标核对。',carbon);
  same(group4,'两环节净减排',[65,66,67],present(x)&&present(y)?x+y:null,audit.net,'只计增送与联合调节。负值表示排放增加。',carbon);
}
const replayModules={
  async joint(ctx){
    if(!root.LabStageAdequacy)await root.LabEnsureScripts(['stage-adequacy.js']);
    return root.LabStageAdequacy.joint(ctx);
  },
  async transition(){
    if(!root.LabStageTransition)await root.LabEnsureScripts(['stage-transition.js']);
    return root.LabStageTransition;
  }
};
async function crossCheck(ctx,modules=replayModules){
  const a=crossLog(),rows=records(ctx),tag=workTag(ctx,rows);
  let edition='资料期未确认';
  try{
    const env=await ctx.research();
    edition=({latest:'最新资料',base:'归档资料'})[env.edition]||env.edition||'当前资料';
    checkMonthly(env,modules.scenario||root.ResearchScenarios,a);
  }catch(e){
    a.add(group1,'共同资料期',edition,['updates',51],'absent',e.message);
    a.add(group2,'年度预测',edition,['updates','scenarios'],'absent','请先核对月度资料。');
  }
  try{await checkSample(ctx,rows,a,modules)}
  catch(e){
    if(!a.rows.some(x=>x.group===group3))a.add(group3,'逐时供需','未完成',[58,61],'absent',e.message);
    a.add(group4,'保供和排放核对','未完成',[58,61,65,66,67],'absent',e.message);
  }
  must(workTag(ctx)===tag,'核对期间条件或结果已变化，请重新核对。');
  return {rows:a.rows,tag,edition,time:stamp(new Date().toISOString())};
}

function crossTable(result){
  const {rows,edition,time}=result;
  return [['核对时间（北京时间）','资料版本','核对范围','项目','资料期或样本','状态','原值','复算值','原值减复算值','单位','筛查值或容差','方法与原因','对应页面'],
    ...rows.map(x=>[time,edition,x.group,x.name,x.scope,statuses[x.status],x.saved??'',x.replay??'',x.delta??'',x.unit||'',x.limit??'',x.note,x.links.map(routeOf).join('、')])];
}
function crossView(result){
  const {rows,edition,time}=result;
  const counts=Object.keys(statuses).map(k=>[k,rows.filter(x=>x.status===k).length]).filter(([,n])=>n);
  const value=v=>present(v)?(v!==0&&abs(v)<.001?v.toExponential(3):v.toLocaleString('zh-CN',{maximumFractionDigits:7})):'—';
  const top=counts.map(([k,n])=>statuses[k]+' '+n+' 项').join('　');
  return note(edition+' · '+time+'（北京时间）　'+top,rows.some(x=>x.status==='diff'))+
    note('差额为原值减复算值。不同统计范围、有重叠的时段不能直接相加。原表筛查值为 0.01 亿千瓦时，模型算术容差为相应单位的 0.0000001，导出保留未取整的数值。')+
    [group1,group2,group3,group4].map(name=>{
      const items=rows.filter(x=>x.group===name);
      if(!items.length)return '';
      const warn=items.filter(x=>x.status==='diff'||x.status==='absent');
      return fold(name+'　'+items.length+' 项'+(warn.length?' · 需复核 '+warn.length+' 项':''),
        table(['项目与口径','状态','原值','复算值','差额','方法与入口'],items.map(x=>[x.name+' · '+x.scope+(x.unit?'（'+x.unit+'）':''),statuses[x.status],value(x.saved),value(x.replay),value(x.delta),x]),
          (v,i)=>i!==5?esc(v):esc(v.note)+' '+v.links.map(id=>'<a href="'+routeOf(id)+'">'+crossNav[id]+'</a>').join(' · ')),items.some(x=>x.status==='diff'));
    }).join('');
}
const crossPanel=()=>box('跨模型一致性核对',
  note('先核对全国与南方五省区的统计期和年度电量，再按已保存的逐时参数复算负荷、缺额和排放。缺资料时保留待办，不补零或改写结果。')+
  bar(btn('cross','核对当前方案',true)+btn('cross-csv','导出核对明细',false,' disabled'))+
  '<div data-out-cross role="status" aria-live="polite"></div>');

let lastFlow=0;
function renderPlan(host,ctx){
  let filter='all',checked=null;
  const draw=()=>{
    const rows=records(ctx),{tasks,active,focus,fresh,expired}=progress(rows,lastFlow);
    const [state,hint]=archiveState(),brief=ctx.get(69),reject=issueList(brief,rows),next=active.next;
    const action=next===69?'整理研究专报':('继续 · '+byNumber(rows,next).label);
    const steps=active.steps.map((r,i)=>'<div style="border-top:1px solid var(--lr-line);padding:10px 0">'+
      '<div class="lr-heading">'+ctx.link(r.round,(i+1)+'　'+r.label)+'<span style="color:'+(r.ready?'#00675e':r.present?'#985115':'#49636e')+'">'+
      current(r)+(r.present?'　'+stamp(r.x.savedAt):'')+'</span></div>'+
      (r.present?'<p>'+esc(updated(r))+'</p>':'<small>'+esc(byNumber(ctx.rounds,r.round)?.description)+'</small>')+'</div>').join('');
    const chosen=Object.values(brief?.sections||{}).filter(s=>s?.selected===true).length;
    host.innerHTML=cards([['可用专题',fresh.length+' / '+business.length,'含资料核查、历史回测及试算'],['需复核',expired.length+' 项','已过期或证据待补'],['专报草稿',brief?'已选 '+chosen+' 项':'未保留',reject.length?'其中 '+reject.length+' 项需重新取数':'可从有效结果起草'],['工作台记录',state,hint]])+
      notice(handoff(ctx,rows))+box('选择本次研究任务',bar(tasks.map((t,i)=>btn('flow',t.name+'　'+t.count+'/'+t.steps.length,false,' aria-pressed="'+(i===focus)+'" data-flow="'+i+'"')).join(''))+
        '<div class="lr-heading"><h4>'+esc(active.tip)+'</h4>'+ctx.link(next,action+' →')+'</div>'+
        '<p>各项可单独打开。按顺序调整上游假设后，请重新核对下游结果。时间均为北京时间。</p>'+steps)+
      crossPanel()+reviewPanel(rows,filter)+box('汇总与留存',bar(ctx.link(69,'编辑研究专报')+ctx.link(49,'整理研究简报')+saveLink+ctx.link(70,'登记复核结果')+ctx.link(48,'全部功能')+btn('export','导出研究进度'))+
        note('刷新前请先纳入工作台改动，保存研究包，并选回文件核对。单独导出的表格或报告不能恢复研究参数。')+receipt)+
      (expired.length?box('跨专题待办',expired.map(r=>'<p>'+ctx.link(r.round,r.label)+'　'+esc(updated(r))+'</p>').join('')):'');
  };
  draw();
  onClick(host,(action,b)=>{
    if(action==='cross'){
      const here=host.querySelector('[data-out-cross]'),download=host.querySelector('[data-out-action="cross-csv"]');
      const live=()=>host.isConnected!==false&&here.isConnected!==false&&host.querySelector('[data-out-cross]')===here;
      b.disabled=download.disabled=true;checked=null;here.innerHTML=note('正在核对当前资料版本和原参数…');
      return crossCheck(ctx).then(data=>{
        if(live()){here.innerHTML=crossView(data);checked=data;download.disabled=false}
      }).catch(err=>{if(live())here.innerHTML=note('本次未完成。'+err.message,true)}).finally(()=>{if(live())b.disabled=false});
    }
    if(action==='cross-csv'){
      const el=host.querySelector('[data-out-cross]');
      if(!checked||checked.tag!==workTag(ctx)){
        checked=null;b.disabled=true;el.innerHTML=note('当前资料或输入条件已变化，请重新核对。',true);return;
      }
      csv(ctx,'跨模型核对明细_'+today(),crossTable(checked));say(host,'已生成跨模型核对明细，请核对下载文件。');return;
    }
    if(action==='flow'){lastFlow=+b.dataset.flow;checked=null;draw();return}
    if(action==='filter'){
      filter=b.dataset.mode;
      host.querySelector('[data-out-findings]').innerHTML=auditContents(records(ctx),filter);
      for(const el of host.querySelectorAll?.('[data-out-action="filter"]')||[])el.setAttribute('aria-pressed',String(el.dataset.mode===filter));
      return;
    }
    if(action==='audit'){
      const body=evidenceTable(records(ctx));
      must(body.length>1,'暂无有效的分析结果。');csv(ctx,'研究分析核对底稿',body);say(host,'已生成核对底稿，含当前全部有效规则记录。');return;
    }
    if(action==='export'){
      const rows=records(ctx);
      csv(ctx,'研究任务进度',[
        ['任务','专题','页内地址','记录状态','结果时间（东八区）','结果或待办','来源','适用范围'],
        ...progress(rows).tasks.flatMap(t=>t.steps.map(r=>[t.name,r.label,'#load/lab/'+r.round,current(r),stamp(r.x?.savedAt),updated(r),r.x?.source||'',r.x?.limits||'']))]);
      say(host,'已生成研究进度表。请核对下载文件。');
    }
  });
}

// 专报中分别列示资料、回测和试算。标题、判断和补充说明允许改写，数值与口径只从当前结果取。
const parts=[
  ['需求变化与经济因素',[57,55,56,34,35,36,62,63,64,38,39,40]],
  ['供电条件与保供措施',[58,59,60,61,30,31,32,33]],
  ['电碳转移与负荷调节',[65,66,67,44,45,46]],
  ['能源市场与政策',[41,42,43]],
  ['回测与资料核对',[54,37,47,51,52,53]]
];
const heading=n=>parts.find(x=>x[1].includes(n))?.[0]||'专题分析';
function tag(row){
  const x=row.x||{},n=row.round;
  if(/教学|演示|合成算例|模拟样例/.test([x.title,x.summary,x.source,x.limits].join(' ')))return '教学试算';
  if([37,54].includes(n))return '历史回测';
  if(n===64)return '历史资料与情景试算';
  if([33,47,51,52,53].includes(n))return '资料核对';
  if([38,39,40,41,42,43,62,63].includes(n))return '资料分析';
  return '情景试算';
}
const limits={title:120,period:100,intro:1600,closure:1600,body:2400,note:650};
function sectionOf(row){
  return {selected:true,key:row.key,title:cut(row.x.title,limits.title),body:cut(draftText(row),limits.body),note:''};
}
function draftFor(saved,rows){
  const d={version:1,highlights:saved?.highlights!==false,title:cut(saved?.title??'电力供需形势与调节措施研究专报',limits.title),period:cut(saved?.period,limits.period),
    intro:cut(saved?.intro,limits.intro),closure:cut(saved?.closure,limits.closure),sections:{}};
  for(const row of rows){
    const old=saved?.sections?.[row.round];
    if(old&&typeof old==='object')d.sections[row.round]={selected:old.selected===true,key:cut(old.key,120),title:cut(old.title,limits.title),body:cut(old.body,limits.body),note:cut(old.note,limits.note)};
    else if(row.ready)d.sections[row.round]={...sectionOf(row),selected:!saved};
  }
  return d;
}
function report(draft,rows,bridge){
  const live=parts.flatMap(x=>x[1]).map(n=>byNumber(rows,n)).filter(Boolean);
  const expired=issueList(draft,live);
  must(!expired.length,'第 '+expired.join('、')+' 轮已变更或过期。请重新取数或取消选用，复核前言和结尾后再导出。');
  const summary=toolsForReports().reportData(draft,live);
  const labels=new Set(),highlights=[];
  for(const section of summary.sections){
    const row=byNumber(live,section.round),scope=tag(row),group=heading(section.round);
    labels.add(scope);
    section.title=group+' · '+section.title;
    const review=diagnose(row),conflict=review.find(x=>x.kind==='invalid');
    must(!conflict,'第 '+section.round+' 轮'+(conflict?.title||'')+'存在口径冲突，请回原页核对，或取消选用。');
    const rules=review.filter(x=>x.kind==='parts'||x.kind==='watch').map(x=>x.rule);
    const short=review.some(x=>x.kind==='missing')?'部分指标不足，缺项不参与自动判断。':'';
    section.limits='【'+scope+'】'+section.limits+[...new Set([short,...rules].filter(Boolean))].map(s=>' '+s).join('');
    section.source=row.label+'　'+section.source;
  }
  // 提要只摘录原结果的完整句子，避免把不同地区和口径的数值直接相加。
  const selected=new Set(summary.sections.map(x=>x.round));
  if(draft.highlights!==false){
    const categories=new Set();
    for(const n of new Set([57,61,66,67,63,54,...business])){
      const category=n===67?'日内调节':heading(n);
      if(!selected.has(n)||categories.has(category)||highlights.length>=4)continue;
      const row=byNumber(live,n),original=inline(row.x.summary);
      const first=original.length<=115?original:original.match(/^[^。！？]*[。！？]/)?.[0]||original;
      if(first.length>200)continue;
      categories.add(category);
      highlights.push('【'+tag(row)+'】'+first.replace(/。$/,'')+'（第 '+n+' 轮）。');
    }
  }
  const scope=labels.has('教学试算')?'含教学假设，样本日不代表实际发生日期。':'';
  const joint=selected.has(57)&&[58,59,60,61,65,66,67].some(n=>selected.has(n));
  const boundary=joint?(bridge?.linked?bridge.reason:'月度需求与逐时推演未确认采用同一负荷情景，分别列示。'):'';
  summary.intro=[summary.intro,...highlights,'资料口径　'+scope+boundary+'各项按所列地区、统计期和情景分别解读。不同方案的缺口、替代电量和排放变化不直接相加。'].filter(Boolean).join('\n');
  return summary;
}
function field(id,label,v,kind='text',name=id){
  const attrs=' data-out-field="'+esc(id)+'" maxlength="'+limits[name]+'"';
  return '<label style="display:grid;gap:5px;margin:9px 0">'+esc(label)+
    (kind==='area'?'<textarea rows="3"'+attrs+'>'+esc(v)+'</textarea>':'<input type="text"'+attrs+' value="'+esc(v)+'">')+'</label>';
}
const bodyHtml=s=>esc(s).replace(/\r?\n/g,'<br>');
function preview(report){
  return box(report.title,'<p>'+esc(report.period)+'</p>'+note('研究草稿 · 结果时间均为北京时间')+'<p>'+bodyHtml(report.intro)+'</p>'+
    report.sections.map((s,i)=>'<h4>'+(i+1)+'　'+esc(s.title)+'</h4><p>'+bodyHtml(s.body)+'</p>'+
      (s.note?'<p>'+bodyHtml(s.note)+'</p>':'')+(s.metrics.length?table(['指标','数值','单位'],s.metrics.map(m=>[m.name,num(m.value),m.unit])):'')+
      '<small>第 '+s.round+' 轮　'+esc(stamp(s.savedAt))+'<br>资料依据　'+bodyHtml(s.source)+'<br>适用范围　'+bodyHtml(s.limits)+'</small>').join('')+
    (report.closure?'<h4>后续核对事项</h4><p>'+bodyHtml(report.closure)+'</p>':''));
}
function renderReport(host,ctx){
  let rows=records(ctx);
  const draft=draftFor(ctx.get(69),rows),section=n=>draft.sections[n];
  function draw(){
    const ready=rows.filter(x=>x.ready).length;
    const chapters=parts.map(([name,ids])=>{
      const used=ids.filter(id=>section(id));
      if(!used.length)return '';
      return '<h4>'+name+'</h4>'+used.map(id=>{
        const row=byNumber(rows,id),s=section(id),obsolete=!row?.ready||row.key!==s.key;
        const analysis=obsolete?[]:diagnose(row);
        const suggested=analysis.length&&!analysis.some(x=>x.kind==='invalid')?draftText(row,analysis):'';
        const main=obsolete?note('旧稿的指标依据已经变化。'+(row?.ready?'重新取数将替换本节标题、正文和备注。':'请返回原专题重算并加入素材。'),true):
          note('【'+tag(row)+'】'+stamp(row.x.savedAt)+'　'+row.x.source+'　'+row.x.limits)+
          analysis.map(x=>note(kinds[x.kind]+'　'+x.detail+' '+x.rule,attention(x))).join('')+
          (suggested&&suggested!==text(row.x.summary)?fold('查看自动分析稿',bodyHtml(suggested)+bar(btn('adopt','用本段替换分项正文',false,' data-id="'+id+'"'))):'')+
          (row.metrics.length?table(['原始指标','数值','单位'],row.metrics.map(m=>[m.name,num(m.value),m.unit])):'');
        return '<div class="lr-heading" style="padding-top:5px"><label><input type="checkbox" data-out-field="selected-'+id+'"'+(s.selected?' checked':'')+'>第 '+id+' 轮　'+esc(row?.label)+
          (obsolete?' · 需复核':'')+'</label>'+ctx.link(id,'查看原专题')+'</div>'+
          fold('核对指标与编辑文字',main+(obsolete&&row?.ready?btn('refresh','按当前结果重新取数',false,' data-id="'+id+'"'):'')+
          field('title-'+id,'分项标题',s.title,'text','title')+field('body-'+id,'分析正文',s.body,'area','body')+field('note-'+id,'补充说明',s.note,'area','note'),obsolete);
      }).join('');
    }).join('');
    const missing=rows.filter(row=>!section(row.round));
    const joint=byNumber(rows,57)?.present&&byNumber(rows,58)?.present;
    host.innerHTML=(joint?notice(handoff(ctx,rows)):'')+box('起草供需研究专报',
      note('当前可用 '+ready+' 项成果。首次按有效结果选取素材。已留稿后，新成果需勾选。各项指标、依据和适用范围保留原值，定稿前请核对期别、地区和情景。')+
      (ready?'':bar(ctx.link(68,'选择研究任务')+ctx.link(57,'先试算分省用电')+ctx.link(61,'比较保供方案')))+
      field('title','报告标题',draft.title)+field('period','研究范围与统计期',draft.period)+field('intro','形势判断（选填）',draft.intro,'area')+
      '<label><input type="checkbox" data-out-field="highlights"'+(draft.highlights?' checked':'')+'>从原结果中摘录提要（优先选取供需、互济与调节结论，最多四项）</label>'+
      '<div class="lr-heading"><strong data-out-count></strong>'+bar(btn('all','选用全部有效项')+btn('none','取消选用'))+'</div>'+
      chapters+(missing.length?fold('待补素材与未生成专题（'+missing.length+'）',missing.map(r=>'<p>'+ctx.link(r.round,r.label)+'　'+esc(updated(r))+'</p>').join('')):'')+
      field('closure','建议措施与后续核对（选填）',draft.closure,'area')+
      bar(btn('preview','预览专报',true)+btn('trace','导出已选分析依据')+btn('keep','保留草稿')+btn('md','导出 Markdown')+btn('print','导出打印版 HTML')+btn('metrics','导出指标 CSV'))+
      note('编辑即时保留在当前标签页。刷新前请纳入研究包并下载文件。打印版请打开导出的 HTML，按 Ctrl+P 打印或另存为 PDF。')+
      bar(saveLink+ctx.link(68,'返回研究任务')+ctx.link(70,'登记复核结果'))+receipt)+'<div data-out-preview></div>';
    count();
  }
  function count(){
    const n=Object.values(draft.sections).filter(s=>s.selected).length,stale=issueList(draft,rows);
    host.querySelector('[data-out-count]').textContent='已选 '+n+' 项'+(stale.length?'　需复核 '+stale.length+' 项':'');
  }
  function keep(msg='编辑已暂存。请纳入研究包后保存完整文件。'){
    host.querySelector('[data-out-preview]').innerHTML='';count();
    retain(ctx,69,draft);say(host,msg);
  }
  draw();
  host.oninput=host.onchange=event=>{
    const el=event.target,id=el.dataset?.outField;
    if(!id||host.isConnected===false)return;
    if(id==='highlights')draft.highlights=el.checked===true;
    else if(['title','period','intro','closure'].includes(id))draft[id]=cut(el.value,limits[id]);
    else{
      const match=/^(selected|title|body|note)-(\d+)$/.exec(id);
      if(!match||!section(match[2]))return;
      const key=match[1];
      section(match[2])[key]=key==='selected'?el.checked===true:cut(el.value,limits[key]);
    }
    try{keep()}catch(error){say(host,error.message,true)}
  };
  onClick(host,(action,b)=>{
    rows=records(ctx);
    if(action==='keep'){keep('已在本页签保留草稿。请纳入研究包并保存文件。');return}
    if(action==='all'||action==='none'){
      for(const row of rows){
        const s=section(row.round);
        if(s)s.selected=action==='all'&&row.ready&&s.key===row.key;
      }
      draw();keep();return;
    }
    if(action==='adopt'){
      const n=+b.dataset.id,row=byNumber(rows,n);
      must(row?.ready&&row.key===section(n)?.key,'材料已变化，请重新取数。');
      must(!diagnose(row).some(x=>x.kind==='invalid'),'该项口径需先核对。');
      section(n).body=cut(draftText(row),limits.body);
      host.querySelector('[data-out-field="body-'+n+'"]').value=section(n).body;
      keep('已采用自动分析稿。请核实原始数据、假设和口径。');return;
    }
    if(action==='refresh'){
      const row=byNumber(rows,+b.dataset.id);
      must(row?.ready,'请先回原专题重算并保留结果。');
      draft.sections[row.round]=sectionOf(row);
      draw();keep('已按原结果更新本节。请复核形势判断和后续建议。');return;
    }
    const el=host.querySelector('[data-out-preview]');el.innerHTML='';
    if(action==='trace'){
      must(!issueList(draft,rows).length,'已选结果发生变化，请重新取数或取消选用。');
      const body=evidenceTable(rows.filter(r=>section(r.round)?.selected));
      must(body.length>1,'已选专题中还没有适用的核对规则。');csv(ctx,'专报已选分析依据',body);
      say(host,'已生成已选专题的分析底稿。发现口径冲突时，请在导出专报前处理。');return;
    }
    const data=report(draft,rows,handoff(ctx,rows)),g=toolsForReports(),file='供需研究专报_'+today();
    if(action==='preview'){el.innerHTML=preview(data);say(host,'已生成预览，请核对下方正文及依据。');return}
    if(action==='md')download(file+'.md',g.reportMD(data),'text/markdown');
    else if(action==='print')download(file+'.html',g.reportHTML(data),'text/html');
    else if(action==='metrics')csv(ctx,file+'_指标',g.briefTable(data));
    else return;
    say(host,'已生成导出文件。完整研究参数请另存研究包。');
  });
}

// 清单检查与人工复测分列，不将脚本的登记地址视作运行证据。
const stages=[
  [30,33,'supply'],[34,37,'forecast'],[38,40,'economy'],[41,43,'resources'],[44,46,'carbon'],[47,50,'governance'],
  [51,53,'quality'],[54,57,'outlook'],[58,61,'adequacy'],[62,64,'industry'],[65,67,'transition'],[68,70,'outcomes']
];
const shared=['app.js','dashboard.js','lab-records.js','lab-workbench.js','page-directory.js','scenario-workbench.js','study-package.js','study-package-ui.js'];
const scripts=[...stages.map(s=>'stage-'+s[2]+'.js'),...shared];
const checks=[
  ['build','整站构建与回归','记录受检版本、构建环境、检查结果和完整日志位置。'],
  ['routes','入口与导航','逐项打开 91 项功能，核实 8 个栏目的页面、内容、返回和失效入口。'],
  ['layout','桌面与窄屏','记录实际视口尺寸，检查表头、滚动、图表、键盘焦点和下载。'],
  ['archive','资料口径及来源','核实月表、逐期日期、政策原文及打包后的量价和地图资料。'],
  ['forecast','预测样本与回测','按提前期复查独立单月值、首两月合计与累计反推值，核对权重学习边界。'],
  ['energy','供需联合推演','相同窗口改变需求、来水、投产和互济条件，核对各省及区域缺口。'],
  ['power','电碳与资源调节','同一窗口核实转移排放、先补缺后替代、储能期末电量及负荷回补。'],
  ['restore','研究包兼容及恢复','核对旧包、新包和未纳入的草稿。在独立标签页恢复后比对参数、有效结果和过期提示。'],
  ['report','专报与导出','核对来源、零值和单位。修改上游验证过期拦截，复查下载的专报、指标表和打印效果。'],
  ['privacy','本地留存与交付范围','核实敏感数据仅在当前标签页处理，检查交付清单和未完成事项。']
];
const hash=o=>{
  const s=JSON.stringify(o,(_,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
  let t=2166136261;
  for(let i=0;i<s.length;i++)t=Math.imul(t^s.charCodeAt(i),16777619);
  return s.length+'-'+(t>>>0).toString(36);
};
function inspect(ctx,manifest={}){
  const g=toolsForReports(),pages=list(ctx.pages),rounds=list(ctx.rounds),catalog=g.catalog(pages,rounds);
  const seen=new Set(),invalid=[],missing=[];
  for(const x of catalog){
    const valid=/^#[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*$/.test(x.href)&&text(x.title)&&text(x.page)&&text(x.note)&&
      Number.isInteger(x.group)&&x.group>=1&&x.group<=8;
    if(!valid||seen.has(x.href))invalid.push(x.href||'缺地址');
    seen.add(x.href);
  }
  for(const [i,[lo,hi,id]] of stages.entries())for(let n=lo;n<=hi;n++){
    const match=rounds.filter(x=>x.round===n);
    if(match.length!==1||match[0].stage!==i+1||match[0].file!=='stage-'+id+'.js'||!text(match[0].title)||
       !catalog.some(x=>x.round===n&&x.href==='#load/lab/'+n&&x.title===match[0].title))missing.push(n);
  }
  const groups=g.groups.map((name,i)=>({name,count:catalog.filter(x=>x.group===i+1).length}));
  const files=scripts.map((filename,i)=>{
    const url=text(manifest?.[filename]),prefix='./'+filename.slice(0,-3)+'.';
    return {filename,url,kind:i<stages.length?'阶段':'共享',valid:url.startsWith(prefix)&&/^[a-f0-9]{12,64}\.js$/i.test(url.slice(prefix.length))};
  });
  const assets=kind=>files.filter(x=>x.kind===kind&&x.valid).length;
  const rows=records(ctx),joined=flows[0][2].filter(n=>byNumber(rows,n).ready);
  const chosen=ctx.get(69),expired=issueList(chosen,rows);
  const auto=[],check=(label,ok,explanation)=>auto.push([label,ok?'登记相符':'待复核',explanation]);
  check('功能地址',pages.length===50&&catalog.length===91&&seen.size===91&&!invalid.length,
    '共 '+catalog.length+' 项，唯一地址 '+seen.size+' 个，重复或缺项 '+invalid.length+' 个。');
  check('首页业务栏目',groups.length===8&&groups.every(x=>x.count>0)&&groups.reduce((n,g)=>n+g.count,0)===91,groups.map(x=>x.name+' '+x.count).join('　'));
  check('专题与模块',rounds.length===41&&!missing.length,'登记 '+rounds.length+' 项。'+(missing.length?'需复核第 '+missing.join('、')+' 轮。':'逐项核对第 30—70 轮对应的阶段、标题和页内地址。'));
  check('阶段脚本标识',assets('阶段')===stages.length,assets('阶段')+' / '+stages.length+' 项带版本号。');
  check('共享脚本标识',assets('共享')===shared.length,assets('共享')+' / '+shared.length+' 项带版本号。');
  const code=hash([files,catalog.map(x=>[x.href,x.group,x.title,x.page,x.note]),rounds.map(x=>[x.round,x.stage,x.file])]);
  const demand=handoff(ctx,rows);
  const version=hash([code,demand,rows.map(r=>[r.round,r.key||'',r.ready,r.x?.basis||'']),ctx.get(49)||null,chosen||null]);
  return {auto,groups,files,catalog,invalid,missing,code,version,joined,expired,demand};
}
const scope=(info,id)=>['build','routes','layout'].includes(id)?info.code:info.version;
const complete=x=>!!x&&['pass','issue'].includes(x.status)&&validDate(x.date)&&text(x.by)&&text(x.proof);
function manualRows(info,state){
  return checks.map(([id,label,hint])=>{
    const x=state?.log?.[id],pending=!!state?.work?.[id];
    const status=!complete(x)?'未登记':x.version!==scope(info,id)?'版本变化，需复核':x.status==='issue'?'登记有问题':'登记无异常，待核证据';
    return [label,status+(pending?' · 有草稿':''),text(x?.by),text(x?.date),text(x?.proof),text(x?.version),hint];
  });
}
const entry=(x={})=>({status:cut(x?.status,10),date:cut(x?.date,10),by:cut(x?.by,70),proof:cut(x?.proof,1200),version:cut(x?.version,60)});
function stateFor(saved){
  const state={log:{},work:{}};
  for(const [id] of checks)for(const group of ['log','work'])if(saved?.[group]?.[id])state[group][id]=entry(saved[group][id]);
  return state;
}
function register(info,state,id){
  must(checks.some(q=>q[0]===id),'请选择对应的核对事项。');
  const x=state.work[id];
  must(x&&x.version===scope(info,id),'请按当前版本填入复核依据。');
  must(complete(x),'请选取复核结果，填写复核人、有效日期和具体证据。日期不能晚于今天。');
  const next=stateFor(state);
  next.log[id]=entry(x);delete next.work[id];
  return next;
}
const logHead=['人工事项','登记状态','复核人','复核日期','证据或问题说明','复核标识','建议核对内容'];
const reviewHint='登记相符只说明目录或脚本清单符合预期。构建、实机页面、研究包和导出均需单独复测。人工记录须另行查证。';
function checklist(info,state){
  return [['本地整体验收核对记录',today(),info.code,info.version],['说明',reviewHint],['第 58 轮与第 57 轮同月情景',info.demand.label,info.demand.reason],[],
    ['检查对象','登记结果','核对范围'],...info.auto,[],logHead,...manualRows(info,state),[],
    ['类别','程序文件','清单地址','版本号格式'],...info.files.map(x=>[x.kind,x.filename,x.url,x.valid?'相符':'待复核']),[],
    ['栏目','功能名称','页内地址','用途','人工打开情况（另填）'],...info.catalog.map(x=>[info.groups[x.group-1]?.name||'',x.title,x.href,x.note,''])];
}
function renderChecks(host,ctx){
  let main=null;
  const getInfo=()=>inspect(ctx,root.LabScriptManifest);
  let info=getInfo(),state=stateFor(ctx.get(70)),id=checks.find(([k])=>state.work[k])?.[0]||'build';
  const options=(items,v)=>items.map(([k,t])=>'<option value="'+esc(k)+'"'+(k===v?' selected':'')+'>'+esc(t)+'</option>').join('');
  const form=()=>{
    const draft=state.work[id],x=draft||{date:today()};
    const warn=draft&&draft.version!==scope(info,id),prior=state.log[id];
    return '<label>核对事项　<select data-out-log="item">'+options(checks,id)+'</select></label>'+
      note(checks.find(q=>q[0]===id)[2])+
      (prior?note('上次登记　'+prior.date+'　'+prior.by+'　'+prior.proof):'')+
      (warn?note('这份未登记的草稿对应其他版本，请记录所需信息，再按本版重新填写。',true):'')+
      '<div class="lr-controls"><label>复核结论<select data-out-log="status">'+options([['','尚未复测'],['issue','发现问题'],['pass','本次未见异常']],x.status)+'</select></label>'+
      '<label>复核人<input data-out-log="by" maxlength="70" value="'+esc(x.by)+'"></label>'+
      '<label>复核日期<input type="date" data-out-log="date" max="'+today()+'" value="'+esc(x.date)+'"></label></div>'+
      '<label>证据位置、核对结果与待办<textarea maxlength="1200" data-out-log="proof">'+esc(x.proof)+'</textarea></label>'+
      bar(btn('register',prior?'按本次复核更新登记':'登记本项复核结果',true,warn?' disabled':'')+btn('discard','放弃本项未登记草稿',false,draft?'':' disabled'));
  };
  const draw=()=>{
    const manual=manualRows(info,state),total=info.auto.filter(x=>x[1]==='登记相符').length;
    const html=note('V1.0 公开试用版 · 仅限归档资料与教学算例。页面登记、资源核对及实机验收分别记录。')+
      cards([['地址清单',info.catalog.length+' / 91','未逐页检查'],['自动登记检查',total+' / '+info.auto.length,'限于可读取的字段'],
      ['本版人工记录',checks.filter(([k])=>complete(state.log[k])&&state.log[k].version===scope(info,k)).length+' / '+checks.length,'含已登记的问题'],['相关专题素材',info.joined.length+' / '+flows[0][2].length,'数量不代表情景已衔接']])+notice(info.demand)+
      box('目录与程序版本',note(reviewHint)+table(['检查对象','登记结果','核对范围'],info.auto,(x,i)=>i===2?'<div style="min-width:240px;max-width:630px;white-space:normal;text-align:left">'+esc(x)+'</div>':esc(x))+
        (info.invalid.length?note('需核对地址　'+info.invalid.join('、'),true):'')+
        fold('查看阶段及共享文件',table(['文件','清单地址','标识格式'],info.files.map(x=>[x.filename,x.url||'未登记',x.valid?'相符':'待复核'])))+
        '<p>目录与脚本标识　'+esc(info.code)+'　｜　研究记录标识　'+esc(info.version)+'</p>'+
        note('前 3 项人工检查按目录和程序版本区分。其余事项另核对当前专题结果及已保留的简报和专报。标识用于提示变动，未核验实际文件内容。')+
        (info.expired.length?note('专报引用的第 '+info.expired.join('、')+' 轮成果需更新。',true):'')+
        bar(ctx.link(50,'核对资料与历史口径')+ctx.link(68,'查看研究进度')+ctx.link(69,'核对专报')+saveLink))+
      box('人工复核登记',table(logHead.slice(0,4),manual.map(x=>x.slice(0,4)))+
        '<div data-out-form>'+form()+'</div>'+note('填写内容在本页签暂存，点击登记后才计入复核记录。更新登记会替换该项的上次结论。保留旧版时请先导出。')+
        bar(btn('checklist','导出核对清单 CSV')+btn('record','导出已登记记录 JSON'))+receipt);
    if(main&&main.isConnected!==false)main.innerHTML=html;
    else{
      host.innerHTML='<section data-site-check></section><div data-out-main>'+html+'</div>';
      main=host.querySelector('[data-out-main]');
    }
  };
  draw();
  host.oninput=host.onchange=event=>{
    const el=event.target,k=el.dataset?.outLog;
    if(!k||host.isConnected===false)return;
    if(k==='item'){
      if(!checks.some(x=>x[0]===el.value))return;
      id=el.value;host.querySelector('[data-out-form]').innerHTML=form();say(host,'已切换，其他事项的草稿保留在当前标签页。');return;
    }
    if(!['status','by','proof','date'].includes(k))return;
    const x=entry(state.work[id]||{date:today(),version:scope(info,id)});
    x[k]=el.value;state.work[id]=entry(x);
    const discard=host.querySelector('[data-out-action="discard"]');if(discard)discard.disabled=false;
    try{retain(ctx,70,state);say(host,'草稿已暂存。确认结论和证据后请登记本项。')}catch(err){say(host,err.message,true)}
  };
  onClick(host,action=>{
    info=getInfo();
    if(action==='register'||action==='discard'){
      const next=action==='register'?register(info,state,id):stateFor(state);
      delete next.work[id];retain(ctx,70,next);state=next;draw();
      say(host,action==='register'?'本项记录已登记。请纳入研究包、保存并核对文件。':'本项未登记的草稿已放弃。');return;
    }
    if(action==='checklist')csv(ctx,'整体验收核对清单_'+today(),checklist(info,state));
    else if(action==='record'){
      const obj={title:'本地整体验收核对记录',date:today(),boundary:reviewHint,code:info.code,version:info.version,demand:info.demand,auto:info.auto,
        files:info.files,manual:[logHead,...manualRows(info,{log:state.log})],unregistered:Object.keys(state.work)};
      download('整体验收记录_'+today()+'.json',JSON.stringify(obj,null,2),'application/json');
    }else return;
    say(host,'已生成核对文件。未登记的草稿内容不随复核结论导出。');
  });
}
// 保留独立容器，更新人工记录时不重置已经执行的附加核查。
async function attachSiteCheck(host,ctx){
  const area=host.querySelector('[data-site-check]');
  if(!area||host.isConnected===false||(!root.LabEnsureScripts&&!root.LabSiteCheck))return;
  const alive=()=>host.isConnected!==false&&area.isConnected!==false&&host.querySelector('[data-site-check]')===area;
  try{
    if(!root.LabSiteCheck?.mount)await root.LabEnsureScripts(['site-check.js']);
    if(!alive())return;
    must(root.LabSiteCheck?.mount,'附加核查组件尚未加载。');
    await root.LabSiteCheck.mount(area,ctx);
  }catch(error){
    if(alive())area.innerHTML=note('附加核查暂不可用。'+error.message+' 目录和人工核对仍可使用。',true);
  }
}
async function mount(host,ctx){
  host.oninput=host.onchange=host.onclick=null;
  try{
    if(!toolsForReports())await root.LabEnsureScripts(['stage-governance.js']);
    if(host.isConnected===false)return;
    must(toolsForReports()?.evidence,'资料与成果组件尚未就绪。');
    if(ctx.round===68)return renderPlan(host,ctx);
    if(ctx.round===69)return renderReport(host,ctx);
    if(ctx.round===70){
      renderChecks(host,ctx);
      await attachSiteCheck(host,ctx);
      return;
    }
    throw Error('请从研究任务、研究专报或整体验收进入。');
  }catch(err){
    if(host.isConnected===false)return;
    host.innerHTML=note('无法读取研究记录。'+err.message,true)+bar(ctx.link(48,'返回功能索引')+saveLink)+
      (ctx.round===70?'<section data-site-check></section>':'');
    if(ctx.round===70)await attachSiteCheck(host,ctx);
  }
}
return {mount,flows,parts,business,records,progress,handoff,crossCheck,checkMonthly,crossTable,crossView,draftFor,diagnose,findings,draftText,evidenceTable,report,tag,issueList,inspect,checks,scripts,manualRows,register,checklist};
});
