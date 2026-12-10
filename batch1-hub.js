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

  // 1. 【知识】一级专栏首页：知识总览 + 六大供需主题边界 + 内嵌知识图谱可视化检索
  function renderKnowledgeOverview(mount, focusNodeId = '') {
    const ms = window.LabIntelData?.metaStats || {};
    const termCnt = ms.knowledgeTerms || 30;
    const caseCnt = window.LabKnowledgeSources?.items?.length || ms.knowledgeCases || 250;
    const kgNodes = ms.kgNodes || 600;
    const kgConn = ms.kgConnectedNodes || 520;
    const kgEdges = ms.kgEdges || 807;

    mount.innerHTML =
      '<div class="b1-wrap">' +
        '<section class="b1-pillars" aria-label="知识专栏四大板块">' +
          '<a class="b1-pillar is-live" href="#knowledge/terms">' +
            '<span class="b1-badge live">第1批已上线 · ' + termCnt + ' 项高频词条</span>' +
            '<h3>专业名词与统计口径</h3>' +
            '<p>系统辨析发—上—受—售—全社会五级损耗扣减闭环、全社会/统调/网供负荷、同时率、置信容量 ELCC、水文保证率、煤耗法与当量法、节点电价与竞价空间、136号文机制电量、绿证分类与电力碳因子。</p>' +
            '<b>查阅 ' + termCnt + ' 项词条与换算公式 →</b>' +
          '</a>' +
          '<a class="b1-pillar is-live" href="#knowledge/cases">' +
            '<span class="b1-badge live">存量完整恢复 · ' + caseCnt + ' 篇实证</span>' +
            '<h3>公众号供需实证案例库</h3>' +
            '<p>完整恢复 2019—2026 年 10 大供需研究专题、南方五省区运行复盘、' + caseCnt + ' 篇实证分析条目与 388+ 条实测指标值（含各省气温负荷弹性、汛末来水与粤滇现货价差、风机覆冰恢复滞后等）。</p>' +
            '<b>进入 10 大研究问题与 ' + caseCnt + ' 篇案例 →</b>' +
          '</a>' +
          '<div class="b1-pillar is-planned">' +
            '<span class="b1-badge plan">第2批人工签发 · 首批15项排期中</span>' +
            '<h3>市场与政策机制详解</h3>' +
            '<p>聚焦天然气上下游价格联动、省间与南方区域电力现货市场、136号文差价结算、煤电抽蓄容量电价、绿证与非化石能源消费跨省抵扣等核心制度（业务研究员主笔校对双签、严禁模型自动改写）。</p>' +
            '<span class="b1-subnote"><a href="#knowledge/terms-market_price">先看市场与电价核心口径 →</a> · <a href="#policy">查国家政策原文 →</a></span>' +
          '</div>' +
          '<div class="b1-pillar is-planned">' +
            '<span class="b1-badge plan">第2批一手溯源 · 首3张表排期中</span>' +
            '<h3>通用经验结论速查表</h3>' +
            '<p>整编表1（全国及26+省降温采暖负荷比例与1℃弹性）、表2（煤气价格向成本与现货分时电价传导）、表8（春节各省负荷回落与元宵复工爬坡），逐格附一手出处链接，无出处一律标“待核”。</p>' +
            '<span class="b1-subnote"><a href="#knowledge/data">先查已核录 388+ 条实证测量指标表（支持CSV导出）→</a></span>' +
          '</div>' +
        '</section>' +

        '<section class="b1-themes-box" aria-label="能源电力供需六大主题边界">' +
          '<div class="b1-sec-head">' +
            '<div><h2>按供需分析六大主题检索知识</h2><p>【知识】专栏严格以知识图谱控制收录边界，所有词条、机制与经验结论均挂靠以下六大供需主题，排除设备制造、继保运维等非供需发散内容。</p></div>' +
            '<a class="b1-outline-btn" href="#ontology">查看七大类 ' + kgNodes + ' 项标准词表（' + kgConn + ' 项已连边）→</a>' +
          '</div>' +
          '<div class="b1-theme-grid" id="b1-theme-cards"></div>' +
        '</section>' +

        '<section class="b1-kg-embed" aria-label="领域知识图谱可视化关联检索">' +
          '<div class="b1-sec-head">' +
            '<div><h2>能源电力供需知识图谱可视化检索（' + kgNodes + ' 规范词条 · ' + kgEdges + ' 条确定性关联边）</h2>' +
            '<p>直接输入省区、流域、电源、行业、政策或机制关键词，穿透查看 1—2 跳指标归属、政策演进、权威参数出处与投入产出产业链上游耗电传导。</p></div>' +
          '</div>' +
          '<div id="b1-kg-mount"></div>' +
        '</section>' +
      '</div>';

    // Populate the 6 supply-demand theme cards dynamically from core-terms.json
    const themeBox = mount.querySelector('#b1-theme-cards');
    fetchJson('./data/knowledge/core-terms.json').then(payload => {
      if (!themeBox || !themeBox.isConnected) return;
      const counts = payload.stats?.byTheme || {};
      themeBox.innerHTML = (payload.sixThemes || []).map(t =>
        '<div class="b1-theme-card">' +
          '<div class="b1-theme-top"><strong>0' + t.order + ' · ' + esc(t.name) + '</strong><span>' + (counts[t.id] || 0) + ' 项核心词条</span></div>' +
          '<p>' + esc(t.summary) + '</p>' +
          '<div class="b1-theme-links">' +
            '<a href="#knowledge/terms-' + esc(t.id) + '">查本主题词条 →</a>' +
            '<a href="#graph/' + encodeURIComponent(t.defaultKgNode) + '">在图谱定位节点 ↗</a>' +
          '</div>' +
        '</div>'
      ).join('');
    }).catch(() => {});

    // Mount interactive Knowledge Graph Explorer inline on #knowledge homepage
    const kgMount = mount.querySelector('#b1-kg-mount');
    if (kgMount && window.LabKnowledgeGraph?.renderExplorer) {
      window.LabKnowledgeGraph.renderExplorer(kgMount, focusNodeId);
    }
  }

  // 2. 【知识】→ 专业名词与统计口径（首批 30 个最高频词条）
  function renderKnowledgeTerms(mount, preTheme = '') {
    mount.innerHTML = '<div class="b1-wrap"><p class="b1-loading" role="status">正在读取专业名词与统计口径词条库…</p></div>';
    fetchJson('./data/knowledge/core-terms.json').then(payload => {
      if (!mount.isConnected) return;
      const themes = payload.sixThemes || [];
      const themeMap = new Map(themes.map(t => [t.id, t]));
      const terms = payload.terms || [];
      const counts = payload.stats?.byTheme || {};

      let activeTheme = themeMap.has(preTheme) ? preTheme : '';
      let query = '';

      mount.innerHTML =
        '<div class="b1-wrap">' +
          '<div class="b1-toolbar">' +
            '<div class="b1-pills" role="group" aria-label="按供需六大主题筛选">' +
              '<button type="button" data-theme="" aria-pressed="' + (activeTheme === '') + '">全部主题 (' + terms.length + ')</button>' +
              themes.map(t =>
                '<button type="button" data-theme="' + esc(t.id) + '" aria-pressed="' + (activeTheme === t.id) + '">' +
                esc(t.shortName || t.name) + ' (' + (counts[t.id] || 0) + ')</button>'
              ).join('') +
            '</div>' +
            '<label class="b1-search"><span>检索名词、公式或易混口径</span>' +
              '<input type="search" id="b1-term-q" placeholder="如：统调负荷、136号文、煤耗法、绿证无偿划转、竞价空间、ELCC…">' +
            '</label>' +
          '</div>' +
          '<div class="b1-status" id="b1-term-status" aria-live="polite"></div>' +
          '<div class="b1-term-list" id="b1-term-list"></div>' +
        '</div>';

      const listEl = mount.querySelector('#b1-term-list');
      const statusEl = mount.querySelector('#b1-term-status');
      const inputEl = mount.querySelector('#b1-term-q');

      function draw() {
        const words = clean(query).trim().split(/\s+/).filter(Boolean);
        const filtered = terms.filter(item => {
          if (activeTheme && item.themeId !== activeTheme) return false;
          if (!words.length) return true;
          const hay = clean([
            item.id, item.term, item.formulaOrRule, item.definition,
            item.typicalPitfall, item.usageGuide, item.authoritySource,
            ...(item.kgEntityIds || [])
          ].join(' '));
          return words.every(w => hay.includes(w));
        });

        const tLabel = activeTheme ? (' · 当前主题：' + (themeMap.get(activeTheme)?.name || '')) : ' · 覆盖供需分析全部六大主题';
        statusEl.textContent = '共匹配 ' + filtered.length + ' / ' + terms.length + ' 项高频专业名词与统计口径' + tLabel;

        if (!filtered.length) {
          listEl.innerHTML = '<p class="b1-empty">未找到匹配词条，请尝试缩短关键词或切换至“全部主题”。</p>';
          return;
        }

        listEl.innerHTML = filtered.map(item => {
          const th = themeMap.get(item.themeId);
          return '<article class="b1-term-card" id="' + esc(item.id) + '">' +
            '<header class="b1-term-head">' +
              '<div><span class="b1-tag">' + esc(th ? th.name : item.themeId) + '</span><span class="b1-code">' + esc(item.id) + '</span></div>' +
              '<h3>' + esc(item.term) + '</h3>' +
            '</header>' +
            '<div class="b1-formula"><strong>核算关系与换算准则：</strong>' + esc(item.formulaOrRule) + '</div>' +
            '<div class="b1-term-grid">' +
              '<div><h4>权威定义与统计归口</h4><p>' + esc(item.definition) + '</p></div>' +
              '<div class="is-warn"><h4>常见口径误区与偏差量级</h4><p>' + esc(item.typicalPitfall) + '</p></div>' +
              '<div class="is-guide"><h4>月报与保供分析实操准则</h4><p>' + esc(item.usageGuide) + '</p></div>' +
            '</div>' +
            '<footer class="b1-term-foot">' +
              '<span class="b1-auth"><strong>制度/统计依据：</strong>' + esc(item.authoritySource) + '</span>' +
              '<div class="b1-chips">' +
                (item.kgEntityIds || []).map(eid => '<a class="b1-kg-chip" href="#graph/' + encodeURIComponent(eid) + '" title="在知识图谱中穿透查看关联节点">图谱: ' + esc(eid) + ' ↗</a>').join('') +
                (item.relatedRoutes || []).map(rt => '<a class="b1-rt-chip" href="' + esc(rt) + '">关联数据/工具 →</a>').join('') +
              '</div>' +
            '</footer>' +
          '</article>';
        }).join('');
      }

      mount.addEventListener('click', e => {
        const btn = e.target.closest('[data-theme]');
        if (!btn) return;
        activeTheme = btn.dataset.theme || '';
        mount.querySelectorAll('[data-theme]').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
        draw();
      });
      if (inputEl) {
        inputEl.addEventListener('input', () => {
          query = inputEl.value;
          draw();
        });
      }
      draw();
    }).catch(() => {
      if (mount.isConnected) mount.innerHTML = '<p class="b1-empty">词条库加载失败，请刷新页面重试。</p>';
    });
  }

  // 3. 【热点研判】→ 国内外 35 项权威统计与旗舰报告预计发布日历
  function renderReleaseCalendar(mount) {
    mount.innerHTML = '<div class="b1-wrap"><p class="b1-loading" role="status">正在读取国内外权威数据预计发布日历…</p></div>';
    fetchJson('./data/calendar/release-calendar.json').then(cal => {
      if (!mount.isConnected) return;
      const items = cal.items || [];
      const st = cal.stats || {};
      const activePending = items.filter(x => x.windowStatus === 'in_window_pending' || x.windowStatus === 'overdue_pending');

      let scope = '';
      let freqGroup = '';
      let winFilter = '';
      let query = '';

      mount.innerHTML =
        '<div class="b1-wrap">' +
          '<header class="pg-mast">' +
            '<div class="pg-copy">' +
              '<div class="pg-kicker">热点研判 · 发数窗口与防漏项闭环</div>' +
              '<h1>国内外 35 项权威统计与旗舰报告发布日历</h1>' +
              '<p class="pg-lead">系统梳理国家统计局、国家能源局、海关总署、中电联、国家气候中心、水利部、电力交易中心及 IEA、EIA、Ember、Energy Institute、NERC、ENTSO-E 全年 35 项核心发数时间窗口。站内自动直连源实时联动最新入库期次；其余项目在进入预计窗口但未核实入库时自动汇入每周日《参阅周报》末尾提醒清单，彻底杜绝漏跟。</p>' +
            '</div>' +
            '<dl class="pg-facts">' +
              '<div><dt>监测发数项目</dt><dd>' + (st.totalItems || items.length) + '<small>项</small></dd></div>' +
              '<div><dt>国内 / 国际</dt><dd>' + (st.domesticItems || 23) + '·' + (st.internationalItems || 12) + '<small>项</small></dd></div>' +
              '<div><dt>当前开窗待核</dt><dd>' + activePending.length + '<small>项</small></dd></div>' +
            '</dl>' +
          '</header>' +

          (activePending.length ? (
            '<section class="b1-alert-box" aria-label="当前处于预计发布窗口待核实提醒">' +
              '<div class="b1-alert-head"><strong>当前处于预计发布窗口 · 待核实新期次清单（共 ' + activePending.length + ' 项，自动同步至周报末尾防漏项提醒）</strong><span>统计基准日：' + esc(cal.referenceDate) + '</span></div>' +
              '<div class="b1-alert-grid">' +
                activePending.map(it =>
                  '<div class="b1-alert-item">' +
                    '<div><span class="b1-status-dot pending"></span><strong>' + esc(it.title) + '</strong></div>' +
                    '<small>预计窗口：' + esc(it.nextWindowStart) + ' 至 ' + esc(it.nextWindowEnd) + ' ｜ 已确认期次：' + esc(it.latestConfirmedPeriod) + '</small>' +
                    '<div class="b1-alert-actions"><a href="' + esc(it.officialUrl) + '" target="_blank" rel="noopener noreferrer">官网核查 ↗</a><a href="' + esc(it.inPlatformRoute) + '">站内对应页 →</a></div>' +
                  '</div>'
                ).join('') +
              '</div>' +
            '</section>'
          ) : '') +

          '<div class="b1-toolbar">' +
            '<div class="b1-pills" role="group" aria-label="范围筛选">' +
              '<button type="button" data-cal-scope="" aria-pressed="true">全部 (' + items.length + ')</button>' +
              '<button type="button" data-cal-scope="domestic" aria-pressed="false">国内统计与会商 (' + (st.domesticItems || 23) + ')</button>' +
              '<button type="button" data-cal-scope="international" aria-pressed="false">国际机构与电网 (' + (st.internationalItems || 12) + ')</button>' +
            '</div>' +
            '<div class="b1-pills" role="group" aria-label="窗口状态筛选">' +
              '<button type="button" data-cal-win="" aria-pressed="true">全部窗口状态</button>' +
              '<button type="button" data-cal-win="pending" aria-pressed="false">当前开窗待核 (' + activePending.length + ')</button>' +
              '<button type="button" data-cal-win="upcoming_this_month" aria-pressed="false">本月即将开窗</button>' +
              '<button type="button" data-cal-win="confirmed_current_cycle" aria-pressed="false">本期已入库</button>' +
            '</div>' +
            '<div class="b1-pills" role="group" aria-label="发布频次筛选">' +
              '<button type="button" data-cal-freq="" aria-pressed="true">全部频次</button>' +
              '<button type="button" data-cal-freq="high" aria-pressed="false">周·旬·月度高频</button>' +
              '<button type="button" data-cal-freq="quarter" aria-pressed="false">季度·半年度</button>' +
              '<button type="button" data-cal-freq="annual" aria-pressed="false">年度公报/旗舰</button>' +
            '</div>' +
            '<label class="b1-search"><span>检索报告或指标</span>' +
              '<input type="search" id="b1-cal-q" placeholder="如：全社会用电、统计局、中电联、IEA、STEO、度夏会商、绿证…">' +
            '</label>' +
          '</div>' +

          '<div class="b1-status" id="b1-cal-status" aria-live="polite"></div>' +
          '<div class="b1-table-wrap"><table class="b1-table"><thead><tr>' +
            '<th scope="col">统计/报告名称与发布机构</th>' +
            '<th scope="col">频次与历史发布规律</th>' +
            '<th scope="col">下一预计发布窗口</th>' +
            '<th scope="col">站内最新期次与核验方式</th>' +
            '<th scope="col">核心关注指标与口径提示</th>' +
            '<th scope="col">直达链接</th>' +
          '</tr></thead><tbody id="b1-cal-tbody"></tbody></table></div>' +
        '</div>';

      const tbody = mount.querySelector('#b1-cal-tbody');
      const statusEl = mount.querySelector('#b1-cal-status');
      const qInput = mount.querySelector('#b1-cal-q');

      function matchFreq(f) {
        if (!freqGroup) return true;
        if (freqGroup === 'high') return /周|旬|月/.test(f) && !/半年度/.test(f);
        if (freqGroup === 'quarter') return /季|半年/.test(f);
        if (freqGroup === 'annual') return f === '年度' || /年度/.test(f);
        return true;
      }

      function statusBadge(it) {
        const cls = (it.windowStatus === 'in_window_pending' || it.windowStatus === 'overdue_pending') ? 'is-pending'
          : it.windowStatus === 'confirmed_current_cycle' ? 'is-ok'
          : it.windowStatus === 'upcoming_this_month' ? 'is-soon' : 'is-next';
        return '<span class="b1-win-badge ' + cls + '">' + esc(it.windowStatusLabel) + '</span>';
      }

      function draw() {
        const words = clean(query).trim().split(/\s+/).filter(Boolean);
        const rows = items.filter(it => {
          if (scope && it.scope !== scope) return false;
          if (!matchFreq(it.frequency || '')) return false;
          if (winFilter === 'pending' && !(it.windowStatus === 'in_window_pending' || it.windowStatus === 'overdue_pending')) return false;
          if (winFilter && winFilter !== 'pending' && it.windowStatus !== winFilter) return false;
          if (!words.length) return true;
          const hay = clean([it.id, it.title, it.org, it.category, it.frequency, it.windowRule, it.keyMetricsAndBasisTip].join(' '));
          return words.every(w => hay.includes(w));
        });

        statusEl.textContent = '当前显示 ' + rows.length + ' / ' + items.length + ' 项权威数据发布日历';
        tbody.innerHTML = rows.length ? rows.map(it =>
          '<tr>' +
            '<td><strong>' + esc(it.title) + '</strong><div class="b1-td-sub">' + esc(it.org) + ' · <span>' + esc(it.category) + '</span></div></td>' +
            '<td><span class="b1-freq-pill">' + esc(it.frequency) + '</span><div class="b1-td-sub">' + esc(it.windowRule) + '</div></td>' +
            '<td class="b1-nowrap"><div>' + esc(it.nextWindowStart) + ' ~ ' + esc(it.nextWindowEnd) + '</div>' + statusBadge(it) + '</td>' +
            '<td><strong>' + esc(it.latestConfirmedPeriod) + '</strong><div class="b1-td-sub">' +
              (it.verificationMode === 'auto_linked' ? '<span class="b1-sync-auto">自动直连同步</span>' : '<span>人工核实打勾</span>') + '</div></td>' +
            '<td>' + esc(it.keyMetricsAndBasisTip) + '</td>' +
            '<td class="b1-nowrap"><a href="' + esc(it.officialUrl) + '" target="_blank" rel="noopener noreferrer">官方发布页 ↗</a><br><a href="' + esc(it.inPlatformRoute) + '">站内模块 →</a></td>' +
          '</tr>'
        ).join('') : '<tr><td colspan="6" class="b1-empty">没有符合当前筛选条件的日历项。</td></tr>';
      }

      mount.addEventListener('click', e => {
        const bs = e.target.closest('[data-cal-scope]');
        if (bs) {
          scope = bs.dataset.calScope || '';
          mount.querySelectorAll('[data-cal-scope]').forEach(b => b.setAttribute('aria-pressed', String(b === bs)));
          draw();
          return;
        }
        const bw = e.target.closest('[data-cal-win]');
        if (bw) {
          winFilter = bw.dataset.calWin || '';
          mount.querySelectorAll('[data-cal-win]').forEach(b => b.setAttribute('aria-pressed', String(b === bw)));
          draw();
          return;
        }
        const bf = e.target.closest('[data-cal-freq]');
        if (bf) {
          freqGroup = bf.dataset.calFreq || '';
          mount.querySelectorAll('[data-cal-freq]').forEach(b => b.setAttribute('aria-pressed', String(b === bf)));
          draw();
        }
      });
      if (qInput) {
        qInput.addEventListener('input', () => { query = qInput.value; draw(); });
      }
      draw();
    }).catch(() => {
      if (mount.isConnected) mount.innerHTML = '<p class="b1-empty">发布日历加载失败，请刷新页面重试。</p>';
    });
  }

  // 4. 【数据】→ 国内外 84 个权威一手数据源网站分类导航
  function renderPrimarySourcesNav(mount) {
    mount.innerHTML = '<div class="b1-wrap"><p class="b1-loading" role="status">正在读取国内外权威一手数据源网站导航…</p></div>';
    fetchJson('./data/sources/primary-sources-directory.json').then(dir => {
      if (!mount.isConnected) return;
      const cats = dir.categories || [];
      const catMap = new Map(cats.map(c => [c.id, c.name]));
      const sites = dir.sites || [];
      const counts = dir.stats?.byCategory || {};

      let activeCat = '';
      let activeScope = '';
      let query = '';

      mount.innerHTML =
        '<div class="b1-wrap">' +
          '<div class="b1-toolbar">' +
            '<div class="b1-pills" role="group" aria-label="国内外范围筛选">' +
              '<button type="button" data-src-scope="" aria-pressed="true">全部一手源 (' + sites.length + ')</button>' +
              '<button type="button" data-src-scope="domestic" aria-pressed="false">国内官方与行业源 (' + (dir.stats?.domesticSites || 42) + ')</button>' +
              '<button type="button" data-src-scope="international" aria-pressed="false">国际组织与各国电网 (' + (dir.stats?.internationalSites || 42) + ')</button>' +
            '</div>' +
            '<div class="b1-pills" role="group" aria-label="八大机构类别筛选">' +
              '<button type="button" data-src-cat="" aria-pressed="true">全部 8 大类别</button>' +
              cats.map(c =>
                '<button type="button" data-src-cat="' + esc(c.id) + '" aria-pressed="false">' + esc(c.name) + ' (' + (counts[c.id] || 0) + ')</button>'
              ).join('') +
            '</div>' +
            '<label class="b1-search"><span>按省区、国家、电网或指标检索官网</span>' +
              '<input type="search" id="b1-src-q" placeholder="如：广东、云南、绿证、水雨情、CECI、PJM、ENTSO-E、日本财年、爱尔兰算力…">' +
            '</label>' +
          '</div>' +
          '<div class="b1-status" id="b1-src-status" aria-live="polite"></div>' +
          '<div class="b1-site-grid" id="b1-site-grid"></div>' +
        '</div>';

      const gridEl = mount.querySelector('#b1-site-grid');
      const statusEl = mount.querySelector('#b1-src-status');
      const qInput = mount.querySelector('#b1-src-q');

      function draw() {
        const words = clean(query).trim().split(/\s+/).filter(Boolean);
        const filtered = sites.filter(s => {
          if (activeScope && s.scope !== activeScope) return false;
          if (activeCat && s.categoryId !== activeCat) return false;
          if (!words.length) return true;
          const hay = clean([s.id, s.name, catMap.get(s.categoryId), s.region, s.frequency, s.keyData, s.basisTip].join(' '));
          return words.every(w => hay.includes(w));
        });

        statusEl.textContent = '共匹配 ' + filtered.length + ' / ' + sites.length + ' 个官方一手数据源门户（100% 排除二次转载门户）';
        gridEl.innerHTML = filtered.length ? filtered.map(s =>
          '<article class="b1-site-card">' +
            '<div class="b1-site-top">' +
              '<span class="b1-tag">' + esc(catMap.get(s.categoryId) || '') + '</span>' +
              '<span class="b1-site-meta">' + esc(s.region) + ' · ' + esc(s.frequency) + '</span>' +
            '</div>' +
            '<h3><a href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer">' + esc(s.name) + ' ↗</a></h3>' +
            '<p class="b1-site-data"><strong>核心可查数据：</strong>' + esc(s.keyData) + '</p>' +
            '<p class="b1-site-tip"><strong>口径与取数提示：</strong>' + esc(s.basisTip) + '</p>' +
            '<footer class="b1-site-foot">' +
              '<a class="b1-ext-btn" href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer">打开官方网站 ↗</a>' +
              (s.inPlatformRoute ? '<a class="b1-in-btn" href="' + esc(s.inPlatformRoute) + '">站内已整编数据 →</a>' : '') +
            '</footer>' +
          '</article>'
        ).join('') : '<p class="b1-empty">未找到匹配的一手数据源网站，请放宽分类或关键词。</p>';
      }

      mount.addEventListener('click', e => {
        const bs = e.target.closest('[data-src-scope]');
        if (bs) {
          activeScope = bs.dataset.srcScope || '';
          mount.querySelectorAll('[data-src-scope]').forEach(b => b.setAttribute('aria-pressed', String(b === bs)));
          draw();
          return;
        }
        const bc = e.target.closest('[data-src-cat]');
        if (bc) {
          activeCat = bc.dataset.srcCat || '';
          mount.querySelectorAll('[data-src-cat]').forEach(b => b.setAttribute('aria-pressed', String(b === bc)));
          draw();
        }
      });
      if (qInput) {
        qInput.addEventListener('input', () => { query = qInput.value; draw(); });
      }
      draw();
    }).catch(() => {
      if (mount.isConnected) mount.innerHTML = '<p class="b1-empty">一手数据源目录加载失败，请刷新页面重试。</p>';
    });
  }

  window.LabBatch1Hub = {
    renderKnowledgeOverview,
    renderKnowledgeTerms,
    renderReleaseCalendar,
    renderPrimarySourcesNav,
  };
})();
