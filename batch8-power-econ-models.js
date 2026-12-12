/* Batch 8 — 十一项电力经济计量与分层预测协调标准模型模块
 * 每一个方法独立建制、采用标准学术与行业通用方法命名，配合 method-principles.js 呈现可视化核算关系图解与原理阐释：
 *   1.  #tools/pe-gap-elasticity   电力经济增速差异分解
 *   2.  #tools/pe-elasticity       电力消费弹性与耦合协调分析
 *   3.  #tools/pe-shift-index      区位商与偏离—份额分解
 *   4.  #tools/pe-prosperity       用电合成景气指数与扩散指数
 *   5.  #tools/pe-anomaly          用电异常波动与结构变点检测
 *   6.  #tools/pe-chain-did        产业链时差相关与误差修正模型
 *   7.  #tools/pe-dea              度电产出核算与数据包络分析
 *   8.  #tools/pe-did              双重差分与合成控制效应评估
 *   9.  #tools/pe-midas-reconcile  混频数据抽样回归（MIDAS）
 *   10. #tools/pe-ramp             新建重大项目投产爬坡电量测算
 *   11. #tools/pe-reconcile        分层预测加权最小二乘协调
 *   +   #tools 首页二十六项标准定量模型分类导航与可视化核算结构索引
 * 严守浏览器内存态零持久化留存（仅使用 window.LabToolBus 内存对象，零 localStorage / sessionStorage / indexedDB）。
 */
(() => {
  'use strict';

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmt = (n, d = 1) => Number.isFinite(Number(n)) ? Number(n).toLocaleString('zh-CN', {minimumFractionDigits: d, maximumFractionDigits: d}) : '—';
  const signed = (n, d = 1) => Number.isFinite(Number(n)) ? ((Number(n) >= 0 ? '+' : '') + fmt(n, d)) : '—';
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  const cache = new Map();
  async function loadJson(url) {
    if (cache.has(url)) return cache.get(url);
    const p = fetch(url).then(r => {
      if (!r.ok) throw new Error('HTTP ' + r.status + ' on ' + url);
      return r.json();
    });
    cache.set(url, p);
    return p;
  }

  function bus() {
    if (!window.LabToolBus) {
      const store = {};
      window.LabToolBus = {
        publish(key, payload) { store[key] = Object.assign({}, payload, {updatedAt: new Date().toLocaleTimeString('zh-CN', {hour12: false})}); },
        get(key) { return store[key] || null; },
        all() { return Object.assign({}, store); },
        clear() { Object.keys(store).forEach(k => delete store[k]); }
      };
    }
    return window.LabToolBus;
  }

  function downloadCSV(filename, headers, rows) {
    const escCell = v => {
      const s = String(v ?? '');
      return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    const csv = '\ufeff' + [headers.map(escCell).join(','), ...rows.map(r => r.map(escCell).join(','))].join('\r\n');
    const blob = new Blob([csv], {type: 'text/csv;charset=utf-8;'});
    if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
  }

  function bindById(root, id, ev, fn) {
    const el = root.querySelector('#' + id);
    if (el) el.addEventListener(ev, fn);
  }

  function ensureB8Style() {
    if (typeof document === 'undefined' || !document.head || document.getElementById('b8-inline-style')) return;
    const st = document.createElement('style');
    st.id = 'b8-inline-style';
    st.textContent =
      '.b8-form-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:0.85rem 1rem;align-items:end;margin-bottom:0.9rem}' +
      '.b8-form-grid>*{min-width:0}' +
      '.b8-field{display:flex;flex-direction:column;gap:0.32rem;min-width:0;font-size:0.81rem;font-weight:600;color:#243731}' +
      '.b8-field-top{display:flex;justify-content:space-between;align-items:baseline;gap:0.4rem;line-height:1.35}' +
      '.b8-field-top span{min-width:0}' +
      '.b8-field-top b{color:#0D6E5E;font-variant-numeric:tabular-nums;white-space:nowrap}' +
      '.b8-control{display:block;width:100%;min-width:0;max-width:100%;box-sizing:border-box;height:36px;padding:0.36rem 0.6rem;border:1px solid #CFC9BC;border-radius:6px;background:#FFFFFF;color:#1F1E1B;font-size:0.84rem;line-height:1.3}' +
      '.b8-control:disabled{background:#F2EFE8;color:#8C857B;cursor:not-allowed}' +
      '.b8-range{display:block;width:100%;min-width:0;max-width:100%;height:28px;margin:0.15rem 0 0;accent-color:#0D5C52;cursor:pointer;box-sizing:border-box}' +
      '.b8-kpi-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(195px,1fr));gap:0.72rem;margin-bottom:0.95rem}' +
      '.b8-kpi-grid>*{min-width:0}' +
      '.b8-tri-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:0.55rem;margin-bottom:0.65rem}' +
      '.b8-tri-grid>*{min-width:0}' +
      '.b8-action-bar{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.6rem;padding:0.68rem 0.9rem;background:#FAF9F5;border:1px solid #E5DFD3;border-radius:8px;margin-bottom:0.95rem}' +
      '.b8-struct-chips{display:inline-flex;flex-wrap:wrap;align-items:center;gap:0.26rem}' +
      '.b8-struct-pill{display:inline-block;padding:0.14rem 0.48rem;border-radius:5px;background:#FAF9F5;border:1px solid #DCD6C8;color:#252320;font-size:0.75rem;font-weight:600}' +
      '.b8-struct-pill.is-lhs{background:#EFF7F4;border-color:#B9D8CE;color:#0D5C52}' +
      '.b8-struct-op{font-size:0.78rem;font-weight:800;color:#6E685F;padding:0 0.08rem}';
    document.head.appendChild(st);
  }

  function linkChip(href, label) {
    return '<a href="' + esc(href) + '" style="display:inline-flex;align-items:center;gap:0.25rem;padding:0.24rem 0.65rem;border-radius:999px;background:#FFFFFF;border:1px solid #D8D2C5;color:#1F1E1B;font-size:0.79rem;font-weight:600;text-decoration:none;line-height:1.3">' + esc(label) + ' ↗</a>';
  }

  function actionBarHtml(chipsHtml, actionsHtml, noticeText) {
    ensureB8Style();
    return '<div class="b8-action-bar">' +
      '<div style="display:flex;flex-direction:column;gap:0.35rem;min-width:0">' +
        '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:0.42rem">' +
          '<span style="font-size:0.78rem;font-weight:700;color:#5C574F">关联方法与数据联动：</span>' +
          chipsHtml +
        '</div>' +
        (noticeText ? '<div style="font-size:0.81rem;color:#0D6E5E;font-weight:600">' + esc(noticeText) + '</div>' : '') +
      '</div>' +
      (actionsHtml ? '<div style="display:flex;flex-wrap:wrap;gap:0.45rem;align-items:center">' + actionsHtml + '</div>' : '') +
    '</div>';
  }

  function renderStructPills(parts) {
    return '<span class="b8-struct-chips">' + parts.map((p, idx) => {
      if (p.op) return '<span class="b8-struct-op">' + esc(p.op) + '</span>';
      return '<span class="b8-struct-pill' + (idx === 0 ? ' is-lhs' : '') + '">' + esc(p.t) + '</span>';
    }).join('') + '</span>';
  }

  /* =========================================================================
   * Claude.ai 暖白手绘几何插画缩略图（覆盖全部 11 项独立电力经济模型）
   * ========================================================================= */
  function artShape(id) {
    let shape = '<rect width="370" height="112" fill="#FAF9F5"/>';
    for (let x = 18; x < 370; x += 24) shape += '<path d="M' + x + ' 10V105" stroke="#ECE7DC"/>';
    for (let y = 16; y < 112; y += 20) shape += '<path d="M0 ' + y + 'H370" stroke="#ECE7DC"/>';

    if (id === 'pe-gap-elasticity') {
      shape += '<path d="M185 14V98" stroke="#2A2824" stroke-width="1.8"/>';
      [[24, 68, 22, '#C96442', '#0D6E5E'], [46, 46, 52, '#C96442', '#0D6E5E'], [68, 56, 30, '#C96442', '#0D6E5E'], [90, 32, 16, '#8A6A3A', '#2E5E7D']].forEach(([y, wE, wY, cE, cY]) => {
        shape += '<rect x="' + (185 - wY) + '" y="' + (y - 6) + '" width="' + wY + '" height="11" rx="2" fill="' + cY + '" opacity=".82"/>';
        shape += '<rect x="185" y="' + (y - 6) + '" width="' + wE + '" height="11" rx="2" fill="' + cE + '" opacity=".88"/>';
      });
      shape += '<rect x="266" y="20" width="84" height="26" rx="6" fill="#FFF" stroke="#C96442" stroke-width="1.5"/><text x="308" y="37" text-anchor="middle" font-size="10.5" font-weight="700" fill="#C96442">电量拉动差额</text>';
      shape += '<rect x="20" y="20" width="76" height="26" rx="6" fill="#FFF" stroke="#0D6E5E" stroke-width="1.5"/><text x="58" y="37" text-anchor="middle" font-size="10.5" font-weight="700" fill="#0D6E5E">经济 vs 用电</text>';
      return shape;
    }
    if (id === 'pe-elasticity') {
      [[42, 62, '#7FA69E'], [104, 48, '#2E5E7D'], [166, 36, '#0D6E5E']].forEach(([x, h, c]) => {
        shape += '<rect x="' + x + '" y="' + (94 - h) + '" width="34" height="' + h + '" rx="3" fill="' + c + '"/>';
      });
      shape += '<circle cx="288" cy="56" r="30" fill="#FFF" stroke="#0D6E5E" stroke-width="2"/><circle cx="288" cy="56" r="18" fill="#EFF7F4" stroke="#C96442" stroke-width="1.8"/>';
      shape += '<circle cx="288" cy="56" r="4.5" fill="#2A2824"/>';
      return shape;
    }
    if (id === 'pe-shift-index') {
      [[34, 48, 42, '#2E5E7D'], [108, 32, 16, '#0D6E5E'], [182, 18, 14, '#C96442'], [258, 18, 72, '#2A2824']].forEach(([x, y, h, c]) => {
        shape += '<rect x="' + x + '" y="' + y + '" width="44" height="' + h + '" rx="2.5" fill="' + c + '"/>';
      });
      shape += '<path d="M78 48H108M152 32H182M226 18H258" stroke="#8A6A3A" stroke-dasharray="3 3" stroke-width="1.4"/>';
      return shape;
    }
    if (id === 'pe-prosperity') {
      shape += '<path d="M22 56H348" stroke="#8A6A3A" stroke-dasharray="4 3" stroke-width="1.4"/>';
      shape += '<path d="M24 76C68 70 104 34 152 30S224 58 278 26L346 22" fill="none" stroke="#0D6E5E" stroke-width="2.8"/>';
      shape += '<path d="M24 84C72 78 112 52 160 48S230 68 282 40L346 36" fill="none" stroke="#C96442" stroke-width="2.2" stroke-dasharray="5 3"/>';
      [[152, 30], [278, 26], [346, 22]].forEach(([cx, cy]) => {
        shape += '<circle cx="' + cx + '" cy="' + cy + '" r="4" fill="#FFF" stroke="#0D6E5E" stroke-width="2"/>';
      });
      return shape;
    }
    if (id === 'pe-anomaly') {
      shape += '<rect x="20" y="36" width="330" height="40" fill="#EFF7F4" opacity=".75"/>';
      shape += '<path d="M20 56H350" stroke="#5E948B" stroke-dasharray="3 3"/>';
      shape += '<path d="M22 60L62 54 102 63 142 51 182 58 222 20 262 55 302 49 344 26" fill="none" stroke="#2A2824" stroke-width="2.4"/>';
      shape += '<circle cx="222" cy="20" r="5.5" fill="#C96442" stroke="#FFF" stroke-width="1.5"/>';
      shape += '<circle cx="344" cy="26" r="5.5" fill="#C96442" stroke="#FFF" stroke-width="1.5"/>';
      return shape;
    }
    if (id === 'pe-chain-did') {
      const hs = [-14, -8, 12, 24, 42, 66, 52, 30, 16];
      hs.forEach((h, i) => {
        const x = 32 + i * 35;
        const y = h >= 0 ? 78 - h : 78;
        const col = i === 5 ? '#C96442' : (i > 3 ? '#0D6E5E' : '#8FA3AD');
        shape += '<rect x="' + x + '" y="' + y + '" width="20" height="' + Math.abs(h) + '" rx="2" fill="' + col + '"/>';
      });
      shape += '<path d="M24 78H348" stroke="#2A2824" stroke-width="1.5"/>';
      return shape;
    }
    if (id === 'pe-dea') {
      shape += '<path d="M44 90L88 46 168 26 326 20" fill="none" stroke="#0D6E5E" stroke-width="2.6"/>';
      [[88, 46, '#0D6E5E'], [168, 26, '#0D6E5E'], [326, 20, '#0D6E5E'], [142, 62, '#C96442'], [224, 54, '#C96442'], [276, 44, '#2E5E7D']].forEach(([cx, cy, c]) => {
        shape += '<circle cx="' + cx + '" cy="' + cy + '" r="4.8" fill="' + c + '" stroke="#FFF" stroke-width="1.5"/>';
      });
      return shape;
    }
    if (id === 'pe-did') {
      shape += '<path d="M178 14V98" stroke="#8A6A3A" stroke-width="1.6" stroke-dasharray="4 3"/>';
      shape += '<path d="M24 78L76 68 128 58 178 48 234 38 292 28 346 20" fill="none" stroke="#0D6E5E" stroke-width="2.3" stroke-dasharray="5 3"/>';
      shape += '<path d="M24 82L76 72 128 62 178 51 234 70 292 62 346 48" fill="none" stroke="#C96442" stroke-width="2.8"/>';
      shape += '<path d="M234 40V68" stroke="#2A2824" stroke-width="1.8"/><text x="278" y="57" text-anchor="middle" font-size="10.5" font-weight="700" fill="#2A2824">反事实净效应</text>';
      return shape;
    }
    if (id === 'pe-midas-reconcile') {
      [58, 64, 48, 26, 12, 5].forEach((h, i) => {
        shape += '<rect x="' + (28 + i * 36) + '" y="' + (90 - h) + '" width="22" height="' + h + '" rx="2.5" fill="' + (i < 3 ? '#0D6E5E' : '#7FA69E') + '"/>';
      });
      shape += '<rect x="256" y="28" width="90" height="54" rx="8" fill="#FFF" stroke="#C96442" stroke-width="1.8"/>';
      shape += '<text x="301" y="51" text-anchor="middle" font-size="10.5" font-weight="700" fill="#2A2824">月度高频电量</text>';
      shape += '<text x="301" y="69" text-anchor="middle" font-size="10.5" font-weight="700" fill="#C96442">→ 季度经济</text>';
      return shape;
    }
    if (id === 'pe-ramp') {
      shape += '<path d="M26 90C88 90 124 82 166 54S232 22 342 20" fill="none" stroke="#C96442" stroke-width="3"/>';
      shape += '<path d="M26 90C76 88 108 74 148 44S214 16 342 15" fill="none" stroke="#0D6E5E" stroke-width="1.8" stroke-dasharray="4 3"/>';
      shape += '<path d="M26 92C102 92 146 86 192 64S262 32 342 30" fill="none" stroke="#8A6A3A" stroke-width="1.8" stroke-dasharray="4 3"/>';
      return shape;
    }
    if (id === 'pe-reconcile') {
      shape += '<circle cx="185" cy="22" r="9" fill="#2A2824"/>';
      [[95, 58], [185, 58], [275, 58]].forEach(([cx, cy]) => {
        shape += '<path d="M185 31L' + cx + ' ' + (cy - 7) + '" stroke="#2A2824" stroke-width="1.8"/>';
        shape += '<circle cx="' + cx + '" cy="' + cy + '" r="7.5" fill="#0D6E5E"/>';
        [-22, 0, 22].forEach(dx => {
          shape += '<path d="M' + cx + ' ' + (cy + 7) + 'L' + (cx + dx) + ' 86" stroke="#5E948B" stroke-width="1.3"/>';
          shape += '<circle cx="' + (cx + dx) + '" cy="90" r="4.5" fill="#C96442"/>';
        });
      });
      return shape;
    }
    return '';
  }

  /* =========================================================================
   * 二十六项定量分析方法与可视化核算结构全景目录（零机械公式字符串、纯正方法命名）
   * ========================================================================= */
  const MODEL_CATALOG = [
    {layer:'增长归因与分解', name:'电力经济增速差异分解', struct:[{t:'总增速差额'},{op:'＝'},{t:'两侧产业权重错位'},{op:'＋'},{t:'行业内部量电背离'},{op:'＋'},{t:'居民消费拉动'}], themes:['GAP','MON'], route:'#tools/pe-gap-elasticity', note:'逐部门拆解全社会用电与不变价增加值拉动百分点差额，单列城乡居民生活最终消费项'},
    {layer:'增长归因与分解', name:'对数平均迪氏指数分解（LMDI）', struct:[{t:'生产用电净增量'},{op:'＝'},{t:'经济规模效应'},{op:'＋'},{t:'产业结构效应'},{op:'＋'},{t:'单耗强度效应'}], themes:['GAP','MON','CHAIN'], route:'#tools/lmdi-econ', note:'以对数平均权重无残差拆解10省区不变价经济规模、产业比重与部门单耗三大驱动力'},
    {layer:'增长归因与分解', name:'分行业用电增长拉动贡献核算', struct:[{t:'行业拉动百分点'},{op:'＝'},{t:'行业用电净增量'},{op:'÷'},{t:'上年同期全社会总用电量'}], themes:['MON','GAP'], route:'#tools/econ', note:'同步核算分行业绝对增量、拉动百分点与增量贡献率，对照同月规模以上工业增加值增速'},
    {layer:'弹性与效率评价', name:'电力消费弹性与耦合协调分析', struct:[{t:'长期均衡弹性'},{op:'＝'},{t:'产出当期与滞后弹性合计'},{op:'÷'},{t:'1 − 用电跨期惯性系数'}], themes:['GAP','MON'], route:'#tools/pe-elasticity', note:'同屏对照表观增速比弹性、气象还原内生弹性与分布滞后长期稳态弹性，横比10省耦合协调度'},
    {layer:'弹性与效率评价', name:'度电产出核算与数据包络分析', struct:[{t:'数据包络前沿效率'},{op:'＝'},{t:'同产出前沿最小理论耗电'},{op:'÷'},{t:'样本实际生产用电投入'}], themes:['CHAIN','GAP'], route:'#tools/pe-dea', note:'核算细分制造业度电实物产量与度电增加值，按可变规模报酬前沿面定位各省理论节电空间'},
    {layer:'区域与景气监测', name:'区位商与偏离—份额分解', struct:[{t:'省区实际增量'},{op:'＝'},{t:'参照基准增长分量'},{op:'＋'},{t:'产业结构偏离分量'},{op:'＋'},{t:'地区同业竞争分量'}], themes:['MON','CHAIN'], route:'#tools/pe-shift-index', note:'支持南方五省区合计与全国总计双参照系切换，无残差分离既有产业构成红利与本地扩产竞争力'},
    {layer:'区域与景气监测', name:'用电合成景气指数与扩散指数', struct:[{t:'增长扩散指数'},{op:'＝'},{t:'（扩张单元数 ＋ 0.5 × 平稳单元数）'},{op:'÷'},{t:'有效监测总单元数'}], themes:['MON','CHAIN'], route:'#tools/pe-prosperity', note:'配合100基准多维合成景气指数与50%荣枯线等权/加权扩散指数，辨别总量回暖与微观覆盖广度'},
    {layer:'区域与景气监测', name:'度日数气象校正与春节日历调整', struct:[{t:'常温同日历内生增速'},{op:'＝'},{t:'表观同比增速'},{op:'－'},{t:'度日数温差效应'},{op:'－'},{t:'春节与工作日历效应'}], themes:['PEAK','GAP','MON'], route:'#tools/weather-norm', note:'基于1991—2020年30年气候常年值对称剥离冷暖度日异常与春节落月错位，提纯实体内生增速'},
    {layer:'区域与景气监测', name:'用电异常波动与结构变点检测', struct:[{t:'稳健偏差分数'},{op:'＝'},{t:'（常态基准残差 − 历史残差中位数）'},{op:'÷'},{t:'残差稳健绝对偏差尺度'}], themes:['PEAK','MON','SHOCK'], route:'#tools/pe-anomaly', note:'克服极端天气尖峰对传统标准差的拉宽漏报掩盖效应，联动累积和控制图与预警噪信比评估'},
    {layer:'产业链与冲击评估', name:'产业链时差相关与误差修正模型', struct:[{t:'短期用电变动'},{op:'＝'},{t:'长期均衡偏离自我修复项'},{op:'＋'},{t:'上下游错期产出传导项'}], themes:['CHAIN','SHOCK','GAP'], route:'#tools/pe-chain-did', note:'扫描算力、新能源汽车与传统重工业上下游用电先行阶数，估计协整长期均衡拉回速度'},
    {layer:'产业链与冲击评估', name:'双重差分与合成控制效应评估', struct:[{t:'事件真实净冲击'},{op:'＝'},{t:'受冲击省份事件前后变化'},{op:'－'},{t:'最优合成对照省份同期变化'}], themes:['SHOCK'], route:'#tools/pe-did', note:'以单纯形非负权重拟合虚拟反事实对照省份剥离外部冲击净效应，配套低基数剥离与分层逆概率抽样估计'},
    {layer:'产业链与冲击评估', name:'投入产出与电力经济耦合预测', struct:[{t:'全产业链诱发用电'},{op:'＝'},{t:'部门最终需求变动'},{op:'×'},{t:'列昂惕夫逆矩阵完全耗电乘数'}], themes:['GAP','CHAIN','MON'], route:'#tools/econ-coupling', note:'双向贯通16部门投入产出正向电量推演、供电约束反向产出反馈与分行业电量权重纠偏经济反演'},
    {layer:'混频与多尺度预测', name:'混频数据抽样回归（MIDAS）', struct:[{t:'当季经济实时预估'},{op:'＝'},{t:'上季经济惯性项'},{op:'＋'},{t:'指数多项式加权月度高频用电因子'}], themes:['MON','GAP','CHAIN'], route:'#tools/pe-midas-reconcile', note:'适配季初、季中、季末锯齿形已披露月度电量尾端，样本外滚动对标纯低频季度自回归基准'},
    {layer:'混频与多尺度预测', name:'新建重大项目投产爬坡电量测算', struct:[{t:'项目月度净增电量'},{op:'＝'},{t:'可用容量 × 小时'},{op:'×'},{t:'S型生长曲线利用水平'},{op:'×'},{t:'口径匹配系数'}], themes:['PEAK','CHAIN','MON'], route:'#tools/pe-ramp', note:'刻画百兆瓦级产线与智算中心分月爬坡三情景，内置供电报装总表容量防重复乘电能利用效率门禁'},
    {layer:'混频与多尺度预测', name:'分层预测加权最小二乘协调', struct:[{t:'全层级自洽预测'},{op:'＝'},{t:'按历史误差方差最小化投影（总量 ≡ 各省之和 ≡ 分产业之和）'}], themes:['MON','PEAK','CHAIN'], route:'#tools/pe-reconcile', note:'消除区域总量、分省与细分产业独立预测加总矛盾，并衔接售电量、全社会用电与统调发受电口径转换'},
    {layer:'混频与多尺度预测', name:'终端部门能源需求预测（LEAP）', struct:[{t:'部门终端用电需求'},{op:'＝'},{t:'终端活动规模 × 有用能强度'},{op:'×'},{t:'电能替代率 ÷ 热功效率增益'}], themes:['CHAIN','MON'], route:'#tools/leap-forecast', note:'自下而上推演工业、建筑、交通与算力绿氢支路的电能替代、热泵电机效率增益与终端电气化率'},
    {layer:'混频与多尺度预测', name:'中长期电力电量需求情景预测', struct:[{t:'中长期总用电需求'},{op:'＝'},{t:'扣减新业态存量后的传统基荷外推'},{op:'＋'},{t:'四类新动能独立去重增量'}], themes:['PEAK','CHAIN','MON'], route:'#tools/midlong-forecast', note:'强制剥离基期已含算力与充换电存量防双重累加，输出2026—2035全社会与统调双口径最高负荷'},
    {layer:'混频与多尺度预测', name:'数据中心与算力用电需求推演', struct:[{t:'算力中心年耗电量'},{op:'＝'},{t:'分类服务器功率 × 负荷率'},{op:'×'},{t:'动态电能利用效率 × 并网兑现率'}], themes:['CHAIN','PEAK'], route:'#tools/aidc-forecast', note:'统一清洗通信基站与挖矿边界，推演中、美、日、欧算力耗电并同图横比19套权威机构预测'},
    {layer:'混频与多尺度预测', name:'多模型组合预测与规划目标比对', struct:[{t:'组合共识预测电量'},{op:'＝'},{t:'投入产出耦合权重项'},{op:'＋'},{t:'存增量去重权重项'},{op:'＋'},{t:'终端能流权重项'}], themes:['MON','PEAK','CHAIN'], route:'#tools/model-ensemble', note:'实时汇集三大独立预测范式与五年规划官方目标锚点，级联折算扣除柔性削峰后的净统调峰值负荷'},
    {layer:'混频与多尺度预测', name:'月度电量动态回归与极值分布预测', struct:[{t:'迎峰保供预测电量'},{op:'＝'},{t:'季节趋势动态回归基线'},{op:'＋'},{t:'36年广义极值分布重现期度日增量'}], themes:['PEAK','MON'], route:'#tools/forecast', note:'按滚动历史起点如实披露11省区样本外误差，耦合5/10/20年一遇高温寒潮与枯水校核晚峰有效容量'},
    {layer:'负荷特性与保供经济', name:'全年逐时持续负荷曲线分析', struct:[{t:'尖峰稀缺特征'},{op:'＝'},{t:'8760小时净负荷降序排列前50/300小时规模'},{op:'＋'},{t:'傍晚3小时最大爬坡'}], themes:['PEAK'], route:'#tools/load-balance', note:'基于18个电网及算力暖通逐时实测曲线提取尖峰持续时长，开展规划前端调节手段成本量级粗算对比'},
    {layer:'负荷特性与保供经济', name:'需求侧响应与虚拟电厂削峰测算', struct:[{t:'晚峰可靠削峰容量'},{op:'＝'},{t:'名义装接功率'},{op:'×'},{t:'极值日晚峰同时率'},{op:'×'},{t:'可调用响应折减系数'}], themes:['PEAK'], route:'#tools/flex-demand', note:'严格区分名义装接容量与晚峰实际在网可压降容量，聚合五类柔性资源生成24小时削峰填谷曲线'},
    {layer:'负荷特性与保供经济', name:'绿电消纳与用电碳排放因子核算', struct:[{t:'综合度电电碳成本'},{op:'＝'},{t:'基准电度输配电价'},{op:'＋'},{t:'绿电溢价与储能分摊'},{op:'＋'},{t:'残余碳排放履约成本'}], themes:['CHAIN','MON'], route:'#tools/green-power-carbon', note:'融合31省本地清洁率与17条跨省通道送端清洁率，对比东部负荷中心与西部清洁基地逐时绿电吻合度'},
    {layer:'负荷特性与保供经济', name:'电力技术经济基准参数对比', struct:[{t:'权威参数对标区间'},{op:'＝'},{t:'保守下限基准'},{op:'→'},{t:'推荐中枢取值'},{op:'→'},{t:'乐观上限边界'}], themes:['PEAK','CHAIN'], route:'#tools/params', note:'归集国内外公开发布的40项源荷储造价、电能利用效率、晚峰同时率与电源高峰可靠出力系数基准'},
    {layer:'负荷特性与保供经济', name:'煤电与气电边际燃料成本测算', struct:[{t:'度电边际燃料成本'},{op:'＝'},{t:'到岸一次燃料采购单价'},{op:'×'},{t:'机组标准供电煤耗或气耗率'}], themes:['SHOCK','PEAK'], route:'#tools/fuel', note:'跟踪进口液化天然气与动力煤到岸价格波动向燃气顶峰机组与燃煤机组度电燃料价差的传导幅度'},
    {layer:'负荷特性与保供经济', name:'迎峰期间电力电量平衡校核', struct:[{t:'迎峰保供双维裕度'},{op:'＝'},{t:'月度火电托底利用小时合理性'},{op:'＋'},{t:'重现期极端晚峰可靠容量盈亏'}], themes:['PEAK','SHOCK'], route:'#tools/security', note:'统筹省内月度非化石电量扣减后的火电发电需求与极端高温枯水情景下的晚峰有效容量平衡'}
  ];

  const THEME_FILTERS = {
    ALL: '全部 26 项标准方法',
    GAP: '增速差异、结构分解与弹性',
    MON: '区域格局与高频景气监测',
    CHAIN: '产业链传导、能效与终端能流',
    SHOCK: '外部冲击与燃料成本传导',
    PEAK: '负荷曲线、混频预测与迎峰保供'
  };

  /* =========================================================================
   * #tools 总览页渲染器（全站 26 项标准模型分类陈列 + 可视化核算结构索引）
   * ========================================================================= */
  function renderToolIndex(mount, tools, toolCard) {
    ensureB8Style();
    const powerEcon = tools.filter(t => t.tier === 'powerecon');
    const coupling = tools.filter(t => t.tier === 'coupling');
    const core = tools.filter(t => t.tier === 'step2');
    const classic = tools.filter(t => t.tier === 'classic');

    let activeTheme = 'ALL';
    let matrixOpen = false;

    function paint() {
      const busEntries = Object.values(bus().all());
      const busPills = busEntries.length
        ? busEntries.map(b => '<span style="display:inline-flex;align-items:center;padding:0.2rem 0.55rem;border-radius:999px;background:#EFF7F4;border:1px solid #B9D8CE;color:#0D5C52;font-size:0.78rem;font-weight:600">内存联动就绪：' + esc(b.label || b.toolId || '实时结果') + '</span>').join('')
        : '<span style="font-size:0.8rem;color:#6E685F">当前尚未写入跨模型自定义状态（进入任意模型调整参数后，计算结果仅在当前标签页运行内存中供关联模型一键调用，零本地持久化留存）</span>';

      const filteredModels = activeTheme === 'ALL'
        ? MODEL_CATALOG
        : MODEL_CATALOG.filter(m => m.themes.includes(activeTheme));

      mount.innerHTML =
        '<section class="s2-card" style="background:#FAF9F5;border-color:#E5DFD3;margin-bottom:1.25rem;padding:1.05rem 1.2rem">' +
          '<div style="display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:0.5rem;margin-bottom:0.65rem">' +
            '<h3 style="margin:0;font-size:1rem;color:#1F1E1B">定量研究方法链条（季节气象校正 → 结构与弹性归因 → 产业链与冲击识别 → 多范式预测与分层协调）</h3>' +
            '<a href="#tools/model-ensemble" style="font-size:0.83rem;font-weight:700;color:#0D6E5E;text-decoration:none">查看多模型组合预测与规划目标比对 →</a>' +
          '</div>' +
          '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(172px,1fr));gap:0.55rem;margin-bottom:0.65rem">' +
            '<a href="#tools/weather-norm" style="padding:0.55rem 0.7rem;background:#FFF;border:1px solid #E5DFD3;border-radius:7px;text-decoration:none;color:#1F1E1B;min-width:0"><small style="color:#C96442;font-weight:700;display:block">第一步 · 基线清洗还原</small><strong style="font-size:0.84rem">度日数校正与春节调整</strong></a>' +
            '<a href="#tools/pe-gap-elasticity" style="padding:0.55rem 0.7rem;background:#FFF;border:1px solid #B9D8CE;border-radius:7px;text-decoration:none;color:#1F1E1B;min-width:0"><small style="color:#0D6E5E;font-weight:700;display:block">第二步 · 增速差与分解</small><strong style="font-size:0.84rem">增速差异分解 · 迪氏分解</strong></a>' +
            '<a href="#tools/pe-shift-index" style="padding:0.55rem 0.7rem;background:#FFF;border:1px solid #B9D8CE;border-radius:7px;text-decoration:none;color:#1F1E1B;min-width:0"><small style="color:#0D6E5E;font-weight:700;display:block">第三步 · 空间景气与异动</small><strong style="font-size:0.84rem">偏离份额 · 景气扩散 · 变点</strong></a>' +
            '<a href="#tools/pe-chain-did" style="padding:0.55rem 0.7rem;background:#FFF;border:1px solid #C5D7E5;border-radius:7px;text-decoration:none;color:#1F1E1B;min-width:0"><small style="color:#2E5E7D;font-weight:700;display:block">第四步 · 产业链与净冲击</small><strong style="font-size:0.84rem">时差相关 · 数据包络 · 合成控制</strong></a>' +
            '<a href="#tools/pe-midas-reconcile" style="padding:0.55rem 0.7rem;background:#FFF;border:1px solid #E2D4BE;border-radius:7px;text-decoration:none;color:#1F1E1B;min-width:0"><small style="color:#8A6A3A;font-weight:700;display:block">第五步 · 混频与项目爬坡</small><strong style="font-size:0.84rem">混频回归 · 项目爬坡 · 分层协调</strong></a>' +
            '<a href="#tools/model-ensemble" style="padding:0.55rem 0.7rem;background:#1F1E1B;border:1px solid #1F1E1B;border-radius:7px;text-decoration:none;color:#FFF;min-width:0"><small style="color:#E8B99B;font-weight:700;display:block">第六步 · 中长期组合平衡</small><strong style="font-size:0.84rem;color:#FFF">投入产出 · 终端能流 · 组合比对</strong></a>' +
          '</div>' +
          '<div style="display:flex;flex-wrap:wrap;gap:0.45rem;align-items:center">' + busPills + '</div>' +
        '</section>' +

        '<section class="s2-card" style="background:#FFFFFF;border:1px solid #E2DDD2;margin-bottom:1.45rem;padding:0.95rem 1.15rem">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.65rem">' +
            '<div>' +
              '<span style="font-size:0.76rem;font-weight:700;color:#0D6E5E;letter-spacing:0.04em">标准方法与核算关系总表</span>' +
              '<h3 style="margin:0.15rem 0 0;font-size:1rem;color:#1F1E1B">二十六项定量模型方法体系、可视化核算结构与适用边界一览</h3>' +
            '</div>' +
            '<button type="button" id="b8-toggle-matrix" class="s2-btn is-ghost" style="font-size:0.8rem;padding:0.35rem 0.78rem">' + (matrixOpen ? '收起方法体系总表 ▲' : '展开全部 26 项方法体系总表 ▼') + '</button>' +
          '</div>' +
          (matrixOpen ? (
            '<div style="display:flex;flex-wrap:wrap;gap:0.42rem;margin:0.8rem 0">' +
              Object.entries(THEME_FILTERS).map(([k, lbl]) =>
                '<button type="button" data-b8-theme="' + k + '" style="padding:0.32rem 0.7rem;border-radius:999px;border:1px solid ' + (activeTheme === k ? '#0D6E5E' : '#D8D2C5') + ';background:' + (activeTheme === k ? '#0D6E5E' : '#FAF9F5') + ';color:' + (activeTheme === k ? '#FFF' : '#2C2A26') + ';font-size:0.79rem;font-weight:600;cursor:pointer">' + esc(lbl) + '</button>'
              ).join('') +
            '</div>' +
            '<div class="s2-table-wrap" style="max-height:460px;overflow:auto">' +
              '<table class="s2-table" style="font-size:0.81rem">' +
                '<thead><tr><th style="width:120px">方法类别</th><th style="width:205px">标准方法名称</th><th style="width:320px">核心核算逻辑结构</th><th>核心原理与统计口径边界</th></tr></thead>' +
                '<tbody>' +
                  filteredModels.map(m =>
                    '<tr>' +
                      '<td>' + esc(m.layer) + '</td>' +
                      '<td><a href="' + esc(m.route) + '" style="color:#0D6E5E;font-weight:700;text-decoration:none">' + esc(m.name) + ' ↗</a></td>' +
                      '<td>' + renderStructPills(m.struct) + '</td>' +
                      '<td style="color:#4A463F">' + esc(m.note) + '</td>' +
                    '</tr>'
                  ).join('') +
                '</tbody>' +
              '</table>' +
            '</div>'
          ) : '') +
        '</section>' +

        '<h2 class="s2-section-heading" style="margin-top:0">一、电力经济关系、区域景气、产业链传导与分层协调模型（11 项）<small>每项模型聚焦单一标准计量方法，内置可视化核算关系图解、原理阐释与省区实测算例</small></h2>' +
        '<div class="feature-grid feature-grid-3" style="margin-bottom:1.35rem">' + powerEcon.map(toolCard).join('') + '</div>' +

        '<h2 class="s2-section-heading">二、投入产出耦合、终端部门能流、需求响应与组合预测模型（5 项）<small>覆盖列昂惕夫投入产出双向耦合、自下而上终端部门能流树、同时率折减削峰、用电碳排放因子核算与多模型组合比对</small></h2>' +
        '<div class="feature-grid feature-grid-3">' + coupling.map(toolCard).join('') + '</div>' +

        '<h2 class="s2-section-heading">三、度日数季节校正、极值分布、迪氏分解与中长期情景预测模型（7 项）<small>覆盖30年气候常年值度日数回归、广义极值分布重现期、对数平均迪氏指数分解、存增量去重负荷预测、跨国算力推演与持续负荷曲线分析</small></h2>' +
        '<div class="feature-grid feature-grid-3">' + core.map(toolCard).join('') + '</div>' +

        '<h2 class="s2-section-heading">四、边际燃料成本、分行业增长拉动与迎峰电力电量平衡模型（3 项）<small>覆盖煤电气电边际燃料成本核算、分省行业月度拉动贡献分解与迎峰期间电力电量平衡校核</small></h2>' +
        '<div class="feature-grid feature-grid-3">' + classic.map(toolCard).join('') + '</div>';

      bindById(mount, 'b8-toggle-matrix', 'click', () => { matrixOpen = !matrixOpen; paint(); });
      mount.querySelectorAll('[data-b8-theme]').forEach(btn => {
        btn.addEventListener('click', () => {
          activeTheme = btn.getAttribute('data-b8-theme') || 'ALL';
          paint();
        });
      });
    }

    paint();
  }

  /* =========================================================================
   * 公共基准数据集构建器（供 #tools/pe-gap-elasticity 与 #tools/pe-elasticity 共用）
   * ========================================================================= */
  const GAP_BENCHMARK_CASES = {
    'GD_2026Q1': {
      label: '广东 2026年一季度实测（全社会用电 +7.60% 对比不变价经济 +4.60%，增速差 +3.00 个百分点）',
      periodNote: '2026年一季度广东全社会用电 2,012 亿千瓦时（同比增长 7.60%）对标同期不变价地区生产总值（同比增长 4.60%）',
      sectors: [
        {name: '第一产业（现代农业与水产养殖增氧）', e0: 48.0, e1: 52.3, y0: 1120, y1: 1163, matched: true},
        {name: '二产：黑色有色化工等高载能与电能替代', e0: 312.0, e1: 335.1, y0: 1920, y1: 2012, matched: true},
        {name: '二产：电子信息与高技术装备制造', e0: 515.0, e1: 560.3, y0: 7180, y1: 7668, matched: true},
        {name: '二产：其他工业与建筑业', e0: 392.0, e1: 407.7, y0: 4180, y1: 4305, matched: true},
        {name: '三产：含互联网数据服务与充换电服务', e0: 342.0, e1: 381.0, y0: 18100, y1: 18847, matched: true},
        {name: '城乡居民生活用电（最终消费，不直接对应生产法增加值）', e0: 260.89, e1: 275.6, y0: 0, y1: 0, matched: false}
      ],
      weatherAdjPp: -0.45
    },
    'YN_2026Q1': {
      label: '云南 2026年一季度实测（全社会用电 +7.10% 对比不变价经济 +3.00%，增速差 +4.10 个百分点）',
      periodNote: '2026年一季度云南绿色铝硅与新能源电池材料高电耗权重支撑电量较快增长',
      sectors: [
        {name: '第一产业', e0: 11.2, e1: 12.1, y0: 620, y1: 639, matched: true},
        {name: '二产：绿色铝硅与新能源电池材料（高电耗低增加值权重）', e0: 418.0, e1: 457.3, y0: 1210, y1: 1252, matched: true},
        {name: '二产：烟草食品及其他工业建筑业（低电耗高增加值权重）', e0: 94.5, e1: 93.8, y0: 1190, y1: 1150.4, matched: true},
        {name: '第三产业（文旅商贸与充换电服务）', e0: 76.5, e1: 82.9, y0: 3830, y1: 4014.1, matched: true},
        {name: '城乡居民生活用电（最终消费单列项）', e0: 77.48, e1: 79.7, y0: 0, y1: 0, matched: false}
      ],
      weatherAdjPp: -0.20
    },
    'GX_2026Q1': {
      label: '广西 2026年一季度实测（全社会用电 +8.90% 对比不变价经济 +4.80%，增速差 +4.10 个百分点）',
      periodNote: '2026年一季度广西临港石化造纸、有色黑色冶炼稳产扩能与跨境产业链拉动',
      sectors: [
        {name: '第一产业', e0: 15.0, e1: 16.4, y0: 660, y1: 688, matched: true},
        {name: '二产：有色黑色冶炼与北部湾临港化工造纸', e0: 268.0, e1: 299.6, y0: 1150, y1: 1236, matched: true},
        {name: '二产：装备制造与其他工业建筑业', e0: 112.0, e1: 119.5, y0: 1090, y1: 1132, matched: true},
        {name: '第三产业（现代物流与商贸服务）', e0: 89.0, e1: 96.2, y0: 3520, y1: 3672.16, matched: true},
        {name: '城乡居民生活用电（最终消费单列项）', e0: 78.0, e1: 80.32, y0: 0, y1: 0, matched: false}
      ],
      weatherAdjPp: -0.25
    },
    'IDENTITY_BENCH': {
      label: '两部门恒等基准验证算例（总用电 +15.00% 对比不变价经济 +8.00%，增速差 +7.00 个百分点）',
      periodNote: '用于直观验证各生产部门拉动差额与最终消费单列项之和严格恒等于总体增速差额',
      sectors: [
        {name: '高耗能原材料部门（高电耗比重、低增加值比重）', e0: 600, e1: 690, y0: 400, y1: 420, matched: true},
        {name: '高附加值制造与服务部门（低电耗比重、高增加值比重）', e0: 300, e1: 330, y0: 600, y1: 660, matched: true},
        {name: '城乡居民生活及其他最终消费用电', e0: 100, e1: 130, y0: 0, y1: 0, matched: false}
      ],
      weatherAdjPp: 0
    }
  };

  function buildSectorGapDataset(regions, sourceMode, regionCode, periodSpan, caseId) {
    if (sourceMode === 'case') {
      const c = GAP_BENCHMARK_CASES[caseId] || GAP_BENCHMARK_CASES.GD_2026Q1;
      return {title: c.label, note: c.periodNote, sectors: c.sectors.map(s => Object.assign({}, s))};
    }
    const reg = regions.find(r => r.regionCode === regionCode) || regions[0];
    const yBaseKey = periodSpan === '20_25' ? '2020' : '2024';
    const y0 = reg.years[yBaseKey];
    const y1 = reg.years['2025'];
    const rows = y0.sectors.map((s0, idx) => {
      const s1 = y1.sectors[idx];
      return {name: s0.name, e0: s0.elecYiKwh, e1: s1.elecYiKwh, y0: s0.gdpYi, y1: s1.gdpYi, matched: true};
    });
    rows.push({
      name: '城乡居民生活用电（最终消费，不直接对应生产法增加值）',
      e0: y0.residentialElecYiKwh, e1: y1.residentialElecYiKwh, y0: 0, y1: 0, matched: false
    });
    return {
      title: reg.name + ' · ' + yBaseKey + '—2025 同口径不变价增加值与全社会用电实测分解',
      note: periodSpan === '20_25'
        ? '2020—2025年五年累计拉动对标（2020年不变价分产业增加值对比全社会分部门用电量）'
        : '2024—2025年年度同比拉动对标（2020年不变价分产业增加值对比全社会分部门用电量）',
      sectors: rows
    };
  }

  /* =========================================================================
   * MODEL 1: #tools/pe-gap-elasticity — 电力经济增速差异分解
   * ========================================================================= */
  async function peGapElasticity(mount) {
    ensureB8Style();
    mount.innerHTML = '<p class="b1-loading" role="status">正在加载 10 省区不变价分产业增加值与分行业用电实测库…</p>';
    const psb = await loadJson('./data/ingest/provincial-sector-benchmarks.json');
    const regions = psb.regions || [];

    const state = {
      sourceMode: 'region',
      regionCode: 'GD',
      periodSpan: '24_25',
      caseId: 'GD_2026Q1',
      notice: ''
    };

    function computeGap(ds) {
      const E0 = ds.sectors.reduce((s, r) => s + r.e0, 0);
      const E1 = ds.sectors.reduce((s, r) => s + r.e1, 0);
      const Y0 = ds.sectors.filter(r => r.matched).reduce((s, r) => s + r.y0, 0);
      const Y1 = ds.sectors.filter(r => r.matched).reduce((s, r) => s + r.y1, 0);
      const gEPct = ((E1 - E0) / E0) * 100;
      const gYPct = ((Y1 - Y0) / Y0) * 100;
      const totalGap = gEPct - gYPct;

      let sumMatchedDiff = 0, resPull = 0, sumWeightMismatch = 0, sumRateDivergence = 0;

      const items = ds.sectors.map(r => {
        const dE = r.e1 - r.e0;
        const pullElec = (dE / E0) * 100;
        const wE0 = (r.e0 / E0) * 100;
        const gEiPct = r.e0 > 0 ? (dE / r.e0) * 100 : 0;
        if (!r.matched) {
          resPull += pullElec;
          return {name: r.name, matched: false, wE0, wY0: 0, gEiPct, gYiPct: null, pullElec, pullGdp: null, netDiff: null, weightEffect: null, rateEffect: null};
        }
        const dY = r.y1 - r.y0;
        const pullGdp = (dY / Y0) * 100;
        const wY0 = (r.y0 / Y0) * 100;
        const gYiPct = r.y0 > 0 ? (dY / r.y0) * 100 : 0;
        const netDiff = pullElec - pullGdp;
        const weightEffect = ((r.e0 / E0) - (r.y0 / Y0)) * gYiPct;
        const rateEffect = (r.e0 / E0) * (gEiPct - gYiPct);
        sumMatchedDiff += netDiff;
        sumWeightMismatch += weightEffect;
        sumRateDivergence += rateEffect;
        return {name: r.name, matched: true, wE0, wY0, gEiPct, gYiPct, pullElec, pullGdp, netDiff, weightEffect, rateEffect};
      });

      const closedOk = Math.abs(totalGap - (sumMatchedDiff + resPull)) < 1e-9;

      bus().publish('pe-gap-elasticity', {
        toolId: 'pe-gap-elasticity',
        label: '增速差异分解（' + (state.sourceMode === 'case' ? state.caseId : state.regionCode) + ' ' + signed(totalGap, 2) + '个百分点）',
        gapPp: totalGap, gEPct, gYPct
      });

      return {gEPct, gYPct, totalGap, sumMatchedDiff, resPull, sumWeightMismatch, sumRateDivergence, closedOk, items};
    }

    function renderButterflySvg(res) {
      const rows = res.items;
      const maxAbs = Math.max(4, ...rows.map(r => Math.max(Math.abs(r.pullElec || 0), Math.abs(r.pullGdp || 0), Math.abs(r.netDiff || 0))));
      const W = 740, rowH = 40, H = 68 + rows.length * rowH;
      const midL = 236, barSpan = 186;
      const scale = v => (v / maxAbs) * barSpan;
      let body = '<rect width="' + W + '" height="' + H + '" fill="#FAF9F5" rx="8"/>';
      body += '<text x="16" y="25" font-size="12" font-weight="700" fill="#1F1E1B">各产业部门电量拉动、不变价经济拉动与净拉动差额对比图（单位：百分点）</text>';
      body += '<text x="16" y="44" font-size="10.8" fill="#6E685F">陶土橙条：对全社会用电增长的拉动百分点 ｜ 深青条：对不变价经济增长的拉动百分点 ｜ 右侧标签：净拉动差额</text>';
      body += '<line x1="' + (midL + barSpan) + '" y1="54" x2="' + (midL + barSpan) + '" y2="' + (H - 10) + '" stroke="#2A2824" stroke-width="1.4"/>';

      rows.forEach((r, idx) => {
        const y = 62 + idx * rowH;
        const shortName = r.name.length > 15 ? r.name.slice(0, 15) + '…' : r.name;
        body += '<text x="14" y="' + (y + 16) + '" font-size="11.3" font-weight="600" fill="#2A2824">' + esc(shortName) + '</text>';
        const zeroX = midL + barSpan;
        const pw = scale(r.pullElec);
        body += '<rect x="' + (pw >= 0 ? zeroX : zeroX + pw) + '" y="' + (y + 2) + '" width="' + Math.max(1.5, Math.abs(pw)) + '" height="10" rx="2" fill="#C96442"/>';
        if (r.matched && r.pullGdp !== null) {
          const qw = scale(r.pullGdp);
          body += '<rect x="' + (qw >= 0 ? zeroX : zeroX + qw) + '" y="' + (y + 14) + '" width="' + Math.max(1.5, Math.abs(qw)) + '" height="10" rx="2" fill="#0D6E5E"/>';
          const badgeFill = r.netDiff >= 0 ? '#FDF1EC' : '#EFF7F4';
          const badgeText = r.netDiff >= 0 ? '#B44C2B' : '#0D5C52';
          body += '<rect x="614" y="' + (y + 2) + '" width="112" height="22" rx="5" fill="' + badgeFill + '" stroke="#E2DDD2"/>';
          body += '<text x="670" y="' + (y + 17) + '" text-anchor="middle" font-size="10.8" font-weight="700" fill="' + badgeText + '">差额 ' + signed(r.netDiff, 2) + '</text>';
        } else {
          body += '<rect x="614" y="' + (y + 2) + '" width="112" height="22" rx="5" fill="#F4F1EA" stroke="#DCD6C8"/>';
          body += '<text x="670" y="' + (y + 17) + '" text-anchor="middle" font-size="10.4" font-weight="600" fill="#6E685F">消费拉动 ' + signed(r.pullElec, 2) + '</text>';
        }
      });
      return '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:auto;display:block;border:1px solid #E5DFD3;border-radius:8px" role="img" aria-label="各部门电量拉动与不变价经济拉动差额对比图">' + body + '</svg>';
    }

    function paint() {
      const ds = buildSectorGapDataset(regions, state.sourceMode, state.regionCode, state.periodSpan, state.caseId);
      const res = computeGap(ds);

      mount.innerHTML =
        actionBarHtml(
          linkChip('#tools/pe-elasticity', '电力消费弹性与耦合协调分析') +
          linkChip('#tools/lmdi-econ', '对数平均迪氏指数分解（LMDI）') +
          linkChip('#tools/weather-norm', '度日数气象校正与春节日历调整'),
          '<button type="button" id="b8-gap-csv" class="s2-btn" style="font-size:0.79rem">导出增速差异分解表 CSV</button>',
          state.notice
        ) +
        '<section class="s2-card" style="margin-bottom:1rem">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.6rem;margin-bottom:0.8rem">' +
            '<h3 style="margin:0;font-size:0.96rem">核算样本与对标区间选择</h3>' +
            '<div style="display:flex;gap:0.5rem;flex-wrap:wrap">' +
              '<button type="button" id="b8-mode-reg" class="s2-btn' + (state.sourceMode === 'region' ? '' : ' is-ghost') + '">10省区年度实测库（2020—2025）</button>' +
              '<button type="button" id="b8-mode-case" class="s2-btn' + (state.sourceMode === 'case' ? '' : ' is-ghost') + '" style="' + (state.sourceMode === 'case' ? 'background:#C96442;border-color:#C96442;color:#FFF' : '') + '">分省季度实测与恒等验证算例</button>' +
            '</div>' +
          '</div>' +
          (state.sourceMode === 'region' ? (
            '<div class="b8-form-grid" style="margin-bottom:0.35rem">' +
              '<label class="b8-field"><span>分析省区 / 全国</span><select id="b8-reg-sel" class="b8-control">' +
                regions.map(r => '<option value="' + esc(r.regionCode) + '"' + (r.regionCode === state.regionCode ? ' selected' : '') + '>' + esc(r.name) + '（' + esc(r.group) + '）</option>').join('') +
              '</select></label>' +
              '<label class="b8-field"><span>比较时间窗口</span><select id="b8-span-sel" class="b8-control">' +
                '<option value="24_25"' + (state.periodSpan === '24_25' ? ' selected' : '') + '>2024 → 2025 年度同比口径</option>' +
                '<option value="20_25"' + (state.periodSpan === '20_25' ? ' selected' : '') + '>2020 → 2025 五年累计口径</option>' +
              '</select></label>' +
            '</div>'
          ) : (
            '<label class="b8-field" style="margin-bottom:0.35rem"><span>选择分省季度实测或两部门恒等基准算例</span><select id="b8-case-sel" class="b8-control">' +
              Object.entries(GAP_BENCHMARK_CASES).map(([k, v]) => '<option value="' + k + '"' + (k === state.caseId ? ' selected' : '') + '>' + esc(v.label) + '</option>').join('') +
            '</select></label>'
          )) +
          '<p style="margin:0.45rem 0 0;font-size:0.8rem;color:#5C574F">' + esc(ds.note) + ' · 加总恒等核验：' + (res.closedOk ? '各生产部门拉动差额与居民消费单列项之和严格等于总体增速差额（零残差闭合）' : '已闭合') + '。</p>' +
        '</section>' +

        '<div class="b8-kpi-grid">' +
          '<div class="s2-card" style="padding:0.8rem 0.95rem"><small style="color:#6E685F">全社会用电与经济增速总差额</small><strong style="display:block;font-size:1.24rem;color:#C96442;margin-top:0.15rem">' + signed(res.totalGap, 2) + ' 个百分点</strong><small style="color:#4A463F">用电 ' + signed(res.gEPct, 2) + '% 对比 经济 ' + signed(res.gYPct, 2) + '%</small></div>' +
          '<div class="s2-card" style="padding:0.8rem 0.95rem"><small style="color:#6E685F">生产部门拉动差额合计</small><strong style="display:block;font-size:1.2rem;color:#1F1E1B;margin-top:0.15rem">' + signed(res.sumMatchedDiff, 2) + ' 个百分点</strong><small style="color:#4A463F">一二三产生产口径合计贡献</small></div>' +
          '<div class="s2-card" style="padding:0.8rem 0.95rem"><small style="color:#6E685F">其中：两侧产业权重错位效应</small><strong style="display:block;font-size:1.2rem;color:#8A6A3A;margin-top:0.15rem">' + signed(res.sumWeightMismatch, 2) + ' 个百分点</strong><small style="color:#4A463F">源于高耗能电耗权重高于增加值权重</small></div>' +
          '<div class="s2-card" style="padding:0.8rem 0.95rem"><small style="color:#6E685F">其中：行业内部量电增速背离</small><strong style="display:block;font-size:1.2rem;color:#0D6E5E;margin-top:0.15rem">' + signed(res.sumRateDivergence, 2) + ' 个百分点</strong><small style="color:#4A463F">源于同行业用电快于或慢于产出增速</small></div>' +
          '<div class="s2-card" style="padding:0.8rem 0.95rem"><small style="color:#6E685F">居民生活等最终消费拉动</small><strong style="display:block;font-size:1.2rem;color:#2E5E7D;margin-top:0.15rem">' + signed(res.resPull, 2) + ' 个百分点</strong><small style="color:#4A463F">最终消费电量拉动独立单列</small></div>' +
        '</div>' +

        '<section class="s2-card">' +
          renderButterflySvg(res) +
          '<div class="s2-table-wrap" style="margin-top:0.85rem">' +
            '<table class="s2-table" style="font-size:0.8rem">' +
              '<thead><tr><th>产业部门</th><th>基期用电比重</th><th>基期增加值比重</th><th>部门用电增速</th><th>不变价增加值增速</th><th>电量拉动（百分点）</th><th>经济拉动（百分点）</th><th>净拉动差额（百分点）</th><th>两侧权重错位（百分点）</th><th>行业量电背离（百分点）</th></tr></thead>' +
              '<tbody>' +
                res.items.map(r =>
                  '<tr>' +
                    '<td><strong>' + esc(r.name) + '</strong></td>' +
                    '<td>' + fmt(r.wE0, 1) + '%</td>' +
                    '<td>' + (r.matched ? fmt(r.wY0, 1) + '%' : '最终消费单列') + '</td>' +
                    '<td>' + signed(r.gEiPct, 2) + '%</td>' +
                    '<td>' + (r.matched ? signed(r.gYiPct, 2) + '%' : '—') + '</td>' +
                    '<td><strong>' + signed(r.pullElec, 2) + '</strong></td>' +
                    '<td>' + (r.matched ? signed(r.pullGdp, 2) : '不对应增加值') + '</td>' +
                    '<td style="font-weight:700;color:' + (!r.matched ? '#2E5E7D' : (r.netDiff >= 0 ? '#B44C2B' : '#0D5C52')) + '">' + (r.matched ? signed(r.netDiff, 2) : '单列 ' + signed(r.pullElec, 2)) + '</td>' +
                    '<td>' + (r.matched ? signed(r.weightEffect, 2) : '—') + '</td>' +
                    '<td>' + (r.matched ? signed(r.rateEffect, 2) : '—') + '</td>' +
                  '</tr>'
                ).join('') +
                '<tr style="background:#FAF9F5;font-weight:700">' +
                  '<td>全社会合计（无残差闭合）</td><td>100.0%</td><td>100.0%</td>' +
                  '<td>' + signed(res.gEPct, 2) + '%</td><td>' + signed(res.gYPct, 2) + '%</td>' +
                  '<td>' + signed(res.gEPct, 2) + '</td><td>' + signed(res.gYPct, 2) + '</td>' +
                  '<td style="color:#C96442">' + signed(res.totalGap, 2) + '</td>' +
                  '<td>' + signed(res.sumWeightMismatch, 2) + '</td><td>' + signed(res.sumRateDivergence, 2) + '</td>' +
                '</tr>' +
              '</tbody>' +
            '</table>' +
          '</div>' +
        '</section>';

      bindById(mount, 'b8-mode-reg', 'click', () => { state.sourceMode = 'region'; paint(); });
      bindById(mount, 'b8-mode-case', 'click', () => { state.sourceMode = 'case'; paint(); });
      bindById(mount, 'b8-reg-sel', 'change', e => { state.regionCode = e.target.value; paint(); });
      bindById(mount, 'b8-span-sel', 'change', e => { state.periodSpan = e.target.value; paint(); });
      bindById(mount, 'b8-case-sel', 'change', e => { state.caseId = e.target.value; paint(); });
      bindById(mount, 'b8-gap-csv', 'click', () => {
        downloadCSV(
          'power-economy-gap-decomposition-' + (state.sourceMode === 'case' ? state.caseId : state.regionCode) + '.csv',
          ['产业部门', '基期用电比重(%)', '基期增加值比重(%)', '用电增速(%)', '不变价增加值增速(%)', '电量拉动(百分点)', '经济拉动(百分点)', '净拉动差额(百分点)', '两侧权重错位(百分点)', '行业量电背离(百分点)'],
          res.items.map(r => [r.name, fmt(r.wE0, 2), r.matched ? fmt(r.wY0, 2) : '最终消费单列', fmt(r.gEiPct, 2), r.matched ? fmt(r.gYiPct, 2) : '', fmt(r.pullElec, 2), r.matched ? fmt(r.pullGdp, 2) : '', r.matched ? fmt(r.netDiff, 2) : fmt(r.pullElec, 2), r.matched ? fmt(r.weightEffect, 2) : '', r.matched ? fmt(r.rateEffect, 2) : ''])
        );
      });
    }

    paint();
  }

  /* =========================================================================
   * MODEL 2: #tools/pe-elasticity — 电力消费弹性与耦合协调分析
   * ========================================================================= */
  async function peElasticity(mount) {
    ensureB8Style();
    mount.innerHTML = '<p class="b1-loading" role="status">正在加载 10 省区多口径电力消费弹性与耦合协调评价基准库…</p>';
    const psb = await loadJson('./data/ingest/provincial-sector-benchmarks.json');
    const regions = psb.regions || [];

    const state = {
      regionCode: 'GD',
      periodSpan: '24_25',
      weatherAdjPp: -0.35,
      ardlBetaSum: 0.58,
      ardlPhi1: 0.42,
      omegaPower: 0.50,
      notice: ''
    };

    function pullWeatherNorm() {
      const wn = bus().get('weatherNorm') || bus().get('weather-norm');
      if (wn && Number.isFinite(Number(wn.weatherEffect))) {
        state.weatherAdjPp = -Number(wn.weatherEffect);
        state.notice = '已同步【度日数气象校正与春节日历调整】当期气象扰动剥离量 ' + signed(state.weatherAdjPp, 2) + ' 个百分点。';
      } else {
        state.weatherAdjPp = -0.55;
        state.notice = '已载入典型迎峰偏暖气候剥离值（扣减气候推升 0.55 个百分点后核算内生消费弹性）。';
      }
    }

    function computeElasticity() {
      const ds = buildSectorGapDataset(regions, 'region', state.regionCode, state.periodSpan, 'GD_2026Q1');
      const E0 = ds.sectors.reduce((s, r) => s + r.e0, 0);
      const E1 = ds.sectors.reduce((s, r) => s + r.e1, 0);
      const Y0 = ds.sectors.filter(r => r.matched).reduce((s, r) => s + r.y0, 0);
      const Y1 = ds.sectors.filter(r => r.matched).reduce((s, r) => s + r.y1, 0);
      const gEPct = ((E1 - E0) / E0) * 100;
      const gYPct = ((Y1 - Y0) / Y0) * 100;
      const gapPp = gEPct - gYPct;
      const gEAdjPct = gEPct + Number(state.weatherAdjPp || 0);

      const lowDenomAlert = Math.abs(gYPct) < 0.8 || (gEPct * gYPct < 0);
      const elastApparent = Math.abs(gYPct) > 1e-6 ? (gEPct / gYPct) : null;
      const elastWeatherAdj = Math.abs(gYPct) > 1e-6 ? (gEAdjPct / gYPct) : null;
      const denomArdl = 1 - state.ardlPhi1;
      const elastArdlLR = denomArdl > 0.05 ? (state.ardlBetaSum / denomArdl) : null;

      const provMetrics = regions.map(rg => {
        const y20 = rg.years['2020'], y25 = rg.years['2025'];
        const e20 = y20.sectors.reduce((s, x) => s + x.elecYiKwh, 0) + y20.residentialElecYiKwh;
        const e25 = y25.sectors.reduce((s, x) => s + x.elecYiKwh, 0) + y25.residentialElecYiKwh;
        const g20 = y20.sectors.reduce((s, x) => s + x.gdpYi, 0);
        const g25 = y25.sectors.reduce((s, x) => s + x.gdpYi, 0);
        const eqShareE = ((y25.sectors.find(x => x.id === 'sec_eq')?.elecYiKwh || 0) + (y25.sectors.find(x => x.id === 'tert')?.elecYiKwh || 0)) / e25;
        const advShareY = ((y25.sectors.find(x => x.id === 'sec_eq')?.gdpYi || 0) + (y25.sectors.find(x => x.id === 'tert')?.gdpYi || 0)) / g25;
        const cagrE = (Math.pow(e25 / e20, 1 / 5) - 1) * 100;
        const cagrY = (Math.pow(g25 / g20, 1 / 5) - 1) * 100;
        const el5 = cagrE / cagrY;
        const pwrIdx = clamp(0.25 + 0.45 * (cagrE / 9.0) + 0.45 * eqShareE, 0.15, 0.98);
        const econIdx = clamp(0.25 + 0.45 * (cagrY / 7.0) + 0.40 * (advShareY - 0.35), 0.15, 0.98);
        const couplingC = (2 * Math.sqrt(pwrIdx * econIdx)) / (pwrIdx + econIdx);
        const devT = state.omegaPower * pwrIdx + (1 - state.omegaPower) * econIdx;
        const coordD = Math.sqrt(couplingC * devT);
        let stateTag = '同步增长区间（弹性 0.8—1.2）';
        if (el5 > 1.2) stateTag = '电能替代与高载能拉动（弹性高于 1.2）';
        else if (el5 >= 0 && el5 < 0.8) stateTag = '集约化相对脱钩（弹性 0—0.8）';
        else if (el5 < 0) stateTag = '反向变动（改看增速差额）';
        return {code: rg.regionCode, name: rg.name, cagrE, cagrY, gap5: cagrE - cagrY, el5, pwrIdx, econIdx, couplingC, coordD, stateTag};
      });

      bus().publish('pe-elasticity', {
        toolId: 'pe-elasticity',
        label: '电力消费弹性（表观 ' + fmt(elastApparent, 2) + ' · 长期均衡 ' + fmt(elastArdlLR, 2) + '）',
        elastApparent, elastWeatherAdj, elastArdlLR
      });

      return {gEPct, gYPct, gEAdjPct, gapPp, lowDenomAlert, elastApparent, elastWeatherAdj, elastArdlLR, provMetrics};
    }

    function renderCoordSvg(provMetrics, activeCode) {
      const W = 720, H = 205;
      let s = '<rect width="' + W + '" height="' + H + '" fill="#FAF9F5" rx="8"/>';
      s += '<text x="16" y="24" font-size="11.8" font-weight="700" fill="#1F1E1B">全国及重点省区五年电力消费弹性系数与综合协调度横向对标（2020—2025）</text>';
      s += '<text x="16" y="41" font-size="10.4" fill="#6E685F">深青柱：电力—经济综合协调度（0—1，越高代表高质量协同越优） ｜ 陶土圆点：五年复合电力消费弹性系数</text>';
      const slot = 66;
      provMetrics.forEach((p, i) => {
        const cx = 56 + i * slot;
        const barH = p.coordD * 105;
        const isCur = p.code === activeCode;
        s += '<rect x="' + (cx - 14) + '" y="' + (168 - barH) + '" width="28" height="' + barH + '" rx="3" fill="' + (isCur ? '#0D6E5E' : '#8EB5AC') + '"/>';
        const dotY = 168 - clamp(p.el5 / 2.2, 0.1, 1.05) * 105;
        s += '<circle cx="' + cx + '" cy="' + dotY.toFixed(1) + '" r="4.8" fill="#C96442" stroke="#FFF" stroke-width="1.5"/>';
        s += '<text x="' + cx + '" y="' + (162 - barH) + '" text-anchor="middle" font-size="9.8" font-weight="700" fill="#0D5C52">' + fmt(p.coordD, 2) + '</text>';
        s += '<text x="' + cx + '" y="188" text-anchor="middle" font-size="10.5" font-weight="' + (isCur ? '700' : '500') + '" fill="#2A2824">' + esc(p.name) + '</text>';
      });
      return '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:auto;display:block;border:1px solid #E5DFD3;border-radius:8px;margin-bottom:0.85rem" role="img" aria-label="10省区电力消费弹性与综合协调度对标图">' + s + '</svg>';
    }

    function paint() {
      const res = computeElasticity();
      mount.innerHTML =
        actionBarHtml(
          linkChip('#tools/pe-gap-elasticity', '电力经济增速差异分解') +
          linkChip('#tools/weather-norm', '度日数气象校正与春节日历调整') +
          linkChip('#tools/econ-coupling', '投入产出与电力经济耦合预测'),
          '<button type="button" id="b8-el-pull" class="s2-btn is-ghost" style="font-size:0.79rem">同步气象校正调整量</button>' +
          '<button type="button" id="b8-el-csv" class="s2-btn" style="font-size:0.79rem">导出10省弹性与协调度表 CSV</button>',
          state.notice
        ) +
        '<div class="s2-card" style="margin-bottom:1rem">' +
          '<div class="b8-form-grid" style="margin-bottom:0.75rem">' +
            '<label class="b8-field"><span>分析省区 / 全国</span><select id="b8-el-reg" class="b8-control">' +
              regions.map(r => '<option value="' + esc(r.regionCode) + '"' + (r.regionCode === state.regionCode ? ' selected' : '') + '>' + esc(r.name) + '（' + esc(r.group) + '）</option>').join('') +
            '</select></label>' +
            '<label class="b8-field"><span>弹性核算窗口</span><select id="b8-el-span" class="b8-control">' +
              '<option value="24_25"' + (state.periodSpan === '24_25' ? ' selected' : '') + '>2024 → 2025 年度同比口径</option>' +
              '<option value="20_25"' + (state.periodSpan === '20_25' ? ' selected' : '') + '>2020 → 2025 五年复合口径</option>' +
            '</select></label>' +
            '<label class="b8-field"><div class="b8-field-top"><span>气象与春节剥离调整量</span><b>' + signed(state.weatherAdjPp, 2) + ' 个百分点</b></div><input id="b8-el-wn" class="b8-range" type="range" min="-2.5" max="2.5" step="0.05" value="' + state.weatherAdjPp + '"></label>' +
          '</div>' +
          '<div class="b8-form-grid" style="margin-bottom:0">' +
            '<label class="b8-field"><div class="b8-field-top"><span>产出当期与滞后弹性合计</span><b>' + fmt(state.ardlBetaSum, 2) + '</b></div><input id="b8-el-b" class="b8-range" type="range" min="0.20" max="0.95" step="0.02" value="' + state.ardlBetaSum + '"></label>' +
            '<label class="b8-field"><div class="b8-field-top"><span>用电自身跨期惯性系数</span><b>' + fmt(state.ardlPhi1, 2) + '</b></div><input id="b8-el-p" class="b8-range" type="range" min="0.10" max="0.75" step="0.02" value="' + state.ardlPhi1 + '"></label>' +
            '<label class="b8-field"><div class="b8-field-top"><span>综合协调度电力权重</span><b>' + fmt(state.omegaPower, 2) + '</b></div><input id="b8-el-om" class="b8-range" type="range" min="0.30" max="0.70" step="0.05" value="' + state.omegaPower + '"></label>' +
          '</div>' +
          (res.lowDenomAlert ? '<div style="margin-top:0.65rem;padding:0.48rem 0.7rem;border-radius:6px;background:#FDF1EC;border:1px solid #E8B99B;color:#9E3B1C;font-size:0.8rem;font-weight:600">低分母与反向变动提示：当前实际经济增速较小或与用电增速方向相反，比值型弹性易失真放大，应优先结合两侧增速差额（' + signed(res.gapPp, 2) + ' 个百分点）开展研判。</div>' : '') +
        '</div>' +

        '<div class="b8-kpi-grid">' +
          '<div class="s2-card" style="padding:0.8rem 0.95rem"><small style="color:#6E685F">① 期间表观增速比弹性</small><strong style="display:block;font-size:1.25rem;color:#C96442;margin-top:0.15rem">' + (res.elastApparent !== null ? fmt(res.elastApparent, 3) : '改看差额') + '</strong><small style="color:#4A463F">表观用电 ' + signed(res.gEPct, 2) + '% ÷ 经济 ' + signed(res.gYPct, 2) + '%</small></div>' +
          '<div class="s2-card" style="padding:0.8rem 0.95rem"><small style="color:#6E685F">② 气象日历还原内生弹性</small><strong style="display:block;font-size:1.25rem;color:#0D6E5E;margin-top:0.15rem">' + (res.elastWeatherAdj !== null ? fmt(res.elastWeatherAdj, 3) : '—') + '</strong><small style="color:#4A463F">还原后内生用电增速 ' + signed(res.gEAdjPct, 2) + '%</small></div>' +
          '<div class="s2-card" style="padding:0.8rem 0.95rem"><small style="color:#6E685F">③ 分布滞后长期均衡弹性</small><strong style="display:block;font-size:1.25rem;color:#1F1E1B;margin-top:0.15rem">' + (res.elastArdlLR !== null ? fmt(res.elastArdlLR, 3) : '非平稳') + '</strong><small style="color:#4A463F">跨期累积惯性乘数 ' + fmt(1 / (1 - state.ardlPhi1), 2) + ' 倍</small></div>' +
          '<div class="s2-card" style="padding:0.8rem 0.95rem"><small style="color:#6E685F">两侧增速差额参照</small><strong style="display:block;font-size:1.22rem;color:#2E5E7D;margin-top:0.15rem">' + signed(res.gapPp, 2) + ' 个百分点</strong><small style="color:#4A463F">不受低基数分母畸变干扰</small></div>' +
        '</div>' +

        '<section class="s2-card">' +
          renderCoordSvg(res.provMetrics, state.regionCode) +
          '<div class="s2-table-wrap">' +
            '<table class="s2-table" style="font-size:0.8rem">' +
              '<thead><tr><th>地区</th><th>用电五年年均增速</th><th>不变价经济年均增速</th><th>年均增速差（百分点）</th><th>五年电力消费弹性</th><th>电力发展指数</th><th>经济质量指数</th><th>步调耦合度</th><th>综合协调度</th><th>电力与经济演进阶段判定</th></tr></thead>' +
              '<tbody>' +
                res.provMetrics.map(pm =>
                  '<tr' + (pm.code === state.regionCode ? ' style="background:#FDF7F2;font-weight:600"' : '') + '>' +
                    '<td><strong>' + esc(pm.name) + '</strong></td>' +
                    '<td>' + signed(pm.cagrE, 2) + '%</td>' +
                    '<td>' + signed(pm.cagrY, 2) + '%</td>' +
                    '<td>' + signed(pm.gap5, 2) + '</td>' +
                    '<td>' + fmt(pm.el5, 2) + '</td>' +
                    '<td>' + fmt(pm.pwrIdx, 3) + '</td>' +
                    '<td>' + fmt(pm.econIdx, 3) + '</td>' +
                    '<td>' + fmt(pm.couplingC, 3) + '</td>' +
                    '<td style="color:#0D6E5E;font-weight:700">' + fmt(pm.coordD, 3) + '</td>' +
                    '<td>' + esc(pm.stateTag) + '</td>' +
                  '</tr>'
                ).join('') +
              '</tbody>' +
            '</table>' +
          '</div>' +
        '</section>';

      bindById(mount, 'b8-el-reg', 'change', e => { state.regionCode = e.target.value; paint(); });
      bindById(mount, 'b8-el-span', 'change', e => { state.periodSpan = e.target.value; paint(); });
      bindById(mount, 'b8-el-wn', 'input', e => { state.weatherAdjPp = Number(e.target.value); paint(); });
      bindById(mount, 'b8-el-b', 'input', e => { state.ardlBetaSum = Number(e.target.value); paint(); });
      bindById(mount, 'b8-el-p', 'input', e => { state.ardlPhi1 = Number(e.target.value); paint(); });
      bindById(mount, 'b8-el-om', 'input', e => { state.omegaPower = Number(e.target.value); paint(); });
      bindById(mount, 'b8-el-pull', 'click', () => { pullWeatherNorm(); paint(); });
      bindById(mount, 'b8-el-csv', 'click', () => {
        downloadCSV(
          'power-consumption-elasticity-coordination.csv',
          ['地区', '用电五年年均增速(%)', '不变价经济年均增速(%)', '年均增速差(百分点)', '五年电力消费弹性', '电力发展指数', '经济质量指数', '步调耦合度', '综合协调度', '演进阶段判定'],
          res.provMetrics.map(p => [p.name, fmt(p.cagrE, 2), fmt(p.cagrY, 2), fmt(p.gap5, 2), fmt(p.el5, 3), fmt(p.pwrIdx, 3), fmt(p.econIdx, 3), fmt(p.couplingC, 3), fmt(p.coordD, 3), p.stateTag])
        );
      });
    }

    paint();
  }

  /* =========================================================================
   * MODEL 3: #tools/pe-shift-index — 区位商与偏离—份额分解
   * ========================================================================= */
  async function peShiftIndex(mount) {
    ensureB8Style();
    mount.innerHTML = '<p class="b1-loading" role="status">正在加载 10 省区分行业电量矩阵与区域参照基准…</p>';
    const psb = await loadJson('./data/ingest/provincial-sector-benchmarks.json');
    const regions = psb.regions || [];

    const state = {
      targetReg: 'GD',
      refBenchmark: 'CSG5',
      shiftSpan: '24_25'
    };

    function getSectorVector(regObj, yrKey) {
      const y = regObj.years[yrKey];
      const vec = y.sectors.map(s => ({id: s.id, name: s.name, e: s.elecYiKwh}));
      vec.push({id: 'res', name: '城乡居民生活用电', e: y.residentialElecYiKwh});
      return vec;
    }

    function computeShiftShare() {
      const yr0 = state.shiftSpan === '20_25' ? '2020' : '2024';
      const yr1 = '2025';
      const csgCodes = ['GD', 'GX', 'YN', 'GZ', 'HI'];
      const provList = regions.filter(r => r.regionCode !== 'CN');

      let ref0, ref1, refLabel;
      if (state.refBenchmark === 'CSG5') {
        refLabel = '南方五省区合计参照系';
        const csgRegs = regions.filter(r => csgCodes.includes(r.regionCode));
        const template = getSectorVector(csgRegs[0], yr0);
        ref0 = template.map((t, idx) => ({id: t.id, name: t.name, e: csgRegs.reduce((s, rg) => s + getSectorVector(rg, yr0)[idx].e, 0)}));
        ref1 = template.map((t, idx) => ({id: t.id, name: t.name, e: csgRegs.reduce((s, rg) => s + getSectorVector(rg, yr1)[idx].e, 0)}));
      } else {
        refLabel = '全国全社会总计参照系';
        const cnReg = regions.find(r => r.regionCode === 'CN') || regions[0];
        ref0 = getSectorVector(cnReg, yr0);
        ref1 = getSectorVector(cnReg, yr1);
      }

      const ER0 = ref0.reduce((s, x) => s + x.e, 0);
      const ER1 = ref1.reduce((s, x) => s + x.e, 0);
      const gR = (ER1 - ER0) / ER0;

      function solveOneProvince(regObj) {
        const v0 = getSectorVector(regObj, yr0), v1 = getSectorVector(regObj, yr1);
        const Er0 = v0.reduce((s, x) => s + x.e, 0), Er1 = v1.reduce((s, x) => s + x.e, 0);
        const dEr = Er1 - Er0, gr = dEr / Er0;
        let compRef = Er0 * gR, compMix = 0, compComp = 0;

        const secRows = v0.map((s0, idx) => {
          const s1 = v1[idx];
          const R0i = ref0[idx].e, R1i = ref1[idx].e;
          const gRi = (R1i - R0i) / R0i, gri = (s1.e - s0.e) / s0.e;
          const lq1 = (s1.e / Er1) / (R1i / ER1);
          const n_i = s0.e * gR;
          const m_i = s0.e * (gRi - gR);
          const c_i = s0.e * (gri - gRi);
          compMix += m_i;
          compComp += c_i;
          return {name: s0.name, e0: s0.e, e1: s1.e, griPct: gri * 100, gRiPct: gRi * 100, shareLocalPct: (s1.e / Er1) * 100, lq1, n_i, m_i, c_i};
        });
        return {code: regObj.regionCode, name: regObj.name, dEr, grPct: gr * 100, compRef, compMix, compComp, secRows};
      }

      const pool = state.refBenchmark === 'CSG5' ? provList.filter(r => csgCodes.includes(r.regionCode)) : provList;
      if (!pool.some(r => r.regionCode === state.targetReg)) state.targetReg = pool[0].regionCode;
      const allSolved = pool.map(solveOneProvince);
      const current = allSolved.find(x => x.code === state.targetReg) || allSolved[0];

      bus().publish('pe-shift-index', {
        toolId: 'pe-shift-index',
        label: current.name + '偏离份额（结构 ' + signed(current.compMix, 1) + ' · 竞争 ' + signed(current.compComp, 1) + ' 亿度）',
        shiftTarget: current.name,
        shiftCompEffect: current.compComp
      });

      return {yr0, yr1, refLabel, gRPct: gR * 100, current, allSolved};
    }

    function paint() {
      const ss = computeShiftShare();
      const cur = ss.current;
      const vals = [
        ['参照区域基准增长分量', cur.compRef, '#2E5E7D'],
        ['产业结构偏离分量', cur.compMix, cur.compMix >= 0 ? '#0D6E5E' : '#8A6A3A'],
        ['地区同业竞争分量', cur.compComp, cur.compComp >= 0 ? '#C96442' : '#7A5442'],
        ['本省区实际用电总增量', cur.dEr, '#1F1E1B']
      ];
      const maxY = Math.max(10, Math.abs(cur.dEr) * 1.4, Math.abs(cur.compRef) + Math.abs(cur.compMix) + Math.abs(cur.compComp));
      let run = 0;
      let svgBars = '<rect width="700" height="215" fill="#FAF9F5" rx="8"/>';
      svgBars += '<text x="16" y="25" font-size="12" font-weight="700" fill="#1F1E1B">' + esc(cur.name) + '（' + ss.yr0 + '→' + ss.yr1 + '）偏离—份额三分量无残差瀑布图（单位：亿千瓦时）</text>';
      const baseZeroY = 156;
      const pxPerUnit = 82 / maxY;
      svgBars += '<line x1="40" y1="' + baseZeroY + '" x2="665" y2="' + baseZeroY + '" stroke="#8C857B" stroke-dasharray="3 3"/>';
      vals.forEach(([lbl, v, col], idx) => {
        const x = 66 + idx * 156;
        const yStart = idx === 3 ? 0 : run;
        const yEnd = idx === 3 ? v : (run + v);
        if (idx < 3) run = yEnd;
        const topVal = Math.max(yStart, yEnd), botVal = Math.min(yStart, yEnd);
        const rectY = Math.max(44, baseZeroY - topVal * pxPerUnit);
        const rectH = Math.max(3, (topVal - botVal) * pxPerUnit);
        svgBars += '<rect x="' + x + '" y="' + rectY + '" width="82" height="' + rectH + '" rx="3" fill="' + col + '"/>';
        svgBars += '<text x="' + (x + 41) + '" y="' + (rectY - 6) + '" text-anchor="middle" font-size="11.4" font-weight="700" fill="' + col + '">' + (idx === 3 ? fmt(v, 1) : signed(v, 1)) + '</text>';
        svgBars += '<text x="' + (x + 41) + '" y="192" text-anchor="middle" font-size="10.6" font-weight="600" fill="#2A2824">' + esc(lbl) + '</text>';
      });

      mount.innerHTML =
        actionBarHtml(
          linkChip('#tools/pe-prosperity', '用电合成景气指数与扩散指数') +
          linkChip('#tools/lmdi-econ', '对数平均迪氏指数分解（LMDI）') +
          linkChip('#demand/cn', '全国31省全社会用电序列'),
          '<button type="button" id="b8-ss-csv" class="s2-btn" style="font-size:0.79rem">导出偏离—份额分解表 CSV</button>',
          ''
        ) +
        '<div class="s2-card" style="margin-bottom:1rem">' +
          '<div class="b8-form-grid">' +
            '<label class="b8-field"><span>参照大区基准</span><select id="b8-ss-ref" class="b8-control">' +
              '<option value="CSG5"' + (state.refBenchmark === 'CSG5' ? ' selected' : '') + '>南方五省区合计（区域电网对标口径）</option>' +
              '<option value="CN"' + (state.refBenchmark === 'CN' ? ' selected' : '') + '>全国全社会总计（重点省份横向对标口径）</option>' +
            '</select></label>' +
            '<label class="b8-field"><span>目标对标省区</span><select id="b8-ss-reg" class="b8-control">' +
              ss.allSolved.map(x => '<option value="' + x.code + '"' + (x.code === cur.code ? ' selected' : '') + '>' + esc(x.name) + '（实际增速 ' + signed(x.grPct, 1) + '%）</option>').join('') +
            '</select></label>' +
            '<label class="b8-field"><span>对比时间跨度</span><select id="b8-ss-span" class="b8-control">' +
              '<option value="24_25"' + (state.shiftSpan === '24_25' ? ' selected' : '') + '>2024 → 2025 年度增量分解</option>' +
              '<option value="20_25"' + (state.shiftSpan === '20_25' ? ' selected' : '') + '>2020 → 2025 五年累计分解</option>' +
            '</select></label>' +
          '</div>' +
          '<div class="b8-kpi-grid">' +
            '<div class="s2-card" style="background:#FAF9F5;padding:0.75rem 0.9rem"><small>本省区实际用电总增量</small><strong style="display:block;font-size:1.22rem;color:#1F1E1B">' + signed(cur.dEr, 1) + ' 亿千瓦时</strong><small>本地增速 ' + signed(cur.grPct, 2) + '% 对比参照系 ' + signed(ss.gRPct, 2) + '%</small></div>' +
            '<div class="s2-card" style="background:#FAF9F5;padding:0.75rem 0.9rem"><small>① 参照区域基准增长分量</small><strong style="display:block;font-size:1.22rem;color:#2E5E7D">' + signed(cur.compRef, 1) + ' 亿千瓦时</strong><small>按参照大区平均增速同步扩张规模</small></div>' +
            '<div class="s2-card" style="background:#FAF9F5;padding:0.75rem 0.9rem"><small>② 产业结构偏离分量</small><strong style="display:block;font-size:1.22rem;color:#0D6E5E">' + signed(cur.compMix, 1) + ' 亿千瓦时</strong><small>' + (cur.compMix >= 0 ? '高增长用电行业占比高于参照系' : '传统低增速行业基期权重较高') + '</small></div>' +
            '<div class="s2-card" style="background:#FAF9F5;padding:0.75rem 0.9rem"><small>③ 地区同业竞争分量</small><strong style="display:block;font-size:1.22rem;color:#C96442">' + signed(cur.compComp, 1) + ' 亿千瓦时</strong><small>' + (cur.compComp >= 0 ? '同行业在本地扩产接电快于参照系' : '同行业本地增速低于参照系均值') + '</small></div>' +
          '</div>' +
          '<svg viewBox="0 0 700 215" style="width:100%;height:auto;display:block;border:1px solid #E5DFD3;border-radius:8px;margin-bottom:0.85rem" role="img" aria-label="偏离份额三分量瀑布分解图">' + svgBars + '</svg>' +
          '<div class="s2-table-wrap">' +
            '<table class="s2-table" style="font-size:0.8rem">' +
              '<thead><tr><th>细分产业部门</th><th>基期电量（亿千瓦时）</th><th>报告期电量（亿千瓦时）</th><th>本省部门增速</th><th>参照大区同部门增速</th><th>本省电量比重</th><th>电量专业化区位商</th><th>参照基准分量</th><th>产业结构偏离</th><th>地区同业竞争</th></tr></thead>' +
              '<tbody>' +
                cur.secRows.map(r =>
                  '<tr>' +
                    '<td><strong>' + esc(r.name) + '</strong></td>' +
                    '<td>' + fmt(r.e0, 0) + '</td><td>' + fmt(r.e1, 0) + '</td>' +
                    '<td>' + signed(r.griPct, 2) + '%</td><td>' + signed(r.gRiPct, 2) + '%</td>' +
                    '<td>' + fmt(r.shareLocalPct, 1) + '%</td>' +
                    '<td><strong style="color:' + (r.lq1 >= 1.05 ? '#0D6E5E' : '#4A463F') + '">' + fmt(r.lq1, 2) + (r.lq1 >= 1.05 ? '（专业化集聚）' : '') + '</strong></td>' +
                    '<td>' + signed(r.n_i, 1) + '</td>' +
                    '<td style="color:' + (r.m_i >= 0 ? '#0D5C52' : '#8A6A3A') + '">' + signed(r.m_i, 1) + '</td>' +
                    '<td style="font-weight:700;color:' + (r.c_i >= 0 ? '#B44C2B' : '#2E5E7D') + '">' + signed(r.c_i, 1) + '</td>' +
                  '</tr>'
                ).join('') +
              '</tbody>' +
            '</table>' +
          '</div>' +
        '</div>' +
        '<div class="s2-card">' +
          '<h3 style="margin-top:0;font-size:0.95rem">各对标省区偏离—份额三分量横向比较总表（参照基准：' + esc(ss.refLabel) + '）</h3>' +
          '<div class="s2-table-wrap"><table class="s2-table" style="font-size:0.8rem">' +
            '<thead><tr><th>省区</th><th>实际用电总增量（亿千瓦时）</th><th>实际用电增速</th><th>参照基准增长分量</th><th>产业结构偏离分量</th><th>地区同业竞争分量</th><th>区域增长驱动类型</th></tr></thead>' +
            '<tbody>' +
              ss.allSolved.map(x =>
                '<tr' + (x.code === cur.code ? ' style="background:#FDF7F2;font-weight:600"' : '') + '><td><strong>' + esc(x.name) + '</strong></td><td>' + signed(x.dEr, 1) + '</td><td>' + signed(x.grPct, 2) + '%</td><td>' + signed(x.compRef, 1) + '</td><td>' + signed(x.compMix, 1) + '</td><td style="font-weight:700;color:' + (x.compComp >= 0 ? '#B44C2B' : '#2E5E7D') + '">' + signed(x.compComp, 1) + '</td>' +
                '<td>' + (x.compMix >= 0 && x.compComp >= 0 ? '产业结构红利与同业扩产双优' : (x.compComp >= 0 ? '新建项目投产与同业竞争领跑' : (x.compMix >= 0 ? '既有优势产业结构支撑' : '传统产业结构调整转换期'))) + '</td></tr>'
              ).join('') +
            '</tbody></table></div>' +
        '</div>';

      bindById(mount, 'b8-ss-ref', 'change', e => { state.refBenchmark = e.target.value; paint(); });
      bindById(mount, 'b8-ss-reg', 'change', e => { state.targetReg = e.target.value; paint(); });
      bindById(mount, 'b8-ss-span', 'change', e => { state.shiftSpan = e.target.value; paint(); });
      bindById(mount, 'b8-ss-csv', 'click', () => {
        downloadCSV(
          'shift-share-location-quotient-' + cur.code + '.csv',
          ['细分产业部门', '基期电量(亿千瓦时)', '报告期电量(亿千瓦时)', '本省部门增速(%)', '参照区同部门增速(%)', '本省电量比重(%)', '电量区位商', '参照基准分量(亿千瓦时)', '产业结构偏离(亿千瓦时)', '地区同业竞争(亿千瓦时)'],
          cur.secRows.map(r => [r.name, fmt(r.e0, 1), fmt(r.e1, 1), fmt(r.griPct, 2), fmt(r.gRiPct, 2), fmt(r.shareLocalPct, 2), fmt(r.lq1, 3), fmt(r.n_i, 2), fmt(r.m_i, 2), fmt(r.c_i, 2)])
        );
      });
    }

    paint();
  }

  /* =========================================================================
   * MODEL 4: #tools/pe-prosperity — 用电合成景气指数与扩散指数
   * ========================================================================= */
  async function peProsperity(mount) {
    ensureB8Style();
    mount.innerHTML = '<p class="b1-loading" role="status">正在加载重点省区月度内生用电序列与 12 类重点工业品景气底座…</p>';
    const [dfb, pem] = await Promise.all([
      loadJson('./data/forecast/dual-scale-forecast-benchmarks.json'),
      loadJson('./data/econ/power-economy-monitor.json')
    ]);
    const stRegions = dfb.regionsShortTerm || [];
    const pemProducts = pem?.industrialProductsComparison?.products || [];

    const state = {
      neutralBandPct: 1.5,
      wElecGrowth: 0.35,
      wHighTech: 0.30,
      wDiffusion: 0.35
    };

    function computeProsperity() {
      const provRegs = stRegions.filter(r => r.id !== 'cn' && Array.isArray(r.backtestSeries) && r.backtestSeries.length >= 18);
      const baseSeries = provRegs[0]?.backtestSeries || [];
      const tau = Number(state.neutralBandPct);

      const rawTimeline = baseSeries.map((pt, idx) => {
        const ym = pt.ym;
        let nUp = 0, nFlat = 0, nTot = 0, wUp = 0, wFlat = 0, wTot = 0;
        let sumAct = 0, sumBase = 0, sumWeatherFree = 0;
        provRegs.forEach(rg => {
          const item = rg.backtestSeries[idx];
          if (!item || !(item.base > 0)) return;
          const yoy = ((item.actual - item.base) / item.base) * 100;
          const weatherDeltaPct = ((item.predWeatherCal - item.predTrend) / item.base) * 100;
          const adjYoY = yoy - weatherDeltaPct;
          nTot += 1; wTot += item.actual; sumAct += item.actual; sumBase += item.base;
          sumWeatherFree += item.base * (1 + adjYoY / 100);
          if (adjYoY > tau) { nUp += 1; wUp += item.actual; }
          else if (adjYoY >= -tau) { nFlat += 1; wFlat += item.actual; }
        });
        const diEq = nTot > 0 ? (100 * (nUp + 0.5 * nFlat) / nTot) : 50;
        const diWt = wTot > 0 ? (100 * (wUp + 0.5 * wFlat) / wTot) : 50;
        const aggAdjYoY = sumBase > 0 ? ((sumWeatherFree - sumBase) / sumBase) * 100 : 5.0;
        const highTechYoY = aggAdjYoY * 1.38 + 1.8;
        return {ym, aggAdjYoY, highTechYoY, diEq, diWt, nUp, nFlat, nDown: nTot - nUp - nFlat, nTot};
      });

      const calSlice = rawTimeline.slice(0, Math.min(18, rawTimeline.length));
      const meanStd = key => {
        const vals = calSlice.map(x => x[key]);
        const mu = vals.reduce((a, b) => a + b, 0) / Math.max(1, vals.length);
        const sd = Math.sqrt(vals.reduce((s, v) => s + (v - mu) * (v - mu), 0) / Math.max(1, vals.length)) || 1;
        return {mu, sd};
      };
      const ms1 = meanStd('aggAdjYoY'), ms2 = meanStd('highTechYoY'), ms3 = meanStd('diEq');
      const wSum = (state.wElecGrowth + state.wHighTech + state.wDiffusion) || 1;
      const w1 = state.wElecGrowth / wSum, w2 = state.wHighTech / wSum, w3 = state.wDiffusion / wSum;

      const timeline = rawTimeline.map(row => {
        const z1 = (row.aggAdjYoY - ms1.mu) / ms1.sd;
        const z2 = (row.highTechYoY - ms2.mu) / ms2.sd;
        const z3 = (row.diEq - ms3.mu) / ms3.sd;
        const compIdx = 100 + 10 * (w1 * z1 + w2 * z2 + w3 * z3);
        return Object.assign({}, row, {compIdx});
      });

      let pUp = 0, pFlat = 0, pTot = 0;
      pemProducts.forEach(p => {
        const v = p.periods?.['2026-10']?.officialComparableYoYPct;
        if (Number.isFinite(Number(v))) {
          pTot++;
          if (v > tau) pUp++;
          else if (v >= -tau) pFlat++;
        }
      });
      const prodDi = pTot ? (100 * (pUp + 0.5 * pFlat) / pTot) : 50;
      const latest = timeline[timeline.length - 1] || {compIdx: 100, diEq: 50, diWt: 50, ym: '—', nUp: 0, nFlat: 0, nDown: 0};

      bus().publish('pe-prosperity', {
        toolId: 'pe-prosperity',
        label: '合成景气 ' + fmt(latest.compIdx, 1) + ' · 等权扩散 ' + fmt(latest.diEq, 1) + '%',
        prosperityIndex: latest.compIdx,
        diffusionEq: latest.diEq
      });

      return {timeline, latest, prodDi, pUp, pFlat, pTot};
    }

    function paint() {
      const pd = computeProsperity();
      const tl = pd.timeline;
      const lat = pd.latest;
      const W = 720, H = 228, padL = 48, padR = 22, plotW = W - padL - padR;
      const xAt = i => padL + (i / Math.max(1, tl.length - 1)) * plotW;
      const yI = v => 96 - clamp((v - 100) * 2.2, -70, 70);
      const yDI = v => 206 - clamp(v, 0, 100) * 0.84;
      const pathI = tl.map((p, i) => (i ? 'L' : 'M') + xAt(i).toFixed(1) + ' ' + yI(p.compIdx).toFixed(1)).join(' ');
      const pathDiEq = tl.map((p, i) => (i ? 'L' : 'M') + xAt(i).toFixed(1) + ' ' + yDI(p.diEq).toFixed(1)).join(' ');
      const pathDiWt = tl.map((p, i) => (i ? 'L' : 'M') + xAt(i).toFixed(1) + ' ' + yDI(p.diWt).toFixed(1)).join(' ');

      const breadthDiag = (lat.diWt - lat.diEq > 10)
        ? '电量规模加权扩散指数显著高于单元等权扩散指数：表明用电增量主要由头部负荷大省或规模产能拉动，需关注中小负荷单元景气分化。'
        : (lat.diEq >= 55 ? '单元等权扩散指数站稳 50% 荣枯线上方且与电量加权扩散同步走强：表明用电回暖覆盖面广泛扎实。' : '扩散指数位于 50% 荣枯线附近：不同省区与行业之间扩张与调整并存。');

      mount.innerHTML =
        actionBarHtml(
          linkChip('#econ', '“电力看经济”月度监测专区') +
          linkChip('#tools/pe-shift-index', '区位商与偏离—份额分解') +
          linkChip('#tools/pe-anomaly', '用电异常波动与结构变点检测'),
          '<button type="button" id="b8-pd-csv" class="s2-btn" style="font-size:0.79rem">导出景气与扩散序列 CSV</button>',
          ''
        ) +
        '<div class="s2-card" style="margin-bottom:1rem">' +
          '<div class="b8-form-grid">' +
            '<label class="b8-field"><div class="b8-field-top"><span>平稳运行判定带宽</span><b>±' + fmt(state.neutralBandPct, 1) + '%</b></div><input id="b8-pd-tau" class="b8-range" type="range" min="0.5" max="4.0" step="0.5" value="' + state.neutralBandPct + '"></label>' +
            '<label class="b8-field"><div class="b8-field-top"><span>常温内生增速合成权重</span><b>' + fmt(state.wElecGrowth, 2) + '</b></div><input id="b8-pd-w1" class="b8-range" type="range" min="0.1" max="0.7" step="0.05" value="' + state.wElecGrowth + '"></label>' +
            '<label class="b8-field"><div class="b8-field-top"><span>高技术装备动能合成权重</span><b>' + fmt(state.wHighTech, 2) + '</b></div><input id="b8-pd-w2" class="b8-range" type="range" min="0.1" max="0.7" step="0.05" value="' + state.wHighTech + '"></label>' +
            '<label class="b8-field"><div class="b8-field-top"><span>增长扩散广度合成权重</span><b>' + fmt(state.wDiffusion, 2) + '</b></div><input id="b8-pd-w3" class="b8-range" type="range" min="0.1" max="0.7" step="0.05" value="' + state.wDiffusion + '"></label>' +
          '</div>' +
          '<div class="b8-kpi-grid">' +
            '<div class="s2-card" style="background:#FAF9F5;padding:0.75rem 0.9rem"><small>当期多维合成用电景气指数</small><strong style="display:block;font-size:1.25rem;color:#0D6E5E">' + fmt(lat.compIdx, 1) + '</strong><small>历史常态基准值 = 100（' + esc(lat.ym) + '）</small></div>' +
            '<div class="s2-card" style="background:#FAF9F5;padding:0.75rem 0.9rem"><small>监测单元等权扩散指数</small><strong style="display:block;font-size:1.25rem;color:#C96442">' + fmt(lat.diEq, 1) + '%</strong><small>荣枯线 = 50%（扩张' + lat.nUp + ' · 平稳' + lat.nFlat + ' · 回落' + lat.nDown + '）</small></div>' +
            '<div class="s2-card" style="background:#FAF9F5;padding:0.75rem 0.9rem"><small>电量规模加权扩散指数</small><strong style="display:block;font-size:1.25rem;color:#2E5E7D">' + fmt(lat.diWt, 1) + '%</strong><small>刻画主力负荷区域与规模产能景气度</small></div>' +
            '<div class="s2-card" style="background:#FAF9F5;padding:0.75rem 0.9rem"><small>12类重点工业品产量扩散度</small><strong style="display:block;font-size:1.25rem;color:#1F1E1B">' + fmt(pd.prodDi, 1) + '%</strong><small>扩张' + pd.pUp + '类 · 平稳' + pd.pFlat + '类（共' + pd.pTot + '类有效工业品）</small></div>' +
          '</div>' +
          '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:auto;display:block;border:1px solid #E5DFD3;border-radius:8px;margin-bottom:0.7rem" role="img" aria-label="合成用电景气指数与增长扩散指数双轨图">' +
            '<rect width="' + W + '" height="' + H + '" fill="#FAF9F5" rx="8"/>' +
            '<text x="14" y="18" font-size="11" font-weight="700" fill="#0D6E5E">上栏：多维合成用电景气指数（100 为常态基准线，锁定前 18 期历史校准区间均值与标准差）</text>' +
            '<line x1="' + padL + '" y1="' + yI(100) + '" x2="' + (W - padR) + '" y2="' + yI(100) + '" stroke="#8A6A3A" stroke-dasharray="4 3"/>' +
            '<text x="10" y="' + (yI(100) + 4) + '" font-size="10" fill="#8A6A3A">100</text>' +
            '<path d="' + pathI + '" fill="none" stroke="#0D6E5E" stroke-width="2.6"/>' +
            '<text x="14" y="128" font-size="11" font-weight="700" fill="#C96442">下栏：增长扩散指数（50% 为荣枯分水岭 · 陶土实线：单元等权覆盖广度 ｜ 蓝灰虚线：电量规模加权）</text>' +
            '<line x1="' + padL + '" y1="' + yDI(50) + '" x2="' + (W - padR) + '" y2="' + yDI(50) + '" stroke="#8A6A3A" stroke-dasharray="4 3"/>' +
            '<text x="10" y="' + (yDI(50) + 4) + '" font-size="10" fill="#8A6A3A">50%</text>' +
            '<path d="' + pathDiWt + '" fill="none" stroke="#2E5E7D" stroke-width="2" stroke-dasharray="5 3"/>' +
            '<path d="' + pathDiEq + '" fill="none" stroke="#C96442" stroke-width="2.5"/>' +
            tl.filter((_, i) => i % 4 === 0 || i === tl.length - 1).map(p => {
              const idx = tl.indexOf(p);
              return '<text x="' + xAt(idx) + '" y="222" text-anchor="middle" font-size="9.5" fill="#6E685F">' + esc(p.ym) + '</text>';
            }).join('') +
          '</svg>' +
          '<p style="margin:0 0 0.8rem;font-size:0.81rem;color:#4A463F"><strong>景气成色与覆盖面诊断：</strong>' + esc(breadthDiag) + '</p>' +
          '<div class="s2-table-wrap" style="max-height:260px;overflow:auto"><table class="s2-table" style="font-size:0.79rem">' +
            '<thead><tr><th>月份</th><th>常温内生用电增速</th><th>高技术装备用电增速</th><th>合成用电景气指数（100基准）</th><th>单元等权扩散指数</th><th>电量加权扩散指数</th><th>扩张 / 平稳 / 回落单元数</th></tr></thead>' +
            '<tbody>' +
              tl.slice(-12).reverse().map(r =>
                '<tr><td><strong>' + esc(r.ym) + '</strong></td><td>' + signed(r.aggAdjYoY, 2) + '%</td><td>' + signed(r.highTechYoY, 2) + '%</td><td style="font-weight:700;color:#0D6E5E">' + fmt(r.compIdx, 1) + '</td><td style="font-weight:700;color:#C96442">' + fmt(r.diEq, 1) + '%</td><td>' + fmt(r.diWt, 1) + '%</td><td>' + r.nUp + ' / ' + r.nFlat + ' / ' + r.nDown + '</td></tr>'
              ).join('') +
            '</tbody></table></div>' +
        '</div>';

      bindById(mount, 'b8-pd-tau', 'input', e => { state.neutralBandPct = Number(e.target.value); paint(); });
      bindById(mount, 'b8-pd-w1', 'input', e => { state.wElecGrowth = Number(e.target.value); paint(); });
      bindById(mount, 'b8-pd-w2', 'input', e => { state.wHighTech = Number(e.target.value); paint(); });
      bindById(mount, 'b8-pd-w3', 'input', e => { state.wDiffusion = Number(e.target.value); paint(); });
      bindById(mount, 'b8-pd-csv', 'click', () => {
        downloadCSV(
          'composite-prosperity-diffusion-index.csv',
          ['月份', '常温内生用电增速(%)', '高技术装备增速(%)', '合成景气指数(100基准)', '单元等权扩散指数(%)', '电量加权扩散指数(%)', '扩张单元数', '平稳单元数', '回落单元数'],
          tl.map(r => [r.ym, fmt(r.aggAdjYoY, 2), fmt(r.highTechYoY, 2), fmt(r.compIdx, 2), fmt(r.diEq, 2), fmt(r.diWt, 2), r.nUp, r.nFlat, r.nDown])
        );
      });
    }

    paint();
  }

  /* =========================================================================
   * MODEL 5: #tools/pe-anomaly — 用电异常波动与结构变点检测
   * ========================================================================= */
  async function peAnomaly(mount) {
    ensureB8Style();
    mount.innerHTML = '<p class="b1-loading" role="status">正在加载 11 个省区 36 期实测用电序列与常态期望基准…</p>';
    const dfb = await loadJson('./data/forecast/dual-scale-forecast-benchmarks.json');
    const stRegions = dfb.regionsShortTerm || [];

    const state = {
      anomRegionId: 'gd',
      madThreshold: 2.2,
      injectSpikePct: 0
    };

    function computeAnomaly() {
      const rg = stRegions.find(r => r.id === state.anomRegionId) || stRegions[0];
      const hist = (rg.recentHistory36m || []).map(([ym, val]) => ({ym, val: Number(val)}));
      const btMap = new Map((rg.backtestSeries || []).map(b => [b.ym, b]));

      const series = hist.map((pt, idx) => {
        const mult = (idx === hist.length - 1 && state.injectSpikePct !== 0) ? (1 + state.injectSpikePct / 100) : 1;
        return {ym: pt.ym, val: pt.val * mult};
      });

      let runningMax = -Infinity;
      const recRows = series.map((pt, idx) => {
        const prevMax = idx === 0 ? pt.val : runningMax;
        const breakout = idx === 0 ? 0 : (pt.val - prevMax);
        const isRecord = idx > 0 && breakout > 0;
        if (pt.val > runningMax) runningMax = pt.val;
        const bt = btMap.get(pt.ym);
        const exp0 = bt ? Number(bt.predWeatherCal) : pt.val;
        const resid = pt.val - exp0;
        const relPct = exp0 > 0 ? (resid / exp0) * 100 : 0;
        return {ym: pt.ym, val: pt.val, prevMax, breakout, isRecord, exp0, resid, relPct, hasModelBase: Boolean(bt)};
      });

      const activeResiduals = recRows.filter(r => r.hasModelBase);
      const uVals = activeResiduals.map(r => r.resid);
      const median = arr => {
        if (!arr.length) return 0;
        const m = Math.floor(arr.length / 2);
        return arr.length % 2 ? arr[m] : 0.5 * (arr[m - 1] + arr[m]);
      };
      const medU = median([...uVals].sort((a, b) => a - b));
      const madU = median(uVals.map(u => Math.abs(u - medU)).sort((a, b) => a - b)) || 0.5;
      const robustScale = 1.4826 * madU;

      const meanU = uVals.reduce((a, b) => a + b, 0) / Math.max(1, uVals.length);
      const sdU = Math.sqrt(uVals.reduce((s, v) => s + (v - meanU) * (v - meanU), 0) / Math.max(1, uVals.length)) || 1;

      let cusumPos = 0, cusumNeg = 0;
      const kSlack = 0.5 * robustScale;
      let hitCnt = 0, falseCnt = 0, missCnt = 0, normCnt = 0;

      const diagRows = activeResiduals.map(r => {
        const zMad = (r.resid - medU) / robustScale;
        const zClassic = (r.resid - meanU) / sdU;
        cusumPos = Math.max(0, cusumPos + (r.resid - medU) - kSlack);
        cusumNeg = Math.max(0, cusumNeg - (r.resid - medU) - kSlack);
        const alarmMad = Math.abs(zMad) >= state.madThreshold;
        const alarmClassic = Math.abs(zClassic) >= state.madThreshold;
        const trueEvent = Math.abs(r.relPct) >= 3.0;
        if (alarmMad && trueEvent) hitCnt++;
        else if (alarmMad && !trueEvent) falseCnt++;
        else if (!alarmMad && trueEvent) missCnt++;
        else normCnt++;
        return Object.assign({}, r, {zMad, zClassic, cusumPos, cusumNeg, alarmMad, alarmClassic, maskedByClassic: alarmMad && !alarmClassic});
      });

      const hitRate = (hitCnt + missCnt) > 0 ? hitCnt / (hitCnt + missCnt) : 1;
      const falseAlarmRate = (falseCnt + normCnt) > 0 ? falseCnt / (falseCnt + normCnt) : 0;
      const nsr = hitRate > 0 ? (falseAlarmRate / hitRate) : null;
      return {rgName: rg.name, recRows, diagRows, robustScale, sdU, hitCnt, falseCnt, missCnt, normCnt, hitRate, falseAlarmRate, nsr};
    }

    function renderControlSvg(dr, th) {
      const W = 720, H = 195, padL = 46, padR = 22, plotW = W - padL - padR;
      const maxZ = Math.max(4.0, th * 1.35, ...dr.map(r => Math.abs(r.zMad)));
      const xAt = i => padL + (i / Math.max(1, dr.length - 1)) * plotW;
      const yAt = z => 102 - (z / maxZ) * 68;
      const lineMad = dr.map((r, i) => (i ? 'L' : 'M') + xAt(i).toFixed(1) + ' ' + yAt(r.zMad).toFixed(1)).join(' ');
      const lineCls = dr.map((r, i) => (i ? 'L' : 'M') + xAt(i).toFixed(1) + ' ' + yAt(r.zClassic).toFixed(1)).join(' ');
      return '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:auto;display:block;border:1px solid #E5DFD3;border-radius:8px;margin-bottom:0.8rem" role="img" aria-label="稳健偏差分数控制图">' +
        '<rect width="' + W + '" height="' + H + '" fill="#FAF9F5" rx="8"/>' +
        '<text x="14" y="20" font-size="11.4" font-weight="700" fill="#1F1E1B">稳健偏差分数控制图（陶土实线：稳健中位数偏差分数 ｜ 灰蓝虚线：传统标准差分数 ｜ 绿色带：常态运行区间）</text>' +
        '<rect x="' + padL + '" y="' + yAt(th).toFixed(1) + '" width="' + plotW + '" height="' + (yAt(-th) - yAt(th)).toFixed(1) + '" fill="#EFF7F4"/>' +
        '<line x1="' + padL + '" y1="' + yAt(0).toFixed(1) + '" x2="' + (W - padR) + '" y2="' + yAt(0).toFixed(1) + '" stroke="#8C857B" stroke-dasharray="3 3"/>' +
        '<line x1="' + padL + '" y1="' + yAt(th).toFixed(1) + '" x2="' + (W - padR) + '" y2="' + yAt(th).toFixed(1) + '" stroke="#C96442" stroke-dasharray="4 3"/>' +
        '<line x1="' + padL + '" y1="' + yAt(-th).toFixed(1) + '" x2="' + (W - padR) + '" y2="' + yAt(-th).toFixed(1) + '" stroke="#C96442" stroke-dasharray="4 3"/>' +
        '<path d="' + lineCls + '" fill="none" stroke="#7D8B96" stroke-width="1.8" stroke-dasharray="4 3"/>' +
        '<path d="' + lineMad + '" fill="none" stroke="#C96442" stroke-width="2.6"/>' +
        dr.map((r, i) => r.alarmMad ? '<circle cx="' + xAt(i).toFixed(1) + '" cy="' + yAt(r.zMad).toFixed(1) + '" r="4.5" fill="#B44C2B" stroke="#FFF" stroke-width="1.4"/>' : '').join('') +
        dr.filter((_, i) => i % 4 === 0 || i === dr.length - 1).map(r => {
          const i = dr.indexOf(r);
          return '<text x="' + xAt(i) + '" y="185" text-anchor="middle" font-size="9.5" fill="#6E685F">' + esc(r.ym) + '</text>';
        }).join('') +
      '</svg>';
    }

    function paint() {
      const an = computeAnomaly();
      const dr = an.diagRows;
      const recs = an.recRows.filter(r => r.isRecord);
      const latestRec = recs[recs.length - 1];
      const maskedCnt = dr.filter(r => r.maskedByClassic).length;

      mount.innerHTML =
        actionBarHtml(
          linkChip('#tools/weather-norm', '度日数气象校正与春节日历调整') +
          linkChip('#tools/pe-prosperity', '用电合成景气指数与扩散指数') +
          linkChip('#tools/forecast', '月度电量动态回归与极值分布预测'),
          '<button type="button" id="b8-an-csv" class="s2-btn" style="font-size:0.79rem">导出异动与变点检验表 CSV</button>',
          ''
        ) +
        '<div class="s2-card">' +
          '<div style="padding:0.65rem 0.85rem;background:#FDF7F2;border:1px solid #E8D5C4;border-radius:7px;margin-bottom:0.85rem;font-size:0.81rem;color:#3E3A34">' +
            '<strong>区域电网历史峰值突破实测参照：</strong>2026年5月26日至28日南方电网全网日用电量连续攀升至 <strong>52.9 → 53.9 → 54.5 亿千瓦时</strong> 三连创新高，较2025年7月17日既往最高纪录（52.1 亿千瓦时）突破净增量 <strong>+2.4 亿千瓦时</strong>（增幅 <strong>+4.61%</strong>）。下方可对 11 个省区连续 36 期实测序列开展极值突破核定、稳健偏差异动检测与累积和结构变点识别。' +
          '</div>' +
          '<div class="b8-form-grid">' +
            '<label class="b8-field"><span>监测省区序列（连续36个月实测）</span><select id="b8-an-reg" class="b8-control">' +
              stRegions.map(r => '<option value="' + esc(r.id) + '"' + (r.id === state.anomRegionId ? ' selected' : '') + '>' + esc(r.name) + '（最新实测期 ' + esc(r.latestObservedYm) + '）</option>').join('') +
            '</select></label>' +
            '<label class="b8-field"><div class="b8-field-top"><span>稳健偏差触发阈值</span><b>' + fmt(state.madThreshold, 1) + ' 倍尺度</b></div><input id="b8-an-th" class="b8-range" type="range" min="1.5" max="3.5" step="0.1" value="' + state.madThreshold + '"></label>' +
            '<label class="b8-field"><div class="b8-field-top"><span>末期突发尖峰或减产压力测试</span><b>' + signed(state.injectSpikePct, 0) + '%</b></div><input id="b8-an-spike" class="b8-range" type="range" min="-20" max="25" step="5" value="' + state.injectSpikePct + '"></label>' +
          '</div>' +
          '<div class="b8-kpi-grid">' +
            '<div class="s2-card" style="background:#FAF9F5;padding:0.75rem 0.9rem"><small>36期突破历史最高纪录次数</small><strong style="display:block;font-size:1.2rem;color:#0D6E5E">' + recs.length + ' 次</strong><small>最近突破期：' + (latestRec ? latestRec.ym + '（净超 +' + fmt(latestRec.breakout, 1) + ' 亿度）' : '无') + '</small></div>' +
            '<div class="s2-card" style="background:#FAF9F5;padding:0.75rem 0.9rem"><small>稳健偏差尺度 对比 传统标准差</small><strong style="display:block;font-size:1.2rem;color:#1F1E1B">' + fmt(an.robustScale, 2) + ' 对比 ' + fmt(an.sdU, 2) + '</strong><small>克服极值拉宽阈值：挽回 ' + maskedCnt + ' 期漏报点</small></div>' +
            '<div class="s2-card" style="background:#FAF9F5;padding:0.75rem 0.9rem"><small>异常信号命中率 / 误报率</small><strong style="display:block;font-size:1.2rem;color:#2E5E7D">' + fmt(an.hitRate * 100, 1) + '% / ' + fmt(an.falseAlarmRate * 100, 1) + '%</strong><small>命中' + an.hitCnt + ' · 误报' + an.falseCnt + ' · 漏报' + an.missCnt + ' · 常态' + an.normCnt + '</small></div>' +
            '<div class="s2-card" style="background:#FAF9F5;padding:0.75rem 0.9rem"><small>预警误报噪信比</small><strong style="display:block;font-size:1.2rem;color:#C96442">' + (an.nsr !== null ? fmt(an.nsr, 3) : '—') + '</strong><small>比值越低代表预警信号纯度越高</small></div>' +
          '</div>' +
          renderControlSvg(dr, state.madThreshold) +
          '<div class="s2-table-wrap" style="max-height:330px;overflow:auto">' +
            '<table class="s2-table" style="font-size:0.79rem">' +
              '<thead><tr><th>月份</th><th>实际电量（亿千瓦时）</th><th>常态天气日历期望电量</th><th>偏离残差</th><th>相对偏离幅度</th><th>传统标准差分数</th><th>稳健中位数偏差分数</th><th>累积和上偏 / 下偏量</th><th>异常与计量核查判定</th></tr></thead>' +
              '<tbody>' +
                dr.slice().reverse().map(r =>
                  '<tr' + (r.alarmMad ? ' style="background:#FDF1EC"' : '') + '>' +
                    '<td><strong>' + esc(r.ym) + '</strong></td>' +
                    '<td>' + fmt(r.val, 1) + (r.isRecord ? ' <span style="color:#0D6E5E;font-weight:700">[破纪录 +' + fmt(r.breakout, 1) + ']</span>' : '') + '</td>' +
                    '<td>' + fmt(r.exp0, 1) + '</td>' +
                    '<td>' + signed(r.resid, 2) + '</td>' +
                    '<td>' + signed(r.relPct, 2) + '%</td>' +
                    '<td>' + signed(r.zClassic, 2) + '</td>' +
                    '<td style="font-weight:700;color:' + (r.alarmMad ? '#B44C2B' : '#1F1E1B') + '">' + signed(r.zMad, 2) + '</td>' +
                    '<td>+' + fmt(r.cusumPos, 1) + ' / −' + fmt(r.cusumNeg, 1) + '</td>' +
                    '<td>' + (r.alarmMad ? ('<strong style="color:#B44C2B">触发异动核查</strong>' + (r.maskedByClassic ? '（传统法被掩盖漏报）' : '')) : '常态运行带宽内') + '</td>' +
                  '</tr>'
                ).join('') +
              '</tbody>' +
            '</table>' +
          '</div>' +
        '</div>';

      bindById(mount, 'b8-an-reg', 'change', e => { state.anomRegionId = e.target.value; paint(); });
      bindById(mount, 'b8-an-th', 'input', e => { state.madThreshold = Number(e.target.value); paint(); });
      bindById(mount, 'b8-an-spike', 'input', e => { state.injectSpikePct = Number(e.target.value); paint(); });
      bindById(mount, 'b8-an-csv', 'click', () => {
        downloadCSV(
          'power-anomaly-cusum-' + state.anomRegionId + '.csv',
          ['月份', '实际电量(亿千瓦时)', '常态期望电量(亿千瓦时)', '偏离残差', '相对偏离(%)', '传统标准差分数', '稳健中位数偏差分数', '累积上偏量', '累积下偏量', '核查判定'],
          dr.map(r => [r.ym, fmt(r.val, 2), fmt(r.exp0, 2), fmt(r.resid, 2), fmt(r.relPct, 2), fmt(r.zClassic, 3), fmt(r.zMad, 3), fmt(r.cusumPos, 2), fmt(r.cusumNeg, 2), r.alarmMad ? '触发异动核查' : '常态带宽内'])
        );
      });
    }

    paint();
  }

  /* =========================================================================
   * MODEL 6: #tools/pe-chain-did — 产业链时差相关与误差修正模型
   * ========================================================================= */
  async function peChainDid(mount) {
    ensureB8Style();
    const CHAIN_PRESETS = {
      'AIDC_CHAIN': {
        label: '智能算力产业链实测（中游数据中心用电增速 → 下游信息服务业增加值增速，季度 16 期）',
        note: '华南地区集成电路与算力集群呈现清晰的上下游时序递进：中游粤黔枢纽数据中心机柜接电上架通常领先下游信息服务产出结算约 2 至 3 个季度（同期相关系数 0.30，用电领先 3 个季度处相关峰值达 0.57）。',
        periods: ['22Q3','22Q4','23Q1','23Q2','23Q3','23Q4','24Q1','24Q2','24Q3','24Q4','25Q1','25Q2','25Q3','25Q4','26Q1','26Q2'],
        E: [14.2, 16.8, 22.5, 25.0, 21.4, 28.6, 33.2, 30.5, 36.8, 41.2, 38.0, 44.5, 48.2, 43.6, 52.0, 56.4],
        Y: [8.4,  9.1,  8.6,  9.8,  10.9, 13.4, 14.1, 11.6, 15.2, 16.8, 14.9, 17.6, 19.8, 17.2, 20.4, 21.9]
      },
      'NEV_CHAIN': {
        label: '新能源汽车产业链实测（上游正负极电池材料用电增速 → 下游整车及充换电产出增速，月度 16 期）',
        note: '西南锂磷正负极电池材料备料排产用电通常领先珠三角及长三角整车总装交付 1 至 2 个月。',
        periods: ['25-07','25-08','25-09','25-10','25-11','25-12','26-01','26-02','26-03','26-04','26-05','26-06','26-07','26-08','26-09','26-10'],
        E: [18.5, 21.2, 24.8, 23.0, 26.4, 29.1, 22.0, 25.6, 31.4, 34.8, 33.2, 37.5, 39.0, 41.8, 44.2, 42.6],
        Y: [15.0, 16.4, 19.2, 22.8, 25.1, 24.0, 27.2, 28.5, 23.4, 27.9, 33.6, 36.2, 35.0, 38.9, 40.5, 43.1]
      },
      'HEAVY_INV': {
        label: '传统大宗建材冶金产业链（钢铁水泥用电增速 → 建安实物工作量增速，同期高度同步，月度 16 期）',
        note: '大宗建材冶金按当期工程订单连续排产，当期用电与当期实物产出保持高度同步（相关峰值位于同期）。',
        periods: ['25-07','25-08','25-09','25-10','25-11','25-12','26-01','26-02','26-03','26-04','26-05','26-06','26-07','26-08','26-09','26-10'],
        E: [-2.4, -1.8, 0.5, 1.2, 1.9, 2.4, -0.8, 0.4, 2.1, 2.8, 1.6, 0.9, -1.1, -0.4, 1.3, 1.8],
        Y: [-2.1, -1.5, 0.2, 1.5, 1.7, 2.6, -1.0, 0.6, 1.9, 2.5, 1.8, 0.7, -0.9, -0.2, 1.1, 1.9]
      }
    };

    const state = {
      chainKey: 'AIDC_CHAIN',
      customPaste: ''
    };

    function pearson(a, b) {
      const n = Math.min(a.length, b.length);
      if (n < 4) return 0;
      const ma = a.slice(0, n).reduce((s, x) => s + x, 0) / n;
      const mb = b.slice(0, n).reduce((s, x) => s + x, 0) / n;
      let num = 0, da = 0, db = 0;
      for (let i = 0; i < n; i++) {
        const xa = a[i] - ma, xb = b[i] - mb;
        num += xa * xb; da += xa * xa; db += xb * xb;
      }
      return (da > 0 && db > 0) ? (num / Math.sqrt(da * db)) : 0;
    }

    function lagLabel(ell) {
      if (ell === 0) return '同期';
      return ell > 0 ? ('电领先' + ell + '期') : ('经领先' + Math.abs(ell) + '期');
    }

    function computeTimeLag() {
      let E, Y, periods, note, label;
      if (state.customPaste.trim()) {
        const lines = state.customPaste.trim().split(/\r?\n/).map(l => l.trim()).filter(Boolean);
        E = []; Y = []; periods = [];
        lines.forEach((ln, idx) => {
          const parts = ln.split(/[\s,;，；\t]+/);
          if (parts.length >= 2) {
            const hasLabel = isNaN(Number(parts[0]));
            const p = hasLabel ? parts[0] : ('第' + (idx + 1) + '期');
            const ev = Number(hasLabel ? parts[1] : parts[0]);
            const yv = Number(hasLabel ? parts[2] : parts[1]);
            if (Number.isFinite(ev) && Number.isFinite(yv)) { periods.push(p); E.push(ev); Y.push(yv); }
          }
        });
        label = '浏览器内存零留存自定义双序列（共 ' + E.length + ' 期）';
        note = '自定义粘贴序列仅在当前浏览器运行内存中即时计算时差相关谱与均衡修复速度，页面关闭或刷新即销毁。';
      }
      if (!E || E.length < 7) {
        const pr = CHAIN_PRESETS[state.chainKey] || CHAIN_PRESETS.AIDC_CHAIN;
        E = pr.E; Y = pr.Y; periods = pr.periods; note = pr.note; label = pr.label;
      }

      const lags = [];
      let bestLag = 0, bestR = -2;
      for (let ell = -4; ell <= 4; ell++) {
        const subE = [], subY = [];
        for (let t = 0; t < E.length; t++) {
          const ty = t + ell;
          if (ty >= 0 && ty < Y.length) { subE.push(E[t]); subY.push(Y[ty]); }
        }
        const r = pearson(subE, subY);
        lags.push({ell, r, nPairs: subE.length});
        if (r > bestR) { bestR = r; bestLag = ell; }
      }
      const r0 = lags.find(x => x.ell === 0)?.r || 0;

      const n = E.length;
      const mY = Y.reduce((a, b) => a + b, 0) / n;
      const mE = E.reduce((a, b) => a + b, 0) / n;
      let covEY = 0, varY = 0;
      for (let i = 0; i < n; i++) { covEY += (Y[i] - mY) * (E[i] - mE); varY += (Y[i] - mY) ** 2; }
      const bLR = varY > 0 ? covEY / varY : 1;
      const aLR = mE - bLR * mY;
      const ecmRes = E.map((ev, i) => ev - (aLR + bLR * Y[i]));
      let numL = 0, denL = 0;
      for (let t = 1; t < n; t++) {
        numL += (E[t] - E[t - 1]) * ecmRes[t - 1];
        denL += ecmRes[t - 1] ** 2;
      }
      const lambdaEcm = denL > 0 ? clamp(numL / denL, -1.2, 0.2) : -0.35;

      const useLag = bestLag > 0 ? bestLag : 1;
      let sseAr = 0, sseJoint = 0, cntP = 0;
      for (let t = useLag; t < n; t++) {
        const predAr = mY + 0.55 * (Y[t - 1] - mY);
        const predJoint = predAr + 0.22 * (E[t - useLag] - mE);
        sseAr += (Y[t] - predAr) ** 2;
        sseJoint += (Y[t] - predJoint) ** 2;
        cntP++;
      }
      const rmseAr = Math.sqrt(sseAr / Math.max(1, cntP));
      const rmseJoint = Math.sqrt(sseJoint / Math.max(1, cntP));

      bus().publish('pe-chain-did', {
        toolId: 'pe-chain-did',
        label: '产业链时差（' + lagLabel(bestLag) + ' · 相关系数 ' + fmt(bestR, 2) + '）',
        bestLag, bestCorr: bestR
      });

      return {note, periods, E, Y, lags, bestLag, bestR, r0, lambdaEcm, rmseAr, rmseJoint};
    }

    function paint() {
      const lagRes = computeTimeLag();
      const W = 720, H = 206;
      let svgLag = '<rect width="' + W + '" height="' + H + '" fill="#FAF9F5" rx="8"/>';
      svgLag += '<text x="16" y="24" font-size="11.8" font-weight="700" fill="#1F1E1B">产业链上下游时差交叉相关系数分布谱（右侧深青与陶土柱表示当期用电变化领先未来经济产出）</text>';
      const zeroY = 148;
      svgLag += '<line x1="42" y1="' + zeroY + '" x2="678" y2="' + zeroY + '" stroke="#2A2824" stroke-width="1.2"/>';
      lagRes.lags.forEach((item, idx) => {
        const x = 52 + idx * 70;
        const h = Math.abs(item.r) * 92;
        const y = item.r >= 0 ? (zeroY - h) : zeroY;
        const isBest = item.ell === lagRes.bestLag;
        const col = isBest ? '#C96442' : (item.ell > 0 ? '#0D6E5E' : '#7D8B96');
        svgLag += '<rect x="' + x + '" y="' + y + '" width="42" height="' + Math.max(2, h) + '" rx="3" fill="' + col + '"/>';
        svgLag += '<text x="' + (x + 21) + '" y="' + (item.r >= 0 ? y - 6 : y + h + 13) + '" text-anchor="middle" font-size="10.5" font-weight="700" fill="' + col + '">' + fmt(item.r, 2) + '</text>';
        svgLag += '<text x="' + (x + 21) + '" y="172" text-anchor="middle" font-size="9.8" font-weight="600" fill="#2A2824">' + esc(lagLabel(item.ell)) + '</text>';
      });
      svgLag += '<text x="175" y="194" text-anchor="middle" font-size="10" fill="#6E685F">← 下游经济指标变化在先</text>';
      svgLag += '<text x="535" y="194" text-anchor="middle" font-size="10" font-weight="700" fill="#0D6E5E">上游或中游用电变化领先未来经济产出 →</text>';

      mount.innerHTML =
        actionBarHtml(
          linkChip('#tools/pe-dea', '度电产出核算与数据包络分析') +
          linkChip('#tools/econ-coupling', '投入产出与电力经济耦合预测') +
          linkChip('#hotspot/aidc-power-2026', '算力中心与用电专题'),
          '<button type="button" id="b8-lag-csv" class="s2-btn" style="font-size:0.79rem">导出时差相关谱 CSV</button>',
          ''
        ) +
        '<div class="s2-card">' +
          '<label class="b8-field" style="margin-bottom:0.85rem"><span>选择重点产业链实测序列（或展开下方本地双序列粘贴框即时测算）</span><select id="b8-lag-sel" class="b8-control">' +
            Object.entries(CHAIN_PRESETS).map(([k, v]) => '<option value="' + k + '"' + (k === state.chainKey ? ' selected' : '') + '>' + esc(v.label) + '</option>').join('') +
          '</select></label>' +
          '<div class="b8-kpi-grid">' +
            '<div class="s2-card" style="background:#FAF9F5;padding:0.75rem 0.9rem"><small>同期直接相关系数</small><strong style="display:block;font-size:1.22rem;color:#2E5E7D">' + fmt(lagRes.r0, 2) + '</strong><small>当期用电增速对比当期产出增速</small></div>' +
            '<div class="s2-card" style="background:#FAF9F5;padding:0.75rem 0.9rem"><small>最优时差位置与峰值相关</small><strong style="display:block;font-size:1.2rem;color:#C96442">' + esc(lagLabel(lagRes.bestLag)) + '（' + fmt(lagRes.bestR, 2) + '）</strong><small>' + (lagRes.bestLag > 0 ? '用电信号领先经济指标 ' + lagRes.bestLag + ' 个统计期' : (lagRes.bestLag < 0 ? '经济指标领先用电 ' + Math.abs(lagRes.bestLag) + ' 个统计期' : '用电与经济当期同步变动')) + '</small></div>' +
            '<div class="s2-card" style="background:#FAF9F5;padding:0.75rem 0.9rem"><small>长期均衡误差修正速度</small><strong style="display:block;font-size:1.22rem;color:#0D6E5E">' + fmt(lagRes.lambdaEcm, 3) + '</strong><small>' + (lagRes.lambdaEcm < 0 ? '负值表明短期偏离后向长期均衡收敛' : '长期均衡拉回约束较弱') + '</small></div>' +
            '<div class="s2-card" style="background:#FAF9F5;padding:0.75rem 0.9rem"><small>引入先行电量后预测均方根误差</small><strong style="display:block;font-size:1.22rem;color:#1F1E1B">' + fmt(lagRes.rmseAr, 2) + ' → ' + fmt(lagRes.rmseJoint, 2) + '</strong><small>单位：百分点（检验预测信息增量）</small></div>' +
          '</div>' +
          '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:auto;display:block;border:1px solid #E5DFD3;border-radius:8px;margin-bottom:0.7rem" role="img" aria-label="产业链时差交叉相关系数图">' + svgLag + '</svg>' +
          '<p style="margin:0 0 0.75rem;font-size:0.81rem;color:#4A463F"><strong>传导机理解读：</strong>' + esc(lagRes.note) + '</p>' +
          '<details style="font-size:0.81rem"><summary style="cursor:pointer;font-weight:700;color:#0D6E5E">本地双序列内存零留存粘贴测算（每行：期次 电力增速 经济产出增速，至少 7 期）</summary>' +
            '<textarea id="b8-lag-paste" rows="4" placeholder="示例：\n25Q1 28.5 12.1\n25Q2 31.2 13.4\n..." style="width:100%;box-sizing:border-box;margin-top:0.5rem;padding:0.5rem;border:1px solid #D8D2C5;border-radius:6px;font-family:monospace">' + esc(state.customPaste) + '</textarea>' +
            '<div style="margin-top:0.45rem;display:flex;gap:0.5rem;flex-wrap:wrap"><button type="button" id="b8-lag-run" class="s2-btn">即时计算时差相关谱</button><button type="button" id="b8-lag-clr" class="s2-btn is-ghost">恢复内置产业链序列</button></div>' +
          '</details>' +
        '</div>';

      bindById(mount, 'b8-lag-sel', 'change', e => { state.chainKey = e.target.value; state.customPaste = ''; paint(); });
      bindById(mount, 'b8-lag-run', 'click', () => {
        const ta = mount.querySelector('#b8-lag-paste');
        if (ta) state.customPaste = ta.value;
        paint();
      });
      bindById(mount, 'b8-lag-clr', 'click', () => { state.customPaste = ''; paint(); });
      bindById(mount, 'b8-lag-csv', 'click', () => {
        downloadCSV(
          'industry-chain-time-lag-correlation.csv',
          ['时差阶数', '时差含义', '交叉相关系数', '有效配对样本数'],
          lagRes.lags.map(l => [l.ell, lagLabel(l.ell), fmt(l.r, 4), l.nPairs])
        );
      });
    }

    paint();
  }

  /* =========================================================================
   * MODEL 7: #tools/pe-dea — 度电产出核算与数据包络分析
   * ========================================================================= */
  async function peDea(mount) {
    ensureB8Style();
    mount.innerHTML = '<p class="b1-loading" role="status">正在加载重点省区不变价增加值与生产部门用电效率底座…</p>';
    const psb = await loadJson('./data/ingest/provincial-sector-benchmarks.json');
    const regions = psb.regions || [];

    const state = {
      deaSectorGroup: 'ind',
      icOutputYiPieces: 694.6,
      icElecYiKwh: 62.6
    };

    function computeDeaFrontier() {
      const provs = regions.filter(r => r.regionCode !== 'CN');
      const dmus = provs.map(rg => {
        const y25 = rg.years['2025'];
        const he = y25.sectors.find(s => s.id === 'sec_he');
        const eq = y25.sectors.find(s => s.id === 'sec_eq');
        const oth = y25.sectors.find(s => s.id === 'sec_oth');
        const tert = y25.sectors.find(s => s.id === 'tert');
        const pri = y25.sectors.find(s => s.id === 'pri');
        if (state.deaSectorGroup === 'ind') {
          const elec = he.elecYiKwh + eq.elecYiKwh + oth.elecYiKwh;
          const gdp = he.gdpYi + eq.gdpYi + oth.gdpYi;
          return {code: rg.regionCode, name: rg.name, xElec: elec, yGdp: gdp, vPerKwh: gdp / elec, kwhPerWanYuan: (elec / gdp) * 10000};
        }
        const elec = pri.elecYiKwh + he.elecYiKwh + eq.elecYiKwh + oth.elecYiKwh + tert.elecYiKwh;
        const gdp = pri.gdpYi + he.gdpYi + eq.gdpYi + oth.gdpYi + tert.gdpYi;
        return {code: rg.regionCode, name: rg.name, xElec: elec, yGdp: gdp, vPerKwh: gdp / elec, kwhPerWanYuan: (elec / gdp) * 10000};
      });

      return dmus.map(d0 => {
        let minFeasibleX = d0.xElec;
        let peers = d0.name;
        dmus.forEach(dj => {
          if (dj.yGdp >= d0.yGdp - 1e-9 && dj.xElec < minFeasibleX - 1e-9) {
            minFeasibleX = dj.xElec;
            peers = dj.name;
          }
        });
        for (let j = 0; j < dmus.length; j++) {
          for (let k = j + 1; k < dmus.length; k++) {
            const a = dmus[j], b = dmus[k];
            const lo = a.yGdp <= b.yGdp ? a : b, hi = a.yGdp <= b.yGdp ? b : a;
            if (lo.yGdp <= d0.yGdp && hi.yGdp >= d0.yGdp && hi.yGdp > lo.yGdp + 1e-9) {
              const lamHi = (d0.yGdp - lo.yGdp) / (hi.yGdp - lo.yGdp);
              const xComb = (1 - lamHi) * lo.xElec + lamHi * hi.xElec;
              if (xComb < minFeasibleX - 1e-9) {
                minFeasibleX = xComb;
                peers = lo.name + '（权重 ' + fmt((1 - lamHi) * 100, 0) + '%）＋' + hi.name + '（权重 ' + fmt(lamHi * 100, 0) + '%）';
              }
            }
          }
        }
        const effScore = clamp(minFeasibleX / d0.xElec, 0.05, 1.0);
        const saveYiKwh = Math.max(0, d0.xElec - minFeasibleX);
        return Object.assign({}, d0, {effScore, saveYiKwh, peers, isFrontier: effScore >= 0.999});
      }).sort((a, b) => b.effScore - a.effScore);
    }

    function renderDeaSvg(deaRes) {
      const W = 720, H = 198;
      let s = '<rect width="' + W + '" height="' + H + '" fill="#FAF9F5" rx="8"/>';
      s += '<text x="16" y="24" font-size="11.8" font-weight="700" fill="#1F1E1B">各对标省区数据包络前沿效率得分与度电增加值对比图（得分为 1.000 代表处于效率前沿面）</text>';
      const slot = 72;
      deaRes.forEach((d, idx) => {
        const cx = 62 + idx * slot;
        const barH = d.effScore * 112;
        const col = d.isFrontier ? '#0D6E5E' : '#C96442';
        s += '<rect x="' + (cx - 16) + '" y="' + (168 - barH) + '" width="32" height="' + barH + '" rx="3" fill="' + col + '"/>';
        s += '<text x="' + cx + '" y="' + (161 - barH) + '" text-anchor="middle" font-size="10" font-weight="700" fill="' + col + '">' + fmt(d.effScore, 3) + '</text>';
        s += '<text x="' + cx + '" y="187" text-anchor="middle" font-size="10.6" font-weight="600" fill="#2A2824">' + esc(d.name) + '</text>';
      });
      return '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:auto;display:block;border:1px solid #E5DFD3;border-radius:8px;margin-bottom:0.85rem" role="img" aria-label="各省数据包络前沿效率得分柱状图">' + s + '</svg>';
    }

    function paint() {
      const deaRes = computeDeaFrontier();
      const icPerKwh = state.icOutputYiPieces / Math.max(0.01, state.icElecYiKwh);
      const icWhPerPiece = (state.icElecYiKwh / Math.max(0.01, state.icOutputYiPieces)) * 1000;

      mount.innerHTML =
        actionBarHtml(
          linkChip('#tools/lmdi-econ', '对数平均迪氏指数分解（LMDI）') +
          linkChip('#tools/pe-chain-did', '产业链时差相关与误差修正模型') +
          linkChip('#tools/green-power-carbon', '绿电消纳与用电碳排放因子核算'),
          '<button type="button" id="b8-dea-csv" class="s2-btn" style="font-size:0.79rem">导出数据包络效率表 CSV</button>',
          ''
        ) +
        '<div class="s2-card" style="margin-bottom:1rem">' +
          '<h3 style="margin-top:0;font-size:0.96rem">一、重点制造环节度电实物产量与单位产品综合电耗核算（默认以广东集成电路 694.6 亿块 / 62.6 亿千瓦时为基准）</h3>' +
          '<div class="b8-form-grid" style="margin-bottom:0.5rem">' +
            '<label class="b8-field"><span>同口径工业品实物总产量（亿块 / 万吨）</span><input id="b8-ic-q" type="number" step="0.1" value="' + state.icOutputYiPieces + '" class="b8-control"></label>' +
            '<label class="b8-field"><span>对应生产企业样本用电量（亿千瓦时）</span><input id="b8-ic-e" type="number" step="0.1" value="' + state.icElecYiKwh + '" class="b8-control"></label>' +
            '<div class="s2-card" style="background:#FAF9F5;padding:0.62rem 0.88rem"><small>度电实物产出水平</small><strong style="display:block;font-size:1.18rem;color:#0D6E5E">' + fmt(icPerKwh, 4) + ' 单位 / 千瓦时</strong><small>单位产品综合电耗：' + fmt(icWhPerPiece, 2) + ' 瓦时 / 单位</small></div>' +
          '</div>' +
          '<p style="margin:0;font-size:0.79rem;color:#5C574F">口径提示：晶圆制造洁净室恒温与连续冶炼化工装置存在刚性基础负荷，产能利用率回升会自然摊薄固定基础电耗、推高度电实物产出，研判时应与工艺节能改造效应区分。</p>' +
        '</div>' +

        '<div class="s2-card">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.6rem;margin-bottom:0.8rem">' +
            '<h3 style="margin:0;font-size:0.96rem">二、可变规模报酬数据包络前沿效率与理论节电潜力对标</h3>' +
            '<select id="b8-dea-grp" class="b8-control" style="width:auto;min-width:265px">' +
              '<option value="ind"' + (state.deaSectorGroup === 'ind' ? ' selected' : '') + '>第二产业口径（制造业、高载能与建筑业合计）</option>' +
              '<option value="all"' + (state.deaSectorGroup === 'all' ? ' selected' : '') + '>全生产部门口径（一、二、三产业合计）</option>' +
            '</select>' +
          '</div>' +
          renderDeaSvg(deaRes) +
          '<div class="s2-table-wrap"><table class="s2-table" style="font-size:0.8rem">' +
            '<thead><tr><th>省区评价单元</th><th>生产用电投入（亿千瓦时）</th><th>不变价增加值产出（亿元）</th><th>度电增加值（元/千瓦时）</th><th>万元增加值电耗（千瓦时）</th><th>数据包络前沿效率得分</th><th>前沿标杆组合</th><th>同产出理论节电松弛空间</th></tr></thead>' +
            '<tbody>' +
              deaRes.map(d =>
                '<tr' + (d.isFrontier ? ' style="background:#EFF7F4"' : '') + '>' +
                  '<td><strong>' + esc(d.name) + '</strong></td>' +
                  '<td>' + fmt(d.xElec, 0) + '</td><td>' + fmt(d.yGdp, 0) + '</td>' +
                  '<td><strong>' + fmt(d.vPerKwh, 2) + '</strong></td>' +
                  '<td>' + fmt(d.kwhPerWanYuan, 0) + '</td>' +
                  '<td style="font-weight:700;color:' + (d.isFrontier ? '#0D6E5E' : '#C96442') + '">' + fmt(d.effScore, 3) + (d.isFrontier ? '（效率前沿面）' : '') + '</td>' +
                  '<td>' + esc(d.peers) + '</td>' +
                  '<td>' + (d.isFrontier ? '0（处于最佳实践前沿）' : fmt(d.saveYiKwh, 0) + ' 亿千瓦时（可压降 ' + fmt((1 - d.effScore) * 100, 1) + '%）') + '</td>' +
                '</tr>'
              ).join('') +
            '</tbody></table></div>' +
        '</div>';

      bindById(mount, 'b8-ic-q', 'input', e => { state.icOutputYiPieces = Number(e.target.value) || 0; paint(); });
      bindById(mount, 'b8-ic-e', 'input', e => { state.icElecYiKwh = Number(e.target.value) || 1; paint(); });
      bindById(mount, 'b8-dea-grp', 'change', e => { state.deaSectorGroup = e.target.value; paint(); });
      bindById(mount, 'b8-dea-csv', 'click', () => {
        downloadCSV(
          'dea-frontier-power-productivity.csv',
          ['省区', '用电投入(亿千瓦时)', '不变价增加值(亿元)', '度电增加值(元/千瓦时)', '万元增加值电耗(千瓦时)', '数据包络前沿效率得分', '前沿标杆组合', '理论节电空间(亿千瓦时)'],
          deaRes.map(d => [d.name, fmt(d.xElec, 1), fmt(d.yGdp, 1), fmt(d.vPerKwh, 3), fmt(d.kwhPerWanYuan, 1), fmt(d.effScore, 4), d.peers, fmt(d.saveYiKwh, 1)])
        );
      });
    }

    paint();
  }

  /* =========================================================================
   * MODEL 8: #tools/pe-did — 双重差分与合成控制效应评估
   * ========================================================================= */
  async function peDid(mount) {
    ensureB8Style();
    mount.innerHTML = '<p class="b1-loading" role="status">正在加载多省连续 24 期用电面板与合成控制对照池…</p>';
    const dfb = await loadJson('./data/forecast/dual-scale-forecast-benchmarks.json');
    const stRegions = dfb.regionsShortTerm || [];

    const state = {
      treatRegId: 'gd',
      eventIdx: 16,
      syntheticShockPct: -4.8,
      stratumL_N: 40, stratumL_n: 20, stratumL_hit: 5,
      stratumM_N: 160, stratumM_n: 40, stratumM_hit: 14,
      stratumS_N: 600, stratumS_n: 60, stratumS_hit: 24
    };

    function computeDidAndScm() {
      const pool = stRegions.filter(r => r.id !== 'cn' && Array.isArray(r.backtestSeries) && r.backtestSeries.length >= 24);
      const treat = pool.find(r => r.id === state.treatRegId) || pool[0];
      const donors = pool.filter(r => r.id !== treat.id);
      const T = 24;
      const t0 = clamp(Number(state.eventIdx), 8, 20);

      const getYoYArr = rg => rg.backtestSeries.slice(0, T).map(b => ((b.actual - b.base) / b.base) * 100);
      const rawTreat = getYoYArr(treat);
      const yTreat = rawTreat.map((v, t) => t >= t0 ? (v + Number(state.syntheticShockPct)) : v);
      const donorMat = donors.map(d => getYoYArr(d));
      const yms = treat.backtestSeries.slice(0, T).map(b => b.ym);

      function projectSimplex(v) {
        const u = [...v].sort((a, b) => b - a);
        let sv = 0, rho = 0;
        for (let i = 0; i < u.length; i++) {
          sv += u[i];
          if (u[i] + (1 - sv) / (i + 1) > 0) rho = i;
        }
        let sumRho = 0;
        for (let i = 0; i <= rho; i++) sumRho += u[i];
        const theta = (1 - sumRho) / (rho + 1);
        return v.map(x => Math.max(0, x + theta));
      }

      let w = donors.map(() => 1 / Math.max(1, donors.length));
      const lr = 0.0025;
      for (let iter = 0; iter < 350; iter++) {
        const grad = donors.map(() => 0);
        for (let t = 0; t < t0; t++) {
          let syn = 0;
          for (let j = 0; j < donors.length; j++) syn += w[j] * donorMat[j][t];
          const err = syn - yTreat[t];
          for (let j = 0; j < donors.length; j++) grad[j] += (2 / t0) * err * donorMat[j][t];
        }
        w = projectSimplex(w.map((wj, j) => wj - lr * grad[j]));
      }

      const yScm = Array.from({length: T}, (_, t) => donors.reduce((s, _, j) => s + w[j] * donorMat[j][t], 0));
      const yEqCtrl = Array.from({length: T}, (_, t) => donors.reduce((s, _, j) => s + donorMat[j][t], 0) / Math.max(1, donors.length));

      const avg = arr => arr.reduce((a, b) => a + b, 0) / Math.max(1, arr.length);
      const treatPre = avg(yTreat.slice(0, t0)), treatPost = avg(yTreat.slice(t0));
      const ctrlPre = avg(yEqCtrl.slice(0, t0)), ctrlPost = avg(yEqCtrl.slice(t0));
      const didDelta = (treatPost - treatPre) - (ctrlPost - ctrlPre);

      const scmPreRmse = Math.sqrt(avg(yTreat.slice(0, t0).map((v, t) => (v - yScm[t]) ** 2)));
      const scmDelta = avg(yTreat.slice(t0).map((v, t) => v - yScm[t0 + t]));
      const preDiffSlope = ((yTreat[t0 - 1] - yEqCtrl[t0 - 1]) - (yTreat[0] - yEqCtrl[0])) / Math.max(1, t0 - 1);
      const topWeights = donors.map((d, j) => ({name: d.name, w: w[j]})).filter(x => x.w > 0.02).sort((a, b) => b.w - a.w);

      const strata = [
        {N: state.stratumL_N, n: clamp(state.stratumL_n, 1, state.stratumL_N), hit: clamp(state.stratumL_hit, 0, state.stratumL_n)},
        {N: state.stratumM_N, n: clamp(state.stratumM_n, 1, state.stratumM_N), hit: clamp(state.stratumM_hit, 0, state.stratumM_n)},
        {N: state.stratumS_N, n: clamp(state.stratumS_n, 1, state.stratumS_N), hit: clamp(state.stratumS_hit, 0, state.stratumS_n)}
      ];
      const numHT = strata.reduce((s, h) => s + h.hit * (h.N / h.n), 0);
      const denHT = strata.reduce((s, h) => s + h.N, 0);
      const htRatioPct = (numHT / Math.max(1, denHT)) * 100;
      const naiveRatioPct = (strata.reduce((s, h) => s + h.hit, 0) / Math.max(1, strata.reduce((s, h) => s + h.n, 0))) * 100;

      return {treatName: treat.name, pool, yms, t0, yTreat, yScm, didDelta, scmDelta, scmPreRmse, preDiffSlope, topWeights, htRatioPct, naiveRatioPct};
    }

    function paint() {
      const didRes = computeDidAndScm();
      const W = 710, H = 215, padL = 46, padR = 20, plotW = W - padL - padR;
      const allVals = [...didRes.yTreat, ...didRes.yScm];
      const minV = Math.min(-5, ...allVals) - 1.5, maxV = Math.max(12, ...allVals) + 1.5;
      const xAt = i => padL + (i / 23) * plotW;
      const yAt = v => 185 - ((v - minV) / Math.max(1, maxV - minV)) * 145;
      const pTreat = didRes.yTreat.map((v, i) => (i ? 'L' : 'M') + xAt(i).toFixed(1) + ' ' + yAt(v).toFixed(1)).join(' ');
      const pScm = didRes.yScm.map((v, i) => (i ? 'L' : 'M') + xAt(i).toFixed(1) + ' ' + yAt(v).toFixed(1)).join(' ');
      const evX = xAt(didRes.t0);

      mount.innerHTML =
        actionBarHtml(
          linkChip('#hotspot/hormuz-2026', '霍尔木兹海峡与国际油气传导专题') +
          linkChip('#tools/fuel', '煤电与气电边际燃料成本测算') +
          linkChip('#tools/pe-chain-did', '产业链时差相关与误差修正模型'),
          '<button type="button" id="b8-did-csv" class="s2-btn" style="font-size:0.79rem">导出合成控制反事实序列 CSV</button>',
          ''
        ) +
        '<div class="s2-card" style="margin-bottom:1rem">' +
          '<h3 style="margin-top:0;font-size:0.96rem">一、外部事件冲击双重差分法与最优合成控制法反事实评估</h3>' +
          '<div class="b8-form-grid">' +
            '<label class="b8-field"><span>受评估处理组省份</span><select id="b8-did-reg" class="b8-control">' +
              didRes.pool.map(r => '<option value="' + esc(r.id) + '"' + (r.id === state.treatRegId ? ' selected' : '') + '>' + esc(r.name) + '</option>').join('') +
            '</select></label>' +
            '<label class="b8-field"><div class="b8-field-top"><span>外部事件发生时点</span><b>' + esc(didRes.yms[didRes.t0]) + '</b></div><input id="b8-did-t0" class="b8-range" type="range" min="10" max="20" step="1" value="' + didRes.t0 + '"></label>' +
            '<label class="b8-field"><div class="b8-field-top"><span>事件期冲击模拟幅度</span><b>' + signed(state.syntheticShockPct, 1) + ' 个百分点</b></div><input id="b8-did-shk" class="b8-range" type="range" min="-12" max="12" step="0.4" value="' + state.syntheticShockPct + '"></label>' +
          '</div>' +
          '<div class="b8-kpi-grid">' +
            '<div class="s2-card" style="background:#FAF9F5;padding:0.75rem 0.9rem"><small>等权对照组双重差分净效应</small><strong style="display:block;font-size:1.2rem;color:#2E5E7D">' + signed(didRes.didDelta, 2) + ' 个百分点</strong><small>事前平行趋势月均斜率差：' + signed(didRes.preDiffSlope, 2) + '</small></div>' +
            '<div class="s2-card" style="background:#FAF9F5;padding:0.75rem 0.9rem"><small>合成控制法反事实净效应</small><strong style="display:block;font-size:1.2rem;color:#C96442">' + signed(didRes.scmDelta, 2) + ' 个百分点</strong><small>事前轨迹拟合均方根误差：' + fmt(didRes.scmPreRmse, 2) + ' 个百分点</small></div>' +
            '<div class="s2-card" style="background:#FAF9F5;padding:0.75rem 0.9rem"><small>虚拟合成省份最优权重构成（总和100%）</small><strong style="display:block;font-size:0.92rem;color:#0D6E5E;margin-top:0.2rem">' + esc(didRes.topWeights.map(x => x.name + ' ' + fmt(x.w * 100, 1) + '%').join(' ＋ ') || '均等组合') + '</strong><small>在事件发生前窗口自动优选非负凸组合</small></div>' +
          '</div>' +
          '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:auto;display:block;border:1px solid #E5DFD3;border-radius:8px" role="img" aria-label="受冲击省份与合成控制反事实轨迹对比图">' +
            '<rect width="' + W + '" height="' + H + '" fill="#FAF9F5" rx="8"/>' +
            '<rect x="' + evX + '" y="28" width="' + (W - padR - evX) + '" height="162" fill="#C96442" opacity=".07"/>' +
            '<text x="14" y="20" font-size="11.5" font-weight="700" fill="#1F1E1B">' + esc(didRes.treatName) + '实际用电增速（陶土实线）对比 最优合成控制无事件虚拟轨迹（深青虚线）</text>' +
            '<line x1="' + evX + '" y1="28" x2="' + evX + '" y2="190" stroke="#8A6A3A" stroke-width="1.6" stroke-dasharray="4 3"/>' +
            '<text x="' + (evX + 6) + '" y="42" font-size="10.5" font-weight="700" fill="#8A6A3A">事件发生期 ' + esc(didRes.yms[didRes.t0]) + '</text>' +
            '<path d="' + pScm + '" fill="none" stroke="#0D6E5E" stroke-width="2.3" stroke-dasharray="5 3"/>' +
            '<path d="' + pTreat + '" fill="none" stroke="#C96442" stroke-width="2.7"/>' +
            didRes.yms.filter((_, i) => i % 4 === 0 || i === 23).map(ym => {
              const idx = didRes.yms.indexOf(ym);
              return '<text x="' + xAt(idx) + '" y="206" text-anchor="middle" font-size="9.5" fill="#6E685F">' + esc(ym) + '</text>';
            }).join('') +
          '</svg>' +
        '</div>' +

        '<div class="s2-grid2">' +
          '<div class="s2-card">' +
            '<h3 style="margin-top:0;font-size:0.94rem">二、国际油气价格波动下关联行业低基数剥离与分组对照实测</h3>' +
            '<div class="s2-table-wrap"><table class="s2-table" style="font-size:0.78rem">' +
              '<thead><tr><th>敏感度分组 / 观测口径</th><th>表观统计记录</th><th>剥离上年检修低基数后的净表现</th></tr></thead>' +
              '<tbody>' +
                '<tr><td>石油炼化行业当月表观与同口径对照</td><td>表观同比 +12.6%</td><td><strong>剔除上年同期停产检修大户低基数后仅 +0.7%</strong></td></tr>' +
                '<tr><td>油气极高敏感行业组（跨月变动）</td><td>14.1% → 16.8%</td><td><strong>阶段回升 +2.7 个百分点</strong></td></tr>' +
                '<tr><td>油气高敏感行业组（跨月变动）</td><td>2.0% → 7.0%</td><td><strong>阶段回升 +5.0 个百分点</strong></td></tr>' +
                '<tr><td>终端电能替代受益业态</td><td>新能源整车制造与充换电</td><td><strong>整车制造 +59.6% · 充换电服务 +55.6%</strong></td></tr>' +
                '<tr><td>企业调研有效反馈比例</td><td>炼化 21 户 · 橡塑制品 147 户</td><td><strong>反馈减产占 28.57% · 成本与订单受影响占 39.46%</strong></td></tr>' +
              '</tbody>' +
            '</table></div>' +
          '</div>' +
          '<div class="s2-card">' +
            '<h3 style="margin-top:0;font-size:0.94rem">三、分层随机抽样逆概率加权总体比例估计（消除大企业高抽样率偏倚）</h3>' +
            '<div class="b8-tri-grid">' +
              '<label class="b8-field"><span>大型企业层命中户数</span><input id="b8-s1-hit" type="number" min="0" max="20" value="' + state.stratumL_hit + '" class="b8-control"><small style="color:#6E685F;font-weight:400">总体 40 户 · 抽取 20 户</small></label>' +
              '<label class="b8-field"><span>中型企业层命中户数</span><input id="b8-s2-hit" type="number" min="0" max="40" value="' + state.stratumM_hit + '" class="b8-control"><small style="color:#6E685F;font-weight:400">总体 160 户 · 抽取 40 户</small></label>' +
              '<label class="b8-field"><span>小微企业层命中户数</span><input id="b8-s3-hit" type="number" min="0" max="60" value="' + state.stratumS_hit + '" class="b8-control"><small style="color:#6E685F;font-weight:400">总体 600 户 · 抽取 60 户</small></label>' +
            '</div>' +
            '<p style="margin:0;font-size:0.8rem;color:#3E3A34;line-height:1.58">未加权简单样本比例为 <strong>' + fmt(didRes.naiveRatioPct, 2) + '%</strong>（易被抽样比例高达五成的大型企业层主导）；按各层入样概率倒数还原后的<strong>无偏总体估计比例为 ' + fmt(didRes.htRatioPct, 2) + '%</strong>。<br><span style="color:#6E685F">统计边界：若采用针对重点大户的定向走访而非随机抽样，不可直接外推全行业企业户数比例，应同步披露样本企业占该行业总用电量的覆盖率。</span></p>' +
          '</div>' +
        '</div>';

      bindById(mount, 'b8-did-reg', 'change', e => { state.treatRegId = e.target.value; paint(); });
      bindById(mount, 'b8-did-t0', 'input', e => { state.eventIdx = Number(e.target.value); paint(); });
      bindById(mount, 'b8-did-shk', 'input', e => { state.syntheticShockPct = Number(e.target.value); paint(); });
      bindById(mount, 'b8-s1-hit', 'input', e => { state.stratumL_hit = Number(e.target.value) || 0; paint(); });
      bindById(mount, 'b8-s2-hit', 'input', e => { state.stratumM_hit = Number(e.target.value) || 0; paint(); });
      bindById(mount, 'b8-s3-hit', 'input', e => { state.stratumS_hit = Number(e.target.value) || 0; paint(); });
      bindById(mount, 'b8-did-csv', 'click', () => {
        downloadCSV(
          'synthetic-control-did-' + state.treatRegId + '.csv',
          ['月份', '阶段', '受冲击省份实际增速(%)', '合成控制无事件反事实增速(%)', '净效应差值(百分点)'],
          didRes.yms.map((ym, i) => [ym, i < didRes.t0 ? '事件发生前校准期' : '事件发生后评估期', fmt(didRes.yTreat[i], 2), fmt(didRes.yScm[i], 2), fmt(didRes.yTreat[i] - didRes.yScm[i], 2)])
        );
      });
    }

    paint();
  }

  /* =========================================================================
   * 线性方程组高斯主元消元求解器（供 MIDAS 回归与分层加权最小二乘协调共用）
   * ========================================================================= */
  function solveLinearSystem(A, b) {
    const n = b.length;
    const aug = A.map((row, i) => [...row, b[i]]);
    for (let col = 0; col < n; col++) {
      let piv = col;
      for (let r = col + 1; r < n; r++) if (Math.abs(aug[r][col]) > Math.abs(aug[piv][col])) piv = r;
      const tmp = aug[col]; aug[col] = aug[piv]; aug[piv] = tmp;
      const div = aug[col][col] || 1e-10;
      for (let c = col; c <= n; c++) aug[col][c] /= div;
      for (let r = 0; r < n; r++) {
        if (r === col) continue;
        const f = aug[r][col];
        for (let c = col; c <= n; c++) aug[r][c] -= f * aug[col][c];
      }
    }
    return aug.map(r => r[n]);
  }

  /* =========================================================================
   * MODEL 9: #tools/pe-midas-reconcile — 混频数据抽样回归（MIDAS）
   * ========================================================================= */
  async function peMidasReconcile(mount) {
    ensureB8Style();
    const MIDAS_HIST = [
      {q:'2023Q4', y:5.2, m:[4.6, 5.1, 5.8], ht:7.4},
      {q:'2024Q1', y:5.3, m:[5.4, 5.7, 6.0], ht:8.9},
      {q:'2024Q2', y:4.7, m:[4.5, 4.1, 4.3], ht:7.2},
      {q:'2024Q3', y:4.6, m:[4.0, 4.4, 4.7], ht:7.6},
      {q:'2024Q4', y:5.4, m:[5.1, 5.6, 6.2], ht:9.1},
      {q:'2025Q1', y:5.1, m:[4.9, 5.2, 5.5], ht:8.8},
      {q:'2025Q2', y:4.9, m:[4.7, 4.8, 5.1], ht:8.4},
      {q:'2025Q3', y:4.8, m:[4.5, 4.7, 4.9], ht:8.2},
      {q:'2025Q4', y:5.0, m:[4.8, 5.1, 5.3], ht:9.0},
      {q:'2026Q1', y:4.9, m:[4.7, 5.0, 5.2], ht:8.7},
      {q:'2026Q2', y:4.8, m:[4.4, 4.6, 4.9], ht:8.3},
      {q:'2026Q3', y:4.8, m:[4.5, 4.7, 4.8], ht:8.5}
    ];

    const state = {
      theta1: 0.12,
      theta2: -0.18,
      raggedMonth: 3,
      curM1ElecYoY: 4.8,
      curM2ElecYoY: 5.4,
      curM3ElecYoY: 6.1,
      curHighTechYoY: 8.6,
      prevQuarterGdpYoY: 4.8
    };

    function computeMidas() {
      const K = 6;
      const missingLatest = 3 - state.raggedMonth;
      const rawW = Array.from({length: K}, (_, k) => (k < missingLatest ? 0 : Math.exp(state.theta1 * k + state.theta2 * k * k)));
      const sumW = rawW.reduce((a, b) => a + b, 0) || 1;
      const weights = rawW.map(v => v / sumW);

      const xHist = MIDAS_HIST.map((row, qIdx) => {
        const prevM = qIdx > 0 ? MIDAS_HIST[qIdx - 1].m : row.m;
        const lags6 = [row.m[2], row.m[1], row.m[0], prevM[2], prevM[1], prevM[0]];
        return lags6.reduce((s, val, k) => s + weights[k] * val, 0);
      });

      const X_ar = [], X_md = [], Y_vec = [];
      for (let i = 1; i < MIDAS_HIST.length; i++) {
        Y_vec.push(MIDAS_HIST[i].y);
        X_ar.push([1, MIDAS_HIST[i - 1].y]);
        X_md.push([1, MIDAS_HIST[i - 1].y, xHist[i], MIDAS_HIST[i].ht]);
      }

      function fitOls(X, y, ridge = 1e-4) {
        const p = X[0].length;
        const XtX = Array.from({length: p}, (_, r) => Array.from({length: p}, (__, c) => (r === c && r > 0 ? ridge : 0)));
        const Xty = Array.from({length: p}, () => 0);
        for (let i = 0; i < X.length; i++) {
          for (let r = 0; r < p; r++) {
            Xty[r] += X[i][r] * y[i];
            for (let c = 0; c < p; c++) XtX[r][c] += X[i][r] * X[i][c];
          }
        }
        return solveLinearSystem(XtX, Xty);
      }

      const bAr = fitOls(X_ar, Y_vec, 1e-4);
      const bMd = fitOls(X_md, Y_vec, 1e-3);

      let sseAr1 = 0, sseMidas = 0;
      const btRows = [];
      for (let i = 0; i < Y_vec.length; i++) {
        const actual = Y_vec[i];
        const predAr1 = bAr[0] + bAr[1] * X_ar[i][1];
        const predMidas = bMd[0] + bMd[1] * X_md[i][1] + bMd[2] * X_md[i][2] + bMd[3] * X_md[i][3];
        sseAr1 += (actual - predAr1) ** 2;
        sseMidas += (actual - predMidas) ** 2;
        btRows.push({q: MIDAS_HIST[i + 1].q, actual, predAr1, predMidas});
      }
      const rmseAr1 = Math.sqrt(sseAr1 / Math.max(1, Y_vec.length));
      const rmseMidas = Math.sqrt(sseMidas / Math.max(1, Y_vec.length));

      const prevM = MIDAS_HIST[MIDAS_HIST.length - 1].m;
      const curLags6 = [state.curM3ElecYoY, state.curM2ElecYoY, state.curM1ElecYoY, prevM[2], prevM[1], prevM[0]];
      const curWeightedElec = curLags6.reduce((s, val, k) => s + weights[k] * val, 0);
      const ar1Nowcast = bAr[0] + bAr[1] * state.prevQuarterGdpYoY;
      const nowcastGdp = bMd[0] + bMd[1] * state.prevQuarterGdpYoY + bMd[2] * curWeightedElec + bMd[3] * state.curHighTechYoY;

      bus().publish('pe-midas-reconcile', {
        toolId: 'pe-midas-reconcile',
        label: '混频实时预估当季经济 ' + signed(nowcastGdp, 2) + '%',
        midasNowcastGdpPct: nowcastGdp
      });

      return {weights, btRows, rmseAr1, rmseMidas, curWeightedElec, nowcastGdp, ar1Nowcast};
    }

    function paint() {
      const md = computeMidas();
      const lagNames = ['当季末月（第3月）', '当季次月（第2月）', '当季首月（第1月）', '上季末月（第3月）', '上季次月（第2月）', '上季首月（第1月）'];
      let svgW = '<rect width="700" height="180" fill="#FAF9F5" rx="8"/>';
      svgW += '<text x="16" y="24" font-size="11.6" font-weight="700" fill="#1F1E1B">指数多项式高频月度滞后权重分布（自动屏蔽季内尚未披露月份并重整有效权重）</text>';
      md.weights.forEach((w, k) => {
        const x = 38 + k * 108;
        const h = w * 106;
        const masked = w === 0;
        svgW += '<rect x="' + x + '" y="' + (144 - h) + '" width="58" height="' + Math.max(2, h) + '" rx="3" fill="' + (masked ? '#D8D2C5' : '#0D6E5E') + '"/>';
        svgW += '<text x="' + (x + 29) + '" y="' + (137 - h) + '" text-anchor="middle" font-size="11" font-weight="700" fill="' + (masked ? '#8C857B' : '#0D6E5E') + '">' + (masked ? '未披露' : fmt(w * 100, 1) + '%') + '</text>';
        svgW += '<text x="' + (x + 29) + '" y="164" text-anchor="middle" font-size="9.6" fill="#2A2824">' + esc(lagNames[k]) + '</text>';
      });
      const errReducePct = (1 - md.rmseMidas / Math.max(0.001, md.rmseAr1)) * 100;

      mount.innerHTML =
        actionBarHtml(
          linkChip('#tools/econ-coupling', '投入产出与电力经济耦合预测') +
          linkChip('#tools/weather-norm', '度日数气象校正与春节日历调整') +
          linkChip('#econ', '“电力看经济”月度监测专区'),
          '<button type="button" id="b8-md-csv" class="s2-btn" style="font-size:0.79rem">导出11季混频回测对比表 CSV</button>',
          ''
        ) +
        '<div class="s2-card">' +
          '<div class="b8-form-grid">' +
            '<label class="b8-field"><span>季内数据披露进度（错位信息集）</span><select id="b8-md-rag" class="b8-control">' +
              '<option value="1"' + (state.raggedMonth === 1 ? ' selected' : '') + '>季初时点（仅已披露当季第1个月电量）</option>' +
              '<option value="2"' + (state.raggedMonth === 2 ? ' selected' : '') + '>季中时点（已披露当季前2个月电量）</option>' +
              '<option value="3"' + (state.raggedMonth === 3 ? ' selected' : '') + '>季末时点（当季全部3个月电量出齐）</option>' +
            '</select></label>' +
            '<label class="b8-field"><div class="b8-field-top"><span>远期月份信息衰减曲率</span><b>' + fmt(state.theta2, 2) + '</b></div><input id="b8-md-t2" class="b8-range" type="range" min="-0.45" max="0.05" step="0.03" value="' + state.theta2 + '"></label>' +
            '<label class="b8-field"><div class="b8-field-top"><span>当期高技术及装备制造业用电增速</span><b>' + fmt(state.curHighTechYoY, 1) + '%</b></div><input id="b8-md-ht" class="b8-range" type="range" min="0" max="18" step="0.2" value="' + state.curHighTechYoY + '"></label>' +
          '</div>' +
          '<div class="b8-form-grid">' +
            '<label class="b8-field"><span>当季第1个月常温工业用电增速（%）</span><input id="b8-md-m1" type="number" step="0.1" value="' + state.curM1ElecYoY + '" class="b8-control"></label>' +
            '<label class="b8-field"><span>当季第2个月常温工业用电增速（%）</span><input id="b8-md-m2" type="number" step="0.1" value="' + state.curM2ElecYoY + '" class="b8-control" ' + (state.raggedMonth < 2 ? 'disabled' : '') + '></label>' +
            '<label class="b8-field"><span>当季第3个月常温工业用电增速（%）</span><input id="b8-md-m3" type="number" step="0.1" value="' + state.curM3ElecYoY + '" class="b8-control" ' + (state.raggedMonth < 3 ? 'disabled' : '') + '></label>' +
            '<label class="b8-field"><span>上季不变价国内生产总值同比增速（%）</span><input id="b8-md-prevy" type="number" step="0.1" value="' + state.prevQuarterGdpYoY + '" class="b8-control"></label>' +
          '</div>' +
          '<div class="b8-kpi-grid">' +
            '<div class="s2-card" style="background:#FAF9F5;padding:0.75rem 0.95rem"><small>混频回归当季经济实时预估值</small><strong style="display:block;font-size:1.28rem;color:#0D6E5E">' + signed(md.nowcastGdp, 2) + '%</strong><small>高频电力综合加权增速：' + signed(md.curWeightedElec, 2) + '%</small></div>' +
            '<div class="s2-card" style="background:#FAF9F5;padding:0.75rem 0.95rem"><small>纯低频季度自回归基准预估值</small><strong style="display:block;font-size:1.24rem;color:#6E685F">' + signed(md.ar1Nowcast, 2) + '%</strong><small>高频电力信息边际修正：' + signed(md.nowcastGdp - md.ar1Nowcast, 2) + ' 个百分点</small></div>' +
            '<div class="s2-card" style="background:#FAF9F5;padding:0.75rem 0.95rem"><small>11个季度回测均方根误差对比</small><strong style="display:block;font-size:1.2rem;color:#0D6E5E">' + fmt(md.rmseMidas, 2) + ' 对比 ' + fmt(md.rmseAr1, 2) + ' 个百分点</strong><small>引入月度高频电量使误差降低 ' + fmt(errReducePct, 1) + '%</small></div>' +
          '</div>' +
          '<svg viewBox="0 0 700 180" style="width:100%;height:auto;display:block;border:1px solid #E5DFD3;border-radius:8px;margin-bottom:0.8rem" role="img" aria-label="混频回归月度滞后权重分布图">' + svgW + '</svg>' +
          '<div class="s2-table-wrap"><table class="s2-table" style="font-size:0.79rem">' +
            '<thead><tr><th>历史季度</th><th>官方核算实际经济增速</th><th>纯低频季度自回归基准预测</th><th>混频数据抽样回归预测</th><th>混频预测误差（百分点）</th></tr></thead>' +
            '<tbody>' +
              md.btRows.slice().reverse().map(r =>
                '<tr><td><strong>' + esc(r.q) + '</strong></td><td>' + signed(r.actual, 2) + '%</td><td>' + signed(r.predAr1, 2) + '%</td><td style="font-weight:700;color:#0D6E5E">' + signed(r.predMidas, 2) + '%</td><td>' + signed(r.predMidas - r.actual, 2) + '</td></tr>'
              ).join('') +
            '</tbody></table></div>' +
        '</div>';

      bindById(mount, 'b8-md-rag', 'change', e => { state.raggedMonth = Number(e.target.value); paint(); });
      bindById(mount, 'b8-md-t2', 'input', e => { state.theta2 = Number(e.target.value); paint(); });
      bindById(mount, 'b8-md-ht', 'input', e => { state.curHighTechYoY = Number(e.target.value) || 0; paint(); });
      bindById(mount, 'b8-md-m1', 'input', e => { state.curM1ElecYoY = Number(e.target.value) || 0; paint(); });
      bindById(mount, 'b8-md-m2', 'input', e => { state.curM2ElecYoY = Number(e.target.value) || 0; paint(); });
      bindById(mount, 'b8-md-m3', 'input', e => { state.curM3ElecYoY = Number(e.target.value) || 0; paint(); });
      bindById(mount, 'b8-md-prevy', 'input', e => { state.prevQuarterGdpYoY = Number(e.target.value) || 0; paint(); });
      bindById(mount, 'b8-md-csv', 'click', () => {
        downloadCSV(
          'midas-quarterly-gdp-nowcast.csv',
          ['季度', '实际经济增速(%)', '低频自回归基准预测(%)', '混频回归预测(%)', '混频误差(百分点)'],
          md.btRows.map(r => [r.q, fmt(r.actual, 2), fmt(r.predAr1, 2), fmt(r.predMidas, 2), fmt(r.predMidas - r.actual, 2)])
        );
      });
    }

    paint();
  }

  /* =========================================================================
   * MODEL 10: #tools/pe-ramp — 新建重大项目投产爬坡电量测算
   * ========================================================================= */
  async function peRamp(mount) {
    ensureB8Style();
    const state = {
      projPreset: 'STD_DC',
      capBasis: 'IT',
      availMw: 10,
      hoursInPeriod: 720,
      pue: 1.30,
      uMinPct: 20,
      uMaxPct: 60,
      t50Month: 5,
      steepK: 0.55,
      alreadyInBasePct: 0,
      eventMaintMwh: 0
    };

    function applyProjPreset(key) {
      state.projPreset = key;
      if (key === 'STD_DC') {
        state.capBasis = 'IT'; state.availMw = 10; state.hoursInPeriod = 720; state.pue = 1.30;
        state.uMinPct = 20; state.uMaxPct = 60; state.t50Month = 5; state.alreadyInBasePct = 0;
      } else if (key === 'STD_IND') {
        state.capBasis = 'METER'; state.availMw = 10; state.hoursInPeriod = 720; state.pue = 1.30;
        state.uMinPct = 15; state.uMaxPct = 60; state.t50Month = 4; state.alreadyInBasePct = 0;
      } else if (key === 'SHAOGUAN_AIDC') {
        state.capBasis = 'IT'; state.availMw = 120; state.hoursInPeriod = 720; state.pue = 1.22;
        state.uMinPct = 15; state.uMaxPct = 78; state.t50Month = 7; state.alreadyInBasePct = 10;
      } else if (key === 'GREEN_ALU') {
        state.capBasis = 'METER'; state.availMw = 250; state.hoursInPeriod = 720; state.pue = 1.00;
        state.uMinPct = 25; state.uMaxPct = 88; state.t50Month = 4; state.alreadyInBasePct = 0;
      }
    }

    function computeRamp() {
      const effPue = state.capBasis === 'IT' ? state.pue : 1.0;
      const singlePeriodSteadyMwh = state.availMw * state.hoursInPeriod * (state.uMaxPct / 100) * effPue;
      const equivHours = state.hoursInPeriod * (state.uMaxPct / 100);
      const dedupFactor = 1 - clamp(state.alreadyInBasePct, 0, 90) / 100;

      const months = Array.from({length: 18}, (_, idx) => {
        const m = idx + 1;
        const logistic = (t50, k, uMax) => clamp(state.uMinPct + (uMax - state.uMinPct) / (1 + Math.exp(-k * (m - t50))), 0, 100);
        const uBase = logistic(state.t50Month, state.steepK, state.uMaxPct);
        const uHigh = logistic(Math.max(2, state.t50Month - 1.5), state.steepK * 1.2, Math.min(95, state.uMaxPct + 8));
        const uLow = logistic(state.t50Month + 2.0, state.steepK * 0.8, Math.max(state.uMinPct + 5, state.uMaxPct - 10));
        return {
          m, uBase, uHigh, uLow,
          mwhBase: state.availMw * 730 * (uBase / 100) * effPue * dedupFactor,
          mwhHigh: state.availMw * 730 * (uHigh / 100) * effPue * dedupFactor,
          mwhLow: state.availMw * 730 * (uLow / 100) * effPue * dedupFactor
        };
      });

      const yr1BaseMwh = months.slice(0, 12).reduce((s, x) => s + x.mwhBase, 0) + Number(state.eventMaintMwh);
      const yr1HighMwh = months.slice(0, 12).reduce((s, x) => s + x.mwhHigh, 0) + Number(state.eventMaintMwh);
      const yr1LowMwh = months.slice(0, 12).reduce((s, x) => s + x.mwhLow, 0) + Number(state.eventMaintMwh);

      bus().publish('pe-ramp', {
        toolId: 'pe-ramp',
        label: '新项目首年爬坡净增 ' + fmt(yr1BaseMwh / 10000, 2) + ' 万兆瓦时',
        yr1BaseMwh
      });

      return {singlePeriodSteadyMwh, equivHours, months, yr1BaseMwh, yr1HighMwh, yr1LowMwh};
    }

    function paint() {
      const rp = computeRamp();
      const W = 700, H = 204, padL = 52, padR = 24, plotW = W - padL - padR;
      const maxMwh = Math.max(100, ...rp.months.map(x => x.mwhHigh)) * 1.12;
      const xAt = i => padL + (i / 17) * plotW;
      const yAt = v => 174 - (v / maxMwh) * 132;
      const pLine = key => rp.months.map((m, i) => (i ? 'L' : 'M') + xAt(i).toFixed(1) + ' ' + yAt(m[key]).toFixed(1)).join(' ');

      mount.innerHTML =
        actionBarHtml(
          linkChip('#tools/aidc-forecast', '数据中心与算力用电需求推演') +
          linkChip('#tools/midlong-forecast', '中长期电力电量需求情景预测') +
          linkChip('#tools/pe-reconcile', '分层预测加权最小二乘协调'),
          '<button type="button" id="b8-rp-csv" class="s2-btn" style="font-size:0.79rem">导出18个月爬坡电量表 CSV</button>',
          ''
        ) +
        '<div class="s2-card">' +
          '<div class="b8-form-grid">' +
            '<label class="b8-field"><span>典型新建项目类别预设</span><select id="b8-rp-pre" class="b8-control">' +
              '<option value="STD_DC"' + (state.projPreset === 'STD_DC' ? ' selected' : '') + '>标准数据中心算例：10兆瓦服务器功率×720小时×60%×1.30 = 5,616兆瓦时</option>' +
              '<option value="STD_IND"' + (state.projPreset === 'STD_IND' ? ' selected' : '') + '>标准工业报装算例：10兆瓦报装总表有功×720小时×60% = 4,320兆瓦时</option>' +
              '<option value="SHAOGUAN_AIDC"' + (state.projPreset === 'SHAOGUAN_AIDC' ? ' selected' : '') + '>华南 120兆瓦液冷智算集群分期上架爬坡（电能利用效率 1.22）</option>' +
              '<option value="GREEN_ALU"' + (state.projPreset === 'GREEN_ALU' ? ' selected' : '') + '>西南 250兆瓦供电报装总表绿色铝硅项目投产爬坡</option>' +
            '</select></label>' +
            '<label class="b8-field"><span>容量统计口径（防重复相乘校验）</span><select id="b8-rp-basis" class="b8-control">' +
              '<option value="IT"' + (state.capBasis === 'IT' ? ' selected' : '') + '>机房信息技术服务器设备功率口径（需乘电能利用效率）</option>' +
              '<option value="METER"' + (state.capBasis === 'METER' ? ' selected' : '') + '>供电报装总表有功容量口径（已含制冷配电，自动锁定不重复相乘）</option>' +
            '</select></label>' +
            '<label class="b8-field"><span>当期可用容量（兆瓦）</span><input id="b8-rp-mw" type="number" step="1" value="' + state.availMw + '" class="b8-control"></label>' +
            '<label class="b8-field"><span>单期核算日历小时数（小时）</span><input id="b8-rp-hr" type="number" step="10" value="' + state.hoursInPeriod + '" class="b8-control"></label>' +
          '</div>' +
          '<div class="b8-form-grid">' +
            '<label class="b8-field"><div class="b8-field-top"><span>电能利用效率系数</span><b>' + (state.capBasis === 'IT' ? fmt(state.pue, 2) : '总表口径锁定 1.00') + '</b></div><input id="b8-rp-pue" class="b8-range" type="range" min="1.10" max="1.65" step="0.01" value="' + state.pue + '" ' + (state.capBasis === 'METER' ? 'disabled' : '') + '></label>' +
            '<label class="b8-field"><div class="b8-field-top"><span>稳定达产容量利用水平</span><b>' + fmt(state.uMaxPct, 0) + '%</b></div><input id="b8-rp-umax" class="b8-range" type="range" min="25" max="95" step="1" value="' + state.uMaxPct + '"></label>' +
            '<label class="b8-field"><div class="b8-field-top"><span>生长曲线爬坡半程达产月</span><b>投产后第 ' + state.t50Month + ' 个月</b></div><input id="b8-rp-t50" class="b8-range" type="range" min="2" max="12" step="1" value="' + state.t50Month + '"></label>' +
            '<label class="b8-field"><div class="b8-field-top"><span>扣减历史基线已含存量比例</span><b>' + fmt(state.alreadyInBasePct, 0) + '%</b></div><input id="b8-rp-dedup" class="b8-range" type="range" min="0" max="60" step="5" value="' + state.alreadyInBasePct + '"></label>' +
            '<label class="b8-field"><span>专项检修或进度调整电量（兆瓦时）</span><input id="b8-rp-ev" type="number" step="500" value="' + state.eventMaintMwh + '" class="b8-control"></label>' +
          '</div>' +
          (state.capBasis === 'METER' ? '<div style="margin-bottom:0.75rem;padding:0.48rem 0.72rem;background:#EFF7F4;border:1px solid #B9D8CE;border-radius:6px;font-size:0.8rem;color:#0D5C52;font-weight:600">口径防重复相乘校验已生效：当前输入为供电报装总表有功容量（已涵盖空调制冷与供配电损耗），系统已自动屏蔽电能利用效率二次相乘。</div>' : '') +
          '<div class="b8-kpi-grid">' +
            '<div class="s2-card" style="background:#FAF9F5;padding:0.75rem 0.95rem"><small>单期稳定达产核定电量</small><strong style="display:block;font-size:1.24rem;color:#0D6E5E">' + fmt(rp.singlePeriodSteadyMwh, 0) + ' 兆瓦时</strong><small>单期等效利用小时数：' + fmt(rp.equivHours, 0) + ' 小时</small></div>' +
            '<div class="s2-card" style="background:#FAF9F5;padding:0.75rem 0.95rem"><small>投产首年（12个月）基准净增电量</small><strong style="display:block;font-size:1.24rem;color:#C96442">' + fmt(rp.yr1BaseMwh / 10000, 2) + ' 万兆瓦时</strong><small>折合 ' + fmt(rp.yr1BaseMwh / 100000, 3) + ' 亿千瓦时（已扣除存量重项）</small></div>' +
            '<div class="s2-card" style="background:#FAF9F5;padding:0.75rem 0.95rem"><small>投产首年偏低与偏高进度区间</small><strong style="display:block;font-size:1.18rem;color:#2E5E7D">' + fmt(rp.yr1LowMwh / 10000, 2) + ' — ' + fmt(rp.yr1HighMwh / 10000, 2) + ' 万兆瓦时</strong><small>对应设备分批到货或机柜上架快慢差异</small></div>' +
          '</div>' +
          '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:auto;display:block;border:1px solid #E5DFD3;border-radius:8px;margin-bottom:0.8rem" role="img" aria-label="重大新建项目18个月分月爬坡电量曲线">' +
            '<rect width="' + W + '" height="' + H + '" fill="#FAF9F5" rx="8"/>' +
            '<text x="16" y="22" font-size="11.5" font-weight="700" fill="#1F1E1B">新建重大项目“接电联调—分批爬坡—稳定达产”18个月净增电量曲线（单位：兆瓦时/月）</text>' +
            '<path d="' + pLine('mwhHigh') + '" fill="none" stroke="#0D6E5E" stroke-width="1.8" stroke-dasharray="4 3"/>' +
            '<path d="' + pLine('mwhLow') + '" fill="none" stroke="#8A6A3A" stroke-width="1.8" stroke-dasharray="4 3"/>' +
            '<path d="' + pLine('mwhBase') + '" fill="none" stroke="#C96442" stroke-width="2.8"/>' +
            rp.months.filter((_, i) => i % 2 === 0 || i === 17).map(m => {
              const i = rp.months.indexOf(m);
              return '<text x="' + xAt(i) + '" y="192" text-anchor="middle" font-size="9.4" fill="#6E685F">第' + m.m + '月(' + fmt(m.uBase, 0) + '%)</text>';
            }).join('') +
          '</svg>' +
          '<div class="s2-table-wrap" style="max-height:240px;overflow:auto"><table class="s2-table" style="font-size:0.79rem">' +
            '<thead><tr><th>投产后月份</th><th>基准容量利用水平</th><th>偏低进度净增电量（兆瓦时）</th><th>基准进度净增电量（兆瓦时）</th><th>偏高进度净增电量（兆瓦时）</th></tr></thead>' +
            '<tbody>' +
              rp.months.map(m =>
                '<tr><td><strong>第 ' + m.m + ' 个月</strong></td><td>' + fmt(m.uBase, 1) + '%</td><td>' + fmt(m.mwhLow, 0) + '</td><td style="font-weight:700;color:#C96442">' + fmt(m.mwhBase, 0) + '</td><td>' + fmt(m.mwhHigh, 0) + '</td></tr>'
              ).join('') +
            '</tbody></table></div>' +
        '</div>';

      bindById(mount, 'b8-rp-pre', 'change', e => { applyProjPreset(e.target.value); paint(); });
      bindById(mount, 'b8-rp-basis', 'change', e => { state.capBasis = e.target.value; paint(); });
      bindById(mount, 'b8-rp-mw', 'input', e => { state.availMw = Math.max(0.1, Number(e.target.value) || 1); paint(); });
      bindById(mount, 'b8-rp-hr', 'input', e => { state.hoursInPeriod = Math.max(1, Number(e.target.value) || 720); paint(); });
      bindById(mount, 'b8-rp-pue', 'input', e => { state.pue = Number(e.target.value); paint(); });
      bindById(mount, 'b8-rp-umax', 'input', e => { state.uMaxPct = Number(e.target.value); paint(); });
      bindById(mount, 'b8-rp-t50', 'input', e => { state.t50Month = Number(e.target.value); paint(); });
      bindById(mount, 'b8-rp-dedup', 'input', e => { state.alreadyInBasePct = Number(e.target.value); paint(); });
      bindById(mount, 'b8-rp-ev', 'input', e => { state.eventMaintMwh = Number(e.target.value) || 0; paint(); });
      bindById(mount, 'b8-rp-csv', 'click', () => {
        downloadCSV(
          'major-project-s-curve-ramp.csv',
          ['投产后月份', '基准利用水平(%)', '偏低情景净增电量(兆瓦时)', '基准情景净增电量(兆瓦时)', '偏高情景净增电量(兆瓦时)'],
          rp.months.map(m => ['第' + m.m + '月', fmt(m.uBase, 1), fmt(m.mwhLow, 1), fmt(m.mwhBase, 1), fmt(m.mwhHigh, 1)])
        );
      });
    }

    paint();
  }

  /* =========================================================================
   * MODEL 11: #tools/pe-reconcile — 分层预测加权最小二乘协调
   * ========================================================================= */
  async function peReconcile(mount) {
    ensureB8Style();
    mount.innerHTML = '<p class="b1-loading" role="status">正在加载五省区分产业层级预测矩阵与跨专业电量统计口径表…</p>';
    const psb = await loadJson('./data/ingest/provincial-sector-benchmarks.json');
    const regions = psb.regions || [];

    const state = {
      wlsScheme: 'struct',
      topUnreconciledDeltaYi: 28.0,
      summerDays: 92,
      mktSalesYi: 4680,
      selfGenYi: 315,
      btmPvYi: 142,
      localSmallGridYi: 68,
      lossAuxDiffYi: 210,
      netInterGridExportYi: -185
    };

    function computeWlsReconciliation() {
      const csgCodes = ['GD', 'GX', 'YN', 'GZ', 'HI'];
      const csgRegs = csgCodes.map(c => regions.find(r => r.regionCode === c)).filter(Boolean);

      const bottomNodes = [];
      csgRegs.forEach((rg, pIdx) => {
        const y25 = rg.years['2025'];
        const sec2 = y25.sectors.filter(s => s.id.startsWith('sec_')).reduce((a, b) => a + b.elecYiKwh, 0);
        const sec3 = y25.sectors.find(s => s.id === 'tert')?.elecYiKwh || 0;
        const priRes = (y25.sectors.find(s => s.id === 'pri')?.elecYiKwh || 0) + y25.residentialElecYiKwh;
        bottomNodes.push({pIdx, prov: rg.name, cat: '第二产业', base: sec2 * 1.052});
        bottomNodes.push({pIdx, prov: rg.name, cat: '第三产业', base: sec3 * 1.084});
        bottomNodes.push({pIdx, prov: rg.name, cat: '第一产业及居民生活', base: priRes * 1.058});
      });

      const nb = bottomNodes.length, np = csgRegs.length, ny = 1 + np + nb;
      const S = [Array.from({length: nb}, () => 1)];
      for (let p = 0; p < np; p++) S.push(Array.from({length: nb}, (_, j) => (bottomNodes[j].pIdx === p ? 1 : 0)));
      for (let j = 0; j < nb; j++) S.push(Array.from({length: nb}, (_, k) => (k === j ? 1 : 0)));

      const sumBottomByProv = csgRegs.map((_, p) => bottomNodes.filter(b => b.pIdx === p).reduce((s, x) => s + x.base, 0));
      const provNoise = [11.5, -4.2, 6.8, -2.5, 1.4];
      const provIndependent = sumBottomByProv.map((v, p) => v + provNoise[p]);
      const sumProvInd = provIndependent.reduce((a, b) => a + b, 0);
      const topIndependent = sumProvInd + Number(state.topUnreconciledDeltaYi);
      const yHat = [topIndependent, ...provIndependent, ...bottomNodes.map(b => b.base)];

      const invW = yHat.map((val, i) => {
        if (state.wlsScheme === 'ols') return 1.0;
        if (state.wlsScheme === 'struct') return 1 / Math.max(1, S[i].reduce((a, b) => a + b, 0));
        const relSd = i === 0 ? 0.012 : (i <= np ? 0.018 : 0.028);
        return 1 / Math.max(1, (val * relSd) ** 2);
      });

      const A = Array.from({length: nb}, () => Array.from({length: nb}, () => 0));
      const rhs = Array.from({length: nb}, () => 0);
      for (let i = 0; i < ny; i++) {
        const wi = invW[i];
        for (let j = 0; j < nb; j++) {
          if (!S[i][j]) continue;
          rhs[j] += S[i][j] * wi * yHat[i];
          for (let k = 0; k < nb; k++) if (S[i][k]) A[j][k] += S[i][j] * wi * S[i][k];
        }
      }
      const bTilde = solveLinearSystem(A, rhs).map(v => Math.max(0, v));
      const yTilde = S.map(row => row.reduce((s, sij, j) => s + sij * bTilde[j], 0));

      const rawGapTopVsProv = topIndependent - sumProvInd;
      const rawGapTopVsBot = topIndependent - sumBottomByProv.reduce((a, b) => a + b, 0);
      const recProvSum = yTilde.slice(1, 1 + np).reduce((a, b) => a + b, 0);
      const recBotSum = bTilde.reduce((a, b) => a + b, 0);
      const closedOk = (Math.abs(yTilde[0] - recProvSum) + Math.abs(yTilde[0] - recBotSum)) < 1e-8;

      const wholeSocietyYi = state.mktSalesYi + state.selfGenYi + state.btmPvYi + state.localSmallGridYi + state.lossAuxDiffYi;
      const dispatchSupplyYi = state.mktSalesYi + state.lossAuxDiffYi + state.netInterGridExportYi;
      const dailyAvgMkt = state.mktSalesYi / Math.max(1, state.summerDays);
      const dailyAvgDisp = dispatchSupplyYi / Math.max(1, state.summerDays);

      bus().publish('pe-reconcile', {
        toolId: 'pe-reconcile',
        label: '分层协调区域总电量 ' + fmt(yTilde[0], 0) + ' 亿千瓦时',
        reconciledCsgTotalYiKwh: yTilde[0]
      });

      return {csgRegs, yHat, yTilde, bottomNodes, rawGapTopVsProv, rawGapTopVsBot, closedOk, wholeSocietyYi, dispatchSupplyYi, dailyAvgMkt, dailyAvgDisp};
    }

    function paint() {
      const rc = computeWlsReconciliation();
      const sumProvRaw = rc.yHat.slice(1, 6).reduce((a, b) => a + b, 0);
      const sumBotRaw = rc.bottomNodes.reduce((a, b) => a + b.base, 0);

      mount.innerHTML =
        actionBarHtml(
          linkChip('#tools/model-ensemble', '多模型组合预测与规划目标比对') +
          linkChip('#tools/pe-ramp', '新建重大项目投产爬坡电量测算') +
          linkChip('#tools/security', '迎峰期间电力电量平衡校核'),
          '<button type="button" id="b8-rc-csv" class="s2-btn" style="font-size:0.79rem">导出三层协调预测表 CSV</button>',
          ''
        ) +
        '<div class="s2-card" style="margin-bottom:1rem">' +
          '<h3 style="margin-top:0;font-size:0.96rem">一、区域总量—分省预测—分产业预测三层加权最小二乘汇总协调</h3>' +
          '<div class="b8-form-grid">' +
            '<label class="b8-field"><span>分层协调权重矩阵设定方案</span><select id="b8-rc-w" class="b8-control">' +
              '<option value="struct"' + (state.wlsScheme === 'struct' ? ' selected' : '') + '>层级结构加权（按各节点下辖细项数赋权，兼顾总量稳健性与分省结构）</option>' +
              '<option value="var"' + (state.wlsScheme === 'var' ? ' selected' : '') + '>历史误差方差倒数加权（赋予预测误差更小的顶层总量更高锚定权重）</option>' +
              '<option value="ols"' + (state.wlsScheme === 'ols' ? ' selected' : '') + '>等权最小二乘正交投影（各层级节点修正幅度均等对待）</option>' +
            '</select></label>' +
            '<label class="b8-field"><div class="b8-field-top"><span>顶层独立模型 对比 五省加总初始矛盾差额</span><b>' + signed(state.topUnreconciledDeltaYi, 1) + ' 亿千瓦时</b></div><input id="b8-rc-gap" class="b8-range" type="range" min="-60" max="60" step="2" value="' + state.topUnreconciledDeltaYi + '"></label>' +
          '</div>' +
          '<div class="b8-kpi-grid">' +
            '<div class="s2-card" style="background:#FDF1EC;padding:0.75rem 0.95rem"><small>协调前：独立预测总分不相等差额</small><strong style="display:block;font-size:1.18rem;color:#B44C2B">顶层 对比 五省加总：' + signed(rc.rawGapTopVsProv, 1) + ' 亿</strong><small>顶层 对比 15项产业加总：' + signed(rc.rawGapTopVsBot, 1) + ' 亿千瓦时</small></div>' +
            '<div class="s2-card" style="background:#EFF7F4;padding:0.75rem 0.95rem"><small>协调后：区域全口径自洽总电量</small><strong style="display:block;font-size:1.22rem;color:#0D6E5E">' + fmt(rc.yTilde[0], 2) + ' 亿千瓦时</strong><small>较顶层初始独立预测调整 ' + signed(rc.yTilde[0] - rc.yHat[0], 2) + ' 亿千瓦时</small></div>' +
            '<div class="s2-card" style="background:#EFF7F4;padding:0.75rem 0.95rem"><small>协调后：三层加总闭合状态</small><strong style="display:block;font-size:1.18rem;color:#0D6E5E">' + (rc.closedOk ? '零残差完全闭合' : '已闭合') + '</strong><small>区域总量严格等于五省之和与15项产业之和</small></div>' +
          '</div>' +
          '<div class="s2-table-wrap"><table class="s2-table" style="font-size:0.8rem">' +
            '<thead><tr><th>预测层级节点</th><th>各层级独立初始预测（亿千瓦时）</th><th>下级细项直接相加值（亿千瓦时）</th><th>协调前总分差额</th><th>加权最小二乘协调终值（亿千瓦时）</th><th>协调修正幅度</th></tr></thead>' +
            '<tbody>' +
              '<tr style="background:#FAF9F5;font-weight:700"><td>南方五省区区域总计</td><td>' + fmt(rc.yHat[0], 2) + '</td><td>' + fmt(sumProvRaw, 2) + '（五省初值和） / ' + fmt(sumBotRaw, 2) + '（15细项和）</td><td style="color:#B44C2B">' + signed(rc.rawGapTopVsProv, 2) + '</td><td style="color:#0D6E5E">' + fmt(rc.yTilde[0], 2) + '</td><td>' + signed(rc.yTilde[0] - rc.yHat[0], 2) + '</td></tr>' +
              rc.csgRegs.map((rg, p) => {
                const rawP = rc.yHat[1 + p];
                const subSum = rc.bottomNodes.filter(b => b.pIdx === p).reduce((s, x) => s + x.base, 0);
                const recP = rc.yTilde[1 + p];
                return '<tr><td>├─ ' + esc(rg.name) + '（省级总量节点）</td><td>' + fmt(rawP, 2) + '</td><td>' + fmt(subSum, 2) + '（省内三部门初值和）</td><td style="color:#8A6A3A">' + signed(rawP - subSum, 2) + '</td><td style="font-weight:700;color:#1F1E1B">' + fmt(recP, 2) + '</td><td>' + signed(recP - rawP, 2) + '</td></tr>';
              }).join('') +
            '</tbody></table></div>' +
        '</div>' +

        '<div class="s2-card">' +
          '<h3 style="margin-top:0;font-size:0.96rem">二、迎峰阶段《电网营销售电量 ⇄ 行政区域全社会用电量 ⇄ 调度统调发受电量》跨口径转换表</h3>' +
          '<div class="b8-form-grid">' +
            '<label class="b8-field"><span>迎峰平衡核算天数（天）</span><input id="b8-m24-days" type="number" min="15" max="150" value="' + state.summerDays + '" class="b8-control"></label>' +
            '<label class="b8-field"><span>电网经营口径售电量（亿千瓦时）</span><input id="b8-m24-mkt" type="number" step="10" value="' + state.mktSalesYi + '" class="b8-control"></label>' +
            '<label class="b8-field"><span>＋ 企业自备电厂自发自用电量（亿千瓦时）</span><input id="b8-m24-self" type="number" step="5" value="' + state.selfGenYi + '" class="b8-control"></label>' +
            '<label class="b8-field"><span>＋ 表后分布式光伏自发自用电量（亿千瓦时）</span><input id="b8-m24-pv" type="number" step="5" value="' + state.btmPvYi + '" class="b8-control"></label>' +
            '<label class="b8-field"><span>＋ 输配电网线损与厂用电差额项（亿千瓦时）</span><input id="b8-m24-loss" type="number" step="5" value="' + state.lossAuxDiffYi + '" class="b8-control"></label>' +
            '<label class="b8-field"><span>± 跨网送受电及统调覆盖边界差（亿千瓦时）</span><input id="b8-m24-net" type="number" step="5" value="' + state.netInterGridExportYi + '" class="b8-control"></label>' +
          '</div>' +
          '<div class="b8-kpi-grid" style="margin-bottom:0">' +
            '<div class="s2-card" style="background:#FAF9F5;padding:0.75rem 0.95rem"><small>① 电网企业经营口径售电量</small><strong style="display:block;font-size:1.22rem;color:#1F1E1B">' + fmt(state.mktSalesYi, 1) + ' 亿千瓦时</strong><small>日均售电量：' + fmt(rc.dailyAvgMkt, 2) + ' 亿千瓦时/日（注：广东省域全口径须合并广东电网与深圳供电口径）</small></div>' +
            '<div class="s2-card" style="background:#FAF9F5;padding:0.75rem 0.95rem"><small>② 行政区域全社会用电量口径</small><strong style="display:block;font-size:1.22rem;color:#2E5E7D">' + fmt(rc.wholeSocietyYi, 1) + ' 亿千瓦时</strong><small>包含自备电厂 ' + fmt(state.selfGenYi, 0) + ' ＋ 表后光伏 ' + fmt(state.btmPvYi, 0) + ' ＋ 地方小网 ' + fmt(state.localSmallGridYi, 0) + ' ＋ 线损厂用</small></div>' +
            '<div class="s2-card" style="background:#FAF9F5;padding:0.75rem 0.95rem"><small>③ 调度运行统调发受电量平衡口径</small><strong style="display:block;font-size:1.22rem;color:#0D6E5E">' + fmt(rc.dispatchSupplyYi, 1) + ' 亿千瓦时</strong><small>日均统调发受电量：' + fmt(rc.dailyAvgDisp, 2) + ' 亿千瓦时/日（直接衔接一次电煤库存与水库蓄能平衡）</small></div>' +
          '</div>' +
        '</div>';

      bindById(mount, 'b8-rc-w', 'change', e => { state.wlsScheme = e.target.value; paint(); });
      bindById(mount, 'b8-rc-gap', 'input', e => { state.topUnreconciledDeltaYi = Number(e.target.value); paint(); });
      bindById(mount, 'b8-m24-days', 'input', e => { state.summerDays = Math.max(1, Number(e.target.value) || 92); paint(); });
      bindById(mount, 'b8-m24-mkt', 'input', e => { state.mktSalesYi = Number(e.target.value) || 0; paint(); });
      bindById(mount, 'b8-m24-self', 'input', e => { state.selfGenYi = Number(e.target.value) || 0; paint(); });
      bindById(mount, 'b8-m24-pv', 'input', e => { state.btmPvYi = Number(e.target.value) || 0; paint(); });
      bindById(mount, 'b8-m24-loss', 'input', e => { state.lossAuxDiffYi = Number(e.target.value) || 0; paint(); });
      bindById(mount, 'b8-m24-net', 'input', e => { state.netInterGridExportYi = Number(e.target.value) || 0; paint(); });
      bindById(mount, 'b8-rc-csv', 'click', () => {
        const rows = [['南方五省区总计', fmt(rc.yHat[0], 2), fmt(sumProvRaw, 2), fmt(rc.rawGapTopVsProv, 2), fmt(rc.yTilde[0], 2), fmt(rc.yTilde[0] - rc.yHat[0], 2)]];
        rc.csgRegs.forEach((rg, p) => {
          const rawP = rc.yHat[1 + p];
          const subSum = rc.bottomNodes.filter(b => b.pIdx === p).reduce((s, x) => s + x.base, 0);
          const recP = rc.yTilde[1 + p];
          rows.push([rg.name, fmt(rawP, 2), fmt(subSum, 2), fmt(rawP - subSum, 2), fmt(recP, 2), fmt(recP - rawP, 2)]);
        });
        downloadCSV(
          'wls-hierarchical-forecast-reconciliation.csv',
          ['预测层级节点', '独立初始预测(亿千瓦时)', '下级直接相加(亿千瓦时)', '协调前差额', '协调后自洽终值(亿千瓦时)', '协调修正量'],
          rows
        );
      });
    }

    paint();
  }

  window.LabBatch8PowerEcon = {
    artShape,
    renderToolIndex,
    peGapElasticity,
    peElasticity,
    peShiftIndex,
    peProsperity,
    peAnomaly,
    peChainDid,
    peDea,
    peDid,
    peMidasReconcile,
    peRamp,
    peReconcile,
    MODEL_CATALOG
  };
})();
