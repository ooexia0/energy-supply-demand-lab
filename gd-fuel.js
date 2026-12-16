/* 广东气电专题。页面与离线预览共用同一套口径，不保存输入。 */
(function (root) {
  'use strict';
  const min = Math.min, max = Math.max;
  const WAN_KWH_PER_YI = 10000; // 万千瓦 × 小时 / 10000 = 亿千瓦时
  const f = (v,d=2) => Number(v).toLocaleString('zh-CN',{minimumFractionDigits:d,maximumFractionDigits:d});
  const signed = (v,d=2) => (v>=0.5*Math.pow(10,-d)?'+':'') + f(Math.abs(v)<0.5*Math.pow(10,-d)?0:v,d);
  const html = v => String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const days = ym => new Date(Date.UTC(+ym.slice(0,4),+ym.slice(5),0)).getUTCDate();
  const fields = {
    price:['广州 LNG 到货价','元/吨',0,100000], share:['随现货变价的气量占比','%',0,100],
    gasUse:['发电气耗','立方米/千瓦时',0.01,1], annual:['全年气电参考量','亿千瓦时',0,10000],
    convert:['每吨 LNG 气化量','立方米/吨',1,3000], coalPrice:['进口动力煤到岸价','元/吨',0,10000],
    coalUse:['发电标煤耗','克/千瓦时',1,1000],
    loss:['全月少供气量','亿立方米',0,200], nightLoss:['其中一次晚峰少供气量','万立方米',0,50000],
    buy:['拟增购电力','万千瓦',0,5000], sender:['送端可增供','万千瓦',0,5000],
    line:['通道剩余能力','万千瓦',0,5000], hours:['增购等效时长','小时',0,744],
    nightBuyPct:['晚峰可兑现的增购比例','%',0,100],
    coalPct:['煤电可用率','%',0,100], coalHours:['可用煤电燃料支撑时长','小时',0,744],
    gasCap:['气电装机参考值','万千瓦',0,12000], gasHours:['整月气源折算满发小时','小时',0,744],
    dayRate:['午后负荷占夏峰','%',0,120], nightRate:['晚峰负荷占夏峰','%',0,120],
    solar:['午后光伏出力率','%',0,100], nightSolar:['晚峰光伏出力率','%',0,5],
    reserve:['备用率','%',0,30], battery:['储能当日可放时长','小时',0,4]
  };
  const groups=[['price','share','gasUse','annual'],['convert','coalPrice','coalUse'],
    ['loss','nightLoss','buy','sender','line','hours','nightBuyPct'],
    ['coalPct','coalHours','gasCap','gasHours','dayRate','nightRate','solar','nightSolar','reserve','battery']];
  function validate(x) {
    if(!/^\d{4}-0[6-9]$/.test(x.month)) throw Error('请选择有预测数据的迎峰月份。');
    for (const [k,[label,unit,lo,hi]] of Object.entries(fields)) {
      if (!Number.isFinite(x[k]) || x[k]<lo || x[k]>hi) throw Error(label+'需在 '+lo+' 至 '+hi+' '+unit+' 之间。');
    }
    const H=days(x.month)*24;
    if(x.hours>H || x.coalHours>H || x.gasHours>H) throw Error('所选月份只有 '+H+' 小时，请核对可发和增购时长。');
    if(min(x.buy,x.sender,x.line)>0 && x.hours>H-4*(1-x.nightBuyPct/100)+1e-8)
      throw Error('本月增购时长与晚峰可兑现比例不符。扣除该次晚峰未能送电的时间后，最多可购 '+f(H-4*(1-x.nightBuyPct/100))+' 小时。');
    if(x.nightLoss > x.loss*10000+1e-7) throw Error('一次晚峰少供气量已包含在整月少供量中，请核对两个数值和单位。');
    if(x.loss>x.gasCap*x.gasHours*x.gasUse/10000+1e-7) throw Error('月少供气量超过该月参考可用气量，请核对气源和气耗参数。');
    if(x.nightLoss>x.gasCap*0.92*4*x.gasUse+1e-7) throw Error('晚峰少供量超过气电可用机组连续发电 4 小时的需气量。');
  }
  function defaults(w,reg) {
    const ref=reg.peakBalance;
    return {month:'2027-08',price:w.series.gas.latest,share:30,gasUse:0.19,annual:100,convert:1380,
      coalPrice:w.series.coal.latest,coalUse:300,loss:1,nightLoss:100,buy:150,sender:100,line:50,
      hours:200,nightBuyPct:100,coalPct:90,coalHours:720,gasCap:ref.gasCapWanKw,gasHours:235,dayRate:98,nightRate:100,
      solar:35,nightSolar:ref.defaultEveningPvFactorPct,reserve:5,battery:4};
  }
  function fuelCost(x,w) {
    const ref=w.series.gas.reference, spot=x.price*x.gasUse/x.convert;
    const unit=(x.price-ref)*x.gasUse/x.convert, weighted=unit*x.share/100;
    const coal=x.coalPrice*x.coalUse*(7000/5500)/1e6;
    const coalDelta=(x.coalPrice-w.series.coal.reference)*x.coalUse*(7000/5500)/1e6;
    return {ref,spot,coal,coalDelta,spread:spot-coal,unit,weighted,year:weighted*x.annual,
      sensitivity:[...new Set([0,30,x.share,100])].sort((a,b)=>a-b).map(p=>[p,unit*p/100,unit*p/100*x.annual])};
  }
  // 以原迎峰模型给出的月需求、非火电及既有外购电量为基准，另算新增约束。
  function baseline(bench,model,x,hot) {
    const reg=bench.regionsShortTerm.find(r=>r.id==='gd');
    const p={...reg.peakBalance,gasCapWanKw:x.gasCap};
    const fits=bench.extremeFits14Stations;
    const mode=hot?'T10yr':'normal';
    const calc=model.computeShortTerm12mAndPeakBalance({...reg,peakBalance:p},fits[reg.station],fits[p.primaryBasin],{
      growthPct:reg.defaultTrailingGrowthPct,manualDeltaT:0,returnPreset:mode,hydroPreset:mode,useCiUpper:false,
      netImportAdjPct:0,windPeakPct:p.defaultSummerWindFactorPct,eveningPvPct:x.nightSolar,coalAvailablePct:x.coalPct,
      coalFuelHours:x.coalHours,gasFuelHours:x.gasHours
    });
    const row=calc.fcRows?.find(r=>r.ym===x.month&&r.isSummerPeak);
    if (calc.blocked || calc.historical || !row?.energy || !Number.isFinite(row.energy.other))
      throw Error('所选月份缺少可用的广东月度基准，暂不计算。');
    return {p,s:calc.supplyBreakdown,peak:calc.projPeakLoadWanKw,deficit:calc.inflowDeficitPct,
      demand:row.forecastYiKwh,other:row.energy.other,plannedGas:row.energy.gas.supplied,
      growth:reg.defaultTrailingGrowthPct,station:reg.stationName,cutoff:calc.cutoff||reg.latestObservedYm};
  }
  function balance(b,x,model,restricted,augment) {
    const {p,s,demand,other}=b;
    const cap=model.capMonthlyEnergy;
    const purchase=augment?min(x.buy,x.sender,x.line):0;
    const buyEnergy=purchase*x.hours/WAN_KWH_PER_YI;
    const gasMax=p.gasCapWanKw*x.gasHours/WAN_KWH_PER_YI;
    const loss=restricted?x.loss/x.gasUse:0;
    const nightLoss=restricted?x.nightLoss/(4*x.gasUse):0;
    const gasLimit=min(max(0,gasMax-loss),cap(x.month,p.gasCapWanKw,0,92).limit);
    const residual=max(0,demand-other-buyEnergy);
    const gas=min(residual,b.plannedGas,gasLimit);
    const coal=cap(x.month,p.coalCapWanKw,max(0,residual-gas),x.coalPct,x.coalHours);
    const excess=max(0,other+buyEnergy-demand);
    // 同一天不额外充电。先为晚峰留足能量，再将剩余可用电量折成午后等效出力。
    function split(kw,energy,nightLimit=kw) {
      const night=min(kw,nightLimit,energy/4);
      const day=min(kw,max(0,energy-4*night)/3);
      return {day,night};
    }
    const bess=split(s.firmBess,s.firmBess*x.battery);
    const add=split(purchase,buyEnergy*WAN_KWH_PER_YI,purchase*x.nightBuyPct/100);
    const gasKw=split(s.firmGas,gas*WAN_KWH_PER_YI,max(0,s.firmGas-nightLoss));
    const coalKw=split(p.coalCapWanKw*x.coalPct/100,coal.supplied*WAN_KWH_PER_YI);
    const fixed=s.firmHydro+s.firmNuclear+s.firmWind+s.firmCrossProv;
    function period(k,rate,solar) {
      const load=b.peak*rate/100, reserve=load*x.reserve/100;
      const pv=p.solarCapWanKw*solar/100;
      const supply=fixed+coalKw[k]+gasKw[k]+pv+bess[k]+add[k];
      return {load,reserve,pv,supply,margin:supply-load-reserve,gas:gasKw[k],coal:coalKw[k],buy:add[k],storage:bess[k]};
    }
    const month={demand,other,gasMax,loss,gasLimit,gas,coal:coal.supplied,coalLimit:coal.limit,buyEnergy,
      pending:coal.pending,excess,purchase};
    const day=period('day',x.dayRate,x.solar), night=period('night',x.nightRate,x.nightSolar);
    if([...Object.values(month),...Object.values(day),...Object.values(night)].some(v=>!Number.isFinite(v)))
      throw Error('月度或分时参数缺失，无法形成有效结果。');
    if(Math.abs(demand+excess-other-gas-month.coal-buyEnergy-month.pending)>1e-5)throw Error('月度电量未平衡，请复核输入。');
    return {month,day,night};
  }
  function compute(x,inputs,model=root.LabBatch6Forecast) {
    validate(x);
    const {watch,bench}=inputs;
    const a=baseline(bench,model,x,false), b=baseline(bench,model,x,true);
    const A=balance(a,x,model,false,false), B=balance(b,x,model,false,false);
    const R=balance(b,x,model,true,false), C=balance(b,x,model,true,true);
    const price=fuelCost(x,watch);
    if(!Number.isFinite(price.year+price.coalDelta)) throw Error('缺少有效燃料价格，不能试算。');
    return {x:{...x},price,A,B,R,C,meta:{deficit:b.deficit,growth:b.growth,cutoff:b.cutoff,gasCap:b.p.gasCapWanKw,
      coalCap:b.p.coalCapWanKw,storage:b.s.firmBess,importBase:b.s.firmCrossProv},
      impacts:{gas:B.month.gas-R.month.gas,coal:R.month.coal-B.month.coal,gasNight:B.night.gas-R.night.gas,
        pending:C.month.pending-B.month.pending,night:C.night.margin-B.night.margin,day:C.day.margin-B.day.margin,
        relief:R.month.pending-C.month.pending,boost:C.night.margin-R.night.margin}};
  }
  const names=['常温常水','高温偏枯','叠加限气','计入增购'];
  const rows=[
    ['月需求','亿千瓦时','month','demand'],['其他电源及原有外购','亿千瓦时','month','other'],
    ['气电可发上限','亿千瓦时','month','gasLimit'],['安排气电','亿千瓦时','month','gas'],
    ['煤电可发上限','亿千瓦时','month','coalLimit'],['安排煤电','亿千瓦时','month','coal'],
    ['新增外购电量','亿千瓦时','month','buyEnergy'],['月待替代电量','亿千瓦时','month','pending'],
    ['月多余电量','亿千瓦时','month','excess']
  ];
  for(const [p,n] of [['day','午后'],['night','晚峰']]) {
    for(const [k,l] of Object.entries({load:'负荷',reserve:'备用需求',gas:'气电',coal:'煤电',pv:'光伏',
      storage:'储能',buy:'新增外购',supply:'总供给',margin:'扣备用后余量'})) rows.push([n+l,'万千瓦',p,k]);
  }
  function metrics(z) {
    const {x,C,B,R}=z;
    const lost=max(0,R.month.pending-B.month.pending), buys=C.month.purchase;
    const limits=[['购电计划',x.buy],['送端余力',x.sender],['通道余量',x.line]];
    const bottleneck=limits.filter(a=>a[1]===buys).map(a=>a[0]).join('、');
    const night=max(0,B.night.margin-R.night.margin);
    const full=buys*(days(x.month)*24-4*(1-x.nightBuyPct/100))/10000;
    return {lost,night,buys,bottleneck,full,still:max(0,lost-full),need:x.hours?lost*10000/x.hours:null};
  }
  function lines(z) {
    const {x,price:t,impacts:i,B,C}=z, m=metrics(z);
    const change=(n,u,d=2)=>Math.abs(n)<0.5*Math.pow(10,-d)?'不变':(n>0?'增加 ':'减少 ')+f(Math.abs(n),d)+' '+u;
    const cost='广州 LNG 到货价较基准'+change(x.price-t.ref,'元/吨')+'。按气电年发电量 '+f(x.annual)+' 亿千瓦时、现货采购占比 '+f(x.share,1)+'% 计算，平均每千瓦时燃料成本'+change(t.weighted*100,'分')+'，全年燃料支出'+change(t.year,'亿元')+'。';
    const energy='高温偏枯下，原有待替代电量为 '+f(B.month.pending)+' 亿千瓦时。'+
      (x.loss>0?'全月少供气 '+f(x.loss)+' 亿立方米，气电少发 '+f(i.gas)+' 亿千瓦时，'+(i.coal>1e-6?'煤电可补 '+f(i.coal)+' 亿千瓦时。':'煤电未增发。'):'本次未设置限气。')+
      (C.month.buyEnergy>0?'增购 '+f(C.month.buyEnergy)+' 亿千瓦时后，':'未增购电量，')+'待替代电量较限气前'+change(i.pending,'亿千瓦时')+'。';
    const peak='一次晚峰 4 小时内少供 '+f(x.nightLoss,1)+' 万立方米，气电平均出力减少 '+f(i.gasNight,1)+' 万千瓦。'+
      (C.night.buy>0?'计入外购支援 '+f(C.night.buy,1)+' 万千瓦后，':'该时段无新增外购支援，')+'晚峰余量较限气前'+change(i.night,'万千瓦',1)+'。';
    const action=(x.buy===0?'未安排增购。':'拟增购 '+f(x.buy,1)+' 万千瓦，受'+m.bottleneck+'约束，最多可购 '+f(m.buys,1)+' 万千瓦。')+
      (m.lost>1e-8?(x.hours>0?'若仅靠增购补足限气新增待替代电量，按 '+f(x.hours,0)+' 小时折算需 '+f(m.need,1)+' 万千瓦。':'增购时长为零，无法补充电量。')+
      (m.buys>0&&m.still>1e-6?'即使在可送时段按上限送满全月，仍需另补 '+f(m.still)+' 亿千瓦时。':''):'本组参数下，限气未新增月待替代电量。')+
      (i.night<-.05?'恢复原晚峰余量还需同步支援 '+f(-i.night,1)+' 万千瓦。':'');
    return {cost,energy,peak,action};
  }
  function csv(z,w) {
    const a=[['广东气电情景试算',z.x.month,'非实绩，非生产调度结果'],['输入参数','单位','数值']];
    for(const [k,[l,u]] of Object.entries(fields)) a.push([l,u,z.x[k]]);
    a.push(['基准信息','值'],...[
      ['历史用电数据末期',z.meta.cutoff],['煤电装机参考值（万千瓦）',z.meta.coalCap],['储能可用功率（万千瓦）',z.meta.storage],['高温偏枯既有外购出力（万千瓦）',z.meta.importBase],['用电增长率（%）',z.meta.growth],['压力情景来水代理指标降幅（%）',z.meta.deficit],
      ['气价基准（元/吨）',z.price.ref],['气电边际燃料成本（元/千瓦时）',z.price.spot],['煤电边际燃料成本（元/千瓦时）',z.price.coal],
      ['气煤单位燃料成本差（元/千瓦时）',z.price.spread],['气电平均成本变化（元/千瓦时）',z.price.weighted],['参考全年支出变化（亿元）',z.price.year]
    ],['变价气量占比（%）','单位变动（元/千瓦时）','全年支出变化（亿元）'],...z.price.sensitivity,
    ['指标','单位',...names,'增购后相对高温偏枯变化']);
    for(const [l,u,g,k] of rows) a.push([l,u,z.A[g][k],z.B[g][k],z.R[g][k],z.C[g][k],z.C[g][k]-z.B[g][k]]);
    a.push(['测算说明'],...Object.values(lines(z)).map(t=>[t]),['晚峰气量含在整月内。晚峰外购受可兑现比例和月购电量约束。储能按当日一次放电、晚峰优先分配，不计入月新增电量。'],
      ['霍尔木兹海峡','油品合计（万桶/日）','LNG（亿立方英尺/日）'],...w.transit,
      ['观测指标','代码','统计期','数值','单位','来源','2026年2月均值','同比（%）']);
    for(const [k,r] of Object.entries(w.series)) a.push([r.title||labels[k],r.code,r.date,r.latest,r.unit,r.source,r.reference??'',r.yoy??'']);
    for(const r of w.sources) a.push([r.publisher,r.title,r.date,r.url]);
    return '\ufeff'+a.map(row=>row.map(v=>{
      const s=typeof v==='number'?String(+v.toFixed(8)):String(v??'').replace(/^([=+@-])/,"'$1");
      return '"'+s.replace(/"/g,'""')+'"';
    }).join(',')).join('\r\n');
  }
  const labels={brent:'布伦特原油现货',crude:'中国原油进口量',lng:'中国 LNG 进口量',customs:'中国 LNG 进口均价',
    pipe:'中国气态天然气进口量',gas:'广州 LNG 到货价',coal:'广州港进口煤 Q5500 到岸价',stock:'南方电厂煤炭样本库存可用天数'};
  function table(head,body,cls='') {
    return '<div class="gdf-scroll"><table class="'+cls+'"><thead><tr>'+head.map(h=>'<th scope="col">'+html(h)+'</th>').join('')+
      '</tr></thead><tbody>'+body.map(r=>'<tr>'+r.map((v,i)=>i?'<td>'+html(v)+'</td>':'<th scope="row">'+html(v)+'</th>').join('')+'</tr>').join('')+'</tbody></table></div>';
  }
  function bars(title,labels,series,unit,digits=1) {
    const nums=series.flatMap(s=>s[1]), lo=min(...nums,0), hi=max(...nums,0);
    const pos=v=>100*(v-lo)/(hi-lo||1);
    return '<figure><figcaption>'+html(title)+'<small>'+html(unit)+'</small></figcaption>'+
      labels.map((l,i)=>'<div class="gdf-bar"><b>'+html(l)+'</b><div>'+series.map(([k,a],j)=>{
        const v=a[i];
        return '<div class="gdf-track"><span>'+html(k)+'</span><div><u style="left:'+pos(0)+'%"></u><i class="gdf-ink'+j+'" style="left:'+min(pos(v),pos(0))+'%;width:'+Math.abs(pos(v)-pos(0))+'%"></i></div><strong>'+f(v,digits)+'</strong></div>';
      }).join('')+'</div></div>').join('')+'</figure>';
  }
  function quarterly(v) {
    return html(v).replace(/^(\d{4})Q([1-4])$/,(_,y,q)=>y+'年'+'一二三四'[q-1]+'季度');
  }
  function importsText(a) {
    const part=(row,name)=>{
      const change=Number.isFinite(row.yoy)?'同比'+(row.yoy>0?'增长 '+f(row.yoy)+'%':row.yoy<0?'下降 '+f(-row.yoy)+'%':'持平'):'暂无可比同期值';
      return name+change;
    };
    const series=[[a.lng,'LNG 进口量'],[a.customs,'进口均价'],[a.pipe,'气态天然气进口量']];
    const when=r=>html(r.date.slice(0,7)).replace(/^(\d{4})-0?(\d+)$/,'$1年$2月');
    const aligned=series.every(([r])=>when(r)===when(a.lng));
    return (aligned?when(a.lng)+'，':'')+series.map(([r,n])=>(aligned?'':when(r)+' ')+part(r,n)).join('，')+'。';
  }
  function evidence(w) {
    const q=w.transit, end=q.at(-1),prev=q.at(-2),past=q.at(-5),a=w.series;
    const items=[
      ['海峡通行',quarterly(end[0])+'，石油及石油产品日均运输量为 '+end[1]+' 万桶，上季度为 '+prev[1]+' 万桶。LNG 日均运输量为 '+end[2]+' 亿立方英尺，上季度为 '+prev[2]+' 亿立方英尺。'],
      ['中国进口',importsText(a)],
      ['广东气源','海上气、管道气和进口 LNG 共同供气。广州到货价仅用于模拟现货变价。是否少供，要核对合同履约、接收站库存及电厂可用气量。'],
      ['分时替代','按月看煤电余量与增购电量，按时段核对可增供电力、通道余量和储能时长。油价只作参照，不直接换算气电减发。']
    ];
    return '<section><h3>从国际通行量到广东气电</h3><div class="gdf-chain">'+items.map(([h,s],i)=>'<article><b>0'+(i+1)+'　'+h+'</b><p>'+s+'</p></article>').join('')+
      '</div><details><summary>回查油气通行、国内进口、燃料价格及原始出处</summary>'+
      table(['霍尔木兹海峡','石油及液体燃料（万桶/日）','LNG（亿立方英尺/日）'],q)+
      '<p>通行量来自美国能源信息署短期能源展望表 4。上年同期 '+past[0]+' 的通行量只作对照。</p>'+
      table(['指标','统计期','观测值','单位','发布来源','序列代码'],Object.entries(a).map(([k,v])=>[labels[k]||v.title,v.date,f(v.latest),v.unit,v.source,v.code]))+
      '<p>日度、周度和月度数据分别列示。全国气态天然气进口量无法直接分配到广东，南方电厂库存样本也不能代表广东单厂可用煤量。</p><div class="gdf-links">'+
      w.sources.filter(s=>/^https:\/\//.test(s.url)).map(s=>'<a target="_blank" rel="noopener noreferrer" href="'+html(s.url)+'">'+html(s.publisher)+' · '+html(s.title)+' ↗</a>').join('')+'</div></details></section>';
  }
  function cards(z) {
    const a=[['全年燃料支出变化',signed(z.price.year),'亿元','固定气电量，比较价格'],
      ['月待替代电量变化',signed(z.impacts.pending),'亿千瓦时','相对高温偏枯情景'],
      ['午后余量变化',signed(z.impacts.day,1),'万千瓦','14—17 时 · 扣备用后'],
      ['晚峰余量变化',signed(z.impacts.night,1),'万千瓦','18—22 时 · 扣备用后']];
    return '<div class="gdf-cards">'+a.map(([l,v,u,n])=>'<article><small>'+l+'</small><strong>'+v+' <em>'+u+'</em></strong><small>'+n+'</small></article>').join('')+'</div>';
  }
  function costHTML(z) {
    const {price:t,x}=z,s=t.sensitivity;
    return '<div class="gdf-pair">'+bars('现货敞口与全年燃料支出变化',s.map(r=>f(r[0],1)+'%'),[['',s.map(r=>r[2])]],'亿元',2)+
      '<div>'+table(['燃料成本','当前值（元/千瓦时）','较 2 月变化'],[
        ['气电 · 全部按现货',f(t.spot,4),signed(t.unit,4)],['煤电 · 按 Q5500 折算',f(t.coal,4),signed(t.coalDelta,4)],
        ['气电与煤电之差',f(t.spread,4),signed(t.unit-t.coalDelta,4)]])+
      '<p>气价较基准变化 '+signed(x.price-t.ref)+' 元/吨。变价部分按现货计算，其余用气价格固定。仅计燃料，不含启停、运维和碳成本。</p></div></div><p class="gdf-brief">'+lines(z).cost+'</p>';
  }
  function plots(z) {
    const a=[z.A,z.B,z.R,z.C];
    return '<div class="gdf-pair">'+bars('月待替代电量',names,[['',a.map(r=>r.month.pending)]],'亿千瓦时',2)+
      bars('典型日扣除备用后的余量',names,[['午后',a.map(r=>r.day.margin)],['晚峰',a.map(r=>r.night.margin)]],'万千瓦')+'</div>';
  }
  function scenarioTable(z,compact=false) {
    const list=compact?rows.filter(r=>['pending','margin','demand','buyEnergy'].includes(r[3])||r[2]==='month'&&['gas','coal'].includes(r[3])):rows;
    return table(['指标',...names,'计入增购后较高温偏枯'],list.map(([l,u,g,k])=>{
      const d=g==='month'?2:1;
      return [l+'（'+u+'）',...[z.A,z.B,z.R,z.C].map(a=>f(a[g][k],d)),signed(z.C[g][k]-z.B[g][k],d)];
    }));
  }
  function report(z,w) {
    const {x,meta}=z, t=lines(z), q=w.transit.at(-1), past=w.transit.at(-5);
    return '<div class="gdf-report"><header><b>能源电力供需实验室　 /　重大热点专题</b><span>'+html(x.month)+'　广东 · 情景试算</span></header>'+
      '<h2>霍尔木兹海峡局势与广东气电成本、迎峰平衡</h2>'+
      '<p><b>供气观察　</b>'+quarterly(q[0])+'，霍尔木兹海峡液化天然气日均运输量为 '+q[2]+' 亿立方英尺，上年同期为 '+past[2]+' 亿立方英尺。广东另有海上气和管道气供应，需核对电厂合同交付和可用库存后，再判断气量变化。</p>'+cards(z)+
      '<p><b>燃料成本　</b>'+t.cost+'</p><p><b>气源受限　</b>'+t.energy+t.peak+'</p>'+plots(z)+
      '<p><b>增购条件　</b>'+t.action+'</p>'+scenarioTable(z,true)+
      '<p><b>主要假设　</b>广州 LNG 基准价 '+f(z.price.ref)+' 元/吨，试算价 '+f(x.price)+' 元/吨。每吨折合 '+f(x.convert,0)+' 立方米，气耗 '+f(x.gasUse,3)+' 立方米/千瓦时。全月少供气量含一次晚峰。送端余力和通道余量分别为 '+x.sender+'、'+x.line+' 万千瓦，增购 '+x.hours+' 小时，晚峰可兑现 '+x.nightBuyPct+'%。气电装机 '+x.gasCap+' 万千瓦，气源 '+x.gasHours+' 小时。煤电可用率 '+x.coalPct+'%，燃料支持 '+x.coalHours+' 小时。午后和晚峰负荷各占夏峰 '+x.dayRate+'%、'+x.nightRate+'%，光伏出力率 '+x.solar+'%、'+x.nightSolar+'%，备用 '+x.reserve+'%，储能 '+x.battery+' 小时，优先晚峰。</p>'+
      '<footer>资料来自美国能源信息署《短期能源展望》表 4、国家能源局及金联创。气价基准为 2026 年 2 月均价，手动设定的价格仅用于试算。广东用电数据截至 '+html(meta.cutoff)+'，高温和偏枯分别采用十年一遇参数。按给定装机试算，未逐项计入规划新增电源。待替代电量和负余量不能认定为实际缺电。</footer></div>';
  }
  let dataTask, memory;
  function load() {
    if(!dataTask) dataTask=Promise.all(['guangdong-fuel-watch','dual-scale-forecast-benchmarks'].map(async file=>{
      const r=await fetch('./data/forecast/'+file+'.json');
      if(!r.ok) throw Error('数据未就绪，请核对离线数据包。');
      return r.json();
    })).then(([watch,bench])=>({watch,bench})).catch(e=>{dataTask=null; throw e});
    return dataTask;
  }
  function form(keys,x) {
    return '<div class="gdf-grid">'+keys.map(k=>{
      const [label,unit,lo,hi]=fields[k];
      return '<label>'+label+'<span><input type="number" data-k="'+k+'" min="'+lo+'" max="'+hi+'" step="any" required value="'+x[k]+'"><small>'+unit+'</small></span></label>';
    }).join('')+'</div>';
  }
  async function render(host,view='topic',source) {
    if(!host)return;
    host.innerHTML='<p role="status">读取广东气电和供需基准…</p>';
    try {
      const inputs=source||await load(), w=inputs.watch, reg=inputs.bench.regionsShortTerm.find(r=>r.id==='gd');
      const d=defaults(w,reg), x={...d,...memory};
      const g=w.series.gas,c=w.series.coal;
      const link=view==='offline'?'':[['topic','#hotspot/hormuz-2026','霍尔木兹海峡专题'],['fuel','#tools/fuel','燃料成本'],['security','#tools/security/gd-gas','广东迎峰测算'],['all','#tools/security','各省迎峰校核']].filter(a=>a[0]!==view).map(a=>'<a href="'+a[1]+'">'+a[2]+' ↗</a>').join('');
      const cutoff=reg.latestObservedYm;
      const months=Array.from({length:12},(_,i)=>new Date(Date.UTC(+cutoff.slice(0,4),+cutoff.slice(5,7)+i,1)).toISOString().slice(0,7))
        .filter(m=>/-(06|07|08|09)$/.test(m));
      d.month=months.find(m=>m.endsWith('-08'))||months[0];
      if(!months.includes(x.month)) x.month=d.month;
      host.innerHTML='<div class="gdf"><div class="gdf-top"><div><small>广东　/　重大热点情景分析</small><h2>广东气电成本与迎峰供需测算</h2></div><div class="gdf-links">'+link+'</div></div>'+
        '<div class="gdf-toolbar"><label>迎峰月份 <select data-month>'+months.map(m=>'<option '+(x.month===m?'selected':'')+'>'+m+'</option>').join('')+'</select></label>'+
        '<button data-a="reset">恢复示例</button><button data-a="export">导出测算表</button><button data-a="print">打印一页简报</button></div>'+
        '<p class="gdf-note">首项指标按固定气电量计算价格影响，其余三项与高温偏枯情景比较。仅作情景试算，刷新后清除输入。</p>'+
        '<p class="gdf-error" role="alert" hidden></p><div data-out="cards" aria-live="polite"></div>'+
        (view==='topic'||view==='offline'?evidence(w):'')+
        '<section><h3>一　气价变动对燃料成本的影响</h3><p>2026 年 2 月广州 LNG 到货均价 '+f(g.reference)+' 元/吨。'+html(g.date)+' 观测值 '+f(g.latest)+' 元/吨（'+html(g.source)+'）。全年参考电量单独用于估算价格影响。标准算例按 100 亿千瓦时、现货占比 30% 计算。</p>'+
        '<div class="gdf-toolbar"><button data-a="latest">最近观测价</button><button data-a="ref">2 月均价</button><button data-a="k10">每吨涨 1000 元（标准算例）</button>'+
        (Number.isFinite(g.high)?'<button data-a="high">年内高点 · '+html(g.highDate)+'</button>':'')+
        '</div>'+form(groups[0],x)+'<details><summary>气化量、煤价及发电标煤耗</summary><p>广州港进口动力煤 Q5500 到岸价取 '+html(c.date)+' 的 '+f(c.latest)+' 元/吨，2 月均价 '+f(c.reference)+' 元/吨。来源为'+html(c.source)+'。</p>'+
        form(groups[1],x)+'</details><div data-out="cost"></div></section>'+
        '<section><h3>二　少供气量与增购电力的影响</h3><p>晚峰少供量已包含在全月少供量中。增购按计划、送端余力和通道余量三者的最小值计算。调整晚峰可兑现比例，可比较相同购电量在不同时段送达的效果。</p>'+
        '<div class="gdf-toolbar"><button data-a="zero">只看价格</button><button data-a="loss">限气、不增购</button><button data-a="both">限气、增购</button><button data-a="offpeak">同等电量，晚峰不送</button></div>'+
        form(groups[2],x)+'<details><summary>煤电、气电、光伏、典型日负荷与储能参数</summary>'+form(groups[3],x)+'</details>'+
        '<div data-out="power"></div></section><section><h3>三　分项平衡表与计算依据</h3>'+
        '<div data-out="table"></div><details><summary>计算公式、数据口径与适用范围</summary><div data-out="basis"></div>'+
        '<p>气电边际燃料成本按 LNG 价格除以每吨气化量、再乘发电气耗计算。煤电边际燃料成本按煤价乘发电标煤耗、乘 7000 / 5500 后除以 100 万计算。固定参考气电量下的支出变化仅计随现货变价的部分。</p>'+
        '<p>月待替代电量为需求扣减其他电源、既有外购、实际安排气电、煤电和新增外购后的正值。煤电同时受当月小时数、可用率及燃料约束。月少供气量先抵扣气源上限。若有未用气量，限气不一定等额转为减发。</p>'+
        '<p>典型日分别计算 14—17 时和 18—22 时平均可用出力，减去相应负荷和备用。四小时晚峰少供量除以气耗、再除以 4 得到气电出力约束。储能、电源可用电量和新增外购优先分配给晚峰。晚峰外购支援不超过增购上限乘以该时段可兑现的比例，剩余电量再分配给午后，储能当日不再充电，不计入新增月电量。</p>'+
        '<p>高温及偏枯分别采用十年一遇参数，未估计联合概率。夏峰负荷作为典型日参考，无法据此确定具体日期、机组安排或现实缺口。应再核实气电合同和库存、机组检修、通道及分时外购计划。</p></details></section>'+
        (view==='fuel'||view==='security'?evidence(w):'')+'<div data-out="print"></div></div>';
      const el=host.querySelector('.gdf');
      const out=k=>el.querySelector('[data-out="'+k+'"]');
      const select=el.querySelector('[data-month]'), error=el.querySelector('.gdf-error');
      let z;
      function update() {
        x.month=select.value;
        for (const n of el.querySelectorAll('input[data-k]')) x[n.dataset.k]=n.valueAsNumber;
        try {
          z=compute(x,inputs);
          memory={...x};
          const t=lines(z), m=z.meta;
          out('cards').innerHTML=cards(z);
          out('cost').innerHTML=costHTML(z);
          out('power').innerHTML=plots(z)+'<div class="gdf-brief"><p>'+t.energy+'</p><p>'+t.peak+'</p><p><b>外购能补多少　</b>'+t.action+'</p></div><p>负值表示给定出力尚不足以同时覆盖负荷和备用。测算未逐项计入规划新增电源，建议重点比较相对高温偏枯情景的变化。</p>';
          out('table').innerHTML=scenarioTable(z,true)+'<details><summary>展开全部 '+rows.length+' 项指标</summary>'+scenarioTable(z)+'</details>';
          out('basis').innerHTML='<p>采用平台广东迎峰模型，历史数据至 '+html(m.cutoff)+'，需求增长率 '+f(m.growth)+'%，高温偏枯情景下流域降水亏缺率 '+f(m.deficit)+'%。煤电、气电装机参考值分别为 '+f(m.coalCap,0)+'、'+f(m.gasCap,0)+' 万千瓦。气电可用率 92%，储能可用功率 '+f(m.storage,1)+' 万千瓦。2025 年夏峰参考负荷按年增速外推至所选年份，装机采用给定参数，未逐项计入规划新增电源。夏峰典型日用于比较方案，切换月份只改变月电量和相应约束。</p>';
          out('print').innerHTML=report(z,w);
          error.hidden=true;
        } catch (err) {
          z=null;
          el.querySelectorAll('[data-out]').forEach(n=>n.replaceChildren());
          error.hidden=false;
          error.textContent=err.message;
        }
        el.querySelectorAll('[data-a="export"],[data-a="print"]').forEach(btn=>btn.disabled=!z);
      }
      function set(o) {
        if(o.month)select.value=o.month;
        for(const n of el.querySelectorAll('input[data-k]'))if(n.dataset.k in o)n.value=o[n.dataset.k];
        update();
      }
      select.onchange=update;
      el.querySelectorAll('input[data-k]').forEach(n=>n.oninput=update);
      el.addEventListener('click',e=>{
        const action=e.target.closest('[data-a]')?.dataset.a;
        if(!action)return;
        if(action==='print'&&z){root.print();return}
        if(action==='export'&&z){
          const url=URL.createObjectURL(new Blob([csv(z,w)],{type:'text/csv;charset=utf-8;'}));
          const a=document.createElement('a');a.href=url;a.download='广东气电情景测算_'+z.x.month+'.csv';
          document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
          return;
        }
        const sets={reset:d,latest:{price:g.latest},ref:{price:g.reference},high:{price:g.high},
          k10:{price:g.reference+1000,gasUse:.19,convert:1380,annual:100,share:30},zero:{loss:0,nightLoss:0,buy:0},
          loss:{loss:1,nightLoss:100,buy:0},both:{loss:1,nightLoss:100,buy:150,sender:100,line:50,hours:200,nightBuyPct:100},offpeak:{nightBuyPct:0}};
        if(sets[action])set(sets[action]);
      });
      update();
    } catch(e) {
      host.innerHTML='<p role="alert">暂时无法开展气电测算。'+html(e.message)+'</p>';
    }
  }
  root.LabGdFuel={render,compute,defaults,validate,fuelCost,lines,metrics,csv,report,plots,evidence,scenarioTable};
})(window);
