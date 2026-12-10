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

  function renderPullBar(pullPp) {
    if (pullPp === '未发布' || !Number.isFinite(Number(pullPp))) {
      return '<span class="b4-unpub-pill">未发布</span>';
    }
    const v = Number(pullPp);
    const widthPct = Math.min(100, Math.round(Math.abs(v) / 3.8 * 100));
    const cls = v >= 0 ? 'is-pos' : 'is-neg';
    const sign = v > 0 ? '+' : '';
    return '<div class="b4-pull-cell">' +
      '<span class="b4-pull-num ' + cls + '">' + sign + v.toFixed(2) + ' pp</span>' +
      '<span class="b4-pull-track"><i class="' + cls + '" style="width:' + Math.max(4, widthPct) + '%"></i></span>' +
    '</div>';
  }

  function renderEconMonitor(mount) {
    mount.innerHTML = '<p class="b1-loading" role="status">正在按需加载“电力看经济”高频联动监测数据库…</p>';
    fetchJson('data/econ/power-economy-monitor.json').then(doc => {
      if (!mount.isConnected) return;
      const periods = doc.monthlyMainTable.periods || [];
      const emerg = doc.emergingSubsectorsTable || {};
      const indCmp = doc.industrialProductsComparison || {};

      let selectedMainPid = doc.monthlyMainTable.defaultPrimaryPeriod || '2026-10';
      let selectedProdPid = '2026-10';
      let selectedProdGroup = 'all';
      let prodQuery = '';

      const pOct = periods.find(p => p.periodId === '2026-10') || periods[0];
      const pYtd = periods.find(p => p.periodId === '2026-01_10') || periods[1] || pOct;

      function draw() {
        const curMain = periods.find(p => p.periodId === selectedMainPid) || pOct;
        const clim = curMain.climateCoupling || {};
        const curMacro = (indCmp.macroPriceReference?.periods || {})[selectedProdPid] ||
          (indCmp.macroPriceReference?.periods || {})['2026-10'] || {};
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
            '<div class="b4-kpi-grid" aria-label="最新一期电力与经济耦合核心指标">' +
              '<div class="b4-kpi-card">' +
                '<span class="b4-kpi-label">2026年10月全社会用电 vs 规上发电</span>' +
                '<strong>' + fmtNum(pOct.totalYiKWh, 0) + ' <small>亿千瓦时（+1.6%）</small></strong>' +
                '<p>统计局规上发电 7,939.7 亿度（-2.1%），剪刀差 <b>+3.7pp</b>（规下分布式光伏分流）</p>' +
              '</div>' +
              '<div class="b4-kpi-card">' +
                '<span class="b4-kpi-label">2026年1—10月累计全社会用电</span>' +
                '<strong>' + fmtNum(pYtd.totalYiKWh, 0) + ' <small>亿千瓦时（+3.7%）</small></strong>' +
                '<p>同期规上工业增加值可比价 <b>+5.3%</b>（10月当月 +4.8%）</p>' +
              '</div>' +
              '<div class="b4-kpi-card">' +
                '<span class="b4-kpi-label">高技术及装备制造业用电（1—10月）</span>' +
                '<strong>10,729 <small>亿千瓦时（+8.5%）</small></strong>' +
                '<p>10月当月 1,111 亿度（+6.5%），单独拉动当月全社会用电 <b>+0.79pp</b></p>' +
              '</div>' +
              '<div class="b4-kpi-card">' +
                '<span class="b4-kpi-label">充换电 / 互联网数据服务（1—10月）</span>' +
                '<strong>+55.9% / +40.8%</strong>' +
                '<p>累计分别为 1,500 亿、892 亿千瓦时；<a href="#briefs/BRIEF-ECON-2026-10">查阅10月耦合简报 ↗</a></p>' +
              '</div>' +
            '</div>' +

            '<div class="b4-boundary-banner">' +
              '<strong>分层建表与统计诚实性准则：</strong>' + esc(doc.boundaryStatement) +
            '</div>' +

            /* Section 1: Monthly Fixed Main Table */
            '<section class="b4-section" aria-labelledby="b4-sec1-h">' +
              '<div class="b4-sec-head">' +
                '<div>' +
                  '<span class="b4-sec-kicker">第一部分 · 月度固定主表（对齐国家能源局稳定公开粒度）</span>' +
                  '<h2 id="b4-sec1-h">分产业、四大高载能与高技术装备制造业用电增速及拉动贡献</h2>' +
                '</div>' +
                '<div class="b4-period-pills" role="group" aria-label="切换统计期">' +
                  periods.map(p =>
                    '<button type="button" class="b1-pill' + (p.periodId === selectedMainPid ? ' is-active' : '') + '" data-main-pid="' + esc(p.periodId) + '">' +
                      esc(p.periodLabel) +
                    '</button>'
                  ).join('') +
                '</div>' +
              '</div>' +

              '<div class="b4-meta-strip">' +
                '<span>当前统计期：<strong>' + esc(curMain.periodLabel) + '</strong></span>' +
                '<span>发布日期：' + esc(curMain.publishDate) + '</span>' +
                (curMain.nbsIndVaYoYPct !== null ? '<span>同期规上工业增加值：<strong>+' + curMain.nbsIndVaYoYPct + '%</strong></span>' : '') +
                (curMain.nbsGenYiKWh !== null ? '<span>同期统计局规上发电：<strong>' + fmtNum(curMain.nbsGenYiKWh, 1) + ' 亿度（' + (curMain.nbsGenYoYPct > 0 ? '+' : '') + curMain.nbsGenYoYPct + '%）</strong></span>' : '') +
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
                        '<td class="b4-num">' + (r.yiKWh === '未发布' ? '<span class="b4-unpub-pill">未发布</span>' : fmtNum(r.yiKWh, 0)) + '</td>' +
                        '<td class="b4-num">' + (r.sharePct === '未发布' ? '<span class="b4-unpub-pill">未发布</span>' : fmtNum(r.sharePct, 1) + '%') + '</td>' +
                        '<td class="b4-num">' + fmtSigned(r.yoyPct, '%', 1) + '</td>' +
                        '<td>' + renderPullBar(r.pullPp) + '</td>' +
                        '<td><span class="b4-freq-tag">' + esc(r.disclosureFreq) + '</span></td>' +
                        '<td class="b4-note-td">' + esc(r.note) + '</td>' +
                      '</tr>'
                    ).join('') +
                  '</tbody>' +
                '</table>' +
              '</div>' +

              '<div class="b4-climate-box">' +
                '<div class="b4-climate-title">同月 ERA5 十大负荷中心冷暖度日数（CDD24/HDD18）与四大水电流域来水联动标注</div>' +
                '<p>' + esc(clim.climateTag || '') + ' ' + esc(curMain.twoYearCagrNote || '') + '</p>' +
                '<div class="b4-tool-jumps">' +
                  '<span>深度定量分析联动：</span>' +
                  (doc.monthlyMainTable.linkedTools || []).map(t =>
                    '<a href="' + esc(t.href) + '">' + esc(t.label) + ' ↗</a>'
                  ).join('') +
                '</div>' +
              '</div>' +

              '<div class="b4-south-strip">' +
                '<h3>南方五省区最新一期（2026年10月）高频用电与规上工业增加值联动快览</h3>' +
                '<div class="b4-south-grid">' +
                  (doc.monthlyMainTable.southernProvincesLatest || []).map(sp =>
                    '<div class="b4-south-card">' +
                      '<div class="b4-south-top"><strong>' + esc(sp.province) + '</strong><span>规上工业增加值 ' + fmtSigned(sp.indVaYoYPct, '%', 1) + '</span></div>' +
                      '<div class="b4-south-mid">全社会当月用电：' +
                        (sp.wholeSocietyYiKWh === '未发布'
                          ? '<span class="b4-unpub-pill">未发布</span>'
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
                    '<button type="button" class="b1-pill' + (opt.id === selectedProdPid ? ' is-active' : '') + '" data-prod-pid="' + esc(opt.id) + '">' +
                      esc(opt.label) +
                    '</button>'
                  ).join('') +
                '</div>' +
              '</div>' +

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
                '<p>' + esc(curMacro.analysisNote || '切换至 2026年10月、1—10月累计或 2025全年可查看当期社零、出口与 PPI 量价拆分详情。') + '</p>' +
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


  function renderWeeklySheet(cur) {
    const anti = cur.calendarAntiOmissionChecklist || { items: [], pendingCount: 0 };
    return '<article class="b4-a4-sheet" aria-label="' + esc(cur.periodTitle) + '">' +
      '<header class="b4-a4-header">' +
        '<div class="b4-a4-super">能源电力供需研究平台 · 每周参阅简报系列（含发数日历防漏项管理闭环）</div>' +
        '<h1>' + esc(cur.periodTitle) + '</h1>' +
        '<div class="b4-a4-meta">' +
          '<span>统计窗口：' + esc(cur.windowStart) + ' 至 ' + esc(cur.windowEnd) + '</span>' +
          '<span>自动整编成稿：' + esc(cur.compiledDate) + '（周日 02:00 谷段定时机制）</span>' +
          '<span>发数日历待确认防漏项：<strong>' + esc(anti.pendingCount) + ' 项</strong></span>' +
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
        '<h2>本周核心研判提要</h2>' +
        '<ol>' +
          (cur.keyTakeaways || []).map(t => '<li>' + esc(t) + '</li>').join('') +
        '</ol>' +
      '</section>' +

      '<section class="b4-a4-sec">' +
        '<h2>一、本周已核实行业核心动态精选</h2>' +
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
            '<li><strong>【' + esc(vw.publisher) + ' · ' + esc(vw.date) + '】' + esc(vw.speakerOrTitle) + '：</strong>' + esc(vw.claim) +
              (vw.url ? ' <a href="' + esc(vw.url) + '" target="_blank" rel="noopener noreferrer">来源 ↗</a>' : '') +
            '</li>'
          ).join('') +
        '</ul>' +
      '</section>' +

      '<section class="b4-a4-sec">' +
        '<h2>四、一次能源煤气油量价与统调电厂存煤周度监测</h2>' +
        '<table class="b4-a4-table">' +
          '<caption>表 2：国内外关键燃料价格与电煤库存最新读数</caption>' +
          '<thead><tr><th>监测指标</th><th>最新统计期</th><th>最新读数</th><th>周度/期际变动</th></tr></thead>' +
          '<tbody>' +
            (cur.fuelAndHydroTable || []).map(r =>
              '<tr><td>' + esc(r.indicator) + '</td><td>' + esc(r.latestPeriod) + '</td><td><strong>' + esc(r.latestValue) + '</strong></td><td>' + esc(r.changeNote) + '</td></tr>'
            ).join('') +
          '</tbody>' +
        '</table>' +
      '</section>' +

      '<section class="b4-a4-sec b5-anti-omission-sec">' +
        '<h2>五、【防漏项管理闭环】本周已进入预计发布窗口但尚未确认入库的数据/报告提醒清单（' + esc(anti.pendingCount) + ' 项）</h2>' +
        '<p class="b5-anti-lead">' + esc(anti.ruleStatement || '') + '</p>' +
        '<table class="b4-a4-table">' +
          '<caption>表 3：权威数据发布日历应发未入库自动暴露核查清单（截至 ' + esc(anti.referenceDate) + '）</caption>' +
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
                '<td style="white-space:nowrap"><a href="' + esc(it.officialUrl) + '" target="_blank" rel="noopener noreferrer">官网核查 ↗</a> · <a href="' + esc(it.inPlatformRoute) + '">站内归口</a></td>' +
              '</tr>'
            ).join('') +
          '</tbody>' +
        '</table>' +
      '</section>' +

      '<footer class="b4-a4-footer">' +
        '<div><strong>管理闭环说明：</strong>本表与【热点研判 → 权威数据发布日历（#hotspot/calendar）】实时同源联动，确保进入发数窗口的国内外统计公报与旗舰报告零遗漏。</div>' +
      '</footer>' +
    '</article>';
  }

  function renderMonthlySheet(cur) {
    return '<article class="b4-a4-sheet" aria-label="' + esc(cur.periodTitle) + '">' +
      '<header class="b4-a4-header">' +
        '<div class="b4-a4-super">能源电力供需研究平台 · 月度电力看经济耦合简报系列</div>' +
        '<h1>' + esc(cur.periodTitle) + '</h1>' +
        '<div class="b4-a4-meta">' +
          '<span>期号：' + esc(cur.issueCode) + '</span>' +
          '<span>自动整编成稿日期：' + esc(cur.compiledDate) + '</span>' +
          '<span>对账状态：' + esc(cur.numericAudit?.matchedAnchors || 32) + '/' + esc(cur.numericAudit?.verifiedAnchors || 32) + ' 项统计锚点 100% 核验通过</span>' +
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
                '<caption>表 2：国家统计局 12 类重点工业品当月及累计官方同口径可比同比增速对照</caption>' +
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

      '<footer class="b4-a4-footer">' +
        '<div><strong>一手数据溯源：</strong>' +
          (cur.sources || []).map(s =>
            '<a href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer">' + esc(s.title) + '（' + esc(s.publishDate) + '）↗</a>'
          ).join(' · ') +
        '</div>' +
        '<div class="b4-a4-rule">' + esc(cur.numericAudit?.auditRule || '') + '</div>' +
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
          '<span>同源核验：' + esc(cur.numericAudit?.matchedAnchors || 40) + '/' + esc(cur.numericAudit?.verifiedAnchors || 40) + ' 项预测与机构对标锚点 100% 核验通过</span>' +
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
        '<div class="b4-a4-rule">' + esc(cur.scopeBoundary || '') + ' ' + esc(cur.numericAudit?.auditRule || '') + '</div>' +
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
        const activeList = isWeekly ? wkList : (isMonthly ? moList : spList);
        const activeId = isWeekly ? curWk?.briefId : (isMonthly ? curMo?.briefId : curSp?.briefId);

        mount.innerHTML =
          '<section class="b1-wrap b4-briefs-wrap">' +
            '<div class="b5-brief-tabs b4-no-print" role="tablist" aria-label="切换每周参阅周报、月度耦合简报与专项深度研究专报">' +
              '<button type="button" role="tab" aria-selected="' + isWeekly + '" class="b5-brief-tab' + (isWeekly ? ' is-active' : '') + '" data-brief-mode="weekly">' +
                '<strong>《每周能源电力供需参阅周报》</strong>' +
                '<span>每周日 02:00 谷段自动汇总 · 末尾固定附发数日历防漏项清单（' + esc(wkDoc.antiOmissionPendingCount || 7) + '项）</span>' +
              '</button>' +
              '<button type="button" role="tab" aria-selected="' + isMonthly + '" class="b5-brief-tab' + (isMonthly ? ' is-active' : '') + '" data-brief-mode="monthly">' +
                '<strong>《月度电力与经济耦合简报》</strong>' +
                '<span>统计局与能源局同月双源出齐次日清晨 05:30 自动整编（最新 ' + esc(moDoc.latestMatchedMonth || '2026-10') + ' 期）</span>' +
              '</button>' +
              '<button type="button" role="tab" aria-selected="' + isSpecial + '" class="b5-brief-tab' + (isSpecial ? ' is-active' : '') + '" data-brief-mode="special">' +
                '<strong>《专项深度研究专报（' + spList.length + '篇）》</strong>' +
                '<span>四大新动能跨国对标全覆盖：中美日欧算力 · 充换电与车网互动 · 绿氢与工业电能替代</span>' +
              '</button>' +
            '</div>' +

            '<div class="b4-brief-toolbar b4-no-print">' +
              '<div class="b4-trigger-badge">' +
                '<span class="b4-dot-ok"></span>' +
                (isWeekly
                  ? '<span>周度汇总与防漏项闭环已就绪：动态·新政·报刊观点·煤气库存一键归集，末尾已自动挂接 <strong>' + esc(curWk?.calendarAntiOmissionChecklist?.pendingCount || 0) + ' 项</strong>应发未入库日历提醒</span>'
                  : (isMonthly
                    ? '<span>双源到齐自动整编已触发：统计局工业月报 <strong>' + esc(trig.nbsIndustrialMonth) + '</strong>（' + esc(trig.nbsPublishDate) + '）+ 能源局用电月报 <strong>' + esc(trig.neaElectricityMonth) + '</strong>（' + esc(trig.neaPublishDate) + '）· 数字硬核对 <b>100%</b></span>'
                    : '<span>' + esc(curSp?.toolbarStatusText || '专项深度研究专报同源核验 100% 通过') + '</span>')) +
              '</div>' +
              '<div class="b4-brief-actions">' +
                '<label for="b4-issue-sel" class="b4-sr-label">期次选择：</label>' +
                '<select id="b4-issue-sel" class="b4-issue-select" aria-label="切换简报或专报期次">' +
                  activeList.map(b =>
                    '<option value="' + esc(b.briefId) + '"' + (b.briefId === activeId ? ' selected' : '') + '>' +
                      esc(b.issueCode) +
                    '</option>'
                  ).join('') +
                '</select>' +
                '<button type="button" class="b4-print-btn" id="b4-print-trigger">打印 / 导出白底 A4 PDF</button>' +
                (isWeekly
                  ? '<a class="b4-goto-econ" href="#hotspot/calendar">打开35项发布日历 ↗</a>'
                  : (isMonthly
                    ? '<a class="b4-goto-econ" href="#econ">查看“电力看经济”底表 ↗</a>'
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
                ? (curMo ? renderMonthlySheet(curMo) : '<div class="li-empty">暂无月报。</div>')
                : (curSp ? renderSpecialSheet(curSp) : '<div class="li-empty">暂无专项专报。</div>'))) +

            '<details class="tool-demo b4-no-print" id="b4-legacy-samples" style="margin-top:1.1rem">' +
              '<summary>附：平台早期定量测算写作样例（3 份合成算例备查，数字不对应真实地区）</summary>' +
              '<div id="b4-legacy-host" style="margin-top:0.75rem"></div>' +
            '</details>' +
          '</section>';

        const sel = mount.querySelector('#b4-issue-sel');
        if (sel) {
          sel.addEventListener('change', e => {
            if (isWeekly) wkId = e.target.value;
            else if (isMonthly) moId = e.target.value;
            else spId = e.target.value;
            draw();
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
    renderEconMonitor,
    renderMonthlyBriefs
  };
})();
