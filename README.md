# 能源电力供需研究平台

平台面向能源电力供需与关联产业研究人员，以公开资料研究全球主要国家、全国及各省区，设南方五省区专题。全球主要国家一次能源与电力装机、各国终端用能电气化率、国内统计、经授权公开的 Wind 摘取、国际运营商负荷、全球数据中心与算力负荷、全球空调降温与电采暖负荷、权威机构与头部券商及《中国电力报》《中国能源报》2026 全年评论观点、政策原文均保留出处与数据口径。工具栏目中使用合成输入的工具和简报样例均标注“合成示例”。

## 栏目结构

导航按研究环节分为七个栏目，栏目内用二级导航切换页面（2026 年 12 月重构并接入【全球各国能源】、【各国电气化率】、【观点】栏、18 个国际电网 2025—2026【负荷曲线】、【数据中心负荷】、【降温采暖负荷】专区及下阶段建设【气象保供】、【文献与图谱词表】、【四大定量分析与回测工作台】，方案见 `docs/redesign-plan.md`、`docs/views-plan.md` 与 `docs/next-stage-plan.md`）。

| 栏目 | 页面与地址 | 内容 |
| --- | --- | --- |
| 总览 | `#overview`、`#overview/south` | 分省地图、供给与价格、今日动态条、热点专题、各方观点摘要、政策更新、核心定量回测工具入口 |
| 热点研判 | `#hotspot`、`#hotspot/aidc-power-2026`、`#hotspot/hormuz-2026`、`#hotspot/daily` | 算力中心建设与“算电协同”用电研判、霍尔木兹海峡局势研判、参数化情景测算工具及每日动态（2026 全年 113 日 / 220 条按月检索归档与每日自动核验发布闭环） |
| 数据 | `#data`（目录与统一检索）、`#demand`、`#demand/cn`、`#world`、`#world/elec`、`#energy`、`#supply`（保供与气象水文）、`#atlas`、`#load`、`#load/dc`、`#load/hvac`、`#series` | 全球 35 个经济体与国内 31 省区用电需求及发用电平衡（2000—2026）、全球能源电力全景、各国电气化率专题、62 组煤油气量价、14 站十年期气象度日数与四大水电流域降水距平、31 省发电、18 个国际电网负荷、9 组数据中心负荷库、10 组全球空调降温与电采暖负荷库、180 项 Wind 历史序列 |
| 政策 | `#policy`、`#policy/<id>` | 国家政策库：五维研究要点、642篇官方与受邀高校/智库/电网及能源企业系列权威解读（支持五类机构一键筛选）、标准公文版式全文与附表 |
| 观点 | `#views`、`#views/press`、`#views/broker`、`#views/reports`、`#views/compare` | 501 条经逐字核验最新观点（含《中国电力报》157 条与《中国能源报》156 条共 313 条 2026 年 1—12 月全年专栏评论与专家访谈，支持按八大研究维度、月份、两报单选及券商投行筛选）、定期报告与券商年度策略登记表、十一组多机构与券商预测对照 |
| 研究 | `#trends`（现状与趋势综论）、`#knowledge`、`#graph`、`#literature`、`#ontology`、`#research`、`#briefs` | **全球及主要国家分领域现状与趋势综论（`#trends`，全球总览/中国[含南方五省区]/美国/欧盟/日本/印度/东盟十国 × 能源发展/电力需求/电源建设/能源电力规划/经济产业发展/需求预测专题/新兴业态与市场机制 7×7 全矩阵共 49 篇六维深度专论（篇均 1,620+ 字，支持云端 deepseek-v4-pro 最大思考强度 reasoning_effort=max 合成与自动核验发布），配套桑基能量流、35国动态轨迹气泡、装机新增退役双向图、规划六维雷达、多机构预测扇形与连续上调轨迹图、产业电耗与新兴业态双模热力矩阵共 6 套交互图表，支持白底 SVG/高清 PNG 导出并与 `#views` 原始引语严格区分）**、研究专题、**一期纯规则可机械验证领域知识图谱（`#graph`，600 个规范实体、806 条确定性有向边、1—2 跳局部关联子图与传导路径追踪器，并内嵌于 `#policy`、`#energy`、`#series` 与 `#tools/params`）**、学术文献题录跟踪与关键技术经济参数库（10 套旗舰报告、36 项基准参数及 `data/ingest/` 准入红线）、七类标准实体词表、方法与前沿、成果样例 |
| 工具 | `#tools`、`#tools/weather-norm`、`#tools/lmdi-econ`、`#tools/load-balance`、`#tools/params` 及 `#tools/fuel`、`#tools/econ`、`#tools/forecast`、`#tools/security` | **四大核心定量分析与回测工具**（月度电量气象还原与春节日历修正[含24个月样本外滚动回测]、10省区标准 LMDI 无残差分解与国家投入产出表16部门产业链拉动速算、8760h多维负荷叠加与LDC尖峰50/300h平衡校核、36项权威技术经济参数区间对比与导出，全部配备本地非公开数据浏览器内存零留存保护）及四项专题快捷测算器 |

旧地址自动跳转：`#resources` → `#data`，`#resources/observations` → `#series`，`#resources/products` → `#briefs`，`#resources/models` → `#tools`，`#resources/<数据集id>` → `#data/<数据集id>`，`#experiment/<id>` → `#tools/<id>`。数据、政策、观点、研究和工具页的页头导语由最新数据生成，随数据更新。

## 监测与同步

- **全球主要国家与国内 31 省区用电需求专区（`#demand`、`#demand/cn`）**：由 `scripts/electricity_demand_data.py` 融合 Ember 全球电力年度/月度需求数据库（2000—2026-11）、OWID / Energy Institute 人均用电与跨境电量交换序列、美国 EIA 与欧盟 Eurostat 终端分部门用电表、国家能源局（NEA）与中电联（CEC）全国及四部门电力消费统计、各省统计公报及 Power-Lab 开源月度库，生成 `assets/public-data/electricity-demand.json`、`world-electricity-demand.csv` 与 `china-provincial-demand.csv`。
- **全球主要国家能源全景与电气化率专题（`#world`、`#world/elec`）**：由 `scripts/world_energy_data.py` 融合 Energy Institute《世界能源统计年鉴 2026》（OWID 新版目录）、Enerdata 全球能源统计年鉴（IEA/联合国终端能源平衡表）、中电联《中国电气化年度发展报告 2026》、欧盟 Eurostat/Ember 分部门电气化库、美国 EIA 终端部门用能表及 Ember 全球电力与新车电动化高频库，覆盖 **31 个主要国家** 及 **全球、G20、欧盟 27 国、东盟十国 4 大基准**。
- **多维电力负荷曲线专区（`#load`、`#load/dc`、`#load/hvac`）**：涵盖北美、欧洲（保持各国公开源直连，不依赖限速实时统一 API）、亚太 18 个国际电力系统 2025—2026 实测负荷曲线、9 组全球数据中心与智算集群负荷/PUE 序列（`scripts/datacenter_load_data.py`），以及 10 组全球空调降温与电采暖逐时负荷曲线（`scripts/hvac_load_data.py`）。
- **一次能源量价与保供气象监测（`#energy`、`#supply`）**：每日自动核对 62 组国际国内煤油气量价，衔接 Open-Meteo ERA5 十年期（2017—至今）历史再分析、近况实况与 14 天预报计算 14 站 CDD/HDD 度日数与四大水电流域降水距平，并盘活存量 180 条序列中的电煤日耗/库存可用天数、秦广海运煤运价、供粤三大接收站 LNG 挂牌价与南方五省电经实绩。
- **定量分析回测工作台与公开对标整编（`#tools`、`data/ingest/`）**：依托经 `validate_ingest.py` 校验入库的国家统计局非竞争型投入产出电力传导矩阵（`china-io-power-linkage-2020.json`）、全国与南方五省区及苏浙鲁川分产业不变价增加值与行业用电整编库（`provincial-sector-benchmarks.json`），以及 `sync_intl_reports.py` 归集的 IEA、EIA、Ember、NREL ATB、LBNL、NERC LTRA、ENTSO-E ERAA 与中电联 36 项技术经济基准参数，支撑四套核心定量回测与校核工具运行。

全站通过 GitHub Actions 定时流水线按数据源发布频率实行**错峰分级自动更新**：

0. **每季度及四大旗舰报告/五年规划白名单局部触发的现状趋势综论起草（`domain-trends-synth.yml`）**：先由 Python 预计算统计锚点底表再调用 `secrets.DEEPSEEK_API_KEY` 合成并执行站内实体 ID 与数值一致性硬性拦截校验，存入 `data/review/trends/` 待人工复核定稿。
1. **每月 1、15 日国际公开报告与开源负荷集跟踪（`intl-reports-sync.yml`，北京时间 `06:10`）**：更新国际权威机构公开报告元数据、36+ 项技术经济基准参数表与 Zenodo 最新公开电力负荷数据集索引。
2. **每周二、五学术文献题录跟踪（`literature-track.yml`，北京时间 `06:20`）**：自动跟踪 OpenAlex、Crossref 核心电力/能源经济期刊与 arXiv（`eess.SY`）题录摘要与方法标签。
3. **每日早间气象水文与度日数同步（`weather-sync.yml`，北京时间 `06:40`）**：更新 14 个代表站 2017 年以来逐月度日数、流域降水距平与未来 14 天预报。
4. **每日动态、观点与政策五维研判自动采集、确定性原文核验与自动入库发布闭环（`views.yml` `07:05`；`observatory.yml` `07:37`；`policy-notes.yml` `09:20`）**。
5. **每周一 / 半月度高频国际负荷与分省发用电刷新（`public-datasets.yml` `08:15` / `08:45`）**。

```sh
python scripts/sync_weather.py --start-year 2017
python scripts/sync_intl_reports.py
python scripts/validate_ingest.py
python scripts/validate_ontology.py
python scripts/validate_step2.py
python scripts/build_snapshot.py
python scripts/package_site.py
```

## 运行

在仓库根目录或已打包的 `_site` 中通过 HTTP 提供静态文件，例如运行 `python -m http.server`。从 GitHub Pages 设置中选择 GitHub Actions 发布，托管工作流位于 `.github/workflows/observatory.yml`。
