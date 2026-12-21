(() => {
  'use strict';

  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));

  const clean = v => String(v ?? '').normalize('NFKC').toLowerCase();
  const cache = new Map();

  const THEME_LABELS = {
    demand_load: '需求与负荷特性',
    fuel_cost: '一次能源量价与成本传导',
    supply_flex: '电源结构与灵活调节',
    market_price: '电力市场与电价机制',
    green_carbon: '绿证与非化石能源消费核算',
    basis_method: '统计口径与规划方法',
  };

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

  function exportCsvFile(filename, headers, rows) {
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

  // 1. 【知识】一级专栏首页：四大知识支柱全部就位 + 六大供需主题边界 + 内嵌知识图谱可视化检索
  function renderKnowledgeOverview(mount, focusNodeId = '') {
    const ms = window.LabIntelData?.metaStats || {};
    const termCnt = ms.knowledgeTerms || 30;
    const mechCnt = ms.knowledgeMechanisms || 15;
    const tblCnt = ms.knowledgeTables || 3;
    const caseCnt = window.LabKnowledgeSources?.items?.length || ms.knowledgeCases || 250;
    const kgNodes = ms.kgNodes || 600;
    const kgConn = ms.kgConnectedNodes || 520;
    const kgEdges = ms.kgEdges || 807;

    mount.innerHTML =
      '<div class="b1-wrap">' +
        '<section class="b1-pillars" aria-label="知识专栏四大核心板块">' +
          '<a class="b1-pillar is-live" href="#knowledge/terms">' +
            '<span class="b1-badge live">口径辨析 · ' + termCnt + ' 项高频词条</span>' +
            '<h3>专业名词与统计口径</h3>' +
            '<p>系统辨析发—上—受—售—全社会五级损耗扣减闭环、全社会/统调/网供负荷、同时率、置信容量 ELCC、水文保证率、煤耗法与当量法、节点电价与竞价空间、136号文机制电量、绿证分类与电力碳因子。</p>' +
            '<b>查阅 ' + termCnt + ' 项词条与换算公式 →</b>' +
          '</a>' +
          '<a class="b1-pillar is-live" href="#knowledge/mechanisms">' +
            '<span class="b1-badge live">政策依据 · ' + mechCnt + ' 项核心制度</span>' +
            '<h3>市场与政策机制详解</h3>' +
            '<p>逐项拆解天然气上下游价格联动、电煤长协双轨、全国统一市场“1+N”、省间与南方区域现货衔接、136号文2025-06-01新老划断、煤电抽蓄容量电价、绿证无偿划转边界与非化石跨省抵扣（附依据文号与周三新规巡检）。</p>' +
            '<b>查阅 ' + mechCnt + ' 项核心机制详解卡 →</b>' +
          '</a>' +
          '<a class="b1-pillar is-live" href="#knowledge/tables">' +
            '<span class="b1-badge live">逐格溯源 · ' + tblCnt + ' 张核心表</span>' +
            '<h3>通用经验结论速查表</h3>' +
            '<p>上线表1（全国及27省降温采暖负荷占比与1℃气温弹性）、表2（电煤与现货LNG价格向成本及现货分时传导系数）、表8（春节假期不同产业结构省份负荷回落与元宵复工），逐格附一手出处链接，无出处严格标“待核”。</p>' +
            '<b>打开 3 张经验速查表与 CSV 导出 →</b>' +
          '</a>' +
          '<a class="b1-pillar is-live" href="#knowledge/cases">' +
            '<span class="b1-badge live">运行复盘 · ' + caseCnt + ' 篇实证</span>' +
            '<h3>公众号供需实证案例库</h3>' +
            '<p>完整恢复 2019—2026 年 10 大供需研究专题、南方五省区运行复盘、' + caseCnt + ' 篇实证分析条目与 388+ 条实测指标值（含各省气温负荷弹性、汛末来水与粤滇现货价差、风机覆冰恢复滞后等）。</p>' +
            '<b>进入 10 大研究问题与 ' + caseCnt + ' 篇案例 →</b>' +
          '</a>' +
        '</section>' +

        '<section class="b1-themes-box" aria-label="能源电力供需六大主题边界">' +
          '<div class="b1-sec-head">' +
            '<div><h2>按供需分析六大主题检索知识</h2><p>【知识】专栏严格以知识图谱控制收录边界，所有词条、机制卡与经验速查表均挂靠以下六大供需主题，排除设备制造、继保运维等非供需发散内容。</p></div>' +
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

    const themeBox = mount.querySelector('#b1-theme-cards');
    Promise.all([
      fetchJson('./data/knowledge/core-terms.json'),
      fetchJson('./data/knowledge/mechanism-cards.json').catch(() => ({stats: {byTheme: {}}})),
    ]).then(([payload, mechPayload]) => {
      if (!themeBox || !themeBox.isConnected) return;
      const counts = payload.stats?.byTheme || {};
      const mCounts = mechPayload.stats?.byTheme || {};
      themeBox.innerHTML = (payload.sixThemes || []).map(t => {
        const mc = mCounts[t.id] || 0;
        return '<div class="b1-theme-card">' +
          '<div class="b1-theme-top"><strong>0' + t.order + ' · ' + esc(t.name) + '</strong><span>' + (counts[t.id] || 0) + ' 词条' + (mc ? ' · ' + mc + ' 机制' : '') + '</span></div>' +
          '<p>' + esc(t.summary) + '</p>' +
          '<div class="b1-theme-links">' +
            '<a href="#knowledge/terms-' + esc(t.id) + '">查专业口径 →</a>' +
            (mc ? '<a href="#knowledge/mechanisms-' + esc(t.id) + '">查核心机制 →</a>' : '') +
            '<a href="#graph/' + encodeURIComponent(t.defaultKgNode) + '">图谱节点 ↗</a>' +
          '</div>' +
        '</div>';
      }).join('');
    }).catch(() => {});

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

  // 3. 【知识】→ 市场与政策机制详解（第 2 批人工主笔校对双签 · 首批 15 项核心机制）
  // 只接受完整发文字号或唯一的文件地址。机构首页、多份文件合列及互相冲突的依据不能推定对应关系。
  function mechanismBasis(doc, id, policies) {
    let url;
    try {
      const parsed = new URL(doc.url);
      if (/^https?:$/.test(parsed.protocol)) url = parsed;
    } catch { /* 仍保留文件名和文号 */ }
    const direct = url && !/\/(?:index(?:_\d+)?\.(?:s?html?|jsp|php))?$/i.test(url.pathname);
    const code = String(doc.docCode || '').trim();
    const fullCode = /^[^\s、·]+〔\d{4}〕\d+号$/.test(code);
    const multiple = /[·、]/.test(code) || (code.match(/〔\d{4}〕/g) || []).length > 1;
    const matches = policies.filter(p => p.id && (
      (fullCode && p.number === code) || (direct && p.url === doc.url)
    ));
    const hit = matches.length === 1 && (!fullCode || matches[0].number === code) && !multiple
      ? matches[0] : null;
    const source = url ? '<a href="' + esc(url.href) + '" target="_blank" rel="noopener noreferrer">' +
      esc(doc.title) + ' ↗</a>' : esc(doc.title);
    const text = hit ? '<a class="bn-doc-link" data-policy-basis href="#policy/' + encodeURIComponent(hit.id) +
      '/document/' + encodeURIComponent(id) + '">对照政策正文</a>' : '';
    return '<li>' + source + ' <span class="b2-doccode">（' + esc(code) + '）</span>' + text +
      (multiple ? '<small class="bn-pending">多份文件合列，原文待核</small>' :
        !direct ? '<small class="bn-pending">' + (url ? '机构入口，' : '') + '原文待核</small>' : '') + '</li>';
  }

  function renderKnowledgeMechanisms(mount, preFilter = '') {
    mount.innerHTML = '<div class="b1-wrap"><p class="b1-loading" role="status">正在读取核心市场、价格与绿证核算机制详解卡…</p></div>';
    fetchJson('./data/knowledge/mechanism-cards.json').then(payload => {
      if (!mount.isConnected) return;
      const cards = payload.cards || [];
      let policies = [];
      const counts = payload.stats?.byTheme || {};
      const themeOrder = ['market_price', 'fuel_cost', 'green_carbon', 'supply_flex'];

      let activeTheme = themeOrder.includes(preFilter) ? preFilter : '';
      let query = (!activeTheme && preFilter.startsWith('MECH-')) ? preFilter : '';

      const direct = cards.some(c => c.id === query);
      const spot = '<div id="b2-spot-ledger-box"></div>';
      mount.innerHTML =
        '<div class="b1-wrap">' +
          '<section class="b2-gov-banner" aria-label="机制详解卡主笔校对与防篡改红线">' +
            '<div><strong>制度卡须经人工终审。</strong>主笔与校对人应逐条核对原文、文号和适用条件。校验日期不代表本次修订已经签发。周三新规巡检只作提醒，不自动修改正文。</div>' +
          '</section>' +
          (direct ? '<details class="reading-intro"><summary>检索其他制度卡</summary>' : '') +
          '<div class="b1-toolbar">' +
            '<div class="b1-pills" role="group" aria-label="按供需制度主题筛选">' +
              '<button type="button" data-mech-theme="" aria-pressed="' + (activeTheme === '') + '">全部核心机制 (' + cards.length + ')</button>' +
              themeOrder.map(tid =>
                '<button type="button" data-mech-theme="' + esc(tid) + '" aria-pressed="' + (activeTheme === tid) + '">' +
                esc(THEME_LABELS[tid] || tid) + ' (' + (counts[tid] || 0) + ')</button>'
              ).join('') +
            '</div>' +
            '<label class="b1-search"><span>按发文字号、制度名称或划断时点检索</span>' +
              '<input type="search" id="b2-mech-q" value="' + esc(query) + '" placeholder="如：136号、2025年6月1日、1501号、165元、绿证无偿划转、省间现货、南方区域、天然气联动…">' +
            '</label>' +
          '</div>' +
          (direct ? '</details>' : spot) +
          '<div class="b1-status" id="b2-mech-status" aria-live="polite"></div>' +
          '<div class="b1-term-list" id="b2-mech-list"></div>' +
          (direct ? spot : '') +
        '</div>';

      const listEl = mount.querySelector('#b2-mech-list');
      const statusEl = mount.querySelector('#b2-mech-status');
      const qInput = mount.querySelector('#b2-mech-q');
      const spotBox = mount.querySelector('#b2-spot-ledger-box');
      if (spotBox) {
        fetchJson('./data/knowledge/provincial-spot-ledger.json').then(led => {
          if (!mount.isConnected || !led || !Array.isArray(led.exchanges)) return;
          const ns = led.nationalSummary2026Ytd10 || {};
          const exs = led.exchanges || [];
          const formalCnt = exs.filter(x => /正式运行/.test(x.status || '') && !/试运行|连续结算/.test(x.status || '')).length;
          const trialCnt = exs.length - formalCnt;
          let spotStage = '';
          let spotQuery = '';

          spotBox.innerHTML =
            '<section class="b1-term-card" id="provincial-spot-ledger" style="margin-bottom:1.25rem">' +
              '<header class="b1-term-head">' +
                '<div class="b2-mech-top" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:.5rem">' +
                  '<div><span class="b1-tag">每日自动归集 · 分省现货基准总表</span><span class="b1-code">全国 + ' + exs.length + ' 大重点区域/省级交易中心</span></div>' +
                  '<div style="display:flex;align-items:center;gap:.6rem;flex-wrap:wrap">' +
                    '<span class="b2-verify-stamp">更新至：' + esc(led.updatedAt || '2026-12-11') + '</span>' +
                    '<button type="button" class="b1-csv-btn" id="b2-spot-csv">导出分省现货基准总表 CSV</button>' +
                  '</div>' +
                '</div>' +
                '<h3>' + esc(led.title || '全国及重点区域/省级电力交易中心现货市场运行状态、出清规则与2026实测基准台账') + '</h3>' +
              '</header>' +
              '<div class="lum-spot-banner">' +
                '<div class="b1-formula" style="margin:0">' +
                  '<strong>全国最新统计实绩（' + esc(ns.period || '2026年1—10月') + '）：</strong>' +
                  '全国市场交易电量 <strong>' + Number(ns.totalMarketYiKwh || 64971).toLocaleString('zh-CN') + ' 亿千瓦时</strong>（同比 +' + esc(ns.totalMarketYoYPct) + '%），' +
                  '其中电力现货市场累计交易电量 <strong>' + Number(ns.spotTotalYiKwh || 7151).toLocaleString('zh-CN') + ' 亿千瓦时</strong>' +
                  '（省内现货 ' + Number(ns.intraProvSpotYiKwh || 6501).toLocaleString('zh-CN') + ' 亿千瓦时、省间及区域现货 ' + Number(ns.interProvAndRegionalSpotYiKwh || 650).toLocaleString('zh-CN') + ' 亿千瓦时；10月单月现货 ' + esc(ns.octSingleMonthSpotYiKwh) + ' 亿千瓦时），绿电交易 ' + Number(ns.greenPowerYtdYiKwh || 2830).toLocaleString('zh-CN') + ' 亿千瓦时。' +
                  (ns.sourceUrl ? ' <a href="' + esc(ns.sourceUrl) + '" target="_blank" rel="noopener noreferrer">国家能源局统计原文 ↗</a>' : '') +
                  '<div class="b1-td-sub" style="margin-top:.35rem">' + esc(ns.byGridZone || '') + '</div>' +
                '</div>' +
                '<img class="lum-spot-diorama" src="./assets/diorama/claude_spot_card.jpg" width="640" height="360" loading="lazy" alt="光伏储能与电力现货出清波形手绘插图">' +
              '</div>' +
              '<div class="b1-toolbar" style="margin:.75rem 0 .5rem">' +
                '<div class="b1-pills" role="group" aria-label="按现货运行阶段筛选">' +
                  '<button type="button" data-spot-stage="" aria-pressed="true">全部重点交易中心 (' + exs.length + ')</button>' +
                  '<button type="button" data-spot-stage="formal" aria-pressed="false">正式运行标杆 (' + formalCnt + ')</button>' +
                  '<button type="button" data-spot-stage="trial" aria-pressed="false">含连续结算/试运行协同 (' + trialCnt + ')</button>' +
                '</div>' +
                '<label class="b1-search"><span>按省区、出清颗粒度或机制检索</span>' +
                  '<input type="search" id="b2-spot-q" placeholder="如：广东、山西、山东、浙江、5分钟、288、节点电价、负电价、虚拟电厂、报量报价…">' +
                '</label>' +
              '</div>' +
              '<div class="b1-status" id="b2-spot-status" aria-live="polite"></div>' +
              '<div class="b1-table-wrap"><table class="b1-table"><thead><tr>' +
                '<th scope="col">交易中心 / 覆盖区域</th>' +
                '<th scope="col">运行阶段与出清颗粒度</th>' +
                '<th scope="col">用户侧入市与批零传导规则</th>' +
                '<th scope="col">2026 年最新实测运行指标与价格信号</th>' +
                '<th scope="col">一手简报归集渠道</th>' +
              '</tr></thead><tbody id="b2-spot-tbody"></tbody></table></div>' +
            '</section>';

          const spotTbody = spotBox.querySelector('#b2-spot-tbody');
          const spotStatus = spotBox.querySelector('#b2-spot-status');
          const spotQInput = spotBox.querySelector('#b2-spot-q');
          const spotCsvBtn = spotBox.querySelector('#b2-spot-csv');

          function getFilteredSpotRows() {
            const words = clean(spotQuery).trim().split(/\s+/).filter(Boolean);
            return exs.filter(ex => {
              const isPureFormal = /正式运行/.test(ex.status || '') && !/试运行|连续结算/.test(ex.status || '');
              if (spotStage === 'formal' && !isPureFormal) return false;
              if (spotStage === 'trial' && isPureFormal) return false;
              if (!words.length) return true;
              const hay = clean([ex.id, ex.region, ex.status, ex.granularity, ex.userSideMode, ex.latest2026Metrics, ex.briefChannel].join(' '));
              return words.every(w => hay.includes(w));
            });
          }

          function drawSpotTable() {
            const rows = getFilteredSpotRows();
            spotStatus.textContent = '当前显示 ' + rows.length + ' / ' + exs.length + ' 个重点区域与省级电力交易中心现货运行基准（支持一键导出 CSV）';
            spotTbody.innerHTML = rows.length ? rows.map(ex =>
              '<tr>' +
                '<td><strong>' + esc(ex.region) + '</strong><div class="b1-td-sub">' + esc(ex.id) + '</div></td>' +
                '<td><strong>' + esc(ex.status) + '</strong><div class="b1-td-sub">' + esc(ex.granularity) + '</div></td>' +
                '<td>' + esc(ex.userSideMode) + '</td>' +
                '<td>' + esc(ex.latest2026Metrics) + '</td>' +
                '<td>' + esc(ex.briefChannel) + '</td>' +
              '</tr>'
            ).join('') : '<tr><td colspan="5" class="b1-empty">未找到匹配的交易中心，请放宽筛选或清空关键词。</td></tr>';
          }

          spotBox.addEventListener('click', e => {
            const btn = e.target.closest('[data-spot-stage]');
            if (btn) {
              spotStage = btn.dataset.spotStage || '';
              spotBox.querySelectorAll('[data-spot-stage]').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
              drawSpotTable();
            }
          });
          if (spotQInput) {
            spotQInput.addEventListener('input', () => {
              spotQuery = spotQInput.value;
              drawSpotTable();
            });
          }
          if (spotCsvBtn) {
            spotCsvBtn.addEventListener('click', () => {
              const rows = getFilteredSpotRows();
              exportCsvFile(
                '全国及10大重点省区电力交易中心现货运行基准台账-' + (led.updatedAt || '2026-12-11') + '.csv',
                ['台账编码', '交易中心与区域', '运行阶段', '出清颗粒度', '用户侧与批零传导规则', '2026最新实测运行指标与价格信号', '一手简报归集渠道'],
                rows.map(ex => [ex.id, ex.region, ex.status, ex.granularity, ex.userSideMode, ex.latest2026Metrics, ex.briefChannel])
              );
            });
          }
          drawSpotTable();
        }).catch(() => {});
      }

      function draw() {
        const words = clean(query).trim().split(/\s+/).filter(Boolean);
        const filtered = cards.filter(c => {
          if (activeTheme && c.themeId !== activeTheme) return false;
          if (!words.length) return true;
          const docText = (c.basisDocuments || []).map(d => d.title + ' ' + d.docCode).join(' ');
          const hay = clean([
            c.id, c.title, docText, c.effectiveAndCutoffDate,
            c.coreMechanism, c.keyParametersAndBoundaries, c.supplyDemandImpact,
            ...(c.watchKeywords || []), ...(c.kgEntityIds || [])
          ].join(' '));
          return words.every(w => hay.includes(w));
        });

        const pending = filtered.filter(c => c.reviewStatus === 'pending_manual_review').length;
        statusEl.textContent = '展示 ' + filtered.length + ' / ' + cards.length + ' 张制度与市场机制卡' +
          (pending ? '，其中 ' + pending + ' 张修订待人工终审。' : '。');
        if (!filtered.length) {
          listEl.innerHTML = '<p class="b1-empty">未找到匹配的机制详解卡，请清空关键词或切换至“全部核心机制”。</p>';
          return;
        }

        listEl.innerHTML = filtered.map(c => {
          const resp = c.responsibility || {};
          return '<article class="b1-term-card b2-mech-card" id="' + esc(c.id) + '">' +
            '<header class="b1-term-head">' +
              '<div class="b2-mech-top">' +
                '<div><span class="b1-tag">' + esc(THEME_LABELS[c.themeId] || c.themeId) + '</span><span class="b1-code">' + esc(c.id) + '</span></div>' +
                '<span class="b2-verify-stamp">' + (c.reviewStatus === 'pending_manual_review' ? '本次修订待人工终审' : '最近人工校验：' + esc(c.lastManualVerifiedDate)) + '</span>' +
              '</div>' +
              '<h3>' + esc(c.title) + '</h3>' +
            '</header>' +

            '<div class="b2-meta-box">' +
              '<div class="b2-meta-row"><strong>依据文件与发文字号：</strong><ul>' +
                (c.basisDocuments || []).map(d => mechanismBasis(d, c.id, policies)).join('') +
              '</ul></div>' +
              '<div class="b2-meta-row"><strong>生效日期与新老划断时点：</strong><span>' + esc(c.effectiveAndCutoffDate) + '</span></div>' +
              '<div class="b2-meta-row is-resp"><strong>主笔与校对责任：</strong><span>主笔：' + esc(resp.leadAuthor || '') + ' ｜ 校对：' + esc(resp.reviewer || '') + '</span></div>' +
            '</div>' +

            '<div class="b1-term-grid">' +
              '<div><h4>一、核心运行与价格形成机理</h4><p>' + esc(c.coreMechanism) + '</p></div>' +
              '<div class="is-warn"><h4>二、关键定量标准与新老划断边界</h4><p>' + esc(c.keyParametersAndBoundaries) + '</p></div>' +
              '<div class="is-guide"><h4>三、对电力供需平衡与电价传导影响</h4><p>' + esc(c.supplyDemandImpact) + '</p></div>' +
            '</div>' +

            '<footer class="b1-term-foot">' +
              '<span class="b1-auth"><strong>周三新规监测词：</strong>' + esc((c.watchKeywords || []).join(' · ')) + '</span>' +
              '<div class="b1-chips">' +
                (c.kgEntityIds || []).map(eid => '<a class="b1-kg-chip" href="#graph/' + encodeURIComponent(eid) + '">图谱: ' + esc(eid) + ' ↗</a>').join('') +
                (c.relatedRoutes || []).map(rt => '<a class="b1-rt-chip" href="' + esc(rt) + '">关联表/工具 →</a>').join('') +
              '</div>' +
            '</footer>' +
          '</article>';
        }).join('');
      }

      mount.addEventListener('click', e => {
        const btn = e.target.closest('[data-mech-theme]');
        if (!btn) return;
        activeTheme = btn.dataset.mechTheme || '';
        mount.querySelectorAll('[data-mech-theme]').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
        draw();
      });
      if (qInput) {
        qInput.addEventListener('input', () => { query = qInput.value; draw(); });
      }
      draw();
      // 先让机制卡与外部原件可读，站内政策库暂不可用时不阻塞阅读。
      Promise.resolve().then(() => window.LabEnsureChunk ? window.LabEnsureChunk('policies') : window.LabIntelData?.policies)
        .then(doc => {
          if (mount.isConnected && Array.isArray(doc?.items)) {
            policies = doc.items;
            draw();
          }
        }).catch(() => {});
    }).catch(() => {
      if (mount.isConnected) mount.innerHTML = '<p class="b1-empty">机制详解卡加载失败，请刷新页面重试。</p>';
    });
  }

  // 4. 【知识】→ 通用经验结论速查表（表1 / 表2 / 表8 · 逐格一手溯源、无出处一律标“待核”）
  function renderEmpiricalTables(mount, preTableId = '') {
    mount.innerHTML = '<div class="b1-wrap"><p class="b1-loading" role="status">正在读取通用经验结论速查表…</p></div>';
    fetchJson('./data/knowledge/empirical-tables.json').then(payload => {
      if (!mount.isConnected) return;
      const tables = payload.tables || [];
      const st = payload.stats || {};
      let activeId = tables.some(t => t.id === preTableId) ? preTableId : (tables[0]?.id || 'TABLE-01');
      let query = '';

      mount.innerHTML =
        '<div class="b1-wrap">' +
          '<section class="b2-gov-banner" aria-label="速查表逐格一手溯源铁律">' +
            '<div><strong>逐格一手溯源铁律：</strong>' + esc(payload.ironRule || '') +
            '（当前首批 3 张高频表共核录 <strong>' + (st.verifiedProvenanceCells || 67) + '</strong> 个带一手出处单元格，其余 <strong>' + (st.pendingVerifyCells || 90) + '</strong> 个暂无公开权威分省披露的单元格严格标注“待核”）。</div>' +
          '</section>' +

          '<div class="b1-toolbar">' +
            '<div class="b1-pills" role="tablist" aria-label="切换通用经验速查表">' +
              tables.map(t =>
                '<button type="button" data-emp-tbl="' + esc(t.id) + '" aria-pressed="' + (t.id === activeId) + '">' + esc(t.shortTitle || t.title) + '</button>'
              ).join('') +
            '</div>' +
            '<div class="b2-tbl-controls">' +
              '<label class="b1-search"><span>筛选省区、燃料品种或特征关键词</span>' +
                '<input type="search" id="b2-tbl-q" placeholder="如：广东、海南、湖南、蒙西、北京、LNG、河南、春节、陕西…">' +
              '</label>' +
              '<button type="button" class="b1-outline-btn" id="b2-tbl-csv">导出当前速查表（含出处链接）CSV ↓</button>' +
            '</div>' +
          '</div>' +

          '<div id="b2-tbl-host"></div>' +

          '<section class="b2-roadmap-note">' +
            '<strong>后续季度扩充计划（表 3 — 表 7）：</strong>表 3 主要流域水电丰枯与降雨汇流时滞表、表 4 风光极端天气（覆冰/覆雪/台风/静稳）折减与分布式午间削峰表、表 5 重点行业生产班制日负荷率与算力/充换电单耗表、表 6 现货竞价空间敏感度与储能有效顶峰折算表、表 7 分电源厂用电率/跨省与省内综合线损率/迎峰受阻折减基准表（均可在 <a href="#knowledge/cases">250篇公众号实证库 →</a> 与 <a href="#tools/params">36项权威参数表 →</a> 先行查阅单篇实证）。' +
          '</section>' +
        '</div>';

      const host = mount.querySelector('#b2-tbl-host');
      const qInput = mount.querySelector('#b2-tbl-q');
      const csvBtn = mount.querySelector('#b2-tbl-csv');

      function formatCell(cellObj, isProvCol) {
        if (!isProvCol || !cellObj || typeof cellObj !== 'object') {
          return esc(cellObj ?? '');
        }
        if (cellObj.status === 'pending_verify') {
          return '<span class="b2-pending-pill" title="' + esc(cellObj.sourceLabel || '暂无一手公开出处') + '">待核</span>' +
            (cellObj.sourceLabel && !cellObj.sourceLabel.startsWith('暂无') ? '<div class="b1-td-sub">' + esc(cellObj.sourceLabel) + '</div>' : '');
        }
        const u = String(cellObj.sourceUrl || '');
        const isLocal = u.startsWith('#');
        const linkHtml = u
          ? '<a class="b2-src-link" href="' + esc(u) + '"' + (isLocal ? '' : ' target="_blank" rel="noopener noreferrer"') + ' title="' + esc(cellObj.sourceLabel) + '">' +
            esc(cellObj.sourceLabel) + (isLocal ? ' →' : ' ↗') + '</a>'
          : esc(cellObj.sourceLabel);
        return '<div class="b2-vcell-val">' + esc(cellObj.value) + '</div><div class="b2-vcell-src">' + linkHtml + '</div>';
      }

      function getFilteredRows(tbl) {
        const words = clean(query).trim().split(/\s+/).filter(Boolean);
        if (!words.length) return tbl.rows || [];
        return (tbl.rows || []).filter(row => {
          const parts = [];
          for (const col of tbl.columns) {
            const v = row[col.key];
            if (v && typeof v === 'object') parts.push(v.value, v.sourceLabel);
            else parts.push(v);
          }
          const hay = clean(parts.join(' '));
          return words.every(w => hay.includes(w));
        });
      }

      function draw() {
        const tbl = tables.find(t => t.id === activeId) || tables[0];
        if (!tbl) return;
        const rows = getFilteredRows(tbl);
        host.innerHTML =
          '<div class="b2-tbl-header">' +
            '<h2>' + esc(tbl.title) + '</h2>' +
            '<p>' + esc(tbl.provenanceRule) + '（当前显示 ' + rows.length + ' / ' + tbl.rows.length + ' 行）</p>' +
          '</div>' +
          '<div class="b1-table-wrap"><table class="b1-table b2-emp-table"><thead><tr>' +
            tbl.columns.map(c => '<th scope="col">' + esc(c.label) + '</th>').join('') +
          '</tr></thead><tbody>' +
            (rows.length ? rows.map(r =>
              '<tr>' + tbl.columns.map((c, idx) => {
                const html = formatCell(r[c.key], c.isProvenanceCell);
                return idx === 0 ? '<th scope="row">' + html + '</th>' : '<td>' + html + '</td>';
              }).join('') + '</tr>'
            ).join('') : '<tr><td colspan="' + tbl.columns.length + '" class="b1-empty">没有匹配当前筛选条件的行。</td></tr>') +
          '</tbody></table></div>';
      }

      mount.addEventListener('click', e => {
        const btn = e.target.closest('[data-emp-tbl]');
        if (!btn) return;
        activeId = btn.dataset.empTbl;
        mount.querySelectorAll('[data-emp-tbl]').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
        draw();
      });
      if (qInput) {
        qInput.addEventListener('input', () => { query = qInput.value; draw(); });
      }
      if (csvBtn) {
        csvBtn.addEventListener('click', () => {
          const tbl = tables.find(t => t.id === activeId) || tables[0];
          if (!tbl) return;
          const rows = getFilteredRows(tbl);
          const headers = [];
          for (const c of tbl.columns) {
            headers.push(c.label);
            if (c.isProvenanceCell) headers.push(c.label + '·一手出处与链接');
          }
          const csvRows = rows.map(r => {
            const line = [];
            for (const c of tbl.columns) {
              const v = r[c.key];
              if (c.isProvenanceCell && v && typeof v === 'object') {
                line.push(v.value);
                line.push(v.status === 'verified' ? (v.sourceLabel + ' ' + v.sourceUrl) : v.sourceLabel);
              } else {
                line.push(v ?? '');
              }
            }
            return line;
          });
          exportCsvFile(tbl.id + '-经验结论速查表.csv', headers, csvRows);
        });
      }
      draw();
    }).catch(() => {
      if (mount.isConnected) mount.innerHTML = '<p class="b1-empty">经验结论速查表加载失败，请刷新页面重试。</p>';
    });
  }

  // 5. 【数据】→ 国内外权威统计与旗舰报告预计发布日历
  function renderReleaseCalendar(mount) {
    mount.innerHTML = '<div class="b1-wrap"><p class="b1-loading" role="status">正在读取国内外权威数据预计发布日历…</p></div>';
    fetchJson('./data/calendar/release-calendar.json').then(cal => {
      if (!mount.isConnected) return;
      const items = cal.items || [];
      const domestic=items.filter(it=>it.scope==='domestic').length;
      const international=items.filter(it=>it.scope==='international').length;
      const activePending = items.filter(x => x.windowStatus === 'in_window_pending' || x.windowStatus === 'overdue_pending');

      let scope = '';
      let freqGroup = '';
      let winFilter = '';
      let query = '';

      mount.innerHTML =
        '<div class="b1-wrap">' +
          '<header class="pg-mast">' +
            '<div class="pg-copy">' +
              '<div class="pg-kicker">数据 · 更新与发布</div>' +
              '<h1>数据发布日历</h1>' +
              '<p class="pg-lead">统计基准日 '+esc(cal.referenceDate||'待核')+'。预计窗口按基准日列示，已入库期次更新至 '+esc(cal.updatedAt||cal.referenceDate||'待核')+'。实际发布以机构原文为准。<a href="#hotspot/calendar">项目复核日历 ↗</a></p>' +
            '</div>' +
            '<dl class="pg-facts">' +
              '<div><dt>跟踪事项</dt><dd>' + items.length + '<small>项</small></dd></div>' +
              '<div><dt>国内 / 国际</dt><dd>' + domestic + '·' + international + '<small>项</small></dd></div>' +
              '<div><dt>基准日待核</dt><dd>' + activePending.length + '<small>项</small></dd></div>' +
            '</dl>' +
          '</header>' +

          (activePending.length ? (
            '<section class="b1-alert-box" aria-label="基准日待核事项">' +
              '<div class="b1-alert-head"><strong>已进入或超过预计发布窗口 · 待核实期次（共 ' + activePending.length + ' 项，周报按对应统计期另行核实）</strong><span>统计基准日：' + esc(cal.referenceDate) + '</span></div>' +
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
              '<button type="button" data-cal-scope="domestic" aria-pressed="false">国内统计与会商 (' + domestic + ')</button>' +
              '<button type="button" data-cal-scope="international" aria-pressed="false">国际机构与电网 (' + international + ')</button>' +
            '</div>' +
            '<div class="b1-pills" role="group" aria-label="窗口状态筛选">' +
              '<button type="button" data-cal-win="" aria-pressed="true">全部窗口状态</button>' +
              '<button type="button" data-cal-win="pending" aria-pressed="false">基准日待核 (' + activePending.length + ')</button>' +
              '<button type="button" data-cal-win="upcoming_this_month" aria-pressed="false">基准月内待发布</button>' +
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
            '<th scope="col">预计窗口与核实情况</th>' +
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
        return '<span class="b1-win-badge ' + cls + '">' + esc(({upcoming_this_month:'基准月内预计发布',in_window_pending:'基准日处于窗口内，待核实',overdue_pending:'基准日已超过窗口，待核实'})[it.windowStatus]||it.windowStatusLabel) + '</span>';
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
              (it.verificationMode === 'auto_linked' ? '<span class="b1-sync-auto">已接入自动更新</span>' : '<span>需人工核实</span>') + '</div></td>' +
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

  // 6. 【数据】→ 国内外一手数据源网站分类导航
  function renderPrimarySourcesNav(mount) {
    mount.innerHTML = '<div class="b1-wrap"><p class="b1-loading" role="status">正在读取国内外权威一手数据源网站导航…</p></div>';
    fetchJson('./data/sources/primary-sources-directory.json').then(dir => {
      if (!mount.isConnected) return;
      const cats = dir.categories || [];
      const catMap = new Map(cats.map(c => [c.id, c.name]));
      const sites = dir.sites || [];
      const counts = new Map();
      for (const site of sites) counts.set(site.categoryId,(counts.get(site.categoryId) || 0) + 1);

      let activeCat = '';
      let activeScope = '';
      let query = '';

      mount.innerHTML =
        '<div class="b1-wrap">' +
          '<div class="b1-toolbar">' +
            '<div class="b1-pills" role="group" aria-label="国内外范围筛选">' +
              '<button type="button" data-src-scope="" aria-pressed="true">全部一手源 (' + sites.length + ')</button>' +
              '<button type="button" data-src-scope="domestic" aria-pressed="false">国内官方与行业源 (' + sites.filter(s=>s.scope==='domestic').length + ')</button>' +
              '<button type="button" data-src-scope="international" aria-pressed="false">国际组织与各国电网 (' + sites.filter(s=>s.scope==='international').length + ')</button>' +
            '</div>' +
            '<div class="b1-pills" role="group" aria-label="机构类别筛选">' +
              '<button type="button" data-src-cat="" aria-pressed="true">全部 ' + cats.length + ' 大类别</button>' +
              cats.map(c =>
                '<button type="button" data-src-cat="' + esc(c.id) + '" aria-pressed="false">' + esc(c.name) + ' (' + (counts.get(c.id) || 0) + ')</button>'
              ).join('') +
            '</div>' +
            '<label class="b1-search"><span>按省区、国家、电网或指标检索官网</span>' +
              '<input type="search" id="b1-src-q" placeholder="如：OpenAI、LBNL、广东现货、山西、山东、浙江交易中心、能监局、PJM、ENTSO-E…">' +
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

        statusEl.textContent = '共匹配 ' + filtered.length + ' / ' + sites.length + ' 个一手数据源网站';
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
    renderKnowledgeMechanisms,
    renderEmpiricalTables,
    renderReleaseCalendar,
    renderPrimarySourcesNav,
  };
})();
