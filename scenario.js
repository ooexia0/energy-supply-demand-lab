(function () {
  'use strict';

  // All parameters are synthetic. Interprovincial exchanges net to zero across the five areas.
  // [area, reference demand, dispatchable supply excluding hydro, hydro, solar, net import]
  const provinces = [
    ['广东', 13600, 10470, 420, 2450, 2760],
    ['广西', 3620, 2955, 870, 720, -180],
    ['云南', 4020, 2430, 4080, 850, -2460],
    ['贵州', 2790, 2840, 500, 610, -240],
    ['海南', 790, 660, 50, 190, 120]
  ];
  const loadShape = [.71,.66,.63,.61,.61,.64,.70,.77,.84,.90,.94,.93,.90,.88,.91,.95,.97,.98,.99,1,.99,.94,.85,.77];
  const sunShape = [0,0,0,0,0,0,.015,.08,.23,.44,.67,.84,.96,1,.91,.73,.48,.23,.055,0,0,0,0,0];
  const hydroShape = [.77,.75,.74,.74,.74,.76,.80,.85,.90,.94,.95,.94,.91,.91,.93,.95,.98,1,1,1,1,.95,.88,.82];
  const otherShape = [.93,.92,.91,.91,.91,.92,.94,.96,.98,.99,1,1,.99,.99,.99,1,1,1,1,1,1,.99,.97,.95];
  // Scheduled projects are components of other supply, not an additional source.
  const projects = { 广东:260, 广西:85, 云南:110, 贵州:75, 海南:25 };
  const heatShape = [.55,.53,.52,.51,.5,.49,.49,.5,.54,.63,.72,.8,.86,.92,.96,1,1,.98,.95,.94,.92,.87,.78,.65];
  const presets = [
    { name:'常规日', heat:0, hydro:100, sun:100, shift:0 },
    { name:'高温少水', heat:8, hydro:75, sun:100, shift:0 },
    { name:'高温少水＋移峰', heat:8, hydro:75, sun:100, shift:6 },
    { name:'午间光伏高出力', heat:0, hydro:100, sun:120, shift:0 }
  ];
  const controls = [
    {key:'heat', name:'高温负荷增幅上限', min:0, max:15, step:1},
    {key:'hydro', name:'水电可用出力系数', min:50, max:120, step:1},
    {key:'sun', name:'光伏可用出力系数', min:30, max:120, step:1},
    {key:'shift', name:'晚峰负荷转移比例', min:0, max:15, step:1}
  ];

  const fmt = n => n.toLocaleString('zh-CN');
  const hour = h => String(h).padStart(2,'0') + ':00';
  const interval = h => hour(h) + '–' + hour(h+1);
  const percent = n => n + '%';
  function calculate(area, scenario) {
    const rows = Array.from({length:24}, (_,h) => ({
      h, base:0, shift:0, demand:0, other:0, deferred:0, hydro:0, solar:0, net:0, supply:0, margin:0
    }));
    const selected = area === '南方五省区' ? provinces : provinces.filter(p => p[0] === area);
    for (const [name,ref,other,hydro,solar,net] of selected) {
      const needs = loadShape.map((v,h) => Math.round(ref*v*(1+scenario.heat/100*heatShape[h])));
      const transfer = needs.slice(18,21).map(v => Math.round(v*scenario.shift/100));
      for (const row of rows) {
        const h = row.h;
        row.base += needs[h];
        if (h >= 12 && h < 15) row.shift += transfer[h-12];
        if (h >= 18 && h < 21) row.shift -= transfer[h-18];
        const deferred = scenario.delay ? Math.round(projects[name]*otherShape[h]) : 0;
        row.deferred += deferred;
        row.other += Math.round(other*otherShape[h])-deferred;
        row.hydro += Math.round(hydro*hydroShape[h]*scenario.hydro/100);
        row.solar += Math.round(solar*sunShape[h]*scenario.sun/100);
        row.net += net;
      }
    }
    for (const row of rows) {
      row.demand = row.base + row.shift;
      row.supply = row.other + row.hydro + row.solar + row.net;
      row.margin = row.supply-row.demand;
    }
    return rows;
  }
  function assess(rows) {
    const lowest=rows.reduce((a,b)=>b.margin<a.margin?b:a);
    const gap=Math.max(0,-lowest.margin);
    const energy=rows.reduce((sum,r)=>sum+Math.max(0,-r.margin),0);
    return {lowest,gap,energy};
  }
  function exportPlan(state,rows) {
    const {lowest,gap,energy}=assess(rows);
    const unshifted=assess(calculate(state.area,{...state,shift:0}));
    const onTime=assess(calculate(state.area,{...state,delay:false}));
    const transfer=rows.reduce((a,r)=>a+Math.max(0,r.shift),0);
    const label=presets.find(p=>controls.every(c=>p[c.key]===state[c.key]))?.name || '自定义情景';
    return [
      '# 典型日供需情景测算',
      '分析范围：'+state.area+'。情景：'+label+'。数据性质：合成示例，省区名称仅用于区分参数组，数值不对应真实运行数据。',
      '## 当前方案',
      ...controls.map(c=>'- '+c.name+'：'+percent(state[c.key])),
      '- 新增电源投产安排：'+(state.delay?'延期，当日不可用':'按期，当日可用')+'。',
      '## 测算结果',
      '最紧时段为'+interval(lowest.h)+'，平衡裕度为'+fmt(lowest.margin)+'万千瓦。最大功率缺口为'+fmt(gap)+'万千瓦，日缺电量为'+fmt(energy)+'万千瓦时。',
      '## 移峰前后对照',
      '同一气象、出力和投产安排下，未移峰时最大功率缺口为'+fmt(unshifted.gap)+'万千瓦，日缺电量为'+fmt(unshifted.energy)+'万千瓦时。当前方案移峰电量为'+fmt(transfer)+'万千瓦时，最大功率缺口为'+fmt(gap)+'万千瓦，日缺电量为'+fmt(energy)+'万千瓦时。',
      '## 工程进度影响',
      '其余条件相同时，按期投产的最大功率缺口为'+fmt(onTime.gap)+'万千瓦，日缺电量为'+fmt(onTime.energy)+'万千瓦时。当前方案最紧小时因延期扣减出力'+fmt(lowest.deferred)+'万千瓦。',
      '## 计算口径',
      '计算步长为1小时。平衡裕度＝其他可用电源＋水电＋光伏＋省间净受入－用电负荷。延期项目的逐时可用出力仅从其他电源中扣减一次。五省区汇总时，区内交换相抵，区外净交换设为零。',
      '最大缺口取逐小时缺口最大值，日缺电量取各小时缺口乘以1小时后合计。最紧时段取最低裕度首次出现的小时。晚峰移出的电量在12—15时等量转入。未计备用需求、网架约束和响应失败。',
      '## 逐小时结果',
      '| 时段 | 用电负荷（万千瓦） | 可用供应（万千瓦） | 延期已扣减（万千瓦） | 平衡裕度（万千瓦） |',
      '| --- | ---: | ---: | ---: | ---: |',
      ...rows.map(r=>'| '+interval(r.h)+' | '+r.demand+' | '+r.supply+' | '+r.deferred+' | '+r.margin+' |')
    ].join('\n\n').replace(/\|\n\n\|/g,'|\n|').replace(/%\n\n- /g,'%\n- ')+'\n';
  }

  function niceStep(target) {
    const magnitude = Math.pow(10, Math.floor(Math.log10(target || 1)));
    return [1,2,2.5,5,10].find(v => v*magnitude >= target)*magnitude;
  }
  function chart(rows, bars) {
    const w=720, h=bars?137:228, left=60, right=18, top=19, bottom=29;
    const inner=w-left-right;
    const shifted=rows.some(r=>r.shift!==0);
    const vals=bars?rows.map(r=>r.margin):rows.flatMap(r=>[r.supply,r.demand,r.base]);
    const min=bars?Math.min(0,...vals):Math.min(...vals);
    const max=bars?Math.max(0,...vals):Math.max(...vals);
    const step=niceStep((max-min)/(bars?3:4));
    const lo=Math.floor(min/step)*step;
    const hi=Math.max(lo+step,Math.ceil(max/step)*step);
    const y=v=>top+(hi-v)/(hi-lo)*(h-top-bottom);
    const x=i=>left+inner*(i+.5)/24;
    const grid=[];
    for(let v=lo;v<=hi;v+=step) {
      grid.push('<line x1="'+left+'" x2="'+(w-right)+'" y1="'+y(v)+'" y2="'+y(v)+'" stroke="'+(v===0&&bars?'#698981':'#e5ebe7')+'" stroke-dasharray="'+(v===0&&bars?'none':'3 5')+'"/><text x="'+(left-9)+'" y="'+(y(v)+4)+'" text-anchor="end">'+fmt(v)+'</text>');
    }
    const ticks=[0,4,8,12,16,20,23].map(i=>'<text x="'+x(i)+'" y="'+(h-6)+'" text-anchor="middle">'+String(i).padStart(2,'0')+'时</text>').join('');
    const renderLine=(key,stroke,dash)=>'<polyline fill="none" stroke="'+stroke+'" stroke-width="3.1" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="'+dash+'" points="'+rows.map((r,i)=>x(i).toFixed(1)+','+y(r[key]).toFixed(1)).join(' ')+'"/>';
    const marks=bars?rows.map((r,i)=>{
      const v=r.margin;
      return '<rect x="'+(x(i)-inner/24*.32)+'" width="'+(inner/24*.64)+'" y="'+Math.min(y(0),y(v))+'" height="'+Math.abs(y(v)-y(0))+'" rx="2" fill="'+(v<0?'#a24f2e':'#408677')+'"><title>'+interval(i)+'　平衡裕度 '+fmt(v)+' 万千瓦</title></rect>';
    }).join(''):(shifted?renderLine('base','#7b8980','2 6'):'')+renderLine('supply','#087e73','none')+renderLine('demand','#ad6924','7 5');
    const label=bars?'逐小时供需平衡裕度，零线以下为供给缺口':'示例典型日可用供应与用电负荷曲线';
    return '<svg class="sx-plot" role="img" aria-label="'+label+'" viewBox="0 0 '+w+' '+h+'"><title>'+label+'</title>'+grid.join('')+ticks+marks+'</svg>';
  }

  const styles = `
  .sx{color:var(--ink,#102b2c);font-family:inherit;line-height:1.55;min-width:0}
  .sx *{box-sizing:border-box}.sx h2,.sx h3,.sx p{margin:0}.sx button,.sx select,.sx input{font:inherit}
  .sx-top{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:15px;margin:0 0 16px}
  .sx-presets{display:flex;align-items:center;flex-wrap:wrap;gap:5px}
  .sx-presets button{border:1px solid #ccd9d3;background:#fff;color:#405c55;font-size:13px;padding:7px 12px;border-radius:7px;cursor:pointer;white-space:nowrap}
  .sx-presets button[aria-pressed=true]{background:var(--teal,#087c71);border-color:var(--teal,#087c71);color:white}
  .sx button:focus-visible,.sx select:focus-visible,.sx input:focus-visible,.sx summary:focus-visible{outline:3px solid #a17424;outline-offset:3px}
  .sx-area{display:flex;align-items:center;gap:8px;font-size:13px;font-weight:600;color:#496158}
  .sx select{border:1px solid #c6d5cf;border-radius:7px;background:#fff;padding:7px 22px 7px 10px;color:#193d35}
  .sx-layout{display:grid;grid-template-columns:minmax(174px,.7fr) minmax(0,2.1fr);gap:16px;align-items:start}
  .sx-panel,.sx-figure,.sx-detail{border:1px solid var(--line,#dbe4df);border-radius:13px;background:#fff;min-width:0}
  .sx-panel,.sx-figure{padding:clamp(14px,2vw,24px)}
  .sx-panel h3,.sx-figure h3{font-size:16px;font-weight:700;color:var(--ink,#102b2c)}
  .sx-panel{background:#f6f8f4}
  .sx-param{display:block;margin-top:20px}.sx-param>span{display:flex;align-items:baseline;justify-content:space-between;gap:6px;font-size:13px;color:#344e45}
  .sx-param output{color:var(--teal,#087c71);font-weight:700;font-size:15px;font-variant-numeric:tabular-nums}
  .sx-param input{display:block;width:100%;accent-color:var(--teal,#087c71);height:22px;margin:5px 0 0;cursor:pointer}
  .sx-limits{display:flex;justify-content:space-between;font:11px/1.4 "Segoe UI",sans-serif;font-variant-numeric:tabular-nums;color:#586f64}
  .sx-hint{color:var(--muted,#536d67);font-size:12px;margin-top:18px!important;padding-top:14px;border-top:1px solid var(--line,#dbe4df)}
  .sx-project{display:flex;align-items:center;gap:7px;margin-top:18px;color:#254b3c;font-size:13px;font-weight:650}.sx-project input{width:16px;height:16px;margin:0;accent-color:var(--teal,#087c71)}.sx-projectnote{grid-column:1/-1;margin:5px 0 0!important;font-size:12px;line-height:1.6;color:#536d61}
  .sx-footer{display:flex;gap:12px;align-items:center;justify-content:space-between;margin-top:13px;flex-wrap:wrap}.sx-export{background:#fff;color:#135d52;border:1px solid #9fbcb0;border-radius:7px;cursor:pointer;padding:6px 12px;font-size:13px!important;white-space:nowrap}.sx-export:hover{background:#f0f6f2}
  .sx-kpis{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));margin:0 0 16px;border:1px solid var(--line,#dbe4df);border-radius:13px;background:#fff}
  .sx-kpi{padding:14px 18px}.sx-kpi+.sx-kpi{border-left:1px solid var(--line,#dbe4df)}
  .sx-kpi span{display:block;color:var(--muted,#536d67);font-size:12px}.sx-kpi strong{font-family:"Segoe UI",Arial,sans-serif;font-variant-numeric:tabular-nums;font-size:clamp(19px,2.1vw,30px);line-height:1.45;letter-spacing:-.035em;color:var(--ink,#102b2c);font-variant-numeric:tabular-nums}
  .sx-kpi small{font-size:11px;color:#566a60;margin-left:4px;white-space:nowrap}.sx-kpi:last-child strong{font-size:clamp(15px,1.55vw,21px);letter-spacing:-.05em}
  .sx-charthead,.sx-subhead{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
  .sx-legend{display:flex;flex-wrap:wrap;align-items:center;gap:10px;color:#526c60;font-size:11px}.sx-legend span{white-space:nowrap}.sx-legend i{display:inline-block;width:18px;border-top:2px solid #087e73;vertical-align:middle;margin-right:4px}
  .sx-legend span+span i{border-color:#ad6924;border-top-style:dashed}.sx-legend span:nth-child(3) i{border-color:#7b8980;border-top-style:dotted}.sx-legend [hidden]{display:none}
  .sx-unit{display:block;font-size:11px;color:#5d7268;margin-top:10px}
  .sx-plot{display:block;width:100%;height:auto;overflow:visible}.sx-plot text{font:13px "Segoe UI",sans-serif;font-variant-numeric:tabular-nums;fill:#53665c}
  .sx-subhead{border-top:1px solid var(--line,#dbe4df);margin-top:12px;padding-top:16px}
  .sx-subhead small{font-size:11px;color:#586d62}.sx-explain{font-size:13px;color:#304f42;background:#eef5ef;border-radius:7px;padding:10px 12px;margin-top:10px!important}
  .sx-detail{margin-top:14px;padding:0 16px}.sx-detail summary{padding:12px 0;cursor:pointer;font-weight:650;font-size:13px;list-style:revert}
  .sx-detail p{font-size:13px;color:#435d50;line-height:1.75;margin-bottom:10px}
  .sx-tablewrap{overflow:auto;max-height:380px;margin-bottom:14px}
  .sx .sx-table{width:100%;min-width:760px;border-collapse:collapse;font-size:12px;color:#2e4a3e;font-variant-numeric:tabular-nums}
  .sx .sx-table th,.sx .sx-table td{padding:7px 8px;text-align:right;border-bottom:1px solid #e2eae3;white-space:nowrap}
  .sx .sx-table th{position:sticky;top:0;background:#edf3ed;font-weight:600}.sx .sx-table th:first-child,.sx .sx-table td:first-child{text-align:left}
  .sx-neg{color:#934521;font-weight:600}.sx .sx-sample{font-size:12px;color:#596c62;margin:10px 0 0}
  @media(max-width:760px){.sx-layout{grid-template-columns:1fr}.sx-panel{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));column-gap:18px}.sx-panel h3,.sx-panel .sx-hint{grid-column:1/-1}.sx-param{margin-top:11px}.sx-kpi{padding:10px}.sx-plot text{font-size:15px}}
  @media(max-width:460px){.sx-kpi{padding:8px 7px}.sx-kpi small{display:block;margin-left:0}.sx-kpi span{font-size:11px}.sx-kpi:last-child strong{font-size:13px}.sx-figure{padding:12px 8px}.sx-panel{padding:13px}.sx-plot text{font-size:17px}.sx-charthead h3,.sx-subhead h3{font-size:14px}}
  `;

  function render(container) {
    const state={area:'南方五省区',delay:false,...presets[0]};
    container.innerHTML = `<style>${styles}</style><section class="sx" aria-label="典型日供需平衡情景实验">
      <div class="sx-top"><div class="sx-presets" role="group" aria-label="情景预设">${presets.map((p,i)=>'<button type="button" data-sx-preset="'+i+'" aria-pressed="false">'+p.name+'</button>').join('')}</div>
      <label class="sx-area">分析范围 <select>${['南方五省区',...provinces.map(p=>p[0])].map(area=>'<option>'+area+'</option>').join('')}</select></label></div>
      <div class="sx-kpis" aria-live="polite"></div>
      <div class="sx-layout"><div class="sx-panel"><h3>情景参数</h3>
        ${controls.map(c=>'<label class="sx-param"><span>'+c.name+'<output></output></span><input type="range" aria-label="'+c.name+'" data-sx-param="'+c.key+'" min="'+c.min+'" max="'+c.max+'" step="'+c.step+'" value="'+state[c.key]+'"><small class="sx-limits"><span>'+percent(c.min)+'</span><span>'+percent(c.max)+'</span></small></label>').join('')}
        <label class="sx-project"><input type="checkbox" data-sx-delay>新增电源投产延期</label><p class="sx-projectnote" data-sx-project-note></p>
        <p class="sx-hint">移峰将18—21时的部分负荷等量移至12—15时，保持全天用电量不变。</p></div>
        <div class="sx-figure"><div class="sx-charthead"><h3>典型日供需曲线</h3><div class="sx-legend"><span><i></i>可用供应</span><span><i></i>用电负荷</span><span data-sx-before hidden><i></i>移峰前负荷</span></div></div><span class="sx-unit">合成示例 · 万千瓦</span><div data-sx-lines></div>
        <div class="sx-subhead"><h3>逐小时平衡裕度</h3><small>正值为富余，负值为缺口</small></div><span class="sx-unit">万千瓦</span><div data-sx-bars></div><p class="sx-explain"></p></div></div>
      <details class="sx-detail"><summary>查看测算方法与逐小时数据</summary>
        <p>各省区使用设定的典型日负荷和电源曲线。高温负荷增幅随时段变化，午后达到设定上限。水电、光伏系数相对常规日取值。可用供应等于其他可用电源、水电、光伏和省间净受入之和，净送出取负值。五省区逐时汇总后，区内交换相抵，示例设区外净交换为零。</p>
        <p>每省区设一个独立的示例新增电源项目。按期投产时，其逐时可用出力已计入其他可用电源。选中延期后，从该项逐小时扣除项目出力，表内“延期已扣”仅供核对。五省区视图同时模拟五个项目延期。</p>
        <p>平衡裕度等于可用供应减去用电负荷。最大功率缺口取各小时缺口的最大值。日缺电量为各小时功率缺口乘以1小时后相加，富余时段不抵扣缺额。最紧时段取裕度最低的首个小时。测算未计备用需求、网架约束及资源响应失败。</p>
        <div class="sx-tablewrap" tabindex="0" role="region" aria-label="逐小时测算数据，单位万千瓦"><table class="sx-table"><thead><tr>
        ${['时段','移峰前负荷','负荷转入／转出','用电负荷','其他电源','延期已扣','水电','光伏','净受入','可用供应','平衡裕度'].map(t=>'<th scope="col">'+t+'</th>').join('')}</tr></thead><tbody></tbody></table></div></details>
      <div class="sx-footer"><p class="sx-sample">各省区参数与曲线均为合成示例，用于说明供需平衡、工程延期与移峰测算方法。</p><button type="button" class="sx-export">导出当前方案（Markdown）</button></div></section>`;
    const q=sel=>container.querySelector(sel);
    const sliders=Array.from(container.querySelectorAll('[data-sx-param]'));
    const buttons=Array.from(container.querySelectorAll('[data-sx-preset]'));
    const detail=q('details');
    let rows;
    function fillTable() {
      q('tbody').innerHTML = rows.map(r=>'<tr><td>'+interval(r.h)+'</td>'+['base','shift','demand','other','deferred','hydro','solar','net','supply','margin'].map(k=>'<td'+(k==='margin'&&r[k]<0?' class="sx-neg"':'')+'>'+(k==='shift'&&r[k]>0?'+':'')+fmt(r[k])+'</td>').join('')+'</tr>').join('');
    }
    function update() {
      rows=calculate(state.area,state);
      const {lowest,gap,energy:shortfall}=assess(rows);
      const transfer=rows.reduce((tot,r)=>tot+Math.max(0,r.shift),0);
      buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(controls.every(c=>presets[i][c.key]===state[c.key]))));
      sliders.forEach(input=>{
        const key=input.dataset.sxParam;
        input.value=state[key];
        input.closest('label').querySelector('output').textContent=percent(state[key]);
        input.setAttribute('aria-valuetext',percent(state[key]));
      });
      const stats=[['最大功率缺口',fmt(Math.max(0,-lowest.margin)),'万千瓦'],['日缺电量',fmt(shortfall),'万千瓦时'],['最紧时段',interval(lowest.h),'']];
      q('.sx-kpis').innerHTML=stats.map(s=>'<div class="sx-kpi"><span>'+s[0]+'</span><strong>'+s[1]+'</strong><small>'+s[2]+'</small></div>').join('');
      q('[data-sx-lines]').innerHTML=chart(rows,false);
      q('[data-sx-bars]').innerHTML=chart(rows,true);
      q('[data-sx-before]').hidden=!transfer;
      const planned=state.area==='南方五省区'?Object.values(projects).reduce((a,v)=>a+v,0):projects[state.area];
      q('[data-sx-project-note]').textContent=(state.area==='南方五省区'?'五个示例项目合计':'本省区示例项目')+'最大可用出力'+fmt(planned)+'万千瓦。'+(state.delay?'已扣减各小时出力。':'按期投产，已计入可用供应。');
      const balance = lowest.margin<0?'供给缺口为'+fmt(-lowest.margin)+'万千瓦':'仍有'+fmt(lowest.margin)+'万千瓦供给裕度';
      let comparison;
      if(transfer) {
        const before=Math.max(0,...rows.map(r=>r.base-r.supply));
        const difference=before-Math.max(0,-lowest.margin);
        const outcome=difference===0?'最大功率缺口持平':'最大功率缺口'+(difference>0?'减少':'增加')+fmt(Math.abs(difference))+'万千瓦';
        comparison='将'+fmt(transfer)+'万千瓦时从晚峰移至午间后，与相同条件下未移峰相比，'+outcome+'。';
      }else{
        const normal=calculate(state.area,{...presets[0],delay:state.delay});
        const normalMargin=Math.min(...normal.map(r=>r.margin));
        const difference=lowest.margin-normalMargin;
        comparison=difference===0?'当前未转移晚峰负荷。':'与常规日相比，最低平衡裕度'+(difference>0?'增加':'减少')+fmt(Math.abs(difference))+'万千瓦，当前未转移晚峰负荷。';
      }
      let progress='';
      if(state.delay){
        const onTime=assess(calculate(state.area,{...state,delay:false}));
        const added=gap-onTime.gap;
        progress='投产延期使最紧时段可用供应减少'+fmt(lowest.deferred)+'万千瓦，全天最大功率缺口'+(added?'较按期投产增加'+fmt(added)+'万千瓦':'与按期投产时持平')+'。';
      }
      q('.sx-explain').textContent=state.area+'在'+interval(lowest.h)+'供需最紧，'+balance+'。'+comparison+progress;
      if(detail.open) fillTable();
    }
    q('select').addEventListener('change',e=>{state.area=e.target.value;update();});
    q('[data-sx-delay]').addEventListener('change',e=>{state.delay=e.target.checked;update();});
    q('.sx-export').addEventListener('click',()=>{
      const url=URL.createObjectURL(new Blob([exportPlan(state,rows)],{type:'text/markdown;charset=utf-8'}));
      const link=document.createElement('a');
      link.href=url;
      link.download='供需情景_'+state.area+'_'+(state.delay?'投产延期':'按期投产')+'.md';
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
    });
    sliders.forEach(input=>input.addEventListener('input',()=>{state[input.dataset.sxParam]=Number(input.value);update();}));
    buttons.forEach((btn,i)=>btn.addEventListener('click',()=>{Object.assign(state,presets[i]);update();}));
    detail.addEventListener('toggle',()=>{if(detail.open)fillTable();});
    update();
  }
  window.LabScenario={render};
})();
