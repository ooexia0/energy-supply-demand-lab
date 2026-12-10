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
              '<button type="button" data-pc-tab="cn" aria-pressed="true">国内国家与 15 省区“十四五收官 vs 十五五规划”横比总表 (19行)</button>' +
              '<button type="button" data-pc-tab="intl" aria-pressed="false">国外主要经济体与国际基准 2030/2035 规划目标与统计口径横比总表 (42行)</button>' +
            '</div>' +
          '</div>' +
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

  // 4. 【观点】→ 短期（今明两年）与中长期（2030/2035/2060年）分层预测对比表（显式分列全社会最大负荷与统调最高负荷）
  function renderSplitForecastCompare(mount, renderLegacyTopicsFn) {
    mount.innerHTML = '<div class="b1-wrap"><p class="b1-loading" role="status">正在读取短期与中长期多机构分层预测对比表…</p></div>';
    fetchJson('./data/views/forecast-comparisons-split.json').then(fc => {
      if (!mount.isConnected) return;
      const stRows = fc.shortTerm2026_2027 || [];
      const mlRows = fc.midLongTerm2030_2060 || [];
      let mode = 'midlong'; // Default showcase or short/midlong/legacy; let's default to 'short' first with 1-click to 'midlong' & 'legacy'
      mode = 'short';

      mount.innerHTML =
        '<div class="b1-wrap">' +
          '<section class="b2-gov-banner">' +
            '<div><strong>时间尺度分层与双负荷口径分列规范：</strong>' + esc(fc.governanceRule || '') + '</div>' +
          '</section>' +
          '<div class="b1-toolbar">' +
            '<div class="b1-pills" role="tablist" aria-label="预测对比时间尺度切换">' +
              '<button type="button" data-fc-mode="short" aria-pressed="true">一、短期预测对比表 · 今明两年（2026—2027年，' + stRows.length + ' 家权威机构）</button>' +
              '<button type="button" data-fc-mode="midlong" aria-pressed="false">二、中长期预测对比表 · 2030 / 2035 / 2060年（分列全社会与统调最高负荷，' + mlRows.length + ' 组情景）</button>' +
              '<button type="button" data-fc-mode="legacy" aria-pressed="false">三、分指标专题明细对照（现网 11 组完整存档）</button>' +
              '<a href="#tools/aidc-forecast" class="kg-chip" style="text-decoration:none;font-weight:600;padding:0.42rem 0.85rem">专项工作台：中美日欧算力用电预测 (2028/2030/2035/2040) ↗</a>' +
            '</div>' +
          '</div>' +
          '<div id="b3-fc-host"></div>' +
        '</div>';

      const host = mount.querySelector('#b3-fc-host');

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
                const isLocal = String(r.sourceUrl || '').startsWith('#');
                return '<tr>' +
                  '<th scope="row">' + esc(r.institution) + '</th>' +
                  '<td class="b1-nowrap"><strong>' + esc(r.publishDate) + '</strong><div class="b1-td-sub">' + esc(r.targetRegion) + '</div></td>' +
                  '<td><strong>' + esc(r.demandGrowth2026_2027) + '</strong></td>' +
                  '<td>' + esc(r.peakLoadOutlook) + '</td>' +
                  '<td>' + esc(r.coalOilGasPrice) + '</td>' +
                  '<td>' + esc(r.spotAndAdequacy) + '</td>' +
                  '<td>' + esc(r.basisAndSource) + (r.sourceUrl ? '<div class="b1-td-sub"><a href="' + esc(r.sourceUrl) + '"' + (isLocal ? '' : ' target="_blank" rel="noopener noreferrer"') + '>核对出处' + (isLocal ? ' →' : ' ↗') + '</a></div>' : '') + '</td>' +
                '</tr>';
              }).join('') +
            '</tbody></table></div>';
        } else if (mode === 'midlong') {
          host.innerHTML =
            '<div class="b2-tbl-header">' +
              '<h2>中长期预测对比表（2030 / 2035 / 2060 年 · 分列全社会最大负荷与统调最高负荷）</h2>' +
              '<p>严格区分“全社会最大负荷（含分布式光伏自发自用与企业自备电厂还原全口径）”与“统调最高用电负荷（省级及以上调度统调口径）”，并逐条标注宏观经济、电气化或碳约束情景假设。</p>' +
            '</div>' +
            '<div class="b1-table-wrap"><table class="b1-table"><thead><tr>' +
              '<th>预测机构 / 规划方案</th><th>目标水平年与对象</th><th>全社会用电量 / 发电量预测</th><th class="b3-col-hi">全社会最大负荷</th><th class="b3-col-hi">统调最高用电负荷</th><th>终端电气化率</th><th>分电源装机与新动能耗电</th><th>经济增长 / 电气化 / 碳约束情景假设</th>' +
            '</tr></thead><tbody>' +
              mlRows.map(r => {
                const isLocal = String(r.sourceUrl || '').startsWith('#');
                return '<tr>' +
                  '<th scope="row">' + esc(r.institution) + '</th>' +
                  '<td class="b1-nowrap"><strong>' + esc(r.horizonYear) + '</strong><div class="b1-td-sub">' + esc(r.targetRegion) + '</div></td>' +
                  '<td><strong>' + esc(r.demandForecast) + '</strong></td>' +
                  '<td class="b3-td-hi">' + esc(r.wholeSocietyPeakLoad) + '</td>' +
                  '<td class="b3-td-hi">' + esc(r.dispatchPeakLoad) + '</td>' +
                  '<td>' + esc(r.electrificationRate) + '</td>' +
                  '<td>' + esc(r.capacityAndEmergingLoad) + '</td>' +
                  '<td>' + esc(r.scenarioAssumption) + (r.sourceUrl ? '<div class="b1-td-sub"><a href="' + esc(r.sourceUrl) + '"' + (isLocal ? '' : ' target="_blank" rel="noopener noreferrer"') + '>原文出处' + (isLocal ? ' →' : ' ↗') + '</a></div>' : '') + '</td>' +
                '</tr>';
              }).join('') +
            '</tbody></table></div>';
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
        mount.querySelectorAll('[data-fc-mode]').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
        draw();
      });
      draw();
    }).catch(() => {
      if (mount.isConnected && typeof renderLegacyTopicsFn === 'function') {
        renderLegacyTopicsFn(mount);
      }
    });
  }

  window.LabBatch3Planning = {
    renderDomesticPlans,
    renderInternationalPlans,
    renderPlanComparisonMatrix,
    renderSplitForecastCompare,
  };
})();
