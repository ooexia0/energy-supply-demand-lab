(() => {
  'use strict';

  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));

  let cachedDoc = null;
  function loadShortTermDoc() {
    if (cachedDoc) return Promise.resolve(cachedDoc);
    return fetch('./data/short-term/short-term-reports.json').then(r => {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(d => {
      cachedDoc = d;
      return d;
    });
  }

  function toneClass(tone) {
    if (tone === 'tight') return 'is-tight';
    if (tone === 'tight-watch') return 'is-watch';
    return 'is-balanced';
  }

  function linkedRoute(reportId, href) {
    // app.js routes by the first two segments. Keep the report's region in the third.
    if (href !== '#tools/forecast') return href;
    const region = /^ST-([A-Z]+)-\d+$/.exec(reportId)?.[1].toLowerCase();
    return href + '/' + (region || 'unknown');
  }

  function renderShortTermReports(mount, focusId) {
    mount.innerHTML = '<p class="b1-loading" role="status">正在按需加载 11 篇《短期电力供需形势与迎峰保供跟踪专报》…</p>';
    loadShortTermDoc().then(doc => {
      if (!mount.isConnected) return;
      const reports = doc.reports || [];
      if (focusId && !reports.some(x=>x.id===focusId)) {
        mount.innerHTML='<p class="li-empty">未找到这篇专报，不以其他地区替代。<a href="#short-term">返回专报目录</a></p>';return;
      }
      let selectedId = (focusId && reports.some(r => r.id === focusId))
        ? focusId
        : (reports[0]?.id || 'ST-CN-01');
      const readings = new Map(reports.map(r=>[r.id,window.LabBriefing?.reading?.('short',r)]));
      let catalogOpen = !focusId || selectedId !== focusId;
      let groupFilter = 'all';
      let query = '';

      const filterGroups = [
        ['all', '全部专报 (' + reports.length + '篇)'],
        ['全国与区域总览', '全国与南方区域总览 (2篇)'],
        ['南方五省区分省专报', '南方五省区分省 (5篇)'],
        ['受端 vs 送端独立对比专报', '华东受端 vs 华北西北送端独立成篇 (2篇)'],
        ['国际重点电网季度跟踪', '国际重点电网季度跟踪 (2篇)']
      ];

      function draw() {
        const visible = reports.filter(r => {
          if (groupFilter !== 'all' && r.groupTag !== groupFilter) return false;
          if (query) {
            const hay = (r.title + ' ' + r.coreContradiction + ' ' + r.regionRole + ' ' +
              (r.sections || []).map(s => s.body).join(' ') + ' ' +
              [readings.get(r.id)?.title,readings.get(r.id)?.lead,readings.get(r.id)?.action,
               ...(readings.get(r.id)?.sections||[]).flat()].join(' ')).toLowerCase();
            if (!hay.includes(query.toLowerCase())) return false;
          }
          return true;
        });

        if (visible.length && !visible.some(r => r.id === selectedId)) {
          selectedId = visible[0].id;
        }
        const cur = visible.find(r => r.id === selectedId);
        const note = readings.get(cur?.id);
        if (typeof history !== 'undefined' && history.replaceState && (focusId || selectedId!==reports[0]?.id || location.hash.startsWith('#short-term/'))) {
          history.replaceState(history.state,'',cur ? '#short-term/'+encodeURIComponent(cur.id) : '#short-term');
        }

        mount.innerHTML =
          '<section class="b1-wrap b5-st-wrap">' +
            (window.LabBriefing?.sheet('short',cur)||'') +
            '<details class="report-catalog b4-no-print"' + (catalogOpen ? ' open' : '') + '><summary>选择地区与专报 · ' + reports.length + ' 篇</summary>' +
            '<div class="b4-boundary-banner b4-no-print">' +
              '<strong>短期保供与中长期规划分层说明：</strong>' + esc(doc.layeringPrinciple) +
              ' <span class="b5-scope-note">（' + esc(doc.scopeBoundary) + '）</span>' +
            '</div>' +

            '<div class="b2-tbl-controls b4-no-print" style="margin-bottom:0.85rem">' +
              '<div class="b1-pills" role="group" aria-label="专报分组筛选">' +
                filterGroups.map(([gid, glabel]) =>
                  '<button type="button" class="b1-pill' + (groupFilter === gid ? ' is-active' : '') + '" data-st-grp="' + esc(gid) + '">' +
                    esc(glabel) +
                  '</button>'
                ).join('') +
              '</div>' +
              '<div class="b1-search"><input type="search" id="b5-st-q" value="' + esc(query) + '" placeholder="检索地区、以热定电、外来电、枯水、Dunkelflaute、算力…" aria-label="检索短期保供专报"></div>' +
            '</div>' +

            /* 11-Report Navigation Matrix */
            '<div class="b5-card-grid b4-no-print" role="list" aria-label="11篇短期供需与迎峰保供专报矩阵">' +
              visible.map(r =>
                '<button type="button" role="listitem" class="b5-nav-card' + (r.id === cur.id ? ' is-selected' : '') + '" data-st-id="' + esc(r.id) + '">' +
                  '<div class="b5-nav-top">' +
                    '<span class="b5-cadence ' + (r.track === 'international_quarterly' ? 'is-intl' : 'is-dom') + '">' +
                      (r.track === 'international_quarterly' ? '国际季度专报' : '国内高频专报 #' + r.order) +
                    '</span>' +
                    '<span class="b5-tight-pill ' + toneClass(r.tightnessTone) + '">' + esc(r.tightnessLevel) + '</span>' +
                  '</div>' +
                  '<h3>' + esc(r.title.replace(/短期电力供需形势与|跟踪专报|专报/g, '')) + '</h3>' +
                  '<p>' + esc(readings.get(r.id)?.title || r.coreContradiction) + '</p>' +
                '</button>'
              ).join('') +
            '</div>' +

            '</details>' +

            /* Active Report Toolbar & Printable White A4 Sheet */
            (cur
              ? '<div class="b4-brief-toolbar b4-no-print">' +
                  '<div class="b4-trigger-badge">' +
                    '<span>当前阅读：<strong>' + esc(cur.regionName) + '</strong>　' + esc(cur.correction?.status || '待人工复核') + '</span>' +
                  '</div>' +
                  '<div class="b4-brief-actions">' +
                    '<button type="button" class="b4-print-btn" id="b5-print-btn">打印 / 导出本篇白底 A4 PDF</button>' +
                    '<a class="b4-goto-econ" href="#trends">切换 49 篇中长期趋势专论 ↗</a>' +
                  '</div>' +
                '</div>' +

                '<article class="b4-a4-sheet b5-report-sheet" aria-label="' + esc(note?.title || cur.title) + '">' +
                  '<header class="b4-a4-header">' +
                    '<div class="b4-a4-super">能源电力供需研究平台 · ' + esc(cur.seasonPhase) + '</div>' +
                    '<h1>' + esc(note?.title || cur.title) + '</h1>' +
                    '<div class="b4-a4-meta">' +
                      '<span>电网定位：' + esc(cur.regionRole) + '</span>' +
                      '<span>' + esc(note ? note.date + ' 审校稿 · 待复核' : '资料状态：' + (cur.correction?.status || '待人工复核')) + '</span>' +
                      '<span>重点核查：<strong>' + esc(cur.tightnessLevel) + '</strong></span>' +
                      '<span>原编：' + esc(cur.updatedDate) + '　勘误：' + esc(cur.correction?.date || '待核') + '</span>' +
                    '</div>' +
                  '</header>' +

                  '<div class="b5-contradiction-box">' +
                    '<strong>主要判断：</strong>' + esc(note?.lead || cur.headlineJudgment || cur.coreContradiction) +
                    '<div class="bs-scope"><strong>适用范围：</strong>' + esc(note?.limit || cur.boundary) + '</div>' +
                  '</div>' +

                  '<div class="b4-a4-metrics b5-metrics-4">' +
                    (cur.keyMetrics || []).map(m =>
                      '<div class="b4-a4-metric">' +
                        '<span>' + esc(m.label) + '</span>' +
                        '<strong>' + esc(m.value) + '</strong>' +
                        '<em>' + esc(m.sub) + '</em>' +
                      '</div>'
                    ).join('') +
                  '</div>' +

                  (note ? window.LabBriefing.analysis(note) + '<details class="dr-previous"><summary>对照上版专报 · ' + esc(cur.correction.date) + ' 勘误稿</summary><h2>' + esc(cur.title) + '</h2><p>' + esc(cur.headlineJudgment) + '</p><p>' + esc(cur.boundary) + '</p>' : '') +
                  (cur.sections || []).map(s =>
                    '<section class="b4-a4-sec">' +
                      '<h2>' + esc(s.heading) + '</h2>' +
                      '<p>' + esc(s.body) + '</p>' +
                    '</section>'
                  ).join('') +

                  (note ? '</details>' : '') +
                  '<footer class="b4-a4-footer">' +
                    '<div class="b4-no-print" style="margin-bottom:0.45rem"><strong>站内工具与经验表联动：</strong>' +
                      (cur.linkedRoutes || []).map(lk =>
                        '<a href="' + esc(linkedRoute(cur.id, lk.href)) + '">' + esc(lk.label) + ' ↗</a>'
                      ).join(' · ') +
                    '</div>' +
                    '<p><strong>' + (note ? '上版勘误说明：' : '本次勘误：') + '</strong>' + esc(cur.correction?.scope) + '</p>' +
                    '<div class="bs-short-links"><strong>本期复核资料：</strong>' +
                      Object.values(cur.evidenceSources || {}).map(s => '<a href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer">' + esc(s.title) + '（' + esc(s.dateType) + '：' + esc(s.date) + '）↗</a>').join(' · ') + '</div>' +
                    '<div><strong>原稿所列资料（保留备查）：</strong>' +
                      (cur.sources || []).map(src =>
                        '<a href="' + esc(src.url) + '" target="_blank" rel="noopener noreferrer">' + esc(src.title) + ' ↗</a>'
                      ).join(' · ') +
                    '</div>' +
                    '<div class="b4-a4-rule">' + esc(doc.scopeBoundary) + '</div>' +
                  '</footer>' +
                '</article>'
              : '<div class="li-empty">未找到匹配的短期保供专报。</div>') +
          '</section>';

        const qInput = mount.querySelector('#b5-st-q');
        if (qInput) {
          qInput.addEventListener('input', e => {
            query = e.target.value || '';
            const pos = qInput.selectionStart;
            draw();
            const next = mount.querySelector('#b5-st-q');
            if (next) {
              next.focus({ preventScroll: true });
              try { next.setSelectionRange(pos, pos); } catch { /* ignore */ }
            }
          });
        }
        const catalog = mount.querySelector('.report-catalog');
        if (catalog) catalog.addEventListener('toggle', () => { catalogOpen = catalog.open; });
        const pBtn = mount.querySelector('#b5-print-btn');
        if (pBtn) {
          pBtn.addEventListener('click', () => window.print());
        }
      }

      mount.addEventListener('click', e => {
        const grpBtn = e.target.closest('[data-st-grp]');
        if (grpBtn) {
          groupFilter = grpBtn.dataset.stGrp;
          draw();
          return;
        }
        const cardBtn = e.target.closest('[data-st-id]');
        if (cardBtn) {
          catalogOpen = false;
          selectedId = cardBtn.dataset.stId;
          draw();
        }
      });

      draw();
    }).catch(err => {
      if (mount.isConnected) {
        mount.innerHTML = '<div class="li-empty">短期供需与迎峰保供专报加载失败：' + esc(err.message) + '</div>';
      }
    });
  }

  window.LabBatch5ShortTerm = {
    renderShortTermReports
  };
})();
