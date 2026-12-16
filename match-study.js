/* 新能源消纳研究。所有图表、逐时明细与打印内容使用同一份已校验结果。 */
(function(root){
  'use strict';
  const core=()=>root.MatchCore;
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const f=(n,d=1)=>Number.isFinite(n)?(Math.abs(n)<.5*10**(-d)?0:n).toLocaleString('zh-CN',{minimumFractionDigits:d,maximumFractionDigits:d}):'—';
  const pct=n=>n==null?'—':f(n,2)+'%';
  const hour=i=>core().pad(i)+':00';
  const diff=(a,b)=>a==null||b==null?'—':(a-b>=.005?'+':'')+f(a-b,2);
  const nameOf=(mode,x)=>mode==='both'?(x.strategy==='store'?'先储后送':'先送后储'):mode==='other'?(x.strategy==='store'?'先送后储':'先储后送'):core().presets[mode];
  const labelOf=(mode,x,y)=>y.single&&mode==='both'?'加装本地储能':nameOf(mode,x);
  const span=(n,min=1)=>f(n,min)+' 万千瓦时';
  const palette=['#166c67','#c36522','#3c67ae','#875786','#699334'];
  const clocks={all:'全天',solar:'10—16 时',noon:'仅午间 12—14 时',night:'仅晚峰 18—22 时'};
  const directions={both:'双向互济',ab:'仅甲送乙',ba:'仅乙送甲'};
  const releases={even:'按晚峰剩余时长均分',first:'晚峰前段优先放电'};
  const fields={minGen:'其他刚性电源最低出力（万千瓦）',load:'负荷比例（%）',pv:'光伏装机（万千瓦）',wind:'风电装机（万千瓦）',sea:'海上风电装机占比（%）',
    floor:'其他刚性供电占负荷（%）',power:'储能功率（万千瓦）',hours:'储能时长（小时）',initial:'初始荷电状态（%）',
    limit:'送端互济上限（万千瓦）',loss:'输送损耗率（%）',eff:'储能往返效率（%）'};
  const order=['none','storage','transfer','both','other'];
  const table=(heads,rows,active=-1)=>'<div class="ms-scroll"><table><thead><tr>'+heads.map(h=>'<th scope="col">'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+
    rows.map((row,i)=>'<tr'+(i===active?' class="ms-active"':'')+'>'+row.map((v,k)=>k?'<td>'+esc(v)+'</td>':'<th scope="row">'+esc(v)+'</th>').join('')+'</tr>').join('')+'</tbody></table></div>';
  function cards(cols){
    return '<div class="ms-cards">'+cols.map(([k,v,d,unit])=>'<article><small>'+k+'</small><strong>'+v+' <em>'+unit+'</em></strong><span>'+d+'</span></article>').join('')+'</div>';
  }
  function kpis(y){
    const s=y.set.both,b=y.set.none;
    return cards([
      ['减少风光余电',f(y.avoided),'其中午间 '+f(y.noon)+' 万千瓦时','万千瓦时'],
      ['新增风光供电量',f(y.extra),'按实际供到负荷的电量计算','万千瓦时'],
      ['风光逐时匹配率',pct(s.match),'较仅本地直供 '+(s.match==null?'—':diff(s.match,b.match)+' 个百分点'),''],
      ['晚峰储能放电',f(s.total.lateOut),'其中本期风光 '+f(s.total.storedGreen)+' 万千瓦时','万千瓦时']
    ]);
  }
  function resultRows(y,x){
    return order.filter(k=>y.set[k]).map(k=>{
      const r=y.set[k],v=r.total;
      return [labelOf(k,x,y),v.spill,v.noon,v.charge,v.release,v.send,v.receive,v.matched,r.match,r.absorption];
    });
  }
  const resultHeader=['方案','余电','午间余电','充电','放电','送出','受入','风光供电量','逐时匹配率','风光利用率'];
  function results(y,x){
    return table(resultHeader,resultRows(y,x).map(r=>r.map((v,i)=>i===0?v:i>7?pct(v):f(v))),y.single?1:3);
  }
  function finding(y,x){
    const r=y.set.both,p=y.set.other,t=r.total,remote=t.receive;
    const net=r.final-r.initial;
    const sentence=(n,d=1)=>Math.abs(n)<.5*10**(-d)?'持平':(n>0?'多 ':'少 ')+f(Math.abs(n),d)+' 万千瓦时';
    const choice=y.single?'储能只用本地风光余电回充，库存按小时结转。':Math.abs(t.matched-p.total.matched)<.05&&Math.abs(t.lateOut-p.total.lateOut)<.05?'两种先后顺序的风光供电量和晚峰放电量相同。':
      nameOf('both',x)+'与'+nameOf('other',x)+'相比，风光供电量'+sentence(t.matched-p.total.matched)+'，晚峰储能放电'+sentence(t.lateOut-p.total.lateOut)+'。';
    const note=(y.single?'':'本期送出 '+span(t.send)+'，受端收到 '+span(remote)+'。')+'储能放电中有 '+span(t.initialOut)+' 来自期初库存，未计入本期风光匹配。';
    const stored=(y.single?'':'输送损耗 '+span(t.lineLoss)+'，')+'储能损耗 '+span(t.batLoss)+'，期末比期初库存'+sentence(net)+'。';
    return {choice,note,stored};
  }
  function ledger(y){
    const s=y.set.both,t=s.total;
    return '<div class="ms-ledger"><div><small>本期可发风光</small><b>'+f(t.renew)+'</b></div><i>＝</i>'+
      [['直接供本地',t.direct],['送入储能',t.charge],['跨区送出',t.send],['剩余风光',t.spill]].map(([n,v])=>'<div><small>'+n+'</small><b>'+f(v)+'</b></div>').join('<i>＋</i>')+'</div>';
  }
  function plot(title,lines,unit,compact=false){
    const W=compact?540:980,H=compact?210:275,L=58,R=22,T=28,B=30;
    const vals=lines.flatMap(l=>l.values);
    const max=Math.max(0,...vals),min=Math.min(0,...vals);
    const k=10**Math.floor(Math.log10(Math.max(max-min,.01)/4));
    const step=max===min?1:([1,1.5,2,2.5,3,4,5,6,8,10].find(v=>v*k>=(max-min)/4)||10)*k;
    const high=Math.max(step,Math.ceil(max/step)*step),low=Math.floor(min/step)*step;
    const X=h=>L+h*(W-L-R)/23,Y=v=>T+(high-v)*(H-T-B)/(high-low);
    let svg='';
    for(const [a,b,n,c] of [[12,13,'午间','#f9eedc'],[18,21,'晚峰','#e0efee']]){
      svg+='<rect x="'+X(a-.47)+'" y="'+T+'" width="'+(X(b+.47)-X(a-.47))+'" height="'+(H-T-B)+'" fill="'+c+'"/><text x="'+X((a+b)/2)+'" y="18" text-anchor="middle">'+n+'</text>';
    }
    for(let v=low;v<=high+1e-8;v+=step){
      svg+='<path d="M'+L+' '+Y(v)+'H'+(W-R)+'" stroke="'+(Math.abs(v)<1e-9?'#748993':'#d7e3e7')+'"/><text x="'+(L-7)+'" y="'+(Y(v)+4)+'" text-anchor="end">'+f(v,step<1?3:step%1?1:0)+'</text>';
    }
    for(const h of [0,3,6,9,12,15,18,21,23]) svg+='<text x="'+X(h)+'" y="'+(H-8)+'" text-anchor="middle">'+(compact?h:hour(h))+'</text>';
    lines.forEach((l,i)=>{
      const p=l.values.map((v,h)=>X(h).toFixed(2)+','+Y(v).toFixed(2)).join(' ');
      if(l.bar){
        svg+=l.values.map((v,h)=>'<rect x="'+(X(h)-(X(1)-L)*.32)+'" y="'+Math.min(Y(0),Y(v))+'" width="'+(X(1)-L)*.64+'" height="'+Math.abs(Y(0)-Y(v))+'" fill="'+palette[i]+'" opacity=".85"/>').join('');
      }else svg+='<polyline points="'+p+'" fill="none" stroke="'+palette[i]+'" stroke-width="2.6" stroke-linejoin="round" '+(l.dash?'stroke-dasharray="6 4"':'')+'/>';
    });
    if(max===min)svg+='<text x="'+X(11.5)+'" y="'+Y(.46)+'" text-anchor="middle">当日各小时均为零</text>';
    if(!compact)for(let h=0;h<24;h++)svg+='<g data-hour="'+h+'"><line x1="'+X(h)+'" x2="'+X(h)+'" y1="'+T+'" y2="'+Y(low)+'" stroke="#385866" stroke-dasharray="3 3" opacity="0"/><rect x="'+X(h-.49)+'" width="'+(X(1)-L)+'" height="'+H+'" fill="transparent"/></g>';
    return '<figure><div class="ms-row"><h4>'+esc(title)+'</h4><small>'+esc(unit)+'</small></div><div class="ms-key">'+lines.map((l,i)=>'<span><b style="--c:'+palette[i]+'" class="'+(l.dash?'dashed':'')+'"></b>'+esc(l.name)+'</span>').join('')+'</div>'+
      '<div class="ms-plot"><svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="'+esc(title)+'">'+svg+'</svg></div></figure>';
  }
  const zoneName=(x,k)=>esc(x[k].label);
  function charts(rows,x,key,compact=false){
    const a=rows.map(r=>r[key]),label=zoneName(x,key);
    const line=(name,fn,opts={})=>({name,values:a.map(fn),...opts});
    const curves=[
      line('负荷',r=>r.load),
      line('光伏',r=>r.pv),line('风电',r=>r.wind),
      line('本地可接纳上限',r=>r.load-r.floor,{dash:true}),line('风光合计',r=>r.renew)];
    const flows=[line('充电为正、放电为负',r=>r.charge-r.release,{bar:true}),line('送出为正、受入为负',r=>r.send-r.receive),line('剩余风光',r=>r.spill)];
    return plot(label+' · 负荷与风光出力',curves,'万千瓦',compact)+plot(label+' · 储能与互济',flows,'万千瓦',compact);
  }
  function trace(y,x,key,idx){
    const d=y.set.both.days[idx],rows=y.set.both.rows.slice(idx*24,idx*24+24);
    const a=rows.map(v=>v[key]),z=x[key],cap=z.power*z.hours;
    return '<div class="ms-trace">'+charts(rows,x,key)+
      '<div class="ms-read"><label>逐时读数 <input type="range" min="0" max="23" value="12" aria-label="查看小时"></label><output></output></div>'+
      '<h4>储能库存 · 每小时末（万千瓦时）</h4><div class="ms-soc">'+a.map((r,i)=>'<button data-soc="'+i+'" title="'+hour(i)+' 时段末 '+f(r.end,2)+' 万千瓦时" aria-label="'+hour(i)+' 时段末 '+f(r.end,2)+' 万千瓦时"><b style="height:'+(cap?100*r.end/cap:0)+'%"></b><small>'+core().pad(i)+'</small></button>').join('')+'</div>'+
      '<p>'+d.day+'　日初 '+f(a[0].begin)+'，日末 '+f(a[23].end)+'，储能容量 '+span(cap)+'。逐时绘制期末库存，跨日延续。</p></div>'+
      '<details><summary>查看当天 24 个小时的电量平衡</summary>'+
      table(['起点','负荷','风电','光伏','刚性供电','直供','充电','放电','送出','受入','余电','期末库存','其余供电'],a.map(r=>[hour(r.h),...[r.load,r.wind,r.pv,r.floor,r.direct,r.charge,r.release,r.send,r.receive,r.spill,r.end,r.rest].map(v=>f(v))]))+
      '<p>单位为万千瓦时。其余供电是扣除本期风光匹配电量和期初库存放电后的负荷，含其他刚性供电，不能据此判断缺电。</p></details>';
  }
  function wire(box,rows,key){
    const bar=box.querySelector('.ms-read input');
    if(!bar)return;
    const view=h=>{
      const r=rows[h][key];
      bar.value=h;
      box.querySelectorAll('[data-hour]').forEach(el=>el.firstChild.setAttribute('opacity',+el.dataset.hour===h?'1':'0'));
      box.querySelectorAll('[data-soc]').forEach(n=>n.setAttribute('aria-pressed',String(+n.dataset.soc===h)));
      box.querySelector('.ms-read output').textContent=hour(h)+'　负荷 '+f(r.load)+'　风光 '+f(r.renew)+'　充 '+f(r.charge)+'　放 '+f(r.release)+'　送 '+f(r.send)+'　受 '+f(r.receive)+'　余电 '+f(r.spill)+'　期末库存 '+f(r.end)+' 万千瓦时';
    };
    box.querySelectorAll('[data-hour]').forEach(n=>n.onpointerenter=n.onclick=()=>view(+n.dataset.hour));
    box.querySelectorAll('[data-soc]').forEach(n=>n.onclick=()=>view(+n.dataset.soc));
    bar.oninput=()=>view(+bar.value);view(12);
  }
  function continuityText(s){
    return s.days+' 天中有 '+s.charged+' 天回充、'+s.released+' 晚放电。'+
      (s.longest?'最长连续 '+s.longest+' 晚未放电。':'')+
      (s.released?'单晚放电量'+(s.days===1?'为 '+span(s.largest):'最低 '+span(s.smallest)+'，最高 '+span(s.largest))+'。':'');
  }
  function dayTable(y,x,key){
    const dd=y.set.both.days;
    const stat=core().continuity(dd,key);
    const rows=dd.map(d=>{
      const get=k=>key==='all'?d.a[k]+d.b[k]:d[key][k];
      const suffix=key==='all'?'':key.toUpperCase();
      return [d.day,...[d['begin'+suffix],get('charge'),get('send'),get('noon'),
        get('lateOut'),get('lateGreen'),d['end'+suffix],get('spill')].map(n=>f(n))];
    });
    return '<div class="ms-row"><h3>每天能给晚峰留多少电</h3>'+
      (y.single?'':pick('daily','统计范围',{all:'两地合计',a:x.a.label,b:x.b.label},key))+'</div>'+
      '<p class="ms-note">'+continuityText(stat)+'</p>'+
      '<p>电量单位为万千瓦时。日末库存结转到次日。晚峰 18—22 时内有放电即计入放电天数，放电天数不代表整晚都能满功率供电。晚峰风光供电含同时段直供、受入和本期风光放电。</p>'+
      table(['日期','日初库存','当日充电','当日送出','午间余电','晚峰放电','晚峰风光供电','日末库存','全日余电'],rows);
  }
  function cases(y,x,source){
    const r=y.set.both,v=r.total,t=finding(y,x);
    const step=core().example;
    const examples=[[false,0,100,'同时发用'],[true,0,100,'发用错时'],[true,1,100,'错时，储能无损'],[true,1,90,'错时，储能有损']].map(([late,p,e,name])=>{
      const z=step(source,late,p,e);
      return [name,'12 时',late?'19 时':'12 时','100%',pct(z.match),f(z.total.batLoss,2)];
    });
    return '<h3>电量相同，匹配结果为何不同</h3><p>设全天只有 1 千瓦时光伏、1 千瓦时用电。期初库存为零，其他刚性供电为零，不跨区。储能可在一个小时内接收全部光伏。</p>'+
      table(['情景','光伏发电','用电','总量覆盖','逐时匹配率','损耗（千瓦时）'],examples)+
      '<p class="ms-note">年度绿电合同或凭证不提供逐时交付信息。这里核对同一时段的电量，不能据此核发绿证、抵扣碳排放或认定省级非化石能源消费量。</p>'+
      '<h3>当前情景如何核对</h3>'+ledger(y)+
      '<p>'+t.note+t.stored+'</p>'+
      table(['核对项','计算方法','结果'],[
        ['风光利用率','（可发风光 − 剩余风光）÷ 可发风光',pct(r.absorption)],
        ['风光供电量','本地直供 + 互济受入 + 本期风光经储能放电',span(v.matched)],
        ['风光逐时匹配率','风光供电量 ÷ 用电量',pct(r.match)],
        ['晚峰风光匹配率','晚峰匹配电量 ÷ 晚峰用电量',pct(r.night)],
        ['期末本期风光库存','扣除期末仍保留的初始库存',span(r.finalGreen)],
        ['内部平衡误差','风光去向、两地送受、储能、负荷校验',r.error<1e-5?'小于 0.00001 万千瓦时':'需核查']])+
      '<p>风光利用率按发电侧计算，充入储能或送出即计入。逐时匹配按用电侧计算，仅计到达负荷的部分。期末未放电库存、损耗和未溯源的期初库存放电不计入逐时匹配。分母为零时显示“—”。</p>';
  }
  function sourceNote(data){
    return '<details><summary>数据、方法及适用范围</summary><p>五省区采用 <a href="'+esc(data.source)+'" target="_blank" rel="noopener noreferrer">CEpower 2025 情景原始曲线 ↗</a>。原表的 8,760 个小时从 2024-01-01 到 2024-12-30，含闰日。保留原始小时标签，不代表该年实绩。样本年按原表取值，未按月拼接。</p>'+
      '<p>负荷按平台五省区年用电参考量与负荷形状等比例分摊。风电和光伏分别按参考装机与同小时容量因子相乘，默认用陆上风电形状。沿海省区可调海上占比。装机、年电量和储能功率均来自平台迎峰模型参考参数。其他刚性供电、互济上限与损耗、储能时长和效率是情景假设。</p>'+
      table(['省区','年用电（亿千瓦时）','风电（万千瓦）','光伏（万千瓦）','储能（万千瓦）'],Object.values(data.regions).map(z=>[z.name,z.annual,z.wind,z.pv,z.power]))+
      '<p>先扣除其他固定占用的负荷，再按同小时风光与可接纳空间的较小值计算直供。仅将剩余风光用于本地储能或增量互济。送出受送端余电、通道上限、受端剩余空间同时约束。受入和送出按损耗率折算，不重复计算。同一小时不双向传送，也不把受入电再转存或转送。未消化部分记作风光余电，不能等同于实测弃风弃光。</p>'+
      '<p>储能仅用本地剩余风光回充。每小时末库存等于期初库存加充电量乘充电效率、减放电量除以放电效率。充、放电效率均取往返效率的平方根。容量按功率乘时长，忽略自放电。期初库存来源未知，放电时优先扣除，期末库存不强制清零。晚峰放电只供应本地剩余空间，均分方式按当时库存与剩余时长计算。</p>'+
      '<p>午间为 12:00 至 14:00，晚峰为 18:00 至 22:00，均不含终点。午间限定和晚峰限定仅改变对应操作的小时。模型不安排常规机组启停，不核定实际跨省送电能力，也未计算实际缺口。参考 <a href="https://docs.pypsa.org/v1.0.5/user-guide/optimization/storage/" target="_blank" rel="noopener noreferrer">PyPSA 储能电量平衡 ↗</a>。</p>'+
      '<details><summary>原始文件版本及许可</summary><p>'+esc(data.note)+'</p>'+Object.entries(data.blobs).map(([n,k])=>'<p>'+esc(n)+'.csv　'+esc(k)+'</p>').join('')+'<pre>'+esc(data.license)+'</pre></details></details>';
  }
  function overview(y,x,input){
    const t=finding(y,x),v=y.set.both.total;
    return '<h3>'+(y.single?'比较有无本地储能的差异':'同一组风光和负荷，比较五种安排')+'</h3><p>电量单位为万千瓦时。午间取 12—14 时，晚峰取 18—22 时。高亮行是当前方案。</p>'+results(y,x)+
      '<div class="ms-note"><b>'+(y.single?'储能如何使用':'先储还是先送')+'</b><p>'+t.choice+'</p><p>'+t.stored+'未放出的本期风光库存为 '+span(y.set.both.finalGreen)+'。</p></div>'+
      '<h3>可发风光去了哪里</h3>'+ledger(y)+
      '<p>'+t.note+(y.single?'本地负荷 ':'两地总负荷 ')+span(v.load)+'，风光可发电量 '+span(v.renew)+'。充电与送出均按输入端计量。</p>'+
      table(['地区','负荷','风电','光伏','直接供本地','送出','受入','晚峰放电','风光余电','逐时匹配'],(input.single?['a']:['a','b']).map(k=>{
        const s=y.set.both[k];return [x[k].label,...[s.load,s.wind,s.pv,s.direct,s.send,s.receive,s.lateOut,s.spill].map(n=>f(n)),pct(core().ratio(s.matched,s.load))];
      }))+'<p class="ms-mini">逐时匹配按实际供到负荷的风光电量计算。风光余电是给定刚性供电和调节能力下尚未安排的部分。其余供电由其他电源或既有来电承担。</p>';
  }
  const params=(x,k,local)=>{
    const r=x[k];
    return (local?'':('风电 '+r.wind+'、光伏 '+r.pv+' 万千瓦，负荷 '+r.load+'%，海风 '+r.sea+'%，'))+
      '刚性供电 '+r.floor+'%'+(r.minGen?'，最低 '+r.minGen+' 万千瓦':'')+'，储能 '+r.power+' 万千瓦 × '+r.hours+' 小时，期初 '+r.initial+'%';
  };
  function report(y,x,ip,key,idx,local){
    const s=y.set.both,t=finding(y,x),d=s.days[idx],v=s.total;
    return '<section class="ms-report"><header>能源电力供需实验室　/　典型时段研究<span>'+esc(ip.start)+' 至 '+esc(s.days.at(-1).day)+'　'+ip.days+' 天</span></header>'+
      '<h2>'+zoneName(x,'a')+(ip.single?'':'、'+zoneName(x,'b'))+'风光消纳与源荷时序匹配</h2>'+
      '<p>'+labelOf('both',x,y)+'方案较仅本地直供减少午间风光余电 '+span(y.noon)+'，晚峰储能放电 '+span(v.lateOut)+'。'+t.choice+'</p>'+
      kpis(y)+'<h4>方案比较 · 样本期合计，电量单位为万千瓦时</h4>'+results(y,x)+
      '<h4>'+esc(d.day)+'　逐时曲线 · '+labelOf('both',x,y)+'</h4><div class="ms-plots">'+charts(s.rows.slice(idx*24,idx*24+24),x,key,true)+'</div>'+
      '<p><b>连续晚峰　</b>'+continuityText(core().continuity(s.days))+'</p>'+
      '<p><b>电量核对　</b>'+t.note+t.stored+'期末本期风光库存 '+span(s.finalGreen)+'。</p>'+
      '<p><b>主要参数　</b>'+zoneName(x,'a')+' '+params(x,'a',local)+'。'+(ip.single?'':zoneName(x,'b')+' '+params(x,'b',local)+'。'+directions[x.direction]+'，送端上限 '+x.limit+' 万千瓦，'+clocks[x.tieWindow]+'，输送损耗 '+x.loss+'%。')+
      '储能往返效率 '+x.eff+'%，'+releases[x.release]+'，'+clocks[x.fill]+'回充。</p>'+
      '<footer>'+(local?'采用本地导入的逐时数据。':'采用 CEpower 2025 情景的五省区曲线与平台模型参数。保留原表 2024 年日期标签。')+'午间和晚峰分别为 12—14 时和 18—22 时，均不含终点。风光利用按发电侧计，匹配按用电侧计。余电及晚峰放电只代表给定假设下的结果。</footer></section>';
  }
  const columns={load:'负荷',wind:'风电',pv:'光伏',renew:'可发风光',floor:'其他刚性供电',direct:'风光直供',charge:'充电',release:'放电',storedGreen:'本期风光放电',initialOut:'期初库存放电',begin:'时初库存',end:'时末库存',unknown:'时末未溯源库存',batLoss:'储能损耗',send:'送出',receive:'受入',lineLoss:'输送损耗',spill:'风光余电',matched:'供到负荷风光',rest:'其余供电'};
  function csv(y,x,ip,local){
    const rows=[['风光消纳与源荷时序匹配',local?'本地输入':'CEpower 2025 模型情景，2024 原表日期',ip.start,ip.days+'天'],
      ['功率按万千瓦、电量按万千瓦时。小时按起点，午间12至14时、晚峰18至22时，均不含结束时间。'],
      ['方案比较',...resultHeader.slice(1).map((h,i)=>i>=7?h+'（%）':h)],...resultRows(y,x),
      ['运行方式',labelOf('both',x,y),...(ip.single?[]:[directions[x.direction],clocks[x.tieWindow]]),releases[x.release],clocks[x.fill]+'回充'],
      ...(ip.single?['eff']:['limit','loss','eff']).map(k=>[fields[k],x[k]])];
    for(const k of ip.single?['a']:['a','b']){
      rows.push([k==='a'?'甲地':'乙地',x[k].label]);
      for(const p of local?['floor','minGen','power','hours','initial']:['pv','wind','load','sea','floor','minGen','power','hours','initial'])rows.push([fields[p],x[k][p]]);
    }
    rows.push(['当前方案','减少余电','午间减少余电','新增风光供电量','期末本期风光库存','平衡误差'],
      [labelOf('both',x,y),y.avoided,y.noon,y.extra,y.set.both.finalGreen,y.set.both.error],
      ['统计范围','样本天数','回充天数','晚峰放电天数','最长连续未放电晚数','单晚最少放电','单晚最多放电']);
    for(const k of ip.single?['a']:['all','a','b']){
      const v=core().continuity(y.set.both.days,k);
      rows.push([k==='all'?'两地合计':x[k].label,v.days,v.charged,v.released,v.longest,v.smallest,v.largest]);
    }
    rows.push(['日期','地区','日初库存','当日充电','晚峰放电','晚峰风光供电','午间余电','当日余电','当日送出','当日受入','日末库存']);
    for(const d of y.set.both.days)for(const k of ip.single?['a']:['a','b']){
      const r=d[k];rows.push([d.day,x[k].label,k==='a'?d.beginA:d.beginB,r.charge,r.lateOut,r.lateGreen,r.noon,r.spill,r.send,r.receive,k==='a'?d.endA:d.endB]);
    }
    rows.push(['日期','小时起点','地区',...Object.values(columns)]);
    for(const d of y.set.both.rows)for(const k of ip.single?['a']:['a','b'])rows.push([d.day,hour(d.h),x[k].label,...Object.keys(columns).map(key=>d[k][key])]);
    if(!local)rows.push(['资料来源','CEpower Development Team · Apache-2.0','https://github.com/Zheng-Energy/CEpower/tree/main/input/profiles/2025']);
    return rows;
  }
  function toCSV(table){
    return '\ufeff'+table.map(row=>row.map(v=>{
      const a=typeof v==='number'?String(+v.toFixed(7)):String(v??'').replace(/^([=+@-])/,"'$1");
      return '"'+a.replace(/"/g,'""')+'"';
    }).join(',')).join('\r\n');
  }
  const opt=(k,t,w)=>'<option value="'+esc(k)+'"'+(String(w)===String(k)?' selected':'')+'>'+esc(t)+'</option>';
  const pick=(k,t,vals,w)=>'<label>'+t+'<select data-p="'+k+'">'+Object.entries(vals).map(([v,n])=>opt(v,n,w)).join('')+'</select></label>';
  const input=(p,x)=>{
    const [id,k]=p.includes('.')?p.split('.'):['',p];
    return '<label>'+fields[k]+'<input type="number" min="0" step="any" required data-p="'+p+'" value="'+(id?x[id][k]:x[k])+'"></label>';
  };
  function controls(x,data,custom){
    const rs=Object.fromEntries(Object.entries(data.regions).map(([id,p])=>[id,p.name]));
    const ip=custom?.single;
    const section=(id,z)=>{
      const r=x[id];
      return '<fieldset><legend>'+z+' · '+esc(r.label)+'</legend><div class="ms-grid">'+
        (custom?'':(['load','pv','wind',...(data.regions[r.id].sea?['sea']:[])].map(k=>input(id+'.'+k,x)).join('')))+
        ['floor','minGen','power','hours','initial'].map(k=>input(id+'.'+k,x)).join('')+'</div></fieldset>';
    };
    return (custom?'<p class="ms-note">已使用本地输入　'+esc(custom.start)+' 起 '+custom.days+' 天。'+(ip?'单地模式，不计互济。':'按相同时钟核算两地。')+'装机与负荷比例不再缩放。<button data-act="clear">清除并返回示例</button></p>':
      '<div class="ms-controls">'+pick('a.id','甲地',rs,x.a.id)+pick('b.id','乙地',rs,x.b.id)+
      '<label>原表起始日<input data-p="start" type="date" min="'+data.first+'" max="'+data.last+'" value="'+esc(x.start)+'"></label>'+
      pick('days','连续样本',{1:'1 天',7:'7 天',30:'30 天',365:'完整样本年'},x.days)+
      pick('strategy','余电安排',{store:'先储后送',tie:'先送后储'},x.strategy)+'</div>')+
      '<div class="ms-presets">'+(custom?'':'<button data-act="base">滇粤春季七日</button><button data-act="summer">滇粤夏季七日</button>')+
      '<button data-act="short">两小时储能</button><button data-act="four">四小时储能</button>'+
      (ip?'':'<button data-act="pause">暂停互济</button><button data-act="swap">切换先后顺序</button>')+'</div>'+
      '<details class="ms-settings"><summary>'+(ip?'调整储能和刚性供电':custom?'调整储能、刚性供电和互济条件':'调整风光、储能、刚性供电和互济条件')+'</summary>'+
      '<p>其他刚性供电按负荷比例和最低出力中较大者预留，以本地负荷为限。固定功率方式可将比例设为零。'+(ip?'':'互济只使用本地剩余风光。')+'储能仅向本地晚峰放电，初始库存不计入本期风光匹配。</p>'+
      '<div class="ms-two">'+section('a','甲地')+(ip?'':section('b','乙地'))+'</div>'+
      '<fieldset><legend>'+(ip?'充放电条件':'充放电和送受条件')+'</legend><div class="ms-grid">'+input('eff',x)+pick('fill','回充时间',{all:'全天有余电时',noon:'仅午间 12—14 时',solar:'10—16 时'},x.fill)+pick('release','放电方式',releases,x.release)+
      (ip?'':input('limit',x)+input('loss',x)+pick('direction','送电方向',directions,x.direction)+pick('tieWindow','互济可用时段',clocks,x.tieWindow))+
      '</div></fieldset><p>输入完成后自动更新。'+(custom?'本地输入默认不预留刚性供电，储能功率默认为零，跨区互济默认关闭。':'日期取自模型原表，不代表当日实绩。若选择完整样本年，将从原表首日开始连续计算。')+'</p></details>';
  }
  function download(name,table){
    const url=URL.createObjectURL(new Blob([toCSV(table)],{type:'text/csv;charset=utf-8'}));
    const a=document.createElement('a');a.href=url;a.download=name+'.csv';document.body.append(a);
    a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
  }
  function template(){
    const head=['时间','甲负荷','甲风电','甲光伏','乙负荷','乙风电','乙光伏'];
    return [head,...Array.from({length:24},(_,h)=>['2025-04-01 '+hour(h),100,15,h>=10&&h<=15?125:0,120,8,h>=10&&h<=15?30:0])];
  }
  async function render(host,given,launch=null){
    host.innerHTML='<p role="status">正在读取五省区同小时风光与负荷曲线…</p>';
    try{
      let data=given;
      if(!data){
        const res=await fetch('./data/forecast/source-hourly.json');
        if(!res.ok)throw Error('未能加载五省区风光与负荷曲线。');
        data=await res.json();
      }
      const M=core(),F=root.FlexCore,U=root.FlexStudy;
      let x=M.defaults(data),custom=null,ip=null,y=null,active='effect',idx=0,key='a',daily='all',version=0;
      const pair=!given&&/^#load\/match\/([a-z]{2})-([a-z]{2})$/.exec(root.location.hash);
      if(pair&&pair[1]!==pair[2]&&data.regions[pair[1]]&&data.regions[pair[2]]){
        x.a=M.zone(data,pair[1]);x.b=M.zone(data,pair[2]);
      }
      const offer=launch?.offer||(!given&&U.pending?.id===x.a.id?U.pending:null);
      U.pending=null;U.compact(host);
      if(given&&offer){
        x.a=M.zone(data,offer.id);x.b=M.zone(data,offer.id==='gd'?'yn':'gd');
      }
      if(offer||launch?.joint)active='response';
      let plan=U.init(offer),J=null,target=100,stats=null;
      host.innerHTML='<div class="ms"><header class="ms-head"><div><small>能源电力供需实验室　 /　南方区域</small><h2>'+(given?'新能源消纳与源荷时序匹配':'逐时试算')+'</h2></div>'+
        '<div class="ms-tools">'+(launch?.back?'<button data-act="capacity">返回典型日测算</button>':'')+'<button data-act="reset">恢复示例</button><button data-act="csv" class="major">导出测算表</button><button data-act="print">打印一页简报</button></div></header>'+
        '<p class="ms-note ms-context"></p><div class="ms-current" aria-live="polite"></div><div class="ms-form"></div>'+
        '<details class="ms-files"><summary>导入本地逐时数据 · 仅在本页计算</summary>'+
        '<p>采用同一时区，首行可写表头。按时间、甲负荷、甲风电、甲光伏排列，可追加乙负荷、乙风电、乙光伏。风光填可发出力。每小时一行，从零点起填连续整日，最多 366 天。选择文件前确认单位。导入后可调整刚性供电、储能与互济条件。</p>'+
        '<div class="ms-tools"><button data-act="template">下载示例 CSV（万千瓦）</button><label>输入单位<select aria-label="输入单位" data-unit><option value="1">万千瓦</option><option value="0.1">MW</option></select></label><input type="file" accept=".csv,.txt,.tsv" aria-label="选择逐时曲线"></div></details>'+
        '<p role="alert" hidden></p>'+
        '<div class="ms-tabs" role="group" aria-label="选择分析视图"><button data-tab="effect">方案比较</button><button data-tab="response">需求响应与风光消纳</button><button data-tab="flow">逐时曲线</button><button data-tab="day">连续晚峰</button><button data-tab="proof">匹配口径</button></div>'+
        '<div class="fx-config"></div><p class="fx-error" role="status" hidden></p><div class="ms-panel"></div><div class="ms-foot">'+sourceNote(data)+
        (given?'':'<div class="ms-links"><a href="#tools/flex-demand">典型日需求响应 →</a><a href="#load/compare">负荷对比与充电移峰 →</a><a href="#tools/load-balance">同期出力校核 →</a><a href="#tools/green-power-carbon">年度绿电与成本 →</a></div>')+
        '</div><div class="ms-paper"></div></div>';
      const box=host.querySelector('.ms'),get=q=>box.querySelector(q);
      const out=get('.ms-panel'),err=get('[role=alert]'),file=get('[type=file]');
      function buttons(on){
        box.querySelectorAll('[data-act="print"],[data-act="csv"],[data-tab]').forEach(b=>b.disabled=!on);
      }
      function invalid(e){
        y=null;J=null;stats=null;out.replaceChildren();get('.fx-config').replaceChildren();get('.fx-error').hidden=true;get('.ms-current').replaceChildren();get('.ms-paper').replaceChildren();
        err.textContent=e.message;err.hidden=false;buttons(false);
      }
      function paint(redraw=true){
        try{paintContent(redraw)}
        catch(e){
          J=null;
          get('.fx-error').hidden=false;get('.fx-error').textContent=e.message;
          get('.ms-current').replaceChildren();get('.ms-paper').replaceChildren();
          get('[data-act="csv"]').disabled=true;get('[data-act="print"]').disabled=true;
          if(active==='day')get('.fx-support')?.replaceChildren();else out.replaceChildren();
        }
      }
      function paintContent(redraw){
        if(!y)return;
        box.querySelectorAll('[data-tab]').forEach(b=>b.setAttribute('aria-pressed',String(active===b.dataset.tab)));
        get('.fx-error').hidden=true;buttons(true);
        const days=y.set.both.days;
        if(redraw)get('.fx-config').innerHTML=active==='response'?U.form(ip,x,plan):'';
        if(!stats)stats=U.reliability(ip,x,y,target);
        if(active==='response'&&!J)J=F.joint(ip,x,y.set.both,plan.side,plan.caps,plan.cfg);
        if(idx>=days.length)idx=0;
        if(ip.single)key='a';
        const site=zoneName(x,'a')+(ip.single?'':'和'+zoneName(x,'b'));
        get('.ms-context').innerHTML=(custom?'本地曲线':'五省区模型情景')+'　'+site+'　·　'+esc(ip.start)+' 至 '+days.at(-1).day+'　·　'+ip.days*24+' 小时。'+(custom?'所有结果仅对导入样本有效。':'日期沿用原表标签。模型结果不代表调度实绩。');
        get('.ms-current').innerHTML='<div class="ms-row"><h3>'+site+' · '+labelOf('both',x,y)+'</h3><small>与仅本地直供相比　/　全时段合计</small></div>'+kpis(y);
        const siteChoices={a:x.a.label,...(ip.single?{}:{b:x.b.label})};
        const selectors='<div class="ms-tools">'+pick('key','曲线地区',siteChoices,key)+
          pick('idx','查看日期',Object.fromEntries(days.map((z,i)=>[i,z.day])),idx)+
          '<button data-act="high"'+(days.some(d=>d[key].spill>1e-7)?'':' disabled')+'>定位余电最多日</button>'+
          '<button data-act="peak"'+(days.some(d=>d[key].lateOut>1e-7)?'':' disabled')+'>定位放电最多日</button></div>';
        if(active==='response'){
          const dp=pick('idx','查看日期',Object.fromEntries(days.map((z,i)=>[i,z.day])),idx);
          get('.ms-current').innerHTML='<div class="ms-row"><h3>'+zoneName(x,plan.side)+'移峰 · '+(ip.single?'本地':'两地合计')+'消纳</h3><small>与同条件、未响应方案相比　/　全期合计</small></div>'+U.jointStats(J);
          out.innerHTML=U.jointView(y,x,J,idx,dp,target);
          get('.ms-paper').innerHTML=U.jointPaper(ip,x,y,J,idx,plan.source,!!custom);
          return;
        }
        if(active==='effect'){
          out.innerHTML='<div class="fx-info">'+stats.message+'<button data-act="sense">查看刚性供电敏感性</button></div>'+overview(y,x,ip)+'<div class="ms-row"><h3>选日查看时序</h3>'+selectors+'</div><div class="ms-plots">'+charts(y.set.both.rows.slice(idx*24,idx*24+24),x,key,true)+'</div>';
        }else if(active==='flow'){
          out.innerHTML=selectors+trace(y,x,key,idx);
          wire(out,y.set.both.rows.slice(idx*24,idx*24+24),key);
        }else if(active==='day'){
          if(redraw||!get('.fx-support'))out.innerHTML='<div class="fx-support"></div>'+dayTable(y,x,daily);
          const el=get('.fx-support'),prev=el.querySelector('[data-fd="target"]');
          if(!redraw&&prev){
            const temp=document.createElement('div');temp.innerHTML=U.sensitivityView(ip,x,y,target,stats);
            const heading=el.firstElementChild;temp.firstElementChild.remove();
            while(heading.nextSibling)heading.nextSibling.remove();
            el.append(...temp.childNodes);
          }else el.innerHTML=U.sensitivityView(ip,x,y,target,stats);
        }
        else out.innerHTML=cases(y,x,data);
        get('.ms-paper').innerHTML=active==='day'?U.supportPaper(ip,x,y,target,stats,!!custom):report(y,x,ip,key,idx,!!custom);
      }
      function calc(){
        try{
          M.validate(x);
          ip=custom||M.series(data,x);
          y=M.compare(ip,x);J=null;stats=null;
          err.hidden=true;buttons(true);paint();
        }catch(e){invalid(e)}
      }
      function form(open=false){
        get('.ms-form').innerHTML=controls(x,data,custom);
        get('.ms-settings').open=open;
        calc();
      }
      function reset(){
        version++;custom=null;file.value='';get('[data-unit]').value='1';
        x=M.defaults(data);plan=U.init();target=100;key='a';daily='all';idx=0;active='effect';
      }
      function update(el){
        const k=el.dataset.p,v=el.value,fd=el.dataset.fd;
        if(fd){
          const n=el.type==='number'?el.valueAsNumber:v;
          if(fd==='target'){
            if(!Number.isFinite(n)||n<=0||n>1e5){get('.fx-error').textContent='请输入大于 0 且不超过 100000 的支撑功率。';get('.fx-error').hidden=false;
              get('[data-act="csv"]').disabled=true;get('[data-act="print"]').disabled=true;
              const heading=get('.fx-support').firstElementChild;while(heading.nextSibling)heading.nextSibling.remove();return}
            target=n;stats=null;
          }else{
            U.jointChange(plan,fd,n,ip,x,custom);J=null;
            if(fd.startsWith('kw'))get('.fx-joint .ms-mini').firstChild.textContent=get('.fx-joint .ms-mini').textContent.replace(/^[^。]+/,'手动功率假设');
          }
          paint(fd==='window'||fd==='side');return;
        }
        if(!k)return;
        if(k==='daily'){daily=v;paint();return}
        if(k==='key'||k==='idx'){
          if(k==='key')key=v;else idx=+v;
          paint();return;
        }
        let rebuild=false;
        if(k.endsWith('.id')){
          plan=U.init();
          const which=k[0],other=which==='a'?'b':'a';
          if(x[other].id===v)x[other]=x[which];
          x[which]=M.zone(data,v);key=which;rebuild=true;
        }else{
          const p=k.split('.'),r=p.length>1?x[p[0]]:x;
          const dest=p.at(-1);
          r[dest]=el.type==='number'?el.valueAsNumber:dest==='days'?+v:v;
          if(k==='days'||k==='start'){
            idx=0;
            if(x.days===365){
              if(k==='start'&&v!==data.first)x.days=1;
              else x.start=data.first;
              rebuild=true;
            }
          }
        }
        if(rebuild)form(get('.ms-settings').open);else calc();
      }
      box.addEventListener('change',e=>{if(e.target.type!=='number')update(e.target)});
      box.addEventListener('input',e=>{if(e.target.type==='number')update(e.target)});
      box.addEventListener('click',e=>{
        const b=e.target.closest('button');if(!b)return;
        if(b.dataset.tab){active=b.dataset.tab;paint();return}
        if(b.dataset.fx&&y){U.jointChange(plan,b.dataset.fx,null,ip,x,custom);J=null;paint();return}
        const a=b.dataset.act;if(!a)return;
        if(a==='sense'){active='day';paint();return}
        if(a==='capacity'){launch.back();return}
        if(a==='csv'&&y){
          const rows=csv(y,x,ip,!!custom);
          rows.push(['未叠加响应的敏感性','晚峰支撑目标（万千瓦）',target],U.powerHeader,...stats.rows,U.supportHeader,...stats.detail);
          if(active==='response'&&J)rows.unshift(...U.jointCSV(y,x,J,plan.source,target),['以下为未叠加需求响应的参照方案及参数']);
          download((active==='response'?'需求响应与消纳_':'风光消纳逐时测算_')+ip.start,rows);return
        }
        if(a==='print'&&y){root.print();return}
        if(a==='template'){download('源荷逐时输入示例_万千瓦',template());return}
        if((a==='high'||a==='peak')&&y){
          const d=y.set.both.days,prop=a==='high'?'spill':'lateOut';
          idx=d.reduce((j,r,i)=>r[key][prop]>d[j][key][prop]?i:j,0);
          paint();return;
        }
        if(['reset','clear','base','summer'].includes(a)){
          const prev=active,oldPlan=plan,region=custom?'':x[plan.side].id,goal=target;reset();if(a==='summer')x.start='2024-07-01';
          if(a==='base'||a==='summer'){
            target=goal;
            if(region===x.a.id||region===x.b.id){plan=oldPlan;plan.side=region===x.a.id?'a':'b'}
          }
          if(['base','summer'].includes(a)&&['response','day'].includes(prev))active=prev;
        }
        else if(a==='short'||a==='four')x.a.hours=x.b.hours=a==='short'?2:4;
        else if(a==='pause')x.limit=0;
        else if(a==='swap')x.strategy=x.strategy==='store'?'tie':'store';
        else return;
        form(get('.ms-settings').open);
      });
      file.onchange=async()=>{
        const f=file.files[0];if(!f)return;
        const ticket=++version,unit=+get('[data-unit]').value;
        try{
          if(f.size>3e6)throw Error('文件过大。请只保留所需的整点序列。');
          const source=M.parse(await f.text(),unit);
          if(ticket!==version||!host.isConnected)return;
          const prior=active;reset();custom=source;plan=U.init(null,true);if(prior==='response')active=prior;
          x.a.label='甲地';x.b.label=source.single?'无乙地':'乙地';
          for(const p of [x.a,x.b]){p.floor=0;p.power=0}
          x.limit=0;get('.ms-files').open=false;form(true);
        }catch(e){
          if(ticket!==version)return;
          file.value='';err.hidden=false;err.textContent='文件未载入，保留上次试算结果。'+e.message;
        }
      };
      form();
    }catch(e){host.innerHTML='<p role="alert">'+esc(e.message)+'</p>'}
  }
  root.MatchStudy={render,toCSV,csv,template,report,ui:{table,cards,plot,f,esc,hour,download}};
})(window);
