/* 快速试算只读当前台账。未公布月份由原滚动模型测算，参数与正式研究方案相互独立。 */
(function(root){
'use strict';
const ui=root.LabStudio;
if(!ui)return;
const {$,$$,esc,num,sign,icon,link,saveButton,quiet}=ui;
const methods={normal:'趋势与常年气温',trend:'近六期趋势',base:'上年同期基数'};
const prefs={south:'sum',method:'normal',delta:0,view:'graph'};
const fmt=t=>t.slice(0,4)+' 年 '+(+t.slice(-2))+' 月';
const label=t=>t.slice(0,4)+' 年 '+(t.endsWith('-02')?'1—2':+t.slice(-2))+' 月';
const region=k=>k==='sum'?'五省区合计':root.MonthlyRegister.names[k];
const pp=v=>sign(v,1)+' 个百分点';
const change=v=>v===0?'与基准持平':'较基准 '+sign(v,2);
const pct=(v,prior)=>prior>0?sign(100*(v/prior-1),2)+'%':'—';
const unit=' 亿千瓦时';
const attrs=(key,value,on)=>`type="button" data-lt-${key}="${value}" aria-pressed="${on}"`;
function forecastItem(reg,p,ref,version,method,delta,hasLocal){
 const year=+p.asOf.slice(0,4);
 const adj=(delta===0?'不调整':pp(delta));
 const url=reg.areas[p.id==='sum'?'gd':p.id].map.get(p.asOf)?.origin;
 const sources=[{title:'月度资料版本与核对',url:'#load/updates',date:version},{title:'滚动预测方法与历史回测',url:p.id==='cn'?'#load/national':'#load/monthly'}];
 if(!hasLocal&&p.id!=='sum'&&/^https?:\/\/[^\s]+$/.test(url))sources.unshift({title:region(p.id)+'用电实绩',url});
 const note='实绩截至 '+fmt(p.asOf)+'，采用'+methods[method]+'。基准为同一方法、增速不调整的结果。'+(hasLocal?'台账含本地补录，请核对资料版本。':'')+(p.missing.length?'部分气温或日历资料不全，模型未作对应修正。':'')+'仅供情景研究。';
 return {key:['forecast',version,p.asOf,p.id,method,delta,p.future.toFixed(4),p.current.toFixed(4)].join(':'),kind:'滚动预测 · 情景试算',title:region(p.id)+'用电量试算',
 summary:`未公布期的趋势增速${delta===0?'保持基准':'调整 '+adj}，${year+1} 年预计用电量 ${num(p.future,2)} 亿千瓦时，${change(p.future-ref.future)}${delta?unit:''}。`,
 stats:[['累计实绩',num(p.ytd,2),fmt(p.asOf)+'止'],[year+' 年'+(p.asOf.endsWith('12')?'实绩':'预计'),num(p.current,2),'同比 '+pct(p.current,p.prior)],[year+1+' 年预计',num(p.future,2),'同比 '+pct(p.future,p.current)],[year+1+' 年基准',num(ref.future,2),'亿千瓦时']],note:'电量单位为亿千瓦时。'+note,sources};
}
function wireOriginal(host){
 for(const plot of $$('.rr-plot',host)){
  const rows=$$('tbody tr',plot.nextElementSibling||plot);
  if(!rows.length)continue;
  const marks=$$('circle',plot);
  if(marks.length!==rows.length*2)continue;
  const focus=i=>{
   rows.forEach((r,j)=>r.classList.toggle('lt-mark',i===j));
   marks.forEach((m,j)=>m.setAttribute('r',j%rows.length===i?'6.5':'4'));
  };
  function locate(i){
   focus(i);rows[i].tabIndex=-1;
   rows[i].focus({preventScroll:true});rows[i].scrollIntoView({block:'center',behavior:quiet()?'instant':'smooth'});
  }
  marks.forEach((el,i)=>{
   const j=i%rows.length;
   el.addEventListener('pointerenter',()=>focus(j));
   el.addEventListener('click',()=>locate(j));
   el.setAttribute('role','button');el.setAttribute('tabindex','0');
   el.setAttribute('aria-label',el.textContent+'，定位明细');
   el.addEventListener('keydown',e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();locate(j)}});
  });
  rows.forEach((row,i)=>row.addEventListener('pointerenter',()=>focus(i)));
  $('figcaption',plot)?.insertAdjacentHTML('beforeend','　·　选择数据点定位表格');
  $('svg',plot)?.setAttribute('role','group');
 }
}
function mount(host,reg,section,version,hasLocal){
 wireOriginal(host);
 if(section!=='monthly'&&section!=='national')return;
 const R=root.MonthlyRegister,F=root.RollingForecast;
 let id=section==='national'?'cn':prefs.south;
 let current,baseline,index=0,signature='';
 const el=document.createElement('section');
 el.className='lt-wrap';el.setAttribute('aria-label','用电量快速试算');
 const q=s=>$(s,el),qa=s=>$$(s,el);
 const place=host.querySelector('.rr');
 if(!place)return;
 function controls(){
  const areas=['cn','sum',...R.provinces];
  const folded=prefs.expanded!==true&&matchMedia('(max-width:800px)').matches;
  el.classList.toggle('lt-collapsed',folded);
  el.innerHTML=`<div class="lt-top"><button type="button" class="lt-mobile" aria-controls="lt-body" data-lt-open aria-expanded="${!folded}">${icon('graph')} <b>快速试算</b><span>调整增速、对照全年电量</span>${icon('down')}</button><div><h2>快速试算</h2><span>单独调整假设，原研究方案保持不变</span></div>
   <button type="button" class="ls-link" data-lt-detail>进入详细测算 ${icon('down')}</button></div>
  <div class="lt-body" id="lt-body">
   <div class="lt-side">
    <div class="lt-title"><h3>情景设置</h3><button type="button" class="ls-link" data-lt-reset>${icon('undo')}恢复默认</button></div>
    <div class="lt-field"><h4>地区</h4><div class="lt-areas" role="group" aria-label="试算地区">${areas.map(k=>`<button ${attrs('region',k,k===id)}>${region(k)}</button>`).join('')}</div></div>
    <div class="lt-field"><h4>预测方法</h4><div class="lt-ways">${Object.entries(methods).map(([k,v])=>`<label><input name="lt-m" type="radio" value="${k}" ${prefs.method===k?'checked':''}>${v}</label>`).join('')}</div></div>
    <div class="lt-field"><div class="lt-title"><h4>趋势增速调整</h4><button type="button" class="ls-link" data-lt-zero>归零</button></div>
     <div class="lt-step"><button type="button" aria-label="下调 0.1 个百分点" data-lt-step="-1">−</button>
      <div><output for="lt-amend"></output><span>个百分点</span></div><button type="button" aria-label="上调 0.1 个百分点" data-lt-step="1">＋</button></div>
     <input type="range" id="lt-amend" min="-3" max="3" step="0.1" value="${prefs.delta}" aria-label="试算调整幅度，单位为百分点"><div class="lt-ticks"><span>−3.0</span><span>0</span><span>+3.0</span></div>
    </div><div class="lt-why"></div>
   </div>
   <div class="lt-out">
    <div class="lt-title"><div><h3 data-lt-name></h3><span>亿千瓦时</span></div><div data-lt-save></div></div>
    <div class="lt-totals" aria-live="polite"></div>
    <div class="lt-title lt-charthead"><h4>后续各期用电量</h4><div class="lt-tabs"><button ${attrs('view','graph',prefs.view==='graph')}>趋势</button><button ${attrs('view','rows',prefs.view==='rows')}>明细</button></div></div>
    <div class="lt-graph"></div><div class="lt-ledger" hidden></div>
    <div class="lt-source"></div>
   </div>
  </div><div class="lt-top lt-deeper"><h2>详细测算与回测</h2><span>可叠加气象、项目因素，管理研究方案</span></div>`;
 }
 function active(i,follow=false){
  const rows=current?.rows;
  if(!rows?.length)return;
  index=Math.min(rows.length-1,Math.max(0,i));
  const row=rows[index],ref=baseline.rows[index],paired=R.pair(row.ym);
  const n=paired?2:1;
  const text=`<b>${label(row.ym)}${paired?'合计':''}</b><span>试算 <b>${num(row.value,2)}</b></span><span>同期基数 ${num(row.base,2)}</span><span>较基准 ${sign(row.value-ref.value,2)}</span>`;
  q('.lt-read').innerHTML=text;
  qa('[data-lt-p]').forEach((m,k)=>{
   m.setAttribute('aria-pressed',String(k===index));
   m.tabIndex=k===index?0:-1;
   if(follow&&k===index)m.focus({preventScroll:true});
  });
  qa('[data-lt-row]').forEach((r,k)=>r.classList.toggle('lt-mark',k===index));
  q('.lt-stamp').textContent=paired?'图中为月均 '+num(row.value/n,2)+'，明细为两月合计。':row.source+'。1—2 月合并发布，图中按月均值展示。';
 }
 function plot(){
  const rows=current.rows;
  const width=Math.max(540,rows.length*52+70);
  const height=213,left=66,right=width-24;
  const series=[rows.map(r=>r.base),baseline.rows.map(r=>r.value),rows.map(r=>r.value)].map(xs=>xs.map((v,i)=>v/(R.pair(rows[i].ym)?2:1)));
  const all=series.flat(),lo=Math.min(...all),hi=Math.max(...all);
  const pad=Math.max((hi-lo)*.14,hi*.02),bottom=lo-pad,top=hi+pad;
  const x=k=>left+(right-left)*k/(rows.length-1),y=v=>12+(top-v)/(top-bottom)*(height-64);
  const line=a=>a.map((v,k)=>x(k)+','+y(v)).join(' ');
  const ticks=Array.from({length:5},(_,i)=>bottom+(top-bottom)*i/4);
  const split=rows.findIndex((r,i)=>i&&r.ym.slice(0,4)!==rows[0].ym.slice(0,4));
  const labelX=(r,i)=>R.pair(r.ym)?'1–2月':+r.ym.slice(-2)+'月';
  const svg=`<svg viewBox="0 0 ${width} ${height}" role="group" aria-label="逐期试算图，用方向键选择统计期" style="min-width:${width}px">
   <defs><linearGradient id="lt-fade" x1="0" y1="0" x2="0" y2="1"><stop stop-color="var(--accent)" stop-opacity=".15"/><stop offset="1" stop-color="var(--accent)" stop-opacity=".01"/></linearGradient></defs>
   ${ticks.map(v=>`<path d="M${left-5} ${y(v)}H${right+10}" stroke="var(--edge)"/><text x="${left-11}" y="${y(v)+4}" text-anchor="end">${num(v,0)}</text>`).join('')}
   ${split>0?`<path d="M${(x(split-1)+x(split))/2} 8V${height-34}" stroke="var(--dash)" stroke-dasharray="3 4"/>`:''}
   <polygon points="${left},${height-52} ${line(series[2])} ${right},${height-52}" fill="url(#lt-fade)"/>
   ${series.map((a,i)=>i!==1||prefs.delta?`<polyline points="${line(a)}" fill="none" class="lt-s${i}" stroke-linejoin="round" stroke-linecap="round"/>`:'').join('')}
   ${rows.map((r,i)=>{
    const mid=x(i),v=y(series[2][i]),dx=(right-left)/(rows.length-1)/2;
    return `<g role="button" data-lt-p="${i}" aria-label="${label(r.ym)}试算 ${num(r.value,2)} 亿千瓦时">
     <path d="M${mid} 9V${height-41}" stroke="var(--accent)" stroke-dasharray="3 3"/>
     <circle cx="${mid}" cy="${v}" r="4.1" stroke="var(--accent)" fill="var(--card)" stroke-width="2.3"/>
     <text x="${mid}" y="${height-25}" text-anchor="middle">${labelX(r,i)}</text>
     ${!i||i===split?`<text x="${mid}" y="${height-8}" text-anchor="middle">${r.ym.slice(0,4)}</text>`:''}
     <rect x="${mid-dx}" y="0" width="${dx*2}" height="${height}" fill="transparent"/></g>`;
   }).join('')}</svg>`;
  const lastX=q('.lt-scroller')?.scrollLeft||0;
  q('.lt-graph').innerHTML=`<div class="lt-key"><span>试算值</span>${prefs.delta?'<span class="baseline">同方法基准</span>':''}<span class="prior">同期基数</span></div>
   <div class="lt-scroller" tabindex="0" aria-label="逐期用电趋势，可横向滚动">${svg}</div><div class="lt-read"></div><small class="lt-stamp"></small>`;
  q('.lt-scroller').scrollLeft=lastX;
  const last=q('.lt-ledger');
  last.innerHTML=`<div class="lt-scroll" tabindex="0"><table><thead><tr><th>统计期</th><th>同期基数</th><th>基准</th><th>试算</th><th>较基准</th><th>同比</th></tr></thead><tbody>${rows.map((r,i)=>`<tr data-lt-row="${i}"><th><button type="button" data-lt-jump="${i}">${label(r.ym)}</button></th><td>${num(r.base,2)}</td><td>${num(baseline.rows[i].value,2)}</td><td>${num(r.value,2)}</td><td>${sign(r.value-baseline.rows[i].value,2)}</td><td>${pct(r.value,r.base)}</td></tr>`).join('')}</tbody></table></div><small>1—2 月为两月合计。选择统计期返回曲线，查看相应位置。</small>`;
  active(index);
 }
 function view(which,scroll=false){
  prefs.view=which;
  qa('[data-lt-view]').forEach(k=>k.setAttribute('aria-pressed',String(k.dataset.ltView===which)));
  q('.lt-graph').hidden=which!=='graph';q('.lt-ledger').hidden=which==='graph';
  if(!scroll)return;
  if(which==='graph'){
   const active=q('[data-lt-p][aria-pressed=true]');
   if(active){active.focus({preventScroll:true});center(active)}
  }else{
   const row=q('tr.lt-mark'),list=q('.lt-scroll');
   if(row)list.scrollTop=row.offsetTop-list.clientHeight/2;
  }
 }
 function center(el){
  const scroller=q('.lt-scroller');
  const p=el.getBoundingClientRect(),box=scroller.getBoundingClientRect();
  if(p.left<box.left||p.right>box.right)scroller.scrollLeft+=p.left+p.width/2-box.left-box.width/2;
 }
 function draw(){
  const {method,delta}=prefs;
  qa('[data-lt-region]').forEach(b=>b.setAttribute('aria-pressed',String(id===b.dataset.ltRegion)));
  q('#lt-amend').value=delta;q('#lt-amend').setAttribute('aria-valuetext',pp(delta));
  q('output').textContent=sign(delta);
  qa('[data-lt-step]').forEach(b=>b.disabled=delta*(+b.dataset.ltStep)>=3);
  q('[value="'+method+'"]').checked=true;
  try{
   const sig=id+'-'+method;
   if(signature!==sig){baseline=F.totals(reg,id,0,method);signature=sig;index=0}
   current=delta===0?baseline:F.totals(reg,id,delta,method);
  }catch(err){
   q('.lt-out').hidden=true;
   q('.lt-why').textContent='该版本暂不能试算。'+err.message;
   return;
  }
  q('.lt-out').hidden=false;
  const p=current,year=+p.asOf.slice(0,4);
  const hasFuture=p.asOf.slice(-2)!=='12';
  const item=forecastItem(reg,p,baseline,version,method,delta,hasLocal);
  q('[data-lt-name]').textContent=region(id)+' · 用电量';
  q('[data-lt-save]').innerHTML=saveButton(item);
  q('.lt-why').innerHTML=`<strong>实绩截至 ${fmt(p.asOf)}</strong><p>${id==='sum'?'五省区按共同统计期对齐，各省分别测算后加总。':'调整仅作用于实绩之后的月份。'}基准采用相同方法，增速调整为零。</p>`;
  q('.lt-totals').innerHTML=`<div><span>截至 ${+p.asOf.slice(-2)} 月累计实绩</span><strong>${num(p.ytd,2)}</strong><small>已公布期保持不变</small></div>${[
   [year,p.current,baseline.current,p.prior,hasFuture],[year+1,p.future,baseline.future,p.current,true]
  ].map(([yr,v,ref,prev,fc])=>`<div><span>${yr} 年${fc?'预计':'实绩'}</span><strong>${num(v,2)}</strong><small>同比 ${pct(v,prev)}</small><small>${fc?change(v-ref):''}</small></div>`).join('')}`;
  plot();view(prefs.view);
  q('.lt-source').innerHTML=`<span>资料版本 ${esc(version)}${hasLocal?' · 含本地补录':''}</span>${link('#load/updates','核对资料')}${p.missing.length?`<details><summary>修正说明 · ${p.missing.length} 项</summary><p>${p.missing.map(esc).join('。')}</p></details>`:''}`;
 }
 function adjust(v){
  const next=Math.max(-3,Math.min(3,Math.round(v*10)/10));
  if(next===prefs.delta)return;
  prefs.delta=next;draw();
 }
 controls();host.insertBefore(el,place);draw();
 el.addEventListener('input',e=>{
  const t=e.target;
  if(t.id==='lt-amend')adjust(+t.value);
  if(t.name==='lt-m'&&t.checked){prefs.method=t.value;draw()}
 });
 el.addEventListener('click',e=>{
  const b=e.target.closest('button,[data-lt-p]');if(!b)return;
  const d=b.dataset;
  if('ltOpen' in d){
   prefs.expanded=el.classList.contains('lt-collapsed');
   el.classList.toggle('lt-collapsed',!prefs.expanded);b.setAttribute('aria-expanded',String(prefs.expanded));
  }else if(d.ltRegion){
   if(d.ltRegion!=='cn')prefs.south=d.ltRegion;
   if((d.ltRegion==='cn')!==(section==='national')){location.hash=d.ltRegion==='cn'?'#load/national':'#load/monthly';return}
   id=d.ltRegion;draw();
  }else if(d.ltStep)adjust(prefs.delta+Number(d.ltStep)/10);
  else if('ltZero' in d)adjust(0);
  else if('ltReset' in d){
   Object.assign(prefs,{method:'normal',delta:0,view:'graph'});
   if(section==='monthly')id=prefs.south='sum';
   index=0;draw();
  }else if('ltP' in d)active(+d.ltP);
  else if(d.ltView)view(d.ltView,true);
  else if(d.ltJump!=null){active(+d.ltJump);view('graph',true)}
  else if('ltDetail' in d){
   place.tabIndex=-1;place.focus({preventScroll:true});q('.lt-deeper').scrollIntoView({block:'start',behavior:quiet()?'instant':'smooth'});
  }
 });
 el.addEventListener('pointerover',e=>{
  const mark=e.target.closest('[data-lt-p]');
  if(mark&&e.pointerType!=='touch')active(+mark.dataset.ltP);
 });
 el.addEventListener('keydown',e=>{
  if(!e.target.matches('[data-lt-p]'))return;
  const move={ArrowLeft:-1,ArrowRight:1,Home:-100,End:100,Enter:0,' ':0}[e.key];
  if(move===undefined)return;
  e.preventDefault();
  if(!move){active(+e.target.dataset.ltP);view('rows',true);return}
  active(+e.target.dataset.ltP+move,true);center(q('[data-lt-p][aria-pressed=true]'));
 });
}
// 只有工作台整段重绘时才重建试算面板。避免更改旧研究包记录的计算程序。
function attach(host,section){
 const sync=()=>{
  if(!host.isConnected||host.querySelector('.lt-wrap,[data-rarchive]'))return;
  if(!host.querySelector('.rr'))return;
  const study=root.LabRolling,reg=study.current();
  mount(host,reg,section,study.nameOf(reg),study.packageContext().local.length>0);
 };
 const observer=new MutationObserver(records=>{
  if(records.some(r=>[...r.addedNodes].some(n=>n.classList?.contains('rr'))))sync();
 });
 sync();
 observer.observe(host,{childList:true});
}
root.LabTrial={attach};
})(typeof window==='undefined'?globalThis:window);
