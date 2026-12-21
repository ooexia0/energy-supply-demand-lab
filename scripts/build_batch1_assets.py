#!/usr/bin/env python3
"""Batch 1 Curated Asset Builder:
1. `data/knowledge/core-terms.json`: First-batch 30 high-frequency professional terms & statistical basis items,
   strictly anchored to the 6 power supply-demand themes and verified Knowledge Graph entity IDs.
2. `data/calendar/release-calendar.json`: 35 domestic & international authoritative routine statistical & flagship
   report release windows, dynamically linked to in-platform auto-synced datasets where available.
3. `data/sources/primary-sources-directory.json`: 84 verified primary official data source portals across 8 categories
   (zero secondary repost portals).
"""
from __future__ import annotations

import csv
import datetime as dt
import json
from pathlib import Path

if __package__:
    from . import nea_actuals
else:
    import nea_actuals

ROOT = Path(__file__).resolve().parents[1]

SIX_THEMES = [
    {
        "id": "demand_load",
        "order": 1,
        "name": "需求与负荷特性",
        "shortName": "需求与负荷",
        "summary": "全社会/统调/网供负荷口径、负荷率与同时率换算、尖峰持续曲线（LDC）、冷暖度日数与气温负荷弹性。",
        "defaultKgNode": "TECH-LOAD-HVAC",
    },
    {
        "id": "fuel_cost",
        "order": 2,
        "name": "一次能源量价与成本传导",
        "shortName": "一次能源与成本",
        "summary": "电煤热值折算与存煤可用天数、供电标准煤耗、LNG 气化热值换算、煤气发电边际燃料成本与价差。",
        "defaultKgNode": "FUEL-COAL-THERMAL",
    },
    {
        "id": "supply_flex",
        "order": 3,
        "name": "电源结构与灵活调节",
        "shortName": "电源与灵活调节",
        "summary": "新能源高峰置信容量（ELCC）、水文来水保证率与保证出力、流域面雨量与梯级蓄能、弃风弃光与受阻电量。",
        "defaultKgNode": "TECH-GEN-HYDRO",
    },
    {
        "id": "market_price",
        "order": 4,
        "name": "电力市场与电价机制",
        "shortName": "电力市场与电价",
        "summary": "节点边际电价（LMP）、现货竞价空间、中长期带曲线差价结算、136号文机制电量、两部制容量电价与代理购电。",
        "defaultKgNode": "POL-MECH-SPOT-MKT",
    },
    {
        "id": "green_carbon",
        "order": 5,
        "name": "绿证与非化石能源消费核算",
        "shortName": "绿证与碳核算",
        "summary": "可交易绿证与无偿划转绿证边界、可再生消纳责任权重、非化石能源消费跨省绿证抵扣、三类电力碳排放因子。",
        "defaultKgNode": "POL-MECH-RPS-GEC",
    },
    {
        "id": "basis_method",
        "order": 6,
        "name": "统计口径与规划方法",
        "shortName": "统计口径与方法",
        "summary": "发—上—受—售—全社会五级电量损耗闭环、规上发电与全口径差异、春节日历修正、煤耗法/当量法、LMDI与投入产出法。",
        "defaultKgNode": "IND-MACRO-ALL",
    },
]


def build_core_terms() -> dict:
    terms = [
        {
            "id": "TERM-01",
            "term": "发电量—上网电量—受电量—售电量—全社会用电量（五级电量损耗扣减闭环）",
            "themeId": "basis_method",
            "kgEntityIds": ["IND-MACRO-ALL", "DOC-SRC-CEC", "DOC-SRC-NEA"],
            "formulaOrRule": "上网电量 ＝ 发电量 ×（1 － 综合厂用电率）；省内网供可供电量 ＝ 本地公用上网电量 ＋ 跨省净受入落地电量；电网售电量 ＝ 网供可供电量 － 省内输配线损电量；全社会用电量 ＝ 电网售电量 ＋ 企业自备电厂自发自用电量 ＋ 计入全口径的分布式电源自发自用电量 ＋ 输配网损电量。",
            "definition": "电力从电厂发电机端到终端用户电表经历厂用电、跨省输电网损、省内输配线损三道物理损耗，并叠加自备电厂与屋顶分布式自发自用分支，构成电力电量平衡表最核心的五级核算链条。",
            "typicalPitfall": "常见错误是直接把“本地发电量 ＋ 跨省受电量”当作“全社会用电量”，漏扣 4.5%—6% 的燃煤厂用电率或漏计跨省特高压 3%—6% 的输电线损，导致省间平衡表出现百亿千瓦时级闭合差。",
            "usageGuide": "编制分省月度/年度电量平衡表时，必须先统一折算至“受端落地侧（或上网侧）”后再做加减；跨省送受电须明确标明是“送端上网口计量”还是“受端落地口计量”。",
            "authoritySource": "中电联《电力工业统计资料汇编》指标解释、国家能源局电力供需统计制度",
            "relatedRoutes": ["#demand/cn", "#knowledge/cases"],
        },
        {
            "id": "TERM-02",
            "term": "全社会用电量 vs 国家统计局规模以上工业发电量",
            "themeId": "basis_method",
            "kgEntityIds": ["IND-MACRO-ALL", "DOC-SRC-NBS", "DOC-SRC-NEA", "TECH-GEN-DPV"],
            "formulaOrRule": "全口径发电量 ≈ 统计局规上工业发电量 ＋ 户用及规下工商业分布式光伏发电量 ＋ 规下小水电与分散生物质发电量。",
            "definition": "全社会用电量由国家能源局与中电联按全口径统计（覆盖一二三产全部法人与个体用电、规下小微企业、分布式自发自用计入部分及城乡居民用电）；国家统计局每月15日左右发布的“发电量”仅统计年主营业务收入2000万元及以上的规模以上工业企业发电量。",
            "typicalPitfall": "近年户用与规下屋顶分布式光伏装机迅猛增长，其发电量不纳入统计局“规上发电量”，导致全国及鲁、苏、浙、冀等省经常出现“全社会用电量同比增速比规上发电量增速高出 1.5—2.5 个百分点”的表观背离。",
            "usageGuide": "研判宏观与终端用电需求景气一律采用国家能源局全社会用电量；开展发用电平衡对账时必须采用中电联全口径发电量或显式补回规下分布式光伏估算电量。",
            "authoritySource": "国家统计局工业能源统计报表制度、国家能源局月度全社会用电量发布说明",
            "relatedRoutes": ["#demand/cn", "#data/energy-statistics"],
        },
        {
            "id": "TERM-03",
            "term": "全社会最大负荷 vs 统调最高用电负荷 vs 网供负荷",
            "themeId": "demand_load",
            "kgEntityIds": ["TECH-GEN-DPV", "IND-MACRO-ALL", "DOC-SRC-CEC"],
            "formulaOrRule": "全社会实际总负荷 ≈ 公用电网网供负荷 ＋ 低压分布式光伏实时自发自用出力 ＋ 企业自备电厂实时自用出力；统调最高负荷为省级及以上调度直调/统调口径承担的最高功率。",
            "definition": "全社会负荷反映经济社会终端用电设备同时运行的真实总功率；统调负荷反映主网统调机组与跨省受电需平衡的功率；网供负荷反映公用配电网向下级用户实际下网供电的净功率。",
            "typicalPitfall": "晴热天午间 11:30—14:30 屋顶分布式光伏大发时，网供负荷被大幅抵扣形成“鸭子腹”甚至午间低谷；一旦遭遇台风外围阴雨或雷暴云团遮蔽，分布式出力骤降数百万千瓦，网供负荷瞬间反跳，若误把晴天网供负荷当作真实总需求会严重低估阴雨天保供缺口。",
            "usageGuide": "分析现货市场午间零电价与调峰压力看“网供负荷”；评估全社会生产降温真实规模及“十五五”规划负荷增长，必须还原分布式光伏与自备电厂遮蔽后的“全社会最大负荷”，并在对比表中将全社会负荷与统调负荷分列。",
            "authoritySource": "《电力系统安全稳定导则》、各省电力调度控制中心迎峰度夏运行口径",
            "relatedRoutes": ["#load", "#tools/load-balance"],
        },
        {
            "id": "TERM-04",
            "term": "平均负荷率（日/月/年负荷率）与最小负荷率（峰谷差率）",
            "themeId": "demand_load",
            "kgEntityIds": ["IND-MACRO-ALL", "TECH-LOAD-HVAC"],
            "formulaOrRule": "日平均负荷率 γ ＝ 日平均负荷 ÷ 日最大负荷 ＝ 日用电量 ÷（24 × 日最大负荷）；年平均负荷率 ＝ 年用电量 ÷（8760 × 年最大负荷）；日峰谷差率 ＝（日最大负荷 － 日最小负荷）÷ 日最大负荷 ＝ 1 － 最小负荷率。",
            "definition": "刻画负荷曲线平坦或尖耸程度的核心无量纲指标：负荷率越接近 1（或 100%），说明负荷越平稳、设备利用小时越高；负荷率越低、峰谷差率越大，说明尖峰越突出、系统调峰与顶峰容量代价越高。",
            "typicalPitfall": "高载能连续生产省份（如内蒙古、云南、青海）年负荷率可达 0.78—0.86，而三产居民与空调占比较高的受端省份（如浙江、江苏、广东、北京）年负荷率往往仅 0.62—0.71；若跨省套用同一负荷率由年电量反推最高负荷，会产生 15% 以上的峰值预测误差。",
            "usageGuide": "由中长期电量预测推算最高负荷时，必须考虑第三产业、居民空调与无序快充占比上升导致的“年平均负荷率趋势性走低（即最高负荷增速快于用电量增速）”效应。",
            "authoritySource": "《电力工程电气设计手册》、电力规划设计总院负荷预测技术导则",
            "relatedRoutes": ["#load", "#tools/load-balance"],
        },
        {
            "id": "TERM-05",
            "term": "同时率与参差率（系统级、变电层级与新兴负荷折算）",
            "themeId": "demand_load",
            "kgEntityIds": ["TECH-DC-TRAIN", "TECH-DC-INFER", "TECH-LOAD-EV-FAST"],
            "formulaOrRule": "同时率 K_s ＝ 组合系统综合最大负荷 ÷ ∑各子区域（或各用户）各自最大负荷之和（恒 ≤ 1，参差率 ＝ 1 ÷ K_s ≥ 1）；新动能对系统晚峰有效增量 ＝ ∑（额定报装容量 × 投产达产率 × 单体运行负载率 × 计入系统晚峰同时率）。",
            "definition": "不同地区、不同行业或不同用户的最大负荷并不在同一时刻发生，综合最大负荷与各分项最大负荷代数和之比即为同时率，是将报装容量或分项峰值折算为全网最高负荷的关键系数。",
            "typicalPitfall": "把全省算力中心报装容量或充电桩额定总功率按 100% 直接相加计入全省晚峰负荷，是新动能负荷预测最常见的虚高来源（实际上公共快充站群晚峰同时率通常仅 15%—30%，算力园区上架达产与综合运行同时率多在 55%—80%）。",
            "usageGuide": "开展省网叠加新动能负荷测算时，必须分层区分“单体设备负载率”与“落入全网夏冬晚峰窗口的系统同时率”，严禁用报装批复总容量直接等额叠加。",
            "authoritySource": "国家标准《城市电力规划规范》、平台已核录 36 项权威技术经济基准参数表",
            "relatedRoutes": ["#tools/params", "#hotspot/aidc-power-2026"],
        },
        {
            "id": "TERM-06",
            "term": "负荷持续曲线（LDC）与尖峰前 50 / 100 / 300 小时特征",
            "themeId": "demand_load",
            "kgEntityIds": ["TECH-LOAD-HVAC", "TECH-STORAGE-LFP", "TECH-FLEX-INDDR"],
            "formulaOrRule": "将全年 8760 小时实测负荷（或扣除风光后的净负荷）按从大到小降序排列绘制而成；尖峰 95% 以上负荷通常全年累计持续不足 50—80 小时，尖峰电量占全年总电量比重往往低于 0.3%—0.5%。",
            "definition": "把时间序列顺序隐去、专门展示不同负荷水平全年累计持续小时数的经典供需分析工具，用于界定基荷电源、腰荷电源、短时顶峰电源与需求响应的合理分工边界。",
            "typicalPitfall": "仅看全年尖峰持续 50 小时就简单推论“只需建 2 小时储能即可替代顶峰气电/煤电”，忽略了极端连续酷暑或寒潮期间日最高负荷连续 5—7 天高位平台运行、单日尖峰持续 4—6 小时且夜间难以满充满放的时序连续性约束。",
            "usageGuide": "用 LDC 识别“全年仅几十小时的针状空调尖峰”（适合市场化需求响应与短时储能削峰）非常直观，但涉及跨日连续枯水寒潮保供定容时，仍须结合连续多日逐时时序校核。",
            "authoritySource": "电力系统规划经典负荷持续曲线方法、国家发改委《电力负荷管理办法》5%需求响应目标测算口径",
            "relatedRoutes": ["#tools/load-balance", "#load/hvac"],
        },
        {
            "id": "TERM-07",
            "term": "降温度日数（CDD24/CDD26）、采暖度日数（HDD18）与 1℃ 气温负荷弹性",
            "themeId": "demand_load",
            "kgEntityIds": ["TECH-LOAD-HVAC", "REG-CN-GD", "DOC-SRC-NEA"],
            "formulaOrRule": "月度 CDD_T0 ＝ ∑ max(0, 日均温 － T0)（国内常用 T0＝24℃ 或 26℃）；月度 HDD_18 ＝ ∑ max(0, 18℃ － 日均温)；高温区间 1℃ 负荷弹性 ＝（单位升温引起的最高负荷或日均电量增幅）÷ 基准负荷。",
            "definition": "将逐日超过（或低于）人体舒适阈值的温度偏差对全月进行积分累加，比算术月平均气温更能准确刻画热浪与寒潮对空调、电采暖电量的非线性拉动。",
            "typicalPitfall": "两个月均温同为 27.0℃ 的月份，若甲月每天恒定 27℃（CDD26＝30），乙月上半月阴雨 23℃、下半月酷暑 31℃（CDD26＝75），乙月实际降温电量比甲月高出一倍以上；用月均温做回归会严重漏估半月型极端热浪。",
            "usageGuide": "月度用电增速气象还原一律采用逐日累加的月度 CDD/HDD 序列；还须注意气温超过 35℃ 后的“空调满载饱和钝化”与湿度闷热耦合效应。",
            "authoritySource": "国家气候中心能源气象服务规范、平台 14 个重点城市与流域站点 ERA5 度日库",
            "relatedRoutes": ["#supply/weather", "#tools/weather-norm"],
        },
        {
            "id": "TERM-08",
            "term": "1—2 月累计统计、法定春节停工复工错期与闰年日历效应",
            "themeId": "basis_method",
            "kgEntityIds": ["IND-MACRO-ALL", "DOC-SRC-NBS"],
            "formulaOrRule": "常温同日历内生增速 ＝ 表观同比增速 － 气象度日异动贡献 － 春节落月停工权重差贡献 － 闰年天数贡献（闰年2月29日使2月单月表观电量自然多出约 1/28 ≈ 3.57%，使全年多出约 0.27%）。",
            "definition": "公历 1 月与 2 月之间农历春节每年在 1 月下旬至 2 月中旬间移动，导致工业停工放假与元宵后复工爬坡窗口在 1 月和 2 月之间大幅摇摆；国家统计局工业与发电量每年不单独发布 1 月数据，统一于 3 月中旬发布 1—2 月合并值。",
            "typicalPitfall": "若上年春节在 1 月底、当年春节在 2 月中旬，当年 1 月单月工业用电表观同比可冲高至 +15% 以上、2 月单月跌至 -10% 以下，若在单月快报中直接解读为“制造业景气反转”会产生严重误判。",
            "usageGuide": "每年一季度用电分析必须坚持“1—2 月合并通算 ＋ 剔除闰年多一天效应 ＋ 观察正月初一至正月二十农历对齐负荷恢复曲线”三项准则。",
            "authoritySource": "国家统计局月度工业统计季节调整说明、平台气象与春节日历还原工具",
            "relatedRoutes": ["#tools/weather-norm", "#demand/cn"],
        },
        {
            "id": "TERM-09",
            "term": "发电煤耗法 vs 电热当量法（一次能源消费与非化石比重折算双口径）",
            "themeId": "basis_method",
            "kgEntityIds": ["DOC-SRC-NBS", "DOC-SRC-IEA", "POL-MECH-CARBON-DUAL"],
            "formulaOrRule": "电热当量法：1 万千瓦时电力恒定折合 1.229 吨标准煤（热功当量 3600 kJ/kWh）；发电煤耗法：1 万千瓦时水核风光一次电力按当年全国火电平均供电标准煤耗折算（如 302 克标煤/千瓦时 → 3.02 吨标准煤，约为当量法的 2.46 倍）。",
            "definition": "将水电、核电、风电、光伏等非化石一次电力折算为标准煤计入全国一次能源消费总量时的两种国际与国内并行核算方法。",
            "typicalPitfall": "我国国家统计局核算“一次能源消费总量”与“非化石能源占一次能源消费比重（如2025年约20%、2030年25%目标）”统一采用**发电煤耗法**；而 IEA 终端能源平衡表多采用电热当量法（核电按33%热效率、风光水按100%电热当量），混用两套口径会使非化石能源占比凭空相差 6—9 个百分点。",
            "usageGuide": "国内政策目标跟踪（如“十五五”非化石能源消费比重考核）严格按国家统计局**发电煤耗法**；跨国与 IEA/Energy Institute 对标一次能源总量时需核明各自折算惯例（EI 年鉴对可再生电力采用 ~38% 热效率投入当量系数）。",
            "authoritySource": "国家统计局《中国能源统计年鉴》附录折标煤系数说明、国家发改委非化石能源目标考核口径",
            "relatedRoutes": ["#world", "#policy"],
        },
        {
            "id": "TERM-10",
            "term": "终端用能电气化率（电能占终端能源消费比重）国内外口径差异",
            "themeId": "basis_method",
            "kgEntityIds": ["DOC-SRC-CEC", "DOC-SRC-IEA", "REG-GLB-CHN"],
            "formulaOrRule": "终端用能电气化率 ＝ 终端电力消费折标量 ÷ 终端能源消费总量（均在终端消费环节统一采用**电热当量法** 1.229 tce/万kWh 折算；核心差异在于分母是否扣除石脑油、乙烷、煤化工原料等“非能源用途原料用能”）。",
            "definition": "衡量工业、建筑、交通等终端用能部门以电能替代煤炭、石油、天然气直接燃烧水平的核心转型指标。",
            "typicalPitfall": "我国石化与现代煤化工体量庞大（原料用能占比较高）：在 IEA 含部分原料用能口径下中国 2025 年终端电气化率约为 27.6%—28.2%，而在中电联《中国电气化年度发展报告》扣除原料用能可比口径下已达 **29.5%**（均已显著反超美欧 22%—24% 的水平）。",
            "usageGuide": "引用电气化率跨国对比时，必须注明采用的是“中电联扣除原料用能口径”还是“IEA/Enerdata 能源平衡表全口径”，同一张对比表内各国必须锁定同一分母定义。",
            "authoritySource": "中电联《中国电气化年度发展报告 2026》、IEA World Energy Balances",
            "relatedRoutes": ["#world/elec", "#trends/CHN-energy"],
        },
        {
            "id": "TERM-11",
            "term": "有效负荷承载能力（ELCC）与新能源高峰置信容量系数",
            "themeId": "supply_flex",
            "kgEntityIds": ["TECH-GEN-SOLAR", "TECH-GEN-WIND", "TECH-STORAGE-LFP", "DOC-SRC-NERC"],
            "formulaOrRule": "某电源峰值有效容量 ＝ 额定装机容量 × 保供关键窗口置信容量系数（ELCC）；例如夏季日落晚峰 19:30—21:30 未配储纯光伏有效出力系数为 0%—2%，陆上风电高温静稳期保守取 5%—12%，4小时电化学储能视尖峰持续宽度折算 65%—85%。",
            "definition": "在维持电力系统同等可靠性标准（如失负荷期望 LOLE ≤ 0.1天/年或 3小时/年）的前提下，新增一单位波动性新能源或受能量约束储能所能等效替代的完全可靠常规机组容量比例。",
            "typicalPitfall": "最危险的误区是用“风光新增装机远超负荷增量”断言迎峰度夏不缺电；且随着光伏与短时储能渗透率升高，系统净负荷晚峰后移、尖峰变宽，边际 ELCC 会呈现显著的**边际递减效应**。",
            "usageGuide": "编制迎峰度夏/度冬最高负荷电力平衡表时，必须分“午间最高负荷断面”与“日落晚峰无光断面”两个时点分别乘以对应置信出力系数开展校核。",
            "authoritySource": "电力规划设计总院电源有效容量核定方法、NERC LTRA 与 PJM 边际 ELCC 规则",
            "relatedRoutes": ["#tools/params", "#tools/load-balance"],
        },
        {
            "id": "TERM-12",
            "term": "水文来水保证率（P50平水 / P75偏枯 / P90枯水 / P95特枯）与水电保证出力",
            "themeId": "supply_flex",
            "kgEntityIds": ["TECH-GEN-HYDRO", "REG-BASIN-LANCANG", "REG-BASIN-JINSHA"],
            "formulaOrRule": "水文频率排位经验公式 P ＝ m ÷（N ＋ 1）× 100%（N 为长系列历史样本年数，m 为来水量从大到小排位序号）：P＝50% 为平水年，P＝75% 为偏枯水年，P＝90% 或 95% 为设计枯水/特枯保供校核基准年。",
            "definition": "在多年历史天然径流序列中，某一年（或枯水期）来水量能够被达到或超过的统计概率；水电设计保证率下枯水期所能持续发出的平均功率即为水电保证出力。",
            "typicalPitfall": "把水电站铭牌装机容量当作枯水期可用顶峰能力，或混淆径流式水电站（无调节水库，特枯期出力可跌至装机的 15%—25%）与多年调节/年调节龙头水库电站（如小湾、糯扎渡、龙滩，汛末满蓄可在枯水期集中顶峰）的巨大差异。",
            "usageGuide": "西南水电基地（云南、四川、广西、贵州）年度与迎峰度冬电量平衡基准情景应按偏枯（P75）或平偏枯留足安全裕度，底线保供预案必须通过 P90/P95 特枯水文年压力测试。",
            "authoritySource": "《水利水电工程水文计算规范》、水电水利规划设计总院水能设计导则",
            "relatedRoutes": ["#supply/weather", "#knowledge/cases"],
        },
        {
            "id": "TERM-13",
            "term": "水电流域控制区面雨量距平与梯级水库蓄能值（可发电量折算）",
            "themeId": "supply_flex",
            "kgEntityIds": ["REG-BASIN-LANCANG", "REG-BASIN-JINSHA", "REG-BASIN-HONGSHUI", "REG-BASIN-WUJIANG"],
            "formulaOrRule": "梯级水库总蓄能电量（亿千瓦时）＝ ∑［上游某水库死水位以上有效蓄水量 V_i ×（本级及下游所有串联梯级电站累计水头水能转换系数 η_sum）］。",
            "definition": "上游龙头水库每多蓄 1 亿立方米水，不仅在本电站发电，放水后还会依次流经下游十余级梯级电站重复发电，因此行业用“梯级总蓄能值（亿千瓦时）”衡量汛末水电跨季保供家底。",
            "typicalPitfall": "仅看云南或贵州全省行政区平均降雨量，忽略了金沙江、澜沧江上游青藏川滇交界集水区的实际面雨量与融雪；或只看单库水位高低，未折算上游龙头水库对全流域梯级总蓄能的放大乘数效应。",
            "usageGuide": "每年 9—10 月汛末必须重点跟踪澜沧江（小湾、糯扎渡）、金沙江（溪洛渡、向家坝、乌东德、白鹤滩）、红水河（天生桥一级、龙滩）、乌江（构皮滩）死水位以上蓄能完成率，这直接决定次年 1—5 月西电东送枯水期送电底盘。",
            "authoritySource": "南方电网调峰调频与流域梯级联合调度规程、水利部全国水雨情通报",
            "relatedRoutes": ["#supply/weather", "#knowledge/cases"],
        },
        {
            "id": "TERM-14",
            "term": "新能源利用率、弃风弃光电量与受阻电量核算口径",
            "themeId": "supply_flex",
            "kgEntityIds": ["TECH-GEN-WIND", "TECH-GEN-SOLAR", "DOC-SRC-NEA"],
            "formulaOrRule": "新能源利用率 ＝ 实际并网发电量 ÷（实际并网发电量 ＋ 统计认定的弃风弃光受阻电量）× 100%；其中可用理论发电量多采用场站样板机法或测风测光辐射功率曲线外推核定。",
            "definition": "反映风电、光伏场站在剔除自身设备故障检修后，因系统调峰能力不足或局部输变电断面阻塞而未能发出的电量比例。",
            "typicalPitfall": "需注意两处细微边界：① 场站自身集电线路故障、风机覆冰停机、计划定检造成的少发电量属于场站可用率损失，不计入电网弃风弃光；② 新能源全面入市后，场站在现货负电价或零电价时段基于经济理性主动报高价未中标的少发电量（经济性自愿弃电），与物理网架受阻弃电性质不同。",
            "usageGuide": "国家已将新能源利用率调控目标从早年刚性“不低于95%”优化调整为“科学合理确定利用率目标（部分资源富集区可放宽至90%左右）”，分析送端省份电量平衡时应同步跟踪午间消纳受阻与跨省直流通道利用率。",
            "authoritySource": "国家能源局《风电场弃风电量计算方法》《光伏电站消纳监测统计办法》",
            "relatedRoutes": ["#policy", "#atlas"],
        },
        {
            "id": "TERM-15",
            "term": "火电供电标准煤耗 vs 发电标准煤耗与厂用电率",
            "themeId": "fuel_cost",
            "kgEntityIds": ["TECH-GEN-COAL", "FUEL-COAL-THERMAL", "DOC-SRC-CEC"],
            "formulaOrRule": "供电标准煤耗 b_供 ＝ 发电标准煤耗 b_发 ÷（1 － 发电厂用电率 e_厂）；例如百万千瓦超超临界机组发电煤耗约 268 gce/kWh、厂用电率约 4.5%，对应供电煤耗约 280.6 gce/kWh（全国6000千瓦及以上火电平均供电煤耗约 300—303 gce/kWh）。",
            "definition": "每发出一千瓦时（发电煤耗）或向电网净送出一千瓦时（供电煤耗）电能所消耗的 7000 大卡/千克标准煤克数。",
            "typicalPitfall": "测算电煤耗用量或度电燃料成本时误用偏低的“发电煤耗”代替“供电煤耗”，会低估约 5%—7% 的燃煤成本与耗煤吨数；冬季北方热电联产机组将部分耗煤分摊至供热端后，表观供电煤耗会显著低于纯凝机组。",
            "usageGuide": "测算电网侧上网度电燃煤成本、碳排放强度及一次电力发电煤耗法折标系数时，一律采用**供电标准煤耗**。",
            "authoritySource": "中电联全国电力工业统计快报、GB/T 21369 火力发电企业能源计量器具配备和管理要求",
            "relatedRoutes": ["#tools/fuel", "#supply/coal-lng"],
        },
        {
            "id": "TERM-16",
            "term": "电煤热值折算（5500大卡港口基准煤 vs 标准煤 vs 入炉天然煤）与存煤可用天数",
            "themeId": "fuel_cost",
            "kgEntityIds": ["FUEL-COAL-THERMAL", "TECH-GEN-COAL"],
            "formulaOrRule": "1 吨标准煤（7000 kcal/kg）＝ 1.2727 吨 5500 大卡市场基准动力煤 ≈ 1.556 吨 4500 大卡低热值天然煤；度电燃煤成本（元/kWh）＝ 5500大卡到厂煤价（元/吨）×（7000 ÷ 5500）× 供电标准煤耗（gce/kWh）÷ 10^6；存煤可用天数 ＝ 当日存煤量 ÷ 近7日日均耗煤量。",
            "definition": "煤炭现货与长协合同多以 5500 大卡/千克（Qnet,ar）计价，电厂能耗考核用 7000 大卡标准煤，而电厂实际采购入炉煤平均热值多在 4600—5100 大卡天然吨口径。",
            "typicalPitfall": "直接拿 5500 大卡港口平仓价乘以 302 克供电标煤耗而忘记乘以 `7000/5500 ≈ 1.273` 热值换算系数（漏算 27% 燃料成本！），或忘记加上下水海运运价、港杂及内陆倒短运费。",
            "usageGuide": "测算沿海电厂度电燃煤边际成本须执行“5500大卡到岸含税价 × 1.2727 × 供电标煤耗”完整换算；研判电煤库存安全垫须将存煤绝对吨数、当期日耗与可用天数（15天关注线/12天预警线）三项联动观察。",
            "authoritySource": "国家发改委电煤中长期合同签约履约方案（5500大卡基准价+浮动价）、平台燃料成本工具",
            "relatedRoutes": ["#tools/fuel", "#supply/coal-lng"],
        },
        {
            "id": "TERM-17",
            "term": "LNG 气化率、国际热值计价（美元/MMBtu）与气电度电燃料成本换算",
            "themeId": "fuel_cost",
            "kgEntityIds": ["FUEL-GAS-LNG", "FUEL-GAS-PIPE", "TECH-GEN-GAS"],
            "formulaOrRule": "1 吨 LNG ≈ 51.7—52.5 MMBtu（百万英热单位）≈ 1380—1420 标准立方米气态天然气；到岸含税气价（元/方）≈［JKM价格（美元/MMBtu）× 52 × 汇率 ＋ 接收站气化管输费］×（1＋增值税）÷ 1400；9F/9H 燃机度电耗气约 0.185—0.205 方/kWh（度电燃料成本 ＝ 气价 × 度电耗气）。",
            "definition": "打通东北亚现货 LNG（JKM 美元/MMBtu）、国内接收站槽车/管网出站挂牌价（元/吨）、城市燃气/电厂门站价（元/立方米）与燃气机组度电边际发电成本的四级换算桥梁。",
            "typicalPitfall": "误用滞后且包含大量低价长协的“全国海关 LNG 月度进口均价”测算迎峰度夏顶峰气电边际成本，或混淆液态“元/吨”与气态“元/方”换算系数（相差约 1400 倍）。",
            "usageGuide": "评估广东等气电大省夏季晚峰现货边际出清价格时，应跟踪前 30 天 JKM 现货气价及省内三大接收站（深圳大鹏、中海油珠海、国家管网粤东/北海）出站挂牌价：气价每上涨 1 元/方，气电度电燃料成本约抬升 0.19—0.20 元/千瓦时。",
            "authoritySource": "上海石油天然气交易中心计价换算规范、平台霍尔木兹海峡与气煤成本测算模型",
            "relatedRoutes": ["#hotspot/hormuz-2026", "#tools/fuel"],
        },
        {
            "id": "TERM-18",
            "term": "短期发电边际成本（SRMC）与燃煤/燃气发电清洁价差（Dark / Spark Spread）",
            "themeId": "fuel_cost",
            "kgEntityIds": ["TECH-GEN-COAL", "TECH-GEN-GAS", "POL-MECH-SPOT-MKT"],
            "formulaOrRule": "短期发电边际成本 SRMC ＝ 度电可变燃料成本 ＋ 度电脱硫脱硝环保耗材可变费 ＋ 度电碳配额履约边际成本；清洁燃气价差（Clean Spark Spread）＝ 现货时段电价 － 气电 SRMC（燃煤对应 Clean Dark Spread）。",
            "definition": "火电机组多发或少发一千瓦时电所增加的直接可变成本（不含折旧、人工与财务等固定成本），构成竞争性电力现货市场机组日前报价的理论下限基准。",
            "typicalPitfall": "用火电“全生命周期度电总成本（含固定折旧与财务费用）”去预判现货市场日前出清低谷价格：实际上在容量电价已回收部分固定成本、且锅炉停炉重启代价高昂的条件下，煤电在午间低谷可报至接近甚至略低于可变煤耗成本以保最小技术出力。",
            "usageGuide": "当现货晚峰电价高于气电 SRMC（清洁燃气价差转正）时，气电机组具备纯市场化主动开机顶峰动力；若长期倒挂，则需依赖容量补偿、顶峰变动成本补偿或保供必开指令支撑。",
            "authoritySource": "电力现货市场运营基本规则、欧洲与北美电力市场价差监测惯例",
            "relatedRoutes": ["#tools/fuel", "#energy"],
        },
        {
            "id": "TERM-19",
            "term": "电力现货市场节点边际电价（LMP）三部分构成（能量 + 阻塞 + 网损）",
            "themeId": "market_price",
            "kgEntityIds": ["POL-MECH-SPOT-MKT", "REG-GRID-CSG5"],
            "formulaOrRule": "节点边际电价 LMP_k ＝ 系统参考节点能量边际价格 λ － 输电断面阻塞影子价格分量 － 边际网损分量；全网加权结算均价由各节点分时 LMP 按实际上网/用电量加权形成。",
            "definition": "在满足全网潮流安全约束与输电断面限额的前提下，在电网某一具体物理节点每新增加 1 兆瓦时用电需求所需付出的系统最小总发电可变成本增量。",
            "typicalPitfall": "只看全省单一算术日均电价，忽视了同一时刻省内送端（如粤西海风光伏富集区、鲁北新能源汇集区）因断面送出受限跌至地板价/负电价，而受端负荷中心（如珠三角核心区）因受电断面满载高达 800—1500 元/兆瓦时的空间分裂现象。",
            "usageGuide": "分析储能选址、绿电直连与算力中心落点时，必须同时查阅目标片区的节点电价分布分位数与两小时/四小时峰谷价差，而非仅看全省年均电价。",
            "authoritySource": "国家发改委、国家能源局《电力现货市场基本规则（试行）》（发改能源规〔2023〕1217号）",
            "relatedRoutes": ["#knowledge/cases", "#policy"],
        },
        {
            "id": "TERM-20",
            "term": "现货市场“竞价空间”与非市场化/必开边界条件",
            "themeId": "market_price",
            "kgEntityIds": ["POL-MECH-SPOT-MKT", "POL-DOC-southern-market-715", "TECH-GEN-COAL"],
            "formulaOrRule": "火电有效现货竞价空间 ≈ 统调总负荷 ＋ 跨省送出计划 － 跨省计划受电落地曲线 － 核电与供热/保安全必开最小出力 － 水电计划/径流出力 － 风光实时出力；竞价空间占在运可调火电装机比例（竞价负荷率）越逼近 85%—90%，现货电价越呈指数级跃升。",
            "definition": "扣除不参与现货价格出清或作为价格接受者（零报价/优先出清）的电量后，真正留给市场化燃煤、燃气及独立储能机组通过报价竞争决定边际出清价的净负荷空间。",
            "typicalPitfall": "看到某月全社会用电量同比大增就线性外推当月现货电价必涨：若同期西南来水转丰使西电受入大增、或风光大发压减了竞价空间，火电竞价空间反而萎缩，现货均价可能不涨反跌（如汛期或春节前后）。",
            "usageGuide": "短期现货电价与顶峰松紧度研判的核心抓手不是“总负荷绝对值”，而是**“扣除来水受电与风光出力后的净竞价空间与可用火电顶峰容量的比值”**。",
            "authoritySource": "广东、山西、山东、南方区域电力现货市场信息披露指标体系",
            "relatedRoutes": ["#knowledge/cases", "#supply"],
        },
        {
            "id": "TERM-21",
            "term": "电力中长期分时带曲线合同与现货偏差差价结算（CfD）机制",
            "themeId": "market_price",
            "kgEntityIds": ["POL-MECH-CONTRACT", "POL-MECH-SPOT-MKT"],
            "formulaOrRule": "发（用）电主体总电费收入（支出）＝ 中长期合同电量 Q_c × 合同价 P_c ＋（实际发电/用电量 Q_act － Q_c）× 现货节点/市场电价 P_spot ＝ Q_act × P_spot ＋ Q_c ×（P_c － P_spot）。",
            "definition": "高比例中长期合同（通常占市场化电量 80%—90% 以上）约定分时电量曲线与结算价格，全电量集中进入现货市场优化出清，合同电量按合同价与现货参考价结算差价，仅超出或低于合同曲线的偏差电量暴露于现货价格。",
            "typicalPitfall": "误以为“签了 90% 的中长期固定价合同，现货电价涨跌就与电厂运行无关”：如恒等变换所示，中长期差价合约只锁定了 Q_c 部分的财务盈亏，机组每多发或少发 1 度电的**边际收益仍然 100% 等于当期现货电价 P_spot**（高价时少发仍要按高现货价买回履约差额）。",
            "usageGuide": "评估电厂与售电公司经营业绩看“中长期签约均价与签约覆盖率”；分析日内顶峰调峰激励与储能套利信号看“现货分时边际价格”。",
            "authoritySource": "《电力中长期交易基本规则》及现货试点省结算实施细则",
            "relatedRoutes": ["#policy", "#views"],
        },
        {
            "id": "TERM-22",
            "term": "136号文新能源“机制电量”与“机制电价”场外差价结算口径",
            "themeId": "market_price",
            "kgEntityIds": ["POL-MECH-SPOT-MKT", "POL-MECH-CONTRACT", "TECH-GEN-SOLAR", "TECH-GEN-WIND"],
            "formulaOrRule": "场外差价结算电费 ＝ 纳入机制的新能源电量 Q_mech ×（核定/竞价机制电价 P_mech － 同类项目市场交易参考均价 P_ref），差额电费纳入当地电网系统运行费用由全体工商业用户分摊或分享；2025年6月1日为存量项目与增量项目硬划断时点。",
            "definition": "国家推动新能源上网电量原则上全部进入电力市场交易后，在场外建立的可持续发展价格结算机制：以 2025 年 6 月 1 日并网为界实行“老项目老办法衔接保障、新项目分类竞价确定机制电价与机制电量比例”。",
            "typicalPitfall": "两点极易弄错：① 结算差价减去的**不是该项目自身的实时出清价**，而是全省（或分区）同类风电/光伏项目的**月度/周期市场交易均价 P_ref**（旨在激励场站通过配储或选址跑赢同类均价，防止负电价时段盲目抢发）；② 增量项目纳入机制的电量比例并非固定 100%，而是由各省根据消纳权重分年度竞价确定。",
            "usageGuide": "测算“十五五”新建风光项目收益时，必须拆分为“机制电量部分（锚定各省竞价机制电价）＋ 市场敞口电量部分（承受午间光伏同时率折价）＋ 绿证收益（注意机制电量不重复获绿证收益）”三块分别核算。",
            "authoritySource": "国家发改委、国家能源局《关于深化新能源上网电价市场化改革 促进新能源高质量发展的通知》（发改价格〔2025〕136号）",
            "relatedRoutes": ["#policy", "#trends/CHN-business"],
        },
        {
            "id": "TERM-23",
            "term": "煤电与抽水蓄能“两部制电价”（容量电价 + 电量电价）有效容量核定口径",
            "themeId": "market_price",
            "kgEntityIds": ["POL-MECH-CAP-PRICE", "TECH-GEN-COAL", "TECH-STORAGE-PSH"],
            "formulaOrRule": "合规公用煤电固定成本基准按 330 元/（千瓦·年）核定：2024—2025 年多数省份按 30%（即 100 元/千瓦·年，煤电转型较快省 50% 即 165 元）回收，**2026 年起全国统一提升至不低于 50%（即 ≥165 元/千瓦·年）**；实际月度容量电费挂钩高峰时段申报最大出力达标考核。",
            "definition": "将煤电与抽水蓄能的价值拆分为“提供系统可靠顶峰备用的容量价值（通过容量电价回收固定成本）”与“实际发电的能量/调节价值（通过市场电量电价与辅助服务回收可变成本）”的两部制价格体系。",
            "typicalPitfall": "误认为所有燃煤电厂都能无条件拿满容量电费：自备电厂、不符合国家能耗环保准入标准的机组不纳入煤电容量电价范围；公用机组若在迎峰保供高峰无法按申报最大出力顶峰，当月容量电费将按规则扣减乃至清零。",
            "usageGuide": "评估煤电向支撑调节性电源转型时，煤电利用小时下降不再直接等同于亏损，核心看“容量电费覆盖固定折旧比例 ＋ 现货峰段高价顶峰毛利”；用户侧测算工商业综合电价时须将容量电费分摊计入系统运行费用。",
            "authoritySource": "《关于建立煤电容量电价机制的通知》（发改价格〔2023〕1501号）、《关于进一步完善抽水蓄能价格形成机制的意见》（发改价格〔2021〕633号）",
            "relatedRoutes": ["#policy", "#tools/params"],
        },
        {
            "id": "TERM-24",
            "term": "工商业用户到户电价构成与“系统运行费用”分摊明细",
            "themeId": "market_price",
            "kgEntityIds": ["POL-MECH-TOU-TARIFF", "POL-MECH-CAP-PRICE", "DOC-SRC-NDRC"],
            "formulaOrRule": "工商业到户电度总价 ＝ 市场交易上网电价（或电网代理购电均价）＋ 省级电网输配电价（含线损）＋ **系统运行费用** ＋ 政府性基金及附加（再叠加分时峰谷尖峰浮动系数与功率因数调整电费）。",
            "definition": "第三、第四监管周期省级电网输配电价改革后形成的透明四段式工商业终端电价结构，其中“系统运行费用”专门单列反映新型电力系统保供与转型调节成本。",
            "typicalPitfall": "用户看到现货或年度长协“上网成交均价”下降了 3 分钱，就以为终端电费必然同步下降 3 分钱，忽略了单列在“系统运行费用”中的**煤电容量电费分摊、抽水蓄能容量电费分摊、辅助服务费用分摊、136号文新能源差价结算损益及交叉补贴新增损益**的动态变化。",
            "usageGuide": "对比跨省制造业用电成本竞争力（如大工业高载能选址与算力园区电价测算）时，必须调阅各省电网每月27日前后公示的《代理购电价格表》核齐全部四项构成及基本电费（需量/容量单价）。",
            "authoritySource": "发改价格〔2021〕809号、第四监管周期省级电网输配电价通知（发改价格〔2026〕1077号）",
            "relatedRoutes": ["#policy", "#trends/CHN-industry"],
        },
        {
            "id": "TERM-25",
            "term": "中国绿色电力证书（GEC）全覆盖核发与“可交易 vs 无偿划转不可交易”流通边界",
            "themeId": "green_carbon",
            "kgEntityIds": ["POL-MECH-RPS-GEC", "TECH-GEN-HYDRO", "TECH-GEN-WIND", "TECH-GEN-SOLAR"],
            "formulaOrRule": "1 个绿证对应 1000 千瓦时可再生能源电量；**风电、太阳能发电、生物质发电、地热能发电、海洋能发电及 2023 年 1 月 1 日（含）以后新投产完全市场化常规水电**核发**可交易绿证**；**2023 年 1 月 1 日前投产的存量常规水电**对应绿证**随电量直接无偿划转、仅用于核算记账、不得再次挂牌交易**。",
            "definition": "国家能源局对全国已建档立卡可再生能源发电项目所生产的全部电量核发的唯一绿色电力环境属性电子凭证（绿证有效期原则上为 2 年）。",
            "typicalPitfall": "两大高频混淆：① 把“存量常规大水电核发的绿证”误算入市场可自由买卖的绿证供给池（存量水电绿证随西电或省内水电电量直接无偿划转至受电省/购电方，严禁二次交易套利）；② 忽略“绿电交易（证电合一）”与“单独购买绿证（证电分离）”本质上均以绿证交割注销作为唯一环境权益核验依据。",
            "usageGuide": "核算外向型企业、算力枢纽（国家枢纽节点新建数据中心绿电占比 ≥80%）及高载能行业绿电消费比例时，须核清存量水电无偿划转底数与市场购买可交易绿证增量。",
            "authoritySource": "《关于做好可再生能源绿色电力证书全覆盖工作 促进可再生能源电力消费的通知》（发改能源〔2023〕1044号）及《可再生能源绿色电力证书核发和交易规则》",
            "relatedRoutes": ["#policy", "#hotspot/aidc-power-2026"],
        },
        {
            "id": "TERM-26",
            "term": "可再生能源电力消纳责任权重（总量消纳权重 vs 非水电消纳权重）",
            "themeId": "green_carbon",
            "kgEntityIds": ["POL-MECH-RPS-GEC", "POL-DOC-renewable-share-42", "IND-SEC-2-NONFERROUS"],
            "formulaOrRule": "省级总量消纳责任权重 ＝（本省实际消纳的全部可再生电力 ＋ 净受入可再生电力 ＋ 跨省绿证交易核算量）÷ 本省全社会用电量；非水电消纳权重分子剔除常规水电，仅计入风光生物质等非水可再生电力；重点用能行业（电解铝、钢铁、多晶硅、数据中心等）同步设定刚性绿色电力消费比例目标。",
            "definition": "国家按年度向各省级行政区及重点高载能行业下达的可再生能源电力最低消费占比约束性考核指标。",
            "typicalPitfall": "云南、四川、广西、湖北等水电大省“总量消纳权重”极高（40%—80%+），但其“非水电消纳权重”同样面临严格的逐年递增考核；不能因水电多就忽视省内风光并网与非水绿电考核压力。",
            "usageGuide": "跟踪每年国家发改委、国家能源局联合印发的各省可再生能源电力消纳责任权重及电解铝等重点行业绿电消费比例通知，这是预判各省年度绿电/绿证刚性买盘最直接的定量依据。",
            "authoritySource": "《可再生能源消费最低比重目标和可再生能源电力消纳责任权重制度实施办法》及历年权重下达文件",
            "relatedRoutes": ["#policy", "#demand/cn"],
        },
        {
            "id": "TERM-27",
            "term": "非化石能源消费比重核算与跨省绿证交易能耗/碳双控抵扣口径",
            "themeId": "green_carbon",
            "kgEntityIds": ["POL-MECH-CARBON-DUAL", "POL-DOC-nonfossil-622", "POL-MECH-RPS-GEC"],
            "formulaOrRule": "受端省份核算非化石能源消费量 ＝ 本省物理生产并消纳的非化石能源 ＋ 跨省物理输电通道受入的非化石电量 ＋ **跨省购买并核销的绿证对应电量（卖方送端省份须同步等额扣减其非化石能源消费统计量，全国总量严禁重复计算）**。",
            "definition": "国家在节能目标责任评价考核与碳排放双控转型中，将可再生能源、核电等非化石能源消费从能源消费总量控制约束中予以激励扣除，并打通绿证跨省核算的衔接机制。",
            "typicalPitfall": "跨省绿证交易在省级统计核算中并非“买卖双方都算绿电”：买方省份计增非化石能源消费量的同时，卖方省份必须等额核减，因此当西部送端省份自身面临本地新上高载能项目绿电考核时，外售绿证意愿会明显收紧。",
            "usageGuide": "分析东部负荷大省（粤、苏、浙、鲁）完成“十五五”非化石能源比重与碳双控目标的路径时，必须统筹“省内海风核电分布式 ＋ 西电东送物理绿电比例 ＋ 跨省绿证净购买量”三条渠道。",
            "authoritySource": "《关于加强绿色电力证书与节能降碳政策衔接 大力促进非化石能源消费的通知》（发改环资〔2024〕113号）、《非化石能源电力消费核算指南（试行）》",
            "relatedRoutes": ["#policy", "#trends/CHN-planning"],
        },
        {
            "id": "TERM-28",
            "term": "全国/区域/省级电力平均二氧化碳排放因子 vs 化石能源电力排放因子",
            "themeId": "green_carbon",
            "kgEntityIds": ["POL-MECH-CARBON-DUAL", "DOC-SRC-NBS"],
            "formulaOrRule": "省级平均电力排放因子 ＝（本省火电发电直接碳排放 ＋ 跨省净受入电量携带碳排放）÷ 本省总供电量；**全国化石能源电力二氧化碳排放因子**专指剔除水核风光零碳电力后、纯化石能源发电的平均度电碳强度（用于已单独扣减市场化绿电后的剩余用电碳核算，彻底杜绝绿电零碳效益被双重计算）。",
            "definition": "生态环境部与国家统计局联合定期发布的核算外购电力间接二氧化碳排放（范围二）的官方法定系数体系，涵盖全国、六大区域电网、31 个省级电网平均因子及全国化石能源电力因子。",
            "typicalPitfall": "企业在购买绿电/绿证按“0 排放”扣减了绿电电量后，对剩余未买绿证的网购灰电如果继续乘以包含水核风光摊薄效应的“全国电网平均排放因子（约 0.5366 kgCO2/kWh）”，就相当于把电网里的绿电红利重复享受了两次！按新规，单独扣减绿电后的剩余灰电应适用显著更高的扣除市场化绿电后的剩余电网因子或化石能源电力因子（约 0.83—0.84 kgCO2/kWh）。",
            "usageGuide": "开展产品碳足迹（如电池、光伏、铝材出海 CBAM 应对）与园区范围二碳排放测算时，必须严格选用生态环境部与国家统计局最新公告年份的对应因子类别（云南等高水电省平均因子已低至 0.11 kgCO2/kWh 量级，与北方纯煤电网相差逾 6 倍）。",
            "authoritySource": "生态环境部、国家统计局联合发布的《关于发布电力二氧化碳排放因子的公告》系列",
            "relatedRoutes": ["#policy", "#atlas"],
        },
        {
            "id": "TERM-29",
            "term": "规模以上工业增加值可比价增速 vs 现价产值与行业用电 LMDI 无残差分解",
            "themeId": "basis_method",
            "kgEntityIds": ["DOC-SRC-NBS", "IND-SEC-2-STEEL", "IND-SEC-2-ELECTRONIC"],
            "formulaOrRule": "加法 LMDI 恒等分解（Ang 2005）：ΔE ＝ E^t － E^0 ＝ ΔE_act（经济总规模效应）＋ ΔE_str（产业结构变迁效应）＋ ΔE_int（分行业单位增加值电耗效应），对数平均权重 L(a,b) ＝ (a－b)/(ln a － ln b)，数学上残差恒等于 0。",
            "definition": "将全社会或工业总用电量增量严格无残差地拆解为“经济增长体量扩张”“高耗电与轻耗电行业比重升降”“各行业自身能效进步或电气化加深”三大驱动分量的标准定量方法。",
            "typicalPitfall": "误用统计年鉴中未经价格平减的“当年现价工业总产值/营业收入”做分母算单耗：在煤炭、钢铁、化工、多晶硅价格暴涨或暴跌年份（PPI 波动 ±15%），现价单耗会出现虚假暴跌或暴涨，必须采用按价格指数平减后的**不变价（可比价）增加值**。",
            "usageGuide": "解释某省某年“GDP 增长 5.2% 但工业用电增长 8.5%（电力消费弹性系数 > 1.6）”时，直接运行平台 LMDI 工具即可定量区分究竟是高载能/算力结构占比上升（结构正拉动），还是行业电能替代推高了单耗。",
            "authoritySource": "Ang B.W. (2005) Energy Policy 标准 LMDI 方法、国家统计局不变价增加值核算规范",
            "relatedRoutes": ["#tools/lmdi-econ", "#demand/cn"],
        },
        {
            "id": "TERM-30",
            "term": "非竞争型投入产出表直接电耗系数与完全电耗系数（产业链上下游用电传导）",
            "themeId": "basis_method",
            "kgEntityIds": ["DOC-SRC-NBS", "IND-SEC-2-ELECMACH", "IND-SEC-2-NONFERROUS"],
            "formulaOrRule": "直接电耗系数 a_e,j ＝ j 部门直接耗电量 ÷ j 部门总产出；国内完全消耗列昂惕夫逆矩阵 B_d ＝ (I － A_d)^(-1) － I（A_d 为剔除进口中间品后的国内直接消耗矩阵），j 部门最终需求（如出口或投资）每变动 1 亿元拉动的全产业链总用电 ＝ 直接用电 ＋ 通过上游钢铁、有色、化工、建材传导的间接用电。",
            "definition": "刻画某一终端制造业（如新能源汽车、光伏组件、电子整机或建筑投资）订单变化时，除本厂组装用电外，向上游原材料冶炼化工传导拉动全国总用电量的乘数模型。",
            "typicalPitfall": "两大常见误区：① 误用未剥离进口芯片、进口矿石化工品的“竞争型投入产出表”，把发生在海外晶圆厂的耗电误算成拉动国内发电（高估沿海电子组装拉动乘数 20%—40%）；② 将长周期固定投资乘数直接当成单月出口波动的当月短期用电弹性。",
            "usageGuide": "分析外贸出口波动或大规模设备更新投资对全国电力的影响时，应使用平台**非竞争型投入产出表 16 部门传导工具**，同时关注“本省直接组装用电”与“跨省拉动中西部上游硅铝钢化用电”的空间分离特征。",
            "authoritySource": "国家统计局《中国非竞争型投入产出表》编制说明、平台 16 部门投入产出传导模型",
            "relatedRoutes": ["#tools/lmdi-econ", "#trends/CHN-industry"],
        },
    ]
    return {
        "schemaVersion": 1,
        "updatedAt": "2026-12-11",
        "batchLabel": "第 1 批先行上线（首批 30 个最高频专业名词与统计口径词条）",
        "governanceRule": "严格锚定能源电力供需分析六大主题边界与知识图谱规范实体编码，排除设备制造、继保运维等非供需领域发散词条。",
        "sixThemes": SIX_THEMES,
        "stats": {
            "totalTerms": len(terms),
            "byTheme": {
                t["id"]: sum(1 for item in terms if item["themeId"] == t["id"])
                for t in SIX_THEMES
            },
        },
        "terms": terms,
    }


def _detect_live_periods() -> dict[str, str]:
    """Read real latest periods from in-platform auto-synced datasets."""
    out: dict[str, str] = {}
    csv_p = ROOT / "data" / "energy-statistics.csv"
    if csv_p.is_file():
        periods = []
        with csv_p.open("r", encoding="utf-8-sig") as f:
            reader = csv.DictReader(f)
            for row in reader:
                p = (row.get("统计期") or "").strip()
                if len(p) == 7 and p[4] == "-":
                    periods.append(p)
        if periods:
            out["nbs_energy_monthly"] = max(periods)

    releases = nea_actuals.read()
    if releases:
        latest = releases[-1]
        out.update(nea_demand_monthly=latest["month"], nea_demand_published=latest["published"],
                   nea_demand_url=latest["url"])
    ed_p = ROOT / "assets" / "public-data" / "electricity-demand.json"
    if ed_p.is_file():
        ed = json.loads(ed_p.read_text("utf-8"))
        months = [x.get("snapshot", {}).get("latestMonth") for x in ed.get("global", {}).get("economies", []) if x.get("snapshot", {}).get("latestMonth")]
        if months:
            out["ember_global_monthly"] = max(months)
            out["global_annual_demand"] = "2025"

    we_p = ROOT / "assets" / "public-data" / "world-energy.json"
    if we_p.is_file():
        we = json.loads(we_p.read_text("utf-8"))
        if we.get("years"):
            out["ei_statistical_review"] = str(max(we["years"]))

    wx_p = ROOT / "data" / "weather" / "latest.json"
    if wx_p.is_file():
        wx = json.loads(wx_p.read_text("utf-8"))
        if wx.get("referenceToday"):
            out["era5_weather_daily"] = wx["referenceToday"]

    en_p = ROOT / "data" / "energy.json"
    if en_p.is_file():
        en = json.loads(en_p.read_text("utf-8"))
        pts = [s["points"][-1]["period"] for s in en.get("series", []) if s.get("points")]
        if pts:
            out["fuel_prices_sync"] = max(pts)

    return out


def build_release_calendar() -> dict:
    live = _detect_live_periods()
    # Reference date anchor: 2026-12-10
    ref_date = "2026-12-10"

    raw_items = [
        # 一、国内月度/旬度高频统计与发用电快报（11项）
        ("CAL-01", "国家统计局中国采购经理指数（制造业/非制造业 PMI）", "国家统计局服务业调查中心", "domestic", "国内高频统计", "月度",
         "每月最后一日 09:30（遇节假日微调至月末最后一个工作日）", "2026-12-31", "2026-12-31", "manual_confirm", "2026-11", None,
         "https://www.stats.gov.cn/sj/zxfb/", "制造业生产指数、新出口订单与高耗能行业景气度，领先当月工业用电约15天", "#demand/cn"),
        ("CAL-02", "海关总署全国重点大宗商品（煤、原油、天然气/LNG）进口量价月报", "中华人民共和国海关总署", "domestic", "国内高频统计", "月度",
         "次月 7—10 日发布主要进出口商品量值表，18—20 日发布分国别明细", "2026-12-07", "2026-12-10", "auto_linked", live.get("fuel_prices_sync", "2026-11"), "fuel_prices_sync",
         "http://stats.customs.gov.cn/", "煤及褐煤、原油、管道气与LNG当月进口吨数及到岸均价；注意进口均价含长协滞后", "#energy"),
        ("CAL-03", "国家统计局规模以上工业生产（增加值）与能源生产（原煤/油气/规上发电）月报", "国家统计局", "domestic", "国内高频统计", "月度",
         "次月 15—18 日 10:00（1—2月合并于3月15—18日发布）", "2026-12-15", "2026-12-18", "auto_linked", live.get("nbs_energy_monthly", "2026-10"), "nbs_energy_monthly",
         "https://www.stats.gov.cn/sj/zxfb/", "规上工业增加值可比价同比、规上总发电量与煤水核风光分电源增速；不含规下户用分布式光伏", "#data/energy-statistics"),
        ("CAL-04", "国家统计局 12 类重点工业品实物产量月报（粗钢/水泥/电解铝/新能源汽车/集成电路/太阳能电池等）", "国家统计局国家数据网", "domestic", "国内高频统计", "月度",
         "次月 16—20 日在国家数据网更新全国及分省月度库（1—2月合并）", "2026-12-16", "2026-12-20", "manual_confirm", "2026-10", None,
         "https://data.stats.gov.cn/easyquery.htm?cn=A01", "必须采用统计局官方发布的同口径可比同比增速，严禁用跨年绝对产量直接相除", "#tools/lmdi-econ"),
        ("CAL-05", "国家能源局全国全社会用电量及三次产业与城乡居民用电月度快报", "国家能源局（NEA）", "domestic", "国内高频统计", "月度",
         "预计次月18—24日发布。国家能源局公布后即登记全国用电实绩，同期工业数据齐备后再编制月度电经简报。", "2026-12-18", "2026-12-24", "auto_linked", live.get("nea_demand_monthly", "2026-10"), "nea_demand_monthly",
         "https://www.nea.gov.cn/xwzx/nyyw.htm", "全社会用电总量及一、二、三产与城乡居民用电当月与累计同比，为终端电力需求最权威口径", "#demand/cn"),
        ("CAL-06", "中电联《全国电力工业统计月度简况》及四大高载能/高技术装备用电明细", "中国电力企业联合会统计与数据中心", "domestic", "国内高频统计", "月度",
         "次月 20—26 日发布", "2026-12-20", "2026-12-26", "manual_confirm", "2026-10", None,
         "https://www.cec.org.cn/menu/index.html?542", "披露6000千瓦及以上电厂发电设备利用小时、供电煤耗、跨区送电及四大高载能与新兴行业用电增速", "#demand/cn"),
        ("CAL-07", "国家统计局流通领域重要生产资料市场价格变动情况（动力煤 / 液化天然气 LNG）", "国家统计局", "domestic", "国内高频统计", "旬度",
         "每月 4 日、14 日、24 日发布上旬/中旬/下旬价格", "2026-12-14", "2026-12-15", "auto_linked", live.get("fuel_prices_sync", "2026-11"), "fuel_prices_sync",
         "https://www.stats.gov.cn/sj/zxfb/", "跟踪国内市场流通端液化天然气（元/吨）与普通混煤旬度高频涨跌", "#energy"),
        ("CAL-08", "中电联中国沿海电煤采购价格指数（CECI）与电厂存煤日耗周报", "中电联燃料分会", "domestic", "国内高频统计", "周/旬度",
         "每周四/周五发布当期沿海及曹妃甸电煤成交价指数", "2026-12-10", "2026-12-12", "manual_confirm", "2026-12-W1", None,
         "https://www.cec.org.cn/menu/index.html?218", "5500大卡与5000大卡电煤真实到厂/离岸成交价及重点燃煤电厂库存可用天数", "#supply/coal-lng"),
        ("CAL-09", "广州电力交易中心南方区域跨省跨区电力交易及区域现货运行月度通报", "广州电力交易中心", "domestic", "国内高频统计", "月度",
         "次月 5—12 日通过交易平台公众号与门户披露上月运行简况", "2026-12-05", "2026-12-12", "manual_confirm", "2026-10", None,
         "https://www.gzpec.cn/", "西电东送计划与市场化增送电量、粤滇桂黔琼跨省现货价差与清洁能源消纳情况", "#knowledge/cases"),
        ("CAL-10", "省级电网工商业代理购电价格公告表（含煤电容量电费与系统运行费明细）", "各省级电网企业 / 电力交易中心", "domestic", "国内高频统计", "月度",
         "每月 27—28 日前公布次月工商业代理购电价格构成表", "2026-12-26", "2026-12-28", "manual_confirm", "2026-12", None,
         "https://pm.gd.csg.cn/", "查阅次月代理购电均价、输配电价及系统运行费用（煤电/抽蓄容量电费、新能源差价结算损益分摊）", "#knowledge/terms"),
        ("CAL-11", "中国充电联盟全国电动汽车充换电基础设施运行情况月报", "中国电动汽车充电基础设施促进联盟（EVCIPA）", "domestic", "国内高频统计", "月度",
         "次月 10—13 日发布上月公共充电桩数量与全国充电电量", "2026-12-10", "2026-12-13", "manual_confirm", "2026-10", None,
         "http://www.evcipa.org.cn/", "全国公共与私人充电桩保有量、月度全国总充电电量（亿千瓦时）及广东等重点省份占比", "#load"),

        # 二、国内季度发布会与迎峰保供/气候水文会商（7项）
        ("CAL-12", "国家能源局季度例行新闻发布会暨全国能源保供、新能源并网与市场交易通报", "国家能源局", "domestic", "国内季度与保供会商", "季度",
         "每年 1 月下旬、4 月下旬、7 月下旬、10 月下旬召开", "2027-01-22", "2027-01-30", "manual_confirm", "2026-Q3", None,
         "https://www.nea.gov.cn/xwzx/nyyw.htm", "权威披露分品种新增并网装机、分布式光伏接网、新型储能规模、全国市场化交易电量占比与迎峰保供部署", "#policy"),
        ("CAL-13", "中电联《全国电力供需形势分析预测报告》（年度/一季度/半年度/三季度报告）", "中国电力企业联合会", "domestic", "国内季度与保供会商", "季度",
         "每年 1 月底（年度预测）、4 月底、7 月底（度夏调整）、10 月底发布", "2027-01-24", "2027-02-02", "manual_confirm", "2026-Q3", None,
         "https://www.cec.org.cn/", "国内最权威的全年与迎峰度夏/度冬全社会用电增速预测区间及六大区域供需松紧度定性研判（富余/平衡/偏紧/紧张）", "#views/reports"),
        ("CAL-14", "国家统计局季度 GDP 初步核算与分行业不变价增加值当季同比公告", "国家统计局", "domestic", "国内季度与保供会商", "季度",
         "每季后次月 15—18 日发布初步核算，次日发布分行业增加值绝对额与不变价增速", "2027-01-16", "2027-01-20", "manual_confirm", "2026-Q3", None,
         "https://www.stats.gov.cn/sj/zxfb/", "开展分产业电力消费弹性系数与标准 LMDI 规模/结构/单耗分解的唯一官方可比价宏观底座", "#tools/lmdi-econ"),
        ("CAL-15", "国家气候中心迎峰度夏全国气候趋势与主汛期流域降水预测会商意见", "中国气象局国家气候中心", "domestic", "国内季度与保供会商", "半年度",
         "每年 4 月下旬至 5 月中旬发布汛期气候展望，6 月中旬滚动订正", "2027-05-05", "2027-05-20", "manual_confirm", "2026-夏", None,
         "http://cmdp.ncc-cma.net/cn/index.htm", "江南华南高温日数偏多幅度、副高强度及长江/珠江/西南水电流域主汛期降雨南北雨带研判", "#supply/weather"),
        ("CAL-16", "国家气候中心迎峰度冬全国气温冷暖趋势与西南枯水期降水会商通报", "中国气象局国家气候中心", "domestic", "国内季度与保供会商", "半年度",
         "每年 10 月底至 11 月上旬发布冬季气候预测，12 月初迎峰度冬滚动更新", "2026-12-01", "2026-12-12", "manual_confirm", "2026/27-冬", None,
         "http://cmdp.ncc-cma.net/cn/index.htm", "厄尔尼诺/拉尼娜背景下阶段性寒潮南下频次、贵州湖南覆冰风险及西南水电枯水期降水预测", "#supply/weather"),
        ("CAL-17", "水利部及长江委/珠江委主要水电流域汛末蓄水完成情况与枯水期水量调度通报", "水利部 / 长江水利委员会 / 珠江水利委员会", "domestic", "国内季度与保供会商", "季度",
         "每年 5 月底（汛前腾库）、10 月底至 11 月上旬（汛末蓄满率）、1 月（枯水期保供）通报", "2027-01-08", "2027-01-20", "manual_confirm", "2026-汛末", None,
         "http://xxfb.mwr.cn/", "三峡、金沙江、澜沧江、乌江、红水河重点控制性水库有效蓄水量与梯级蓄能同比增减", "#supply/weather"),
        ("CAL-18", "国家能源局全国可再生能源绿色电力证书（GEC）核发与交易数据通报", "国家能源局资质中心 / 绿证交易平台", "domestic", "国内季度与保供会商", "月/季度",
         "每月下旬或每季初公布绿证核发量、可交易绿证成交量与均价", "2026-12-20", "2026-12-30", "manual_confirm", "2026-10", None,
         "https://www.greenenergy.org.cn/", "区分可交易绿证与存量水电无偿划转绿证核发规模，跟踪重点用能行业与算力枢纽绿证认购动态", "#knowledge/terms"),

        # 三、国内年度权威统计公报、年鉴与排放因子（5项）
        ("CAL-19", "国家统计局《中华人民共和国国民经济和社会发展统计公报》", "国家统计局", "domestic", "国内年度权威公报", "年度",
         "每年 2 月 28 日前后正式发布上年度全年统计公报", "2027-02-26", "2027-03-02", "manual_confirm", "2025年度", None,
         "https://www.stats.gov.cn/sj/zxfb/", "上年度全年一次能源消费总量（亿吨标准煤）、煤炭占比、清洁能源消费占比（发电煤耗法）及万元GDP能耗降幅", "#world"),
        ("CAL-20", "中电联《中国电力行业年度发展报告》暨全国电力工业年度统计最终核定数据", "中国电力企业联合会", "domestic", "国内年度权威公报", "年度",
         "每年 1 月底发布快报版，6 月下旬至 7 月中旬发布正式年度发展报告与核定全表", "2027-01-20", "2027-02-05", "manual_confirm", "2025快报/2026版", None,
         "https://www.cec.org.cn/", "全国全口径发电量、厂用电率、线损率、供电标准煤耗、31省跨省送受电矩阵及分省平均利用小时最终核定数", "#demand/cn"),
        ("CAL-21", "中电联《中国电气化年度发展报告》", "中国电力企业联合会", "domestic", "国内年度权威公报", "年度",
         "每年 9—11 月发布", "2027-09-15", "2027-11-15", "manual_confirm", "2026版(2025实绩)", None,
         "https://www.cec.org.cn/", "全国及重点区域工业、建筑、交通与居民终端电能替代电量及扣除原料用能口径终端电气化率（2025年达29.5%）", "#world/elec"),
        ("CAL-22", "国家发改委、国家能源局各省可再生能源电力消纳责任权重下达与完成情况通报", "国家发展改革委 / 国家能源局", "domestic", "国内年度权威公报", "年度",
         "每年 5—8 月印发当年强制权重与次年预期权重（含电解铝等重点行业绿电比例）", "2027-06-01", "2027-08-15", "manual_confirm", "2025/2026权重", None,
         "https://www.nea.gov.cn/zcwj/index.htm", "31省总量与非水电消纳责任权重考核红线及重点高载能行业刚性绿电消费比例要求", "#policy"),
        ("CAL-23", "生态环境部、国家统计局《关于发布电力二氧化碳排放因子的公告》", "生态环境部 / 国家统计局", "domestic", "国内年度权威公报", "年度",
         "每年 4 月或 12 月发布上年度全国、区域、31省平均因子及全国化石能源电力排放因子", "2026-12-10", "2026-12-31", "manual_confirm", "最新公告版", None,
         "https://www.mee.gov.cn/ywgz/ydqhbh/", "核算企业范围二外购电力碳排放与绿电扣减后剩余灰电排放的唯一国家法定因子", "#knowledge/terms"),

        # 四、国际月度/季度高频电力与燃料监测（6项）
        ("CAL-24", "国际能源署 IEA《Monthly Electricity Statistics》OECD及主要经济体月度电力快报", "国际能源署（IEA）", "international", "国际高频供需监测", "月度",
         "每月 15—22 日更新（通常覆盖滞后约 2 个月的成员国与准成员国净发电数据）", "2026-12-15", "2026-12-22", "manual_confirm", "2026-09/10", None,
         "https://www.iea.org/data-and-statistics/data-product/monthly-electricity-statistics", "美欧日韩澳等经济体分电源月度净发电量与跨境电力净进出口物理流向", "#demand"),
        ("CAL-25", "美国能源信息署 EIA《Short-Term Energy Outlook (STEO)》与《Electric Power Monthly》", "美国能源信息署（EIA）", "international", "国际高频供需监测", "月度",
         "STEO 每月 6—12 日发布；Electric Power Monthly 每月 24—27 日发布", "2026-12-08", "2026-12-12", "manual_confirm", "2026-11版", None,
         "https://www.eia.gov/outlooks/steo/", "美国今明两年工业/商业(含数据中心)/居民售电量预测修正、Henry Hub 气价及煤气发电份额切换预测", "#views/reports"),
        ("CAL-26", "Ember《Global Electricity Monthly》全球 80+ 经济体月度发用电开放数据库刷新", "Ember 全球电力智库", "international", "国际高频供需监测", "月度",
         "每月上中旬（5—15 日）批量合并各国电网最新月度发用电实绩", "2026-12-05", "2026-12-15", "auto_linked", live.get("ember_global_monthly", "2026-11"), "ember_global_monthly",
         "https://ember-energy.org/data/electricity-data-explorer/", "平台全球35经济体月度用电与清洁发电跟踪直接同步源", "#demand"),
        ("CAL-27", "OPEC《Monthly Oil Market Report (MOMR)》与 IEA《Oil Market Report》全球油气月报", "欧佩克（OPEC）/ 国际能源署（IEA）", "international", "国际高频供需监测", "月度",
         "每月 11—16 日相继发布", "2026-12-11", "2026-12-16", "manual_confirm", "2026-11版", None,
         "https://www.opec.org/opec_web/en/publications/338.htm", "全球原油供需平衡、OPEC+减产履约率及与亚太长协油挂钩LNG气价的成本联动研判", "#energy"),
        ("CAL-28", "欧盟统计局 Eurostat 欧盟 27 国月度发用电、天然气消费及 TTF/终端电价公报", "欧盟统计局（Eurostat）", "international", "国际高频供需监测", "月度",
         "每月中旬（15—22 日）更新 nrg_cb_em 月度电力平衡表", "2026-12-15", "2026-12-22", "manual_confirm", "2026-10", None,
         "https://ec.europa.eu/eurostat/web/energy/database", "欧洲高耗能工业电力需求复苏进度、储气库库存充裕度与热泵电气化替代进度", "#world/EU"),
        ("CAL-29", "日本经产省/OCCTO 电力需给实绩与印度中央电力局（CEA）月度高峰负荷公报", "日本资源能源厅(ANRE)/OCCTO · 印度中央电力局(CEA)", "international", "国际高频供需监测", "月度",
         "印度 CEA 次月 5—10 日发上月峰值快报；日本经产省滞后约 1.5—2 个月发电力调查统计", "2026-12-05", "2026-12-12", "manual_confirm", "2026-10/11", None,
         "https://cea.nic.in/monthly-executive-summary/", "跟踪印度高温工业化用电高增与晚峰缺口、日本核电重启与晶圆算力负荷回升（注意日印财年为4月至次年3月）", "#demand/IND"),

        # 五、国际年度/半年度旗舰展望与电网充裕度评估（6项）
        ("CAL-30", "国际能源署 IEA《Electricity》（全球电力市场年度报告与 7 月年中更新报告）", "国际能源署（IEA）", "international", "国际年度旗舰报告", "半年度",
         "每年 1 月下旬至 2 月中旬发年度报告，7 月中下旬发 Mid-Year Update", "2027-01-22", "2027-02-15", "manual_confirm", "2026年中更新版", None,
         "https://www.iea.org/reports/electricity-2025", "全球及主要经济体未来三年电力需求增速预测、数据中心与空调降温增量拆解及负电价统计", "#trends/WRL-forecast"),
        ("CAL-31", "国际能源署 IEA《World Energy Outlook (WEO)》世界能源展望年度旗舰报告", "国际能源署（IEA）", "international", "国际年度旗舰报告", "年度",
         "每年 10 月中下旬发布", "2027-10-15", "2027-10-30", "manual_confirm", "WEO 2026", None,
         "https://www.iea.org/topics/world-energy-outlook", "STEPS（既定政策）、APS（承诺目标）、NZE（净零）三大基准情景下2030/2035/2050全球电力与电气化率展望", "#trends/WRL-energy"),
        ("CAL-32", "Ember《Global Electricity Review》全球电力年度评审报告", "Ember 全球电力智库", "international", "国际年度旗舰报告", "年度",
         "每年 4 月上中旬至 5 月上旬发布上年度全球完整电力评估", "2027-04-08", "2027-05-08", "auto_linked", live.get("global_annual_demand", "2025"), "global_annual_demand",
         "https://ember-energy.org/latest-insights/global-electricity-review-2025/", "最早出齐全球200+经济体上年度全口径分电源发电量、人均用电与电力碳强度对比报告", "#world"),
        ("CAL-33", "Energy Institute《Statistical Review of World Energy》世界能源统计年鉴（原BP年鉴）", "英国能源学会（Energy Institute）/ KPMG / Kearney", "international", "国际年度旗舰报告", "年度",
         "每年 6 月 20—28 日发布上年度全球一次能源与储产贸易终审年鉴", "2027-06-20", "2027-06-28", "auto_linked", live.get("ei_statistical_review", "2025"), "ei_statistical_review",
         "https://www.energyinst.org/statistical-review", "全球一次能源分品种消费与煤油气关键矿产产量黄金基准（平台35经济体一次能源底座源）", "#world"),
        ("CAL-34", "北美电力可靠性公司 NERC《Long-Term Reliability Assessment (LTRA)》及夏/冬季可靠性评估", "北美电力可靠性公司（NERC）", "international", "国际年度旗舰报告", "半年度/年度",
         "每年 5 月发夏季评估，11 月中下旬发冬季评估，12 月中旬发未来十年 LTRA 旗舰报告", "2026-12-10", "2026-12-20", "manual_confirm", "2026冬季评估", None,
         "https://www.nerc.com/pa/RAPA/ra/Pages/default.aspx", "北美PJM/ERCOT/MISO/CAISO未来十年最高负荷上调幅度（算力与回流制造驱动）、煤电退役与备用裕度风险分级", "#trends/USA-planning"),
        ("CAL-35", "欧洲输电系统运营商联盟 ENTSO-E《欧洲资源充裕度评估（ERAA）》与夏冬季展望", "欧洲输电系统运营商联盟（ENTSO-E）", "international", "国际年度旗舰报告", "半年度/年度",
         "每年 5—6 月发夏季展望，11月底至 12 月初发冬季展望，年底或次年一季度发年度 ERAA", "2026-12-01", "2026-12-18", "manual_confirm", "2026/27冬季展望", None,
         "https://www.entsoe.eu/outlooks/eraa/", "欧洲各国失负荷期望小时数（LOLE）、极端无风严寒（Dunkelflaute）情景跨国互济与灵活性缺口量化", "#trends/EU-planning"),
    ]

    items = []
    for (
        cid, title, org, scope, cat, freq, rule, win_start, win_end,
        vmode, last_period, live_key, url, metrics, route
    ) in raw_items:
        # Determine window status relative to ref_date (2026-12-10) & whether latestConfirmedPeriod already covers current cycle
        already_confirmed_current = any(
            tok in str(last_period)
            for tok in ("2026-11", "2026-12-W", "2026/27")
        ) and cid in {"CAL-02", "CAL-16", "CAL-26", "CAL-35"}
        if cid == "CAL-05" and live.get("nea_demand_published"):
            expected = dt.date.fromisoformat(win_start).replace(day=1) - dt.timedelta(days=1)
            already_confirmed_current = last_period >= expected.strftime("%Y-%m")
            url = live["nea_demand_url"]
        if already_confirmed_current:
            w_status = "confirmed_current_cycle"
            w_label = "本期窗口已同步入库"
            if cid == "CAL-05":
                w_label = f"全国实绩已入库（{live['nea_demand_published']}发布）"
        elif win_start <= ref_date <= win_end:
            w_status = "in_window_pending"
            w_label = "当前处于预计发布窗口（待核实新期次）"
        elif ref_date > win_end:
            w_status = "overdue_pending"
            w_label = "已过预计窗口（待人工核实确认）"
        elif win_start <= "2026-12-31":
            w_status = "upcoming_this_month"
            w_label = "本月内即将进入发布窗口"
        else:
            w_status = "scheduled_next_cycle"
            w_label = "下一例行周期排期中"

        items.append({
            "id": cid,
            "title": title,
            "org": org,
            "scope": scope,
            "category": cat,
            "frequency": freq,
            "windowRule": rule,
            "nextWindowStart": win_start,
            "nextWindowEnd": win_end,
            "verificationMode": vmode,
            "autoSyncKey": live_key,
            "latestConfirmedPeriod": last_period,
            "windowStatus": w_status,
            "windowStatusLabel": w_label,
            "officialUrl": url,
            "keyMetricsAndBasisTip": metrics,
            "inPlatformRoute": route,
        })

    in_win_cnt = sum(1 for x in items if x["windowStatus"] in {"in_window_pending", "overdue_pending"})
    this_month_cnt = sum(1 for x in items if x["windowStatus"] == "upcoming_this_month")
    auto_cnt = sum(1 for x in items if x["verificationMode"] == "auto_linked")

    return {
        "schemaVersion": 1,
        "updatedAt": max(ref_date, live.get("nea_demand_published", "")),
        "referenceDate": ref_date,
        "title": "国内外 35 项权威统计与旗舰报告预计发布日历",
        "weeklyBriefAntiOmissionRule": "每周日自动生成的《每周能源电力供需参阅周报》末尾固定附列当前处于预计发布窗口或已逾窗口但尚未确认入库的项目提醒清单，形成防漏项闭环。",
        "stats": {
            "totalItems": len(items),
            "domesticItems": sum(1 for x in items if x["scope"] == "domestic"),
            "internationalItems": sum(1 for x in items if x["scope"] == "international"),
            "autoLinkedItems": auto_cnt,
            "activeWindowPendingItems": in_win_cnt,
            "upcomingThisMonthItems": this_month_cnt,
        },
        "items": items,
    }


def build_primary_sources_directory() -> dict:
    categories = [
        {"id": "cn_ministry", "name": "国内国家部委、统计与价格水文气象部门"},
        {"id": "cn_assoc_thinktank", "name": "国内行业协会、规划总院与核心能源智库"},
        {"id": "cn_exchange_gec", "name": "国内电力交易中心、绿证核发交易与碳市场平台"},
        {"id": "cn_provincial", "name": "南方五省区与国内重点对标省份统计局/能源局"},
        {"id": "intl_org_global", "name": "国际政府间能源组织与全球开放能源电力数据库"},
        {"id": "na_regulator_iso", "name": "北美能源统计监管机构与八大区域电网运行平台"},
        {"id": "eu_stat_tso", "name": "欧洲官方统计局与主要输电系统运营商透明平台"},
        {"id": "apac_emerging", "name": "亚太及重点新兴经济体官方能源电力机构"},
        {"id": "ai_compute_frontier", "name": "全球前沿AI实验室、云基础设施与算力能耗一手实测源"},
    ]

    raw_sites = [
        # 1. 国内国家部委、统计与价格水文气象部门（10个）
        ("SRC-01", "国家统计局 · 统计数据最新发布", "cn_ministry", "domestic", "全国", "月度/季度/年度",
         "https://www.stats.gov.cn/sj/zxfb/", "规上工业增加值、原煤原油天然气产量、规上工业发电量、流通领域煤气旬价、GDP与统计公报",
         "月度发电量仅含年主营收入≥2000万元规上工业企业，不含户用屋顶分布式光伏；每年1月工业数据合并于1—2月发布。", "#data/energy-statistics"),
        ("SRC-02", "国家数据（国家统计局官方综合查询库）", "cn_ministry", "domestic", "全国及31省", "月度/季度/年度",
         "https://data.stats.gov.cn/", "31省分电源月度发电量、12类重点工业品产量、分省能源平衡表、非竞争型投入产出表",
         "查工业品产量增速务必读取官方“同比增长(%)”字段，切勿将当年累计绝对量与上年公告绝对量直接相除。", "#atlas"),
        ("SRC-03", "国家发展改革委 · 政府信息公开（价格与运行政策库）", "cn_ministry", "domestic", "全国", "实时发布",
         "https://zfxxgk.ndrc.gov.cn/", "五年规划纲要、输配电价、煤电/抽蓄容量电价、136号文机制电价、分时电价、天然气价格联动与碳双控顶层文件",
         "核对价格文件须精确到发文字号、附件省级标准表及存量/增量划断执行生效日。", "#policy"),
        ("SRC-04", "国家能源局 · 政策文件与能源经济运行通报", "cn_ministry", "domestic", "全国", "月度/季度/不定期",
         "https://www.nea.gov.cn/", "月度全社会用电量快报、季度发布会并网装机与新型储能实绩、电力市场基本规则、可再生消纳权重与绿证核发办法",
         "分析终端电力需求一律以国家能源局发布的“全社会用电量”为准。", "#demand/cn"),
        ("SRC-05", "海关总署 · 海关统计数据在线查询平台", "cn_ministry", "domestic", "全国及分省", "月度",
         "http://stats.customs.gov.cn/", "煤及褐煤、原油、成品油、液化天然气（LNG）、管道气进口数量与金额，以及光伏组件、锂电池、新能源汽车出口量值",
         "海关LNG月度进口均价混合了低价长协与现货船货，不宜直接等同于沿海当月现货边际采购成本。", "#energy"),
        ("SRC-06", "生态环境部 · 应对气候变化司（电力碳排放因子与全国碳市场）", "cn_ministry", "domestic", "全国及31省", "年度/不定期",
         "https://www.mee.gov.cn/ywgz/ydqhbh/", "全国、区域与31省平均电力二氧化碳排放因子、全国化石能源电力排放因子、发电行业碳配额分配方案",
         "企业扣减绿电零碳电量后，剩余外购灰电碳核算须按规定选用扣除市场化绿电后的因子或化石能源电力因子，防止双重获益。", "#knowledge/terms"),
        ("SRC-07", "水利部 · 全国水雨情信息网", "cn_ministry", "domestic", "全国主要流域", "日度/实时",
         "http://xxfb.mwr.cn/", "长江、珠江、金沙江、澜沧江、乌江、红水河重点大江大河及大型水库实时水位、入库出库流量与蓄水量",
         "水电跨季保供能力看上游多年调节/年调节龙头水库死水位以上有效蓄能，而非单一径流断面瞬时流量。", "#supply/weather"),
        ("SRC-08", "中国气象局 · 国家气候中心气候监测预测系统", "cn_ministry", "domestic", "全国", "旬度/月度/季度",
         "http://cmdp.ncc-cma.net/cn/index.htm", "全国气温距平、降水距平百分率、厄尔尼诺/拉尼娜监测、高温热浪与寒潮覆冰气候会商公报",
         "气候会商中长期展望用于设定迎峰保供偏热/偏冷情景边界，月度电量还原应使用实测逐日度日数。", "#supply/weather"),
        ("SRC-09", "工业和信息化部 · 运行监测协调局（电子/通信/原材料行业运行）", "cn_ministry", "domestic", "全国", "月度/季度",
         "https://www.miit.gov.cn/gxsj/", "全国在用数据中心标准机架规模、电信业务总量、电子信息制造业、光伏多晶硅与锂离子电池行业月度产量通报",
         "工信部标准机架口径通常按 2.5 kW/架折算，新建智算高密机柜单柜功率达 12—40+ kW，折算供电负荷时须统一功率基准。", "#hotspot/aidc-power-2026"),
        ("SRC-10", "国家发展改革委价格监测中心", "cn_ministry", "domestic", "全国重点区域", "周度/旬度/月度",
         "https://www.ndrc.gov.cn/xwdt/dt/sjdt/", "电煤中长期合同价格指数、重点城市工业用气与成品油批发零售价格监测",
         "区分秦皇岛5500大卡年度长协基准+浮动区间与市场现货煤价的双轨差异。", "#energy"),

        # 2. 国内行业协会、规划总院与核心能源智库（9个）
        ("SRC-11", "中国电力企业联合会（中电联 CEC）· 统计与数据中心", "cn_assoc_thinktank", "domestic", "全国及分省", "月度/季度/年度",
         "https://www.cec.org.cn/menu/index.html?542", "全国电力工业统计快报、月度运行简况、季度《全国电力供需形势分析预测报告》、《中国电气化年度发展报告》",
         "中电联年度核定版含全口径分布式电源、厂用电率、线损率与跨省送受电完整平衡表，是国内电力规划第一基准源。", "#demand/cn"),
        ("SRC-12", "中电联燃料分会 · 中国沿海电煤采购价格指数（CECI）", "cn_assoc_thinktank", "domestic", "沿海及重点区域", "周度",
         "https://www.cec.org.cn/menu/index.html?218", "CECI沿海指数（5500/5000大卡真实成交价）、曹妃甸指数、进口煤采购指数及电厂日耗存煤周报",
         "反映发电集团真实采购成交水平，适合测算沿海燃煤电厂现货边际煤耗成本。", "#supply/coal-lng"),
        ("SRC-13", "电力规划设计总院（EPPEI）·《中国能源发展报告》《中国电力发展报告》", "cn_assoc_thinktank", "domestic", "全国及六大区域", "年度/专题",
         "http://www.eppei.com/", "全国及各区域三年滚动电力供需预警、电源电网规划基准参数、新能源置信出力系数与系统调节需求权威评估",
         "国家能源局委托开展全国电力规划与供需平衡滚动研判的核心技术支撑机构。", "#tools/params"),
        ("SRC-14", "水电水利规划设计总院（CREIEI）·《中国可再生能源发展报告》", "cn_assoc_thinktank", "domestic", "全国重点流域与基地", "年度",
         "http://www.creiei.cn/", "常规水电、抽水蓄能、风光大基地开发建设进度、建设造价变化与流域水风光一体化规划指标",
         "查阅抽水蓄能核准在建投产台账与重点流域梯级水电参数的核心官方技术总院出处。", "#literature"),
        ("SRC-15", "国网能源研究院 ·《能源与电力分析年度报告》系列", "cn_assoc_thinktank", "domestic", "全国及国网经营区", "年度",
         "http://www.sgeri.sgcc.com.cn/", "国内外电力供需中长期展望、电网投资与电源结构演进、电价与电力市场年度分析报告",
         "对标国家电网经营区26省用电与跨区特高压直流送受电趋势的重要研究参考。", "#views/reports"),
        ("SRC-16", "南方电网能源发展研究院 ·《南方五省区能源电力发展报告》系列", "cn_assoc_thinktank", "domestic", "南方五省区及大湾区", "年度",
         "https://www.csg.cn/", "广东、广西、云南、贵州、海南能源电力供需报告、粤港澳大湾区电力发展、新型电力系统与澜湄东南亚跨境电力研究",
         "南方区域供需平衡、西电东送演进与五省区产业用电对标的直接智库来源。", "#demand/cn"),
        ("SRC-17", "上海石油天然气交易中心（SHPGX）", "cn_assoc_thinktank", "domestic", "全国及华南/华东", "日度/周度/月度",
         "https://www.shpgx.com/", "中国LNG出厂价格指数、沿海接收站窗口期成交价、管道气门站市场化交易价格行情",
         "直接反映华南、华东接收站气源边际到岸与槽车出站成本走势。", "#supply/coal-lng"),
        ("SRC-18", "中国煤炭市场网（CCTD）/ 中国煤炭工业协会", "cn_assoc_thinktank", "domestic", "晋陕蒙主产地及北方港", "日度/周度/月度",
         "https://www.cctd.com.cn/", "晋陕蒙坑口煤价、环渤海港口煤炭库存调入调出量、沿海海运煤炭运价指数（秦广线/秦沪线）",
         "跟踪“产地坑口价 → 大秦/蒙冀铁运 → 北方四港库存 → 秦广海运费 → 华南电厂到岸价”全链条。", "#supply/coal-lng"),
        ("SRC-19", "中国电动汽车充电基础设施促进联盟（EVCIPA）", "cn_assoc_thinktank", "domestic", "全国及分省", "月度",
         "http://www.evcipa.org.cn/", "分省公共直流/交流充电桩保有量、随车配建私桩增量、月度全国充换电总电量与桩车增量比",
         "剥离测算第三产业“充换电服务业”与居民社区私桩慢充电量增量的权威行业源。", "#load"),

        # 3. 国内电力交易中心、绿证核发交易与碳市场平台（11个）
        ("SRC-20", "北京电力交易中心", "cn_exchange_gec", "domestic", "国网经营区跨区跨省", "月度/季度",
         "https://pmos.sgcc.com.cn/", "国网跨区跨省中长期交易、省间电力现货市场成交电量与出清价格、绿电交易规模披露",
         "省间现货市场在落实跨省中长期协议曲线基础上开展增量余缺互济集中竞价出清。", "#knowledge/terms"),
        ("SRC-21", "广州电力交易中心（南方区域电力市场信息披露平台）", "cn_exchange_gec", "domestic", "南方五省区及跨区互济", "日度/月度",
         "https://www.gzpec.cn/", "西电东送省间中长期协议执行、南方区域电力现货市场出清简况、跨省绿电交易与澜湄跨境交易通报",
         "跟踪汛期滇电增送与汛末枯水期粤滇桂黔日前价差反转的第一手平台。", "#knowledge/cases"),
        ("SRC-22", "中国绿色电力证书交易平台", "cn_exchange_gec", "domestic", "全国", "实时/月度",
         "https://www.greenenergy.org.cn/", "全国可交易绿证挂牌与双边成交均价、分电源（风电/光伏/生物质/市场化新水电）分年份绿证行情",
         "1张绿证＝1000千瓦时；注意区分证电合一绿电合约内含绿证价与证电分离单买绿证挂牌价。", "#knowledge/terms"),
        ("SRC-23", "国家可再生能源信息管理中心 / 建档立卡与消纳监测平台", "cn_exchange_gec", "domestic", "全国及分省", "月度/季度",
         "https://www.renewable.org.cn/", "全国可再生能源发电项目建档立卡台账、绿证全覆盖核发与存量水电无偿划转规则指引、各省消纳权重监测",
         "核验可交易绿证与存量常规水电无偿划转不可交易绿证政策细则的官方归口网站。", "#policy"),
        ("SRC-24", "广东电力交易中心", "cn_exchange_gec", "domestic", "广东", "日度/月度",
         "https://pm.gd.csg.cn/", "广东年度/月度中长期成交均价、日前与实时现货市场出清均价、竞价空间、气电与储能运行补偿披露",
         "国内连续正式运行时间最长、气电与西电耦合特征最典型的受端省级现货市场标杆。", "#knowledge/cases"),
        ("SRC-25", "广西电力交易中心", "cn_exchange_gec", "domestic", "广西", "月度",
         "https://pm.gx.csg.cn/", "广西水火核风光多电源市场交易、高载能（铝锰钢铁）交易均价与陆海风电入市信息披露",
         "观察西南水电来水波动与沿海临港高载能投产对省内现货及中长期均价影响。", "#demand/cn-GX"),
        ("SRC-26", "云南电力交易中心", "cn_exchange_gec", "domestic", "云南", "月度",
         "https://www.ynpec.com.cn/", "云南丰平枯分时中长期清洁能源交易均价、绿色铝硅水电硅材用电成交及西电外送衔接披露",
         "全国最早探索高水电占比市场化丰枯价格信号的送端省级市场，来水丰枯直接驱动省内电价与电解铝开工率。", "#demand/cn-YN"),
        ("SRC-27", "贵州电力交易中心", "cn_exchange_gec", "domestic", "贵州", "月度",
         "https://pm.gz.csg.cn/", "贵州煤电水电风光市场交易、黔电送粤与贵安算力集群、磷煤化工及电解铝市场化交易披露",
         "煤水互济型送端代表，电煤供需与乌江来水共同决定外送与本地高载能保供松紧度。", "#demand/cn-GZ"),
        ("SRC-28", "海南电力交易中心", "cn_exchange_gec", "domestic", "海南", "月度",
         "https://pm.hn.csg.cn/", "海南自贸港电力市场交易、核电/气电/海风光伏消纳与充换电聚合交易公开信息",
         "海岛型弱联网高增长电网（高温弹性与电动汽车渗透率双高），聚焦昌江核电二期与跨海联网调节。", "#demand/cn-HI"),
        ("SRC-29", "山东 / 山西 / 蒙西 / 浙江电力交易中心现货信息披露门户（以山东为例）", "cn_exchange_gec", "domestic", "国内主要现货正式运行省", "日度/月度",
         "https://pmos.sd.sgcc.com.cn/", "高比例分布式光伏午间负电价频次、独立储能充放电价差套利与容量租赁价格实绩",
         "山东（高分布式光伏+自备电厂）、山西（外送型煤风火储）、蒙西（高载能网源荷联动）为跨省机制对标三大样本。", "#knowledge/cases"),
        ("SRC-30", "全国碳市场信息网（生态环境部全国碳排放权交易披露平台）", "cn_exchange_gec", "domestic", "全国", "日度/月度",
         "https://www.cets.org.cn/", "全国碳排放权交易市场配额（CEA）每日收盘价、成交量，以及发电、钢铁、水泥、电解铝扩围履约政策",
         "碳价突破百元/吨后，高煤耗机组边际碳成本与绿电零碳溢价之间的电碳价格传导逐步显现。", "#policy"),

        # 4. 南方五省区与国内重点对标省份统计局/能源局（12个）
        ("SRC-31", "广东省统计局 · 广东统计信息网", "cn_provincial", "domestic", "广东", "月度/季度/年度",
         "http://stats.gd.gov.cn/", "广东月度规上工业增加值、分行业制造业运行、能源生产消费与《广东统计年鉴》分市分行业用电底表",
         "全国第一用电大省（迈向万亿千瓦时），重点核对珠三角电子电气机械、算力与夏季夜间降温负荷拉动。", "#demand/cn-GD"),
        ("SRC-32", "广东省能源局（广东省发展改革委能源专栏）", "cn_provincial", "domestic", "广东", "月度/年度",
         "http://drc.gd.gov.cn/snyj/", "广东能源发展“十四五/十五五”规划、海上风电/支撑气电煤电核准投产、新型储能与虚拟电厂实施方案",
         "查阅广东一次能源供应、LNG接收站布局及大湾区受端电网保供规划的一手政务源。", "#policy"),
        ("SRC-33", "广西壮族自治区统计局", "cn_provincial", "domestic", "广西", "月度/季度/年度",
         "http://tjj.gxzf.gov.cn/", "广西规上工业主要产品产量（氧化铝/电解铝/钢铁/造纸）、分电源发电量与月度经济运行简况",
         "关注平陆运河与北部湾临港有色、化工、造纸重大项目投产对二产用电的阶跃拉动及自备电厂电量口径。", "#demand/cn-GX"),
        ("SRC-34", "云南省统计局", "cn_provincial", "domestic", "云南", "月度/季度/年度",
         "http://stats.yn.gov.cn/", "云南水火风光月度发电量、绿色铝/工业硅/多晶硅/新能源电池产量与能源生产弹性月报",
         "云南“水电硅铝”高载能用电占比极高，枯水期来水不足与丰水期满产会使单月二产用电弹性大幅摆动。", "#demand/cn-YN"),
        ("SRC-35", "贵州省统计局", "cn_provincial", "domestic", "贵州", "月度/季度/年度",
         "http://stjj.guizhou.gov.cn/", "贵州原煤产量、火电水电发电量、磷煤化工/电池材料/算力信息服务业经济与用电指标",
         "关注电煤保供增产与贵安全国一体化算力枢纽节点用电增长。", "#demand/cn-GZ"),
        ("SRC-36", "海南省统计局", "cn_provincial", "domestic", "海南", "月度/季度/年度",
         "https://stats.hainan.gov.cn/", "海南自贸港封关前后三产旅游商贸、现代服务业、热带高效农业与工业用电及气温联动数据",
         "海南用电基数较小，单体石化新材料项目开停检或台风高温异常对全省单月增速扰动可达 4—8 个百分点。", "#demand/cn-HI"),
        ("SRC-37", "江苏省统计局", "cn_provincial", "domestic", "江苏", "月度/季度/年度",
         "https://tj.jiangsu.gov.cn/", "江苏规上工业40大行业运行、光伏锂电电子装备产量、能源生产与统计公报全社会用电量",
         "长三角第一制造业用电大省，屋顶分布式光伏装机超数千万千瓦，分析午间负荷需还原分布式自发自用。", "#demand/cn-JS"),
        ("SRC-38", "浙江省统计局", "cn_provincial", "domestic", "浙江", "月度/季度/年度",
         "https://tjj.zj.gov.cn/", "浙江民营外向型制造业、数字经济、化纤纺织机电景气及全社会/工业用电月度数据",
         "外贸出口订单高频风向标省份，夏季高温与三产居民空调尖峰弹性突出。", "#demand/cn-ZJ"),
        ("SRC-39", "山东省统计局", "cn_provincial", "domestic", "山东", "月度/季度/年度",
         "http://tjj.shandong.gov.cn/", "山东炼化、电解铝、轮胎化工及全国最大省级分布式光伏与大型企业自备电厂所在省能源统计",
         "山东全社会用电量与公用电网统调网供电量之间存在庞大的自备电厂与户用分布式光伏差额，跨省对比务必看清口径。", "#demand/cn-SD"),
        ("SRC-40", "四川省统计局", "cn_provincial", "domestic", "四川", "月度/季度/年度",
         "https://tjj.sc.gov.cn/", "四川水电/气电/风光发电量、晶硅光伏与锂电材料制造业及成渝负荷中心经济统计",
         "典型“丰余枯缺+极端高温来水骤枯双碰头”样本省，对标云南水电调节与川渝特高压互济。", "#demand/cn-SC"),
        ("SRC-41", "内蒙古自治区统计局", "cn_provincial", "domestic", "内蒙古", "月度/季度/年度",
         "https://tj.nmg.gov.cn/", "全国第一原煤与发电外送大区原煤、风光电量、铁合金/电石/电解铝/多晶硅与和林格尔算力用电统计",
         "全区包含蒙西电网（内蒙古电力集团）与蒙东电网（国家电网）两部分，二产用电占比逾 85%。", "#demand/cn-NM"),
        ("SRC-42", "新疆维吾尔自治区统计局（兼对标山西/甘肃西北送端）", "cn_provincial", "domestic", "新疆/西北送端", "月度/季度/年度",
         "https://tjj.xinjiang.gov.cn/", "疆煤外运、疆电外送特高压通道配套煤电风光大基地发电量及多晶硅、电解铝与现代煤化工生产统计",
         "全国近年用电增速最快的能源富集承接区之一，自备电厂与园区源网荷储一体化比重高。", "#demand/cn-XJ"),

        # 5. 国际政府间能源组织与全球开放能源电力数据库（10个）
        ("SRC-43", "国际能源署（IEA）Data & Statistics 开放门户", "intl_org_global", "international", "全球及OECD/主要新兴国", "月度/年度",
         "https://www.iea.org/data-and-statistics", "全球能源平衡表、月度电力统计、《Electricity》《World Energy Outlook》《Energy and AI》官方图表数据",
         "部分底层长序列表需订阅，但旗舰报告 Executive Summary、Key Findings 数据表与月度电力概览免费公开。", "#world"),
        ("SRC-44", "Ember Global Electricity Data Explorer（全球开放月度/年度电力库）", "intl_org_global", "international", "全球200+经济体", "月度/年度",
         "https://ember-energy.org/data/electricity-data-explorer/", "全球80+主要经济体最新月度与200+经济体年度分电源发电量、用电总需求、人均用电与电力碳排放（CC-BY-4.0开源）",
         "国际月度高频电力对标最及时、机器可读性最好的权威开源数据库（平台全球月度需求同步主源）。", "#demand"),
        ("SRC-45", "Energy Institute《Statistical Review of World Energy》（世界能源统计年鉴开放数据包）", "intl_org_global", "international", "全球及主要国家", "年度",
         "https://www.energyinst.org/statistical-review", "1965年至今全球煤、油、气、核、水、风光一次能源消费量、储产贸易量及锂钴稀土关键矿产完整 Excel/CSV 数据包",
         "注意其一次电力转一次能源热当量采用时变热效率系数（约36%—40%），不同于国内发电煤耗法与IEA纯电热当量法。", "#world"),
        ("SRC-46", "国际可再生能源署（IRENA）IRENASTAT 统计与可再生发电成本库", "intl_org_global", "international", "全球各国", "年度",
         "https://www.irena.org/Data", "全球各国水电、陆风、海风、光伏、生物质、地热装机容量与年度《Renewable Power Generation Costs》LCOE/EPC造价基准",
         "跨国对比风光储工程投资造价与度电平准化成本（LCOE）的首选政府间组织公开源。", "#tools/params"),
        ("SRC-47", "Our World in Data (OWID) · Energy & Electricity Open Repository", "intl_org_global", "international", "全球各国", "年度持续更新",
         "https://ourworldindata.org/energy", "整合 Energy Institute、Ember 与 EIA 的长历史跨度全球各国一次能源、发电结构与人均能耗开源标准化 CSV",
         "适合拉取半个世纪以上超长历史演进对比，引用时应追溯标注其底层原始出处（EI 或 Ember）。", "#world"),
        ("SRC-48", "联合国统计司（UNSD）Energy Statistics Database", "intl_org_global", "international", "联合国全部成员国", "年度",
         "https://unstats.un.org/unsd/energystats/", "非OECD发展中国家（非洲、拉美、中亚、东南亚中小国）官方上报的《能源统计年鉴》与各国能源平衡表",
         "发布滞后约 1.5—2 年，但对缺乏高频电网平台的广大发展中经济体具有主权统计权威性。", "#world"),
        ("SRC-49", "世界银行（World Bank）Open Data · Energy & Economy Indicators", "intl_org_global", "international", "全球各国", "年度",
         "https://data.worldbank.org/topic/energy-and-mining", "各国通电率、输配电网损率、购买力平价（PPP）与市场汇率不变价 GDP、工业增加值占 GDP 比重",
         "跨国计算单位 GDP 电耗强度时，须明确区分“2015/2020美元市场汇率不变价 GDP”与“PPP购买力平价 GDP”口径。", "#trends/WRL-industry"),
        ("SRC-50", "国际货币基金组织（IMF）Primary Commodity Price System", "intl_org_global", "international", "全球基准市场", "月度",
         "https://www.imf.org/en/Research/commodity-prices", "布伦特/WTI/迪拜原油、澳大利亚纽卡斯尔/南非理查兹湾动力煤、美国Henry Hub/欧洲TTF/东北亚JKM LNG月度标准均价",
         "平台国际燃料价格长序列免费标准化核验源。", "#energy"),
        ("SRC-51", "Open-Meteo Historical Weather (ERA5) & Forecast Open API", "intl_org_global", "international", "全球0.25°网格与任意坐标", "日度/逐时",
         "https://open-meteo.com/en/docs/historical-weather-api", "欧洲中期天气预报中心（ECMWF）ERA5 1940年至今全球再分析逐时气温、湿度、辐射、风速、降水与未来14天数值预报",
         "ERA5官方定版滞后约5天，近5天衔接零时次同化实况；平台14个重点负荷城市与水电流域度日数每日自动同步源。", "#supply/weather"),
        ("SRC-52", "Global Carbon Project（全球碳预算年度开源数据集）", "intl_org_global", "international", "全球及各国分燃料", "年度",
         "https://globalcarbonbudget.org/", "全球及各国煤炭、石油、天然气、水泥工艺二氧化碳排放年度长序列与碳汇核算数据包",
         "每年11月COP气候大会期间更新当年预估与上年核定值。", "#world"),

        # 6. 北美能源统计监管机构与八大区域电网运行平台（11个）
        ("SRC-53", "美国能源信息署（EIA）Electricity Data Browser & Hourly Grid Monitor", "na_regulator_iso", "international", "美国全国、分州及66个平衡区", "逐时/月度/年度",
         "https://www.eia.gov/electricity/data/browser/", "美国分州工业/商业/居民终端售电量与零售电价、电厂级装机退役台账（EIA-860）、全美平衡区逐时发用电（EIA-930）及 AEO/STEO 展望",
         "美国零售售电量（Retail Sales）不含企业自备热电联产自用电（Direct Use），全口径总需求需将两者合并。", "#demand/USA"),
        ("SRC-54", "美国联邦能源监管委员会（FERC）电力市场监管与夏冬季评估", "na_regulator_iso", "international", "美国联邦州际电网", "季度/半年度",
         "https://www.ferc.gov/industries-data/electric", "Order 1920 跨区输电规划、Order 2222 分布式聚合、Order 2023 并网排队改革法规原文及《Summer/Winter Energy Market Assessment》",
         "查阅美国RTO/ISO批发市场规则改革与算力中心共址供电（Co-location）监管裁定的权威一手源。", "#trends/USA-business"),
        ("SRC-55", "北美电力可靠性公司（NERC）Reliability Assessments", "na_regulator_iso", "international", "美国、加拿大及墨西哥北部连接区", "半年度/年度",
         "https://www.nerc.com/pa/RAPA/ra/Pages/default.aspx", "《Long-Term Reliability Assessment (LTRA)》未来10年峰值负荷、规划备用裕度（PRM）与夏冬季极端寒潮热浪风险区评估",
         "全球公认的跨区域电力系统充裕度与极端天气保供风险评估标杆报告。", "#literature"),
        ("SRC-56", "PJM Interconnection · Data Miner 2（含北弗吉尼亚全球最大算力走廊 PJM-DOM）", "na_regulator_iso", "international", "美国中大西洋及中西部13州+DC", "5分钟/逐时/年度",
         "https://dataminer2.pjm.com/", "PJM全域及 Dominion 区（北弗吉尼亚数据中心集群）逐时实测负荷、节点LMP、边际ELCC系数、RPM容量市场拍卖出清价与负荷预测报告",
         "全球观察吉瓦级高密数据中心集群推升区域峰值负荷与容量拍卖价格飙升的头号实测样本。", "#load/pjm_dom"),
        ("SRC-57", "加州独立系统运营商（CAISO）Today's Outlook & OASIS", "na_regulator_iso", "international", "美国加利福尼亚州", "5分钟/逐时",
         "https://www.caiso.com/todays-outlook", "经典“鸭子曲线”总负荷与净负荷、傍晚3小时爬坡速率、超过7 GW电池储能实时充放电出力与弃光负电价实测",
         "研究高比例光伏+4小时电化学储能晚峰顶峰接力运行特征的最佳实测平台。", "#load/caiso"),
        ("SRC-58", "得克萨斯州电力可靠性委员会（ERCOT）Grid and Market Conditions", "na_regulator_iso", "international", "美国得克萨斯州", "5分钟/15分钟/逐时",
         "https://www.ercot.com/gridmktinfo/dashboards", "纯能量市场（无传统强制容量市场）实时负荷、风光储气出力、稀缺定价（上限5000美元/MWh）及大型负荷（算力/加密/绿氢）并网队列月报",
         "观察极端夏季高温热浪、冬季寒潮（如Uri风暴后改造）与纯能量市场价格激励边界的经典孤网样本。", "#load/ercot"),
        ("SRC-59", "美国中大陆独立系统运营商（MISO）Real-Time Displays", "na_regulator_iso", "international", "美国中西部至墨西哥湾15州", "5分钟/逐时",
         "https://www.misoenergy.org/markets-and-operations/real-time--market-data/", "北美陆上风电走廊与传统重工业带逐时负荷、季节性容量拍卖机制及南北跨区输电潮流",
         "煤电退役提速背景下实行四季分季容量充裕度考核的代表性大区电网。", "#load/miso"),
        ("SRC-60", "新英格兰独立系统运营商（ISO-NE）ISO Express", "na_regulator_iso", "international", "美国东北部新英格兰六州", "5分钟/逐时",
         "https://www.iso-ne.com/isoexpress/", "冬季天然气管道供暖与气电争气约束、分布式户用光伏遮蔽还原（Behind-the-Meter Solar）与远期容量市场数据",
         "ISO-NE公开提供还原屋顶光伏自发自用前后的双口径负荷曲线，极适合对标分布式遮蔽效应。", "#load/isone"),
        ("SRC-61", "纽约独立系统运营商（NYISO）Real-Time Dashboard & Gold Book", "na_regulator_iso", "international", "美国纽约州", "5分钟/年度",
         "https://www.nyiso.com/real-time-dashboard", "纽约大都市高密度商业空调负荷、海上风电/水电受入及年度《Load & Capacity Data Report (Gold Book)》30年负荷与电气化预测",
         "NYISO《Gold Book》分项列出电动汽车、建筑热泵电采暖与大型数据中心对冬夏双峰的逐年增量预测。", "#load/nyiso"),
        ("SRC-62", "美国能源部邦纳维尔电力局（BPA）太平洋西北水电风电实时运行库", "na_regulator_iso", "international", "美国太平洋西北部哥伦比亚河流域", "5分钟",
         "https://transmission.bpa.gov/Business/Operations/Wind/", "哥伦比亚河大型梯级水电、风电、总负荷及跨区外送加州直流/交流通道5分钟级长历史公开序列",
         "对标高比例流域梯级水电系统来水丰枯与寒潮电采暖负荷特性的优质实测源。", "#load/bpa"),
        ("SRC-63", "美国劳伦斯伯克利国家实验室（LBNL）EMP 电力市场、并网排队与数据中心研究库", "na_regulator_iso", "international", "美国全国", "年度专题数据包",
         "https://emp.lbl.gov/", "美国《Queued Up》超2600 GW发电与储能并网排队数据库、《United States Data Center Energy Usage Report》算力能耗PUE与负荷基准表",
         "国际公认最扎实的数据中心分芯片服务器耗电拆解与风光储并网瓶颈实证数据包。", "#literature"),

        # 7. 欧洲官方统计局与主要输电系统运营商透明平台（11个）
        ("SRC-64", "欧盟统计局（Eurostat）Energy Database", "eu_stat_tso", "international", "欧盟27国及欧洲经济区", "月度/半年度/年度",
         "https://ec.europa.eu/eurostat/web/energy/database", "欧盟各国完整能源平衡表、月度电力与天然气供需、工商业与居民分档含税/不含税电价气价及热泵保有量",
         "欧盟可再生能源占比法定考核指标的分母为“总终端能源消费（GFEC）”，不同于纯发电量占比。", "#world/EU"),
        ("SRC-65", "欧洲输电系统运营商联盟（ENTSO-E）Transparency Platform", "eu_stat_tso", "international", "欧洲35+国家电网", "15分钟/30分钟/逐时",
         "https://transparency.entsoe.eu/", "泛欧各国实际负荷、日前负荷预测、分电源逐时发电出力、跨国联络线物理潮流与日前耦合电价及 ERAA/TYNDP 规划包",
         "全球跨国互联电网运行数据标准化披露程度最高的法定透明平台（免费注册即可获取API）。", "#load"),
        ("SRC-66", "德国联邦网络局（Bundesnetzagentur）SMARD 电力市场数据门户", "eu_stat_tso", "international", "德国及邻国市场区", "15分钟/逐时",
         "https://www.smard.de/en", "德国15分钟级总负荷、陆风海风光伏褐煤硬煤燃气出力、跨国净进出口与日前负电价时段统计（支持一键免登录下载CSV）",
         "研究高风光占比下“暗风静稳期（Dunkelflaute）”气煤顶峰与夏季午间深度负电价的欧洲第一样本。", "#load/smard"),
        ("SRC-67", "法国输电网公司（RTE）éCO2mix 实时与历史电力门户", "eu_stat_tso", "international", "法国", "15分钟/30分钟",
         "https://www.rte-france.com/en/eco2mix", "法国核电机组群出力、水电风光出力、冬季强电采暖负荷（降温1℃全国负荷激增约2.4 GW）与跨国电力净出口实测",
         "全球建筑直接电采暖气温敏感度最高的大型电网样本（平台冬季电采暖曲线核心参照源）。", "#load/rte"),
        ("SRC-68", "英国国家能源系统运营商（NESO，原ESO）Open Data Portal", "eu_stat_tso", "international", "英国大不列颠电网", "30分钟/年度",
         "https://www.neso.energy/data-portal", "英国半小时结算周期实测负荷、海上风电与跨海直流互联出力、容量市场拍卖结果及《Future Energy Scenarios (FES)》",
         "煤电已实现全面清零退出的G7大型海岛互联电网转型与容量拍卖标杆数据源。", "#load/neso"),
        ("SRC-69", "西班牙电网公司（Redeia / REE）e·sios 市场与系统运行透明平台", "eu_stat_tso", "international", "西班牙伊比利亚半岛", "5分钟/逐时",
         "https://www.esios.ree.es/en", "西班牙5分钟级实测负荷、高比例光伏光热风电出力、伊比利亚气电价格机制与大停电/电压支撑复盘技术数据",
         "高比例同步机被逆变器电源替代背景下的南欧夏季高温受端电网高频实测源。", "#load/ree"),
        ("SRC-70", "意大利国家输电网（Terna）Data Portal & Driving Energy", "eu_stat_tso", "international", "意大利全国及南北7个市场价区", "15分钟/逐时/月度",
         "https://dati.terna.it/en", "意大利南北分区负荷、气电与阿尔卑斯水电出力、跨国受电（占总用电逾14%）及月度工业用电指数（IMCEI）",
         "Terna每月发布的IMCEI大工业高耗能样本实时抄表指数是欧洲“电力看工业景气”的经典标杆。", "#load/terna"),
        ("SRC-71", "比利时输电网（Elia）Open Data Portal", "eu_stat_tso", "international", "比利时", "15分钟",
         "https://opendata.elia.be/", "比利时15分钟总负荷與配网估算负荷、北海海上风电集群实发功率与不平衡结算电价开放接口",
         "提供区分输电网直测负荷与含配网分布式电源还原后的总估算负荷双序列。", "#load/elia"),
        ("SRC-72", "瑞典国家电网（Svenska kraftnät）The Control Room & Mimer", "eu_stat_tso", "international", "瑞典（SE1—SE4四价区）与北欧同步网", "逐时",
         "https://www.svk.se/en/national-grid/the-control-room/", "瑞典北部水电风电富集区（SE1/SE2）向南部负荷中心（SE3/SE4）输送断面与南北悬殊分区电价实测",
         "研究国内“西北/西南清洁电源富集区外送受限、南北价差拉大”的极佳北欧参照系。", "#load/svk"),
        ("SRC-73", "爱尔兰中央统计局（CSO）Data Centres Metered Electricity Consumption", "eu_stat_tso", "international", "爱尔兰全国", "季度",
         "https://www.cso.ie/en/statistics/energy/datacentresmeteredelectricityconsumption/", "全球唯一由国家统计局按季度单独抄表公开发布的全国数据中心真实耗电量及占全国总用电比重（已超21%）官方序列",
         "验证算力中心用电真实平稳高负荷率与区域电网饱和约束的全球黄金实证基准（平台已完整同步44个季度）。", "#load/dc"),
        ("SRC-74", "挪威水资源与能源局（NVE）北欧水库蓄能周报门户", "eu_stat_tso", "international", "挪威及北欧水电区", "周度",
         "https://www.nve.no/energi/analyser-og-statistikk/magasinstatistikk/", "挪威全国及五大价格分区水电站水库蓄能充盈率（GWh / %）与过去20年历史中位数、极值包络带周度对比",
         "国际水电流域蓄能监测可视化的教科书级范本，直接对标我国西南梯级水库汛末蓄能跟踪。", "#supply/weather"),

        # 8. 亚太及重点新兴经济体官方能源电力机构（10个）
        ("SRC-75", "日本经济产业省资源能源厅（ANRE）能源白皮书与电力调查统计", "apac_emerging", "international", "日本全国及十大电力辖区", "月度/年度",
         "https://www.enecho.meti.go.jp/statistics/electric_power/ep002/", "日本《第7次能源基本计划》、月度分电源发电与大口工业售电量、核电重启进度与 LNG 库存统计",
         "日本官方规划与统计广泛采用**财年（Fiscal Year：当年4月1日至次年3月31日）**，跨国对比须注意与公历年对齐。", "#trends/JPN-planning"),
        ("SRC-76", "日本广域电力运营推进机关（OCCTO）长期需给展望与容量市场门户", "apac_emerging", "international", "日本全国十大区域电网互联", "季度/年度",
         "https://www.occto.or.jp/", "日本未来10年全国及各区域最大负荷与供给力平衡预测（含AI数据中心与台积电熊本/Rapidus千岁晶圆厂增量）、跨区联络线与容量市场拍卖结果",
         "日本因50Hz（东日本）与60Hz（西日本）频率分割存在变频联络线上限，分区域预备率（需≥8%）必须分片校核。", "#trends/JPN-demand"),
        ("SRC-77", "东京电力电网（TEPCO Power Grid）でんき予報（实时与历史逐时供需实绩）", "apac_emerging", "international", "日本首都圈关东电网", "5分钟/30分钟/逐时",
         "https://www.tepco.co.jp/forecast/", "东京都市圈逐时实测负荷、当日供给能力、光伏压低午间净负荷实绩（提供2016年至今完整CSV下载）",
         "东亚高密度大都市夏冬双峰负荷曲线的权威连续公开源（平台已收录2025—2026年序列）。", "#load/tepco"),
        ("SRC-78", "韩国电力交易所（KPX）EPSIS 电力统计信息系统 & KESIS 国家能源统计", "apac_emerging", "international", "韩国", "实时/月度/年度",
         "https://epsis.kpx.or.kr/", "韩国《第11次电力供需基本计划（2024—2038）》、半导体与重化工业用电、核电煤电LNG出力与SMP系统边际电价",
         "全球制造业与半导体集群高电力密度经济体的核心东亚对标源。", "#world/KOR"),
        ("SRC-79", "印度中央电力局（CEA）National Power Portal & 国家电力规划（NEP）", "apac_emerging", "international", "印度全国及五大区域电网", "月度/年度",
         "https://cea.nic.in/", "印度《国家电力规划（NEP）》、第20次电力调查分邦负荷预测、月度全国峰值需求与晚峰供电缺口、煤电厂存煤天数及500GW非化石并网月报",
         "印度官方统计同样采用**财年（4月—次年3月）**；每年4—6月季风前极端酷暑是印度全网最高负荷与夜间缺电高发期。", "#demand/IND"),
        ("SRC-80", "印度电网控制器公司（Grid-India，原POSOCO）每日全印电网运行日报", "apac_emerging", "international", "印度全国五大区域", "日度",
         "https://grid-india.in/en/reports/daily-psp-report/", "全印每日实测最大满足负荷、最大未满足缺口、各电源日发电量及跨区潮流日报",
         "跟踪新兴大国空调普及加速期日内午间光伏充裕与晚峰煤水顶峰紧平衡的每日一手快报。", "#trends/IND-demand"),
        ("SRC-81", "澳大利亚能源市场运营商（AEMO）NEM Dashboard &《综合系统规划（ISP）》", "apac_emerging", "international", "澳大利亚国家电力市场（东部五州）", "5分钟/年度",
         "https://aemo.com.au/energy-systems/electricity/national-electricity-market-nem/data-nem", "全球屋顶户用光伏渗透率最高电网的5分钟级运行需求（Operational Demand）、午间最低净负荷记录、5分钟现货结算价与20年《ISP》电网储能规划",
         "南半球季节与我国相反（12月—2月为迎峰度夏最高负荷季），AEMO严格区分含屋顶光伏的基础总需求与下网运行需求。", "#load/aemo"),
        ("SRC-82", "东盟能源中心（ACE）ASEAN Energy Database System (AEDS)", "apac_emerging", "international", "东盟十国（ASEAN）", "年度/专题",
         "https://aeds.aseanenergy.org/", "《东盟能源展望（AEO8）》、东盟十国一次能源与发电装机汇总、东盟跨国电网互联（APG，如老泰马新LTMS走廊）进展",
         "统筹对比东南亚制造业转移承接国与算力走廊整体供需格局的区域官方政府间机构源。", "#trends/ASEAN-energy"),
        ("SRC-83", "新加坡能源市场管理局（EMA）Singapore Energy Statistics", "apac_emerging", "international", "新加坡", "月度/半小时/年度",
         "https://www.ema.gov.sg/resources/singapore-energy-statistics", "新加坡半小时系统负荷与USEP统一能源现货均价、95%气电结构、数据中心用电占比及2035年进口6 GW低碳电力规划",
         "热带常年高湿恒温城市电网与亚太核心算力枢纽（叠加毗邻马来西亚柔佛走廊）的基准统计源。", "#load/dc"),
        ("SRC-84", "越南工贸部（MOIT）/ 越南电力集团（EVN）& 印尼能源矿产资源部（ESDM）规划公报", "apac_emerging", "international", "越南 · 印度尼西亚", "年度",
         "https://www.evn.com.vn/", "越南《第八个国家电力发展规划（PDP8）》与直接购电协议（DPPA）实施细则、印尼国电PLN十年电力供应业务规划《RUPTL》及镍冶炼园区自备煤电统计",
         "印尼镍铁冶炼工业园区拥有庞大离网自备燃煤电厂（Captive Coal），看印尼总发电量须确认是否已纳入工业自备电厂口径。", "#trends/ASEAN-planning"),
        ("SRC-85", "OpenAI 官方研究与基础设施实测发布（News & Technical Papers RSS）", "ai_compute_frontier", "international", "全球 · 美国", "不定期/实时RSS",
         "https://openai.com/news/", "《Inference Water and Energy Use》（2026-12-09）等前沿大模型生产集群单次提问电耗（中位数0.33 Wh、均值2.9 Wh）、机房现场耗水（0.002 mL）与电网发电间接耗水（0.91 mL）及预训练摊销电表实测论文",
         "OpenAI采用租用云机房全口径月度IT电表与PUE/WUE分摊法（含CPU/网络与闲置备用算力）；重度Agent/Codex长尾使均值（2.9 Wh）达中位数（0.33 Wh）近9倍。", "#hotspot/aidc-power-2026"),
        ("SRC-86", "Google 可持续发展年报与 AI 规模化能效遥测（Google Sustainability & AI Blog）", "ai_compute_frontier", "international", "全球", "年度/专题论文",
         "https://sustainability.google/reports/", "全球Google数据中心总用电量（43.59 TWh）、年均PUE/WUE、24/7全天候无碳电力（CFE）匹配率及Gemini Apps单次文本提示词实测电耗（中位数0.24 Wh、现场耗水0.26 mL）",
         "区分位置基（Location-based）与市场基（Market-based，计入绿电PPA后碳排降约89%）两套核算口径；Google单次提示词实测仅统计文本请求且不含未部署闲置机群。", "#tools/aidc-forecast"),
        ("SRC-87", "Microsoft Research 前沿推理能耗研究与数据中心可持续台账", "ai_compute_frontier", "international", "全球 · 北美/欧洲", "年度/实时RSS",
         "https://www.microsoft.com/en-us/research/", "生产级前沿大模型推理能耗标定（常规提问0.31 Wh vs 深度长思维链推理3.91 Wh）、Azure零蒸发闭环液冷园区架构及核电/绿电长期PPA披露",
         "长思维链（Reasoning）生成大量中间思考Token，单次请求电耗可达常规短问答的10倍以上，规划侧须跟踪推理Token长度结构迁移。", "#tools/aidc-forecast"),
        ("SRC-88", "美国劳伦斯伯克利国家实验室（LBNL）数据中心能源与水耗研究（ETA & Water IMPACT）", "ai_compute_frontier", "international", "美国", "专题权威报告",
         "https://eta.lbl.gov/publications", "美国能源部法定委托《美国数据中心能源使用报告》（176 TWh基期与2028年325—580 TWh预测）、全美并网排队库《Queued Up》及平衡区逐时发电耗水因子模型（Water IMPACT）",
         "严格区分取水量（Withdrawal）与消耗性耗水（Consumption），并拆分机房直接冷却耗水（2023年660亿升）与电厂发电间接耗水（近8,000亿升）。", "#literature"),
        ("SRC-90", "Epoch AI 全球前沿大模型算力、集群功率与芯片能效开放数据库", "ai_compute_frontier", "international", "全球", "月度持续更新",
         "https://epoch.ai/data", "全球前沿AI模型训练算力（FLOPs）、超大规模AI集群装机功率（MW/GW级）、AI加速器出货量与TDP热设计功耗历史序列CSV开放下载",
         "芯片额定TDP之和不等于园区实际电网运行负荷，折算至园区并网功率须乘以集群综合利用率并计入网络存储及PUE配套。", "#tools/aidc-forecast"),
        ("SRC-89", "美国电力科学研究院（EPRI）Powering Intelligence 与 DCFlex 算电协同试验平台", "ai_compute_frontier", "international", "北美 · 全球", "专题报告/试验公报",
         "https://www.epri.com/powering-intelligence", "美国各州数据中心占州总用电比重预测、大型AI集群毫秒级阶跃功率冲击测试及联合云厂商与电网公司开展的数据中心灵活调节（DCFlex）实证结果",
         "重点关注AI训练同步通信引发的短时有功剧烈波动对区域电网频率稳定和备用容量的边际要求。", "#load/dc"),
        ("SRC-91", "Anthropic 前沿模型研究与算力基础设施报告", "ai_compute_frontier", "international", "美国 · 全球", "不定期专题",
         "https://www.anthropic.com/research", "Claude系列模型Agent长程任务调用结构（Anthropic Economic Index）及2027—2030年吉瓦级前沿训练与推理集群电力基础设施需求白皮书",
         "Agent自主编程与多步工具调用会显著拉长单次会话活跃Token数与机群持续高负载时长。", "#hotspot/aidc-power-2026"),
        ("SRC-92", "Meta 可持续发展报告与超大规模 AI 园区水电环境账本", "ai_compute_frontier", "international", "全球 · 美国/欧洲", "年度",
         "https://sustainability.atmeta.com/", "Meta自建超大规模数据中心逐站点年度用电量（MWh）、取水与耗水量、年均PUE（约1.08—1.11）与WUE实绩数据表",
         "Meta以自建单业主超大型园区为主，其PUE/WUE代表自有定制机房前沿水平，通常低于多租户商业托管IDC均值。", "#load/dc"),
        ("SRC-93", "NVIDIA 数据中心与加速计算能效技术博客（NVIDIA Data Center Blog）", "ai_compute_frontier", "international", "全球", "实时RSS",
         "https://blogs.nvidia.com/", "新一代GPU/NVL72机柜单柜功率密度（120 kW+）、45℃温水直冷液冷架构、800V高压直流供电及推理单Token焦耳能耗代际演进实测",
         "实验室满载基准（MLPerf）侧重峰值吞吐能效，折算全年电量时须结合云商真实昼夜流量波谷与冗余待机损耗。", "#tools/params"),
        ("SRC-94", "Mistral AI 大模型全生命周期环境审计（LCA Environmental Audit）", "ai_compute_frontier", "international", "欧洲 · 法国", "专题审计报告",
         "https://mistral.ai/news", "联合法国ADEME与Carbone 4审计的大模型预训练、服务器芯片制造隐含碳排及单次400-token推理全生命周期耗水（45 mL）与碳足迹（1.14 g CO2e）",
         "Mistral口径包含服务器硬件制造与机房建设隐含足迹（LCA全生命周期），不可与仅统计运行期电表与冷却水的OpenAI/Google运行口径直接混比。", "#literature"),
        ("SRC-95", "Electricity Maps 全球区域电网逐时发电结构与位置基碳强度平台", "ai_compute_frontier", "international", "全球 200+ 电网分区", "逐时实时",
         "https://www.electricitymaps.com/", "全球主要平衡区（Balancing Authority）逐时电源出力结构、跨区交换潮流修正后的用电端位置基碳排放因子（gCO2eq/kWh）与无碳电力占比",
         "OpenAI《推理的水与电耗》等报告即采用其平衡区逐时位置基排放因子；做算力选址电碳评估时需区分平均排放因子与边际排放因子。", "#world"),
        ("SRC-96", "arXiv 算力基础设施与电力系统交叉开放预印本库（cs.CY / cs.DC / eess.SY）", "ai_compute_frontier", "international", "全球学术与工业界", "每日更新（Atom API）",
         "https://arxiv.org/", "大模型推理电耗水耗实测、数据中心逐时负荷时空迁移灵活性、流域子水系算力耗水压力及高比例新能源并网可靠性最新开放全文论文",
         "预印本时效极高但尚未全部完成同行评议，站内自动提取其定量数值作为候选提示，经核对一手方法边界后方可晋升为核验参数。", "#literature"),
        ("SRC-97", "山西电力交易中心 & 国家能源局山西监管办现货市场专栏", "cn_exchange_gec", "domestic", "山西", "月度简报/5分钟出清",
         "https://sxb.nea.gov.cn/", "全国首个转正式运行省级现货市场（山西）月度日前/实时出清均价、5分钟（每日288点）实时出清数据、小时级绿电交易及算力企业/绿电直连入市方案",
         "山西已全面取消零售固定价格套餐并推行实时市场5分钟出清，外送大省需同步观察晋电外送联络线计划对省内实时裕度与出清价的影响。", "#knowledge/mechanisms"),
        ("SRC-98", "甘肃电力交易中心 & 国家能源局甘肃监管办现货市场专栏", "cn_exchange_gec", "domestic", "甘肃", "月度简报/自然日开市",
         "https://gsb.nea.gov.cn/", "甘肃电力现货市场（正式运行）发电侧与用户侧双边报量报价出清均价、“年度—月度—周—自然日”全周期中长期衔接及新能源存量机制电价（0.3078元/度）差价结算月报",
         "甘肃是全国首个用户侧报量报价参与现货及常态化按交易日历开市的省份，河西走廊高比例风光使午间谷段与晚峰价差极具代表性。", "#knowledge/mechanisms"),
        ("SRC-99", "内蒙古电力交易中心（蒙西电力现货市场公开信息披露门户）", "cn_exchange_gec", "domestic", "内蒙古（蒙西）", "月度简报/5分钟出清",
         "https://www.impex.org.cn/", "蒙西电力现货市场（正式运行）月度运行简报（1—10月市场交易电量3,174亿千瓦时）、呼包东与呼包西断面阻塞分区节点电价及高载能负荷响应实绩",
         "蒙西电网独立于国网经营区，网内高载能工业基荷占比极高且实行5分钟实时出清，东西断面阻塞常导致同一时刻分区现货价差悬殊。", "#demand/cn-15"),
        ("SRC-100", "湖北电力交易中心 & 国家能源局华中监管局（鄂赣渝藏市场专栏）", "cn_exchange_gec", "domestic", "湖北 · 江西 · 重庆", "月度/规则通报",
         "https://hzj.nea.gov.cn/", "湖北电力现货市场（正式运行）水火互济月度出清通报、零售市场价格联动改革及《江西省电力市场规则（5.0版）》（实时5分钟出清）监管披露文件",
         "华中区域受三峡及省内水电丰枯季节转换与特高压交直流受入耦合明显，迎峰度夏与枯水期现货均值斜率陡峭。", "#short-term"),
        ("SRC-101", "浙江电力交易中心 & 国家能源局浙江监管办现货市场专栏", "cn_exchange_gec", "domestic", "浙江", "月度简报/5分钟出清",
         "https://zjb.nea.gov.cn/", "浙江电力现货市场（正式运行/5分钟实时出清）节点边际电价（LMP）月报、损益分摊清算及2027年度发售一体与同一实控人售电签约比例双20%红线监管通报",
         "浙江为典型高商业负荷与高分布式光伏沿海受端电网，外来电与气电顶峰成本对晚峰实时节点电价起决定作用。", "#demand/cn-33"),
        ("SRC-102", "安徽电力交易中心 & 国家能源局华东监管局（沪苏皖闽市场专栏）", "cn_exchange_gec", "domestic", "安徽 · 长三角", "月度通报/跨省互济",
         "https://hdj.nea.gov.cn/", "安徽电力现货市场（2026年9月全国第9个、长三角第2个转正式运行）月度运行通报、国网区域首创独立储能报量报价现货出清及长三角跨省绿电/现货互济披露",
         "安徽现货呈现典型“午间低、早晚高”与“皖北新能源富集区低、皖南负荷区高”时空分布，独立储能报量报价价差套利机制成熟。", "#demand/cn-34"),
        ("SRC-103", "江苏电力交易中心 & 国家能源局江苏监管办市场专栏", "cn_exchange_gec", "domestic", "江苏", "月度竞价/结算试运行",
         "https://jsb.nea.gov.cn/", "江苏月度集中竞价成交电量与加权均价（全国最大省内直接交易市场风向标）、燃煤与绿电成交分项价及《电力零售市场交易工作指引》批零传导披露",
         "江苏与浙江合计贡献国网经营区近一半直接交易规模，月度集中竞价量价变动是预判华东供需紧平衡与煤电成本传导的先行指标。", "#demand/cn-32"),
        ("SRC-104", "四川电力交易中心 & 国家能源局四川监管办市场专栏", "cn_exchange_gec", "domestic", "四川", "月度/24时段曲线",
         "https://scb.nea.gov.cn/", "四川高比例水电电网现货连续结算试运行简报、全年24时段带曲线中长期签约（超2,000亿度）及枯水期410元/MWh实时价格上限触发时段统计",
         "四川水电装机占比逾七成，汛期弃水低谷与枯水期硬缺口顶峰之间的现货电价季节性振幅居全国首位。", "#demand/cn-51"),
        ("SRC-105", "福建电力交易中心 & 国家能源局福建监管办市场专栏", "cn_exchange_gec", "domestic", "福建", "月度通报",
         "https://fjb.nea.gov.cn/", "福建核、风、光、水、火多电源协同电力现货市场运行简报、海上风电入市消纳及发电侧可靠容量补偿机制披露",
         "福建核电与海上风电比重高，冬季大风期与台风季电源出力剧烈波动对现货日内调峰定价影响突出。", "#demand/cn-35"),
        ("SRC-106", "国家能源局南方监管局（南方区域五省区电力现货市场监管专栏）", "cn_exchange_gec", "domestic", "广东·广西·云南·贵州·海南", "月度/周度监管通报",
         "https://nfj.nea.gov.cn/", "南方区域跨省区统一电力现货市场运行监管通报、粤桂滇黔琼五省区省内中长期与区域现货衔接评估及售电市场批零倒挂风险防控指引",
         "南方区域现货实现五省区统一出清，需区分发电侧快报加权均价与计入跨省输电费、阻塞盈余分摊后的用户侧最终结算单价。", "#overview/south"),
        ("SRC-107", "国家能源局西北监管局（陕宁青新省内现货与西北省间互济专栏）", "cn_exchange_gec", "domestic", "陕西·宁夏·青海·新疆", "月度统计通报",
         "https://xbj.nea.gov.cn/", "西北区域省间调峰与现货余缺互济月度电量、陕西/宁夏/青海/新疆现货结算试运行简报及取消入市工商业用户政府固定分时电价执行跟踪",
         "西北高比例新能源送端需重点关注午间省内现货地板价与跨省特高压外送曲线的耦合关系。", "#short-term"),
        ("SRC-108", "中国能源新闻网（《中国电力报》）区域及各省电力现货行情首发专栏", "cn_exchange_gec", "domestic", "全国及31省区", "周度/月度持续更新",
         "https://www.cpnn.com.cn/news/dianli2023/", "广州电力交易中心《南方区域电力现货市场每周行情一览》（含五省区及煤/气/水/新能源分品种日前与实时均价）、辽宁等省负电价时长实测及各省年度交易方案全文",
         "部分省级交易平台内部系统需UKey数字证书登录，中能传媒电力与地方能源频道是各交易中心向社会公开发布周度/月度现货行情简报的权威首发渠道。", "#knowledge/cases"),
    ]

    sites = []
    for sid, name, cat_id, scope, region, freq, url, key_data, tip, route in raw_sites:
        sites.append({
            "id": sid,
            "name": name,
            "categoryId": cat_id,
            "scope": scope,
            "region": region,
            "frequency": freq,
            "url": url,
            "keyData": key_data,
            "basisTip": tip,
            "inPlatformRoute": route,
        })

    return {
        "schemaVersion": 1,
        "updatedAt": "2026-12-11",
        "title": "国内外 108 个权威一手数据源网站分类导航",
        "governanceRule": "100% 收录政府部委、官方统计局、能源监管机构、电网/交易中心信息披露平台及国际权威能源组织官网，严禁收录二次财经门户转载站。",
        "categories": categories,
        "stats": {
            "totalSites": len(sites),
            "domesticSites": sum(1 for s in sites if s["scope"] == "domestic"),
            "internationalSites": sum(1 for s in sites if s["scope"] == "international"),
            "byCategory": {
                c["id"]: sum(1 for s in sites if s["categoryId"] == c["id"])
                for c in categories
            },
        },
        "sites": sites,
    }


def main() -> int:
    terms_obj = build_core_terms()
    cal_obj = build_release_calendar()
    src_obj = build_primary_sources_directory()

    p_terms = ROOT / "data" / "knowledge" / "core-terms.json"
    p_cal = ROOT / "data" / "calendar" / "release-calendar.json"
    p_src = ROOT / "data" / "sources" / "primary-sources-directory.json"

    for p, obj in ((p_terms, terms_obj), (p_cal, cal_obj), (p_src, src_obj)):
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(json.dumps(obj, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    print(
        f"[BATCH-1-ASSETS] Built core-terms={terms_obj['stats']['totalTerms']} (6 themes) | "
        f"release-calendar={cal_obj['stats']['totalItems']} ({cal_obj['stats']['activeWindowPendingItems']} active window) | "
        f"primary-sources={src_obj['stats']['totalSites']} (9 categories)."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
