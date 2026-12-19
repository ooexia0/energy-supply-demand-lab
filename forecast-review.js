/* 同一研究方案的分月核对、历史检验和导出。期限按统计发布期计，1—2 月只检验合计。 */
(function(root){
'use strict';
const node=typeof module==='object'&&module.exports;
const R=node?require('./monthly-register'):root.MonthlyRegister;
const F=node?require('./rolling-forecast'):root.RollingForecast;
const A=node?require('./adaptive-forecast'):root.AdaptiveForecast;
const S=node?require('./research-scenarios'):root.ResearchScenarios;
const {year,pair,names}=R,{sum,rate}=F;
const name=id=>id==='sum'?'五省区合计':names[id];
const keys=['trendImpact','economic','structure','manual','weather','project','added'];
const contributions=['趋势增量','工业修正','结构修正','手动调幅','气温与日历','项目净修正','新增负荷'];
const regimes=[['常年',0,0],['偏热',15,0],['极端高温',45,0],['暖冬',0,-15],['寒潮',0,30]];
function losses(o,y){
  return [0,1].map(i=>o.lossYear===y&&o['loss'+i]!==''?o['loss'+i]:null);
}
function forMonth(annual,ym){
  if(annual==null)return null;
  const y=year(ym);
  return annual*new Date(Date.UTC(y,Number(ym.slice(5)),0)).getUTCDate()*86400000/(Date.UTC(y+1,0,1)-Date.UTC(y,0,1));
}
function drivers(fc,i){
  const v=fc.rows[i],manual=v.base*fc.extra/100;
  return [v.trendImpact??v.trend-v.base-manual,v.economic??0,v.structure??0,manual,v.weather,v.project,v.added];
}
function annual(p){
  const indices=p.rows.map((x,i)=>year(x.ym)>year(p.asOf)?i:-1).filter(i=>i>=0);
  const output=p.list.map(fc=>{
    const base=sum(indices,i=>fc.rows[i].base);
    // 各省单月与累计可能不一致，单列基数差，确保增量解释与年表相符。
    const columns=keys.map((k,j)=>sum(indices,i=>drivers(fc,i)[j]));
    return [fc.name,fc.current,base-fc.current,...columns,fc.future];
  });
  if(p.id==='sum')output.push([name('sum'),...output[0].slice(1).map((_,i)=>sum(output,row=>row[i+1]))]);
  return output;
}
function calendar(r,p,o={}){
  const y=year(p.asOf)+1;
  const shares=p.list.map(fc=>{
    const info=A.spring(r,fc.id,y);
    const q=fc.rows.find(x=>pair(x.ym));
    return {name:fc.name,info,volume:q.value-(o.includeProjects?q.full:0)-(q.revision||0)-q.added};
  });
  if(shares.some(x=>!x.info))return null;
  return {...shares[0].info,shares,share:Math.round(2*sum(shares,x=>x.info.share*x.volume)/sum(shares,x=>x.volume))/2};
}
function modelValue(q,k){
  return k==='base'?q.baseModel:k==='trend'?q.trendModel:q[k];
}
// 固定方法和当前版底表，只改变统计截止期，不对已归档的历史发布版本作假设。
function revision(r,p){
  const t=p.asOf,old=A.before(t),y=year(t);
  const prior=p.list.map(a=>{
    const earlier=A.estimate(r,a.id,old),latest=A.estimate(r,a.id,t);
    const h=earlier.rows,n=latest.rows;
    const value=q=>modelValue(q,a.method);
    const current=r.areas[a.id].map.get(t).ytd,prev=year(old)===y?r.areas[a.id].map.get(old).ytd:0;
    const total=(rows,yr)=>sum(rows.filter(q=>year(q.ym)===yr),value);
    const replacement=current-prev-value(h[0]);
    const comparable=year(old)===y;
    // 先更新基数，再替换趋势系数，最后更新气温与日历影响。所有月份按同一个顺序。
    function base(estimate,q){
      return q.carried?value(estimate.rows.find(v=>v.ym===q.prior)):F.volume(r.areas[a.id].map.get(q.prior));
    }
    function factor(estimate,q){
      return a.method==='blend'?q.growth:a.method==='normal'?estimate.input.standard:a.method==='trend'?estimate.input.raw:1;
    }
    let volume=0,trend=0,weather=0;
    if(comparable)for(const q of n.filter(x=>year(x.ym)===y+1)){
      const previous=h.find(v=>v.ym===q.ym),before=base(earlier,previous),after=base(latest,q);
      const delta=(after-before)*value(previous)/before;
      const movement=after*(factor(latest,q)-factor(earlier,previous));
      volume+=delta;trend+=movement;weather+=value(q)-value(previous)-delta-movement;
    }
    return [a.name,prev+total(h,y),replacement,total(n,y)-total(h.slice(1),y),current+total(n,y),
      comparable?total(h,y+1):null,total(n,y+1),...(comparable?[volume,trend,weather]:[null,null,null])];
  });
  if(p.id==='sum')prior.push([name('sum'),...prior[0].slice(1).map((v,i)=>v===null?null:sum(prior,a=>a[i+1]))]);
  return {old,rows:prior.map(row=>[...row,row[5]===null?null:row[6]-row[5]])};
}
function recheck(r,p,o){
  const {id,asOf:t}=p,method=p.list[0].method,y=year(t),extra=p.list[0].extra;
  const trace=A.trace(r,id,t),one=trace.filter(q=>q.lead===1&&!pair(q.ym));
  const loss=losses(o,y);
  const summary=[...p.list,...(id==='sum'?[p]:[])].map(fc=>{
    const sample=A.trace(r,fc.id,t).filter(q=>q.lead===1&&!pair(q.ym));
    return {id:fc.id,n:sample.length,old:A.score(sample,'normal'),mix:A.score(sample,'blend'),
      trend:A.score(sample,'trend')};
  });
  const stress=offset=>S.calculate(r,{...o,[id==='cn'?'cnShift':'shift']:Math.max(-10,Math.min(10,extra+offset))},id,t);
  const low=S.monthly(stress(-1),o),high=S.monthly(stress(1),o);
  const plainOptions={...o,shift:0,cnShift:0,summer:0,winter:0,includeProjects:false,loads:{}};
  delete plainOptions.projectRevisions;
  const plain=S.calculate(r,plainOptions,id,t);
  const months=S.monthly(p,o).map((x,i)=>{
    const j=p.rows.findIndex(q=>q.ym===x.period),lead=j+1;
    const band=A.interval(trace,method,lead,pair(x.period));
    const w=pair(x.period)?null:band.width,ref=plain.rows[j].value;
    const l=id==='sum'?forMonth(loss[year(x.ym)-y],x.ym):null;
    return {...x,low:low[i].value,high:high[i].value,loss:l,regional:l==null?null:l+x.value,
      ref:pair(x.period)?null:ref,lead,band,lower:w==null?null:Math.max(0,ref*(1-w)),upper:w==null?null:ref*(1+w)};
  });
  const leads=[1,3,6,9,12].map(step=>{
    const h=trace.filter(x=>x.lead===step&&!pair(x.ym));
    const band=A.interval(trace,method,step,false);
    return [step,h.length,...['trend','normal','blend'].map(k=>A.score(h,k).wape),band.checked,band.covered];
  });
  const points=p.list.map(a=>A.diagnostics(r,a.id,t));
  return {method,trace,one,summary,months,points,leads,calendar:calendar(r,p,o),revision:revision(r,p),drivers:annual(p),loss};
}
function parts(r,p){
  const groups=[];
  for(const fc of p.list){
    const g=r.source.sector.groups.find(x=>x.id===fc.id);
    if(!g)continue;
    const rows=A.estimate(r,fc.id,p.asOf).rows.map((v,i)=>{
      if(!v.values)return [F.label(v.ym),null,fc.rows[i].value,null,fc.rows[i].added,...g.names.map(()=>null)];
      const raw=sum(v.values),goal=fc.rows[i].value,net=fc.rows[i].added,values=v.values.map(n=>n*(goal-net)/raw);
      return [F.label(v.ym),raw,goal,sum(values)+net-goal,net,...values];
    });
    groups.push({name:fc.name,header:['统计期','分项外推合计','方案总量','校准后差额','单列新增负荷',...g.names],rows});
  }
  return groups;
}
function scenarios(r,p,o){
  return regimes.map(([label,summer,winter])=>{
    const fc=S.calculate(r,{...o,summer,winter},p.id,p.asOf);
    return [label,summer,winter,fc.current,fc.future,fc.future-p.future];
  });
}
function setLoad(o,id,y,key,value){
  if(!Object.hasOwn(names,id)||!Object.hasOwn(S.loadTypes,key))throw Error('请先选择全国或具体省区');
  const loads={...o.loads};
  const previous=loads[id]?.year===y?loads[id]:{ai:0,ev:0,elec:0,year:y};
  loads[id]={...previous,[key]:value};
  S.validate({...o,loads});
  if(!Object.keys(S.loadTypes).some(k=>loads[id][k]))delete loads[id];
  if(Object.keys(loads).length)o.loads=loads;else delete o.loads;
}
const leadHead=['提前统计期数','单月数','六期趋势（%）','原气温法（%）','滚动组合（%）','区间检验次数','覆盖次数'];
const headings=['年月','方案电量','低情景','高情景','未干预预测','经验下限','经验上限','样本数','线损估算','区域含线损'];
const revisionHead=['地区','上期预计当年','实绩替换','剩余月重估','本期预计当年','上期预计次年','本期预计次年','基数变化','趋势变化','气温日历变化','次年变化'];
const weatherHead=['气象假设','夏季制冷度日增量','冬季采暖度日增量','当年','次年','次年较当前方案'];
function exportCSV(r,p,o,title,edition){
  const y=year(p.asOf),d=recheck(r,p,o);
  const lines=[['研究方案',title,'资料版本',edition,'截至',p.asOf,'方法',S.methods[d.method],'单位','亿千瓦时'],
    ['1 月份额',o.festival?'分地区春节估算':'统一手动','手动占比（%）',o.janShare,'增速调整（百分点）',p.list[0].extra,'夏季制冷度日增量',o.summer,'冬季采暖度日增量',o.winter],
    ['广东计划',p.id==='cn'?'不适用':o.includeProjects?'已计入':'未计入','利用率（%）',o.util,'推迟月份',o.delay],
    ['低、高情景相对当前调幅减、加 1 个百分点，限于 ±10。经验区间按未干预方法的同一步长误差计算。1—2 月仅作分配估算。'],
    ['区域含线损仅在另填当年或次年线损时估算，按日数分摊。'],[],
    ['地区',...headings,'统计期','经验区间检验次数','经验区间覆盖次数','同期分配基数','趋势值','气温与日历','项目净修正','新增负荷']];
  for(const id of p.id==='sum'?[...R.provinces,'sum']:[p.id]){
    const a=id===p.id?d:recheck(r,S.calculate(r,o,id,p.asOf),o);
    for(const m of a.months)lines.push([name(id),m.ym,m.value,m.low,m.high,m.ref,m.lower,m.upper,m.band.n,m.loss,m.regional,
      F.label(m.period),m.band.checked,m.band.covered,m.base,m.trend,m.weather,m.project,m.added]);
  }
  lines.push([],['地区','1 月采用占比（%）'],...p.list.map(a=>[a.name,a.janShare]));
  lines.push([],['地区',y+' 年','基数差',...contributions,y+1+' 年'],...d.drivers,
    [],['年度','地区','用电量','增量','同比（%）','单列线损','含线损合计']);
  for(const a of [...p.list,...(p.id==='sum'?[p]:[])])for(const i of [0,1]){
    const v=i?a.future:a.current,b=i?a.current:a.prior,l=a.id==='sum'?d.loss[i]:null;
    lines.push([y+i,name(a.id),v,v-b,rate(v,b),l,l==null?null:l+v]);
  }
  lines.push([],['新增负荷地区','指定年份',...Object.values(S.loadTypes)]);
  for(const a of p.list)if(o.loads?.[a.id]){
    const z=o.loads[a.id];lines.push([a.name,z.year,z.ai,z.ev,z.elec]);
  }
  lines.push([],['上期模拟截止',d.revision.old,'本期模拟截止',p.asOf,'不含手动调幅、天气偏移和项目及新增负荷'],revisionHead,...d.revision.rows,
    [],weatherHead,...scenarios(r,p,o),[],['地区','当前权重对应月份','候选方法','权重（%）','共同样本数']);
  for(const a of d.points)for(const [k,v]of Object.entries(a.mix.values))lines.push([name(a.id),a.ym,A.labels[k],v*100,a.mix.n]);
  lines.push([],['地区','实际月份数','近 3 个月同比（%）','近 6 个月同比（%）','近 12 个月同比（%）']);
  for(const a of d.points)lines.push([name(a.id),a.windows.map(x=>x.count).join(' / '),...a.windows.map(x=>rate(x.now,x.last))]);
  lines.push([],['历史滚动检验',name(p.id),'1—2 月合并为一期，仅对其余单月统计误差'],leadHead,...d.leads,
    [],['地区','单月数','六期趋势（%）','原气温法（%）','滚动组合（%）','组合偏差率（%）'],
    ...d.summary.map(a=>[name(a.id),a.n,a.trend.wape,a.old.wape,a.mix.wape,a.mix.bias]));
  lines.push([],['同起点历史模拟','检验期','实绩','六期趋势','原气温法','滚动组合','组合减实绩']);
  for(const q of d.one)lines.push([q.origin,q.ym,q.actual,q.trend,q.normal,q.blend,q.blend-q.actual]);
  for(const g of parts(r,p))lines.push([],[g.name+' 分项核对'],g.header,...g.rows);
  return R.encode(lines.map(row=>row.map(v=>typeof v==='string'&&/^\s*[=+\-@]/.test(v)?"'"+v:v)));
}
function monthPlot(months,fmt){
  const w=984,h=251,x0=90,last=943,top=16,bottom=205;
  const volumes=months.flatMap(m=>[m.low,m.high,m.value]);
  const lo=Math.min(...volumes),hi=Math.max(...volumes),pad=Math.max(1,(hi-lo)*.14);
  const x=i=>x0+(last-x0)*i/(months.length-1);
  const y=v=>top+(hi+pad-v)/(hi-lo+pad*2)*(bottom-top);
  const line=k=>months.map((m,i)=>x(i)+','+y(m[k]));
  const area=line('high').concat(line('low').reverse()).join(' ');
  const grid=Array.from({length:5},(_,i)=>{
    const v=lo-pad+(hi-lo+pad*2)*i/4;
    return '<path d="M'+x0+' '+y(v)+'H'+last+'" stroke="#dae6e8"/><text x="79" y="'+(y(v)+5)+'" text-anchor="end">'+fmt(v,0)+'</text>';
  }).join('');
  const points=months.map((m,i)=>{
    const label=m.ym.slice(-2),estimated=pair(m.period);
    const tick=!i||label==='01'?m.ym.slice(2).replace('-','/'):(months.length<19||i%2===0||estimated?label:'');
    const title=m.ym+(estimated?' 分配估算':'')+'　方案 '+fmt(m.value)+'　低情景 '+fmt(m.low)+'　高情景 '+fmt(m.high);
    return '<g><title>'+title+'</title><circle cx="'+x(i)+'" cy="'+y(m.value)+'" r="4.3" fill="'+
      (estimated?'#fff':'#006961')+'" stroke="#006961" stroke-width="2.2"/><text x="'+x(i)+'" y="231" text-anchor="middle">'+tick+'</text>'+
      '<rect x="'+(x(i)-16)+'" y="10" width="32" height="215" fill="transparent"/></g>';
  }).join('');
  return '<figure class="rr-plot fr-months"><figcaption><span>━ 当前方案</span>　<i></i> 低至高情景　○ 春节分月估算</figcaption>'+
    '<div class="rr-scroll" tabindex="0"><svg viewBox="0 0 '+w+' '+h+'" role="img" aria-label="逐月方案电量与高低情景范围，单位为亿千瓦时，详细数值见下表" xmlns="http://www.w3.org/2000/svg">'+
    grid+'<polygon points="'+area+'" fill="#a6ded6" fill-opacity=".69"/>'+
    '<polyline points="'+line('value').join(' ')+'" fill="none" stroke="#006961" stroke-width="2.7" stroke-linejoin="round"/>'+points+
    '</svg></div><small>'+months[0].ym+' 至 '+months.at(-1).ym+'。阴影表示增速假设变化的影响。历史误差区间另见下表。</small></figure>';
}
function render(r,p,o,h){
  const {wrap,notice,table,fold,fmt,pct,controls,btn,num,link}=h;
  const d=recheck(r,p,o),{id,asOf:t}=p,y=year(t),agg=id==='sum',cn=id==='cn';
  const ntable=(headers,rows)=>table(headers,rows.map(row=>row.map(v=>typeof v==='string'?v:fmt(v))));
  const diff=v=>Number.isFinite(v)?(v>0?'+':'')+fmt(v):'—';
  const lead=d.summary.at(-1),gap=lead.old.wape-lead.mix.wape;
  const testRows=d.summary.map(a=>[name(a.id),a.n,pct(a.trend.wape),pct(a.old.wape),pct(a.mix.wape),diff(a.mix.wape-a.old.wape),pct(a.mix.bias)]);
  const details=table(['地区','单月数','六期趋势','原气温法','滚动组合','组合减原方法（百分点）','组合偏差率'],testRows)+
    notice('同一起报期，逐期向前预测一期。误差为绝对误差之和除以实绩之和，越小越好。偏差率为预测减实绩的合计占实绩的比例。'+
      '按当前资料版本回算，缺少历史发布版本，不能视作事前成绩。1—2 月合计另列。')+
    fold('提前 1 至 12 个统计期的回测',table(leadHead,d.leads.map(([i,n,a,b,c,h,z])=>[i,n,fmt(a),fmt(b),fmt(c),h,z]))+
      notice('按当前地区比较相同起报期和目标期。1—2 月合并为一个统计期，合计目标不计入单月误差。区间检验使用当前所选方法，在积累 10 个同期限误差后逐期验证。'))+
    fold('逐期核对预测与实绩',ntable(['起报期','检验期','实绩','六期趋势','原气温法','滚动组合','组合偏差'],d.trace.filter(x=>x.lead===1)
      .map(a=>[a.origin,F.label(a.ym),a.actual,a.trend,a.normal,a.blend,a.blend-a.actual])))+
    fold('各地组合权重与工业指标',table(['地区','目标月','权重样本','六期趋势','原气温法','多期趋势','工业指标','分项加总'],d.points.map(a=>[
      name(a.id),a.ym,a.mix.n,...['trend','normal','smooth','economy','sector'].map(k=>pct(a.mix.values[k]*100))]))+
      table(['地区','资料期','滞后指标','同比','单项修正（百分点）','训练期数'],d.points.flatMap(a=>a.eco?a.eco.effects.map(z=>[
        name(a.id),a.eco.ym,z.name,pct(z.value),diff(z.effect),z.n]):[[name(a.id),'—','可比资料不足','—','—','—']]))+
      notice('取最近至多 12 个可共同检验的单月，按单步误差加 1 个百分点后的倒数分配权重，保留四分之一等权。少于 6 期时等权。工业指标取最近一个已知可比单月，按历史关系估计，单项限于 ±3 个百分点，取均值后随预测期限递减。缺项不参与权重计算。高频经济指标缺少同口径历史样本，暂不进入组合。'));
  const trendRows=d.points.map(a=>{
    const [x,b,c]=a.windows.map(w=>rate(w.now,w.last)),v=x-b;
    const tag=Math.abs(v)<.5?'近期平稳':(x>b&&b>c?'持续加快':x<b&&b<c?'持续放缓':v>0?'近期回升':'近期回落');
    return [name(a.id),pct(x),pct(b),pct(c),diff(v),tag,a.windows.map(w=>w.count).join(' / ')];
  });
  const methods=wrap('模型检验与用电趋势',
    '<div class="fr-summary"><div><strong>'+name(id)+' · 历史单月滚动回测</strong><p>原气温法 '+pct(lead.old.wape)+'　滚动组合 '+pct(lead.mix.wape)+
    '　组合误差'+(Math.abs(gap)<.005?'与原方法接近':(gap>0?'降低 ':'增加 ')+fmt(Math.abs(gap))+' 个百分点')+'。</p><small>'+d.one[0].ym+' 至 '+d.one.at(-1).ym+'，共 '+lead.n+' 个可比单月。当前采用'+S.methods[d.method]+'。</small></div>'+
    btn('changeMethod',d.method==='blend'?'改用原气温法':'试用滚动组合','rr-main')+'</div>'+
    fold('比较方法、权重与逐期误差',details)+
    fold('近 3、6、12 个月增长变化',table(['地区','近 3 个月','近 6 个月','近 12 个月','近 3 个月减近 6 个月（百分点）','趋势提示','纳入月数'],trendRows)+
      notice('各窗口按同期电量合计计算同比。1—2 月只有两月完整落入时才纳入。近 3 个月与近 6 个月相差不足 0.5 个百分点时标为近期平稳。'))+
    fold('与上一统计期比较 · '+d.revision.old+' → '+t,ntable(revisionHead,d.revision.rows)+
      notice('按相同方法回算，剔除手动调幅、冷暖偏移、项目和额外负荷。实绩替换含累计口径差。次年依次替换同期基数、趋势系数、气温日历修正，三项相加为次年变化。上期未覆盖本轮次年时留空。')));
  const cal=d.calendar;
  const season=cal?notice(y+1+' 年春节为 '+cal.date+'。按 2015—2019 年的 1 月份额、天数和春节落点估算，1 月参考占比为 '+pct(cal.share)+'。'+
      (o.festival?'已按各地春节参考占比分别拆分。':'当前各地区统一采用 '+pct(o.janShare)+'。')+'全国、各省及迎峰页同步，合计不变。')+
    controls((o.festival?'':num('janShare','统一 1 月占比（%）',o.janShare,35,65,.5))+btn('spring',o.festival?'改用统一手动占比':'按各地春节参考占比分配'))+
    table(['阶段','日期范围','1 月天数','2 月天数','3 月天数'],['节前工业减产观察期','春节居民用电观察期','节后复工观察期'].map((label,i)=>[label,cal.dates[i],...cal.phase[i]]))+
    (agg?table(['地区','参考占比'],cal.shares.map(z=>[z.name,pct(z.info.share)])):'')+
    notice('日期按春节前 8 天至节后 12 天划分研究窗口，实际停复工日期和居民贡献需用行业日数据验证。项目按投产月计，额外净增量按天数计，其余按所选份额分配。'):
    controls(num('janShare','1 月占比（%）',o.janShare,35,65,.5))+notice('该年缺少春节日历，只按方案比例拆分。');
  const monthRows=d.months.map(m=>[m.ym+(pair(m.period)?' *':''),fmt(m.value),fmt(m.low),fmt(m.high),fmt(m.ref),fmt(m.lower),fmt(m.upper),m.band.n,
    ...(agg?[fmt(m.loss),fmt(m.regional)]:[])]);
  const band=d.months.find(q=>q.band.checked>0&&!pair(q.period));
  const monthly=wrap('逐月预测与误差区间 · 亿千瓦时',
    notice('低、高情景分别将方案增速下调、上调 1 个百分点，限于 ±10 个百分点。经验区间按未干预预测计算，不包含手动调整、项目或额外负荷。')+
    monthPlot(d.months,fmt)+fold('春节错期与分月假设',season)+
    table(agg?headings:headings.slice(0,-2),monthRows)+
    notice('* 1—2 月按合计拆分，不能单独检验。其他月份按同一步长、同一方法的历史相对误差估计 80% 参考区间，少于 10 个样本留空。'+
      (band?band.ym+' 对应步长的历史逐次检验共 '+band.band.checked+' 次，覆盖 '+band.band.covered+' 次。':'')+
      (agg?'区域含线损需先在年度对比中录入未计入分省电量的年线损，再按自然日数分配。':'') )+
    controls(btn('reviewCSV','导出分月预测与模型核对','rr-main')));
  const loads=o.loads?.[id],has=loads?.year===y+1;
  const detail=agg?notice('选择具体省区可填报三类新增负荷，合计自动汇总。')+
    table(['省区','指定年份',...Object.values(S.loadTypes)],p.list.map(a=>{
      const z=o.loads?.[a.id];return [a.name,z?.year||'—',...Object.keys(S.loadTypes).map(k=>fmt(z?.[k]??0))];
    })):notice('只填写尚未计入趋势、行业和项目的额外净电量，按指定年度的天数分配到各月。算力须扣除已计入的项目。全国与分省独立设置。')+
    (loads&&!has?notice('仍保留 '+loads.year+' 年记录，录入新年份将替换本地区旧设置。','attention'):'')+
    controls(Object.entries(S.loadTypes).map(([k,v])=>num('load_'+k,v+'（亿千瓦时）',has?loads[k]:0,0,10000,.01)).join('')+btn('clearLoads','清除此地区净增量'));
  const focus=r.source.sector.focus.filter(q=>q.ym<=t).at(-1);
  const groups=parts(r,p);
  const changes=wrap(y+1+' 年用电增量分析',
    ntable(['地区',y+' 年','基数差',...contributions,y+1+' 年'],d.drivers)+
    notice('从当年电量依次加上各列得到次年电量。基数差为分月基数合计与当年累计口径的差额。工业和结构修正只在组合中计入，各列为模型分解，不能直接认定为因果贡献。')+
    fold('算力、充换电和工业电气化净增量',detail+(cn&&focus?notice(focus.ym+' 全国充换电服务业用电 '+fmt(focus.values[2])+' 亿千瓦时，同比增长 '+pct(focus.rates[2])+
      '。互联网数据服务用电 '+fmt(focus.values[3])+' 亿千瓦时，同比增长 '+pct(focus.rates[3])+'。两项均已含在第三产业，互联网数据服务与全口径算力用电范围不同。'):'')+controls(link('sector','查看行业口径')+(!cn?link('projects','核对已纳入项目'):'')))+
    fold('不同气象假设下的年度电量',ntable(weatherHead,scenarios(r,p,o))+
      notice('假设 6—9 月每月制冷度日、12—2 月每月采暖度日在所选方法上增减表中数值，单位为 ℃·日。常年项表示不额外偏移。点击会同时调整全国和分省的当前研究方案。')+
      controls(regimes.map(([s],i)=>btn('weather'+i,s)).join('')+link('climate','自定义气温调整')))+
    fold('分行业预测与总量核对',notice('全国按三次产业及居民，广西按 11 个分项，海南按工业和工业以外用电拆分。分项按自身趋势外推。额外净增量单列，剩余电量按预测占比分配。缺同期或连续可比分项时留空。')+
      groups.map(g=>'<h4>'+g.name+'</h4>'+ntable(g.header,g.rows)).join('')+(groups.length?'':notice('当前地区缺少连续分项底表。'))));
  return methods+monthly+changes;
}
const api={render,regimes,losses,calendar,setLoad,recheck,parts,annual,exportCSV};
if(node)module.exports=api;else root.ForecastReview=api;
})(globalThis);
