(() => {
  'use strict';
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const clean = v => String(v ?? '').normalize('NFKC').toLowerCase();
  const fmt = (v, d = 1) => Number(v).toLocaleString('zh-CN', {maximumFractionDigits: d});
  const dateLabel = d => /^\d{4}-\d{2}-\d{2}/.test(d || '') ? Number(d.slice(5, 7)) + '月' + Number(d.slice(8, 10)) + '日' : (d || '');

  const CATEGORIES = {
    'cn-official': '国内官方与行业组织',
    'cn-research': '国内研究机构与报告',
    'cn-media': '国内媒体与专家',
    'intl-org': '国际组织与定期报告',
    'intl-media': '国外媒体、智库与专家',
  };
  const KINDS = {
    forecast: '预测',
    assessment: '形势判断',
    risk: '风险提示',
    advice: '政策建议',
  };
  const THEMES = [
    ['宏观能源电力战略', '能源强国、碳排放双控、网架演进'],
    ['电力需求与新型负荷', '用电增速、算力、电动车、电气化'],
    ['发电装机与电源结构', '风光核水煤装机、置信出力、储能'],
    ['电力市场与体制机制', '区域现货市场、接网机制、电价'],
    ['一次能源与燃料市场', '国际油价、LNG、煤炭达峰与煤价'],
  ];
  const TOPICS = ['电力供需', '新能源与转型', '电力市场与价格', '南方区域', '煤炭', '油气与地缘'];
  const PAGE = 25;

  const store = () => window.LabIntelData?.views || {views: [], reports: [], comparisons: []};
  const allSeries = () => [
    ...(window.LabIntelData?.energy?.series || []),
    ...(window.LabIntelData?.provinces?.series || []),
  ];
  const seriesById = id => allSeries().find(s => s.id === id);

  function liveBaseline(comp) {
    if (comp.id === 'brent-oil-price') {
      const brent = seriesById('intl-brent');
      const last = brent?.points?.at(-1), prev = brent?.points?.at(-2);
      if (last && prev) {
        const pct = (last.value / prev.value - 1) * 100;
        return '平台实测（intl-brent）：' + last.period + ' 布伦特原油现货月均价 ' + fmt(last.value, 2) + ' ' + brent.unit +
          '，较 ' + prev.period + '（' + fmt(prev.value, 2) + ' ' + brent.unit + '）' + (pct >= 0 ? '上升 ' : '回落 ') + fmt(Math.abs(pct), 1) + '%。';
      }
    }
    if (comp.id === 'cn-thermal-coal-price') {
      const coal = seriesById('cn-price-coal'), gz = seriesById('gd-guangzhou-port-coal');
      const cl = coal?.points?.at(-1), gl = gz?.points?.at(-1);
      if (cl && gl) {
        return '平台实测：全国山西优混流通价（' + cl.period + '）' + fmt(cl.value, 1) + ' 元/吨；广州港山西产 Q5500 库提价（' + gl.period + '）' + fmt(gl.value, 1) + ' 元/吨。';
      }
    }
    return comp.platformBaseline || '';
  }

  function metricBadge(m) {
    if (!m || !m.name) return '';
    const unit = m.unit ? ' ' + m.unit : '';
    const period = m.period ? '<small>· ' + esc(m.period) + '</small>' : '';
    return '<div class="vw-metric"><span>' + esc(m.name) + '</span><b>' + esc(m.value) + esc(unit) + '</b>' + period + '</div>';
  }

  function renderCard(v) {
    const src = v.source || {};
    const hasBilingual = Boolean(v.quoteZh);
    const quoteHtml = hasBilingual
      ? '<span class="vw-q-label">原文引语（中文转述与外文原句对照）</span><p class="vw-q-zh">「' + esc(v.quoteZh) + '」</p><p class="vw-q-en" lang="en">“' + esc(v.quote) + '”</p>'
      : '<span class="vw-q-label">原文连续引语</span><p class="vw-q-zh">「' + esc(v.quote) + '」</p>';
    return '<article class="vw-card" id="' + esc(v.id) + '" data-kind="' + esc(v.kind) + '">' +
      '<div class="vw-head"><div class="vw-who"><strong class="vw-speaker">' + esc(v.speaker) + '</strong>' +
      (v.speakerRole ? '<span class="vw-role">' + esc(v.speakerRole) + '</span>' : '') + '</div>' +
      '<div class="vw-meta">' +
      (v.theme ? '<span class="vw-tag is-theme">' + esc(v.theme) + '</span>' : '') +
      '<span class="vw-tag is-kind-' + esc(v.kind) + '">' + esc(KINDS[v.kind] || v.kind) + '</span>' +
      '<span class="vw-tag is-cat">' + esc(CATEGORIES[v.category] || v.category) + '</span>' +
      (v.topics || []).map(t => '<span class="vw-tag is-topic">' + esc(t) + '</span>').join('') +
      '<time datetime="' + esc(src.date || '') + '">' + esc(src.date || '') + '</time></div></div>' +
      '<h3>' + esc(v.judgement) + '</h3>' +
      metricBadge(v.metric) +
      '<div class="vw-quote">' + quoteHtml + '</div>' +
      '<footer class="vw-foot"><a href="' + esc(src.url || '#') + '" target="_blank" rel="noopener noreferrer">出处：' +
      esc(src.title || src.publisher || '查看原文') + (src.publisher ? '（' + esc(src.publisher) + '）' : '') + ' ↗</a>' +
      (v.relay ? '<span class="vw-relay">转述媒体：' + esc(v.relay) + '</span>' : '') + '</footer></article>';
  }

  function renderLatest(mount, focus) {
    const data = store();
    const items = (data.views || []).map(v => ({
      ...v,
      _search: clean([
        v.speaker, v.speakerRole, v.relay, v.theme, CATEGORIES[v.category], KINDS[v.kind],
        ...(v.topics || []), v.judgement, v.quote, v.quoteZh,
        v.metric?.name, v.metric?.value, v.metric?.period,
        v.source?.title, v.source?.publisher, v.source?.date,
      ].join(' ')),
    }));

    let theme = '';
    let catScope = '';
    let topic = '';
    let kind = '';
    let onlyMetric = false;
    let query = '';
    let shown = PAGE;
    let targetId = '';

    if (focus && focus !== 'reports' && focus !== 'compare') {
      let decoded = focus;
      try { decoded = decodeURIComponent(focus); } catch { decoded = focus; }
      if (decoded.startsWith('q-')) query = decoded.slice(2);
      else if (decoded.startsWith('theme-')) {
        const candidate = decoded.slice(6);
        if (THEMES.some(([t]) => t === candidate)) theme = candidate;
      } else if (items.some(v => v.id === decoded)) {
        targetId = decoded;
      }
    }

    const themeCounts = Object.fromEntries(THEMES.map(([t]) => [t, items.filter(v => v.theme === t).length]));

    mount.innerHTML = '<div class="vw">' +
      '<div class="vw-themes" role="group" aria-label="按五大研究维度筛选">' +
      '<button type="button" class="vw-theme-btn" data-theme="" aria-pressed="' + (theme === '') + '"><strong>全部研究维度</strong><span><span>全链条观点</span><b>' + items.length + '</b></span></button>' +
      THEMES.map(([t, desc]) => '<button type="button" class="vw-theme-btn" data-theme="' + esc(t) + '" aria-pressed="' + (theme === t) + '"><strong>' + esc(t) + '</strong><span><span>' + esc(desc) + '</span><b>' + (themeCounts[t] || 0) + '</b></span></button>').join('') +
      '</div>' +
      '<section class="vw-toolbar" aria-label="检索与筛选">' +
      '<div class="vw-search-row"><div class="vw-searchbox"><input id="vw-q" type="search" autocomplete="off" value="' + esc(query) + '" placeholder="检索发言人、机构、关键词或数值，例如 舒印彪、13.5万亿、算力、核电、碳排放双控、IEA"><span class="vw-count" id="vw-count" aria-live="polite"></span></div>' +
      '<button type="button" class="vw-reset" id="vw-reset" hidden>重置筛选</button></div>' +
      '<div class="vw-filter-row"><div class="vw-cats" role="group" aria-label="按发言主体筛选">' +
      [['', '全部主体'], ['cn', '国内主体'], ['intl', '国际主体'], ...Object.entries(CATEGORIES)].map(([k, label]) =>
        '<button type="button" data-cat="' + esc(k) + '" aria-pressed="' + (catScope === k) + '">' + esc(label) + '</button>'
      ).join('') +
      '</div><div class="vw-selects">' +
      '<select id="vw-topic" aria-label="按话题筛选"><option value="">全部话题</option>' + TOPICS.map(t => '<option value="' + esc(t) + '">' + esc(t) + '</option>').join('') + '</select>' +
      '<select id="vw-kind" aria-label="按观点类型筛选"><option value="">全部观点类型</option>' + Object.entries(KINDS).map(([k, l]) => '<option value="' + esc(k) + '">' + esc(l) + '</option>').join('') + '</select>' +
      '<label class="vw-metric-toggle"><input type="checkbox" id="vw-metric">仅看带量化指标</label>' +
      '</div></div></section>' +
      '<div class="vw-list" id="vw-list"></div></div>';

    const listEl = mount.querySelector('#vw-list');
    const countEl = mount.querySelector('#vw-count');
    const inputEl = mount.querySelector('#vw-q');
    const topicEl = mount.querySelector('#vw-topic');
    const kindEl = mount.querySelector('#vw-kind');
    const metricEl = mount.querySelector('#vw-metric');
    const resetEl = mount.querySelector('#vw-reset');

    function syncControls() {
      mount.querySelectorAll('[data-theme]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.theme === theme)));
      mount.querySelectorAll('[data-cat]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.cat === catScope)));
      resetEl.hidden = !(theme || catScope || topic || kind || onlyMetric || query.trim());
    }

    function draw() {
      syncControls();
      const terms = clean(query).trim().split(/\s+/).filter(Boolean);
      const filtered = items.filter(v => {
        if (theme && v.theme !== theme) return false;
        if (catScope === 'cn' && !String(v.category).startsWith('cn-')) return false;
        else if (catScope === 'intl' && !String(v.category).startsWith('intl-')) return false;
        else if (catScope && catScope !== 'cn' && catScope !== 'intl' && v.category !== catScope) return false;
        if (topic && !(v.topics || []).includes(topic)) return false;
        if (kind && v.kind !== kind) return false;
        if (onlyMetric && !v.metric) return false;
        if (terms.length && !terms.every(t => v._search.includes(t))) return false;
        return true;
      });

      if (targetId) {
        const idx = filtered.findIndex(v => v.id === targetId);
        if (idx >= shown) shown = idx + 5;
      }

      countEl.textContent = '显示 ' + Math.min(shown, filtered.length) + ' / ' + filtered.length + ' 条';
      if (!filtered.length) {
        listEl.innerHTML = '<div class="vw-empty">当前筛选条件下没有匹配的观点。请尝试放宽研究维度、主体分类或减少检索词。</div>';
        return;
      }
      listEl.innerHTML = filtered.slice(0, shown).map(renderCard).join('') +
        (filtered.length > shown
          ? '<button type="button" class="vw-more" data-more>加载更多观点（剩余 ' + (filtered.length - shown) + ' 条）</button>'
          : '');

      if (targetId) {
        const card = listEl.querySelector('#' + CSS.escape(targetId));
        targetId = '';
        if (card) {
          card.classList.add('hs-flash');
          requestAnimationFrame(() => card.scrollIntoView({block: 'center', behavior: 'smooth'}));
        }
      }
    }

    mount.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.theme !== undefined) { theme = b.dataset.theme; shown = PAGE; draw(); }
      else if (b.dataset.cat !== undefined) { catScope = b.dataset.cat; shown = PAGE; draw(); }
      else if (b.hasAttribute('data-more')) { shown += PAGE; draw(); }
      else if (b.id === 'vw-reset') {
        theme = ''; catScope = ''; topic = ''; kind = ''; onlyMetric = false; query = ''; shown = PAGE;
        inputEl.value = ''; topicEl.value = ''; kindEl.value = ''; metricEl.checked = false;
        draw();
      }
    });
    inputEl.addEventListener('input', () => { query = inputEl.value; shown = PAGE; draw(); });
    topicEl.addEventListener('change', () => { topic = topicEl.value; shown = PAGE; draw(); });
    kindEl.addEventListener('change', () => { kind = kindEl.value; shown = PAGE; draw(); });
    metricEl.addEventListener('change', () => { onlyMetric = metricEl.checked; shown = PAGE; draw(); });
    draw();
  }

  function renderReports(mount) {
    const reports = store().reports || [];
    let scope = 'all';
    let freq = 'all';

    mount.innerHTML = '<div class="vw"><div class="vw-chip-bar"><div class="vw-chip-group" role="group" aria-label="按机构地域筛选">' +
      [['all', '全部报告', reports.length],
       ['cn', '国内规划与报告', reports.filter(r => String(r.category).startsWith('cn-')).length],
       ['intl', '国际组织报告', reports.filter(r => String(r.category).startsWith('intl-')).length]
      ].map(([k, l, c]) => '<button type="button" data-scope="' + k + '" aria-pressed="' + (k === scope) + '">' + l + ' <small>' + c + '</small></button>').join('') +
      '</div><div class="vw-chip-group" role="group" aria-label="按发布周期筛选">' +
      [['all', '全部周期'], ['month', '月度'], ['quarter', '季度 / 年中'], ['year', '年度 / 五年规划']].map(([k, l]) =>
        '<button type="button" data-freq="' + k + '" aria-pressed="' + (k === freq) + '">' + l + '</button>'
      ).join('') +
      '</div></div><div class="vw-reports" id="vw-reports"></div></div>';

    const box = mount.querySelector('#vw-reports');
    const matchFreq = (f, key) => {
      if (key === 'all') return true;
      if (key === 'month') return f.includes('月');
      if (key === 'quarter') return f.includes('季') || f.includes('年中');
      return f.includes('年');
    };
    const orgKeyword = org => org.replace(/（.*?）|\(.*?\)/g, '').split('、')[0].trim();

    function draw() {
      mount.querySelectorAll('[data-scope]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.scope === scope)));
      mount.querySelectorAll('[data-freq]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.freq === freq)));
      const rows = reports.filter(r => {
        if (scope === 'cn' && !String(r.category).startsWith('cn-')) return false;
        if (scope === 'intl' && !String(r.category).startsWith('intl-')) return false;
        return matchFreq(r.frequency || '', freq);
      });
      box.innerHTML = rows.length ? rows.map(r => {
        const intl = String(r.category).startsWith('intl-');
        const kw = orgKeyword(r.organization || '');
        return '<article class="vw-report" data-intl="' + intl + '">' +
          '<div class="vw-rep-top"><span class="vw-rep-org">' + esc(r.organization) + '</span><span class="vw-rep-freq">' + esc(r.frequency) + '</span></div>' +
          '<h3><a href="' + esc(r.url) + '" target="_blank" rel="noopener noreferrer">' + esc(r.title) + '</a></h3>' +
          '<div class="vw-rep-dates"><span>最近一期：' + esc(r.latestEdition) + '（' + esc(r.latestDate) + '）</span>' +
          '<span class="vw-rep-next">预计下期：' + esc(r.nextExpected) + '</span></div>' +
          '<p>' + esc(r.coreJudgement) + '</p>' +
          '<div class="vw-rep-actions"><a href="' + esc(r.url) + '" target="_blank" rel="noopener noreferrer">阅读官方报告 / 解读原文 ↗</a>' +
          '<a class="vw-rep-filter" href="#views/q-' + encodeURIComponent(kw) + '">检索该机构观点 →</a></div></article>';
      }).join('') : '<div class="vw-empty">该周期下暂无登记报告。</div>';
    }

    mount.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.scope) { scope = b.dataset.scope; draw(); }
      if (b.dataset.freq) { freq = b.dataset.freq; draw(); }
    });
    draw();
  }

  function renderCompare(mount) {
    const comparisons = store().comparisons || [];
    let active = 'all';

    mount.innerHTML = '<div class="vw"><div class="vw-jump" role="group" aria-label="选择预测对照指标">' +
      '<button type="button" data-comp="all" aria-pressed="true">全部 ' + comparisons.length + ' 组指标对照</button>' +
      comparisons.map(c => '<button type="button" data-comp="' + esc(c.id) + '" aria-pressed="false">' + esc(c.indicator) + '</button>').join('') +
      '</div><div class="vw-comps" id="vw-comps"></div></div>';

    const box = mount.querySelector('#vw-comps');
    function draw() {
      mount.querySelectorAll('[data-comp]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.comp === active)));
      const list = active === 'all' ? comparisons : comparisons.filter(c => c.id === active);
      box.innerHTML = list.map(c => {
        const baseline = liveBaseline(c);
        return '<section class="vw-comp" id="comp-' + esc(c.id) + '">' +
          '<div class="vw-comp-head"><h2>' + esc(c.indicator) + '</h2><span class="vw-comp-period">' + esc(c.period) + '</span></div>' +
          '<div class="vw-baseline"><div><strong>平台实测与政策基准：</strong>' + esc(baseline.replace(/^平台实测(与政策)?基准：|^平台实测：/, '')) + '</div>' +
          (c.seriesRef ? '<a href="' + esc(c.seriesRef) + '">对照平台数据与工具 →</a>' : '') + '</div>' +
          '<div class="vw-tablewrap" role="region" aria-label="' + esc(c.indicator) + '多机构预测对照表" tabindex="0">' +
          '<table class="vw-table"><thead><tr><th scope="col">机构 / 规划 / 专家</th><th scope="col">发布日期</th><th scope="col">近期预测或现状（2026年）</th><th scope="col">中长期目标或预测（2027—2035/2060年）</th><th scope="col">核心依据与假设口径</th></tr></thead><tbody>' +
          (c.forecasts || []).map(f => '<tr><th scope="row">' + esc(f.institution) + '</th><td class="vw-date">' + esc(f.date) + '</td><td class="vw-num">' + esc(f.shortTerm || f.target2026 || '—') + '</td><td class="vw-num">' + esc(f.midLongTerm || f.target2027 || '—') + '</td><td class="vw-basis">' + esc(f.basis) + '</td></tr>').join('') +
          '</tbody></table></div></section>';
      }).join('');
    }

    mount.addEventListener('click', e => {
      const b = e.target.closest('[data-comp]');
      if (!b) return;
      active = b.dataset.comp;
      draw();
    });
    draw();
  }

  function page(focus) {
    const d = store();
    const views = d.views || [];
    const reports = d.reports || [];
    const comparisons = d.comparisons || [];

    if (focus === 'reports') {
      const cnCount = reports.filter(r => String(r.category).startsWith('cn-')).length;
      return {
        kicker: '观点 · 定期报告',
        title: '重点定期报告与五年规划',
        lead: '集中登记国内外能源电力权威机构定期报告与国家五年专项规划 ' + reports.length + ' 份，涵盖中电联季度供需报告、电规总院与国网能源院年度报告、国家能源局专项规划及 IEA、OPEC、EIA、Ember 旗舰报告，标明最近一期核心判断与下期预计发布时间。',
        facts: [['登记报告', reports.length, '份'], ['国内机构', cnCount, '份'], ['国际机构', reports.length - cnCount, '份']],
        run: renderReports,
      };
    }
    if (focus === 'compare') {
      return {
        kicker: '观点 · 预测对照',
        title: '多机构预测与实测对照',
        lead: '围绕全社会用电增速、算力与虚拟电厂新型负荷、54 亿千瓦发电装机结构、新型电力系统宏观路线图，以及全球石油平衡、布伦特油价与国内动力煤价 ' + comparisons.length + ' 组核心指标，将国内外机构预测与平台实测基准并列核对。',
        facts: [['对照指标', comparisons.length, '组'], ['覆盖周期', '2026–2060', ''], ['支撑观点', views.length, '条']],
        run: renderCompare,
      };
    }

    const latest = views[0];
    const metricCount = views.filter(v => v.metric).length;
    const latestSentence = latest
      ? '最新收录为 ' + dateLabel(latest.source?.date) + ' ' + esc(latest.speaker) + '关于“' + esc(latest.judgement.replace(/。$/, '')) + '”的研判。'
      : '';
    return {
      kicker: '观点 · 最新观点',
      title: '能源电力发展与供需观点',
      lead: '围绕宏观能源电力战略、电力需求与新型负荷、发电装机与电源结构、电力市场与体制机制、一次能源与燃料市场五大维度，收录明确发言主体的判断 ' + views.length + ' 条，每条均附经核对的一手连续原文引语（外文保留英文原句并附中文转述）。' + latestSentence,
      facts: [
        ['收录观点', views.length, '条'],
        ['研究维度', THEMES.length, '类'],
        ['量化预测', metricCount, '项'],
        ['最近更新', esc((d.updated || latest?.source?.date || '—').slice(5, 10))],
      ],
      run: m => renderLatest(m, focus),
    };
  }

  // Pick 3 representative latest views across distinct research themes for the homepage summary.
  function homeSection(viewsData) {
    const list = viewsData?.views || [];
    if (!list.length) return '';
    const buckets = [
      v => v.theme === '宏观能源电力战略' || v.theme === '电力需求与新型负荷',
      v => v.theme === '发电装机与电源结构' || v.theme === '电力市场与体制机制',
      v => v.theme === '一次能源与燃料市场',
    ];
    const picked = [];
    for (const match of buckets) {
      const found = list.find(v => match(v) && !picked.includes(v));
      if (found) picked.push(found);
    }
    for (const v of list) {
      if (picked.length >= 3) break;
      if (!picked.includes(v)) picked.push(v);
    }
    const cards = picked.map(v => {
      const q = v.quoteZh || v.quote || '';
      const shortQ = q.length > 68 ? q.slice(0, 67) + '…' : q;
      return '<a class="db-policy db-view" data-kind="' + esc(v.kind) + '" href="#views/' + encodeURIComponent(v.id) + '">' +
        '<div><span>' + esc(v.theme || CATEGORIES[v.category] || '各方观点') + ' · ' + esc(KINDS[v.kind] || '') + '</span><time>' + esc(v.source?.date || '') + '</time></div>' +
        '<div class="db-view-who">' + esc(v.speaker) + (v.speakerRole ? '<small>' + esc(v.speakerRole) + '</small>' : '') + '</div>' +
        '<h3>' + esc(v.judgement) + '</h3>' +
        '<blockquote>「' + esc(shortQ) + '」</blockquote>' +
        '<b>核对原文引语 <i>↗</i></b></a>';
    }).join('');
    return '<section class="db-views"><div class="section-head"><div><h2>各方观点</h2><p>官方机构、科研智库与专家围绕宏观战略、用电需求、装机演变与燃料市场的最新判断，均附原文引语。</p></div>' +
      '<div class="db-views-links"><a class="textlink" href="#views/reports">定期报告（' + (viewsData?.reports?.length || 0) + '） ↗</a>' +
      '<a class="textlink" href="#views/compare">预测对照（' + (viewsData?.comparisons?.length || 0) + '） ↗</a>' +
      '<a class="textlink" href="#views">全部 ' + list.length + ' 条观点 ↗</a></div></div>' +
      '<div class="db-policy-grid">' + cards + '</div></section>';
  }

  window.LabViews = {page, render: renderLatest, homeSection, CATEGORIES, KINDS, THEMES};
})();
