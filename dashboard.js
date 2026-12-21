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
function renderFlagshipCards(fb,tab){const specials=fb?.specials?.length?fb.specials:[{id:"SPECIAL-AIDC-2028-2040",issue:"专项研究第1号",title:"《中、美、日、欧中长期（2028—2040年）算力用电需求预测与国际权威机构对标研究专报》",lead:"统一剥离通信基站与加密货币耗电口径，推演 2028/2030/2035/2040 四个水平年算力电量与峰值负荷，横比 19 套国际权威机构预测。"},{id:"SPECIAL-EV-V2G-2028-2040",issue:"专项研究第2号",title:"《新能源汽车充换电与车网互动（2028—2040年）中长期电量负荷研判及跨国对标研究专报》",lead:"量化中、美、欧、日充电电量跃迁、分时电价有序充电对晚峰同时率的削减弹性及车网互动调节潜力。"},{id:"SPECIAL-H2-ELEC-2028-2040",issue:"专项研究第3号",title:"《绿氢及工业终端电能替代（2028—2040年）中长期用电研判与跨国比较研究专报》",lead:"拆解工业高温热泵、电炉短流程炼钢与可再生能源制氢氨醇在 2030—2040 年的成本拐点与柔性负荷特征。"}];if(tab==="special"){return specials.slice(0,3).map((sp=>'<a class="gov-monograph-card" href="#briefs/'+esc(sp.id)+'">'+'<div><div class="gov-mono-meta"><span>白底 A4 专项专刊</span><span>'+esc(String(sp.issue||"跨国对标").split("（")[0])+"</span></div><h3>"+esc(sp.title)+"</h3><p>"+esc(sp.lead)+"</p></div>"+'<div class="gov-mono-foot"><span>阅读白底 A4 专刊全文与定量附表</span><span>↗</span></div>'+"</a>")).join("")}if(tab==="periodic"){return(fb?.periodic||[]).slice(0,3).map((pb=>'<a class="gov-monograph-card" href="#briefs/'+esc(pb.id)+'">'+'<div><div class="gov-mono-meta"><span>'+esc(pb.tag)+"</span><span>"+esc(pb.date)+"</span></div><h3>"+esc(pb.title)+"</h3><p>"+esc(pb.lead)+"</p></div>"+'<div class="gov-mono-foot"><span>打开当期简报与行业拉动表</span><span>↗</span></div>'+"</a>")).join("")}if(tab==="peak"){return(fb?.shortTerm||[]).slice(0,3).map((r=>'<a class="gov-monograph-card" href="#short-term/'+esc(r.id)+'">'+'<div><div class="gov-mono-meta"><span>短期供需与迎峰保供专报</span><span>'+esc(r.region)+"</span></div><h3>"+esc(r.title)+"</h3><p>"+esc(r.lead)+"</p></div>"+'<div class="gov-mono-foot"><span>查阅极值度日与晚峰裕度校核</span><span>↗</span></div>'+"</a>")).join("")}const trends=[["CHN-demand","中国 · 电力需求发展","首破 10.37 万亿度大关，算力、充换电与高技术制造重塑季节双峰弹性"],["CHN-planning","中国 · “十五五”电力规划","聚焦极端寒潮高温枯水复合保供、绿电直连算力协同与跨省余缺互济"],["WRL-forecast","全球 · 多机构需求预测比较","IEA / EIA / Ember 连续三年上调 2030 增速中枢，新兴市场与 AI 算力双轮驱动"]];return trends.map((([key,title,desc])=>'<a class="gov-monograph-card" href="#trends/'+esc(key)+'">'+'<div><div class="gov-mono-meta"><span>7×7 各国现状趋势六维专论</span><span>共 49 篇锚点绑定</span></div><h3>'+esc(title)+"</h3><p>"+esc(desc)+"</p></div>"+'<div class="gov-mono-foot"><span>阅读六维专论与导出白底图表</span><span>↗</span></div>'+"</a>")).join("")}function flagshipHubSection(data,tab="special"){const ms=data.metaStats||{};const spCnt=ms.specialBriefsCount||3;const perCnt=(ms.monthlyBriefsCount||2)+(ms.weeklyBriefsCount||2);const stCnt=ms.shortTermReports||11;const trCnt=ms.trendsCards||49;const totalRep=spCnt+perCnt+stCnt+trCnt;return'<section class="gov-flagship-hub" id="home-flagship-hub" aria-label="旗舰研究专刊与定期简报">'+'<div class="section-head" style="flex-wrap:wrap;gap:12px">'+"<div><h2>旗舰研究专刊与定期简报（共 "+totalRep+" 篇精修成果）</h2><p>新动能中长期跨国对标白底 A4 专刊、月度电力看经济耦合简报、每周参阅、区域迎峰保供专报与 7×7 各国趋势专论。</p></div>"+'<div class="gov-flagship-tabs" role="tablist" aria-label="切换研究专报类别">'+[["special","新动能白底 A4 专刊 ("+spCnt+")"],["periodic","月度电经与周报 ("+perCnt+")"],["peak","迎峰保供专报 ("+stCnt+")"],["trends","7×7 趋势专论 ("+trCnt+")"]].map((([k,lbl])=>'<button type="button" class="gov-ftab" data-ftab="'+k+'" aria-pressed="'+(tab===k)+'">'+lbl+"</button>")).join("")+"</div>"+"</div>"+'<div class="gov-flagship-grid">'+renderFlagshipCards(data.flagshipBriefs,tab)+"</div>"+"</section>"}function dailyNewsFeedPanel(data){const days=data.digest?.days||[];const totalDays=data.digest?.stats?.totalDays||days.length;const totalItems=data.digest?.stats?.totalItems||days.reduce(((n,d)=>n+(d.items?.length||0)),0);const flat=[];for(const d of days){for(const it of d.items||[]){flat.push({date:d.date,...it});if(flat.length>=4)break}if(flat.length>=4)break}if(!flat.length)return"";return'<section class="gov-home-digest" aria-label="最新每日动态要闻">'+'<div class="section-head">'+"<div><h2>近期精选动态要闻</h2><p>每日从国家部委、统计公报、电力交易中心与国际实验室采集提炼，经一手原发出处核验归档；现已收录精选动态 "+totalItems+" 条（覆盖 "+totalDays+" 天）。</p></div>"+'<a class="textlink" href="#hotspot/daily">浏览全部收录动态（'+totalDays+" 日 / "+totalItems+" 条）↗</a>"+"</div>"+'<div class="gov-digest-cards">'+flat.map((item=>{const src=(item.sources||[])[0]||{};return'<article class="gov-digest-card">'+'<div class="gov-dg-meta"><time datetime="'+esc(item.date)+'">'+esc(dayLabel(item.date))+"</time>"+(item.topics||[]).slice(0,2).map((t=>"<span>"+esc(t)+"</span>")).join("")+"</div>"+'<h3><a href="#hotspot/daily">'+esc(item.title)+"</a></h3>"+"<p>"+esc(String(item.summary||"").slice(0,118))+(String(item.summary||"").length>118?"…":"")+"</p>"+(src.url?'<a class="gov-dg-src" href="'+esc(src.url)+'" target="_blank" rel="noopener">'+esc(src.publisher||"原文出处")+" · "+esc(src.date||item.date)+" ↗</a>":"")+"</article>"})).join("")+"</div>"+"</section>"}function renderTopicBody(topic,topics,idx){const lead=String(topic.dek||"").split("。").slice(0,2).join("。").trim()+"。";const artSrc=/aidc|hormuz/i.test(topic.id||"")?"./assets/diorama/claude_aidc_card.jpg":"./assets/diorama/claude_spot_card.jpg";const tabs=topics.length>1?'<div class="db-topic-tabs" role="tablist" aria-label="切换热点专题">'+topics.map(((t,i)=>'<button type="button" data-home-topic="'+i+'" aria-pressed="'+(i===idx)+'">'+esc(t.short||t.title)+"</button>")).join("")+"</div>":"";return'<div class="db-topic-copy">'+tabs+'<div class="db-topic-kicker">热点专题研判 · '+esc(topic.status)+" · 更新于 "+esc(topic.updated)+'</div><h2><a href="#hotspot/'+esc(topic.id)+'">'+esc(topic.title)+"</a></h2><p>"+esc(lead)+"</p>"+'<ol class="db-topic-points">'+(topic.judgments||[]).map((j=>"<li>"+esc(j.head)+"</li>")).join("")+'</ol><a class="db-topic-more" href="#hotspot/'+esc(topic.id)+'">阅读专题研判与情景测算 →</a></div>'+'<div class="db-topic-side"><img class="db-topic-diorama" src="'+artSrc+'" width="640" height="360" loading="lazy" alt="热点专题微缩模型图"><div class="hs-stats db-topic-stats" aria-live="polite"><div class="hs-loading">正在读取最新数据…</div></div></div>'}function topicCard(data){const topics=data.hotspots?.topics||[];if(!topics.length)return"";return'<section class="db-topic" id="home-hotspot">'+renderTopicBody(topics[0],topics,0)+"</section>"}function buildBottomDirectory(data){const ms=data.metaStats||{};const dgTotal=ms.digestItems??data.digest?.stats?.totalItems??228;const polTotal=data.policies?.stats?.total??(data.policies?.items||[]).length;const vwTotal=data.views?.stats?.totalCount??(data.views?.views||[]).length;const kgNodes=ms.kgNodes??600;const caseCnt=window.LabKnowledgeSources?.items?.length||ms.knowledgeCases||250;return'<section class="lum-dir-sec" aria-label="全站四大业务域全景索引">'+'<div class="section-head" style="margin-bottom:8px">'+"<div><h2>全站研究与数据资产全景索引</h2><p>按“高频监测 → 多维实测数据库 → 专报政策与知识体系 → 定量分析模型库”四条研究主线归类直达。</p></div>"+'<a class="textlink" href="#knowledge/case-2247497265-1">典型实证：粤滇汛末来水与日前价差反转 →</a>'+"</div>"+'<div class="paper-directory-grid">'+'<div class="paper-dir-col"><span class="paper-dir-step">01 · 高频监测与电经耦合</span><h3>动态 · 日历 · 电力看经济</h3><div class="paper-dir-links">'+'<a href="#econ"><span>“电力看经济”月度监测</span><small>产业拉动主表</small></a>'+'<a href="#hotspot/daily"><span>全部收录动态</span><small>'+dgTotal+" 条收录记录</small></a>"+'<a href="#data/calendar"><span>权威数据发布日历</span><small>预计发布窗口</small></a>'+'<a href="#hotspot/aidc-power-2026"><span>算力用电专题</span><small>滚动演进</small></a>'+"</div></div>"+'<div class="paper-dir-col"><span class="paper-dir-step">02 · 跨国与分省实测数据</span><h3>35 国 · 31 省 · 气象 · 曲线</h3><div class="paper-dir-links">'+'<a href="#demand/cn"><span>全球 35 国与 31 省发用电</span><small>2006—2026</small></a>'+'<a href="#world/elec"><span>各国一次能源与电气化率</span><small>工·建·交对标</small></a>'+'<a href="#supply/weather"><span>14 站气象度日与四大流域</span><small>36 年 ERA5</small></a>'+'<a href="#load"><span>18 电网与算力/冷暖曲线</span><small>8760h 逐时</small></a>'+'<a href="#data/sources-nav"><span>108 个一手源与 180 项序列</span><small>9 大类直连</small></a>'+"</div></div>"+'<div class="paper-dir-col"><span class="paper-dir-step">03 · 旗舰专报与政策百科</span><h3>专刊 · 政策规划 · 现货台账</h3><div class="paper-dir-links">'+'<a href="#briefs"><span>白底 A4 专刊 · 周报 · 月报</span><small>定期出版</small></a>'+'<a href="#short-term"><span>短期迎峰保供与 7×7 专论</span><small>11 + 49 篇</small></a>'+'<a href="#policy/15fyp"><span>国家政策与国内外五年规划</span><small>'+polTotal+" + 61 套</small></a>"+'<a href="#views"><span>机构观点与预测横比</span><small>'+vwTotal+" 条观点</small></a>"+'<a href="#knowledge"><span>'+kgNodes+" 词条图谱与现货/案例库</span><small>"+caseCnt+" 篇案例</small></a>"+"</div></div>"+'<div class="paper-dir-col"><span class="paper-dir-step">04 · 定量模型与参数基准</span><h3>回测 · 极值保供 · 负荷推演</h3><div class="paper-dir-links">'+'<a href="#tools/pe-gap-elasticity"><span>电力经济增速差异分解</span><small>两侧拉动与权重错位</small></a><a href="#tools/pe-midas-reconcile"><span>混频数据抽样回归（MIDAS）</span><small>月度电量预估季度经济</small></a><a href="#tools/econ-coupling"><span>投入产出与电力经济耦合预测</span><small>双向耦合与景气反演</small></a><a href="#tools/leap-forecast"><span>终端部门能源需求预测（LEAP）</span><small>自下而上部门能流</small></a><a href="#tools/model-ensemble"><span>多模型组合预测与规划目标比对</span><small>三类范式加权比对</small></a><a href="#tools/weather-norm"><span>度日数气象校正与春节日历调整</span><small>30年气候常年值还原</small></a>'+'<a href="#tools/lmdi-econ"><span>10 省 LMDI 与产电传导</span><small>16 部门电耗</small></a>'+'<a href="#tools/forecast"><span>短期预测与 GEV 极值保供</span><small>重现期校核</small></a>'+'<a href="#tools/midlong-forecast"><span>“十五五”双口径负荷预测</span><small>基期显式去重</small></a>'+'<a href="#tools/aidc-forecast"><span>四国算力预测与 40 项参数</span><small>19 机构对标</small></a>'+"</div></div>"+"</div>"+"</section>"}function render(main,tools,art,toolCard,focus,summaryOnly=false){const data=window.LabIntelData||{policies:{},energy:{},provinces:{},views:{},digest:{}};const series=data.energy?.series||[];const polTotal=data.policies?.stats?.total??(data.policies?.items||[]).length;const ms=data.metaStats||{};const pulse=Array.isArray(ms.economicPulse?.rows)&&ms.economicPulse.rows.length===4&&ms.economicPulse.rows.every(Boolean)&&finite(ms.economicPulse.rows[0].value)&&typeof ms.economicPulse.label==="string"?ms.economicPulse:null;const featuredToolIds=["econ-coupling","leap-forecast","midlong-forecast","model-ensemble"];const pickedTools=featuredToolIds.map((id=>tools.find((t=>t.id===id)))).filter(Boolean);const homeTools=pickedTools.length===4?pickedTools:tools.slice(0,4);main.innerHTML='<div class="db-observatory"><div class="db-wrap"><div data-home-alerts><a href="#hotspot/daily">动态提醒　'+esc(data.digest?.days?.[0]?.items?.[0]?.title||"查看近期供需动态")+'</a></div>'+
buildHeroBento(pulse)+'<div data-home-brief><a href="#hotspot">供需动态</a>　<a href="#hotspot/planning">规划研究工作台 →</a></div>'+window.LabTopics.panel()+(summaryOnly?'</div></div>':buildPulseStrip(pulse)+extraReadings(data)+'<div class="db-stage"><section class="db-map" id="home-map" aria-label="全国分省电力供需与多维实测地图"></section><aside class="db-market" id="home-market"></aside></div>'+"</div></div>"+'<div class="db-wrap db-paper">'+'<div id="home-flagship-wrap">'+flagshipHubSection(data,"special")+"</div>"+dailyNewsFeedPanel(data)+'<div class="db-row">'+topicCard(data)+"</div>"+(window.LabViews?.homeSection?window.LabViews.homeSection(data.views):"")+'<section class="db-briefs"><div class="section-head"><div><h2>国家能源电力政策与规划台账</h2><p>最新国家能源电力政策五维研判：涵盖适用对象、关键新表述、宏观与细面机制拆解、供需影响及部委官方权威解读。</p></div><div><a class="textlink" href="#policy/cn-plans">国内 19 套五年规划台账 →</a> · <a class="textlink" href="#policy/intl-plans">国外 42 份战略规划 →</a> · <a class="textlink" href="#policy">全部 '+polTotal+' 份政策 ↗</a></div></div><div class="db-policy-grid">'+(policyHighlights(data.policies)||"<p>政策条目待同步。</p>")+"</div></section>"+'<section class="db-models"><div class="section-head"><div><h2>研究工具箱与定量模型</h2><p><a class="textlink" href="#methods">方法总览</a> · <a class="textlink" href="#methods/theory">理论模型</a> · <a class="textlink" href="#methods/framework">分析框架</a> · <a class="textlink" href="#methods/policy">政策研究</a> · <a class="textlink" href="#methods/design">研究方案设计</a></p></div><a class="textlink" href="#tools">查看分析专题与 '+tools.length+' 项标准模型 →</a></div><div class="feature-grid feature-grid-4">'+homeTools.map(toolCard).join("")+"</div></section>"+buildBottomDirectory(data)+"</div>");if(!summaryOnly){market(main.querySelector("#home-market"),series);window.LabMap.render(main.querySelector("#home-map"),focus)}const heroEl=main.querySelector("#home-editorial-hero");if(heroEl){heroEl.addEventListener("click",(e=>{if(e.target.closest("[data-brief-print]"))return window.print();const toggle=e.target.closest(".mobile-plate");if(toggle){toggle.setAttribute("aria-expanded",String(toggle.getAttribute("aria-expanded")!=="true"));return}const pb=e.target.closest("[data-hero-plate]");if(!pb)return;const k=pb.dataset.heroPlate;heroEl.dataset.plate=k;heroEl.querySelectorAll("[data-hero-plate]").forEach((b=>b.setAttribute("aria-pressed",String(b===pb))));heroEl.querySelectorAll("[data-plate-fig]").forEach((f=>{const on=f.dataset.plateFig===k;f.hidden=!on;f.classList.toggle("is-active",on)}))}))}const fhWrap=main.querySelector("#home-flagship-wrap");if(fhWrap){fhWrap.addEventListener("click",(e=>{const btn=e.target.closest("[data-ftab]");if(!btn)return;fhWrap.innerHTML=flagshipHubSection(data,btn.dataset.ftab)}))}const hsBox=main.querySelector("#home-hotspot");const topics=data.hotspots?.topics||[];if(hsBox&&topics.length){if(window.LabHotspot?.stats)window.LabHotspot.stats(hsBox.querySelector(".db-topic-stats"),topics[0].id);hsBox.addEventListener("click",(e=>{const btn=e.target.closest("[data-home-topic]");if(!btn)return;const idx=Number(btn.dataset.homeTopic)||0;const t=topics[idx]||topics[0];hsBox.innerHTML=renderTopicBody(t,topics,idx);if(window.LabHotspot?.stats)window.LabHotspot.stats(hsBox.querySelector(".db-topic-stats"),t.id)}))}}window.LabDashboard={render:render}})();
