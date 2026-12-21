(() => {
  'use strict';

  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));

  const fmtNum = (v, d = 1) => {
    if (v === '未发布' || v === null || v === undefined || v === '') return '未发布';
    const n = Number(v);
    if (!Number.isFinite(n)) return esc(v);
    return n.toLocaleString('zh-CN', { maximumFractionDigits: d });
  };

  const fmtSigned = (v, unit = '%', d = 1) => {
    if (v === '未发布' || v === null || v === undefined || v === '') {
      return '<span class="b4-unpub-pill" title="当期无官方公开定量披露，严守不插值原则">未发布</span>';
    }
    const n = Number(v);
    if (!Number.isFinite(n)) return esc(v);
    const cls = n > 0 ? 'is-pos' : n < 0 ? 'is-neg' : 'is-flat';
    const sign = n > 0 ? '+' : '';
    return '<span class="b4-rate ' + cls + '">' + sign + n.toFixed(d) + esc(unit) + '</span>';
  };

  const cache = {};
  function fetchJson(relPath) {
    if (cache[relPath]) return Promise.resolve(cache[relPath]);
    return fetch('./' + relPath).then(r => {
      if (!r.ok) throw new Error('HTTP ' + r.status + ' loading ' + relPath);
      return r.json();
    }).then(d => {
      cache[relPath] = d;
      return d;
    });
  }

  function sectorNote(row,period) {
    // The fixed issue's old note can disagree with the recomputed numeric field (0.98 vs 0.97).
    if(period!=='2026-01_10' || row.id!=='sec_high_tech_eq' || !Number.isFinite(row.pullPp))return row.note;
    return `按上年同期比重估算，拉动全社会用电增速${row.pullPp.toFixed(2)}个百分点。已计入第二产业，不重复加总。`;
  }

  function renderPullBar(pullPp) {
    if (pullPp === '未发布' || !Number.isFinite(Number(pullPp))) {
      return '<span class="b4-unpub-pill">本表缺同期值</span>';
    }
    const v = Number(pullPp);
    const widthPct = Math.min(100, Math.round(Math.abs(v) / 3.8 * 100));
    const cls = v >= 0 ? 'is-pos' : 'is-neg';
    const sign = v > 0 ? '+' : '';
    return '<div class="b4-pull-cell">' +
      '<span class="b4-pull-num ' + cls + '">' + sign + v.toFixed(2) + '</span>' +
      '<span class="b4-pull-track"><i class="' + cls + '" style="width:' + Math.max(4, widthPct) + '%"></i></span>' +
    '</div>';
  }

  // Fixed issue. Its publication window is independent of the period selected in the national table.
  function southCSV(study) {
    const table = [['地区或对象','统计期','指标','性质','本期值','单位','同比（%）','同期基数','增量','本期占比（%）','公布增量贡献率（%）','估算拉动（百分点）','来源或依据','原发日期或资料日期','链接或站内路径']];
    const add = (p, period, measure, kind, obj, unit, keys) => {
      const sources = keys.map(k=>study.sources[k]);
      table.push([p,period,measure,kind,obj.value,unit,obj.yoy,obj.base,obj.increment,obj.share,obj.contribution,obj.pull,
        sources.map(s=>s.title).join('；'),sources.map(s=>s.date||'未标注').join('；'),sources.map(s=>s.url).join('；')]);
    };
    const m=study.period, y=study.region.periodId, demand='全社会用电量', unit='亿千瓦时';
    add('全国',m,demand,'原发',study.national.monthly,unit,['nea']);
    add('全国',y,demand,'原发',study.national.cumulative,unit,['nea']);
    add(study.region.scope,y,demand,'累计同比，未列总量',study.region,unit,['csg']);
    add('南方五省区',m,demand,'缺直接记录，不合计',{},unit,['monitor']);
    for (const r of study.rows) {
      for (const [period,ob] of [[m,r.monthly],[y,r.ytd]]) {
        const kind=!ob?'待补':ob.source==='gx'?'初步数据':ob.source==='csg'?'只列同比与已披露比重':ob.kind==='direct'?'月序列复算':'直接发布';
        add(r.province,period,demand,kind,ob||{},unit,[ob?.source||'monitor']);
      }
      add(r.province,m,'规上工业增加值','同比，非工业用电',{yoy:r.ind},'',[r.indSource]);
      if(r.monthly?.source==='gx') {
        add(r.province,m,'工业用电','初步数据',{value:r.monthly.industrial,yoy:r.monthly.industrialYoy},unit,['gx']);
        add(r.province,m,'第三产业用电','初步数据',{value:r.monthly.services,yoy:r.monthly.servicesYoy},unit,['gx']);
      }
      if(r.weather) add(r.weather.city,m,'制冷度日数（24℃）','代表站点，非全省',{value:r.weather.current,base:r.weather.prior,increment:r.weather.delta},'℃·日',['weather']);
    }
    for(const r of study.delta.inputs) if(r.periodId!==y) add('云南',r.periodId,demand,'累计差分依据',r,unit,[r.source]);
    add('云南',m,demand,'累计差分推算，不参与加总',study.delta,unit,study.delta.inputs.map(r=>r.source));
    for(const row of study.region.sectors) add(study.region.scope,y,row.name+'用电','占比、同比及已披露贡献率为原文；拉动按上年权重估算',row,unit,['csg']);
    add(study.region.scope,y,'公布增速减分项估算合计','未分配差额',{value:study.residual},'百分点',['csg']);
    const cell = v=>'"'+String(v??'').replace(/"/g,'""')+'"';
    return '\uFEFF'+table.map(row=>row.map(cell).join(',')).join('\r\n');
  }

  function renderSouthernStudy(mount) {
    const s=window.LabIntelData?.southMonthly;
    if(!s || s.period!=='2026-10') {
      mount.innerHTML='<p class="li-empty">本期区域底表未载入。<a href="#econ">返回全国监测表</a></p>';return;
    }
    const {region,rows,national,delta}=s;
    const note=window.LabBriefing?.reading?.('south',s);
    const [gd,gx]=rows, [,second,third]=region.sectors;
    const rate=(n,d=1)=>Number.isFinite(n)?(n>0?'+':'')+n.toFixed(d)+'%':'—';
    const val=(n,d=2)=>Number.isFinite(n)?Number(n).toLocaleString('zh-CN',{minimumFractionDigits:d,maximumFractionDigits:d}):'—';
    const source=(key,label)=>{
      const x=s.sources[key];
      return `<a target="_blank" rel="noopener noreferrer" href="${esc(x.url)}" title="${esc(x.title)}">${esc(label||x.title)} ↗</a>`;
    };
    const table=(label,heads,html)=>`<div class="south-scroll" tabindex="0" role="region" aria-label="${label}"><table aria-label="${label}"><thead><tr>${heads.map(h=>`<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${html}</tbody></table></div>`;
    const sectorBar = row=>`<div class="south-pull"><span>${esc(row.name)}</span><div><i style="width:${Math.max(0,100*row.pull/Math.max(...region.sectors.map(r=>r.pull),0.01))}%"></i></div><b>${val(row.pull)}</b></div>`;
    const status=(r,ob)=>!ob?'待补':ob.source==='gx'?'初步数据':ob.source==='csg'?'经营区报道':ob.kind==='direct'?'月序列复算':'统计部门发布';
    const detail=(r,ob)=>ob?source(ob.source,status(r,ob)):'待补';
    const provinceTable=table('五省区用电对照（亿千瓦时）',['省区','10月电量','当月同比','当月依据','1—10月电量','累计同比','累计依据'],rows.map(r=>
      `<tr><th scope="row">${esc(r.province)}</th><td>${val(r.monthly?.value)}</td><td>${rate(r.monthly?.yoy,r.monthly?.source==='gx'?1:2)}</td><td>${detail(r,r.monthly)}</td><td>${val(r.ytd?.value)}</td><td>${rate(r.ytd?.yoy)}</td><td>${detail(r,r.ytd)}</td></tr>`).join(''));
    const comparison=table('当月用电、规上工业和气象对照',['省区','全社会用电同比','规上工业增加值同比','代表站','本年制冷度日','上年同期','同比变化','分析工具'],rows.map(r=>
      `<tr><th scope="row">${esc(r.province)}</th><td>${rate(r.monthly?.yoy,r.monthly?.source==='gx'?1:2)}</td><td>${source(r.indSource,rate(r.ind))}</td><td>${esc(r.weather?.city||'—')}</td><td>${val(r.weather?.current,1)}</td><td>${val(r.weather?.prior,1)}</td><td>${val(r.weather?.delta,1)}</td><td><a href="${esc(r.tool)}">分解工具 ↗</a></td></tr>`).join(''));
    const split = table('累计增速拉动分解',['用电分类','本期占比','同比','原文增量贡献率','估算拉动（百分点）'],region.sectors.map(r=>`<tr><th scope="row">${esc(r.name)}</th><td>${val(r.share,1)}%</td><td>${rate(r.yoy)}</td><td>${r.contribution==null?'—':val(r.contribution,1)+'%'}</td><td>${val(r.pull,4)}</td></tr>`).join(''));
    mount.innerHTML=(window.LabBriefing?.sheet('south',s)||'')+`<article class="south-study" data-south-study>
      <header><div><span>2026 年 10 月　｜　资料截至 ${esc(s.asOf)}　·　研究试算</span><h1>${note?esc(note.title):`南方电网经营区前十个月用电增速高于全国${val(s.gap,1)}个百分点`}</h1></div>
      <button type="button" data-south-csv class="s2-btn">导出底表 CSV</button></header>
      ${window.LabRolling?.liveSummary()||''}<nav aria-label="相关预测"><a href="#load/updates">更新与核对月度资料 →</a><a href="#load/monthly">五省区月度用电与预测 →</a><a href="#load/industry">产业用电与预测检验 →</a><a href="#tools/midlong-forecast/CSG">区域与分省预测对账 →</a></nav>
      <p>本页按经营区公布值比较累计增速。分省明细仅列本专题逐项核对的资料。五省区月度预测另按各省区用电量加总，两种口径分列。海南当月同比采用 M6310014，分省月表采用 S5108121，2026 年 10 月同比依次为 11.11% 和 11.22%，同期基数分别为 46.00 和 45.9574 亿千瓦时。<a href="#load/updates">核对两套来源</a></p>
      ${note?window.LabBriefing.intro(note):''}
      <div class="south-key"><div><span>经营区 · 1—10月同比</span><strong>${rate(region.yoy)}</strong><small>${source('csg','南方电网报')}　非分省推算</small></div>
        <div><span>全国 · 1—10月同比</span><strong>${rate(national.cumulative.yoy)}</strong><small>${val(national.cumulative.value,0)} 亿千瓦时　${source('nea','国家能源局')}</small></div>
        <div><span>全国 · 10月同比</span><strong>${rate(national.monthly.yoy)}</strong><small>${val(national.monthly.value,0)} 亿千瓦时</small></div>
        <div><span>五省区 · 10月单月覆盖</span><strong>${s.coverage} / 5</strong><small>含广西初步数据，不报区域单月增速</small></div></div>
      ${note?window.LabBriefing.analysis(note):''}
      <div class="south-two"><div><h2>第二产业贡献了过半增量，第三产业增长较快</h2>
        <p>1—10月，第二产业占经营区用电量的${val(second.share,1)}%，用电同比增长${val(second.yoy,1)}%，按上年同期权重估算，拉动全社会用电增长约${val(second.pull)}个百分点。第三产业用电增长${val(third.yoy,1)}%，占用电量的${val(third.share,1)}%，贡献了${val(third.contribution,1)}%的用电增量。</p>
        <p>广东（含深圳）用电同比增长${val(gd.ytd.yoy,1)}%，占经营区电量的${val(gd.ytd.share,1)}%，贡献了${val(gd.ytd.contribution,1)}%的增量。广东与第三产业分别按地区和产业划分，两项贡献不能相加。</p></div>
        <figure><figcaption>对经营区累计用电增速的拉动 <small>估算值，百分点</small></figcaption>${region.sectors.map(sectorBar).join('')}</figure></div>
      <details><summary>复算产业拉动及未分配差额 ${val(s.residual,4)} 个百分点</summary>${split}
        <p>上年同期比重＝本期比重 ×（1＋总量增速）÷（1＋分项增速）；拉动百分点＝上年同期比重 × 分项增速（%）。原文比重、增速均保留一位小数，分项估算与公布增速的差额单列，不作分摊。贡献率指分项增量占总增量的比例，非拉动百分点。</p></details>
      <section><h2>10月单月仅有三地直接记录，不能据此判断区域增速</h2>
        <p class="south-scope-note">电量单位：亿千瓦时。广东、海南当月数据由站内月序列复算，广西为电网初步数据。云南、贵州缺单月直接记录。破折号表示本表无对应值，不是零。</p>${provinceTable}
        <p>广东、海南单月用电量分别比上年同期增加${val(gd.monthly.increment)}亿、${val(rows[4].monthly.increment)}亿千瓦时。广东、海南累计资料仅采用报道披露的增速，不用缺月序列求和。五省区同口径电量及上年同期基数齐备后，才能按上年基数加权复算。</p>
        <details data-south-delta><summary>云南10月累计差分约 ${val(delta.value)} 亿千瓦时，为何不列入实绩？</summary>
          <p>2026年：${source('yn10',val(delta.inputs[0].value))} − ${source('yn09',val(delta.inputs[1].value))} ＝ ${val(delta.value)}；2025年：${source('ynPrior10',val(delta.inputs[2].value))} − ${source('ynPrior09',val(delta.inputs[3].value))} ＝ ${val(delta.base)}（亿千瓦时）。两年差分比较约为 ${rate(delta.yoy,2)}。</p>
          <p>计算使用两年各自前十个月与前三季度累计量之差。若累计口径回补或修订，差分会包含对前期的调整，不能作为统计部门直接发布的单月值。</p></details>
      </section>
      <section><h2>广西工业用电与规上工业增加值走势不同</h2>
        <p>10月，${source('gx','广西工业用电')}${val(gx.monthly.industrial)}亿千瓦时，同比增长${val(gx.monthly.industrialYoy,1)}%；规上工业增加值同比下降${val(-gx.ind,1)}%。两者统计范围和计量方式不同，需结合分行业产量、单位产品电耗和企业覆盖范围核对。同期第三产业用电增长${val(gx.monthly.servicesYoy,1)}%，不宜把全社会用电增长全部归于工业生产。</p>
        ${comparison}<p>制冷度日数以24℃为基准，单位为℃·日。代表站只反映当地气温，不代表全省气象负荷，也不能由两期对比直接认定天气贡献。</p>
      </section>
      <details><summary>资料来源与复核依据</summary><ul>${Object.entries(s.sources).map(([k,v])=>`<li>${source(k)}　${esc(v.date||'站内序列')}</li>`).join('')}</ul><a href="./data/econ/south-monthly-sources.json" download>下载本期资料登记表（含附件摘要）</a></details>
      <nav aria-label="相关研究"><a href="#econ">全国月度监测 ↗</a><a href="#trends/CHN-demand">“十四五”增速复算 ↗</a><a href="#briefs/BRIEF-ECON-2026-10">10月电力经济简报 ↗</a><a href="#tools/midlong-forecast">区域中长期对账 ↗</a></nav>
    </article>`;
    mount.querySelector('[data-south-csv]')?.addEventListener('click',()=>{
      const url=URL.createObjectURL(new Blob([southCSV(s)],{type:'text/csv;charset=utf-8;'}));
      const a=document.createElement('a');a.href=url;a.download='南方五省区用电对照-'+s.period+'.csv';
      document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),5000);
    });
  }

  function renderEconMonitor(mount) {
    mount.innerHTML = '<p class="b1-loading" role="status">正在按需加载“电力看经济”高频联动监测数据库…</p>';
    fetchJson('data/econ/power-economy-monitor.json').then(doc => {
      if (!mount.isConnected) return;
      const periods = [...(doc.monthlyMainTable.periods || [])];
      const emerg = doc.emergingSubsectorsTable || {};
      const indCmp = doc.industrialProductsComparison || {};

      const latest = periods.filter(p => p.periodType === 'monthly' && Number.isFinite(p.totalYiKWh))
        .sort((a, b) => b.periodId.localeCompare(a.periodId))[0];
      const [year, mm] = (latest?.periodId || '').split('-');
      const ytdId = year + '-01_' + mm;
      const ytd = periods.find(p => p.periodId === ytdId);
      const priority = p => p === latest ? 0 : p === ytd ? 1 : 2;
      periods.sort((a,b) => priority(a) - priority(b));
      const monthLabel = esc(year) + '年' + Number(mm) + '月';
      const ytdLabel = esc(year) + '年1—' + Number(mm) + '月';
      const highTech = p => p?.sectors?.find(r => r.id === 'sec_high_tech_eq');
      const service = id => (emerg.subsectors || []).find(s => s.id === id)?.observations?.[ytdId];
      const charging = service('EMERG-06');
      const dataService = service('EMERG-05');
      const southern = doc.monthlyMainTable.southernProvincesLatest || [];
      const southernDates = [...new Set(southern.map(s => s.period).filter(Boolean))];
      const provinceNames = ['广东','广西','云南','贵州','海南'];
      const missing = provinceNames.filter(province => southern.filter(r => r.province === province &&
        r.period === latest?.periodId && Number.isFinite(r.wholeSocietyYiKWh) && Number.isFinite(r.wholeSocietyYoYPct)).length !== 1);
      const scopeNote = missing.length
        ? '本表同期全社会用电量及同比资料覆盖 ' + (5 - missing.length) + '/5 省区，' + missing.join('、') + '资料待补。不能以部分省份或个别行业代替五省区整体。'
        : '五省区当月数据已列齐。计算区域增速须按同口径上年基数加权，不能直接平均各省区增速。';
      let selectedMainPid = latest?.periodId || doc.monthlyMainTable.defaultPrimaryPeriod || periods[0]?.periodId;
      let selectedProdPid = (indCmp.periodOptions || []).find(opt => opt.id === latest?.periodId)?.id || indCmp.periodOptions?.[0]?.id;
      let selectedProdGroup = 'all';
      let prodQuery = '';

      function draw() {
        const curMain = periods.find(p => p.periodId === selectedMainPid) || periods[0] || {sectors: []};
        const clim = curMain.climateCoupling || {};
        const options = indCmp.periodOptions || [];
        const outputPeriod = options.find(opt => opt.id === selectedProdPid);
        const available = options.some(opt => opt.id === curMain.periodId);
        const aligned = available && selectedProdPid === curMain.periodId;
        const matchNote = '<div class="bn-compare' + (aligned ? '' : ' bn-unmatched') + '" data-econ-match role="status">' +
          '<strong>' + (aligned ? '同一统计期' : available ? '统计期不同，不能直接对比' : '缺少同期产量，不能直接对比') + '</strong>' +
          '<span>全国用电　' + esc(curMain.periodLabel || '统计期待核') + '</span>' +
          '<span>工业品产量　' + esc(outputPeriod?.label || '统计期待核') + '</span>' +
          (available && !aligned ? '<button type="button" data-align-period>按用电统计期对齐</button>' : '') + '</div>';
        const curMacro = indCmp.macroPriceReference?.periods?.[selectedProdPid] || {};
        const prodUrl = (indCmp.sourceUrls || {})[selectedProdPid] || 'https://www.stats.gov.cn/';
        const dpvAlert = indCmp.provincialSelfGenAlerts?.distributedPvProvinces || {};
        const capAlert = indCmp.provincialSelfGenAlerts?.captivePowerProvinces || {};

        const filteredProds = (indCmp.products || []).filter(pr => {
          if (selectedProdGroup !== 'all' && pr.group !== selectedProdGroup) return false;
          if (prodQuery) {
            const hay = (pr.name + ' ' + pr.mappedIndustry + ' ' + pr.couplingDiagnosis).toLowerCase();
            if (!hay.includes(prodQuery.toLowerCase())) return false;
          }
          return true;
        });

        mount.innerHTML =
          '<section class="b1-wrap b4-econ-wrap">' +
          '<p><a href="#load/industry" style="color:#08655f;font-weight:700">五省区产业用电与预测检验 →</a>　分省对照工业增加值、产品产量和用电增长，查看分产业增量及共同月份的预测误差。</p>' +
            (latest ? '<div class="b4-kpi-grid" aria-label="国家能源局最新用电实绩">' +
              '<div class="b4-kpi-card">' +
                '<span class="b4-kpi-label">' + monthLabel + '全社会用电量</span>' +
                '<strong>' + fmtNum(latest.totalYiKWh, 0) + ' <small>亿千瓦时（' + fmtSigned(latest.totalYoYPct) + '）</small></strong>' +
                (Number.isFinite(latest.nbsGenYiKWh) && Number.isFinite(latest.nbsGenYoYPct)
                  ? '<p>规上发电 ' + fmtNum(latest.nbsGenYiKWh) + ' 亿千瓦时（' + fmtSigned(latest.nbsGenYoYPct) + '）' +
                    (Number.isFinite(latest.totalYoYPct) ? '，增速差 ' + fmtSigned(latest.totalYoYPct - latest.nbsGenYoYPct, ' 个百分点') : '') + '</p>'
                  : '<p>本表尚未匹配同期规上发电量。</p>') +
              '</div>' +
              '<div class="b4-kpi-card">' +
                '<span class="b4-kpi-label">' + ytdLabel + '累计全社会用电</span>' +
                '<strong>' + fmtNum(ytd?.totalYiKWh, 0) + ' <small>亿千瓦时（' + fmtSigned(ytd?.totalYoYPct) + '）</small></strong>' +
                (Number.isFinite(ytd?.nbsIndVaYoYPct) || Number.isFinite(latest.nbsIndVaYoYPct)
                  ? '<p>规上工业增加值同比：累计 ' + fmtSigned(ytd?.nbsIndVaYoYPct) + '，当月 ' + fmtSigned(latest.nbsIndVaYoYPct) + '</p>'
                  : '<p>本表尚未匹配同期规上工业增加值。</p>') +
              '</div>' +
              '<div class="b4-kpi-card">' +
                '<span class="b4-kpi-label">高技术及装备制造业用电（' + ytdLabel + '）</span>' +
                '<strong>' + fmtNum(highTech(ytd)?.yiKWh, 0) + ' <small>亿千瓦时（' + fmtSigned(highTech(ytd)?.yoyPct) + '）</small></strong>' +
                '<p>当月 ' + fmtNum(highTech(latest)?.yiKWh, 0) + ' 亿千瓦时（' + fmtSigned(highTech(latest)?.yoyPct) + '），拉动全社会用电增速 ' + fmtSigned(highTech(latest)?.pullPp, ' 个百分点', 2) + '</p>' +
              '</div>' +
              '<div class="b4-kpi-card">' +
                '<span class="b4-kpi-label">充换电 / 互联网数据服务（' + ytdLabel + '）</span>' +
                '<strong>' + fmtSigned(charging?.yoyPct) + ' / ' + fmtSigned(dataService?.yoyPct) + '</strong>' +
                '<p>累计用电（亿千瓦时）：' + fmtNum(charging?.yiKWh) + ' / ' + fmtNum(dataService?.yiKWh) + '；<a href="#briefs/monthly">查阅月度耦合简报 ↗</a></p>' +
              '</div>' +
            '</div>' : '<p class="li-empty">本表暂未收录同月发用电数据。</p>') +

            '<div class="b4-boundary-banner">' +
              '<strong>统计范围：</strong>' + esc(doc.boundaryStatement) +
            '</div>' +

            (window.LabIntelData?.southMonthly ? '<a class="south-jump" href="#econ/south"><b>南方五省区用电与经济运行</b><span>2026年10月｜查看经营区累计增速、分省月度数据和产业拉动 ↗</span></a>' : '') +

            /* Section 1: Monthly Fixed Main Table */
            '<section class="b4-section" aria-labelledby="b4-sec1-h">' +
              '<div class="b4-sec-head">' +
                '<div>' +
                  '<span class="b4-sec-kicker">第一部分 · 月度固定主表（对齐国家能源局稳定公开粒度）</span>' +
                  '<h2 id="b4-sec1-h">分产业、四大高载能与高技术装备制造业用电增速及拉动贡献</h2>' +
                '</div>' +
                '<div class="b4-period-pills" role="group" aria-label="切换统计期">' +
                  periods.map(p =>
                    '<button type="button" class="b1-pill' + (p.periodId === selectedMainPid ? ' is-active' : '') + '" aria-pressed="' + (p.periodId === selectedMainPid) + '" data-main-pid="' + esc(p.periodId) + '">' +
                      esc(p.periodLabel) +
                    '</button>'
                  ).join('') +
                '</div>' +
              '</div>' +

              matchNote +
              '<p class="bn-scope" data-econ-method>单月、累计和全年分开比较。同比增速用 % 表示，按上年同期权重估算的拉动用百分点表示。同期变化不能单独证明因果关系，还需核对基数、行业结构、气温和自发自用电量。</p>' +
              '<div class="b4-meta-strip">' +
                '<span>当前统计期：<strong>' + esc(curMain.periodLabel) + '</strong></span>' +
                '<span>发布日期：' + esc(curMain.publishDate) + '</span>' +
                (Number.isFinite(curMain.nbsIndVaYoYPct) ? '<span>同期规上工业增加值：<strong>' + fmtSigned(curMain.nbsIndVaYoYPct) + '</strong></span>' : '') +
                (Number.isFinite(curMain.nbsGenYiKWh) ? '<span>同期统计局规上发电：<strong>' + fmtNum(curMain.nbsGenYiKWh, 1) + ' 亿千瓦时（' + fmtSigned(curMain.nbsGenYoYPct) + '）</strong></span>' : '') +
                '<a href="' + esc(curMain.sourceUrl) + '" target="_blank" rel="noopener noreferrer">国家能源局/中电联一手原文 ↗</a>' +
              '</div>' +

              '<div class="b1-table-scroll">' +
                '<table class="b1-table b4-main-tbl">' +
                  '<thead><tr>' +
                    '<th>产业与重点内部板块</th>' +
                    '<th>用电量（亿千瓦时）</th>' +
                    '<th>占全社会比重</th>' +
                    '<th>官方同比增速</th>' +
                    '<th>拉动全社会增长（百分点）</th>' +
                    '<th>公开频次属性</th>' +
                    '<th>运行特征与口径说明</th>' +
                  '</tr></thead>' +
                  '<tbody>' +
                    curMain.sectors.map(r =>
                      '<tr class="' + (r.id === 'total' ? 'b4-row-total' : r.level === 1 ? 'b4-row-sub' : '') + '">' +
                        '<th scope="row">' + esc(r.label) + '</th>' +
                        '<td class="b4-num">' + (r.yiKWh === '未发布' ? '<span class="b4-unpub-pill">本表缺同期值</span>' : fmtNum(r.yiKWh, 0)) + '</td>' +
                        '<td class="b4-num">' + (r.sharePct === '未发布' ? '<span class="b4-unpub-pill">本表缺同期值</span>' : fmtNum(r.sharePct, 1) + '%') + '</td>' +
                        '<td class="b4-num">' + fmtSigned(r.yoyPct, '%', 1) + '</td>' +
                        '<td>' + renderPullBar(r.pullPp) + '</td>' +
                        '<td><span class="b4-freq-tag">' + esc(r.disclosureFreq) + '</span></td>' +
                        '<td class="b4-note-td">' + esc(sectorNote(r,curMain.periodId)) + '</td>' +
                      '</tr>'
                    ).join('') +
                  '</tbody>' +
                '</table>' +
              '</div>' +

              '<div class="b4-climate-box">' +
                '<div class="b4-climate-title">同月 ERA5 十大负荷中心冷暖度日数（CDD24/HDD18）与四个流域控制区降水参照</div>' +
                '<p>' + esc(clim.climateTag || '') + ' ' + esc(curMain.twoYearCagrNote || '') + '</p>' +
                '<div class="b4-tool-jumps">' +
                  '<span>深度定量分析联动：</span>' +
                  (doc.monthlyMainTable.linkedTools || []).map(t =>
                    '<a href="' + esc(t.href) + '">' + esc(t.label) + ' ↗</a>'
                  ).join('') +
                '</div>' +
              '</div>' +

              '<div class="b4-south-strip">' +
                '<h3>南方五省区高频用电与规上工业增加值联动快览（' + esc(southernDates.join('、') || '统计期待确认') + '）</h3>' +
                '<p class="south-scope-note">' + esc(scopeNote) + ' <a href="#econ/south">月度与累计对照 ↗</a>　<a href="#trends/CHN-demand">核对“十四五”区域增速与出处 ↗</a></p>' +
                '<div class="b4-south-grid">' +
                  southern.map(sp =>
                    '<div class="b4-south-card">' +
                      '<div class="b4-south-top"><strong>' + esc(sp.province) + '</strong><span>规上工业增加值 ' + fmtSigned(sp.indVaYoYPct, '%', 1) + '</span></div>' +
                      '<div class="b4-south-mid">' + esc(sp.period) + ' 全社会用电：' +
                        (!Number.isFinite(sp.wholeSocietyYiKWh) || !Number.isFinite(sp.wholeSocietyYoYPct)
                          ? '<span class="b4-unpub-pill">本表缺同期值</span>'
                          : '<b>' + fmtNum(sp.wholeSocietyYiKWh, 2) + ' 亿度</b>（' + fmtSigned(sp.wholeSocietyYoYPct, '%', 2) + '）') +
                      '</div>' +
                      '<p>' + esc(sp.industrialElecNote) + '</p>' +
                      '<a href="' + esc(sp.toolHref) + '">进入分省定量分解 ↗</a>' +
                    '</div>'
                  ).join('') +
                '</div>' +
              '</div>' +
            '</section>' +

            /* Section 2: 6 Emerging Sub-Sectors Multi-Frequency Observation Table */
            '<section class="b4-section" aria-labelledby="b4-sec2-h">' +
              '<div class="b4-sec-head">' +
                '<div>' +
                  '<span class="b4-sec-kicker">第二部分 · 新动能细分行业多频次观察附表（明确标频次 · 缺失期次标“未发布”）</span>' +
                  '<h2 id="b4-sec2-h">6 类新动能细分行业真实公开频次与各期官方用电实绩</h2>' +
                '</div>' +
              '</div>' +

              '<div class="b4-caliber-duo">' +
                '<div class="b4-caliber-card">' +
                  '<h3>统计局“三新”工业/服务业口径 vs 外贸“新三样”出口口径</h3>' +
                  '<p><strong>生产端“三新”口径：</strong>' + esc(emerg.caliberDistinction?.sanXinIndustrial || '') + '</p>' +
                  '<p><strong>外贸端“新三样”口径：</strong>' + esc(emerg.caliberDistinction?.xinSanYangExport || '') + '</p>' +
                '</div>' +
                '<div class="b4-caliber-card is-strict">' +
                  '<h3>未公开期次严禁人工插值硬性纪律</h3>' +
                  '<p>' + esc(emerg.caliberDistinction?.noInterpolationRule || '') + '</p>' +
                '</div>' +
              '</div>' +

              '<div class="b1-table-scroll">' +
                '<table class="b1-table b4-emerg-tbl">' +
                  '<thead><tr>' +
                    '<th>新动能细分行业与行业代码</th>' +
                    '<th>发布机构与真实公开频次</th>' +
                    (emerg.columns || []).map(c => '<th>' + esc(c.label) + '</th>').join('') +
                    '<th>月度实物量/投资高频交叉印证</th>' +
                  '</tr></thead>' +
                  '<tbody>' +
                    (emerg.subsectors || []).map(s =>
                      '<tr>' +
                        '<th scope="row"><strong>' + esc(s.name) + '</strong><small class="b4-gb-note">' + esc(s.gbCode) + '</small></th>' +
                        '<td><span class="b4-freq-badge">' + esc(s.frequencyBadge) + '</span><small class="b4-gb-note">' + esc(s.sourceOrg) + ' · ' + esc(s.realFrequency) + '</small></td>' +
                        (emerg.columns || []).map(c => {
                          const cell = (s.observations || {})[c.colId] || { status: 'unpublished', display: '未发布' };
                          if (cell.status === 'unpublished') {
                            return '<td class="b4-td-unpub"><span class="b4-unpub-pill"' + (cell.note ? ' title="' + esc(cell.note) + '"' : '') + '>未发布</span></td>';
                          }
                          return '<td class="b4-td-pub">' +
                            '<div class="b4-pub-val">' + esc(cell.display) + '</div>' +
                            (cell.sourceUrl ? '<a class="b2-src-link" href="' + esc(cell.sourceUrl) + '" target="_blank" rel="noopener noreferrer">官方出处 ↗</a>' : '') +
                          '</td>';
                        }).join('') +
                        '<td class="b4-note-td">' + esc(s.physicalProxyNote) + '</td>' +
                      '</tr>'
                    ).join('') +
                  '</tbody>' +
                '</table>' +
              '</div>' +
            '</section>' +

            /* Section 3: NBS 12 Key Industrial Products & 4 Statistical Guardrails */
            '<section class="b4-section" aria-labelledby="b4-sec3-h">' +
              '<div class="b4-sec-head">' +
                '<div>' +
                  '<span class="b4-sec-kicker">第三部分 · 国家统计局 12 类重点工业品产量与行业用电对照（四条统计口径把关）</span>' +
                  '<h2 id="b4-sec3-h">12 类重点工业品官方同口径可比同比增速、行业增加值与产电弹性诊断</h2>' +
                '</div>' +
                '<div class="b4-period-pills" role="group" aria-label="切换工业品对照期（含1-2月春节合并对齐）">' +
                  (indCmp.periodOptions || []).map(opt =>
                    '<button type="button" class="b1-pill' + (opt.id === selectedProdPid ? ' is-active' : '') + '" aria-pressed="' + (opt.id === selectedProdPid) + '" data-prod-pid="' + esc(opt.id) + '">' +
                      esc(opt.label) +
                    '</button>'
                  ).join('') +
                '</div>' +
              '</div>' +

              matchNote +
              '<div class="b4-guard-grid" aria-label="四条统计口径把关">' +
                (indCmp.fourStatisticalGuardrails || []).map(g =>
                  '<div class="b4-guard-card">' +
                    '<h3>' + esc(g.title) + '</h3>' +
                    '<p>' + esc(g.summary) + '</p>' +
                  '</div>'
                ).join('') +
              '</div>' +

              '<div class="b4-selfgen-duo" aria-label="分布式光伏大省与自备电厂大省固定提示">' +
                '<div class="b4-selfgen-card is-dpv">' +
                  '<div class="b4-selfgen-head">' +
                    '<strong>分布式光伏大省表后自发自用提示</strong>' +
                    '<span class="b4-prov-badges">' + (dpvAlert.provinces || []).map(x => '<b>' + esc(x) + '</b>').join('') + '</span>' +
                  '</div>' +
                  '<p>' + esc(dpvAlert.mechanism || '') + ' ' + esc(dpvAlert.oct2026NationalSpreadNote || '') + '</p>' +
                '</div>' +
                '<div class="b4-selfgen-card is-captive">' +
                  '<div class="b4-selfgen-head">' +
                    '<strong>燃煤自备电厂大省网外供电分流提示</strong>' +
                    '<span class="b4-prov-badges">' + (capAlert.provinces || []).map(x => '<b>' + esc(x) + '</b>').join('') + '</span>' +
                  '</div>' +
                  '<p>' + esc(capAlert.mechanism || '') + ' ' + esc(capAlert.crossCheckHint || '') + '</p>' +
                '</div>' +
              '</div>' +

              '<div class="b4-macro-bar">' +
                '<div class="b4-macro-head">' +
                  '<strong>' + esc(indCmp.macroPriceReference?.title || '') + '</strong>' +
                  '<a href="' + esc(prodUrl) + '" target="_blank" rel="noopener noreferrer">国家统计局当期工业原表 ↗</a>' +
                '</div>' +
                '<p>' + esc(curMacro.analysisNote || '本统计期未收录社会消费品零售、出口与工业生产者出厂价格的对照分析。') + '</p>' +
              '</div>' +

              '<div class="b2-tbl-controls" style="margin-bottom:0.75rem">' +
                '<div class="b1-pills" role="group" aria-label="工业品板块筛选">' +
                  [['all', '全部 12 类重点工业品'], ['high_energy', '传统高载能与基础原材料 (7类)'], ['new_driver', '高技术、装备与新动能产品 (5类)']].map(([gid, glabel]) =>
                    '<button type="button" class="b1-pill' + (selectedProdGroup === gid ? ' is-active' : '') + '" data-prod-grp="' + gid + '">' + glabel + '</button>'
                  ).join('') +
                '</div>' +
                '<div class="b1-search"><input type="search" id="b4-prod-q" value="' + esc(prodQuery) + '" placeholder="筛选产品或行业（如 粗钢、电解铝、新能源汽车、集成电路）" aria-label="筛选12类重点工业品"></div>' +
              '</div>' +

              '<div class="b1-table-scroll">' +
                '<table class="b1-table b4-prod-tbl">' +
                  '<thead><tr>' +
                    '<th>重点工业品名称</th>' +
                    '<th>板块归属</th>' +
                    '<th>当期规上产量</th>' +
                    '<th>统计局官方同口径可比同比</th>' +
                    '<th>对应大类行业及当期增加值同比</th>' +
                    '<th>典型单位产品综合电耗基准</th>' +
                    '<th>产电联动与背离机制解析</th>' +
                  '</tr></thead>' +
                  '<tbody>' +
                    filteredProds.map(pr => {
                      const pe = (pr.periods || {})[selectedProdPid] || {};
                      return '<tr>' +
                        '<th scope="row"><strong>' + esc(pr.name) + '</strong></th>' +
                        '<td><span class="b3-subtag">' + esc(pr.groupLabel) + '</span></td>' +
                        '<td class="b4-num">' + fmtNum(pe.output, 1) + ' <small>' + esc(pr.unit) + '</small></td>' +
                        '<td class="b4-num">' + fmtSigned(pe.officialComparableYoYPct, '%', 1) + '</td>' +
                        '<td><div>' + esc(pr.mappedIndustry) + '</div><small>行业增加值可比价：' + fmtSigned(pe.industryVaYoYPct, '%', 1) + '</small></td>' +
                        '<td class="b4-note-td">' + esc(pr.unitElecBenchmark) + '</td>' +
                        '<td class="b4-note-td">' + esc(pr.couplingDiagnosis) + '</td>' +
                      '</tr>';
                    }).join('') +
                  '</tbody>' +
                '</table>' +
              '</div>' +
            '</section>' +
          '</section>';

        window.LabDataLens?.sectors(mount, curMain);
        const qInput = mount.querySelector('#b4-prod-q');
        if (qInput) {
          qInput.addEventListener('input', e => {
            prodQuery = e.target.value || '';
            const pos = qInput.selectionStart;
            draw();
            const nextInput = mount.querySelector('#b4-prod-q');
            if (nextInput) {
              nextInput.focus({ preventScroll: true });
              try { nextInput.setSelectionRange(pos, pos); } catch { /* ignore */ }
            }
          });
        }
      }

      mount.addEventListener('click', e => {
        const mainBtn = e.target.closest('[data-main-pid]');
        if (mainBtn) {
          selectedMainPid = mainBtn.dataset.mainPid;
          // 只按相同统计期联动，不在缺月时借用相邻月或累计值。
          if ((indCmp.periodOptions || []).some(opt => opt.id === selectedMainPid)) selectedProdPid = selectedMainPid;
          draw();
          return;
        }
        if (e.target.closest('[data-align-period]')) {
          selectedProdPid = selectedMainPid;
          draw();
          return;
        }
        const prodBtn = e.target.closest('[data-prod-pid]');
        if (prodBtn) {
          selectedProdPid = prodBtn.dataset.prodPid;
          draw();
          return;
        }
        const grpBtn = e.target.closest('[data-prod-grp]');
        if (grpBtn) {
          selectedProdGroup = grpBtn.dataset.prodGrp;
          draw();
        }
      });

      draw();
    }).catch(err => {
      if (mount.isConnected) {
        mount.innerHTML = '<div class="li-empty">“电力看经济”监测数据加载失败：' + esc(err.message) + '</div>';
      }
    });
  }


  function calendarStatus(anti) {
    return !anti || anti.snapshotAvailable === false || !Number.isInteger(anti.pendingCount)
      ? '缺少同期快照，待核' : '待确认 ' + anti.pendingCount + ' 项';
  }

  // Keep the archive intact. A reading correction may only complete the exact truncated quotation.
  function weeklyClaim(cur,v) {
    const matches=(window.LabIntelData?.weeklyReadingNotes || []).filter(n=>
      n.briefId===cur.briefId && n.sourceVersion===cur.sourceVersion && cur.historyStatus==='snapshot' &&
      n.reviewStatus==='pending' && n.url===v.url && n.publication===v.date && n.publisher===v.publisher &&
      n.speaker===v.speakerOrTitle && n.original===v.claim && n.claim?.startsWith(v.claim.slice(0,-1)));
    if(matches.length===1){
      const n=matches[0];
      return '<span class="b4-a4-rule">校读附注（'+esc(n.editedOn)+'，待复核）：按截止日留存摘录补全原刊残句。下列油价为当时的预测，不是实绩。</span> '+esc(n.claim);
    }
    if(cur.briefId==='WEEKLY-2026-W50' && /an aver。$/.test(v.claim))return '原刊摘录不完整，请核对当期来源，暂不引用。';
    return esc(v.claim);
  }

  function renderWeeklySheet(cur) {
    const anti = cur.calendarAntiOmissionChecklist || { items: [], snapshotAvailable: false };
    return '<article class="b4-a4-sheet" aria-label="' + esc(cur.periodTitle) + '">' +
      '<header class="b4-a4-header">' +
        '<div class="b4-a4-super">能源电力供需研究平台 · 能源电力供需周报</div>' +
        '<h1>' + esc(cur.periodTitle) + '</h1>' +
        '<div class="b4-a4-meta">' +
          '<span>统计窗口：' + esc(cur.windowStart) + ' 至 ' + esc(cur.windowEnd) + '</span>' +
          '<span>编制日期：' + esc(cur.compiledDate) + '</span>' +
          '<span>' + (cur.historyStatus === 'incomplete' ? '同期资料不完整，待复核' : '校订稿，引用前须复核') + '</span>' +
          '<span>发布日历：<strong>' + calendarStatus(anti) + '</strong></span>' +
        '</div>' +
      '</header>' +

      '<div class="b4-a4-metrics">' +
        (cur.headlineMetrics || []).map(m =>
          '<div class="b4-a4-metric">' +
            '<span>' + esc(m.label) + '</span>' +
            '<strong>' + esc(m.value) + ' <small>' + esc(m.unit) + '</small></strong>' +
            '<em>' + esc(m.sub) + '</em>' +
          '</div>'
        ).join('') +
      '</div>' +

      '<section class="b4-a4-takeaways">' +
        '<h2>本周资料提要</h2>' +
        '<ol>' +
          (cur.keyTakeaways || []).map(t => '<li>' + esc(t) + '</li>').join('') +
        '</ol>' +
      '</section>' +

      '<section class="b4-a4-sec">' +
        '<h2>一、行业动态与报道来源</h2>' +
        '<ul class="b5-wk-list">' +
          (cur.curatedDynamics || []).map(d =>
            '<li><strong>【' + esc(d.date) + '】' + esc(d.title) + '：</strong>' + esc(d.summary) +
              (d.url ? ' <a href="' + esc(d.url) + '" target="_blank" rel="noopener noreferrer">原文 ↗</a>' : '') +
            '</li>'
          ).join('') +
        '</ul>' +
      '</section>' +

      '<section class="b4-a4-sec">' +
        '<h2>二、近期出台国家能源电力政策与供需影响要点</h2>' +
        (cur.historyStatus === 'incomplete' ? '<p>未留存同期政策版本，本期不补引事后更新的材料。</p>' : '') +
        '<table class="b4-a4-table">' +
          '<caption>表 1：近期重点国家政策五维供需影响提要</caption>' +
          '<thead><tr><th>印发日期</th><th>政策文件名称</th><th>能源电力供需与市场影响提要</th><th>溯源与五维库</th></tr></thead>' +
          '<tbody>' +
            (cur.policyHighlights || []).map(pol =>
              '<tr>' +
                '<td style="white-space:nowrap">' + esc(pol.date) + '</td>' +
                '<td><strong>《' + esc(pol.title.replace(/^《|》$/g, '')) + '》</strong></td>' +
                '<td>' + esc(pol.supplyDemandTakeaway) + '</td>' +
                '<td style="white-space:nowrap"><a href="' + esc(pol.url) + '" target="_blank" rel="noopener noreferrer">部委原文 ↗</a> · <a href="#policy/' + encodeURIComponent(pol.id) + '">五维研判</a></td>' +
              '</tr>'
            ).join('') +
          '</tbody>' +
        '</table>' +
      '</section>' +

      '<section class="b4-a4-sec">' +
        '<h2>三、行业报刊（《中国电力报》《中国能源报》）与机构最新观点</h2>' +
        '<ul class="b5-wk-list">' +
          (cur.pressAndAgencyViews || []).map(vw =>
            '<li><strong>【' + esc(vw.publisher) + ' · ' + esc(vw.date) + '】' + esc(vw.speakerOrTitle) + '：</strong>' + weeklyClaim(cur,vw) +
              (vw.url ? ' <a href="' + esc(vw.url) + '" target="_blank" rel="noopener noreferrer">来源 ↗</a>' : '') +
            '</li>'
          ).join('') +
        '</ul>' +
      '</section>' +

      '<section class="b4-a4-sec">' +
        '<h2>四、一次能源煤气油量价与统调电厂存煤周度监测</h2>' +
        '<table class="b4-a4-table">' +
          '<caption>表 2：国内外关键燃料价格与电煤库存' + (cur.historyStatus === 'incomplete' ? '（同期快照缺失，待核）' : '') + '</caption>' +
          '<thead><tr><th>监测指标</th><th>最新统计期</th><th>最新读数</th><th>周度/期际变动</th></tr></thead>' +
          '<tbody>' +
            (cur.fuelAndHydroTable || []).map(r =>
              '<tr><td>' + esc(r.indicator) + '</td><td>' + esc(r.latestPeriod) + '</td><td><strong>' + esc(r.latestValue) + '</strong></td><td>' + esc(r.changeNote) + '</td></tr>'
            ).join('') +
          '</tbody>' +
        '</table>' +
      '</section>' +

      '<section class="b4-a4-sec b5-anti-omission-sec">' +
        '<h2>五、数据发布日历（' + calendarStatus(anti) + '）</h2>' +
        '<p class="b5-anti-lead">' + esc(anti.ruleStatement || '') + '</p>' +
        '<table class="b4-a4-table">' +
          '<caption>表 3：预计发布但尚未确认入库的数据（截至 ' + esc(anti.referenceDate) + '）</caption>' +
          '<thead><tr><th>日历编号</th><th>数据 / 旗舰报告名称</th><th>发布机构与频次</th><th>预计发布时间窗口</th><th>最近已确认期号</th><th>核查状态</th><th>官方直达与归口</th></tr></thead>' +
          '<tbody>' +
            (anti.items || []).map(it =>
              '<tr>' +
                '<td style="white-space:nowrap"><code>' + esc(it.id) + '</code></td>' +
                '<td><strong>' + esc(it.title) + '</strong></td>' +
                '<td>' + esc(it.org) + '（' + esc(it.frequency) + '）</td>' +
                '<td style="white-space:nowrap">' + esc(it.expectedWindow) + '</td>' +
                '<td>' + esc(it.latestConfirmedPeriod) + '</td>' +
                '<td><span class="b5-win-pill">' + esc(it.windowStatusLabel || '待确认入库') + '</span></td>' +
                '<td style="white-space:nowrap"><a href="' + esc(it.officialUrl) + '" target="_blank" rel="noopener noreferrer">官网核查 ↗</a> · <a href="' + esc(it.inPlatformRoute==='#hotspot/calendar'?'#data/calendar':it.inPlatformRoute) + '">站内归口</a></td>' +
              '</tr>'
            ).join('') +
          '</tbody>' +
        '</table>' +
      '</section>' +

      '<footer class="b4-a4-footer">' +
        '<div>本期仅列截至统计窗口末日可核实的资料。历史资料缺失不表示当期没有数据发布。</div>' +
      '</footer>' +
    '</article>';
  }

  const auditPending = '未提供可复核明细，待核';

  function monthlyChecks(cur) {
    const audit = cur?.numericAudit;
    if (audit?.scope !== 'monthly-local-v1' || !Array.isArray(audit.checks)) return [];
    const month = cur.targetMonth || '';
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return [];
    const ytd = month.slice(0, 4) + '-01_' + month.slice(5);
    const valid = audit.checks.every(row => row && (row.periodId === month || row.periodId === ytd) &&
      row.indicator && row.unit && row.source && row.location &&
      Number.isFinite(row.sourceValue) && Number.isFinite(row.briefValue));
    return valid ? audit.checks : [];
  }

  function monthlyAuditStatus(cur) {
    const rows = monthlyChecks(cur);
    if (!rows.length) return auditPending;
    const differences = rows.filter(row => row.briefValue !== row.sourceValue).length;
    return '本地底表比对 ' + rows.length + ' 项，' + (differences ? differences + ' 项不符，待核' : '全文待核');
  }

  function renderMonthlyChecks(cur) {
    const rows = monthlyChecks(cur);
    if (!rows.length) return '<div class="b4-a4-rule">' + auditPending + '</div>';
    return '<div class="b4-a4-rule">' + esc(cur.numericAudit.auditRule) + '</div>' +
      '<details><summary>查看本期指标比对明细</summary><div class="b1-table-scroll">' +
      '<table class="b4-a4-table"><thead><tr><th>统计期</th><th>指标（单位）</th><th>简报值</th><th>底表值</th><th>简报位置与本地来源</th></tr></thead><tbody>' +
      rows.map(row => '<tr><td>' + esc(row.periodId.slice(0, 4)) + '年' + (row.periodId.includes('_') ? '1—' : '') + Number(row.periodId.slice(-2)) + '月</td><td>' + esc(row.indicator) + '（' + esc(row.unit) + '）</td>' +
        '<td>' + esc(row.briefValue) + '</td><td>' + esc(row.sourceValue) + '</td><td>' + esc(row.location) + '<br>' + esc(row.source) + '</td></tr>'
      ).join('') + '</tbody></table></div></details>';
  }

  function renderMonthlySheet(cur, note, releaseInfo) {
    return '<article class="b4-a4-sheet b4-monthly-sheet" aria-label="' + esc(cur.periodTitle) + '">' +
      '<header class="b4-a4-header">' +
        '<div class="b4-a4-super">' + (note?'2026年10月 · 月度电力与经济耦合简报':'能源电力供需研究平台 · 月度电力看经济耦合简报系列') + '</div>' +
        '<h1>' + esc(note?.title || cur.periodTitle) + '</h1>' +
        '<div class="b4-a4-meta">' +
          '<span>期号：' + esc(cur.issueCode) + '</span>' +
          '<span>原编日期：' + esc(cur.compiledDate) + '</span>' +
          (cur.correction ? '<span>勘误：' + esc(cur.correction.date) + ' · 待复核</span>' : '') +
          '<span>核对范围：' + esc(monthlyAuditStatus(cur)) + '</span>' +
        '</div>' +
      '</header>' +

      (note ? window.LabBriefing.intro(note) + '<div class="dr-dates">' + releaseInfo + '</div>' +
        window.LabBriefing.analysis(note) + '<details class="dr-previous"><summary>对照上版月报 · 含分产业与工业品明细表</summary><h2>' + esc(cur.periodTitle) + '</h2>' : '') +
      '<section class="b4-a4-takeaways">' +
        '<h2>核心研判提要</h2>' +
        '<ol>' +
          (cur.keyTakeaways || []).map(t => '<li>' + esc(t) + '</li>').join('') +
        '</ol>' +
      '</section>' +

      (cur.correction ? '<p class="b4-a4-rule">' + esc(cur.correction.note) + '</p>' : '') +
      '<div class="b4-a4-metrics">' +
        (cur.headlineMetrics || []).map(m =>
          '<div class="b4-a4-metric">' +
            '<span>' + esc(m.label) + '</span>' +
            '<strong>' + esc(m.value) + ' <small>' + esc(m.unit) + '</small></strong>' +
            '<em>' + esc(m.sub) + '</em>' +
          '</div>'
        ).join('') +
      '</div>' +

      (cur.sections || []).map(sec =>
        '<section class="b4-a4-sec">' +
          '<h2>' + esc(sec.heading) + '</h2>' +
          (sec.paragraphs || []).filter(Boolean).map(p => '<p>' + esc(p) + '</p>').join('') +
          (sec.sectorPullTable && sec.sectorPullTable.length
            ? '<table class="b4-a4-table">' +
                '<caption>表 1：当月全国分产业及重点板块用电量、同比增速与拉动百分点</caption>' +
                '<thead><tr><th>产业与板块</th><th>当月用电（亿千瓦时）</th><th>占比</th><th>同比增速</th><th>拉动全社会（百分点）</th><th>公开粒度说明</th></tr></thead>' +
                '<tbody>' +
                  sec.sectorPullTable.map(r =>
                    '<tr class="' + (r.id === 'total' ? 'is-total' : '') + '">' +
                      '<td>' + esc(r.label) + '</td>' +
                      '<td>' + (r.yiKWh === '未发布' ? '未发布' : fmtNum(r.yiKWh, 0)) + '</td>' +
                      '<td>' + (r.sharePct === '未发布' ? '未发布' : fmtNum(r.sharePct, 1) + '%') + '</td>' +
                      '<td>' + (r.yoyPct === '未发布' ? '未发布' : (r.yoyPct > 0 ? '+' : '') + r.yoyPct + '%') + '</td>' +
                      '<td>' + (r.pullPp === '未发布' ? '未发布' : (r.pullPp > 0 ? '+' : '') + Number(r.pullPp).toFixed(2)) + '</td>' +
                      '<td>' + esc(r.disclosureFreq) + '</td>' +
                    '</tr>'
                  ).join('') +
                '</tbody>' +
              '</table>'
            : '') +
          (sec.productTable && sec.productTable.length
            ? '<table class="b4-a4-table">' +
                '<caption>表 2：国家统计局 ' + sec.productTable.length + ' 类重点工业品当月及累计官方同口径可比同比增速对照</caption>' +
                '<thead><tr><th>产品名称</th><th>当月产量</th><th>当月官方可比同比</th><th>累计产量</th><th>累计官方可比同比</th><th>对应行业及当月增加值同比</th></tr></thead>' +
                '<tbody>' +
                  sec.productTable.map(pr =>
                    '<tr>' +
                      '<td>' + esc(pr.name) + '（' + esc(pr.unit) + '）</td>' +
                      '<td>' + fmtNum(pr.monthOutput, 1) + '</td>' +
                      '<td>' + (pr.monthComparableYoYPct > 0 ? '+' : '') + pr.monthComparableYoYPct + '%</td>' +
                      '<td>' + (pr.cumOutput === '未发布' ? '未发布' : fmtNum(pr.cumOutput, 1)) + '</td>' +
                      '<td>' + (pr.cumComparableYoYPct === '未发布' ? '未发布' : (pr.cumComparableYoYPct > 0 ? '+' : '') + pr.cumComparableYoYPct + '%') + '</td>' +
                      '<td>' + esc(pr.mappedIndustry) + '（' + (pr.industryVaYoYPct > 0 ? '+' : '') + pr.industryVaYoYPct + '%）</td>' +
                    '</tr>'
                  ).join('') +
                '</tbody>' +
              '</table>'
            : '') +
        '</section>'
      ).join('') +

      (note ? '</details>' : '') +
      '<footer class="b4-a4-footer">' +
        '<div><strong>一手数据溯源：</strong>' +
          (cur.sources || []).map(s =>
            '<a href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer">' + esc(s.title) + '（' + esc(s.publishDate) + '）↗</a>'
          ).join(' · ') +
        '</div>' +
        renderMonthlyChecks(cur) +
      '</footer>' +
    '</article>';
  }

  function renderCustomTable(tbl) {
    const rows = tbl.rows || [];
    const keys = tbl.keys || [];
    const headers = tbl.headers || [];
    const longCls = rows.length > 10 ? ' is-long-table' : '';
    return '<div style="overflow-x:auto"><table class="b4-a4-table' + longCls + '">' +
      (tbl.caption ? '<caption>' + esc(tbl.caption) + '</caption>' : '') +
      '<thead><tr>' + headers.map(h => '<th>' + esc(h) + '</th>').join('') + '</tr></thead>' +
      '<tbody>' +
        rows.map(r =>
          '<tr class="' + (r.isTotal ? 'is-total' : '') + '">' +
            keys.map(k => {
              const v = r[k];
              if (k === 'sourceUrl' && v) {
                return '<td style="white-space:nowrap"><a href="' + esc(v) + '" target="_blank" rel="noopener noreferrer">原文 ↗</a></td>';
              }
              if (k === 'region' || k === 'institution' || k === 'economy' || k === 'driver' || k === 'horizon') {
                return '<td><strong>' + esc(v ?? '—') + '</strong></td>';
              }
              return '<td>' + esc(v ?? '—') + '</td>';
            }).join('') +
          '</tr>'
        ).join('') +
      '</tbody>' +
    '</table></div>';
  }

  function renderSpecialSheet(cur) {
    return '<article class="b4-a4-sheet" aria-label="' + esc(cur.periodTitle) + '">' +
      '<header class="b4-a4-header">' +
        '<div class="b4-a4-super">' + esc(cur.superHeader || '能源电力供需研究平台 · 专项深度研究专报系列') + '</div>' +
        '<h1>' + esc(cur.periodTitle) + '</h1>' +
        '<div class="b4-a4-meta">' +
          '<span>专刊编号：' + esc(cur.issueCode) + '</span>' +
          '<span>整编成稿日期：' + esc(cur.compiledDate) + '</span>' +
          '<span>数据核对：' + auditPending + '</span>' +
        '</div>' +
      '</header>' +

      '<div class="b4-a4-metrics">' +
        (cur.headlineMetrics || []).map(m =>
          '<div class="b4-a4-metric">' +
            '<span>' + esc(m.label) + '</span>' +
            '<strong>' + esc(m.value) + ' <small>' + esc(m.unit) + '</small></strong>' +
            '<em>' + esc(m.sub) + '</em>' +
          '</div>'
        ).join('') +
      '</div>' +

      '<section class="b4-a4-takeaways">' +
        '<h2>核心研判提要</h2>' +
        '<ol>' +
          (cur.keyTakeaways || []).map(t => '<li>' + esc(t) + '</li>').join('') +
        '</ol>' +
      '</section>' +

      (cur.sections || []).map(sec =>
        '<section class="b4-a4-sec">' +
          '<h2>' + esc(sec.heading) + '</h2>' +
          (sec.paragraphs || []).filter(Boolean).map(p => '<p>' + esc(p) + '</p>').join('') +
          (sec.customTables || []).map(renderCustomTable).join('') +
        '</section>'
      ).join('') +

      '<footer class="b4-a4-footer">' +
        '<div><strong>权威旗舰报告溯源：</strong>' +
          (cur.sources || []).map(s =>
            '<a href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer">' + esc(s.title) + '（' + esc(s.publishDate) + '）↗</a>'
          ).join(' · ') +
        '</div>' +
        '<div class="b4-a4-rule">' + esc(cur.scopeBoundary || '') + '</div>' +
      '</footer>' +
    '</article>';
  }

  function renderMonthlyBriefs(mount, focusId) {
    mount.innerHTML = '<p class="b1-loading" role="status">正在加载《每周能源电力供需参阅周报》《月度电力与经济耦合简报》与《专项深度研究专报》归档库…</p>';
    Promise.all([
      fetchJson('data/briefs/weekly-reference-briefs.json'),
      fetchJson('data/briefs/monthly-power-econ-briefs.json'),
      fetchJson('data/briefs/special-research-reports.json')
    ]).then(([wkDoc, moDoc, spDoc]) => {
      if (!mount.isConnected) return;
      const wkList = wkDoc.briefs || [];
      const moList = moDoc.briefs || [];
      const spList = spDoc.briefs || [];

      if (focusId && !['weekly','monthly','special'].includes(focusId) && ![...wkList,...moList,...spList].some(x=>x.briefId===focusId)) {
        mount.innerHTML='<p class="li-empty">未收录所选期次，不以其他稿件替代。<a href="#briefs">返回归档目录</a></p>';
        return;
      }
      const isSpecialFocus = focusId === 'special' || (typeof focusId === 'string' && focusId.startsWith('SPECIAL-'));
      const isMonthlyFocus = focusId === 'monthly' || (typeof focusId === 'string' && focusId.startsWith('BRIEF-ECON-'));
      let mode = isSpecialFocus ? 'special' : (isMonthlyFocus ? 'monthly' : 'weekly');

      let wkId = (typeof focusId === 'string' && wkList.some(b => b.briefId === focusId))
        ? focusId
        : (wkList[0]?.briefId || '');
      let moId = (typeof focusId === 'string' && moList.some(b => b.briefId === focusId))
        ? focusId
        : (moList[0]?.briefId || '');
      let spId = (typeof focusId === 'string' && spList.some(b => b.briefId === focusId))
        ? focusId
        : (spList[0]?.briefId || '');

      function draw() {
        const curWk = wkList.find(b => b.briefId === wkId) || wkList[0];
        const curMo = moList.find(b => b.briefId === moId) || moList[0];
        const curSp = spList.find(b => b.briefId === spId) || spList[0];
        const isWeekly = mode === 'weekly';
        const isMonthly = mode === 'monthly';
        const isSpecial = mode === 'special';
        const trig = curMo?.triggerStatus || {};
        const note = isMonthly && curMo ? window.LabBriefing?.reading?.('monthly',curMo) : null;
        const releaseInfo =
              '<div class="b4-trigger-badge">' +
                (isWeekly ? '<strong>资料汇编 · 引用前须复核　</strong>' : '') +
                (isWeekly
                  ? '<span>本期发布日历：' + calendarStatus(curWk?.calendarAntiOmissionChecklist) + (curWk?.historyStatus === 'incomplete' ? ' · 历史资料不全' : '') + '</span>'
                  : (isMonthly
                    ? '<span>' + (trig.dualSourceReady === true && trig.nbsIndustrialMonth === curMo?.targetMonth && trig.neaElectricityMonth === curMo?.targetMonth
                      ? '统计局工业月报 ' + esc(trig.nbsIndustrialMonth) + '（' + esc(trig.nbsPublishDate) + '）· 能源局用电月报 ' + esc(trig.neaElectricityMonth) + '（' + esc(trig.neaPublishDate) + '）'
                      : '双源统计期待确认') + ' · ' + esc(monthlyAuditStatus(curMo)) + '</span>'
                    : '<span>专项数据核对：' + auditPending + '</span>')) +
              '</div>';
        const activeList = isWeekly ? wkList : (isMonthly ? moList : spList);
        const activeId = isWeekly ? curWk?.briefId : (isMonthly ? curMo?.briefId : curSp?.briefId);
        if (activeId && typeof history !== 'undefined' && history.replaceState && (focusId || mode!=='weekly' || activeId!==wkList[0]?.briefId || location.hash.startsWith('#briefs/'))) {
          history.replaceState(history.state,'','#briefs/'+encodeURIComponent(activeId));
        }

        mount.innerHTML =
          '<section class="b1-wrap b4-briefs-wrap">' +
            (window.LabBriefing?.sheet(mode, isWeekly ? curWk : isMonthly ? curMo : curSp) || '') +
            '<div class="b5-brief-tabs b4-no-print" role="tablist" aria-label="切换每周参阅周报、月度耦合简报与专项深度研究专报">' +
              '<button type="button" role="tab" aria-selected="' + isWeekly + '" class="b5-brief-tab' + (isWeekly ? ' is-active' : '') + '" data-brief-mode="weekly">' +
                '<strong>《每周能源电力供需参阅周报》</strong>' +
                '<span>按周整编 · 各期附数据发布日历及资料范围</span>' +
              '</button>' +
              '<button type="button" role="tab" aria-selected="' + isMonthly + '" class="b5-brief-tab' + (isMonthly ? ' is-active' : '') + '" data-brief-mode="monthly">' +
                '<strong>《月度电力与经济耦合简报》</strong>' +
                '<span>按统计局、能源局共同统计期整编 · ' + (moDoc.latestMatchedMonth ? '最新 ' + esc(moDoc.latestMatchedMonth) + ' 期' : '最新共同月份待确认') + '</span>' +
              '</button>' +
              '<button type="button" role="tab" aria-selected="' + isSpecial + '" class="b5-brief-tab' + (isSpecial ? ' is-active' : '') + '" data-brief-mode="special">' +
                '<strong>《专项深度研究专报（' + spList.length + '篇）》</strong>' +
                '<span>“十五五”规划 · 中美日欧算力用电 · 车网互动 · 绿氢替代</span>' +
              '</button>' +
            '</div>' +

            '<div class="b4-brief-toolbar b4-no-print">' +
              (note ? '' : releaseInfo) +
              '<div class="b4-brief-actions">' +
                '<label for="b4-issue-sel" class="b4-sr-label">期次选择：</label>' +
                '<select id="b4-issue-sel" class="b4-issue-select" aria-label="切换简报或专报期次">' +
                  activeList.map(b =>
                    '<option value="' + esc(b.briefId) + '"' + (b.briefId === activeId ? ' selected' : '') + '>' +
                      esc(b.issueCode) +
                    '</option>'
                  ).join('') +
                '</select>' +
                '<button type="button" class="b4-print-btn" id="b4-print-trigger">' + (note?'打印 / 导出 PDF':'打印 / 导出白底 A4 PDF') + '</button>' +
                (isWeekly
                  ? '<a class="b4-goto-econ" href="#data/calendar">打开数据发布日历 ↗</a>'
                  : (isMonthly
                    ? '<a class="b4-goto-econ" href="#econ">' + (note?'核对用电底表 ↗':'查看“电力看经济”底表 ↗') + '</a>'
                    : '<a class="b4-goto-econ" href="' + esc(curSp?.linkedWorkbenchRoute || '#tools/midlong-forecast') + '">' + esc(curSp?.linkedWorkbenchLabel || '打开配套预测工作台 ↗') + '</a>')) +
              '</div>' +
            '</div>' +
            (isSpecial && spList.length > 1
              ? '<div class="s2-subtabs b4-no-print" role="group" aria-label="切换专项深度研究专报" style="margin-bottom:0.85rem">' +
                  spList.map(sp => '<button type="button" data-sp-id="' + esc(sp.briefId) + '" aria-pressed="' + (sp.briefId === curSp?.briefId) + '">' + esc(sp.shortTabTitle || sp.issueCode) + '</button>').join('') +
                '</div>'
              : '') +

            (isWeekly
              ? (curWk ? renderWeeklySheet(curWk) : '<div class="li-empty">暂无周报。</div>')
              : (isMonthly
                ? (curMo ? renderMonthlySheet(curMo,note,releaseInfo) : '<div class="li-empty">暂无月报。</div>')
                : (curSp ? renderSpecialSheet(curSp) : '<div class="li-empty">暂无专项专报。</div>'))) +


          '</section>';

        const sel = mount.querySelector('#b4-issue-sel');
        if (sel) {
          sel.addEventListener('change', e => {
            if (isWeekly) wkId = e.target.value;
            else if (isMonthly) moId = e.target.value;
            else spId = e.target.value;
            draw();
            mount.querySelector('#b4-issue-sel')?.focus({preventScroll:true});
          });
        }
        const printBtn = mount.querySelector('#b4-print-trigger');
        if (printBtn) {
          printBtn.addEventListener('click', () => window.print());
        }
        const legacyDetails = mount.querySelector('#b4-legacy-samples');
        const legacyHost = mount.querySelector('#b4-legacy-host');
        if (legacyDetails && legacyHost) {
          legacyDetails.addEventListener('toggle', () => {
            if (!legacyDetails.open || legacyHost.childElementCount) return;
            if (window.LabEnsureScripts) {
              window.LabEnsureScripts(['knowledge-graph.js', 'series-browser.js', 'resources.js']).then(() => {
                if (window.LabResources && window.LabResources.products) {
                  window.LabResources.products(legacyHost);
                }
              });
            }
          });
        }
      }

      mount.addEventListener('click', e => {
        const tabBtn = e.target.closest('[data-brief-mode]');
        if (tabBtn) {
          mode = tabBtn.dataset.briefMode;
          draw();
          return;
        }
        const spBtn = e.target.closest('[data-sp-id]');
        if (spBtn) {
          mode = 'special';
          spId = spBtn.dataset.spId;
          draw();
        }
      });

      draw();
    }).catch(err => {
      if (mount.isConnected) {
        mount.innerHTML = '<div class="li-empty">参阅周报、月度简报与专项专报加载失败：' + esc(err.message) + '</div>';
      }
    });
  }

  window.LabBatch4Econ = {
    renderSouthernStudy,
    renderEconMonitor,
    renderMonthlyBriefs
  };
})();
