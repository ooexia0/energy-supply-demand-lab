(() => {
  'use strict';

  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));

  const CAT_META = {
    region: {label: '地理与流域区域', color: '#1b7a6e'},
    industry: {label: '国民经济归并行业', color: '#3b6e9c'},
    fuel_mineral: {label: '一次能源与矿产', color: '#c4761a'},
    tech_agent: {label: '源荷储技术主体', color: '#2c854a'},
    policy_mechanism: {label: '国家政策与市场机制', color: '#9c4136'},
    literature_report: {label: '权威机构与旗舰报告', color: '#6b539c'},
    metric_parameter: {label: '统计序列与技术经济参数', color: '#4c6770'}
  };

  const FAMILY_META = {
    'REL-METRIC-BELONGS-TO': '指标/参数归属',
    'REL-POLICY-EVOLVES-OR-TARGETS': '政策文号演进与作用对象',
    'REL-DOC-SUPPORTS-PARAMETER': '权威报告/政策核定参数',
    'REL-INDUSTRY-IO-UPSTREAM': '投入产出产业链上游拉动'
  };

  let graphPromise = null;

  function loadGraph() {
    if (!graphPromise) {
      graphPromise = fetch('./data/knowledge-graph.json')
        .then(r => {
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.json();
        })
        .then(kg => {
          const nodeMap = new Map();
          for (const n of kg.nodes) nodeMap.set(n.id, n);
          const adj = new Map();
          for (const n of kg.nodes) adj.set(n.id, []);
          for (const e of kg.edges) {
            if (adj.has(e.source)) adj.get(e.source).push({dir: 'out', neighbor: e.target, edge: e});
            if (adj.has(e.target)) adj.get(e.target).push({dir: 'in', neighbor: e.source, edge: e});
          }
          kg._nodeMap = nodeMap;
          kg._adj = adj;
          return kg;
        })
        .catch(err => {
          graphPromise = null;
          throw err;
        });
    }
    return graphPromise;
  }

  // Extract weight-ranked 1-hop or 2-hop local subgraph capped strictly at maxNodes (default 28)
  function extractLocalSubgraph(kg, centerId, hops = 2, allowedFamilies = null, maxNodes = 28) {
    const nodeMap = kg._nodeMap, adj = kg._adj;
    const center = nodeMap.get(centerId);
    if (!center) return {center: null, nodes: [], edges: [], totalRawNeighbors: 0, truncated: false};

    const raw1 = (adj.get(centerId) || []).filter(item => !allowedFamilies || allowedFamilies.has(item.edge.relFamily));
    // Deduplicate 1-hop neighbors keeping highest-weight edge
    const best1 = new Map();
    for (const item of raw1) {
      const prev = best1.get(item.neighbor);
      const score = item.edge.weight + Math.min(0.15, (nodeMap.get(item.neighbor)?.degree || 0) * 0.002);
      if (!prev || score > prev.score) best1.set(item.neighbor, {...item, score});
    }
    const sorted1 = [...best1.values()].sort((a, b) => b.score - a.score);
    const max1 = hops === 1 ? (maxNodes - 1) : Math.min(16, maxNodes - 1);
    const hop1List = sorted1.slice(0, max1);

    const chosenIds = new Set([centerId, ...hop1List.map(x => x.neighbor)]);
    const hop2List = [];

    if (hops >= 2 && chosenIds.size < maxNodes) {
      const cand2 = new Map();
      for (const h1 of hop1List) {
        const list2 = (adj.get(h1.neighbor) || []).filter(item =>
          !chosenIds.has(item.neighbor) && (!allowedFamilies || allowedFamilies.has(item.edge.relFamily))
        );
        for (const item of list2) {
          // Prefer non-leaf structural entities (tech, policy, report, industry, region) in hop 2 for clear reasoning chains
          const nObj = nodeMap.get(item.neighbor);
          const typeBonus = nObj && nObj.category !== 'metric_parameter' ? 0.14 : 0.0;
          const score = h1.edge.weight * 0.5 + item.edge.weight * 0.5 + typeBonus;
          const prev = cand2.get(item.neighbor);
          if (!prev || score > prev.score) {
            cand2.set(item.neighbor, {...item, parentHop1: h1.neighbor, score});
          }
        }
      }
      const sorted2 = [...cand2.values()].sort((a, b) => b.score - a.score);
      for (const c2 of sorted2) {
        if (chosenIds.size >= maxNodes) break;
        chosenIds.add(c2.neighbor);
        hop2List.push(c2);
      }
    }

    const totalRaw = best1.size + (hops >= 2 ? hop2List.length : 0);
    const subEdges = [];
    const seenE = new Set();
    for (const e of kg.edges) {
      if (allowedFamilies && !allowedFamilies.has(e.relFamily)) continue;
      if (chosenIds.has(e.source) && chosenIds.has(e.target)) {
        const k = e.source + '->' + e.target + ':' + e.relLabel;
        if (!seenE.has(k)) {
          seenE.add(k);
          subEdges.push(e);
        }
      }
    }

    return {
      center,
      hop1: hop1List.map(x => nodeMap.get(x.neighbor)),
      hop2: hop2List.map(x => ({node: nodeMap.get(x.neighbor), parentId: x.parentHop1})),
      allInteractions: sorted1,
      edges: subEdges,
      visibleCount: chosenIds.size,
      totalDirectCount: best1.size,
      truncated: best1.size > hop1List.length || chosenIds.size >= maxNodes
    };
  }

  // Render collision-free concentric radial SVG
  function renderSubgraphSvg(sub, opts = {}) {
    if (!sub.center) return '<p class="rt-empty">未找到对应图谱实体节点。</p>';
    const W = opts.width || 760, H = opts.height || 430;
    const cx = W / 2, cy = H / 2;
    const pos = new Map();
    pos.set(sub.center.id, {x: cx, y: cy, ring: 0, angle: 0});

    // Group hop1 by category so colors cluster cleanly around the ellipse
    const catOrder = Object.keys(CAT_META);
    const hop1Sorted = [...sub.hop1].sort((a, b) => catOrder.indexOf(a.category) - catOrder.indexOf(b.category));
    const n1 = hop1Sorted.length;
    const rx1 = W * 0.25, ry1 = H * 0.26;
    hop1Sorted.forEach((n, idx) => {
      const ang = -Math.PI / 2 + (2 * Math.PI * idx) / Math.max(1, n1);
      const stagger = n1 > 9 ? (idx % 2 === 0 ? 0.91 : 1.09) : 1.0;
      pos.set(n.id, {
        x: cx + rx1 * stagger * Math.cos(ang),
        y: cy + ry1 * stagger * Math.sin(ang),
        ring: 1,
        angle: ang
      });
    });

    // Place hop2 nodes near their hop1 parent angle on outer ellipse, then run angular repulsion so labels never collide
    const n2 = sub.hop2.length;
    if (n2 > 0) {
      const rx2 = W * 0.41, ry2 = H * 0.41;
      const outerAngles = sub.hop2.map((item, idx) => {
        const pPos = pos.get(item.parentId);
        const baseAng = pPos ? pPos.angle : (-Math.PI / 2 + 2 * Math.PI * idx / n2);
        return {node: item.node, angle: baseAng + ((idx % 3) - 1) * 0.14};
      }).sort((a, b) => a.angle - b.angle);

      const minSep = Math.min(0.26, (2 * Math.PI) / Math.max(n2 + 1, 8));
      for (let pass = 0; pass < 6; pass++) {
        for (let i = 0; i < outerAngles.length; i++) {
          const j = (i + 1) % outerAngles.length;
          let diff = outerAngles[j].angle - outerAngles[i].angle;
          if (j === 0) diff += 2 * Math.PI;
          if (diff < minSep) {
            const push = (minSep - diff) * 0.5;
            outerAngles[i].angle -= push;
            outerAngles[j].angle += push;
          }
        }
      }
      outerAngles.forEach((oa, idx) => {
        const stagger = n2 > 10 ? (idx % 2 === 0 ? 0.95 : 1.04) : 1.0;
        pos.set(oa.node.id, {
          x: Math.max(58, Math.min(W - 58, cx + rx2 * stagger * Math.cos(oa.angle))),
          y: Math.max(26, Math.min(H - 26, cy + ry2 * stagger * Math.sin(oa.angle))),
          ring: 2,
          angle: oa.angle
        });
      });
    }

    let defs = '<defs><marker id="kg-arrow" viewBox="0 0 10 10" refX="17" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="#7c9890"/></marker></defs>';
    let guideRings = '<ellipse cx="' + cx + '" cy="' + cy + '" rx="' + (W * 0.25).toFixed(1) + '" ry="' + (H * 0.26).toFixed(1) + '" fill="none" stroke="#e3ece9" stroke-dasharray="3 4"/>';
    if (n2 > 0) {
      guideRings += '<ellipse cx="' + cx + '" cy="' + cy + '" rx="' + (W * 0.41).toFixed(1) + '" ry="' + (H * 0.41).toFixed(1) + '" fill="none" stroke="#ebf1ef" stroke-dasharray="2 5"/>';
    }

    let edgeSvg = '';
    for (const e of sub.edges) {
      const p1 = pos.get(e.source), p2 = pos.get(e.target);
      if (!p1 || !p2) continue;
      const isPrimary = e.source === sub.center.id || e.target === sub.center.id;
      const mx = (p1.x + p2.x) / 2, my = (p1.y + p2.y) / 2;
      const dx = p2.x - p1.x, dy = p2.y - p1.y;
      const curveOffset = isPrimary ? 0 : 12;
      const qx = mx - (dy * 0.08) + (curveOffset ? 4 : 0), qy = my + (dx * 0.08);
      const stroke = e.relFamily === 'REL-POLICY-EVOLVES-OR-TARGETS' ? '#b86a5e'
        : e.relFamily === 'REL-INDUSTRY-IO-UPSTREAM' ? '#5882ab'
        : e.relFamily === 'REL-DOC-SUPPORTS-PARAMETER' ? '#816bb0'
        : '#7fa198';
      edgeSvg += '<path d="M' + p1.x.toFixed(1) + ' ' + p1.y.toFixed(1) + ' Q' + qx.toFixed(1) + ' ' + qy.toFixed(1) + ' ' + p2.x.toFixed(1) + ' ' + p2.y.toFixed(1) + '" fill="none" stroke="' + stroke + '" stroke-width="' + (isPrimary ? '1.75' : '1.15') + '" stroke-opacity="' + (isPrimary ? '0.82' : '0.48') + '" marker-end="url(#kg-arrow)"><title>' + esc(e.relLabel + '：' + e.evidence) + '</title></path>';
      if (isPrimary && n1 <= 12) {
        const lx = p1.x * 0.45 + p2.x * 0.55, ly = p1.y * 0.45 + p2.y * 0.55;
        edgeSvg += '<text x="' + lx.toFixed(1) + '" y="' + (ly - 3).toFixed(1) + '" text-anchor="middle" font-size="9.2" fill="#49655e" opacity="0.88">' + esc(e.relLabel.slice(0, 8)) + '</text>';
      }
    }

    const allNodes = [sub.center, ...sub.hop1, ...sub.hop2.map(x => x.node)];
    let nodeSvg = '';
    for (const n of allNodes) {
      const p = pos.get(n.id);
      if (!p) continue;
      const color = CAT_META[n.category]?.color || '#0d5c52';
      const isCenter = p.ring === 0;
      const r = isCenter ? 15 : (p.ring === 1 ? 9.5 : 7);
      const fontSize = isCenter ? 11.5 : (p.ring === 1 ? 10.2 : 9.3);
      const labelY = isCenter ? (p.y + r + 14) : (p.y < cy ? p.y - r - 5 : p.y + r + 11);
      nodeSvg += '<g class="kg-node-group" data-kg-node="' + esc(n.id) + '" role="button" tabindex="0" aria-label="' + esc(n.label) + '">' +
        (isCenter ? '<circle cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="21" fill="' + color + '" opacity="0.16"/>' : '') +
        '<circle class="kg-node-dot" cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="' + r + '" fill="' + color + '" stroke="#ffffff" stroke-width="2"/>' +
        '<text x="' + p.x.toFixed(1) + '" y="' + labelY.toFixed(1) + '" text-anchor="middle" font-size="' + fontSize + '" font-weight="' + (isCenter ? '700' : '600') + '" fill="#122e28" paint-order="stroke" stroke="#ffffff" stroke-width="3" stroke-linejoin="round">' + esc(n.shortLabel || n.label) + '</text>' +
        '<title>' + esc('[' + (CAT_META[n.category]?.label || n.category) + '] ' + n.label + ' (' + n.id + ') — 点击切换为中心节点') + '</title>' +
      '</g>';
    }

    return '<div class="kg-svg-stage"><svg class="kg-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(sub.center.label + '局部关联知识图谱') + '">' + defs + guideRings + edgeSvg + nodeSvg + '</svg></div>';
  }

  function legendHtml() {
    return '<div class="kg-legend">' + Object.values(CAT_META).map(m => '<span><i style="background:' + m.color + '"></i>' + esc(m.label) + '</span>').join('') + '</div>';
  }

  // BFS Deterministic Transmission Path Finder (supports up to 5 hops across verified edges)
  function findTransmissionPath(kg, startId, goalId) {
    if (startId === goalId) return [];
    const adj = kg._adj;
    const queue = [[startId]];
    const visited = new Set([startId]);
    const edgeUsed = new Map();

    while (queue.length) {
      const path = queue.shift();
      const curr = path.at(-1);
      if (path.length > 6) continue;
      const neighbors = [...(adj.get(curr) || [])].sort((a, b) => b.edge.weight - a.edge.weight);
      for (const item of neighbors) {
        const nxt = item.neighbor;
        if (visited.has(nxt)) continue;
        visited.add(nxt);
        edgeUsed.set(curr + '::' + nxt, item);
        const nextPath = [...path, nxt];
        if (nxt === goalId) {
          const hops = [];
          for (let i = 0; i < nextPath.length - 1; i++) {
            const u = nextPath[i], v = nextPath[i + 1];
            const link = edgeUsed.get(u + '::' + v);
            hops.push({from: kg._nodeMap.get(u), to: kg._nodeMap.get(v), dir: link.dir, edge: link.edge});
          }
          return hops;
        }
        queue.push(nextPath);
      }
    }
    return null;
  }

  /* =========================================================================
   * 1. FULL WORKBENCH EXPLORER (#graph)
   * ========================================================================= */
  const PRESET_ANCHORS = [
    ['REG-CN-GD', '广东（负荷与受端枢纽）'],
    ['TECH-GEN-COAL', '燃煤发电机组'],
    ['POL-DOC-vpp-814', '虚拟电厂发展政策'],
    ['IND-SEC-2-ELECMACH', '电气机械与光伏锂电制造'],
    ['PARAM-BESS-4H-CAPEX', '4h锂电储能造价基准'],
    ['TECH-DC-TRAIN', 'AI智算训练集群'],
    ['REG-BASIN-LANCANG', '澜沧江水电流域']
  ];

  async function renderExplorer(mount, initialFocus) {
    const _ms = window.LabIntelData?.metaStats;
    const _statHint = _ms ? ('（' + _ms.kgNodes + ' 个规范实体 · ' + _ms.kgEdges + ' 条可机械验证关系）') : '';
    mount.innerHTML = '<div class="kg-wrap"><p class="rt-empty">正在加载确定性领域知识图谱' + _statHint + '…</p></div>';
    let kg;
    try {
      kg = await loadGraph();
    } catch (err) {
      mount.innerHTML = '<p class="rt-empty">加载领域知识图谱失败：' + esc(err.message) + '</p>';
      return;
    }

    let centerId = (initialFocus && kg._nodeMap.has(initialFocus)) ? initialFocus : 'REG-CN-GD';
    let hops = 2;
    let catFilter = 'all';
    let searchText = '';
    let activeFamilies = new Set(Object.keys(FAMILY_META));
    let pathStart = 'IND-SEC-2-ELECMACH';
    let pathGoal = 'FUEL-COAL-THERMAL';

    // Core high-degree selectable nodes for path tracer dropdowns
    const hubNodes = [...kg.nodes]
      .filter(n => n.degree > 0 && (n.category !== 'metric_parameter' || n.id.startsWith('PARAM-')))
      .sort((a, b) => b.degree - a.degree);

    function redraw() {
      const sub = extractLocalSubgraph(kg, centerId, hops, activeFamilies, kg.frontendRenderCap || 28);
      const cNode = sub.center || kg.nodes[0];
      const q = searchText.trim().toLowerCase();
      const matchingNodes = kg.nodes.filter(n =>
        (n.degree > 0 || Boolean(q)) &&
        (catFilter === 'all' || n.category === catFilter) &&
        (!q || (n.label + ' ' + n.id + ' ' + (n.code || '')).toLowerCase().includes(q))
      ).sort((a, b) => (b.degree - a.degree) || a.id.localeCompare(b.id)).slice(0, 60);

      const pathResult = findTransmissionPath(kg, pathStart, pathGoal);

      const wrap = document.createElement('div');
      wrap.className = 'kg-wrap';
      wrap.innerHTML =
        '<div class="kg-toolbar">' +
          '<label>实体大类 <select data-cat><option value="all">全部七类标准实体（' + kg.stats.totalNodes + '）</option>' +
            Object.entries(CAT_META).map(([k, v]) => '<option value="' + k + '"' + (k === catFilter ? ' selected' : '') + '>' + esc(v.label) + '</option>').join('') +
          '</select></label>' +
          '<label>检索定位 <input type="text" data-search value="' + esc(searchText) + '" placeholder="搜政策文号、省份、行业、指标编码…" style="width:190px"></label>' +
          '<label>中心实体 <select data-center style="max-width:250px">' +
            (matchingNodes.some(n => n.id === centerId) ? '' : '<option value="' + esc(cNode.id) + '" selected>' + esc(cNode.label) + '</option>') +
            matchingNodes.map(n => '<option value="' + esc(n.id) + '"' + (n.id === centerId ? ' selected' : '') + '>[' + esc(CAT_META[n.category]?.label.slice(0, 2) || '') + '] ' + esc(n.label) + (n.degree > 0 ? ' (' + n.degree + ')' : ' [暂未建立关联]') + '</option>').join('') +
          '</select></label>' +
          '<label>展开跳数 <select data-hops><option value="1"' + (hops === 1 ? ' selected' : '') + '>1 跳直接关联</option><option value="2"' + (hops === 2 ? ' selected' : '') + '>1—2 跳传导关联</option></select></label>' +
          '<a class="s2-btn is-ghost" href="#ontology" style="text-decoration:none">对照七类标准词表 ↗</a>' +
        '</div>' +
        '<div class="kg-presets"><span>典型锚点：</span>' +
          PRESET_ANCHORS.filter(([id]) => kg._nodeMap.has(id)).map(([id, lbl]) =>
            '<button type="button" class="kg-chip' + (id === centerId ? ' is-active' : '') + '" data-preset="' + esc(id) + '">' + esc(lbl) + '</button>'
          ).join('') +
        '</div>' +
        '<div class="kg-main-grid">' +
          '<div class="kg-canvas-card">' +
            '<div class="kg-canvas-head">' +
              '<h3>中心实体局部关联子图：' + esc(cNode.label) + '</h3>' +
              '<span class="kg-cap-badge">已展示核心 ' + sub.visibleCount + ' 节点 / ' + sub.edges.length + ' 条有向边（单视图上限 ' + (kg.frontendRenderCap || 28) + ' 节点）</span>' +
            '</div>' +
            legendHtml() +
            renderSubgraphSvg(sub, {width: 760, height: 430}) +
            '<div style="display:flex;flex-wrap:wrap;gap:0.65rem;margin-top:0.55rem;font-size:0.79rem;color:#4a635d">' +
              Object.entries(FAMILY_META).map(([fid, flbl]) =>
                '<label style="display:inline-flex;align-items:center;gap:0.3rem;cursor:pointer"><input type="checkbox" data-fam="' + fid + '"' + (activeFamilies.has(fid) ? ' checked' : '') + '> ' + esc(flbl) + '（' + (kg.stats.edgesByFamily?.[fid] || 0) + '）</label>'
              ).join('') +
            '</div>' +
          '</div>' +
          '<div class="kg-side-card">' +
            '<h3 class="kg-inspector-title">' + esc(cNode.label) + '</h3>' +
            (window.LabSelections?.graph(cNode, sub.allInteractions, kg._nodeMap) || '') +
            '<div class="kg-inspector-meta">' +
              '<span class="s2-tag">' + esc(CAT_META[cNode.category]?.label || cNode.category) + '</span>' +
              '<span>编码：<code>' + esc(cNode.id) + '</code></span>' +
              (cNode.route ? '<a href="' + esc(cNode.route) + '" style="color:#0d5c52;font-weight:600">穿透查阅业务原页 ↗</a>' : '') +
            '</div>' +
            '<p style="margin:0 0 0.5rem;font-size:0.81rem;color:#49635d">直接关联有向三元组（共 <strong>' + sub.allInteractions.length + '</strong> 条，每条均附机械核验规则与出处）：</p>' +
            '<div class="kg-edge-list">' +
              (sub.allInteractions.length ? sub.allInteractions.map(item => {
                const nb = kg._nodeMap.get(item.neighbor);
                const arrowTxt = item.dir === 'out' ? '→ ' : '← ';
                return '<div class="kg-edge-item">' +
                  '<div class="kg-edge-top"><span class="kg-edge-rel">' + arrowTxt + esc(item.edge.relLabel) + '</span><small style="color:#667f78"><code>' + esc(item.edge.rule) + '</code></small></div>' +
                  '<div><button type="button" class="kg-edge-target" data-jump="' + esc(nb.id) + '">' + esc(nb.label) + '</button> ' +
                    (nb.route ? '<a href="' + esc(nb.route) + '" style="font-size:0.75rem;color:#0d5c52">原页↗</a>' : '') + '</div>' +
                  '<div class="kg-edge-ev">' + esc(item.edge.evidence) + '</div>' +
                '</div>';
              }).join('') : (cNode.degree === 0
                ? '<p class="rt-empty">该实体属于标准词表预注册节点（编码 <code>' + esc(cNode.id) + '</code>），当前纯规则关系库中<strong>暂未建立关联连边</strong>。</p>'
                : '<p class="rt-empty">当前筛选关系类型下暂无直接边。</p>')) +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="kg-path-card">' +
          '<h3 style="margin:0 0 0.35rem;font-size:1rem;color:#12312a">确定性传导路径追踪器（跨层级证据链穿透）</h3>' +
          '<p class="s2-sub" style="margin:0 0 0.65rem">在已核验的四类确定性关系网中检索任意两类实体间的最短高权重传导链条（例如从下游“电气机械制造业”沿投入产出、技术主体、燃料与政策穿透至“动力煤”或具体观测序列）。</p>' +
          '<div class="kg-toolbar" style="padding:0.65rem 0.85rem">' +
            '<label>起点实体 <select data-pstart style="max-width:240px">' +
              hubNodes.map(n => '<option value="' + esc(n.id) + '"' + (n.id === pathStart ? ' selected' : '') + '>' + esc(n.label) + '</option>').join('') +
            '</select></label>' +
            '<span>→</span>' +
            '<label>终点实体 <select data-pgoal style="max-width:240px">' +
              hubNodes.map(n => '<option value="' + esc(n.id) + '"' + (n.id === pathGoal ? ' selected' : '') + '>' + esc(n.label) + '</option>').join('') +
            '</select></label>' +
          '</div>' +
          '<div class="kg-path-steps">' +
            (pathResult === null
              ? '<p class="rt-empty">所选两节点在一期确定性规则网中暂无 6 跳以内连通路径。</p>'
              : pathResult.length === 0
                ? '<p class="rt-empty">起点与终点相同，请选择不同实体以观察传导链条。</p>'
                : pathResult.map((hop, idx) =>
                  '<div class="kg-path-hop">' +
                    '<span class="s2-tag">第 ' + (idx + 1) + ' 跳</span>' +
                    '<button type="button" class="kg-edge-target" data-jump="' + esc(hop.from.id) + '">' + esc(hop.from.label) + '</button>' +
                    '<span style="color:#0d5c52;font-weight:600">' + (hop.dir === 'out' ? '—[' + esc(hop.edge.relLabel) + ']→' : '←[' + esc(hop.edge.relLabel) + ']—') + '</span>' +
                    '<button type="button" class="kg-edge-target" data-jump="' + esc(hop.to.id) + '">' + esc(hop.to.label) + '</button>' +
                    '<small style="color:#5a736d;flex-basis:100%">核验依据：' + esc(hop.edge.evidence) + '</small>' +
                  '</div>'
                ).join('')
            ) +
          '</div>' +
        '</div>';

      mount.replaceChildren(wrap);

      wrap.querySelector('[data-cat]').addEventListener('change', e => { catFilter = e.target.value; redraw(); });
      const sInp = wrap.querySelector('[data-search]');
      sInp.addEventListener('input', e => {
        searchText = e.target.value;
        redraw();
        const nxt = mount.querySelector('[data-search]');
        if (nxt) { nxt.focus(); nxt.setSelectionRange(searchText.length, searchText.length); }
      });
      wrap.querySelector('[data-center]').addEventListener('change', e => { centerId = e.target.value; redraw(); });
      wrap.querySelector('[data-hops]').addEventListener('change', e => { hops = Number(e.target.value); redraw(); });
      wrap.querySelector('[data-pstart]').addEventListener('change', e => { pathStart = e.target.value; redraw(); });
      wrap.querySelector('[data-pgoal]').addEventListener('change', e => { pathGoal = e.target.value; redraw(); });

      wrap.querySelectorAll('[data-preset]').forEach(b => b.addEventListener('click', () => { centerId = b.dataset.preset; redraw(); }));
      wrap.querySelectorAll('[data-jump]').forEach(b => b.addEventListener('click', () => { centerId = b.dataset.jump; redraw(); }));
      wrap.querySelectorAll('[data-kg-node]').forEach(g => g.addEventListener('click', () => { centerId = g.dataset.kgNode; redraw(); }));
      wrap.querySelectorAll('[data-fam]').forEach(cb => cb.addEventListener('change', () => {
        if (cb.checked) activeFamilies.add(cb.dataset.fam);
        else if (activeFamilies.size > 1) activeFamilies.delete(cb.dataset.fam);
        else cb.checked = true;
        redraw();
      }));
    }

    redraw();
  }

  /* =========================================================================
   * 2. EMBEDDED COMPACT 1-2 HOP WIDGET (for #policy, #energy, #series, #tools/params)
   * ========================================================================= */
  async function mountWidget(container, lookupType, rawId) {
    if (!container || !rawId) return;
    let kg;
    try {
      kg = await loadGraph();
    } catch {
      return;
    }
    const mapByType = {
      policy: kg.lookup?.byPolicyId,
      energy: kg.lookup?.byEnergyId,
      series: kg.lookup?.bySeriesCode,
      param: kg.lookup?.byParamId,
      node: null
    };
    let activeId = lookupType === 'node' ? rawId : mapByType[lookupType]?.[rawId];
    if (!activeId || !kg._nodeMap.has(activeId)) return;

    let hops = 2;

    function drawEmbed() {
      const sub = extractLocalSubgraph(kg, activeId, hops, null, 20);
      if (!sub.center) return;
      container.innerHTML =
        '<section class="kg-embed-box" aria-label="领域知识图谱局部关联视图">' +
          '<div class="kg-embed-head">' +
            '<h3>领域知识图谱 · 1—2 跳确定性关联穿透（' + esc(sub.center.shortLabel || sub.center.label) + '）</h3>' +
            '<div class="kg-embed-controls">' +
              '<button type="button" class="kg-chip' + (hops === 1 ? ' is-active' : '') + '" data-ehop="1">1 跳</button>' +
              '<button type="button" class="kg-chip' + (hops === 2 ? ' is-active' : '') + '" data-ehop="2">2 跳</button>' +
              '<a class="kg-chip" href="#graph/' + encodeURIComponent(activeId) + '" style="text-decoration:none">全屏图谱与路径追踪 ↗</a>' +
            '</div>' +
          '</div>' +
          '<div class="kg-embed-grid">' +
            '<div>' + renderSubgraphSvg(sub, {width: 620, height: 300}) + '</div>' +
            '<div class="kg-edge-list" style="max-height:295px">' +
              sub.allInteractions.slice(0, 12).map(item => {
                const nb = kg._nodeMap.get(item.neighbor);
                return '<div class="kg-edge-item">' +
                  '<div class="kg-edge-top"><span class="kg-edge-rel">' + (item.dir === 'out' ? '→ ' : '← ') + esc(item.edge.relLabel) + '</span></div>' +
                  '<div><button type="button" class="kg-edge-target" data-enode="' + esc(nb.id) + '">' + esc(nb.label) + '</button> ' +
                    (nb.route ? '<a href="' + esc(nb.route) + '" style="font-size:0.74rem;color:#0d5c52">查阅↗</a>' : '') + '</div>' +
                  '<div class="kg-edge-ev">' + esc(item.edge.evidence) + '</div>' +
                '</div>';
              }).join('') +
            '</div>' +
          '</div>' +
        '</section>';

      container.querySelectorAll('[data-ehop]').forEach(b => b.addEventListener('click', () => { hops = Number(b.dataset.ehop); drawEmbed(); }));
      container.querySelectorAll('[data-enode]').forEach(b => b.addEventListener('click', () => { activeId = b.dataset.enode; drawEmbed(); }));
      container.querySelectorAll('[data-kg-node]').forEach(g => g.addEventListener('click', () => { activeId = g.dataset.kgNode; drawEmbed(); }));
    }

    drawEmbed();
  }

  window.LabKnowledgeGraph = {
    load: loadGraph,
    renderExplorer,
    mountWidget
  };
})();
