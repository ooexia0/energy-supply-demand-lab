# 能源电力供需研究平台

平台面向能源电力供需与关联产业研究人员，以公开资料研究全球主要国家、全国及各省区，设南方五省区专题。全球主要国家一次能源与电力装机、各国终端用能电气化率、国内统计、经授权公开的 Wind 摘取、国际运营商负荷、全球数据中心与算力负荷、全球空调降温与电采暖负荷、权威机构与头部券商观点及政策原文均保留出处与数据口径。工具栏目中使用合成输入的工具和简报样例均标注“合成示例”。

## 栏目结构

导航按研究环节分为七个栏目，栏目内用二级导航切换页面（2026 年 12 月重构并接入【全球各国能源】、【各国电气化率】、【观点】栏、18 个国际电网 2025—2026【负荷曲线】、【数据中心负荷】及【降温采暖负荷】专区，方案见 `docs/redesign-plan.md` 与 `docs/views-plan.md`）。

| 栏目 | 页面与地址 | 内容 |
| --- | --- | --- |
| 总览 | `#overview`、`#overview/south` | 分省地图、供给与价格、今日动态条、热点专题、各方观点摘要、政策更新、工具入口 |
| 热点研判 | `#hotspot`、`#hotspot/aidc-power-2026`、`#hotspot/hormuz-2026`、`#hotspot/daily` | 算力中心建设与“算电协同”用电研判、霍尔木兹海峡局势研判、参数化情景测算工具及每日动态 |
| 数据 | `#data`（目录与统一检索）、`#demand`、`#demand/cn`、`#world`、`#world/elec`、`#energy`、`#atlas`、`#load`、`#load/dc`、`#load/hvac`、`#series` | 全球 35 个经济体与国内 31 省区用电需求及发用电平衡（2000—2026）、全球能源电力全景、各国电气化率专题、62 组煤油气量价、31 省发电、18 个国际电网负荷、9 组数据中心负荷库、10 组全球空调降温与电采暖负荷库、Wind 历史序列 |
| 政策 | `#policy`、`#policy/<id>` | 政策库，已整理要点的文件默认显示研究要点 |
| 观点 | `#views`、`#views/broker`、`#views/reports`、`#views/compare` | 最新观点（按八大研究维度、券商/投行研报及七类发言主体筛选）、定期报告与券商年度策略登记表、十一组多机构与券商预测对照 |
| 研究 | `#knowledge`、`#research`、`#briefs` | 研究专题、方法与前沿、成果样例 |
| 工具 | `#tools`、`#tools/fuel`、`#tools/econ`、`#tools/forecast`、`#tools/security` | 燃料成本测算、用电增长分解、月度用电预测、广东电量平衡校核，均读取平台实测数据；各工具下附原合成算例作方法演示 |

旧地址自动跳转：`#resources` → `#data`，`#resources/observations` → `#series`，`#resources/products` → `#briefs`，`#resources/models` → `#tools`，`#resources/<数据集id>` → `#data/<数据集id>`，`#experiment/<id>` → `#tools/<id>`。数据、政策、观点、研究和工具页的页头导语由最新数据生成，随数据更新。

## 监测与同步

- **全球主要国家与国内 31 省区用电需求专区（`#demand`、`#demand/cn`）**：由 `scripts/electricity_demand_data.py` 融合 Ember 全球电力年度/月度需求数据库（2000—2026-11）、OWID / Energy Institute 人均用电与跨境电量交换序列、美国 EIA 与欧盟 Eurostat 终端分部门用电表、国家能源局（NEA）与中电联（CEC）全国及四部门电力消费统计、各省统计公报及 Power-Lab 开源月度库，生成 `assets/public-data/electricity-demand.json`、`world-electricity-demand.csv` 与 `china-provincial-demand.csv`：
  - **全球 35 个经济体用电（`#demand`）**：涵盖 31 个主要国家及全球、G20、欧盟、东盟 4 大基准 2000—2025 年用电总需求（TWh）、人均用电量（kWh/人）、跨境净受入与自给率、2023—2026 年 11 月逐月高频追踪，以及中美欧等 12 个代表经济体工业/商业公共/居民家庭/交通农林终端用电结构横比。
  - **全国及 31 省区全社会用电与发用电平衡（`#demand/cn`）**：收录全国 2025 年首破 10 万亿千瓦时（103,682 亿千瓦时）及 2026 年 1—10 月（89,442 亿千瓦时）分产业结构，31 个省级行政区 2007—2025 年全社会用电量、2025 年“用电 − 规上发电”净受入/净外送平衡格局、常住人口人均用电量、“十四五”复合增速，以及 2006-03 至 2023-12 共 214 期全覆盖月度序列（广东、海南延伸至 2026 年 10 月，含冀北/冀南、蒙西/蒙东分网序列）。
- **全球主要国家能源全景与电气化率专题（`#world`、`#world/elec`）**：由 `scripts/world_energy_data.py` 融合 Energy Institute《世界能源统计年鉴 2026》（OWID 新版目录）、Enerdata 全球能源统计年鉴（IEA/联合国终端能源平衡表）、中电联《中国电气化年度发展报告 2026》、欧盟 Eurostat/Ember 分部门电气化库、美国 EIA 终端部门用能表及 Ember 全球电力与新车电动化高频库，覆盖亚太、东南亚六国、北美、欧洲十国、中东欧亚与新兴经济体共 **31 个主要国家** 及 **全球、G20、欧盟 27 国、东盟十国 4 大基准**：
  - **能源与电力全景（`#world`）**：2010—2025 年一次能源消费结构、煤油气产量与自给率、分电源装机容量（GW）与发电量（TWh）、度电碳强度及 2024—2026 年 11 月逐月电力跟踪。
  - **各国电气化率专题（`#world/elec`）**：2000—2025 年终端能源消费电气化率（TFEC %）、国内/欧盟剔除化工原料口径与发电占一次能源比重三口径对照、中·美·欧工业/建筑/交通三大终端部门电气化率横比、清洁终端电气化率（终端电气化 × 清洁发电占比）、2015—2026 新车电动化渗透率（BEV+PHEV %）及世界银行人口通电率，另导出 `assets/public-data/world-electrification.csv`。
- **多维电力负荷曲线专区（`#load`、`#load/dc`、`#load/hvac`）**：涵盖北美、欧洲、亚太 18 个国际电力系统 2025—2026 实测负荷曲线、9 组全球数据中心与智算集群负荷/PUE 序列（`scripts/datacenter_load_data.py`），以及由 `scripts/hvac_load_data.py` 构建的 **10 组全球空调降温与电采暖逐时负荷曲线**（国内多房间实测/广东大湾区/京津冀双峰、东南亚曼谷 CU-BEMS 31 台独立空调分项电表/新加坡 NUS 热带校舍与公寓电表、欧美 NREL/CityLearn 湿热社区与加州 ResStock 户用拆分、得州 ERCOT 与法国 RTE 电网基线剥离、德国 OPSD When2Heat 热泵电采暖与动态 COP），配套四大国际电网气温 V 型弹性散点与 15 套开源仓库索引。
- **一次能源量价监测（`#energy`）**：`scripts/sync_energy.py` 每日自动核对全球及主要资源国煤炭、石油、天然气年度产量（至 2025 年），以及布伦特原油、WTI 原油、迪拜原油、Henry Hub 天然气、欧洲 TTF 天然气、日本 LNG 进口均价、澳大利亚动力煤、南非动力煤（月度至 2026 年 11 月）和全国及南方五省区共 62 组供给与价格序列。
- **国家政策**按规划与供需平衡、一次能源与保供、电力市场与价格、灵活调节与需求响应、清洁消纳与低碳转型分类。政策库分别展示文件公开日、政策重点、供需研究影响与原文。程序从官方栏目发现新增文件，待研判条目经核对后才列入首页精选。
- **空间趋势**按行政区边界和统计期对全国分省发电量着色。Ember 汇编内地 31 个省级地区月度（2016 年起）和年度（2011 年起）发电量。南方五省区专题还可查看公开年鉴中的原煤、原油、天然气产量。未披露值保留为空。

每天北京时间 **07:37** 由 GitHub Actions 检查公开来源。国家统计局能源生产按月发布，流通领域价格按旬发布，其他来源按各自周期发布。页面分别记录采集状态和实际观测期。来源不可用时沿用已有观测并保留状态，重试不会删除已核实的历史。

维护入口是 GitHub Actions 的 **Energy observatory** 工作流。可手动运行并选择刷新数据。采集器独立运行，以减少上游临时中断的影响。数据校验通过后生成浏览器快照并发布到 GitHub Pages。

```sh
python scripts/refresh_data.py
python scripts/world_energy_data.py
python scripts/hvac_load_data.py
python scripts/sync_policy_text.py
python scripts/build_snapshot.py
python scripts/package_site.py
```

## 运行

在仓库根目录或已打包的 `_site` 中通过 HTTP 提供静态文件，例如运行 `python -m http.server`。从 GitHub Pages 设置中选择 GitHub Actions 发布，托管工作流位于 `.github/workflows/observatory.yml`。
