window.LabTopics=(()=>{
  const sections=[
    {group:"forecast",name:"用电预测",links:[["load/monthly","五省区月度用电预测"],["load/national","全国全社会用电量预测"],["load/tracking","预测留档与实绩核对"],["load/sector","分行业预测与偏差分解"],["tools/midlong-forecast/CSG","区域与五省区预测对账"],["tools/forecast","月度情景预测与历史回放"],["tools/model-ensemble","多模型组合预测"]]},
    {group:"forecast",name:"产业与气象",links:[["load/industry","产业用电与预测检验"],["hotspot/aidc-power-2026","算力园区投产与用电"],["load/projects","产业项目与用电增量"],["load/climate","气温与用电增量分解"],["load/cities","多城市气温加权与择优"],["tools/weather-norm","气象校正与春节调整"]]},
    {group:"balance",name:"负荷与保供",links:[["load/risk","五省区迎峰风险推演"],["load/compare","国内外负荷对比与回测"],["tools/load-balance","持续负荷与同期出力"],["load/match","风光消纳与源荷匹配"],["tools/flex-demand","需求响应与移峰回补"],["tools/fuel","广东气电成本与顶峰能力"],["tools/security","迎峰电力电量平衡"]]},
    {group:"economy",name:"电力看经济",links:[["econ","用电与工业生产监测"],["econ/south","五省区与全国用电对比"],["tools/pe-gap-elasticity","年度用电与GDP增速核对"],["tools/econ","分行业用电增长拉动"],["tools/pe-prosperity","用电景气与扩散指数"],["tools/pe-did","事件前后用电对照"]]}
  ];
  const byRoute=new Map(sections.flatMap(s=>s.links.filter(([k])=>!k.startsWith("hotspot/")).map(([k])=>[k,s])));
  byRoute.set('load/updates',sections[0]);
  byRoute.set('load/scenarios',sections[1]);
  const studies=sections.flatMap(s=>s.links.filter(([k])=>k.startsWith("load/")||k==="econ/south"));
  const link=([key,label],active)=>`<a href="#${key}"${key===active?' aria-current="page"':''}>${label}</a>`;
  // 业务入口与目录别名分开，移动端复用同一组链接。
  const layouts={
    forecast:[
      ["月度预测",[
        ["load/monthly","五省区月度预测"],["load/national","全国月度预测"],
        ["load/sector","分行业预测与偏差"],["load/updates","资料版本与核对"]
      ]],
      ["产业与气象",[
        ["load/industry","产业用电"],["load/projects","项目增量"],["load/climate","气温影响"],
        ["load/cities","多城市加权"],["tools/weather-norm","气象与日历校正"],["hotspot/aidc-power-2026","算力专题 ↗"]
      ]],
      ["情景与检验",[
        ["tools/forecast","情景与历史回放"],["tools/model-ensemble","模型组合"],
        ["tools/midlong-forecast/CSG","区域对账"],["load/tracking","留档与实绩核对"],["load/scenarios","研究情景与研究包"]
      ]]
    ],
    balance:[
      ["负荷与消纳",[
        ["load/compare","负荷特性对比"],["tools/load-balance","持续负荷与同期出力"],
        ["load/match","风光消纳与源荷匹配"],["tools/flex-demand","移峰与回补"]
      ]],
      ["电力电量平衡",[
        ["load/risk","五省区迎峰风险"],["tools/security","迎峰平衡试算"],["tools/fuel","广东气电与顶峰能力"]
      ]],
      ["保供与复盘",[
        ["load/risk/endurance","持续保供"],["load/risk/repair","缺口与补强"],
        ["load/tracking/execution","送受电执行复盘 ↗"],["load/lab/69","编制情景专报 ↗"]
      ]]
    ],
    economy:[
      ["运行监测",[
        ["econ","用电与工业生产"],["econ/south","五省区与全国对比"],["tools/pe-prosperity","用电景气与扩散指数"]
      ]],
      ["增长分解",[
        ["tools/pe-gap-elasticity","用电与经济增速差"],["tools/econ","分行业增长拉动"],["load/lab/63","增长归因 ↗"]
      ]],
      ["事件评估",[
        ["tools/pe-did","事件前后用电对照"],["tools/pe-did/compare","可比性与模拟冲击"]
      ]]
    ]
  };
  function grouped(rows,active){
    return '<div class="bn-menu"><button type="button" aria-expanded="false" aria-controls="bn-groups" data-bn-toggle>栏目导航</button>'+
      '<div id="bn-groups">'+rows.map(([label,items])=>
        '<div class="bn-row"><b>'+label+'</b>'+items.map(pair=>link(pair,active)).join('')+'</div>'
      ).join('')+'</div></div>';
  }
  function bar(group,active,detail){
    if(layouts[group]){
      const match=layouts[group].some(([,items])=>items.some(([key])=>key===detail));
      return grouped(layouts[group],match?detail:active);
    }
    return '<div class="topic-bar">'+sections.filter(s=>s.group===group).map(s=>
      '<div class="topic-row"><b>'+s.name+'</b>'+s.links.map(pair=>link(pair,active)).join("")+'</div>'
    ).join("")+'</div>';
  }
  const icons=[
    "M3 4v16h18 M6 15l5-6 4 3 6-8 M16 4h5v5",
    "M4 15h14a3.5 3.5 0 0 0 0-7 6 6 0 0 0-11 1 3.2 3.2 0 1 0-3 6 M7 18l-1 2m7-2-1 2m7-2-1 2",
    "M2 12h5l3-9 4 18 3-9h5",
    "M4 20h16 M6 17v-5m6 5V4m6 13V8"
  ];
  window.document?.addEventListener?.("submit",e=>{
    if(e.target.id!=="lr-lookup")return;
    e.preventDefault();
    window.location.hash="load/lab/48/0?q="+encodeURIComponent(e.target.querySelector("input").value.trim().replace(/[\ud800-\udfff]/gu,""));
  });
  function panel(){
    return `<nav class="topic-panel" aria-labelledby="topic-title">
    <div class="lr-home">
    <div class="lr-heading"><h2 id="topic-title">研究工作台</h2><form id="lr-lookup" role="search"><input type="search" maxlength="100" aria-label="搜索研究功能" placeholder="输入任务，如 广东 燃料"><button>查找</button></form><a href="#load/lab/48">全部功能与页面 →</a></div>
    <div class="lr-path"><a href="#load/lab/68"><b>我的研究</b>任务与进度</a>${[[53,"资料核对"],[57,"需求情景"],[61,"保供研判"],[67,"电碳调节"],[69,"生成专报"]].map(([n,t],i)=>`<a href="#load/lab/${n}"><span>0${i+1}</span>${t}</a>`).join("")}<a href="#load/lab/70">验收记录</a></div>
    <div class="lr-entrances">${["综合研判","电力看经济","电力需求预测","能源电力供给","电力供需与保供","双碳与需求侧","政策与研究知识","数据与模型中心"].map((t,i)=>`<a href="#load/lab/48/${i+1}">${t}<small>${["研究专报","宏观与产业","月度与中长期","供给与价格","负荷与互济","移峰与减排","文件与趋势","资料与版本"][i]}</small></a>`).join("")}</div>
    <div class="lr-shortcuts"><b>专题直达</b><a href="#hotspot/planning">规划研究工作台</a><a href="#hotspot/assessment">项目复核</a><a href="#hotspot/projects">重大用电项目</a><a href="#load/lab/30">资源兑现</a><a href="#load/lab/37">预测回测</a><a href="#load/lab/39">电力与 GDP</a><a href="#load/lab/43">分省地图</a><a href="#load/lab/44">碳排放分解</a><a href="#load/lab/47">数据质量</a><a href="#load/lab/49">生成简报</a></div>
    </div>
    <div class="topic-heading lr-legacy"><h2>常用分析</h2><div class="rr-links"><a class="du-home" href="#data/updates">统一数据更新中心 <small>量价来源待核 ${[window.LabIntelData?.energy,window.LabIntelData?.provinces].flatMap(x=>x?.sync?.sources||[]).filter(x=>x.status==="error").length} 项</small></a><a href="#load/scenarios">研究情景管理</a><a href="#load/updates">月度资料更新</a><a href="#directory">功能与页面索引</a></div></div>
    <div class="topic-columns">${sections.map((s,i)=>`<details><summary><svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[i]}"/></svg>${s.name}</summary>
    ${s.links.map(x=>link(x)).join("")}</details>`).join("")}<details><summary>保供方案与实绩</summary><a href="#load/risk/hydro">水电量预测</a><a href="#load/risk/exchange">跨省送受电与互济</a><a href="#load/risk/relief">跨省保供方案比较</a><a href="#load/risk/endurance">连续多日保供评估</a><a href="#load/risk/cost">保供成本与优选</a><a href="#load/risk/robust">保供方案稳健性</a><a href="#load/risk/repair">分省缺口与补强</a><a href="#load/risk/calibration">迎峰数据校准</a><a href="#load/tracking/balance">供需实绩回测</a><a href="#load/tracking/execution">送受电执行复盘</a></details></div><div data-rr-home>${window.LabRolling?.liveSummary()||''}</div></nav>`;
  }
  function toolPanel(){
    return `<nav class="topic-panel topic-studies" aria-label="分析专题">
      <div class="topic-heading"><h2>分析专题</h2><a href="#load/scenarios">研究情景 →</a><a href="#load/updates">月度资料更新与核对 →</a><a href="#directory">功能与页面索引 →</a></div>
      <div>${studies.map(x=>link(x)).join("")}</div></nav>`;
  }
  return {sections,byRoute,studies,bar,grouped,panel,toolPanel};
})();
(()=>{"use strict";const esc=v=>String(v??"").replace(/[&<>"']/g,(c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])));const number=v=>Number(v).toLocaleString("zh-CN",{maximumFractionDigits:2});const link=(page,id)=>"#"+page+"/"+encodeURIComponent(id);const validSeries=s=>Array.isArray(s.points)&&s.points.length&&Number.isFinite(s.points.at(-1).value);const dayLabel=d=>/^\d{4}-\d{2}-\d{2}/.test(d||"")?Number(d.slice(5,7))+"月"+Number(d.slice(8,10))+"日":d||"";const order=["石油","天然气","煤炭"];function sparkline(points,color){const values=points.slice(-18).map((p=>p.value));if(values.length<2)return'<span class="db-single">仅一期</span>';const low=Math.min(...values),high=Math.max(...values);const x=i=>3+96*i/(values.length-1),y=v=>29-(v-low)/(high-low||1)*23;const line=values.map(((v,i)=>(i?"L":"M")+x(i).toFixed(1)+","+y(v).toFixed(1))).join(" ");return'<svg viewBox="0 0 102 34" aria-hidden="true"><path d="'+line+' L99,33 L3,33Z" fill="'+color+'" opacity=".12"/><path d="'+line+'" fill="none" stroke="'+color+'" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/><circle cx="99" cy="'+y(values.at(-1))+'" r="2.5" fill="'+color+'"/></svg>'}function priority(s){const title=s.name.toLowerCase();if(/布伦特|brent/.test(title))return 0;if(/henry|亨利|ttf/.test(title))return 1;if(/动力煤|普通混煤|液化天然气|原煤|原油|全球石油|全球煤炭/.test(title))return 2;return 3}function featured(series){const sorted=[...series].sort(((a,b)=>priority(a)-priority(b)||String(b.points.at(-1).period).localeCompare(String(a.points.at(-1).period))));const chosen=[];for(const kind of order){const s=sorted.find((v=>v.commodity===kind));if(s)chosen.push(s)}for(const s of sorted){if(chosen.length>=3)break;if(!chosen.includes(s))chosen.push(s)}return chosen}function signalRow(s,i){const last=s.points.at(-1),previous=s.points.at(-2);const delta=previous&&previous.value!==0?(last.value/previous.value-1)*100:null;const sign=delta===null?"":delta>0?"+":"";const colors=["#0D9488","#EA580C","#0284C7"];const change=delta===null?"仅一期":"较上期 "+sign+number(delta)+"%";return'<a class="db-signal" href="'+link("energy",s.id)+'"><div class="db-signal-name"><span class="db-resource-dot" style="--c:'+colors[i%3]+'"></span><strong>'+esc(s.name)+'</strong><span class="db-frequency">'+esc(s.frequency)+'</span></div><div class="db-reading"><div><b>'+number(last.value)+"</b><small>"+esc(s.unit)+"</small></div>"+sparkline(s.points,colors[i%3])+'</div><div class="db-meta"><span>'+esc(last.period)+"</span><span>"+esc(change)+"</span></div></a>"}function market(root,series){let scope="global",kind="price";const draw=()=>{const relevant=series.filter((s=>s.scope===scope&&s.kind===kind&&validSeries(s)));root.innerHTML='<div class="db-cardhead"><div class="db-kicker"><i></i>一次能源与燃料高频信号</div><h2>供给与价格</h2></div>'+'<div class="db-market-filters"><div role="group" aria-label="市场范围">'+[["global","全球"],["china","中国"]].map((([key,label])=>'<button data-scope="'+key+'" aria-pressed="'+(key===scope)+'">'+label+"</button>")).join("")+'</div><div role="group" aria-label="监测类型">'+[["price","价格"],["supply","供给"]].map((([key,label])=>'<button data-kind="'+key+'" aria-pressed="'+(key===kind)+'">'+label+"</button>")).join("")+"</div></div>"+'<div class="db-signals">'+(relevant.length?featured(relevant).map(signalRow).join(""):'<p class="db-empty">该范围暂无已核实序列。</p>')+'</div><a href="#energy" class="db-all">查看全部指标与来源 <span>↗</span></a>'};root.addEventListener("click",(e=>{const b=e.target.closest("button");if(!b)return;if(b.dataset.scope)scope=b.dataset.scope;if(b.dataset.kind)kind=b.dataset.kind;const selector=b.dataset.scope?'[data-scope="'+scope+'"]':'[data-kind="'+kind+'"]';draw();root.querySelector(selector)?.focus({preventScroll:true})}));draw()}function policyHighlights(data){const items=(data.items||[]).filter((p=>p.reviewStatus==="reviewed"&&p.relevance!=="low")).sort(((a,b)=>b.date.localeCompare(a.date))).slice(0,3);const names=Object.fromEntries((data.categories||[]).map((c=>[c.id,c.label])));return items.map((p=>'<a class="db-policy" href="'+link("policy",p.id)+'"><div><span>'+esc(names[p.category]||"国家政策")+"</span><time>"+esc(p.date)+"</time></div><h3>"+esc(p.title)+"</h3><p>"+esc(p.analysis?.macro?p.analysis.macro.split("。")[0]+"。":p.impact)+"</p><b>五维研判与解读 <i>↗</i></b></a>")).join("")}
// 与“电力看经济 → 五省区与全国用电对比”共用同一快照，分省缺项不参与经营区合计。
function monthlyPlate(s){
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(s?.period)||!Array.isArray(s.rows))return "";
  const [y,m]=s.period.split("-"),end=y+"-01_"+m,src=s.sources||{};
  const term=+m===1?"1月":"1—"+(+m)+"月";
  const qty=v=>finite(v)?number(v):"—",rate=v=>finite(v)?(v>0?"+":"")+number(v)+"%":"—";
  const date=k=>esc(src[k]?.date||"日期待核");
  const items=[["全国",s.national?.monthly,s.national?.cumulative?.yoy]];
  const notes=[],sources=[];
  for(const name of ["广东","广西","云南","贵州","海南"]){
    const hits=s.rows.filter(r=>r?.province===name),row=hits.length===1?hits[0]:null;
    const ytd=row?.ytd?.periodId===end?row.ytd:null;
    let month=row?.monthly?.periodId===s.period?row.monthly:null;
    if(name==="云南"&&row&&row.monthly==null&&+m>1&&s.delta?.kind==="derived"){
      // 只接受当年、上年各两张同口径累计表推算且复核通过的单月结果。
      const d=s.delta,before=String(+m-1).padStart(2,"0"),a=d.inputs;
      const keys=[end,y+"-01_"+before,(+y-1)+"-01_"+m,(+y-1)+"-01_"+before];
      if(Array.isArray(a)&&a.length===4&&a.every((x,i)=>x?.province===name&&x.periodId===keys[i]&&finite(x.value))){
        const v=a[0].value-a[1].value,b=a[2].value-a[3].value;
        if(v>=0&&b>0&&finite(d.value)&&finite(d.yoy)&&Math.abs(v-d.value)<.005&&Math.abs(100*(v/b-1)-d.yoy)<.005){
          month=d;
          sources.push("云南当月按两年同期累计差分推算，原表日期依次为 "+a.map(x=>date(x.source)).join("、"));
        }
      }
    }
    const tag=month?.kind==="preliminary"?"初步":month?.kind==="derived"?"推算":"";
    if(tag)notes.push(name+tag);
    items.push([name,month,ytd?.yoy,tag]);
    for(const k of new Set([month?.source,ytd?.source]))if(k&&k!==s.region?.source){
      sources.push(name+" · "+esc(src[k]?.title||"来源待核")+"　"+date(k));
    }
  }
  const max=Math.max(1,...items.map(([,x])=>finite(x?.yoy)?Math.abs(x.yoy):0));
  const rows=items.map(([name,x,cum,tag])=>{
    const r=x?.yoy;
    const bar=finite(r)?'<i aria-hidden="true"><b style="width:'+(50*Math.abs(r/max)).toFixed(2)+'%;'+(r<0?'right:50%;background:#ae5229':'left:50%')+'"></b></i>':"";
    return '<tr><th scope="row">'+name+(tag?'<small>'+tag+'</small>':'')+'</th><td>'+qty(x?.value)+'</td><td><span>'+bar+rate(r)+'</span></td><td>'+rate(cum)+'</td></tr>';
  }).join("");
  const cn=s.national?.cumulative?.yoy,reg=s.region?.periodId===end?s.region.yoy:null;
  const gap=finite(reg)&&finite(cn)?reg-cn:null;
  const lead=gap==null?"":'，'+(gap===0?'与全国持平':'比全国'+(gap>0?'高':'低')+number(Math.abs(gap))+'个百分点');
  return '<div class="claude-plate month-grid is-active" data-plate-fig="month">'+
    '<table><caption>'+y+'年'+(+m)+'月全社会用电量 <small>单位为亿千瓦时</small></caption>'+
    '<thead><tr><th scope="col">地区</th><th scope="col">当月</th><th scope="col">当月同比</th><th scope="col">'+term+'同比</th></tr></thead><tbody>'+rows+'</tbody></table>'+
    (finite(reg)?'<p>'+term+'，'+esc(s.region.scope||'经营区')+'全社会用电量'+trend(reg)+lead+'。</p>':'')+
    '<details><summary>来源与口径　<span>— 为本表待核</span></summary>'+
    '<div>全国 · 国家能源局 '+date("nea")+(finite(reg)?"　经营区 · 南方电网报 "+date(s.region.source):"")+
    '<br>经营区采用公布口径，缺项不补零。'+(notes.length?notes.join("，")+"。":"")+
    (s.asOf?'本表资料整理至 '+esc(s.asOf)+'。':'')+'</div>'+
    sources.map(t=>'<div>'+t+'</div>').join('')+'<a href="#econ/south">查看原始出处和计算依据 →</a></details></div>';
}
function buildHeroBento(pulse){
 const plate=monthlyPlate(window.LabIntelData?.southMonthly);
 return '<section class="claude-hero" id="home-editorial-hero" data-plate="'+(plate?'month':'framework')+'" aria-label="全国与南方五省区用电形势">'+
'<div class="claude-hero-copy"><div class="claude-eyebrow"><i></i>能源电力供需研究 · '+esc(pulse?.label||"全国概览")+'</div>'+
'<h1>'+esc(headline(pulse)).replace("，","，<br>")+'</h1><p class="claude-lead">'+esc(summary(pulse))+'</p>'+
'<div class="lab-actions"><a href="#econ">分行业看用电</a><a href="#econ/south">五省区对比</a><a href="#load/monthly">月度预测</a><button type="button" data-brief-print>打印全国简报</button></div></div>'+
'<button class="mobile-plate" type="button" aria-controls="home-plates" aria-expanded="true">分省数据与研究图版</button><div class="claude-hero-stage" id="home-plates">'+plate+
'<figure class="claude-plate'+(plate?'':' is-active')+'" data-plate-fig="framework"'+(plate?' hidden':'')+'>'+'<div class="claude-fw-wrap">'+'<img loading="lazy" src="./assets/diorama/claude_framework.jpg" width="1210" height="798" alt="需求影响因素、研究内容体系与研究方法工具体系三层手绘插图">'+'<div class="claude-fw-note" style="top:25.5%"><b>Ⅰ · 需求影响因素</b><span>气候流域 · 宏观周期 · 全球经纬</span></div>'+'<div class="claude-fw-note" style="top:50.5%"><b>Ⅱ · 研究内容框架体系</b><span>源网荷储 · 现货波形 · 智算负荷</span></div>'+'<div class="claude-fw-note" style="top:73.5%"><b>Ⅲ · 方法与工具体系</b><span>增速分解 · 情景测算 · 知识图谱</span></div>'+"</div>"+"</figure>"+'<figure class="claude-plate" data-plate-fig="panorama" hidden>'+'<div class="claude-pano-wrap">'+'<img loading="lazy" src="./assets/diorama/claude_panorama.jpg" width="1360" height="546" alt="能源电力供需研究源网荷储与定量均衡全景手绘长卷">'+'<div class="claude-pano-axis"><span>Ⅰ 自然禀赋与一次水风光</span><span>Ⅱ 跨区输配与城乡算力负荷</span><span>Ⅲ 供需天平、负荷曲线与图谱</span></div>'+"</div>"+"</figure>"+'<div class="claude-plate-caption" role="group" aria-label="切换首页图表">'+
(plate?'<button type="button" data-hero-plate="month" aria-pressed="true">用电对比</button>':'')+
'<button type="button" data-hero-plate="framework" aria-pressed="'+(!plate)+'">研究框架</button>'+'<button type="button" data-hero-plate="panorama" aria-pressed="false">供需全景</button>'+"</div>"+"</div>"+"</section>"}
const finite=Number.isFinite;
function trend(r){return !finite(r)?"同比数据待核":r===0?"同比持平":"同比"+(r>0?"增长":"下降")+number(Math.abs(r))+"%"}
function headline(p){
 if(!p)return "能源电力供需研究";
 const [all,sec,serv,res]=p.rows;
 return sec.pull>0&&serv.pull>0&&res.rate<0&&all.rate>0?
 "二、三产业支撑用电增长，居民用电同比下降":"全国用电量"+trend(all.rate);
}
function summary(p){
 if(!p)return "查询公开统计、政策与研究文献，按地区和时段测算供需变化。";
 const [all,sec,serv,res]=p.rows;
 const driver=finite(sec.pull)&&finite(serv.pull)&&sec.pull>0&&serv.pull>0?
 "第二、三产业用电合计拉动增长"+number(sec.pull+serv.pull)+"个百分点":"";
 const drag=finite(res.pull)&&res.pull<0?"居民生活用电拉低增速"+number(-res.pull)+"个百分点":"";
 const parts=[driver,drag].filter(Boolean);
 return p.label+"，全国全社会用电量"+number(all.value)+"亿千瓦时，"+trend(all.rate)+"。"+(parts.length?parts.join("，")+"。":"")+(finite(p.ytd)?p.label.replace(/年(\d+)月/,(_,m)=>Number(m)===1?"年1月":"年1—"+Number(m)+"月")+"累计用电量"+trend(p.ytd)+"。":"");
}
function printAnalysis(p){
 const [all,sec,serv,res]=p.rows;
 const entries=[{name:"第一产业",pull:p.primary},sec,serv,res];
 if(entries.some(r=>!finite(r.pull)))return "";
 const size=Math.max(.01,...entries.map(r=>Math.abs(r.pull)));
 const chart=entries.map(r=>{
   const w=48*Math.abs(r.pull)/size;
   return `<div class="lab-print-row"><span>${esc(r.name)}</span><div class="lab-meter"><i style="left:${r.pull<0?50-w:50}%;width:${w}%;background:${r.pull<0?"#b55c2d":"#097e78"}"></i></div><b>${r.pull>0?"+":""}${r.pull.toFixed(2)}</b></div>`;
 }).join("");
 const facts=[];
 if(sec.value>0&&serv.value>0&&sec.pull>0&&serv.pull>0&&serv.value<sec.value&&Math.abs(serv.pull-sec.pull)<.05&&serv.rate>sec.rate){
   facts.push("第三产业用电量约为第二产业的"+number(100*serv.value/sec.value)+"%，但增速高出"+number(serv.rate-sec.rate)+"个百分点，两者对全国用电增长的拉动相近。");
 }
 if(res.pull<0&&sec.pull>0&&serv.pull>0)facts.push("居民用电减少，抵消了第二、三产业用电增量的约"+Math.round(-100*res.pull/(sec.pull+serv.pull))+"%。判断这一变化能否持续，还需核对同期气温和上年基数。");
 return '<section class="lab-print"><h2>各类用电对全国用电增速的拉动</h2><p>单位为百分点，向左表示负拉动，向右表示正拉动。</p>'+chart+
 (facts.length?'<h2>本期观察</h2><p>'+facts.join("")+'</p>':"")+
 '<div>数据来源　'+esc(p.sourceTitle)+'<br>各项拉动按上年同期全社会用电量计算。受取整影响，合计与公布增速可能略有差异。</div></section>';
}
function miniKpiSpark(pts,col){const lo=Math.min(...pts),hi=Math.max(...pts);const x=i=>2+i*70/(pts.length-1),y=v=>24-(v-lo)/(hi-lo||1)*20;const d=pts.map(((v,i)=>(i?"L":"M")+x(i).toFixed(1)+","+y(v).toFixed(1))).join(" ");return'<svg class="obs-pulse-spark" viewBox="0 0 74 26" aria-hidden="true"><path d="'+d+' L72,26 L2,26Z" fill="'+col+'" opacity=".13"/><path d="'+d+'" fill="none" stroke="'+col+'" stroke-width="2" stroke-linecap="round"/></svg>'}function extraReadings(data) {
  const period = data.homeDemand?.monthly?.periodId;
  const [year, month] = String(period||'').split('-');
  function card(url,title,value,unit,badge,note,line='') {
    return '<a class="obs-pulse-card" href="'+esc(url)+'"><div class="obs-pulse-top"><span>'+esc(title)+
      '</span><span class="obs-pulse-tag">'+esc(badge)+'</span></div><div class="obs-pulse-row"><div class="obs-pulse-val">'+
      esc(value)+'<small>'+esc(unit)+'</small></div>'+line+'</div><div class="obs-pulse-sub">'+esc(note)+'</div></a>';
  }
  function demand(kind,label) {
    const r=data.homeDemand?.[kind];
    if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)||!finite(r?.totalYiKWh)||!finite(r.totalYoYPct)||r.periodId!==(kind==="monthly"?period:year+"-01_"+month)) return card('#econ', label,'待核','','统计期','未取得对应的原发数据，查看底表');
    const span = kind==='monthly' ? Number(month)+'月' : '1—'+Number(month)+'月';
    const date=year+'年'+span;
    const target = period===data.metaStats?.monthlyBriefLatestMonth ? '#briefs/BRIEF-ECON-'+period : '#econ';
    return card(target, label, number(r.totalYiKWh),'亿千瓦时',
      '同比 '+(r.totalYoYPct>0?'+':'')+number(r.totalYoYPct)+'%', date+' · 国家能源局');
  }
  function price(key,title) {
    const s=(data.energy?.series || []).find(v=>v.id===key);
    const pts=(s?.points||[]).filter(p=>Number.isFinite(p.value)&&p.period);
    if(!pts.length) return card('#energy',title,'待核','','暂无观测','查看监测来源');
    const last=pts.at(-1), short=pts.slice(-12);
    return card('#energy',title,number(last.value),s.unit,s.frequency||'价格',
      last.period+' · 近'+short.length+'期走势',short.length>1?miniKpiSpark(short.map(p=>p.value),'#147668'):'');
  }
  return '<div class="research-pair quick-evidence"><a href="#hotspot/hormuz-2026">霍尔木兹专题</a><a href="#tools/forecast/gd">固定起报与分提前期检验</a><a href="#tools/fuel/peak">广东晚峰逐时供气核对</a><a href="#briefs">简报与汇报视图</a></div>'+
    '<details class="db-supplement"><summary>全国用电月报和能源价格走势</summary><div class="obs-pulse-strip extra-prices" aria-label="当月、累计与能源价格">'+demand('monthly','全社会用电 · 当月')+
    demand('cumulative','全社会用电 · 累计')+price('intl-brent','布伦特原油现货价')+price('cn-price-coal','全国山西优混流通价')+'</div></details>';
}
function buildPulseStrip(p){
 if(!p)return "";
 const scale=Math.max(1,...p.rows.map(r=>finite(r.rate)?Math.abs(r.rate):0));
 return '<div class="obs-pulse-strip" aria-label="全国当月用电量与同比增速">'+p.rows.map(r=>{
 const w=finite(r.rate)?Math.abs(r.rate)*50/scale:0;
 return `<a class="obs-pulse-card" href="#econ"><div class="obs-pulse-top"><span>${esc(r.name)}</span><span class="obs-pulse-tag ${r.rate<0?"is-warm":""}">${trend(r.rate)}</span></div>
 <div class="obs-pulse-val">${finite(r.value)?number(r.value):"—"}<small>亿千瓦时</small></div><div class="lab-meter" aria-hidden="true"><i style="width:${w}%;left:${r.rate<0?50-w:50}%;background:${r.rate<0?"#b55c2d":"#097e78"}"></i></div></a>`
 }).join("")+'</div><div class="lab-source">条形图表示当月同比增速，中线为零　<a target="_blank" rel="noopener" href="'+esc(p.source)+'">国家能源局 · '+esc(p.date)+' ↗</a></div>'+printAnalysis(p)
}
function renderFlagshipCards(fb,tab){const specials=fb?.specials?.length?fb.specials:[{id:"SPECIAL-AIDC-2028-2040",issue:"专项研究第1号",title:"《中、美、日、欧中长期（2028—2040年）算力用电需求预测与国际权威机构对标研究专报》",lead:"统一剥离通信基站与加密货币耗电口径，推演 2028/2030/2035/2040 四个水平年算力电量与峰值负荷，横比 19 套国际权威机构预测。"},{id:"SPECIAL-EV-V2G-2028-2040",issue:"专项研究第2号",title:"《新能源汽车充换电与车网互动（2028—2040年）中长期电量负荷研判及跨国对标研究专报》",lead:"量化中、美、欧、日充电电量跃迁、分时电价有序充电对晚峰同时率的削减弹性及车网互动调节潜力。"},{id:"SPECIAL-H2-ELEC-2028-2040",issue:"专项研究第3号",title:"《绿氢及工业终端电能替代（2028—2040年）中长期用电研判与跨国比较研究专报》",lead:"拆解工业高温热泵、电炉短流程炼钢与可再生能源制氢氨醇在 2030—2040 年的成本拐点与柔性负荷特征。"}];if(tab==="special"){return specials.slice(0,3).map((sp=>'<a class="gov-monograph-card" href="#briefs/'+esc(sp.id)+'">'+'<div><div class="gov-mono-meta"><span>白底 A4 专项专刊</span><span>'+esc(String(sp.issue||"跨国对标").split("（")[0])+"</span></div><h3>"+esc(sp.title)+"</h3><p>"+esc(sp.lead)+"</p></div>"+'<div class="gov-mono-foot"><span>阅读白底 A4 专刊全文与定量附表</span><span>↗</span></div>'+"</a>")).join("")}if(tab==="periodic"){return(fb?.periodic||[]).slice(0,3).map((pb=>'<a class="gov-monograph-card" href="#briefs/'+esc(pb.id)+'">'+'<div><div class="gov-mono-meta"><span>'+esc(pb.tag)+"</span><span>"+esc(pb.date)+"</span></div><h3>"+esc(pb.title)+"</h3><p>"+esc(pb.lead)+"</p></div>"+'<div class="gov-mono-foot"><span>打开当期简报与行业拉动表</span><span>↗</span></div>'+"</a>")).join("")}if(tab==="peak"){return(fb?.shortTerm||[]).slice(0,3).map((r=>'<a class="gov-monograph-card" href="#short-term/'+esc(r.id)+'">'+'<div><div class="gov-mono-meta"><span>短期供需与迎峰保供专报</span><span>'+esc(r.region)+"</span></div><h3>"+esc(r.title)+"</h3><p>"+esc(r.lead)+"</p></div>"+'<div class="gov-mono-foot"><span>查阅极值度日与晚峰裕度校核</span><span>↗</span></div>'+"</a>")).join("")}const trends=[["CHN-demand","中国 · 电力需求发展","首破 10.37 万亿度大关，算力、充换电与高技术制造重塑季节双峰弹性"],["CHN-planning","中国 · “十五五”电力规划","聚焦极端寒潮高温枯水复合保供、绿电直连算力协同与跨省余缺互济"],["WRL-forecast","全球 · 多机构需求预测比较","IEA / EIA / Ember 连续三年上调 2030 增速中枢，新兴市场与 AI 算力双轮驱动"]];return trends.map((([key,title,desc])=>'<a class="gov-monograph-card" href="#trends/'+esc(key)+'">'+'<div><div class="gov-mono-meta"><span>7×7 各国现状趋势六维专论</span><span>共 49 篇锚点绑定</span></div><h3>'+esc(title)+"</h3><p>"+esc(desc)+"</p></div>"+'<div class="gov-mono-foot"><span>阅读六维专论与导出白底图表</span><span>↗</span></div>'+"</a>")).join("")}function flagshipHubSection(data,tab="special"){const ms=data.metaStats||{};const spCnt=ms.specialBriefsCount||3;const perCnt=(ms.monthlyBriefsCount||2)+(ms.weeklyBriefsCount||2);const stCnt=ms.shortTermReports||11;const trCnt=ms.trendsCards||49;const totalRep=spCnt+perCnt+stCnt+trCnt;return'<section class="gov-flagship-hub" id="home-flagship-hub" aria-label="旗舰研究专刊与定期简报">'+'<div class="section-head" style="flex-wrap:wrap;gap:12px">'+"<div><h2>旗舰研究专刊与定期简报（共 "+totalRep+" 篇精修成果）</h2><p>新动能中长期跨国对标白底 A4 专刊、月度电力看经济耦合简报、每周参阅、区域迎峰保供专报与 7×7 各国趋势专论。</p></div>"+'<div class="gov-flagship-tabs" role="tablist" aria-label="切换研究专报类别">'+[["special","新动能白底 A4 专刊 ("+spCnt+")"],["periodic","月度电经与周报 ("+perCnt+")"],["peak","迎峰保供专报 ("+stCnt+")"],["trends","7×7 趋势专论 ("+trCnt+")"]].map((([k,lbl])=>'<button type="button" class="gov-ftab" data-ftab="'+k+'" aria-pressed="'+(tab===k)+'">'+lbl+"</button>")).join("")+"</div>"+"</div>"+'<div class="gov-flagship-grid">'+renderFlagshipCards(data.flagshipBriefs,tab)+"</div>"+"</section>"}function dailyNewsFeedPanel(data){const days=data.digest?.days||[];const totalDays=data.digest?.stats?.totalDays||days.length;const totalItems=data.digest?.stats?.totalItems||days.reduce(((n,d)=>n+(d.items?.length||0)),0);const flat=[];for(const d of days){for(const it of d.items||[]){flat.push({date:d.date,...it});if(flat.length>=4)break}if(flat.length>=4)break}if(!flat.length)return"";return'<section class="gov-home-digest" aria-label="最新每日动态要闻">'+'<div class="section-head">'+"<div><h2>近期精选动态要闻</h2><p>每日从国家部委、统计公报、电力交易中心与国际实验室采集提炼，经一手原发出处核验归档；现已收录精选动态 "+totalItems+" 条（覆盖 "+totalDays+" 天）。</p></div>"+'<a class="textlink" href="#hotspot/daily">浏览全部收录动态（'+totalDays+" 日 / "+totalItems+" 条）↗</a>"+"</div>"+'<div class="gov-digest-cards">'+flat.map((item=>{const src=(item.sources||[])[0]||{};return'<article class="gov-digest-card">'+'<div class="gov-dg-meta"><time datetime="'+esc(item.date)+'">'+esc(dayLabel(item.date))+"</time>"+(item.topics||[]).slice(0,2).map((t=>"<span>"+esc(t)+"</span>")).join("")+"</div>"+'<h3><a href="#hotspot/daily">'+esc(item.title)+"</a></h3>"+"<p>"+esc(String(item.summary||"").slice(0,118))+(String(item.summary||"").length>118?"…":"")+"</p>"+(src.url?'<a class="gov-dg-src" href="'+esc(src.url)+'" target="_blank" rel="noopener">'+esc(src.publisher||"原文出处")+" · "+esc(src.date||item.date)+" ↗</a>":"")+"</article>"})).join("")+"</div>"+"</section>"}function renderTopicBody(topic,topics,idx){const lead=String(topic.dek||"").split("。").slice(0,2).join("。").trim()+"。";const artSrc=/aidc|hormuz/i.test(topic.id||"")?"./assets/diorama/claude_aidc_card.jpg":"./assets/diorama/claude_spot_card.jpg";const tabs=topics.length>1?'<div class="db-topic-tabs" role="tablist" aria-label="切换热点专题">'+topics.map(((t,i)=>'<button type="button" data-home-topic="'+i+'" aria-pressed="'+(i===idx)+'">'+esc(t.short||t.title)+"</button>")).join("")+"</div>":"";return'<div class="db-topic-copy">'+tabs+'<div class="db-topic-kicker">热点专题研判 · '+esc(topic.status)+" · 更新于 "+esc(topic.updated)+'</div><h2><a href="#hotspot/'+esc(topic.id)+'">'+esc(topic.title)+"</a></h2><p>"+esc(lead)+"</p>"+'<ol class="db-topic-points">'+(topic.judgments||[]).map((j=>"<li>"+esc(j.head)+"</li>")).join("")+'</ol><a class="db-topic-more" href="#hotspot/'+esc(topic.id)+'">阅读专题研判与情景测算 →</a></div>'+'<div class="db-topic-side"><img class="db-topic-diorama" src="'+artSrc+'" width="640" height="360" loading="lazy" alt="热点专题微缩模型图"><div class="hs-stats db-topic-stats" aria-live="polite"><div class="hs-loading">正在读取最新数据…</div></div></div>'}function topicCard(data){const topics=data.hotspots?.topics||[];if(!topics.length)return"";return'<section class="db-topic" id="home-hotspot">'+renderTopicBody(topics[0],topics,0)+"</section>"}function buildBottomDirectory(data){const ms=data.metaStats||{};const dgTotal=ms.digestItems??data.digest?.stats?.totalItems??228;const polTotal=data.policies?.stats?.total??(data.policies?.items||[]).length;const vwTotal=data.views?.stats?.totalCount??(data.views?.views||[]).length;const kgNodes=ms.kgNodes??600;const caseCnt=window.LabKnowledgeSources?.items?.length||ms.knowledgeCases||250;return'<section class="lum-dir-sec" aria-label="全站四大业务域全景索引">'+'<div class="section-head" style="margin-bottom:8px">'+"<div><h2>全站研究与数据资产全景索引</h2><p>按“高频监测 → 多维实测数据库 → 专报政策与知识体系 → 定量分析模型库”四条研究主线归类直达。</p></div>"+'<a class="textlink" href="#knowledge/case-2247497265-1">典型实证：粤滇汛末来水与日前价差反转 →</a>'+"</div>"+'<div class="paper-directory-grid">'+'<div class="paper-dir-col"><span class="paper-dir-step">01 · 高频监测与电经耦合</span><h3>动态 · 日历 · 电力看经济</h3><div class="paper-dir-links">'+'<a href="#econ"><span>“电力看经济”月度监测</span><small>产业拉动主表</small></a>'+'<a href="#hotspot/daily"><span>全部收录动态</span><small>'+dgTotal+" 条收录记录</small></a>"+'<a href="#data/calendar"><span>权威数据发布日历</span><small>预计发布窗口</small></a>'+'<a href="#hotspot/aidc-power-2026"><span>算力用电专题</span><small>滚动演进</small></a>'+"</div></div>"+'<div class="paper-dir-col"><span class="paper-dir-step">02 · 跨国与分省实测数据</span><h3>35 国 · 31 省 · 气象 · 曲线</h3><div class="paper-dir-links">'+'<a href="#demand/cn"><span>全球 35 国与 31 省发用电</span><small>2006—2026</small></a>'+'<a href="#world/elec"><span>各国一次能源与电气化率</span><small>工·建·交对标</small></a>'+'<a href="#supply/weather"><span>14 站气象度日与四大流域</span><small>36 年 ERA5</small></a>'+'<a href="#load"><span>18 电网与算力/冷暖曲线</span><small>8760h 逐时</small></a>'+'<a href="#data/sources-nav"><span>108 个一手源与 180 项序列</span><small>9 大类直连</small></a>'+"</div></div>"+'<div class="paper-dir-col"><span class="paper-dir-step">03 · 旗舰专报与政策百科</span><h3>专刊 · 政策规划 · 现货台账</h3><div class="paper-dir-links">'+'<a href="#briefs"><span>白底 A4 专刊 · 周报 · 月报</span><small>定期出版</small></a>'+'<a href="#short-term"><span>短期迎峰保供与 7×7 专论</span><small>11 + 49 篇</small></a>'+'<a href="#policy/15fyp"><span>国家政策与国内外五年规划</span><small>'+polTotal+" + 61 套</small></a>"+'<a href="#views"><span>机构观点与预测横比</span><small>'+vwTotal+" 条观点</small></a>"+'<a href="#knowledge"><span>'+kgNodes+" 词条图谱与现货/案例库</span><small>"+caseCnt+" 篇案例</small></a>"+"</div></div>"+'<div class="paper-dir-col"><span class="paper-dir-step">04 · 定量模型与参数基准</span><h3>回测 · 极值保供 · 负荷推演</h3><div class="paper-dir-links">'+'<a href="#tools/pe-gap-elasticity"><span>电力经济增速差异分解</span><small>两侧拉动与权重错位</small></a><a href="#tools/pe-midas-reconcile"><span>混频数据抽样回归（MIDAS）</span><small>月度电量预估季度经济</small></a><a href="#tools/econ-coupling"><span>投入产出与电力经济耦合预测</span><small>双向耦合与景气反演</small></a><a href="#tools/leap-forecast"><span>终端部门能源需求预测（LEAP）</span><small>自下而上部门能流</small></a><a href="#tools/model-ensemble"><span>多模型组合预测与规划目标比对</span><small>三类范式加权比对</small></a><a href="#tools/weather-norm"><span>度日数气象校正与春节日历调整</span><small>30年气候常年值还原</small></a>'+'<a href="#tools/lmdi-econ"><span>10 省 LMDI 与产电传导</span><small>16 部门电耗</small></a>'+'<a href="#tools/forecast"><span>短期预测与 GEV 极值保供</span><small>重现期校核</small></a>'+'<a href="#tools/midlong-forecast"><span>“十五五”双口径负荷预测</span><small>基期显式去重</small></a>'+'<a href="#tools/aidc-forecast"><span>四国算力预测与 40 项参数</span><small>19 机构对标</small></a>'+"</div></div>"+"</div>"+"</section>"}function render(main,tools,art,toolCard,focus,summaryOnly=false){const data=window.LabIntelData||{policies:{},energy:{},provinces:{},views:{},digest:{}};const series=data.energy?.series||[];const polTotal=data.policies?.stats?.total??(data.policies?.items||[]).length;const ms=data.metaStats||{};const pulse=Array.isArray(ms.economicPulse?.rows)&&ms.economicPulse.rows.length===4&&ms.economicPulse.rows.every(Boolean)&&finite(ms.economicPulse.rows[0].value)&&typeof ms.economicPulse.label==="string"?ms.economicPulse:null;const featuredToolIds=["econ-coupling","leap-forecast","midlong-forecast","model-ensemble"];const pickedTools=featuredToolIds.map((id=>tools.find((t=>t.id===id)))).filter(Boolean);const homeTools=pickedTools.length===4?pickedTools:tools.slice(0,4);const modern=!summaryOnly&&window.LabOverview;
if(modern){
 const southern=buildHeroBento(pulse).replace(/<div class="claude-hero-copy">[\s\S]*?(?=<button class="mobile-plate")/,'');
 main.innerHTML=modern.layout(data,{
  regional:southern,
  alerts:'<div data-home-alerts><a href="#hotspot/daily">动态提醒　'+esc(data.digest?.days?.[0]?.items?.[0]?.title||'查看近期供需动态')+'</a></div>',
  brief:'<div data-home-brief><a href="#hotspot">供需动态</a>　<a href="#hotspot/planning">规划研究工作台 →</a></div>',
  index:window.LabTopics.panel(),pulse:buildPulseStrip(pulse),readings:extraReadings(data),
  flagship:flagshipHubSection(data,'special')
 });
 modern.mount(main,focus);
}else main.innerHTML='<div class="db-observatory"><div class="db-wrap"><div data-home-alerts><a href="#hotspot/daily">动态提醒　'+esc(data.digest?.days?.[0]?.items?.[0]?.title||"查看近期供需动态")+'</a></div>'+
buildHeroBento(pulse)+'<div data-home-brief><a href="#hotspot">供需动态</a>　<a href="#hotspot/planning">规划研究工作台 →</a></div>'+window.LabTopics.panel()+(summaryOnly?'</div></div>':buildPulseStrip(pulse)+extraReadings(data)+'<div class="db-stage"><section class="db-map" id="home-map" aria-label="全国分省电力供需与多维实测地图"></section><aside class="db-market" id="home-market"></aside></div>'+"</div></div>"+'<div class="db-wrap db-paper">'+'<div id="home-flagship-wrap">'+flagshipHubSection(data,"special")+"</div>"+dailyNewsFeedPanel(data)+'<div class="db-row">'+topicCard(data)+"</div>"+(window.LabViews?.homeSection?window.LabViews.homeSection(data.views):"")+'<section class="db-briefs"><div class="section-head"><div><h2>国家能源电力政策与规划台账</h2><p>最新国家能源电力政策五维研判：涵盖适用对象、关键新表述、宏观与细面机制拆解、供需影响及部委官方权威解读。</p></div><div><a class="textlink" href="#policy/cn-plans">国内 19 套五年规划台账 →</a> · <a class="textlink" href="#policy/intl-plans">国外 42 份战略规划 →</a> · <a class="textlink" href="#policy">全部 '+polTotal+' 份政策 ↗</a></div></div><div class="db-policy-grid">'+(policyHighlights(data.policies)||"<p>政策条目待同步。</p>")+"</div></section>"+'<section class="db-models"><div class="section-head"><div><h2>研究工具箱与定量模型</h2><p><a class="textlink" href="#methods">方法总览</a> · <a class="textlink" href="#methods/theory">理论模型</a> · <a class="textlink" href="#methods/framework">分析框架</a> · <a class="textlink" href="#methods/policy">政策研究</a> · <a class="textlink" href="#methods/design">研究方案设计</a></p></div><a class="textlink" href="#tools">查看分析专题与 '+tools.length+' 项标准模型 →</a></div><div class="feature-grid feature-grid-4">'+homeTools.map(toolCard).join("")+"</div></section>"+buildBottomDirectory(data)+"</div>");if(!summaryOnly){market(main.querySelector("#home-market"),series);(window.LabOverview?.map||window.LabMap?.render)?.(main.querySelector("#home-map"),focus)}const heroEl=main.querySelector("#home-editorial-hero");if(heroEl){heroEl.addEventListener("click",(e=>{if(e.target.closest("[data-brief-print]"))return window.print();const toggle=e.target.closest(".mobile-plate");if(toggle){toggle.setAttribute("aria-expanded",String(toggle.getAttribute("aria-expanded")!=="true"));return}const pb=e.target.closest("[data-hero-plate]");if(!pb)return;const k=pb.dataset.heroPlate;heroEl.dataset.plate=k;heroEl.querySelectorAll("[data-hero-plate]").forEach((b=>b.setAttribute("aria-pressed",String(b===pb))));heroEl.querySelectorAll("[data-plate-fig]").forEach((f=>{const on=f.dataset.plateFig===k;f.hidden=!on;f.classList.toggle("is-active",on)}))}))}const fhWrap=main.querySelector("#home-flagship-wrap");if(fhWrap){fhWrap.addEventListener("click",(e=>{const btn=e.target.closest("[data-ftab]");if(!btn)return;fhWrap.innerHTML=flagshipHubSection(data,btn.dataset.ftab)}))}const hsBox=main.querySelector("#home-hotspot");const topics=data.hotspots?.topics||[];if(hsBox&&topics.length){if(window.LabHotspot?.stats)window.LabHotspot.stats(hsBox.querySelector(".db-topic-stats"),topics[0].id);hsBox.addEventListener("click",(e=>{const btn=e.target.closest("[data-home-topic]");if(!btn)return;const idx=Number(btn.dataset.homeTopic)||0;const t=topics[idx]||topics[0];hsBox.innerHTML=renderTopicBody(t,topics,idx);if(window.LabHotspot?.stats)window.LabHotspot.stats(hsBox.querySelector(".db-topic-stats"),t.id)}))}}window.LabDashboard={render:render}})();

/* ── lab-interface ── */
;
/* 跨栏目的交互入口。选材、主题、检索和试算仅在当前文档内有效。 */
(function(root){
'use strict';
const doc=root.document;
const sheet=doc?.querySelector?.('#lab-sheet');
if(!sheet?.showModal)return;
const $=(s,p=document)=>p.querySelector(s),$$=(s,p=document)=>[...p.querySelectorAll(s)]
const html=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const num=(x,n=0)=>Number.isFinite(x)?x.toLocaleString('zh-CN',{minimumFractionDigits:n,maximumFractionDigits:n}):'—'
const sign=(x,n=1)=>Number.isFinite(x)?(x>0?'+':'')+num(x,n):'—'
const glyphs={
 search:'<circle cx="10.7" cy="10.7" r="7.45"/><path d="m16 16 5 5"/>',
 graph:'<path d="M3 3v18h18M6 15l4-5 4 3 7-8M16 5h5v5"/>',
 arrow:'<path d="M3 12h17m-6-6 6 6-6 6"/>',external:'<path d="M6 18 18 6M7 6h11v11"/>',
 right:'<path d="m9 5 7 7-7 7"/>',left:'<path d="m15 5-7 7 7 7"/>',down:'<path d="m5 9 7 7 7-7"/>',
 moon:'<path d="M20.6 14.1A9 9 0 0 1 9.9 3.4a9 9 0 1 0 10.7 10.7Z"/><path d="M17 2v5m-2.5-2.5h5"/>',
 sun:'<circle cx="12" cy="12" r="4.5"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M19 5l-1.5 1.5m-11 11L5 19"/>',
 present:'<path d="M2 4h20M4 4v13h16V4M12 17v4m-3 0h6M8 12l3-3 2 2 3-3"/>',
 pause:'<path d="M8 5v14M16 5v14" stroke-width="3"/>',play:'<path d="M6 4v16l13-8z" fill="currentColor"/>',
 layers:'<path d="m2 7 10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5"/>',
 bookmark:'<path d="M5.5 20.8V4a1.5 1.5 0 0 1 1.5-1.5h10A1.5 1.5 0 0 1 18.5 4v16.8L12 16.5Z"/>',
 saved:'<path fill="currentColor" d="M5.5 20.8V4a1.5 1.5 0 0 1 1.5-1.5h10A1.5 1.5 0 0 1 18.5 4v16.8L12 16.5Z"/>',
 calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4m8-4v4M8 15h2m4 0h2"/>',
 x:'<path d="m5 5 14 14M19 5 5 19"/>',filter:'<path d="M3 7h10m4 0h4M3 17h4m4 0h10"/><circle cx="15" cy="7" r="2.3"/><circle cx="9" cy="17" r="2.3"/>',
 check:'<path d="m4 12 5 5L20 6"/>',undo:'<path d="M3 5v6h6M3 11a9 9 0 1 1 2 7"/>',
 print:'<path d="M6 9V3h12v6M6 17H3V9h18v8h-3M6 14h12v7H6zM16 11h2"/>',
 file:'<path d="M5 2h9l5 5v15H5zM14 2v6h5M9 13h6m-6 4h6"/>',
 focus:'<path d="M3 9V3h6M15 3h6v6M3 15v6h6m6 0h6v-6"/>'
}
const icon=name=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" class="ls-ico" aria-hidden="true">${glyphs[name]}</svg>`


const esc=html,ro=doc.documentElement,snapshot=()=>root.LabIntelData||{};
const button=(label,id,cls='ls-link',glyph='arrow')=>`<button type="button" class="${cls}" data-ls="${id}">${esc(label)}${glyph?icon(glyph):''}</button>`;
const safe=url=>/^https?:\/\/[^<>"\s]+$/i.test(url||'')||/^#[\w/-]+$/.test(url||'')||/^\.\/(?:assets|data)\/[\w./-]+$/.test(url||'');
function link(url,label,cls='ls-link'){
  if(!safe(url))return esc(label);
  const out=!url.startsWith('#');
  return `<a class="${cls}" href="${esc(url)}"${out?' target="_blank" rel="noopener noreferrer"':''}>${esc(label)}${icon(out?'external':'arrow')}</a>`;
}
const actions=new Map();
function on(key,fn){actions.set(key,fn)}
const cache=new Map();
function data(url){
  if(!cache.has(url)){
    const task=fetch('./data/'+url).then(r=>{
      if(!r.ok)throw Error(url);
      return r.json()
    }).catch(e=>{cache.delete(url);throw e});
    cache.set(url,task);
  }
  return cache.get(url);
}
let toastHandle,version=0;
const message=$('.ls-toast');
function notify(text){
  clearTimeout(toastHandle);
  const host=$('dialog[open].ls-surface')||doc.body;
  if(message.parentNode!==host)host.append(message);
  message.hidden=false;message.textContent=text;
  toastHandle=setTimeout(()=>{message.hidden=true},2200);
}
function dismiss(){if(sheet.open){sheet.close();version++}}
let lastFocus;
function show(title,body,mode='reader',focus){
  ++version;
  if(!sheet.open)lastFocus=doc.activeElement;
  sheet.dataset.mode=mode;
  sheet.innerHTML=`<header class="ls-head"><h2 id="ls-title">${esc(title)}</h2><button type="button" class="ls-icon" aria-label="关闭" data-ls="close">${icon('x')}</button></header><div class="ls-body">${body}</div>`;
  if(!sheet.open)sheet.showModal();
  else if(!quiet())$('.ls-body',sheet).animate([{opacity:.5,transform:'translateX(6px)'},{opacity:1,transform:'none'}],{duration:175});
  sheet.scrollTop=0;
  $(focus||'[data-ls=close]',sheet)?.focus({preventScroll:true});
  return version;
}
sheet.addEventListener('close',()=>{
  if(sheet.open)return;
  if(message.parentNode===sheet)doc.body.append(message);
  if(lastFocus?.isConnected&&doc.activeElement===doc.body)lastFocus.focus({preventScroll:true});
});
sheet.addEventListener('click',e=>{
  if(e.target===sheet){
    const r=sheet.getBoundingClientRect();
    if(e.clientX<r.left||e.clientY<r.top||e.clientX>r.right||e.clientY>r.bottom)dismiss();
  }
  if(e.target.closest('a[href^="#"]')&&!e.ctrlKey&&!e.metaKey)dismiss();
});
on('close',dismiss);
on('tour',()=>{dismiss();$('#tour-start')?.click()});
on('assistant',()=>{dismiss();$('#aig-restore-pill')?.click()});
on('launch-ai',async b=>{
 if(b.disabled)return;
 b.disabled=true;
 try{
  await root.LabEnsureScripts(['ai-guide.js']);
  const entry=$('#aig-restore-pill');
  if(entry&&entry!==b)entry.click();
  else await root.LabOpenAssistant();
 }catch{notify('研究助手暂未载入，可稍后重试。')}
 finally{b.disabled=false}
});
async function read(kind,rows,index){
 const item=rows[index];if(!item)return;
 if(root.LabReading)return root.LabReading[kind](rows,index);
 const v=show(kind==='project'?'项目进度':'动态详情','<p role="status">正在读取 '+esc(item.name||item.title)+'…</p>');
 try{
  await root.LabEnsureScripts(['lab-reading.js']);
  if(v===version&&sheet.open)root.LabReading[kind](rows,index);
 }catch{
  if(v===version&&sheet.open)show('资料暂未载入','<p>请关闭后重试。</p>');
 }
}
const reduce=root.matchMedia('(prefers-reduced-motion: reduce)');
const quiet=()=>ro.classList.contains('ls-still');
function motion(off){
  ro.classList.toggle('ls-still',off);
  for(const b of $$('[data-ls=motion]')){
    b.title=off?'开启页面动效':'暂停页面动效';
    b.setAttribute('aria-label',b.title);
    b.innerHTML=icon(off?'play':'pause')+(b.dataset.label?' '+b.title:'');
  }
  const ticker=$('.ovt [data-ot=play]');
  if(ticker&&ticker.title===(off?'暂停滚动':'开始滚动'))ticker.click();
}
on('motion',()=>motion(!quiet()));
reduce.addEventListener?.('change',e=>motion(e.matches));
function theme(night){
  ro.dataset.theme=night?'night':'day';
  $('meta[name=theme-color]').content=night?'#0c1922':'#f2f5f6';
  const b=$('[data-ls=theme]');
  b.innerHTML=icon(night?'sun':'moon');b.title=night?'切换为日间模式':'切换为夜间模式';b.setAttribute('aria-label',b.title);
  root.dispatchEvent(new Event('lab-theme'));
}
on('theme',()=>theme(ro.dataset.theme!=='night'));
const descriptions={
 overview:'全国走势与分省地图',hotspot:'动态、项目与专题',forecast:'月度试算与预测跟踪',
 balance:'负荷特性与高峰保供',economy:'经济运行与行业用电',data:'指标、来源与发布日历',
 policy:'政策原文与规划台账',views:'机构观点与预测比较',knowledge:'术语、机制与案例',
 study:'研究工作台与专报',tools:'方法与定量模型'
};
function sections(){
 return $$('.nav [data-nav]').map(a=>({name:a.textContent,href:a.hash,group:a.dataset.nav,note:descriptions[a.dataset.nav],current:a.hasAttribute('aria-current')}));
}
on('directory',()=>{
 const groups=[['形势与研判',['overview','hotspot','forecast','balance','economy']],['资料与依据',['data','policy','views','knowledge']],['研究与应用',['study','tools']]];
 const items=sections();
 show('全部栏目',`<div class="ls-catalog">${groups.map(([label,ids])=>`<section><h3>${label}</h3>${ids.map(id=>{
    const a=items.find(it=>it.group===id);
    return a?`<a href="${a.href}"${a.current?' aria-current="page"':''}><strong>${esc(a.name)}</strong><small>${esc(a.note)}</small></a>`:'';
  }).join('')}</section>`).join('')}</div>
  <div class="ls-foot">${button('关于实验室','about','ls-link','') }${button('研究导览','tour','ls-link','present')}${button('研究助手','assistant','ls-link','')}<button class="ls-link" data-ls="motion" data-label="1"></button>${link('#directory','完整功能索引')}</div>`,'directory');
 motion(quiet());
});
function about(){
 const stats=snapshot().metaStats||{},period=snapshot().homeDemand?.monthly?.periodId;
 const row=(a,b,c)=>`<div class="ls-steps"><div>${link(a,b)}</div><p>${esc(c)}</p></div>`;
 show('关于实验室',`<div class="ls-about"><div class="ls-panorama">${root.LabLandscape().replace(/id="([\w-]+)"/g,'id="about-$1"').replaceAll('url(#','url(#about-')}</div>
 <h3>能源电力供需实验室</h3>
 <p>实验室利用公开统计、政策文件和项目披露，跟踪全国及南方五省区的电力供需变化，研究经济运行、产业结构和气象条件对用电量与高峰负荷的影响，为需求预测和电力电量平衡分析提供依据。</p>
 <h4>从研究问题出发</h4>
 ${row('#econ','用电增速为何变化','查看行业用电及各产业对增速的拉动，结合经济指标核对。')}
 ${row('#hotspot/projects','新项目何时形成负荷','区分计划、投产与实际运行，沿披露时间查找原始依据。')}
 ${row('#load/monthly','下一阶段用电如何变化','固定已公布实绩，调整增长假设，对比月度与年度结果。')}
 ${row('#load/risk','高峰时段供需是否平衡','结合负荷特性、气温和可用出力，比较保供方案。')}
 <h4>数据与使用边界</h4>
 <p>全国全社会用电量以国家能源局正式公布值登记实绩。分省对比采用共同统计期，初步数和推算值单独标记。统计差额不能作为省间交换电量。项目计划和试算结果不计入实绩。</p>
 <p>本次选材与试算仅保留在当前页面，刷新后清空。简报可打印或另存为 PDF，引用时请核对统计期、单位和原始出处。</p>
 <div class="ls-keyfacts">${period?`<span>全国用电实绩 <b>${esc(period)}</b></span>`:''}${stats.primarySourceSites?`<span>一手来源导航 <b>${stats.primarySourceSites} 个</b></span>`:''}</div>
 <div class="ls-foot">${button('研究导览','tour','ls-primary','present')}${link('#data/sources-nav','查看来源')}${link('#directory','功能索引')}</div></div>`,'about');
}
on('about',about);
function unpack(days){
 return (days||[]).flatMap(day=>day.items.map(n=>({...n,collected:day.date})));
}
function dateInChina(){
 const d=new Date(Date.now()+8*3600000);
 return d.toISOString().slice(0,10);
}
function projects(){
 return data('tracking/projects.json').then(db=>db.projects.slice().sort((a,b)=>b.events.at(-1).published.localeCompare(a.events.at(-1).published)));
}
function sourceLines(list){
 return `<section class="ls-evidence"><h4>原始出处</h4>${(list||[]).filter(f=>f.url).map(f=>`<div>${link(f.url,f.title||f.publisher)}<small>${esc([f.publisher,f.date||f.published].filter(Boolean).join('　'))}</small></div>`).join('')||'<p>暂无可用原文。</p>'}</section>`;
}
function saveButton(item){
 return root.LabBriefcase?.button(item)||'';
}
function itemByTitle(q,a){
 return String(a||'').normalize('NFKC').toLocaleLowerCase().includes(q);
}
async function search(){
 const v=show('检索动态、项目与栏目',`<label class="ls-searchbox">${icon('search')}<input aria-label="检索" type="search" placeholder="关键词、地区、行业或机构" autocomplete="off" maxlength="96"></label><div class="ls-searchout" role="region" aria-label="检索结果"><p role="status">正在读取本站公开资料…</p></div>`,'find','input');
 const field=$('input',sheet),out=$('.ls-searchout',sheet);
 const [d,p]=await Promise.allSettled([root.LabEnsureChunk('digest'),projects()]);
 if(v!==version||!sheet.open)return;
 const list=p.value||[],items=unpack(d.value?.days||snapshot().digest?.days),nav=sections();
 const fallback=[d.status==='rejected'?'动态仅显示最近收录':'',p.status==='rejected'?'项目暂未载入':''].filter(Boolean);
 let matches=[],pm=[],limit=6;
 function find(){
  const q=field.value.trim().normalize('NFKC').toLocaleLowerCase();
  const match=(...args)=>itemByTitle(q,args.join(' '));
  const paths=nav.filter(a=>match(a.name,a.note));
  pm=list.filter(x=>match(x.name,x.aliases,x.city,x.industry,x.scope,x.events.at(-1)?.summary));
  matches=items.filter(n=>match(n.title,n.summary,n.region,n.topics,n.sources?.map(s=>s.publisher)));
  const group=(title,rows,fn)=>!rows.length?'':`<h3>${title} <span>${rows.length}</span></h3>${rows.slice(0,limit).map(fn).join('')}`;
  out.innerHTML=(fallback.length?`<p role="status">${fallback.join('，')}。${button('重试','search')}</p>`:'')+
   group('栏目',paths,a=>`<a class="ls-found" href="${a.href}"><span>${esc(a.name)}<small>${esc(a.note)}</small></span>${icon('arrow')}</a>`)+
   group('重大用电项目',pm,(x,i)=>`<button type="button" class="ls-found" data-hit-p="${i}"><span>${esc(x.name)}<small>${esc(x.city)} · ${esc(x.events.at(-1)?.status)}</small></span>${icon('right')}</button>`)+
   group('收录动态',matches,(x,i)=>`<button type="button" class="ls-found" data-hit-n="${i}"><span>${esc(x.title)}<small>${esc(x.collected)} · ${esc(x.region||x.topics?.[0])}</small></span>${icon('right')}</button>`)+
   (Math.max(paths.length,pm.length,matches.length)>limit?'<button type="button" class="ls-more" data-hit-more>查看更多结果</button>':'')+
   (!pm.length&&!matches.length&&!paths.length?'<p role="status">没有匹配的材料。可尝试省份简称、行业或项目名称。</p>':'');
 }
 out.onclick=e=>{
   const b=e.target.closest('button');if(!b)return;
   if(b.hasAttribute('data-hit-n'))read('news',matches,+b.dataset.hitN);
   if(b.hasAttribute('data-hit-p'))read('project',pm,+b.dataset.hitP);
   if(b.hasAttribute('data-hit-more')){limit+=15;find()}
 };
 field.oninput=()=>{limit=6;find()};
 field.onkeydown=e=>{if(!e.isComposing&&e.key==='Enter')$('.ls-found',out)?.click()};
 find();
}
on('search',search);
doc.addEventListener('click',e=>{
 const b=e.target.closest('[data-ls]');if(!b||b.disabled||e.defaultPrevented)return;
 const fn=actions.get(b.dataset.ls);if(fn)fn(b,e);
});
doc.addEventListener('keydown',e=>{
 if((e.metaKey||e.ctrlKey)&&!e.altKey&&!e.isComposing&&e.key.toLowerCase()==='k'&&!$('dialog[open]:not(#lab-sheet)')){
  e.preventDefault();search();
 }
});
root.addEventListener('hashchange',dismiss);
for(const i of $$('[data-ls-icon]'))i.outerHTML=icon(i.dataset.lsIcon);
motion(reduce.matches);
root.LabStudio={$, $$,esc,num,sign,icon,button,link,safe,on,data,sourceLines,saveButton,read,sheet,version:()=>version,show,dismiss,notify,quiet,motion,unpack,projects,dateInChina,snapshot};
})(window);

/* 旧栏目中还有写死的浅色值。仅在第一次切换时为旧样式表建立颜色映射，
   原选择器、媒体条件、级联顺序均保留。新界面和图表使用自身主题变量。 */
(function(root){
'use strict';
if(!root.LabStudio)return;
const tone=/\brgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/gi;
const property=/^(?:color|background-(?:color|image)|border(?:-[a-z]+)*-color|outline-color|box-shadow|text-shadow|text-decoration-color|caret-color|scrollbar-color|fill|stroke)$/;
const records=[];
let ready=false,night=false;
function palette(r,g,b,kind){
 const value=r*.23+g*.67+b*.10,delta=Math.max(r,g,b)-Math.min(r,g,b);
 const red=r>g+24&&r>b+16;
 const cool=b>g+14&&b>r+18;
 const turquoise=g>r+14&&g>=b-13;
 if(kind==='edge'){
  if(value>160||delta<25)return value>225?[38,61,72]:[55,84,97];
  return red?[150,100,66]:cool?[70,101,146]:[55,123,116];
 }
 if(kind==='surface'){
  if(value<105&&delta>28)return [r,g,b];
  if(value<115)return [30,61,74];
  if(value<174&&delta>45)return red?[140,78,41]:cool?[49,86,145]:turquoise?[21,106,100]:[69,86,108];
  if(r>g+13&&g>b+5)return [70,50,36];
  if(r>g+12&&r>b+8)return [74,45,45];
  if(r>b+12&&r>=g)return [65,55,39];
  if(g>r+10&&g>b-6)return [22,64,66];
  if(b>r+15&&b>g+8)return [30,54,79];
  if(value>251)return [18,38,49];
  if(value>241)return [23,46,58];
  if(value>228)return [29,53,65];
  return [43,71,86];
 }
 if(value>202)return [r,g,b];
 if(red)return r-g>76&&g<b+21?[255,157,143]:[249,189,124];
 if(cool)return b>g+40&&r>g+5?[213,183,255]:[146,202,249];
 if(turquoise&&delta>42)return [113,220,202];
 if(value<66)return [235,243,246];
 if(value<101)return [202,220,226];
 return [162,189,200];
}
function translated(v,k){
 return v.replace(tone,(m,r,g,b,a)=>{
  if(a==='0')return m;
  const [x,y,z]=palette(+r,+g,+b,k);
  return a?`rgba(${x},${y},${z},${a})`:`rgb(${x},${y},${z})`;
 });
}
function normalize(v){
 if(v==='white'||v==='#fff')return 'rgb(255, 255, 255)';
 if(v==='black'||v==='#000')return 'rgb(0, 0, 0)';
 return v.replace(/#([0-9a-f]{3}|[0-9a-f]{6})\b/gi,(_,hex)=>{
  if(hex.length===3)hex=hex.split('').map(a=>a+a).join('');
  return 'rgb('+hex.match(/../g).map(n=>parseInt(n,16)).join(', ')+')';
 });
}
function inspect(style){
 const changed=[];
 for(const p of style){
  const variable=p.startsWith('--');
  if(!variable&&!property.test(p))continue;
  const v=style.getPropertyValue(p);if(!v||v.includes('url('))continue;
  const color=normalize(v.trim());
  let val;
  if(color.includes('rgb')){
   let k=p.startsWith('background')?'surface':/border|outline|stroke/.test(p)?'edge':'type';
   if(variable){
    const rgb=Array.from(color.matchAll(tone))[0];
    if(!rgb)continue;
    if(/-(line|rule|edge|border)$/.test(p))k='edge';
    else if((+rgb[1]+ +rgb[2]+ +rgb[3])>605||/-(desk|paper|deep|panel|fill|tint)$/.test(p))k='surface';
   }
   val=p.endsWith('shadow')?'none':translated(color,k);
  }else if(p==='background-color'&&/^var\(--[\w-]*(teal|brand|green|accent|color|tone|sea|ink)\)$/.test(v)){
   val='color-mix(in srgb,'+v+' 33%,#072834)';
  }else continue;
  if(val!==v)changed.push([p,v,val,style.getPropertyPriority(p)]);
 }
 if(changed.length)records.push([style,changed]);
}
function scan(rules){
 for(const rule of rules){
  if(rule.style?.getPropertyValue('--ls-skin-start'))return true;
  if(rule.media?.mediaText?.includes('print'))continue;
  if(rule.selectorText&&rule.style)inspect(rule.style);
  if(rule.cssRules?.length&&scan(rule.cssRules))return true;
 }
 return false;
}
function refresh(){
 const on=document.documentElement.dataset.theme==='night';
 if(on===night)return;
 if(!ready){
  for(const sheet of document.styleSheets){
   if(!sheet.href||new URL(sheet.href).origin!==location.origin)continue;
   try{if(scan(sheet.cssRules))break}catch{/* 外部或受限样式仍按原样渲染 */}
  }
  ready=true;
 }
 for(const [style,items] of records){
  for(const [k,day,dark,priority] of items)style.setProperty(k,on?dark:day,priority);
 }
 night=on;
}
root.addEventListener('lab-theme',refresh);
refresh();
})(typeof window==='undefined'?globalThis:window);

/* 演示材料仅在当前标签页的内存中保存。打开研究包不改变已经选取的展示快照。 */
(function(root){
'use strict';
const ui=root.LabStudio;if(!ui)return;
const {$,$$,esc,num,sign,icon,safe,link,on,quiet,notify,snapshot}=ui;
const talk=$('#lab-report');if(!talk?.showModal)return;
const catalog=new Map(),chosen=new Map();
const lead='@national';
let opening=null,position=0,showList=false,hiddenLead=false,sequence=0,autoClean=0,cursor='',restore=null;
let undo=null,ownsScreen=false;
const finite=Number.isFinite;
const action=(t,glyph,cmd,disabled=false,style='ls-icon')=>`<button class="${style}" type="button" data-lb="${cmd}" aria-label="${esc(t)}" title="${esc(t)}" ${disabled?'disabled':''}>${icon(glyph)}${style!=='ls-icon'?`<span>${esc(t)}</span>`:''}</button>`;
const pages=()=>[...((!hiddenLead||!chosen.size)&&opening?[opening]:[]),...chosen.values()];
const bookmark=k=>`${icon(chosen.has(k)?'saved':'bookmark')}<span>${chosen.has(k)?'已加入':'加入简报'}</span>`;
function sync(){
 for(const b of $$('[data-lb-save]')){
  const key=b.dataset.lbSave,yes=chosen.has(key);
  if(b.getAttribute('aria-pressed')===String(yes))continue;
  b.setAttribute('aria-pressed',String(yes));b.innerHTML=bookmark(key);
  b.title=yes?'从简报中移除':'加入汇报视图';
 }
 for(const b of $$('[data-ls-count]')){b.hidden=!chosen.size;b.textContent=chosen.size}
 if(!chosen.size)hiddenLead=false;
}
function button(item){
 if(!item?.key||!item.title)return '';
 const key=String(item.key);
 catalog.set(key,item);
 if(!autoClean)autoClean=setTimeout(()=>{
  autoClean=0;
  const live=new Set($$('[data-lb-save]').map(b=>b.dataset.lbSave));
  for(const k of catalog.keys())if(!live.has(k))catalog.delete(k);
 },1800);
 return `<button type="button" class="ls-outline lb-save" data-lb-save="${esc(key)}" aria-pressed="${chosen.has(key)}" title="${chosen.has(key)?'从简报中移除':'加入汇报视图'}">${bookmark(key)}</button>`;
}
function toggle(b){
 const key=b.dataset.lbSave,item=catalog.get(key);
 if(!item)return;
 if(chosen.has(key)){chosen.delete(key);notify('已从简报移除')}
 else{
  chosen.set(key,structuredClone(item));cursor=lead;
  notify('已加入第 '+(chosen.size+(hiddenLead?0:1))+' 页，可在“汇报视图”查看');
 }
 undo=null;sync();
}
function growth(rate){
 if(!finite(rate))return '同比待核';
 return rate===0?'同比持平':(rate>0?'同比增长 ':'同比下降 ')+num(Math.abs(rate),1)+'%';
}
async function national(){
 const record=snapshot().homeDemand?.monthly;
 const all=await root.LabOverview.national();
 const row=all.get(record?.periodId)||[...all.values()].sort((a,b)=>b.ym.localeCompare(a.ym))[0];
 if(!row){
  if(!record)return null;
  return {key:lead,kind:'全国用电观察',title:record.periodId+' 全社会用电量',summary:num(record.totalYiKWh)+' 亿千瓦时，'+growth(record.totalYoYPct)+'。',sources:[{title:'国家能源局',date:record.publishDate,url:record.sourceUrl}]};
 }
 const [year,m]=row.ym.split('-');
 const total=row.v[0];
 const labels=['第一产业','第二产业','第三产业','城乡居民生活'];
 const series=['primary','secondary','tertiary','residential'].map((k,i)=>[labels[i],row.v[i+1],row.official?.monthly?.[k]?.[1]]);
 return {key:lead,kind:year+' 年 '+Number(m)+' 月　/　全国用电观察',title:'全社会用电量'+growth(row.r),headline:growth(row.r),
  summary:Number(m)+' 月用电量 '+num(total)+' 亿千瓦时。'+(finite(row.y?.[0])?`1—${Number(m)} 月累计用电量 ${num(row.y[0])} 亿千瓦时，${growth(row.yr)}。`:''),
  series,note:'各分项采用公布值，合计与总量可能因取整略有差异。',
  sources:[{title:'国家能源局 · 全社会用电量',url:row.url,published:row.date}]};
}
function coverage(rows){
 const ceiling=Math.max(...rows.map(r=>finite(r[1])?r[1]:0),1);
 return `<div class="lb-bars"><div><span>用电类别</span><i></i><span>亿千瓦时</span><span>同比</span></div>
  ${rows.map(([k,v,r])=>`<div><span>${esc(k)}</span><i><b style="width:${100*(finite(v)?v:0)/ceiling}%"></b></i><strong>${num(v)}</strong><b>${finite(r)?sign(r)+'%':'—'}</b></div>`).join('')}</div>`;
}
function facts(stats){
 const wide=stats.some(([,v])=>String(v).length>18);
 return `<div class="lb-stats ${wide?'lb-wide':''}" style="--n:${Math.min(4,stats.length)}">${stats.map(([k,v,d])=>`<div><span>${esc(k)}</span><b>${esc(v)}</b>${d?`<small>${esc(d)}</small>`:''}</div>`).join('')}</div>`;
}
function credit(list){
 const refs=new Map((list||[]).filter(s=>s?.url&&safe(s.url)).map(s=>[s.url,s]));
 if(!refs.size)return '';
 return `<div class="lb-credit"><div>资料来源</div><div>${[...refs].map(([url,s])=>{
   const t=s.title||s.publisher||'参考资料',d=s.date||s.published;
   return `<span>${link(url,t,'lb-source')}${d?'　'+esc(d):''}</span>`;
  }).join('')}</div></div>`;
}
function slide(item,i,n){
 const {title,kind,summary,stats,note,sources}=item;
 const dense=String(title).length>35||String(summary||'').length>150||stats?.length>4||sources?.length>3;
 const head=item.headline?`全社会用电量<em>${esc(item.headline)}</em>`:esc(title);
 return `<article class="lb-paper ${dense?'lb-dense':''}" aria-label="第 ${i+1} 页，共 ${n} 页">
   <header><div><i></i>${esc(kind)}</div><small>能源电力供需实验室</small></header>
   <div class="lb-content"><h2>${head}</h2>
   ${summary?`<p>${esc(summary)}</p>`:''}
   ${item.series?coverage(item.series):stats?.length?facts(stats):''}
   ${note?`<div class="lb-note">${esc(note)}</div>`:''}</div>
   <footer>${credit(sources)}<span class="lb-page">${String(i+1).padStart(2,'0')} <i></i> ${String(n).padStart(2,'0')}</span></footer>
  </article>`;
}
function list(items){
 return `<aside class="lb-list" aria-label="简报目录"><div class="lb-heading"><strong>简报目录</strong>${action('收起目录','x','hide')}</div>
  <div class="lb-contents">${items.map((s,i)=>`<div class="lb-entry ${i===position?'active':''}"><button type="button" data-lb-select="${i}" ${i===position?'aria-current="page"':''}><b>${String(i+1).padStart(2,'0')}</b><span><small>${esc(s.kind)}</small>${esc(s.title)}</span></button>
    ${s.key!==lead?`<div>${action('上移','left','up-'+i,i===0||items[i-1]?.key===lead)}${action('下移','right','down-'+i,i===items.length-1)}${action('移除','x','remove-'+i)}</div>`:''}</div>`).join('')}</div>
  <div class="lb-hint">${opening&&chosen.size?`<label><input type="checkbox" data-lb-first ${hiddenLead?'':'checked'}>包含全国用电概况</label>`:''}
  ${undo?`<button type="button" class="ls-link" data-lb="undo">${icon('undo')}撤销移除</button>`:''}
  <p>已选 ${chosen.size} 项。选材只保留在当前标签页，刷新前可另存为 PDF。</p></div>
 </aside>`;
}
function draw(focus,animate=true){
 const a=pages(),n=a.length;
 if(!n){talk.innerHTML=`<div class="lb-none"><p>暂无可展示的用电资料。可从各栏目选择“加入简报”。</p>${action('关闭','x','exit',false,'ls-outline')}</div>`;return}
 position=Math.max(0,Math.min(position,n-1));cursor=a[position].key;
 const old=$('.lb-contents',talk)?.scrollTop||0;
 talk.classList.toggle('lb-expanded',showList);
 talk.innerHTML=`<div class="lb-top">
   <div>${action('目录','layers','list',false,'ls-outline')}<b>汇报视图</b><span class="lb-muted">左右键翻页　Esc 退出</span></div>
   <div>${action('打印 / 保存 PDF','print','print',false,'ls-outline')}${talk.requestFullscreen?action(document.fullscreenElement?'退出全屏':'全屏演示','focus','screen'):''}${action('退出汇报','x','exit')}</div></div>
   <div class="lb-area">${showList?list(a):''}<div class="lb-stage" tabindex="0">${slide(a[position],position,n)}</div></div>
   <div class="lb-nav">
   ${!chosen.size?'<small>在各栏目点击“加入简报”，即可添加页面。</small>':'<small>本页为选取时的快照</small>'}
   <div>${action('上一页','left','prev',position===0,'ls-outline')}<span role="status" aria-live="polite">${position+1} / ${n}</span>${action('下一页','right','next',position===n-1,'ls-primary')}</div>
   <div class="lb-progress"><b style="width:${100*(position+1)/n}%"></b></div></div>`;
 const ls=$('.lb-contents',talk);
 if(ls){
  ls.scrollTop=old;
  const selected=$('.lb-entry.active',talk);
  if(selected&&(selected.offsetTop<old||selected.offsetTop+selected.offsetHeight>old+ls.clientHeight))ls.scrollTop=selected.offsetTop;
 }
 const target=$(focus||'.lb-stage',talk);
 (target&&!target.disabled?target:$('.lb-stage',talk)).focus({preventScroll:true});
 if(animate&&!quiet())$('.lb-paper',talk).animate([{opacity:.4,transform:'translateY(7px)'},{opacity:1,transform:'none'}],{duration:230,easing:'ease-out'});
}
function close(){
 if(talk.open)talk.close();
}
async function open(){
 ui.dismiss();
 if(talk.open)return;
 restore=document.activeElement;
 const seen=++sequence;
 talk.innerHTML='<p class="lb-none" role="status">正在整理简报…</p>';
 talk.showModal();
 if(!opening)opening=await national().catch(()=>null);
 if(!talk.open||seen!==sequence)return;
 const a=pages();
 position=Math.max(0,a.findIndex(s=>s.key===cursor));
 showList=false;draw();
}
function advance(by){
 const next=Math.min(pages().length-1,Math.max(0,position+by));
 if(next===position)return;
 position=next;draw();
}
function reorder(cmd,idx){
 const item=pages()[idx];
 if(!item||item.key===lead)return;
 const all=[...chosen],i=all.findIndex(([k])=>k===item.key);
 if(i<0)return;
 if(cmd==='remove'){
  undo={all,index:idx,hiddenLead};chosen.delete(item.key);
  if(idx<position)position--;
  sync();draw('[data-lb=undo]',false);return;
 }
 const j=cmd==='up'?i-1:i+1;
 if(j<0||j>=all.length)return;
 [all[i],all[j]]=[all[j],all[i]];
 chosen.clear();all.forEach(([k,item])=>chosen.set(k,item));
 undo=null;position=idx+j-i;
 draw('[data-lb-select="'+position+'"]',false);
}
on('report',open);
document.addEventListener('click',e=>{
 const save=e.target.closest('[data-lb-save]');
 if(save&&!e.defaultPrevented)toggle(save);
});
talk.addEventListener('click',async e=>{
 if(e.target.closest('a[href^="#"]')){close();return}
 const b=e.target.closest('button');if(!b)return;
 const {lb:cmd,lbSelect:k}=b.dataset;
 if(k!=null){position=+k;if(matchMedia('(max-width:820px)').matches)showList=false;draw();return}
 if(!cmd)return;
 if(cmd==='exit')close();
 if(cmd==='print')root.print();
 if(cmd==='list'||cmd==='hide'){showList=!showList;draw(showList?'[data-lb=hide]':'[data-lb=list]',false)}
 if(cmd==='next')advance(1);
 if(cmd==='prev')advance(-1);
 if(cmd==='screen'){
  try{
   if(document.fullscreenElement){await document.exitFullscreen();ownsScreen=false}
   else{await document.documentElement.requestFullscreen();ownsScreen=true}
  }catch{notify('此窗口不支持全屏，可用浏览器的全屏功能。')}
 }
 if(cmd==='undo'&&undo){
  const u=undo;undo=null;chosen.clear();u.all.forEach(([k,v])=>chosen.set(k,v));
  position=u.index;hiddenLead=u.hiddenLead;sync();draw('[data-lb-select="'+position+'"]',false);
 }
 if(/^(remove|up|down)-\d+$/.test(cmd)){const [key,num]=cmd.split('-');reorder(key,+num)}
});
talk.addEventListener('change',e=>{
 if(!e.target.matches('[data-lb-first]'))return;
 hiddenLead=!e.target.checked;undo=null;
 position=Math.max(0,pages().findIndex(s=>s.key===cursor));draw('[data-lb-first]',false);
});
talk.addEventListener('keydown',e=>{
 if(e.isComposing||e.altKey||e.ctrlKey||e.metaKey)return;
 const move={ArrowLeft:-1,ArrowRight:1,PageDown:1,PageUp:-1,Home:-pages().length,End:pages().length}[e.key];
 if(move){e.preventDefault();e.stopPropagation();advance(move)}
});
let touch;
talk.addEventListener('touchstart',e=>{touch=e.target.closest('.lb-paper')?e.touches[0]:null},{passive:true});
talk.addEventListener('touchend',e=>{
 const to=e.changedTouches[0];
 if(touch&&to&&Math.abs(to.clientX-touch.clientX)>65&&Math.abs(to.clientY-touch.clientY)<35)advance(to.clientX<touch.clientX?1:-1);
 touch=null;
},{passive:true});
talk.addEventListener('close',()=>{
 sequence++;
 if(restore?.isConnected)restore.focus({preventScroll:true});
 const toast=$('.ls-toast',talk);if(toast)document.body.append(toast);
 if(ownsScreen&&document.fullscreenElement===document.documentElement)document.exitFullscreen().catch(()=>{});
 ownsScreen=false;
});
document.addEventListener('fullscreenchange',()=>{
 const target=$('[data-lb=screen]',talk);
 if(target){target.title=document.fullscreenElement?'退出全屏':'全屏演示';target.setAttribute('aria-label',target.title)}
 if(!document.fullscreenElement)ownsScreen=false;
});
root.addEventListener('hashchange',close);
root.addEventListener('beforeprint',()=>{
 if(!talk.open||$('#lb-copy'))return;
 const wrap=document.createElement('main');wrap.id='lb-copy';
 const a=pages();
 wrap.innerHTML=a.map((s,i)=>slide(s,i,a.length)).join('');
 document.body.append(wrap);document.body.classList.add('lb-print');
});
root.addEventListener('afterprint',()=>{$('#lb-copy')?.remove();document.body.classList.remove('lb-print')});
root.LabBriefcase={button,open};
})(typeof window==='undefined'?globalThis:window);

/* ── lab-overview ── */
;
/* 总览专用原创矢量场景。只在首次绘制时生成路径，切换主题仅更新调色板。 */
(() => {
'use strict';
function landscape(){
let z=45389
const rnd=()=>((z=z*16807%2147483647)/2147483647)
const round=x=>+(x).toFixed(1)
function ridge(anchors,jitter,depth=4){
 let pieces=[anchors[0]];
 function between([x,y],[ex,ey],n,s){
 if(!n){pieces.push([ex,ey]);return}
 const t=.38+rnd()*.24, m=[round(x+(ex-x)*t),round(y+(ey-y)*t+(rnd()-.50)*s)]
 between([x,y],m,n-1,s*.64);between(m,[ex,ey],n-1,s*.64)
 }
 for(let i=1;i<anchors.length;i++)between(anchors[i-1],anchors[i],depth,jitter)
 return 'M'+pieces.map(p=>p.join(' ')).join('L')
}
const gradient=(name,colors,xy='x2="0" y2="1"')=>`<linearGradient id="${name}" ${xy}>${colors.map((s,i)=>`<stop offset="${s[0]}%" stop-color="var(--${s[1]})" stop-opacity="${s[2]??1}"/>`).join('')}</linearGradient>`
function mountain(points,tone,jitter=17,opacity=1,cap=333){return `<path d="${ridge(points,jitter)} L${points.at(-1)[0]} ${cap}H${points[0][0]}Z" fill="${tone}" opacity="${opacity}"/>`}
function clouds(){
 let a=''
 for (let i=0;i<31;i++){
 let x=400+rnd()*1240,y=30+rnd()*112,w=14+rnd()*90,h=rnd()*2.5
 a+=`<path d="M${round(x-w)} ${round(y)}q${round(w*.9)} ${round(-h)} ${round(w*2)} ${round(-h*.35)}q${round(-w)} ${round(h*.7)} ${round(-w*2)} ${round(h*.35)}" fill="var(--fog)" opacity="${round(.22+rnd()*.38)}"/>`
 }
 return a
}
function turbine(x,y,scale,angle){
 return `<g transform="translate(${x} ${y}) scale(${scale})" fill="var(--blade)">
 <path d="M-1.1 0H1.1L2.25 86H-2.25Z"/><path d="M0 0H1.1L2.25 86H0Z" fill="var(--mast)" opacity=".5"/>
 <g transform="rotate(${angle})"><g class="rotor" style="--speed:${Math.round(16+rnd()*12)}s">${[0,120,240].map(a=>`<path d="M-1 0 Q-1 -6 -2.5 -11 C-2.9 -16 -.5 -40 2 -62 Q4 -64 3 -45 L1.8 -7 L1 0Z" stroke="var(--mast)" stroke-width=".28" transform="rotate(${a})"/>`).join('')}</g></g>
 <circle r="3.1" stroke="var(--mast)" stroke-width=".8"/></g>`
}
function city(){
 let r=''
 for(let i=0;i<62;i++){
 let x=845+rnd()*273,h=(rnd()*.87+.13)*26,w=1.8+rnd()*8
 if((x>904&&x<946)||(x>992&&x<1026)) h*=1.7
 if(i%19===0) h*=1.4
 r+=`<g transform="translate(${round(x)} 206)" opacity="${round(.3+rnd()*.63)}"><path d="M0 0V${-round(h)}h${round(w)}V0Z" fill="var(--city)"/><path d="M0 0V${-round(h)}h${round(w*.45)}V0Z" fill="var(--windows)" opacity=".65"/>`
 if(i%6===0)r+=`<path d="M2 ${-round(h)}v-6" stroke="var(--city)" stroke-width=".8"/>`
 r+='</g>'
 }
 return r
}
function pylon(x,y,scale,op){
 let L=['M-27 165 L-10 92 L-5.5 37 L-24 13 L-21 4 L-19 3 L-12 15 L12 15 L19 3 L21 4 L24 13 L5.5 37 L10 92 L27 165',
 'M-15 165 L0 120 L15 165 M-27 165 L10 92 M27 165 L-10 92 M-23 148 L0 119 L23 148 M-16 117 H16 M-21 139 H-9 M9 139 H21',
 'M-25 158L-16 165 L-20 138 L-2 118 M25 158L16 165L20 138L2 118',
 'M-21 4 L-16 20 L-5.5 37 H5.5 L16 20 L21 4 M-21 16 L-12 15 H12 L21 16 M-16 21 H16 M-9 29 H9 M-13 17 L0 30 L13 17 M-10 29 L0 21 L10 29',
 'M-6 39 L-37 49 L-6.5 50 H6.5 L37 49 L6 39 M-37 49L-6 47 H6L37 49 M-7 62L-45 75 H45L7 62 M-45 75 L-9 72 H9 L45 75',
 'M-32 48l7 -2 l4 3 l4 -6 l5 5 l4 -7 M32 48l-7 -2 l-4 3 l-4 -6 l-5 5 l-4 -7 M-33 74l7 -5l4 5l6 -8l5 7 M33 74l-7 -5l-4 5l-6 -8l-5 7']
 for(let i=0; i<5;i++){
 const y=37+i*11,b=round(5.5+.9*i),a=round(b+.9)
 L.push(`M${-b} ${y} L${a} ${y+11} H${-a} L${b} ${y}`)
 }
 for(let xx of [-37,37,-45,45])L.push(`M${xx} ${Math.abs(xx)==37?49:75}v7`)
 return `<g transform="translate(${x} ${y}) scale(${scale})" fill="none" stroke="var(--steel)" stroke-linejoin="round" opacity="${op}">
 ${L.map((p,i)=>`<path d="${p}" stroke-width="${i===0?2:i===1?1.45:i>10?1.7:.95}"/>`).join('')}
 <path d="M-29 165H-13 M13 165H29" stroke-width="4"/></g>`
}
let towers=[[790,151,.42,.63],[1134,78,.78,.88],[1368,12,1.36,1]]
function wire(){
 let lines=''
 for(const [off,h] of [[-20,3],[20,3],[-37,56],[37,56],[-45,82],[45,82]]){
  let startX=576,startY=199
  for(let i=0;i<=3;i++){
   const [tx,ty,s,op]=[...towers,[1660,-78,1.5,1]][i]
   const x=round(tx+s*off),y=round(ty+s*h),sag=[25,66,62,78][i]
   let d=`M${round(startX)} ${round(startY)}Q${round((startX+x)*.5)} ${round((y+startY)/2+sag)} ${x} ${y}`
   lines+=`<path d="${d}" fill="none" stroke="var(--steel)" stroke-width="${[.37,.55,.79,.9][i]}" opacity="${round(op*.93)}"/>`
   if(off===-37||off===45)lines+=`<path d="${d}" class="beam" style="--lag:${(i*.41+(off===45?.24:0)).toFixed(2)}s" pathLength="100" stroke-width="${s+1.2}" fill="none" stroke="var(--beam)" stroke-linecap="round"/>`
   startX=x;startY=y
  }
 }
 return lines
}
let water=''
for(let i=0;i<280;i++){
 const y=(rnd()**1.5)*115,x=765+rnd()*795,w=rnd()*(5+y*.34)+2
 const sparkle=Math.abs(x-1008)<12+rnd()*(14+y*.78)
 water+=`<path d="M${round(x)} ${round(207+y)}l${round(w)} ${round(rnd()-.5)}" stroke="${sparkle?'var(--sun)':'var(--fog)'}" stroke-width="${round(.45+rnd()*.85)}" opacity="${round((.12+rnd()*.7)*(sparkle?.92:.58))}"/>`
}
const near=[[575,322],[709,255],[765,245],[831,235],[886,248],[911,258],[932,269],[985,276],[1020,281],[1089,296],[1130,297],[1201,320],[1245,326],[1410,339],[1600,368]]
const far=[[521,270],[660,239],[730,219],[804,213],[840,221],[884,216],[913,224],[972,230],[997,231],[1022,233],[1054,238]]
let trees=''
for(let i=0;i<225;i++){
 const t=rnd()*(near.length-1),n=Math.floor(t),a=near[n],b=near[n+1],x=round(a[0]+(b[0]-a[0])*(t-n)),y=round(a[1]+(b[1]-a[1])*(t-n)),h=round(1+rnd()**3*13)
 trees+=`<path d="M${x} ${y-h}l${round(h*.3)} ${h+2}h${round(-h*.6)}Z" fill="var(--forest)" opacity="${round(.36+rnd()*.52)}"/>`
}
const svg=`<svg class="land" viewBox="0 0 1560 330" preserveAspectRatio="xMaxYMid slice" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
 <defs>
 ${gradient('sky',[[0,'sky'],[46,'cloud'],[68,'horiz'],[100,'fog']])}
 ${gradient('hills',[[0,'ridge'],[100,'mist']])}
 ${gradient('middle',[[0,'middle'],[100,'bank']])}
 ${gradient('river',[[0,'reflection'],[100,'water']])}
 ${gradient('basin',[[0,'basin'],[100,'forest']])}
 ${gradient('haze',[[0,'fog',.98],[30,'fog',.97],[44,'fog',.84],[58,'fog',.13],[72,'fog',0]],'x1="0" x2="1" y1="0" y2="0"')}
 <radialGradient id="glow"><stop stop-color="var(--horiz)" stop-opacity=".95"/><stop offset="1" stop-color="var(--horiz)" stop-opacity="0"/></radialGradient>
 <filter id="grain" x="0%" y="0%" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="3" stitchTiles="stitch"/></filter>
 </defs>
 <path fill="url(#sky)" d="M0 0h1560v330H0z"/>
 <ellipse cx="1008" cy="115" rx="380" ry="219" fill="url(#glow)"/>
 <g class="night-stars" fill="var(--moon)">${Array.from({length:71},()=>`<circle cx="${round(676+rnd()*894)}" cy="${round(12+rnd()*121)}" r="${round(.25+rnd()*.9)}" opacity="${round(.2+rnd()*.65)}"/>`).join('')}</g>
 <g class="sun"><circle cx="1008" cy="96" r="40" fill="var(--sun)" /><circle cx="1008" cy="96" r="47" stroke="var(--sun)" stroke-width=".8" opacity=".49" fill="none"/></g>
 ${clouds()}
 ${mountain([[250,112],[432,146],[513,123],[575,143],[674,103],[706,114],[756,92],[823,136],[916,109],[992,150],[1068,117],[1132,149],[1230,89],[1278,98],[1366,69],[1430,102],[1501,78],[1575,107]],'url(#hills)',23,.55,216)}
 ${mountain([[430,170],[557,140],[596,166],[674,148],[744,127],[810,160],[869,132],[906,158],[970,161],[1052,148],[1091,153],[1186,135],[1250,116],[1320,145],[1382,123],[1473,84],[1575,56]],'url(#hills)',20,.86,214)}
 <g opacity=".94">${turbine(712,86,.82,10)}${turbine(758,102,.66,4)}${turbine(846,118,.65,-35)}${turbine(893,143,.43,15)}</g>
 ${mountain([[310,137],[490,182],[582,126],[630,146],[689,147],[763,173],[811,165],[869,180],[911,170],[972,190],[1036,182],[1103,164],[1174,151],[1250,170],[1310,147],[1420,166],[1496,112],[1570,112]],'url(#middle)',12,.82,207)}
 ${city()}
 <path d="M0 206H1560V332H0Z" fill="url(#river)"/>${water}
 ${mountain([[1060,205],[1097,196],[1152,186],[1207,172],[1292,188],[1370,167],[1457,148],[1560,122]],'url(#middle)',14,1,212)}
 ${mountain([[985,220],[1018,215],[1085,214],[1131,207],[1210,201],[1288,186],[1352,192],[1445,180],[1560,160]],'url(#middle)',6,.98,221)}
 ${[0,1,2].map((i)=>`<path fill="none" stroke="var(--steel)" stroke-width="1.2" stroke-linecap="round" d="M${859+i*18} ${66-9*(i%2)-i*6}q4 -1 7 2 q1 -4 6 -5" opacity=".68"/>`).join('')}
 ${wire()}${towers.map(t=>pylon(...t)).join('')}
 ${mountain(far,'url(#middle)',6,.99,239)}
 ${mountain([[1112,290],[1180,261],[1248,240],[1320,211],[1399,219],[1462,200],[1560,196]],'url(#middle)',9,1,294)}
 ${mountain([[1156,329],[1214,275],[1293,267],[1388,232],[1422,231],[1488,210],[1570,201]],'url(#basin)',9,1,334)}
 ${mountain([[1236,336],[1287,309],[1356,288],[1450,271],[1488,243],[1575,217]],'var(--forest)',12,.89,331)}
 ${trees}${mountain(near,'url(#basin)',7)}
 <path fill="url(#haze)" d="M0 0h1560v330H0z"/>
 <rect width="100%" height="100%" filter="url(#grain)" opacity=".095" style="mix-blend-mode:overlay"/>
</svg>`
return svg
}
let drawing;
window.LabLandscape = () => drawing ??= landscape();
})();

/* 总览只展示公开实绩。合并月份和差额倒推数不进入单月曲线。 */
(function(root){
'use strict';
const ui=root.LabStudio;
if(!ui)return;
const {esc,num,sign,icon,button,link,data,sourceLines,saveButton,sheet,show,quiet,unpack,projects,snapshot,dateInChina}=ui;
const finite=Number.isFinite;
const kinds=['全社会','第一产业','第二产业','第三产业','城乡居民生活'];
const format=(x,d=0)=>finite(x)?num(x,d):'—';
const growth=x=>!finite(x)?'同比待核':x===0?'同比持平':(x>0?'同比增长 ':'同比下降 ')+format(Math.abs(x),1)+'%';
const names=['total','primary','secondary','tertiary','residential'];
function combine(archive,official){
  const byMonth=new Map((archive?.rows||[]).filter(r=>r.kind==='month'&&finite(r.levels?.[0])).map(r=>[r.ym,{
    ym:r.ym,v:r.levels,r:r.rate,y:r.ytd,yr:r.ytdRate,date:r.published,url:r.monthUrl||r.url,yUrl:r.url
  }]));
  const vector=o=>names.map(k=>o?.[k]?.[0]??null);
  for(const it of official||[]){
    if(!finite(it.monthly?.total?.[0])||!it.month||!it.published||it.published>dateInChina())continue;
    byMonth.set(it.month,{ym:it.month,v:vector(it.monthly),r:it.monthly.total[1],y:vector(it.cumulative),yr:it.cumulative?.total?.[1],date:it.published,url:it.url,yUrl:it.url,official:it});
  }
  return byMonth;
}
async function national(){
 const [a,b]=await Promise.allSettled([data('forecast/national-study.json'),data('econ/nea-actuals.json')]);
 return combine(a.value,b.value);
}
function banner(db){
 const m=db.homeDemand?.monthly,c=db.homeDemand?.cumulative;
 const [year,month]=(m?.periodId||'').split('-'),n=+month;
 const matched=c?.periodId===year+'-01_'+month&&finite(c?.totalYoYPct);
 const delta=m?.totalYoYPct,ok=finite(m?.totalYiKWh)&&finite(delta)&&year&&n;
 const date=m?.publishDate||'';
 const subtitle=ok?`<span>${n} 月全社会用电量 <strong>${num(m.totalYiKWh)}</strong> 亿千瓦时${matched?'，':'。'}</span>${matched?`<span>1—${n} 月累计${growth(c.totalYoYPct)}。</span>`:''}`:'跟踪全国及南方五省区电力供需变化，研究经济运行与用电需求。';
 return `<div class="ls-front">
 <section class="lo-hero">
  <div class="scene">${root.LabLandscape()}</div>
  <div class="lo-copy">
   <div class="lo-kicker"><i></i>全国用电观察<span></span>${ok?esc(year)+' 年 '+n+' 月':'数据与研究'}</div>
   <h1>${ok?`全国用电量同比${delta===0?'持平':delta>0?'增长':'下降'}${delta!==0?` <em>${num(Math.abs(delta),1)}<span>%</span></em>`:''}`:'能源电力供需实验室'}</h1>
   <p>${subtitle}</p>
   <div class="lo-actions">${button('分产业看用电','sectors','ls-primary')}${ok?link(m.sourceUrl,'国家能源局　'+(+date.slice(5,7))+' 月 '+(+date.slice(8))+' 日发布','lo-source'):link('#econ','查看分行业统计')}</div>
  </div>
  <button type="button" class="ls-icon lo-motion" data-ls="motion" aria-label="暂停页面动效"></button>
 </section>
 <section class="lo-intro"><span>${icon('layers')}<strong>能源电力供需实验室</strong><i></i><span>跟踪全国及南方五省区供需变化，研究经济运行与用电需求，开展负荷分析和电量预测。</span></span>${button('了解实验室','about')}</section>
 <div class="lo-grid">
  <section class="lo-panel lo-demand">
   <div class="lo-sect"><h2>全国用电走势</h2><div class="lo-segment" role="group" aria-label="选择指标"><button data-plot="v" aria-pressed="true">用电量</button><button data-plot="r" aria-pressed="false">同比增速</button></div></div>
   <div class="lo-summary"><div class="lo-readout"></div><div class="lo-legend"></div></div>
   <div class="lo-plot" tabindex="0" role="slider" aria-label="按左右键选择单月，回车查看产业明细"><span>读取全国实绩…</span></div>
   <div class="lo-chartfoot"><span></span><button class="ls-link" data-ls="month">查看明细 ${icon('arrow')}</button></div>
  </section>
  <section class="lo-panel lo-activity">
   <div class="lo-sect"><div class="lo-tabs" role="group" aria-label="跟踪内容"><button data-feed="news" aria-pressed="true">最新动态</button><button data-feed="due" aria-pressed="false">项目复核 <span data-due-count>…</span></button></div><a class="ls-link" data-feed-all href="#hotspot/daily">全部 ${icon('arrow')}</a></div>
   <div class="lo-feed"></div>
  </section>
 </div>
 <section class="lo-quick lo-panel">
  <a href="#load/monthly">${icon('graph')}<span><b>用电预测</b><small>调整增长假设，比较年度电量</small></span><em>试算 ${icon('arrow')}</em></a>
  <a href="#hotspot/topics">${icon('layers')}<span><b>热点专题</b><small>按研究问题查阅相关动态</small></span><em>浏览 ${icon('arrow')}</em></a>
  <button data-ls="map">${icon('focus')}<span><b>分省地图</b><small>对比发用电、气象与电源结构</small></span><em>读图 ${icon('arrow')}</em></button>
 </section></div>`;
}
function layout(db,{regional,brief,alerts,index,pulse,readings,flagship}){
 return `<div class="lo-wrap">${banner(db)}
 <div class="lo-stage"><section class="db-map" id="home-map" aria-label="全国分省电力供需地图"></section><aside class="db-market" id="home-market"></aside></div>
 <div class="lo-lower">${alerts}
 <div class="lo-section-title"><div><small>区域观察</small><h2>全国与南方五省区</h2></div>${link('#econ/south','比较口径与依据')}</div>
 <div class="lo-region"><div class="lo-region-text">
 <h3>${esc(db.southMonthly?.period?.replace(/^(\d+)\-0?(\d+)$/,'$1 年 $2 月')||'')}<br>同一统计期看区域差异</h3>
 <p>比较全国和南方五省区的全社会用电量及同比变化。经营区累计增速采用电网企业公布口径。分省单月资料尚未齐备时，表中标明初步数、推算值和待核项。</p>
 ${link('#econ/south','五省区对比')}${link('#load/monthly','月度预测')}
 </div>${regional}</div>${brief}
 <div class="lo-section-title"><div><small>资料与方法</small><h2>研究入口</h2></div>${link('#directory','完整功能索引')}</div>
 <div class="lo-library"><details><summary>重点指标与公开来源</summary>${pulse}${readings}</details>
 <details><summary>研究任务、专题与分析工具</summary>${index}</details>
 <details><summary>研究专报与定期跟踪</summary><div id="home-flagship-wrap">${flagship}</div></details></div>
 </div></div>`;
}
function pane(rec,ytd=false){
 if(!rec)return;
 const [year,month]=rec.ym.split('-'),m=+month;
 const period=year+' 年 '+(ytd?'1—':'')+m+' 月';
 const list=ytd?rec.y:rec.v,rate=ytd?rec.yr:rec.r,info=ytd?rec.official?.cumulative:rec.official?.monthly;
 const sources=[{title:'国家能源局 · '+period+'全社会用电量',published:rec.date,url:ytd?rec.yUrl:rec.url}];
 const rows=kinds.map((label,i)=>[label,list?.[i],i?info?.[names[i]]?.[1]:rate]);
 const total=rows[0][1];
 const stats=rows.map(([label,v,r])=>[label,finite(v)?num(v)+' 亿千瓦时':'未列',finite(r)?growth(r):'']);
 const internet=info?.internet?.[0];
 const detail=finite(internet)?`互联网数据服务用电量 ${num(internet)} 亿千瓦时，${growth(info.internet[1])}。该项仅统计互联网数据服务行业。`:'';
 const note='各分项按公布值列示，受取整影响合计可能与总量略有差异。';
 const saved={key:'power:'+rec.ym+(ytd?':cumulative':''),kind:'全国用电实绩',title:period+'全国全社会用电量',summary:num(total)+' 亿千瓦时，'+growth(rate)+'。'+detail,stats:stats.slice(1),note,sources};
 show('分产业用电实绩',`<div class="ls-keyfacts"><b>国家能源局</b><span>${esc(rec.date)} 发布</span></div><h3>${esc(year)} 年 ${m} 月全国用电</h3>
 <div class="lo-segment" role="group" aria-label="统计期"><button data-stat="m" aria-pressed="${!ytd}">当月</button><button data-stat="y" aria-pressed="${ytd}" ${finite(rec.y?.[0])?'':'disabled'}>1—${m} 月累计</button></div>
 <div class="lo-sector"><small>全社会用电量 · 亿千瓦时</small><div><b>${num(total)}</b><span>${growth(rate)}</span></div>
 ${rows.slice(1).map(([label,v,r])=>`<div class="lo-sector-row"><span>${label}</span><strong>${num(v)}</strong><small>${finite(r)?sign(r)+'%':finite(v)&&total>0?'占比 '+num(v/total*100,1)+'%':'未列'}</small><i style="width:${finite(v)&&total?Math.min(100,v/total*100):0}%"></i></div>`).join('')}
 <small>横条为各项占比${info?'，右列为同比增速':''}。${note}</small></div>
 ${detail?`<p>${detail}</p>`:''}${sourceLines(sources)}
 <div class="ls-foot">${saveButton(saved)}${link('#load/national','全国用电预测')}${link('#econ','分行业监测')}</div>`);
 for(const b of sheet.querySelectorAll('[data-stat]'))b.onclick=()=>{pane(rec,b.dataset.stat==='y');sheet.querySelector('[aria-pressed=true]')?.focus({preventScroll:true})};
}
let lastPicked='',mode='v',feed='news',currentChart,observer;
function plot(host,byMonth){
 const q=s=>host.querySelector(s);
 const mark=q('.lo-plot'),latest=snapshot().homeDemand?.monthly?.periodId;
 const year=Number(latest?.slice(0,4)),end=Number(latest?.slice(5));
 const now=Array.from({length:Math.max(0,end-2)},(_,i)=>byMonth.get(year+'-'+String(i+3).padStart(2,'0')));
 const old=now.map((_,i)=>byMonth.get((year-1)+'-'+String(i+3).padStart(2,'0')));
 if(!now.at(-1)){
   mark.innerHTML=`<p>最新单月明细暂未载入，${link('#econ','查看分行业监测')}</p>`;
   mark.removeAttribute('role');mark.removeAttribute('tabindex');
   for(const b of host.querySelectorAll('[data-plot],[data-ls=month]'))b.disabled=true;
   return;
 }
 let selected=now.findIndex(r=>r&&r.ym===lastPicked);
 if(selected<0)selected=now.length-1;
 let locked=selected,coords,w=0,h=0;
 q('.lo-legend').innerHTML=`<span>${year} 年</span><span>${year-1} 年</span>`;
 q('.lo-chartfoot span').innerHTML=icon('calendar')+' '+(end===3?'3':'3—'+end)+' 月单月实绩';
 mark.setAttribute('aria-valuemin','3');mark.setAttribute('aria-valuemax',end);
 function paint(animate){
   const W=mark.clientWidth,H=mark.clientHeight;
   if(!W||!H)return;
   w=W;h=H;
   const vol=mode==='v',value=r=>vol?r?.v?.[0]:r?.r;
   const a=now.concat(old).map(value).filter(finite);
   const lo=Math.min(...a),hi=Math.max(...a);
   const unit=vol?1000:Math.max(1,Math.ceil((hi-Math.min(lo,0))/4));
   const low=Math.floor((vol?lo:Math.min(lo,0))/unit)*unit,high=Math.max(low+unit,Math.ceil(hi/unit)*unit);
   const left=vol?52:36,top=18,last=W-16,bottom=H-29;
   const X=i=>now.length>1?left+i*(last-left)/(now.length-1):(left+last)/2;
   const Y=v=>bottom-(v-low)*(bottom-top)/(high-low);
   function path(rows){
     let prev=false;
     return rows.map((r,i)=>{
       const v=value(r);
       if(!finite(v)){prev=false;return ''}
       const d=(prev?'L':'M')+X(i)+' '+Y(v);
       prev=true;return d;
     }).join(' ');
   }
   coords={X,Y,left,top,last,bottom,value,W,H,vol};
   const grid=Array.from({length:1+Math.round((high-low)/unit)},(_,i)=>low+i*unit);
   const line=path(now);
   mark.innerHTML=`<svg viewBox="0 0 ${W} ${H}" aria-hidden="true"><defs><linearGradient id="lo-area" x2="0" y2="1"><stop stop-color="var(--accent)" stop-opacity=".22"/><stop offset="100%" stop-color="var(--accent)" stop-opacity=".01"/></linearGradient></defs>
    ${grid.map(t=>`<path d="M${left} ${Y(t)}H${last}" stroke="var(--line)" stroke-dasharray="${t===low?'':'3 4'}"/><text x="${left-8}" text-anchor="end" y="${Y(t)+4}">${num(t)}${vol?'':'%'}</text>`).join('')}
    ${now.map((r,i)=>`<text data-month="${i}" x="${X(i)}" y="${H-6}" text-anchor="middle">${i+3}${W>410?'月':''}</text>`).join('')}
    ${now.every(r=>finite(value(r)))?`<path d="${line}V${bottom}H${left}Z" fill="url(#lo-area)"/>`:''}
    <path d="${path(old)}" stroke="var(--dash)" stroke-width="2" fill="none" stroke-dasharray="5 5"/>
    <path class="${animate&&!quiet()?'lo-trace':''}" pathLength="1" d="${line}" stroke-linejoin="round" stroke-linecap="round" stroke="var(--accent)" stroke-width="2.8" fill="none"/>
    ${now.map((r,i)=>finite(value(r))?`<circle cx="${X(i)}" cy="${Y(value(r))}" r="3" stroke-width="1.6" fill="var(--card)" stroke="var(--accent)"/>`:'').join('')}
    <g class="lo-cross" color="var(--accent)"></g></svg><div class="lo-tooltip" hidden></div>`;
   for(const b of host.querySelectorAll('[data-plot]'))b.setAttribute('aria-pressed',b.dataset.plot===mode);
   highlight(locked);
 }
 function highlight(index,tip=false){
   if(!coords)return;
   const {X,Y,top,bottom,value,W,H,vol}=coords;
   selected=Math.max(0,Math.min(index,now.length-1));
   const r=now[selected],s=old[selected],m=selected+3,x=X(selected),y=finite(value(r))?Y(value(r)):H/2;
   const show=a=>!finite(value(a))?'—':vol?num(value(a)):sign(value(a))+'%';
   q('.lo-cross').innerHTML=`<path d="M${x} ${top-4}V${bottom}" stroke="currentColor" stroke-dasharray="3 4" opacity=".58"/>
    ${finite(value(s))?`<circle cx="${x}" cy="${Y(value(s))}" r="4" fill="var(--dash)" stroke="var(--card)" stroke-width="2"/>`:''}
    ${finite(value(r))?`<circle cx="${x}" cy="${y}" r="11" fill="currentColor" opacity=".15"/><circle cx="${x}" cy="${y}" r="5.6" fill="currentColor" stroke="var(--card)" stroke-width="2.5"/>`:''}`;
   for(const l of mark.querySelectorAll('[data-month]'))l.classList.toggle('is-current',+l.dataset.month===selected);
   q('.lo-readout').innerHTML=`<span>${m} 月</span><strong>${show(r)}</strong><span>${vol?'亿千瓦时':'同比'}</span><span class="lo-rate">${r?vol?finite(r.r)?'同比 '+sign(r.r)+'%':'同比待核':num(r.v[0])+' 亿千瓦时':'未公布单月值'}</span>`;
   q('[data-ls=month]').innerHTML=m+' 月明细 '+icon('arrow');
   q('[data-ls=month]').disabled=!r;
   mark.setAttribute('aria-valuenow',m);
   mark.setAttribute('aria-valuetext',r?m+' 月 '+num(r.v[0])+' 亿千瓦时，'+growth(r.r):m+' 月未公布单月值');
   const el=q('.lo-tooltip');
   el.hidden=!tip;
   if(tip){
     el.innerHTML=`<strong>${m} 月${vol?'用电量 · 亿千瓦时':'同比增速'}</strong><div>${year} 年 <b>${show(r)}</b></div><div>${year-1} 年 <b>${show(s)}</b></div>`;
     el.style.left=Math.max(0,Math.min(W-el.offsetWidth,x>W*.54?x-el.offsetWidth-15:x+15))+'px';
     el.style.top=Math.max(0,Math.min(H-el.offsetHeight-24,y-el.offsetHeight/2))+'px';
   }
 }
 const point=e=>Math.min(now.length-1,Math.max(0,Math.round((now.length-1)*(e.clientX-mark.getBoundingClientRect().left-coords.left)/(coords.last-coords.left))));
 function lock(i){locked=i;lastPicked=now[i]?.ym||'';highlight(i,true)}
 mark.onpointermove=e=>{if(coords&&e.pointerType==='mouse')highlight(point(e),true)};
 mark.onclick=e=>{if(!coords)return;lock(point(e));pane(now[locked])};
 mark.onpointerleave=mark.onblur=()=>highlight(locked);
 mark.onkeydown=e=>{
    if(['ArrowLeft','ArrowUp','ArrowDown','ArrowRight','Home','End'].includes(e.key)){
      e.preventDefault();
      const ix=e.key==='Home'?0:e.key==='End'?now.length-1:selected+(['ArrowLeft','ArrowDown'].includes(e.key)?-1:1);
      lock(Math.min(now.length-1,Math.max(0,ix)));
    }
    if(e.key==='Enter'||e.key===' '){e.preventDefault();pane(now[locked])}
    if(e.key==='Escape')highlight(locked);
 };
 for(const b of host.querySelectorAll('[data-plot]'))b.onclick=()=>{mode=b.dataset.plot;paint(true)};
 currentChart=()=>pane(now[locked]);
 paint(true);
 observer=new ResizeObserver(()=>{if(w!==mark.clientWidth||h!==mark.clientHeight)paint(false)});
 observer.observe(mark);
}
function mount(main,focus){
 const host=main.querySelector('.ls-front');
 if(!host)return;
 observer?.disconnect();currentChart=null;
 ui.motion(quiet());
 const db=snapshot();
 const news=unpack(db.digest?.days),dueBadge=host.querySelector('[data-due-count]');
 let due;
 const updateFeed=()=>{
   const box=host.querySelector('.lo-feed'),isNews=feed==='news',all=host.querySelector('[data-feed-all]');
   for(const b of host.querySelectorAll('[data-feed]'))b.setAttribute('aria-pressed',b.dataset.feed===feed);
   all.href=isNews?'#hotspot/daily':'#hotspot/projects/due';
   const arr=isNews?news:due;
   box.innerHTML=!arr?'<p>正在核对项目复核日…</p>':arr.length?arr.slice(0,4).map((a,i)=>{
     const title=isNews?a.title:a.name,tag=isNews?a.topics?.[0]||a.region:a.industry;
     return `<button class="lo-row" data-read="${i}"><span><small><b>${esc(tag)}</b><i></i><time>${isNews?esc(a.collected.slice(5).replace('-',' / '))+' 收录':'建议复核 '+esc(a.reviewOn)}</time></small><strong>${esc(title)}</strong></span>${icon('right')}</button>`;
   }).join(''):`<p>${isNews?'暂无收录动态':dueBadge.textContent==='—'?'项目台账暂时无法读取':'暂无到期复核项目'}。${link(all.href,'查看全部')}</p>`;
   box.onclick=e=>{
     const b=e.target.closest('[data-read]');if(!b)return;
     ui.read(isNews?'news':'project',arr,+b.dataset.read);
   };
 };
 for(const b of host.querySelectorAll('[data-feed]'))b.onclick=()=>{feed=b.dataset.feed;updateFeed()};
 updateFeed();
 projects().then(list=>{
   const today=dateInChina();
   due=list.filter(p=>p.reviewOn&&p.reviewOn<=today).sort((a,b)=>a.reviewOn.localeCompare(b.reviewOn));
   dueBadge.textContent=due.length;
   if(feed==='due')updateFeed();
 }).catch(()=>{due=[];dueBadge.textContent='—';if(feed==='due')updateFeed()});
 national().then(rows=>{if(host.isConnected)plot(host,rows)});
 if(focus==='map'||focus==='south'||/^(?:cn-)?\d\d$/.test(focus||''))requestAnimationFrame(()=>jump(main));
}
function jump(main){
 const el=main.querySelector('#home-map');
 if(!el)return;
 el.tabIndex=-1;el.focus({preventScroll:true});
 el.scrollIntoView({behavior:quiet()?'instant':'smooth',block:'start'});
}
ui.on('map',()=>jump(document));
ui.on('month',()=>currentChart?.());
ui.on('sectors',async()=>{
 const ym=snapshot().homeDemand?.monthly?.periodId;
 const pending=ui.show('分产业用电实绩','<p role="status">正在读取国家能源局公开资料…</p>');
 const rec=(await national()).get(ym);
 if(!sheet.open||pending!==ui.version())return;
 if(rec)pane(rec);
 else ui.show('分产业用电实绩','<p>最新明细暂未载入，请核对原始出处。</p>'+link(snapshot().homeDemand?.monthly?.sourceUrl,'国家能源局')+link('#econ','分行业监测'));
});
// 地图在首屏下方，接近视口或用地址直接访问时再读取边界和序列。
let watch=null;
function map(container,focus){
 if(!container)return;
 watch?.disconnect();
 const load=async()=>{
  watch?.disconnect();
  if(!container.isConnected)return;
  try{
   await root.LabEnsureScripts(['map-view.js']);
   if(container.isConnected)root.LabMap.render(container,focus);
  }catch{
   if(!container.isConnected)return;
   container.innerHTML='<button class="ls-outline" type="button">重新载入分省地图</button>';
   container.querySelector('button').onclick=load;
  }
 };
 if(!root.IntersectionObserver||focus||root.LabMap)return load();
 container.innerHTML='<div class="lo-pre-map" role="status">分省电力供需地图</div>';
 watch=new IntersectionObserver(entries=>{
  if(entries.some(e=>e.isIntersecting))load();
 },{rootMargin:'850px 0px'});
 watch.observe(container);
}
root.LabOverview={layout,mount,national,pane,map};
})(window);
