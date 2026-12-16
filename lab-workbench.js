/* 研究工作台的共用入口。专题只在选中时加载。 */
(function(root){
'use strict';
const records=root.LabRoundRecords;
const escape=v=>String(v??'').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]));
const copy=x=>JSON.parse(JSON.stringify(x));
const menu=records.rounds;
const byId=n=>menu.find(x=>x.round===Number(n));
function link(n,title){
  const item=byId(n);
  if(!item)throw Error('未知专题');
  return '<a href="#load/lab/'+item.round+'">'+escape(title||item.title)+'</a>';
}
function parse(hash){
  const [path,search='']=String(hash).replace(/^#/,'').split('?',2);
  const [, ,n,filter]=path.split('/');
  const current=byId(n)||byId(48);
  const category=current.round===48&&/^[1-8]$/.test(filter)?Number(filter):0;
  const q=current.round===48&&search.split('&').find(v=>v.startsWith('q='));
  let query='';
  if(q){try{query=Array.from(decodeURIComponent(q.slice(2).replace(/\+/g,' ')).replace(/[\x00-\x1f]/g,' ').trim()).slice(0,100).join('')}catch{}}
  return {current,category,query};
}
const docs=new Map();
async function read(rel){
  const k=String(rel).replace(/^\.\//,'');
  if(!/^(data|assets)\//.test(k)||k.split('/').includes('..')||/[\\%?#:\x00-\x1f]/.test(k))throw Error('请使用平台内的数据文件');
  if(!docs.has(k)){
    const task=root.fetch('./'+k,{mode:'same-origin',redirect:'error'}).then(r=>{
      if(!r.ok)throw Error('未找到本地资料 '+k);
      return r.text();
    }).then(t=>t.replace(/^\uFEFF/,'')).catch(e=>{docs.delete(k);throw e});
    if(docs.size>=30)docs.delete(docs.keys().next().value);
    docs.set(k,task);
  }
  return docs.get(k);
}
const json=async path=>JSON.parse(await read(path));
function csv(name,rows){
  const safe=v=>typeof v==='string'&&/^\s*[=+@-]/.test(v)?"'"+v:v;
  const data=rows.map(r=>r.map(x=>'"'+String(safe(x)??'').replace(/"/g,'""')+'"').join(',')).join('\r\n');
  const a=document.createElement('a'),url=URL.createObjectURL(new Blob(['\uFEFF',data,'\r\n'],{type:'text/csv;charset=utf-8'}));
  a.href=url;a.download=String(name).replace(/[\\/:*?"<>|]/g,'_').replace(/\.csv$/i,'')+'.csv';a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1800);
}
// 图表只接受本次试算的原数值。标签按显示精度格式化，CSV 仍保留原值。
const plotLabels={kwh:'亿千瓦时',pp:'个百分点'};
const cleanText=t=>String(t??'').replace(/[\u0000-\u001F\uFFFE\uFFFF]/g,' ').replace(/[\uD800-\uDFFF]/gu,'�');
const xml=t=>escape(cleanText(t));
const fine=v=>Number.isFinite(v)?v!==0&&(Math.abs(v)<1e-4||Math.abs(v)>1e7)?v.toExponential(3):
  v.toLocaleString('zh-CN',{maximumFractionDigits:4}):'缺项';
const signed=v=>(v>0?'+':'')+fine(v);
function wrapped(t,width){
  const lines=[];let chars='',size=0;
  for(const c of cleanText(t)){
    const w=c.codePointAt(0)>255?1:.63;
    if(size+w>width){lines.push(chars);size=0;chars=''}
    chars+=c;size+=w;
  }
  return [...lines,chars].filter(Boolean);
}
// 导出 SVG 自带标题、单位、图例和出处，不复制页面中的脚本、控件、外链或任意 DOM。
function sheet({title,unit,source,note,plot,height}){
  const head=wrapped(title,30),foot=[...wrapped(note,51),...wrapped('资料来源　'+source,51)];
  const top=28+head.length*31,total=top+height+foot.length*25+32;
  const titleRows=head.map((s,i)=>'<text x="28" y="'+(40+i*31)+'">'+xml(s)+'</text>').join('');
  const notes=foot.map((s,i)=>'<text x="28" y="'+(top+height+24+i*25)+'">'+xml(s)+'</text>').join('');
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 920 '+total+'" width="920" height="'+total+
    '" role="img" aria-label="'+xml(title+'，单位 '+unit)+'" font-family="Microsoft YaHei,PingFang SC,sans-serif" font-size="15" fill="#244458">'+
    '<title>'+xml(title+'（'+unit+'）')+'</title><desc>'+xml(note+'　'+source)+'</desc>'+
    '<rect width="920" height="'+total+'" rx="10" fill="#fff"/><g fill="#16394e" font-size="22" font-weight="700">'+titleRows+
    '</g><text x="892" y="38" text-anchor="end" fill="#385e71">单位　'+xml(unit)+'</text>'+
    '<g transform="translate(0 '+top+')">'+plot+'</g><g fill="#455f71" font-size="15">'+notes+'</g></svg>';
}
function saveSVG(title,content){
  const url=URL.createObjectURL(new Blob([content],{type:'image/svg+xml;charset=utf-8'}));
  try{
    const a=document.createElement('a');a.download=cleanText(title).replace(/[\\/:*?"<>|]/g,'_').slice(0,90)+'.svg';a.href=url;a.click();
  }finally{setTimeout(()=>URL.revokeObjectURL(url),1800)}
}
function lines(spec){
  const {columns,rows}=spec;
  if(!rows?.length||rows.length>60||columns.length<1||columns.length>2)return null;
  const values=rows.flatMap(p=>p.slice(1)).filter(Number.isFinite);
  if(!values.length||rows.some(p=>p.length!==columns.length+1))return null;
  const lo=Math.min(...values),hi=Math.max(...values),gap=hi-lo;
  const pad=(gap||Math.abs(lo)||1)*.13,bottom=lo>=0?Math.max(0,lo-pad):lo-pad,span=hi+pad-bottom;
  if(!(span>0&&Number.isFinite(span)&&Number.isFinite(bottom)))return null;
  const xValues=spec.time||rows.map((_,i)=>i);
  if(xValues.length!==rows.length||!xValues.every((v,i)=>Number.isFinite(v)&&(!i||v>xValues[i-1])))return null;
  const X=i=>rows.length===1?475:116+742*(xValues[i]-xValues[0])/(xValues.at(-1)-xValues[0]);
  const Y=v=>262-210*(v-bottom)/span;
  const colors=['#285c91','#007363'];
  // 数据断期时留白。图上保留两端与中间日期，所有日期均可逐点查阅。
  let plot=columns.map((label,i)=>'<g transform="translate('+(116+i*380)+' 19)">'+
    '<path d="M0 -5H38" stroke="'+colors[i]+'" stroke-width="3"'+(i?'':' stroke-dasharray="6 4"')+'/>'+
    '<text x="47">'+xml(label)+'</text></g>').join('');
  for(const k of [0,.25,.5,.75,1]){
    const value=bottom+span*k,y=Y(value);
    plot+='<path d="M116 '+y+'H858" stroke="#d9e4e9"/><text text-anchor="end" x="105" y="'+(y+5)+'">'+xml(fine(value))+'</text>';
  }
  if(bottom<0&&bottom+span>0)plot+='<path d="M116 '+Y(0)+'H858" stroke="#8ba3b1"/>';
  let prior=-Infinity;
  for(let i=0;i<rows.length;i++){
    if(i&&i!==rows.length-1&&(X(i)-prior<130||X(rows.length-1)-X(i)<130))continue;
    prior=X(i);
    plot+='<text x="'+X(i)+'" y="292" text-anchor="middle">'+
      xml(rows[i][0])+'</text>';
  }
  const labels=rows.map(([period,...v])=>period+'　'+columns.map((c,i)=>c+' '+fine(v[i])+' '+spec.unit).join('　'));
  for(let j=0;j<columns.length;j++){
    let path='',dots='';
    rows.forEach((p,i)=>{
      const v=p[j+1];if(!Number.isFinite(v))return;
      const join=i>0&&Number.isFinite(rows[i-1][j+1])&&xValues[i]-xValues[i-1]<=(spec.maxGap||1);
      path+=(join?'L':'M')+X(i)+','+Y(v);
      dots+='<circle cx="'+X(i)+'" cy="'+Y(v)+'" r="'+(j?3.5:4.5)+'" stroke="white" stroke-width="1" fill="'+colors[j]+'"/>';
    });
    plot+='<path d="'+path+'" stroke="'+colors[j]+'" stroke-width="3" fill="none"'+(j?'':' stroke-dasharray="6 4"')+'/>'+dots;
  }
  labels.forEach((label,i)=>{
    const x=X(i),left=i?(x+X(i-1))/2:109,right=i===rows.length-1?865:(x+X(i+1))/2;
    plot+='<g data-lr-point="'+i+'"><title>'+xml(label)+'</title><path d="M'+x+' 45V266" stroke="#075d59" stroke-opacity="0"/>'+
      '<rect x="'+left+'" y="40" width="'+(right-left)+'" height="230" fill="transparent"/></g>';
  });
  return {spec,labels,svg:sheet({...spec,height:309,plot})};
}
function bars(spec){
  const {rows}=spec;
  if(!rows.length||!rows.every(x=>Number.isFinite(x[1])))return null;
  const values=rows.map(x=>x[1]),lo=Math.min(0,...values),span=(Math.max(0,...values)-lo)||1;
  if(!Number.isFinite(span))return null;
  const X=v=>234+495*(v-lo)/span,zero=X(0),height=rows.length*42+44;
  const labels=rows.map(([name,v])=>name+'　'+(spec.signed?signed:fine)(v)+' '+spec.unit);
  let plot='<path d="M'+zero+' 8V'+(height-35)+'" stroke="#819eac"/>';
  const rowColor=v=>spec.signed?v<0?'#ba5d2c':'#08786c':'#24658d';
  rows.forEach(([label,v],i)=>{
    const y=11+i*42,bar=X(v);
    plot+='<g data-lr-point="'+i+'"><title>'+xml(labels[i])+'</title><rect x="15" y="'+(y-5)+'" width="890" height="38" fill="transparent"/>'+
      '<text x="28" y="'+(y+19)+'">'+xml(label)+'</text><rect x="'+Math.min(zero,bar)+'" y="'+(y+3)+'" width="'+Math.abs(bar-zero)+'" height="20" rx="3" fill="'+rowColor(v)+'"/>'+
      '<text text-anchor="end" x="890" y="'+(y+19)+'" font-weight="600">'+xml((spec.signed?signed:fine)(v))+'</text></g>';
  });
  plot+='<text x="'+zero+'" y="'+(height-14)+'" text-anchor="middle">0</text>';
  return {spec,labels,svg:sheet({...spec,height,plot})};
}
function plotRows(card){
  const {spec:s}=card;
  return [['图题',s.title],['单位',s.unit],['口径',s.note],['资料来源',s.source],[],
    [s.axis||'项目',...s.columns],...s.rows];
}
function drawPlot(el,card){
  if(!el)return;
  el.hidden=!card;if(!card){el.innerHTML='';return}
  const {spec:s,svg,labels}=card;
  el.innerHTML='<figure class="lr-figure"><div class="lr-scroll" tabindex="0" role="group" aria-label="'+
    escape(s.title)+'，用左右方向键查阅各点">'+svg+'</div>'+
    '<figcaption><div class="lr-point-picker"><button type="button" data-lr-back aria-label="上一项">‹</button>'+
    '<output aria-live="polite"></output><button type="button" data-lr-ahead aria-label="下一项">›</button></div>'+
    '<div class="lr-plot-actions"><button type="button" data-lr-svg>下载矢量图</button>'+
    '<button type="button" data-lr-csv>导出图中数据</button></div></figcaption></figure>';
  const readout=el.querySelector?.('output');
  if(!readout)return;
  const back=el.querySelector('[data-lr-back]'),forward=el.querySelector('[data-lr-ahead]'),scroll=el.querySelector('.lr-scroll');
  const points=Array.from(el.querySelectorAll?.('[data-lr-point]')||[]);
  let current=0;
  function select(i,move=false){
    points[current]?.classList.remove('lr-chosen');
    current=(i+labels.length)%labels.length;
    points[current]?.classList.add('lr-chosen');
    readout.textContent=labels[current];
    if(move&&scroll?.scrollWidth>scroll?.clientWidth&&points[current]?.getBoundingClientRect){
      const box=scroll.getBoundingClientRect(),p=points[current].getBoundingClientRect();
      if(p.left<box.left||p.right>box.right)scroll.scrollLeft+=p.left-box.left+(p.width-box.width)/2;
    }
  }
  if(!scroll||!back||!forward)return;
  back.hidden=forward.hidden=labels.length<2;
  back.onclick=()=>select(current-1,true);forward.onclick=()=>select(current+1,true);
  scroll.onkeydown=e=>{
    const to={ArrowLeft:current-1,ArrowRight:current+1,Home:0,End:labels.length-1};
    if(e.altKey||e.ctrlKey||e.metaKey||!Object.hasOwn(to,e.key))return;
    e.preventDefault();select(to[e.key],true);
  };
  scroll.onpointerover=scroll.onclick=e=>{
    const at=Number(e.target.closest?.('[data-lr-point]')?.dataset.lrPoint);
    if(Number.isInteger(at)&&labels[at])select(at);
  };
  const download=fn=>()=>{if(el.hidden||el.isConnected===false)return;try{fn()}catch{readout.textContent='图表下载未完成，请核对浏览器下载权限。'}};
  el.querySelector('[data-lr-svg]').onclick=download(()=>saveSVG(s.title,svg));
  el.querySelector('[data-lr-csv]').onclick=download(()=>csv(s.title,plotRows(card)));
  select(s.axis==='月份'||s.time?labels.length-1:0);
}

const forecastSeries={
  34:{columns:['同期基数','预测值'],title:'月度用电预测与基数',note:'同期基数可含递推值。1—2 月按合计值拆分，两个月单列数据仅用于试算。'},
  35:{columns:['对照值','情景用电量'],title:'气象、工业假设影响下的分月用电',note:'对照值不加临时气象与工业偏移。曲线重合表示两组结果相同，1—2 月按合计值拆分。'},
  36:{columns:['融合基准','调整后电量'],title:'计入新增负荷前后的分月用电',note:'新增负荷按投产进度试算，调整后电量已扣除估计的重叠部分。1—2 月按合计值拆分。'}
};
function forecastCard(n,table,report){
  const meta=forecastSeries[n];if(!meta||!report?.source||!Array.isArray(table))return null;
  const header=table.findIndex(row=>row[0]==='月份'&&meta.columns.every(k=>row.includes(k)));
  if(header<0)return null;
  const indices=meta.columns.map(k=>table[header].indexOf(k));
  const rows=[],time=[];
  for(const row of table.slice(header+1)){
    const d=/^(\d{4})-(0[1-9]|1[0-2])$/.exec(row[0]);
    if(!d)break;
    const values=indices.map(i=>row[i]);
    if(!values.every(Number.isFinite))return null;
    rows.push([row[0],...values]);time.push(+d[1]*12+Number(d[2]));
  }
  const area=String(report.source).split(' · ')[0];
  return lines({...meta,axis:'月份',unit:plotLabels.kwh,source:report.source,rows,time,maxGap:1,
    title:(area.length<=12?area+' · ':'')+meta.title});
}
const figureRounds=[37,54,55,56,57,58,59,60,61,63,65,66];
// 严格限定同页、同一已应用结果。单位、重名、非数或加总关系异常时不生成图表。
function resultCard(n,r){
  if(!figureRounds.includes(n)||!r||r.stale||!r.source||!r.summary||!Array.isArray(r.metrics))return null;
  const get=(key,u=plotLabels.kwh)=>{
    const match=r.metrics.filter(x=>x.name===key);
    return match.length===1&&match[0].unit===u&&Number.isFinite(match[0].value)?match[0].value:NaN;
  };
  const make=(title,columns,values,unit,note,sign=false)=>{
    if(!values.every(Number.isFinite))return null;
    return bars({title,columns:[sign?'变化量':'数值'],unit,rows:columns.map((s,i)=>[s,values[i]]),signed:sign,
      source:r.source,note:r.summary+'　'+note});
  };
  const eq=(a,b,tol=1e-7)=>Math.abs(a-b)<=tol;
  const add=v=>v.reduce((a,b)=>a+b,0);
  const {kwh,pp}=plotLabels;
  if(n===37||n===54){
    const samples=get(n===37?'共同检验样本':'当前可比样本','期');
    if(!Number.isInteger(samples)||samples<6)return null;
    const names=['上年同期','近六期趋势','趋势与基数修正','加冷暖度日','再加滞后工业指标','分步滚动组合'];
    const values=names.map(k=>get(k+' WAPE','%'));if(values.some(v=>v<0))return null;
    return make('同一窗口的模型误差（WAPE）',names,values,'%',
      '图中仅比较 '+samples+' 个共同目标期，留出校正另计。归档回放受原始版本和发布日期限制。');
  }
  if(n===55){
    const v=[get('1 月'),get('2 月')];
    return eq(add(v),get('1—2 月合计'))?make('首两月用电量拆分',['1 月','2 月'],v,kwh,'1—2 月合计不变，单月值由假设拆分。'):null;
  }
  if(n===56||n===63){
    const keys=n===56?['气象单独影响','工业单独影响','交互项']:['经济增速影响','单位 GDP 用电影响'];
    const u=n===56?kwh:pp,v=keys.map(k=>get(k,u)),all=get(n===56?'净变化':'用电增速差',u);
    return eq(add(v),all,1e-6)?make(n===56?'用电净变化的因素分解':'用电增速差的因素分解',keys,v,u,
      '向右为正，向左为负。图中各项相加为 '+signed(all)+' '+u+'。分解结果不能直接推断因果关系。',true):null;
  }
  if(n===57){
    const names=['广东','广西','云南','贵州','海南'];
    if(!eq(get('情景电量')-get('基准电量'),get('情景增量'),1e-6))return null;
    return make('五省区电量相对同月基准的变化',names,names.map(k=>get(k+'相对变化','%')),'%',
      '向右为增加，向左为减少。各省区基数不同，增幅不直接相加，最高负荷变化另算。',true);
  }
  if(n>=58&&n<=60){
    const labels=['原窗口未满足电量','未满足电量'];
    return make('同一窗口的未满足电量',['原窗口',byId(n).title+'情景'],labels.map(k=>get(k)),kwh,
      '本次情景含已采用的上游条件。两项之差不能单独归因于本页条件，也不能外推全年。');
  }
  if(n===61){
    const v=[get('需求变化导致缺额增量'),get('水情变化导致缺额增量'),get('电源延期导致缺额增量'),-get('另备电源减少缺额'),-get('新增互济减少缺额')];
    const start=get('原窗口未满足电量'),before=get('措施前未满足电量'),last=get('未满足电量');
    if(!eq(start+add(v.slice(0,3)),before)||!eq(before-last,get('减少未满足电量'))||
      !eq(start+add(v),last)||!eq(get('逐步归因闭合差'),0))return null;
    return make('未满足电量的分项影响',['用电需求变化','来水变化','电源投产延期','另备电源','新增互济'],v,kwh,
      '向右表示缺额增加，向左表示减少。原窗口 '+fine(start)+'，叠加五项影响后为 '+fine(last)+' 亿千瓦时。按图中顺序计算，联动增益不重复计入。',true);
  }
  const labels=n===65?['互济送出','受端到达','线损']:['新增到达','用于补缺','实际替代煤电'];
  const v=labels.map(k=>get(k));
  return eq(v[0],v[1]+v[2])&&v.every(x=>x>=-1e-8)?make(n===65?'互济送受电量核对':'增送电量用途核对',labels,v,kwh,
    '第一项为总量，后两项为分量。只核对本次窗口内的电量，排放变化需另按两端口径计算。'):null;
}
// 图表与成果、输入状态同步。未提交时移除旧图，浏览图表不修改工作台记录。
const plots={sheet,saveSVG,drawPlot,lines,plotRows,resultCard,forecastCard};
function attachPlots(host,item){
  const pane=host.querySelector('[data-lr-figures]'),n=item.round,hub=n===68,forecast=!!forecastSeries[n];
  const choice=pane?.querySelector?.('[data-lr-choice]'),caption=pane?.querySelector?.('[data-lr-caption]'),box=pane?.querySelector?.('[data-lr-drawing]');
  let current=null,paused=false;
  function clear(){
    if(pane){pane.hidden=true;if(box)box.innerHTML=''}
    current=null;
  }
  function show(card){
    if(!pane||!box||!choice||!caption||!card){clear();return}
    caption.textContent=card.spec.title;
    pane.hidden=false;
    drawPlot(box,card);
  }
  function sync(results,editing){
    if(!pane||!choice||forecast||(!hub&&!figureRounds.includes(n)))return;
    if(editing||paused){clear();return}
    try{
      const ids=hub?figureRounds:[n],token=ids.map(k=>{const r=results[k];return r&&!r.stale?r.savedAt+k:''}).join('|');
      if(current===token)return;
      const charts=ids.map(k=>[k,resultCard(k,results[k])]).filter(([,c])=>c);
      if(!charts.length){clear();return}
      const old=Number(choice.value);
      choice.hidden=charts.length===1;
      choice.innerHTML=charts.map(([k,c])=>'<option value="'+k+'">'+escape(c.spec.title)+'</option>').join('');
      if(charts.some(([k])=>k===old))choice.value=String(old);
      choice.onchange=()=>show((charts.find(([k])=>k===+choice.value)||charts[0])[1]);
      choice.onchange();current=token;
    }catch{clear()}
  }
  const preview=(rows,report)=>{try{show(forecastCard(n,rows,report))}catch{clear()}};
  return {sync,preview,pause(){paused=true;clear()},resume(){paused=false}};
}

const core=['batch6-forecast.js','peak-calibration.js','peak-risk.js','interchange.js'];
const extra=['endurance.js','cost-study.js','robustness.js','relief.js','reinforcement.js'];
async function research(withPeak=false){
  const L=root.LabRolling;
  await L.initialise();
  const {source,edition,publicRows,pending}=L.packageContext();
  if(pending)throw Error('请先在数据更新中心应用或取消待核对的补录。');
  const base={r:L.current(),o:copy(L.book.options),source,edition,publicRows};
  if(!withPeak)return base;
  await root.LabEnsureScripts(core);
  const api=root.LabBatch6Forecast;
  const [bench,data]=await Promise.all([api.loadBenchmarks(),root.PeakRisk.load()]);
  return {...base,bench,api,data,s:root.LabScenarioUI.risk.get()||root.PeakRisk.settings()};
}
// 只用当前页面所在标签的资料；教学包另建计算对象，不恢复到用户工作区。
function buildRepair(st,env,teaching){
  const K=root.PeakRisk,U=root.Endurance,W=root.CostStudy,D=root.Robustness,Z=root.Reinforcement;
  const items=st.book.items.map(x=>({key:x.id,label:x.title,settings:x.settings,plan:st.risks?.find(y=>y.id===x.id)?.plan}));
  const active=items.find(x=>x.key===st.book.active);
  const params=st.endurance?.find(x=>x.id===st.book.active)?.params;
  if(!active?.plan||!params)throw Error('当前方案还没有连续保供条件。请在“分省缺口与补强”中选择方案、重算并纳入研究包。');
  if(!st.cost||!st.robust||!st.repair)throw Error('请先在“分省缺口与补强”中纳入补强配置，或使用教学算例。');
  const e={...env,s:active.plan,o:active.settings};
  const report=K.run(e.r,e.o,e.bench,e.api,e.data,e.s,'','region');
  const t=U.run(report,e.s,params,e.r),raw=W.live(t,e,items,st.reference,st.book.active);
  const out=D.analyze(D.context(raw,e,items),st.cost,st.robust);
  const q=Z.solve(Z.context(out,e,items),st.repair);
  return {q,out,env:e,items,teaching,Z};
}
let lastRepair=null;
async function repair(mode='teaching'){
  const teaching=mode!=='current';
  const env=await research(true);
  await root.LabEnsureScripts(extra);
  const st=teaching?await json('data/forecast/repair-teaching.json'):root.LabScenarioUI.workspace.capture();
  if(teaching){
    env.r=root.MonthlyRegister.load(env.source,[],st.edition);
    env.edition=st.edition;env.publicRows=[];
  }
  const {study,lab,...inputs}=st;
  const ref=records.token([teaching,inputs,env.r.common,env.publicRows.map(x=>x.fields)]);
  if(lastRepair?.ref!==ref)lastRepair={ref,value:buildRepair(st,env,teaching)};
  return lastRepair.value;
}
function signature(){
  const {study,lab,...work}=root.LabScenarioUI.workspace.installed();
  const {publicRows,source}=root.LabRolling.packageContext();
  const ledger=source?records.token(source):'';
  const basis=records.token([work,ledger,publicRows.map(x=>x.fields)]);
  const data=root.LabIntelData||{};
  const intel=records.token([data.energy,data.provinces,data.policies]);
  return k=>{
    const x=byId(k);
    const manifest=root.LabScriptManifest||{};
    return [basis,records.filesFor(k).map(f=>manifest[f]||f),manifest['lab-workbench.js']||'',manifest['lab-records.js']||'',
      x.stage===4||x.round===38?intel:''];
  };
}

function nav(item){
  const families=[[1,9],[2,8],[3,10],[4],[5,11],[6,7,12]];
  const current=families.find(ids=>ids.includes(item.stage));
  const stageTabs=families.map((ids,i)=>{
    const group=records.groups[i];
    const f=menu.find(x=>x.stage===ids[0]);
    return '<a href="#load/lab/'+f.round+'"'+(current===ids?' aria-current="true"':'')+'>'+group+'</a>';
  }).join('');
  const sub=current.map(id=>'<div class="lr-subrow"><span>'+records.groups[id-1]+'</span>'+
    menu.filter(x=>x.stage===id).map(x=>'<a href="#load/lab/'+x.round+'"'+(x.round===item.round?' aria-current="page"':'')+'>'+escape(x.title)+'</a>').join('')+'</div>').join('');
  return '<nav class="lr-nav" aria-label="专题分析">'+stageTabs+'</nav>'+
    '<details class="lr-chooser"><summary>切换专题<span>'+escape(current.map(i=>records.groups[i-1]).join(' / '))+'</span></summary>'+
    '<nav class="lr-sub" aria-label="'+item.group+'">'+sub+'</nav></details>';
}
function shell(item){
  return '<section class="lr-shell" aria-label="供需研究工作台"><div class="lr-heading lr-mast"><a href="#overview">首页</a>'+
    '<span>供需研究工作台</span><div class="lr-utility">'+link(68,'任务与进度')+link(48,'业务索引')+link(49,'整理简报')+link(69,'情景专报')+
    '<a href="#load/scenarios">保存与恢复研究包</a></div></div>'+nav(item)+
    '<header class="lr-title"><div><p>'+escape(item.group)+'<small>第 '+item.round+' 轮</small></p><h1>'+escape(item.title)+'</h1></div>'+
    '<p>'+escape(item.description)+'</p></header>'+
    '<div class="lr-ledger"'+(item.round===48?' hidden':'')+'><span data-lr-count></span><button type="button" data-lr-pin>纳入研究包</button>'+
    '<button type="button" data-lr-remove hidden>移出研究包</button></div>'+
    '<details data-lr-review class="lr-section" hidden><summary>查看待更新原因与重算入口</summary><div data-lr-affected></div></details>'+
    '<div role="status" aria-live="polite" data-lr-message></div>'+
    '<details class="lr-figures" data-lr-figures hidden><summary><b>查看图表</b><span data-lr-caption></span></summary>'+
    '<select data-lr-choice aria-label="选择本次研究中的有效图表" hidden></select><div data-lr-drawing></div></details>'+
    '<div class="lr-panel" data-lr-body><p class="lr-note">正在读取本地资料…</p></div>'+
    '<div class="lr-foot"><span>临时参数与简报素材只在本标签页内保留。需要留档时，先纳入研究包，再保存文件。</span>'+
    '<a href="#load/scenarios">研究情景管理 →</a></div></section>';
}
function normalResult(v){
  if(!v||!Array.isArray(v.metrics))throw Error('缺少可归档的指标');
  return {...v,source:v.source??'',limits:v.limits??'',metrics:v.metrics.map(m=>({...m,unit:String(m.unit??'')}))};
}
// 离开未提交的条件表时给予保留输入的机会。简报与专报已在输入时保留在标签页，不触发确认。
let openForm=null;
function allowNavigation(){
  if(!openForm)return true;
  const active=openForm;
  if(active.host.isConnected!==false&&root.confirm&&!root.confirm('本页条件还未应用或重算，离开会丢失这次输入。确定放弃并离开吗？')){
    root.history?.replaceState(root.history.state,'',active.hash);return false;
  }
  openForm=null;active.ws.setLabEditing?.(false);return true;
}
async function inspectLocally(area){
  if(!area||area.isConnected===false)return;
  try{
    if(!root.LabSiteCheck?.mount)await root.LabEnsureScripts(['site-check.js']);
    if(area.isConnected!==false)await root.LabSiteCheck.mount(area,{csv});
  }catch(e){if(area.isConnected!==false)area.textContent='自检组件未能读取，请检查本地预览是否仍在运行。'}
}
async function mount(host,hash,getTitle){
  const {current:item,category,query}=parse(hash);
  const alive=()=>host.isConnected!==false;
  host.innerHTML=shell(item);
  const body=host.querySelector('[data-lr-body]'),pin=host.querySelector('[data-lr-pin]'),remove=host.querySelector('[data-lr-remove]');
  if(!body||!pin||!remove)return;
  document.title=item.title+' · 能源电力供需研究平台';
  pin.disabled=true;
  const say=(message,bad=false)=>{
    const box=host.querySelector('[data-lr-message]');
    if(box){box.textContent=message;box.className=message?(bad?'lr-alert':'lr-note'):''}
  };
  try{
    const L=root.LabRolling;
    const index=item.round===48;
    await Promise.all([index?null:L.initialise(),root.LabEnsureScripts([item.file])]);
    if(!alive())return;
    const pages=root.LabDirectory.base(root.LabTopics.sections,getTitle);
    const common={round:item.round,rounds:menu,category,query,pages,esc:escape,link,read,json,csv};
    const stage=root[item.global];
    if(!stage?.mount)throw Error('专题脚本尚未就绪，请核对本地版本');
    if(index){await stage.mount(body,common);return}
    const ws=root.LabScenarioUI.workspace;
    const figures=attachPlots(host,item);
    let manual=false;
    function editing(on){
      if(!alive())return;
      openForm=on?{host,ws,hash:'#'+String(hash).replace(/^#/,'')}:null;
      ws.setLabEditing?.(!!on);status();
    }
    const direct=[34,35,36,37,63].includes(item.round),apply=[54,55,56,57].includes(item.round);
    if(direct||apply){
      const mark=e=>{if(e.target?.name){figures.pause();editing(true)}};
      for(const t of ['input','change'])body.addEventListener?.(t,mark,true);
      if(apply)body.addEventListener?.('click',e=>{
        if(e.target?.closest?.('[data-so="reset"]')){figures.pause();editing(false)}
      },true);
    }
    for(const type of ['click','input','change','submit'])body.addEventListener?.(type,()=>{manual=true},true);
    const api=records.bind(signature(),()=>{if(alive()){root.LabScenarioUI.refresh();status()}});
    function status(){
      if(!alive())return;
      const results=api.results(true),all=Object.values(results),past=all.filter(x=>x.stale).length;
      figures.sync(results,openForm?.host===host);
      const count=host.querySelector('[data-lr-count]');
      count.textContent=L.book.title+'　·　可用成果 '+(all.length-past)+' 项'+(past?'　待更新 '+past+' 项':'')+
        (openForm?.host===host?'　输入待应用或重算':records.changed()?'　有尚未纳入的内容':records.has()?'　'+(ws.dirty()?'已纳入，待保存文件':ws.label?.()||'已纳入研究包'):'　当前页签暂存');
      pin.disabled=openForm?.host===host||!records.changed();remove.hidden=!records.has();
      const review=host.querySelector('[data-lr-review]'),list=host.querySelector('[data-lr-affected]');
      if(review&&list){
        review.hidden=!past;
        const todo=menu.filter(x=>results[x.round]?.stale);
        const markup=todo.map(x=>{
          const change=results[x.round].change;
          return '<p>'+link(x.round,x.title)+'　'+escape(change?.reason||'需要复算')+'</p>';
        }).join('');
        if(list.innerHTML!==markup)list.innerHTML=markup;
      }
    }
    function action(fn){
      try{if(!alive())return;fn();root.LabScenarioUI.refresh();status()}catch(e){say(e.message,true)}
    }
    pin.onclick=()=>action(()=>{
      if(openForm?.host===host)throw Error('请先应用本页输入或重算，再纳入研究包。');
      root.LabScenarioUI.workspace.capture();
      api.commit();
      say('工作台各专题的参数与结果快照已纳入本次研究。请进入“保存与恢复研究包”下载 JSON 文件。');
    });
    remove.onclick=()=>action(()=>{
      if(root.confirm('从研究包移出全部工作台记录？本页签的临时试算仍会保留。')){
        api.detach();say('已从研究包移出。其他研究方案保持不变。');
      }
    });

    const ctx={...common,research,repair,editing,plots,forecastPlot:figures.preview,
      get:(n=item.round)=>api.get(n),set:(n,v)=>{
        if(!alive())return;
        api.set(n,v,manual||[49,69].includes(+n));
        if(direct&&+n===item.round&&openForm?.host===host)editing(false);
      },
      publish:(n,v)=>{
        if(!alive())return;
        if(+n===item.round)figures.resume();
        api.publish(n,normalResult(v),manual);
        if(apply&&openForm?.host===host)editing(false);
        else if(direct||apply)status();
      },results:api.results};


    status();
    await stage.mount(body,ctx);
    status();
  }catch(e){
    if(!alive())return;
    body.innerHTML='<p class="lr-alert">'+escape(e.message)+'</p><div class="lr-actions"><button type="button" data-lr-retry>重新读取</button>'+
      '<a href="#data/updates">核对台账</a><a href="#load/risk/repair">核对补强条件</a></div>';
    if(item.round===70)body.innerHTML+='<section data-lr-local></section>';
    const retry=body.querySelector('[data-lr-retry]');if(retry)retry.onclick=()=>mount(host,hash,getTitle);
    if(item.round===70)await inspectLocally(body.querySelector('[data-lr-local]'));
  }
}
const api={mount,allowNavigation,buildRepair,parse,link,read,normalResult,inspectLocally,plots};
if(typeof module==='object'&&module.exports)module.exports=api;else root.LabWorkbench=api;
})(globalThis);
