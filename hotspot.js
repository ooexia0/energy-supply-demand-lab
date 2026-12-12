(() => {
  'use strict';
  const LAB = './assets/lab-series/points/';
  const GENERATION = './assets/public-data/generation.json';
  const DC_DATA = './assets/public-data/datacenter-load.json';
  const COLORS = ['#0b7d70', '#c27716', '#3f6e9e', '#8a6aa8'];
  const LNG_M3_PER_TONNE = 1380;
  const COAL_FACTOR = 7000 / 5500;
  const cache = new Map();

  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const fmt = (value, digits = 1) => Number(value).toLocaleString('zh-CN', {maximumFractionDigits: digits, minimumFractionDigits: digits});
  const fmtInt = value => Math.round(value).toLocaleString('zh-CN');
  const pct = value => (value >= 0 ? '+' : '−') + fmt(Math.abs(value), 1) + '%';
  const monthLabel = period => Number(period.slice(5, 7)) + '月';
  const dayLabel = date => date.length >= 10 ? date.slice(0, 4) + '年' + Number(date.slice(5, 7)) + '月' + Number(date.slice(8, 10)) + '日' : date;

  function parseCSV(text) {
    const rows = [];
    let row = [], field = '', quoted = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quoted) {
        if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
        else if (c === '"') quoted = false;
        else field += c;
      } else if (c === '"') quoted = true;
      else if (c === ',') { row.push(field); field = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(field); rows.push(row); row = []; field = '';
      } else field += c;
    }
    if (field || row.length) { row.push(field); rows.push(row); }
    return rows;
  }

  function load(src) {
    if (cache.has(src)) return cache.get(src);
    let request;
    if (src.startsWith('lab:')) {
      request = fetch(LAB + src.slice(4) + '.csv').then(response => {
        if (!response.ok) throw new Error('HTTP ' + response.status);
        return response.text();
      }).then(text => parseCSV(text.replace(/^\ufeff/, '')).slice(1)
        .filter(row => row[0] && row[1] !== '' && Number.isFinite(Number(row[1])))
        .map(row => ({date: row[0], value: Number(row[1])}))
        .sort((a, b) => a.date.localeCompare(b.date)));
    } else if (src.startsWith('dc:')) {
      const key = src.slice(3);
      request = fetch(DC_DATA).then(r => {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      }).then(dc => {
        if (key === 'ireland_share' || key === 'ireland_gwh') {
          const qMap = {Q1: '03', Q2: '06', Q3: '09', Q4: '12'};
          return (dc.irelandCSO?.quarters || []).map(q => ({
            date: q.quarter.slice(0, 4) + '-' + (qMap[q.quarter.slice(4)] || '12'),
            value: key === 'ireland_share' ? Number(q.sharePct) : Number(q.dcGWh),
          }));
        }
        if (key === 'apac_buildout') {
          return (dc.regionalBuildout?.markets || []).map(m => ({
            market: m.market.replace(/（.*）/, ''),
            fullMarket: m.market,
            op: Number(m.operationalMW || 0),
            pipe: Number((m.constructionMW || 0) + (m.plannedMW || 0)),
            total: Number(m.totalTrackedMW || 0),
            count: m.projectCount,
          })).sort((a, b) => b.total - a.total);
        }
        throw new Error('Unknown dc key ' + key);
      });
    } else {
      const id = src.slice(6);
      const data = window.LabIntelData || {};
      const series = [...(data.energy?.series || []), ...(data.provinces?.series || [])].find(s => s.id === id);
      request = series ? Promise.resolve(series.points.map(p => ({date: p.period, value: p.value})))
        : Promise.reject(new Error('Unknown series ' + id));
    }
    request = request.catch(error => { cache.delete(src); throw error; });
    cache.set(src, request);
    return request;
  }

  function monthly(points) {
    const sums = new Map();
    for (const {date, value} of points) {
      const key = date.slice(0, 7);
      const entry = sums.get(key) || [0, 0];
      entry[0] += value; entry[1] += 1;
      sums.set(key, entry);
    }
    return new Map([...sums].map(([key, [sum, n]]) => [key, sum / n]));
  }

  function refs(topic) {
    const order = new Map((topic.sources || []).map((source, i) => [source.id, i + 1]));
    return text => esc(text).replace(/\s*((?:\[[a-z0-9-]+\]\s*)+)([。，；：！？）、]?)/g, (_, grp, punct) => {
      let sups = '';
      for (const m of grp.matchAll(/\[([a-z0-9-]+)\]/g)) {
        const id = m[1];
        if (order.has(id)) {
          sups += '<sup class="hs-ref"><a href="#hotspot/' + esc(topic.id) + '" data-ref="' + esc(id) + '" title="查看参考资料 ' + order.get(id) + '">' + order.get(id) + '</a></sup>';
        }
      }
      return sups ? '<span class="hs-ref-grp">' + sups + (punct || '') + '</span>' : (punct || '');
    });
  }

  function niceTicks(min, max, count = 4) {
    if (min === max) { min -= 1; max += 1; }
    const raw = (max - min) / count;
    const power = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map(m => m * power).find(s => s >= raw) || raw;
    const start = Math.floor(min / step) * step;
    const ticks = [];
    for (let v = start; ticks.length < 12; v += step) {
      ticks.push(Number(v.toFixed(10)));
      if (v >= max - 1e-9) break;
    }
    return ticks;
  }

  function lineChart(spec, rows) {
    const periods = [...new Set(rows.flatMap(r => [...r.values.keys()]))].filter(p => !spec.from || p >= spec.from).sort();
    if (periods.length < 2) return '<p class="hs-chart-empty">数据不足，暂不能绘图。</p>';
    const W = 560, H = 252, L = 46, R = 58, T = 14, B = 30;
    const values = rows.flatMap(r => periods.map(p => r.values.get(p)).filter(Number.isFinite));
    const ticks = niceTicks(Math.min(...values), Math.max(...values));
    const y0 = ticks[0], y1 = ticks[ticks.length - 1];
    const x = i => L + i * (W - L - R) / (periods.length - 1);
    const y = v => T + (H - T - B) * (1 - (v - y0) / (y1 - y0));
    let out = '';
    for (const t of ticks) out += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(t) + '" y2="' + y(t) + '" class="hs-grid"/><text x="' + (L - 7) + '" y="' + (y(t) + 4) + '" text-anchor="end" class="hs-axis">' + fmt(t, t % 1 ? 1 : 0) + '</text>';
    const every = Math.max(1, Math.ceil(periods.length / 7));
    let shownYear = '';
    periods.forEach((p, i) => {
      if (i % every === 0 || i === periods.length - 1) {
        const year = p.slice(0, 4);
        out += '<text x="' + x(i) + '" y="' + (H - 9) + '" text-anchor="middle" class="hs-axis">' + (year !== shownYear ? year.slice(2) + '年' : '') + monthLabel(p) + '</text>';
        shownYear = year;
      }
    });
    if (spec.marker) {
      const i = periods.indexOf(spec.marker.after);
      if (i >= 0 && i < periods.length - 1) {
        const mx = x(i) + (x(i + 1) - x(i)) * 0.9;
        out += '<line x1="' + mx + '" x2="' + mx + '" y1="' + T + '" y2="' + (H - B) + '" class="hs-marker"/><text x="' + (mx + 5) + '" y="' + (T + 11) + '" class="hs-marker-label">' + esc(spec.marker.label) + '</text>';
      }
    }
    if (spec.index) out += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(100) + '" y2="' + y(100) + '" class="hs-base"/>';
    const ends = [];
    rows.forEach((row, n) => {
      const pts = periods.map((p, i) => [i, row.values.get(p)]).filter(([, v]) => Number.isFinite(v));
      if (!pts.length) return;
      const color = COLORS[n % COLORS.length];
      out += '<path d="' + pts.map(([i, v], k) => (k ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1)).join(' ') + '" fill="none" stroke="' + color + '" stroke-width="2.3" stroke-linejoin="round" stroke-linecap="round" class="hs-line"/>';
      for (const [i, v] of pts) out += '<circle cx="' + x(i).toFixed(1) + '" cy="' + y(v).toFixed(1) + '" r="7" fill="transparent"><title>' + esc(row.label) + ' ' + periods[i] + '：' + fmt(v, 1) + '</title></circle>';
      const [li, lv] = pts[pts.length - 1];
      out += '<circle cx="' + x(li) + '" cy="' + y(lv) + '" r="3.4" fill="#fff" stroke="' + color + '" stroke-width="2"/>';
      ends.push({x: x(li) + 7, y: y(lv) + 4, color, text: fmt(lv, lv >= 1000 ? 0 : 1)});
    });
    ends.sort((a, b) => a.y - b.y);
    for (let k = 1; k < ends.length; k++) if (ends[k].y - ends[k - 1].y < 13) ends[k].y = ends[k - 1].y + 13;
    for (const e of ends) out += '<text x="' + e.x + '" y="' + e.y.toFixed(1) + '" class="hs-end" fill="' + e.color + '">' + e.text + '</text>';
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(spec.title) + '">' + out + '</svg>';
  }

  function yoyChart(spec, row) {
    const [prev, curr] = spec.years;
    const months = [];
    for (let m = 1; m <= 12; m++) {
      const key = String(m).padStart(2, '0');
      const a = row.values.get(prev + '-' + key), b = row.values.get(curr + '-' + key);
      if (Number.isFinite(b)) months.push({m, a, b});
    }
    if (!months.length) return '<p class="hs-chart-empty">数据不足，暂不能绘图。</p>';
    const W = 560, H = 252, L = 46, R = 10, T = 26, B = 30;
    const ticks = niceTicks(0, Math.max(...months.flatMap(d => [d.a || 0, d.b])));
    const y1 = ticks[ticks.length - 1];
    const band = (W - L - R) / months.length, bar = Math.min(15, band * 0.32);
    const y = v => T + (H - T - B) * (1 - v / y1);
    let out = '';
    for (const t of ticks) out += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(t) + '" y2="' + y(t) + '" class="hs-grid"/><text x="' + (L - 7) + '" y="' + (y(t) + 4) + '" text-anchor="end" class="hs-axis">' + fmtInt(t) + '</text>';
    months.forEach((d, i) => {
      const cx = L + band * (i + 0.5);
      if (Number.isFinite(d.a)) out += '<rect x="' + (cx - bar - 1) + '" y="' + y(d.a) + '" width="' + bar + '" height="' + (y(0) - y(d.a)) + '" rx="1.5" class="hs-bar-prev"><title>' + prev + '年' + d.m + '月：' + fmt(d.a, 1) + ' ' + esc(spec.unit) + '</title></rect>';
      out += '<rect x="' + (cx + 1) + '" y="' + y(d.b) + '" width="' + bar + '" height="' + (y(0) - y(d.b)) + '" rx="1.5" class="hs-bar-curr"><title>' + curr + '年' + d.m + '月：' + fmt(d.b, 1) + ' ' + esc(spec.unit) + '</title></rect>';
      if (Number.isFinite(d.a) && d.a) {
        const change = (d.b / d.a - 1) * 100;
        const rounded = Math.round(Math.abs(change));
        out += '<text x="' + cx + '" y="' + (Math.min(y(d.a), y(d.b)) - 6) + '" text-anchor="middle" class="hs-yoy ' + (change < 0 ? 'down' : 'up') + '">' + (rounded === 0 ? '0%' : (change < 0 ? '−' : '+') + rounded + '%') + '</text>';
      }
      out += '<text x="' + cx + '" y="' + (H - 9) + '" text-anchor="middle" class="hs-axis">' + d.m + '月</text>';
    });
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(spec.title) + '">' + out + '</svg>';
  }

  function barChart(items) {
    if (!items || !items.length) return '<p class="hs-chart-empty">数据不足，暂不能绘图。</p>';
    const W = 560, rowH = 31, L = 112, R = 64, T = 10, B = 18;
    const H = T + B + items.length * rowH;
    const maxV = Math.max(...items.map(d => d.total)) * 1.05 || 1;
    const scale = v => (v / maxV) * (W - L - R);
    let out = '';
    items.forEach((d, i) => {
      const y = T + i * rowH;
      const wOp = scale(d.op), wPipe = scale(d.pipe);
      out += '<text x="' + (L - 8) + '" y="' + (y + 18) + '" text-anchor="end" class="hs-axis" style="font-weight:600;fill:#1b3f36">' + esc(d.market) + '</text>';
      out += '<rect x="' + L + '" y="' + (y + 5) + '" width="' + Math.max(1.5, wOp).toFixed(1) + '" height="16" rx="2" fill="#0b7d70"><title>' + esc(d.fullMarket) + ' 已投运：' + fmtInt(d.op) + ' MW（共 ' + d.count + ' 个项目）</title></rect>';
      out += '<rect x="' + (L + wOp).toFixed(1) + '" y="' + (y + 5) + '" width="' + Math.max(0, wPipe).toFixed(1) + '" height="16" rx="2" fill="#d99b43" opacity="0.88"><title>' + esc(d.fullMarket) + ' 在建与规划扩容：' + fmtInt(d.pipe) + ' MW</title></rect>';
      out += '<text x="' + (L + wOp + wPipe + 6).toFixed(1) + '" y="' + (y + 17) + '" class="hs-axis" style="font-weight:600;fill:#183d34">' + fmtInt(d.total) + '</text>';
    });
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="亚太算力市场容量对比">' + out + '</svg>';
  }

  async function drawChart(figure, spec) {
    const host = figure.querySelector('.hs-plot');
    try {
      if (spec.type === 'bar') {
        const items = await load(spec.series[0].src);
        host.innerHTML = barChart(items);
        return;
      }
      const rows = await Promise.all(spec.series.map(async s => {
        const rawPts = s.src === 'inline' ? (s.points || []) : await load(s.src);
        const values = monthly(rawPts);
        if (spec.index) {
          const base = values.get(spec.index);
          for (const [k, v] of values) values.set(k, v / base * 100);
        }
        return {label: s.label, values};
      }));
      host.innerHTML = spec.type === 'yoy' ? yoyChart(spec, rows[0]) : lineChart(spec, rows);
    } catch (error) {
      host.innerHTML = '<p class="hs-chart-empty">数据暂时无法读取（' + esc(error.message) + '）。打包后的网页可正常显示。</p>';
    }
  }

  function legend(spec) {
    if (spec.type === 'yoy') return '<span><i class="sw prev"></i>' + spec.years[0] + '年</span><span><i class="sw curr"></i>' + spec.years[1] + '年（标注为同比）</span>';
    if (spec.type === 'bar') return '<span><i class="sw" style="background:#0b7d70"></i>已投运容量（MW）</span><span><i class="sw" style="background:#d99b43"></i>在建与规划扩容（MW）</span>';
    return spec.series.map((s, i) => '<span><i class="sw" style="background:' + COLORS[i % COLORS.length] + '"></i>' + esc(s.label) + '</span>').join('');
  }

  function chartCard(spec) {
    const isDc = spec.series.some(s => s.src === 'inline' || s.src.startsWith('dc:'));
    const codes = spec.series.map(s => s.src.replace(/^(lab|intel|dc):/, '')).join('、');
    const tail = spec.tailHref
      ? ' <a href="' + esc(spec.tailHref) + '">' + esc(spec.tailLabel || '查看关联实测专区 →') + '</a>'
      : isDc
      ? ' <a href="#load/dc">查看数据中心负荷专区 →</a>'
      : ' 数据：本平台历史观测 ' + esc(codes) + '。<a href="#resources/observations">查看原始序列</a>';
    return '<figure class="hs-chart" data-chart="' + esc(spec.id) + '"><figcaption><strong>' + esc(spec.title) + '</strong><span>' + esc(spec.unit) + '</span></figcaption><div class="hs-legend">' + legend(spec) + '</div><div class="hs-plot"><div class="hs-loading">正在读取数据…</div></div><p class="hs-chart-note">' + esc(spec.note || '') + tail + '</p></figure>';
  }

  function digestItems(items, topics) {
    return items.map(item => {
      const related = item.hotspot && topics.find(t => t.id === item.hotspot);
      return '<article class="hs-news"><div class="hs-chips">' + (item.topics || []).map(t => '<span>' + esc(t) + '</span>').join('') + '</div><h3>' + esc(item.title) + '</h3><p>' + esc(item.summary) + '</p><div class="hs-news-src">' +
        item.sources.map(s => '<a href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(s.publisher) + ' · ' + esc(s.date) + ' ↗</a>').join('') +
        (related ? '<a class="hs-news-topic" href="#hotspot/' + esc(related.id) + '">相关专题：' + esc(related.short || related.title) + ' →</a>' : '') + '</div></article>';
    }).join('');
  }

  function digestDays(days, topics) {
    return days.map(day => '<section class="hs-day"><header><time datetime="' + esc(day.date) + '">' + dayLabel(day.date) + '</time><span>' + esc(day.process || '') + '</span></header>' + digestItems(day.items, topics) + '</section>').join('');
  }

  function renderIndex(mount, data) {
    const topics = data.hotspots?.topics || [];
    const dailyOv = data.hotspots?.dailyOverview || null;
    const days = data.digest?.days || [];
    const totalDays = data.digest?.stats?.totalDays || days.length;
    const totalItems = data.digest?.stats?.totalItems || days.reduce((n, d) => n + (d.items?.length || 0), 0);
    const covPctHome = data.digest?.stats?.coveragePct2026 || Math.round(totalDays / 344 * 100);
    const latest = days[0];
    const pulseBar = (dailyOv && dailyOv.brief)
      ? '<div class="gov-hotspot-pulse"><span>当日供需热点总览 · ' + esc(dayLabel(dailyOv.date || '')) + '（每日 05:30 谷段自动更新）</span><p>' + esc(dailyOv.brief) + '</p></div>'
      : '';
    mount.innerHTML = '<section class="hs" aria-label="热点研判"><header class="hs-mast"><div class="hs-mastcopy"><div class="hs-kicker">热点研判 · 每日 05:30 谷段自动化更新</div><h1>热点研判与 2026 年精选动态归档</h1><p>针对正在发生的能源事件，结合权威公开报道、平台实测数据与情景测算工具，判断其对国际和国内能源电力供需的影响；热点总览与精选动态于每日清晨 DeepSeek 谷段定时采集提炼，经一手原发出处核验自动入库并纳入每周人工抽查。</p></div>' +
      (latest ? '<a class="hs-cover" href="#hotspot/daily"><span class="hs-coverlabel">2026 年精选动态 · ' + totalItems + ' 条（覆盖 ' + totalDays + ' 天 · 占年初至今 ' + covPctHome + '%）</span><strong>' + dayLabel(latest.date) + ' · 最新 ' + latest.items.length + ' 条</strong><span>' + esc(latest.items[0].title) + '</span><em>浏览与按月检索全部精选动态 →</em></a>' : '') + '</header>' +
      pulseBar +
      '<h2 class="hs-h2">深度专题研判</h2><div class="hs-topics">' + topics.map(t => '<a class="hs-topic" href="#hotspot/' + esc(t.id) + '"><span class="hs-topic-kicker">' + esc(t.kicker) + '</span><strong>' + esc(t.title) + '</strong><p>' + esc(t.dek) + '</p><span class="hs-topic-meta"><em>' + esc(t.status) + '</em>专题更新于 ' + esc(t.updated) + (t.latestLinkedDate ? ' · 最新关联动态 ' + esc(t.latestLinkedDate) : '') + '<b>' + (t.tags || []).map(esc).join(' · ') + '</b></span></a>').join('') + '</div>' +
      '<div class="hs-h2row"><h2 class="hs-h2">近期精选动态</h2><a href="#hotspot/daily">查看 2026 年精选动态（' + totalItems + ' 条，覆盖 ' + totalDays + ' 天） →</a></div><p class="hs-sub">每日 05:30（DeepSeek 谷段时段）从国家发改委、国家能源局、国家统计局、中国电力报、中国能源报、IEA、EIA、Ember 等一手渠道自动采集，拦截二次转载门户并经原文核验后入库。</p>' +
      (days.length ? digestDays(days.slice(0, 3), topics) : '<p class="hs-sub">暂无已发布的动态。</p>') + '</section>';
  }

  function renderDailyInteractive(mount, data) {
    const topics = data.hotspots?.topics || [];
    const allDays = data.digest?.days || [];
    const months = [...new Set(allDays.map(d => d.date.slice(0, 7)))].sort().reverse();
    const topicCounts = new Map();
    let totalItems = 0;
    for (const d of allDays) {
      for (const it of (d.items || [])) {
        totalItems++;
        for (const tp of (it.topics || [])) {
          topicCounts.set(tp, (topicCounts.get(tp) || 0) + 1);
        }
      }
    }
    const topTopics = [...topicCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(x => x[0]);

    const state = {
      month: 'ALL',
      topic: 'ALL',
      q: '',
      limitDays: 25
    };

    const dates2026 = allDays.map(d => d.date).filter(dt => dt && dt.startsWith('2026-')).sort();
    const calSpanDays = dates2026.length
      ? Math.max(1, Math.round((new Date(dates2026.at(-1) + 'T00:00:00Z') - new Date('2026-01-01T00:00:00Z')) / 86400000) + 1)
      : 365;
    const covPct = dates2026.length ? Math.round(dates2026.length / calSpanDays * 100) : 0;

    mount.innerHTML =
      '<section class="hs" aria-label="2026年精选动态归档">' +
        '<nav class="hs-crumb"><a href="#hotspot">热点研判</a><span>/</span>2026 年精选动态归档</nav>' +
        '<header class="section-intro">' +
          '<h1>2026 年精选动态归档（' + totalItems + ' 条 · 覆盖 ' + allDays.length + ' 天）</h1>' +
          '<p>聚焦国家能源电力重要政策印发、月度统计快报发布、国际权威机构旗舰报告与重大供需事件开展精选摘编，每条均附一手出处链接（非逐日无差别流水账；当前有记录天数覆盖 2026 年初至今 ' + calSpanDays + ' 天的 ' + covPct + '%）。</p>' +
        '</header>' +
        '<div class="gov-digest-toolbar">' +
          '<div class="gov-digest-stats">' +
            '<span>精选收录条数：<strong>' + totalItems + '</strong> 条</span>' +
            '<span>有记录天数：<strong>' + allDays.length + '</strong> 天（占年初至今 ' + calSpanDays + ' 天的 <strong>' + covPct + '%</strong>）</span>' +
            '<span>月份范围：<strong>' + (months.at(-1) || '2026-01') + ' 至 ' + (months[0] || '2026-12') + '</strong></span>' +
          '</div>' +
          '<div class="gov-digest-search-row">' +
            '<input type="search" class="gov-digest-input" data-dg-q placeholder="输入关键词检索标题、摘要或来源机构（如：用电量、算力、煤电、LNG、EIA、现货）…" aria-label="检索每日动态">' +
          '</div>' +
          '<div class="gov-digest-pills" data-dg-months></div>' +
          '<div class="gov-digest-pills" data-dg-topics></div>' +
        '</div>' +
        '<div data-dg-results></div>' +
      '</section>';

    const qInput = mount.querySelector('[data-dg-q]');
    const monthsHost = mount.querySelector('[data-dg-months]');
    const topicsHost = mount.querySelector('[data-dg-topics]');
    const resultsHost = mount.querySelector('[data-dg-results]');

    function drawResults() {
      monthsHost.innerHTML = '<span class="gov-pill-label">按月回溯：</span>' +
        [['ALL', '全部月份 (' + allDays.length + '日)'], ...months.map(m => [m, m.slice(0, 4) + '年' + Number(m.slice(5)) + '月'])].map(([val, lbl]) =>
          '<button type="button" class="gov-filter-pill" data-m="' + esc(val) + '" aria-pressed="' + (state.month === val) + '">' + esc(lbl) + '</button>'
        ).join('');

      topicsHost.innerHTML = '<span class="gov-pill-label">主题筛选：</span>' +
        [['ALL', '全部主题'], ...topTopics.map(t => [t, t + ' (' + topicCounts.get(t) + ')'])].map(([val, lbl]) =>
          '<button type="button" class="gov-filter-pill" data-tp="' + esc(val) + '" aria-pressed="' + (state.topic === val) + '">' + esc(lbl) + '</button>'
        ).join('');

      const kw = state.q.trim().toLowerCase();
      const filteredDays = [];
      let matchedItemCount = 0;

      for (const d of allDays) {
        if (state.month !== 'ALL' && !d.date.startsWith(state.month)) continue;
        const items = (d.items || []).filter(it => {
          if (state.topic !== 'ALL' && !(it.topics || []).includes(state.topic)) return false;
          if (kw) {
            const hay = [it.title, it.summary, ...(it.topics || []), ...(it.sources || []).map(s => s.publisher + ' ' + s.title)].join(' ').toLowerCase();
            if (!hay.includes(kw)) return false;
          }
          return true;
        });
        if (items.length) {
          matchedItemCount += items.length;
          filteredDays.push({...d, items});
        }
      }

      if (!filteredDays.length) {
        resultsHost.innerHTML = '<p class="hs-sub" style="padding:1.2rem 0">当前筛选条件下暂无匹配动态，请切换月份或清空关键词。</p>';
        return;
      }

      const visibleDays = filteredDays.slice(0, state.limitDays);
      const moreCount = filteredDays.length - visibleDays.length;
      resultsHost.innerHTML =
        '<p class="gov-digest-match">当前匹配 <strong>' + filteredDays.length + '</strong> 个发布日、共 <strong>' + matchedItemCount + '</strong> 条动态' +
        (moreCount > 0 ? '（当前显示前 ' + visibleDays.length + ' 日）' : '') + '：</p>' +
        digestDays(visibleDays, topics) +
        (moreCount > 0 ? '<div class="gov-digest-more"><button type="button" class="s2-btn" data-dg-more>展开剩余 ' + moreCount + ' 个发布日归档 ↓</button></div>' : '');
    }

    qInput.addEventListener('input', () => {
      state.q = qInput.value;
      state.limitDays = 30;
      drawResults();
    });
    mount.addEventListener('click', e => {
      const mBtn = e.target.closest('[data-m]');
      if (mBtn) {
        state.month = mBtn.dataset.m;
        state.limitDays = state.month === 'ALL' ? 25 : 60;
        drawResults();
        return;
      }
      const tBtn = e.target.closest('[data-tp]');
      if (tBtn) {
        state.topic = tBtn.dataset.tp;
        state.limitDays = 40;
        drawResults();
        return;
      }
      const moreBtn = e.target.closest('[data-dg-more]');
      if (moreBtn) {
        state.limitDays += 90;
        drawResults();
      }
    });

    drawResults();
  }

  function renderDaily(mount, data) {
    if (data.digest?._isStub && window.LabEnsureChunk) {
      renderDailyInteractive(mount, data);
      window.LabEnsureChunk('digest').then(() => {
        if (!mount.isConnected) return;
        renderDailyInteractive(mount, window.LabIntelData || data);
      }).catch(() => {});
      return;
    }
    renderDailyInteractive(mount, data);
  }

  function stat(label, value, note) {
    return '<div class="hs-stat"><span>' + label + '</span><strong>' + value + '</strong><em>' + note + '</em></div>';
  }

  async function fillStats(host, topicId) {
    if (!host) return;
    const topics = window.LabIntelData?.hotspots?.topics || [];
    const topic = (topicId && topics.find(t => t.id === topicId)) || (!topicId && topics[0]) || null;
    if (topic && Array.isArray(topic.stats) && topic.stats.length) {
      host.innerHTML = topic.stats.map(s => stat(esc(s.label), esc(s.value) + (s.unit ? '<small>' + esc(s.unit) + '</small>' : ''), esc(s.note))).join('');
      return;
    }
    const tasks = [
      load('lab:S5111905').then(p => { const l = p[p.length - 1]; return stat('布伦特原油现货', fmt(l.value, 1) + '<small>美元/桶</small>', dayLabel(l.date) + '，Wind S5111905'); }),
      load('lab:S5122457').then(p => { const l = p[p.length - 1]; const base = monthly(p).get('2026-02'); return stat('广州 LNG 到货价', fmtInt(l.value) + '<small>元/吨</small>', dayLabel(l.date) + '，较2月均值 ' + pct((l.value / base - 1) * 100)); }),
      load('lab:S0027235').then(p => {
        const m = monthly(p); const last = p[p.length - 1].date.slice(0, 7); const year = Number(last.slice(0, 4)); const upto = Number(last.slice(5, 7));
        let a = 0, b = 0;
        for (let i = 1; i <= upto; i++) { const k = String(i).padStart(2, '0'); a += m.get((year - 1) + '-' + k) || 0; b += m.get(year + '-' + k) || 0; }
        return stat('原油进口累计同比', pct((b / a - 1) * 100), year + '年1—' + upto + '月，Wind S0027235');
      })
    ];
    const results = await Promise.allSettled(tasks);
    host.innerHTML = results.map(r => r.status === 'fulfilled' ? r.value : '').join('') || '<p class="hs-chart-empty">数据暂时无法读取。</p>';
  }

  function renderTopic(mount, data, topic) {
    const r = refs(topic);
    const days = (data.digest?.days || []).map(d => ({...d, items: d.items.filter(i => i.hotspot === topic.id)})).filter(d => d.items.length).slice(0, 3);
    mount.innerHTML = '<article class="hs hs-article" aria-label="' + esc(topic.title) + '"><nav class="hs-crumb"><a href="#hotspot">热点研判</a><span>/</span>' + esc(topic.short || topic.title) + '</nav>' +
      '<header class="hs-mast hs-mast-topic"><div class="hs-mastcopy"><div class="hs-kicker">' + esc(topic.kicker) + '</div><h1>' + esc(topic.title) + '</h1><p>' + esc(topic.dek) + '</p><div class="hs-meta"><span class="hs-status">' + esc(topic.status) + '</span><span>更新于 ' + esc(topic.updated) + '</span><span>' + topic.sources.length + ' 项参考资料</span></div></div><div class="hs-stats" aria-live="polite"><div class="hs-loading">正在读取最新数据…</div></div></header>' +
      '<section class="hs-block"><h2 class="hs-h2">核心判断</h2><div class="hs-judgments">' + topic.judgments.map((j, i) => '<div class="hs-judgment"><span class="hs-num">' + String(i + 1).padStart(2, '0') + '</span><h3>' + esc(j.head) + '</h3><p>' + r(j.body) + '</p></div>').join('') + '</div></section>' +
      '<section class="hs-block"><h2 class="hs-h2">' + esc(topic.chainTitle || (topic.id === 'aidc-power-2026' ? '算力建设如何传导至电力供需' : '冲击如何传到电力系统')) + '</h2><ol class="hs-chain">' + topic.chain.map(c => '<li><strong>' + esc(c.stage) + '</strong><p>' + r(c.text) + '</p></li>').join('') + '</ol></section>' +
      (topic.id === 'aidc-power-2026' ? '<section class="hs-block" class="hs-workbench-banner"><div style="display:flex;justify-content:space-between;align-items:center;gap:0.8rem;flex-wrap:wrap"><div><strong>【交互预测与国际对标工作台】</strong> 推演中、美、日、欧 2028 · 2030 · 2035 · 2040 四水平年算力耗电、液冷 PUE 演进与并网约束，并同图比对 IEA、DOE/LBNL、OCCTO、欧盟 JRC 等 19 套权威预测。</div><div style="display:flex;gap:0.5rem;flex-wrap:wrap"><a href="#tools/aidc-forecast" class="s2-btn">进入中美日欧算力预测工作台 ↗</a><a href="#briefs/SPECIAL-AIDC-2028-2040" class="s2-btn is-ghost">审阅白底 A4 对标研究专报 ↗</a></div></div></section>' : '') + '<section class="hs-block"><h2 class="hs-h2">数据观察</h2><div class="hs-charts">' + topic.charts.map(chartCard).join('') + '</div></section>' +
      (topic.model?.type ? '<section class="hs-block" id="hs-tool"><h2 class="hs-h2">情景测算：' + esc(topic.model.title) + '</h2><div class="hs-tool"><div class="hs-loading">正在初始化测算参数…</div></div></section>' : '') +
      '<div class="hs-two"><section class="hs-block"><h2 class="hs-h2">局势脉络</h2><ol class="hs-timeline">' + topic.timeline.map(e => '<li><time>' + esc(e.date) + '</time><p>' + esc(e.text) + e.src.map(id => r('[' + id + ']')).join('') + '</p></li>').join('') + '</ol></section>' +
      '<div><section class="hs-block">' + (topic.sections || []).map(s => '<h2 class="hs-h2">' + esc(s.head) + '</h2>' + s.paras.map(p => '<p class="hs-para">' + r(p) + '</p>').join('')).join('') + '</section>' +
      '<section class="hs-block"><h2 class="hs-h2">后续关注</h2><ul class="hs-watch">' + topic.watch.map(w => '<li>' + r(w) + '</li>').join('') + '</ul></section></div></div>' +
      (days.length ? '<section class="hs-block"><div class="hs-h2row"><h2 class="hs-h2">相关动态</h2><a href="#hotspot/daily">全部动态 →</a></div>' + digestDays(days, data.hotspots.topics) + '</section>' : '') +
      '<section class="hs-block hs-sources" id="hs-sources"><h2 class="hs-h2">参考资料</h2><ol>' + topic.sources.map(s => '<li id="hs-src-' + esc(s.id) + '"><a href="' + esc(s.url) + '"' + (s.kind === 'data' ? '' : ' target="_blank" rel="noopener"') + '>' + esc(s.title) + '</a><span>' + esc(s.publisher) + ' · ' + esc(s.date) + '</span></li>').join('') + '</ol>' +
      '<p class="hs-disclaimer">本专题由平台研究人员整理，大模型参与资料检索和初稿撰写，所有事实均已对照原文。情景测算用于说明传导机理，不代表对价格或电价的预测。</p></section></article>';
    mount.querySelectorAll('.hs-chart').forEach((figure, i) => drawChart(figure, topic.charts[i]));
    fillStats(mount.querySelector('.hs-stats'), topic.id);
    mount.addEventListener('click', event => {
      const link = event.target.closest('[data-ref]');
      if (!link) return;
      event.preventDefault();
      const target = mount.querySelector('#hs-src-' + CSS.escape(link.dataset.ref));
      if (target) { target.scrollIntoView({behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center'}); target.classList.remove('hs-flash'); void target.offsetWidth; target.classList.add('hs-flash'); }
    });
    if (topic.model?.type === 'fuel-cost') fuelTool(mount.querySelector('.hs-tool'), topic, r);
    else if (topic.model?.type === 'aidc-demand') aidcTool(mount.querySelector('.hs-tool'), topic, r);
  }

  async function provinceMix(code) {
    try {
      const data = await (await fetch(GENERATION)).json();
      const yearly = data.frequencies.yearly;
      const i = yearly.periods.length - 1;
      const value = metric => yearly.metrics[metric]?.[code]?.[i];
      const total = value('total');
      const known = ['wind', 'hydro', 'coalpower', 'solar', 'nuclear'].map(value);
      if (!Number.isFinite(total) || known.some(v => !Number.isFinite(v))) return null;
      return {year: yearly.periods[i], gas: total - known.reduce((a, b) => a + b, 0), coal: value('coalpower')};
    } catch { return null; }
  }

  async function fuelTool(host, topic, r) {
    const spec = topic.model;
    let lng, coal, mix;
    try { [lng, coal, mix] = await Promise.all([load(spec.lng), load(spec.coal), provinceMix(spec.province)]); }
    catch (error) { host.innerHTML = '<p class="hs-chart-empty">燃料价格暂时无法读取（' + esc(error.message) + '）。打包后的网页可正常显示。</p>'; return; }
    const year = spec.baseline.slice(0, 4);
    const peak = points => points.filter(p => p.date >= year).reduce((a, b) => (b.value > a.value ? b : a));
    const presets = [
      {id: 'base', label: '冲突前', note: Number(spec.baseline.slice(5)) + '月均值', lng: monthly(lng).get(spec.baseline), coal: monthly(coal).get(spec.baseline)},
      {id: 'latest', label: '最新观测', note: 'LNG ' + dayLabel(lng[lng.length - 1].date) + '，煤 ' + dayLabel(coal[coal.length - 1].date), lng: lng[lng.length - 1].value, coal: coal[coal.length - 1].value},
      {id: 'peak', label: year + '年最高', note: 'LNG ' + dayLabel(peak(lng).date) + '，煤 ' + dayLabel(peak(coal).date), lng: peak(lng).value, coal: peak(coal).value}
    ];
    const state = {lng: presets[1].lng, coal: presets[1].coal, gasUse: 0.19, coalUse: 300, share: 100, gasGen: mix ? Math.round(mix.gas) : 1000, coalGen: mix ? Math.round(mix.coal) : 3000};
    const base = presets[0];
    const slider = (key, label, min, max, step, unit, digits = 0) => '<label class="hs-field"><span>' + label + '<output data-out="' + key + '"></output><small>' + unit + '</small></span><input type="range" data-key="' + key + '" min="' + min + '" max="' + max + '" step="' + step + '" value="' + state[key] + '" data-digits="' + digits + '"></label>';
    host.innerHTML = '<div class="hs-tool-grid"><div class="hs-tool-inputs"><div class="hs-presets" role="group" aria-label="价格情景">' + presets.map(p => '<button type="button" data-preset="' + p.id + '" aria-pressed="' + (p.id === 'latest') + '"><strong>' + p.label + '</strong><span>' + esc(p.note) + '</span></button>').join('') + '</div>' +
      slider('lng', '广州 LNG 到货价', 3000, 11000, 50, '元/吨') + slider('coal', '广州港进口动力煤到岸价', 500, 1600, 5, '元/吨') +
      '<details class="hs-params"><summary>测算参数</summary>' + slider('gasUse', '气电气耗', 0.16, 0.24, 0.005, '立方米/千瓦时', 3) + slider('coalUse', '煤电供电标煤耗', 270, 340, 1, '克/千瓦时') + slider('share', '随现货价格变动的燃料占比', 0, 100, 5, '%') +
      slider('gasGen', spec.provinceName + '气电等年发电量', 0, 2500, 10, '亿千瓦时') + slider('coalGen', spec.provinceName + '煤电年发电量', 0, 5000, 10, '亿千瓦时') + '</details></div>' +
      '<div class="hs-tool-out" aria-live="polite"></div></div><p class="hs-method">测算口径：每吨 LNG 折 ' + LNG_M3_PER_TONNE + ' 立方米天然气；煤电按供电标煤耗折算为 5500 大卡动力煤。燃料价格取本平台广州 LNG 到货价（S5122457）和广州港进口动力煤到岸价（S5134474）的实际观测。' +
      (mix ? '发电量默认值取 Ember ' + mix.year + ' 年' + spec.provinceName + '数据，其中“气电等”为总发电量扣除煤电、水电、核电、风电、光伏后的余量，以气电为主。' : '') +
      '结果只含燃料成本，不含容量电价、运维和碳成本。到货价是市场现货价格，代表边际成本的上限；电厂以长协为主，实际采购成本通常更低，可通过“随现货价格变动的燃料占比”调整。</p>';
    const out = host.querySelector('.hs-tool-out');
    const gasCost = s => s.lng / LNG_M3_PER_TONNE * s.gasUse;
    const coalCost = s => s.coal / 1000 * s.coalUse / 1000 * COAL_FACTOR;
    function update() {
      host.querySelectorAll('input[type=range]').forEach(input => {
        input.value = state[input.dataset.key];
        host.querySelector('[data-out="' + input.dataset.key + '"]').textContent = fmt(state[input.dataset.key], Number(input.dataset.digits));
      });
      const g = gasCost(state), c = coalCost(state);
      const g0 = gasCost({...state, lng: base.lng}), c0 = coalCost({...state, coal: base.coal});
      const share = state.share / 100;
      const dg = (g - g0) * share, dc = (c - c0) * share;
      const refsList = spec.references || [];
      const scale = Math.max(g, c, ...refsList.map(x => x.value)) * 1.08;
      const bar = (label, value, cls) => '<div class="hs-bar ' + cls + '"><span>' + label + '</span><div><i style="width:' + (value / scale * 100).toFixed(1) + '%"></i></div><b>' + fmt(value, 3) + '</b></div>';
      const delta = value => (value >= 0 ? '增加 ' : '减少 ') + '<b>' + fmtInt(Math.abs(value)) + '</b> 亿元';
      out.innerHTML = '<div class="hs-kpis"><div><span>气电燃料成本</span><strong>' + fmt(g, 2) + '<small>元/千瓦时</small></strong><em>较冲突前 ' + (g >= g0 ? '+' : '−') + fmt(Math.abs(g - g0), 2) + '</em></div><div><span>煤电燃料成本</span><strong>' + fmt(c, 2) + '<small>元/千瓦时</small></strong><em>较冲突前 ' + (c >= c0 ? '+' : '−') + fmt(Math.abs(c - c0), 2) + '</em></div><div><span>气电与煤电之比</span><strong>' + fmt(g / c, 1) + '<small>倍</small></strong><em>冲突前为 ' + fmt(g0 / c0, 1) + ' 倍</em></div></div>' +
        '<div class="hs-bars">' + bar('煤电燃料成本', c, 'coal') + bar('气电燃料成本', g, 'gas') + refsList.map(x => bar(esc(x.label) + r('[' + x.src + ']'), x.value, 'ref')).join('') + '<p class="hs-bars-unit">单位：元/千瓦时。参照值为全年均价，不区分时段。</p></div>' +
        '<p class="hs-annual">按' + spec.provinceName + '气电等 ' + fmtInt(state.gasGen) + ' 亿千瓦时、煤电 ' + fmtInt(state.coalGen) + ' 亿千瓦时的年发电量计算，' + (share < 1 ? '若 ' + state.share + '% 的燃料随现货价格变动，' : '若燃料全部按现货价格采购（上限口径），') + '全年气电燃料成本较冲突前' + delta(dg * state.gasGen) + '，煤电' + delta(dc * state.coalGen) + '。</p>';
    }
    host.addEventListener('input', event => {
      const key = event.target.dataset.key;
      if (!key) return;
      state[key] = Number(event.target.value);
      if (key === 'lng' || key === 'coal') host.querySelectorAll('[data-preset]').forEach(b => b.setAttribute('aria-pressed', 'false'));
      update();
    });
    host.addEventListener('click', event => {
      const button = event.target.closest('[data-preset]');
      if (!button) return;
      const preset = presets.find(p => p.id === button.dataset.preset);
      state.lng = preset.lng; state.coal = preset.coal;
      host.querySelectorAll('[data-preset]').forEach(b => b.setAttribute('aria-pressed', String(b === button)));
      update();
    });
    update();
  }

  function aidcTool(host, topic, r) {
    const spec = topic.model;
    const presets = [
      {id: 'shaoguan', label: '粤港澳韶关集群扩容', note: '约20万标准机架 · 混合液冷', itMW: 420, util: 68, pue: 1.22, greenPct: 80, flexPct: 12},
      {id: 'west', label: '西部零碳枢纽基地', note: '中卫/庆阳/和林格尔吉瓦级', itMW: 1000, util: 80, pue: 1.15, greenPct: 85, flexPct: 20},
      {id: 'cluster10k', label: '单体万卡级智算园区', note: '百兆瓦高密全液冷训练集群', itMW: 120, util: 84, pue: 1.16, greenPct: 80, flexPct: 15},
      {id: 'national', label: '全国年均新增基准', note: '对应能源局“年增千亿度”量级', itMW: 13200, util: 71, pue: 1.24, greenPct: 80, flexPct: 15},
    ];
    const state = {...presets[0]};
    const slider = (key, label, min, max, step, unit, digits = 0) =>
      '<label class="hs-field"><span>' + label + '<output data-out="' + key + '"></output><small>' + unit + '</small></span><input type="range" data-key="' + key + '" min="' + min + '" max="' + max + '" step="' + step + '" value="' + state[key] + '" data-digits="' + digits + '"></label>';

    host.innerHTML = '<div class="hs-tool-grid"><div class="hs-tool-inputs"><div class="hs-presets" role="group" aria-label="典型算力园区情景">' +
      presets.map(p => '<button type="button" data-preset="' + p.id + '" aria-pressed="' + (p.id === state.id) + '"><strong>' + esc(p.label) + '</strong><span>' + esc(p.note) + '</span></button>').join('') + '</div>' +
      slider('itMW', 'IT 算力设备额定装机功率', 50, 15000, 10, 'MW') +
      slider('util', '综合运行负载率与同时率', 40, 95, 1, '%') +
      slider('pue', '园区综合电能利用效率（PUE）', 1.08, 1.52, 0.01, '倍', 2) +
      '<details class="hs-params" open><summary>绿电目标与柔性调节参数</summary>' +
      slider('greenPct', '新建枢纽绿电消费比例目标', 30, 100, 5, '%') +
      slider('flexPct', '可错峰/跨区迁移批处理负荷占比', 0, 35, 1, '%') +
      '</details></div><div class="hs-tool-out" aria-live="polite"></div></div>' +
      '<p class="hs-method">测算口径：最大供电负荷需求 ≈ IT额定功率 × 运行同时率 × PUE（按南方电网韶关集群经验参数，通用与智算混合口径每1万标准机架约折合 25 MW 供电负荷）；全年耗电量 = 平均供电负荷 × 8760 小时 ÷ 10⁵（亿千瓦时），非IT耗电含制冷空调、UPS与园区变配电损耗。传统风冷参照基准取 PUE = 1.42。本工具严格聚焦负荷侧提出的供电功率需求、年电量与绿电配套规模测算；具体片区接入方案与供电裕度需另行结合网架与电源投产时序开展专项复核。</p>';

    const out = host.querySelector('.hs-tool-out');
    function update() {
      host.querySelectorAll('input[type=range]').forEach(inp => {
        inp.value = state[inp.dataset.key];
        host.querySelector('[data-out="' + inp.dataset.key + '"]').textContent = fmt(state[inp.dataset.key], Number(inp.dataset.digits));
      });
      const avgItMW = state.itMW * (state.util / 100);
      const totalLoadMW = avgItMW * state.pue;
      const peakLoadMW = Math.min(state.itMW * state.pue, totalLoadMW * 1.08);
      const annualYiKWh = totalLoadMW * 8760 / 100000;
      const itYiKWh = avgItMW * 8760 / 100000;
      const coolLossYiKWh = annualYiKWh - itYiKWh;
      const airRefYiKWh = avgItMW * 1.42 * 8760 / 100000;
      const savedYiKWh = airRefYiKWh - annualYiKWh;
      const greenYiKWh = annualYiKWh * (state.greenPct / 100);
      const flexMW = totalLoadMW * (state.flexPct / 100);
      const eqRacksWan = totalLoadMW / 25.0;

      const refsList = spec.references || [];
      const barMax = Math.max(annualYiKWh, greenYiKWh, ...refsList.map(x => x.value)) * 1.08 || 1;
      const bar = (label, val, cls) => '<div class="hs-bar ' + cls + '"><span>' + label + '</span><div><i style="width:' + Math.min(100, val / barMax * 100).toFixed(1) + '%"></i></div><b>' + fmt(val, 1) + '</b></div>';

      out.innerHTML = '<div class="hs-kpis">' +
        '<div><span>供电负荷需求（均值/峰值）</span><strong>' + fmtInt(totalLoadMW) + '<small>MW</small></strong><em>峰值约 ' + fmtInt(peakLoadMW) + ' MW（折合 ' + fmt(eqRacksWan, 1) + ' 万标准机架）</em></div>' +
        '<div><span>全年全口径用电需求</span><strong>' + fmt(annualYiKWh, 1) + '<small>亿千瓦时</small></strong><em>IT算力 ' + fmt(itYiKWh, 1) + ' 亿 + 制冷损耗 ' + fmt(coolLossYiKWh, 1) + ' 亿</em></div>' +
        '<div><span>年度绿电需求与虚拟电厂潜力</span><strong>' + fmt(greenYiKWh, 1) + '<small>亿千瓦时</small></strong><em>绿电占比 ' + state.greenPct + '% · 可错峰负荷约 ' + fmtInt(flexMW) + ' MW</em></div>' +
        '</div>' +
        '<div class="hs-bars">' +
        bar('本情景全年总用电需求', annualYiKWh, 'coal') +
        bar('本情景配套绿电需求（' + state.greenPct + '%）', greenYiKWh, 'gas') +
        refsList.map(x => bar(esc(x.label) + r('[' + x.src + ']'), x.value, 'ref')).join('') +
        '<p class="hs-bars-unit">单位：亿千瓦时/年。点击下方链接可进一步核对算力日内负荷曲线与分省电量平衡。</p></div>' +
        '<p class="hs-annual">较传统风冷机房（PUE 1.42），当前 PUE ' + fmt(state.pue, 2) + ' 方案每年可' + (savedYiKWh >= 0 ? '少用非IT制冷电量 <b>' + fmt(savedYiKWh, 1) + '</b> 亿千瓦时' : '多耗电 <b>' + fmt(Math.abs(savedYiKWh), 1) + '</b> 亿千瓦时') +
        '；若按风光综合年利用 1800 小时粗略折算，满足 <b>' + fmt(greenYiKWh, 1) + '</b> 亿千瓦时绿电消费约需匹配 <b>' + fmt(greenYiKWh * 10 / 1.8, 0) + '</b> MW 新能源发电量（绿电物理直连或跨省双边绿电交易）。 <a href="#load/dc">查看9组算力负荷曲线 →</a> · <a href="#demand/cn">对照31省发用平衡 →</a></p>';
    }

    host.addEventListener('input', event => {
      const key = event.target.dataset.key;
      if (!key) return;
      state[key] = Number(event.target.value);
      host.querySelectorAll('[data-preset]').forEach(b => b.setAttribute('aria-pressed', 'false'));
      update();
    });
    host.addEventListener('click', event => {
      const btn = event.target.closest('[data-preset]');
      if (!btn) return;
      const p = presets.find(x => x.id === btn.dataset.preset);
      if (!p) return;
      Object.assign(state, p);
      host.querySelectorAll('[data-preset]').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
      update();
    });
    update();
  }

  window.LabHotspot = {
    render(mount, focus) {
      const data = window.LabIntelData || {};
      const topic = (data.hotspots?.topics || []).find(t => t.id === focus);
      if (focus === 'daily') renderDaily(mount, data);
      else if (focus === 'calendar' && window.LabBatch1Hub?.renderReleaseCalendar) window.LabBatch1Hub.renderReleaseCalendar(mount);
      else if (topic) renderTopic(mount, data, topic);
      else renderIndex(mount, data);
    },
    stats: fillStats,
    tool(mount, topicId) {
      const topic = (window.LabIntelData?.hotspots?.topics || []).find(t => t.id === topicId);
      if (!topic || topic.model?.type !== 'fuel-cost') { mount.innerHTML = '<p class="hs-chart-empty">测算参数暂未载入。</p>'; return; }
      mount.innerHTML = '<section class="hs"><div class="hs-tool"><div class="hs-loading">正在读取燃料价格…</div></div><p class="hs-sub hs-tool-from">本工具也用于<a href="#hotspot/' + esc(topic.id) + '">' + esc(topic.short || topic.title) + '专题</a>，专题中有价格走势、传导链条和参考资料。</p></section>';
      fuelTool(mount.querySelector('.hs-tool'), topic, refs(topic));
    },
    title(focus) {
      const topic = (window.LabIntelData?.hotspots?.topics || []).find(t => t.id === focus);
      return focus === 'daily' ? '2026年精选动态归档' : focus === 'calendar' ? '权威数据发布日历' : topic ? topic.short || topic.title : '热点研判';
    }
  };
})();
