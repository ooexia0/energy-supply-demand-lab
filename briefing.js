/* One-page reading view. The current selection is the only input; no network or storage. */
(() => {
  'use strict';
  const esc = v => String(v ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const finite = Number.isFinite;
  const valid = ok => { if (!ok) throw new RangeError('Incomplete briefing evidence'); };
  const num = (v,d=2) => {valid(finite(v));return v.toLocaleString('zh-CN',{maximumFractionDigits:d});};
  const signed = (n,d=2) => (n>0?'+':n<0?'−':'')+num(Math.abs(n),d);
  function link({url,title}, label=title) {
    valid(label && /^(?:https?:\/\/[^\s/]+\/|#\w|\.\/(?:assets|data)\/)/i.test(url));
    return `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer" title="${esc(title)}">${esc(label)} ↗</a>`;
  }
  const stat = (label,value,note) => `<div class="bs-stat"><span>${esc(label)}</span><b>${esc(value)}</b><small>${esc(note)}</small></div>`;
  const grid = rows => `<div class="bs-grid">${rows.join('')}</div>`;
  function bars(title, rows, unit='', places=2) {
    valid(rows.length && rows.every(a=>finite(a[1])));
    const low=Math.min(0,...rows.map(a=>a[1])), high=Math.max(0,...rows.map(a=>a[1]));
    const scale=100/(high-low||1), zero=-low*scale;
    return `<figure class="bs-figure"><figcaption>${esc(title)}</figcaption>${rows.map(([name,v])=>
      `<div class="bs-bar" data-brief-bar><span>${esc(name)}</span><span class="bs-track" aria-hidden="true"><i class="${v<0?'bs-down':''}" style="left:${zero+Math.min(0,v)*scale}%;width:${Math.abs(v)*scale}%"></i><u style="left:${zero}%"></u></span><b>${(unit==='pp'||unit==='signed')?signed(v,places):num(v,places)+esc(unit)}</b></div>`).join('')}</figure>`;
  }
  const sectorNames=['第一产业','第二产业','第三产业','城乡居民'];
  function sectorChart(table,total,rate) {
    valid(total>0 && rate>-100);
    const totals=table.filter(r=>r.id==='total');
    valid(totals.length===1 && totals[0].status==='published' && totals[0].yiKWh===total && totals[0].yoyPct===rate);
    return ['primary','secondary','tertiary','residential'].map((id,i)=>{
      const rows=table.filter(r=>r.id===id);valid(rows.length===1);
      const {label,status,yiKWh,yoyPct,pullPp}=rows[0];
      valid(status==='published' && label.startsWith(sectorNames[i]) && finite(yiKWh) && yiKWh>=0 && yiKWh<=total &&
        finite(yoyPct) && yoyPct>-100 && finite(pullPp));
      // Previous-year weight × growth. Allow for the source's two-decimal rounding only.
      const expected=(yiKWh/(100+yoyPct))/(total/(100+rate))*yoyPct;
      valid(Math.abs(expected-pullPp)<=0.005000001);
      return [sectorNames[i],pullPp];
    });
  }
  function monthly(b) {
    const [year,mm]=b.targetMonth.split('-'), month=Number(mm), cum=year+'-01_'+mm;
    valid(b.briefId==='BRIEF-ECON-'+b.targetMonth && b.triggerStatus.dualSourceReady===true &&
      [b.triggerStatus.neaElectricityMonth,b.triggerStatus.nbsIndustrialMonth].every(x=>x===b.targetMonth));
    const c=b.numericAudit.checks;
    function value(i,sub=false) {
      const pos=`headlineMetrics[${i}].${sub?'sub':'value'}`;
      const matches=c.filter(x=>x.location===pos && x.periodId===(i?cum:b.targetMonth) && x.unit===(sub?'%':'亿千瓦时') && x.indicator===(sub?'全社会用电量同比':'全社会用电量'));
      const row=matches[0];valid(matches.length===1 && finite(row.sourceValue) && row.briefValue===row.sourceValue);
      const cell=b.headlineMetrics[i];
      valid(cell.unit==='亿千瓦时' && (sub ? /^同比 [+-]?\d+(\.\d+)?%$/.test(cell.sub) && Number(cell.sub.slice(3,-1))===row.sourceValue : Number(cell.value.replace(/,/g,''))===row.sourceValue));
      return row.sourceValue;
    }
    const m=value(0), y=value(1), mr=value(0,true), yr=value(1,true);
    const sec=b.sections.find(x=>x.sectionId==='SEC-2');
    const rows=sectorChart(sec.sectorPullTable,m,mr);
    sectorChart(sec.cumulativeSectorPullTable,y,yr);
    const nea=b.sources.find(x=>/^https:\/\/www\.nea\.gov\.cn\//.test(x.url) && x.publishDate===b.triggerStatus.neaPublishDate);
    const gap=mr-yr;
    return {kicker:`全国用电分析　/　${year}年${month}月`,title:`${month}月全国用电增速${gap===0?'与累计增速持平':(gap<0?'低于':'高于')+'累计增速'+num(Math.abs(gap))+'个百分点'}`,
      lead:`${month}月全社会用电量${num(m)}亿千瓦时，同比${signed(mr)}%；1—${month}月累计${num(y)}亿千瓦时，同比${signed(yr)}%。`,
      figure:bars(`${month}月各类用电对全社会用电增速的拉动（百分点）`,rows,'pp'),
      limit:`分项拉动按上年同期比重估算，取整后合计可能与总增速略有差异。全社会用电量与规上工业发电量统计范围不同，差额不能解释为供电缺口。`,
      sources:[link(nea,'国家能源局 · '+nea.publishDate),link({url:'./data/econ/power-economy-monitor.json',title:'分产业用电及拉动测算底表'})],status:'本地底表比对 · 全文待核'};
  }
  function south(b) {
    const r=b.region, y=b.national.cumulative, gap=r.yoy-y.yoy;
    valid(b.period==='2026-10' && r.periodId==='2026-01_10' && r.source==='csg' && r.scope==='南方电网经营区' && gap>0 && Math.abs(gap-b.gap)<1e-6 && r.sectors.length===4);
    const present=b.rows.filter(row=>row.monthly!=null);
    valid(b.rows.length===5 && new Set(b.rows.map(row=>row.province)).size===5 && b.coverage===present.length && b.coverage<5 &&
      present.every(({monthly:m})=>['direct','preliminary'].includes(m.kind) && m.periodId===b.period && finite(m.value)));
    valid(r.sectors.every((s,i)=>s.name===sectorNames[i] && finite(s.share) && finite(s.yoy) && s.yoy>-100 && finite(s.pull) &&
      Math.abs(s.share*(1+r.yoy/100)*s.yoy/(100+s.yoy)-s.pull)<=0.000050001 &&
      (i===1 || s.pull<r.sectors[1].pull) && (i===2 || s.yoy<r.sectors[2].yoy)));
    valid(Math.abs(r.yoy-r.sectors.reduce((sum,s)=>sum+s.pull,0)-b.residual)<1e-6 && Math.abs(b.residual)<0.15);
    return {kicker:'南方五省区用电与经济运行　/　2026年1—10月',title:`南方电网经营区用电增速高于全国${num(gap,1)}个百分点`,
      lead:`经营区全社会用电量同比增长${num(r.yoy)}%，全国增长${num(y.yoy)}%。第二产业对经营区用电增长的拉动最大，第三产业用电增速最快。`,
      figure:bars('经营区用电增速的分项拉动（估算，百分点）',r.sectors.map(s=>[s.name,s.pull]),'pp'),
      limit:`经营区累计增速由南方电网公布，分项测算与公布值相差${num(Math.abs(b.residual),4)}个百分点。10月仅${num(b.coverage)}个省区有单月用电直接记录，不计算五省区当月增速。`,
      sources:['csg','nea'].map(k=>link(b.sources[k],b.sources[k].title.split('｜')[0]+' · '+b.sources[k].date)).concat(link({url:'./data/econ/south-monthly-sources.json',title:'省区资料登记表'}))};
  }
  function short(b) {
    const a=b.keyMetrics,[x,y]=a;
    valid(b.headlineJudgment && b.boundary && b.correction.date && a.length===4);
    const sourceIds=new Set();
    for (const m of a) {
      valid(m.periodId && m.scope && m.unit && m.sourceIds.length && (m.kind==='missing'?m.amount===null:finite(m.amount)));
      m.sourceIds.forEach(id=>sourceIds.add(id));
    }
    const sources=[...sourceIds].map(id=>{
      const s=b.evidenceSources[id];
      return link(s,s.title.split('｜')[0]+' · '+s.date);
    });
    let figure;
    if (b.id==='ST-CSG-02') {
      valid(x.scope==='南方电网经营区' && y.scope==='全国' && x.sourceIds.includes('csg') && y.sourceIds.includes('nea') &&
        [x,y].every(m=>m.periodId==='2026-01_10' && m.unit==='%' && m.kind==='direct'));
      figure=bars('2026年1—10月全社会用电量同比增速',[[x.scope,x.amount],[y.scope,y.amount]],'%');
    } else if (b.id==='ST-GD-03') {
      valid([x,y].every(m=>m.periodId==='2026-10' && m.scope==='广东' && m.kind==='direct' && m.unit==='亿千瓦时') &&
        x.sourceIds.includes('gd') && y.sourceIds.includes('gen'));
      figure=bars('广东规上工业发电量（亿千瓦时）',[['2025年10月',y.priorAmount],['2026年10月',y.amount]])+
        `<p class="bs-note">广东10月全社会用电量${num(x.amount)}亿千瓦时，同比${signed(x.yoyPct)}%。</p>`;
    } else if (['ST-CN-01','ST-GX-04','ST-HN-07'].includes(b.id)) {
      const [area,kind,monSource,cumSource]=({
        'ST-CN-01':['全国','direct','nea','nea'], 'ST-GX-04':['广西','preliminary','gx','gx'], 'ST-HN-07':['海南','direct','hn','csg']
      })[b.id];
      valid([x,y].every(m=>m.scope===area && m.kind===kind) && x.sourceIds.includes(monSource) && y.sourceIds.includes(cumSource) &&
        x.periodId==='2026-10' && y.periodId==='2026-01_10' && x.unit==='亿千瓦时' && y.unit===(area==='海南'?'%':'亿千瓦时'));
      figure=bars('2026年全社会用电量同比增速'+(x.kind==='preliminary'?'（初步数据）':''),[['10月当月',x.yoyPct],['1—10月累计',y.unit==='%'?y.amount:y.yoyPct]],'%');
    } else {
      figure=grid(a.map(m=>stat(m.label,m.kind==='missing'?'缺直接记录':num(m.amount)+m.unit,m.sub)));
    }
    return {kicker:`短期供需　/　${b.regionName}　·　原编 ${b.updatedDate}`,title:b.headlineJudgment.split('。')[0],
      lead:b.headlineJudgment.split('。').slice(1).filter(Boolean).map(x=>x+'。').join(''),figure,limit:b.boundary,sources,
      status:`${b.correction.date} 勘误 · 待人工复核`};
  }
  function trend(b) {
    const ref=b.regionalComparison;
    if (b.cardId==='TREND-CHN-DEMAND') {
      valid(ref.indicator==='全社会用电量' && ref.unit==='亿千瓦时' && ref.observations.length===4);
      const sources=[],rates=[];
      for(const [id,label] of [['CSG5','南方五省区'],['CHN','全国']]) {
        const [start,end]=[2020,2025].map(year=>{
          const a=ref.observations.filter(x=>x.region===id && x.year===year);
          valid(a.length===1 && finite(a[0].yiKWh) && a[0].yiKWh>0);
          const x=a[0];sources.push(link(x,`${x.publisher} · ${year}年 ${num(x.yiKWh)}亿千瓦时`));return x.yiKWh;
        });
        const rate=((end/start)**0.2-1)*100;valid(+rate.toFixed(2)===ref.ratesPct[id]);rates.push([label,rate]);
      }
      const gap=Math.abs(rates[0][1]-rates[1][1]);valid(gap<0.05);
      return {kicker:'用电趋势　/　2020—2025年',title:'“十四五”南方五省区用电增速与全国基本同步',
        lead:`按两期公布的全社会用电量计算，南方五省区与全国年均增速相差${num(gap,3)}个百分点。`,
        figure:bars('全社会用电量年均增速',rates,'%'),limit:'采用国内公布的年度电量，按五年复合增速计算。差值由未取整数求得，不能据此判断各年增速或产业转移的贡献。',sources};
    }
    const anchors=b.computedAnchors.slice(0,4);valid(anchors.length && b.sections.currentStatus);
    if (b.cardId==='TREND-CHN-PLANNING') {
      valid(b.targetId==='CHN' && b.domainId==='planning' && b.policySources.length===4 && new Set(b.policySources.map(s=>s.url)).size===4);
      const [base,target]=anchors;
      valid(base.anchorId==='PLAN-CHN-DIST2025' && target.anchorId==='PLAN-CHN-DIST2030' && base.unit===target.unit && base.unit==='亿千瓦' && base.value>0 && target.value>base.value);
      return {kicker:'全国电力规划　/　2025—2030年',title:'配电网承载分布式新能源能力预期提高'+num((target.value/base.value-1)*100)+'%',
        lead:'承载能力反映配电网接入条件，不能据此推算实际并网装机或晚峰可用出力。',figure:bars('全国配电网承载分布式新能源能力（亿千瓦）',[['2025年基期',base.value],['2030年预期',target.value]]),
        limit:'规划目标取自942号文附件专栏1第8项，不是省级考核值。正文所涉煤电容量电价另按1501号、114号及当地适用规则核对。',sources:b.policySources.map(row=>link(row)),status:'2026-12-13 勘误 · 全文待核'};
    }
    const lead=b.sections.currentStatus.split('。')[0];
    const routes=[...new Set(anchors.map(a=>a.route))];
    return {kicker:`趋势研究　/　${b.updatedPeriod}`,title:`${b.targetName} · ${b.domainName}`,
      lead:lead.length<=136 ? lead+'。' : '本页列示原稿采用的主要指标，分项定义和统计年份见相应资料。',
      figure:grid(anchors.map(a=>stat(a.label,finite(a.value)?num(a.value)+a.unit:'待核',''))),
      limit:b.correctionNote || '指标的统计范围和资料年份以各项标注为准。远期情景属于条件分析，不是已实现的规模或正式预测。',
      sources:routes.map(url=>link({url,title:anchors.filter(a=>a.route===url).map(a=>a.label).join('、')+' · 相关资料'}))};
  }
  function day(s) {
    valid(/^\d{4}-\d\d-\d\d$/.test(s));
    const t=Date.parse(s+'T00:00:00Z');valid(finite(t) && new Date(t).toISOString().slice(0,10)===s);
    return t/86400000;
  }
  function weekly(b) {
    const incomplete=b.historyStatus==='incomplete', rows=b.curatedDynamics;
    const start=day(b.windowStart),end=day(b.windowEnd);
    // ISO week-year belongs to Thursday, including windows spanning New Year.
    const thursday=end+3-(end+3)%7, year=new Date(thursday*86400000).getUTCFullYear();
    const week=1+Math.floor((thursday-day(year+'-01-01'))/7);
    valid(end-start===6 && b.compiledDate===b.windowEnd && b.briefId===`WEEKLY-${year}-W${String(week).padStart(2,'0')}` &&
      (incomplete || (b.historyStatus==='snapshot' && /^[\da-f]{40}(?:[\da-f]{24})?$/.test(b.sourceVersion))));
    const inWindow=r=>day(r.date)>=start && day(r.date)<=end && /^https?:\/\/[^\s/]+\/\S+$/i.test(r.url);
    valid(rows.length && rows.every(d=>inWindow(d) && day(d.sourceDate)<=day(d.date) && d.source && d.title) &&
      b.pressAndAgencyViews.every(inWindow));
    const top=rows.slice(0,2);
    // The browser does not authenticate editorial decisions. Never present a hash-shaped field as approval.
    return {kicker:`每周参阅　/　${b.windowStart} 至 ${b.windowEnd}`,title:incomplete?'同期资料不完整，仅保留原刊可追溯内容':'本周能源电力动态选读',
      lead:`本期列出${rows.length}条行业动态、${b.pressAndAgencyViews.length}条报刊及机构观点。下列${top.length}条动态按原刊顺序选列。`,
      figure:grid(top.map(d=>stat(d.source+'　'+d.sourceDate,d.title,''))),
      limit:incomplete?'缺少同期快照，不补用后续的燃料报价、政策解读或发布日历。未列示不代表当时没有数据。':`截止日留存版本 ${b.sourceVersion.slice(0,8)}。动态标题引自报道，机构观点不代表本平台判断。本期政策解读和机构观点引用前须复核。`,
      sources:top.map(d=>link(d,d.source+' · '+d.sourceDate)),status:incomplete?'历史资料不完整 · 待复核':b.reviewStatus==='pending'?'校订稿 · 待复核':'引用前请核对审签记录'};
  }
  const topics={
    'SPECIAL-AIDC-2028-2040':['算力用电增量取决于设备投产和利用水平','互联网数据服务业用电与全部算力中心用电统计范围不同。','投运时间、上架率、设备负载和能效','原有用电与区内迁移的重复计量'],
    'SPECIAL-EV-V2G-2028-2040':['充换电量增长不等于可调节负荷同步增加','年度用电反映能源需求，晚峰响应还取决于车辆在线和可调用情况。','车辆规模、行驶里程及充电损耗','同刻接入数量、可放电时长及响应约束'],
    'SPECIAL-H2-ELEC-2028-2040':['制氢用电规模与调节能力应分别核算','年度用电取决于制氢产量和单位电耗，能够转移的负荷取决于生产约束。','制氢产量、单位电耗及运行小时','连续生产要求和储氢条件'],
    'SPECIAL-15FYP-2026-2030':['规划目标与高峰时段供电能力需要分别核对','全国规划、省级目标与在建项目反映不同层次的安排，不能直接相加。','规划口径、基期与目标年份','投产进度、可靠容量及同时受电条件']
  };
  function special(b) {
    const [title,lead,a,z]=topics[b.briefId];valid(b.sources.length>=2);
    return {kicker:`专项研究　/　${b.shortTabTitle}`,title,lead,figure:grid([stat('核对规模',a,''),stat('核对边界',z,'')]),
      limit:'本页列示研究方法。原稿的测算值与政策适用条件尚待逐项核实，不作为正式预测或项目决策依据。',sources:b.sources.slice(0,2).map(s=>link(s)),status:'方法说明 · 数据待核'};
  }
  // This check catches mixed browser cache entries, not forgery. Build receipts and source
  // SHA-256 are checked by the packager; an approval is never inferred from any digest.
  const paths = {
    'ST-CN-01':['全国','#short-term/ST-CN-01'], 'ST-CSG-02':['南方','#short-term/ST-CSG-02'],
    'ST-GD-03':['广东','#short-term/ST-GD-03'], 'BRIEF-ECON-2026-10':['全国月报','#briefs/BRIEF-ECON-2026-10'],
    'SOUTH-2026-10':['经营区研究','#econ/south']
  };
  const readingId=(type,b)=>type==='south'?'SOUTH-'+b?.period:type==='short'?b?.id:type==='monthly'?b?.briefId:null;
  function displayKey(x) {
    let h=2166136261;
    for (const ch of JSON.stringify(x)) h=Math.imul(h^ch.codePointAt(0),16777619);
    return h>>>0;
  }
  function reading(type,b) {
    const key=readingId(type,b), n=window.LabIntelData?.decisionReadings?.[key];
    if(!b || !Object.hasOwn(paths,key) || !n || n.id!==key || n.date!=='2026-12-14' || n.reviewStatus!=='pending_manual_review')return null;
    const {stamp,...payload}=n;
    return displayKey([b,payload])===stamp?n:null;
  }
  function intro(n) {
    if(!n)return '';
    return `<div class="dr-text dr-first"><div class="dr-intro"><small>${esc(n.date)} · 审校稿待人工复核</small><p>${esc(n.lead)}</p><p class="dr-limit"><b>适用范围：</b>${esc(n.limit)}</p></div></div>`;
  }
  function analysis(n) {
    if(!n)return '';
    const [head,...rows]=n.rows;
    const section=([heading,body])=>`<section class="b4-a4-sec"><h2>${esc(heading)}</h2><p>${esc(body)}</p></section>`;
    return `<div class="dr-text" data-decision="${esc(n.id)}">${section(n.sections[0])}
      <figure class="dr-proof"><table data-decision-table><caption>${esc(n.caption)}</caption><thead><tr>${head.map(x=>`<th scope="col">${esc(x)}</th>`).join('')}</tr></thead><tbody>${rows.map(([k,...r])=>`<tr><th scope="row">${esc(k)}</th>${r.map(v=>`<td>${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table>
      <figcaption>${esc(n.method)}</figcaption></figure>${n.sections.slice(1).map(section).join('')}
      <section class="dr-action"><h2>研判建议</h2><p>${esc(n.action)}</p></section>
      <div class="dr-sources"><b>核对依据</b>${n.sources.map(([title,url])=>link({title,url})).join('')}</div>
      <nav aria-label="对照阅读" class="dr-links b4-no-print"><b>对照阅读</b>${Object.entries(paths).filter(([key])=>key!==n.id).map(([, [label,url]])=>`<a href="${url}">${label} ↗</a>`).join('')}</nav></div>`;
  }
  function revisedSummary(s,n) {
    const [caption,unit,series]=n.plot;
    return {...s,title:n.title,lead:n.lead,limit:n.limit,takeaway:n.takeaway,figure:bars(caption,series,unit),
      sources:n.sources.map(([title,url])=>link({title,url})),status:`${n.date} 审校稿 · 待复核`};
  }
  const renderers={monthly,south,short,trend,weekly,special};
  function sheet(type,b) {
    if(!b || !Object.hasOwn(renderers,type))return '';
    const id=b.cardId||b.briefId||b.id||b.period;
    try {
      let s=renderers[type](b);valid(id && s.title && s.limit && s.sources.length);
      if (window.LabIntelData && Object.hasOwn(paths,readingId(type,b))) {
        const note=reading(type,b);valid(note);
        s=revisedSummary(s,note);
      }
      return `<article data-briefing="${esc(id)}" class="lab-sheet" aria-label="单页汇报摘要"><header><span>${esc(s.kicker)}</span><small>${esc(s.status||'研究稿 · 待复核')}</small></header><h1>${esc(s.title)}</h1>${s.lead?`<p class="bs-lead">${esc(s.lead)}</p>`:''}${s.figure}${s.takeaway?`<p class="dr-takeaway" data-brief-action>${esc(s.takeaway)}</p>`:''}<p data-brief-limit><b>适用范围</b>${esc(s.limit)}</p><footer data-brief-sources><b>资料依据</b><div>${s.sources.join('')}</div></footer></article>`;
    } catch(e) {
      if (!(e instanceof TypeError || e instanceof RangeError)) throw e;
      return '<p class="lab-sheet bs-invalid" role="status">资料不足，暂停生成本页摘要。请退出汇报视图，核对所选期次、数值与来源。</p>';
    }
  }
  window.LabBriefing={sheet,reading,intro,analysis};
})();
