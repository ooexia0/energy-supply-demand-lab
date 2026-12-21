(() => {
  'use strict';
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmt = v => Number(v).toLocaleString('zh-CN', {maximumFractionDigits: 2});
  const clean = v => String(v ?? '').normalize('NFKC').toLowerCase();
  const aliases = [
    ['液化天然气', 'lng'], ['液化石油气', 'lpg'], ['布伦特', 'brent'], ['brent', '布伦特'],
    ['lng', '液化天然气'], ['ttf', '欧洲天然气'], ['wti', '西得克萨斯 美国原油'], ['电煤', '燃煤 电厂'], ['气温', '温度'], ['温度', '气温'],
    ['国际能源署', 'iea'], ['iea', '国际能源署'], ['美国能源信息署', 'eia'], ['eia', '美国能源信息署'],
    ['算力', '数据中心 aidc 算电协同 智算'], ['数据中心', '算力 aidc 智算 pue'], ['固态变压器', 'sst 800v'],
    ['空调', '降温负荷 制冷 冷负荷 采暖 热泵 hvac 供暖 迎峰度夏'],
    ['降温', '空调 制冷 冷负荷 高温 热浪 迎峰度夏'],
    ['采暖', '供暖 热泵 电采暖 煤改电 when2heat 寒潮'],
    ['高盛', 'goldman sachs'], ['摩根士丹利', 'morgan stanley'], ['瑞银', 'ubs'], ['彭博新能源财经', 'bnef'],
    ['caiso', 'casio 加州 加利福尼亚'], ['casio', 'caiso 加州'], ['ercot', 'erco 得州 德州'],
    ['东南亚', '东盟 asean 新加坡 马来西亚 印尼 越南 泰国 菲律宾 曼谷'],
    ['电气化率', '终端用能电气化 电能占终端能源消费比重 工业电气化 建筑电气化 交通电气化 电动化 中电联'],
    ['用电量', '全社会用电量 用电需求 电力消费 人均用电 西电东送 净受入 净外送 分省用电 全球用电'],
    ['全社会用电', '用电量 电力消费 分省用电 一产 二产 三产 居民用电 10万亿'],
  ];
  const expand = text => text + ' ' + aliases.filter(([a]) => text.includes(a)).map(([, b]) => b).join(' ');
  const PAGE = 40;
  const quick = ['全社会用电', '度日数 气象', '库存可用天数', '技术经济参数', '统计口径', '电气化率', '数据中心 负荷', '学术文献', 'TTF', '券商'];
  const generation = [['total','总发电量'],['coalpower','煤电发电量'],['hydro','水力发电量'],['wind','风力发电量'],['solar','太阳能发电量'],['nuclear','核能发电量']];
  const kindNames = {forecast:'预测', assessment:'形势判断', risk:'风险提示', advice:'政策建议'};
  const brokerCats = new Set(['cn-broker', 'intl-broker']);
  let index;
  let indexPromise;

  async function build() {
    if (index) return index;
    if (indexPromise) return indexPromise;
    indexPromise = (async () => {
      if (window.LabEnsureChunk) {
        await window.LabEnsureChunk('views').catch(() => null);
      }
      const data = window.LabIntelData || {};
      const rows = [];
      for (const t of data.hotspots?.topics || []) {
        rows.push({
          kind:'热点专题',
          name:t.title,
          region:(t.tags || []).join(' · ') || '全国与国际',
          freq:t.status || '专题研判',
          value:(t.sources?.length || 0)+' 项权威出处 · 含情景测算模型',
          period:'更新于 '+(t.updated || ''),
          source:'本平台动态跟踪',
          href:'#hotspot/'+encodeURIComponent(t.id),
          extra:[t.short, t.kicker, t.dek, ...(t.tags || [])].join(' '),
        });
      }
      for (const s of [...(data.energy?.series || []), ...(data.provinces?.series || [])]) {
        const last = (s.points || []).at(-1);
        rows.push({kind:'燃料与价格', name:s.name, region:s.region, freq:s.frequency, value:last ? fmt(last.value)+' '+(s.unit || '') : '', period:last?.period || '', source:s.sourceName || '', href:'#energy/'+encodeURIComponent(s.id), extra:[s.commodity, s.basis, s.id].join(' ')});
      }
      try {
        const ed = await (await fetch('./assets/public-data/electricity-demand.json')).json();
        for (const e of ed.global?.economies || []) {
          const s = e.snapshot || {};
          rows.push({
            kind:'全球各国用电',
            name:e.name+'（'+e.id+'）用电需求与人均用电序列',
            region:e.region,
            freq:s.latestMonth ? '年度 + 月度（至 '+s.latestMonth+'）' : '年度（2000—2025）',
            value:'2025 用电 '+fmt(s.demandTWh)+' TWh（人均 '+Math.round(s.perCapitaKWh || 0).toLocaleString('zh-CN')+' kWh）',
            period:'2000—'+(s.latestMonth || s.demandYear || '2025'),
            source:'Ember & OWID / Energy Institute',
            href:'#demand/'+encodeURIComponent(e.id),
            extra:['全球用电 用电量 电力需求 人均用电 净受入', e.id, e.name, e.nameEn, e.region, e.keywords || ''].join(' '),
          });
        }
        for (const sp of ed.china?.national?.sectoralPeriods || []) {
          rows.push({
            kind:'国内分省用电',
            name:'中国全国全社会用电量及四部门结构（'+sp.period+'）',
            region:'全国',
            freq:'国家能源局统计发布',
            value:fmt(sp.totalYiKWh)+' 亿千瓦时（+'+sp.yoyPct+'%）',
            period:sp.period,
            source:'国家能源局（NEA）',
            href:'#demand/cn',
            extra:'全国 全社会用电量 第一产业 第二产业 第三产业 城乡居民 充换电 算力 10万亿 '+sp.highlights,
          });
        }
        for (const p of ed.china?.provinces || []) {
          const s = p.snapshot || {};
          const gap = s.demandMinusGen2025 ?? s.netImport2025;
          const bal = Number.isFinite(gap) ? '用电减规上发电 ' + fmt(gap) + ' 亿千瓦时' : '发用电差额待核';
          rows.push({
            kind:'国内分省用电',
            name:p.name+'全社会用电量与发用电差额（全国第 '+s.rank2025+' 位）',
            region:p.region,
            freq:p.monthly2024_2026 ? '年度（2007—2025）+ 月度至 2026-10' : '年度（2007—2025）+ 214期月度',
            value:'2025 用电 '+fmt(s.demand2025)+' 亿kWh · '+bal+' · 人均 '+Math.round(s.perCapitaKWh || 0).toLocaleString('zh-CN')+' kWh',
            period:'2006—'+(p.monthly2024_2026 ? '2026-10' : '2025'),
            source:s.sourceName || '统计公报 / Power-Lab',
            href:'#demand/cn-'+encodeURIComponent(p.code),
            extra:['国内分省用电 全社会用电量 发用电平衡 西电东送 人均用电', p.name, p.nameEn, p.region, s.balanceRole, s.note || ''].join(' '),
          });
        }
      } catch {}
      try {
        const world = await (await fetch('./assets/public-data/world-energy.json')).json();
        for (const e of world.economies || []) {
          const s = e.snapshot || {};
          const peStr = Number.isFinite(s.totalEnergyTWh) ? '一次能源 '+Math.round(s.totalEnergyTWh).toLocaleString('zh-CN')+' TWh · ' : '';
          rows.push({
            kind:'全球各国能源',
            name:e.name+'（'+e.id+'）一次能源与电力装机全景',
            region:e.region,
            freq:s.latestMonth ? '年度 + 月度（至 '+s.latestMonth+'）' : '年度（2010—2025）',
            value:peStr+'发电 '+Math.round(s.genTWh || 0).toLocaleString('zh-CN')+' TWh（清洁 '+(s.cleanElecSharePct ?? '—')+'%）',
            period:'2010—'+(s.latestMonth || s.elecYear || '2025'),
            source:'Energy Institute / OWID & Ember',
            href:'#world/'+encodeURIComponent(e.id),
            extra:['全球各国能源 一次能源 发电量 装机容量 煤油气自给率 清洁电力', e.id, e.name, e.nameEn, e.region, e.keywords || ''].join(' '),
          });
          if (Number.isFinite(s.tfecElecPct)) {
            const altNote = e.id === 'CHN' ? '（中电联口径 29.5%）' : (Number.isFinite(s.tfecAltPct) ? '（剔除原料 '+s.tfecAltPct+'%）' : '');
            const evNote = Number.isFinite(s.evSharePct) ? ' · 新车电动化 '+s.evSharePct+'%' : '';
            rows.push({
              kind:'各国电气化率',
              name:e.name+'（'+e.id+'）终端能源消费电气化率与分部门进程',
              region:e.region,
              freq:'年度（2000—2025）+ 2026 EV',
              value:'终端电气化率 '+s.tfecElecPct+'%'+altNote+evNote,
              period:'2000—2026',
              source:e.id === 'CHN' ? 'Enerdata / IEA & 中电联 2026 报告' : 'Enerdata / IEA & Ember',
              href:'#world/elec-'+encodeURIComponent(e.id),
              extra:['电气化率 终端用能电气化 电能占终端能源消费比重 工业 建筑 交通 新车电动化 通电率', e.id, e.name, e.nameEn, e.region, e.keywords || ''].join(' '),
            });
          }
        }
      } catch { /* World energy and electrification panorama is optional when unavailable. */ }
      for (const [key, label] of generation) rows.push({kind:'分省发电', name:label, region:'31 个省级地区', freq:'月度 · 年度', value:'', period:'2016 年起', source:'Ember', href:'#atlas', extra:'发电量 电源结构 省 分省 地图 '+key});
      const findings = new Map(Object.entries(window.LabKnowledgeFindings || {}).map(([key, [n, heading]]) => [n, {key, heading}]));
      for (const [tag, n, period, indicator, unit, note, values] of window.LabKnowledgeMeasurements || []) {
        const f = findings.get(n);
        for (const [place, value] of Object.entries(values)) rows.push({kind:'研究数值', name:indicator, region:place, freq:'', value:value+' '+unit, period, source:f ? f.heading : '', href:f ? '#knowledge/case-'+f.key : '#knowledge/data-'+tag, extra:note});
      }
      for (const v of (data.views?.views || [])) {
        const m = v.metric;
        const val = m ? m.value + (m.unit ? ' ' + m.unit : '') : '';
        const brokerHint = brokerCats.has(v.category) ? '券商 投行 研报 卖方' : '';
        rows.push({
          kind:'各方观点',
          name:v.speaker + '：' + v.judgement,
          region:v.theme || (v.topics || []).join(' · '),
          freq:kindNames[v.kind] || '',
          value:val,
          period:m?.period ? (m.period + ' · ' + (v.source?.date || '')) : (v.source?.date || ''),
          source:v.source?.publisher || '',
          href:'#views/'+encodeURIComponent(v.id),
          extra:[brokerHint, v.speakerRole, v.quote, v.quoteZh, ...(v.topics || []), m?.name || ''].join(' '),
        });
      }
      try {
        const manifest = await (await fetch('./assets/public-data/manifest.json')).json();
        for (const s of manifest.series || []) {
          const y26Peak = s.byYear?.['2026']?.peakMW || s.peakMW;
          rows.push({
            kind:'负荷曲线',
            name:'电网实测负荷 · '+s.name,
            region:(s.region ? s.region+' · ' : '')+(s.territory || s.name),
            freq:(s.step / 60)+' 分钟',
            value:y26Peak ? '2026 峰值 '+Math.round(y26Peak).toLocaleString('zh-CN')+' MW' : '',
            period:'2025 至 '+(s.latestDate || '2026'),
            source:s.operator,
            href:'#load/'+encodeURIComponent(s.id),
            extra:['负荷 需求 曲线 2025 2026', s.id, s.region || '', s.keywords || '', s.basis || ''].join(' '),
          });
        }
      } catch { /* Load curves are left out of the index when the manifest is unavailable. */ }
      try {
        const dc = await (await fetch('./assets/public-data/datacenter-load.json')).json();
        for (const p of dc.profiles || []) {
          const s = p.seasons?.summer;
          const u = p.unit || 'MW';
          rows.push({
            kind:'数据中心负荷',
            name:'算力负荷 · '+p.name,
            region:p.region+' · '+(p.location || ''),
            freq:p.stepMinutes+' 分钟 · '+p.badge,
            value:s ? '夏峰 '+s.peakMW+' '+u+'（PUE '+s.avgPue.toFixed(2)+'）' : '',
            period:'冬夏典型周',
            source:p.operator,
            href:'#load/dc-'+encodeURIComponent(p.id),
            extra:['数据中心 算力 智算 负荷曲线 pue 液冷 风冷 github', p.id, p.region, p.location, p.basis].join(' '),
          });
        }
      } catch { /* Data center curves are optional when unavailable. */ }
      try {
        const hvac = await (await fetch('./assets/public-data/hvac-load.json')).json();
        for (const p of hvac.profiles || []) {
          const defKey = p.defaultSeason === 'winter' ? 'winter' : 'summer';
          const s = p.seasons?.[defKey] || p.seasons?.summer;
          const u = p.unit || 'MW';
          const tag = defKey === 'winter' ? '冬峰冷热 ' : '夏峰降温 ';
          rows.push({
            kind:'降温采暖负荷',
            name:'冷热负荷 · '+p.name,
            region:p.region+' · '+(p.location || ''),
            freq:p.stepMinutes+' 分钟 · '+p.badge,
            value:s ? tag+fmt(s.peakHvac)+' '+u+'（占总峰值 '+s.hvacShareAtPeakPct+'%）' : '',
            period:'冬夏典型周（168h）',
            source:p.operator,
            href:'#load/hvac-'+encodeURIComponent(p.id),
            extra:['空调 降温负荷 采暖负荷 热泵 制冷 供暖 煤改电 hvac github', p.id, p.region, p.location, p.basis].join(' '),
          });
        }
      } catch { /* HVAC cooling and heating curves are optional when unavailable. */ }
      try {
        const table = await window.LabSeriesBrowser.catalog();
        for (const s of table.series) rows.push({kind:'Wind 历史序列', name:s.name, region:s.region, freq:s.frequency, value:'', period:s.start.slice(0, 4)+' 至 '+s.end.slice(0, 7), source:s.source, href:'#series/'+encodeURIComponent(s.code), extra:s.topic+' '+s.code+' '+s.unit});
      } catch { /* The Wind catalogue is optional for the index. */ }
      try {
        const wx = await (await fetch('./data/weather/latest.json')).json();
        for (const st of wx.stations || []) {
          const fc = st.forecast14dSummary || {};
          rows.push({
            kind:'气象与度日数',
            name:st.province+' · '+st.name+'逐日气温、冷暖度日数(CDD/HDD)与降水距平',
            region:st.province,
            freq:'日度 + 月度（含未来14天预报）',
            value:'实况 '+(st.latestObsTemp ?? '—')+'℃ · 14天预报 '+(fc.minTemp ?? '—')+'~'+(fc.maxTemp ?? '—')+'℃（'+fc.alertTag+'）',
            period:'2021 至 '+wx.referenceToday+' (+14d)',
            source:'Open-Meteo ERA5 & Forecast',
            href:'#supply/weather',
            extra:['气象 气温 降温 采暖 度日数 cdd hdd 降水 来水 流域 高温 寒潮', st.name, st.province, st.role].join(' '),
          });
        }
      } catch {}
      try {
        const vp = await (await fetch('./data/literature/verified-parameters.json')).json();
        for (const pm of vp.entries || []) {
          rows.push({
            kind:'技术经济参数',
            name:pm.name,
            region:pm.region,
            freq:pm.category,
            value:'基准 '+(pm.recommendedBase ?? '—')+' ['+(pm.valueRange || []).join('~')+'] '+pm.unit,
            period:String(pm.year)+' 年基准',
            source:pm.sourceOrgOrJournal,
            href:'#literature/params',
            extra:['技术经济参数 基准 文献 pue 容量电价 储能 同时率 置信出力', pm.paramId, pm.entityId, pm.scenarioCondition].join(' '),
          });
        }
      } catch {}
      try {
        const gl = await (await fetch('./data/literature/statistical-glossary.json')).json();
        for (const g of gl.entries || []) {
          rows.push({
            kind:'统计口径说明',
            name:g.term,
            region:g.category,
            freq:'口径对照词典',
            value:g.id,
            period:'长期规范',
            source:'本平台统计口径词典',
            href:'#supply/glossary',
            extra:['统计口径 口径差异 全社会 统调 网供 蒙西 度日数', g.definition, g.usageRule].join(' '),
          });
        }
      } catch {}
      try {
        const lit = await (await fetch('./data/literature/catalog.json')).json();
        for (const p of lit.papers || []) {
          rows.push({
            kind:'学术文献跟踪',
            name:p.title,
            region:p.domain+' · '+(p.topics || []).join('/'),
            freq:(p.isOpenAccess ? 'OA开放获取 · ' : '')+(p.methods || []).join('/'),
            value:p.journal,
            period:p.pubDate,
            source:p.channel,
            href:'#literature',
            extra:['文献 期刊 论文 arxiv openalex', ...(p.authors || []), p.abstract || ''].join(' '),
          });
        }
      } catch {}
      try {
        const ct = await (await fetch('./data/knowledge/core-terms.json')).json();
        const tMap = new Map((ct.sixThemes || []).map(x => [x.id, x.name]));
        for (const t of ct.terms || []) {
          rows.push({
            kind:'知识专栏·名词口径',
            name:t.term,
            region:tMap.get(t.themeId) || '供需核心概念',
            freq:'公式与实操准则',
            value:t.id,
            period:'长期规范',
            source:t.authoritySource,
            href:'#knowledge/terms-'+encodeURIComponent(t.themeId),
            extra:['知识 统计口径 名词解释 术语', t.formulaOrRule, t.definition, t.typicalPitfall, t.usageGuide].join(' '),
          });
        }
      } catch {}
      try {
        const rc = await (await fetch('./data/calendar/release-calendar.json')).json();
        for (const c of rc.items || []) {
          rows.push({
            kind:'权威数据发布日历',
            name:c.title,
            region:c.scope === 'domestic' ? '国内权威发布' : '国际权威发布',
            freq:c.frequency+' · '+c.windowRule,
            value:'最新确认 '+c.latestConfirmedPeriod,
            period:c.nextWindowStart+' ~ '+c.nextWindowEnd,
            source:c.org,
            href:'#data/calendar',
            extra:['发布日历 发数窗口 防漏项', c.category, c.keyMetricsAndBasisTip].join(' '),
          });
        }
      } catch {}
      try {
        const ps = await (await fetch('./data/sources/primary-sources-directory.json')).json();
        const cMap = new Map((ps.categories || []).map(x => [x.id, x.name]));
        for (const s of ps.sites || []) {
          rows.push({
            kind:'一手数据源官网',
            name:s.name,
            region:s.region,
            freq:s.frequency,
            value:cMap.get(s.categoryId) || '官方一手门户',
            period:'官方网站直达',
            source:s.url,
            href:'#data/sources-nav',
            extra:['一手数据源 官网 取数 统计局 电网', s.keyData, s.basisTip].join(' '),
          });
        }
      } catch {}
      try {
        const mc = await (await fetch('./data/knowledge/mechanism-cards.json')).json();
        for (const c of mc.cards || []) {
          const docs = (c.basisDocuments || []).map(d => d.docCode).join(' · ');
          rows.push({
            kind:'知识专栏·核心机制',
            name:c.title,
            region:docs || '国家制度与市场规则',
            freq:c.reviewStatus === 'pending_manual_review' ? '本次修订待人工终审' : '人工校验 · '+c.lastManualVerifiedDate,
            value:c.id,
            period:c.effectiveAndCutoffDate.slice(0, 26)+'…',
            source:(c.basisDocuments?.[0]?.title) || '国家发改委/国家能源局',
            href:'#knowledge/mechanisms-'+encodeURIComponent(c.id),
            extra:['机制 规则 制度', docs, c.coreMechanism, c.keyParametersAndBoundaries, ...(c.watchKeywords || [])].join(' '),
          });
        }
      } catch {}
      try {
        const et = await (await fetch('./data/knowledge/empirical-tables.json')).json();
        for (const tbl of et.tables || []) {
          rows.push({
            kind:'知识专栏·经验速查表',
            name:tbl.title,
            region:'全国与重点分省实证',
            freq:tbl.rows.length+' 行逐格溯源速查表',
            value:tbl.id,
            period:'一手溯源 + 无出处标待核',
            source:'本平台知识专栏经验速查表',
            href:'#knowledge/tables-'+encodeURIComponent(tbl.id),
            extra:['经验表 速查表 降温负荷 采暖负荷 1℃弹性 煤气传导 春节负荷', tbl.provenanceRule].join(' '),
          });
        }
      } catch {}
      try {
        const dp = await (await fetch('./data/planning/domestic-plans.json')).json();
        for (const x of dp.ledgers || []) {
          rows.push({
            kind:'国内五年规划台账',
            name:x.title,
            region:x.regionName,
            freq:x.groupLabel,
            value:x.id,
            period:x.planningHorizon,
            source:x.issuingBody,
            href:'#policy/cn-plans',
            extra:['十四五 十五五 五年规划 规划台账', x.plan14thOriginal, x.actual2025Completion, x.plan15thTargets].join(' '),
          });
        }
      } catch {}
      try {
        const ip = await (await fetch('./data/planning/international-plans.json')).json();
        for (const p of ip.plans || []) {
          rows.push({
            kind:'国外能源战略规划',
            name:p.titleZh,
            region:p.countryOrOrg+' · '+p.regionGroup,
            freq:p.calendarBasis,
            value:p.planningHorizon,
            period:'校验于 '+p.lastLinkVerifiedDate,
            source:p.issuingBody,
            href:'#policy/intl-plans',
            extra:['国外规划 战略规划 财年 archive', p.titleOrig, p.elecMetricBasis, p.targets2030, p.targets2035OrLongTerm].join(' '),
          });
        }
      } catch {}
      try {
        const em = await (await fetch('./data/econ/power-economy-monitor.json')).json();
        for (const pr of (em.industrialProductsComparison?.products || [])) {
          const oct = pr.periods?.['2026-10'] || {};
          rows.push({
            kind:'电力看经济',
            name:pr.name+'（规上产量与行业用电对照）',
            region:'全国',
            freq:'月度同口径可比',
            value:(oct.output ?? '')+' '+pr.unit+'（同比 '+(oct.officialComparableYoYPct > 0 ? '+' : '')+oct.officialComparableYoYPct+'%）',
            period:'2026-10',
            source:'国家统计局 / 国家能源局',
            href:'#econ',
            extra:pr.mappedIndustry+' '+pr.couplingDiagnosis
          });
        }
        const cumulative = (em.monthlyMainTable?.periods || [])
          .filter(row => row.periodType === 'cumulative' && /^\d{4}-01_\d{2}$/.test(row.periodId))
          .sort((a,b) => b.periodId.localeCompare(a.periodId))[0];
        for (const sub of (em.emergingSubsectorsTable?.subsectors || [])) {
          const ytd = sub.observations?.[cumulative?.periodId] || {};
          rows.push({
            kind:'新动能用电',
            name:sub.id==='EMERG-05' ? '互联网数据服务（行业统计）' : sub.name,
            region:'全国',
            freq:sub.frequencyBadge,
            value:ytd.display || '未发布',
            period:cumulative?.periodLabel || '待核',
            source:sub.sourceOrg,
            href:'#econ',
            extra:sub.gbCode+' '+sub.physicalProxyNote
          });
        }
      } catch { /* optional */ }
      try {
        const mb = await (await fetch('./data/briefs/monthly-power-econ-briefs.json')).json();
        for (const b of (mb.briefs || [])) {
          rows.push({
            kind:'月度简报',
            name:b.periodTitle,
            region:'全国及重点省区',
            freq:'按两部门共同统计期整编 · 全文待核',
            value:b.issueCode,
            period:b.targetMonth,
            source:'国家统计局 + 国家能源局双源对账',
            href:'#briefs/'+encodeURIComponent(b.briefId),
            extra:(b.keyTakeaways || []).join(' ')
          });
        }
      } catch { /* optional */ }

      try {
        const st = await (await fetch('./data/short-term/short-term-reports.json')).json();
        for (const r of (st.reports || [])) {
          rows.push({
            kind:'短期迎峰保供专报',
            name:r.title,
            region:r.regionRole,
            freq:r.correction?.status || '待人工复核',
            value:r.headlineJudgment || r.coreContradiction,
            period:'原编 '+r.updatedDate+(r.correction?.date?' · 勘误 '+r.correction.date:''),
            source:'本期原文和底表见专报末尾',
            href:'#short-term/'+encodeURIComponent(r.id),
            extra:r.coreContradiction+' '+(r.sections || []).map(s => s.body).join(' ')
          });
        }
      } catch { /* optional */ }
      try {
        const wb = await (await fetch('./data/briefs/weekly-reference-briefs.json')).json();
        for (const b of (wb.briefs || [])) {
          rows.push({
            kind:'每周参阅周报',
            name:b.periodTitle,
            region:'国内外综合',
            freq:b.historyStatus==='incomplete'?'历史资料不完整 · 待复核':'周度汇编 · 引用前须复核',
            value:b.calendarAntiOmissionChecklist?.snapshotAvailable===true && Number.isInteger(b.calendarAntiOmissionChecklist.pendingCount) ? '日历待确认 '+b.calendarAntiOmissionChecklist.pendingCount+' 项':'缺少同期日历，待核',
            period:b.windowStart+' 至 '+b.windowEnd,
            source:'周报所列原发资料',
            href:'#briefs/'+encodeURIComponent(b.briefId),
            extra:(b.keyTakeaways || []).join(' ')
          });
        }
      } catch { /* optional */ }

      for (const r of rows) r.search = expand(clean([r.kind, r.name, r.region, r.freq, r.source, r.period, r.extra].join(' ')));
      index = rows;
      return rows;
    })().catch(e => { indexPromise = undefined; throw e; });
    return indexPromise;
  }

  async function render(mount) {
    mount.innerHTML = '<div class="gov-subview-bar" aria-label="数据目录与一手网站导航切换"><span class="gov-subview-label">数据导航：</span><a href="#data" aria-current="page">全站数据集与统一检索</a><a href="#data/updates">统一数据更新中心</a><a href="#data/sources-nav">一手数据源<span data-dh-total="一手数据源官网"></span></a><a href="#literature">文献题录<span data-dh-total="学术文献跟踪"></span> ↗</a><a href="#econ">前往电力看经济 ↗</a><a href="#data/calendar">数据发布日历<span data-dh-total="权威数据发布日历"></span></a></div><section class="dh"><form class="dh-search" role="search"><label for="dh-q">检索全球 35 国能源电力与电气化率、燃料量价、电网/算力/空调采暖负荷、券商研报及机构观点</label><div class="dh-box"><input id="dh-q" type="search" autocomplete="off" placeholder="输入空调、降温、采暖、热泵、电气化率、国家、电网或数据中心，例如 空调 降温、曼谷、热泵、广东、ERCOT"><span class="dh-count" aria-live="polite">正在建立索引…</span></div>' +
      '<div class="dh-quick" aria-label="常用检索">' + quick.map(q => '<button type="button" data-q="' + esc(q) + '">' + esc(q) + '</button>').join('') + '</div>' +
      '<div class="dh-kinds" role="group" aria-label="数据类别"></div></form><div class="dh-results"></div></section><div class="dh-catalog"></div>';
    window.LabResources.catalog(mount.querySelector('.dh-catalog'));
    const input = mount.querySelector('#dh-q'), out = mount.querySelector('.dh-results'), count = mount.querySelector('.dh-count'), kindsBox = mount.querySelector('.dh-kinds');
    let kind = '', shown = PAGE;
    const rows = await build();
    if (!mount.isConnected) return;
    const totals = new Map();
    for (const r of rows) totals.set(r.kind, (totals.get(r.kind) || 0) + 1);
    for (const el of mount.querySelectorAll('[data-dh-total]')) {
      const n = totals.get(el.dataset.dhTotal);
      el.textContent = n == null ? '（索引未载入）' : '（' + n + '）';
    }
    const kinds = [...totals.keys()];
    kindsBox.innerHTML = ['', ...kinds].map(k => '<button type="button" data-kind="' + esc(k) + '" aria-pressed="' + (k === kind) + '">' + (k || '全部类别') + ' <small>' + (k ? totals.get(k) : rows.length) + '</small></button>').join('');
    window.LabDataLens?.guide(kindsBox, rows);
    const recordIndex = new Map(rows.map((record, i) => [record, i]));
    function show() {
      const terms = clean(input.value).trim().split(/\s+/).filter(Boolean);
      const hits = rows.filter(r => (!kind || r.kind === kind) && terms.every(t => r.search.includes(t)));
      count.textContent = terms.length || kind ? '找到 ' + hits.length + ' 项' : '共 ' + rows.length + ' 项可检索';
      if (!terms.length && !kind) { out.innerHTML = ''; return; }
      out.innerHTML = hits.length ? '<div class="dh-tablewrap" role="region" aria-label="检索结果" tabindex="0"><table class="dh-table"><thead><tr><th scope="col">指标或观点</th><th scope="col">类别</th><th scope="col">地区或维度</th><th scope="col">频率或类型</th><th scope="col">最新值或期间</th><th scope="col">出处</th>' + (window.LabDataLens ? '<th scope="col">详情</th>' : '') + '</tr></thead><tbody>' +
        hits.slice(0, shown).map(r => '<tr><th scope="row"><a href="' + esc(r.href) + '">' + esc(r.name) + '</a></th><td><span class="dh-kind">' + esc(r.kind) + '</span></td><td>' + esc(r.region) + '</td><td>' + esc(r.freq) + '</td><td>' + (r.value ? '<b>' + esc(r.value) + '</b> ' : '') + '<small>' + esc(r.period) + '</small></td><td>' + esc(r.source) + '</td>' + (window.LabDataLens ? '<td><button type="button" data-lx-read="' + recordIndex.get(r) + '" class="ls-link" aria-label="速览 ' + esc(r.name) + '">速览</button></td>' : '') + '</tr>').join('') + '</tbody></table></div>' +
        (hits.length > shown ? '<button type="button" class="dh-more" data-more>再显示 ' + Math.min(PAGE, hits.length - shown) + ' 项（共 ' + hits.length + ' 项）</button>' : '')
        : '<p class="dh-empty">没有匹配的数据或观点。可以减少关键词，或换用指标的常用简称。</p>';
    }
    input.addEventListener('input', () => { shown = PAGE; show(); });
    mount.querySelector('.dh-search').addEventListener('submit', e => e.preventDefault());
    mount.querySelector('.dh').addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.q !== undefined) { input.value = b.dataset.q; shown = PAGE; show(); input.focus(); }
      else if (b.dataset.kind !== undefined) { kind = b.dataset.kind; shown = PAGE; mount.querySelectorAll('[data-kind]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); show(); }
      else if (b.hasAttribute('data-more')) { shown += PAGE; show(); }
    });
    show();
  }

  window.LabDataHub = {render};
})();
