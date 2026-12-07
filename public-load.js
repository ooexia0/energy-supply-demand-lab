(() => {
  'use strict';
  const base='./assets/public-data/';
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmt=v=>Number.isFinite(v)?v.toLocaleString('zh-CN',{maximumFractionDigits:2}):'—';
  const formatters=new Map(),cache=new Map();
  const formatter=(zone,kind)=>{
    const key=zone+kind;
    if(!formatters.has(key))formatters.set(key,new Intl.DateTimeFormat('en-GB',Object.assign({timeZone:zone},kind==='date'?{year:'numeric',month:'2-digit',day:'2-digit'}:{hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZoneName:'shortOffset'})));
    return formatters.get(key);
  };
  const dayIn=(t,zone)=>{const p=formatter(zone,'date').format(t*1000).split('/');return p[2]+'-'+p[1]+'-'+p[0];};
  const timeIn=(t,zone)=>formatter(zone,'time').format(t*1000);
  const offsetDay=(day,n)=>new Date(Date.parse(day+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);
  function read(path){if(!cache.has(path))cache.set(path,fetch(base+path).then(r=>{if(!r.ok)throw Error(path);return r.json();}).catch(e=>{cache.delete(path);throw e;}));return cache.get(path);}
  async function samples(meta,day){
    const month=meta.months.find(m=>m.id===day.slice(0,7));if(!month)return [];
    const data=await read('curves/'+meta.id+'/'+month.id+'.json');
    function boundary(date){let a=0,b=data.values.length;while(a<b){const m=(a+b)>>>1;if(dayIn(data.start+m*data.step,meta.zone)<date)a=m+1;else b=m;}return a;}
    const a=boundary(day),b=boundary(offsetDay(day,1));
    return data.values.slice(a,b).map((v,i)=>({v,t:data.start+(a+i)*data.step}));
  }
  function svgChart(rows,other,kind,zone){
    const w=820,h=245,l=62,r=22,top=23,bottom=204;
    const valid=seq=>seq.map(x=>x.v).filter(Number.isFinite);
    const current=valid(rows),previous=valid(other);
    if(!current.length&&!previous.length)return '<p class="pl-empty">当天没有可绘制的有效观测。</p>';
    const peak=current.length?Math.max(...current):0,basePeak=previous.length?Math.max(...previous):0;
    const normalized=(v,max)=>kind==='index'?(max?v*100/max:null):v;
    const span=[...current.map(v=>normalized(v,peak)),...previous.map(v=>normalized(v,basePeak))].filter(Number.isFinite);
    if(!span.length)return '<p class="pl-empty">当日峰值为零，无法计算相对负荷。</p>';
    const lo=Math.min(...span),hi=Math.max(...span),pad=Math.max((hi-lo)*.12,hi*.015,1);
    const ymin=Math.max(0,lo-pad),ymax=hi+pad;
    const n=Math.max(rows.length,other.length);
    const x=i=>l+(w-r-l)*i/Math.max(1,n-1),y=v=>bottom-(v-ymin)*(bottom-top)/(ymax-ymin);
    let grid='',ticks='';
    for(let i=0;i<=4;i++){const val=ymin+(ymax-ymin)*i/4,py=y(val);grid+='<path d="M'+l+' '+py+'H'+(w-r)+'"/><text x="'+(l-9)+'" y="'+(py+4)+'" text-anchor="end">'+(kind==='index'?val.toFixed(0):Math.round(val).toLocaleString('en-US'))+'</text>';}
    const axis=rows.length>=other.length?rows:other;
    for(let i=0;i<5;i++){const ix=Math.round((axis.length-1)*i/4);ticks+='<text x="'+x(ix)+'" y="228" text-anchor="middle">'+timeIn(axis[ix].t,zone).split(' ')[0]+'</text>';}
    const line=(seq,max)=>{let d='',pen=false,markers='';seq.forEach((v,i)=>{const val=Number.isFinite(v.v)?normalized(v.v,max):null;if(!Number.isFinite(val)){pen=false;return;}d+=(pen?'L':'M')+x(i).toFixed(2)+' '+y(val).toFixed(2);if(!pen&&(!seq[i+1]||!Number.isFinite(seq[i+1].v)))markers+='<circle cx="'+x(i)+'" cy="'+y(val)+'" r="2"/>';pen=true;});return '<path d="'+d+'" fill="none" vector-effect="non-scaling-stroke"/>'+markers;};
    return '<svg viewBox="0 0 '+w+' '+h+'" role="img" aria-label="研究日与对照日的日内负荷曲线"><g class="pl-grid">'+grid+'</g><g class="pl-ticks">'+ticks+'</g><g class="pl-prior">'+line(other,basePeak)+'</g><g class="pl-current">'+line(rows,peak)+'</g></svg>';
  }
  const link=(url,name)=>'<a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+esc(name)+' ↗</a>';
  async function render(host,focus){
    host.innerHTML='<section class="pl-view"><header class="pl-header"><div class="pl-kicker">运营商公开数据</div><h1>国际负荷曲线</h1><p>按市场和日期查看日内负荷，比较一周前同一天的峰谷，并下载带时区的原始数值。</p></header><div class="pl-main" aria-live="polite">正在读取运营商数据目录…</div></section>';
    const root=host.querySelector('.pl-main');let manifest;
    try{manifest=await read('manifest.json');}catch{root.innerHTML='数据目录暂时无法读取。<button class="pl-retry">重试</button>';root.querySelector('button').onclick=()=>render(host,focus);return;}
    if(!host.isConnected)return;
    const list=manifest.series;
    let meta=list.find(v=>v.id===focus)||list[0],day=meta.year+'-07-15',kind='mw',clock='market',compare=false,token=0;
    root.removeAttribute('aria-live');
    root.innerHTML='<div class="pl-sources" role="group" aria-label="选择运营商">'+list.map(x=>'<button type="button" data-market="'+x.id+'"><strong>'+esc(x.name)+'</strong><span>'+x.id.toUpperCase()+' · '+(x.step/60)+' 分钟</span></button>').join('')+'</div><div class="pl-controls"><label>市场日期<input type="date" data-load="day"></label><label>纵轴<select data-load="kind"><option value="mw">负荷（MW）</option><option value="index">当日峰值占比（%）</option></select></label><label>时间显示<select data-load="clock"><option value="market">市场当地时间</option><option value="utc">UTC</option></select></label><label class="pl-check"><input type="checkbox" data-load="compare">叠加上周同日</label></div><div class="pl-results" aria-live="polite"></div>';
    const date=root.querySelector('[data-load="day"]'),results=root.querySelector('.pl-results');date.value=day;
    function drawControls(){root.querySelectorAll('[data-market]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.market===meta.id)));date.min=meta.year+'-01-01';date.max=meta.year+'-12-31';}
    async function draw(){
      const current=++token;drawControls();results.innerHTML='<p class="pl-empty">正在读取所选日期…</p>';
      let rows,other=[],comparisonNote='';
      try{rows=await samples(meta,day);if(compare){const target=offsetDay(day,-7);if(target.slice(0,4)!==String(meta.year))comparisonNote='上周同日超出此年度样本。';else{other=await samples(meta,target);if(other.length!==rows.length){other=[];comparisonNote='两天时长因夏令时切换而不同，单独查看可保留重复或跳过的小时。';}}}}
      catch{if(current===token&&host.isConnected){results.innerHTML='<p class="pl-empty">所选月份暂时无法读取。 <button type="button" data-retry>重试</button></p>';results.querySelector('button').onclick=draw;}return;}
      if(current!==token||!host.isConnected)return;
      const zone=clock==='utc'?'UTC':meta.zone;const vals=rows.filter(x=>Number.isFinite(x.v));
      const peak=vals.reduce((a,b)=>!a||b.v>a.v?b:a,null),low=vals.reduce((a,b)=>!a||b.v<a.v?b:a,null);
      const stamp=t=>timeIn(t,zone);const month=meta.months.find(m=>m.id===day.slice(0,7));
      const kpi=(label,val,note)=>'<div><span>'+label+'</span><strong>'+val+'</strong><small>'+note+'</small></div>';
      const coverage=fmt(meta.count)+' 个有效观测'+(meta.missing?'，缺 '+fmt(meta.missing)+' 个':'，无缺测');
      results.innerHTML='<div class="pl-sheet"><div class="pl-charthead"><div><span>'+esc(meta.territory)+'</span><h2>'+day+' 日内负荷</h2></div><b>'+(kind==='mw'?'MW':'当日峰值 = 100%')+'</b></div><div class="pl-chart">'+svgChart(rows,other,kind,zone)+'</div><div class="pl-key"><span>所选日期</span>'+(other.length?'<span class="pl-last">'+offsetDay(day,-7)+' · 上周同日</span>':'')+'<small>'+esc(clock==='utc'?'横轴 UTC，所选日期仍按市场当地日划分':meta.id==='aemo'?'NEM 市场时间 AEST（UTC+10）':'市场当地时间 · '+meta.zone)+'</small></div>'+(comparisonNote?'<p class="pl-notice">'+comparisonNote+'</p>':'')+'<div class="pl-kpis">'+kpi('日内最高',fmt(peak?.v)+' <em>MW</em>',peak?stamp(peak.t):'缺测')+kpi('日内最低',fmt(low?.v)+' <em>MW</em>',low?stamp(low.t):'缺测')+kpi('峰谷差',fmt(peak&&low?peak.v-low.v:null)+' <em>MW</em>','按有效观测计算')+kpi('当日有效点',vals.length+' / '+rows.length,'每 '+meta.step/60+' 分钟')+'</div></div><div class="pl-bottom"><section><h3>数据口径</h3><p>'+esc(meta.basis)+'</p><dl><dt>发布机构</dt><dd>'+esc(meta.operator)+'</dd><dt>源表字段</dt><dd><code>'+esc(meta.field)+'</code></dd><dt>时间标记</dt><dd>'+esc(meta.stamp)+'</dd><dt>年度覆盖</dt><dd>'+meta.year+' 年，'+coverage+'</dd></dl><p class="pl-origin">'+link(meta.source,'运营商数据说明')+' · '+link(month.raw,'源文件')+(meta.licence?' · '+link(meta.licence,'数据使用说明'):'')+'</p><small>'+esc(meta.credit)+'</small></section><section><h3>数据下载</h3><p>CSV 保留 UTC、市场当地时间及偏移量、负荷（MW）和源字段。缺测值留空。</p><div class="pl-download"><button type="button" data-csv>下载当日 CSV ↓</button><a download href="'+base+esc(meta.download)+'">下载全年 CSV（ZIP）↓</a></div><details class="pl-table"><summary>查看当天 '+rows.length+' 个时点</summary><div><table><thead><tr><th>时间（'+(clock==='utc'?'UTC':'市场当地')+'）</th><th>负荷（MW）</th></tr></thead><tbody>'+rows.map(x=>'<tr><td>'+stamp(x.t)+'</td><td>'+fmt(x.v)+'</td></tr>').join('')+'</tbody></table></div></details></section></div>';
      results.querySelector('[data-csv]').onclick=()=>{
        const records=[['UTC','local_time_with_offset','demand_MW','source_field','operator']];
        rows.forEach(x=>{const [time,off='GMT']=timeIn(x.t,meta.zone).split(' ');let minutes=0;const m=/GMT([+-])(\d+)(?::(\d+))?/.exec(off);if(m)minutes=(m[1]==='-'?-1:1)*(Number(m[2])*60+Number(m[3]||0));const sign=minutes<0?'-':'+',a=Math.abs(minutes);const iso=dayIn(x.t,meta.zone)+'T'+time+':00'+sign+String(Math.floor(a/60)).padStart(2,'0')+':'+String(a%60).padStart(2,'0');records.push([new Date(x.t*1000).toISOString(),iso,x.v??'',meta.field,meta.id]);});
        const blob=new Blob(['\ufeff'+records.map(r=>r.join(',')).join('\r\n')+'\r\n'],{type:'text/csv;charset=utf-8'});const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=meta.id+'-'+day+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(u),3000);
      };
    }
    root.querySelector('.pl-sources').onclick=e=>{const b=e.target.closest('button[data-market]');if(!b)return;meta=list.find(s=>s.id===b.dataset.market);history.replaceState(null,'','#load/'+meta.id);draw();};
    root.querySelector('.pl-controls').onchange=e=>{const k=e.target.dataset.load;if(k==='day'){if(!date.value||!date.validity.valid){date.value=day;return;}day=date.value;}if(k==='clock')clock=e.target.value;if(k==='kind')kind=e.target.value;if(k==='compare')compare=e.target.checked;draw();};
    draw();
  }
  window.PublicLoad={render};
})();
