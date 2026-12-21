/* 国内外典型负荷、同窗回测和等电量移峰。仅加载站内聚合资料。 */
(function(root){
  'use strict';
  const C=['#076b66','#c15c23','#325fbb','#8659a0','#697a21'];
  const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmt=(v,d=1)=>Number.isFinite(v)?v.toLocaleString('zh-CN',{minimumFractionDigits:d,maximumFractionDigits:d}):'—';
  const sign=(v,d=1)=>(v>=.5*10**(-d)?'+':'')+fmt(Math.abs(v)<.5*10**(-d)?0:v,d);
  const clock=h=>String(h).padStart(2,'0')+':00';
  const M=()=>root.LoadMetrics;
  const kinds=['周一至周五','周六、周日'];
  const titleMonth=v=>v? v+' 月':'全年';
  const source=(url,label)=>/^https?:\/\//.test(url)?'<a rel="noopener noreferrer" href="'+esc(url)+'" target="_blank">'+esc(label)+' ↗</a>':esc(label);
  const opt=(v,s,c)=>'<option value="'+esc(v)+'"'+(v===c?' selected':'')+'>'+esc(s)+'</option>';
  const select=(tag,key,options)=>'<label>'+tag+'<select data-field="'+key+'">'+options+'</select></label>';
  const months=(v,n=12)=>Array.from({length:n+1},(_,i)=>opt(i,i?i+' 月':n===12?'全年':'全部月份',v)).join('');
  function table(headers,rows){
    return '<div class="lc-scroll"><table><thead><tr>'+headers.map(h=>'<th scope="col">'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+
      rows.map(row=>'<tr>'+row.map((v,i)=>i?'<td>'+esc(v)+'</td>':'<th scope="row">'+esc(v)+'</th>').join('')+'</tr>').join('')+'</tbody></table></div>';
  }
  function toCSV(rows){
    return '\ufeff'+rows.map(row=>row.map(v=>{
      const value=String(v??'');
      const str=typeof v==='number'?String(+v.toFixed(6)):/^[+-]\d+(?:\.\d+)?$/.test(value)?String(Number(value)):value.replace(/^[=+@-]/,x=>"'"+x);
      return '"'+str.replace(/"/g,'""')+'"';
    }).join(',')).join('\r\n');
  }
  function compare(r,m,k,scale){
    const {raw,count}=M().typical(r,m,k);
    const divisor=scale==='mean'?M().mean(raw):Math.max(...raw);
    const a=raw.map(x=>100*x/divisor);
    const p=M().indices(a);
    return {id:r.id,name:r.short,kind:r.kind,zone:r.zone,source:r.source,count,a,raw,...p};
  }
  function chart(lines,unit,heading,highlight=19){
    const W=940,H=288,L=53,R=25,T=31,B=34;
    const ys=lines.flatMap(s=>s.a);
    const max=Math.max(...ys),min=Math.min(...ys);
    const step=Math.max(.1,Math.ceil((max-min)/5/(max>1500?500:5))*(max>1500?500:5));
    const lo=Math.max(0,Math.floor((min-step*.3)/step)*step),hi=Math.max(lo+step,Math.ceil((max+step*.3)/step)*step);
    const X=h=>L+h*(W-L-R)/23,Y=v=>T+(hi-v)*(H-T-B)/(hi-lo);
    const legend=lines.map((s,i)=>'<span><i style="--ink:'+C[i]+'" class="'+(s.kind==='model'?'dash':'')+'"></i>'+esc(s.name)+'</span>').join('');
    let g='';
    for(const [l,r,b,col] of [[11,14,'午间','#f8ecd9'],[18,21,'晚峰','#e3f0ef']]){
      g+='<rect x="'+X(l-.42)+'" y="'+T+'" width="'+(X(r+.42)-X(l-.42))+'" height="'+(H-T-B)+'" fill="'+col+'"/><text x="'+X((l+r)/2)+'" y="19" text-anchor="middle">'+b+'</text>';
    }
    for(let v=lo;v<=hi+1e-7;v+=step){
      g+='<path d="M'+L+' '+Y(v)+'H'+(W-R)+'" stroke="#d9e3e6"/><text x="'+(L-8)+'" y="'+(Y(v)+4)+'" text-anchor="end">'+fmt(v,step>=1?0:1)+'</text>';
    }
    for(let h of [0,3,6,9,12,15,18,21,23])g+='<text x="'+X(h)+'" y="'+(H-8)+'" text-anchor="middle">'+clock(h)+'</text>';
    lines.forEach((s,i)=>{
      const points=s.a.map((v,h)=>X(h).toFixed(2)+','+Y(v).toFixed(2)).join(' ');
      g+='<polyline fill="none" stroke="'+C[i]+'" stroke-width="3" stroke-linejoin="round" '+(s.kind==='model'?'stroke-dasharray="7 4"':'')+' points="'+points+'"/>';
      s.a.forEach((v,h)=>{g+='<circle cx="'+X(h)+'" cy="'+Y(v)+'" r="'+(h===s.peak?4:2.2)+'" fill="'+C[i]+'" stroke="white" stroke-width="1"/>';});
    });
    for(let h=0;h<24;h++)g+='<g data-hour="'+h+'"><line x1="'+X(h)+'" x2="'+X(h)+'" y1="'+T+'" y2="'+(H-B)+'" stroke="#193f50" stroke-dasharray="3 3" opacity="'+(h===highlight?1:0)+'"/><rect x="'+X(h-.5)+'" width="'+(X(1)-X(0))+'" height="'+H+'" fill="transparent"/></g>';
    return '<figure><div class="lc-flex"><h3>'+esc(heading)+'</h3><small>'+esc(unit)+'</small></div><div class="lc-legend">'+legend+'</div>'+
      '<div class="lc-plot"><svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="'+esc(heading)+'">'+g+'</svg></div>'+
      '<div class="lc-tip"><label>读数 <input type="range" min="0" max="23" step="1" value="'+highlight+'" aria-label="查看小时"></label><div data-read></div></div></figure>';
  }
  function wireChart(box,lines){
    const bar=box.querySelector('figure input');
    if(!bar)return;
    const view=h=>{
      bar.value=h;
      box.querySelectorAll('[data-hour]').forEach(n=>n.firstChild.setAttribute('opacity',+n.dataset.hour===+h?'1':'0'));
      box.querySelector('[data-read]').innerHTML='<b>'+clock(h)+'</b>'+lines.map((s,i)=>'<span style="color:'+C[i]+'">'+esc(s.name)+' <b>'+fmt(s.a[h])+'</b></span>').join('');
    };
    bar.oninput=()=>view(+bar.value);
    box.querySelectorAll('[data-hour]').forEach(el=>{el.onpointerenter=el.onclick=()=>view(+el.dataset.hour)});
    view(+bar.value);
  }
  function credits(data,ids){
    const items=ids.map(id=>data.series.find(r=>r.id===id)).filter(Boolean);
    return [...new Set(items.map(x=>x.credit||data.domestic.credit))];
  }
  const kindName=r=>r.kind==='model'?'模型':r.kind==='local'?'本地':'运营商';
  const compareHeads=['地区','口径','天数','全天峰时','午间最低值','晚峰最高值','晚峰减午谷','三小时最大变化','日负荷率'];
  function auditInfo(data,rows){
    const cn=data.domestic,all=data.series.filter(x=>x.kind==='grid');
    return '<details><summary>数据来源与时段核验 · '+all.length+' 个电网中 '+all.filter(r=>r.audit.missing).length+' 个存在缺测</summary>'+
      '<p>境外电网按运营商时区或市场时标汇总。澳大利亚采用固定东部标准时间。先按绝对时刻取完整小时的平均值，再剔除不足 24 点、重复小时或发生夏令时转换的日期。原始缺点数与剔除小时数含义不同。</p>'+
      table(['电网','时区','采样（分）','原始缺点','完整小时','调时日','缺测日','入选日'],all.map(r=>[r.short,r.zone,r.step/60,r.audit.missing,r.audit.valid,r.audit.dst.length,r.audit.gaps.length,r.audit.full]))+
      '<p>'+source(cn.source,'CEpower 五省区模型原表')+' · '+esc(cn.credit)+'。仅汇总五省区归一化曲线。情景目录标为 2025，表内从 2024-01-01 到 2024-12-30，含 2 月 29 日。按表内日历分组，不据此还原实际规模。</p>'+
      rows.filter(r=>r.kind==='grid').map(r=>'<p>'+source(r.source,r.name)+'　'+esc(r.zone)+'　'+esc(data.series.find(v=>v.id===r.id).basis)+'</p>').join('')+
      credits(data,rows.map(x=>x.id)).map(t=>'<p>'+esc(t)+'</p>').join('')+
      '<p>比较的是筛选后各完整日逐小时均值形成的典型曲线。先求均值再找极值。午间取 11、12、13、14 时，晚峰取 18、19、20、21 时的小时起点。三小时变化在终点为 16 至 22 时的窗口内取最大值。并列保留最早时点。日负荷率为日均值除以日峰值。</p></details>';
  }
  function compareView(data,s,list){
    const rows=s.ids.map(id=>compare(list.find(d=>d.id===id),s.mo,s.kind,s.norm));
    const desc=titleMonth(s.mo)+' · '+(kinds[s.kind]||'全部日期'), unit=s.norm==='mean'?'日均值 = 100':'日峰值 = 100';
    const htmlRows=rows.map(r=>[r.name,kindName(r),r.count,clock(r.peak),clock(r.noon)+' / '+fmt(r.a[r.noon]),clock(r.night)+' / '+fmt(r.a[r.night]),sign(r.delta),r.end-3+'—'+r.end+' 时 / '+sign(r.ramp),fmt(r.rate)+'%']);
    const hints=rows.map((r,i)=>'<article style="--ink:'+C[i]+'"><small>'+esc(r.name)+' · '+kindName(r)+'</small><strong>'+clock(r.peak)+'</strong><span>全天峰时　晚峰 '+clock(r.night)+'</span><span>晚峰减午谷 '+sign(r.delta)+' 点</span></article>').join('');
    const header='<div class="lc-fields">'+select('月份','mo',months(s.mo))+select('日型','kind',[-1,0,1].map(k=>opt(k,kinds[k]||'全部日期',s.kind)).join(''))+
      select('标准化','norm',opt('peak','各自日峰 = 100',s.norm)+opt('mean','各自日均 = 100',s.norm))+'</div>'+
      '<div class="lc-picker">'+s.ids.map((id,i)=>select('曲线 '+(i+1),'id'+i,list.map(r=>opt(r.id,r.short+' · '+kindName(r),id)).join(''))).join('')+'<button data-do="more" '+(rows.length>=5?'disabled':'')+'>＋ 添加</button><button data-do="less" '+(rows.length<=1?'disabled':'')+'>减一条</button></div>'+
      '<div class="lc-presets"><button data-do="world">广东、加州和德国</button><button data-do="five">南方五省区</button><button data-do="pacific">东京、加州和澳大利亚新州</button></div>';
    const foot='各地按本地钟点对照。虚线为五省区模型，实线为运营商或本地输入。境外选取 2025 年数据，五省区采用 CEpower 2025 情景，原表标注 2024 年 1 月 1 日至 12 月 30 日，仅比较形状。';
    const details='<div class="lc-cards" style="--n:'+rows.length+'">'+hints+'</div>'+
      (root.LabSelections?.load(rows,desc,unit,foot,clock,kindName)||'')+
      chart(rows,unit,desc+' · 典型日负荷')+
      '<p class="lc-note">'+foot+' 未剔除法定节假日，南北半球同月季节不同。</p>'+
      table(compareHeads,htmlRows)+
      '<p>午间取 11—14 时，晚峰取 18—21 时，均按小时起点。三小时变化取终点在 16—22 时的最大值，差值均为指数点。判断消纳空间还需风光出力、系统最小出力及外送条件。</p>'+
      (rows.some(r=>r.kind==='local')?'<p class="lc-note">本地输入按文件日期和时标处理。单列 24 点独立作为典型日，不按月份、日型重复取样。</p>':'')+
      '<details><summary>查看 24 小时读数与原始量纲</summary>'+table(['小时',...rows.map(r=>r.name+(r.kind==='model'?' · 标幺':' · MW'))],Array.from({length:24},(_,h)=>[clock(h),...rows.map(r=>fmt(r.raw[h],r.kind==='model'?4:1))]))+'</details>'+
      auditInfo(data,rows);
    const csv=[['典型日负荷曲线',desc,unit],['说明',foot],
      ['地区','口径','天数','全天峰时','午谷时刻','午谷指数','晚峰时刻','晚峰指数','晚峰减午谷（点）','爬坡起点','爬坡终点','三小时最大变化（点）','日负荷率（%）'],
      ...rows.map(r=>[r.name,kindName(r),r.count,clock(r.peak),clock(r.noon),r.a[r.noon],clock(r.night),r.a[r.night],r.delta,clock(r.end-3),clock(r.end),r.ramp,r.rate]),['地区','样本类型','时区或原表时标','小时','原始均值','量纲','归一化指数','完整日数','来源']];
    for(const r of rows)for(let h=0;h<24;h++)csv.push([r.name,kindName(r),r.zone,clock(h),r.raw[h],r.kind==='model'?'标幺':'MW',r.a[h],r.count,r.source]);
    csv.push(['时段核验','有效小时','原始缺点','缺测日','夏令时切换日（小时数）']);
    for(const d of data.series.filter(v=>v.kind==='grid'))csv.push([d.short,d.audit.valid,d.audit.missing,d.audit.gaps.join(' / '),d.audit.dst.map(v=>v.join(' ')).join(' / ')]);
    csv.push(...credits(data,s.ids).map(t=>['来源与许可',t]));
    return {controls:header,html:details,lines:rows,csv,title:'典型日负荷对比'};
  }
  function testView(data,s){
    const test=data.test;
    const dates=test.dates.filter(d=>!s.trialMonth||Number(d.slice(5,7))===s.trialMonth);
    if(!dates.length)return {controls:'',html:'<p>没有可共同检验的完整样本，暂不报告预测误差。</p>',lines:[],csv:[],title:'逐时回测'};
    if(!dates.includes(s.day))s.day=dates[0];
    const trials=Object.keys(test.regions).map(id=>({...M().runs(test,id,s.trialMonth),id,name:data.series.find(r=>r.id===id).short}));
    const counts=trials[0].week.n;
    const labels=['电网','有效小时','上周 MAE · MW','中位数 MAE · MW','上周 WAPE','中位数 WAPE','中位数相对上周','晚峰 WAPE · 上周 / 中位数'];
    const summary=trials.map(p=>[p.name,p.week.n,fmt(p.week.mae),fmt(p.med.mae),fmt(p.week.wape,2)+'%',fmt(p.med.wape,2)+'%',sign(p.med.wape-p.week.wape,2)+' 个百分点',fmt(p.nightWeek.wape,2)+'% / '+fmt(p.nightMed.wape,2)+'%']);
    const availability='起始历史窗 '+test.train+' 至 2025-12-31，检验期 '+test.start+' 至 '+test.end+'。按日向前滚动，每次只读取目标日之前的四个相同星期几。模型不拟合参数。';
    const cards=trials.map((p,i)=>{
      const delta=p.med.wape-p.week.wape;
      return '<article style="--ink:'+C[i]+'"><small>'+p.name+' · '+dates.length+' 天</small><strong>'+fmt(Math.min(p.week.wape,p.med.wape),2)+'%</strong><span>'+(Math.abs(delta)<.005?'两种方法误差相近':(delta<0?'同类日中位数':'上周同小时')+'误差低 '+fmt(Math.abs(delta),2)+' 个百分点')+'</span></article>';
    }).join('');
    const picked=trials.find(p=>p.id===s.grid), current=picked.rows.filter(r=>r.day===s.day);
    const lines=[['实测','observed'],['上周同小时','week'],['近四周同类日中位数','med']].map(([name,k])=>({name,a:current.map(r=>r[k])}));
    const controls='<div class="lc-fields">'+select('检验月份','trialMonth',months(s.trialMonth,11))+select('查看电网','grid',trials.map(r=>opt(r.id,r.name,s.grid)).join(''))+
      select('查看日期','day',dates.map(d=>opt(d,d,s.day)).join(''))+'</div>';
    const raw=data.series.find(v=>v.id===s.grid),a=raw.testAudit;
    const sampleSources='来源为 CAISO 与德国联邦网络局 SMARD。各地区剔除调时日及历史样本不齐的日期后取交集。';
    const html='<div class="lc-cards" style="--n:2">'+cards+'</div>'+table(labels,summary)+
      '<p class="lc-note">所选月份两地共同检验 '+fmt(counts,0)+' 小时。MAE 为平均绝对误差。WAPE 为绝对误差之和除以实际负荷之和，越低越好。差值按未舍入数据计算。晚峰仅计 18 至 21 时，境外结果不代表广东精度。</p>'+
      chart(lines,'小时平均功率 · MW',picked.name+' · '+s.day+' 回放')+
      '<p>'+availability+' '+sampleSources+' 当天所用历史日为 '+[7,14,21,28].map(n=>M().shift(s.day,-n)).join('、')+'。</p>'+
      '<details><summary>逐小时核对预测和实测</summary>'+table(['时刻','实测 MW','前 7 日','前 14 日','前 21 日','前 28 日','四周中位数'],current.map(r=>[clock(r.h),fmt(r.observed),...r.pool.map(v=>fmt(v)),fmt(r.med)]))+'</details>'+
      '<details><summary>样本、统计口径和剔除日期 · 全检验期剔除 '+test.skipped.length+' 天</summary>'+
      '<p>'+source(raw.source,raw.short)+' · '+esc(raw.zone)+' · 原始采样间隔 '+raw.step/60+' 分钟。'+esc(raw.basis)+'</p>'+
      '<p>检验期原始缺点 '+a.missing+' 个。调时日包括 '+a.dst.map(v=>v[0]+'（'+v[1]+' 小时）').join('、')+'。任一地区的目标日或四个历史日有缺时或重复小时，两地同时排除该检验日。未调整节假日、天气与电价。</p>'+
      table(['排除检验日','不满足完整 24 小时的样本'],test.skipped.map(([d,l])=>[d,l.map(v=>v.replace('smard','德国').replace('caiso','加州')).join('、')]))+'</details>';
    const csv=[['滚动检验',availability],['口径','仅选择共同有效日。上周为前7日同小时。中位数使用前7、14、21、28日的同小时。'],
      ['电网','有效小时','上周 MAE（MW）','中位数 MAE（MW）','上周 WAPE（%）','中位数 WAPE（%）','中位数与上周之差（百分点）','晚峰上周 WAPE（%）','晚峰中位数 WAPE（%）'],
      ...trials.map(p=>[p.name,p.week.n,p.week.mae,p.med.mae,p.week.wape,p.med.wape,p.med.wape-p.week.wape,p.nightWeek.wape,p.nightMed.wape]),
      ['电网','日期','小时起点','实测 MW','前 7 日 MW','前 14 日 MW','前 21 日 MW','前 28 日 MW','中位数 MW','上周绝对误差 MW','中位数绝对误差 MW']];
    for(const p of trials)for(const r of p.rows)csv.push([p.name,r.day,clock(r.h),r.observed,...r.pool,r.med,Math.abs(r.observed-r.week),Math.abs(r.observed-r.med)]);
    csv.push(['全检验期排除日','原因'],...test.skipped.map(([d,l])=>[d,l.join(' / ')]),['地区','时区','来源月份','原始链接']);
    for(const d of data.series.filter(v=>v.links))for(const [month,url] of d.links)csv.push([d.short,d.zone,month,url]);
    csv.push(...credits(data,Object.keys(test.regions)).map(t=>['来源与许可',t]));
    return {controls,html,lines,csv,title:'逐时负荷滚动回测'};
  }
  function evView(data,s,list){
    const src=list.find(r=>r.id===s.ev), r=compare(src,s.mo,s.kind,'peak');
    const choices=[['noon','午间均摊'],['midnight','零点集中'],['stagger','凌晨分散']];
    const controls='<div class="lc-fields">'+select('基准曲线','ev',list.map(x=>opt(x.id,x.short+' · '+kindName(x),s.ev)).join(''))+
      select('月份','mo',months(s.mo))+select('日型','kind',[-1,0,1].map(k=>opt(k,kinds[k]||'全部日期',s.kind)).join(''))+
      select('每小时新增充电','evSize',[1,2,4,6,8,10,15].map(n=>opt(n,n+' MW',s.evSize)).join(''))+
      select('移出比例','pct',[0,10,20,30,40,50,60,70,80,90,100].map(n=>opt(n,n+'%',s.pct)).join(''))+
      select('图示方案','mode',choices.map(([v,n])=>opt(v,n,s.mode)).join(''))+'</div>';
    const x=M().charge(r.a,s.pct,s.mode,s.evSize);
    const lines=[{name:'原有负荷',a:r.a},{name:'新增充电，未移峰',a:x.before},{name:choices.find(a=>a[0]===s.mode)[1],a:x.after}];
    const all=[lines[1],...choices.map(([k,name])=>({name,a:M().charge(r.a,s.pct,k,s.evSize).after}))];
    const peak=a=>Math.max(...a),night=a=>peak(a.slice(18,22)),diff=night(x.after)-night(x.before);
    const header=['充电方案','全天最高','最高时刻','晚峰最高','午间均值','零点负荷','3 小时最大变化','较未移峰的全天峰差'];
    const rows=all.map(({name,a})=>{
      const p=M().indices(a);
      return [name,fmt(a[p.peak]),clock(p.peak),fmt(a[p.night]),fmt(M().mean(a.slice(11,15))),fmt(a[0]),sign(p.ramp),sign(peak(a)-peak(x.before))];
    });
    const text='各地曲线等比例缩放至日峰 100 MW，仅作示例。假设 18 至 21 时每小时新增 '+s.evSize+' MW 可调充电负荷，四小时合计 '+(4*s.evSize)+' MWh。将其中 '+s.pct+'% 移至 11 至 14 时、零点一小时或 0 至 3 时。各方案充电电量相等，不含放电。';
    const html='<p class="lc-note">'+text+'</p><div class="lc-cards" style="--n:3">'+
      [['晚峰变化',sign(diff)+' MW','相对未移峰'],['全天峰值变化',sign(peak(x.after)-peak(x.before))+' MW','峰时 '+clock(M().indices(x.after).peak)],['转移电量',fmt(x.moved)+' MWh','各方案新增电量均为 '+4*s.evSize+' MWh']].map(([l,v,u],i)=>'<article style="--ink:'+C[i]+'"><small>'+l+'</small><strong>'+v+'</strong><span>'+u+'</span></article>').join('')+'</div>'+
      chart(lines,'示例功率 · MW',r.name+' · '+titleMonth(s.mo)+'充电移峰试算')+table(header,rows)+
      '<p>同样转移 '+fmt(x.moved)+' MWh，零点集中启动时该小时负荷比凌晨分散启动高 '+fmt(x.moved*.75)+' MW。需核对车辆在场率、充电功率和设备余量。午间负荷增加不代表新能源消纳等量增加。</p>'+
      '<details><summary>试点对象、对照设计及两项实证研究</summary>'+
      '<p>'+source('https://gbdy.ndrc.gov.cn/gbdyzcjd/202409/t20240910_1392928.html','发改办能源〔2024〕718号')+' 面向车网互动规模化应用试点地区，区分全部充电和私人桩充电。这里的移峰比例是试算值，不等同于政策中的低谷电量占比。具体分时价格需另核实所在地、用户类别和生效日期。</p>'+
      '<p>选择有分时记录、能控制充电起止时刻的同类站点。在相似季节、日型、气温和服务车辆结构下，比较试点与未试点站的实施前后变化。先核对前期走势，再比较晚峰、全天最高和充电完成率。最低需要站点逐时功率、电量、执行电价、车辆接入和离开时间、可用桩数及功率上限。</p>'+
      '<p>'+source('https://www.aeaweb.org/articles?id=10.1257/pol.20230653','Bailey 等，2025，充电时段激励现场实验')+' 通过现场干预区分价格激励和信息提示。应跟踪激励退出后的响应变化，不能用短期效果推算全年。</p>'+
      '<p>'+source('https://www.aeaweb.org/articles?id=10.1257/aeri.20240476','Bailey 等，2025，分时定价与有序充电实验')+' 比较分时价格与集中管理。统一起充可能造成新的同时高峰，研究结论不能直接给出广东调节规模。</p></details>';
    const csv=[['充电移峰',r.name,kindName(r),titleMonth(s.mo),kinds[s.kind]||'全部日期',src.source],['假设',text],header,...rows,['小时起点','基准 MW',...all.map(x=>x.name+' MW')]];
    x.after.forEach((v,h)=>csv.push([clock(h),r.a[h],...all.map(z=>z.a[h])]));
    csv.push(...credits(data,[s.ev]).map(t=>['来源与许可',t]));
    return {controls,html,lines,csv,title:'充电移峰情景'};
  }
  async function render(host,given){
    host.innerHTML='<p role="status">正在核对曲线与时段…</p>';
    try{
      let data=given;
      if(!data){
        const r=await fetch('./data/forecast/load-study.json');
        if(!r.ok)throw Error('暂时无法读取负荷对比资料。');
        data=await r.json();
      }
      const s={tab:'compare',ids:['gd','caiso','smard'],mo:7,kind:0,norm:'peak',trialMonth:0,grid:'caiso',day:'2026-07-15',ev:'gd',pct:50,evSize:2,mode:'noon'};
      const presets={world:['gd','caiso','smard'],five:['gd','gx','yn','gz','hi'],pacific:['tepco','caiso','aemo']};
      let local=null,current=null,version=0;
      host.innerHTML='<div class="lc"><div class="lc-head"><div><small>能源电力供需实验室　 /　负荷研究</small><h2>国内外典型电力系统负荷对比</h2></div>'+
        (given?'':'<div><a href="#load/match">风光消纳与源荷匹配 →</a>　<a href="#tools/load-balance">同期出力校核 →</a></div>')+'</div>'+
        '<div class="lc-tools"><div class="lc-tabs" role="group" aria-label="分析内容"><button data-tab="compare">日内对比</button><button data-tab="test">逐时回测</button><button data-tab="ev">充电移峰</button></div>'+
        '<div><button data-do="csv" class="lc-primary">导出测算表</button> <button data-do="print">打印</button></div></div>'+
        '<div class="lc-local"><details><summary>导入本地负荷 · 仅在本页计算</summary><p>支持单列 24 或 8760 个 MW 值，或按本地整点连续记录的两列 CSV，如 2025-07-01 00:00,32100。单列 8760 点按 2025 年日历分组，24 点仅作单日对照。文件不上传，离开页面即清除。</p><input type="file" accept=".csv,.txt,.tsv" aria-label="本地逐时负荷"></details><button data-do="clear" hidden>清除本地数据</button></div>'+
        '<p role="alert" hidden></p><div class="lc-controls"></div><div class="lc-panel"></div><div class="lc-bottom"></div></div>';
      const box=host.querySelector('.lc'), get=q=>box.querySelector(q);
      const error=get('[role=alert]'), panel=get('.lc-panel'), file=get('[type=file]');
      const tabs={compare:compareView,test:testView,ev:evView};
      function draw(){
        const list=local?[local,...data.series]:data.series;
        box.querySelectorAll('[data-tab]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.tab===s.tab)));
        get('.lc-local').hidden=s.tab==='test';
        get('[data-do=clear]').hidden=!local;
        get('[data-do=clear]').textContent=local?'清除本地数据（'+local.days+' 天）':'清除本地数据';
        error.hidden=true;
        current=null;
        try{
          current=tabs[s.tab](data,s,list);
          get('.lc-head h2').textContent=s.tab==='compare'?'国内外典型电力系统负荷对比':current.title;
          get('.lc-controls').innerHTML=current.controls;
          panel.innerHTML=current.html;
          wireChart(box,current.lines);
          get('.lc-bottom').textContent=s.tab==='test'?'加州与德国 · 同一留出期滚动对照，逐小时数据见测算表。':
            (s.tab==='ev'?'等电量试算 · 未核实充电设施约束。':'按本地钟点比较 · 五省区曲线为模型输入，不能代表实际调度负荷。');
          const refs=credits(data,s.tab==='test'?Object.keys(data.test.regions):s.tab==='ev'?[s.ev]:s.ids);
          if(refs.length)get('.lc-bottom').innerHTML+='<div class="lc-refs">'+refs.map(esc).join('<br>')+'</div>';
        } catch(e){
          panel.replaceChildren();
          get('.lc-bottom').textContent='';
          error.textContent=e.message;error.hidden=false;
        }
        get('[data-do=csv]').disabled=!current?.csv.length;
        get('[data-do=print]').disabled=!current;
      }
      box.addEventListener('change',e=>{
        const k=e.target.dataset.field;
        if(!k)return;
        const v=e.target.value;
        if(k.startsWith('id')){
          const i=+k.slice(2), j=s.ids.indexOf(v);
          if(j!==-1)s.ids[j]=s.ids[i];
          s.ids[i]=v;
        }else s[k]=typeof s[k]==='number'?Number(v):v;
        draw();
        get('[data-field="'+k+'"]')?.focus({preventScroll:true});
      });
      box.addEventListener('click',e=>{
        const b=e.target.closest('button');
        if(!b)return;
        const k=b.dataset.do;
        if(b.dataset.tab)s.tab=b.dataset.tab;
        else if(presets[k])s.ids=presets[k].slice();
        else if(k==='more'&&s.ids.length<5)s.ids.push(data.series.find(x=>!s.ids.includes(x.id)).id);
        else if(k==='less'&&s.ids.length>1)s.ids.pop();
        else if(k==='clear'){
          ++version;file.value='';local=null;
          s.ids=s.ids.filter(id=>id!=='local');
          if(!s.ids.length)s.ids=['gd'];
          if(s.ev==='local')s.ev='gd';
        }else if(k==='print'&&current){root.print();return}
        else if(k==='csv'&&current){
          const url=URL.createObjectURL(new Blob([toCSV(current.csv)],{type:'text/csv;charset=utf-8'}));
          const a=document.createElement('a');a.href=url;a.download=current.title+'.csv';document.body.append(a);
          a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1200);return;
        }
        draw();
      });
      file.onchange=async()=>{
        const f=file.files[0];if(!f)return;
        const v=++version;
        try {
          if(f.size>2e6)throw Error('文件过大，请只保留日期时间和负荷两列。');
          const parsed=M().parseLocal(await f.text());
          if(v!==version||!host.isConnected)return;
          const rows=parsed.values,groups=new Map();
          for(let i=0;i<rows.length;i+=24){
            const p=rows[i], wd=new Date(p.ts*1000).getUTCDay(),kind=+(wd===0||wd===6),id=p.month+'-'+kind;
            if(!groups.has(id))groups.set(id,[p.month,kind,0,Array(24).fill(0)]);
            const group=groups.get(id);group[2]++;
            for(let n=0;n<24;n++)group[3][n]+=rows[i+n].mw;
          }
          const profiles=Array.from(groups.values(),([month,k,count,sum])=>[month,k,count,sum.map(x=>x/count)]);
          local={name:'本地输入',short:'本地输入',id:'local',kind:'local',zone:'文件时标',days:rows.length/24,profiles,source:'本地文件，未上传',
            local:rows.length===24?rows.map(r=>r.mw):null};
          s.ids=['local',...s.ids.filter(id=>id!=='local')].slice(0,5);s.ev='local';
          s.mo=rows.length===24?s.mo:rows[0].month;s.kind=-1;
          get('.lc-local details').open=false;draw();
        }catch(e){
          if(v!==version)return;
          file.value='';
          error.textContent='当前文件未载入，原有选择不变。'+e.message;error.hidden=false;
        }
      };
      draw();
    }catch(e){host.innerHTML='<p role="alert">'+esc(e.message)+'</p>'}
  }
  root.LoadStudy={render,compare,toCSV,compareView,testView,evView};
})(window);
