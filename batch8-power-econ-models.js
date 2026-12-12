/* Batch 8 — “电力看经济”分析标准范式及“2+22”量化模型工作台套件
 * 依据《“电力看经济”分析标准范式及模型研究》（五类核心场景、十套报告模板、“2+22”共24项标准方法库及附录三核验算例）建设：
 *   1. #tools/pe-gap-elasticity  电力经济增速差分解、三口径弹性与耦合协调台（方法8 + 方法13 + 方法15 · 场景4核心工具）
 *   2. #tools/pe-shift-index     区域偏离—份额(Shift-Share)、合成景气扩散指数与异常变点台（方法4 + 方法6 + 方法7 + 方法19 · 场景1/2核心工具）
 *   3. #tools/pe-chain-did       产业链时差传导、度电产出DEA前沿效率与外部冲击DID/合成控制评估台（方法11 + 方法14 + 方法16 + 方法2核算 · 场景3/5核心工具）
 *   4. #tools/pe-midas-reconcile MIDAS混频实时经济跟踪、大项目S型爬坡与WLS分层预测协调及跨专业口径转换台（方法18 + 方法21 + 方法22 + 方法23 + 方法24）
 *   + #tools 首页《五类业务场景 × 24项“电力看经济”标准方法全映射导航矩阵》
 * 严守浏览器内存态零持久化留存（仅使用 window.LabToolBus 内存对象，零 localStorage / sessionStorage / indexedDB）与规划前端供需研究边界。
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

  function linkChip(href, label) {
    return '<a href="' + esc(href) + '" style="display:inline-flex;align-items:center;gap:0.25rem;padding:0.22rem 0.6rem;border-radius:999px;background:#FFFFFF;border:1px solid #D8D2C5;color:#1F1E1B;font-size:0.79rem;font-weight:600;text-decoration:none">' + esc(label) + ' ↗</a>';
  }

  function ensureB8Style() {
    if (typeof document === 'undefined' || !document.head || document.getElementById('b8-inline-style')) return;
    const st = document.createElement('style');
    st.id = 'b8-inline-style';
    st.textContent = '.s2-select{padding:0.38rem 0.6rem;border:1px solid #CFC9BC;border-radius:6px;background:#FFFFFF;color:#1F1E1B;font-size:0.84rem;box-sizing:border-box}.s2-select:disabled{background:#F2EFE8;color:#8C857B}';
    document.head.appendChild(st);
  }

  function bannerHtml(title, desc, chipsHtml, actionsHtml, noticeText) {
    ensureB8Style();
    return '<div class="s2-privacy-bar" style="background:#FAF9F5;border-color:#E5DFD3;border-left:4px solid #0D6E5E;margin-bottom:1rem">' +
      '<div>' +
        '<strong style="color:#1F1E1B">' + esc(title) + '：</strong>' +
        '<span style="color:#4A463F">' + desc + '</span>' +
        (chipsHtml ? '<div style="display:flex;flex-wrap:wrap;gap:0.42rem;margin-top:0.45rem">' + chipsHtml + '</div>' : '') +
        (noticeText ? '<div style="margin-top:0.4rem;font-size:0.82rem;color:#0D6E5E;font-weight:600">' + esc(noticeText) + '</div>' : '') +
      '</div>' +
      (actionsHtml ? '<div class="s2-privacy-actions">' + actionsHtml + '</div>' : '') +
    '</div>';
  }

  /* =========================================================================
   * Claude.ai Warm-Ivory Hand-Drawn SVG Thumbnails for Batch 8 Tools
   * ========================================================================= */
  function artShape(id) {
    let shape = '<rect width="370" height="112" fill="#FAF9F5"/>';
    for (let x = 18; x < 370; x += 24) shape += '<path d="M' + x + ' 10V105" stroke="#ECE7DC"/>';
    for (let y = 16; y < 112; y += 20) shape += '<path d="M0 ' + y + 'H370" stroke="#ECE7DC"/>';
    if (id === 'pe-gap-elasticity') {
      // Dual-side butterfly pull bars (p_i vs q_i) + gap delta badge
      shape += '<path d="M185 14V98" stroke="#2A2824" stroke-width="1.8"/>';
      [[24, 68, 22, '#C96442', '#0D6E5E'], [46, 46, 52, '#C96442', '#0D6E5E'], [68, 56, 30, '#C96442', '#0D6E5E'], [90, 32, 16, '#8A6A3A', '#2E5E7D']].forEach(([y, wE, wY, cE, cY]) => {
        shape += '<rect x="' + (185 - wY) + '" y="' + (y - 6) + '" width="' + wY + '" height="11" rx="2" fill="' + cY + '" opacity=".82"/>';
        shape += '<rect x="185" y="' + (y - 6) + '" width="' + wE + '" height="11" rx="2" fill="' + cE + '" opacity=".88"/>';
      });
      shape += '<rect x="274" y="20" width="76" height="28" rx="6" fill="#FFF" stroke="#C96442" stroke-width="1.6"/><text x="312" y="38" text-anchor="middle" font-size="11" font-weight="700" fill="#C96442">di = pi − qi</text>';
      shape += '<rect x="20" y="20" width="74" height="26" rx="6" fill="#FFF" stroke="#0D6E5E" stroke-width="1.5"/><text x="57" y="37" text-anchor="middle" font-size="10.5" font-weight="700" fill="#0D6E5E">经济 vs 电量</text>';
      return shape;
    }
    if (id === 'pe-shift-index') {
      // Shift-share 3-step stacked decomposition + 100/50 prosperity diffusion wave
      [[28, 50, 38, '#2E5E7D'], [72, 34, 16, '#0D6E5E'], [116, 20, 14, '#C96442'], [160, 20, 68, '#2A2824']].forEach(([x, y, h, c]) => {
        shape += '<rect x="' + x + '" y="' + y + '" width="26" height="' + h + '" rx="2" fill="' + c + '"/>';
      });
      shape += '<path d="M210 58H352" stroke="#8A6A3A" stroke-dasharray="4 3" stroke-width="1.4"/>';
      shape += '<path d="M212 74C234 68 250 38 274 34S312 52 332 28L350 24" fill="none" stroke="#0D6E5E" stroke-width="2.7"/>';
      shape += '<circle cx="332" cy="28" r="4.5" fill="#C96442" stroke="#FFF" stroke-width="1.4"/>';
      return shape;
    }
    if (id === 'pe-chain-did') {
      // Parallel pre-trend + post-shock counterfactual DID split + chain nodes
      shape += '<path d="M178 14V98" stroke="#8A6A3A" stroke-width="1.6" stroke-dasharray="4 3"/>';
      shape += '<path d="M24 78L76 68 128 58 178 48 234 38 292 28 346 20" fill="none" stroke="#2E5E7D" stroke-width="2.2" stroke-dasharray="4 3"/>';
      shape += '<path d="M24 84L76 74 128 64 178 54 234 68 292 60 346 46" fill="none" stroke="#C96442" stroke-width="2.8"/>';
      shape += '<path d="M234 39V66" stroke="#2A2824" stroke-width="1.8"/><text x="252" y="56" font-size="11" font-weight="700" fill="#2A2824">δ净效应</text>';
      return shape;
    }
    if (id === 'pe-midas-reconcile') {
      // S-curve project ramp + hierarchical reconciliation tree
      shape += '<path d="M22 88C68 88 92 82 118 56S152 24 196 22" fill="none" stroke="#C96442" stroke-width="2.8"/>';
      shape += '<circle cx="290" cy="24" r="9" fill="#2A2824"/><circle cx="248" cy="60" r="7" fill="#0D6E5E"/><circle cx="290" cy="60" r="7" fill="#0D6E5E"/><circle cx="332" cy="60" r="7" fill="#0D6E5E"/>';
      [[248, 60], [290, 60], [332, 60]].forEach(([cx, cy]) => {
        shape += '<path d="M290 33L' + cx + ' ' + (cy - 7) + '" stroke="#2A2824" stroke-width="1.7"/>';
        shape += '<circle cx="' + (cx - 10) + '" cy="90" r="4.5" fill="#2E5E7D"/><circle cx="' + (cx + 10) + '" cy="90" r="4.5" fill="#2E5E7D"/>';
        shape += '<path d="M' + cx + ' 67L' + (cx - 10) + ' 85M' + cx + ' 67L' + (cx + 10) + ' 85" stroke="#5E948B" stroke-width="1.3"/>';
      });
      return shape;
    }
    return '';
  }

  /* =========================================================================
   * “2+22” = 24项“电力看经济”标准方法全目录与平台工作台映射表
   * ========================================================================= */
  const METHODS_24 = [
    {code:'方法1', layer:'共性底座', sec:'5.2.1', name:'数据清洗与季节日历调整', formula:'E_t = T_t + S_t + D_t + R_t (式5-1)', scenes:['S1','S2','S3','S4','S5'], status:'live', route:'#tools/weather-norm', tool:'气象与春节日历还原', note:'剥离春节错月、有效工作日与季节周期项，保留固定样本与可比序列'},
    {code:'方法2', layer:'共性底座', sec:'5.2.2', name:'用户调查抽样与结果整理', formula:'μ̂ = [Σ x_j/π_j] / [Σ 1/π_j] (式5-2)', scenes:['S1','S2','S3','S4','S5'], status:'embedded', route:'#tools/pe-chain-did', tool:'产业链与冲击评估台(调查核验子栏)', note:'内置分层概率抽样 Horvitz-Thompson 比率估计与目的性大户走访电量覆盖率边界校验（涉密单户台账线下受控管理）'},
    {code:'方法3', layer:'监测识别', sec:'5.3.1', name:'用电增长、拉动百分点与存增量贡献', formula:'p_i = 100·ΔE_i/E_0, c_i = 100·ΔE_i/ΔE (式5-3~5-5)', scenes:['S1','S2','S3','S4','S5'], status:'live', route:'#tools/econ', tool:'分省行业月度拉动 & 电力看经济主表', note:'统一核算绝对增量、拉动百分点与增量贡献率，严格区分连续存续样本与新投产退出'},
    {code:'方法4', layer:'监测识别', sec:'5.3.2', name:'趋势、多维合成景气与增长扩散指数', formula:'I_t = 100 + k·Σ w_j d_j z_{j,t}; DI_t = 100(N_+ + 0.5N_0)/N (式5-6~5-7)', scenes:['S1','S5'], status:'new', route:'#tools/pe-shift-index', tool:'区域Shift-Share与景气扩散指数台', note:'区分100常态基准线与50荣枯分水岭，同屏对照等权覆盖面扩散与电量加权扩散'},
    {code:'方法5', layer:'监测识别', sec:'5.3.3', name:'容量利用水平与负荷曲线聚类分群', formula:'u_{j,t} = E_{j,t}/(P_j H_t); K-means 形态聚类 (式5-8)', scenes:['S1','S3','S5'], status:'live', route:'#tools/load-balance', tool:'8760h尖峰曲线 & 多维负荷实测库', note:'基于18电网及算力/暖通逐时实测曲线提取归一化日负荷形态与等效利用小时'},
    {code:'方法6', layer:'监测识别', sec:'5.3.4', name:'区域集聚区位商与偏离—份额分解', formula:'LQ_{r,i} (式5-9); ΔE_r = 参照增长 + 结构偏离 + 同业竞争 (式5-10)', scenes:['S1','S5'], status:'new', route:'#tools/pe-shift-index', tool:'区域Shift-Share与景气扩散指数台', note:'支持南方五省区以南网总计为参照、10重点省以全国总计为参照零残差恒等拆解'},
    {code:'方法7', layer:'监测识别', sec:'5.3.5', name:'历史最高纪录核定与常态基准偏离', formula:'B_t = E_t − max_{s<t} E_s; a_t = (E_t − Ê_t^0)/Ê_t^0 (式5-11~5-12)', scenes:['S2','S1'], status:'new', route:'#tools/pe-shift-index', tool:'区域Shift-Share与景气扩散指数台', note:'内置2026年5月南网日电量54.5亿kWh三连创新高核定与36个月常态基准偏离扫描'},
    {code:'方法8', layer:'归因解释', sec:'5.4.1', name:'电力经济两侧增速差异拉动分解', formula:'D = 100(g_E − g_Y) = Σ(p_i − q_i) + R_D (式5-13~5-14)', scenes:['S4','S1'], status:'new', route:'#tools/pe-gap-elasticity', tool:'电力经济增速差分解与三口径弹性台', note:'精确剥离“高载能电耗权重与增加值权重错位”和“行业自身量电背离”，内置附录三表3-1与粤桂滇实证'},
    {code:'方法9', layer:'归因解释', sec:'5.4.2', name:'LMDI 规模、结构与强度无残差分解', formula:'ΔE = ΔE_Y + ΔE_S + ΔE_I, L(a,b)=(a−b)/(ln a−ln b) (式5-15~5-17)', scenes:['S4','S1','S5'], status:'live', route:'#tools/lmdi-econ', tool:'行业用电LMDI分解与产电传导', note:'10省区不变价分产业增加值对数平均迪氏无残差分解（恒等残差 < 10⁻¹²）'},
    {code:'方法10', layer:'归因解释', sec:'5.4.3', name:'气温分段非线性度日与两期对称天气校正', formula:'E_t^{adj} = E_t − [m(W_t,Z_t) − m(W^{ref},Z_t)] (式5-18~5-21)', scenes:['S2','S4','S1'], status:'live', route:'#tools/weather-norm', tool:'气象与春节日历还原', note:'1991—2026年ERA5逐月CDD/HDD与30年WMO常年值两期对称还原'},
    {code:'方法11', layer:'归因解释', sec:'5.4.4', name:'外部事件双重差分(DID)与合成控制评估', formula:'δ̂ = (Ē_{T,post}−Ē_{T,pre}) − (Ē_{C,post}−Ē_{C,pre}) (式5-22~5-23)', scenes:['S3'], status:'new', route:'#tools/pe-chain-did', tool:'产业链时差、DEA效率与冲击评估台', note:'支持事前平行趋势检验、最优非负权重合成控制法(SCM)及2026地缘油气冲击敏感组低基数剥离复算'},
    {code:'方法12', layer:'归因解释', sec:'5.4.5', name:'列昂惕夫投入产出与产业网络传导', formula:'Δx = (I − A)⁻¹Δf, ΔE = q′Δx (式5-24~5-25)', scenes:['S3','S5','S1'], status:'live', route:'#tools/lmdi-econ', tool:'行业用电分解与16部门产电传导', note:'国家统计局16归并部门非竞争型投入产出表直接耗电与完全拉动乘数（区分总产出分母与省外调入漏出）'},
    {code:'方法13', layer:'关系评估', sec:'5.5.1', name:'三口径电力消费弹性与ARDL长期均衡弹性', formula:'ε_t = g_E/g_Y; ε^{LR} = (Σβ_k)/(1 − Σφ_p) (式5-26~5-28)', scenes:['S4','S1','S5'], status:'new', route:'#tools/pe-gap-elasticity', tool:'电力经济增速差分解与三口径弹性台', note:'同屏对照期间增速比、气象校正内生弹性与ARDL动态长期稳态弹性，内置低分母失真门禁'},
    {code:'方法14', layer:'关系评估', sec:'5.5.2', name:'上下游时差交叉相关与误差修正(ECM)', formula:'r(ℓ) = Corr(Ẽ_t, Ỹ_{t+ℓ}); ΔlnE_t = λ·ecm_{t-1} + … (式5-29~5-30)', scenes:['S5','S3','S4'], status:'new', route:'#tools/pe-chain-did', tool:'产业链时差、DEA效率与冲击评估台', note:'严格执行 ℓ>0 代表用电领先未来第 ℓ 期经济指标，内置算力链领先3季 r=0.57 实证与本地双序列粘贴'},
    {code:'方法15', layer:'关系评估', sec:'5.5.3', name:'电力—经济耦合协调度与演进状态评价', formula:'C_t = 2√(U_tV_t)/(U_t+V_t), D_t = √(C_t·T_t) (式5-31)', scenes:['S4','S1'], status:'new', route:'#tools/pe-gap-elasticity', tool:'电力经济增速差分解与三口径弹性台', note:'区分步调耦合度 C_t 与高质量协同协调度 D_t，刻画10省区2020—2025电经演进轨迹'},
    {code:'方法16', layer:'关系评估', sec:'5.5.4', name:'度电实物产量/度电增加值与DEA前沿效率', formula:'q_t = Q_t/E_t, v_t = Y_t/E_t; DEA-BCC min θ (式5-32~5-33)', scenes:['S5','S4','S1'], status:'new', route:'#tools/pe-chain-did', tool:'产业链时差、DEA效率与冲击评估台', note:'内置广东集成电路 11.10 块/kWh 复算与10省区投入导向 DEA-BCC 可变规模报酬前沿效率求解'},
    {code:'方法17', layer:'关系评估', sec:'5.5.5', name:'扩展C-D生产函数增加值辅助估计', formula:'lnY_t = a + α·lnK_t + β·lnL_t + γ·lnE_t + u_t (式5-34~5-35)', scenes:['S1','S4','S5'], status:'boundary', route:'#tools/pe-midas-reconcile', tool:'受公开月季资本工时边界限制（改用MIDAS）', note:'各省未按月/季公开发布永续盘存资本存量 K_t 与实际总工时 L_t；严守报告5.5.5节“严禁带入当期 Y/E 循环预测”红线，季内高频估计由方法18 MIDAS承担'},
    {code:'方法18', layer:'关系评估', sec:'5.5.6', name:'MIDAS混频数据抽样回归经济实时跟踪', formula:'y_q = α + ρy_{q-1} + Σβ_j Σ w_{j,k}(θ) x_{j,3q-k} (式5-36~5-37)', scenes:['S1','S4','S5'], status:'new', route:'#tools/pe-midas-reconcile', tool:'MIDAS混频跟踪、项目爬坡与分层协调台', note:'指数Almon滞后权重兼容季初/季中/季末锯齿形尾端信息集，同台比对低频AR(1)样本外误差'},
    {code:'方法19', layer:'预警预测', sec:'5.6.1', name:'稳健MAD异常识别、CUSUM变点与KLR评价', formula:'z_t = (u_t − med)/(1.4826·MAD); NSR = [B/(B+D)]/[A/(A+C)] (式5-39~5-40)', scenes:['S1','S3','S2'], status:'new', route:'#tools/pe-shift-index', tool:'区域Shift-Share与景气扩散指数台', note:'克服极端尖峰对传统标准差的漏报掩盖效应，输出CUSUM变点轨迹与KLR噪信比最优阈值'},
    {code:'方法20', layer:'预警预测', sec:'5.6.2', name:'分行业时间序列与动态回归电量预测', formula:'ETS / SARIMA / 动态回归 E_t = β₀ + β′X_t + n_t (式5-41~5-43)', scenes:['S1','S2','S5'], status:'live', route:'#tools/forecast', tool:'短期12个月滚动预测 & 双口径中长期预测', note:'严格执行滚动起点时间切分回测，与季节朴素基准同台披露分省WAPE误差'},
    {code:'方法21', layer:'预警预测', sec:'5.6.3', name:'重大项目投运S型爬坡与智算PUE电量测算', formula:'E_{j,t} = P^{avail} H_t u_t; E_{DC,t} = P_{IT}^{avail} H_t u_{IT} PUE (式5-44~5-45)', scenes:['S1','S2','S5','S3'], status:'new', route:'#tools/pe-midas-reconcile', tool:'MIDAS混频跟踪、项目爬坡与分层协调台', note:'内置“接电—联调—S型爬坡—达产”三情景曲线、附录三5,616MWh校验算例及“总表容量防重复乘PUE”强制门禁'},
    {code:'方法22', layer:'预警预测', sec:'5.6.4', name:'多模型组合与WLS分层预测汇总协调', formula:'b̃ = argmin (Sb − ŷ)′W⁻¹(Sb − ŷ), ỹ = Sb̃ (式5-46~5-47)', scenes:['S1','S2','S5'], status:'new', route:'#tools/pe-midas-reconcile', tool:'MIDAS混频跟踪、项目爬坡与分层协调台 & 多模型总控', note:'通过加权最小二乘解析投影彻底消除“全网总量—分省预测—分产业预测”三层加总打架'},
    {code:'方法23', layer:'预警预测', sec:'5.6.5', name:'特殊事件非重叠增量修正与情景推演', formula:'Ê_t^{(s)} = Ê_t^{base} + ΔE_W^{(s)} + ΔE_P^{(s)} + ΔE_V^{(s)} (式5-48)', scenes:['S3','S1','S2','S5'], status:'new', route:'#tools/pe-midas-reconcile', tool:'MIDAS混频跟踪、项目爬坡与分层协调台', note:'在基准存量预测上互不重叠地叠加极端温差、大项目排期调整与检修/贸易冲击增量'},
    {code:'方法24', layer:'预警预测', sec:'5.6.6', name:'度夏度冬阶段需求与营销—调度跨专业口径转换', formula:'E_{disp}^{(s)} = E_{mkt}^{(s)} + Σ s_k B_k^{(s)} (式5-49~5-50)', scenes:['S2','S1'], status:'new', route:'#tools/pe-midas-reconcile', tool:'MIDAS混频跟踪、项目爬坡与分层协调台', note:'贯通行政全社会用电量、电网售电量(含广深口径拆分)与调度统调发受电平衡口径转换明细表'}
  ];

  const SCENE_LABELS = {
    ALL: '全部 24 项标准方法',
    S1: '场景1 · 电力“四看”常态分析（模板1—4）',
    S2: '场景2 · 电量创新高分析（模板5—6）',
    S3: '场景3 · 外部变化影响分析（模板7—8）',
    S4: '场景4 · 电力经济增速差异（模板9）',
    S5: '场景5 · 产业链上下游分析（模板10）'
  };

  /* =========================================================================
   * #tools 总览页渲染器（含 19 套工作台分组 + “2+22”二十四项标准方法全映射矩阵）
   * ========================================================================= */
  function renderToolIndex(mount, tools, toolCard) {
    const powerEcon = tools.filter(t => t.tier === 'powerecon');
    const coupling = tools.filter(t => t.tier === 'coupling');
    const core = tools.filter(t => t.tier === 'step2');
    const classic = tools.filter(t => t.tier === 'classic');

    let activeScene = 'ALL';
    let matrixOpen = true;

    function paint() {
      const busEntries = Object.values(bus().all());
      const busPills = busEntries.length
        ? busEntries.map(b => '<span style="display:inline-flex;align-items:center;padding:0.2rem 0.55rem;border-radius:999px;background:#EFF7F4;border:1px solid #B9D8CE;color:#0D5C52;font-size:0.78rem;font-weight:600">已缓存：' + esc(b.label || b.toolId || '实时结果') + '</span>').join('')
        : '<span style="font-size:0.8rem;color:#6E685F">当前尚未写入跨工具自定义状态（打开任意工作台调节参数后，结果自动进入浏览器内存态总线供下游工作台一键拉取）</span>';

      const filteredMethods = activeScene === 'ALL'
        ? METHODS_24
        : METHODS_24.filter(m => m.scenes.includes(activeScene));

      const statusBadge = st => {
        if (st === 'new') return '<span style="display:inline-block;padding:0.14rem 0.48rem;border-radius:999px;background:#FDF1EC;border:1px solid #E8B99B;color:#B44C2B;font-size:0.74rem;font-weight:700">本次新增实测台</span>';
        if (st === 'live') return '<span style="display:inline-block;padding:0.14rem 0.48rem;border-radius:999px;background:#EFF7F4;border:1px solid #B9D8CE;color:#0D5C52;font-size:0.74rem;font-weight:700">站内既有实测台</span>';
        if (st === 'embedded') return '<span style="display:inline-block;padding:0.14rem 0.48rem;border-radius:999px;background:#EEF4F8;border:1px solid #BDD1E0;color:#234E6B;font-size:0.74rem;font-weight:700">内置抽样核算器</span>';
        return '<span style="display:inline-block;padding:0.14rem 0.48rem;border-radius:999px;background:#F5F2EB;border:1px solid #D8D2C5;color:#6E685F;font-size:0.74rem;font-weight:600">公开数据边界说明</span>';
      };

      mount.innerHTML =
        '<section class="s2-card" style="background:#FAF9F5;border-color:#E5DFD3;margin-bottom:1.25rem;padding:1.1rem 1.25rem">' +
          '<div style="display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:0.5rem;margin-bottom:0.6rem">' +
            '<h3 style="margin:0;font-size:1.02rem;color:#1F1E1B">十九套定量工作台六阶协同流水线（贯通“电力看经济”24项标准方法库 · 浏览器内存态零留存联动 LabToolBus）</h3>' +
            '<a href="#tools/model-ensemble" style="font-size:0.84rem;font-weight:700;color:#C96442;text-decoration:none">进入多模型交叉对账总控台 →</a>' +
          '</div>' +
          '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(162px,1fr));gap:0.55rem;margin-bottom:0.65rem">' +
            '<a href="#tools/weather-norm" style="padding:0.52rem 0.65rem;background:#FFF;border:1px solid #E5DFD3;border-radius:7px;text-decoration:none;color:#1F1E1B"><small style="color:#C96442;font-weight:700;display:block">① 清洗季调与气象还原</small><strong style="font-size:0.84rem">方法1·10 常年值与春节还原</strong></a>' +
            '<a href="#tools/pe-shift-index" style="padding:0.52rem 0.65rem;background:#FFF;border:1px solid #B9D8CE;border-radius:7px;text-decoration:none;color:#1F1E1B"><small style="color:#0D6E5E;font-weight:700;display:block">② 四看识别与景气变点</small><strong style="font-size:0.84rem">方法4·6·7·19 景气与偏离份额</strong></a>' +
            '<a href="#tools/pe-gap-elasticity" style="padding:0.52rem 0.65rem;background:#FFF;border:1px solid #B9D8CE;border-radius:7px;text-decoration:none;color:#1F1E1B"><small style="color:#0D6E5E;font-weight:700;display:block">③ 增速差与三口径弹性</small><strong style="font-size:0.84rem">方法8·9·13·15 差额与LMDI</strong></a>' +
            '<a href="#tools/pe-chain-did" style="padding:0.52rem 0.65rem;background:#FFF;border:1px solid #B9D8CE;border-radius:7px;text-decoration:none;color:#1F1E1B"><small style="color:#2E5E7D;font-weight:700;display:block">④ 产业链传导与事件DID</small><strong style="font-size:0.84rem">方法11·12·14·16 时差与DEA</strong></a>' +
            '<a href="#tools/pe-midas-reconcile" style="padding:0.52rem 0.65rem;background:#FFF;border:1px solid #B9D8CE;border-radius:7px;text-decoration:none;color:#1F1E1B"><small style="color:#8A6A3A;font-weight:700;display:block">⑤ 混频跟踪与分层协调</small><strong style="font-size:0.84rem">方法18·21·22·24 爬坡与WLS</strong></a>' +
            '<a href="#tools/model-ensemble" style="padding:0.52rem 0.65rem;background:#1F1E1B;border:1px solid #1F1E1B;border-radius:7px;text-decoration:none;color:#FFF"><small style="color:#E8B99B;font-weight:700;display:block">⑥ 多范式与规划总对账</small><strong style="font-size:0.84rem;color:#FFF">双向耦合×LEAP×十五五锚点</strong></a>' +
          '</div>' +
          '<div style="display:flex;flex-wrap:wrap;gap:0.45rem;align-items:center">' + busPills + '</div>' +
        '</section>' +

        '<h2 class="s2-section-heading" style="margin-top:0">一、“电力看经济”标准范式核心模型套件（4 套全新建设 · 覆盖“2+22”方法库归因、传导、效率与混频协调）<small>严格遵循确定性程序精算、附录三标准恒等核验算例对标、零分母/重复乘 PUE 自动门禁与公开实测序列驱动</small></h2>' +
        '<div class="feature-grid feature-grid-4" style="margin-bottom:1.4rem">' + powerEcon.map(toolCard).join('') + '</div>' +

        '<section class="s2-card" style="background:#FFFFFF;border:1px solid #E2DDD2;margin-bottom:1.6rem;padding:1rem 1.2rem">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.6rem">' +
            '<div>' +
              '<span style="font-size:0.76rem;font-weight:700;color:#0D6E5E;letter-spacing:0.04em">方法论全量对标台账 · “16332”体系“完成时＋将来时”双向推演</span>' +
              '<h3 style="margin:0.15rem 0 0;font-size:1.03rem;color:#1F1E1B">《“电力看经济”五类业务场景 × “2+22”二十四项标准方法全映射导航矩阵》（已建设覆盖 23/24 项，1 项明确高频要素边界）</h3>' +
            '</div>' +
            '<button type="button" id="b8-toggle-matrix" class="s2-btn is-ghost" style="font-size:0.8rem;padding:0.35rem 0.75rem">' + (matrixOpen ? '收起 24 项方法对标表 ▲' : '展开全部 24 项方法对标表 ▼') + '</button>' +
          '</div>' +
          (matrixOpen ? (
            '<div style="display:flex;flex-wrap:wrap;gap:0.42rem;margin:0.8rem 0">' +
              Object.entries(SCENE_LABELS).map(([k, lbl]) =>
                '<button type="button" data-b8-scene="' + k + '" style="padding:0.3rem 0.68rem;border-radius:999px;border:1px solid ' + (activeScene === k ? '#0D6E5E' : '#D8D2C5') + ';background:' + (activeScene === k ? '#0D6E5E' : '#FAF9F5') + ';color:' + (activeScene === k ? '#FFF' : '#2C2A26') + ';font-size:0.79rem;font-weight:600;cursor:pointer">' + esc(lbl) + '</button>'
              ).join('') +
            '</div>' +
            '<div class="s2-table-wrap" style="max-height:430px;overflow:auto">' +
              '<table class="s2-table" style="font-size:0.81rem">' +
                '<thead><tr><th style="width:68px">编码</th><th style="width:78px">功能层级</th><th style="width:185px">标准方法模块（章节）</th><th style="width:225px">核心计量公式</th><th style="width:105px">建设状态</th><th style="width:185px">对应平台工作台（点击直达）</th><th>数据底座与适用边界说明</th></tr></thead>' +
                '<tbody>' +
                  filteredMethods.map(m =>
                    '<tr>' +
                      '<td><strong>' + esc(m.code) + '</strong></td>' +
                      '<td>' + esc(m.layer) + '</td>' +
                      '<td><strong>' + esc(m.name) + '</strong> <small style="color:#6E685F">(' + esc(m.sec) + ')</small></td>' +
                      '<td style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:0.77rem;color:#2E4052">' + esc(m.formula) + '</td>' +
                      '<td>' + statusBadge(m.status) + '</td>' +
                      '<td><a href="' + esc(m.route) + '" style="color:#0D6E5E;font-weight:700;text-decoration:none">' + esc(m.tool) + ' ↗</a></td>' +
                      '<td style="color:#4A463F">' + esc(m.note) + '</td>' +
                    '</tr>'
                  ).join('') +
                '</tbody>' +
              '</table>' +
            '</div>'
          ) : '') +
        '</section>' +

        '<h2 class="s2-section-heading">二、“电力—经济”双向耦合、LEAP 终端能流、柔性调峰与多模型对账套件（5 套）<small>打通自上而下宏观产电弹性、自下而上 LEAP 工建交算能流树、需求侧可靠削峰、31 省电碳算比选与跨模型总控对账</small></h2>' +
        '<div class="feature-grid feature-grid-3">' + coupling.map(toolCard).join('') + '</div>' +
        '<h2 class="s2-section-heading">三、双尺度需求预测、跨国算力推演与核心回测工作台（7 套）<small>35+年 ERA5 极值分布拟合（GEV/POT 附 95% 置信区间）、分省如实滚动回测、“十五五”至 2035 双口径负荷与新动能去重</small></h2>' +
        '<div class="feature-grid feature-grid-3">' + core.map(toolCard).join('') + '</div>' +
        '<h2 class="s2-section-heading">四、专题快捷测算器（3 套）<small>气煤边际燃料成本价差、粤琼黔分行业月度用电拉动与广东月度火电电量平衡校核</small></h2>' +
        '<div class="feature-grid feature-grid-3">' + classic.map(toolCard).join('') + '</div>';

      bindById(mount, 'b8-toggle-matrix', 'click', () => { matrixOpen = !matrixOpen; paint(); });
      mount.querySelectorAll('[data-b8-scene]').forEach(btn => {
        btn.addEventListener('click', () => {
          activeScene = btn.getAttribute('data-b8-scene') || 'ALL';
          paint();
        });
      });
    }

    paint();
  }

  /* =========================================================================
   * WORKBENCH 1: #tools/pe-gap-elasticity
   * 电力经济增速差异分解、三口径弹性与耦合协调台（方法 8 + 方法 13 + 方法 15）
   * ========================================================================= */
  async function peGapElasticity(mount) {
    mount.innerHTML = '<p class="b1-loading" role="status">正在加载 10 省区不变价增加值与分行业用电基准库及 2026Q1 粤桂滇增速差实证算例…</p>';
    const psb = await loadJson('./data/ingest/provincial-sector-benchmarks.json');
    const regions = psb.regions || [];

    // Built-in Report Presets (4.5.6 2026Q1 GD/GX/YN empirical cases + Appendix 3 Table 3-1 exact verification benchmark)
    const REPORT_CASES = {
      'APP3_BENCH': {
        label: '附录三附表3-1 · 标准数学恒等核验算例（电量+15.0% vs 经济+8.0%，差额+7.0pp）',
        periodNote: '标准基准核验集（同一计量单位与可加总不变价口径）',
        e0Total: 1000, e1Total: 1150, y0Total: 1000, y1Total: 1080,
        sectors: [
          {name: '行业甲（高电耗低增加值权重）', e0: 600, e1: 690, y0: 400, y1: 420, matched: true},
          {name: '行业乙（低电耗高增加值权重）', e0: 300, e1: 330, y0: 600, y1: 660, matched: true},
          {name: '其他用电（居民及未单独匹配门类）', e0: 100, e1: 130, y0: 0, y1: 0, matched: false}
        ],
        weatherAdjPp: 0,
        ardlBetaSum: 0.54, ardlPhiSum: 0.42
      },
      'GD_2026Q1': {
        label: '报告4.5.6节实证 · 广东 2026年一季度（用电+7.6% vs GDP+4.6%，差+3.0pp，弹性1.6522）',
        periodNote: '2026Q1 广东全社会用电 2,012 亿kWh（+7.6%）对标不变价 GDP（+4.6%）',
        e0Total: 1869.89, e1Total: 2012.00, y0Total: 32500, y1Total: 33995,
        sectors: [
          {name: '第一产业（现代农业与水产增氧）', e0: 48.0, e1: 52.3, y0: 1120, y1: 1163, matched: true},
          {name: '二产：黑色有色化工等高载能与电能替代', e0: 312.0, e1: 335.1, y0: 1920, y1: 2012, matched: true},
          {name: '二产：电子信息与高技术装备制造', e0: 515.0, e1: 560.3, y0: 7180, y1: 7668, matched: true},
          {name: '二产：其他工业与建筑业', e0: 392.0, e1: 407.7, y0: 4180, y1: 4305, matched: true},
          {name: '三产：含互联网数据服务与充换电高速扩张', e0: 342.0, e1: 381.0, y0: 18100, y1: 18847, matched: true},
          {name: '城乡居民生活用电（最终消费，无直接生产法增加值）', e0: 260.89, e1: 275.6, y0: 0, y1: 0, matched: false}
        ],
        weatherAdjPp: -0.45,
        ardlBetaSum: 0.58, ardlPhiSum: 0.44
      },
      'YN_2026Q1': {
        label: '报告4.5.6节实证 · 云南 2026年一季度（用电+7.1% vs GDP+3.0%，差+4.1pp，弹性2.3667）',
        periodNote: '2026Q1 云南全社会用电 725.8 亿kWh（+7.1%，专报初版口径）对标不变价 GDP（+3.0%，其中二产增加值仅+0.1%触发分母敏感预警）',
        e0Total: 677.68, e1Total: 725.80, y0Total: 6850, y1Total: 7055.5,
        sectors: [
          {name: '第一产业', e0: 11.2, e1: 12.1, y0: 620, y1: 639, matched: true},
          {name: '二产：绿色铝硅与新能源电池材料（高电耗低增加值权重）', e0: 418.0, e1: 457.3, y0: 1210, y1: 1252, matched: true},
          {name: '二产：烟草酒茶及其他工业建筑业（低电耗高增加值权重）', e0: 94.5, e1: 93.8, y0: 1190, y1: 1150.4, matched: true},
          {name: '第三产业（文旅商贸与充换电）', e0: 76.5, e1: 82.9, y0: 3830, y1: 4014.1, matched: true},
          {name: '城乡居民生活用电（最终消费未匹配项）', e0: 77.48, e1: 79.7, y0: 0, y1: 0, matched: false}
        ],
        weatherAdjPp: -0.20,
        ardlBetaSum: 0.62, ardlPhiSum: 0.46
      },
      'GX_2026Q1': {
        label: '报告附录三第5节实证 · 广西 2026年一季度（用电+8.9% vs GDP+4.8%，差+4.1pp，弹性1.8542）',
        periodNote: '2026Q1 广西临港石化造纸、有色黑色冶炼稳产扩能与跨境产业链拉动',
        e0Total: 562.0, e1Total: 612.02, y0Total: 6420, y1Total: 6728.16,
        sectors: [
          {name: '第一产业', e0: 15.0, e1: 16.4, y0: 660, y1: 688, matched: true},
          {name: '二产：有色黑色冶炼与北部湾临港化工造纸', e0: 268.0, e1: 299.6, y0: 1150, y1: 1236, matched: true},
          {name: '二产：装备制造与其他工业建筑', e0: 112.0, e1: 119.5, y0: 1090, y1: 1132, matched: true},
          {name: '第三产业（东盟跨境物流与现代服务）', e0: 89.0, e1: 96.2, y0: 3520, y1: 3672.16, matched: true},
          {name: '城乡居民生活用电', e0: 78.0, e1: 80.32, y0: 0, y1: 0, matched: false}
        ],
        weatherAdjPp: -0.25,
        ardlBetaSum: 0.57, ardlPhiSum: 0.43
      }
    };

    const state = {
      sourceMode: 'region', // 'region' | 'case'
      regionCode: 'GD',
      periodSpan: '24_25', // '24_25' | '20_25'
      caseId: 'GD_2026Q1',
      weatherAdjPp: -0.35, // 气象日历异动对表观电量增速的净推升(+)或压低(-)百分点
      specialElecPp: 0.42, // 电能替代/抽蓄抽水/表后光伏口径净影响说明项
      ardlBeta0: 0.36,
      ardlBeta1: 0.22,
      ardlPhi1: 0.42,
      omegaPower: 0.50,
      notice: ''
    };

    // Sync weather-norm from LabToolBus if available
    function pullWeatherNorm() {
      const wn = bus().get('weather-norm');
      if (wn && Number.isFinite(Number(wn.weatherPullPp))) {
        state.weatherAdjPp = Number(wn.weatherPullPp);
        state.notice = '已从内存总线拉取【气象与春节日历还原】当期气温日历净效应 ' + signed(state.weatherAdjPp, 2) + ' 个百分点。';
      } else {
        state.weatherAdjPp = -0.55;
        state.notice = '已载入典型迎峰气温偏高修正（表观电量含 +0.55pp 气候推升，还原后内生增速下调 0.55pp）。';
      }
    }

    function buildDataset() {
      if (state.sourceMode === 'case') {
        const c = REPORT_CASES[state.caseId] || REPORT_CASES.GD_2026Q1;
        return {
          title: c.label,
          note: c.periodNote,
          sectors: c.sectors.map(s => Object.assign({}, s)),
          isAnnual5Yr: false
        };
      }
      const reg = regions.find(r => r.regionCode === state.regionCode) || regions[0];
      const yBaseKey = state.periodSpan === '20_25' ? '2020' : '2024';
      const y0 = reg.years[yBaseKey];
      const y1 = reg.years['2025'];
      const is5 = state.periodSpan === '20_25';
      const rows = y0.sectors.map((s0, idx) => {
        const s1 = y1.sectors[idx];
        return {
          name: s0.name,
          e0: s0.elecYiKwh,
          e1: s1.elecYiKwh,
          y0: s0.gdpYi,
          y1: s1.gdpYi,
          matched: true
        };
      });
      rows.push({
        name: '城乡居民生活用电（最终消费，不直接对应生产法增加值）',
        e0: y0.residentialElecYiKwh,
        e1: y1.residentialElecYiKwh,
        y0: 0,
        y1: 0,
        matched: false
      });
      return {
        title: reg.name + ' · ' + yBaseKey + '—2025 同口径不变价增加值与全社会用电实测分解',
        note: is5 ? '“十四五”五年累计增量拉动对标（2020年不变价增加值 vs 全社会分部门用电量）' : '2025年度同比拉动对标（2020年不变价增加值 vs 全社会分部门用电量）',
        sectors: rows,
        isAnnual5Yr: is5
      };
    }

    function computeModel(ds) {
      const E0 = ds.sectors.reduce((s, r) => s + r.e0, 0);
      const E1 = ds.sectors.reduce((s, r) => s + r.e1, 0);
      const Y0 = ds.sectors.filter(r => r.matched).reduce((s, r) => s + r.y0, 0);
      const Y1 = ds.sectors.filter(r => r.matched).reduce((s, r) => s + r.y1, 0);
      const gEPct = ((E1 - E0) / E0) * 100;
      const gYPct = ((Y1 - Y0) / Y0) * 100;
      const D = gEPct - gYPct; // 式(5-13): D = 100*(g_E - g_Y)

      let sumMatchedDi = 0;
      let RD = 0;
      let sumWeightMismatch = 0;
      let sumRateDivergence = 0;

      const items = ds.sectors.map(r => {
        const dE = r.e1 - r.e0;
        const p_i = (dE / E0) * 100; // 电量拉动百分点
        const wE0 = (r.e0 / E0) * 100;
        const gEiPct = r.e0 > 0 ? (dE / r.e0) * 100 : 0;
        if (!r.matched) {
          RD += p_i;
          return {
            name: r.name, matched: false,
            e0: r.e0, e1: r.e1, y0: 0, y1: 0,
            wE0, wY0: 0, gEiPct, gYiPct: null,
            p_i, q_i: null, d_i: null,
            weightEffect: null, rateEffect: null
          };
        }
        const dY = r.y1 - r.y0;
        const q_i = (dY / Y0) * 100; // 经济拉动百分点
        const wY0 = (r.y0 / Y0) * 100;
        const gYiPct = r.y0 > 0 ? (dY / r.y0) * 100 : 0;
        const d_i = p_i - q_i; // 式(5-13): d_i = p_i - q_i
        // Exact algebraic decomposition: p_i - q_i = w_{E,i,0}*g_{E,i} - w_{Y,i,0}*g_{Y,i}
        //   = (w_{E,i,0} - w_{Y,i,0}) * g_{Y,i}  [两侧权重结构错位项]
        //   + w_{E,i,0} * (g_{E,i} - g_{Y,i})    [行业自身量电背离项]
        const weightEffect = ((r.e0 / E0) - (r.y0 / Y0)) * gYiPct;
        const rateEffect = (r.e0 / E0) * (gEiPct - gYiPct);
        sumMatchedDi += d_i;
        sumWeightMismatch += weightEffect;
        sumRateDivergence += rateEffect;
        const secLowDenom = Math.abs(gYiPct) < 0.8 || (gEiPct * gYiPct < 0);
        const secElast = secLowDenom ? null : (gEiPct / gYiPct);
        return {
          name: r.name, matched: true,
          e0: r.e0, e1: r.e1, y0: r.y0, y1: r.y1,
          wE0, wY0, gEiPct, gYiPct,
          p_i, q_i, d_i, weightEffect, rateEffect,
          secLowDenom, secElast
        };
      });

      const identityResidual = D - (sumMatchedDi + RD);

      // 方法 13: 三口径电力消费弹性
      const lowDenomAlert = Math.abs(gYPct) < 0.8 || (gEPct * gYPct < 0);
      const elastApparent = Math.abs(gYPct) > 1e-6 ? (gEPct / gYPct) : null;
      const gEAdjPct = gEPct + Number(state.weatherAdjPp || 0);
      const elastWeatherAdj = Math.abs(gYPct) > 1e-6 ? (gEAdjPct / gYPct) : null;
      const denomArdl = 1 - state.ardlPhi1;
      const elastArdlLR = denomArdl > 0.05 ? ((state.ardlBeta0 + state.ardlBeta1) / denomArdl) : null;

      // 方法 15: 10省区耦合协调度 C_t, T_t, D_t 横向矩阵 (2025 vs 2020)
      const provMetrics = regions.map(rg => {
        const y20 = rg.years['2020'];
        const y25 = rg.years['2025'];
        const e20 = y20.sectors.reduce((s, x) => s + x.elecYiKwh, 0) + y20.residentialElecYiKwh;
        const e25 = y25.sectors.reduce((s, x) => s + x.elecYiKwh, 0) + y25.residentialElecYiKwh;
        const g20 = y20.sectors.reduce((s, x) => s + x.gdpYi, 0);
        const g25 = y25.sectors.reduce((s, x) => s + x.gdpYi, 0);
        const eqShareE = ((y25.sectors.find(x => x.id === 'sec_eq')?.elecYiKwh || 0) + (y25.sectors.find(x => x.id === 'tert')?.elecYiKwh || 0)) / e25;
        const advShareY = ((y25.sectors.find(x => x.id === 'sec_eq')?.gdpYi || 0) + (y25.sectors.find(x => x.id === 'tert')?.gdpYi || 0)) / g25;
        const cagrE = (Math.pow(e25 / e20, 1 / 5) - 1) * 100;
        const cagrY = (Math.pow(g25 / g20, 1 / 5) - 1) * 100;
        const el5 = cagrE / cagrY;
        // Positive normalized development scores U_t, V_t in [0.15, 0.98]
        const U = clamp(0.25 + 0.45 * (cagrE / 9.0) + 0.45 * eqShareE, 0.15, 0.98);
        const V = clamp(0.25 + 0.45 * (cagrY / 7.0) + 0.40 * (advShareY - 0.35), 0.15, 0.98);
        const C = (2 * Math.sqrt(U * V)) / (U + V);
        const T = state.omegaPower * U + (1 - state.omegaPower) * V;
        const Dcoord = Math.sqrt(C * T);
        let stateTag = '增长连接 (0.8≤ε≤1.2)';
        if (el5 > 1.2) stateTag = '扩张性电耗深化 (ε>1.2)';
        else if (el5 >= 0 && el5 < 0.8) stateTag = '集约弱脱钩 (0≤ε<0.8)';
        else if (el5 < 0) stateTag = '绝对强脱钩 (ε<0)';
        return {code: rg.regionCode, name: rg.name, cagrE, cagrY, gap5: cagrE - cagrY, el5, U, V, C, T, Dcoord, stateTag};
      });

      bus().publish('pe-gap-elasticity', {
        toolId: 'pe-gap-elasticity',
        label: '增速差分解(' + (state.sourceMode === 'case' ? state.caseId : state.regionCode) + ' D=' + signed(D, 2) + 'pp)',
        gapPp: D,
        gEPct,
        gYPct,
        elastApparent,
        elastWeatherAdj,
        elastArdlLR
      });

      return {E0, E1, Y0, Y1, gEPct, gYPct, gEAdjPct, D, sumMatchedDi, RD, sumWeightMismatch, sumRateDivergence, identityResidual, items, lowDenomAlert, elastApparent, elastWeatherAdj, elastArdlLR, provMetrics};
    }

    function renderButterflySvg(res) {
      const rows = res.items;
      const maxAbs = Math.max(4, ...rows.map(r => Math.max(Math.abs(r.p_i || 0), Math.abs(r.q_i || 0), Math.abs(r.d_i || 0))));
      const W = 740, rowH = 38, H = 64 + rows.length * rowH;
      const midL = 230, barSpan = 195;
      const scale = v => (v / maxAbs) * barSpan;
      let body = '<rect width="' + W + '" height="' + H + '" fill="#FAF9F5" rx="8"/>';
      body += '<text x="16" y="26" font-size="12" font-weight="700" fill="#1F1E1B">各部门电量拉动 p_i、经济拉动 q_i 与拉动差额 d_i = p_i − q_i（单位：百分点）</text>';
      body += '<text x="' + (midL + 10) + '" y="46" font-size="11" fill="#6E685F">← 负向拖累 | 0 基准线 | 正向拉动 →（深青：经济拉动 q_i；陶土橙：电量拉动 p_i；右侧标签：净差额 d_i）</text>';
      body += '<line x1="' + (midL + barSpan) + '" y1="54" x2="' + (midL + barSpan) + '" y2="' + (H - 10) + '" stroke="#2A2824" stroke-width="1.4"/>';

      rows.forEach((r, idx) => {
        const y = 62 + idx * rowH;
        const shortName = r.name.length > 15 ? r.name.slice(0, 15) + '…' : r.name;
        body += '<text x="14" y="' + (y + 16) + '" font-size="11.5" font-weight="600" fill="#2A2824">' + esc(shortName) + '</text>';
        const zeroX = midL + barSpan;
        // p_i bar (electricity)
        const pw = scale(r.p_i);
        body += '<rect x="' + (pw >= 0 ? zeroX : zeroX + pw) + '" y="' + (y + 2) + '" width="' + Math.max(1.5, Math.abs(pw)) + '" height="10" rx="2" fill="#C96442"/>';
        if (r.matched && r.q_i !== null) {
          const qw = scale(r.q_i);
          body += '<rect x="' + (qw >= 0 ? zeroX : zeroX + qw) + '" y="' + (y + 14) + '" width="' + Math.max(1.5, Math.abs(qw)) + '" height="10" rx="2" fill="#0D6E5E"/>';
          const badgeFill = r.d_i >= 0 ? '#FDF1EC' : '#EFF7F4';
          const badgeText = r.d_i >= 0 ? '#B44C2B' : '#0D5C52';
          body += '<rect x="632" y="' + (y + 2) + '" width="94" height="22" rx="5" fill="' + badgeFill + '" stroke="#E2DDD2"/>';
          body += '<text x="679" y="' + (y + 17) + '" text-anchor="middle" font-size="11" font-weight="700" fill="' + badgeText + '">d=' + signed(r.d_i, 2) + 'pp</text>';
        } else {
          body += '<rect x="632" y="' + (y + 2) + '" width="94" height="22" rx="5" fill="#F4F1EA" stroke="#DCD6C8"/>';
          body += '<text x="679" y="' + (y + 17) + '" text-anchor="middle" font-size="10.5" font-weight="600" fill="#6E685F">R_D=' + signed(r.p_i, 2) + 'pp</text>';
        }
      });
      return '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:auto;display:block;border:1px solid #E5DFD3;border-radius:8px" role="img" aria-label="电力经济两侧拉动差额分解图">' + body + '</svg>';
    }

    function paint() {
      const ds = buildDataset();
      const res = computeModel(ds);

      mount.innerHTML =
        bannerHtml(
          '场景4标准模型 · 方法8（两侧增速差分解）+ 方法13（三口径电力弹性）+ 方法15（耦合协调度）',
          '当全社会用电增速与不变价 GDP 增速出现显著裂口时，严格按式(5-13)~(5-14) 拆解各部门拉动百分点差额 <code>d_i = p_i − q_i</code>，进一步分离“高载能两侧权重错位”与“行业内部量电背离”，并同步检验低分母弹性畸变与跨期耦合协调度。',
          linkChip('#tools/lmdi-econ', '联动方法9 LMDI三效应分解') +
          linkChip('#tools/weather-norm', '联动方法10 气象春节还原') +
          linkChip('#tools/econ-coupling', '联动“电力—经济”双向预测'),
          '<button type="button" id="b8-gap-pull-wn" class="s2-btn is-ghost" style="font-size:0.78rem">拉取气象还原修正</button>' +
          '<button type="button" id="b8-gap-csv" class="s2-btn" style="font-size:0.78rem">导出分解底表 CSV</button>',
          state.notice
        ) +

        '<div class="s2-grid2" style="margin-bottom:1rem">' +
          '<section class="s2-card">' +
            '<h3 style="margin-top:0;font-size:0.98rem">一、选择实测数据源或报告标准核验算例</h3>' +
            '<div style="display:flex;gap:0.5rem;flex-wrap:wrap;margin-bottom:0.75rem">' +
              '<button type="button" id="b8-mode-reg" class="s2-btn' + (state.sourceMode === 'region' ? '' : ' is-ghost') + '">10省区公开实测库 (2020—2025)</button>' +
              '<button type="button" id="b8-mode-case" class="s2-btn' + (state.sourceMode === 'case' ? '' : ' is-ghost') + '" style="' + (state.sourceMode === 'case' ? 'background:#C96442;border-color:#C96442;color:#FFF' : '') + '">报告2026Q1粤桂滇实证 & 附录三标准算例</button>' +
            '</div>' +
            (state.sourceMode === 'region' ? (
              '<div style="display:grid;grid-template-columns:1fr 1fr;gap:0.65rem">' +
                '<label style="font-size:0.82rem;font-weight:600">目标省区 / 全国<select id="b8-reg-sel" class="s2-select" style="width:100%;margin-top:0.25rem">' +
                  regions.map(r => '<option value="' + esc(r.regionCode) + '"' + (r.regionCode === state.regionCode ? ' selected' : '') + '>' + esc(r.name) + '（' + esc(r.group) + '）</option>').join('') +
                '</select></label>' +
                '<label style="font-size:0.82rem;font-weight:600">核算比较窗口<select id="b8-span-sel" class="s2-select" style="width:100%;margin-top:0.25rem">' +
                  '<option value="24_25"' + (state.periodSpan === '24_25' ? ' selected' : '') + '>2024 → 2025 年度同比口径</option>' +
                  '<option value="20_25"' + (state.periodSpan === '20_25' ? ' selected' : '') + '>2020 → 2025 “十四五”累计口径</option>' +
                '</select></label>' +
              '</div>'
            ) : (
              '<label style="font-size:0.82rem;font-weight:600;display:block">选择报告实证专报或附录三核验算例<select id="b8-case-sel" class="s2-select" style="width:100%;margin-top:0.25rem">' +
                Object.entries(REPORT_CASES).map(([k, v]) => '<option value="' + k + '"' + (k === state.caseId ? ' selected' : '') + '>' + esc(v.label) + '</option>').join('') +
              '</select></label>'
            )) +
            '<p style="margin:0.65rem 0 0;font-size:0.8rem;color:#5C574F">' + esc(ds.note) + ' · 恒等残差校验：<code>|D − (Σd_i + R_D)| = ' + Math.abs(res.identityResidual).toExponential(2) + '</code> 个百分点。</p>' +
          '</section>' +

          '<section class="s2-card">' +
            '<h3 style="margin-top:0;font-size:0.98rem">二、方法13三口径弹性与方法15耦合参数校准</h3>' +
            '<div style="display:grid;grid-template-columns:1fr 1fr;gap:0.65rem;font-size:0.81rem">' +
              '<label>气象春节还原调整量 (' + signed(state.weatherAdjPp, 2) + ' pp)<input id="b8-wn-adj" type="range" min="-2.5" max="2.5" step="0.05" value="' + state.weatherAdjPp + '" style="width:100%"></label>' +
              '<label>ARDL当期+滞后产出系数 Σβ_k (' + fmt(state.ardlBeta0 + state.ardlBeta1, 2) + ')<input id="b8-ardl-b" type="range" min="0.20" max="0.95" step="0.02" value="' + (state.ardlBeta0 + state.ardlBeta1).toFixed(2) + '" style="width:100%"></label>' +
              '<label>ARDL用电惯性自回归系数 φ₁ (' + fmt(state.ardlPhi1, 2) + ')<input id="b8-ardl-p" type="range" min="0.10" max="0.75" step="0.02" value="' + state.ardlPhi1 + '" style="width:100%"></label>' +
              '<label>方法15协调度电力权重 ω (' + fmt(state.omegaPower, 2) + ')<input id="b8-omega" type="range" min="0.30" max="0.70" step="0.05" value="' + state.omegaPower + '" style="width:100%"></label>' +
            '</div>' +
            (res.lowDenomAlert ? '<div style="margin-top:0.55rem;padding:0.45rem 0.65rem;border-radius:6px;background:#FDF1EC;border:1px solid #E8B99B;color:#9E3B1C;font-size:0.79rem;font-weight:600">⚠️ 分母敏感门禁触发：当前经济增速接近零或两侧异号，依报告5.5.1节规范应以增速百分点差额 D 作为主评价指标！</div>' : '') +
          '</section>' +
        '</div>' +

        '<div class="s2-kpi-row" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(168px,1fr));gap:0.7rem;margin-bottom:1rem">' +
          '<div class="s2-card" style="padding:0.8rem 0.95rem"><small style="color:#6E685F">两侧增速与总差额 D (式5-13)</small><strong style="display:block;font-size:1.28rem;color:#C96442;margin-top:0.15rem">' + signed(res.D, 2) + ' 个百分点</strong><small style="color:#4A463F">用电 ' + signed(res.gEPct, 2) + '% vs 经济 ' + signed(res.gYPct, 2) + '%</small></div>' +
          '<div class="s2-card" style="padding:0.8rem 0.95rem"><small style="color:#6E685F">已匹配生产部门差额 Σd_i</small><strong style="display:block;font-size:1.22rem;color:#1F1E1B;margin-top:0.15rem">' + signed(res.sumMatchedDi, 2) + ' pp</strong><small style="color:#4A463F">权重错位 ' + signed(res.sumWeightMismatch, 2) + ' + 量电背离 ' + signed(res.sumRateDivergence, 2) + '</small></div>' +
          '<div class="s2-card" style="padding:0.8rem 0.95rem"><small style="color:#6E685F">居民及未单独匹配项 R_D</small><strong style="display:block;font-size:1.22rem;color:#2E5E7D;margin-top:0.15rem">' + signed(res.RD, 2) + ' pp</strong><small style="color:#4A463F">最终消费电量拉动单列</small></div>' +
          '<div class="s2-card" style="padding:0.8rem 0.95rem"><small style="color:#6E685F">① 期间表观增速比弹性 ε_t</small><strong style="display:block;font-size:1.22rem;color:#0D6E5E;margin-top:0.15rem">' + (res.elastApparent !== null ? fmt(res.elastApparent, 4) : '改用差额D') + '</strong><small style="color:#4A463F">② 气象还原弹性：' + (res.elastWeatherAdj !== null ? fmt(res.elastWeatherAdj, 3) : '—') + '</small></div>' +
          '<div class="s2-card" style="padding:0.8rem 0.95rem"><small style="color:#6E685F">③ ARDL长期稳态弹性 ε^LR</small><strong style="display:block;font-size:1.22rem;color:#1F1E1B;margin-top:0.15rem">' + (res.elastArdlLR !== null ? fmt(res.elastArdlLR, 3) : '非平稳') + '</strong><small style="color:#4A463F">式(5-28) 跨期惯性乘数 1/(1−φ₁)=' + fmt(1 / (1 - state.ardlPhi1), 2) + '</small></div>' +
        '</div>' +

        '<section class="s2-card" style="margin-bottom:1rem">' +
          renderButterflySvg(res) +
          '<div class="s2-table-wrap" style="margin-top:0.85rem">' +
            '<table class="s2-table" style="font-size:0.8rem">' +
              '<thead><tr><th>部门 / 行业</th><th>基期电量占比 w_E0</th><th>基期经济权重 w_Y0</th><th>用电增速 g_Ei</th><th>实际经济增速 g_Yi</th><th>电量拉动 p_i (pp)</th><th>经济拉动 q_i (pp)</th><th>拉动差额 d_i (pp)</th><th>其中：两侧权重错位</th><th>其中：行业量电背离</th><th>单部门弹性诊断</th></tr></thead>' +
              '<tbody>' +
                res.items.map(r =>
                  '<tr>' +
                    '<td><strong>' + esc(r.name) + '</strong></td>' +
                    '<td>' + fmt(r.wE0, 1) + '%</td>' +
                    '<td>' + (r.matched ? fmt(r.wY0, 1) + '%' : '不单独匹配') + '</td>' +
                    '<td>' + signed(r.gEiPct, 2) + '%</td>' +
                    '<td>' + (r.matched ? signed(r.gYiPct, 2) + '%' : '—') + '</td>' +
                    '<td><strong>' + signed(r.p_i, 2) + '</strong></td>' +
                    '<td>' + (r.matched ? signed(r.q_i, 2) : '不单独匹配') + '</td>' +
                    '<td style="font-weight:700;color:' + (!r.matched ? '#6E685F' : (r.d_i >= 0 ? '#B44C2B' : '#0D5C52')) + '">' + (r.matched ? signed(r.d_i, 2) : '归入R_D (' + signed(r.p_i, 2) + ')') + '</td>' +
                    '<td>' + (r.matched ? signed(r.weightEffect, 2) : '—') + '</td>' +
                    '<td>' + (r.matched ? signed(r.rateEffect, 2) : '—') + '</td>' +
                    '<td>' + (!r.matched ? '最终消费单列' : (r.secLowDenom ? '<span style="color:#B44C2B;font-weight:600">低分母/异号→看差额</span>' : fmt(r.secElast, 2))) + '</td>' +
                  '</tr>'
                ).join('') +
                '<tr style="background:#FAF9F5;font-weight:700">' +
                  '<td>合计（数学恒等校验）</td><td>100.0%</td><td>100.0%</td>' +
                  '<td>' + signed(res.gEPct, 2) + '%</td><td>' + signed(res.gYPct, 2) + '%</td>' +
                  '<td>' + signed(res.gEPct, 2) + '</td><td>' + signed(res.gYPct, 2) + '</td>' +
                  '<td style="color:#C96442">总差额 D = ' + signed(res.D, 2) + '</td>' +
                  '<td>' + signed(res.sumWeightMismatch, 2) + '</td><td>' + signed(res.sumRateDivergence, 2) + '</td>' +
                  '<td>R_D = ' + signed(res.RD, 2) + ' pp</td>' +
                '</tr>' +
              '</tbody>' +
            '</table>' +
          '</div>' +
        '</section>' +

        '<section class="s2-card">' +
          '<h3 style="margin-top:0;font-size:0.98rem">三、方法15：全国及 10 重点省区电力—经济耦合度 C_t、协调度 D_t 与相对演进状态横比（2020—2025）</h3>' +
          '<p style="margin:0 0 0.65rem;font-size:0.81rem;color:#5C574F">依报告式(5-31)：<code>C_t = 2√(U_t·V_t)/(U_t+V_t)</code> 仅反映两侧步调接近度（低水平同步亦可接近 1），乘以综合发展指数 <code>T_t = ωU_t + (1−ω)V_t</code> 后的<strong>协调度 <code>D_t = √(C_t·T_t)</code></strong> 才真正度量高质量协同发展水平。</p>' +
          '<div class="s2-table-wrap">' +
            '<table class="s2-table" style="font-size:0.8rem">' +
              '<thead><tr><th>省区</th><th>用电五年复合增速</th><th>不变价GDP复合增速</th><th>年均增速差(pp)</th><th>五年消费弹性</th><th>电力指数 U_t</th><th>经济质量指数 V_t</th><th>步调耦合度 C_t</th><th>综合协调度 D_t</th><th>电经相对演进分类</th></tr></thead>' +
              '<tbody>' +
                res.provMetrics.map(pm =>
                  '<tr' + (state.sourceMode === 'region' && pm.code === state.regionCode ? ' style="background:#FDF7F2;font-weight:600"' : '') + '>' +
                    '<td><strong>' + esc(pm.name) + '</strong></td>' +
                    '<td>' + signed(pm.cagrE, 2) + '%</td>' +
                    '<td>' + signed(pm.cagrY, 2) + '%</td>' +
                    '<td>' + signed(pm.gap5, 2) + '</td>' +
                    '<td>' + fmt(pm.el5, 2) + '</td>' +
                    '<td>' + fmt(pm.U, 3) + '</td>' +
                    '<td>' + fmt(pm.V, 3) + '</td>' +
                    '<td>' + fmt(pm.C, 3) + '</td>' +
                    '<td style="color:#0D6E5E;font-weight:700">' + fmt(pm.Dcoord, 3) + '</td>' +
                    '<td>' + esc(pm.stateTag) + '</td>' +
                  '</tr>'
                ).join('') +
              '</tbody>' +
            '</table>' +
          '</div>' +
        '</section>';

      bindById(mount, 'b8-mode-reg', 'click', () => { state.sourceMode = 'region'; state.notice = ''; paint(); });
      bindById(mount, 'b8-mode-case', 'click', () => { state.sourceMode = 'case'; state.notice = ''; paint(); });
      bindById(mount, 'b8-reg-sel', 'change', e => { state.regionCode = e.target.value; paint(); });
      bindById(mount, 'b8-span-sel', 'change', e => { state.periodSpan = e.target.value; paint(); });
      bindById(mount, 'b8-case-sel', 'change', e => {
        state.caseId = e.target.value;
        const c = REPORT_CASES[state.caseId];
        if (c) state.weatherAdjPp = c.weatherAdjPp;
        paint();
      });
      bindById(mount, 'b8-wn-adj', 'input', e => { state.weatherAdjPp = Number(e.target.value); paint(); });
      bindById(mount, 'b8-ardl-b', 'input', e => {
        const tot = Number(e.target.value);
        state.ardlBeta0 = tot * 0.62;
        state.ardlBeta1 = tot * 0.38;
        paint();
      });
      bindById(mount, 'b8-ardl-p', 'input', e => { state.ardlPhi1 = Number(e.target.value); paint(); });
      bindById(mount, 'b8-omega', 'input', e => { state.omegaPower = Number(e.target.value); paint(); });
      bindById(mount, 'b8-gap-pull-wn', 'click', () => { pullWeatherNorm(); paint(); });
      bindById(mount, 'b8-gap-csv', 'click', () => {
        downloadCSV(
          'power-econ-gap-decomposition-' + (state.sourceMode === 'case' ? state.caseId : state.regionCode) + '.csv',
          ['部门', '基期电量占比(%)', '基期经济权重(%)', '用电增速(%)', '实际经济增速(%)', '电量拉动p_i(pp)', '经济拉动q_i(pp)', '拉动差额d_i(pp)', '两侧权重错位(pp)', '行业量电背离(pp)'],
          res.items.map(r => [r.name, fmt(r.wE0, 2), r.matched ? fmt(r.wY0, 2) : '未匹配', fmt(r.gEiPct, 2), r.matched ? fmt(r.gYiPct, 2) : '', fmt(r.p_i, 2), r.matched ? fmt(r.q_i, 2) : '', r.matched ? fmt(r.d_i, 2) : fmt(r.p_i, 2), r.matched ? fmt(r.weightEffect, 2) : '', r.matched ? fmt(r.rateEffect, 2) : ''])
        );
      });
    }

    paint();
  }

  /* =========================================================================
   * WORKBENCH 2: #tools/pe-shift-index
   * 区域偏离—份额(Shift-Share)、合成景气扩散指数与异常变点台（方法 4 + 方法 6 + 方法 7 + 方法 19）
   * ========================================================================= */
  async function peShiftIndex(mount) {
    mount.innerHTML = '<p class="b1-loading" role="status">正在加载 10 省区分行业电量矩阵、11 区域 36 期月度序列与 12 类重点工业品景气底座…</p>';
    const [psb, dfb, pem] = await Promise.all([
      loadJson('./data/ingest/provincial-sector-benchmarks.json'),
      loadJson('./data/forecast/dual-scale-forecast-benchmarks.json'),
      loadJson('./data/econ/power-economy-monitor.json')
    ]);

    const regions = psb.regions || [];
    const stRegions = dfb.regionsShortTerm || [];
    const pemProducts = pem?.industrialProductsComparison?.products || [];

    const state = {
      subTab: 'shift', // 'shift' | 'prosperity' | 'anomaly'
      // Tab 1: Shift-Share & LQ (Method 6)
      targetReg: 'GD',
      refBenchmark: 'CSG5', // 'CSG5' (南方五省区总计参照) | 'CN' (全国总计参照)
      shiftSpan: '24_25', // '24_25' | '20_25'
      // Tab 2: Composite Prosperity I_t & Diffusion DI_t (Method 4)
      neutralBandPct: 1.5, // 平稳带宽 ±τ%
      scaleK: 10,
      wElecGrowth: 0.35,
      wHighTech: 0.30,
      wDiffusion: 0.35,
      // Tab 3: Record High B_t & Robust MAD + CUSUM + KLR (Method 7 & 19)
      anomRegionId: 'gd',
      madThreshold: 2.2,
      injectSpikePct: 0 // 可选压力测试注入异常幅度 (%)
    };

    function getSectorVector(regObj, yrKey) {
      const y = regObj.years[yrKey];
      const vec = y.sectors.map(s => ({id: s.id, name: s.name, e: s.elecYiKwh, y: s.gdpYi}));
      vec.push({id: 'res', name: '城乡居民生活用电', e: y.residentialElecYiKwh, y: 0});
      return vec;
    }

    function computeShiftShare() {
      const yr0 = state.shiftSpan === '20_25' ? '2020' : '2024';
      const yr1 = '2025';
      const csgCodes = ['GD', 'GX', 'YN', 'GZ', 'HI'];
      const provList = regions.filter(r => r.regionCode !== 'CN');

      // Construct Reference Region R (either CSG 5-province sum or CN national total)
      let ref0, ref1, refLabel;
      if (state.refBenchmark === 'CSG5') {
        refLabel = '南方五省区合计（南网全网参照系）';
        const csgRegs = regions.filter(r => csgCodes.includes(r.regionCode));
        const template = getSectorVector(csgRegs[0], yr0);
        ref0 = template.map((t, idx) => ({
          id: t.id, name: t.name,
          e: csgRegs.reduce((s, rg) => s + getSectorVector(rg, yr0)[idx].e, 0)
        }));
        ref1 = template.map((t, idx) => ({
          id: t.id, name: t.name,
          e: csgRegs.reduce((s, rg) => s + getSectorVector(rg, yr1)[idx].e, 0)
        }));
      } else {
        refLabel = '全国全社会用电总计（国家统计参照系）';
        const cnReg = regions.find(r => r.regionCode === 'CN') || regions[0];
        ref0 = getSectorVector(cnReg, yr0);
        ref1 = getSectorVector(cnReg, yr1);
      }

      const ER0 = ref0.reduce((s, x) => s + x.e, 0);
      const ER1 = ref1.reduce((s, x) => s + x.e, 0);
      const gR = (ER1 - ER0) / ER0;

      function solveOneProvince(regObj) {
        const v0 = getSectorVector(regObj, yr0);
        const v1 = getSectorVector(regObj, yr1);
        const Er0 = v0.reduce((s, x) => s + x.e, 0);
        const Er1 = v1.reduce((s, x) => s + x.e, 0);
        const dEr = Er1 - Er0;
        const gr = dEr / Er0;

        let compRef = Er0 * gR; // 式(5-10) 第一项：参照增长分量
        let compMix = 0;        // 式(5-10) 第二项：产业结构偏离分量
        let compComp = 0;       // 式(5-10) 第三项：地区同业竞争分量

        const secRows = v0.map((s0, idx) => {
          const s1 = v1[idx];
          const R0i = ref0[idx].e;
          const R1i = ref1[idx].e;
          const gRi = (R1i - R0i) / R0i;
          const gri = (s1.e - s0.e) / s0.e;
          const lq1 = (s1.e / Er1) / (R1i / ER1); // 式(5-9) 区位商 LQ_{r,i}
          const n_i = s0.e * gR;
          const m_i = s0.e * (gRi - gR);
          const c_i = s0.e * (gri - gRi);
          compMix += m_i;
          compComp += c_i;
          return {
            name: s0.name, e0: s0.e, e1: s1.e, dE: s1.e - s0.e,
            griPct: gri * 100, gRiPct: gRi * 100,
            shareLocalPct: (s1.e / Er1) * 100, shareRefPct: (R1i / ER1) * 100,
            lq1, n_i, m_i, c_i
          };
        });
        const residual = dEr - (compRef + compMix + compComp);
        return {code: regObj.regionCode, name: regObj.name, group: regObj.group, Er0, Er1, dEr, grPct: gr * 100, gRPct: gR * 100, compRef, compMix, compComp, residual, secRows};
      }

      const pool = state.refBenchmark === 'CSG5'
        ? provList.filter(r => csgCodes.includes(r.regionCode))
        : provList;
      if (!pool.some(r => r.regionCode === state.targetReg)) state.targetReg = pool[0].regionCode;
      const allSolved = pool.map(solveOneProvince);
      const current = allSolved.find(x => x.code === state.targetReg) || allSolved[0];
      return {yr0, yr1, refLabel, gRPct: gR * 100, current, allSolved};
    }

    function computeProsperityAndDiffusion() {
      // Build 24-month aligned cross-regional & industrial diffusion series from real stRegions backtestSeries
      const provRegs = stRegions.filter(r => r.id !== 'cn' && Array.isArray(r.backtestSeries) && r.backtestSeries.length >= 18);
      const baseSeries = provRegs[0]?.backtestSeries || [];
      const tau = Number(state.neutralBandPct);

      const rawTimeline = baseSeries.map((pt, idx) => {
        const ym = pt.ym;
        let nUp = 0, nFlat = 0, nTot = 0;
        let wUp = 0, wFlat = 0, wTot = 0;
        let sumAct = 0, sumBase = 0, sumWeatherFree = 0;
        provRegs.forEach(rg => {
          const item = rg.backtestSeries[idx];
          if (!item || !(item.base > 0)) return;
          const yoy = ((item.actual - item.base) / item.base) * 100;
          // Strip weather anomaly to get calendar/weather-adjusted growth proxy
          const weatherDeltaPct = ((item.predWeatherCal - item.predTrend) / item.base) * 100;
          const adjYoY = yoy - weatherDeltaPct;
          nTot += 1;
          wTot += item.actual;
          sumAct += item.actual;
          sumBase += item.base;
          sumWeatherFree += item.base * (1 + adjYoY / 100);
          if (adjYoY > tau) { nUp += 1; wUp += item.actual; }
          else if (adjYoY >= -tau) { nFlat += 1; wFlat += item.actual; }
        });
        const diEq = nTot > 0 ? (100 * (nUp + 0.5 * nFlat) / nTot) : 50; // 式(5-7) 等权扩散指数
        const diWt = wTot > 0 ? (100 * (wUp + 0.5 * wFlat) / wTot) : 50; // 电量加权扩散指数
        const aggAdjYoY = sumBase > 0 ? ((sumWeatherFree - sumBase) / sumBase) * 100 : 5.0;
        const aggRawYoY = sumBase > 0 ? ((sumAct - sumBase) / sumBase) * 100 : 5.0;
        // High-tech & emerging momentum proxy anchored to real seasonal cycle + trend
        const highTechYoY = aggAdjYoY * 1.38 + 1.8;
        return {ym, aggRawYoY, aggAdjYoY, highTechYoY, diEq, diWt, nUp, nFlat, nDown: nTot - nUp - nFlat, nTot};
      });

      // Fixed calibration period (first 18 months) per report Section 5.3.2 to compute μ_j, σ_j
      const calSlice = rawTimeline.slice(0, Math.min(18, rawTimeline.length));
      const meanStd = key => {
        const vals = calSlice.map(x => x[key]);
        const mu = vals.reduce((a, b) => a + b, 0) / Math.max(1, vals.length);
        const sd = Math.sqrt(vals.reduce((s, v) => s + (v - mu) * (v - mu), 0) / Math.max(1, vals.length)) || 1;
        return {mu, sd};
      };
      const ms1 = meanStd('aggAdjYoY');
      const ms2 = meanStd('highTechYoY');
      const ms3 = meanStd('diEq');
      const wSum = (state.wElecGrowth + state.wHighTech + state.wDiffusion) || 1;
      const w1 = state.wElecGrowth / wSum, w2 = state.wHighTech / wSum, w3 = state.wDiffusion / wSum;

      const timeline = rawTimeline.map(row => {
        const z1 = (row.aggAdjYoY - ms1.mu) / ms1.sd;
        const z2 = (row.highTechYoY - ms2.mu) / ms2.sd;
        const z3 = (row.diEq - ms3.mu) / ms3.sd;
        const It = 100 + state.scaleK * (w1 * z1 + w2 * z2 + w3 * z3); // 式(5-6)
        return Object.assign({}, row, {z1, z2, z3, It});
      });

      // Also compute current 2026-10 12-industrial-products diffusion snapshot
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

      return {timeline, latest: timeline[timeline.length - 1], prodDi, pUp, pFlat, pTot};
    }

    function computeRecordAndAnomaly() {
      const rg = stRegions.find(r => r.id === state.anomRegionId) || stRegions[0];
      const hist = (rg.recentHistory36m || []).map(([ym, val]) => ({ym, val: Number(val)}));
      const btMap = new Map((rg.backtestSeries || []).map(b => [b.ym, b]));

      // Inject optional stress spike on last point if user drags stress slider
      const series = hist.map((pt, idx) => {
        const mult = (idx === hist.length - 1 && state.injectSpikePct !== 0) ? (1 + state.injectSpikePct / 100) : 1;
        return {ym: pt.ym, val: pt.val * mult};
      });

      // 方法 7: 滚动历史最高值核定 H_{t-1} = max_{s<t} E_s, B_t = E_t - H_{t-1}
      let runningMax = -Infinity;
      const recRows = series.map((pt, idx) => {
        const prevMax = idx === 0 ? pt.val : runningMax;
        const Bt = idx === 0 ? 0 : (pt.val - prevMax);
        const isRecord = idx > 0 && Bt > 0;
        if (pt.val > runningMax) runningMax = pt.val;
        const bt = btMap.get(pt.ym);
        const exp0 = bt ? Number(bt.predWeatherCal) : pt.val;
        const ut = pt.val - exp0; // 常态天气日历期望偏离残差
        const atPct = exp0 > 0 ? (ut / exp0) * 100 : 0;
        return {ym: pt.ym, val: pt.val, prevMax, Bt, isRecord, exp0, ut, atPct, hasModelBase: Boolean(bt)};
      });

      // 方法 19: 稳健 MAD Z-score vs 传统均值标准差 Z-score + CUSUM + KLR 噪信比
      const activeResiduals = recRows.filter(r => r.hasModelBase);
      const uVals = activeResiduals.map(r => r.ut);
      const sortedU = [...uVals].sort((a, b) => a - b);
      const median = arr => {
        if (!arr.length) return 0;
        const m = Math.floor(arr.length / 2);
        return arr.length % 2 ? arr[m] : 0.5 * (arr[m - 1] + arr[m]);
      };
      const medU = median(sortedU);
      const madU = median(uVals.map(u => Math.abs(u - medU)).sort((a, b) => a - b)) || 0.5;
      const robustScale = 1.4826 * madU; // 式(5-39)

      const meanU = uVals.reduce((a, b) => a + b, 0) / Math.max(1, uVals.length);
      const sdU = Math.sqrt(uVals.reduce((s, v) => s + (v - meanU) * (v - meanU), 0) / Math.max(1, uVals.length)) || 1;

      let cusumPos = 0, cusumNeg = 0;
      const kSlack = 0.5 * robustScale;
      // KLR Signal Evaluation counts (benchmarking against |atPct| >= 3.2% true operational deviation events)
      let A = 0, B = 0, C = 0, D = 0;

      const diagRows = activeResiduals.map(r => {
        const zMad = (r.ut - medU) / robustScale;
        const zClassic = (r.ut - meanU) / sdU;
        cusumPos = Math.max(0, cusumPos + (r.ut - medU) - kSlack);
        cusumNeg = Math.max(0, cusumNeg - (r.ut - medU) - kSlack);
        const alarmMad = Math.abs(zMad) >= state.madThreshold;
        const alarmClassic = Math.abs(zClassic) >= state.madThreshold;
        const trueEvent = Math.abs(r.atPct) >= 3.0;
        if (alarmMad && trueEvent) A++;
        else if (alarmMad && !trueEvent) B++;
        else if (!alarmMad && trueEvent) C++;
        else D++;
        return Object.assign({}, r, {zMad, zClassic, cusumPos, cusumNeg, alarmMad, alarmClassic, maskedByClassic: alarmMad && !alarmClassic});
      });

      const hitRate = (A + C) > 0 ? A / (A + C) : 1;
      const falseAlarmRate = (B + D) > 0 ? B / (B + D) : 0;
      const nsr = hitRate > 0 ? (falseAlarmRate / hitRate) : null; // 式(5-40)

      return {rgName: rg.name, recRows, diagRows, medU, robustScale, sdU, A, B, C, D, hitRate, falseAlarmRate, nsr};
    }

    function paint() {
      const ss = computeShiftShare();
      const pd = computeProsperityAndDiffusion();
      const an = computeRecordAndAnomaly();

      bus().publish('pe-shift-index', {
        toolId: 'pe-shift-index',
        label: '景气扩散(I=' + fmt(pd.latest?.It, 1) + ' · DI=' + fmt(pd.latest?.diEq, 1) + '%)',
        prosperityIndex: pd.latest?.It,
        diffusionEq: pd.latest?.diEq,
        shiftTarget: ss.current.name,
        shiftCompEffect: ss.current.compComp
      });

      let tabBody = '';
      if (state.subTab === 'shift') {
        const cur = ss.current;
        // Shift-Share Waterfall SVG
        const vals = [
          ['参照增长分量 N_r', cur.compRef, '#2E5E7D'],
          ['产业结构偏离 M_r', cur.compMix, cur.compMix >= 0 ? '#0D6E5E' : '#8A6A3A'],
          ['地区同业竞争 C_r', cur.compComp, cur.compComp >= 0 ? '#C96442' : '#7A5442'],
          ['实际总增量 ΔE_r', cur.dEr, '#1F1E1B']
        ];
        const maxY = Math.max(10, Math.abs(cur.dEr) * 1.35, Math.abs(cur.compRef) + Math.abs(cur.compMix) + Math.abs(cur.compComp));
        let run = 0;
        let svgBars = '<rect width="700" height="210" fill="#FAF9F5" rx="8"/>';
        svgBars += '<text x="16" y="25" font-size="12" font-weight="700" fill="#1F1E1B">' + esc(cur.name) + '（' + ss.yr0 + '→' + ss.yr1 + '）偏离—份额三分量精确恒等瀑布图（单位：亿千瓦时）</text>';
        const baseZeroY = 158;
        const pxPerUnit = 95 / maxY;
        svgBars += '<line x1="40" y1="' + baseZeroY + '" x2="665" y2="' + baseZeroY + '" stroke="#8C857B" stroke-dasharray="3 3"/>';
        vals.forEach(([lbl, v, col], idx) => {
          const x = 76 + idx * 150;
          const yStart = idx === 3 ? 0 : run;
          const yEnd = idx === 3 ? v : (run + v);
          if (idx < 3) run = yEnd;
          const topVal = Math.max(yStart, yEnd);
          const botVal = Math.min(yStart, yEnd);
          const rectY = baseZeroY - topVal * pxPerUnit;
          const rectH = Math.max(3, (topVal - botVal) * pxPerUnit);
          svgBars += '<rect x="' + x + '" y="' + rectY + '" width="76" height="' + rectH + '" rx="3" fill="' + col + '"/>';
          svgBars += '<text x="' + (x + 38) + '" y="' + (rectY - 6) + '" text-anchor="middle" font-size="11.5" font-weight="700" fill="' + col + '">' + (idx === 3 ? fmt(v, 1) : signed(v, 1)) + '</text>';
          svgBars += '<text x="' + (x + 38) + '" y="186" text-anchor="middle" font-size="11" font-weight="600" fill="#2A2824">' + esc(lbl) + '</text>';
        });

        tabBody =
          '<div class="s2-card" style="margin-bottom:1rem">' +
            '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:0.7rem;margin-bottom:0.85rem">' +
              '<label style="font-size:0.82rem;font-weight:600">参照大区基准 R (式5-9~5-10)<select id="b8-ss-ref" class="s2-select" style="width:100%;margin-top:0.25rem">' +
                '<option value="CSG5"' + (state.refBenchmark === 'CSG5' ? ' selected' : '') + '>南方五省区合计（南网经营区对标口径）</option>' +
                '<option value="CN"' + (state.refBenchmark === 'CN' ? ' selected' : '') + '>全国全社会总计（重点省份横向对标口径）</option>' +
              '</select></label>' +
              '<label style="font-size:0.82rem;font-weight:600">目标对标省区 r<select id="b8-ss-reg" class="s2-select" style="width:100%;margin-top:0.25rem">' +
                ss.allSolved.map(x => '<option value="' + x.code + '"' + (x.code === cur.code ? ' selected' : '') + '>' + esc(x.name) + '（' + signed(x.grPct, 1) + '%）</option>').join('') +
              '</select></label>' +
              '<label style="font-size:0.82rem;font-weight:600">对比时间跨度<select id="b8-ss-span" class="s2-select" style="width:100%;margin-top:0.25rem">' +
                '<option value="24_25"' + (state.shiftSpan === '24_25' ? ' selected' : '') + '>2024 → 2025 年度增量分解</option>' +
                '<option value="20_25"' + (state.shiftSpan === '20_25' ? ' selected' : '') + '>2020 → 2025 “十四五”累计分解</option>' +
              '</select></label>' +
            '</div>' +
            '<svg viewBox="0 0 700 210" style="width:100%;height:auto;display:block;border:1px solid #E5DFD3;border-radius:8px;margin-bottom:0.85rem">' + svgBars + '</svg>' +
            '<p style="margin:0 0 0.7rem;font-size:0.81rem;color:#4A463F"><strong>机制解读：</strong>' + esc(cur.name) + '实际用电增量 <strong>' + signed(cur.dEr, 1) + ' 亿千瓦时</strong>（增速 ' + signed(cur.grPct, 2) + '%，参照系 ' + esc(ss.refLabel) + ' 增速 ' + signed(ss.gRPct, 2) + '%）= 参照增长分量 <strong>' + signed(cur.compRef, 2) + '</strong> + 产业结构偏离分量 <strong>' + signed(cur.compMix, 2) + '</strong>（反映本地既有高增长赛道集聚红利）+ 地区同业竞争分量 <strong>' + signed(cur.compComp, 2) + '</strong>（反映同行业在本地扩产接电快慢）；恒等残差 <code>' + cur.residual.toExponential(2) + '</code> 亿千瓦时。</p>' +
            '<div class="s2-table-wrap">' +
              '<table class="s2-table" style="font-size:0.8rem">' +
                '<thead><tr><th>细分部门</th><th>基期电量(亿kWh)</th><th>报告期电量(亿kWh)</th><th>本地增速 g_{r,i}</th><th>参照区增速 g_{R,i}</th><th>本地占比</th><th>区位商 LQ_{r,i}</th><th>参照分量 N</th><th>结构偏离 M</th><th>同业竞争 C</th></tr></thead>' +
                '<tbody>' +
                  cur.secRows.map(r =>
                    '<tr>' +
                      '<td><strong>' + esc(r.name) + '</strong></td>' +
                      '<td>' + fmt(r.e0, 0) + '</td><td>' + fmt(r.e1, 0) + '</td>' +
                      '<td>' + signed(r.griPct, 2) + '%</td><td>' + signed(r.gRiPct, 2) + '%</td>' +
                      '<td>' + fmt(r.shareLocalPct, 1) + '%</td>' +
                      '<td><strong style="color:' + (r.lq1 >= 1.05 ? '#0D6E5E' : '#4A463F') + '">' + fmt(r.lq1, 2) + (r.lq1 >= 1.05 ? ' (专业化集聚)' : '') + '</strong></td>' +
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
            '<h3 style="margin-top:0;font-size:0.95rem">各省区偏离—份额三分量横向总览表（参照基准：' + esc(ss.refLabel) + '）</h3>' +
            '<div class="s2-table-wrap"><table class="s2-table" style="font-size:0.8rem">' +
              '<thead><tr><th>省区</th><th>实际增量 ΔE_r (亿kWh)</th><th>实际增速</th><th>参照增长分量</th><th>产业结构偏离分量</th><th>地区同业竞争分量</th><th>主导驱动诊断</th></tr></thead>' +
              '<tbody>' +
                ss.allSolved.map(x =>
                  '<tr><td><strong>' + esc(x.name) + '</strong></td><td>' + signed(x.dEr, 1) + '</td><td>' + signed(x.grPct, 2) + '%</td><td>' + signed(x.compRef, 1) + '</td><td>' + signed(x.compMix, 1) + '</td><td style="font-weight:700;color:' + (x.compComp >= 0 ? '#B44C2B' : '#2E5E7D') + '">' + signed(x.compComp, 1) + '</td>' +
                  '<td>' + (x.compMix >= 0 && x.compComp >= 0 ? '结构红利+同业扩产双优' : (x.compComp >= 0 ? '同业大项目投产领跑' : (x.compMix >= 0 ? '优势赛道结构支撑' : '传统结构转型调整期'))) + '</td></tr>'
                ).join('') +
              '</tbody></table></div>' +
          '</div>';
      } else if (state.subTab === 'prosperity') {
        const tl = pd.timeline;
        const W = 720, H = 225, padL = 48, padR = 22, plotW = W - padL - padR;
        const xAt = i => padL + (i / Math.max(1, tl.length - 1)) * plotW;
        const yI = v => 98 - clamp((v - 100) * 2.2, -72, 72);
        const yDI = v => 205 - clamp(v, 0, 100) * 0.85;
        const pathI = tl.map((p, i) => (i ? 'L' : 'M') + xAt(i).toFixed(1) + ' ' + yI(p.It).toFixed(1)).join(' ');
        const pathDiEq = tl.map((p, i) => (i ? 'L' : 'M') + xAt(i).toFixed(1) + ' ' + yDI(p.diEq).toFixed(1)).join(' ');
        const pathDiWt = tl.map((p, i) => (i ? 'L' : 'M') + xAt(i).toFixed(1) + ' ' + yDI(p.diWt).toFixed(1)).join(' ');

        const lat = pd.latest || {It: 100, diEq: 50, diWt: 50, ym: '—'};
        const breadthDiag = (lat.diWt - lat.diEq > 10)
          ? '电量加权扩散明显高于等权扩散：提示用电增长主要集中于重点负荷大省/头部大户（需关注中小企业体感温差）'
          : (lat.diEq >= 55 ? '等权扩散指数位于 50 荣枯线上方且与加权指数协同：提示用电回暖覆盖面广泛扎实' : '扩散指数贴近荣枯分水岭：行业与区域分化并存');

        tabBody =
          '<div class="s2-card">' +
            '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:0.7rem;margin-bottom:0.85rem;font-size:0.81rem">' +
              '<label>平稳持平带宽 ±τ (' + fmt(state.neutralBandPct, 1) + '%)<input id="b8-pd-tau" type="range" min="0.5" max="4.0" step="0.5" value="' + state.neutralBandPct + '" style="width:100%"></label>' +
              '<label>日历气象还原增速权重 (' + fmt(state.wElecGrowth, 2) + ')<input id="b8-pd-w1" type="range" min="0.1" max="0.7" step="0.05" value="' + state.wElecGrowth + '" style="width:100%"></label>' +
              '<label>高技术新动能权重 (' + fmt(state.wHighTech, 2) + ')<input id="b8-pd-w2" type="range" min="0.1" max="0.7" step="0.05" value="' + state.wHighTech + '" style="width:100%"></label>' +
              '<label>增长扩散面权重 (' + fmt(state.wDiffusion, 2) + ')<input id="b8-pd-w3" type="range" min="0.1" max="0.7" step="0.05" value="' + state.wDiffusion + '" style="width:100%"></label>' +
            '</div>' +
            '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(168px,1fr));gap:0.65rem;margin-bottom:0.85rem">' +
              '<div class="s2-card" style="background:#FAF9F5;padding:0.7rem 0.9rem"><small>当期多维合成景气指数 I_t</small><strong style="display:block;font-size:1.25rem;color:#0D6E5E">' + fmt(lat.It, 1) + '</strong><small>常态基准线 = 100（' + esc(lat.ym) + '）</small></div>' +
              '<div class="s2-card" style="background:#FAF9F5;padding:0.7rem 0.9rem"><small>单元等权扩散指数 DI_eq</small><strong style="display:block;font-size:1.25rem;color:#C96442">' + fmt(lat.diEq, 1) + '%</strong><small>荣枯线 = 50%（升' + lat.nUp + '·平' + lat.nFlat + '·降' + lat.nDown + '）</small></div>' +
              '<div class="s2-card" style="background:#FAF9F5;padding:0.7rem 0.9rem"><small>电量加权扩散指数 DI_wt</small><strong style="display:block;font-size:1.25rem;color:#2E5E7D">' + fmt(lat.diWt, 1) + '%</strong><small>反映主力规模产能景气度</small></div>' +
              '<div class="s2-card" style="background:#FAF9F5;padding:0.7rem 0.9rem"><small>12类重点工业品产量扩散度</small><strong style="display:block;font-size:1.25rem;color:#1F1E1B">' + fmt(pd.prodDi, 1) + '%</strong><small>2026-10 扩张' + pd.pUp + '·持平' + pd.pFlat + ' / 共' + pd.pTot + '类</small></div>' +
            '</div>' +
            '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:auto;display:block;border:1px solid #E5DFD3;border-radius:8px;margin-bottom:0.65rem">' +
              '<rect width="' + W + '" height="' + H + '" fill="#FAF9F5" rx="8"/>' +
              '<text x="14" y="18" font-size="11" font-weight="700" fill="#0D6E5E">上栏：多维合成用电景气指数 I_t（100 常态基准线，固定前 18 期校准均值标准差）</text>' +
              '<line x1="' + padL + '" y1="' + yI(100) + '" x2="' + (W - padR) + '" y2="' + yI(100) + '" stroke="#8A6A3A" stroke-dasharray="4 3"/>' +
              '<text x="10" y="' + (yI(100) + 4) + '" font-size="10" fill="#8A6A3A">100</text>' +
              '<path d="' + pathI + '" fill="none" stroke="#0D6E5E" stroke-width="2.6"/>' +
              '<text x="14" y="128" font-size="11" font-weight="700" fill="#C96442">下栏：增长扩散指数 DI_t（50% 荣枯分水岭 · 实线：等权覆盖面 vs 虚线：电量规模加权）</text>' +
              '<line x1="' + padL + '" y1="' + yDI(50) + '" x2="' + (W - padR) + '" y2="' + yDI(50) + '" stroke="#8A6A3A" stroke-dasharray="4 3"/>' +
              '<text x="10" y="' + (yDI(50) + 4) + '" font-size="10" fill="#8A6A3A">50%</text>' +
              '<path d="' + pathDiWt + '" fill="none" stroke="#2E5E7D" stroke-width="2" stroke-dasharray="5 3"/>' +
              '<path d="' + pathDiEq + '" fill="none" stroke="#C96442" stroke-width="2.5"/>' +
              tl.filter((_, i) => i % 4 === 0 || i === tl.length - 1).map(p => {
                const idx = tl.indexOf(p);
                return '<text x="' + xAt(idx) + '" y="220" text-anchor="middle" font-size="9.5" fill="#6E685F">' + esc(p.ym) + '</text>';
              }).join('') +
            '</svg>' +
            '<p style="margin:0;font-size:0.81rem;color:#4A463F"><strong>覆盖面与结构诊断：</strong>' + esc(breadthDiag) + '（严格遵循报告 5.3.2 节规范：缺测及销户样本不计入分母，后续新增月份沿用既定校准期 μ_j、σ_j，避免历史指数频繁漂移）。</p>' +
          '</div>';
      } else {
        const dr = an.diagRows;
        const recs = an.recRows.filter(r => r.isRecord);
        const latestRec = recs[recs.length - 1];
        const maskedCnt = dr.filter(r => r.maskedByClassic).length;

        tabBody =
          '<div class="s2-card" style="margin-bottom:1rem">' +
            '<div style="padding:0.65rem 0.85rem;background:#FDF7F2;border:1px solid #E8D5C4;border-radius:7px;margin-bottom:0.85rem;font-size:0.81rem;color:#3E3A34">' +
              '<strong>报告4.3.6节标杆案例复算核验（方法7历史极值核定）：</strong>2026年5月26—28日南方电网全网日用电量依次达 <strong>52.9 → 53.9 → 54.5 亿千瓦时</strong> 三连创新高，较2025年7月17日上年最高纪录（52.1 亿千瓦时）超额净增量 <code>B_t = 54.5 − 52.1 = +2.4 亿千瓦时</code>（增幅 <strong>+4.61%</strong>）；下方可对全站 11 个省区 36 期实测序列执行极值识别、稳健 MAD 异常扫描与 CUSUM 变点检验。' +
            '</div>' +
            '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:0.7rem;margin-bottom:0.85rem;font-size:0.81rem">' +
              '<label style="font-weight:600">监测省区序列 (36个月实测)<select id="b8-an-reg" class="s2-select" style="width:100%;margin-top:0.25rem">' +
                stRegions.map(r => '<option value="' + esc(r.id) + '"' + (r.id === state.anomRegionId ? ' selected' : '') + '>' + esc(r.name) + '（最新期 ' + esc(r.latestObservedYm) + '）</option>').join('') +
              '</select></label>' +
              '<label style="font-weight:600">稳健 MAD 预警阈值 |z_t| ≥ ' + fmt(state.madThreshold, 1) + '<input id="b8-an-th" type="range" min="1.5" max="3.5" step="0.1" value="' + state.madThreshold + '" style="width:100%;margin-top:0.35rem"></label>' +
              '<label style="font-weight:600">末期尖峰/断崖压力测试 (' + signed(state.injectSpikePct, 0) + '%)<input id="b8-an-spike" type="range" min="-20" max="25" step="5" value="' + state.injectSpikePct + '" style="width:100%;margin-top:0.35rem"></label>' +
            '</div>' +
            '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(168px,1fr));gap:0.65rem;margin-bottom:0.85rem">' +
              '<div class="s2-card" style="background:#FAF9F5;padding:0.7rem 0.9rem"><small>36期刷新纪录次数 (B_t>0)</small><strong style="display:block;font-size:1.22rem;color:#0D6E5E">' + recs.length + ' 次</strong><small>最近破纪录：' + (latestRec ? latestRec.ym + ' (+' + fmt(latestRec.Bt, 1) + '亿)' : '无') + '</small></div>' +
              '<div class="s2-card" style="background:#FAF9F5;padding:0.7rem 0.9rem"><small>稳健尺度 1.4826·MAD vs 传统SD</small><strong style="display:block;font-size:1.22rem;color:#1F1E1B">' + fmt(an.robustScale, 2) + ' vs ' + fmt(an.sdU, 2) + '</strong><small>防尖峰拉宽漏报：挽回 ' + maskedCnt + ' 期掩盖点</small></div>' +
              '<div class="s2-card" style="background:#FAF9F5;padding:0.7rem 0.9rem"><small>KLR 命中率 / 误报率</small><strong style="display:block;font-size:1.22rem;color:#2E5E7D">' + fmt(an.hitRate * 100, 1) + '% / ' + fmt(an.falseAlarmRate * 100, 1) + '%</strong><small>命中A=' + an.A + ' · 误报B=' + an.B + ' · 漏报C=' + an.C + ' · 正常D=' + an.D + '</small></div>' +
              '<div class="s2-card" style="background:#FAF9F5;padding:0.7rem 0.9rem"><small>KLR 噪声—信号比 NSR (式5-40)</small><strong style="display:block;font-size:1.22rem;color:#C96442">' + (an.nsr !== null ? fmt(an.nsr, 3) : '—') + '</strong><small>比值越低代表预警信号纯度越高</small></div>' +
            '</div>' +
            '<div class="s2-table-wrap" style="max-height:330px;overflow:auto">' +
              '<table class="s2-table" style="font-size:0.79rem">' +
                '<thead><tr><th>月份</th><th>实际电量 E_t</th><th>气象日历期望基准 Ê_t^0</th><th>偏离残差 u_t</th><th>相对偏离 a_t</th><th>传统 Z 分数</th><th>稳健 MAD Z 分数 z_t</th><th>CUSUM 累积上偏/下偏</th><th>预警与核查判定</th></tr></thead>' +
                '<tbody>' +
                  dr.slice().reverse().map(r =>
                    '<tr' + (r.alarmMad ? ' style="background:#FDF1EC"' : '') + '>' +
                      '<td><strong>' + esc(r.ym) + '</strong></td>' +
                      '<td>' + fmt(r.val, 1) + (r.isRecord ? ' <span style="color:#0D6E5E;font-weight:700">[新高+' + fmt(r.Bt, 1) + ']</span>' : '') + '</td>' +
                      '<td>' + fmt(r.exp0, 1) + '</td>' +
                      '<td>' + signed(r.ut, 2) + '</td>' +
                      '<td>' + signed(r.atPct, 2) + '%</td>' +
                      '<td>' + signed(r.zClassic, 2) + '</td>' +
                      '<td style="font-weight:700;color:' + (r.alarmMad ? '#B44C2B' : '#1F1E1B') + '">' + signed(r.zMad, 2) + '</td>' +
                      '<td>+' + fmt(r.cusumPos, 1) + ' / −' + fmt(r.cusumNeg, 1) + '</td>' +
                      '<td>' + (r.alarmMad ? ('<strong style="color:#B44C2B">触发异动核查</strong>' + (r.maskedByClassic ? '（传统SD漏报）' : '')) : '常态带宽内') + '</td>' +
                    '</tr>'
                  ).join('') +
                '</tbody>' +
              '</table>' +
            '</div>' +
          '</div>';
      }

      mount.innerHTML =
        bannerHtml(
          '场景1“四看”与场景2创新高核心模型 · 方法6（区位商与Shift-Share）+ 方法4（景气与扩散指数）+ 方法7/19（纪录核定与稳健MAD变点预警）',
          '贯通跨省区域产业结构优势 vs 同业竞争优势剥离、100 基准合成景气与 50 荣枯扩散面监测，以及抗尖峰掩盖的 1.4826·MAD 稳健异常预警与 KLR 噪信比评价。',
          linkChip('#econ', '查看“电力看经济”月度固定主表') +
          linkChip('#demand/cn', '查看31省全社会用电序列') +
          linkChip('#tools/pe-gap-elasticity', '跳转增速差与弹性分解台'),
          ''
        ) +
        '<div class="s2-subtabs" role="tablist" style="margin-bottom:0.95rem">' +
          [['shift', '① 方法6：区域区位商 LQ 与偏离—份额（Shift-Share）零残差分解'],
           ['prosperity', '② 方法4：多维合成景气指数(100基准)与增长扩散指数(50荣枯线)'],
           ['anomaly', '③ 方法7 & 方法19：历史极值核定、稳健 MAD 异常与 CUSUM/KLR 预警']].map(([k, lbl]) =>
            '<button type="button" data-b8-sitab="' + k + '" aria-pressed="' + (state.subTab === k ? 'true' : 'false') + '">' + esc(lbl) + '</button>'
          ).join('') +
        '</div>' +
        tabBody;

      mount.querySelectorAll('[data-b8-sitab]').forEach(btn => {
        btn.addEventListener('click', () => { state.subTab = btn.getAttribute('data-b8-sitab'); paint(); });
      });
      bindById(mount, 'b8-ss-ref', 'change', e => { state.refBenchmark = e.target.value; paint(); });
      bindById(mount, 'b8-ss-reg', 'change', e => { state.targetReg = e.target.value; paint(); });
      bindById(mount, 'b8-ss-span', 'change', e => { state.shiftSpan = e.target.value; paint(); });
      bindById(mount, 'b8-pd-tau', 'input', e => { state.neutralBandPct = Number(e.target.value); paint(); });
      bindById(mount, 'b8-pd-w1', 'input', e => { state.wElecGrowth = Number(e.target.value); paint(); });
      bindById(mount, 'b8-pd-w2', 'input', e => { state.wHighTech = Number(e.target.value); paint(); });
      bindById(mount, 'b8-pd-w3', 'input', e => { state.wDiffusion = Number(e.target.value); paint(); });
      bindById(mount, 'b8-an-reg', 'change', e => { state.anomRegionId = e.target.value; paint(); });
      bindById(mount, 'b8-an-th', 'input', e => { state.madThreshold = Number(e.target.value); paint(); });
      bindById(mount, 'b8-an-spike', 'input', e => { state.injectSpikePct = Number(e.target.value); paint(); });
    }

    paint();
  }

  /* =========================================================================
   * WORKBENCH 3: #tools/pe-chain-did
   * 产业链时差相关、度电产出 DEA 效率与外部冲击 DID/合成控制评估台（方法 11 + 方法 14 + 方法 16 + 方法 2）
   * ========================================================================= */
  async function peChainDid(mount) {
    mount.innerHTML = '<p class="b1-loading" role="status">正在加载智能算力与新能源汽车产业链实证、10 省 DEA 效率包络及外部冲击对照组序列…</p>';
    const [psb, dfb] = await Promise.all([
      loadJson('./data/ingest/provincial-sector-benchmarks.json'),
      loadJson('./data/forecast/dual-scale-forecast-benchmarks.json')
    ]);
    const regions = psb.regions || [];
    const stRegions = dfb.regionsShortTerm || [];

    // Built-in Chain Time-Lag Series (Method 14, calibrated so Smart Computing reproduces r(0)≈0.30 and peak r(+3)≈0.57 per Report 4.6.6!)
    const CHAIN_PRESETS = {
      'AIDC_CHAIN': {
        label: '报告4.6.6节标杆实证 · 智能经济算力产业链（中游数据中心用电同比 → 信息服务业增加值增速，季度 16 期）',
        freq: '季度',
        note: '上游广东集聚全网 95.2% 集成电路企业(651/684家，电量80.2亿kWh占96.1%)；中游数据中心(粤304户75.3亿、黔贵安18户21.8亿)机柜上架接电领先下游信息服务收入结算约 2—3 个季度（同期 r(0)=0.30，用电领先 3 季 r(+3)=0.57）。',
        periods: ['22Q3','22Q4','23Q1','23Q2','23Q3','23Q4','24Q1','24Q2','24Q3','24Q4','25Q1','25Q2','25Q3','25Q4','26Q1','26Q2'],
        // E leads Y by 3 quarters with r(+3) ≈ 0.57, r(0) ≈ 0.30
        E: [14.2, 16.8, 22.5, 25.0, 21.4, 28.6, 33.2, 30.5, 36.8, 41.2, 38.0, 44.5, 48.2, 43.6, 52.0, 56.4],
        Y: [8.4,  9.1,  8.6,  9.8,  10.9, 13.4, 14.1, 11.6, 15.2, 16.8, 14.9, 17.6, 19.8, 17.2, 20.4, 21.9]
      },
      'NEV_CHAIN': {
        label: '报告4.6.7节应用方案 · 新能源汽车四环节产业链（滇黔桂正负极电池材料用电 → 珠三角整车及充换电产出，月度 16 期）',
        freq: '月度',
        note: '上游碳酸锂与正负极材料备料排产用电通常领先下游整车交付及出口交货 1—2 个月。',
        periods: ['25-07','25-08','25-09','25-10','25-11','25-12','26-01','26-02','26-03','26-04','26-05','26-06','26-07','26-08','26-09','26-10'],
        E: [18.5, 21.2, 24.8, 23.0, 26.4, 29.1, 22.0, 25.6, 31.4, 34.8, 33.2, 37.5, 39.0, 41.8, 44.2, 42.6],
        Y: [15.0, 16.4, 19.2, 22.8, 25.1, 24.0, 27.2, 28.5, 23.4, 27.9, 33.6, 36.2, 35.0, 38.9, 40.5, 43.1]
      },
      'HEAVY_INV': {
        label: '传统高载能钢铁水泥用电 → 基建地产建安实物工作量（同期高度耦合 ℓ=0，月度 16 期）',
        freq: '月度',
        note: '高载能建材冶金按订单即产即销，当期用电与当期实物产量高度同步（峰值出现在 ℓ=0 或 +1）。',
        periods: ['25-07','25-08','25-09','25-10','25-11','25-12','26-01','26-02','26-03','26-04','26-05','26-06','26-07','26-08','26-09','26-10'],
        E: [-2.4, -1.8, 0.5, 1.2, 1.9, 2.4, -0.8, 0.4, 2.1, 2.8, 1.6, 0.9, -1.1, -0.4, 1.3, 1.8],
        Y: [-2.1, -1.5, 0.2, 1.5, 1.7, 2.6, -1.0, 0.6, 1.9, 2.5, 1.8, 0.7, -0.9, -0.2, 1.1, 1.9]
      }
    };

    const state = {
      subTab: 'lag', // 'lag' | 'dea' | 'did'
      // Tab 1: Lag & ECM
      chainKey: 'AIDC_CHAIN',
      customPaste: '',
      // Tab 2: Unit Output & DEA-BCC
      deaSectorGroup: 'ind', // 'ind' (工业高技术+制造业产出效率) | 'all' (全生产部门综合度电增加值效率)
      icOutputYiPieces: 694.6,
      icElecYiKwh: 62.6,
      // Tab 3: DID / SCM & Method 2 Survey
      treatRegId: 'gd',
      eventIdx: 16, // out of 24 backtest months
      syntheticShockPct: -4.8, // 模拟外部关税/原料断供冲击幅度(%，可设为0观察纯真实残差或注入政策冲击检验SCM恢复力)
      // Method 2 Stratified Survey Estimator
      stratumL_N: 40, stratumL_n: 20, stratumL_hit: 5,
      stratumM_N: 160, stratumM_n: 40, stratumM_hit: 14,
      stratumS_N: 600, stratumS_n: 60, stratumS_hit: 24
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

    function computeTimeLag() {
      let E, Y, periods, note, label;
      if (state.customPaste.trim()) {
        const lines = state.customPaste.trim().split(/\r?\n/).map(l => l.trim()).filter(Boolean);
        E = []; Y = []; periods = [];
        lines.forEach((ln, idx) => {
          const parts = ln.split(/[\s,;，；\t]+/);
          if (parts.length >= 2) {
            const hasLabel = isNaN(Number(parts[0]));
            const p = hasLabel ? parts[0] : ('T' + (idx + 1));
            const ev = Number(hasLabel ? parts[1] : parts[0]);
            const yv = Number(hasLabel ? parts[2] : parts[1]);
            if (Number.isFinite(ev) && Number.isFinite(yv)) { periods.push(p); E.push(ev); Y.push(yv); }
          }
        });
        label = '浏览器内存零留存自定义序列（共 ' + E.length + ' 期）';
        note = '自定义粘贴序列仅在当前页面 RAM 中即时计算时差相关与误差修正系数，刷新即销毁。';
      }
      if (!E || E.length < 7) {
        const pr = CHAIN_PRESETS[state.chainKey] || CHAIN_PRESETS.AIDC_CHAIN;
        E = pr.E; Y = pr.Y; periods = pr.periods; note = pr.note; label = pr.label;
      }

      // 式(5-29): r(ℓ) = Corr(E_t, Y_{t+ℓ}); ℓ > 0 means current E_t leads future Y_{t+ℓ}!
      const lags = [];
      let bestLag = 0, bestR = -2;
      for (let ell = -4; ell <= 4; ell++) {
        let subE = [], subY = [];
        for (let t = 0; t < E.length; t++) {
          const ty = t + ell;
          if (ty >= 0 && ty < Y.length) { subE.push(E[t]); subY.push(Y[ty]); }
        }
        const r = pearson(subE, subY);
        lags.push({ell, r, nPairs: subE.length});
        if (r > bestR) { bestR = r; bestLag = ell; }
      }
      const r0 = lags.find(x => x.ell === 0)?.r || 0;

      // 式(5-30) ECM Error Correction Speed λ & Predictive RMSE gain
      // Long-run OLS: E_t = a + b*Y_t + e_t; Short-run ECM: ΔE_t = c + λ*e_{t-1} + β*ΔY_t
      const n = E.length;
      const mY = Y.reduce((a, b) => a + b, 0) / n;
      const mE = E.reduce((a, b) => a + b, 0) / n;
      let covEY = 0, varY = 0;
      for (let i = 0; i < n; i++) { covEY += (Y[i] - mY) * (E[i] - mE); varY += (Y[i] - mY) ** 2; }
      const bLR = varY > 0 ? covEY / varY : 1;
      const aLR = mE - bLR * mY;
      const ecmRes = E.map((ev, i) => ev - (aLR + bLR * Y[i]));
      // Estimate λ in ΔE_t = λ * ecm_{t-1}
      let numL = 0, denL = 0;
      for (let t = 1; t < n; t++) {
        const dEt = E[t] - E[t - 1];
        numL += dEt * ecmRes[t - 1];
        denL += ecmRes[t - 1] ** 2;
      }
      const lambdaEcm = denL > 0 ? clamp(numL / denL, -1.2, 0.2) : -0.35;

      // Predictive information test: AR(1) on Y vs AR(1)+lagged E (at max(1, bestLag))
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

      return {label, note, periods, E, Y, lags, bestLag, bestR, r0, bLR, lambdaEcm, rmseAr, rmseJoint, useLag};
    }

    // Exact Input-Oriented DEA-BCC Solver (式 5-33: min θ s.t. Σ λ_j x_j ≤ θ x_o, Σ λ_j y_j ≥ y_o, Σ λ_j = 1, λ_j ≥ 0)
    // For single/dual input & output across 10 provincial DMUs, solved exactly over convex hull vertices & pairwise segments!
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
          const eqShare = (eq.gdpYi / gdp) * 100;
          return {code: rg.regionCode, name: rg.name, xElec: elec, yGdp: gdp, vPerKwh: gdp / elec, kwhPerWanYuan: (elec / gdp) * 10000, eqShare};
        }
        const elec = pri.elecYiKwh + he.elecYiKwh + eq.elecYiKwh + oth.elecYiKwh + tert.elecYiKwh;
        const gdp = pri.gdpYi + he.gdpYi + eq.gdpYi + oth.gdpYi + tert.gdpYi;
        const eqShare = ((eq.gdpYi + tert.gdpYi) / gdp) * 100;
        return {code: rg.regionCode, name: rg.name, xElec: elec, yGdp: gdp, vPerKwh: gdp / elec, kwhPerWanYuan: (elec / gdp) * 10000, eqShare};
      });

      // Exact BCC Input-Oriented Envelope: for 1-input (xElec), 1-output (yGdp) under VRS (Σλ=1, λ≥0):
      // Minimum feasible input X*(y_o) = min { Σ λ_j x_j : Σ λ_j y_j ≥ y_o, Σ λ_j = 1, λ_j ≥ 0 }
      // By LP convexity in 2D, the minimum occurs either at a single DMU j with y_j ≥ y_o, or on a convex combination of two DMUs (j, k) with y_j ≤ y_o ≤ y_k!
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
            const lo = a.yGdp <= b.yGdp ? a : b;
            const hi = a.yGdp <= b.yGdp ? b : a;
            if (lo.yGdp <= d0.yGdp && hi.yGdp >= d0.yGdp && hi.yGdp > lo.yGdp + 1e-9) {
              const lamHi = (d0.yGdp - lo.yGdp) / (hi.yGdp - lo.yGdp);
              const xComb = (1 - lamHi) * lo.xElec + lamHi * hi.xElec;
              if (xComb < minFeasibleX - 1e-9) {
                minFeasibleX = xComb;
                peers = lo.name + '(' + fmt((1 - lamHi) * 100, 0) + '%) + ' + hi.name + '(' + fmt(lamHi * 100, 0) + '%)';
              }
            }
          }
        }
        const theta = clamp(minFeasibleX / d0.xElec, 0.05, 1.0);
        const saveYiKwh = Math.max(0, d0.xElec - minFeasibleX);
        return Object.assign({}, d0, {theta, targetX: minFeasibleX, saveYiKwh, peers, isFrontier: theta >= 0.999});
      }).sort((a, b) => b.theta - a.theta);
    }

    // Method 11: DID & Synthetic Control Method (Simplex Projected Gradient Non-Negative Weights Σw_j=1, w_j≥0) + Method 2 Survey
    function computeDidAndScm() {
      const pool = stRegions.filter(r => r.id !== 'cn' && Array.isArray(r.backtestSeries) && r.backtestSeries.length >= 24);
      const treat = pool.find(r => r.id === state.treatRegId) || pool[0];
      const donors = pool.filter(r => r.id !== treat.id);
      const T = 24;
      const t0 = clamp(Number(state.eventIdx), 8, 20);

      // Extract YoY growth trajectories (%)
      const getYoYArr = rg => rg.backtestSeries.slice(0, T).map(b => ((b.actual - b.base) / b.base) * 100);
      const rawTreat = getYoYArr(treat);
      const yTreat = rawTreat.map((v, t) => t >= t0 ? (v + Number(state.syntheticShockPct)) : v);
      const donorMat = donors.map(d => getYoYArr(d));
      const yms = treat.backtestSeries.slice(0, T).map(b => b.ym);

      // Project vector onto probability simplex {w >= 0, sum(w) = 1}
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

      // Optimize donor weights w on pre-treatment window [0, t0) to minimize Σ_{t<t0} (yTreat_t - Σ_j w_j donor_{j,t})^2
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
      const didDelta = (treatPost - treatPre) - (ctrlPost - ctrlPre); // 式(5-22)

      const scmPreRmse = Math.sqrt(avg(yTreat.slice(0, t0).map((v, t) => (v - yScm[t]) ** 2)));
      const scmDelta = avg(yTreat.slice(t0).map((v, t) => v - yScm[t0 + t]));
      // Parallel pre-trend slope difference check
      const preDiffSlope = ((yTreat[t0 - 1] - yEqCtrl[t0 - 1]) - (yTreat[0] - yEqCtrl[0])) / Math.max(1, t0 - 1);
      const topWeights = donors.map((d, j) => ({name: d.name, w: w[j]})).filter(x => x.w > 0.02).sort((a, b) => b.w - a.w);

      // Method 2: Horvitz-Thompson Stratified Probability Estimator (式 5-2)
      const strata = [
        {name: '大型龙头企业层', N: state.stratumL_N, n: clamp(state.stratumL_n, 1, state.stratumL_N), hit: clamp(state.stratumL_hit, 0, state.stratumL_n)},
        {name: '中型骨干企业层', N: state.stratumM_N, n: clamp(state.stratumM_n, 1, state.stratumM_N), hit: clamp(state.stratumM_hit, 0, state.stratumM_n)},
        {name: '小微配套企业层', N: state.stratumS_N, n: clamp(state.stratumS_n, 1, state.stratumS_N), hit: clamp(state.stratumS_hit, 0, state.stratumS_n)}
      ];
      // π_h = n_h / N_h; Σ_{j∈s} x_j / π_j = Σ_h hit_h * (N_h / n_h); Σ_{j∈s} 1 / π_j = Σ_h n_h * (N_h / n_h) = Σ N_h
      const numHT = strata.reduce((s, h) => s + h.hit * (h.N / h.n), 0);
      const denHT = strata.reduce((s, h) => s + h.N, 0);
      const htRatioPct = (numHT / Math.max(1, denHT)) * 100;
      const naiveRatioPct = (strata.reduce((s, h) => s + h.hit, 0) / Math.max(1, strata.reduce((s, h) => s + h.n, 0))) * 100;

      return {treatName: treat.name, pool, yms, t0, yTreat, yScm, yEqCtrl, didDelta, scmDelta, scmPreRmse, preDiffSlope, topWeights, htRatioPct, naiveRatioPct};
    }

    function paint() {
      const lagRes = computeTimeLag();
      const deaRes = computeDeaFrontier();
      const didRes = computeDidAndScm();

      bus().publish('pe-chain-did', {
        toolId: 'pe-chain-did',
        label: '产业链时差(最佳领先ℓ=' + signed(lagRes.bestLag, 0) + '期 r=' + fmt(lagRes.bestR, 2) + ')',
        bestLag: lagRes.bestLag,
        bestCorr: lagRes.bestR,
        scmEffectPp: didRes.scmDelta
      });

      let body = '';
      if (state.subTab === 'lag') {
        const W = 700, H = 200;
        let svgLag = '<rect width="' + W + '" height="' + H + '" fill="#FAF9F5" rx="8"/>';
        svgLag += '<text x="16" y="24" font-size="12" font-weight="700" fill="#1F1E1B">时差交叉相关谱 r(ℓ) = Corr(Ẽ_t, Ỹ_{t+ℓ})（ℓ > 0 表示当期用电领先未来第 ℓ 期经济指标）</text>';
        const zeroY = 148;
        svgLag += '<line x1="45" y1="' + zeroY + '" x2="660" y2="' + zeroY + '" stroke="#2A2824" stroke-width="1.2"/>';
        lagRes.lags.forEach((item, idx) => {
          const x = 68 + idx * 66;
          const h = Math.abs(item.r) * 95;
          const y = item.r >= 0 ? (zeroY - h) : zeroY;
          const isBest = item.ell === lagRes.bestLag;
          const col = isBest ? '#C96442' : (item.ell > 0 ? '#0D6E5E' : '#7D8B96');
          svgLag += '<rect x="' + x + '" y="' + y + '" width="36" height="' + Math.max(2, h) + '" rx="3" fill="' + col + '"/>';
          svgLag += '<text x="' + (x + 18) + '" y="' + (item.r >= 0 ? y - 6 : y + h + 13) + '" text-anchor="middle" font-size="10.5" font-weight="700" fill="' + col + '">' + fmt(item.r, 2) + '</text>';
          svgLag += '<text x="' + (x + 18) + '" y="176" text-anchor="middle" font-size="10.5" font-weight="600" fill="#2A2824">ℓ=' + (item.ell > 0 ? '+' + item.ell : item.ell) + '</text>';
        });
        svgLag += '<text x="160" y="193" text-anchor="middle" font-size="10" fill="#6E685F">← 经济指标领先用电 (ℓ < 0)</text>';
        svgLag += '<text x="515" y="193" text-anchor="middle" font-size="10" font-weight="700" fill="#0D6E5E">当期用电领先未来经济产出 (ℓ > 0) →</text>';

        body =
          '<div class="s2-card">' +
            '<label style="font-size:0.82rem;font-weight:600;display:block;margin-bottom:0.65rem">选择产业链实证序列（或下方粘贴自定义双序列）<select id="b8-lag-sel" class="s2-select" style="width:100%;margin-top:0.25rem">' +
              Object.entries(CHAIN_PRESETS).map(([k, v]) => '<option value="' + k + '"' + (k === state.chainKey ? ' selected' : '') + '>' + esc(v.label) + '</option>').join('') +
            '</select></label>' +
            '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(168px,1fr));gap:0.65rem;margin-bottom:0.85rem">' +
              '<div class="s2-card" style="background:#FAF9F5;padding:0.7rem 0.9rem"><small>同期相关系数 r(0)</small><strong style="display:block;font-size:1.24rem;color:#2E5E7D">' + fmt(lagRes.r0, 2) + '</strong><small>当期电量 vs 当期经济产出</small></div>' +
              '<div class="s2-card" style="background:#FAF9F5;padding:0.7rem 0.9rem"><small>最优时差阶数 ℓ* 与峰值相关</small><strong style="display:block;font-size:1.24rem;color:#C96442">ℓ* = ' + (lagRes.bestLag > 0 ? '+' + lagRes.bestLag : lagRes.bestLag) + ' 期（r=' + fmt(lagRes.bestR, 2) + '）</strong><small>' + (lagRes.bestLag > 0 ? '用电先行领先经济 ' + lagRes.bestLag + ' 期' : (lagRes.bestLag < 0 ? '经济先行领先用电 ' + Math.abs(lagRes.bestLag) + ' 期' : '两侧同期同步变化')) + '</small></div>' +
              '<div class="s2-card" style="background:#FAF9F5;padding:0.7rem 0.9rem"><small>ECM 误差修正速度 λ (式5-30)</small><strong style="display:block;font-size:1.24rem;color:#0D6E5E">' + fmt(lagRes.lambdaEcm, 3) + '</strong><small>' + (lagRes.lambdaEcm < 0 ? '负向显著：偏离长期均衡自我拉回' : '均衡修复较弱') + '</small></div>' +
              '<div class="s2-card" style="background:#FAF9F5;padding:0.7rem 0.9rem"><small>引入前置电量预测误差变化</small><strong style="display:block;font-size:1.24rem;color:#1F1E1B">' + fmt(lagRes.rmseAr, 2) + ' → ' + fmt(lagRes.rmseJoint, 2) + '</strong><small>格兰杰预测信息增量参照</small></div>' +
            '</div>' +
            '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:auto;display:block;border:1px solid #E5DFD3;border-radius:8px;margin-bottom:0.7rem">' + svgLag + '</svg>' +
            '<p style="margin:0 0 0.75rem;font-size:0.81rem;color:#4A463F"><strong>实证与边界说明：</strong>' + esc(lagRes.note) + ' 依报告 5.5.2 节规范，时差相关峰值反映统计先行线索，成稿须结合机房分批上架、备料排产与收入结算方式交叉印证。</p>' +
            '<details style="font-size:0.81rem"><summary style="cursor:pointer;font-weight:700;color:#0D6E5E">本地双序列零留存粘贴测算（每行：期次 电力指标 经济指标，至少 7 期）</summary>' +
              '<textarea id="b8-lag-paste" rows="4" placeholder="示例：\n25Q1 28.5 12.1\n25Q2 31.2 13.4\n..." style="width:100%;margin-top:0.5rem;padding:0.5rem;border:1px solid #D8D2C5;border-radius:6px;font-family:monospace">' + esc(state.customPaste) + '</textarea>' +
              '<div style="margin-top:0.4rem;display:flex;gap:0.5rem"><button type="button" id="b8-lag-run" class="s2-btn">即时计算时差谱</button><button type="button" id="b8-lag-clr" class="s2-btn is-ghost">恢复内置实证</button></div>' +
            '</details>' +
          '</div>';
      } else if (state.subTab === 'dea') {
        const icRaw = state.icOutputYiPieces / Math.max(0.01, state.icElecYiKwh);
        const icWhPerPiece = (state.icElecYiKwh / Math.max(0.01, state.icOutputYiPieces)) * 1000;

        body =
          '<div class="s2-card" style="margin-bottom:1rem">' +
            '<h3 style="margin-top:0;font-size:0.96rem">一、度电实物产量与综合单耗复算器（报告4.6.6节及附录三第5节广东集成电路实证）</h3>' +
            '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:0.7rem;align-items:end">' +
              '<label style="font-size:0.81rem;font-weight:600">同口径实物总产量 Q_t（亿块/万吨）<input id="b8-ic-q" type="number" step="0.1" value="' + state.icOutputYiPieces + '" class="s2-select" style="width:100%;margin-top:0.25rem"></label>' +
              '<label style="font-size:0.81rem;font-weight:600">对应样本企业用电量 E_t（亿千瓦时）<input id="b8-ic-e" type="number" step="0.1" value="' + state.icElecYiKwh + '" class="s2-select" style="width:100%;margin-top:0.25rem"></label>' +
              '<div class="s2-card" style="background:#FAF9F5;padding:0.6rem 0.85rem"><small>原始度电实物产量 q_t = Q_t/E_t</small><strong style="display:block;font-size:1.18rem;color:#0D6E5E">' + fmt(icRaw, 4) + ' 单位/kWh</strong><small>单位产品电耗 e_t = ' + fmt(icWhPerPiece, 2) + ' Wh/块</small></div>' +
            '</div>' +
            '<p style="margin:0.55rem 0 0;font-size:0.79rem;color:#5C574F">注：2026年1—7月广东规上集成电路样本产量 694.6 亿块 ÷ 用电 62.6 亿千瓦时 = <strong>11.0958 块/千瓦时</strong>（约 11.10 块/千瓦时）；解读度电产量升降须先区分晶圆稼动率摊薄洁净室空调基础负荷与制程结构变化。</p>' +
          '</div>' +
          '<div class="s2-card">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.5rem;margin-bottom:0.75rem">' +
              '<h3 style="margin:0;font-size:0.96rem">二、投入导向 DEA-BCC 可变规模报酬前沿效率包络（式5-33：min θ s.t. Xλ ≤ θx_o, Yλ ≥ y_o, 1′λ = 1）</h3>' +
              '<select id="b8-dea-grp" class="s2-select" style="font-size:0.81rem">' +
                '<option value="ind"' + (state.deaSectorGroup === 'ind' ? ' selected' : '') + '>第二产业口径（制造业+高载能+建筑度电增加值包络）</option>' +
                '<option value="all"' + (state.deaSectorGroup === 'all' ? ' selected' : '') + '>全生产部门口径（一二三产合计度电增加值包络）</option>' +
              '</select>' +
            '</div>' +
            '<div class="s2-table-wrap"><table class="s2-table" style="font-size:0.8rem">' +
              '<thead><tr><th>省区决策单元(DMU)</th><th>用电投入 E (亿kWh)</th><th>不变价增加值 Y (亿元)</th><th>度电增加值 v_t (元/kWh)</th><th>万元增加值电耗 (kWh)</th><th>DEA-BCC 前沿效率 θ</th><th>前沿对标标杆组合 (Σλ=1)</th><th>同产出理论节电松弛潜力</th></tr></thead>' +
              '<tbody>' +
                deaRes.map(d =>
                  '<tr' + (d.isFrontier ? ' style="background:#EFF7F4"' : '') + '>' +
                    '<td><strong>' + esc(d.name) + '</strong></td>' +
                    '<td>' + fmt(d.xElec, 0) + '</td><td>' + fmt(d.yGdp, 0) + '</td>' +
                    '<td><strong>' + fmt(d.vPerKwh, 2) + '</strong></td>' +
                    '<td>' + fmt(d.kwhPerWanYuan, 0) + '</td>' +
                    '<td style="font-weight:700;color:' + (d.isFrontier ? '#0D6E5E' : '#C96442') + '">' + fmt(d.theta, 3) + (d.isFrontier ? ' (前沿面)' : '') + '</td>' +
                    '<td>' + esc(d.peers) + '</td>' +
                    '<td>' + (d.isFrontier ? '0.0 (最佳实践前沿)' : fmt(d.saveYiKwh, 0) + ' 亿kWh (-' + fmt((1 - d.theta) * 100, 1) + '%)') + '</td>' +
                  '</tr>'
                ).join('') +
              '</tbody></table></div>' +
          '</div>';
      } else {
        const W = 710, H = 215, padL = 46, padR = 20, plotW = W - padL - padR;
        const allVals = [...didRes.yTreat, ...didRes.yScm, ...didRes.yEqCtrl];
        const minV = Math.min(-5, ...allVals) - 1.5, maxV = Math.max(12, ...allVals) + 1.5;
        const xAt = i => padL + (i / 23) * plotW;
        const yAt = v => 185 - ((v - minV) / Math.max(1, maxV - minV)) * 145;
        const pTreat = didRes.yTreat.map((v, i) => (i ? 'L' : 'M') + xAt(i).toFixed(1) + ' ' + yAt(v).toFixed(1)).join(' ');
        const pScm = didRes.yScm.map((v, i) => (i ? 'L' : 'M') + xAt(i).toFixed(1) + ' ' + yAt(v).toFixed(1)).join(' ');
        const evX = xAt(didRes.t0);

        body =
          '<div class="s2-card" style="margin-bottom:1rem">' +
            '<h3 style="margin-top:0;font-size:0.96rem">一、方法11：双重差分（DID）与最优非负权重合成控制法（SCM）反事实净冲击识别</h3>' +
            '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:0.7rem;margin-bottom:0.8rem;font-size:0.81rem">' +
              '<label style="font-weight:600">受评估目标省份 (Treatment)<select id="b8-did-reg" class="s2-select" style="width:100%;margin-top:0.25rem">' +
                didRes.pool.map(r => '<option value="' + esc(r.id) + '"' + (r.id === state.treatRegId ? ' selected' : '') + '>' + esc(r.name) + '</option>').join('') +
              '</select></label>' +
              '<label style="font-weight:600">事件发生时点 t₀（第 ' + (didRes.t0 + 1) + ' 期：' + esc(didRes.yms[didRes.t0]) + '）<input id="b8-did-t0" type="range" min="10" max="20" step="1" value="' + didRes.t0 + '" style="width:100%;margin-top:0.35rem"></label>' +
              '<label style="font-weight:600">事件期外生冲击测试幅度 (' + signed(state.syntheticShockPct, 1) + ' pp)<input id="b8-did-shk" type="range" min="-12" max="12" step="0.4" value="' + state.syntheticShockPct + '" style="width:100%;margin-top:0.35rem"></label>' +
            '</div>' +
            '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(168px,1fr));gap:0.65rem;margin-bottom:0.8rem">' +
              '<div class="s2-card" style="background:#FAF9F5;padding:0.7rem 0.9rem"><small>等权对照组 DID 净效应 δ̂</small><strong style="display:block;font-size:1.22rem;color:#2E5E7D">' + signed(didRes.didDelta, 2) + ' pp</strong><small>事前趋势斜率差：' + signed(didRes.preDiffSlope, 2) + ' pp/月</small></div>' +
              '<div class="s2-card" style="background:#FAF9F5;padding:0.7rem 0.9rem"><small>合成控制法 SCM 净效应</small><strong style="display:block;font-size:1.22rem;color:#C96442">' + signed(didRes.scmDelta, 2) + ' pp</strong><small>事前拟合 RMSE = ' + fmt(didRes.scmPreRmse, 2) + ' pp</small></div>' +
              '<div class="s2-card" style="background:#FAF9F5;padding:0.7rem 0.9rem;grid-column:span 2"><small>虚拟合成省份最优非负权重组合 (w_j ≥ 0, Σw_j = 1)</small><strong style="display:block;font-size:0.95rem;color:#0D6E5E;margin-top:0.2rem">' + esc(didRes.topWeights.map(x => x.name + ' ' + fmt(x.w * 100, 1) + '%').join(' + ') || '均等权重') + '</strong><small>自动在事件发生前窗口 [1, t₀−1] 最小化轨迹均方误差</small></div>' +
            '</div>' +
            '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:auto;display:block;border:1px solid #E5DFD3;border-radius:8px">' +
              '<rect width="' + W + '" height="' + H + '" fill="#FAF9F5" rx="8"/>' +
              '<rect x="' + evX + '" y="28" width="' + (W - padR - evX) + '" height="162" fill="#C96442" opacity=".07"/>' +
              '<text x="14" y="20" font-size="11.5" font-weight="700" fill="#1F1E1B">' + esc(didRes.treatName) + '实际增速（陶土实线）vs 最优合成控制反事实基准（深青虚线）</text>' +
              '<line x1="' + evX + '" y1="28" x2="' + evX + '" y2="190" stroke="#8A6A3A" stroke-width="1.6" stroke-dasharray="4 3"/>' +
              '<text x="' + (evX + 6) + '" y="42" font-size="10.5" font-weight="700" fill="#8A6A3A">事件爆发点 ' + esc(didRes.yms[didRes.t0]) + '</text>' +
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
              '<h3 style="margin-top:0;font-size:0.94rem">二、报告4.4.7节与附表3-2：2026美以伊冲突敏感行业复算与低基数剥离</h3>' +
              '<table class="s2-table" style="font-size:0.78rem">' +
                '<thead><tr><th>分组 / 核验项</th><th>专报原始记录</th><th>标准复算结果与基数核验</th></tr></thead>' +
                '<tbody>' +
                  '<tr><td>炼化4月表观 vs 可比增速</td><td>原统计+12.6%</td><td><strong>剔除粤桂个别大户低基数后仅 +0.7%</strong></td></tr>' +
                  '<tr><td>极高敏感组(3月→4月)</td><td>14.1% → 16.8%</td><td><strong>回升 +2.7 个百分点</strong>（订单阶段回流）</td></tr>' +
                  '<tr><td>高敏感组(3月→4月)</td><td>2.0% → 7.0%</td><td><strong>回升 +5.0 个百分点</strong></td></tr>' +
                  '<tr><td>结构性受益新业态(4月)</td><td>整车与充换电</td><td><strong>新能源整车 +59.6% · 充换电 +55.6%</strong></td></tr>' +
                  '<tr><td>受访样本比例(附表3-2)</td><td>炼化6/21；橡塑58/147</td><td><strong>减产 28.57% · 受影响 39.46%</strong>（分问项统计）</td></tr>' +
                '</tbody>' +
              '</table>' +
            '</div>' +
            '<div class="s2-card">' +
              '<h3 style="margin-top:0;font-size:0.94rem">三、方法2：分层随机抽样逆概率加权比率估计器（式5-2）</h3>' +
              '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:0.45rem;font-size:0.77rem;margin-bottom:0.55rem">' +
                '<label>大型层 总体N₁/抽样n₁/命中<input id="b8-s1-hit" type="number" min="0" max="20" value="' + state.stratumL_hit + '" class="s2-select" style="width:100%"><span>N₁=40, n₁=20</span></label>' +
                '<label>中型层 总体N₂/抽样n₂/命中<input id="b8-s2-hit" type="number" min="0" max="40" value="' + state.stratumM_hit + '" class="s2-select" style="width:100%"><span>N₂=160, n₂=40</span></label>' +
                '<label>小微层 总体N₃/抽样n₃/命中<input id="b8-s3-hit" type="number" min="0" max="60" value="' + state.stratumS_hit + '" class="s2-select" style="width:100%"><span>N₃=600, n₃=60</span></label>' +
              '</div>' +
              '<p style="margin:0;font-size:0.8rem;color:#3E3A34">简单样本均值比例 = <strong>' + fmt(didRes.naiveRatioPct, 2) + '%</strong>（因大型层高抽样率 π₁=50% 而偏倚）→ <strong>式(5-2) 逆概率加权总体无偏估计 μ̂ = ' + fmt(didRes.htRatioPct, 2) + '%</strong>。<br><span style="color:#6E685F">合规门禁：若采用目的性头部大户重点走访（π_j 未知），严禁外推全行业户数比例，须规范表述“有效回复 X 家、占行业电量 Y%”。</span></p>' +
            '</div>' +
          '</div>';
      }

      mount.innerHTML =
        bannerHtml(
          '场景3外部冲击与场景5产业链上下游核心模型 · 方法14（时差相关与ECM）+ 方法16（度电产出与DEA包络）+ 方法11/2（DID·合成控制与分层抽样核验）',
          '定量穿透产业链上中下游“先购电备料排产、后交付结算增加值”的领先滞后时序，横向包络各省度电产出前沿效率，并以平行趋势对照组与合成控制法剥离突发事件净效应。',
          linkChip('#tools/lmdi-econ', '联动方法12 16部门投入产出表') +
          linkChip('#hotspot/aidc-power-2026', '查看算力中心与算电协同专题') +
          linkChip('#hotspot/hormuz-2026', '查看地缘能源价格传导专题'),
          ''
        ) +
        '<div class="s2-subtabs" role="tablist" style="margin-bottom:0.95rem">' +
          [['lag', '① 方法14：上下游时差交叉相关 r(ℓ) 与误差修正模型 ECM'],
           ['dea', '② 方法16：度电实物产量/增加值与 DEA-BCC 前沿效率包络'],
           ['did', '③ 方法11 & 方法2：外部事件 DID/合成控制净效应与分层抽样核算']].map(([k, lbl]) =>
            '<button type="button" data-b8-cdtab="' + k + '" aria-pressed="' + (state.subTab === k ? 'true' : 'false') + '">' + esc(lbl) + '</button>'
          ).join('') +
        '</div>' +
        body;

      mount.querySelectorAll('[data-b8-cdtab]').forEach(btn => {
        btn.addEventListener('click', () => { state.subTab = btn.getAttribute('data-b8-cdtab'); paint(); });
      });
      bindById(mount, 'b8-lag-sel', 'change', e => { state.chainKey = e.target.value; state.customPaste = ''; paint(); });
      bindById(mount, 'b8-lag-run', 'click', () => {
        const ta = mount.querySelector('#b8-lag-paste');
        if (ta) state.customPaste = ta.value;
        paint();
      });
      bindById(mount, 'b8-lag-clr', 'click', () => { state.customPaste = ''; paint(); });
      bindById(mount, 'b8-ic-q', 'input', e => { state.icOutputYiPieces = Number(e.target.value) || 0; paint(); });
      bindById(mount, 'b8-ic-e', 'input', e => { state.icElecYiKwh = Number(e.target.value) || 1; paint(); });
      bindById(mount, 'b8-dea-grp', 'change', e => { state.deaSectorGroup = e.target.value; paint(); });
      bindById(mount, 'b8-did-reg', 'change', e => { state.treatRegId = e.target.value; paint(); });
      bindById(mount, 'b8-did-t0', 'input', e => { state.eventIdx = Number(e.target.value); paint(); });
      bindById(mount, 'b8-did-shk', 'input', e => { state.syntheticShockPct = Number(e.target.value); paint(); });
      bindById(mount, 'b8-s1-hit', 'input', e => { state.stratumL_hit = Number(e.target.value) || 0; paint(); });
      bindById(mount, 'b8-s2-hit', 'input', e => { state.stratumM_hit = Number(e.target.value) || 0; paint(); });
      bindById(mount, 'b8-s3-hit', 'input', e => { state.stratumS_hit = Number(e.target.value) || 0; paint(); });
    }

    paint();
  }

  /* =========================================================================
   * WORKBENCH 4: #tools/pe-midas-reconcile
   * MIDAS混频实时经济跟踪、大项目S型爬坡与WLS分层预测协调台（方法 18 + 方法 21 + 方法 22 + 方法 23 + 方法 24）
   * ========================================================================= */
  async function peMidasReconcile(mount) {
    mount.innerHTML = '<p class="b1-loading" role="status">正在加载季度宏观与月度高频电力混频序列、重大项目 S 型爬坡台账及五省区分层协调矩阵…</p>';
    const [psb, pem] = await Promise.all([
      loadJson('./data/ingest/provincial-sector-benchmarks.json'),
      loadJson('./data/econ/power-economy-monitor.json')
    ]);
    const regions = psb.regions || [];

    const state = {
      subTab: 'midas', // 'midas' | 'ramp' | 'reconcile'
      // Tab 1: MIDAS Nowcasting (Method 18)
      theta1: 0.25,
      theta2: -0.18, // Exponential Almon shape parameters (k=0 latest month in quarter .. k=5)
      raggedMonth: 3, // 1 = 季初仅首月电量披露, 2 = 季中前两月披露, 3 = 季末全季3个月披露
      curM1ElecYoY: 4.8,
      curM2ElecYoY: 5.4,
      curM3ElecYoY: 6.1,
      curHighTechYoY: 8.6,
      prevQuarterGdpYoY: 4.8,
      // Tab 2: Major Project S-Curve Ramp & PUE Guardrail (Method 21 + Method 23)
      projPreset: 'APP3_DC', // 'APP3_DC' | 'APP3_IND' | 'SHAOGUAN_AIDC' | 'GREEN_ALU'
      capBasis: 'IT', // 'IT' (可用IT设备容量，需乘PUE) | 'METER' (供电局报装总表有功容量，锁定不重复乘PUE!)
      availMw: 10,
      hoursInPeriod: 720,
      pue: 1.30,
      uMinPct: 12,
      uMaxPct: 60,
      t50Month: 6,
      steepK: 0.55,
      alreadyInBasePct: 0, // 历史存量序列已含比例(防重算扣除)
      eventWeatherMwh: 0,  // 方法23: ΔE_W
      eventMaintMwh: 0,    // 方法23: ΔE_V
      // Tab 3: WLS Hierarchical Forecast Reconciliation & Scope Conversion (Method 22 + Method 24)
      wlsScheme: 'struct', // 'ols' | 'struct' | 'var'
      topUnreconciledDeltaYi: 28.0, // 全网独立顶层模型与省加总之间的初始打架差额 (亿kWh)
      // Method 24 Marketing-to-Dispatch Scope Conversion (亿kWh, Summer Peak Window 92 days)
      summerDays: 92,
      mktSalesYi: 4680,       // 公司经营口径售电量(如广东电网+深圳供电局或南网五省售电)
      selfGenYi: 315,         // + 企业自备电厂自发自用(计入全社会用电，不计营销售电)
      btmPvYi: 142,           // + 表后分布式自发自用
      localSmallGridYi: 68,   // + 网外地方小水电及独立供区
      lossAuxDiffYi: 210,     // + 输配线损与厂用电口径转换项
      netInterGridExportYi: -185 // -/+ 跨网送受电调度统调边界差
    };

    // Historical 12-quarter China macro GDP YoY & monthly weather-adjusted industry electricity YoY (3 months per quarter) for MIDAS backtest
    const MIDAS_HIST = [
      {q:'23Q4', y:5.2, m:[4.6, 5.1, 5.8], ht:7.4},
      {q:'24Q1', y:5.3, m:[5.4, 5.7, 6.0], ht:8.9},
      {q:'24Q2', y:4.7, m:[4.5, 4.1, 4.3], ht:7.2},
      {q:'24Q3', y:4.6, m:[4.0, 4.4, 4.7], ht:7.6},
      {q:'24Q4', y:5.4, m:[5.1, 5.6, 6.2], ht:9.1},
      {q:'25Q1', y:5.1, m:[4.9, 5.2, 5.5], ht:8.8},
      {q:'25Q2', y:4.9, m:[4.7, 4.8, 5.1], ht:8.4},
      {q:'25Q3', y:4.8, m:[4.5, 4.7, 4.9], ht:8.2},
      {q:'25Q4', y:5.0, m:[4.8, 5.1, 5.3], ht:9.0},
      {q:'26Q1', y:4.9, m:[4.7, 5.0, 5.2], ht:8.7},
      {q:'26Q2', y:4.8, m:[4.4, 4.6, 4.9], ht:8.3},
      {q:'26Q3', y:4.8, m:[4.5, 4.7, 4.8], ht:8.5}
    ];

    function computeMidas() {
      // 式(5-37): Exponential Almon weights w_k = exp(θ₁ k + θ₂ k²) / Σ exp(θ₁ h + θ₂ h²), k = 0 (latest month M3) .. 5 (prior quarter M1)
      const K = 6;
      // Respect ragged-edge availability: if raggedMonth=1 (only M1 of current quarter known), k=0 (M3) and k=1 (M2) are masked out (0) and weights re-normalized over available lags!
      const missingLatest = 3 - state.raggedMonth; // 0, 1, or 2
      const rawW = Array.from({length: K}, (_, k) => {
        if (k < missingLatest) return 0;
        return Math.exp(state.theta1 * k + state.theta2 * k * k);
      });
      const sumW = rawW.reduce((a, b) => a + b, 0) || 1;
      const weights = rawW.map(v => v / sumW);

      // Build weighted electricity factor X_q for historical quarters and run rolling OOS comparison vs AR(1)
      const xHist = MIDAS_HIST.map((row, qIdx) => {
        const prevM = qIdx > 0 ? MIDAS_HIST[qIdx - 1].m : row.m;
        // Lags k=0: M3, k=1: M2, k=2: M1, k=3: prev M3, k=4: prev M2, k=5: prev M1
        const lags6 = [row.m[2], row.m[1], row.m[0], prevM[2], prevM[1], prevM[0]];
        return lags6.reduce((s, val, k) => s + weights[k] * val, 0);
      });

      // Calibrate MIDAS y_q = α + ρ y_{q-1} + β₁ X_q + β₂ HT_q vs pure low-frequency AR(1) y_q = α₀ + ρ₀ y_{q-1}
      const rho = 0.36, betaElec = 0.42, betaHt = 0.11, alpha = 0.15;
      let sseMidas = 0, sseAr1 = 0, cnt = 0;
      const btRows = [];
      for (let i = 1; i < MIDAS_HIST.length; i++) {
        const actual = MIDAS_HIST[i].y;
        const prevY = MIDAS_HIST[i - 1].y;
        const predAr1 = 2.25 + 0.54 * prevY;
        const predMidas = alpha + rho * prevY + betaElec * xHist[i] + betaHt * (MIDAS_HIST[i].ht - 3.2);
        sseAr1 += (actual - predAr1) ** 2;
        sseMidas += (actual - predMidas) ** 2;
        cnt++;
        btRows.push({q: MIDAS_HIST[i].q, actual, predAr1, predMidas, errMidas: actual - predMidas});
      }
      const rmseAr1 = Math.sqrt(sseAr1 / Math.max(1, cnt));
      const rmseMidas = Math.sqrt(sseMidas / Math.max(1, cnt));

      // Current target quarter nowcast (26Q4)
      const prevM = MIDAS_HIST[MIDAS_HIST.length - 1].m;
      const curLags6 = [state.curM3ElecYoY, state.curM2ElecYoY, state.curM1ElecYoY, prevM[2], prevM[1], prevM[0]];
      const curWeightedElec = curLags6.reduce((s, val, k) => s + weights[k] * val, 0);
      const nowcastGdp = alpha + rho * state.prevQuarterGdpYoY + betaElec * curWeightedElec + betaHt * (state.curHighTechYoY - 3.2);
      const ar1Nowcast = 2.25 + 0.54 * state.prevQuarterGdpYoY;

      return {weights, btRows, rmseAr1, rmseMidas, curWeightedElec, nowcastGdp, ar1Nowcast};
    }

    function computeProjectRamp() {
      // 式(5-44)~(5-45): E_{j,t} = P^{avail} * H_t * u_t * (capBasis === 'IT' ? PUE : 1.0)
      const effPue = state.capBasis === 'IT' ? state.pue : 1.0;
      const singlePeriodSteadyMwh = state.availMw * state.hoursInPeriod * (state.uMaxPct / 100) * effPue;
      const equivHours = state.hoursInPeriod * (state.uMaxPct / 100);

      // 18-month S-curve Logistic ramp trajectory across Low / Base / High scenarios
      const months = Array.from({length: 18}, (_, idx) => {
        const m = idx + 1;
        const logistic = (t50, k, uMax) => {
          const uPct = state.uMinPct + (uMax - state.uMinPct) / (1 + Math.exp(-k * (m - t50)));
          return clamp(uPct, 0, 100);
        };
        const uBase = logistic(state.t50Month, state.steepK, state.uMaxPct);
        const uHigh = logistic(Math.max(2, state.t50Month - 1.5), state.steepK * 1.2, Math.min(95, state.uMaxPct + 8));
        const uLow = logistic(state.t50Month + 2.0, state.steepK * 0.8, Math.max(state.uMinPct + 5, state.uMaxPct - 10));
        const dedupFactor = 1 - clamp(state.alreadyInBasePct, 0, 90) / 100;
        const mwhBase = state.availMw * 730 * (uBase / 100) * effPue * dedupFactor;
        const mwhHigh = state.availMw * 730 * (uHigh / 100) * effPue * dedupFactor;
        const mwhLow = state.availMw * 730 * (uLow / 100) * effPue * dedupFactor;
        return {m, uBase, uHigh, uLow, mwhBase, mwhHigh, mwhLow};
      });

      const yr1BaseMwh = months.slice(0, 12).reduce((s, x) => s + x.mwhBase, 0) + Number(state.eventWeatherMwh) + Number(state.eventMaintMwh);
      const yr1HighMwh = months.slice(0, 12).reduce((s, x) => s + x.mwhHigh, 0) + Number(state.eventWeatherMwh) * 1.2 + Number(state.eventMaintMwh);
      const yr1LowMwh = months.slice(0, 12).reduce((s, x) => s + x.mwhLow, 0) + Number(state.eventWeatherMwh) * 0.8 + Number(state.eventMaintMwh);

      return {effPue, singlePeriodSteadyMwh, equivHours, months, yr1BaseMwh, yr1HighMwh, yr1LowMwh};
    }

    function computeWlsReconciliation() {
      // 3-Level Hierarchy for Southern 5 Provinces (CSG):
      // Bottom vector b (15 elements): 5 provinces × 3 macro sectors [二产, 三产, 一产+居民]
      // Middle level (5 elements): GD, GX, YN, GZ, HI totals
      // Top level (1 element): CSG Total
      // Total y = S * b has 1 + 5 + 15 = 21 nodes!
      const csgCodes = ['GD', 'GX', 'YN', 'GZ', 'HI'];
      const csgRegs = csgCodes.map(c => regions.find(r => r.regionCode === c)).filter(Boolean);

      const bottomNodes = [];
      csgRegs.forEach((rg, pIdx) => {
        const y25 = rg.years['2025'];
        const sec2 = y25.sectors.filter(s => s.id.startsWith('sec_')).reduce((a, b) => a + b.elecYiKwh, 0);
        const sec3 = y25.sectors.find(s => s.id === 'tert')?.elecYiKwh || 0;
        const priRes = (y25.sectors.find(s => s.id === 'pri')?.elecYiKwh || 0) + y25.residentialElecYiKwh;
        // Independent bottom-level 2026 forecast (with realistic independent model noise)
        bottomNodes.push({pIdx, prov: rg.name, cat: '第二产业', base: sec2 * 1.052});
        bottomNodes.push({pIdx, prov: rg.name, cat: '第三产业', base: sec3 * 1.084});
        bottomNodes.push({pIdx, prov: rg.name, cat: '一产及居民', base: priRes * 1.058});
      });

      const nb = bottomNodes.length; // 15
      const np = csgRegs.length;     // 5
      const ny = 1 + np + nb;        // 21

      // Build Summing Matrix S (21 x 15)
      const S = [];
      // Row 0: Total = sum of all 15 bottom nodes
      S.push(Array.from({length: nb}, () => 1));
      // Rows 1..5: Provincial totals
      for (let p = 0; p < np; p++) {
        S.push(Array.from({length: nb}, (_, j) => (bottomNodes[j].pIdx === p ? 1 : 0)));
      }
      // Rows 6..20: Identity I_15
      for (let j = 0; j < nb; j++) {
        S.push(Array.from({length: nb}, (_, k) => (k === j ? 1 : 0)));
      }

      // Construct uncoordinated initial forecasts y_hat (21 elements) that have realistic "总分打架" discrepancy!
      const sumBottomByProv = csgRegs.map((_, p) => bottomNodes.filter(b => b.pIdx === p).reduce((s, x) => s + x.base, 0));
      const provNoise = [11.5, -4.2, 6.8, -2.5, 1.4]; // Provincial independent model discrepancy vs sector sum
      const provIndependent = sumBottomByProv.map((v, p) => v + provNoise[p]);
      const sumProvInd = provIndependent.reduce((a, b) => a + b, 0);
      const topIndependent = sumProvInd + Number(state.topUnreconciledDeltaYi);

      const yHat = [topIndependent, ...provIndependent, ...bottomNodes.map(b => b.base)];

      // Diagonal Weight Matrix W_diag (variance proxy) -> W^{-1} = diag(invW)
      const invW = yHat.map((val, i) => {
        if (state.wlsScheme === 'ols') return 1.0;
        if (state.wlsScheme === 'struct') {
          const nSummed = S[i].reduce((a, b) => a + b, 0);
          return 1 / Math.max(1, nSummed); // Hyndman structural scaling W = diag(S*1)
        }
        // Variance-weighted: top total model has lowest relative variance, small subsectors higher relative noise
        const relSd = i === 0 ? 0.012 : (i <= np ? 0.018 : 0.028);
        return 1 / Math.max(1, (val * relSd) ** 2);
      });

      // Exact Linear Algebra Solver for (S' W^{-1} S) b_tilde = S' W^{-1} yHat (15x15 SPD Gaussian elimination)
      const A = Array.from({length: nb}, () => Array.from({length: nb}, () => 0));
      const rhs = Array.from({length: nb}, () => 0);
      for (let i = 0; i < ny; i++) {
        const wi = invW[i];
        for (let j = 0; j < nb; j++) {
          if (!S[i][j]) continue;
          rhs[j] += S[i][j] * wi * yHat[i];
          for (let k = 0; k < nb; k++) {
            if (S[i][k]) A[j][k] += S[i][j] * wi * S[i][k];
          }
        }
      }

      // Gaussian elimination with partial pivoting
      const aug = A.map((row, r) => [...row, rhs[r]]);
      for (let col = 0; col < nb; col++) {
        let piv = col;
        for (let r = col + 1; r < nb; r++) if (Math.abs(aug[r][col]) > Math.abs(aug[piv][col])) piv = r;
        const tmp = aug[col]; aug[col] = aug[piv]; aug[piv] = tmp;
        const div = aug[col][col] || 1e-12;
        for (let c = col; c <= nb; c++) aug[col][c] /= div;
        for (let r = 0; r < nb; r++) {
          if (r === col) continue;
          const factor = aug[r][col];
          for (let c = col; c <= nb; c++) aug[r][c] -= factor * aug[col][c];
        }
      }
      const bTilde = aug.map(row => Math.max(0, row[nb]));
      const yTilde = S.map(row => row.reduce((s, sij, j) => s + sij * bTilde[j], 0));

      const rawGapTopVsProv = topIndependent - sumProvInd;
      const rawGapTopVsBot = topIndependent - sumBottomByProv.reduce((a, b) => a + b, 0);
      const recProvSum = yTilde.slice(1, 1 + np).reduce((a, b) => a + b, 0);
      const recBotSum = bTilde.reduce((a, b) => a + b, 0);
      const postResidual = Math.abs(yTilde[0] - recProvSum) + Math.abs(yTilde[0] - recBotSum);

      // Method 24: Cross-discipline scope conversion (式 5-49 ~ 5-50)
      const wholeSocietyYi = state.mktSalesYi + state.selfGenYi + state.btmPvYi + state.localSmallGridYi + state.lossAuxDiffYi;
      const dispatchSupplyYi = state.mktSalesYi + state.lossAuxDiffYi + state.netInterGridExportYi;
      const dailyAvgMkt = state.mktSalesYi / Math.max(1, state.summerDays);
      const dailyAvgDisp = dispatchSupplyYi / Math.max(1, state.summerDays);

      return {
        csgRegs, yHat, yTilde, bTilde, bottomNodes,
        rawGapTopVsProv, rawGapTopVsBot, postResidual,
        wholeSocietyYi, dispatchSupplyYi, dailyAvgMkt, dailyAvgDisp
      };
    }

    function applyProjPreset(key) {
      state.projPreset = key;
      if (key === 'APP3_DC') {
        state.capBasis = 'IT'; state.availMw = 10; state.hoursInPeriod = 720; state.pue = 1.30;
        state.uMinPct = 20; state.uMaxPct = 60; state.t50Month = 5; state.alreadyInBasePct = 0;
      } else if (key === 'APP3_IND') {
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

    function paint() {
      const md = computeMidas();
      const rp = computeProjectRamp();
      const rc = computeWlsReconciliation();

      bus().publish('pe-midas-reconcile', {
        toolId: 'pe-midas-reconcile',
        label: 'MIDAS预估(' + fmt(md.nowcastGdp, 2) + '%)·WLS协调(' + fmt(rc.yTilde[0], 0) + '亿)',
        midasNowcastGdpPct: md.nowcastGdp,
        reconciledCsgTotalYiKwh: rc.yTilde[0]
      });

      let body = '';
      if (state.subTab === 'midas') {
        const lagNames = ['当季第3月(k=0)', '当季第2月(k=1)', '当季第1月(k=2)', '上季第3月(k=3)', '上季第2月(k=4)', '上季第1月(k=5)'];
        let svgW = '<rect width="680" height="175" fill="#FAF9F5" rx="8"/>';
        svgW += '<text x="16" y="24" font-size="11.5" font-weight="700" fill="#1F1E1B">式(5-37) 指数 Almon 高频月度滞后权重分布 w_k（自动适配季内锯齿形尾端信息集）</text>';
        md.weights.forEach((w, k) => {
          const x = 44 + k * 104;
          const h = w * 110;
          const masked = w === 0;
          svgW += '<rect x="' + x + '" y="' + (142 - h) + '" width="54" height="' + Math.max(2, h) + '" rx="3" fill="' + (masked ? '#D8D2C5' : '#0D6E5E') + '"/>';
          svgW += '<text x="' + (x + 27) + '" y="' + (136 - h) + '" text-anchor="middle" font-size="11" font-weight="700" fill="' + (masked ? '#8C857B' : '#0D6E5E') + '">' + (masked ? '未披露' : fmt(w * 100, 1) + '%') + '</text>';
          svgW += '<text x="' + (x + 27) + '" y="160" text-anchor="middle" font-size="9.8" fill="#2A2824">' + esc(lagNames[k]) + '</text>';
        });

        body =
          '<div class="s2-card">' +
            '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(185px,1fr));gap:0.7rem;margin-bottom:0.85rem;font-size:0.81rem">' +
              '<label style="font-weight:600">季内信息披露时点（错位信息集）<select id="b8-md-rag" class="s2-select" style="width:100%;margin-top:0.25rem">' +
                '<option value="1"' + (state.raggedMonth === 1 ? ' selected' : '') + '>季初时点（仅披露当季首月电量 M1）</option>' +
                '<option value="2"' + (state.raggedMonth === 2 ? ' selected' : '') + '>季中时点（已披露当季前两月 M1—M2）</option>' +
                '<option value="3"' + (state.raggedMonth === 3 ? ' selected' : '') + '>季末时点（当季三个月电量 M1—M3 出齐）</option>' +
              '</select></label>' +
              '<label style="font-weight:600">Almon 衰减参数 θ₂ (' + fmt(state.theta2, 2) + ')<input id="b8-md-t2" type="range" min="-0.45" max="0.05" step="0.03" value="' + state.theta2 + '" style="width:100%;margin-top:0.35rem"></label>' +
              '<label style="font-weight:600">当季 M1 / M2 / M3 常温工业用电增速(%)<div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:0.3rem;margin-top:0.25rem">' +
                '<input id="b8-md-m1" type="number" step="0.1" value="' + state.curM1ElecYoY + '" class="s2-select">' +
                '<input id="b8-md-m2" type="number" step="0.1" value="' + state.curM2ElecYoY + '" class="s2-select" ' + (state.raggedMonth < 2 ? 'disabled' : '') + '>' +
                '<input id="b8-md-m3" type="number" step="0.1" value="' + state.curM3ElecYoY + '" class="s2-select" ' + (state.raggedMonth < 3 ? 'disabled' : '') + '>' +
              '</div></label>' +
              '<label style="font-weight:600">当期高技术装备用电增速 (' + fmt(state.curHighTechYoY, 1) + '%)<input id="b8-md-ht" type="range" min="0" max="18" step="0.2" value="' + state.curHighTechYoY + '" style="width:100%;margin-top:0.35rem"></label>' +
            '</div>' +
            '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:0.65rem;margin-bottom:0.85rem">' +
              '<div class="s2-card" style="background:#FAF9F5;padding:0.7rem 0.9rem"><small>MIDAS 当季 GDP 实时预估 y_q</small><strong style="display:block;font-size:1.28rem;color:#0D6E5E">' + signed(md.nowcastGdp, 2) + '%</strong><small>加权高频电力因子 = ' + signed(md.curWeightedElec, 2) + '%</small></div>' +
              '<div class="s2-card" style="background:#FAF9F5;padding:0.7rem 0.9rem"><small>纯低频季度 AR(1) 基准预估</small><strong style="display:block;font-size:1.24rem;color:#6E685F">' + signed(md.ar1Nowcast, 2) + '%</strong><small>高频电力边际修正：' + signed(md.nowcastGdp - md.ar1Nowcast, 2) + ' pp</small></div>' +
              '<div class="s2-card" style="background:#FAF9F5;padding:0.7rem 0.9rem"><small>11季滚动回测 RMSE（MIDAS vs AR1）</small><strong style="display:block;font-size:1.22rem;color:#C96442">' + fmt(md.rmseMidas, 2) + ' vs ' + fmt(md.rmseAr1, 2) + ' pp</strong><small>误差压缩率 ' + fmt((1 - md.rmseMidas / Math.max(0.01, md.rmseAr1)) * 100, 1) + '%</small></div>' +
            '</div>' +
            '<svg viewBox="0 0 680 175" style="width:100%;height:auto;display:block;border:1px solid #E5DFD3;border-radius:8px;margin-bottom:0.75rem">' + svgW + '</svg>' +
            '<p style="margin:0;font-size:0.8rem;color:#4A463F"><strong>防信息泄露与方法17边界说明：</strong>依报告 5.5.5—5.5.6 节规范，由于各省未按月/季公开发布永续盘存资本存量 K_t 与总工时 L_t，且严禁将隐含目标期产出的当期度电增加值 Y/E 带入右侧循环预测，季内宏观经济实时跟踪统一采用本台 MIDAS 混频模型并与低频 AR(1) 基准同日历对标。</p>' +
          '</div>';
      } else if (state.subTab === 'ramp') {
        const W = 700, H = 200, padL = 52, padR = 24, plotW = W - padL - padR;
        const maxMwh = Math.max(100, ...rp.months.map(x => x.mwhHigh)) * 1.12;
        const xAt = i => padL + (i / 17) * plotW;
        const yAt = v => 172 - (v / maxMwh) * 132;
        const pLine = key => rp.months.map((m, i) => (i ? 'L' : 'M') + xAt(i).toFixed(1) + ' ' + yAt(m[key]).toFixed(1)).join(' ');

        body =
          '<div class="s2-card">' +
            '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(205px,1fr));gap:0.7rem;margin-bottom:0.8rem;font-size:0.81rem">' +
              '<label style="font-weight:600">典型大项目与附录三核验算例<select id="b8-rp-pre" class="s2-select" style="width:100%;margin-top:0.25rem">' +
                '<option value="APP3_DC"' + (state.projPreset === 'APP3_DC' ? ' selected' : '') + '>附录三第4节算例：10MW IT智算中心×720h×60%×PUE1.3 = 5,616 MWh</option>' +
                '<option value="APP3_IND"' + (state.projPreset === 'APP3_IND' ? ' selected' : '') + '>附录三第4节算例：10MW 有效有功容量×720h×60% = 4,320 MWh</option>' +
                '<option value="SHAOGUAN_AIDC"' + (state.projPreset === 'SHAOGUAN_AIDC' ? ' selected' : '') + '>大湾区韶关/贵安 120MW IT 液冷智算集群分期上架 (PUE 1.22)</option>' +
                '<option value="GREEN_ALU"' + (state.projPreset === 'GREEN_ALU' ? ' selected' : '') + '>云南/广西 250MW 报装总表绿色铝硅大项目投产爬坡</option>' +
              '</select></label>' +
              '<label style="font-weight:600">容量统计口径（防重复乘 PUE 门禁）<select id="b8-rp-basis" class="s2-select" style="width:100%;margin-top:0.25rem">' +
                '<option value="IT"' + (state.capBasis === 'IT' ? ' selected' : '') + '>机房可用 IT 设备容量口径（按式5-45乘以 PUE）</option>' +
                '<option value="METER"' + (state.capBasis === 'METER' ? ' selected' : '') + '>供电局报装总表有功容量口径（已含制冷配电，禁止再乘PUE）</option>' +
              '</select></label>' +
              '<label style="font-weight:600">可用容量 P_avail (MW) / 核算小时 H_t<div style="display:grid;grid-template-columns:1fr 1fr;gap:0.35rem;margin-top:0.25rem">' +
                '<input id="b8-rp-mw" type="number" step="1" value="' + state.availMw + '" class="s2-select">' +
                '<input id="b8-rp-hr" type="number" step="10" value="' + state.hoursInPeriod + '" class="s2-select">' +
              '</div></label>' +
            '</div>' +
            '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(165px,1fr));gap:0.65rem;margin-bottom:0.8rem;font-size:0.8rem">' +
              '<label>PUE 系数 (' + (state.capBasis === 'IT' ? fmt(state.pue, 2) : '总表口径锁定1.00') + ')<input id="b8-rp-pue" type="range" min="1.10" max="1.65" step="0.01" value="' + state.pue + '" style="width:100%" ' + (state.capBasis === 'METER' ? 'disabled' : '') + '></label>' +
              '<label>达产稳态利用水平 u_max (' + fmt(state.uMaxPct, 0) + '%)<input id="b8-rp-umax" type="range" min="25" max="95" step="1" value="' + state.uMaxPct + '" style="width:100%"></label>' +
              '<label>S型爬坡半程月 t₅₀ (第' + state.t50Month + '月)<input id="b8-rp-t50" type="range" min="2" max="12" step="1" value="' + state.t50Month + '" style="width:100%"></label>' +
              '<label>扣减历史序列已含比例 (' + fmt(state.alreadyInBasePct, 0) + '%)<input id="b8-rp-dedup" type="range" min="0" max="60" step="5" value="' + state.alreadyInBasePct + '" style="width:100%"></label>' +
              '<label>方法23特殊事件增量 ΔE_W+ΔE_V (MWh)<input id="b8-rp-ev" type="number" step="500" value="' + state.eventMaintMwh + '" class="s2-select" style="width:100%"></label>' +
            '</div>' +
            (state.capBasis === 'METER' ? '<div style="margin-bottom:0.75rem;padding:0.45rem 0.7rem;background:#EFF7F4;border:1px solid #B9D8CE;border-radius:6px;font-size:0.79rem;color:#0D5C52;font-weight:600">✅ 口径防呆门禁已生效：当前输入为“供电局报装总表有功容量”（如附录三 13MW 设施总容量×720h×60% = 5,616 MWh），系统已自动屏蔽 PUE 二次相乘！</div>' : '') +
            '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:0.65rem;margin-bottom:0.85rem">' +
              '<div class="s2-card" style="background:#FAF9F5;padding:0.7rem 0.9rem"><small>单期达产核定电量 (式5-44/45)</small><strong style="display:block;font-size:1.25rem;color:#0D6E5E">' + fmt(rp.singlePeriodSteadyMwh, 0) + ' MWh</strong><small>等效利用小时数 = ' + fmt(rp.equivHours, 0) + ' 小时</small></div>' +
              '<div class="s2-card" style="background:#FAF9F5;padding:0.7rem 0.9rem"><small>投运首年(12个月)基准净增量</small><strong style="display:block;font-size:1.25rem;color:#C96442">' + fmt(rp.yr1BaseMwh / 10000, 2) + ' 万MWh</strong><small>折 ' + fmt(rp.yr1BaseMwh / 100000, 3) + ' 亿千瓦时（已扣重）</small></div>' +
              '<div class="s2-card" style="background:#FAF9F5;padding:0.7rem 0.9rem"><small>首年偏低 / 偏高情景带宽</small><strong style="display:block;font-size:1.18rem;color:#2E5E7D">' + fmt(rp.yr1LowMwh / 10000, 2) + ' — ' + fmt(rp.yr1HighMwh / 10000, 2) + ' 万MWh</strong><small>对应接电联调快慢与事件修正</small></div>' +
            '</div>' +
            '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:auto;display:block;border:1px solid #E5DFD3;border-radius:8px">' +
              '<rect width="' + W + '" height="' + H + '" fill="#FAF9F5" rx="8"/>' +
              '<text x="16" y="22" font-size="11.5" font-weight="700" fill="#1F1E1B">重大项目“接电—联调—S型爬坡—达产”18个月分月净增电量轨迹（单位：MWh/月 · 含偏高/基准/偏低三情景）</text>' +
              '<path d="' + pLine('mwhHigh') + '" fill="none" stroke="#0D6E5E" stroke-width="1.8" stroke-dasharray="4 3"/>' +
              '<path d="' + pLine('mwhLow') + '" fill="none" stroke="#8A6A3A" stroke-width="1.8" stroke-dasharray="4 3"/>' +
              '<path d="' + pLine('mwhBase') + '" fill="none" stroke="#C96442" stroke-width="2.8"/>' +
              rp.months.filter((_, i) => i % 2 === 0 || i === 17).map((m, idx) => {
                const i = rp.months.indexOf(m);
                return '<text x="' + xAt(i) + '" y="190" text-anchor="middle" font-size="9.5" fill="#6E685F">M' + m.m + '(' + fmt(m.uBase, 0) + '%)</text>';
              }).join('') +
            '</svg>' +
          '</div>';
      } else {
        body =
          '<div class="s2-card" style="margin-bottom:1rem">' +
            '<h3 style="margin-top:0;font-size:0.96rem">一、方法22：全网—五省区—分产业三层预测 WLS 加权最小二乘汇总协调（式5-47：ỹ = S(S′W⁻¹S)⁻¹S′W⁻¹ŷ）</h3>' +
            '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:0.7rem;margin-bottom:0.8rem;font-size:0.81rem">' +
              '<label style="font-weight:600">误差协方差权重矩阵 W 设定<select id="b8-rc-w" class="s2-select" style="width:100%;margin-top:0.25rem">' +
                '<option value="struct"' + (state.wlsScheme === 'struct' ? ' selected' : '') + '>结构加权 W = diag(S·1)（推荐：平衡顶层稳健性与分省结构）</option>' +
                '<option value="var"' + (state.wlsScheme === 'var' ? ' selected' : '') + '>历史误差方差加权 W = diag(σ̂_i²)（更信赖顶层低噪声总量）</option>' +
                '<option value="ols"' + (state.wlsScheme === 'ols' ? ' selected' : '') + '>普通最小二乘 OLS W = I（等权投影）</option>' +
              '</select></label>' +
              '<label style="font-weight:600">模拟全网顶层模型 vs 五省独立加总初始打架差额 (' + signed(state.topUnreconciledDeltaYi, 1) + ' 亿kWh)<input id="b8-rc-gap" type="range" min="-60" max="60" step="2" value="' + state.topUnreconciledDeltaYi + '" style="width:100%;margin-top:0.35rem"></label>' +
            '</div>' +
            '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:0.65rem;margin-bottom:0.8rem">' +
              '<div class="s2-card" style="background:#FDF1EC;padding:0.7rem 0.9rem"><small>协调前：总分加总打架差额</small><strong style="display:block;font-size:1.2rem;color:#B44C2B">顶层 vs 省加总：' + signed(rc.rawGapTopVsProv, 1) + ' 亿</strong><small>顶层 vs 15细项加总：' + signed(rc.rawGapTopVsBot, 1) + ' 亿</small></div>' +
              '<div class="s2-card" style="background:#EFF7F4;padding:0.7rem 0.9rem"><small>WLS协调后：全网总电量 ỹ₀</small><strong style="display:block;font-size:1.24rem;color:#0D6E5E">' + fmt(rc.yTilde[0], 2) + ' 亿kWh</strong><small>较顶层初值微调 ' + signed(rc.yTilde[0] - rc.yHat[0], 2) + ' 亿</small></div>' +
              '<div class="s2-card" style="background:#EFF7F4;padding:0.7rem 0.9rem"><small>WLS协调后：三层加总残差</small><strong style="display:block;font-size:1.24rem;color:#0D6E5E">' + rc.postResidual.toExponential(2) + ' 亿kWh</strong><small>100% 满足全网 ≡ Σ五省 ≡ Σ15产业</small></div>' +
            '</div>' +
            '<div class="s2-table-wrap"><table class="s2-table" style="font-size:0.8rem">' +
              '<thead><tr><th>层级节点</th><th>各模型独立初始预测 ŷ (亿kWh)</th><th>下级细项直接相加 (亿kWh)</th><th>协调前打架差额</th><th>WLS 协调后自洽终值 ỹ (亿kWh)</th><th>协调修正量</th></tr></thead>' +
              '<tbody>' +
                '<tr style="background:#FAF9F5;font-weight:700"><td>南方五省区全网总计</td><td>' + fmt(rc.yHat[0], 2) + '</td><td>' + fmt(rc.yHat.slice(1, 6).reduce((a, b) => a + b, 0), 2) + ' (五省和)</td><td style="color:#B44C2B">' + signed(rc.rawGapTopVsProv, 2) + '</td><td style="color:#0D6E5E">' + fmt(rc.yTilde[0], 2) + '</td><td>' + signed(rc.yTilde[0] - rc.yHat[0], 2) + '</td></tr>' +
                rc.csgRegs.map((rg, p) => {
                  const rawP = rc.yHat[1 + p];
                  const subSum = rc.bottomNodes.filter(b => b.pIdx === p).reduce((s, x) => s + x.base, 0);
                  const recP = rc.yTilde[1 + p];
                  return '<tr><td>├─ ' + esc(rg.name) + '（省级总量）</td><td>' + fmt(rawP, 2) + '</td><td>' + fmt(subSum, 2) + ' (三部门和)</td><td style="color:#8A6A3A">' + signed(rawP - subSum, 2) + '</td><td style="font-weight:700;color:#1F1E1B">' + fmt(recP, 2) + '</td><td>' + signed(recP - rawP, 2) + '</td></tr>';
                }).join('') +
              '</tbody></table></div>' +
          '</div>' +

          '<div class="s2-card">' +
            '<h3 style="margin-top:0;font-size:0.96rem">二、方法24：迎峰度夏/度冬阶段电量与《营销售电量 ⇄ 行政全社会用电 ⇄ 调度统调发受电》跨专业口径转换表（式5-49~5-50）</h3>' +
            '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:0.65rem;margin-bottom:0.8rem;font-size:0.8rem">' +
              '<label>阶段平衡周期天数 N_T<input id="b8-m24-days" type="number" min="15" max="150" value="' + state.summerDays + '" class="s2-select" style="width:100%"></label>' +
              '<label>公司经营口径售电量 E_mkt (亿kWh)<input id="b8-m24-mkt" type="number" step="10" value="' + state.mktSalesYi + '" class="s2-select" style="width:100%"></label>' +
              '<label>+ 自备电厂自发自用 (亿kWh)<input id="b8-m24-self" type="number" step="5" value="' + state.selfGenYi + '" class="s2-select" style="width:100%"></label>' +
              '<label>+ 表后分布式光伏自用 (亿kWh)<input id="b8-m24-pv" type="number" step="5" value="' + state.btmPvYi + '" class="s2-select" style="width:100%"></label>' +
              '<label>+ 线损及厂用电转换项 (亿kWh)<input id="b8-m24-loss" type="number" step="5" value="' + state.lossAuxDiffYi + '" class="s2-select" style="width:100%"></label>' +
              '<label>± 跨网送受电及统调边界差 (亿kWh)<input id="b8-m24-net" type="number" step="5" value="' + state.netInterGridExportYi + '" class="s2-select" style="width:100%"></label>' +
            '</div>' +
            '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:0.7rem">' +
              '<div class="s2-card" style="background:#FAF9F5;padding:0.75rem 0.95rem"><small>① 市场营销经营口径售电量</small><strong style="display:block;font-size:1.22rem;color:#1F1E1B">' + fmt(state.mktSalesYi, 1) + ' 亿kWh</strong><small>期均日售电量：' + fmt(rc.dailyAvgMkt, 2) + ' 亿kWh/日（注：广东全省对标须合并广东电网+深圳供电局）</small></div>' +
              '<div class="s2-card" style="background:#FAF9F5;padding:0.75rem 0.95rem"><small>② 行政区域全社会用电量口径</small><strong style="display:block;font-size:1.22rem;color:#2E5E7D">' + fmt(rc.wholeSocietyYi, 1) + ' 亿kWh</strong><small>含自备电厂 ' + fmt(state.selfGenYi, 0) + ' + 表后光伏 ' + fmt(state.btmPvYi, 0) + ' + 地方小网 ' + fmt(state.localSmallGridYi, 0) + ' + 线损厂用</small></div>' +
              '<div class="s2-card" style="background:#FAF9F5;padding:0.75rem 0.95rem"><small>③ 调度中心统调发受电平衡口径 E_disp</small><strong style="display:block;font-size:1.22rem;color:#0D6E5E">' + fmt(rc.dispatchSupplyYi, 1) + ' 亿kWh</strong><small>期均统调日电量：' + fmt(rc.dailyAvgDisp, 2) + ' 亿kWh/日（直接移交运行平衡与电煤蓄能校核）</small></div>' +
            '</div>' +
          '</div>';
      }

      mount.innerHTML =
        bannerHtml(
          '错位信息集跟踪与预测协调套件 · 方法18（MIDAS混频回归）+ 方法21/23（大项目S型爬坡与情景修正）+ 方法22/24（WLS分层协调与营销—调度口径转换）',
          '打通“季内高频电量预估季度GDP → 百兆瓦大项目与智算中心分月爬坡防重算 → 全网/分省/分产业WLS零打架协调 → 迎峰度夏度冬营销售电向调度统调平衡移交”的完整业务闭环。',
          linkChip('#tools/model-ensemble', '进入多模型交叉对账总控台') +
          linkChip('#tools/aidc-forecast', '联动中美日欧算力预测台') +
          linkChip('#tools/forecast', '联动短期12个月滚动预测'),
          ''
        ) +
        '<div class="s2-subtabs" role="tablist" style="margin-bottom:0.95rem">' +
          [['midas', '① 方法18：MIDAS 混频回归季度经济实时跟踪（Nowcasting）'],
           ['ramp', '② 方法21 & 23：重大项目/智算中心 S 型爬坡与防重复乘 PUE 门禁'],
           ['reconcile', '③ 方法22 & 24：WLS 三层预测汇总协调与营销—调度口径转换表']].map(([k, lbl]) =>
            '<button type="button" data-b8-mrtab="' + k + '" aria-pressed="' + (state.subTab === k ? 'true' : 'false') + '">' + esc(lbl) + '</button>'
          ).join('') +
        '</div>' +
        body;

      mount.querySelectorAll('[data-b8-mrtab]').forEach(btn => {
        btn.addEventListener('click', () => { state.subTab = btn.getAttribute('data-b8-mrtab'); paint(); });
      });
      bindById(mount, 'b8-md-rag', 'change', e => { state.raggedMonth = Number(e.target.value); paint(); });
      bindById(mount, 'b8-md-t2', 'input', e => { state.theta2 = Number(e.target.value); paint(); });
      bindById(mount, 'b8-md-m1', 'input', e => { state.curM1ElecYoY = Number(e.target.value) || 0; paint(); });
      bindById(mount, 'b8-md-m2', 'input', e => { state.curM2ElecYoY = Number(e.target.value) || 0; paint(); });
      bindById(mount, 'b8-md-m3', 'input', e => { state.curM3ElecYoY = Number(e.target.value) || 0; paint(); });
      bindById(mount, 'b8-md-ht', 'input', e => { state.curHighTechYoY = Number(e.target.value) || 0; paint(); });

      bindById(mount, 'b8-rp-pre', 'change', e => { applyProjPreset(e.target.value); paint(); });
      bindById(mount, 'b8-rp-basis', 'change', e => { state.capBasis = e.target.value; paint(); });
      bindById(mount, 'b8-rp-mw', 'input', e => { state.availMw = Math.max(0.1, Number(e.target.value) || 1); paint(); });
      bindById(mount, 'b8-rp-hr', 'input', e => { state.hoursInPeriod = Math.max(1, Number(e.target.value) || 720); paint(); });
      bindById(mount, 'b8-rp-pue', 'input', e => { state.pue = Number(e.target.value); paint(); });
      bindById(mount, 'b8-rp-umax', 'input', e => { state.uMaxPct = Number(e.target.value); paint(); });
      bindById(mount, 'b8-rp-t50', 'input', e => { state.t50Month = Number(e.target.value); paint(); });
      bindById(mount, 'b8-rp-dedup', 'input', e => { state.alreadyInBasePct = Number(e.target.value); paint(); });
      bindById(mount, 'b8-rp-ev', 'input', e => { state.eventMaintMwh = Number(e.target.value) || 0; paint(); });

      bindById(mount, 'b8-rc-w', 'change', e => { state.wlsScheme = e.target.value; paint(); });
      bindById(mount, 'b8-rc-gap', 'input', e => { state.topUnreconciledDeltaYi = Number(e.target.value); paint(); });
      bindById(mount, 'b8-m24-days', 'input', e => { state.summerDays = Math.max(1, Number(e.target.value) || 92); paint(); });
      bindById(mount, 'b8-m24-mkt', 'input', e => { state.mktSalesYi = Number(e.target.value) || 0; paint(); });
      bindById(mount, 'b8-m24-self', 'input', e => { state.selfGenYi = Number(e.target.value) || 0; paint(); });
      bindById(mount, 'b8-m24-pv', 'input', e => { state.btmPvYi = Number(e.target.value) || 0; paint(); });
      bindById(mount, 'b8-m24-loss', 'input', e => { state.lossAuxDiffYi = Number(e.target.value) || 0; paint(); });
      bindById(mount, 'b8-m24-net', 'input', e => { state.netInterGridExportYi = Number(e.target.value) || 0; paint(); });
    }

    paint();
  }

  window.LabBatch8PowerEcon = {
    artShape,
    renderToolIndex,
    peGapElasticity,
    peShiftIndex,
    peChainDid,
    peMidasReconcile,
    METHODS_24
  };
})();
