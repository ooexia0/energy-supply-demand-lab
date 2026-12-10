# 能源电力供需研究平台项目规则与自动化治理规范（AGENTS.md）

本文件为 `energy-supply-demand-lab` 仓库的工程事实与质量红线基准，供全体维护者与代码智能体严格遵循（已与现网 `2026-12` 实际架构完全对齐）。

## 一、专业研究边界与写作规范红线

1. **专业定位边界**：平台严格聚焦于宏观与区域“电力看经济”分析、能源电力供需形势研判、负荷特性分析、多时间尺度电力需求预测及规划前端宏观电力电量平衡研究。
   - **不跨界事项**：不涉及 500kV/220kV/110kV 输配电网架潮流与 N-1 校核、变电站选址布点、线路走廊规划；不做全年 8760 小时逐时机组组合（UC）与经济调度（ED）生产成本模拟（现网 `#tools/load-balance` 为基于 18 个电网 8760 小时实测负荷曲线的持续负荷曲线 LDC 与尖峰爬坡聚合分析，以及基于公开典型参数的规划前端调节资源粗略成本量级参考，非投资决策模型）；不自建蒙特卡洛有效负荷承载能力（ELCC / 新能源置信容量系数）概率仿真。
2. **行业专报语感规范**：所有研究分析文本必须严格遵循 `docs/writing-style.md`，对标中国电力企业联合会（中电联）、国网能源研究院、电力规划设计总院与南方电网能源发展研究院的成熟专报语态，严禁出现生造概念词、翻译腔与公关空话。
3. **前端零留存与原图保护**：定量工具导入的本地用户数据仅限浏览器瞬时内存计算，严禁写入 `localStorage` / `sessionStorage` / `indexedDB` 或发起任何外部网络上传；顶部标志原图 `./assets/lab-wordmark.png` 保持原文件不动（仅允许通过派生资源或响应式属性优化加载）。

## 二、现网 9 个 GitHub Actions 工作流与多谷段错峰调度体系

所有定时调用 DeepSeek API 的任务 **100% 运行于官方半价空闲谷段**（工作日 `18:00—次日 09:00`、`12:00—14:00` 北京时间，以及周六、周日全天 24 小时），并开启 `DEEPSEEK_ENFORCE_OFFPEAK=1` 代码级门禁；各队列独立隔离并通过 `scripts/git_safe_commit_push.py` 执行“先拉取变基源数据、再重编衍生快照、三次退避重试推送”以杜绝写冲突：

| 序号 | 工作流文件 | 触发时间（北京时间 BJT） | 独立并发组（`concurrency.group`） | 职责说明 |
| :--- | :--- | :--- | :--- | :--- |
| 1 | `observatory.yml` | **每日清晨 05:30**（`30 21 * * *` UTC）及 `main` 推送 | `observatory-daily-main` | 每日热点总览与精选动态采集提炼、常规政策/燃料/分省数据同步、图谱与快照构建、全套校验与 GitHub Pages 部署 |
| 2 | `views.yml` | **每周六凌晨 02:00**（`0 18 * * 5` UTC） | `views-weekly-offpeak` | 行业两报（《中国电力报》《中国能源报》）与权威机构最新观点周度采集与原文逐字引语核验 |
| 3 | `policy-notes.yml` | **每周六凌晨 02:35**（`35 18 * * 5` UTC） | `policy-notes-weekly-offpeak` | 待处理国家能源电力政策五维研究要点起草与原文引语核验 |
| 4 | `domain-trends-synth.yml` | **每周日凌晨 02:00**（`0 18 * * 6` UTC） | `trends-weekly-offpeak` | `7×7`（49 篇）分区域分领域深度专报锚点重算与多轮思考合成（带提前收敛停轮与历史草稿滚动归档） |
| 5 | `weather-sync.yml` | **每日清晨 06:40**（`40 22 * * *` UTC） | `weather-hydrology-sync` | 14 城市冷暖度日数（CDD/HDD）与四大水电流域降水日常轻量增量同步（无大模型调用） |
| 6 | `literature-track.yml` | **每周二、五清晨 06:20**（`20 22 * * 1,4` UTC） | `literature-metadata-tracking` | 能源电力核心期刊论文元数据跟踪（无大模型调用） |
| 7 | `public-datasets.yml` | **每周一 08:15 & 每月 1/15 日 08:45** | `public-datasets-sync` | 全球与分省公开研究数据集定期同步（无大模型调用） |
| 8 | `intl-reports-sync.yml` | **每月 2、16 日清晨 06:10**（`10 22 1,15 * *` UTC） | `intl-reports-tracking` | 国际权威机构公开报告目录与核验基准参数同步（无大模型调用） |
| 9 | `deepseek-benchmark.yml` | 手动触发（`workflow_dispatch`） | `deepseek-benchmark-manual` | 分场景模型双盲对比评测与参数校准 |
| 10 | `wednesday-knowledge-check.yml` | **每周三凌晨 03:00**（`0 19 * * 2` UTC） | `wednesday-knowledge-check` | 机制卡关联新规只读提醒与国内外 61 套规划外链可用性非阻塞巡检 |
| 11 | `era5-35y-backfill.yml` | 手动触发（`workflow_dispatch`） | `weather-hydrology-sync` | 14 站 1991—至今 35+ 年 ERA5 冷暖度日数与流域降水十年分块断点续传回补（凑齐 1991—2020 标准 30 年常年值） |

## 三、自动发布收窄边界与每周人工抽查留痕红线

1. **允许确定性核验后自动发布的范围（仅限三类资讯摘编）**：
   - `scripts/auto_publish_verified.py` **仅允许**处理 `digest`（2026 年精选动态）、`views`（各方观点摘编）和 `policies`（日常单篇政策五维提要）；
   - 必须同时满足：① 一手原发出版方链接（严格拦截聚合器及搜狐、新浪财经、东方财富、网易、同花顺、今日头条、百家号、腾讯网、凤凰网、雪球等二次转载门户直接自动上线，二次转载源一律留存 `data/review/` 待人工核实原发出处）；② `views` 的 `quoteCheck == "exact"` 原文逐字命中、`policies` 至少 2 条 `quoteFound == True` 原文逐字命中；③ 标题、摘要与结构字段完整合规。
2. **严禁自动生成直接上线的红线范围**：
   - **【知识】专栏制度机制详解卡、通用经验速查表、国内外战略与五年规划指标台账**一律实行“人工主笔/终审签发”制度，严禁由自动化脚本直接写入线上数据或自动覆盖已核准正文；
   - **趋势专报（`data/trends/domain-trends.json`）**强制校验 `synthesisMeta.engine == "deepseek-iterative-briefing-loop"`，严禁 `trends_monograph_expander.py` 等结构化模板兜底草稿混入正式线上产物。
3. **每周自动生成抽查台账并留存人工复核记录**：
   - `auto_publish_verified.py` 每次运行自动更新 `data/review/spotcheck/weekly-spotcheck-latest.{json,md}`（分层抽取近 7 日自动发布条目并附原文链接与引语对照，同步统计被拦截的二次转载源条目），每周至少开展一次人工抽查复核留痕。

## 四、提交与发布前必跑校验命令

任何涉及数据、图谱、脚本或前端路由的改动，合并上线前必须全部通过以下校验：

```bash
python3 scripts/build_ontology_glossary.py
python3 scripts/build_knowledge_graph.py
python3 scripts/build_snapshot.py
python3 scripts/validate_public_research.py
python3 scripts/validate_ingest.py
python3 scripts/validate_ontology.py
python3 scripts/validate_step2.py
python3 scripts/validate_knowledge_graph.py
python3 scripts/validate_domain_trends.py
python3 scripts/validate_batch1.py
python3 scripts/validate_batch2.py
python3 scripts/validate_batch3.py
python3 scripts/validate_batch4.py
python3 scripts/validate_batch5.py
python3 scripts/validate_batch6.py
python3 scripts/validate_aidc_4region.py
python3 scripts/validate_snapshot_split.py
```

- **周三凌晨知识机制卡新规巡检（`wednesday-knowledge-check.yml`，北京时间周三 03:00）**：运行 `scripts/scan_mechanism_policy_alerts.py` 与 `scripts/validate_batch2.py`，对 `data/knowledge/mechanism-cards.json` 执行前后 SHA-256 只读不可变校验，新规关联提醒仅输出至 `data/review/knowledge/`；通用经验速查表（`data/knowledge/empirical-tables.json`）严格执行逐格一手出处链接绑定，无一手出处的单元格必须如实标注“待核”。
