(() => {
  'use strict';
  const base='./assets/public-data/';
  const south=['44','45','53','52','46'];
  const generationUnit='亿千瓦时';
  const fuelNames={coal:'原煤产量',oil:'原油产量',gas:'天然气产量'};
  const names={total:'总发电量',hydro:'水力发电量',wind:'风力发电量',solar:'太阳能发电量',nuclear:'核能发电量',coalpower:'煤电发电量'};
  const inks=['#324f61','#376575','#387f87','#419d96','#6fbb9c','#bad78c'];
  const format=v=>Number.isFinite(v)?v.toLocaleString('zh-CN',{maximumFractionDigits:2}):'暂无同口径数据';
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const short=s=>s.replace(/维吾尔自治区|壮族自治区|回族自治区|特别行政区|自治区|省|市/g,'');
  const url=async f=>{const r=await fetch(base+f);if(!r.ok)throw Error(f);return r.json();};
  let atlas;
  function seriesChart(values,labels,units){
    const good=values.filter(Number.isFinite);
    if(!good.length)return '<p class="at-muted">此时间窗口暂无观测。</p>';
    const hi=Math.max(...good),lo=Math.min(...good),w=208,h=68;
    const x=i=>5+i*(w-10)/Math.max(1,values.length-1);
    const y=v=>hi===lo?30:6+(hi-v)/(hi-lo)*(h-13);
    let prev=false,d='',dots='';
    values.forEach((v,i)=>{if(!Number.isFinite(v)){prev=false;return;}d+=(prev?'L':'M')+x(i).toFixed(1)+' '+y(v).toFixed(1);prev=true;dots+='<circle cx="'+x(i)+'" cy="'+y(v)+'" r="1.8"><title>'+esc(labels[i])+' · '+format(v)+' '+units+'</title></circle>';});
    return '<svg viewBox="0 0 '+w+' '+h+'" aria-label="所选地区指标趋势" role="img"><path d="M4 61H204" stroke="#44616a" stroke-dasharray="2 3"/><path d="'+d+'" fill="none" stroke="#9dd8b1" stroke-width="2.4"/><g fill="#b2e2b3">'+dots+'</g></svg><div class="at-axis"><span>'+labels[0]+'</span><span>'+labels.at(-1)+'</span></div>';
  }
  class ProvinceEnergyMap extends HTMLElement {
    async connectedCallback(){
      this.scope=this.getAttribute('scope')==='south'?'south':'all';
      this.code=this.scope==='south'?'44':'37';this.freq='monthly';this.metric='total';this.period='';
      this.innerHTML='<p class="at-status" role="status">正在读取全国分省发电量与行政区边界…</p>';
      try{
        atlas ||= Promise.all([url('china-areas.json'),url('generation.json')]).catch(e=>{atlas=null;throw e;});
        [this.geo,this.data]=await atlas;if(!this.isConnected)return;
        this.regions=this.geo.features.filter(f=>f.code!=='sea');
        this.fuels={};
        const regions=new Map(this.regions.map(f=>[short(f.name),f.code]));
        for(const item of window.LabIntelData?.provinces?.series||[]){
          const metric=Object.keys(fuelNames).find(k=>fuelNames[k]===item.name),code=regions.get(item.region);
          if(!metric||!code||item.frequency!=='年度')continue;
          const group=this.fuels[metric] ||= {unit:item.unit,rows:{},links:{}};
          group.rows[code]=Object.fromEntries(item.points.filter(p=>Number.isFinite(p.value)).map(p=>[p.period,p.value]));
          for(const p of item.points)if(p.url)group.links[p.period]=p.url;
        }
        this.build();
      }catch{if(this.isConnected)this.innerHTML='<p class="at-status">地图数据暂时无法读取。<button type="button">重试</button></p>';this.querySelector('button')?.addEventListener('click',()=>this.connectedCallback());}
    }
    build(){
      this.innerHTML='<div class="at-head"><div><div class="at-kicker">发电量与能源供应</div><h2>中国分省能源地图</h2></div><div class="at-seg" role="group" aria-label="研究地域"><button data-scope="all">全国</button><button data-scope="south">南方五省区</button></div></div><div class="at-filters"><label>指标<select data-key="metric"></select></label><label>频率<select data-key="freq"><option value="monthly">月度</option><option value="yearly">年度</option></select></label><label>统计期<select data-key="period"></select></label><label>地区<select data-key="code"></select></label></div><div class="at-work"><div><div class="at-geo"><svg class="at-main" role="group" aria-label="中国省级行政区分色地图"></svg><div class="at-inset"><svg aria-hidden="true"></svg><span>南海诸岛</span></div><output class="at-tooltip" hidden></output></div><div class="at-legend"></div></div><aside class="at-detail" aria-live="polite"></aside></div><div class="at-notes"><span>统计来源 <a class="at-source" target="_blank" rel="noopener"></a> · <a class="at-raw" target="_blank" rel="noopener">原始数据 CSV ↗</a></span><span>边界 <a class="at-bound" target="_blank" rel="noopener">DataV GeoAtlas / 高德开放平台 ↗</a> · <a href="https://www.mfa.gov.cn/ziliao_674904/zgdt/" target="_blank" rel="noopener">中国地图资料 ↗</a></span></div><details class="at-info"></details>';
      const q=s=>this.querySelector(s);const main=q('.at-main'),inset=q('.at-inset svg');
      main.setAttribute('viewBox',this.geo.view.join(' '));inset.setAttribute('viewBox',this.geo.inset.join(' '));
      const defs='<defs><pattern id="atlas-nd" width="5" height="5" patternUnits="userSpaceOnUse"><rect width="5" height="5" fill="#314651"/><path d="M-1 1l2-2m-1 6l5-5m-1 6l2-2" stroke="#84949c" stroke-width=".8"/></pattern></defs>';
      const paths=this.geo.features.map(f=>'<path data-area="'+f.code+'" d="'+f.d+'" fill-rule="evenodd" vector-effect="non-scaling-stroke"'+(f.code==='sea'?' aria-hidden="true"':' role="button" tabindex="-1" aria-label="'+esc(f.name)+'"')+'/>').join('');
      const labels=new Set(['65','54','15','23','62','63','51','53','45','44','42','41','37','36','32','43','21','35','61','14','52']);
      main.innerHTML=defs+paths+this.regions.filter(f=>labels.has(f.code)).map(f=>'<text x="'+f.center[0]+'" y="'+f.center[1]+'" text-anchor="middle" dominant-baseline="central">'+short(f.name)+'</text>').join('');
      inset.innerHTML='<g>'+this.geo.features.filter(f=>['sea','44','45','46','71','81','82'].includes(f.code)).map(f=>'<path data-area="'+f.code+'" d="'+f.d+'" fill-rule="evenodd" vector-effect="non-scaling-stroke"/>').join('')+'</g>';
      q('.at-source').href=this.data.source;q('.at-source').textContent='Ember 中国电力数据 ↗';q('.at-bound').href=this.geo.source;
      
      this.onclick=e=>{const b=e.target.closest('[data-scope]');if(b){this.scope=b.dataset.scope;if(this.scope==='south'&&!south.includes(this.code))this.code='44';this.draw();return;}const p=e.target.closest('.at-main [data-area]');if(p&&this.allowed(p.dataset.area)){this.code=p.dataset.area;this.draw();}};
      this.onchange=e=>{const k=e.target.dataset.key;if(!k)return;this[k]=e.target.value;if(k==='metric'&&this.fuels[this.metric])this.freq='yearly';if(k==='freq'){this.period='';if(this.freq==='monthly'&&this.fuels[this.metric])this.metric='total';}this.draw();};
      main.onkeydown=e=>{const p=e.target.closest('[data-area]');if(!p)return;if(e.key==='Enter'||e.key===' '){e.preventDefault();p.dispatchEvent(new MouseEvent('click',{bubbles:true}));}else if(['ArrowLeft','ArrowRight','ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();const list=this.regions.filter(f=>this.allowed(f.code));const ix=list.findIndex(f=>f.code===p.dataset.area);const d=['ArrowLeft','ArrowUp'].includes(e.key)?-1:1;this.code=list[(ix+d+list.length)%list.length].code;this.draw();main.querySelector('[data-area="'+this.code+'"]').focus();}};
      const tip=q('.at-tooltip');main.onpointermove=e=>{const c=e.target.dataset.area;const f=this.regions.find(x=>x.code===c);if(!f||!this.allowed(c)){tip.hidden=true;return;}tip.textContent=short(f.name)+' · '+this.displayValue(c);tip.hidden=false;const r=main.parentElement.getBoundingClientRect();tip.style.left=Math.max(2,Math.min(e.clientX-r.left+10,r.width-tip.offsetWidth-3))+'px';tip.style.top=Math.max(2,Math.min(e.clientY-r.top-29,r.height-29))+'px';};main.onpointerleave=()=>{tip.hidden=true;};
      this.draw();
    }
    allowed(code){return code!=='sea'&&(this.scope==='all'||south.includes(code));}
    value(code){return this.table[code]?.[this.ix]??null;}
    displayValue(code){const v=this.value(code);return Number.isFinite(v)?format(v)+' '+this.unit:format(null);}
    draw(){
      const q=s=>this.querySelector(s);
      const choices=this.scope==='south'?{...names,...Object.fromEntries(Object.entries(fuelNames).filter(([k])=>this.fuels[k]))}:names;
      if(!Object.hasOwn(choices,this.metric))this.metric='total';
      q('[data-key="metric"]').innerHTML=Object.entries(choices).map(([id,n])=>'<option value="'+id+'">'+n+'</option>').join('');
      const fuel=this.fuels[this.metric],units=fuel?fuel.unit:generationUnit;this.unit=units;
      const source=this.data.frequencies[this.freq];const ticks=fuel?[...new Set(Object.values(fuel.rows).flatMap(row=>Object.keys(row)))].sort():source.periods;
      if(!ticks.includes(this.period))this.period=ticks.at(-1);
      this.ix=ticks.indexOf(this.period);this.table=fuel?Object.fromEntries(Object.entries(fuel.rows).map(([code,row])=>[code,ticks.map(t=>row[t]??null)])):source.metrics[this.metric];
      const eligible=this.regions.filter(f=>this.allowed(f.code));const selected=eligible.find(f=>f.code===this.code)||eligible[0];this.code=selected.code;
      this.querySelectorAll('[data-scope]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.scope===this.scope));
      q('[data-key="metric"]').value=this.metric;q('[data-key="freq"]').value=this.freq;
      q('[data-key="period"]').innerHTML=ticks.slice().reverse().map(v=>'<option>'+v+'</option>').join('');q('[data-key="period"]').value=this.period;
      q('[data-key="code"]').innerHTML=eligible.map(f=>'<option value="'+f.code+'">'+esc(f.name)+'</option>').join('');q('[data-key="code"]').value=this.code;
      const numbers=eligible.map(f=>this.value(f.code)).filter(Number.isFinite).sort((a,b)=>a-b);
      const top=numbers.at(-1)||0;
      const color=v=>Number.isFinite(v)?inks[Math.min(5,Math.floor(Math.sqrt(v/Math.max(top,1))*6))]:'url(#atlas-nd)';
      this.querySelectorAll('path[data-area]').forEach(p=>{const c=p.dataset.area,sea=c==='sea',on=this.allowed(c),picked=c===this.code;p.setAttribute('fill',sea?'#68838c':on?color(this.value(c)):'#223a46');p.setAttribute('class',sea?'at-sea':(on?'at-active':'at-out')+(picked?' at-picked':''));if(p.hasAttribute('role')){p.setAttribute('tabindex',picked?'0':'-1');p.setAttribute('aria-pressed',String(picked));p.setAttribute('aria-disabled',String(!on));p.setAttribute('aria-label',this.regions.find(f=>f.code===c).name+'，'+this.displayValue(c));}});
      q('.at-legend').innerHTML='<span>0</span><i style="background:linear-gradient(90deg,'+inks.join(',')+')"></i><span>'+format(top)+' '+units+'</span><span class="at-nokey">▨ 缺数</span>';
      const v=this.value(this.code),back=this.freq==='monthly'?this.period.replace(/^\d{4}/,String(+this.period.slice(0,4)-1)):String(+this.period-1);
      const prev=this.table[this.code]?.[ticks.indexOf(back)];const yoy=Number.isFinite(v)&&Number.isFinite(prev)&&prev!==0?(v/prev-1)*100:null;
      const a=Math.max(0,this.ix-(this.freq==='monthly'?11:9));const periods=ticks.slice(a,this.ix+1);const points=periods.map((_,i)=>this.table[this.code]?.[a+i]??null);
      q('.at-detail').innerHTML='<div class="at-meta">'+this.period+' · '+choices[this.metric]+'</div><h3>'+esc(selected.name)+'</h3><strong class="at-number">'+(Number.isFinite(v)?format(v):'—')+'</strong><span class="at-unit">'+(Number.isFinite(v)?units:'暂无同口径数据')+'</span><div class="at-yoy">'+(Number.isFinite(yoy)?'同比 '+(yoy>0?'+':'')+yoy.toFixed(1)+'%':'同比暂无可比基数')+'</div><div class="at-history">'+seriesChart(points,periods,units)+'</div><p class="at-coverage">'+(this.scope==='south'?'南方五省区专题':'全国分省')+' · 本期有值 '+numbers.length+' 个地区</p>';
      q('.at-source').href=fuel?'https://www.stats.gov.cn/sj/ndsj/':this.data.source;
      q('.at-source').textContent=fuel?'国家统计局《中国统计年鉴》 ↗':'Ember 中国电力数据 ↗';
      q('.at-raw').href=fuel?fuel.links[this.period]:source.raw;q('.at-raw').textContent=fuel?'原始统计表 ↗':'原始数据 CSV ↗';
      const note=q('.at-info');note.innerHTML=fuel?'<summary>数据口径</summary><p>统计年鉴披露分地区年度实物产量，表内空项保留为缺数。</p>':'<summary>发电量的统计口径</summary><p>Ember 综合国家统计局、中电联等公开资料，对省级发电量作拆分和校正。月值可能随年报修订。<a href="https://storage.googleapis.com/emb-prod-bkt-publicdata/public-downloads/ember_china_generation_methodology.pdf" target="_blank" rel="noopener">查阅方法说明 ↗</a></p>';
    }
  }
  if(!customElements.get('province-energy-map'))customElements.define('province-energy-map',ProvinceEnergyMap);
  window.LabMap={render(container,scope){const map=document.createElement('province-energy-map');if(scope==='south')map.setAttribute('scope','south');container.replaceChildren(map);}};
})();
