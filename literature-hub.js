(() => {
  'use strict';

  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let litCache, paramCache, ontCache;

  async function loadLit() {
    if (!litCache) litCache = fetch('./data/literature/catalog.json').then(r => { if (!r.ok) throw new Error(); return r.json(); }).catch(e => { litCache = null; throw e; });
    return litCache;
  }
  async function loadParams() {
    if (!paramCache) paramCache = fetch('./data/literature/verified-parameters.json').then(r => { if (!r.ok) throw new Error(); return r.json(); }).catch(e => { paramCache = null; throw e; });
    return paramCache;
  }
  async function loadOntology() {
    if (!ontCache) ontCache = fetch('./data/ontology/entity-glossary.json').then(r => { if (!r.ok) throw new Error(); return r.json(); }).catch(e => { ontCache = null; throw e; });
    return ontCache;
  }

  function downloadBlob(filename, content, mime) {
    const blob = new Blob([content], {type: mime});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  function exportParamsCsv(entries) {
    const header = ['参数编码','关联实体编码','参数名称','分类','推荐基准值','取值下限','取值上限','单位','适用地区','适用场景条件','来源文献或报告','发布机构或期刊','年份','出处链接','原文依据句'];
    const rows = entries.map(e => [
      e.paramId, e.entityId, e.name, e.category, e.recommendedBase ?? '',
      Array.isArray(e.valueRange) ? e.valueRange[0] : '', Array.isArray(e.valueRange) ? e.valueRange[1] : '',
      e.unit, e.region, e.scenarioCondition || '', e.sourceTitle, e.sourceOrgOrJournal, e.year, e.doiOrUrl, e.evidenceQuote,
    ].map(v => '"' + String(v ?? '').replace(/"/g, '""') + '"').join(','));
    downloadBlob('verified-technical-economic-parameters.csv', '\ufeff' + [header.join(','), ...rows].join('\r\n'), 'text/csv;charset=utf-8');
  }

  async function renderLiterature(mount, focus) {
    let tab = focus === 'params' ? 'params' : focus === 'ingest' ? 'ingest' : 'papers';
    mount.innerHTML = `
      <div class="s1-wrap">
        <div class="s1-tabs" role="tablist" aria-label="学术文献题录跟踪与参数库分栏">
          <button type="button" data-lit-tab="papers" aria-pressed="${tab === 'papers'}">国内外期刊与预印本题录跟踪</button>
          <button type="button" data-lit-tab="params" aria-pressed="${tab === 'params'}">已核录技术经济基准参数表</button>
          <button type="button" data-lit-tab="ingest" aria-pressed="${tab === 'ingest'}">人工参数录入与外部公开资料准入规范</button>
        </div>
        <div id="s1-lit-body"></div>
      </div>`;
    const body = mount.querySelector('#s1-lit-body');

    async function drawPapers() {
      body.innerHTML = '<p class="s1-notice">正在读取国内外核心期刊与预印本题录跟踪目录…</p>';
      let cat;
      try { cat = await loadLit(); } catch {
        body.innerHTML = '<p class="s1-notice is-guard">文献跟踪目录加载失败。</p>';
        return;
      }
      const papers = cat.papers || [];
      const topics = [...new Set(papers.flatMap(p => p.topics || []))].sort((a, b) => a.localeCompare(b, 'zh-CN'));
      let dom = '', top = '', oaOnly = false, kw = '', activeDraft = null;

      function update() {
        const q = kw.trim().toLowerCase();
        const hits = papers.filter(p =>
          (!dom || p.domain === dom) &&
          (!top || (p.topics || []).includes(top)) &&
          (!oaOnly || p.isOpenAccess) &&
          (!q || [p.title, p.journal, ...(p.authors || []), ...(p.topics || []), ...(p.methods || []), p.abstract].join(' ').toLowerCase().includes(q))
        );
        body.innerHTML = `
          <div class="s1-notice">
            <strong>通道定位说明</strong>：${esc(cat.positioningNote)}（当前收录 <b>${papers.length}</b> 篇，其中开放获取全文 <b>${cat.oaCount || 0}</b> 篇，最近同步：${esc((cat.updatedAt || '').slice(0, 10))}）。
          </div>
          <div class="s1-card">
            <div class="s1-controls">
              <label>方向
                <select id="lit-dom">
                  <option value="">全部方向</option>
                  ${['硬科学','软科学','软硬交叉'].map(d => `<option value="${d}" ${d === dom ? 'selected' : ''}>${d}</option>`).join('')}
                </select>
              </label>
              <label>研究主题
                <select id="lit-top">
                  <option value="">全部主题</option>
                  ${topics.map(t => `<option value="${esc(t)}" ${t === top ? 'selected' : ''}>${esc(t)}</option>`).join('')}
                </select>
              </label>
              <label><input id="lit-oa" type="checkbox" ${oaOnly ? 'checked' : ''}> 仅看开放获取（OA）</label>
              <input id="lit-q" type="search" value="${esc(kw)}" placeholder="搜索标题、期刊、方法或关键词…">
              <span style="font-size:0.83rem;color:#526661">匹配 <b>${hits.length}</b> 篇</span>
            </div>
            ${activeDraft ? `<div class="s1-card" style="background:#f7f9f8">
              <div class="s1-card-head">
                <div><h3>参数人工核录辅助 JSON 草稿（核对全文数值后填入 data/ingest/）</h3></div>
                <div class="s1-controls">
                  <button type="button" class="s1-btn" id="lit-dl-draft">下载此 JSON 草稿 ↓</button>
                  <button type="button" class="s1-btn" id="lit-close-draft">关闭</button>
                </div>
              </div>
              <pre class="s1-draft-box">${esc(activeDraft)}</pre>
            </div>` : ''}
            <div class="s1-list">
              ${hits.map((p, idx) => `<article class="s1-item">
                <div class="s1-item-top">
                  <div style="display:flex;flex-wrap:wrap;gap:0.4rem;align-items:center">
                    <span class="s1-tag ${p.domain === '硬科学' ? 'is-ok' : p.domain === '软科学' ? 'is-warn' : 'is-neutral'}">${esc(p.domain)}</span>
                    ${p.isOpenAccess ? '<span class="s1-tag is-oa">开放获取 OA</span>' : ''}
                    <strong>${esc(p.journal)}</strong>
                    <span>· ${esc(p.pubDate)}</span>
                  </div>
                  <div style="display:flex;gap:0.4rem;flex-wrap:wrap">
                    ${(p.methods || []).map(m => `<span class="s1-tag is-neutral">${esc(m)}</span>`).join('')}
                  </div>
                </div>
                <h3><a href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">${esc(p.title)} ↗</a></h3>
                <p style="font-size:0.8rem;color:#5b6e69">${esc((p.authors || []).join(', ') || '作者见原文')} · 主题：${esc((p.topics || []).join(' / '))}</p>
                ${p.abstract ? `<p>${esc(p.abstract)}</p>` : ''}
                ${p.candidateHint ? `<div class="s1-quote"><strong>[摘要候选数值提示 · 需核对全文后入库]</strong> ${esc(p.candidateHint)}</div>` : ''}
                <div class="s1-controls" style="margin-top:0.2rem">
                  <a class="s1-btn" href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">查看原文 / DOI ↗</a>
                  <button type="button" class="s1-btn" data-make-draft="${idx}">生成人工参数录入 JSON 草稿</button>
                </div>
              </article>`).join('') || '<p>无匹配文献记录。</p>'}
            </div>
          </div>`;

        body.querySelector('#lit-dom')?.addEventListener('change', e => { dom = e.target.value; update(); });
        body.querySelector('#lit-top')?.addEventListener('change', e => { top = e.target.value; update(); });
        body.querySelector('#lit-oa')?.addEventListener('change', e => { oaOnly = e.target.checked; update(); });
        body.querySelector('#lit-q')?.addEventListener('input', e => { kw = e.target.value; update(); });
        body.querySelector('#lit-close-draft')?.addEventListener('click', () => { activeDraft = null; update(); });
        body.querySelector('#lit-dl-draft')?.addEventListener('click', () => {
          if (activeDraft) downloadBlob('parameter-draft.json', activeDraft, 'application/json;charset=utf-8');
        });
        body.querySelectorAll('[data-make-draft]').forEach(btn => {
          btn.addEventListener('click', () => {
            const item = hits[Number(btn.dataset.makeDraft)];
            if (!item) return;
            const draftObj = {
              schemaVersion: 1,
              entries: [{
                paramId: 'PARAM-CUSTOM-' + (item.year || 2026) + '-001',
                entityId: 'TECH-DC-TRAIN',
                name: '[请填写参数标准名称]',
                category: (item.topics && item.topics[0]) || '技术经济基准参数',
                recommendedBase: null,
                valueRange: [null, null],
                unit: '[请填写单位]',
                region: '[请填写样本地区/电网]',
                scenarioCondition: '[请核对全文填写实验或边界条件]',
                sourceType: '学术期刊/预印本',
                sourceTitle: item.title,
                sourceOrgOrJournal: item.journal,
                year: item.year || 2026,
                doiOrUrl: item.url,
                evidenceQuote: item.candidateHint || '[请粘贴包含该参数数值的原文原句以供溯源核验]',
                verifiedStatus: 'pending_manual_verification',
              }],
            };
            activeDraft = JSON.stringify(draftObj, null, 2);
            update();
          });
        });
      }
      update();
    }

    async function drawParams() {
      body.innerHTML = '<p class="s1-notice">正在读取已核录技术经济基准参数表…</p>';
      let pd;
      try { pd = await loadParams(); } catch {
        body.innerHTML = '<p class="s1-notice is-guard">技术经济参数表加载失败。</p>';
        return;
      }
      const entries = pd.entries || [];
      const cats = [...new Set(entries.map(e => e.category))];
      let cat = '', kw = '';

      function update() {
        const q = kw.trim().toLowerCase();
        const hits = entries.filter(e =>
          (!cat || e.category === cat) &&
          (!q || [e.name, e.category, e.region, e.sourceTitle, e.sourceOrgOrJournal, e.evidenceQuote, e.entityId].join(' ').toLowerCase().includes(q))
        );
        body.innerHTML = `
          <div class="s1-notice">
            <strong>严谨溯源准则</strong>：以下 <b>${entries.length}</b> 项首批核心技术经济参数均经人工核对公开政策文件或国际权威机构报告（LBNL、NREL ATB、NERC、ENTSO-E、中电联、国家发改委/能源局），逐条绑定领域知识图谱实体编码与原文依据句。
          </div>
          <div class="s1-card">
            <div class="s1-card-head">
              <div class="s1-controls">
                <label>参数类别
                  <select id="pm-cat">
                    <option value="">全部类别</option>
                    ${cats.map(c => `<option value="${esc(c)}" ${c === cat ? 'selected' : ''}>${esc(c)}</option>`).join('')}
                  </select>
                </label>
                <input id="pm-q" type="search" value="${esc(kw)}" placeholder="检索 PUE、容量电价、储能、同时率、最小出力…">
              </div>
              <button type="button" class="s1-btn" id="pm-export">导出参数对照表 CSV ↓</button>
            </div>
            <div class="s1-table-wrap">
              <table class="s1-table">
                <thead><tr><th>参数名称与图谱实体</th><th>类别</th><th class="num">基准值 / 区间</th><th>单位</th><th>适用范围与边界条件</th><th>权威出处与原文依据</th></tr></thead>
                <tbody>
                  ${hits.map(e => `<tr>
                    <td><strong>${esc(e.name)}</strong><br><small style="color:#526661">${esc(e.paramId)} · 实体 <a href="#ontology">${esc(e.entityId)}</a></small></td>
                    <td><span class="s1-tag is-neutral">${esc(e.category)}</span></td>
                    <td class="num"><b>${e.recommendedBase ?? '—'}</b><br><small>[${Array.isArray(e.valueRange) ? e.valueRange.join(' ~ ') : '—'}]</small></td>
                    <td>${esc(e.unit)}</td>
                    <td><strong>${esc(e.region)}</strong><br><small style="color:#465c57">${esc(e.scenarioCondition)}</small></td>
                    <td><a href="${esc(e.doiOrUrl)}" target="_blank" rel="noopener noreferrer">${esc(e.sourceOrgOrJournal)} (${e.year}) ↗</a><br><small style="color:#526661">${esc(e.evidenceQuote)}</small></td>
                  </tr>`).join('') || '<tr><td colspan="6">无匹配参数。</td></tr>'}
                </tbody>
              </table>
            </div>
          </div>`;
        body.querySelector('#pm-cat')?.addEventListener('change', e => { cat = e.target.value; update(); });
        body.querySelector('#pm-q')?.addEventListener('input', e => { kw = e.target.value; update(); });
        body.querySelector('#pm-export')?.addEventListener('click', () => exportParamsCsv(hits));
      }
      update();
    }

    function drawIngestGuide() {
      body.innerHTML = `
        <div class="s1-notice is-guard">
          <strong>公开仓库与本地非公开数据双重防呆红线（对应仓库 <code>data/ingest/README.md</code>）</strong><br>
          1. <code>data/ingest/</code> 目录<strong>仅限离线整编导入已公开发布的聚合统计资料与公开学术文献参数</strong>（提交前须通过 <code>python3 scripts/validate_ingest.py</code> 来源完整性与敏感特征词阻断校验）。<br>
          2. <strong>严禁放入</strong>任何未公开内部统计快报、调度台账、企业户号报装明细或标有“内部参阅/秘密/未公开”的资料。<br>
          3. 研究人员手头非公开业务表格未来在定量工具中统一通过浏览器原生 <code>FileReader</code> <strong>纯本地内存即时读取运算（零网络请求、绝不写入 localStorage 本地存储，关闭页面即彻底清空）</strong>。
        </div>
        <div class="s1-grid-2">
          <section class="s1-card">
            <h3>1. 技术经济参数人工辅助录入标准模板</h3>
            <p>阅读核心期刊全文或 NREL/LBNL/IEA 公开报告附表后，按此 JSON 规范填写参数区间、关联图谱实体编码及原文核对句。</p>
            <div><a class="s1-btn" download href="./data/ingest/parameter-entry-template.json">下载 parameter-entry-template.json ↓</a></div>
          </section>
          <section class="s1-card">
            <h3>2. 外部公开聚合统计序列整编模板</h3>
            <p>适用于整编导入各省统计公报、统计年鉴能源平衡表及中电联公开简况中的月度/年度聚合统计序列。</p>
            <div><a class="s1-btn" download href="./data/ingest/public-series-template.csv">下载 public-series-template.csv ↓</a></div>
          </section>
        </div>`;
    }

    const switchTab = next => {
      tab = next;
      mount.querySelectorAll('[data-lit-tab]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.litTab === tab)));
      if (tab === 'papers') drawPapers();
      else if (tab === 'params') drawParams();
      else drawIngestGuide();
    };
    mount.querySelector('.s1-tabs').addEventListener('click', e => {
      const b = e.target.closest('[data-lit-tab]');
      if (b) switchTab(b.dataset.litTab);
    });
    switchTab(tab);
  }

  async function renderOntology(mount) {
    mount.innerHTML = '<p class="s1-notice">正在读取领域知识图谱七类标准实体词表…</p>';
    let ont, kg = null;
    try {
      [ont, kg] = await Promise.all([
        loadOntology(),
        (window.LabKnowledgeGraph && typeof window.LabKnowledgeGraph.load === 'function'
          ? window.LabKnowledgeGraph.load().catch(() => null)
          : fetch('./data/knowledge-graph.json').then(r => r.ok ? r.json() : null).catch(() => null))
      ]);
    } catch {
      mount.innerHTML = '<p class="s1-notice is-guard">领域知识图谱标准实体词表加载失败。</p>';
      return;
    }
    const degMap = new Map((kg?.nodes || []).map(n => [n.id, Number(n.degree || 0)]));
    const connectedTotal = kg?.nodes ? kg.nodes.filter(n => Number(n.degree || 0) > 0).length : (window.LabIntelData?.metaStats?.kgConnectedNodes || 520);
    const isolatedTotal = Math.max(0, Number(ont.totalEntities || 0) - connectedTotal);
    const cats = Object.entries(ont.categorySummary || {});
    let curCat = 'tech_agent', kw = '';

    function draw() {
      const q = kw.trim().toLowerCase();
      const pool = curCat ? [[curCat, ont.entities[curCat] || []]] : Object.entries(ont.entities || {});
      const rows = [];
      for (const [ck, items] of pool) {
        const cLabel = ont.categorySummary?.[ck]?.label || ck;
        for (const it of items) {
          const text = [it.id, it.name, ...(it.aliases || []), it.subType || '', it.sectorGroup || '', it.gbCode || '', it.docNumber || '', it.topic || '', it.region || ''].join(' ').toLowerCase();
          if (!q || text.includes(q)) rows.push({catKey: ck, catLabel: cLabel, item: it});
        }
      }

      mount.innerHTML = `
        <div class="s1-wrap">
          <div class="s1-notice">
            <strong>纯规则可机械验证图谱规范（共 7 大类、${ont.totalEntities} 个唯一标准编码实体；其中 ${connectedTotal} 个已建立图谱连边，${isolatedTotal} 个预注册词表节点标注“暂未建立关联”）</strong>：${esc(ont.designPolicy)}
            <a class="s1-btn" style="margin-left:0.5rem" download href="./data/ontology/entity-glossary.json">下载完整标准实体词表 JSON ↓</a>
          </div>
          <div class="s1-kpi-grid">
            ${cats.map(([k, info]) => `<div class="s1-kpi" style="cursor:pointer;border-color:${curCat === k ? '#0b7d70' : 'rgba(15,42,38,0.12)'}" data-ont-cat="${esc(k)}">
              <div class="s1-kpi-head"><span>${esc(info.label)}</span><span class="s1-tag ${curCat === k ? 'is-ok' : 'is-neutral'}">${esc(k)}</span></div>
              <div class="s1-kpi-val">${info.count}<small>项实体</small></div>
            </div>`).join('')}
          </div>
          <section class="s1-card">
            <div class="s1-card-head">
              <div>
                <h2>一期确定性有向关系白名单（4 类 100% 结构化可核验关系）</h2>
                <p>从源头杜绝自由文本关系抽取误差，确保第三步生成的静态三元组库零歧义。</p>
              </div>
            </div>
            <div class="s1-table-wrap">
              <table class="s1-table">
                <thead><tr><th>关系编码</th><th>关系名称</th><th>头实体类型 → 尾实体类型</th><th>机械核验规则</th></tr></thead>
                <tbody>
                  ${(ont.phase1DeterministicRelations || []).map(r => `<tr>
                    <td><code>${esc(r.relationId)}</code></td>
                    <td><strong>${esc(r.label)}</strong></td>
                    <td>${esc((r.headTypes || []).join('/'))} → ${esc((r.tailTypes || []).join('/'))}</td>
                    <td>${esc(r.verificationRule)}</td>
                  </tr>`).join('')}
                </tbody>
              </table>
            </div>
          </section>
          <section class="s1-card">
            <div class="s1-card-head">
              <div><h3>标准实体编码检索（当前显示 ${Math.min(rows.length, 120)} / ${rows.length} 项）</h3></div>
              <div class="s1-controls">
                <label>实体大类
                  <select id="ont-sel">
                    <option value="">全部七类实体（${ont.totalEntities}）</option>
                    ${cats.map(([k, info]) => `<option value="${esc(k)}" ${k === curCat ? 'selected' : ''}>${esc(info.label)}（${info.count}）</option>`).join('')}
                  </select>
                </label>
                <input id="ont-q" type="search" value="${esc(kw)}" placeholder="检索实体ID、标准名称、同义词、行业代码或政策文号…">
              </div>
            </div>
            <div class="s1-table-wrap">
              <table class="s1-table">
                <thead><tr><th>标准实体编码</th><th>实体标准名称</th><th>所属大类</th><th>细分属性 / 同义词 / 国标或文号</th><th>站内数据联动</th></tr></thead>
                <tbody>
                  ${rows.slice(0, 120).map(({catKey, catLabel, item}) => {
                    const meta = [
                      item.subType && `子类: ${item.subType}`,
                      item.sectorGroup && `板块: ${item.sectorGroup}`,
                      item.gbCode && `GB/T 4754: ${item.gbCode}`,
                      item.docNumber && `文号: ${item.docNumber}`,
                      item.topic && `主题: ${item.topic}`,
                      item.unit && `单位: ${item.unit}`,
                      (item.aliases && item.aliases.length) && `别名: ${item.aliases.join(' / ')}`,
                    ].filter(Boolean).join(' · ');
                    const deg = degMap.has(item.id) ? degMap.get(item.id) : null;
                    const links = [];
                    if (deg !== null) {
                      if (deg > 0) links.push(`<a href="#graph/${encodeURIComponent(item.id)}">图谱关联 (${deg}条) ↗</a>`);
                      else links.push('<span class="s1-tag is-neutral" title="已预注册标准实体编码，当前纯规则关系库中尚未建立有向连边">暂未建立关联</span>');
                    }
                    if (item.id.startsWith('METRIC-LS-') && item.code) links.push(`<a href="#series/${encodeURIComponent(item.code)}">查看序列 ↗</a>`);
                    else if (item.id.startsWith('POL-DOC-')) links.push(`<a href="#policy/${encodeURIComponent(item.id.slice(8))}">政策全文 ↗</a>`);
                    else if (item.id.startsWith('PARAM-')) links.push(`<a href="#literature/params">参数出处 ↗</a>`);
                    const jump = links.length ? links.join(' · ') : '<span class="s1-tag is-neutral">暂未建立关联</span>';
                    return `<tr>
                      <td><code>${esc(item.id)}</code></td>
                      <td><strong>${esc(item.name)}</strong></td>
                      <td><span class="s1-tag is-neutral">${esc(catLabel)}</span></td>
                      <td><small style="color:#465c57">${esc(meta)}</small></td>
                      <td>${jump}</td>
                    </tr>`;
                  }).join('') || '<tr><td colspan="5">无匹配实体。</td></tr>'}
                </tbody>
              </table>
            </div>
          </section>
        </div>`;

      mount.querySelectorAll('[data-ont-cat]').forEach(card => {
        card.addEventListener('click', () => { curCat = card.dataset.ontCat; draw(); });
      });
      mount.querySelector('#ont-sel')?.addEventListener('change', e => { curCat = e.target.value; draw(); });
      mount.querySelector('#ont-q')?.addEventListener('input', e => { kw = e.target.value; draw(); });
    }
    draw();
  }

  window.LabLiteratureHub = {renderLiterature, renderOntology, loadLit, loadParams, loadOntology};
})();
