(() => {
  'use strict';
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const clean = v => String(v ?? '').normalize('NFKC').toLowerCase();
  const fmt = (v, d = 1) => Number(v).toLocaleString('zh-CN', {maximumFractionDigits: d});
  const dateLabel = d => /^\d{4}-\d{2}-\d{2}/.test(d || '') ? Number(d.slice(5, 7)) + '月' + Number(d.slice(8, 10)) + '日' : (d || '');

  const CATEGORIES = {
    'cn-official': '国内官方与行业组织',
    'cn-broker': '国内券商研究所',
    'cn-research': '国内研究机构与智库',
    'cn-media': '国内媒体与专家',
    'intl-org': '国际组织与定期报告',
    'intl-broker': '国际投行与市场机构',
    'intl-media': '国际智库与媒体',
  };
  const isBroker = cat => cat === 'cn-broker' || cat === 'intl-broker';
  const isCpnn = v => {
    const blob = [v.source?.publisher, v.relay, v.speaker, v.speakerRole, v.source?.url].filter(Boolean).join(' ');
    return /中国电力报|中国能源新闻网|中国电力新闻网|中能传媒|中能观察|cpnn\.com\.cn/i.test(blob);
  };
  const isZgnyb = v => {
    const blob = [v.source?.publisher, v.relay, v.speaker, v.speakerRole, v.source?.url].filter(Boolean).join(' ');
    return /中国能源报|paper\.people\.com\.cn\/zgnyb|cnenergynews\.cn/i.test(blob);
  };
  const isPress = v => isCpnn(v) || isZgnyb(v);
  const pressPaper = v => isCpnn(v) ? '中国电力报' : (isZgnyb(v) ? '中国能源报' : '');

  const KINDS = {
    forecast: '预测',
    assessment: '形势判断',
    risk: '风险提示',
    advice: '政策建议',
  };
  const THEMES = [
    ['宏观能源电力战略', '能源强国、碳排放双控、远期路线图'],
    ['算力电力与数字基建', 'AIDC用电、算电协同、800V/SST、液冷'],
    ['电力需求与终端电气化', '用电增速、充换电与重卡、V2G、虚拟电厂'],
    ['发电装机与电源结构', '风光核水煤装机、置信出力、小型堆'],
    ['电网投资与电力装备', '两网5万亿投资、特高压、变压器与燃机出海'],
    ['新能源产业链与氢储', '光伏反内卷、新型储能、固态电池、绿氢氨醇'],
    ['电力市场与电碳机制', '区域现货与长协电价、容量电价、绿电与碳市场'],
    ['一次能源与燃料市场', '原油与航道冲击、全球LNG、煤炭达峰与煤价'],
  ];
  const TOPICS = [
    '电力供需',
    '算力与AI用电',
    '电网与电力装备',
    '新能源与转型',
    '储能与氢能',
    '电力市场与价格',
    '电碳与绿证',
    '南方区域',
    '煤炭',
    '油气与地缘',
  ];
  const PAGE = 40;

  const store = () => window.LabIntelData?.views || {views: [], reports: [], comparisons: []};
  const allSeries = () => [
    ...(window.LabIntelData?.energy?.series || []),
    ...(window.LabIntelData?.provinces?.series || []),
  ];
  const seriesById = id => allSeries().find(s => s.id === id);

  function withViewsChunk(mount, fn) {
    if (!store()._isStub || !window.LabEnsureChunk) {
      fn(mount);
      return;
    }
    mount.innerHTML = '<div class="vw"><div class="vw-empty" role="status">正在按需加载各方观点、定期报告与多机构预测对照库…</div></div>';
    window.LabEnsureChunk('views').then(() => {
      if (!mount.isConnected) return;
      fn(mount);
    }).catch(() => {
      if (mount.isConnected) {
        mount.innerHTML = '<div class="vw"><div class="vw-empty">观点分包暂未加载，请刷新页面重试。</div></div>';
      }
    });
  }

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
    const paper = pressPaper(v);
    const catClass = isBroker(v.category) ? 'vw-tag is-cat is-cat-broker' : 'vw-tag is-cat';
    const quoteHtml = hasBilingual
      ? '<span class="vw-q-label">原文引语（中文转述与外文原句对照）</span><p class="vw-q-zh">「' + esc(v.quoteZh) + '」</p><p class="vw-q-en" lang="en">“' + esc(v.quote) + '”</p>'
      : '<span class="vw-q-label">原文连续引语</span><p class="vw-q-zh">「' + esc(v.quote) + '」</p>';
    return '<article class="vw-card" id="' + esc(v.id) + '" data-kind="' + esc(v.kind) + '"' + (paper ? ' data-press="' + esc(paper) + '"' : '') + '>' +
      '<div class="vw-head"><div class="vw-who"><strong class="vw-speaker">' + esc(v.speaker) + '</strong>' +
      (v.speakerRole ? '<span class="vw-role">' + esc(v.speakerRole) + '</span>' : '') + '</div>' +
      '<div class="vw-meta">' +
      (paper ? '<span class="vw-tag is-press">《' + esc(paper) + '》观点</span>' : '') +
      (v.theme ? '<span class="vw-tag is-theme">' + esc(v.theme) + '</span>' : '') +
      '<span class="vw-tag is-kind-' + esc(v.kind) + '">' + esc(KINDS[v.kind] || v.kind) + '</span>' +
      '<span class="' + catClass + '">' + esc(CATEGORIES[v.category] || v.category) + '</span>' +
      (v.topics || []).map(t => '<span class="vw-tag is-topic">' + esc(t) + '</span>').join('') +
      '<time datetime="' + esc(src.date || '') + '">' + esc(src.date || '') + '</time></div></div>' +
      '<h3>' + esc(v.judgement) + '</h3>' +
      metricBadge(v.metric) +
      '<div class="vw-quote">' + quoteHtml + '</div>' +
      '<footer class="vw-foot"><a href="' + esc(src.url || '#') + '" target="_blank" rel="noopener noreferrer">出处：' +
      esc(src.title || src.publisher || '查看原文') + (src.publisher ? '（' + esc(src.publisher) + '）' : '') + ' ↗</a>' +
      (v.relay ? '<span class="vw-relay">刊载/转述媒体：' + esc(v.relay) + '</span>' : '') + '</footer></article>';
  }

  function renderLatest(mount, focus) {
    const data = store();
    const items = (data.views || []).map(v => {
      const paper = pressPaper(v);
      const ym = /^\d{4}-\d{2}/.test(v.source?.date || '') ? v.source.date.slice(0, 7) : '';
      return {
        ...v,
        _paper: paper,
        _ym: ym,
        _search: clean([
          v.speaker, v.speakerRole, v.relay, paper, v.theme, CATEGORIES[v.category], KINDS[v.kind],
          isBroker(v.category) ? '券商 投行 研报 卖方' : '',
          paper ? '两报 行业报刊 评论 专栏 ' + paper : '',
          ...(v.topics || []), v.judgement, v.quote, v.quoteZh,
          v.metric?.name, v.metric?.value, v.metric?.period,
          v.source?.title, v.source?.publisher, v.source?.date,
        ].join(' ')),
      };
    });

    let theme = '';
    let catScope = '';
    let topic = '';
    let kind = '';
    let month = '';
    let onlyMetric = false;
    let query = '';
    let shown = PAGE;
    let targetId = '';

    if (focus && focus !== 'reports' && focus !== 'compare') {
      let decoded = focus;
      try { decoded = decodeURIComponent(focus); } catch { decoded = focus; }
      if (decoded === 'broker') catScope = 'broker';
      else if (decoded === 'press') catScope = 'press';
      else if (decoded === 'cpnn') catScope = 'cpnn';
      else if (decoded === 'zgnyb') catScope = 'zgnyb';
      else if (decoded.startsWith('q-')) query = decoded.slice(2);
      else if (decoded.startsWith('theme-')) {
        const candidate = decoded.slice(6);
        if (THEMES.some(([t]) => t === candidate)) theme = candidate;
      } else if (items.some(v => v.id === decoded)) {
        targetId = decoded;
      }
    }

    const themeCounts = Object.fromEntries(THEMES.map(([t]) => [t, items.filter(v => v.theme === t).length]));
    const brokerCount = items.filter(v => isBroker(v.category)).length;
    const cpnnCount = items.filter(isCpnn).length;
    const zgnybCount = items.filter(isZgnyb).length;
    const pressCount = items.filter(isPress).length;
    const allMonths = [...new Set(items.map(v => v._ym).filter(Boolean))].sort().reverse();
    const ymLabel = ym => ym.slice(0, 4) + '年' + Number(ym.slice(5, 7)) + '月';

    const catButtons = [
      ['', '全部主体', ''],
      ['press', '两报观点 · 电力报/能源报 (' + pressCount + ')', 'is-press-pill'],
      ['cpnn', '《中国电力报》 (' + cpnnCount + ')', 'is-press-subpill'],
      ['zgnyb', '《中国能源报》 (' + zgnybCount + ')', 'is-press-subpill'],
      ['broker', '券商与投行研报 (' + brokerCount + ')', 'is-broker-pill'],
      ['cn', '国内主体', ''],
      ['intl', '国际主体', ''],
      ...Object.entries(CATEGORIES).map(([k, label]) => [k, label, '']),
    ];

    mount.innerHTML = '<div class="vw">' +
      '<div class="vw-themes" role="group" aria-label="按八大研究维度筛选">' +
      '<button type="button" class="vw-theme-btn" data-theme="" aria-pressed="' + (theme === '') + '"><strong>全部研究维度</strong><span><span>能源电力与关联产业全链条</span><b>' + items.length + '</b></span></button>' +
      THEMES.map(([t, desc]) => '<button type="button" class="vw-theme-btn" data-theme="' + esc(t) + '" aria-pressed="' + (theme === t) + '"><strong>' + esc(t) + '</strong><span><span>' + esc(desc) + '</span><b>' + (themeCounts[t] || 0) + '</b></span></button>').join('') +
      '</div>' +
      '<section class="vw-toolbar" aria-label="检索与筛选">' +
      '<div class="vw-search-row"><div class="vw-searchbox"><input id="vw-q" type="search" autocomplete="off" value="' + esc(query) + '" placeholder="检索中国电力报、中国能源报、券商、专家或关键词，例如 中国电力报、中国能源报、算电协同、特高压、构网型储能、容量电价"><span class="vw-count" id="vw-count" aria-live="polite"></span></div>' +
      '<button type="button" class="vw-reset" id="vw-reset" hidden>重置筛选</button></div>' +
      '<div class="vw-filter-row"><div class="vw-cats" role="group" aria-label="按发言主体与权威报刊筛选">' +
      catButtons.map(([k, label, cls]) =>
        '<button type="button"' + (cls ? ' class="' + cls + '"' : '') + ' data-cat="' + esc(k) + '" aria-pressed="' + (catScope === k) + '">' + esc(label) + '</button>'
      ).join('') +
      '</div><div class="vw-selects">' +
      '<select id="vw-month" aria-label="按发布时间月份筛选"><option value="">全部月份</option>' + allMonths.map(ym => '<option value="' + esc(ym) + '">' + esc(ymLabel(ym)) + '</option>').join('') + '</select>' +
      '<select id="vw-topic" aria-label="按话题筛选"><option value="">全部话题</option>' + TOPICS.map(t => '<option value="' + esc(t) + '">' + esc(t) + '</option>').join('') + '</select>' +
      '<select id="vw-kind" aria-label="按观点类型筛选"><option value="">全部观点类型</option>' + Object.entries(KINDS).map(([k, l]) => '<option value="' + esc(k) + '">' + esc(l) + '</option>').join('') + '</select>' +
      '<label class="vw-metric-toggle"><input type="checkbox" id="vw-metric">仅看带量化指标</label>' +
      '</div></div></section>' +
      '<div class="vw-list" id="vw-list"></div></div>';

    const listEl = mount.querySelector('#vw-list');
    const countEl = mount.querySelector('#vw-count');
    const inputEl = mount.querySelector('#vw-q');
    const monthEl = mount.querySelector('#vw-month');
    const topicEl = mount.querySelector('#vw-topic');
    const kindEl = mount.querySelector('#vw-kind');
    const metricEl = mount.querySelector('#vw-metric');
    const resetEl = mount.querySelector('#vw-reset');

    function matchCat(v) {
      if (catScope === 'press') return isPress(v);
      if (catScope === 'cpnn') return isCpnn(v);
      if (catScope === 'zgnyb') return isZgnyb(v);
      if (catScope === 'broker') return isBroker(v.category);
      if (catScope === 'cn') return String(v.category).startsWith('cn-');
      if (catScope === 'intl') return String(v.category).startsWith('intl-');
      if (catScope) return v.category === catScope;
      return true;
    }

    function syncControls() {
      const scopedList = items.filter(v => matchCat(v) && (!month || v._ym === month));
      const catOnlyList = items.filter(matchCat);
      mount.querySelectorAll('[data-theme]').forEach(b => {
        const t = b.dataset.theme;
        b.setAttribute('aria-pressed', String(t === theme));
        const numEl = b.querySelector('b');
        if (numEl) numEl.textContent = String(t ? scopedList.filter(v => v.theme === t).length : scopedList.length);
      });
      Array.from(monthEl.options).forEach(opt => {
        if (!opt.value) {
          opt.textContent = '全部月份 (' + catOnlyList.length + ')';
        } else {
          const mc = catOnlyList.filter(v => v._ym === opt.value).length;
          opt.textContent = ymLabel(opt.value) + ' (' + mc + ')';
        }
      });
      mount.querySelectorAll('[data-cat]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.cat === catScope)));
      resetEl.hidden = !(theme || catScope || month || topic || kind || onlyMetric || query.trim());
    }

    function draw() {
      syncControls();
      const terms = clean(query).trim().split(/\s+/).filter(Boolean);
      const filtered = items.filter(v => {
        if (theme && v.theme !== theme) return false;
        if (!matchCat(v)) return false;
        if (month && v._ym !== month) return false;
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
        listEl.innerHTML = '<div class="vw-empty">当前筛选条件下没有匹配的观点。请尝试放宽研究维度、月份、主体分类或减少检索词。</div>';
        return;
      }
      listEl.innerHTML = filtered.slice(0, shown).map(renderCard).join('') +
        (filtered.length > shown
          ? '<button type="button" class="vw-more" data-more>加载更多观点（剩余 ' + (filtered.length - shown) + ' 条）</button>'
          : '');

      if (targetId) {
        const escId = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(targetId) : targetId.replace(/([^a-zA-Z0-9_-])/g, '\\$1');
        const card = listEl.querySelector('#' + escId);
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
        theme = ''; catScope = ''; month = ''; topic = ''; kind = ''; onlyMetric = false; query = ''; shown = PAGE;
        inputEl.value = ''; monthEl.value = ''; topicEl.value = ''; kindEl.value = ''; metricEl.checked = false;
        draw();
      }
    });
    inputEl.addEventListener('input', () => { query = inputEl.value; shown = PAGE; draw(); });
    monthEl.addEventListener('change', () => { month = monthEl.value; shown = PAGE; draw(); });
    topicEl.addEventListener('change', () => { topic = topicEl.value; shown = PAGE; draw(); });
    kindEl.addEventListener('change', () => { kind = kindEl.value; shown = PAGE; draw(); });
    metricEl.addEventListener('change', () => { onlyMetric = metricEl.checked; shown = PAGE; draw(); });
    draw();
  }

  function renderReports(mount) {
    const reports = store().reports || [];
    let scope = 'all';
    let freq = 'all';

    mount.innerHTML = '<div class="vw"><div class="vw-chip-bar"><div class="vw-chip-group" role="group" aria-label="按机构类型筛选">' +
      [['all', '全部报告', reports.length],
       ['broker', '券商与投行专题', reports.filter(r => isBroker(r.category)).length],
       ['cn', '国内机构与规划', reports.filter(r => String(r.category).startsWith('cn-')).length],
       ['intl', '国际组织与机构', reports.filter(r => String(r.category).startsWith('intl-')).length]
      ].map(([k, l, c]) => '<button type="button" data-scope="' + k + '" aria-pressed="' + (k === scope) + '">' + l + ' <small>' + c + '</small></button>').join('') +
      '</div><div class="vw-chip-group" role="group" aria-label="按发布周期筛选">' +
      [['all', '全部周期'], ['month', '月度'], ['quarter', '季度 / 半年度'], ['year', '年度 / 规划与白皮书']].map(([k, l]) =>
        '<button type="button" data-freq="' + k + '" aria-pressed="' + (k === freq) + '">' + l + '</button>'
      ).join('') +
      '</div></div><div class="vw-reports" id="vw-reports"></div></div>';

    const box = mount.querySelector('#vw-reports');
    const matchFreq = (f, key) => {
      if (key === 'all') return true;
      if (key === 'month') return f.includes('月');
      if (key === 'quarter') return f.includes('季') || f.includes('年中') || f.includes('半年');
      return f.includes('年') || f.includes('专题') || f.includes('不定期');
    };
    const orgKeyword = org => org.replace(/（.*?）|\(.*?\)/g, '').split(/[、/]/)[0].trim();

    function draw() {
      mount.querySelectorAll('[data-scope]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.scope === scope)));
      mount.querySelectorAll('[data-freq]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.freq === freq)));
      const rows = reports.filter(r => {
        if (scope === 'broker' && !isBroker(r.category)) return false;
        if (scope === 'cn' && !String(r.category).startsWith('cn-')) return false;
        if (scope === 'intl' && !String(r.category).startsWith('intl-')) return false;
        return matchFreq(r.frequency || '', freq);
      });
      box.innerHTML = rows.length ? rows.map(r => {
        const intl = String(r.category).startsWith('intl-');
        const broker = isBroker(r.category);
        const kw = orgKeyword(r.organization || '');
        return '<article class="vw-report" data-intl="' + intl + '" data-broker="' + broker + '">' +
          '<div class="vw-rep-top"><span class="vw-rep-org">' + esc(r.organization) + '</span><span class="vw-rep-freq">' + esc(r.frequency) + '</span></div>' +
          '<h3><a href="' + esc(r.url) + '" target="_blank" rel="noopener noreferrer">' + esc(r.title) + '</a></h3>' +
          '<div class="vw-rep-dates"><span>最近一期：' + esc(r.latestEdition) + '（' + esc(r.latestDate) + '）</span>' +
          '<span class="vw-rep-next">预计下期：' + esc(r.nextExpected) + '</span></div>' +
          '<p>' + esc(r.coreJudgement) + '</p>' +
          '<div class="vw-rep-actions"><a href="' + esc(r.url) + '" target="_blank" rel="noopener noreferrer">阅读官方报告 / 研报解读 ↗</a>' +
          '<a class="vw-rep-filter" href="#views/q-' + encodeURIComponent(kw) + '">检索该机构观点 →</a></div></article>';
      }).join('') : '<div class="vw-empty">该筛选条件下暂无登记报告。</div>';
    }

    mount.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.scope) { scope = b.dataset.scope; draw(); }
      if (b.dataset.freq) { freq = b.dataset.freq; draw(); }
    });
    draw();
  }

  function renderLegacyCompare(mount) {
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
          '<table class="vw-table"><thead><tr><th scope="col">机构 / 券商 / 规划</th><th scope="col">发布日期</th><th scope="col">近期预测或现状（2026年）</th><th scope="col">中长期目标或预测（2027—2035/2060年）</th><th scope="col">核心依据与假设口径</th></tr></thead><tbody>' +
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

  function renderCompare(mount) {
    if (window.LabBatch3Planning?.renderSplitForecastCompare) {
      window.LabBatch3Planning.renderSplitForecastCompare(mount, renderLegacyCompare);
      return;
    }
    renderLegacyCompare(mount);
  }

  function page(focus) {
    const d = store();
    const isStub = Boolean(d._isStub);
    const st = d.stats || {};
    const views = d.views || [];
    const reports = d.reports || [];
    const comparisons = d.comparisons || [];
    const totalCount = isStub ? (st.totalCount ?? views.length) : views.length;
    const brokerCount = isStub ? (st.brokerCount ?? 0) : views.filter(v => isBroker(v.category)).length;
    const pressViews = isStub ? [] : views.filter(isPress);
    const pressCount = isStub ? (st.pressCount ?? 0) : pressViews.length;
    const cpnnCount = isStub ? (st.cpnnCount ?? 0) : views.filter(isCpnn).length;
    const zgnybCount = isStub ? (st.zgnybCount ?? 0) : views.filter(isZgnyb).length;
    const reportsCount = isStub ? (st.reportsCount ?? 0) : reports.length;
    const reportsCnCount = isStub ? (st.reportsCnCount ?? 0) : reports.filter(r => String(r.category).startsWith('cn-')).length;
    const comparisonsCount = isStub ? (st.comparisonsCount ?? 0) : comparisons.length;

    if (focus === 'reports') {
      return {
        kicker: '观点 · 定期报告',
        title: '重点定期报告、五年规划与券商年度策略',
        lead: '集中登记国内外能源电力权威机构定期报告、国家五年专项规划及头部券商/投行专题策略 ' + reportsCount + ' 份，涵盖中电联、电规总院、国网能源院、CNESA、CPIA、头部券商研究所及 IEA、EIA、Ember、BNEF、Gartner 等代表性研判。',
        facts: [['登记报告', reportsCount, '份'], ['国内机构', reportsCnCount, '份'], ['国际机构', reportsCount - reportsCnCount, '份']],
        run: m => withViewsChunk(m, renderReports),
      };
    }
    if (focus === 'compare') {
      return {
        kicker: '观点 · 预测对照',
        title: '短期（今明两年）与中长期（2030/2035/2060）多机构预测对比',
        lead: '围绕全社会用电增速、全球与中国 AI 数据中心耗电、两网 5 万亿电网投资与电力设备出海、风光储氢与固态电池产业规模、电力市场电价与容量补偿、装机结构及油煤价格 ' + comparisonsCount + ' 组核心指标，将政府规划、头部券商、国际投行与平台实测基准同屏核对。',
        facts: [['对照指标', comparisonsCount, '组'], ['覆盖周期', '2026–2060', ''], ['支撑观点', totalCount, '条']],
        run: m => withViewsChunk(m, renderCompare),
      };
    }
    if (focus === 'press' || focus === 'cpnn' || focus === 'zgnyb') {
      const pressMonthsSize = isStub
        ? (st.pressMonthsCount ?? 0)
        : new Set(pressViews.map(v => (v.source?.date || '').slice(0, 7)).filter(m => /^2026-\d{2}$/.test(m))).size;
      const latestPressInfo = isStub
        ? st.latestPress
        : (pressViews[0] ? {date: pressViews[0].source?.date, paper: pressPaper(pressViews[0]), speaker: pressViews[0].speaker} : null);
      const latestPressNote = latestPressInfo
        ? '最新收录至 ' + dateLabel(latestPressInfo.date) + '《' + esc(latestPressInfo.paper) + '》刊载的 ' + esc(latestPressInfo.speaker) + ' 观点。'
        : '';
      return {
        kicker: '观点 · 行业权威两报（2026 全年专栏归档）',
        title: '《中国电力报》《中国能源报》观点与评论精选',
        lead: '系统归档 2026 年 1 月以来国家能源局主管《中国电力报》（中国能源新闻网“观点”“中能观察”“能源头条”专栏）与人民日报社主管《中国能源报》（数字报各期社评、“能聊能说”、能源革命、双碳·绿色、行业观察等版面）共 ' + pressCount + ' 条观点（《中国电力报》' + cpnnCount + ' 条、《中国能源报》' + zgnybCount + ' 条，覆盖 2026 年 ' + pressMonthsSize + ' 个月份），支持按月份与八大研究维度交叉检索，每周日凌晨（DeepSeek 谷段）统一巡检增量。' + latestPressNote,
        facts: [
          ['两报观点', pressCount, '条'],
          ['中国电力报', cpnnCount, '条'],
          ['中国能源报', zgnybCount, '条'],
          ['2026覆盖月份', pressMonthsSize, '个月'],
        ],
        run: m => withViewsChunk(m, host => renderLatest(host, focus)),
      };
    }

    const latestInfo = isStub
      ? st.latestView
      : (views[0] ? {date: views[0].source?.date, speaker: views[0].speaker, judgement: views[0].judgement} : null);
    const metricCount = isStub ? (st.metricCount ?? 0) : views.filter(v => v.metric).length;
    const latestSentence = latestInfo
      ? '最新收录为 ' + dateLabel(latestInfo.date) + ' ' + esc(latestInfo.speaker) + '关于“' + esc(String(latestInfo.judgement || '').replace(/。$/, '')) + '”的研判。'
      : '';
    return {
      kicker: '观点 · 最新观点',
      title: '能源电力与关联产业发展观点',
      lead: '围绕宏观战略、算力电力与数字基建、电力需求与终端电气化、发电装机、电网投资与装备出海、风光储氢产业链、电力市场与电碳机制、一次能源燃料八大维度，收录政府部门、行业组织、《中国电力报》《中国能源报》2026 年以来专栏与评论、国内外各大券商投行及科研智库判断 ' + totalCount + ' 条（其中两报观点 ' + pressCount + ' 条、券商与投行研报 ' + brokerCount + ' 条），均属单一机构或报刊原始判断存档（附一手连续原文引语）；若需查阅跨来源统计锚定综合提炼与交互图表，请前往 <a href="#trends">研究 · 现状与趋势综论 ↗</a>。' + latestSentence,
      facts: [
        ['收录观点', totalCount, '条'],
        ['电力报·能源报', pressCount, '条'],
        ['券商与投行', brokerCount, '条'],
        ['量化预测', metricCount, '项'],
      ],
      run: m => withViewsChunk(m, host => renderLatest(host, focus)),
    };
  }

  // Pick 3 representative latest views (flagship press commentary, brokerage AI/grid/power, and official/strategic) for homepage summary.
  function homeSection(viewsData) {
    const list = viewsData?.views || [];
    if (!list.length) return '';
    const isStub = Boolean(viewsData?._isStub);
    const st = viewsData?.stats || {};
    const totalCount = isStub ? (st.totalCount ?? list.length) : list.length;
    const brokerCount = isStub ? (st.brokerCount ?? list.filter(v => isBroker(v.category)).length) : list.filter(v => isBroker(v.category)).length;
    const pressCount = isStub ? (st.pressCount ?? list.filter(isPress).length) : list.filter(isPress).length;
    const compCount = isStub ? (st.comparisonsCount ?? 0) : (viewsData?.comparisons?.length || 0);
    const buckets = [
      v => isPress(v),
      v => isBroker(v.category) && (v.theme === '算力电力与数字基建' || v.theme === '电网投资与电力装备'),
      v => v.theme === '宏观能源电力战略' || v.theme === '电力需求与终端电气化' || v.theme === '电力市场与电碳机制',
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
      const paper = pressPaper(v);
      const badge = paper ? '《' + paper + '》 · ' + (v.theme || KINDS[v.kind] || '') : (v.theme || CATEGORIES[v.category] || '各方观点') + ' · ' + (KINDS[v.kind] || '');
      return '<a class="db-policy db-view" data-kind="' + esc(v.kind) + '" data-broker="' + isBroker(v.category) + '"' + (paper ? ' data-press="' + esc(paper) + '"' : '') + ' href="#views/' + encodeURIComponent(v.id) + '">' +
        '<div><span>' + esc(badge) + '</span><time>' + esc(v.source?.date || '') + '</time></div>' +
        '<div class="db-view-who">' + esc(v.speaker) + (v.speakerRole ? '<small>' + esc(v.speakerRole) + '</small>' : '') + '</div>' +
        '<h3>' + esc(v.judgement) + '</h3>' +
        '<blockquote>「' + esc(shortQ) + '」</blockquote>' +
        '<b>核对原文引语 <i>↗</i></b></a>';
    }).join('');
    return '<section class="db-views"><div class="section-head"><div><h2>各方观点</h2><p>官方部门、《中国电力报》《中国能源报》评论专栏、头部券商投行与科研智库围绕算力电力、电网装备、风光储氢、电力市场与能源战略的最新研判。</p></div>' +
      '<div class="db-views-links"><a class="textlink" href="#views/press">电力报·能源报（' + pressCount + '） ↗</a>' +
      '<a class="textlink" href="#views/broker">券商与投行研判（' + brokerCount + '） ↗</a>' +
      '<a class="textlink" href="#views/compare">多机构预测对照（' + compCount + '） ↗</a>' +
      '<a class="textlink" href="#trends">跨源现状趋势综论 ↗</a><a class="textlink" href="#views">全部 ' + totalCount + ' 条原始观点 ↗</a></div></div>' +
      '<div class="db-policy-grid">' + cards + '</div></section>';
  }

  window.LabViews = {page, render: renderLatest, homeSection, CATEGORIES, KINDS, THEMES, isPress};
})();
