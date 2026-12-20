(() => {
  'use strict';

  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));

  const clean = v => String(v ?? '').normalize('NFKC').toLowerCase();
  const cache = new Map();

  function fetchJson(url) {
    if (cache.has(url)) return cache.get(url);
    const req = fetch(url).then(r => {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).catch(err => {
      cache.delete(url);
      throw err;
    });
    cache.set(url, req);
    return req;
  }

  function exportCsv(filename, headers, rows) {
    const cell = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
    const csv = '\uFEFF' + [headers.map(cell).join(','), ...rows.map(r => r.map(cell).join(','))].join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], {type: 'text/csv;charset=utf-8;'}));
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  function linkTripletHtml(item, healthMap) {
    const h = healthMap?.[item.id];
    const broken = h && h.status === 'broken_use_archive';
    return '<div class="b3-links">' +
      (broken ? '<span class="b3-link-warn">原链待更新，建议点存档备份或目录页</span>' : '') +
      '<a href="' + esc(item.directDocUrl) + '" target="_blank" rel="noopener noreferrer">正文/公报直达 ↗</a>' +
      '<a href="' + esc(item.portalDirectoryUrl) + '" target="_blank" rel="noopener noreferrer">官方专栏目录页 ↗</a>' +
      '<a class="is-archive" href="' + esc(item.archiveFallbackUrl) + '" target="_blank" rel="noopener noreferrer">档案馆备份 (archive.org) ↗</a>' +
      '<span class="b3-link-date">链接校验：' + esc(item.lastLinkVerifiedDate) + '</span>' +
    '</div>';
  }

  // 1. 【政策】→ 国内五年规划结构化台账（19套：国家4套 + 南方五省区5套 + 十大对标省10套）
  function renderDomesticPlans(mount) {
    mount.innerHTML = '<div class="b1-wrap"><p class="b1-loading" role="status">正在读取国内顶层制度与 15 省区“十四五”“十五五”规划结构化台账…</p></div>';
    Promise.all([
      fetchJson('./data/planning/domestic-plans.json'),
      fetchJson('./data/planning/link-health-status.json').catch(() => ({byId: {}})),
    ]).then(([dom, health]) => {
      if (!mount.isConnected) return;
      const ledgers = dom.ledgers || [];
      const st = dom.stats || {};
      const healthMap = health.byId || {};

      let activeGroup = '';
      let query = '';

      mount.innerHTML =
        '<div class="b1-wrap">' +
          '<section class="b2-gov-banner" style="background:#FAF9F5;border-color:#E5DFD3;border-left:4px solid #C96442;margin-bottom:0.75rem;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.75rem">' +'<div><strong style="color:#1F1E1B">深度剖析专题已上线：</strong><span style="color:#4A463F">如需系统查阅国家“1+6”规划体系、国网/南网“十五五”路线图横比与全国 31 省区四大功能阵营逐省矛盾及破局路径，请进入全景剖析台或阅读第 4 号白底 A4 深度专报。</span></div>' +'<div style="display:flex;gap:0.5rem;flex-wrap:wrap"><a href="#policy/15fyp" class="s2-btn" style="text-decoration:none">进入全国及31省“十五五”规划深度剖析 ↗</a><a href="#briefs/SPECIAL-15FYP-2026-2030" class="s2-btn is-ghost" style="text-decoration:none">阅读白底 A4 深度专报 ↗</a></div>' +'</section>' +
          '<section class="b2-gov-banner">' +
            '<div><strong>口径与实绩对齐准则：</strong>' + esc(dom.governanceRule || '') + '</div>' +
          '</section>' +
          '<div class="b1-toolbar">' +
            '<div class="b1-pills" role="group" aria-label="国内规划层级筛选">' +
              '<button type="button" data-dom-grp="" aria-pressed="true">全部国内台账 (' + ledgers.length + ')</button>' +
              '<button type="button" data-dom-grp="national_top" aria-pressed="false">国家顶层法律与五年规划 (' + (st.nationalTopCount || 4) + ')</button>' +
              '<button type="button" data-dom-grp="south5" aria-pressed="false">南方五省区纵向台账 (' + (st.south5Count || 5) + ')</button>' +
              '<button type="button" data-dom-grp="top10_benchmark" aria-pressed="false">国内十大代表对标省 (' + (st.benchmark10Count || 10) + ')</button>' +
            '</div>' +
            '<div class="b2-tbl-controls">' +
              '<label class="b1-search"><span>按省区、指标或规划关键词检索</span>' +
                '<input type="search" id="b3-dom-q" placeholder="如：广东、云南、江苏、山东、内蒙古、西电东送、新型储能、非化石比重、884号…">' +
              '</label>' +
              '<button type="button" class="b1-outline-btn" id="b3-dom-csv">导出国内19套规划台账 CSV ↓</button>' +
            '</div>' +
          '</div>' +
          '<div class="b1-status" id="b3-dom-status" aria-live="polite"></div>' +
          '<div class="b1-term-list" id="b3-dom-list"></div>' +
        '</div>';

      const listEl = mount.querySelector('#b3-dom-list');
      const statusEl = mount.querySelector('#b3-dom-status');
      const qInput = mount.querySelector('#b3-dom-q');
      const csvBtn = mount.querySelector('#b3-dom-csv');

      function getFiltered() {
        const words = clean(query).trim().split(/\s+/).filter(Boolean);
        return ledgers.filter(x => {
          if (activeGroup && x.group !== activeGroup) return false;
          if (!words.length) return true;
          const hay = clean([
            x.id, x.regionName, x.title, x.issuingBody,
            x.plan14thOriginal, x.plan14thMidtermEval, x.actual2025Completion, x.plan15thTargets
          ].join(' '));
          return words.every(w => hay.includes(w));
        });
      }

      function draw() {
        const rows = getFiltered();
        statusEl.textContent = '共展示 ' + rows.length + ' / ' + ledgers.length + ' 套国内能源电力五年规划与顶层制度台账';
        if (!rows.length) {
          listEl.innerHTML = '<p class="b1-empty">未找到匹配的规划台账，请放宽检索词或切换分组。</p>';
          return;
        }
        listEl.innerHTML = rows.map(x =>
          '<article class="b1-term-card b3-plan-card" id="' + esc(x.id) + '">' +
            '<header class="b1-term-head">' +
              '<div class="b2-mech-top">' +
                '<div><span class="b1-tag">' + esc(x.regionName) + '</span><span class="b3-subtag">' + esc(x.groupLabel) + '</span><span class="b1-code">' + esc(x.id) + '</span></div>' +
                '<span class="b2-verify-stamp">' + esc(x.planningHorizon) + '</span>' +
              '</div>' +
              '<h3>' + esc(x.title) + '</h3>' +
              '<div class="b3-caliber-row"><span>发布机构：' + esc(x.issuingBody) + '</span><span>时间口径：' + esc(x.calendarBasis) + '</span><span>统计边界：' + esc(x.elecMetricBasis) + '</span></div>' +
            '</header>' +

            '<div class="b3-four-grid">' +
              '<div><h4>① “十四五”规划原定核心目标</h4><p>' + esc(x.plan14thOriginal) + '</p></div>' +
              '<div><h4>② “十四五”中期评估调整与演进</h4><p>' + esc(x.plan14thMidtermEval) + '</p></div>' +
              '<div class="is-actual"><h4>③ 2025 年收官实际完成值（站内底表对齐）</h4><p>' + esc(x.actual2025Completion) + '</p></div>' +
              '<div class="is-next"><h4>④ “十五五”规划目标与主攻方向</h4><p>' + esc(x.plan15thTargets) + '</p></div>' +
            '</div>' +

            ((x.keyQuantitativeIndicators || []).length ? (
              '<div class="b1-table-wrap b3-mini-tbl"><table class="b1-table"><thead><tr><th>关键指标</th><th>十四五目标/定位</th><th>2025年实际完成值</th><th>十五五目标/核录状态</th></tr></thead><tbody>' +
              x.keyQuantitativeIndicators.map(k =>
                '<tr><th scope="row">' + esc(k.metric) + '</th><td>' + esc(k.target14th) + '</td><td><strong>' + esc(k.actual2025) + '</strong></td><td>' + esc(k.target15th) + '</td></tr>'
              ).join('') + '</tbody></table></div>'
            ) : '') +

            '<footer class="b1-term-foot">' +
              linkTripletHtml(x, healthMap) +
              '<div class="b1-chips">' +
                (x.inPlatformPolicyIds || []).map(pid => '<a class="b1-rt-chip" href="#policy/' + encodeURIComponent(pid) + '">站内政策原文 →</a>').join('') +
                (x.inPlatformDemandRoute ? '<a class="b1-kg-chip" href="' + esc(x.inPlatformDemandRoute) + '">本省发用电实测库 →</a>' : '') +
              '</div>' +
            '</footer>' +
          '</article>'
        ).join('');
      }

      mount.addEventListener('click', e => {
        const btn = e.target.closest('[data-dom-grp]');
        if (!btn) return;
        activeGroup = btn.dataset.domGrp || '';
        mount.querySelectorAll('[data-dom-grp]').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
        draw();
      });
      if (qInput) qInput.addEventListener('input', () => { query = qInput.value; draw(); });
      if (csvBtn) {
        csvBtn.addEventListener('click', () => {
          const rows = getFiltered();
          exportCsv(
            '国内19套五年能源电力规划结构化台账.csv',
            ['台账编码', '层级分组', '地区', '规划名称', '发布机构', '十四五原定目标', '十四五中期评估与演进', '2025收官实际完成值', '十五五目标与方向', '直达链接', '目录页链接', '存档备份链接'],
            rows.map(x => [x.id, x.groupLabel, x.regionName, x.title, x.issuingBody, x.plan14thOriginal, x.plan14thMidtermEval, x.actual2025Completion, x.plan15thTargets, x.directDocUrl, x.portalDirectoryUrl, x.archiveFallbackUrl])
          );
        });
      }
      draw();
    }).catch(() => {
      if (mount.isConnected) mount.innerHTML = '<p class="b1-empty">国内规划台账加载失败，请刷新页面重试。</p>';
    });
  }

  // 2. 【政策】→ 国外能源电力战略规划台账（42份：第一梯队美欧日韩19份 + 第二梯队南亚东南亚新兴及国际基准23份）
  function renderInternationalPlans(mount) {
    mount.innerHTML = '<div class="b1-wrap"><p class="b1-loading" role="status">正在读取国外 42 份能源电力战略规划台账…</p></div>';
    Promise.all([
      fetchJson('./data/planning/international-plans.json'),
      fetchJson('./data/planning/link-health-status.json').catch(() => ({byId: {}})),
    ]).then(([intl, health]) => {
      if (!mount.isConnected) return;
      const plans = intl.plans || [];
      const st = intl.stats || {};
      const healthMap = health.byId || {};
      const regions = ['北美', '欧洲', '东亚日韩', '南亚与东南亚', '大洋洲·中东·拉美·非', '国际权威组织基准'];

      let tier = '';
      let reg = '';
      let onlyFiscal = false;
      let query = '';

      mount.innerHTML =
        '<div class="b1-wrap">' +
          '<section class="b2-gov-banner">' +
            '<div><strong>跨国口径对齐与防断链保障：</strong>' + esc(intl.governanceRule || '') + '</div>' +
          '</section>' +
          '<div class="b1-toolbar">' +
            '<div class="b1-pills" role="group" aria-label="按梯队筛选">' +
              '<button type="button" data-intl-tier="" aria-pressed="true">全部国外规划 (' + plans.length + ')</button>' +
              '<button type="button" data-intl-tier="tier1" aria-pressed="false">第一梯队 · 美欧日韩 (' + (st.tier1Count || 19) + ')</button>' +
              '<button type="button" data-intl-tier="tier2" aria-pressed="false">第二梯队 · 南亚东南亚新兴与国际组织 (' + (st.tier2Count || 23) + ')</button>' +
              '<button type="button" data-intl-fy="1" aria-pressed="false">仅看财年制国家 (' + (st.fiscalYearPlansCount || 6) + ')</button>' +
            '</div>' +
            '<div class="b1-pills" role="group" aria-label="按区域筛选">' +
              '<button type="button" data-intl-reg="" aria-pressed="true">全部区域</button>' +
              regions.map(r => '<button type="button" data-intl-reg="' + esc(r) + '" aria-pressed="false">' + esc(r) + '</button>').join('') +
            '</div>' +
            '<div class="b2-tbl-controls">' +
              '<label class="b1-search"><span>按国家、规划缩写（如 LTRA / ERAA / PDP8 / RUPTL / ISP / 第7次）或指标检索</span>' +
                '<input type="search" id="b3-intl-q" placeholder="如：日本、越南 PDP8、印尼 RUPTL、德国 EEG、英国 2030、NERC、算力、财年、核电…">' +
              '</label>' +
              '<button type="button" class="b1-outline-btn" id="b3-intl-csv">导出国外42份规划台账 CSV ↓</button>' +
            '</div>' +
          '</div>' +
          '<div class="b1-status" id="b3-intl-status" aria-live="polite"></div>' +
          '<div class="b1-term-list" id="b3-intl-list"></div>' +
        '</div>';

      const listEl = mount.querySelector('#b3-intl-list');
      const statusEl = mount.querySelector('#b3-intl-status');
      const qInput = mount.querySelector('#b3-intl-q');
      const csvBtn = mount.querySelector('#b3-intl-csv');

      function getFiltered() {
        const words = clean(query).trim().split(/\s+/).filter(Boolean);
        return plans.filter(p => {
          if (tier && p.tier !== tier) return false;
          if (reg && p.regionGroup !== reg) return false;
          if (onlyFiscal && !p.isFiscalYear) return false;
          if (!words.length) return true;
          const hay = clean([
            p.id, p.countryOrOrg, p.regionGroup, p.titleZh, p.titleOrig,
            p.issuingBody, p.calendarBasis, p.elecMetricBasis,
            p.targets2030, p.targets2035OrLongTerm, p.supplySecurityAndGridFocus
          ].join(' '));
          return words.every(w => hay.includes(w));
        });
      }

      function draw() {
        const rows = getFiltered();
        statusEl.textContent = '共展示 ' + rows.length + ' / ' + plans.length + ' 份国外官方能源电力战略与电网充裕度规划';
        if (!rows.length) {
          listEl.innerHTML = '<p class="b1-empty">未找到匹配的国外规划条目，请放宽筛选条件。</p>';
          return;
        }
        listEl.innerHTML = rows.map(p =>
          '<article class="b1-term-card b3-plan-card" id="' + esc(p.id) + '">' +
            '<header class="b1-term-head">' +
              '<div class="b2-mech-top">' +
                '<div>' +
                  '<span class="b1-tag">' + esc(p.countryOrOrg) + '</span>' +
                  '<span class="b3-subtag">' + esc(p.tier === 'tier1' ? '第一梯队' : '第二梯队') + ' · ' + esc(p.regionGroup) + '</span>' +
                  (p.isFiscalYear ? '<span class="b3-fy-badge">财年口径：' + esc(p.calendarBasis) + '</span>' : '<span class="b3-cy-badge">' + esc(p.calendarBasis) + '</span>') +
                '</div>' +
                '<span class="b2-verify-stamp">规划期：' + esc(p.planningHorizon) + '</span>' +
              '</div>' +
              '<h3>' + esc(p.titleZh) + ' <small class="b3-orig-title">' + esc(p.titleOrig) + '</small></h3>' +
              '<div class="b3-caliber-row"><span>发布机构：' + esc(p.issuingBody) + '</span><span><strong>电量/负荷统计边界：</strong>' + esc(p.elecMetricBasis) + '</span></div>' +
            '</header>' +

            '<div class="b1-term-grid">' +
              '<div><h4>2030 近期与中期量化目标</h4><p>' + esc(p.targets2030) + '</p></div>' +
              '<div class="is-guide"><h4>2035—2050 远期结构与机制设计</h4><p>' + esc(p.targets2035OrLongTerm) + '</p></div>' +
              '<div class="is-warn"><h4>保供充裕度、主干网与口径提示</h4><p>' + esc(p.supplySecurityAndGridFocus) + '</p></div>' +
            '</div>' +

            '<footer class="b1-term-foot">' +
              linkTripletHtml(p, healthMap) +
            '</footer>' +
          '</article>'
        ).join('');
      }

      mount.addEventListener('click', e => {
        const bt = e.target.closest('[data-intl-tier]');
        if (bt) {
          tier = bt.dataset.intlTier || '';
          onlyFiscal = false;
          mount.querySelectorAll('[data-intl-tier]').forEach(b => b.setAttribute('aria-pressed', String(b === bt)));
          const fyBtn = mount.querySelector('[data-intl-fy]');
          if (fyBtn) fyBtn.setAttribute('aria-pressed', 'false');
          draw();
          return;
        }
        const bf = e.target.closest('[data-intl-fy]');
        if (bf) {
          onlyFiscal = !onlyFiscal;
          bf.setAttribute('aria-pressed', String(onlyFiscal));
          draw();
          return;
        }
        const br = e.target.closest('[data-intl-reg]');
        if (br) {
          reg = br.dataset.intlReg || '';
          mount.querySelectorAll('[data-intl-reg]').forEach(b => b.setAttribute('aria-pressed', String(b === br)));
          draw();
        }
      });
      if (qInput) qInput.addEventListener('input', () => { query = qInput.value; draw(); });
      if (csvBtn) {
        csvBtn.addEventListener('click', () => {
          const rows = getFiltered();
          exportCsv(
            '国外42份能源电力战略规划台账.csv',
            ['编码', '梯队', '区域', '国家或组织', '中文名称', '原文名称', '发布机构', '规划期', '公历/财年口径', '电量负荷统计边界', '2030目标', '2035-2050目标与机制', '保供与电网重点', '直达链接', '目录页链接', 'archive备份链接'],
            rows.map(p => [p.id, p.tierLabel, p.regionGroup, p.countryOrOrg, p.titleZh, p.titleOrig, p.issuingBody, p.planningHorizon, p.calendarBasis, p.elecMetricBasis, p.targets2030, p.targets2035OrLongTerm, p.supplySecurityAndGridFocus, p.directDocUrl, p.portalDirectoryUrl, p.archiveFallbackUrl])
          );
        });
      }
      draw();
    }).catch(() => {
      if (mount.isConnected) mount.innerHTML = '<p class="b1-empty">国外战略规划库加载失败，请刷新页面重试。</p>';
    });
  }

  // 3. 【政策】→ 跨省跨国规划目标横向对比总表
  function renderPlanComparisonMatrix(mount) {
    mount.innerHTML = '<div class="b1-wrap"><p class="b1-loading" role="status">正在汇总跨省跨国规划目标对比矩阵…</p></div>';
    Promise.all([
      fetchJson('./data/planning/domestic-plans.json'),
      fetchJson('./data/planning/international-plans.json'),
    ]).then(([dom, intl]) => {
      if (!mount.isConnected) return;
      let tab = 'cn';

      mount.innerHTML =
        '<div class="b1-wrap">' +
          '<div class="b1-toolbar">' +
            '<div class="b1-pills" role="tablist" aria-label="切换国内跨省或国际跨国规划对比表">' +
              '<button type="button" data-pc-tab="cn" aria-pressed="true">国内规划（' + (dom.ledgers || []).length + ' 套）</button>' +
              '<button type="button" data-pc-tab="intl" aria-pressed="false">国外规划与国际基准（' + (intl.plans || []).length + ' 份）</button>' +
            '</div>' +
          '</div>' +
          '<nav class="bn-path" aria-label="规划与预测对照"><strong>规划文件</strong><a href="#views/compare/midlong">对照机构预测与研究情景 ↗</a>' +
          '<span>先核目标性质和适用范围。规划目标、预测值与本次试算分列。</span></nav>' +
          '<div id="b3-pc-host"></div>' +
        '</div>';

      const host = mount.querySelector('#b3-pc-host');
      function draw() {
        if (tab === 'cn') {
          const rows = dom.ledgers || [];
          host.innerHTML =
            '<div class="b1-table-wrap"><table class="b1-table"><thead><tr>' +
              '<th>省区 / 国家层级</th><th>规划台账名称</th><th>“十四五”原定核心目标</th><th>2025 年收官实际完成实绩</th><th>“十五五”公开目标与核心主攻方向</th><th>原文与备份</th>' +
            '</tr></thead><tbody>' +
              rows.map(x =>
                '<tr>' +
                  '<th scope="row">' + esc(x.regionName) + '<div class="b1-td-sub">' + esc(x.groupLabel.replace(/（.*?）/, '')) + '</div></th>' +
                  '<td><strong>' + esc(x.title) + '</strong></td>' +
                  '<td>' + esc(x.plan14thOriginal) + '</td>' +
                  '<td><strong>' + esc(x.actual2025Completion) + '</strong></td>' +
                  '<td>' + esc(x.plan15thTargets) + '</td>' +
                  '<td class="b1-nowrap"><a href="' + esc(x.directDocUrl) + '" target="_blank" rel="noopener noreferrer">官方页 ↗</a><br><a href="' + esc(x.archiveFallbackUrl) + '" target="_blank" rel="noopener noreferrer">存档备份 ↗</a></td>' +
                '</tr>'
              ).join('') +
            '</tbody></table></div>';
        } else {
          const rows = intl.plans || [];
          host.innerHTML =
            '<div class="b1-table-wrap"><table class="b1-table"><thead><tr>' +
              '<th>国家 / 组织</th><th>核心战略规划与期限</th><th>公历 / 财年与电量分母边界</th><th>2030 规划核心目标</th><th>2035—2050 远期路线与保供机制</th><th>双重链接与备份</th>' +
            '</tr></thead><tbody>' +
              rows.map(p =>
                '<tr>' +
                  '<th scope="row">' + esc(p.countryOrOrg) + '<div class="b1-td-sub">' + esc(p.regionGroup) + '</div></th>' +
                  '<td><strong>' + esc(p.titleZh) + '</strong><div class="b1-td-sub">' + esc(p.planningHorizon) + '</div></td>' +
                  '<td>' + (p.isFiscalYear ? '<span class="b3-fy-badge">' + esc(p.calendarBasis) + '</span>' : '<span>' + esc(p.calendarBasis) + '</span>') +
                    '<div class="b1-td-sub">' + esc(p.elecMetricBasis) + '</div></td>' +
                  '<td>' + esc(p.targets2030) + '</td>' +
                  '<td>' + esc(p.targets2035OrLongTerm) + '</td>' +
                  '<td class="b1-nowrap"><a href="' + esc(p.directDocUrl) + '" target="_blank" rel="noopener noreferrer">正文直达 ↗</a><br><a href="' + esc(p.portalDirectoryUrl) + '" target="_blank" rel="noopener noreferrer">目录页 ↗</a><br><a href="' + esc(p.archiveFallbackUrl) + '" target="_blank" rel="noopener noreferrer">存档备份 ↗</a></td>' +
                '</tr>'
              ).join('') +
            '</tbody></table></div>';
        }
      }

      mount.addEventListener('click', e => {
        const btn = e.target.closest('[data-pc-tab]');
        if (!btn) return;
        tab = btn.dataset.pcTab;
        mount.querySelectorAll('[data-pc-tab]').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
        draw();
      });
      draw();
    }).catch(() => {
      if (mount.isConnected) mount.innerHTML = '<p class="b1-empty">跨省跨国规划对比矩阵加载失败，请刷新重试。</p>';
    });
  }

  // 站内综述、机构门户和专项资料的证据效力不同。对比页本身不能作为出处。
  function comparisonSource(raw, title = '') {
    const value = String(raw || '');
    const missing = '<span class="bn-pending">原始出处待核</span>';
    if (!value || value.startsWith('#views/compare')) return missing;
    if (/^#(?:views|trends)\//.test(value)) {
      return '<a href="' + esc(value) + '">站内相关材料 →</a> ' + missing;
    }
    try {
      const url = new URL(value);
      if (!/^https?:$/.test(url.protocol)) return missing;
      const home = url.pathname === '/';
      const issue = title.match(/Electricity (20\d\d)/i)?.[1];
      const edition = url.pathname.match(/\/electricity-(20\d\d)\/?$/i)?.[1];
      if (issue && edition && issue !== edition) {
        return '<a href="' + esc(url.href) + '" target="_blank" rel="noopener noreferrer">现有链接为 ' + edition +
          ' 版 ↗</a> <span class="bn-pending">与 ' + issue + ' 年摘录不符，版本待核</span>';
      }
      return '<a href="' + esc(url.href) + '" target="_blank" rel="noopener noreferrer">' +
        (home ? '机构入口' : '核对来源与版本') + ' ↗</a>' +
        (home ? ' <span class="bn-pending">原文待核</span>' : '');
    } catch { return missing; }
  }

  function outlookTables(rows) {
    const groups = [
      ['outlook', '机构预测与研究情景', '核对基年、预测方法和各情景假设。机构观点及研究推算不作为约束性目标。'],
      ['planning', '规划及配套展望', '规划引用的需求展望与约束性指标应逐项核对，目标性质以正式规划为准。'],
      ['mixed', '规划与机构基准合列', '同一条资料同时引用规划和机构判断，拆出原始依据前，不能把整行数据作为规划目标。'],
      ['unverified', '来源性质待核', '核对原始文件及适用范围后再作比较。']
    ];
    const keys = groups.map(([key]) => key);
    return groups.map(([kind, title, note]) => {
      const records = rows.filter(r => (keys.includes(r.referenceKind) ? r.referenceKind : 'unverified') === kind);
      if (!records.length) return '';
      return '<section class="bn-outlook" data-fc-kind="' + kind + '">' +
        '<h3>' + title + '（' + records.length + ' 组）</h3>' +
        '<p class="bn-scope">' + note + '</p>' +
        '<div class="b1-table-wrap"><table class="b1-table" aria-label="' + title + '"><thead><tr>' +
        '<th>来源及方案</th><th>水平年与范围</th><th>用电量或发电量</th><th class="b3-col-hi">全社会最大负荷</th>' +
        '<th class="b3-col-hi">统调最高负荷</th><th>终端电气化率</th><th>分电源装机与新兴用电</th><th>情景假设与出处</th>' +
        '</tr></thead><tbody>' + records.map(r =>
          '<tr><th scope="row">' + esc(r.institution) + '</th>' +
          '<td><strong>' + esc(r.horizonYear) + '</strong><div class="b1-td-sub">' + esc(r.targetRegion) + '</div></td>' +
          '<td><strong>' + esc(r.demandForecast) + '</strong></td>' +
          '<td class="b3-td-hi">' + esc(r.wholeSocietyPeakLoad) + '</td>' +
          '<td class="b3-td-hi">' + esc(r.dispatchPeakLoad) + '</td>' +
          '<td>' + esc(r.electrificationRate) + '</td><td>' + esc(r.capacityAndEmergingLoad) + '</td>' +
          '<td>' + esc(r.scenarioAssumption) + '<div class="b1-td-sub">' + comparisonSource(r.sourceUrl, r.institution) + '</div></td></tr>'
        ).join('') + '</tbody></table></div></section>';
    }).join('');
  }

  // 4. 【观点】→ 短期（今明两年）与中长期（2030/2035/2060年）分层预测对比表（显式分列全社会最大负荷与统调最高负荷）
  function renderSplitForecastCompare(mount, renderLegacyTopicsFn) {
    mount.innerHTML = '<div class="b1-wrap"><p class="b1-loading" role="status">正在读取短期与中长期多机构分层预测对比表…</p></div>';
    fetchJson('./data/views/forecast-comparisons-split.json').then(fc => {
      if (!mount.isConnected) return;
      const stRows = fc.shortTerm2026_2027 || [];
      const mlRows = fc.midLongTerm2030_2060 || [];
      const initial = location.hash.split('/')[2];
      let mode = ['midlong', 'legacy'].includes(initial) ? initial : 'short';

      mount.innerHTML =
        '<div class="b1-wrap">' +
          '<details class="bn-scope"><summary>查看预测期与负荷口径说明</summary><p>' + esc(fc.governanceRule || '') + '</p></details>' +
          '<div class="b1-toolbar">' +
            '<div class="b1-pills" role="tablist" aria-label="预测对比时间尺度切换">' +
              '<button type="button" data-fc-mode="short" aria-pressed="true">短期预测（2026—2027 年，' + stRows.length + ' 组）</button>' +
              '<button type="button" data-fc-mode="midlong" aria-pressed="false">中长期预测与规划（' + mlRows.length + ' 组）</button>' +
              '<button type="button" data-fc-mode="legacy" aria-pressed="false">分指标专题明细</button>' +
              '<a href="#tools/aidc-forecast" class="kg-chip" style="text-decoration:none;font-weight:600;padding:0.42rem 0.85rem">专项工作台：中美日欧算力用电预测 (2028/2030/2035/2040) ↗</a>' +
            '</div>' +
          '</div>' +
          '<div id="b3-fc-host"></div>' +
        '</div>';

      const host = mount.querySelector('#b3-fc-host');
      function selectMode() {
        mount.querySelectorAll('[data-fc-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.fcMode === mode)));
      }
      selectMode();

      function draw() {
        if (mode === 'short') {
          host.innerHTML =
            '<div class="b2-tbl-header">' +
              '<h2>短期预测对比表（今明两年：2026—2027 年）</h2>' +
              '<p>横向对比国内外权威机构对今明两年全社会用电增速、迎峰度夏/度冬最高负荷、5500大卡动力煤价、国际油气价格与现货市场均价的预测及供需松紧度判断。</p>' +
            '</div>' +
            '<div class="b1-table-wrap"><table class="b1-table"><thead><tr>' +
              '<th>预测机构 / 权威报告</th><th>发布时间与覆盖范围</th><th>今明两年用电增速预测</th><th>迎峰度夏/度冬最高负荷预测</th><th>5500大卡煤价与国际油气预测</th><th>现货电价与供需松紧判断</th><th>核心依据与出处</th>' +
            '</tr></thead><tbody>' +
              stRows.map(r => {
                return '<tr>' +
                  '<th scope="row">' + esc(r.institution) + '</th>' +
                  '<td class="b1-nowrap"><strong>' + esc(r.publishDate) + '</strong><div class="b1-td-sub">' + esc(r.targetRegion) + '</div></td>' +
                  '<td><strong>' + esc(r.demandGrowth2026_2027) + '</strong></td>' +
                  '<td>' + esc(r.peakLoadOutlook) + '</td>' +
                  '<td>' + esc(r.coalOilGasPrice) + '</td>' +
                  '<td>' + esc(r.spotAndAdequacy) + '</td>' +
                  '<td>' + esc(r.basisAndSource) + '<div class="b1-td-sub">' + comparisonSource(r.sourceUrl, r.institution) + '</div></td>' +
                '</tr>';
              }).join('') +
            '</tbody></table></div>';
        } else if (mode === 'midlong') {
          host.innerHTML = '<div class="b2-tbl-header">' +
            '<h2>中长期规划、机构预测与研究情景</h2>' +
            '<p>先核地区、基年和水平年，再核财年与自然年、全社会与统调范围、发电量与用电量、净受入及计量单位。口径不同不可直接排名。未单列的指标不按零处理。</p></div>' +
            '<nav class="bn-path" aria-label="规划与研究情景"><a href="#policy/plan-compare">查阅规划目标</a>' +
            '<a href="#load/scenarios">查看本次研究情景</a><span>本表供对标参考，不改写预测实绩或当前方案。</span></nav>' +
            outlookTables(mlRows);
        } else {
          host.innerHTML = '<div id="b3-legacy-comp"></div>';
          if (typeof renderLegacyTopicsFn === 'function') {
            renderLegacyTopicsFn(host.querySelector('#b3-legacy-comp'));
          }
        }
      }

      mount.addEventListener('click', e => {
        const btn = e.target.closest('[data-fc-mode]');
        if (!btn) return;
        mode = btn.dataset.fcMode;
        selectMode();
        history.replaceState(history.state, '', '#views/compare' + (mode === 'short' ? '' : '/' + mode));
        draw();
      });
      draw();
    }).catch(() => {
      if (mount.isConnected && typeof renderLegacyTopicsFn === 'function') {
        renderLegacyTopicsFn(mount);
      }
    });
  }


  // 5. 【政策】→ 全国“1+6”规划体系、两网路线图与 31 省区“十五五”能源及新型电力系统规划深度剖析 (#policy/15fyp)
  function render15FypPanorama(mount) {
    mount.innerHTML = '<div class="b1-wrap"><p class="b1-loading" role="status">正在加载国家“1+6”顶层规划体系、国网/南网路线图与全国 31 省区“十五五”新型电力系统剖析库…</p></div>';
    fetchJson('./data/planning/china-15fyp-panorama.json').then(pan => {
      if (!mount.isConnected) return;
      const shifts = pan.paradigmShifts || [];
      const suite = pan.nationalSuite1Plus6 || [];
      const metrics = pan.statutoryIndicators15 || [];
      const grids = pan.twoGridsComparison || [];
      const archs = pan.archetypes4 || [];
      const provs = pan.provinces31 || [];
      const hosting = metrics.find(m => m.metric === '配电网承载分布式新能源能力');
      const host25 = Number(hosting?.val2025), host30 = Number(hosting?.val2030);
      const hasHosting = [host25, host30].every(v => Number.isFinite(v) && v > 0);
      // The denominator is the 31 provincial observations, independent of the active filters.
      const demandTotal = provs.reduce((sum, p) => sum + p.actual2025.demandYiKwh, 0);
      const demandByGroup = new Map(archs.map(a => [a.id, provs
        .filter(p => p.archetypeId === a.id)
        .reduce((sum, p) => sum + p.actual2025.demandYiKwh, 0)]));

      const state = {
        secView: 'all', // 'all' | 'national' | 'twogrids' | 'provinces'
        archFilter: '',
        gridFilter: '',
        tagFilter: '',
        q: ''
      };

      function fmtN(n, d = 1) {
        return Number.isFinite(Number(n)) ? Number(n).toLocaleString('zh-CN', {minimumFractionDigits: d, maximumFractionDigits: d}) : '—';
      }

      function buildNationalJumpSvg() {
        const bars = [
          {name: '电力总装机 (亿kW)', v25: 38.9, v30: 54.0, max: 60, unit: '亿kW'},
          {name: '全社会用电 (万亿度)', v25: 10.37, v30: 13.5, max: 15, unit: '万亿度'},
          {name: '非化石发电占比 (%)', v25: 42.3, v30: 50.0, max: 65, unit: '%'},
          {name: '终端用能电气化率 (%)', v25: 29.5, v30: 35.0, max: 50, unit: '%'},
          ...(hasHosting ? [{name: '配网分布式承载 (亿kW)', v25: host25, v30: host30, max: Math.max(10, host25, host30), unit: '亿kW'}] : []),
          {name: '新型储能装机 (亿kW)', v25: 1.36, v30: 3.0, max: 3.5, unit: '亿kW'},
          {name: '抽水蓄能装机 (亿kW)', v25: 0.66, v30: 1.6, max: 2.0, unit: '亿kW'},
          {name: '西电东送能力 (亿kW)', v25: 3.4, v30: 4.2, max: 5.0, unit: '亿kW'}
        ];
        const W = 560, H = 276, padL = 148, padR = 78, padT = 18, padB = 18;
        const rowH = (H - padT - padB) / bars.length;
        const inner = bars.map((b, i) => {
          const cy = padT + rowH * (i + 0.5);
          const w25 = (b.v25 / b.max) * (W - padL - padR);
          const w30 = (b.v30 / b.max) * (W - padL - padR);
          return '<text x="' + (padL - 10) + '" y="' + (cy + 4).toFixed(1) + '" text-anchor="end" font-size="11.2" font-weight="600" fill="#2A2824">' + esc(b.name) + '</text>' +
            '<rect x="' + padL + '" y="' + (cy - 9).toFixed(1) + '" width="' + (W - padL - padR) + '" height="18" fill="#F2EFE8" rx="3"/>' +
            '<rect x="' + padL + '" y="' + (cy - 9).toFixed(1) + '" width="' + Math.max(4, w30).toFixed(1) + '" height="18" fill="#0D6E5E" opacity="0.88" rx="3"/>' +
            '<rect x="' + padL + '" y="' + (cy - 9).toFixed(1) + '" width="' + Math.max(3, w25).toFixed(1) + '" height="18" fill="#2A2824" opacity="0.72" rx="3"/>' +
            '<text x="' + (padL + Math.max(w30, w25) + 6).toFixed(1) + '" y="' + (cy + 4).toFixed(1) + '" font-size="10.8" font-weight="700" fill="#1F1E1B">' + b.v25 + ' → ' + b.v30 + '</text>';
        }).join('');
        return '<svg class="s2-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="2025收官实绩至2030十五五国家核心规划指标跨越图">' + inner + '</svg>';
      }

      function buildArchetypeSvg() {
        const W = 560, H = 276, padL = 44, padR = 20, padT = 24, padB = 46;
        const cols = ['#2E5E7D', '#C96442', '#0D6E5E', '#8A6A3A'];
        const labels = ['Ⅰ 东南沿海受端(10省)', 'Ⅱ 三北沙戈荒送端(7省)', 'Ⅲ 西南水风光算电(6省)', 'Ⅳ 华中枢纽与东北(8省)'];
        const stats = archs.map((a, idx) => {
          const ps = provs.filter(p => p.archetypeId === a.id);
          const dem = demandByGroup.get(a.id);
          const gen = ps.reduce((s, p) => s + p.actual2025.genYiKwh, 0);
          const cleanGen = ps.reduce((s, p) => s + p.actual2025.genYiKwh * (p.actual2025.cleanPct / 100), 0);
          return {label: labels[idx], demWanYi: dem / 10000, genWanYi: gen / 10000, cleanShare: (cleanGen / Math.max(1, gen)) * 100, col: cols[idx]};
        });
        const maxV = 5.6;
        const yAt = v => padT + (1 - v / maxV) * (H - padT - padB);
        let grid = '';
        for (let g = 0; g <= 4; g++) {
          const val = maxV * (g / 4);
          const py = yAt(val);
          grid += '<line x1="' + padL + '" y1="' + py.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + py.toFixed(1) + '" stroke="#E6E1D6" stroke-dasharray="3 3"/>' +
            '<text x="' + (padL - 6) + '" y="' + (py + 4).toFixed(1) + '" text-anchor="end" font-size="10.5" fill="#5C574F">' + val.toFixed(1) + '</text>';
        }
        const step = (W - padL - padR) / stats.length;
        const y0 = yAt(0);
        const bars = stats.map((st, i) => {
          const cx = padL + step * (i + 0.5);
          const yd = yAt(st.demWanYi), yg = yAt(st.genWanYi);
          return '<rect x="' + (cx - 26).toFixed(1) + '" y="' + yd.toFixed(1) + '" width="23" height="' + Math.max(2, y0 - yd).toFixed(1) + '" fill="#2A2824" rx="2"/>' +
            '<text x="' + (cx - 14.5).toFixed(1) + '" y="' + (yd - 5).toFixed(1) + '" text-anchor="middle" font-size="9.8" font-weight="700" fill="#2A2824">' + st.demWanYi.toFixed(2) + '</text>' +
            '<rect x="' + (cx + 3).toFixed(1) + '" y="' + yg.toFixed(1) + '" width="23" height="' + Math.max(2, y0 - yg).toFixed(1) + '" fill="' + st.col + '" rx="2"/>' +
            '<text x="' + (cx + 14.5).toFixed(1) + '" y="' + (yg - 5).toFixed(1) + '" text-anchor="middle" font-size="9.8" font-weight="700" fill="' + st.col + '">' + st.genWanYi.toFixed(2) + '</text>' +
            '<text x="' + cx.toFixed(1) + '" y="' + (H - 24) + '" text-anchor="middle" font-size="10.2" font-weight="600" fill="#2A2824">' + st.label + '</text>' +
            '<text x="' + cx.toFixed(1) + '" y="' + (H - 10) + '" text-anchor="middle" font-size="9.8" fill="#0D6E5E">清洁发电占 ' + st.cleanShare.toFixed(1) + '%</text>';
        }).join('');
        return '<svg class="s2-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="四类地区全社会用电量、规上发电量及清洁发电比重对比">' + grid + bars + '</svg>';
      }

      function filterProvinces() {
        const words = clean(state.q).trim().split(/\s+/).filter(Boolean);
        return provs.filter(p => {
          if (state.archFilter && p.archetypeId !== state.archFilter) return false;
          if (state.gridFilter && !p.gridZone.includes(state.gridFilter)) return false;
          if (state.tagFilter && !(p.tags2030 || []).some(t => t.includes(state.tagFilter))) return false;
          if (!words.length) return true;
          const hay = clean([p.name, p.archetypeName, p.gridZone, p.planDocStatus, p.targets2030, p.coreBottleneck, p.newPowerSystemPath, (p.tags2030 || []).join(' ')].join(' '));
          return words.every(w => hay.includes(w));
        });
      }

      function draw() {
        const filteredProvs = filterProvinces();
        const showNat = state.secView === 'all' || state.secView === 'national';
        const showGrids = state.secView === 'all' || state.secView === 'twogrids';
        const showProvs = state.secView === 'all' || state.secView === 'provinces';

        const wrap = document.createElement('div');
        wrap.className = 's2-wrap';
        wrap.innerHTML =
          '<div class="s2-privacy-bar" style="background:#FAF9F5;border-color:#E5DFD3;border-left:4px solid #C96442">' +
            '<div>' +
              '<strong style="color:#1F1E1B">口径与数据溯源准则：</strong>' +
              '<span style="color:#4A463F">' + esc(pan.governanceNote) + '</span>' +
            '</div>' +
            '<div class="s2-privacy-actions">' +
              '<a href="#briefs/SPECIAL-15FYP-2026-2030" class="s2-btn" style="text-decoration:none">审阅白底 A4 深度专报（第4号）↗</a>' +
              '<button type="button" class="s2-btn is-ghost" id="b3-15fyp-csv">导出 31 省“十五五”规划全表 CSV</button>' +
            '</div>' +
          '</div>' +

          '<div class="s2-kpis">' +
            '<div class="s2-kpi"><span>国家顶层“十五五”规划体系</span><strong>1 + 6<small>部正式文件</small></strong><em>884号总纲 + 942号新型电力系统 + 5部专项</em></div>' +
            '<div class="s2-kpi"><span>2030 全国总装机 / 全社会用电</span><strong>54亿kW / 13.5<small>万亿度</small></strong><em>2025基期 38.9亿kW / 10.37万亿度（年增6000亿度）</em></div>' +
            '<div class="s2-kpi"><span>2030 非化石消费 / 发电量占比</span><strong style="color:#0D6E5E">25% / 50%</strong><em>风光装机 >50% · 新能源发电量占比达 30%</em></div>' +
            '<div class="s2-kpi"><span>全国电网投资 / 分布式承载</span><strong>>5万亿 / ' + (hasHosting ? fmtN(host30) : '待核') + '<small>亿kW</small></strong><em>西电东送 >4.2亿kW · 省间互济新增 ~4000万kW</em></div>' +
            '<div class="s2-kpi"><span>2030 新型储能 / 抽蓄 / 需求响应</span><strong>3.0 / 1.6 / >1.0<small>亿kW</small></strong><em>平均时长约 3h · 需求侧削峰超最大负荷 5%</em></div>' +
            '<div class="s2-kpi"><span>全国 31 省区“十五五”全覆盖</span><strong>31<small>省区市</small></strong><em>30省明确新能源目标 · 22省布局绿电直连与零碳园区</em></div>' +
          '</div>' +

          '<div class="s2-subtabs" role="tablist">' +
            '<button type="button" id="b3-v-all" aria-pressed="' + (state.secView === 'all') + '">全景贯通视图（国家顶层 × 两网 × 31省区）</button>' +
            '<button type="button" id="b3-v-nat" aria-pressed="' + (state.secView === 'national') + '">① 五大范式跃迁与国家“1+6”规划解构</button>' +
            '<button type="button" id="b3-v-grd" aria-pressed="' + (state.secView === 'twogrids') + '">② 国家电网 vs 南方电网路线图横比</button>' +
            '<button type="button" id="b3-v-prv" aria-pressed="' + (state.secView === 'provinces') + '">③ 全国 31 省区四大阵营逐省深度剖析 (' + provs.length + ')</button>' +
          '</div>' +

          (showNat ? (
            '<div class="s2-card" style="background:#FAF9F5;border-color:#E5DFD3">' +
              '<h3 style="font-size:1.08rem;margin-bottom:0.35rem">一、从“十四五”到“十五五”：新型能源体系与新型电力系统建设的五大底层范式跃迁</h3>' +
              '<p class="s2-sub">理解国家和各省“十五五”规划不能只看装机数字加总，核心在于把握考核标尺、保供准则、电网形态、调节资产与价格机制的五项结构性切换。</p>' +
              '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,310px),1fr));gap:0.85rem">' +
                shifts.map(sh =>
                  '<div style="background:#FFFFFF;border:1px solid #E5DFD3;border-radius:8px;padding:0.9rem 1rem">' +
                    '<div style="font-weight:700;color:#1F1E1B;font-size:0.95rem;margin-bottom:0.45rem">' + esc(sh.title) + '</div>' +
                    '<div style="font-size:0.82rem;color:#6E685F;margin-bottom:0.35rem"><strong>“十四五”旧常态：</strong>' + esc(sh.from14th) + '</div>' +
                    '<div style="font-size:0.83rem;color:#173B34;margin-bottom:0.4rem"><strong>“十五五”新制度：</strong>' + esc(sh.to15th) + '</div>' +
                    '<div style="font-size:0.8rem;color:#C96442;background:#FDF8F5;padding:0.38rem 0.55rem;border-radius:5px"><strong>供需规划启示：</strong>' + esc(sh.planningImplication) + '</div>' +
                  '</div>'
                ).join('') +
              '</div>' +
            '</div>' +

            '<div class="s2-grid2">' +
              '<div class="s2-card"><h3>2025 收官实绩 → 2030 国家“十五五”核心规划指标跨越幅度</h3>' +
                '<div class="s2-legend">' +
                  '<span><i style="background:#2A2824;width:10px;height:10px;display:inline-block;margin-right:4px"></i>2025 收官实绩底盘</span>' +
                  '<span><i style="background:#0D6E5E;width:10px;height:10px;display:inline-block;margin-right:4px"></i>2030 国家规划目标</span>' +
                '</div>' +
                buildNationalJumpSvg() +
                '<p class="s2-sub">' + (hasHosting ? esc(hosting.sourceDoc) + '：' + esc(hosting.note) : '配电网承载能力基期或目标值待核，暂不绘制。') + '</p>' +
              '</div>' +
              '<div class="s2-card"><h3>四类地区 2025 年全社会用电量、规上发电量及清洁发电占比（万亿千瓦时）</h3>' +
                '<div class="s2-legend">' +
                  '<span><i style="background:#2A2824;width:10px;height:10px;display:inline-block;margin-right:4px"></i>阵营全社会用电量合计</span>' +
                  '<span><i style="background:#0D6E5E;width:10px;height:10px;display:inline-block;margin-right:4px"></i>规上发电量合计（彩色柱）</span>' +
                '</div>' +
                buildArchetypeSvg() +
              '</div>' +
            '</div>' +

            '<div class="s2-card"><h3>二、国家顶层“1+6”十五五能源与新型电力系统规划文件体系逐部解构</h3>' +
              '<p class="s2-sub">2026年6月至11月国家发改委、国家能源局密集印发的7部“十五五”纲领性文件构成严密咬合的指标与政策闭环，每部均可直接跳转站内政策五维精读或部委原件。</p>' +
              '<div class="s2-table-wrap"><table class="s2-table"><thead><tr><th>层级</th><th>规划名称与发文字号</th><th>战略定位</th><th>2030 核心量化指标</th><th>系统机理与深层突破剖析</th><th>原文与精读</th></tr></thead><tbody>' +
                suite.map(s =>
                  '<tr>' +
                    '<td><span class="s2-tag">' + esc(s.order) + '</span></td>' +
                    '<td style="text-align:left;min-width:185px"><strong>' + esc(s.title) + '</strong><br><small style="color:#5C746E">' + esc(s.docNo) + ' · ' + esc(s.publishDate) + '</small></td>' +
                    '<td style="text-align:left;max-width:180px">' + esc(s.positioning) + '</td>' +
                    '<td style="text-align:left;max-width:290px">' + esc(s.coreTargets) + '</td>' +
                    '<td style="text-align:left;max-width:280px;color:#173B34">' + esc(s.deepAnalysis) + '</td>' +
                    '<td style="white-space:nowrap"><a href="#policy/' + encodeURIComponent(s.policyId) + '" style="font-weight:600;color:#0D6E5E">站内精读 →</a><br><a href="' + esc(s.url) + '" target="_blank" rel="noopener" style="font-size:0.8rem;color:#5C574F">部委原件 ↗</a></td>' +
                  '</tr>'
                ).join('') +
              '</tbody></table></div>' +
            '</div>' +

            '<div class="s2-card"><h3>《新型能源体系“十五五”规划》（专栏1）与《新型电力系统“十五五”规划》15项核心指标全表</h3>' +
              '<div class="s2-table-wrap"><table class="s2-table"><thead><tr><th>序号</th><th>核心指标名称</th><th>单位</th><th>2025年基期</th><th>2030年目标</th><th>指标属性</th><th>文件依据</th><th>规划平衡含义与约束解读</th></tr></thead><tbody>' +
                metrics.map(m =>
                  '<tr' + (m.attr === '约束性' ? ' style="background:#FAF6F2"' : '') + '>' +
                    '<td>' + m.no + '</td>' +
                    '<td style="text-align:left"><strong>' + esc(m.metric) + '</strong></td>' +
                    '<td>' + esc(m.unit) + '</td>' +
                    '<td>' + esc(m.val2025) + '</td>' +
                    '<td><strong style="color:#0D6E5E">' + esc(m.val2030) + '</strong></td>' +
                    '<td><span class="s2-tag" style="' + (m.attr === '约束性' ? 'background:#F8E6DF;color:#9E3B2E' : '') + '">' + esc(m.attr) + '</span></td>' +
                    '<td>' + (/^https:\/\/www\.ndrc\.gov\.cn\//.test(m.sourceUrl) ? '<a href="' + esc(m.sourceUrl) + '" target="_blank" rel="noopener noreferrer">' + esc(m.sourceDoc) + ' ↗</a>' : esc(m.sourceDoc)) + '</td>' +
                    '<td style="text-align:left">' + esc(m.note) + '</td>' +
                  '</tr>'
                ).join('') +
              '</tbody></table></div>' +
            '</div>'
          ) : '') +

          (showGrids ? (
            '<div class="s2-card"><h3>三、国家总体规划 vs 国家电网（26省区）vs 南方电网（五省区）“十五五”新型电力系统路线图横比</h3>' +
              '<p class="s2-sub">两大电网集团围绕国家884号文与942号文制定的2030落地指标清晰折射南北资源禀赋差异：国网主攻三北沙戈荒外送、华东华中分布式承载与煤电35%深度调峰；南网在非化石电量占比（64%）、终端电气化率（38%）与需求响应能力（8%）上全面领跑。</p>' +
              '<div class="s2-table-wrap"><table class="s2-table"><thead><tr><th>对比维度</th><th>国家顶层规划基准（全国口径）</th><th>国家电网经营区“十五五”部署（26省区）</th><th>南方电网经营区“十五五”部署（粤桂滇黔琼）</th></tr></thead><tbody>' +
                grids.map(g =>
                  '<tr>' +
                    '<td style="text-align:left;min-width:145px"><strong>' + esc(g.dim) + '</strong></td>' +
                    '<td style="text-align:left">' + esc(g.national) + '</td>' +
                    '<td style="text-align:left">' + esc(g.sgcc) + '</td>' +
                    '<td style="text-align:left;background:#F6FAF8">' + esc(g.csg) + '</td>' +
                  '</tr>'
                ).join('') +
              '</tbody></table></div>' +
            '</div>'
          ) : '') +

          (showProvs ? (
            '<div class="s2-card" style="background:#FAF9F5;border-color:#E5DFD3">' +
              '<h3 style="margin-bottom:0.4rem">四、全国 31 省区新型电力系统四大功能阵营分工与核心矛盾总览</h3>' +
              '<p class="s2-sub">各类用电占比按组内2025年全社会用电量占31个省区市合计（' + fmtN(demandTotal, 2) + '亿千瓦时）的比重计算，不随筛选条件变化。</p>' +
              '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,265px),1fr));gap:0.8rem">' +
                archs.map(a =>
                  '<div style="background:#FFF;border:1px solid ' + (state.archFilter === a.id ? '#0D6E5E' : '#E5DFD3') + ';border-radius:8px;padding:0.85rem 0.95rem">' +
                    '<div style="display:flex;justify-content:space-between;align-items:baseline;gap:0.4rem;margin-bottom:0.35rem">' +
                      '<strong style="color:#1F1E1B;font-size:0.92rem">' + esc(a.name) + '</strong>' +
                      '<span style="font-size:0.78rem;color:#C96442;font-weight:700;white-space:nowrap">用电占比 ' + fmtN(100 * demandByGroup.get(a.id) / demandTotal, 2) + '%</span>' +
                    '</div>' +
                    '<div style="font-size:0.8rem;color:#0D6E5E;font-weight:600;margin-bottom:0.35rem">覆盖：' + esc(a.provinces.join(' · ')) + '</div>' +
                    '<p style="font-size:0.81rem;color:#5C574F;margin:0 0 0.35rem;line-height:1.5"><strong>共性矛盾：</strong>' + esc(a.coreContradiction) + '</p>' +
                    '<p style="font-size:0.81rem;color:#173B34;margin:0;line-height:1.5"><strong>主攻路径：</strong>' + esc(a.strategicPath) + '</p>' +
                  '</div>'
                ).join('') +
              '</div>' +
            '</div>' +

            '<div class="s2-toolbar">' +
              '<label>按功能阵营筛选 <select id="b3-15-arch">' +
                '<option value="">全部四大阵营（31 省区市）</option>' +
                archs.map(a => '<option value="' + esc(a.id) + '"' + (state.archFilter === a.id ? ' selected' : '') + '>' + esc(a.name) + '</option>').join('') +
              '</select></label>' +
              '<label>电网区域 <select id="b3-15-grid">' +
                '<option value="">全国（国网 + 南网 + 蒙西）</option>' +
                '<option value="南网"' + (state.gridFilter === '南网' ? ' selected' : '') + '>南方电网五省区（粤桂滇黔琼）</option>' +
                '<option value="国网"' + (state.gridFilter === '国网' ? ' selected' : '') + '>国家电网经营区（26省区）</option>' +
              '</select></label>' +
              '<label>高频新业态标签 <select id="b3-15-tag">' +
                '<option value="">全部重点方向</option>' +
                ['绿电直连', '零碳园区', '算电协同', '海风', '核电', '沙戈荒', '水风光', '互济', '抽蓄', '虚拟电厂', '氢'].map(t =>
                  '<option value="' + t + '"' + (state.tagFilter === t ? ' selected' : '') + '>含“' + t + '”部署省区</option>'
                ).join('') +
              '</select></label>' +
              '<label>检索省名或关键词 <input type="text" id="b3-15-q" value="' + esc(state.q) + '" placeholder="如：广东、内蒙古、3.65亿、负电价、枯水…" style="width:190px"></label>' +
              '<span style="font-size:0.84rem;color:#0D6E5E;font-weight:700">当前匹配 ' + filteredProvs.length + ' / 31 省区</span>' +
            '</div>' +

            '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,360px),1fr));gap:0.95rem">' +
              filteredProvs.map(p => {
                const a = p.actual2025;
                const gap = a.demandYiKwh - a.genYiKwh;
                const gapTxt = '用电减规上发电 ' + (gap > 0 ? '+' : '') + fmtN(gap, 2) + ' 亿度';
                return '<article class="s2-card" style="display:flex;flex-direction:column;justify-content:space-between;gap:0.65rem">' +
                  '<div>' +
                    '<div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;flex-wrap:wrap;margin-bottom:0.35rem">' +
                      '<div>' +
                        '<strong style="font-size:1.08rem;color:#1F1E1B;margin-right:0.45rem">' + esc(p.name) + '</strong>' +
                        '<span class="s2-tag">' + esc(p.gridZone) + ' · 全国用电第 ' + p.rank2025 + ' 位</span>' +
                      '</div>' +
                      '<span style="font-size:0.76rem;color:#5C746E;background:#EFF7F4;padding:0.18rem 0.5rem;border-radius:999px;font-weight:600">' + esc(p.role2025) + '</span>' +
                    '</div>' +
                    '<div style="font-size:0.78rem;color:#8A6A3A;font-weight:600;margin-bottom:0.45rem">' + esc(p.archetypeName) + ' ｜ ' + esc(p.planDocStatus) + '</div>' +
                    '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:0.4rem;background:#FAF9F5;border:1px solid #ECE7DC;border-radius:6px;padding:0.5rem 0.6rem;margin-bottom:0.55rem;font-size:0.8rem">' +
                      '<div><span style="color:#6E685F;display:block">2025全社会用电</span><strong>' + fmtN(a.demandYiKwh, 2) + ' 亿度</strong><small style="display:block;color:#5C746E">十四五CAGR ' + fmtN(a.cagr14Pct, 2) + '%</small></div>' +
                      '<div><span style="color:#6E685F;display:block">2025规上发电/清洁比</span><strong>' + fmtN(a.genYiKwh, 2) + ' 亿度</strong><small style="display:block;color:#0D6E5E;font-weight:600">清洁发电 ' + fmtN(a.cleanPct, 1) + '%</small></div>' +
                      '<div><span style="color:#6E685F;display:block">规上发电量/用电量</span><strong>' + fmtN(100 * a.genYiKwh / a.demandYiKwh, 1) + '%</strong><small style="display:block;color:' + (gap >= 0 ? '#2E5E7D' : '#C96442') + '">' + gapTxt + '</small></div>' +
                    '</div>' +
                    '<div style="font-size:0.84rem;line-height:1.55;color:#132A25;margin-bottom:0.45rem"><strong style="color:#0D6E5E">【2030“十五五”规划目标锚点】</strong>' + esc(p.targets2030) + '</div>' +
                    '<div style="font-size:0.83rem;line-height:1.55;color:#4A463F;margin-bottom:0.45rem"><strong style="color:#C96442">【一号供需矛盾诊断】</strong>' + esc(p.coreBottleneck) + '</div>' +
                    '<div style="font-size:0.83rem;line-height:1.55;color:#1F1E1B"><strong style="color:#2E5E7D">【新型电力系统破局路径】</strong>' + esc(p.newPowerSystemPath) + '</div>' +
                  '</div>' +
                  '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.4rem;padding-top:0.5rem;border-top:1px solid #EFECE4">' +
                    '<div style="display:flex;flex-wrap:wrap;gap:0.3rem">' +
                      (p.tags2030 || []).map(t => '<span style="font-size:0.74rem;padding:0.12rem 0.45rem;border-radius:4px;background:#F2EFE8;color:#3A3630;font-weight:600">' + esc(t) + '</span>').join('') +
                    '</div>' +
                    '<div style="display:flex;gap:0.45rem;font-size:0.79rem;font-weight:600">' +
                      '<a href="' + esc(p.linkedRoutes.atlas) + '" style="color:#0D6E5E;text-decoration:none">省供需地图 →</a>' +
                      '<a href="' + esc(p.linkedRoutes.greenCarbonTool) + '" style="color:#C96442;text-decoration:none">电碳算测算 ↗</a>' +
                    '</div>' +
                  '</div>' +
                '</article>';
              }).join('') +
            '</div>'
          ) : '');

        mount.replaceChildren(wrap);

        const byId = id => wrap.querySelector('#' + id);
        if (byId('b3-v-all')) byId('b3-v-all').addEventListener('click', () => { state.secView = 'all'; draw(); });
        if (byId('b3-v-nat')) byId('b3-v-nat').addEventListener('click', () => { state.secView = 'national'; draw(); });
        if (byId('b3-v-grd')) byId('b3-v-grd').addEventListener('click', () => { state.secView = 'twogrids'; draw(); });
        if (byId('b3-v-prv')) byId('b3-v-prv').addEventListener('click', () => { state.secView = 'provinces'; draw(); });
        if (byId('b3-15-arch')) byId('b3-15-arch').addEventListener('change', e => { state.archFilter = e.target.value; draw(); });
        if (byId('b3-15-grid')) byId('b3-15-grid').addEventListener('change', e => { state.gridFilter = e.target.value; draw(); });
        if (byId('b3-15-tag')) byId('b3-15-tag').addEventListener('change', e => { state.tagFilter = e.target.value; draw(); });
        if (byId('b3-15-q')) byId('b3-15-q').addEventListener('change', e => { state.q = e.target.value; draw(); });
        if (byId('b3-15fyp-csv')) {
          byId('b3-15fyp-csv').addEventListener('click', () => {
            exportCsv(
              '全国31省区十五五能源与新型电力系统规划深度剖析总表.csv',
              ['代码', '省区', '2025用电排名', '功能阵营', '所属电网', '2025全社会用电(亿kWh)', '2025规上发电(亿kWh)', '2025清洁发电占比(%)', '2025全社会用电减规上发电统计差额(亿kWh，非省间交换电量)', '规上发电量/全社会用电量(%)', '规划文件状态', '2030十五五核心目标锚点', '一号供需矛盾诊断', '新型电力系统破局路径'],
              provs.map(p => [
                p.code, p.name, p.rank2025, p.archetypeName, p.gridZone,
                p.actual2025.demandYiKwh, p.actual2025.genYiKwh, p.actual2025.cleanPct,
                (p.actual2025.demandYiKwh - p.actual2025.genYiKwh).toFixed(2), (100 * p.actual2025.genYiKwh / p.actual2025.demandYiKwh).toFixed(1),
                p.planDocStatus, p.targets2030, p.coreBottleneck, p.newPowerSystemPath
              ])
            );
          });
        }
      }

      draw();
    });
  }

  window.LabBatch3Planning = {
    render15FypPanorama,
    renderDomesticPlans,
    renderInternationalPlans,
    renderPlanComparisonMatrix,
    renderSplitForecastCompare,
  };
})();
