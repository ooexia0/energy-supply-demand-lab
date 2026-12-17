// Loaded only for the data-center topic; no input is persisted.
(() => {
'use strict';
const esc=value=>String(value??"").replace(/[&<>"']/g,(c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])));const fmt=(value,digits=1)=>Number(value).toLocaleString("zh-CN",{maximumFractionDigits:digits,minimumFractionDigits:digits});
function parkPowerEstimate(input, onError = () => {}) {
  // Omitted schedule = the original full ordinary year. Blank form fields are null, not defaults.
  const {basis, itMW, util, occupancy, pue, year = 2026, startYear = year, startMonth = 1,
    maintenanceMonth = 'auto', maintenanceHours = 0, stockPct = 0, migrationPct = 0,
    gridPct = 100, typicalAt, baseMW} = input || {};
  const fail = message => { onError(message); return null; };
  const integer = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
  const percent = n => Number.isFinite(n) && n >= 0 && n <= 100;
  if (!['it','meter'].includes(basis) || !Number.isFinite(itMW) || itMW < 0 ||
      !percent(util) || !percent(occupancy) || !Number.isFinite(pue) || pue < 1)
    return fail('请核对容量、负载率、上架率和 PUE。');
  if (![year,startYear].every(y => integer(y, 1900, 2200)) || !integer(startMonth, 1, 12))
    return fail('请填写测算年、投产年（1900—2200 年）和投产月。');
  if (![stockPct,migrationPct,gridPct].every(percent) || stockPct + migrationPct > 100)
    return fail('请填写 0—100% 的占比。已计入基数和区内迁移的份额不得重叠，合计不得超过 100%。');
  if ((maintenanceMonth !== 'auto' && !integer(maintenanceMonth, 1, 12)) || !integer(maintenanceHours, 0, 8784))
    return fail('请核对检修起始月和停运小时数（非负整数，无检修请填 0）。');

  const first = startYear < year ? 1 : startYear === year ? startMonth : 13;
  const stopFrom = maintenanceMonth === 'auto' ? first : maintenanceMonth;
  if (maintenanceHours && (stopFrom < first || first > 12)) return fail('只能在测算年已投产的月份安排检修。');
  const ratedMW = itMW * occupancy / 100 * (basis === 'it' ? pue : 1);
  if (!Number.isFinite(ratedMW * 8784)) return fail('输入容量超出可核算范围。');
  const netShare = (100 - (stockPct + migrationPct)) / 100;
  const gridShare = gridPct / 100;
  // All energy fields use 亿千瓦时. Only time is prorated; an active month's peak is not.
  function totals(hours, operatingHours, maintenanceHours) {
    const runningMW = operatingHours ? ratedMW * util / 100 : 0;
    const maxMW = runningMW ? ratedMW : 0;
    const energy = runningMW * operatingHours / 1e5;
    const net = energy * netShare, grid = energy * gridShare, netGrid = net * gridShare;
    return {hours, operatingHours, maintenanceHours, energy, equipment:energy / pue,
      stock:energy * stockPct / 100, migration:energy * migrationPct / 100,
      grid, selfSupply:energy - grid, net, netGrid, netSelf:net - netGrid,
      meanMW:runningMW * operatingHours / hours, runningMW, estimatedPeak:Math.min(maxMW, runningMW * 1.08),
      maxMW, netGridMaxMW:maxMW * netShare * gridShare};
  }
  let left = maintenanceHours;
  const months = Array.from({length:12}, (_, i) => {
    const month = i + 1;
    // UTC calendar arithmetic avoids local daylight-saving offsets; all dates denote Beijing civil time.
    const hours = new Date(Date.UTC(year, month, 0)).getUTCDate() * 24;
    const down = month >= stopFrom ? Math.min(hours, left) : 0;
    left -= down;
    return {month, period:`${year}-${String(month).padStart(2,'0')}`,
      ...totals(hours, month < first ? 0 : hours - down, down)};
  });
  if (left) return fail(`检修自 ${stopFrom} 月初至年末最多 ${maintenanceHours - left} 小时，请核对时长。`);
  const sum = field => months.reduce((s, m) => s + m[field], 0);
  const annual = totals(sum('hours'), sum('operatingHours'), maintenanceHours);

  // A single aligned point, never a sum of independent maxima. Missing baseline is not zero.
  let typical = null;
  if (Number.isFinite(baseMW) && baseMW >= 0 && typeof typicalAt === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(typicalAt)) {
    const time = new Date(typicalAt + 'Z');
    if (time.getUTCFullYear() === year && time.toISOString().slice(0,16) === typicalAt) {
      const m = months[time.getUTCMonth()];
      const online = m.month >= first && (time.getUTCDate() - 1) * 24 + time.getUTCHours() >= m.maintenanceHours;
      const incrementMW = online ? m.runningMW * netShare * gridShare : 0;
      typical = {online, incrementMW, afterMW:baseMW + incrementMW};
    }
  }
  return {...annual, annual:annual.energy, months, typical};
}
function aidcTool(host,topic,r) {
  const presets = [
    {id:'shaoguan',label:'韶关集群扩容假设',note:'约20万标准机架 · 混合液冷',itMW:420,util:68,pue:1.22,greenPct:80,flexPct:12},
    {id:'west',label:'西部零碳枢纽基地',note:'中卫/庆阳/和林格尔吉瓦级',itMW:1000,util:80,pue:1.15,greenPct:85,flexPct:20},
    {id:'cluster10k',label:'单体万卡级智算园区',note:'百兆瓦高密全液冷训练集群',itMW:120,util:84,pue:1.16,greenPct:80,flexPct:15},
    {id:'national',label:'全国新增容量试算',note:'假设新增 IT 容量 13.2 GW',itMW:13200,util:71,pue:1.24,greenPct:80,flexPct:15},
    {id:'example',label:'复算 100 MW 全年示例',note:'上架率 80% · 负载率 60% · PUE 1.25',itMW:100,occupancy:80,util:60,pue:1.25,greenPct:80,flexPct:15}
  ];
  const defaults = {basis:'it', occupancy:100, year:2026, startYear:2026, startMonth:1, maintenanceMonth:'auto',
    maintenanceHours:0, stockPct:0, migrationPct:0, gridPct:100, typicalAt:'', baseMW:null};
  const state = {...defaults, ...presets[0]};
  const slider = (key,label,min,max,step,unit,digits=0) => `<label class="hs-field" for="park-${key}"><span>${label}<output data-out="${key}" for="park-${key}"></output><small>${unit}</small></span><input id="park-${key}" type="range" data-key="${key}" min="${min}" max="${max}" step="${step}" data-digits="${digits}"></label>`;
  const number = (key,label,min=0,max=100) => `<label>${label}<input type="number" data-key="${key}" min="${min}" max="${max}" step="${key.endsWith('Pct')?'any':1}" required></label>`;
  const monthOptions = Array.from({length:12},(_,i)=>`<option value="${i+1}">${i+1} 月</option>`).join('');
  host.innerHTML = `<div class="park-schedule">
    <div class="hs-tool-grid">
      <div class="hs-tool-inputs">
        <div class="hs-presets" role="group" aria-label="典型算力园区情景（切换时重置全部参数）">${presets.map(p=>`<button type="button" data-preset="${p.id}"><strong>${esc(p.label)}</strong><span>${esc(p.note)}</span></button>`).join('')}</div>
        <label class="hs-capacity-type">输入容量口径 <select data-capacity-basis data-key="basis"><option value="it">IT 设备额定容量</option><option value="meter">园区进线总表容量</option></select></label>
        ${slider('itMW','设计容量',0,15000,10,'MW')}
        ${slider('occupancy','投产后上架率（容量占比）',0,100,1,'%')}
        ${slider('util','运行期间平均负载率',0,100,1,'%')}
        ${slider('pue','园区综合电能利用效率（PUE）',1.08,1.52,.01,'倍',2)}
        <h3>投产与检修</h3>
        <div class="park-fields">
          ${number('year','测算年',1900,2200)}${number('startYear','投产年',1900,2200)}
          <label>投产月（月初）<select data-key="startMonth">${monthOptions}</select></label>
          <label>检修起始月<select data-key="maintenanceMonth"><option value="auto">首个运行月</option>${monthOptions}</select></label>
          ${number('maintenanceHours','停运检修（小时）',0,8784)}
        </div>
        <p class="park-note">检修从所选月初连续停运，可跨月，不跨年。无检修填 0。手动填写数值或时刻后，数据检索助手仅作本地检索，刷新后可重新连接。</p>
        <h3>用电增量与供电方式</h3>
        <div class="park-fields">${number('stockPct','已计入基数（%）')}${number('migrationPct','区内迁移（%）')}${number('gridPct','网供占比（%）')}</div>
        <p class="park-note">前两项均占园区总用电，只扣除未重复计入、原址同期等量退出的区内迁移。区外迁入不扣。自备供电为网供以外的部分。</p>
        <details class="hs-params" open><summary>绿电目标与柔性调节参数</summary>
          ${slider('greenPct','新建枢纽绿电消费比例目标',30,100,5,'%')}
          ${slider('flexPct','可错峰或迁移的批处理负荷占比',0,35,1,'%')}
        </details>
      </div>
      <div class="hs-tool-out">
        <div data-park-summary aria-live="polite"></div>
        <div data-park-charts></div>
        <h3>同一时刻区域网供负荷试算（选填）</h3>
        <div class="park-fields park-point">
          <label>典型时刻（北京时间）<input type="datetime-local" data-key="typicalAt"></label>
          <label>同时刻网供基数（MW）<input type="number" data-key="baseMW" min="0" step="any" placeholder="不含净新增负荷"></label>
        </div>
        <p class="park-note" data-park-point aria-live="polite"></p>
        <div data-park-reference></div>
      </div>
    </div>
    <div class="park-sheet">
      <div class="park-heading"><h3>逐月用电量与负荷边界</h3><button type="button" data-park-export>导出月表 CSV</button></div>
      <p class="park-note">电量单位：亿千瓦时；负荷单位：MW。按未取整值汇总。负荷上限按已投运容量折算，不能视为系统最高负荷。</p>
      <div class="park-scroll" tabindex="0" role="region" aria-label="园区逐月试算表，可左右滚动" data-park-months></div>
    </div>
    <details class="hs-params"><summary>核算公式、边界与原始资料</summary>
      <p class="park-note">园区用电量＝设计容量（MW）× 上架率 × 运行负载率 × 运行小时 ÷ 10⁵；仅输入 IT 容量时再乘 PUE。进线总表容量须含辅助用电和自备供电对应的负荷。输入已投运容量时，上架率设为 100%。按自然月计时，全年平均负荷包含投产前及停运期的零负荷。</p>
      <p class="park-note">假设投产后上架率、负载率、PUE 和供电结构不变，停运期间不耗电。净新增＝总用电量扣除已计入基数与区内等量迁移部分；网供占比对各部分电量与同时负荷一并适用。若原址退出不同步、自备电源出力变化或分批投产，应分阶段另算。</p>
      <p class="park-note">试算不替代实际接入、供电保障或调节能力核查。参数仅在本页计算，切换预设会重置全部输入。<a href="#load/dc">对照算力负荷曲线 →</a> · <a href="#demand/cn">对照分省用电与规上发电 →</a></p>
    </details>
  </div>`;
  const find = sel => host.querySelector(sel);
  const summary = find('[data-park-summary]'), charts = find('[data-park-charts]'), table = find('[data-park-months]');
  const point = find('[data-park-point]'), reference = find('[data-park-reference]'), download = find('[data-park-export]');
  const fields = host.querySelectorAll('[data-key]'), buttons = host.querySelectorAll('[data-preset]');
  const formats = [0,1,2,3,4].map(d=>new Intl.NumberFormat('zh-CN',{minimumFractionDigits:d,maximumFractionDigits:d}));
  const show = (n, digits=2) => n > 0 && n < 10 ** -digits ? '&lt;' + (10 ** -digits).toFixed(digits) : formats[digits].format(n);
  const kpi = (label,n,detail) => `<div><span>${label}</span><strong>${show(n)}<small>亿千瓦时</small></strong><em>${detail}</em></div>`;
  function chart(months,title,unit,gross,increment) {
    const max = Math.max(...months.map(m => m[gross]));
    const height = v => max ? v / max * 100 : 0;
    return `<figure class="park-compare"><figcaption>${title}<span>0 至 ${show(max)} ${unit}</span></figcaption>
      <div class="park-columns">${months.map(m => `<div title="${m.period}　园区 ${show(m[gross],3)}，净新增网供 ${show(m[increment],3)} ${unit}"><div><i style="height:${height(m[gross])}%"></i><i style="height:${height(m[increment])}%"></i></div><span>${m.month}</span></div>`).join('')}</div></figure>`;
  }
  function referenceBars(a) {
    const green = a.annual * state.greenPct / 100, flex = a.runningMW * state.flexPct / 100;
    const saved = a.equipment * 1.42 - a.annual;
    const refs = (topic.model.references || []).filter(x=>Number.isFinite(x.value));
    const scale = Math.max(a.annual, ...refs.map(x=>x.value)) || 1;
    const bar = (label,v,cls) => `<div class="hs-bar ${cls}"><span>${label}</span><div><i style="width:${v/scale*100}%"></i></div><b>${show(v)}</b></div>`;
    return `<h3>绿电与可调节负荷</h3><p class="park-note">按绿电占比 ${state.greenPct}% 计，当年需绿电 <b>${show(green)}</b> 亿千瓦时，按风光年利用 1,800 小时折合装机 ${show(green*1e5/1800,1)} MW，不代表逐时保障能力。按运行均值的 ${state.flexPct}% 计，可错峰负荷约 ${show(flex,1)} MW。</p>
      <p class="park-note">${state.basis==='meter'?'进线总表口径：不再乘 PUE，仅用其拆分 IT 和辅助用电。':'IT 容量口径：乘 PUE 折算园区总用电。'}相同 IT 用电量下，较 PUE 1.42 方案${saved>=0?'少用':'多用'} ${show(Math.abs(saved))} 亿千瓦时。</p>
      <div class="hs-bars">${bar('园区当年用电量',a.annual,'coal')}${bar('其中：绿电需求',green,'gas')}${refs.map(x=>bar(esc(x.label)+r('['+x.src+']'),x.value,'ref')).join('')}</div>
      <p class="park-note">单位：亿千瓦时。参照资料按原统计期和范围列示，仅作量级对照。园区试算并非互联网数据服务行业统计。</p>`;
  }
  const columns = [['hours','日历小时'],['maintenanceHours','检修小时'],['operatingHours','运行小时'],
    ['energy','园区用电'],['grid','网供'],['selfSupply','自备'],['stock','已在基数'],['migration','区内迁移'],
    ['net','净新增'],['netGrid','净增网供'],['netSelf','净增自备'],['meanMW','期内平均负荷'],['runningMW','运行均值'],
    ['estimatedPeak','园区峰值试算'],['maxMW','园区负荷上限'],['netGridMaxMW','净增网供上限']];
  const unit = key => key.endsWith('Hours') || key === 'hours' ? '' : key.endsWith('MW') || key==='estimatedPeak' ? 'MW' : '亿千瓦时';
  function row(m) {
    return `<tr><th scope="row">${m.period}</th>${columns.map(([key])=>`<td>${show(m[key],unit(key)==='亿千瓦时'?4:unit(key)?2:0)}</td>`).join('')}</tr>`;
  }
  let rows = [];
  download.addEventListener('click', () => {
    if (!rows.length) return;
    const params = {'容量口径':state.basis==='it'?'IT':'进线总表','设计容量(MW)':state.itMW,'上架率(%)':state.occupancy,
      '运行负载率(%)':state.util,PUE:state.pue,'投产年':state.startYear,'投产月':state.startMonth,
      '检修起始月':state.maintenanceMonth==='auto'?'首个运行月':state.maintenanceMonth,'年检修小时':state.maintenanceHours,
      '已在基数(%)':state.stockPct,'区内迁移(%)':state.migrationPct,'网供(%)':state.gridPct,'绿电目标(%)':state.greenPct,'可错峰(%)':state.flexPct};
    const header = ['核算期（情景试算）',...columns.map(([k,t])=>unit(k)?`${t}(${unit(k)})`:t),...Object.keys(params)];
    const csv = [header,...rows.map(m=>[m.period,...columns.map(([k])=>Number(m[k].toFixed(10))),...Object.values(params)])]
      .map(line=>line.join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['\uFEFF',csv], {type:'text/csv;charset=utf-8'}));
    const link = document.createElement('a'); link.href = url; link.download = `算力园区-${state.year}-逐月试算.csv`;
    document.body.append(link); link.click(); link.remove(); setTimeout(()=>URL.revokeObjectURL(url),1000);
  });
  function update() {
    fields.forEach(f=>{
      if (f.type==='range') find(`[data-out="${f.dataset.key}"]`).textContent=fmt(state[f.dataset.key],Number(f.dataset.digits));
    });
    const a = parkPowerEstimate(state, msg=>{summary.textContent=msg;});
    download.disabled = !a;
    if (!a) {
      rows=[]; charts.innerHTML=table.innerHTML=point.innerHTML=reference.innerHTML=''; return;
    }
    summary.innerHTML = `<div class="hs-kpis">
      ${kpi(state.year+' 年园区用电',a.annual,`网供 ${show(a.grid)} · 自备 ${show(a.selfSupply)}`)}
      ${kpi('区域净新增用电',a.net,`已在基数 ${show(a.stock)} · 区内迁移 ${show(a.migration)}`)}
      ${kpi('净新增网供电量',a.netGrid,`另有净增自备 ${show(a.netSelf)}`)}</div>
      <p class="park-note">园区 IT 用电 ${show(a.equipment)} 亿千瓦时，辅助用电 ${show(a.annual-a.equipment)} 亿千瓦时。${a.hours} 个日历小时中，运行 ${a.operatingHours} 小时，检修 ${a.maintenanceHours} 小时。</p>
      <p class="park-power">全年平均负荷 <b>${show(a.meanMW)} MW</b>，${a.operatingHours?`投产后运行均值 <b>${show(a.runningMW)} MW</b>。按运行均值的 1.08 倍、以投运容量为限，园区峰值试算 ${show(a.estimatedPeak)} MW，园区负荷上限 ${show(a.maxMW)} MW。`:'当年无运行时段。'}净新增网供负荷上限 <b>${show(a.netGridMaxMW)} MW</b>，不代表统调最高负荷增量。</p>`;
    charts.innerHTML = `<div class="park-legend"><span>园区总量</span><span>区域净新增网供</span></div>`+
      chart(a.months,'逐月用电量','亿千瓦时','energy','netGrid')+chart(a.months,'逐月负荷上限','MW','maxMW','netGridMaxMW');
    point.innerHTML = a.typical ? `${a.typical.online?'假设园区按运行均值用电':'此时尚未投产或处于检修期'}，网供基数 ${show(state.baseMW)} ＋ 净增 ${show(a.typical.incrementMW)} ＝ <b>${show(a.typical.afterMW)} MW</b>。仅为同一时刻的条件试算，不能相加各自峰值。`
      : `请同时填写 ${state.year} 年内的时刻和该时刻未含新增量的网供负荷（非负）。资料不全时不作叠加，不以园区峰值替代系统峰值。`;
    reference.innerHTML = referenceBars(a);
    rows = [...a.months, {...a, period:state.year+'年合计'}];
    table.innerHTML = `<table><thead><tr><th scope="col">核算期</th>${columns.map(([,label])=>`<th scope="col">${label}</th>`).join('')}</tr></thead>
      <tbody>${a.months.map(row).join('')}</tbody><tfoot>${row(rows[12])}</tfoot></table>`;
  }
  function reset(preset) {
    Object.assign(state,defaults,preset);
    fields.forEach(f=>{ f.value=state[f.dataset.key] ?? ''; });
    buttons.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.preset===preset.id)));
    update();
  }
  host.addEventListener('input', event=>{
    const f=event.target, key=f.dataset.key;
    if (!key || !Object.hasOwn(state,key)) return;
    state[key] = key==='basis' || key==='typicalAt' || f.value==='auto' ? f.value : f.value==='' ? null : Number(f.value);
    buttons.forEach(b=>b.setAttribute('aria-pressed','false'));
    update();
  });
  buttons.forEach(b=>b.addEventListener('click',()=>reset(presets.find(p=>p.id===b.dataset.preset))));
  reset(presets[0]);
}
window.LabParkSchedule={mount:aidcTool,estimate:parkPowerEstimate};
})();
