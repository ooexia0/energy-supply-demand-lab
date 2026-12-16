/* Monthly provincial comparisons. Volumes are in 亿千瓦时, rates in percent. */
(function (root) {
  'use strict';
  const methods = {base:'上年同月',predTrend:'近六期趋势',predNormal:'趋势与常年气温',predWeatherCal:'实况天气回放'};
  const rates = Object.keys(methods);
  const sum = (xs,field) => xs.reduce((s,x)=>s+(field?x[field]:x),0);
  const yoy = (a,b) => b>0 ? 100*(a/b-1) : null;
  function index(rows) {
    const seen = new Map();
    for(const r of rows) {
      if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(r.ym)||seen.has(r.ym)) throw Error('日期无效或重复');
      seen.set(r.ym,r);
    }
    return seen;
  }
  function validate(d) {
    if(d.asOf!=='2026-10'||d.regions.map(r=>r.id).join(',')!=='gd,gx,yn,gz,hn') throw Error('需要同期的五省区月表');
    for(const r of d.regions) {
      const history=index(r.history), tests=index(r.tests);
      if(history.size!==31||tests.size!==28)throw Error('月表或回测期不完整');
      for(const [i,a] of r.history.entries()) {
        const m=i%11+2, y=2024+Math.floor(i/11);
        const expected=y+'-'+String(m).padStart(2,'0');
        if(a.ym!==expected||!(a.ytd>0)||!Number.isFinite(a.ytd))throw Error('累计值缺失或日期错位');
        if(m===2) {
          if(a.monthly!==null||tests.has(expected))throw Error('1—2月不可作单月回测');
          continue;
        }
        const t=tests.get(expected);
        if(!t||!Number.isFinite(a.monthly)||a.monthly<=0||Math.abs(t.actual-a.monthly)>.00501||
           !['actual',...rates].every(k=>Number.isFinite(t[k])&&t[k]>0))throw Error('单月值与回测样本不匹配');
        if(t.trendMonths.length!==6||t.trendMonths.some(ym=>ym>=expected)||t.normal.last>=expected)
          throw Error('预测引用了当期或未来数据');
        if(!Number.isFinite(a.gap)||Math.abs(a.ytd-r.history[i-1].ytd-a.monthly-a.gap)>1e-7)
          throw Error('累计差额无法复算');
      }
    }
    return d;
  }
  function compare(regions,year='all') {
    if(!regions.length)throw Error('需选择地区');
    const maps=regions.map(r=>index(r.tests));
    const dates=[...maps[0].keys()].filter(d=>(year==='all'||d.startsWith(year+'-'))&&maps.every(m=>m.has(d))).sort();
    if(!dates.length)throw Error('没有共同检验月份');
    const rows=dates.map(ym=>{
      const obs=maps.map(m=>m.get(ym));
      const row={ym,trendMonths:obs[0].trendMonths};
      for(const k of ['actual',...rates])row[k]=sum(obs,k);
      return row;
    });
    const stats={};
    for(const k of rates) {
      const volume=sum(rows,'actual');
      const abs=sum(rows.map(r=>Math.abs(r[k]-r.actual)));
      stats[k]={wape:abs*100/volume, bias:yoy(sum(rows,k),volume),
        mape:sum(rows.map(r=>Math.abs(yoy(r[k],r.actual))))/rows.length};
    }
    return {rows,stats};
  }
  function progress(regions) {
    const latest=regions.map(r=>r.history.at(-1));
    const prior=regions.map(r=>r.history.find(x=>x.ym==='2025-10'));
    const ytd=sum(latest,'ytd'), last=sum(prior,'ytd');
    const now=sum(latest,'monthly');
    return {ytd,last,now,rate:yoy(ytd,last),monthRate:yoy(now,sum(prior,'monthly')),increase:ytd-last};
  }
  function project(regions,method='predNormal',shift=0) {
    if(!['base','predTrend','predNormal'].includes(method))throw Error('实况天气不可用于预测');
    if(!Number.isFinite(shift)||Math.abs(shift)>10)throw Error('增速调整应在 −10 至 10 个百分点之间');
    const series=regions.map(r=>{
      const table=index(r.history);
      const six=r.tests.slice(-6);
      const trend=method==='base'?0:yoy(sum(six,'actual'),sum(six,'base'));
      const rate=trend+shift;
      const monthly=[];
      for(let n=0;n<14;n++) {
        if(n===2)continue; // Jan-Feb is one block, stored under the end-of-February date.
        const year=n<2?2026:2027;
        const mm=String(n<2?n+11:n-1).padStart(2,'0');
        const ym=year+'-'+mm, prior=(year-1)+'-'+mm;
        const rec=table.get(prior);
        const carried=!rec;
        const base=carried?monthly.find(q=>q.ym===prior)?.value:mm==='02'?rec.ytd:rec.monthly;
        if(!Number.isFinite(base)||base<=0)throw Error('缺少预测基数 '+prior);
        const weather=method==='predNormal'&&mm!=='02'&&!carried?r.future[ym]?.factor:1;
        if(!Number.isFinite(weather)||weather<=0)throw Error('缺少常年气温参数');
        const temp=base*(1+rate/100);
        monthly.push({ym,prior,base,rate,trend:temp,weather:temp*(weather-1),value:temp*weather,
          source:carried?'上年推算值':mm==='02'?'上年1—2月累计':'上年单月值'});
      }
      const current=table.get('2026-10').ytd+sum(monthly.slice(0,2),'value');
      const next=sum(monthly.slice(2),'value');
      return {name:r.name,id:r.id,rate,prior:table.get('2025-12').ytd,current,next,monthly};
    });
    const rows=series[0].monthly.map((v,i)=>{
      const items=series.map(r=>r.monthly[i]);
      const row={ym:v.ym,source:v.source,prior:v.prior};
      for(const k of ['base','trend','weather','value'])row[k]=sum(items,k);
      return row;
    });
    const current=sum(series,'current'),next=sum(series,'next'),prior=sum(series,'prior');
    return {series,rows,current,next,prior,currentRate:yoy(current,prior),nextRate:yoy(next,current)};
  }
  function includeLoss(projected,v26,v27) {
    const values=[v26,v27].map(s=>{
      if(s===null||s===undefined||String(s).trim()==='')return null;
      const x=Number(s);
      if(x<0||!Number.isFinite(x)||!Number.isFinite(projected.next+x))throw Error('线损须为非负数');
      return x;
    });
    const current=values[0]===null?null:projected.current+values[0];
    const next=values[1]===null?null:projected.next+values[1];
    return {current,next,rate:next===null||current===null?null:yoy(next,current)};
  }
  const api={methods,validate,compare,progress,project,includeLoss,yoy};
  if(typeof module!=='undefined' && module.exports)module.exports=api;
  else root.MonthlyCore=api;
})(globalThis);
