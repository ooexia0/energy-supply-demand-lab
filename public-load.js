(() => {
  'use strict';
  const base = './assets/public-data/';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmt = v => Number.isFinite(v) ? v.toLocaleString('zh-CN', {maximumFractionDigits: 2}) : '—';
  const fmtInt = v => Number.isFinite(v) ? Math.round(v).toLocaleString('zh-CN') : '—';
  const formatters = new Map(), cache = new Map();
  const REGIONS = ['全部', '北美', '欧洲', '亚太'];

  const formatter = (zone, kind) => {
    const key = zone + kind;
    if (!formatters.has(key)) {
      formatters.set(
        key,
        new Intl.DateTimeFormat(
          'en-GB',
          Object.assign(
            {timeZone: zone},
            kind === 'date'
              ? {year: 'numeric', month: '2-digit', day: '2-digit'}
              : {hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZoneName: 'shortOffset'}
          )
        )
      );
    }
    return formatters.get(key);
  };

  const dayIn = (t, zone) => {
    const p = formatter(zone, 'date').format(t * 1000).split('/');
    return p[2] + '-' + p[1] + '-' + p[0];
  };
  const timeIn = (t, zone) => formatter(zone, 'time').format(t * 1000);
  const offsetDay = (day, n) => new Date(Date.parse(day + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);

  function read(path) {
    if (!cache.has(path)) {
      cache.set(
        path,
        fetch(base + path)
          .then(r => {
            if (!r.ok) throw Error(path);
            return r.json();
          })
          .catch(e => {
            cache.delete(path);
            throw e;
          })
      );
    }
    return cache.get(path);
  }

  async function samples(meta, day) {
    const month = meta.months.find(m => m.id === day.slice(0, 7));
    if (!month) return [];
    const data = await read('curves/' + meta.id + '/' + month.id + '.json');
    function boundary(date) {
      let a = 0, b = data.values.length;
      while (a < b) {
        const m = (a + b) >>> 1;
        if (dayIn(data.start + m * data.step, meta.zone) < date) a = m + 1;
        else b = m;
      }
      return a;
    }
    const a = boundary(day), b = boundary(offsetDay(day, 1));
    return data.values.slice(a, b).map((v, i) => ({v, t: data.start + (a + i) * data.step}));
  }

  function svgChart(rows, metaStep, other, otherStep, peerRows, peerStep, kind, zone) {
    const w = 840, h = 256, l = 66, r = 22, top = 22, bottom = 212;
    const valid = seq => seq.map(x => x.v).filter(Number.isFinite);
    const current = valid(rows), previous = valid(other), peerValid = valid(peerRows);
    if (!current.length && !previous.length && !peerValid.length) {
      return '<p class="pl-empty">当天没有可绘制的有效观测。</p>';
    }
    const peak = current.length ? Math.max(...current) : 0;
    const basePeak = previous.length ? Math.max(...previous) : 0;
    const peerPeak = peerValid.length ? Math.max(...peerValid) : 0;
    const normalized = (v, max) => (kind === 'index' ? (max ? (v * 100) / max : null) : v);

    const span = [
      ...current.map(v => normalized(v, peak)),
      ...previous.map(v => normalized(v, basePeak)),
      ...peerValid.map(v => normalized(v, peerPeak)),
    ].filter(Number.isFinite);
    if (!span.length) return '<p class="pl-empty">当日峰值为零，无法计算相对负荷。</p>';

    const lo = Math.min(...span), hi = Math.max(...span);
    const pad = Math.max((hi - lo) * 0.12, hi * 0.015, 1);
    const ymin = Math.max(0, lo - pad), ymax = hi + pad;
    const xPos = frac => l + (w - r - l) * Math.min(1, Math.max(0, frac));
    const yPos = v => bottom - ((v - ymin) * (bottom - top)) / (ymax - ymin);

    let grid = '', ticks = '';
    for (let i = 0; i <= 4; i++) {
      const val = ymin + ((ymax - ymin) * i) / 4, py = yPos(val);
      grid +=
        '<path d="M' + l + ' ' + py + 'H' + (w - r) + '"/>' +
        '<text x="' + (l - 9) + '" y="' + (py + 4) + '" text-anchor="end">' +
        (kind === 'index' ? val.toFixed(0) + '%' : Math.round(val).toLocaleString('en-US')) +
        '</text>';
    }

    const axisSeq = rows.length ? rows : (other.length ? other : peerRows);
    const axisStep = rows.length ? metaStep : (other.length ? otherStep : peerStep);
    const axisStart = axisSeq[0].t;
    const axisSpan = Math.max(axisStep, axisSeq.length * axisStep);
    for (let i = 0; i <= 4; i++) {
      const frac = i / 4;
      const tickTs = axisStart + Math.round(frac * axisSpan);
      const label = i === 4 && zone !== 'UTC' && timeIn(tickTs, zone).startsWith('00:00')
        ? '24:00'
        : timeIn(tickTs, zone).split(' ')[0];
      ticks += '<text x="' + xPos(frac).toFixed(1) + '" y="238" text-anchor="middle">' + label + '</text>';
    }

    const line = (seq, stepSec, max) => {
      if (!seq.length) return '';
      const t0 = seq[0].t;
      const totalSpan = Math.max(stepSec, seq.length * stepSec);
      let d = '', pen = false, markers = '';
      seq.forEach((pt, i) => {
        const val = Number.isFinite(pt.v) ? normalized(pt.v, max) : null;
        if (!Number.isFinite(val)) {
          pen = false;
          return;
        }
        const frac = (pt.t - t0) / totalSpan;
        const cx = xPos(frac).toFixed(2), cy = yPos(val).toFixed(2);
        d += (pen ? 'L' : 'M') + cx + ' ' + cy;
        if (seq.length <= 48 || (!pen && (!seq[i + 1] || !Number.isFinite(seq[i + 1].v)))) {
          markers += '<circle cx="' + cx + '" cy="' + cy + '" r="' + (seq.length <= 25 ? '2.4' : '1.7') + '"/>';
        }
        pen = true;
      });
      return '<path d="' + d + '" fill="none" vector-effect="non-scaling-stroke"/>' + markers;
    };

    return (
      '<svg viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="研究日与对照日的日内负荷曲线">' +
      '<g class="pl-grid">' + grid + '</g>' +
      '<g class="pl-ticks">' + ticks + '</g>' +
      (other.length ? '<g class="pl-prior">' + line(other, otherStep, basePeak) + '</g>' : '') +
      (peerRows.length ? '<g class="pl-peer">' + line(peerRows, peerStep, peerPeak) + '</g>' : '') +
      '<g class="pl-current">' + line(rows, metaStep, peak) + '</g>' +
      '</svg>'
    );
  }

  const link = (url, name) => '<a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + esc(name) + ' ↗</a>';

  async function render(host, focus) {
    host.innerHTML = '<section class="pl-view"><div class="pl-main" aria-live="polite">正在读取国际电力系统负荷目录…</div></section>';
    const root = host.querySelector('.pl-main');
    let manifest;
    try {
      manifest = await read('manifest.json');
    } catch {
      root.innerHTML = '数据目录暂时无法读取。<button class="pl-retry">重试</button>';
      root.querySelector('button').onclick = () => render(host, focus);
      return;
    }
    if (!host.isConnected) return;

    const list = manifest.series || [];
    const totalObs = list.reduce((sum, s) => sum + (s.count || 0), 0);
    let meta = list.find(v => v.id === focus) || list[0];
    let region = '全部';
    let day = meta.peakDate || (meta.year + '-07-15');
    let kind = 'mw', clock = 'market', compare = false, peerId = '', token = 0;

    root.removeAttribute('aria-live');

    const regionCounts = Object.fromEntries(
      REGIONS.map(r => [r, r === '全部' ? list.length : list.filter(s => s.region === r).length])
    );

    const peerOptions = () =>
      '<option value="">不叠加其他电网</option>' +
      ['北美', '欧洲', '亚太']
        .map(
          reg =>
            '<optgroup label="' + reg + '电网">' +
            list
              .filter(s => s.region === reg)
              .map(s => '<option value="' + esc(s.id) + '">' + esc(s.name) + '（' + s.step / 60 + ' 分钟）</option>')
              .join('') +
            '</optgroup>'
        )
        .join('');

    root.innerHTML =
      '<div class="pl-toolbar">' +
        '<div class="pl-regions" role="group" aria-label="按区域筛选电网">' +
          REGIONS.map(
            r =>
              '<button type="button" data-region="' + r + '" aria-pressed="' + (r === region) + '">' +
              (r === '全部' ? '全部电网' : r + '电网') +
              ' <small>' + regionCounts[r] + '</small></button>'
          ).join('') +
        '</div>' +
        '<div class="pl-summary">2025 全年共 <b>' + fmtInt(totalObs) + '</b> 条实测时点 · 覆盖 5 / 15 / 30 / 60 分钟四种采样间隔</div>' +
      '</div>' +
      '<div class="pl-sources" role="group" aria-label="选择电力系统"></div>' +
      '<div class="pl-controls">' +
        '<label>市场日期<input type="date" data-load="day"></label>' +
        '<div class="pl-jumps" aria-label="典型日期快捷跳转">' +
          '<button type="button" data-jump="peak" title="跳至该电网 2025 年最高负荷所在日">全年峰值日</button>' +
          '<button type="button" data-jump="min" title="跳至该电网 2025 年最低负荷所在日">全年最低谷日</button>' +
          '<button type="button" data-jump="summer">夏季典型日</button>' +
          '<button type="button" data-jump="winter">冬季典型日</button>' +
        '</div>' +
        '<label>纵轴口径<select data-load="kind"><option value="mw">负荷功率（MW）</option><option value="index">当日峰值占比（%）</option></select></label>' +
        '<label>跨电网同日对比<select data-load="peer">' + peerOptions() + '</select></label>' +
        '<label>时间坐标<select data-load="clock"><option value="market">市场当地时间</option><option value="utc">UTC</option></select></label>' +
        '<label class="pl-check"><input type="checkbox" data-load="compare">叠加上周同日</label>' +
      '</div>' +
      '<div class="pl-results" aria-live="polite"></div>' +
      '<section class="pl-overview">' +
        '<div class="pl-overview-head">' +
          '<div><h3>' + list.length + ' 个国际电力系统 2025 年实测负荷特征一览</h3><p>点击任一电力系统或峰值时刻，可直接切换至该系统对应的全年峰值日曲线。</p></div>' +
        '</div>' +
        '<div class="pl-overview-scroll">' +
          '<table class="pl-overview-table">' +
            '<thead><tr><th>电力系统</th><th>区域</th><th>间隔</th><th>2025 最高负荷（MW）</th><th>峰值时刻（当地）</th><th>年均负荷（MW）</th><th>年负荷率</th><th>最低负荷（MW）</th><th>全年有效时点</th></tr></thead>' +
            '<tbody>' +
              list.map(s => {
                const lf = s.peakMW ? ((s.avgMW / s.peakMW) * 100).toFixed(1) + '%' : '—';
                return (
                  '<tr data-pick="' + esc(s.id) + '" data-pick-day="' + esc(s.peakDate || '2025-07-15') + '">' +
                    '<td><button type="button" class="pl-rowlink">' + esc(s.name) + '</button><small>' + esc(s.id.toUpperCase()) + '</small></td>' +
                    '<td>' + esc(s.region || '') + '</td>' +
                    '<td>' + (s.step / 60) + ' 分钟</td>' +
                    '<td><strong>' + fmtInt(s.peakMW) + '</strong></td>' +
                    '<td><button type="button" class="pl-datelink">' + esc(s.peakLocal || '—') + '</button></td>' +
                    '<td>' + fmtInt(s.avgMW) + '</td>' +
                    '<td>' + lf + '</td>' +
                    '<td>' + fmtInt(s.minMW) + '</td>' +
                    '<td>' + fmtInt(s.count) + '</td>' +
                  '</tr>'
                );
              }).join('') +
            '</tbody>' +
          '</table>' +
        '</div>' +
      '</section>';

    const sourcesBox = root.querySelector('.pl-sources');
    const dateInput = root.querySelector('[data-load="day"]');
    const kindSelect = root.querySelector('[data-load="kind"]');
    const peerSelect = root.querySelector('[data-load="peer"]');
    const results = root.querySelector('.pl-results');

    function renderSources() {
      const visible = region === '全部' ? list : list.filter(s => s.region === region);
      sourcesBox.innerHTML = visible
        .map(
          x =>
            '<button type="button" data-market="' + esc(x.id) + '" aria-pressed="' + (x.id === meta.id) + '">' +
              '<small class="pl-card-tag"><i>' + esc(x.region || '') + '</i><b>' + (x.step / 60) + ' 分钟</b></small>' +
              '<strong>' + esc(x.name) + '</strong>' +
              '<span>峰值 ' + fmtInt(x.peakMW) + ' MW · ' + esc(x.id.toUpperCase()) + '</span>' +
            '</button>'
        )
        .join('');
    }

    function drawControls() {
      root.querySelectorAll('[data-region]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.region === region)));
      renderSources();
      dateInput.min = meta.year + '-01-01';
      dateInput.max = meta.year + '-12-31';
      dateInput.value = day;
      kindSelect.value = kind;
      if (peerId === meta.id) peerId = '';
      peerSelect.value = peerId;
      Array.from(peerSelect.options).forEach(opt => {
        if (opt.value) opt.disabled = opt.value === meta.id;
      });
      root.querySelectorAll('.pl-overview-table tbody tr').forEach(tr => {
        tr.classList.toggle('is-active', tr.dataset.pick === meta.id);
      });
    }

    async function draw() {
      const current = ++token;
      drawControls();
      results.innerHTML = '<p class="pl-empty">正在读取所选日期实测曲线…</p>';
      let rows = [], other = [], peerRows = [], comparisonNote = '';
      const peerMeta = peerId ? list.find(s => s.id === peerId) : null;

      try {
        const tasks = [samples(meta, day)];
        let targetPrior = '';
        if (compare) {
          targetPrior = offsetDay(day, -7);
          if (targetPrior.slice(0, 4) !== String(meta.year)) {
            comparisonNote = '上周同日超出 2025 年度样本范围。';
          } else {
            tasks.push(samples(meta, targetPrior));
          }
        } else {
          tasks.push(Promise.resolve([]));
        }
        if (peerMeta) {
          tasks.push(samples(peerMeta, day));
        } else {
          tasks.push(Promise.resolve([]));
        }

        const [rMain, rPrior, rPeer] = await Promise.all(tasks);
        rows = rMain;
        if (rPrior.length) {
          if (rPrior.length !== rows.length) {
            other = [];
            comparisonNote = '所选日与上周同日因夏令时切换时长不同，单独查看可保留重复或跳过的小时。';
          } else {
            other = rPrior;
          }
        }
        peerRows = rPeer;
      } catch {
        if (current === token && host.isConnected) {
          results.innerHTML = '<p class="pl-empty">所选月份数据暂时无法读取。 <button type="button" class="pl-retry" data-retry>重试</button></p>';
          results.querySelector('[data-retry]').onclick = draw;
        }
        return;
      }

      if (current !== token || !host.isConnected) return;

      const zone = clock === 'utc' ? 'UTC' : meta.zone;
      const vals = rows.filter(x => Number.isFinite(x.v));
      const peak = vals.reduce((a, b) => (!a || b.v > a.v ? b : a), null);
      const low = vals.reduce((a, b) => (!a || b.v < a.v ? b : a), null);
      const stamp = t => timeIn(t, zone);
      const month = meta.months.find(m => m.id === day.slice(0, 7)) || meta.months[0];
      const kpi = (label, val, note) => '<div><span>' + label + '</span><strong>' + val + '</strong><small>' + note + '</small></div>';
      const coverage = fmt(meta.count) + ' 个有效观测' + (meta.missing ? '，缺 ' + fmt(meta.missing) + ' 个' : '，全年无缺测');
      const ratioNote = peak && low && peak.v > 0 ? '谷峰比 ' + ((low.v / peak.v) * 100).toFixed(1) + '%' : '按有效观测计算';
      const annualShare = peak && meta.peakMW ? '占全年峰值 ' + ((peak.v / meta.peakMW) * 100).toFixed(1) + '%' : '2025 年度极值';

      const peerScaleHint =
        peerMeta && peerRows.length && kind === 'mw' && Math.max(meta.peakMW, peerMeta.peakMW) / Math.max(1, Math.min(meta.peakMW, peerMeta.peakMW)) > 2.2
          ? '<p class="pl-notice">两电网体量差距较大，建议将纵轴切换为 <button type="button" class="pl-inline-btn" data-switch-index>当日峰值占比（%）</button> 对比日内峰谷曲线形态。</p>'
          : '';

      results.innerHTML =
        '<div class="pl-sheet">' +
          '<div class="pl-charthead">' +
            '<div><span>' + esc(meta.region + ' · ' + meta.territory) + '</span><h2>' + esc(meta.name) + ' · ' + day + ' 日内实测负荷</h2></div>' +
            '<b>' + (kind === 'mw' ? '单位：MW' : '当日峰值 = 100%') + '</b>' +
          '</div>' +
          '<div class="pl-chart">' +
            svgChart(rows, meta.step, other, meta.step, peerRows, peerMeta ? peerMeta.step : meta.step, kind, zone) +
          '</div>' +
          '<div class="pl-key">' +
            '<span>' + esc(meta.name) + '（' + day + '）</span>' +
            (other.length ? '<span class="pl-last">' + offsetDay(day, -7) + ' · 上周同日</span>' : '') +
            (peerMeta && peerRows.length ? '<span class="pl-peer-key">' + esc(peerMeta.name) + '（同日当地时序）</span>' : '') +
            '<small>' +
              esc(
                clock === 'utc'
                  ? '横轴显示 UTC，日期仍按主选电网当地市场日截取'
                  : (meta.id === 'aemo' || meta.id === 'aemo_vic')
                    ? 'NEM 市场时间固定 AEST（UTC+10）'
                    : '市场当地时间 · ' + meta.zone
              ) +
            '</small>' +
          '</div>' +
          (comparisonNote ? '<p class="pl-notice">' + esc(comparisonNote) + '</p>' : '') +
          peerScaleHint +
          '<div class="pl-kpis">' +
            kpi('日内最高负荷', fmt(peak?.v) + ' <em>MW</em>', peak ? stamp(peak.t) + ' · ' + annualShare : '缺测') +
            kpi('日内最低负荷', fmt(low?.v) + ' <em>MW</em>', low ? stamp(low.t) : '缺测') +
            kpi('日内峰谷差', fmt(peak && low ? peak.v - low.v : null) + ' <em>MW</em>', ratioNote) +
            kpi('全年最高负荷', fmt(meta.peakMW) + ' <em>MW</em>', (meta.peakLocal || '') + ' · 间隔 ' + (meta.step / 60) + ' 分钟') +
          '</div>' +
        '</div>' +
        '<div class="pl-bottom">' +
          '<section>' +
            '<h3>数据口径与系统特征</h3>' +
            '<p>' + esc(meta.basis) + '</p>' +
            '<dl>' +
              '<dt>发布机构</dt><dd>' + esc(meta.operator) + '</dd>' +
              '<dt>源表字段</dt><dd><code>' + esc(meta.field) + '</code></dd>' +
              '<dt>时间标记</dt><dd>' + esc(meta.stamp) + '</dd>' +
              '<dt>年度覆盖</dt><dd>' + meta.year + ' 年，' + coverage + '（年均 ' + fmtInt(meta.avgMW) + ' MW）</dd>' +
            '</dl>' +
            '<p class="pl-origin">' +
              link(meta.source, '运营商发布页') + ' · ' + link(month.raw, '当月原始文件') +
              (meta.licence ? ' · ' + link(meta.licence, '开放许可条款') : '') +
            '</p>' +
            '<small>' + esc(meta.credit) + '</small>' +
          '</section>' +
          '<section>' +
            '<h3>原始时序下载</h3>' +
            '<p>导出文件包含 UTC 时间、带时区偏移的市场当地时间、实测负荷（MW）、源表字段名及系统标识；缺测时点留空。</p>' +
            '<div class="pl-download">' +
              '<button type="button" data-csv>下载当日 CSV（' + vals.length + ' 点）↓</button>' +
              '<a download href="' + base + esc(meta.download) + '">下载 2025 全年 CSV（ZIP）↓</a>' +
            '</div>' +
            '<details class="pl-table">' +
              '<summary>展开当天全部 ' + rows.length + ' 个采样时点（每 ' + (meta.step / 60) + ' 分钟）</summary>' +
              '<div><table><thead><tr><th>时间（' + (clock === 'utc' ? 'UTC' : '市场当地') + '）</th><th>负荷（MW）</th><th>占当日峰值</th></tr></thead><tbody>' +
                rows.map(x => '<tr><td>' + stamp(x.t) + '</td><td>' + fmt(x.v) + '</td><td>' + (peak && Number.isFinite(x.v) ? ((x.v / peak.v) * 100).toFixed(1) + '%' : '—') + '</td></tr>').join('') +
              '</tbody></table></div>' +
            '</details>' +
          '</section>' +
        '</div>';

      const switchBtn = results.querySelector('[data-switch-index]');
      if (switchBtn) {
        switchBtn.onclick = () => {
          kind = 'index';
          draw();
        };
      }

      results.querySelector('[data-csv]').onclick = () => {
        const records = [['UTC', 'local_time_with_offset', 'demand_MW', 'source_field', 'operator']];
        rows.forEach(x => {
          const [time, off = 'GMT'] = timeIn(x.t, meta.zone).split(' ');
          let minutes = 0;
          const m = /GMT([+-])(\d+)(?::(\d+))?/.exec(off);
          if (m) minutes = (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] || 0));
          const sign = minutes < 0 ? '-' : '+', a = Math.abs(minutes);
          const iso =
            dayIn(x.t, meta.zone) + 'T' + time + ':00' + sign +
            String(Math.floor(a / 60)).padStart(2, '0') + ':' + String(a % 60).padStart(2, '0');
          records.push([new Date(x.t * 1000).toISOString(), iso, x.v ?? '', meta.field, meta.id]);
        });
        const blob = new Blob(['\ufeff' + records.map(r => r.join(',')).join('\r\n') + '\r\n'], {type: 'text/csv;charset=utf-8'});
        const u = URL.createObjectURL(blob), a = document.createElement('a');
        a.href = u;
        a.download = meta.id + '-' + day + '.csv';
        a.click();
        setTimeout(() => URL.revokeObjectURL(u), 3000);
      };
    }

    root.querySelector('.pl-regions').onclick = e => {
      const b = e.target.closest('button[data-region]');
      if (!b) return;
      region = b.dataset.region;
      if (region !== '全部' && meta.region !== region) {
        const firstInRegion = list.find(s => s.region === region);
        if (firstInRegion) {
          meta = firstInRegion;
          day = meta.peakDate || day;
          history.replaceState(null, '', '#load/' + meta.id);
        }
      }
      draw();
    };

    sourcesBox.onclick = e => {
      const b = e.target.closest('button[data-market]');
      if (!b) return;
      const picked = list.find(s => s.id === b.dataset.market);
      if (!picked) return;
      meta = picked;
      history.replaceState(null, '', '#load/' + meta.id);
      draw();
    };

    root.querySelector('.pl-jumps').onclick = e => {
      const b = e.target.closest('button[data-jump]');
      if (!b) return;
      const mode = b.dataset.jump;
      if (mode === 'peak' && meta.peakDate) day = meta.peakDate;
      else if (mode === 'min' && meta.minDate) day = meta.minDate;
      else if (mode === 'summer') day = meta.year + '-07-15';
      else if (mode === 'winter') day = meta.year + '-01-15';
      draw();
    };

    root.querySelector('.pl-controls').onchange = e => {
      const k = e.target.dataset.load;
      if (!k) return;
      if (k === 'day') {
        if (!dateInput.value || !dateInput.validity.valid) {
          dateInput.value = day;
          return;
        }
        day = dateInput.value;
      } else if (k === 'clock') clock = e.target.value;
      else if (k === 'kind') kind = e.target.value;
      else if (k === 'peer') peerId = e.target.value;
      else if (k === 'compare') compare = e.target.checked;
      draw();
    };

    root.querySelector('.pl-overview-table tbody').onclick = e => {
      const tr = e.target.closest('tr[data-pick]');
      if (!tr) return;
      const picked = list.find(s => s.id === tr.dataset.pick);
      if (!picked) return;
      meta = picked;
      if (region !== '全部' && meta.region !== region) region = '全部';
      day = tr.dataset.pickDay || meta.peakDate || day;
      history.replaceState(null, '', '#load/' + meta.id);
      draw();
      root.querySelector('.pl-sheet')?.scrollIntoView({behavior: 'smooth', block: 'nearest'});
    };

    draw();
  }

  window.PublicLoad = {render};
})();
