/* 全国分省地图与排行共用指标、统计期、有效样本和颜色分级。 */
(()=>{
'use strict';
const finite=Number.isFinite;
const south=['44','45','53','52','46'];
const fuelNames={coal:'原煤产量',oil:'原油产量',gas:'天然气产量'};
const generation={total:'规上发电量',coalpower:'煤电发电量',hydro:'水力发电量',wind:'风力发电量',solar:'太阳能发电量',nuclear:'核能发电量'};
const unit='亿千瓦时';
const format=(v,d=2)=>finite(v)?v.toLocaleString('zh-CN',{maximumFractionDigits:d}):'—';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const short=s=>String(s||'').replace(/维吾尔自治区|壮族自治区|回族自治区|特别行政区|自治区|省|市/g,'');
const external=(url,label)=>/^https?:\/\/[^<>"\s]+$/.test(url||'')?`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)} ↗</a>`:esc(label);
const azure=['#cee4ee','#9bc6dc','#61a8c8','#327f9f','#19556f'];
const teal=['#cde8df','#95d1bd','#53b39f','#238b80','#0b5e60'];
const amber=['#fee3b8','#f6ba79','#e88e4d','#c65d31','#8e3828'];
const diverge=['#0b6466','#2d998e','#8dcec0','#d4dfe4','#f5c181','#e58748','#bd502a'];
const dims={
 balance:{label:'发用电差额',title:'发用电统计差额',metrics:['netImport','selfSuff']},
 demand:{label:'用电需求',title:'全社会用电',metrics:['demand2025','yoy2025','cagr14','perCapita']},
 gen:{label:'分电源发电',title:'规上发电与电源结构',metrics:['cleanPct',...Object.keys(generation)]},
 climate:{label:'气温与降水',title:'代表城市气温与负荷温敏',metrics:['temperature','tempVal']}
};
// 分档的右侧含下限。差额在零附近用浅色，符号与数值另行标明。
const specs={
 netImport:['全社会用电量 − 规上发电量',unit,[-1400,-600,-150,150,600,1400],diverge,'统计差额'],
 selfSuff:['规上发电量 ÷ 全社会用电量','%',[78,95,108,135],['#bd502a','#f5ba80','#d4dfe4','#75c7ba','#0b6466'],'规上发电/用电'],
 demand2025:['全社会用电量',unit,[1800,3200,5000,7500],teal],
 yoy2025:['全社会用电量同比增速','%',[2,4,6,8],teal],
 cagr14:['“十四五”用电年均增速','%',[4,5,6.5,8],teal],
 perCapita:['人均用电量','千瓦时/人',[4500,6800,9500,13000],azure],
 cleanPct:['水核风光占规上发电量比重','%',[20,30,45,70],teal],
 temperature:['代表城市日均气温','℃',[-10,0,10,20],['#357398','#88b9cf','#d0e2dd','#efb274','#c96130']],
 tempVal:['夏季日均负荷温敏系数','%/℃',[2.5,4,5,6],amber]
};
const gap=p=>p?.demandMinusGen??p?.netImport;
const ratio=p=>p?.genDemandRatioPct??p?.selfSuff;
const svg=(d,size=18)=>`<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const symbols={
 map:svg('M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16M15 5v16'),
 rank:svg('M8 6h13M8 12h9M8 18h5M3 6h.5M3 12h.5M3 18h.5'),
 swap:svg('M4 7h16l-4-4M20 17H4l4 4'),close:svg('M6 6l12 12M6 18 18 6'),
 plus:svg('M5 12h14M12 5v14')
};
const fetchJson=async name=>{
 const res=await fetch('./assets/public-data/'+name+'.json');
 if(!res.ok)throw Error(name);
 return res.json();
};
const option=(k,label,active)=>`<option value="${esc(k)}"${k===active?' selected':''}>${esc(label)}</option>`;
const btn=(key,v,label,on)=>`<button type="button" data-${key}="${v}" aria-pressed="${on}">${label}</button>`;
const row=(label,value)=>`<div><dt>${label}</dt><dd>${value}</dd></div>`;
const colorText=color=>/^#(?:0b|23|32|19|35|bd|c6|c9|8e|2d)/i.test(color)?'#fff':'#173947';
let atlas;
class ProvinceEnergyMap extends HTMLElement{
 async connectedCallback(){
   this.viewMode='map';this.dim='balance';this.metric='netImport';
   this.freq='monthly';this.period='';this.scope='all';this.roleFilter='all';
   this.compare='';this.labels=true;this.absolute=false;
   this.innerHTML='<p class="ma-status" role="status">正在读取全国分省数据…</p>';
   try{
     atlas||=Promise.all([fetchJson('china-areas'),fetchJson('generation'),fetchJson('provincial-supply-demand-atlas').catch(()=>null)]).catch(e=>{atlas=null;throw e});
     [this.geo,this.data,this.sd]=await atlas;
     if(!this.isConnected)return;
     this.regions=this.geo.features.filter(f=>f.code!=='sea');
     const valid=this.regions.filter(f=>this.sd?.provinces?.[f.code]||this.data.frequencies.monthly.metrics.total[f.code]);
     this.valid=valid;
     const focus=this.getAttribute('focus-code');
     this.code=valid.some(f=>f.code===focus)?focus:'44';
     this.scope=this.getAttribute('scope')==='south'&&south.includes(this.code)?'south':'all';
     if(!this.sd){this.dim='gen';this.metric='total'}
     this.fuels={};
     const codes=new Map(valid.map(f=>[short(f.name),f.code]));
     for(const item of window.LabIntelData?.provinces?.series||[]){
       const key=Object.keys(fuelNames).find(k=>fuelNames[k]===item.name);
       const c=codes.get(item.region);
       if(!key||!c||item.frequency!=='年度')continue;
       const target=this.fuels[key]??={unit:item.unit,rows:{},links:{}};
       target.rows[c]=Object.fromEntries(item.points.filter(p=>finite(p.value)).map(p=>[p.period,p.value]));
       target.links[c]=Object.fromEntries(item.points.filter(p=>p.url).map(p=>[p.period,p.url]));
     }
     this.bind();this.draw();
   }catch(e){
     if(!this.isConnected)return;
     this.innerHTML='<p class="ma-status">分省数据暂时无法读取。<button type="button">重试</button>　<a href="#demand/cn">查看发用电原表</a></p>';
     this.querySelector('button')?.addEventListener('click',()=>this.connectedCallback());
   }
 }
 allowed(code){
   if(!this.valid.some(f=>f.code===code))return false;
   if(this.scope==='south')return south.includes(code);
   const v=gap(this.sd?.provinces?.[code]);
   if(this.roleFilter==='importer')return finite(v)&&v>=0;
   if(this.roleFilter==='exporter')return finite(v)&&v<0;
   return true;
 }
 choices(){
   const list=this.sd?[...dims[this.dim].metrics]:Object.keys(generation);
   if(this.dim==='gen'&&this.scope==='south')list.push(...Object.keys(this.fuels));
   return list;
 }
 metricLabel(k){return specs[k]?.[0]||generation[k]||fuelNames[k]}
 area(c){return this.sd?.provinces?.[c]||{}}
 name(c){return short(this.valid.find(f=>f.code===c)?.name)}
 prepare(){
   const choices=this.choices();
   if(!choices.includes(this.metric))this.metric=choices[0];
   const m=this.metric,ts=!specs[m],fuel=this.fuels[m];
   this.eligible=this.valid.filter(f=>this.allowed(f.code));
   if(!this.allowed(this.code))this.code=this.eligible[0]?.code||'44';
   if(!this.allowed(this.compare)||this.compare===this.code)this.compare='';
   this.ts=ts;
   this.stamp=m==='cagr14'?'2021—2025 年':m==='tempVal'?'夏季 · 经验资料':'2025 年';
   if(ts){
     if(fuel)this.freq='yearly';
     const src=this.data.frequencies[this.freq];
     this.ticks=fuel?[...new Set(Object.values(fuel.rows).flatMap(Object.keys))].sort():src.periods;
     if(!this.ticks.includes(this.period))this.period=this.ticks.at(-1);
     this.ix=this.ticks.indexOf(this.period);this.stamp=this.period;
     this.table=fuel?Object.fromEntries(Object.entries(fuel.rows).map(([k,r])=>[k,this.ticks.map(t=>r[t]??null)])):src.metrics[m];
     this.unit=fuel?.unit||unit;
     const nums=this.eligible.map(f=>this.table?.[f.code]?.[this.ix]).filter(finite);
     const top=Math.max(1,...nums),power=10**Math.floor(Math.log10(top/5));
     const step=Math.ceil(top/(5*power))*power;
     this.breaks=[1,2,3,4].map(x=>+(x*step).toFixed(3));
     this.inks=azure;
   }else{
     [,this.unit,this.breaks,this.inks]=specs[m];
     if(m==='temperature'){
       const dates=this.eligible.map(f=>this.area(f.code).cityTemperature?.date).filter(Boolean).sort();
       this.stamp=dates.at(-1)||'观测日期待核';
     }
   }
   this.all=this.eligible.map(f=>({...f,ev:this.evalProvince(f.code)}));
   this.ranked=this.all.filter(f=>finite(f.ev.val)).sort((a,b)=>b.ev.val-a.ev.val);
   for(const f of this.ranked)f.rank=1+this.ranked.filter(d=>d.ev.val>f.ev.val).length;
   this.current=this.all.find(f=>f.code===this.code);
   this.other=this.all.find(f=>f.code===this.compare);
 }
 evalProvince(c){
   const p=this.area(c),m=this.metric,city=p.cityTemperature;
   let val=this.ts?this.table?.[c]?.[this.ix]:p[m];
   if(m==='netImport')val=gap(p);
   if(m==='selfSuff')val=ratio(p);
   if(m==='temperature')val=city?.date===this.stamp?city.value:null;
   if(m==='tempVal')val=p.summerReference?.val;
   const ok=finite(val);
   const color=ok?this.inks[this.breaks.filter(x=>val>=x).length]:'url(#ma-nd)';
   const n=ok?((val>0&&['netImport','yoy2025'].includes(m)?'+':'')+format(val,2)):'—';
   const value=ok?n+(['%','℃','%/℃'].includes(this.unit)?'':' ')+this.unit:'待核';
   const label=specs[m]?.[4]||this.metricLabel(m);
   return {val:ok?val:null,color,n,value,text:ok?(m==='temperature'?city.name+' ':'')+label+' '+value:'暂无同口径数据'};
 }
 select(code){
   if(!this.allowed(code))return;
   if(code===this.compare)this.compare=this.code;
   this.code=code;
 }
 bind(){
   this.onclick=e=>{
     const get=q=>e.target.closest(q);
     const dim=get('[data-mdim]'),view=get('[data-mview]'),scope=get('[data-scope]');
     const pick=get('[data-pick-code]'),area=get('.at-main [data-area]'),action=get('[data-ma]');
     if(dim){
       this.dim=dim.dataset.mdim;this.metric=this.choices()[0];this.freq='monthly';this.period='';
     }else if(view)this.viewMode=view.dataset.mview;
     else if(scope){
       const s=scope.dataset.scope;
       this.scope=s==='south'?'south':'all';
       this.roleFilter=['importer','exporter'].includes(s)?s:'all';
     }else if(pick)this.select(pick.dataset.pickCode);
     else if(area&&this.allowed(area.dataset.area))this.select(area.dataset.area);
     else if(action){
       switch(action.dataset.ma){
         case 'compare':this.compare=(this.code==='44'?'53':'44');if(!this.allowed(this.compare))this.compare=this.eligible.find(f=>f.code!==this.code)?.code||'';break;
         case 'remove':this.compare='';break;
         case 'swap':[this.compare,this.code]=[this.code,this.compare];break;
         case 'labels':this.labels=!this.labels;break;
         case 'sort':this.absolute=!this.absolute;break;
         default:return;
       }
     }else return;
     this.draw();
   };
   this.onchange=e=>{
     const k=e.target.dataset?.key,v=e.target.value;
     if(!['freq','metric','period','code','compare'].includes(k))return;
     if(k==='code')this.select(v);else this[k]=v;
     if(k==='freq')this.period='';
     if(k==='metric'&&this.fuels[v])this.freq='yearly';
     this.draw();
   };
 }
 controls(){
   const filter=this.scope==='south'?'south':this.roleFilter;
   const sel=(title,key,content)=>`<label>${title}<select data-key="${key}">${content}</select></label>`;
   const codes=this.eligible.map(f=>option(f.code,f.name,this.code)).join('');
   const scope=this.sd?[['all','全国'],['south','南方五省区'],['importer','非负差额省份'],['exporter','负差额省份']]:[['all','全国'],['south','南方五省区']];
   const title=this.sd?'全国分省电力供需':'分省规上发电';
   return `<div class="ma-title"><div><div class="ma-kicker">分省观察 <i></i> ${esc(this.stamp)}</div><h2>${title}</h2></div>
    <div class="ma-toggle" role="group" aria-label="切换图表形式">${btn('mview','map',symbols.map+'分省地图',this.viewMode==='map')}${btn('mview','rank',symbols.rank+'指标排行',this.viewMode==='rank')}</div></div>
    <div class="ma-line">
    ${this.sd?`<div class="ma-tabs" role="group" aria-label="分析视角">${Object.entries(dims).map(([k,d])=>btn('mdim',k,d.label,k===this.dim)).join('')}</div>`:''}
    <div class="ma-scope" role="group" aria-label="筛选省份">${scope.map(([k,s])=>btn('scope',k,s,filter===k)).join('')}</div></div>
    <div class="ma-fields">${sel('指标','metric',this.choices().map(k=>option(k,this.metricLabel(k),this.metric)).join(''))}
    ${this.ts?(!this.fuels[this.metric]?sel('频率','freq',option('monthly','月度',this.freq)+option('yearly','年度',this.freq)):'')+sel('统计期','period',[...this.ticks].reverse().map(t=>option(t,t,this.period)).join('')):''}
    ${sel('关注','code',codes)}
    ${this.compare?`<button type="button" class="ma-mini" data-ma="swap" aria-label="交换两地" title="交换两地">${symbols.swap}</button>${sel('对比','compare',this.eligible.filter(f=>f.code!==this.code).map(f=>option(f.code,f.name,this.compare)).join(''))}<button class="ma-mini" type="button" data-ma="remove" aria-label="结束对比" title="结束对比">${symbols.close}</button>`:
      this.eligible.length>1?`<button class="ma-compare" type="button" data-ma="compare">${symbols.plus}对比省份</button>`:''}
    ${this.viewMode==='map'?`<div class="ma-opts">${btn('ma','labels','显示省名',this.labels)}</div>`:''}
    </div>`;
 }
 geoStage(){
   const point=this.code,other=this.compare;
   const data=new Map(this.all.map(f=>[f.code,f.ev]));
   const paths=[],picked=[],labels=[];
   const large=new Set(['65','54','15','23','63','51','53','44','42','37','41','62','33','45','21']);
   const shifted={11:[6,-5],12:[16,1],31:[12,1],64:[-2,-4],44:[3,-4],53:[-2,1],36:[0,1],46:[0,1]};
   const defs=`<defs><pattern id="ma-nd" width="5" height="5" patternUnits="userSpaceOnUse"><rect width="5" height="5" fill="var(--ma-empty)"/><path d="M-1 1l2-2m-1 6l5-5m-1 6l2-2" stroke="var(--ma-hatch)" stroke-width=".8"/></pattern></defs>`;
   for(const f of this.geo.features){
     const c=f.code;
     if(c==='sea'){paths.push(`<path d="${f.d}" fill="none" class="ma-sea" aria-hidden="true"/>`);continue}
     const ev=data.get(c),on=!!ev,isA=c===point,isB=c===other,fill=ev?.color||'var(--ma-out)';
     const text=ev?f.name+' '+ev.text:f.name+' 未纳入本次比较';
     const target=isA||isB?picked:paths;
     target.push(`<path data-area="${c}" d="${f.d}" fill="${fill}" class="ma-province ${on?'ma-active':'ma-disabled'}${isA?' ma-chosen':isB?' ma-other':''}" fill-rule="evenodd" vector-effect="non-scaling-stroke" ${on?`role="button" tabindex="${isA?0:-1}" aria-pressed="${isA}" aria-label="${esc(text)}"`:'aria-hidden="true"'}/>`);
     if(on&&this.labels&&f.center){
        const [dx,dy]=shifted[c]||[0,0];
        const x=f.center[0]+dx,y=f.center[1]+dy;
        const ink=dx>=10?'var(--ink)':colorText(fill);
        labels.push(`<text class="${isA||isB?'ma-main-label':large.has(c)?'ma-major':'ma-small'}" x="${x}" y="${y}" fill="${ink}" stroke="${ink==='#fff'?'#17384483':'#ffffff80'}" text-anchor="middle" dominant-baseline="central">${esc(short(f.name))}</text>`);
     }
   }
   const inset=this.geo.features.filter(f=>['sea','44','45','46','71','81','82'].includes(f.code)).map(f=>f.code==='sea'?`<path d="${f.d}" fill="none" class="ma-sea"/>`:`<path d="${f.d}" fill="${data.get(f.code)?.color||'var(--ma-out)'}" stroke="var(--ma-bound)" stroke-width=".8" fill-rule="evenodd"/>`).join('');
   const legend=`<div class="ma-legend"><span>${esc(this.unit)}</span><div class="ma-scale">${this.inks.map((col,i)=>`<i style="background:${col}">${i?`<span>${format(this.breaks[i-1],3)}</span>`:''}</i>`).join('')}</div><span class="ma-key"><i></i>待核</span></div>`;
   return `<div class="ma-geo"><svg class="at-main" viewBox="${this.geo.view.join(' ')}" role="group" aria-label="分省地图，方向键切换省份">${defs}${paths.join('')}${picked.join('')}<g class="ma-labels">${labels.join('')}</g></svg>
    <div class="ma-zoom" role="group" aria-label="地图缩放"><button type="button" data-zoom="in" title="放大地图" aria-label="放大地图">＋</button><button type="button" data-zoom="reset" aria-label="还原全国地图" title="还原全图">全图</button><button type="button" data-zoom="out" aria-label="缩小地图" title="缩小地图">−</button></div>
    <div class="ma-inset"><svg viewBox="${this.geo.inset.join(' ')}" aria-hidden="true">${inset}</svg><span>南海诸岛</span></div>
    <output class="at-tooltip ma-tip" hidden></output>
    <div class="ma-map-title"><b>${esc(specs[this.metric]?.[4]||this.metricLabel(this.metric))}</b><small>${esc(this.stamp)} · ${this.ranked.length} 个省份有值</small></div>
    </div>${legend}
    ${this.metric==='netImport'?'<div class="ma-directions"><span>负差额 · 用电量低于规上发电量</span><span>正差额 · 用电量高于规上发电量</span></div>':''}`;
 }
 ranking(){
   const abs=this.absolute&&this.metric==='netImport',rows=this.ranked.slice();
   if(abs)rows.sort((a,b)=>Math.abs(b.ev.val)-Math.abs(a.ev.val));
   const top=Math.max(1,...rows.map(f=>Math.abs(f.ev.val)));
   const diverge=rows.some(f=>f.ev.val<0);
   const make=(f,i)=>{
      const v=f.ev.val,w=finite(v)?Math.abs(v)/top*(diverge?50:100):0,x=diverge?50:0;
      const rank=abs?1+rows.filter(a=>Math.abs(a.ev.val)>Math.abs(v)).length:f.rank;
      return `<button type="button" class="ma-rank-row" data-pick-code="${f.code}" aria-pressed="${this.code===f.code}" data-compare="${this.compare===f.code}">
        <small>${rank||'—'}</small><b>${esc(short(f.name))}</b><span style="--zero:${x}%"><i style="left:${v<0?x-w:x}%;width:${w}%;background:${f.ev.color}"></i></span>
        <strong>${f.ev.n}</strong></button>`;
   };
   return `<div class="ma-rank-heading"><span>${esc(this.metricLabel(this.metric))} · ${esc(this.unit)}</span>
    ${this.metric==='netImport'?btn('ma','sort',abs?'按绝对值排序 ✓':'按绝对值排序',abs):''}</div>
    <div class="ma-ranked" tabindex="0" aria-label="指标排行，按数值从高到低">
    ${rows.map(make).join('')}${this.all.filter(f=>!finite(f.ev.val)).map(make).join('')}</div>
    <small>有值的 ${rows.length} 个省份按${abs?'绝对值':'指标值'}从高到低排列。并列同位，待核项不参与排名。</small>`;
 }
 trend(){
   const p=this.area(this.code),q=this.area(this.compare);
   const colors=this.compare&&this.metric==='netImport'?['var(--ma-a)','var(--ma-b)']:['var(--ma-primary)','var(--ma-amber)'];
   const legend=(t,i)=>`<span><i style="background:${colors[i]}"></i>${esc(t)}</span>`;
   let ticks,sets,labels;
   if(this.ts){
     const start=Math.max(0,this.ix-(this.freq==='monthly'?11:9));
     ticks=this.ticks.slice(start,this.ix+1);
     sets=[this.code,this.compare].filter(Boolean).map(c=>ticks.map((_,i)=>this.table?.[c]?.[start+i]??null));
     labels=[this.name(this.code),this.name(this.compare)].filter(Boolean);
   }else if(this.dim==='climate')return '';
   else{
     ticks=this.sd.years;
     const get=d=>{
       const list=this.metric==='demand2025'?d.demHist?.slice():this.metric==='netImport'?d.demHist?.map((v,i)=>finite(v)&&finite(d.genHist?.[i])?v-d.genHist[i]:null):
       this.metric==='selfSuff'?d.demHist?.map((v,i)=>v>0&&finite(d.genHist?.[i])?d.genHist[i]/v*100:null):null;
       if(!list?.length)return null;
       list[list.length-1]=this.evalProvince(d.code).val;return list;
     };
     if(this.compare){
       if(!['demand2025','netImport','selfSuff'].includes(this.metric))return '';
       sets=[get(p),get(q)];labels=[p.name,q.name];
     }else{
       sets=[p.demHist?.slice(),p.genHist?.slice()];
       if(sets[0]&&sets[1]){sets[0][ticks.length-1]=p.demand2025;sets[1][ticks.length-1]=p.gen2025}
       labels=['全社会用电','规上发电'];
     }
   }
   if(sets.some(a=>!a)||!ticks?.length)return '';
   const nums=sets.flat().filter(finite),hi=Math.max(...nums),lo=Math.min(...nums);
   if(!nums.length)return '';
   const x=i=>8+i*304/Math.max(1,ticks.length-1);
   const y=v=>hi===lo?42:9+65*(hi-v)/(hi-lo);
   const displayUnit=this.ts||this.compare?this.unit:unit;
   const lines=sets.map((values,index)=>{
     let prev=false,d='',dots='';
     values.forEach((v,i)=>{
       if(!finite(v)){prev=false;return}
       d+=(prev?'L':'M')+x(i).toFixed(1)+' '+y(v).toFixed(1);prev=true;
       dots+=`<circle cx="${x(i)}" cy="${y(v)}" r="${i===values.length-1?3.3:2.3}"><title>${esc(ticks[i])} · ${esc(labels[index])} ${format(v)} ${esc(displayUnit)}</title></circle>`;
     });
     return `<g fill="${colors[index]}"><path d="${d}" stroke="${colors[index]}" stroke-width="2.5" fill="none" stroke-linejoin="round"/>${dots}</g>`;
   }).join('');
   return `<div class="ma-chart"><div>${labels.map(legend).join('')}<small>${esc(displayUnit)}</small></div>
    <svg data-trend viewBox="0 0 320 82" role="slider" tabindex="0" aria-valuemin="1" aria-valuemax="${ticks.length}" aria-label="历史趋势，左右键逐期查看"><path d="M7 10H313M7 42H313M7 74H313" fill="none" stroke="var(--line)" stroke-dasharray="3 4"/><path class="ma-cross" stroke="var(--dash)" stroke-dasharray="3 2"/>${lines}</svg><div><span>${esc(ticks[0])}</span><span>${esc(ticks.at(-1))}</span></div>
    <output class="ma-observe"></output><details><summary>查看各期读数</summary><table><thead><tr><th>时期</th>${labels.map(l=>`<th>${esc(l)}</th>`).join('')}</tr></thead><tbody>${ticks.map((t,i)=>`<tr><th>${esc(t)}</th>${sets.map(a=>`<td>${format(a[i])}</td>`).join('')}</tr>`).join('')}</tbody></table></details></div>`;
 }
 detail(){
   const here=this.current,there=this.other,m=this.metric;
   const a=this.area(this.code),b=this.area(this.compare),one=here.ev,two=there?.ev;
   const title=specs[m]?.[4]||this.metricLabel(m);
   const valid=finite(one.val)&&finite(two?.val);
   const delta=valid?+(one.val-two.val).toFixed(3):null;
   const deltaUnit=this.unit==='%'?'个百分点':this.unit==='%/℃'?'个百分点/℃':this.unit;
   const name=this.name(this.code),peer=this.name(this.compare);
   const sub=f=>f.rank?`第 <b>${f.rank}</b> / ${this.ranked.length} 位`:'暂无可比数值';
   const primary=f=>`<div class="ma-reading"><span>${esc(this.name(f.code))}</span><small>${sub(f)}</small>
    <div><strong>${f.ev.n}</strong><span>${finite(f.ev.val)?esc(this.unit):'待核'}</span></div></div>`;
   const compareSummary=!there?'':!valid?'两地同口径资料尚未齐备，暂不计算差额。':
    delta===0?name+'与'+peer+'相同。':name+'比'+peer+(delta>0?'高 ':'低 ')+format(Math.abs(delta),3)+' '+deltaUnit+'。';
   const key=(p,k)=>{
     const v=k==='selfSuff'?ratio(p):k==='netImport'?gap(p):p[k];
     return finite(v)?(k==='netImport'&&v>0?'+':'')+format(v)+(['cleanPct','selfSuff','cagr14','yoy2025'].includes(k)?'%':''):'—';
   };
   const indicators=[['demand2025','全社会用电量'],['gen2025','规上发电量'],['netImport','统计差额'],['selfSuff','规上发电 / 用电'],['cleanPct','水核风光占比'],['cagr14','“十四五”年均增速'],['perCapita','人均用电量（千瓦时）']];
   const meta=this.dim==='climate'?'':there?`<div class="ma-comp"><div><span>2025 年 · 亿千瓦时</span><b>${esc(name)}</b><b>${esc(peer)}</b></div>${indicators.filter(([k])=>k!==m).slice(0,5).map(([k,t])=>`<div><span>${t}</span><b>${key(a,k)}</b><b>${key(b,k)}</b></div>`).join('')}</div>`:
    `<div class="ma-facts"><div><b>2025 年发用电</b><small>单位 · 亿千瓦时</small></div>
      <dl>${indicators.slice(0,2).map(([k,t])=>row(t,key(a,k))).join('')}${row('规上发电 / 用电',key(a,'selfSuff'))}
      ${row('水核风光占规上发电',key(a,'cleanPct'))}</dl>
      ${finite(a.cleanPct)?`<div class="ma-share" aria-hidden="true"><i style="width:${Math.max(0,Math.min(100,a.cleanPct))}%"></i></div>`:''}</div>`;
   const weather=p=>{
     const info=p.summerReference;
     return `<div class="ma-weather">${p.weatherText?`<p>${there?esc(p.name)+' · ':''}${esc(p.weatherText)}</p>`:''}
     ${this.dim==='climate'?`<p><b>${esc(p.name)} · 夏季温敏依据</b><br>${info?.text?esc(info.text)+' '+external(info.url,'查阅依据'):'暂无符合条件的日均负荷温敏资料。'}</p>`:''}</div>`;
   };
   const id=({44:'GD',45:'GX',53:'YN',52:'GZ',46:'HI',32:'JS',33:'ZJ',37:'SD',51:'SC'})[this.code];
   return `<div class="ma-meta">${esc(this.stamp)}　·　${esc(title)}</div>
    <div class="ma-focus${there?' ma-two':''}">${primary(here)}${there?primary(there):''}</div>
    <span class="ma-sr">${esc(one.text)}</span>
    ${there?`<p class="ma-remark">${esc(compareSummary)}</p>`:this.dim==='balance'?`<p class="ma-remark">${esc(a.role||'口径待核')}　·　全社会用电量减规上发电量</p>`:''}
    ${this.trend()}${this.sd?meta:''}
    ${this.dim==='climate'||!there?weather(a):''}${there&&this.dim==='climate'?weather(b):''}
    <div class="ma-links">
      <a href="#demand/cn-${this.code}">${esc(name)}发用电详情 →</a>
      ${there?`<a href="#demand/cn-${this.compare}">${esc(peer)}发用电详情 →</a>`:this.dim==='climate'?'<a href="#supply/weather">气象与降水 →</a>':id?`<a href="#tools/pe-gap-elasticity/${id}/2025">用电与经济增速 →</a>`:''}
      ${this.report(compareSummary)}
    </div>`;
 }
 report(compareSummary){
   if(!window.LabStudio||!finite(this.current.ev.val))return '';
   const codes=[this.code,this.compare].filter(Boolean);
   const refs=this.sources();
   return window.LabStudio.saveButton({
    key:['province',...codes,this.metric,this.stamp].join(':'),kind:'分省对比',
    title:codes.map(c=>this.name(c)).join('与')+' · '+this.metricLabel(this.metric),
    summary:this.stamp+'，'+codes.map(c=>this.name(c)+' '+this.evalProvince(c).value).join('，')+'。'+compareSummary,
    stats:codes.map(c=>[this.name(c),this.evalProvince(c).text,this.metric==='tempVal'?'夏季经验系数':this.metric==='temperature'?this.area(c).cityTemperature?.date||'':this.ts?this.freq==='monthly'?'月度':'年度':this.area(c).basis||'']),
    note:this.note(),sources:refs
   });
 }
 note(){
   if(this.metric==='tempVal')return '只比较明确列示的夏季日均负荷温敏系数。最高负荷、日间和夜间负荷的温敏数据分别保留在说明中。';
   if(this.metric==='temperature')return '颜色表示同日代表城市日均气温。站点不能代表全省平均值。流域代表点降水单列，不能替代入库流量。';
   if(this.ts)return this.fuels[this.metric]?'南方五省区年度产量。各省按同一统计期比较。':'分省发电量采用规模以上工业统计口径，缺报不补零。';
   if(this.metric==='cleanPct')return '水核风光为水电、核电、风电和太阳能发电量之和，分母为规上发电量。';
   if(this.dim==='demand')return '分省数据包含初步统计及折算值。请在引用前核对各省来源和统计口径。';
   return '统计差额为全社会用电量减规上发电量，不能据此判断跨省交换电量或供电自给程度。';
 }
 sources(){
   const m=this.metric,src=this.data.frequencies[this.freq];
   const items=[];
   for(const code of [this.code,this.compare].filter(Boolean)){
     const p=this.area(code);
     if(this.fuels[m])items.push({title:this.name(code)+' · '+fuelNames[m],url:this.fuels[m].links[code]?.[this.period]});
     else if(m==='tempVal')items.push({title:this.name(code)+' · 温敏依据',url:p.summerReference?.url});
     else if(!this.ts&&m!=='temperature')items.push({title:this.name(code)+' · '+(p.source||'用电出处'),url:p.sourceUrl});
   }
   if(m==='temperature')items.push({title:'Open-Meteo 观测资料',url:this.sd?.weatherSource});
   else if(this.dim!=='climate'&&!this.fuels[m])items.push({title:'Ember 发电序列',url:this.data.source},{title:'原始 CSV',url:this.ts?src.raw:this.data.frequencies.yearly.raw});
   return items.filter(s=>s.url);
 }
 notes(){
   const basis=[this.code,this.compare].filter(Boolean).map(c=>this.area(c)).filter(p=>p.basis).map(p=>p.name+' · '+p.basis).join('　');
   return `<p class="ma-note">${esc(this.note())}</p>
    <details class="ma-notes"><summary>统计口径、原始数据与地图来源</summary>
      ${!this.ts&&this.dim!=='climate'?`<p>${esc(basis)}</p>`:''}
      <div>${this.sources().map(s=>external(s.url,s.title)).join('　')}</div>
      <p>规上发电不含部分分布式光伏和小水电。非整月降水按已统计天数列示。按正负差额筛选时，始终按 2025 年发用电统计差额划分，切换指标后分组不变。并列值采用相同名次。</p>
      <div><a href="#supply/weather">核对气象资料 →</a><a href="#policy/cn-plans">十五五规划台账 →</a><a href="#short-term/${esc(this.area(this.code).stId||'ST-CN-01')}">迎峰保供专报 →</a>
      <a href="./assets/public-data/china-provincial-demand.csv" download>下载分省原表 CSV ↓</a></div>
      <p>原表“自给率”列为规上发电量与全社会用电量之比。仅统计内地 31 个省区市。斜纹为本期缺数，浅灰地区不在当前范围。</p>
      <div>统计与边界　${external('https://www.nea.gov.cn/','国家能源局')} ${external('https://www.stats.gov.cn/sj/ndsj/','国家统计局')} ${external(this.geo.source,'DataV GeoAtlas / 高德开放平台')} ${external('https://www.mfa.gov.cn/ziliao_674904/zgdt/','中国地图资料')}</div>
    </details>`;
 }
 // 局部查看使用原始矢量边界。仅在主动放大后拦截地图内拖动。
 zoomMap(main){
   // 没有 SVG 坐标转换或指针捕获能力时保留原比例的读图、选省与排行。
   if(!main.getScreenCTM||!main.setPointerCapture){
     for(const control of this.querySelectorAll('.ma-zoom'))control.hidden=true;
     return;
   }
   const [x,y,w,h]=this.geo.view.map(Number);
   const holder=main.parentElement,buttons=holder.querySelectorAll('[data-zoom]');
   const levels=[1,1.65,2.5,4];
   this.scaleIndex??=0;
   let origin,pan,suppress=false;
   const paint=(cx,cy)=>{
    const scale=levels[this.scaleIndex],a=w/scale,b=h/scale;
    const left=Math.min(x+w-a,Math.max(x,cx-a/2)),top=Math.min(y+h-b,Math.max(y,cy-b/2));
    main.setAttribute('viewBox',[left,top,a,b].join(' '));
    origin=[left+a/2,top+b/2];this.pan=origin;
    holder.classList.toggle('ma-expanded',scale>1);
    buttons.forEach(b=>{
      const k=b.dataset.zoom;
      b.disabled=k==='in'?scale===4:scale===1;
      if(k==='reset')b.textContent=scale===1?'全图':Math.round(scale*100)+'%';
    });
   };
   const center=(change,reset=false)=>{
    const pt=this.current?.center;
    this.scaleIndex=reset?0:Math.min(levels.length-1,Math.max(0,this.scaleIndex+change));
    paint(...(this.pan||pt||[x+w/2,y+h/2]));
   };
   buttons.forEach(b=>b.onclick=()=>{
    if(b.dataset.zoom==='in'&&!this.scaleIndex)this.pan=null;
    center(b.dataset.zoom==='in'?1:-1,b.dataset.zoom==='reset');
   });
   if(this.lastCode!==this.code){this.pan=null;this.lastCode=this.code}
   center(0);
   main.addEventListener('pointerdown',e=>{
    suppress=false;
    if(!this.scaleIndex||!e.isPrimary||e.button!==0)return;
    const matrix=main.getScreenCTM();if(!matrix)return;
    pan={x:e.clientX,y:e.clientY,start:origin,k:matrix.a,id:e.pointerId};
   });
   main.addEventListener('pointermove',e=>{
    if(!pan||e.pointerId!==pan.id)return;
    const dx=e.clientX-pan.x,dy=e.clientY-pan.y;
    if(!suppress&&Math.hypot(dx,dy)<5)return;
    if(!suppress){main.setPointerCapture(e.pointerId);holder.classList.add('ma-moving')}
    suppress=true;
    paint(pan.start[0]-dx/pan.k,pan.start[1]-dy/pan.k);
   });
   const end=()=>{pan=null;holder.classList.remove('ma-moving')};
   main.addEventListener('pointerup',end);main.addEventListener('pointercancel',end);
   main.addEventListener('lostpointercapture',end);
   main.addEventListener('click',e=>{if(suppress){e.stopPropagation();suppress=false}},true);
   main.addEventListener('keydown',e=>{
    if(['+','=','-','0'].includes(e.key)&&!e.ctrlKey&&!e.metaKey){
     e.preventDefault();if(!this.scaleIndex)this.pan=null;
     center(e.key==='-'?-1:1,e.key==='0');
    }
   });
 }
 inkStyle(){
   if(this.metric!=='netImport')return '';
   const pos=this.current.ev.val>=0,b=this.other?.ev?.val;
   const a=pos?'var(--ma-amber)':'var(--ma-primary)';
   const other=finite(b)&&(b>=0)===pos?'var(--ma-peer)':pos?'var(--ma-primary)':'var(--ma-amber)';
   return '--ma-a:'+a+';--ma-b:'+other;
 }
 wireTrend(){
   const rail=this.querySelector('.ma-chart svg[data-trend]');if(!rail)return;
   const panel=rail.closest('.ma-chart'),values=Array.from(panel.querySelectorAll('tbody tr'));
   const labels=Array.from(panel.querySelectorAll('thead th')).slice(1).map(c=>c.textContent);
   const guide=rail.querySelector('.ma-cross'),reading=panel.querySelector('.ma-observe');
   if(!values.length)return;
   let index=values.length-1;
   const sync=i=>{
    index=Math.max(0,Math.min(values.length-1,i));
    const x=8+index*304/Math.max(1,values.length-1);
    guide.setAttribute('d','M'+x+' 3V79');
    const cells=[...values[index].children];
    const info=cells.slice(1).map((td,i)=>labels[i]+' '+td.textContent);
    reading.textContent=[cells[0].textContent,...info].join('　');
    rail.setAttribute('aria-valuenow',index+1);
    rail.setAttribute('aria-valuetext',reading.textContent);
    values.forEach((r,k)=>r.classList.toggle('ma-index-on',k===index));
    for(const dot of rail.querySelectorAll('circle'))dot.setAttribute('r',Math.abs(+dot.getAttribute('cx')-x)<.2?'4':'2.3');
   };
   const locate=e=>{
    const matrix=rail.getScreenCTM();if(!matrix)return;
    sync(Math.round(((e.clientX-matrix.e)/matrix.a-8)/304*(values.length-1)));
   };
   rail.onpointermove=locate;rail.onclick=locate;
   rail.onkeydown=e=>{
    const step={ArrowLeft:-1,ArrowDown:-1,ArrowRight:1,ArrowUp:1,Home:-values.length,End:values.length}[e.key];
    if(step){e.preventDefault();sync(index+step)}
   };
   values.forEach((r,i)=>r.onpointerenter=()=>sync(i));
   sync(index);
 }
 draw(){
   const previous=this.querySelector('.ma-ranked')?.scrollTop||0;
   const target=this.contains?.(document.activeElement)?document.activeElement:null;
   const field=target?.getAttribute('data-key');
   const selector=field?'[data-key="'+field+'"]':target?.hasAttribute('data-area')?'.at-main .ma-chosen':
    ['ma','scope','mdim','mview','pick-code'].map(k=>target?.hasAttribute('data-'+k)?'[data-'+k+'="'+target.getAttribute('data-'+k)+'"]':'').find(Boolean);
   this.prepare();
   this.innerHTML=`<div class="ma-surface">${this.controls()}
    <div class="ma-layout"><div class="ma-left">${this.viewMode==='map'?this.geoStage():this.ranking()}</div>
    <aside class="ma-detail" style="${this.inkStyle()}" aria-label="省份数据" aria-live="polite">${this.detail()}</aside></div>${this.notes()}</div>`;
   const rank=this.querySelector('.ma-ranked');
   if(rank)rank.scrollTop=previous;
   if(selector)(this.querySelector(selector)||this.querySelector('[data-key=compare]')||this.querySelector('[data-ma=compare]'))?.focus({preventScroll:true});
   this.wireTrend();
   const main=this.querySelector('.at-main'),tip=this.querySelector('.at-tooltip');
   if(!main||!tip)return;
   this.zoomMap(main);
   main.onpointermove=e=>{
     if(e.pointerType==='touch'||e.buttons){tip.hidden=true;return}
     const c=e.target.dataset?.area,item=this.all.find(f=>f.code===c);
     if(!item){tip.hidden=true;return}
     const p=this.area(c);
     tip.textContent=short(item.name)+' · '+item.ev.text+(this.dim==='balance'&&this.metric==='netImport'&&finite(ratio(p))?'（规上发电/用电 '+format(ratio(p),1)+'%）':'');
     tip.hidden=false;
     const r=main.parentElement.getBoundingClientRect();
     const x=e.clientX-r.left,y=e.clientY-r.top;
     tip.style.left=Math.max(6,Math.min(x+14,r.width-(tip.offsetWidth||182)-6))+'px';
     tip.style.top=Math.max(6,y-(tip.offsetHeight||30)-10)+'px';
   };
   main.onpointerleave=()=>{tip.hidden=true};
   main.onkeydown=e=>{
     const p=e.target.closest('[data-area]');
     if(!p)return;
     if(e.key==='Enter'||e.key===' '){
       e.preventDefault();this.select(p.dataset.area);this.draw();
     }else if(['ArrowLeft','ArrowRight','ArrowDown','ArrowUp'].includes(e.key)){
       e.preventDefault();
       const ix=this.eligible.findIndex(f=>f.code===p.dataset.area);
       const step=['ArrowLeft','ArrowUp'].includes(e.key)?-1:1;
       this.select(this.eligible[(ix+step+this.eligible.length)%this.eligible.length].code);
       this.draw();
     }
   };
 }
}
if(!customElements.get('province-energy-map'))customElements.define('province-energy-map',ProvinceEnergyMap);
window.LabMap={render(container,focus){
 const map=document.createElement('province-energy-map');
 const f=String(focus||'').trim().replace(/^cn-/,'');
 if(f==='south')map.setAttribute('scope','south');
 else if(/^\d{2}$/.test(f))map.setAttribute('focus-code',f);
 container.replaceChildren(map);
}};
})();
