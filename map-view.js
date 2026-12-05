(() => {
  "use strict";
  const places = ["广东", "广西", "云南", "贵州", "海南"];
  const cleanup = new WeakMap();
  // Centres inside the five provincial boundaries on the complete 600 × 422 MFA image.
  const mapImage = {width:600, height:422, labels:{
    广东:[373,346,9,9], 广西:[319,343,9,9], 云南:[250,330,9,9],
    贵州:[301,311,9,9], 海南:[332,393,7,7]
  }};
  const mapSource = {
    image: "./assets/china-map.jpg",
    fallback: "https://www.mfa.gov.cn/ziliao_674904/zgdt/202607/W020260722504285998671.jpg",
    original: "https://www.mfa.gov.cn/ziliao_674904/zgdt/202607/P020260722590998526390.JPG",
    page: "https://www.mfa.gov.cn/ziliao_674904/zgdt/202607/t20260722_11989560.shtml",
    credit: "外交部《中国地图》"
  };
  const geographyStyle = ".lf-locate{position:relative}.lf-local-point{position:absolute;transform:translate(-50%,-50%);background:transparent;border:0;padding:0;min-width:0;border-radius:45%;z-index:1}.lf-local-point:hover,.lf-local-point:focus-visible{background:#66d6bc36;box-shadow:0 0 0 2px #14675b}.lf-local-point:focus-visible{outline:2px solid #ffd879!important}.lf-map-current{display:block;margin-top:5px;color:#c2e3dc;font-size:12px}.lf-map-current b{color:#8de2c7}.lf-note[hidden]{display:none}";
  const fmt = new Intl.NumberFormat("zh-CN", {maximumFractionDigits: 2});
  const atlasStyle = `
.lf{--atlas-border:#2d4f5b;background:radial-gradient(ellipse at 10% 10%,#153d47 0,transparent 56%),#0d242e;display:grid;gap:14px;border:1px solid #395965;overflow:hidden}
.lf-head h2{font-size:clamp(19px,1.7vw,27px);letter-spacing:.015em}.lf-head .lf-sub{margin:4px 0 0;font-size:12px;color:#a9c4c7}.lf .lf-control{max-width:100%;gap:6px}.lf .lf-control select{min-width:0;max-width:100%;border-color:#385c67;background:#142f3a;color:#deeceb}
.lf-body{grid-template-columns:minmax(0,1.75fr) minmax(148px,.78fr);align-items:center;gap:16px}.lf-figure{padding:0;display:grid;gap:5px;margin:0}.lf-figure figcaption{font-size:10px;text-align:left;margin:0}.lf-figure figcaption a{border:0;display:inline;color:#a7c1c5;background:none;text-decoration:none;line-height:1.4}.lf-figure figcaption a:hover{text-decoration:underline}.lf .lf-locate{position:relative;grid-row:1;border:1px solid #91ada9;background:#e8eeeb;line-height:0;box-shadow:0 6px 20px #04121b50;min-width:0}.lf .lf-locate>a{border:0;background:none}.lf-locate img{width:100%;height:auto;display:block;object-fit:contain}.lf-locate img[hidden]{display:none}.lf .lf-map-missing{display:grid!important;place-items:center;min-height:180px;color:#153d47}
.lf-local-point{position:absolute;display:grid;place-items:center;transform:translate(-50%,-50%);width:12px;height:12px;border:1px solid white;border-radius:50%;background:var(--marker,#00876d);box-shadow:0 0 0 2px #153b46a8;z-index:1;padding:0;transition:box-shadow .15s}.lf-local-point[aria-pressed=true]{box-shadow:0 0 0 2px #0d343f,0 0 0 4px #f7bc66;z-index:2}.lf-local-point:focus-visible,.lf-local-point:hover{background:var(--marker,#00876d);z-index:3}.lf-map-current{display:none}.lf-detail{align-self:stretch;display:flex;flex-direction:column;justify-content:center;padding-left:13px;min-width:0}.lf-detail .lf-region{font-size:clamp(18px,2vw,27px);font-weight:680;color:#e7f2f1;letter-spacing:.025em}.lf-detail .lf-metric{font-size:12px;line-height:1.5;color:#a9c3c5}.lf .lf-reading{margin:3px 0 2px}.lf .lf-reading b{font-size:clamp(25px,2.55vw,42px);letter-spacing:-.045em;font-weight:600}.lf-detail .lf-compare{color:#b3ded5;font-size:12px}.lf-chart .lf-ticks{font-size:9px;color:#99b2bb}.lf-strip button{padding:7px 8px 6px;border-radius:5px;border-top-width:2px;line-height:1.4}.lf .lf-strip button[aria-pressed=true]{background:linear-gradient(155deg,#20494e,#16363e);border-color:#7bcdbb}.lf-strip .lf-spark{width:100%;display:block;height:16px;margin:2px 0}.lf-strip .lf-spark path{vector-effect:non-scaling-stroke}.lf-strip small{font-size:10px;font-variant-numeric:tabular-nums}.lf-track .lf-play{flex-shrink:0;color:#e4f6f0}.lf-foot{line-height:1.55;font-size:10.5px;overflow-wrap:anywhere}.lf .lf-note{line-height:1.6}.lf-head .lf-control select:only-child{max-width:170px}
@media(max-width:660px){.lf-body{gap:10px;grid-template-columns:minmax(0,1.5fr) minmax(126px,.82fr)}.lf .lf-detail{padding-left:10px}.lf .lf-strip{gap:4px}.lf .lf-strip button{padding:6px 4px}}
@media(max-width:550px){.lf{gap:10px}.lf-head,.lf-control{align-items:flex-start}.lf-body{grid-template-columns:1fr;gap:8px}.lf .lf-detail{padding:8px 0 0;display:grid;grid-template-columns:1fr 1.05fr;gap:1px 9px;border-left:0;border-top:1px solid var(--atlas-border)}.lf-detail .lf-region{font-size:20px}.lf .lf-reading b{font-size:27px}.lf .lf-figure{gap:3px}.lf .lf-control select{font-size:12px}.lf .lf-note{grid-column:1/-1}.lf .lf-strip small{font-size:10px}.lf .lf-chart svg{max-height:55px}.lf .lf-head h2{font-size:19px}.lf .lf-when{font-size:10px}}
.lf .lf-map-current{grid-row:2;display:block;color:#c9dbe0;background:#12333b;border-left:3px solid #6bc9b7;border-radius:2px;margin:0;padding:5px 8px;font-size:11px;line-height:1.5}.lf .lf-map-current b{color:#a1ecdb;font-size:13px}.lf .lf-figure figcaption{grid-row:3}.lf .lf-local-point{min-width:5px;min-height:5px;max-width:12px;max-height:12px;box-shadow:0 0 0 1.5px #213f49}.lf .lf-local-point[aria-pressed=true]{box-shadow:0 0 0 2px #103743,0 0 0 4.5px #ffe27f}.lf .lf-map-missing{line-height:1.5}
@media(prefers-reduced-motion:reduce){.lf *{transition:none!important}}`;
  const safe = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const href = url => /^https?:\/\//i.test(String(url)) ? safe(url) : "";
  const metricNames = {hydro:"水力发电量", coal:"原煤产量", oil:"原油产量", gas:"天然气产量"};
  const style = "\n    .lf{box-sizing:border-box;color:#e8f4f4;background:linear-gradient(132deg,#102c38,#0b202c 67%);border:1px solid #2c4d58;border-radius:12px;padding:18px;display:grid;gap:13px;min-width:0;font:14px/1.45 \"Segoe UI\",\"Microsoft YaHei\",system-ui,sans-serif}\n    .lf *{box-sizing:border-box}.lf button,.lf select,.lf input{font:inherit}.lf button,.lf select{cursor:pointer}.lf button:focus-visible,.lf select:focus-visible,.lf input:focus-visible,.lf a:focus-visible{outline:2px solid #fee4aa;outline-offset:2px}.lf button[disabled]{cursor:default;opacity:.45}\n    .lf-head,.lf-control,.lf-foot,.lf-when,.lf-ticks{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}.lf-head h2{margin:0;font-size:clamp(18px,1.6vw,26px);color:#f4faf9}.lf-sub,.lf-when,.lf-ticks,.lf-note,.lf figcaption{font-size:11px;color:#a1b9bf}.lf-sub{margin:3px 0 0}.lf-control{justify-content:flex-end}.lf-control select,.lf-play{border:1px solid #3d626a;background:#16333e;color:#c9e6e3;border-radius:5px;padding:4px 7px;font-size:12px}.lf-control select option{background:#13303a;color:#ebf6f5}\n    .lf-body{display:grid;grid-template-columns:minmax(0,1.65fr) minmax(182px,1fr);gap:13px}.lf-figure,.lf-detail{margin:0;min-width:0}.lf-figure{align-self:center}.lf-figure a{display:block;background:#f4f3eb;border:1px solid #b3c4bd;border-radius:3px;line-height:0}.lf-figure img{width:100%;height:auto;display:block;object-fit:contain}.lf-figure figcaption{margin-top:4px;line-height:1.4}.lf-detail{border-left:1px solid #2a4651;padding-left:13px;align-self:center}\n    .lf-region{font-weight:680;font-size:15px;color:#b3e7de}.lf-metric{margin:8px 0 0;color:#b8cdd2;font-size:12px}.lf-reading{display:flex;align-items:baseline;gap:6px;flex-wrap:wrap;line-height:1.2;margin:3px 0 5px}.lf-reading b{font-size:clamp(26px,2.5vw,42px);font-weight:650;letter-spacing:-.025em;font-variant-numeric:tabular-nums}.lf-reading i{font-style:normal;font-size:12px;color:#a9c4ca}.lf-compare{font-size:12px;color:#d0e9e7}.lf-chart{margin-top:9px}.lf-chart svg{width:100%;height:61px;display:block}.lf-ticks{font:10px/1.4 Consolas,monospace}.lf-note{margin:5px 0 0}.lf-note a,.lf-when a{color:#99e3d7}\n    .lf-strip{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:5px}.lf-strip button{text-align:left;width:100%;background:#122f3b;color:#c6dadd;padding:6px 7px 7px;border:1px solid #31515a;border-top:3px solid var(--tone,#728b91);border-radius:4px;min-width:0}.lf-strip button[aria-pressed=true]{border-color:#9ad9ce;background:#1b3e48}.lf-strip strong,.lf-strip small{display:block;white-space:nowrap}.lf-strip strong{font-size:13px;color:#e4f1ee}.lf-strip small{font:11px/1.5 \"Segoe UI\",sans-serif;color:#c7dada;font-variant-numeric:tabular-nums}\n    .lf-time{border-top:1px solid #2c4650;padding-top:9px}.lf-track{display:flex;align-items:center;gap:9px}.lf-track input{flex:1;width:0;accent-color:#70d7bd;cursor:pointer}.lf-period{font:600 13px/1.3 Consolas,monospace;color:#a7e8df}.lf-when{margin-top:4px}.lf-foot{font-size:11px;color:#9fb9be}.lf-foot span{white-space:normal}.lf-empty{margin:10px 0;color:#b3ccd0}.lf-hint{color:#b5ccc9}\n    @media(max-width:1070px) and (min-width:851px){.lf-body{grid-template-columns:minmax(0,1.35fr) minmax(145px,1fr)}.lf{padding:13px}.lf-detail{padding-left:8px}.lf-strip{gap:3px}.lf-strip button{padding:4px}}\n    @media(max-width:550px){.lf{padding:11px;gap:10px}.lf-body{grid-template-columns:1fr;gap:8px}.lf-detail{border:0;border-top:1px solid #2a4651;padding:8px 0 0;display:grid;grid-template-columns:1fr 1fr;align-items:center;gap:0 7px}.lf-detail .lf-chart{grid-column:2;grid-row:1/5;margin:0}.lf-detail .lf-note{grid-column:1/-1}.lf-reading{margin:1px 0}.lf-region,.lf-metric,.lf-compare,.lf-reading{grid-column:1}.lf-head{align-items:start}.lf-control{justify-content:flex-start}.lf-strip button{padding:4px 2px 4px 4px}.lf-strip small{font-size:10px}.lf-track{gap:5px}.lf-when{font-size:10px}.lf-head h2{font-size:19px}}\n  ";
  function kind(s) {
    const name = String(s.name || "");
    if (/同比|累计|装机|占比|增长|增速|消费|利用小时/.test(name) || s.kind === "price") return "";
    if (/水力发电|水电|水能发电/.test(name) && /发电|产量|出力/.test(name)) return "hydro";
    if (/原煤.*产量|原煤生产/.test(name)) return "coal";
    if (/原油.*产量|原油生产/.test(name)) return "oil";
    if (/天然气.*产量|天然气生产/.test(name)) return "gas";
    return "";
  }
  function regionName(region) {
    return places.find(name => String(region || "").startsWith(name)) || "";
  }
  function pointMap(s, freq) {
    const values = new Map();
    for (const p of s.points || []) {
      const period = String(p.period ?? "");
      if (!(freq === "monthly" ? /^\d{4}-(0[1-9]|1[0-2])$/ : /^\d{4}$/).test(period)) continue;
      if (typeof p.value !== "number" || !Number.isFinite(p.value)) continue;
      values.set(period, p);
    }
    return values;
  }
  function gather(series) {
    const groups = new Map();
    for (const s of Array.isArray(series) ? series : []) {
      const metric = kind(s), region = regionName(s.region);
      if (!metric || !region) continue;
      for (const frequency of ["monthly","annual"]) {
        const points = pointMap(s, frequency);
        if (!points.size) continue;
        const coverage=s.comparabilityKey || [s.sourceName,s.name,s.basis].join(" · ");
        const key = [frequency,metric,s.unit||"",coverage].join("|");
        if (!groups.has(key)) groups.set(key, {key,frequency,metric,unit:s.unit||"", rows:new Map()});
        const rows = groups.get(key).rows;
        if (!rows.has(region) || rows.get(region).points.size < points.size) rows.set(region, {s,points});
      }
    }
    return [...groups.values()].sort((a,b) => b.rows.size-a.rows.size ||
      (a.metric==="hydro"?0:1)-(b.metric==="hydro"?0:1) ||
      (a.frequency==="annual"?0:1)-(b.frequency==="annual"?0:1));
  }
  function previousYear(period) { return String(Number(period.slice(0,4))-1)+period.slice(4); }
  function change(row, period) {
    const v = row?.points.get(period)?.value, base = row?.points.get(previousYear(period))?.value;
    return Number.isFinite(v) && Number.isFinite(base) && base!==0 ? (v/base-1)*100 : null;
  }
  function changeText(v) { return v===null?"同比暂无":(v>0?"+":"")+fmt.format(v)+"%"; }
  function ordinal(period) { return period.length===4 ? +period : +period.slice(0,4)*12+Number(period.slice(5))-1; }
  function history(row, active, unit) {
    const sorted = [...(row?.points || [])].filter(([t]) => t<=active).sort(([a],[b])=>a.localeCompare(b));
    if (!sorted.length) return '<div class="lf-chart lf-empty">本期及以前暂无观测</div>';
    const shown = sorted.slice(-24), left=ordinal(shown[0][0]), right=ordinal(active);
    const values=shown.map(([,p])=>p.value), low=Math.min(...values), high=Math.max(...values);
    const x=p=>4+(ordinal(p)-left)/Math.max(1,right-left)*232;
    const y=v=>high===low?31:54-(v-low)/(high-low)*43;
    const grid=[11,33,55].map(h=>'<path d="M0 '+h+'H240" stroke="#36505b" stroke-dasharray="2 4"/>').join("");
    let path="", dots="", prev;
    for (const [t,p] of shown) {
      const xx=x(t).toFixed(1), yy=y(p.value).toFixed(1);
      path+=(!prev || ordinal(t)-ordinal(prev)!==1?" M":" L")+xx+" "+yy;
      dots+='<circle cx="'+xx+'" cy="'+yy+'" r="'+(t===active?3.4:1.7)+'" fill="'+(t===active?"#f4d398":"#90e6cc")+'"><title>'+safe(t+" · "+fmt.format(p.value)+" "+unit)+'</title></circle>';
      prev=t;
    }
    return '<div class="lf-chart"><svg viewBox="0 0 240 62" role="img" aria-label="'+safe("截至"+active+"的"+shown.length+"期历史趋势，范围"+fmt.format(low)+"至"+fmt.format(high)+unit)+'">'+grid+'<path d="'+path+'" stroke="#70d8ba" stroke-width="2" fill="none" stroke-linejoin="round"/>'+dots+'</svg><div class="lf-ticks"><span>'+shown[0][0]+'</span><span>'+active+'</span></div></div>';
  }
  function render(el, series, onSelect) {
    if (!el) return;
    cleanup.get(el)?.();
    const groups = gather(series);
    el.innerHTML='<style>'+style+'</style><div class="lf"><header class="lf-head"><div><h2>南方五省区能源地图</h2><p class="lf-sub">选择省区，追踪水电出力与一次能源生产</p></div><div class="lf-control"></div></header><div class="lf-body"><figure class="lf-figure"><a target="_blank" rel="noopener" aria-label="打开完整中国标准地图"><img alt="中国标准地图，点击可打开完整原图"></a><figcaption>中国标准地图 · 点击可查看原图</figcaption></figure><div class="lf-detail"></div></div><div class="lf-strip" role="group" aria-label="选择南方省区，显示统计期同比"></div><div class="lf-time"><div class="lf-track"><button type="button" class="lf-play">▶ 播放</button><input aria-label="观察统计期" type="range" min="0" step="1"><output class="lf-period"></output></div><div class="lf-when"></div></div><div class="lf-foot"></div></div>';
    const $ = sel=>el.querySelector(sel);
    const controls=$(".lf-control"), details=$(".lf-detail"), strip=$(".lf-strip"), play=$(".lf-play"), slider=$("input"), out=$("output");
    $(".lf-sub").textContent="选择省区，追踪水力发电量与一次能源产量";
    const fig=$(".lf-figure"), pic=fig.querySelector("img"), link=pic.parentElement;
    const caption=fig.querySelector("figcaption");
    link.href=mapSource.original;
    pic.src=mapSource.image;
    pic.alt="中国地图横版，包含省级行政区及南海诸岛附图";
    pic.addEventListener("error",()=>{
      if(pic.getAttribute("src")!==mapSource.fallback){pic.src=mapSource.fallback;return;}
      pic.hidden=true;
      link.classList.add("lf-map-missing");
      link.textContent="查看官方中国地图 ↗";
    });
    caption.innerHTML='<a href="'+mapSource.page+'" target="_blank" rel="noopener noreferrer">'+safe(mapSource.credit)+' ↗</a>';
    const picture=document.createElement("div"), pins=document.createElement("div"), current=document.createElement("span");
    picture.className="lf-locate";fig.insertBefore(picture,link);picture.append(link,pins);
    current.className="lf-map-current";fig.append(current);
    el.querySelector("style").append(document.createTextNode(geographyStyle+atlasStyle));
    if (!groups.length) {
      details.innerHTML='<p class="lf-empty">尚无可核实的省级历史观测。</p>';
      $(".lf-time").hidden=true;return;
    }
    const preferred=groups.find(g=>g.frequency==="monthly"&&g.metric==="hydro"&&g.rows.size===5)
      ||groups.find(g=>g.frequency==="annual"&&g.metric==="hydro"&&g.rows.size===5);
    let selected=preferred||groups[0], region=selected.rows.has("云南")?"云南":[...selected.rows.keys()][0], periods=[], idx=0, timer=0;
    const scope=()=>[...new Set(groups.map(g=>g.frequency))];
    controls.innerHTML='<select aria-label="地图时间尺度" data-freq>'+scope().map(f=>'<option value="'+f+'">'+(f==="monthly"?"月度":"年度")+'</option>').join("")+'</select><select aria-label="地图研究指标" data-metric></select>';
    const freq=$("[data-freq]"), metric=$("[data-metric]");
    function pause(){ clearInterval(timer);timer=0;play.textContent="▶ 播放";play.setAttribute("aria-pressed","false"); }
    function draw() {
      const t=periods[idx], row=selected.rows.get(region), p=row?.points.get(t);
      const yoy=change(row,t), u=selected.unit, source=p ? href(p.url||p.sourceUrl||row.s.sourceUrl) : "";
      current.innerHTML='<b>'+safe(region)+'</b> · '+safe(t)+' · '+(p?safe(fmt.format(p.value)+" "+u):"本期缺数")+(yoy===null?"":" · 同比 "+changeText(yoy));
      for (const button of pins.querySelectorAll("button")) {
        const name=button.dataset.mapRegion, seriesRow=selected.rows.get(name), value=seriesRow?.points.get(t)?.value;
        const trend=change(seriesRow,t), label=name+" · "+t+" · "+(Number.isFinite(value)?fmt.format(value)+u+" · "+changeText(trend):"该期缺数");
        button.style.setProperty("--marker",trend===null?"#98a9b0":trend>0?"#00876d":trend<0?"#b56513":"#466f96");
        button.title=label;button.setAttribute("aria-label",label);button.setAttribute("aria-pressed",String(name===region));
      }
      details.innerHTML='<div class="lf-region">'+safe(region)+'</div><div class="lf-metric">'+safe(metricNames[selected.metric])+'</div><div class="lf-reading"><b>'+(p?fmt.format(p.value):"—")+'</b><i>'+safe(u)+'</i></div><div class="lf-compare">'+(p?(yoy===null?"去年同期数据不足":"同比 "+changeText(yoy)):"该统计期缺数")+'</div>'+history(row,t,u)+'<p class="lf-note">'+(source?'<a href="'+source+'" target="_blank" rel="noopener noreferrer">原始数据 ↗</a>':'')+(row?.s.id?' &nbsp; <a href="#energy/'+encodeURIComponent(row.s.id)+'">完整序列 ↗</a>':'')+'</p>';
      strip.innerHTML=places.map(n=>{
        const row=selected.rows.get(n), p=row?.points.get(t), d=change(row,t), label=!p?"本期缺数":changeText(d);
        const tone=d===null?"#789298":d>0?"#71d9b6":d<0?"#ebaf71":"#a2b5ce";
        const recent=periods.slice(Math.max(0,idx-11),idx+1);
        const vals=recent.map(period=>row?.points.get(period)?.value), known=vals.filter(Number.isFinite);
        const low=Math.min(...known),high=Math.max(...known);
        const spark=vals.map((val,j)=>{
          if(!Number.isFinite(val)) return "";
          const y=high===low?9:15-(val-low)/(high-low)*12,x=3+j*64/Math.max(1,recent.length-1);
          return (j===0||!Number.isFinite(vals[j-1])||ordinal(recent[j])-ordinal(recent[j-1])!==1?" M":" L")+x.toFixed(1)+" "+y.toFixed(1);
        }).join("");
        return '<button type="button" data-province="'+n+'" style="--tone:'+tone+'" aria-pressed="'+(n===region)+'" title="'+safe(n+" · "+(p?fmt.format(p.value)+u:"暂无观测")+" · "+label)+'"><strong>'+n+'</strong><svg class="lf-spark" viewBox="0 0 70 18" preserveAspectRatio="none" aria-hidden="true"><path d="'+spark+'" fill="none" stroke="'+tone+'" stroke-width="1.3"/></svg><small>'+safe(label)+'</small></button>';
      }).join("");
      slider.value=String(idx);slider.setAttribute("aria-valuetext",t);out.textContent=t;
      $(".lf-when").innerHTML='<span>'+safe(periods[0])+' — '+safe(periods.at(-1))+'</span><span>色带显示同比 &nbsp; 绿 ↑ &nbsp; 橙 ↓</span>';
      $(".lf-foot").textContent=[row?.s.sourceName,row?.s.basis].filter(Boolean).join(" · ") || "仅展示来源明确的观测。缺数期留空。";
    }
    function selectGroup(g, preserve) {
      pause();selected=g;
      freq.value=g.frequency;
      const compatible=groups.filter(s=>s.frequency===g.frequency);
      metric.innerHTML=compatible.map(x=>{
        const source=x.rows.values().next().value.s;
        const qualifiers=compatible.filter(other=>other.metric===x.metric&&other.unit===x.unit).length>1;
        const name=metricNames[x.metric]+'（'+x.unit+'）'+(qualifiers?' · '+source.sourceName+' · '+[...x.rows.keys()].join('、'):'');
        return '<option value="'+safe(x.key)+'">'+safe(name)+'</option>';
      }).join("");
      metric.value=g.key;
      if (!selected.rows.has(region)) region=[...selected.rows.keys()][0];
      periods=[...new Set([...selected.rows.values()].flatMap(row=>[...row.points.keys()]))].sort();
      const joint=periods.findLast(t=>[...selected.rows.values()].every(row=>row.points.has(t)));
      idx=preserve && periods.includes(preserve)?periods.indexOf(preserve):periods.indexOf(joint??periods.at(-1));
      slider.max=String(periods.length-1);slider.disabled=play.disabled=periods.length<2;
      draw();
    }
    freq.onchange=()=>{const choices=groups.filter(g=>g.frequency===freq.value);selectGroup(choices.find(g=>g.metric===selected.metric)||choices[0]);};
    metric.onchange=()=>selectGroup(groups.find(g=>g.key===metric.value),periods[idx]);
    function selectRegion(name){region=name;draw();if(typeof onSelect==="function")onSelect(region,selected.rows.get(region)?.s,periods[idx]);}
    strip.onclick=e=>{const b=e.target.closest("[data-province]");if(!b)return;selectRegion(b.dataset.province);strip.querySelector('[data-province="'+region+'"]').focus({preventScroll:true});};
    slider.oninput=()=>{pause();idx=Number(slider.value);draw();};
    play.onclick=()=>{
      if(timer){pause();return;}
      if(idx===periods.length-1)idx=0;
      draw();play.textContent="Ⅱ 暂停";play.setAttribute("aria-pressed","true");
      timer=setInterval(()=>{if(!el.isConnected||idx>=periods.length-1){pause();return;}idx++;draw();if(idx===periods.length-1)pause();},1100);
    };
    cleanup.set(el,pause);
    selectGroup(selected);
    const enableLocations=()=>{
      if (!pic.naturalHeight || Math.abs(pic.naturalWidth/pic.naturalHeight-mapImage.width/mapImage.height)>.008 || pins.childElementCount) return;
      for (const [name,box] of Object.entries(mapImage.labels)) {
        const [x,y,w,h]=box, button=document.createElement("button");
        button.type="button";button.className="lf-local-point";button.dataset.mapRegion=name;
        button.style.left=(100*x/mapImage.width)+"%";button.style.top=(100*y/mapImage.height)+"%";
        button.style.width=(100*w/mapImage.width)+"%";button.style.height=(100*h/mapImage.height)+"%";
        button.onclick=()=>selectRegion(name);
        pins.append(button);
      }
      draw();
    };
    if (pic.complete) enableLocations(); else pic.addEventListener("load",enableLocations,{once:true});
  }
  window.LabMap={render};
})();
