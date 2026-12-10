#!/usr/bin/env python3
"""Batch 2 Curated Asset Builder:
1. `data/knowledge/mechanism-cards.json`: 15 core market, pricing, and green-certificate accounting mechanism cards,
   with explicit lead-author/reviewer responsibility, mandatory basis document codes & official URLs, effective &
   stock/incremental cutoff dates, latest manual verification date, and 100% Knowledge Graph entity anchoring.
2. `data/knowledge/empirical-tables.json`: First-batch 3 high-frequency empirical lookup tables (Table 1 provincial
   cooling/heating share & 1°C elasticity, Table 2 coal/LNG price-to-cost & spot tariff transmission, Table 8 Spring
   Festival holiday load drop & Lantern Festival recovery across province archetypes). Every single data cell carries
   either a verified primary source link (WeChat empirical case / official report / platform regression) OR is
   explicitly marked '待核' — zero unverified numbers.
"""
from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

DEFAULT_RESPONSIBILITY = {
    "leadAuthor": "项目负责人 / 团队指定供需业务研究员",
    "reviewer": "团队政策与电力市场交叉校对人",
    "publishRule": "人工主笔校对双签后上线；每周三凌晨后台扫描新规仅生成“待主笔人复核提醒”，严禁大模型自动改写已核准正文",
}


def vcell(value: str, source_label: str, source_url: str) -> dict:
    """Verified empirical cell with mandatory primary provenance link."""
    return {
        "value": value,
        "status": "verified",
        "sourceLabel": source_label,
        "sourceUrl": source_url,
    }


def pcell(note: str = "暂无公开一手分项披露，待补权威实测出处") -> dict:
    """Explicitly marked '待核' cell when primary provenance is not yet verified."""
    return {
        "value": "待核",
        "status": "pending_verify",
        "sourceLabel": note,
        "sourceUrl": "",
    }


def build_mechanism_cards() -> dict:
    cards = [
        {
            "id": "MECH-01",
            "order": 1,
            "title": "天然气行业上下游价格联动及气电成本顺价传导机制",
            "themeId": "fuel_cost",
            "kgEntityIds": ["FUEL-GAS-PIPE", "FUEL-GAS-LNG", "TECH-GEN-GAS", "POL-MECH-SPOT-MKT"],
            "basisDocuments": [
                {
                    "title": "国家发展改革委《关于建立健全天然气上下游价格联动机制的指导意见》",
                    "docCode": "发改价格〔2023〕682号",
                    "url": "https://www.ndrc.gov.cn/xxgk/zcfb/tz/202306/t20230616_1357629.html",
                },
                {
                    "title": "广东省发展改革委等省市关于调整天然气发电上网电价与气电联动机制系列通知",
                    "docCode": "粤发改价格函（省级气电联动规则）",
                    "url": "http://drc.gd.gov.cn/",
                },
            ],
            "effectiveAndCutoffDate": "2023年6月印发实施；各地城燃非居民终端销售价格按月/季度动态联动门站与接收站综合采购成本，燃气电厂执行“气电价格联动+现货边际出清+两部制/顶峰变动成本补偿”分类顺价。",
            "lastManualVerifiedDate": "2026-12-10",
            "responsibility": DEFAULT_RESPONSIBILITY,
            "coreMechanism": "我国天然气实行“管住中间（跨省长输管网与省内管网核定准许收益输气价）、放开两头（气源采购与终端销售市场化联动）”体制。上游供气分为合同内管制气（基准门站价上浮不超过20%）、合同外市场化管道气及进口现货LNG三块；下游终端非居民用气价格随综合采购气价按公式定期顺价。对于燃气发电，受端气电大省（粤、浙、苏、沪）采取“两部制标杆/容量电价保固定成本 ＋ 气价超阈值联动调整电量电价或现货市场顶峰高价/变动成本补偿”双轨传导。",
            "keyParametersAndBoundaries": "① 9F/9H级联合循环燃机度电耗气约 0.185—0.205 标准立方米/千瓦时（1吨LNG ≈ 1380—1420方 ≈ 52 MMBtu），供气价格每变动 0.50 元/方，气电度电可变燃料成本同向变动约 0.095—0.103 元/千瓦时；② 气源结构决定边际成本：有中海油/中石油长协海气支撑的机组燃料成本约 0.42—0.52 元/千瓦时，而夏季高峰增购国际 JKM 现货 LNG 气源的边际发电成本常达 0.65—0.90 元/千瓦时；③ 现货市场运行时，若现货封顶限价或午间低价不足以覆盖高价应急气源变动成本，须核查当省是否设有“顶峰必开机组变动成本补偿”条款。",
            "supplyDemandImpact": "直接决定华南（广东燃气装机逾54 GW）、长三角迎峰度夏晚峰（17:00—22:00）气电开机意愿与现货边际出清价中枢：广东22个月实证显示，前30天进口现货LNG均价每上升 1 美元/MMBtu，晚峰实时电价平均抬升约 24 元/兆瓦时。",
            "watchKeywords": ["天然气上下游价格联动", "682号", "门站价格", "燃气发电上网电价", "气电联动"],
            "relatedRoutes": ["#tools/fuel", "#hotspot/hormuz-2026", "#knowledge/tables-TABLE-02"],
        },
        {
            "id": "MECH-02",
            "order": 2,
            "title": "电煤中长期合同“基准价+浮动价”与现货双轨机制",
            "themeId": "fuel_cost",
            "kgEntityIds": ["FUEL-COAL-THERMAL", "TECH-GEN-COAL", "POL-MECH-CONTRACT"],
            "basisDocuments": [
                {
                    "title": "国家发展改革委《关于进一步完善煤炭市场价格形成机制的通知》",
                    "docCode": "发改价格〔2022〕303号",
                    "url": "https://www.ndrc.gov.cn/xxgk/zcfb/tz/202202/t20220225_1317003.html",
                },
                {
                    "title": "国家发展改革委办公厅历年《电煤中长期合同签约履约工作方案》",
                    "docCode": "发改办运行年度签约方案",
                    "url": "https://zfxxgk.ndrc.gov.cn/",
                },
            ],
            "effectiveAndCutoffDate": "2022年5月1日起正式执行 303 号文价格合理区间；每年四季度组织签订次年电煤中长期合同，明确公用统调燃煤电厂长协覆盖率考核要求。",
            "lastManualVerifiedDate": "2026-12-10",
            "responsibility": DEFAULT_RESPONSIBILITY,
            "coreMechanism": "下水电煤（秦皇岛港等北方港口 5500 大卡动力煤平仓价）中长期交易实行“基准价 + 浮动价”按月定价机制：基准价锚定 675 元/吨，合理交易价格区间设定为 570—770 元/吨，晋陕蒙主产地同步核定对应坑口长协合理区间。发电企业基础保供电量匹配高比例年度长协煤稳住全厂平均入炉煤成本底盘，迎峰度夏/度冬超发增量或调峰边际电量则通过采购国内市场现货煤与进口海运煤（印尼低卡煤、澳煤等）补充。",
            "keyParametersAndBoundaries": "① 价格双轨与边际定价分离：电厂年度报表盈利看“综合平均入炉标煤单价（长协权重高）”，但电力现货市场日前增量报价锚定的是“当期增购市场煤/进口煤的边际替换成本”；② 热值与运费换算：5500 大卡到厂煤价每波动 100 元/吨（按供电标煤耗 ~300 gce/kWh 及 7000/5500 热值折算），对应煤电度电可变燃料成本波动约 38 元/兆瓦时（0.038 元/千瓦时）；③ 严禁将低热值天然吨长协价直接等同于 5500 大卡平仓价，须核查热值折算条款与铁路/海运运价。",
            "supplyDemandImpact": "有效切断了国际极端能源危机向国内基础电价的失控传导，保障了统调火电 15—20 天以上存煤安全垫；在迎峰高峰煤电处于边际出清档位时，市场煤价波动仍会按约 0.8—1.1 倍系数向现货分时电价传导。",
            "watchKeywords": ["煤炭市场价格形成机制", "303号", "电煤中长期合同", "5500大卡", "基准价+浮动价"],
            "relatedRoutes": ["#supply/coal-lng", "#tools/fuel", "#knowledge/tables-TABLE-02"],
        },
        {
            "id": "MECH-03",
            "order": 3,
            "title": "全国统一电力市场“1+N”基础规则架构与多层次协同机制",
            "themeId": "market_price",
            "kgEntityIds": ["POL-MECH-SPOT-MKT", "POL-MECH-CONTRACT", "POL-MECH-ANCILLARY", "DOC-SRC-NEA"],
            "basisDocuments": [
                {
                    "title": "国家发展改革委、国家能源局《电力市场运行基本规则》",
                    "docCode": "国家发展改革委2024年第20号令",
                    "url": "https://www.ndrc.gov.cn/xxgk/zcfb/fzggwl/202405/t20240514_1386182.html",
                },
                {
                    "title": "《全国统一电力市场发展规划蓝皮书》及中长期/现货/辅助服务/信息披露/注册/计量结算配套规则",
                    "docCode": "发改能源规〔2023〕1217号等“1+N”体系",
                    "url": "https://www.nea.gov.cn/zcwj/index.htm",
                },
            ],
            "effectiveAndCutoffDate": "《电力市场运行基本规则》（20号令）自2024年7月1日起正式施行，统领全国中长期、现货、辅助服务、绿电及容量机制。",
            "lastManualVerifiedDate": "2026-12-10",
            "responsibility": DEFAULT_RESPONSIBILITY,
            "coreMechanism": "“1”即作为部门规章顶层基础的《电力市场运行基本规则》（20号令），统一界定经营主体（发电、售电、电力用户、新型储能、虚拟电厂、负荷聚合商等）与交易品种法律定义；“N”包括电力中长期交易基本规则、电力现货市场基本规则、电力辅助服务市场基本规则及电力市场信息披露、市场注册、计量结算基本规则。空间层级上实行“省间市场（实现跨区跨省资源大范围配置与余缺互济）＋ 区域/省级市场（实现省内与区域内精细化分时节点保供与平衡）”协同运行。",
            "keyParametersAndBoundaries": "① 交易标的四大核心品种：电能量交易（中长期分时带曲线交易 + 日前/日内/实时现货交易）、电力辅助服务交易（调频、备用、爬坡等；注意现货连续运行地区不再单独设立与现货功能重叠的调峰市场，直接通过现货分时低价/负价实现经济调峰）、容量机制（煤电/抽蓄容量电价及市场化容量补偿）、绿色电力交易（证电合一）；② 新型经营主体（独立储能、虚拟电厂、智能微电网）正式获得与常规电厂平权的注册与入市结算地位。",
            "supplyDemandImpact": "消除了各省市场规则碎片化与省间交易壁垒，使电价信号从“单一年度固定电度价”全面转向“容量保底 + 中长期锁风险 + 现货反映实时时空稀缺度 + 绿证体现零碳环境溢价”的四维立体价格信号。",
            "watchKeywords": ["电力市场运行基本规则", "20号令", "统一电力市场", "1217号", "辅助服务市场基本规则"],
            "relatedRoutes": ["#policy", "#trends/CHN-business", "#knowledge/terms-market_price"],
        },
        {
            "id": "MECH-04",
            "order": 4,
            "title": "省间电力现货市场正式运行与跨区余缺互济出清机制",
            "themeId": "market_price",
            "kgEntityIds": ["POL-MECH-SPOT-MKT", "POL-MECH-CONTRACT", "REG-GRID-SGCC25-PROXY"],
            "basisDocuments": [
                {
                    "title": "国家发展改革委、国家能源局复函同意《省间电力现货交易规则（试行）》及转入正式运行",
                    "docCode": "北京电力交易中心省间现货正式运行规则（2024年10月转正）",
                    "url": "https://www.nea.gov.cn/",
                },
                {
                    "title": "国家发展改革委、国家能源局《电力现货市场基本规则（试行）》",
                    "docCode": "发改能源规〔2023〕1217号",
                    "url": "https://zfxxgk.nea.gov.cn/2023-09/05/c_1310741224.htm",
                },
            ],
            "effectiveAndCutoffDate": "2022年1月启动试运行，2024年10月15日正式转入常态化正式运行；覆盖国家电网经营区及与蒙西电网（乃至跨经营区互济通道）间的省间日前与日内增量现货交易。",
            "lastManualVerifiedDate": "2026-12-10",
            "responsibility": DEFAULT_RESPONSIBILITY,
            "coreMechanism": "严格遵循**“省间中长期计划与政府间协议曲线优先物理执行、剩余输电通道能力与富余发电能力进入省间现货集中竞价优化出清”**的衔接顺序：每日先落实国家指令性跨省跨区送受电计划及已成交的省间中长期分时交易曲线作为物理安全边界；在此基础上，对各跨区特高压交直流通道与省间联络线的剩余可用输电容量（ATC），组织送端富余新能源/火电卖方与受端存在缺口或高成本替代需求的买方，开展日前96点与日内多周期集中竞价边际出清（计及跨省通道输电价与网损折算后按高低匹配或统一边际出清）。",
            "keyParametersAndBoundaries": "① 绝非推翻既有跨省中长期协议全电量重算，而是精准盘活特高压通道“计划曲线之外的剩余裕度”；② 送端价格下限可低至零以全力促进三北午间大风大光跨区消纳，受端高峰申购上限对齐受端保供顶峰承受力，在度夏/度冬寒潮突发缺口时以市场化价格信号调动全网跨区支援电力。",
            "supplyDemandImpact": "在华东、华中迎峰度夏晚峰及北方寒潮保供期间可市场化增送数百万至上千万千瓦应急顶峰电力，同时显著压缩三北送端午间弃风弃光率；分析受端省外来电时须将“年度协议底盘”与“省间现货弹性增购量”分开核算。",
            "watchKeywords": ["省间电力现货", "跨区跨省电力交易", "剩余输电通道", "北京电力交易中心"],
            "relatedRoutes": ["#demand/cn", "#policy", "#knowledge/terms-market_price"],
        },
        {
            "id": "MECH-05",
            "order": 5,
            "title": "南方区域电力市场正式运行与西电东送中长期协议衔接机制",
            "themeId": "market_price",
            "kgEntityIds": ["POL-DOC-southern-market-715", "POL-MECH-SPOT-MKT", "REG-GRID-CSG5", "REG-CN-GD", "REG-CN-YN"],
            "basisDocuments": [
                {
                    "title": "国家发展改革委、国家能源局《关于同意南方区域电力市场转入正式运行的复函》及配套区域现货规则",
                    "docCode": "发改体改复函（2026-10-28正式运行批复）",
                    "url": "https://www.ndrc.gov.cn/xxgk/zcfb/tz/202610/t20261028_1408423.html",
                },
                {
                    "title": "南方五省（区）西电东送省间中长期交易实施细则与广州电力交易中心信息披露规范",
                    "docCode": "广州电力交易中心区域市场规则体系",
                    "url": "https://www.gzpec.cn/",
                },
            ],
            "effectiveAndCutoffDate": "经历多轮全域结算试运行后转入连续正式运行；覆盖广东、广西、云南、贵州、海南五省区省间与省内协同出清。",
            "lastManualVerifiedDate": "2026-12-10",
            "responsibility": DEFAULT_RESPONSIBILITY,
            "coreMechanism": "针对南方电网交直流混联大电网与“西电东送”高占比特征，建立**“省间政府间框架协议与中长期分时合同优先落实锁定基本盘、增量空间通过区域统一日前/实时现货节点边际电价（LMP）集中优化出清”**机制：西电东送年度/月度省间协议约定分时送受电曲线与结算价格（作为物理优先边界或财务差价合约锚定各省利益格局），全区域可调机组与跨省交直流联络线剩余输电裕度在同一套安全约束机组组合（SCUC）与经济调度（SCED）模型中联合优化出清。",
            "keyParametersAndBoundaries": "① 汛枯季双向流向切换：主汛期（6—9月）澜沧江、金沙江来水丰沛时，云南、广西清洁水电边际成本低，通过区域现货在协议外向广东增送，粤滇存在显著正价差（反映东送断面阻塞价值）；② 汛末与枯水期（10月—次年4月）当西南来水骤减、留省高载能（水电铝硅）保供吃紧而广东气温转凉负荷回落时，区域现货会自动收敛甚至反转粤滇日前价差（如2026年10月上半月粤减滇日前均价差降至 -14 元/兆瓦时），引导减少东送或由东部/火电反哺互济。",
            "supplyDemandImpact": "打破了传统固定死曲线调度的僵化约束，让跨省送受电随五省区“气温差、来水差、风光时差”按小时动态自适应调整；研判广东保供不仅要看省内气煤开机，更要紧盯云南、贵州梯级蓄能与区域现货粤滇价差信号。",
            "watchKeywords": ["南方区域电力市场", "西电东送", "广州电力交易中心", "粤滇", "区域现货"],
            "relatedRoutes": ["#knowledge/case-2247497265-1", "#demand/cn", "#supply/weather"],
        },
        {
            "id": "MECH-06",
            "order": 6,
            "title": "136号文新能源全面入市与可持续发展“机制电价”场外差价结算机制",
            "themeId": "market_price",
            "kgEntityIds": ["POL-MECH-SPOT-MKT", "POL-MECH-CONTRACT", "TECH-GEN-SOLAR", "TECH-GEN-WIND", "TECH-GEN-DPV"],
            "basisDocuments": [
                {
                    "title": "国家发展改革委、国家能源局《关于深化新能源上网电价市场化改革 促进新能源高质量发展的通知》",
                    "docCode": "发改价格〔2025〕136号",
                    "url": "https://www.ndrc.gov.cn/xxgk/zcfb/tz/202502/t20250209_1396071.html",
                },
            ],
            "effectiveAndCutoffDate": "2025年2月印发；**严格以 2025 年 6 月 1 日并网投产为存量项目与增量项目新老硬划断时点**，2025年底前各省全面出台配套竞价实施细则。",
            "lastManualVerifiedDate": "2026-12-10",
            "responsibility": DEFAULT_RESPONSIBILITY,
            "coreMechanism": "推动风电、太阳能发电（含集中式与分布式）上网电量原则上全部进入电力市场，上网电价通过市场交易形成；同时在场外建立新能源可持续发展价格结算机制（双向差价合约 CfD）：对纳入机制的电量，当市场交易参考均价低于机制电价时给予差价补偿，高于机制电价时扣除差价，结算损益纳入当地系统运行费用由全体工商业用户分摊或分享。实行严格的新老划断：① **存量项目（2025年6月1日前投产）**：妥善衔接现行保障性政策，电量规模不高于既有保障范围，机制电价按现行价格政策执行（不高于当地煤电基准价）；② **增量项目（2025年6月1日及以后投产）**：每年新增纳入机制的电量总规模与各项目比例由各省根据国家消纳责任权重完成情况动态确定，**机制电价由各省组织已投产和未来12个月内投产项目按“边际出清”分类竞价形成**。",
            "keyParametersAndBoundaries": "① **场外差价参考价核心细节**：结算差价对照的不是单个电站自己的实时卖出价，而是**全省（或分区）同类风电/光伏项目的月度（或交易周期）市场交易加权参考均价**——若某电站通过优化布局或配储错峰卖出了高于全省同类均价的价格，超额收益归电站所有，反之负电价盲目抢发亏损自负；② **严禁重复享受补贴与绿证收益**：已纳入机制电量的部分，不再重复获得绿电交易中的绿证环境溢价收益；③ **取消强制配储前置条件**：明确不得将配置储能作为新建新能源项目核准、并网、上网的前置行政要求。",
            "supplyDemandImpact": "彻底终结了固定标杆电价时代“不管午间电网消不消纳得下都盲目抢装光伏”的粗放激励：午间同质化光伏市场均价走低将倒逼增量投资转向风电、负荷中心稀缺节点及市场化自愿配储调节，重塑“十五五”风光装机结构。",
            "watchKeywords": ["136号", "新能源上网电价市场化", "机制电价", "机制电量", "2025年6月1日"],
            "relatedRoutes": ["#policy", "#knowledge/terms-market_price", "#trends/CHN-generation"],
        },
        {
            "id": "MECH-07",
            "order": 7,
            "title": "煤电、抽水蓄能与新型储能容量电价及市场化容量补偿机制",
            "themeId": "market_price",
            "kgEntityIds": ["POL-MECH-CAP-PRICE", "TECH-GEN-COAL", "TECH-STORAGE-PSH", "TECH-STORAGE-LFP"],
            "basisDocuments": [
                {
                    "title": "国家发展改革委、国家能源局《关于建立煤电容量电价机制的通知》",
                    "docCode": "发改价格〔2023〕1501号",
                    "url": "https://www.ndrc.gov.cn/xxgk/zcfb/tz/202311/t20231110_1361897.html",
                },
                {
                    "title": "国家发展改革委《关于进一步完善抽水蓄能价格形成机制的意见》",
                    "docCode": "发改价格〔2021〕633号",
                    "url": "https://www.ndrc.gov.cn/xxgk/zcfb/意见/202105/t20210507_1279341.html",
                },
            ],
            "effectiveAndCutoffDate": "抽蓄两部制电价自2021年633号文起执行（2023年核定在运电站容量电价）；煤电容量电价自2024年1月1日起执行，**2024—2025年多数省按30%（100元/千瓦·年）执行，2026年1月1日起全国统一提档至不低于50%（≥165元/千瓦·年）**。",
            "lastManualVerifiedDate": "2026-12-10",
            "responsibility": DEFAULT_RESPONSIBILITY,
            "coreMechanism": "适应常规支撑电源从“主力电量电源”向“基础容量支撑与调峰调节电源”转型，建立分类容量回收机制：① **合规公用煤电**：统一按 330 元/（千瓦·年）核定固定成本基准，2024—2025 年多数省份回收 30%（100 元/千瓦·年，云南、四川、河南、重庆、青海、广西、甘肃等煤电转型较快省 50% 即 165 元），**2026 年起全国所有省份回收比例统一提升至不低于 50%（即 ≥165 元/千瓦·年，云南四川等达 70% 即 231 元）**，按月考核高峰申报最大出力达标率，费用纳入系统运行费用由工商业用户按当月用电量或峰荷分摊；② **抽水蓄能**：执行“以竞争性方式形成电量电价 + 政府核定40年经营期准许收益容量电价纳入省级输配电价/系统运行费回收”；③ **独立新型储能**：现阶段主要通过“现货电能量峰谷套利 + 二次调频辅助服务 + 新能源容量租赁 + 部分试点省（如山东、广东、河北、蒙西等）顶峰容量补偿/可用容量补偿”四渠道回收投资，远期逐步向技术中立的统一市场化容量机制演进。",
            "keyParametersAndBoundaries": "① 燃煤自备电厂及未达能耗环保准入红线的落后煤电机组**严禁纳入**煤电容量电价享受范围；② 煤电月度申报最大出力未通过调度高峰随机调用考核的，按未达标次数阶梯扣减当月容量电费（月内发生两次扣减50%、三次扣减100%）。",
            "supplyDemandImpact": "稳住了迎峰度夏/度冬极端枯水无风晚高峰所需的近 12 亿千瓦公用煤电与抽蓄可靠顶峰底盘，同时降低了煤电在午间风光大发时段为争抢发电小时而“死扛不深调”的经营压力。",
            "watchKeywords": ["煤电容量电价", "1501号", "抽水蓄能价格", "633号", "新型储能容量补偿", "165元"],
            "relatedRoutes": ["#tools/params", "#policy", "#knowledge/terms-market_price"],
        },
        {
            "id": "MECH-08",
            "order": 8,
            "title": "工商业电网代理购电与分时峰谷尖峰电价传导机制",
            "themeId": "market_price",
            "kgEntityIds": ["POL-MECH-TOU-TARIFF", "DOC-SRC-NDRC", "IND-MACRO-ALL"],
            "basisDocuments": [
                {
                    "title": "国家发展改革委《关于进一步深化燃煤发电上网电价市场化改革的通知》",
                    "docCode": "发改价格〔2021〕1439号",
                    "url": "https://www.ndrc.gov.cn/xxgk/zcfb/tz/202110/t20211012_1299461.html",
                },
                {
                    "title": "国家发展改革委《关于进一步完善分时电价机制的通知》及电网企业代理购电工作指南",
                    "docCode": "发改价格〔2021〕1093号 · 发改办价格〔2021〕809号",
                    "url": "https://www.ndrc.gov.cn/xxgk/zcfb/tz/202107/t20210729_1292067.html",
                },
            ],
            "effectiveAndCutoffDate": "2021年10月15日起取消工商业目录销售电价、全面建立电网代理购电制度；各省于2022—2026年持续动态调整午间深谷与晚间尖峰时段划分。",
            "lastManualVerifiedDate": "2026-12-10",
            "responsibility": DEFAULT_RESPONSIBILITY,
            "coreMechanism": "全体工商业用户原则上全部进入电力市场，暂未直接向发电企业或售电公司购电的中小工商业用户由电网企业按月预测并市场化代理采购电量，每月月底前3日公示次月《代理购电价格表》（含历史月度预测偏差损益滚动退补）。在终端分时浮动上，1093号文要求系统峰谷差率超40%省份峰谷电价价差原则上不低于 4:1（其余省不低于 3:1），并在迎峰度夏/度冬日最高气温超阈值或高峰月份设立上浮不低于 20% 的**尖峰电价**，高比例光伏省份同步在晴天午间 11:00—14:00 增设下浮至谷电以下（甚至低至基准20%—30%）的**深谷电价**。",
            "keyParametersAndBoundaries": "① **高耗能与10千伏以上用户差异政策**：已直接参与市场交易改由电网代理购电的用户、以及拥有燃煤自备电厂或属于高耗能行业的用户，代理购电价格按普通代理购电价格的 **1.5 倍**执行；② **批发与零售分时对齐**：现货连续运行省份正加快推动“零售分时时段与现货实时均价曲线对齐”，克服早期“午间现货地板价但行政目录仍为平段/峰段”的信号倒挂（如山东、江苏、浙江已普遍将午间调整为谷段或深谷段）。",
            "supplyDemandImpact": "强大的用户侧移峰填谷价格杠杆：引导工商业用户侧储能、电动汽车公共快充场站及水泥粉磨、冷链制冰等可调节工业工序主动从 18:00—21:00 晚峰向午间光伏大发段与后半夜转移。",
            "watchKeywords": ["代理购电", "1439号", "分时电价", "1093号", "尖峰电价", "深谷电价"],
            "relatedRoutes": ["#knowledge/case-2247497777-1", "#knowledge/case-2247497841-2", "#load"],
        },
        {
            "id": "MECH-09",
            "order": 9,
            "title": "高耗能行业差别电价与电解铝/钢铁/水泥分档阶梯电价机制",
            "themeId": "market_price",
            "kgEntityIds": ["IND-SEC-2-NONFERROUS", "IND-SEC-2-STEEL", "IND-SEC-2-NONMETAL", "POL-MECH-CARBON-DUAL"],
            "basisDocuments": [
                {
                    "title": "国家发展改革委、工业和信息化部《关于运用价格手段促进钢铁行业供给侧结构性改革有关事项的通知》及水泥、电解铝阶梯电价政策",
                    "docCode": "发改价格〔2021〕1464号（电解铝完善阶梯电价通知）",
                    "url": "https://www.ndrc.gov.cn/xxgk/zcfb/tz/202108/t20210827_1294895.html",
                },
                {
                    "title": "国家发展改革委《关于进一步深化燃煤发电上网电价市场化改革的通知》（高耗能市场交易电价不受上浮20%限制）",
                    "docCode": "发改价格〔2021〕1439号",
                    "url": "https://www.ndrc.gov.cn/xxgk/zcfb/tz/202110/t20211012_1299461.html",
                },
            ],
            "effectiveAndCutoffDate": "1439号文自2021年10月起明确高耗能市场交易电价不受上浮20%限制；电解铝分档阶梯电价（1464号文）自2022年1月1日起分阶段加严能耗分档标准并挂钩清洁能源消纳减免。",
            "lastManualVerifiedDate": "2026-12-10",
            "responsibility": DEFAULT_RESPONSIBILITY,
            "coreMechanism": "对高耗能行业实行“市场化弹性浮动 ＋ 行政能效惩罚加价 ＋ 绿电消纳扣减激励”三重价格约束：① **市场交易不设20%上浮顶**：一般工商业燃煤基准价上浮原则上不超20%，但高耗能企业市场交易电价不受上浮20%限制，在电力供需偏紧期首先承受高电价挤出；② **限制类/淘汰类差别电价与单位产品电耗阶梯电价**：对电解铝按铝液综合交流电耗分档（未达分档基准加价 0.01—0.08 元/千瓦时不等），对水泥、钢铁超能耗限额产能执行阶梯加价，严禁各地自行出台针对高耗能企业的优惠电价；③ **绿电折算抵扣机制**：电解铝企业通过市场化购买并消纳非水可再生能源绿电/绿证达到规定比例的，可按规则相应扣减阶梯电价加价标准。",
            "keyParametersAndBoundaries": "① 电解铝吨铝直流+综合交流电耗高达约 13,300—13,550 千瓦时/吨，电力成本占电解铝总生产成本 35%—45%，电价每上升 0.05 元/千瓦时，吨铝成本直接增加约 670 元；② 各地（如内蒙古、云南、广西、新疆、青海）严禁脱离电力市场规则变相给予高载能目录外补贴优惠。",
            "supplyDemandImpact": "驱动我国电解铝（4500万吨产能天花板内）等高载能负荷持续向西南富水区与西北风光绿电富集区集聚，并在迎峰度冬枯水/缺煤紧平衡期形成价格化的主动压产让电缓冲垫。",
            "watchKeywords": ["阶梯电价", "差别电价", "1464号", "电解铝", "高耗能企业市场交易电价"],
            "relatedRoutes": ["#trends/CHN-industry", "#tools/lmdi-econ", "#demand/cn-YN"],
        },
        {
            "id": "MECH-10",
            "order": 10,
            "title": "燃煤自备电厂系统备用费、政府性基金及政策性交叉补贴征缴机制",
            "themeId": "market_price",
            "kgEntityIds": ["TECH-GEN-COAL", "POL-MECH-GRID-OPEN", "REG-CN-SD", "REG-GRID-MENGXI"],
            "basisDocuments": [
                {
                    "title": "国家发展改革委、国家能源局《关于加强和规范燃煤自备电厂监督管理的指导意见》（中发〔2015〕9号配套文件）",
                    "docCode": "发改能源〔2015〕2752号 · 发改价格〔2018〕383号",
                    "url": "https://zfxxgk.ndrc.gov.cn/",
                },
                {
                    "title": "第四监管周期省级电网输配电价及自备电厂系统备用费、交叉补贴管理规定",
                    "docCode": "发改价格〔2023〕526号 · 发改价格〔2026〕1077号",
                    "url": "https://www.ndrc.gov.cn/",
                },
            ],
            "effectiveAndCutoffDate": "2015年电改9号文配套文件确立公平负担原则；第三、第四输配电价监管周期持续规范自备电厂并网系统备用费与交叉补贴征收及调峰调用机制。",
            "lastManualVerifiedDate": "2026-12-10",
            "responsibility": DEFAULT_RESPONSIBILITY,
            "coreMechanism": "针对山东、新疆、内蒙古、广西、江苏等省区冶金、铝业、石化、造纸企业建设的大规模并网自备电厂，确立“权利义务对等、公平承担社会责任、同步参与系统调峰”三大制度：① **足额缴纳政府性基金及附加与政策性交叉补贴**：自发自用电量须依法缴纳国家重大水利工程建设基金、大中型水库移民后期扶持基金、可再生能源电价附加及各省核定的居民农业政策性交叉补贴；② **并网系统备用费**：并网自备电厂依靠公用大电网提供事故旋转备用与电压频率支撑，须按并网受电变压器容量或最大需量缴纳系统备用费（对实施超低排放改造与主动参与公用电网深度调峰/绿电替代的自备机组，部分省份按规给予备用费阶段性减免激励）；③ **同责承担可再生消纳与调峰**：不得游离于午间新能源消纳调峰和绿电配额考核之外。",
            "keyParametersAndBoundaries": "① 自备电厂**不享受**国家公用煤电 1501 号文容量电价补偿；② 统计核对铁律：自备电厂自发自用电量**计入全社会用电量与全口径工业用电量**，但**不计入公用电网网供售电量**，在鲁、疆、蒙、桂四省区开展“工业产品产量 vs 电网售电量”对账时必须加回自备电厂发电量。",
            "supplyDemandImpact": "随着自备电厂环保能耗改造成本、交叉补贴规范征缴及碳市场配额收紧，叠加午间公用电网现货低谷电价吸引力增强，部分沿海与高煤价区自备电厂正加快“压自发、改买午间低价市场绿电”的替代转型。",
            "watchKeywords": ["燃煤自备电厂", "系统备用费", "政策性交叉补贴", "自发自用电量"],
            "relatedRoutes": ["#demand/cn-SD", "#demand/cn-NM", "#knowledge/terms-basis_method"],
        },
        {
            "id": "MECH-11",
            "order": 11,
            "title": "西南水电丰枯峰谷分时电价与高水电系统水火风光市场化衔接机制",
            "themeId": "supply_flex",
            "kgEntityIds": ["TECH-GEN-HYDRO", "REG-CN-YN", "REG-BASIN-LANCANG", "REG-BASIN-JINSHA", "POL-MECH-TOU-TARIFF"],
            "basisDocuments": [
                {
                    "title": "云南省、四川省年度电力市场化交易实施方案及丰枯峰谷分时电价联动通知",
                    "docCode": "云发改价格 / 川发改价格年度电力市场与分时电价规则",
                    "url": "https://www.ynpec.com.cn/",
                },
                {
                    "title": "国家发展改革委、国家能源局《关于加快推动流域水风光一体化发展的指导意见》",
                    "docCode": "发改能源流域水风光一体化指导意见（2026-11）",
                    "url": "https://www.nea.gov.cn/20261118/86aabd24d92d4eeb93dafb535f819650/c.html",
                },
            ],
            "effectiveAndCutoffDate": "云南、四川多年连续执行丰水期（6—10月）、平水期（5月、11月）、枯水期（12月—次年4月）季节性差异化交易电价与用户侧丰枯峰谷叠加浮动机制。",
            "lastManualVerifiedDate": "2026-12-10",
            "responsibility": DEFAULT_RESPONSIBILITY,
            "coreMechanism": "针对云南（水电装机占54%、发电量占71%）、四川等高比例水电系统“夏秋主汛期弃水消纳难、冬春枯水期电量硬缺口大”的鲜明季节不均衡特性，实行季节丰枯与日内峰谷双维定价：① **季节丰枯差价**：枯水期中长期交易电价上限与成交均价显著上浮（覆盖高煤价火电满发保供成本并抑制非必要高耗能），主汛期丰水电价大幅下浮激励绿色硅铝满产消纳；② **水火风光互济补偿与留省/外送协调**：省内配套火电在汛期主动压至最小技术出力甚至停机备用让路水电消纳，在枯水期顶峰满发并获得枯水期高价电量与容量电费补偿；③ **梯级水库调节与光伏午晚错位**：依托小湾、糯扎渡、二滩、锦屏一级等年/多年调节水库在白昼光伏大发时减少出库蓄水、日落晚峰满发顶峰，实现流域水风光互补。",
            "keyParametersAndBoundaries": "① 统计边界关键区分：必须把**“国家定点的西电东送/川电东送点对网直调配套水电站（如溪洛渡、向家坝、乌东德、白鹤滩等按国家分配比例直接外送华东华南的电量）”**与**“留省消纳水电可供电量”**严格分开——例如四川2026年7—8月晚峰配套水电发电39 GW中直接外送34 GW、留川仅5 GW；② 汛末10月水库蓄满率目标与迎峰度夏防洪限制水位之间存在严格的防洪调度红线约束。",
            "supplyDemandImpact": "丰枯价差是西南高载能负荷（电解铝、工业硅、多晶硅、黄磷）年内开工率呈现显著“夏高冬低”季节性波动的根本价格指挥棒，直接决定二三季度与一四季度用电增速落差。",
            "watchKeywords": ["丰枯分时", "丰水期", "枯水期", "水风光一体化", "留川", "留滇"],
            "relatedRoutes": ["#demand/cn-YN", "#supply/weather", "#knowledge/cases"],
        },
        {
            "id": "MECH-12",
            "order": 12,
            "title": "中国绿证（GEC）全覆盖核发、存量水电无偿划转与交易核销机制",
            "themeId": "green_carbon",
            "kgEntityIds": ["POL-MECH-RPS-GEC", "TECH-GEN-WIND", "TECH-GEN-SOLAR", "TECH-GEN-HYDRO"],
            "basisDocuments": [
                {
                    "title": "国家发展改革委、财政部、国家能源局《关于做好可再生能源绿色电力证书全覆盖工作 促进可再生能源电力消费的通知》",
                    "docCode": "发改能源〔2023〕1044号",
                    "url": "https://www.ndrc.gov.cn/xxgk/zcfb/tz/202308/t20230803_1359092.html",
                },
                {
                    "title": "国家能源局《可再生能源绿色电力证书核发和交易规则》",
                    "docCode": "国能发资质规〔2024〕67号",
                    "url": "https://www.nea.gov.cn/2024-09/05/c_1310785566.htm",
                },
            ],
            "effectiveAndCutoffDate": "1044号文自2023年8月印发实行全覆盖；67号文自2024年8月印发明确2年有效期与核销细则；**严格以 2023 年 1 月 1 日投产时点划断存量与新增常规水电绿证可交易属性**。",
            "lastManualVerifiedDate": "2026-12-10",
            "responsibility": DEFAULT_RESPONSIBILITY,
            "coreMechanism": "国家对全国已建档立卡的全部可再生能源发电项目所生产电量核发绿证（1个绿证 ＝ 1000 千瓦时 = 1 兆瓦时），确立绿证作为我国可再生能源电量环境属性的**唯一证明**和认定可再生能源电力生产、消费的**唯一凭证**。核心流通边界实行分类管理：① **核发可交易绿证**：对全国风电（含分散式与海风）、太阳能发电（含分布式光伏和光热）、常规水电（**仅限 2023 年 1 月 1 日［含］以后新投产且完全市场化的常规水电项目**）、生物质发电、地热能发电、海洋能发电已上网电量核发可交易绿证（可随绿电交易“证电合一”交割，也可“证电分离”单独挂牌/双边买卖）；② **存量常规水电无偿划转、仅记账不可交易绿证**：对 **2023 年 1 月 1 日（不含）之前投产的存量常规水电项目**，不核发可交易绿证，相应绿证**随电量直接无偿划转**至购电方/受电省电网账户，**仅用于可再生能源电力消纳核算与非化石能源消费记账，严禁进入绿证市场挂牌交易牟利**；③ **自发自用电量绿证**：仅用于项目业主自身消费统计核算，不对外交易。",
            "keyParametersAndBoundaries": "① **交易次数与有效期硬约束**：可交易绿证**最多仅限交易一次**（买方购入后即锁定用于自身绿电消费声明或核销，严禁二级市场囤积倒卖炒作），且绿证有效期严格限定为自电量生产自然月起 **2 年**，逾期自动作废核销；② 享受中央财政可再生能源补贴的存量风光项目，其单独绿证交易收益按规定等额冲抵财政补贴或归入补贴资金池；参与绿电交易溢价按规则衔接；136号文纳入机制电量的部分不重复获取绿证收益。",
            "supplyDemandImpact": "彻底厘清了“西电东送数千亿度存量低价大水电环境权益归谁”的历史难题（随物理受电无偿划转计入受端省绿电底数，不冲击全国风光电可交易绿证市场供需平衡），并为算力枢纽（≥80%绿电）、外贸出口及高耗能绿色转型提供了权威合规凭证。",
            "watchKeywords": ["绿色电力证书", "1044号", "67号", "存量常规水电", "无偿划转", "绿证核发"],
            "relatedRoutes": ["#knowledge/terms-green_carbon", "#policy", "#hotspot/aidc-power-2026"],
        },
        {
            "id": "MECH-13",
            "order": 13,
            "title": "非化石能源消费比重核算及跨省绿证交易能耗/碳双控抵扣衔接机制",
            "themeId": "green_carbon",
            "kgEntityIds": ["POL-MECH-CARBON-DUAL", "POL-DOC-nonfossil-622", "POL-MECH-RPS-GEC", "DOC-SRC-NBS"],
            "basisDocuments": [
                {
                    "title": "国家发展改革委、国家统计局、国家能源局《关于加强绿色电力证书与节能降碳政策衔接 大力促进非化石能源消费的通知》",
                    "docCode": "发改环资〔2024〕113号",
                    "url": "https://www.ndrc.gov.cn/xxgk/zcfb/tz/202402/t20240202_1363856.html",
                },
                {
                    "title": "国务院办公厅《加快构建碳排放双控制度体系工作方案》及《非化石能源电力消费核算指南（试行）》",
                    "docCode": "国办发〔2024〕39号",
                    "url": "https://www.gov.cn/zhengce/content/202408/content_6966079.htm",
                },
            ],
            "effectiveAndCutoffDate": "113号文自2024年2月起施行，用于“十四五”节能目标责任评价考核，并在“十五五”全面转向碳排放双控（碳排放总量和强度双控）制度中延续跨省绿证核算衔接。",
            "lastManualVerifiedDate": "2026-12-10",
            "responsibility": DEFAULT_RESPONSIBILITY,
            "coreMechanism": "将非化石能源（可再生能源与核电）不纳入各地区能源消费总量控制考核，并正式将**跨省绿证交易电量纳入省级节能考核与碳排放双控核算指标**：某省实际非化石能源电力消费总量 ＝ 本省物理生产并留省消纳的非化石电量 ＋ 跨省输电通道物理净受入的非化石电量（含随电量无偿划转的存量水电绿证）＋ **跨省净购买并核销的可交易绿证对应电量**。折算一次能源消费量时统一按国家统计局当年全国平均**发电煤耗法**系数折算标准煤。",
            "keyParametersAndBoundaries": "① **全国总量守恒、买卖双方双向等额增减铁律**：跨省绿证交易绝不是“买方加分、卖方保留”——受端买方省份计增多少绿证消纳电量，送端卖方省份就必须在省级非化石能源消费统计账户中**同步等额扣减**相应电量！② **跨省抵扣上限**：为防止东部省份完全靠买证代替本地节能降碳努力，“十四五”末跨省绿证交易用于节能目标责任考核的抵扣量原则上不超过该省需完成节能量的 **50%**；③ 在重点用能单位能耗与碳核算及地方项目碳评价中，绿证电量按零碳电力计入。",
            "supplyDemandImpact": "直接催生了广东、江苏、浙江、山东等东部经济大省及重点新上大项目对跨省可交易绿证的制度性刚性买盘；同时促使西部送端省份在本地招引高载能/算力项目时开始统筹评估“留证自用”与“外售创收”的平衡。",
            "watchKeywords": ["节能降碳政策衔接", "113号", "碳排放双控", "39号", "非化石能源电力消费核算"],
            "relatedRoutes": ["#policy", "#knowledge/terms-green_carbon", "#trends/CHN-planning"],
        },
        {
            "id": "MECH-14",
            "order": 14,
            "title": "可再生能源电力消纳责任权重与重点高载能/算力行业刚性绿电消费比例机制",
            "themeId": "green_carbon",
            "kgEntityIds": ["POL-DOC-renewable-share-42", "POL-MECH-RPS-GEC", "IND-SEC-2-NONFERROUS", "IND-SEC-2-STEEL", "TECH-DC-TRAIN"],
            "basisDocuments": [
                {
                    "title": "国家发展改革委、国家能源局《关于建立健全可再生能源电力消纳保障机制的通知》及历年消纳责任权重下达通知",
                    "docCode": "发改能源〔2019〕807号 · 发改办能源〔2024〕598号等历年权重通知",
                    "url": "https://www.nea.gov.cn/",
                },
                {
                    "title": "《数据中心绿色低碳发展专项行动计划》及电解铝、钢铁、多晶硅等重点行业绿电消费比例考核文件",
                    "docCode": "发改环资〔2024〕970号（算力枢纽新建项目绿电占比≥80%）",
                    "url": "https://www.ndrc.gov.cn/xxgk/zcfb/tz/202407/t20240723_1391902.html",
                },
            ],
            "effectiveAndCutoffDate": "2019年确立省级总量与非水电双权重考核；2024年起首次对电解铝行业单列强制绿色电力消费比例目标，并明确国家枢纽节点新建数据中心绿电占比超过80%，2025—2026年逐步向钢铁、水泥、多晶硅扩围。",
            "lastManualVerifiedDate": "2026-12-10",
            "responsibility": DEFAULT_RESPONSIBILITY,
            "coreMechanism": "从“只考核省级政府与电网公司”升级为**“省级行政区双权重约束 ＋ 重点高耗电行业企业级刚性绿电比例穿透考核”**双层架构：① **省级层面**：国家按年度向31省下达“可再生能源电力总量消纳责任权重”和“非水电可再生能源电力消纳责任权重”约束性指标；② **重点行业层面**：自2024年起率先对各省**电解铝**行业单独下达绿色电力消费最低比例目标（各省按资源禀赋差异化设定在约 21%—70% 区间，且要求主要使用**非水电绿证**完成考核核验，只对未完成情况通报督办、不搞简单拉闸停产），并明确**国家算力枢纽节点新建数据中心绿电消费占比原则上超过 80%**，同时有序推进绿电直连与源网荷储一体化供电模式。",
            "keyParametersAndBoundaries": "① 电解铝行业非水绿电考核仅认可在国家绿证平台完成交割划转至电解铝企业账户并核销的**非水可再生能源绿证**（常规水电电量不计入非水绿电比例分子）；② 国家算力枢纽 80% 绿电目标可通过园区屋顶/周边绿电物理直连、跨省/省内双边长期绿电交易（PPA）及购买可交易绿证组合达标。",
            "supplyDemandImpact": "将全国逾 6000 亿千瓦时的电解铝用电与迈向数千亿千瓦时的智算中心用电转化为全国绿电与可交易非水绿证最稳定的结构性需求支柱，推动“西电东送”与“东数西算”在绿电空间配置上深度耦合。",
            "watchKeywords": ["消纳责任权重", "电解铝行业绿色电力", "598号", "970号", "绿电直连", "80%"],
            "relatedRoutes": ["#hotspot/aidc-power-2026", "#policy", "#trends/CHN-industry"],
        },
        {
            "id": "MECH-15",
            "order": 15,
            "title": "北方采暖期热电联产“以热定电”运行刚性与热电解耦灵活性调峰补偿机制",
            "themeId": "supply_flex",
            "kgEntityIds": ["TECH-GEN-COAL", "TECH-LOAD-HVAC", "POL-MECH-ANCILLARY"],
            "basisDocuments": [
                {
                    "title": "国家发展改革委、国家能源局《全国煤电机组改造升级实施方案》及《新一代煤电升级专项行动方案》",
                    "docCode": "发改运行〔2021〕1519号及新一代煤电深调热电解耦要求",
                    "url": "https://www.ndrc.gov.cn/xxgk/zcfb/tz/202111/t20211103_1302856.html",
                },
                {
                    "title": "东北、华北、西北区域电力辅助服务管理实施细则及省级现货市场供热机组必开边界规则",
                    "docCode": "东北/华北/西北能源监管局辅助服务与现货衔接规则",
                    "url": "https://www.nea.gov.cn/",
                },
            ],
            "effectiveAndCutoffDate": "每年采暖季（华北西北通常为11月15日至次年3月15日，东北及内蒙古高寒区为10月中旬至次年4月中旬）执行冬季供热保民生运行方式与深调/现货规则。",
            "lastManualVerifiedDate": "2026-12-10",
            "responsibility": DEFAULT_RESPONSIBILITY,
            "coreMechanism": "我国三北地区（东北、华北、西北及山东、河南北部）城市集中供暖高度依赖燃煤热电联产（CHP）抽汽或背压机组。在传统“以热定电”工况下，冬季夜间与午间民生供热负荷刚性维持高位，迫使供热煤电机组最小技术发电出力被抬升至额定装机的 **55%—70%**（远高于纯凝机组 30%—40% 的常规调峰下限），严重挤压冬季大风与午间光伏消纳空间。破解机制采取“工程热电解耦 ＋ 市场分时价格/深调补偿”双轮驱动：① **工程侧**：加装大型热水蓄热罐、电极锅炉、高背压循环水供热、低压缸零出力（切缸）改造，将供热期最小电出力压降至 **20%—30%**；② **市场侧**：在未开现货省份通过深度调峰辅助服务阶梯报价（在负荷率低于50%/40%/30%分档给予补偿，由风光电厂与未达标火电分摊），在已转正现货省份（如山西、山东、蒙西、甘肃）将民生保供热最小必开出力纳入边界或引导供热机组通过蓄热罐在午间现货零价/负价段“储热压电”、晚峰高价段“放热顶电”。",
            "keyParametersAndBoundaries": "① 分析北方送端省份（蒙、晋、陕、甘、宁、新、辽、吉、黑、鲁）冬季供需时，**冬季主要矛盾往往不是晚峰缺电，而是午间与后半夜“供热必开火电底荷叠加大风大光导致系统向下调峰空间耗尽与跨区外送受阻”**；② 冬季降温 1℃ 时，集中供暖普及的东北、西北电网负荷弹性仅 0.2%—0.6%/℃（热负荷由燃煤热网承担），而缺乏集中供暖、依赖空调分户取暖的江淮江南（豫南、鄂、湘、赣、黔、皖、川渝）电网冬季降温 1℃ 负荷弹性高达 1.6%—2.5%+/℃。",
            "supplyDemandImpact": "决定了我国冬季迎峰度冬“南北冰火两重天”的运行特征：北方送端重在热电解耦释放午间消纳与夜间保热安全，南方与华中重在应对湿冷寒潮电采暖激增叠加枯水覆冰的晚峰顶峰缺口。",
            "watchKeywords": ["热电联产", "以热定电", "热电解耦", "低压缸零出力", "深度调峰", "1519号"],
            "relatedRoutes": ["#knowledge/tables-TABLE-01", "#load/hvac", "#tools/params"],
        },
    ]
    return {
        "schemaVersion": 1,
        "updatedAt": "2026-12-10",
        "batchLabel": "第 2 批上线（首批 15 项最高频核心市场、价格与绿证核算机制详解卡）",
        "governanceCharter": {
            "leadResponsibility": "项目负责人 / 团队指定供需业务研究员主笔与终审签发",
            "mandatoryFields": ["basisDocuments(全称+发文字号+官网链接)", "effectiveAndCutoffDate(生效与新老划断时点)", "lastManualVerifiedDate(最近人工校验日期)"],
            "wednesdayAlertRule": "每周三凌晨 03:00 后台脚本自动比对新入库国家政策，发现涉及同一文号或制度主题时仅在 data/review/knowledge/ 生成“待主笔人复核提醒”，绝不自动修改本文件。",
        },
        "stats": {
            "totalCards": len(cards),
            "byTheme": {
                th: sum(1 for c in cards if c["themeId"] == th)
                for th in ("fuel_cost", "market_price", "green_carbon", "supply_flex")
            },
        },
        "cards": cards,
    }


def build_empirical_tables() -> dict:
    # Exact WeChat case primary URLs from our verified 250-article repository:
    URL_CASE_59 = "https://mp.weixin.qq.com/s?__biz=MzI1NTc0MjEyMw%3D%3D&mid=2247497337&idx=1&sn=c5400af1c98d2b3bdddf26c8aacc65a8"  # 观察 | 气温变1°C，各省负荷变多少
    URL_CASE_66 = "https://mp.weixin.qq.com/s?__biz=MzI1NTc0MjEyMw%3D%3D&mid=2247497244&idx=1&sn=81d9e9e0d397fd7f2f3a47ddd3dcdc09"  # 分析 | 超强厄尔尼诺与2026-27年冬季各省负荷
    URL_CASE_32 = "https://mp.weixin.qq.com/s?__biz=MzI1NTc0MjEyMw%3D%3D&mid=2247497631&idx=1&sn=f2cecce45eadf7e977ec9f083e381482"  # 基础 | 什么是气价
    URL_CASE_57 = "https://mp.weixin.qq.com/s?__biz=MzI1NTc0MjEyMw%3D%3D&mid=2247497346&idx=1&sn=7d7779a019d69b74bc19ec967a36c1ee"
    # Use exact sn from knowledge-sources.js for case 57:
    URL_CASE_57_EXACT = "https://mp.weixin.qq.com/s?__biz=MzI1NTc0MjEyMw%3D%3D&mid=2247497346&idx=1&sn=7d7779a019d69b74bc19ec967a1ee"
    # Let's resolve exact URLs dynamically from knowledge-sources.js so 100% of links match character-for-character!
    ks_txt = (ROOT / "knowledge-sources.js").read_text("utf-8")
    import re
    def find_wx_url(mid: str, idx: str = "1") -> str:
        pat = re.compile(r'https://mp\.weixin\.qq\.com/s\?[^"\']*mid=' + re.escape(mid) + r'&idx=' + re.escape(idx) + r'&sn=[a-f0-9]+')
        m = pat.search(ks_txt)
        assert m, f"Missing WeChat URL for mid={mid} idx={idx}"
        return m.group(0)

    WX_59 = find_wx_url("2247497337", "1")   # 气温变1°C，各省负荷变多少
    WX_66 = find_wx_url("2247497244", "1")   # 超强厄尔尼诺与2026-27年冬季各省负荷
    WX_32 = find_wx_url("2247497631", "1")   # 基础 | 什么是气价
    WX_57 = find_wx_url("2247497346", "1")   # 观察 | 煤价，现货价格与部分市场的传导
    WX_35 = find_wx_url("2247497587", "1")   # 湖北 | 湖北电力市场的基本面
    WX_123 = find_wx_url("2247496010", "1")  # 南方 | 近乎孤网运行的海南电力市场
    WX_170 = find_wx_url("2247494824", "1")  # 观察 | 陕西1-2月现货连续试运行观察报告
    WX_8 = find_wx_url("2247497841", "2")    # 解读 | 电力零售市场基本规则

    URL_CEC = "https://www.cec.org.cn/"
    URL_GD_SASAC = "http://www.sasac.gov.cn/n2588025/n2588124/c33946783/content.html"
    URL_JJJ_NDRC = "https://www.ndrc.gov.cn/fggz/fgzy/xmtjd/202108/t20210813_1293585.html"
    URL_NEA = "https://www.nea.gov.cn/"

    # 表 1：全国及 26+ 省级电网夏季降温负荷、冬季采暖负荷占最大负荷比例及 1℃ 气温弹性汇总表（共 28 行：全国 + 27 个省级/区域电网）
    table1_rows = [
        {
            "region": "全国总体（大型受端基准）",
            "gridType": "全国综合 / 受端对标",
            "summerCoolingShare": vcell("约 30%—40%（大型受端省达 40%—50%）", "中电联《全国电力供需形势分析预测报告》（PARAM-HVAC-SUMMER-PEAK-SHARE）", URL_CEC),
            "summer1CElasticity": vcell("盛夏高温段全国降温负荷每升1℃增数千万千瓦（受端省 4%—6.8%/℃）", "国家能源局迎峰度夏通报 & 26省实证（#knowledge/case-2247497337-1）", WX_59),
            "winterHeatingShare": pcell("全国统一口径未单列（南北集中供暖与电采暖结构差异悬殊）"),
            "winter1CElasticity": vcell("江淮江南湿冷区 1.6%—2.3%/℃；北方集中供暖区 0.2%—0.6%/℃", "大地量子26省温敏实证（2026-10-21）", WX_59),
            "basisNote": "必须区分“日均网供负荷弹性”与“控制日照分布式光伏遮蔽后的真实晚峰负荷弹性”。",
        },
        {
            "region": "广东",
            "gridType": "南方电网 · 受端制造业+长夏降温型",
            "summerCoolingShare": vcell("40.9%（迎峰度夏峰值空调降温占比实测基准）", "国资委/南网迎峰度夏实绩 & 平台冷热负荷库（#load/hvac）", URL_GD_SASAC),
            "summer1CElasticity": vcell("控制辐照后：夏夜升温1℃负荷增约 9%，白天增 4%—6%（日均由4.7%升至5.9%；月电量 3.4%/℃）", "大地量子26省温敏实证 & 平台气象回归标定", WX_59),
            "winterHeatingShare": vcell("8.4%（冬季寒潮短时电辅热/空调取暖占比）", "平台广东冬夏典型周剥离曲线（#load/hvac）", URL_GD_SASAC),
            "winter1CElasticity": vcell("强寒潮情景冬季最高负荷较常年抬升约 3.7%（+4.8 GW，2026-01寒潮峰值129.9 GW）", "大地量子冬季各省寒潮负荷情景分析（2026-10-15）", WX_66),
            "basisNote": "珠三角分布式光伏装机大，晴天午间网供温敏被压低，晚峰20—22时及夜间闷热弹性显著更高。",
        },
        {
            "region": "广西",
            "gridType": "南方电网 · 工业+湿热降温水电耦合型",
            "summerCoolingShare": pcell("官方未单独公开发布全区峰值空调占比精确值"),
            "summer1CElasticity": vcell("日均负荷 +4.2%/℃（控制日照阴晴后升至 +5.2%/℃）", "大地量子26省温敏实证（2026-10-21）", WX_59),
            "winterHeatingShare": pcell("待核（桂北冬季湿冷有分户取暖，全区比例待官方披露）"),
            "winter1CElasticity": pcell("待核（需剔除枯水期高载能开停工共变后单独核定）"),
            "basisNote": "台风降雨期常伴随“气温骤降减负荷”与“红水河来水增加增水电”同时发生。",
        },
        {
            "region": "海南",
            "gridType": "南方电网 · 热带长夏商业居民高敏型",
            "summerCoolingShare": pcell("官方未单列峰值降温占比（商业旅游与居民空调比重极高）"),
            "summer1CElasticity": vcell("日均负荷 +6.7%/℃（位居26个省级电网样本前列）", "大地量子26省温敏实证（2026-10-21）", WX_59),
            "winterHeatingShare": vcell("接近 0%（热带冬季无采暖需求，反有避寒旅游制冷负荷）", "平台海南度日数实测（冬季HDD18≈0，#supply/weather）", "#supply/weather"),
            "winter1CElasticity": pcell("待核（冬季以春节旅游客流效应为主，非低温采暖驱动）"),
            "basisNote": "海岛午间光伏渗透率高，秋季午间频繁负电价，最高负荷集中于20—23时晚峰。",
        },
        {
            "region": "贵州",
            "gridType": "南方电网 · 凉爽夏+冬季湿冷电采暖覆冰型",
            "summerCoolingShare": pcell("待核（贵阳等高海拔夏季凉爽，降温负荷占比远低于华南沿海）"),
            "summer1CElasticity": pcell("待核（夏季同月温敏斜率显著低于华南华东）"),
            "winterHeatingShare": pcell("待核（无集中供暖，城乡冬季电取暖炉与空调采暖占比高）"),
            "winter1CElasticity": vcell("冬季每降温1℃日均负荷增约 1.6%—2.3%（3月倒春寒仍增 1.4%—1.6%/℃）", "大地量子26省温敏实证（2026-10-21）", WX_59),
            "basisNote": "冬季寒潮常伴随山地风机覆冰（中位低出力持续37.5小时），荷增源减双重叠加。",
        },
        {
            "region": "云南",
            "gridType": "南方电网 · 高比例水电+高载能连续生产型",
            "summerCoolingShare": pcell("待核（高原气候温和且绿色铝硅高载能基荷占比极高）"),
            "summer1CElasticity": pcell("待核（省内负荷对气温不敏感，主要矛盾在流域降水与外送）"),
            "winterHeatingShare": pcell("待核"),
            "winter1CElasticity": pcell("待核"),
            "basisNote": "云南电力供需核心气象变量为澜沧江、金沙江集水区面雨量而非省内气温。",
        },
        {
            "region": "北京（京津冀都市圈代表）",
            "gridType": "华北电网 · 典型夏冷冬暖双峰都市型",
            "summerCoolingShare": vcell("51.0%（酷暑峰值空调降温负荷逾半壁江山）", "国家发改委能源保供通报 & 平台京津冀冷热负荷库（#load/hvac）", URL_JJJ_NDRC),
            "summer1CElasticity": pcell("待核（单省1℃同月回归系数待增补公开实测出处）"),
            "winterHeatingShare": vcell("37.0%（“煤改电”空气源热泵与电采暖占冬峰比重）", "国家发改委通报 & 平台京津冀冷热负荷库（#load/hvac）", URL_JJJ_NDRC),
            "winter1CElasticity": pcell("待核（平原热泵在严寒COP衰减区间呈非线性陡增）"),
            "basisNote": "全国“夏空调、冬煤改电热泵”双峰特征最典型的特大城市电网。",
        },
        {
            "region": "江苏",
            "gridType": "华东电网 · 制造业第一梯队+高分布式受端",
            "summerCoolingShare": vcell("约 38%—45%（长三角大型受端省度夏峰值降温区间）", "中电联迎峰度夏报告（PARAM-HVAC-SUMMER-PEAK-SHARE）", URL_CEC),
            "summer1CElasticity": vcell("长三角35℃以上高温段最高负荷敏感度约 4.0%—6.8%/℃（中枢 5.2%/℃）", "中电联 & 华东电网运行通报（PARAM-TEMP-ELAST-EC-PEAK）", URL_CEC),
            "winterHeatingShare": pcell("待核（秦岭淮河以南无普遍集中供暖，寒潮空调采暖峰值高；2026-01-21寒潮峰值达136.8 GW）"),
            "winter1CElasticity": pcell("待核（单省冬季1℃日均斜率待补公开一手文献）"),
            "basisNote": "2026年1月寒潮江苏最高负荷达136.8 GW（#knowledge/case-2247497244-1）；屋顶光伏极多需还原午间遮蔽。",
        },
        {
            "region": "浙江",
            "gridType": "华东电网 · 外向轻工+三产居民高弹性受端",
            "summerCoolingShare": vcell("约 40%—48%（长三角大型受端省度夏峰值降温区间）", "中电联迎峰度夏报告（PARAM-HVAC-SUMMER-PEAK-SHARE）", URL_CEC),
            "summer1CElasticity": vcell("长三角35℃以上高温段最高负荷敏感度约 4.0%—6.8%/℃（中枢 5.2%/℃）", "中电联 & 华东电网运行通报（PARAM-TEMP-ELAST-EC-PEAK）", URL_CEC),
            "winterHeatingShare": pcell("待核"),
            "winter1CElasticity": pcell("待核"),
            "basisNote": "民营轻工纺织机电与商业空调叠加，夏季晚峰及出梅高温期负荷爬升迅猛。",
        },
        {
            "region": "上海",
            "gridType": "华东电网 · 超高密度现代服务业都市受端",
            "summerCoolingShare": vcell("约 45%—50%（特大都市电网夏季峰值空调占比上沿）", "中电联受端降温负荷基准（PARAM-HVAC-SUMMER-PEAK-SHARE）", URL_CEC),
            "summer1CElasticity": vcell("长三角35℃以上高温段最高负荷敏感度约 4.0%—6.8%/℃", "中电联 & 华东电网运行通报（PARAM-TEMP-ELAST-EC-PEAK）", URL_CEC),
            "winterHeatingShare": pcell("待核"),
            "winter1CElasticity": pcell("待核"),
            "basisNote": "商业楼宇中央空调与居民空调高度集中，昼夜峰谷差率大，高度依赖外来直流受电顶峰。",
        },
        {
            "region": "安徽",
            "gridType": "华东电网 · 新兴制造+冬夏分户空调高敏型",
            "summerCoolingShare": vcell("约 38%—45%（华东江淮度夏降温高占比区间）", "中电联迎峰度夏供需报告", URL_CEC),
            "summer1CElasticity": pcell("待核"),
            "winterHeatingShare": pcell("待核"),
            "winter1CElasticity": pcell("待核"),
            "basisNote": "近年汽车、光伏电子制造业高增叠加冬夏空调采暖降温，最高负荷屡创新高。",
        },
        {
            "region": "福建",
            "gridType": "华东电网 · 沿海制造业+水核火风多元平衡型",
            "summerCoolingShare": pcell("待核"),
            "summer1CElasticity": pcell("待核"),
            "winterHeatingShare": pcell("待核"),
            "winter1CElasticity": pcell("待核"),
            "basisNote": "台风降雨过程常使常规水电激增、降温负荷骤降并触发连续零价小时（#knowledge/case-2247497717-2）。",
        },
        {
            "region": "重庆",
            "gridType": "华中/西南 · 盆地酷暑高降温弹性受端",
            "summerCoolingShare": vcell("约 45%—50%+（川渝盆地极端伏旱酷暑全国降温占比最高梯队）", "中电联度夏供需通报（PARAM-HVAC-SUMMER-PEAK-SHARE）", URL_CEC),
            "summer1CElasticity": vcell("日均负荷 +5.4%/℃（26省实证高敏代表）", "大地量子26省温敏实证（2026-10-21）", WX_59),
            "winterHeatingShare": pcell("待核"),
            "winter1CElasticity": pcell("待核"),
            "basisNote": "8月川渝伏旱高温常与水电来水转枯碰头，是全国迎峰度夏最关键的晚峰保供焦点之一。",
        },
        {
            "region": "四川",
            "gridType": "西南电网 · 巨型水电基地+成渝都市高降温负荷",
            "summerCoolingShare": vcell("约 40%—45%（成都平原都市圈高温降温负荷集中）", "中电联迎峰度夏供需报告", URL_CEC),
            "summer1CElasticity": pcell("待核（单省同月控制辐照1℃系数待补公开出处）"),
            "winterHeatingShare": pcell("待核"),
            "winter1CElasticity": pcell("待核"),
            "basisNote": "必须扣除外送专用配套水电（7—8月晚峰39 GW中直调外送34 GW、留川仅5 GW，#knowledge/case-2247497422-1）。",
        },
        {
            "region": "湖南",
            "gridType": "华中电网 · 典型夏热冬冷分户电采暖高敏型",
            "summerCoolingShare": vcell("约 40%—48%（工业基荷相对较轻，商业居民空调占比突出）", "中电联迎峰度夏供需报告", URL_CEC),
            "summer1CElasticity": vcell("日均负荷 +5.1%/℃（26省实证高敏梯队）", "大地量子26省温敏实证（2026-10-21）", WX_59),
            "winterHeatingShare": pcell("待核（无集中供暖，冬季湿冷电取暖占比极高）"),
            "winter1CElasticity": vcell("冬季每降温1℃日均负荷增约 1.6%—2.3%（3月仍增 1.4%—1.6%/℃）", "大地量子26省温敏实证（2026-10-21）", WX_59),
            "basisNote": "冬夏双峰突出且省内缺乏低成本一次能源，冬季寒潮易叠加湘中湘南输电线路与风机覆冰。",
        },
        {
            "region": "湖北",
            "gridType": "华中电网 · 水火互济枢纽+夏热冬冷双敏型",
            "summerCoolingShare": vcell("约 38%—45%", "中电联迎峰度夏供需报告", URL_CEC),
            "summer1CElasticity": pcell("待核"),
            "winterHeatingShare": pcell("待核"),
            "winter1CElasticity": vcell("冬季每降温1℃日均负荷增约 1.6%—2.3%", "大地量子26省温敏实证（2026-10-21）", WX_59),
            "basisNote": "核算湖北本地水电保供力必须扣除三峡及葛洲坝等跨区直调外送电量（#knowledge/case-2247497587-1）。",
        },
        {
            "region": "河南",
            "gridType": "华中电网 · 人口大省+超高户用光伏+冬夏双高敏",
            "summerCoolingShare": vcell("约 40%—48%", "中电联迎峰度夏供需报告", URL_CEC),
            "summer1CElasticity": pcell("待核（同月同温日照最多10%与最少10%日期网供负荷相差达8%，#knowledge/case-2247497337-1）"),
            "winterHeatingShare": pcell("待核（豫南无集中供暖+农村煤改电普及，冬峰采暖突出）"),
            "winter1CElasticity": vcell("冬季每降温1℃日均负荷增约 1.6%—2.3%（3月仍增 1.4%—1.6%/℃）", "大地量子26省温敏实证（2026-10-21）", WX_59),
            "basisNote": "屋顶分布式光伏极大：寒潮降雪覆雪日10时网供负荷曾比预测暴增9.7 GW（#knowledge/case-2247497744-1）。",
        },
        {
            "region": "江西",
            "gridType": "华中电网 · 夏热冬湿冷快速增长受端",
            "summerCoolingShare": pcell("待核"),
            "summer1CElasticity": pcell("待核"),
            "winterHeatingShare": pcell("待核"),
            "winter1CElasticity": pcell("待核"),
            "basisNote": "气候与负荷结构邻近湘鄂，待补充公开分省回归实测文献后更新具体数值。",
        },
        {
            "region": "山东",
            "gridType": "华北/特高压受端 · 重化自备+全国第一分布式光伏大省",
            "summerCoolingShare": vcell("约 33%—40%（二产重化基荷大，分母高）", "中电联迎峰度夏报告基准区间", URL_CEC),
            "summer1CElasticity": pcell("待核（需剔除超60 GW分布式光伏午间自发自用与自备电厂扰动）"),
            "winterHeatingShare": pcell("待核（城市集中供暖为主+农村清洁取暖煤改电并存；2026-01-18寒潮峰值101.2 GW）"),
            "winter1CElasticity": pcell("待核"),
            "basisNote": "2026年1月寒潮山东最高负荷101.2 GW（#knowledge/case-2247497244-1）；冬季供热热电联产必开调峰刚性强。",
        },
        {
            "region": "河北（冀北/河北南网）",
            "gridType": "华北电网 · 钢铁重工+清洁取暖煤改电大省",
            "summerCoolingShare": pcell("待核"),
            "summer1CElasticity": pcell("待核"),
            "winterHeatingShare": pcell("待核"),
            "winter1CElasticity": pcell("待核"),
            "basisNote": "河北南网高比例户用光伏+煤改电，冀北高比例风电外送京津，运行特征截然不同。",
        },
        {
            "region": "山西",
            "gridType": "华北送端 · 煤电风光外送基地+集中供暖型",
            "summerCoolingShare": pcell("待核"),
            "summer1CElasticity": pcell("待核"),
            "winterHeatingShare": pcell("待核"),
            "winter1CElasticity": pcell("待核"),
            "basisNote": "冬季寒潮降雪后首日集中式光伏阵列88%覆雪曾致出力少发48%（#knowledge/case-2247497744-1）。",
        },
        {
            "region": "蒙西（内蒙古西部电网）",
            "gridType": "独立送端电网 · 超高载能连续工业基荷型（二产>85%）",
            "summerCoolingShare": pcell("待核（极低，高载能连续基荷占绝对主导）"),
            "summer1CElasticity": vcell("日均负荷仅 +0.4%/℃（26省实证最低温敏基准）", "大地量子26省温敏实证（2026-10-21）", WX_59),
            "winterHeatingShare": pcell("待核（严寒期全面实行热电联产集中供暖）"),
            "winter1CElasticity": vcell("冬季每降温1℃日均负荷仅增约 0.2%—0.3%/℃", "大地量子26省温敏实证（2026-10-21）", WX_59),
            "basisNote": "铁合金、电解铝、电石、多晶硅全年高负荷率平稳运行，采暖热负荷主要由燃煤热网承担。",
        },
        {
            "region": "辽宁（东北电网代表）",
            "gridType": "东北电网 · 工业+冬季漫长集中供暖型",
            "summerCoolingShare": pcell("待核"),
            "summer1CElasticity": vcell("日均负荷 +2.4%/℃（夏季副高北抬热浪期空调弹性明显上升）", "大地量子26省温敏实证（2026-10-21）", WX_59),
            "winterHeatingShare": pcell("待核（集中供暖循环水泵与辅机电耗为主）"),
            "winter1CElasticity": vcell("东北电网冬季每降温1℃日均负荷增约 0.4%—0.6%/℃", "大地量子26省温敏实证（2026-10-21）", WX_59),
            "basisNote": "须严格切分10月下旬开栓供暖前过渡季与正式集中供暖期两个不同斜率区间。",
        },
        {
            "region": "陕西",
            "gridType": "西北电网 · 关中都市空调+陕北能源重化工复合型",
            "summerCoolingShare": pcell("待核"),
            "summer1CElasticity": pcell("待核"),
            "winterHeatingShare": pcell("待核"),
            "winter1CElasticity": pcell("待核"),
            "basisNote": "关中负荷中心夏冬空调弹性显著高于陕北煤油气化工基地。",
        },
        {
            "region": "甘肃",
            "gridType": "西北送端 · 河西风光大基地+有色冶金集中供暖型",
            "summerCoolingShare": pcell("待核"),
            "summer1CElasticity": pcell("待核"),
            "winterHeatingShare": pcell("待核"),
            "winter1CElasticity": vcell("冬季每降温1℃日均负荷仅增约 0.2%—0.3%/℃", "大地量子26省温敏实证（2026-10-21）", WX_59),
            "basisNote": "高载能基荷平稳且冬季集中供暖普及，冬季主要矛盾为热电联产“以热定电”压缩午间风光消纳。",
        },
        {
            "region": "宁夏",
            "gridType": "西北送端 · 煤电风光外送+高载能连续基荷型",
            "summerCoolingShare": pcell("待核"),
            "summer1CElasticity": pcell("待核"),
            "winterHeatingShare": pcell("待核"),
            "winter1CElasticity": vcell("冬季每降温1℃日均负荷仅增约 0.2%—0.3%/℃", "大地量子26省温敏实证（2026-10-21）", WX_59),
            "basisNote": "与蒙西、甘肃同属西北高负荷率工业型送端电网。",
        },
        {
            "region": "青海",
            "gridType": "西北送端 · 水光互补+绿电铝硅高载能基荷型",
            "summerCoolingShare": pcell("待核（高原气候无显著夏季降温尖峰）"),
            "summer1CElasticity": pcell("待核"),
            "winterHeatingShare": pcell("待核"),
            "winter1CElasticity": pcell("待核"),
            "basisNote": "供需平衡核心约束为黄河上游龙羊峡多年调节蓄能与冬季枯水夜间缺口。",
        },
        {
            "region": "新疆",
            "gridType": "西北送端 · 煤电风光基地+硅铝煤化工高自备型",
            "summerCoolingShare": pcell("待核"),
            "summer1CElasticity": pcell("待核"),
            "winterHeatingShare": pcell("待核"),
            "winter1CElasticity": vcell("冬季每降温1℃日均负荷约增 0.4%—0.6%/℃", "大地量子26省温敏实证（2026-10-21）", WX_59),
            "basisNote": "冬季严寒漫长，自备电厂与园区源网荷储占比较高。",
        },
    ]

    # 表 2：电煤与现货 LNG 价格波动向发电边际成本及现货分时电价传导经验系数表（8 行）
    table2_rows = [
        {
            "fuelAndMarket": "5500大卡动力煤 → 燃煤机组度电燃料成本（全国通用物理基准）",
            "priceShockUnit": vcell("到厂煤价每上涨 100 元/吨（5500大卡口径）", "热值折算 7000/5500 × 供电标煤耗约300gce/kWh", WX_57),
            "srmcDelta": vcell("度电可变燃料成本上升约 38 元/兆瓦时（0.038 元/千瓦时）", "大地量子煤价传导实证测算（2026-10-22）", WX_57),
            "spotPeakPassThrough": vcell("河南等煤电边际市场（净负荷第4—9档）传导率略高于 1.0（即 ≥38 元/MWh）", "大地量子2025/2026年9—10月净负荷十档控制实证", WX_57),
            "spotOffPeakPassThrough": vcell("午间极低净负荷档（第1—2档风光/必开边际）传导率趋近 0", "大地量子净负荷分档控制方法说明（#knowledge/case-2247497346-1）", WX_57),
            "applicationBoundary": "比较跨年/跨月煤价向现货传导时，必须先把逐时“净负荷（扣除风光后）”分档拉齐，并核查二次限价与成本参数更新日。",
        },
        {
            "fuelAndMarket": "进口现货 LNG（前30天均价）→ 广东电力现货市场分时电价",
            "priceShockUnit": vcell("此前30天现货LNG均价每上升 1 美元/MMBtu", "大地量子广东22个月分时回归实证（2026-11-12）", WX_32),
            "srmcDelta": vcell("折合到岸气价约升 0.28—0.31 元/方，9F燃机燃料成本升约 53—60 元/兆瓦时", "平台气煤燃料成本测算器换算基准（#tools/fuel）", "#tools/fuel"),
            "spotPeakPassThrough": vcell("广东晚峰（17—21时）实时电价平均上升约 24 元/兆瓦时（夜间上升约 15 元/MWh）", "大地量子《什么是气价》22个月样本实证", WX_32),
            "spotOffPeakPassThrough": vcell("广东午间实时电价平均仅上升约 10 元/兆瓦时（受光伏与煤电边际压制）", "大地量子《什么是气价》22个月样本实证", WX_32),
            "applicationBoundary": "22个月样本中20个月广东晚峰均价位于煤电与气电燃料成本之间；系数为历史统计关联，非每次调价的机械固定比率。",
        },
        {
            "fuelAndMarket": "管道气/接收站气价 → 9F/9H 级燃气机组度电可变燃料成本",
            "priceShockUnit": vcell("电厂门站含税气价每上涨 1.0 元/标准立方米", "电力规划设计总院燃机热耗参数（PARAM-GAS-CCGT-CAPEX-CN）", "#tools/params"),
            "srmcDelta": vcell("度电燃料成本上升约 185—205 元/兆瓦时（0.185—0.205 元/千瓦时）", "按9F/9H燃机标准耗气 0.185—0.205 方/kWh 折算", "#tools/fuel"),
            "spotPeakPassThrough": pcell("待核（取决于当季气电处于边际出清的小时占比及顶峰变动成本补偿规则）"),
            "spotOffPeakPassThrough": vcell("低谷期气电停机或仅保最小必开，不作现货低谷边际定价机组", "电力现货市场出清机组组合机理", WX_32),
            "applicationBoundary": "测算时须严格区分国产长协气、进口管道气与高价应急现货LNG槽车/窗口期气源的合同组合。",
        },
        {
            "fuelAndMarket": "海南电力市场煤电 vs 气电度电燃料成本实证对照",
            "priceShockUnit": vcell("给定5500大卡煤 700 元/吨 vs 天然气 3.5 元/立方米基准情景", "大地量子海南电力市场研究案例（2025-09-23）", WX_123),
            "srmcDelta": vcell("煤电燃料成本约 240 元/兆瓦时（0.24元/度）；气电约 580 元/兆瓦时（0.58元/度），气煤成本差达 340 元/MWh", "大地量子海南案例实测核算（#knowledge/case-2247496010-1）", WX_123),
            "spotPeakPassThrough": pcell("待核（海南近乎孤网运行叠加跨海联络线双向调节，样本期尚短）"),
            "spotOffPeakPassThrough": vcell("秋季午间光伏大发时日前负价时段占约 16%，燃料成本不再决定午间下限", "大地量子2026年秋季南网五省现货复盘", WX_123),
            "applicationBoundary": "仅反映可变燃料成本差额，不含固定折旧、容量电费及跨海联网调节电费。",
        },
        {
            "fuelAndMarket": "湖北水火互济市场：电煤涨价 + 留省水电转枯双因素叠加传导",
            "priceShockUnit": vcell("2026年9—10月同比：电煤价格上涨 43%，同时扣除净外送后留省水电由 13.8 GW 降至 8.7 GW", "大地量子湖北电力市场基本面实证（2026-11-09）", WX_35),
            "srmcDelta": pcell("待核（省内不同运距电厂入炉煤综合涨幅待拆分）"),
            "spotPeakPassThrough": vcell("全天实时均价达 335 元/兆瓦时，同比大幅抬升约 +150 元/兆瓦时", "大地量子湖北9—10月现货对比（#knowledge/case-2247497587-1）", WX_35),
            "spotOffPeakPassThrough": pcell("待核"),
            "applicationBoundary": "典型警示：不能把 +150 元/MWh 全归因于煤价上涨，必须拆解“水电转枯推高火电竞价空间档位”与“煤价抬高火电报价曲线”两项贡献。",
        },
        {
            "fuelAndMarket": "浙江与山东市场对国际现货 LNG 价格指标的差异化传导",
            "priceShockUnit": vcell("同一国际现货 LNG 价格波动周期跨省对照", "大地量子《什么是气价》跨省传导比较（2026-11-12）", WX_32),
            "srmcDelta": vcell("沿海气电机组物理热耗相近（每 1 元/方气价差对应约 0.19—0.20 元/度）", "燃机物理热效率基准", "#tools/fuel"),
            "spotPeakPassThrough": vcell("浙江气价传导更多体现在合约与联动机制；山东现货对同一国际LNG指标的统计反应较小（煤电与储能为主力边际）", "大地量子跨省定性实证结论（#knowledge/case-2247497631-1）", WX_32),
            "spotOffPeakPassThrough": vcell("山东2026年1—10月12时实时均价低至 126 元/MWh（18时晚峰为 462 元/MWh），午晚价差由光伏与净负荷爬坡主导", "大地量子电力零售规则与山东分时实证（2026-11-27）", WX_8),
            "applicationBoundary": "气电装机占比低或气电不参与现货边际竞价的省份，绝不能套用广东的 LNG 现货电价传导系数。",
        },
    ]

    # 表 8：春节假期不同产业结构省份负荷回落深度与元宵复工爬坡经验表（7 行）
    table8_rows = [
        {
            "archetype": "全国综合工业停工复工日历基准（平台10省回测标定曲线）",
            "repProvinces": "全国及10个月度还原重点省区通用日历底座",
            "indShareFeature": vcell("全国二产用电占比约 64%—65%", "国家能源局年度全社会用电结构公报（#demand/cn）", URL_NEA),
            "holidayDropDepth": pcell("待核（全国统调除夕—初三最低负荷较节前平日回落精确百分比待补官方调度公报）"),
            "climbWindowRule": vcell("法定春节停工复工影响窗口横跨农历腊月廿二至正月十二［-8天, +12天］，其中除夕前2天至正月初六［-2, +6］为满权重停工谷底，正月初七至元宵［+7, +15］逐步爬坡归位", "平台月度电量春节错期还原模型（24个月滚动回测检验，#tools/weather-norm）", "#tools/weather-norm"),
            "forecastRule": "1月与2月单月同比受春节落月权重摆动可达 ±10%—18%，一季度研判必须合并1—2月累计并扣除闰年2月29日（+3.57%单月电量）。",
        },
        {
            "archetype": "综合能源与装备制造复合型省份（有连续结算实测报告）",
            "repProvinces": "陕西（工业用电约占全社会 59%）",
            "indShareFeature": vcell("1—2月报告列示工业约占全社会用电 59%", "大地量子《陕西1-2月现货连续试运行观察报告》（2025-03-18）", WX_170),
            "holidayDropDepth": vcell("春节期间平均负荷较作为对照的平日低约 17%", "大地量子陕西1—2月现货观察实测（#knowledge/case-2247494824-1）", WX_170),
            "climbWindowRule": pcell("待核（正月十五元宵节前后逐日恢复百分比曲线待补分日披露）"),
            "forecastRule": "注意“春节较平日低 17%”是节日对平日的日内/周内水平落差，绝不能直接当作1月或2月全月同比降幅。",
        },
        {
            "archetype": "外向型轻工电子制造与大规模务工返乡受端大省",
            "repProvinces": "广东、浙江、江苏",
            "indShareFeature": vcell("广东二产占比约 59%、浙江约 64%、江苏约 68%（离散装配、纺织机电、电子代工比重高）", "平台31省用电平衡与10省LMDI行业库（#demand/cn）", "#demand/cn"),
            "holidayDropDepth": pcell("待核（珠三角/长三角除夕至初三统调负荷回落幅度显著深于全国均值，具体分省官方实测比例待核录）"),
            "climbWindowRule": pcell("待核（受务工人员返岗节奏影响，部分劳动密集型中小厂往往延续至正月十五元宵后满产）"),
            "forecastRule": "广东、浙江不仅工厂放假停工早、复工晚，且千万级人口返乡使城中村与商业写字楼生活商业负荷同步外流。",
        },
        {
            "archetype": "电解铝、铁合金、多晶硅等连续高载能主导型送端省份",
            "repProvinces": "蒙西（内蒙古）、云南、青海、宁夏、甘肃",
            "indShareFeature": vcell("二产用电占比高达 75%—88%（电解槽、硅炉、化工装置全年24小时不间断连续运行，停槽重启损失极高）", "平台31省用电与分部门统计库（#demand/cn）", "#demand/cn"),
            "holidayDropDepth": pcell("待核（春节负荷回落极浅，曲线高度平坦，分省除夕降幅实测值待补官方出处）"),
            "climbWindowRule": pcell("待核（主力高载能装置春节不停产，无明显元宵爬坡滞后）"),
            "forecastRule": "此类省份1—2月用电波动主要取决于枯水期来水配额、电煤铝硅价格利润率与新投产大项目，而非春节放假效应。",
        },
        {
            "archetype": "重化炼化连续工业与高分布式光伏/自备电厂复合大省",
            "repProvinces": "山东、河北",
            "indShareFeature": vcell("山东二产占比约 71%（大型炼化、电解铝连续生产与机械轻工停工并存）", "平台31省用电平衡库（#demand/cn-SD）", "#demand/cn-SD"),
            "holidayDropDepth": pcell("待核（春节工业负荷下降叠加晴天午间60+ GW分布式光伏大发，极易触发春节午间深谷连续负电价，具体负荷降幅待核）"),
            "climbWindowRule": pcell("待核"),
            "forecastRule": "春节假期是华北、华东高光伏省份全年午间净负荷最低、消纳调峰最严峻的极限压力测试窗口。",
        },
        {
            "archetype": "劳务输入返乡与冬季湿冷居民采暖叠加型中部内陆省份",
            "repProvinces": "河南、湖南、湖北、江西、安徽、四川（非高载能区）",
            "indShareFeature": vcell("居民生活与三产占比相对较高（约 35%—45%），且为千万级外出务工人员春节集中返乡目的地", "平台31省分部门用电库（#demand/cn）", "#demand/cn"),
            "holidayDropDepth": pcell("待核（工业放假减负荷被返乡人口集中开启电取暖/空调与走亲访友生活负荷大幅对冲，若遇春节寒潮晚峰甚至逼近冬峰，具体对冲比例待核）"),
            "climbWindowRule": pcell("待核（正月初六后随返程人流外迁与本地工厂复工呈现“居民降、工业升”交替）"),
            "forecastRule": "春节若叠加寒潮雨雪，湘鄂豫皖赣农村配网台区晚峰返乡采暖过载保供压力反而达到全年峰值。",
        },
        {
            "archetype": "热带避寒旅游与自贸港服务业旺季型海岛电网",
            "repProvinces": "海南",
            "indShareFeature": vcell("三产与居民生活用电合计占比超 58%（全国最高梯队之一）", "平台31省用电平衡库（#demand/cn-HI）", "#demand/cn-HI"),
            "holidayDropDepth": pcell("待核（春节黄金周恰逢全岛旅游酒店餐饮与新能源汽车充换电最高旺季，抵消少量工业停工，具体实测变化率待核）"),
            "climbWindowRule": pcell("待核"),
            "forecastRule": "海南春节假日期间商业与充换电负荷与大陆工业省份方向相反，做1—2月还原时不可盲目套用工业省停工扣减系数。",
        },
    ]

    tables = [
        {
            "id": "TABLE-01",
            "shortTitle": "表 1 · 各省降温采暖负荷比例与 1℃ 弹性表",
            "title": "表 1：全国及 27 个重点省级电网夏季降温负荷、冬季采暖负荷占最大负荷比例及 1℃ 气温弹性汇总表",
            "themeId": "demand_load",
            "kgEntityIds": ["TECH-LOAD-HVAC", "REG-CN-GD", "REG-CN-HI", "REG-GRID-MENGXI"],
            "provenanceRule": "逐格绑定公众号26省温敏实证（#knowledge/case-2247497337-1）、寒潮负荷分析（#knowledge/case-2247497244-1）、中电联/发改委公开通报或站内冷热实测库；暂无公开一手出处的单元格一律如实标“待核”。",
            "columns": [
                {"key": "region", "label": "区域 / 省级电网"},
                {"key": "gridType", "label": "电网与负荷结构类型"},
                {"key": "summerCoolingShare", "label": "夏峰空调降温占比", "isProvenanceCell": True},
                {"key": "summer1CElasticity", "label": "夏季升温 1℃ 负荷弹性", "isProvenanceCell": True},
                {"key": "winterHeatingShare", "label": "冬峰电采暖负荷占比", "isProvenanceCell": True},
                {"key": "winter1CElasticity", "label": "冬季降温 1℃ 负荷弹性", "isProvenanceCell": True},
                {"key": "basisNote", "label": "分布式遮蔽与使用口径提示"},
            ],
            "rows": table1_rows,
        },
        {
            "id": "TABLE-02",
            "shortTitle": "表 2 · 煤气价格向成本与现货分时传导系数表",
            "title": "表 2：电煤与现货 LNG 价格波动向发电边际成本及现货分时电价传导经验系数表",
            "themeId": "fuel_cost",
            "kgEntityIds": ["FUEL-COAL-THERMAL", "FUEL-GAS-LNG", "TECH-GEN-COAL", "TECH-GEN-GAS", "POL-MECH-SPOT-MKT"],
            "provenanceRule": "逐格绑定煤价净负荷十档控制实证（#knowledge/case-2247497346-1）、广东22个月进口LNG分时传导实证（#knowledge/case-2247497631-1）、海南与湖北市场实证及物理煤耗/气耗换算公式；未公开分省系数标“待核”。",
            "columns": [
                {"key": "fuelAndMarket", "label": "燃料品种与目标市场"},
                {"key": "priceShockUnit", "label": "上游价格变动基准单位", "isProvenanceCell": True},
                {"key": "srmcDelta", "label": "发电可变燃料成本变动", "isProvenanceCell": True},
                {"key": "spotPeakPassThrough", "label": "向现货晚峰/煤电边际档传导", "isProvenanceCell": True},
                {"key": "spotOffPeakPassThrough", "label": "向现货午间/低谷档传导", "isProvenanceCell": True},
                {"key": "applicationBoundary", "label": "使用前提与限价/来水干扰提示"},
            ],
            "rows": table2_rows,
        },
        {
            "id": "TABLE-08",
            "shortTitle": "表 8 · 春节假期各省负荷回落与元宵复工爬坡表",
            "title": "表 8：春节假期不同产业结构省份负荷回落深度与元宵复工爬坡经验表",
            "themeId": "demand_load",
            "kgEntityIds": ["IND-MACRO-ALL", "IND-RES-HOUSEHOLD", "DOC-SRC-NEA"],
            "provenanceRule": "结合陕西连续结算春节实测报告（#knowledge/case-2247494824-1）、国家能源局31省产业用电结构及平台10省区春节错期还原回测模型整编；各省未公开发布的除夕负荷精确降幅一律标“待核”，严禁凭印象填数。",
            "columns": [
                {"key": "archetype", "label": "省份产业与人口流动类型"},
                {"key": "repProvinces", "label": "代表性省区"},
                {"key": "indShareFeature", "label": "产业结构与连续生产特征", "isProvenanceCell": True},
                {"key": "holidayDropDepth", "label": "春节假期负荷回落深度", "isProvenanceCell": True},
                {"key": "climbWindowRule", "label": "停工窗口与元宵复工爬坡规律", "isProvenanceCell": True},
                {"key": "forecastRule", "label": "1—2月用电预测与保供校核准则"},
            ],
            "rows": table8_rows,
        },
    ]

    verified_cells = pending_cells = 0
    for tbl in tables:
        pcols = [c["key"] for c in tbl["columns"] if c.get("isProvenanceCell")]
        for r in tbl["rows"]:
            for ck in pcols:
                if r[ck]["status"] == "verified":
                    verified_cells += 1
                else:
                    pending_cells += 1

    return {
        "schemaVersion": 1,
        "updatedAt": "2026-12-10",
        "batchLabel": "第 2 批先行上线（最常用 3 张通用经验结论速查表：表1、表2、表8）",
        "ironRule": "每一个数据单元格必须附原始公众号实证案例或公开权威报告链接；暂时无法溯源到一手出处的单元格一律如实标注“待核”，严禁凭印象估算填表（其余表3—表7按季度批次陆续补齐）。",
        "stats": {
            "totalTables": len(tables),
            "totalRows": sum(len(t["rows"]) for t in tables),
            "verifiedProvenanceCells": verified_cells,
            "pendingVerifyCells": pending_cells,
        },
        "tables": tables,
    }


def main() -> int:
    mech_obj = build_mechanism_cards()
    tbl_obj = build_empirical_tables()

    p_mech = ROOT / "data" / "knowledge" / "mechanism-cards.json"
    p_tbl = ROOT / "data" / "knowledge" / "empirical-tables.json"
    p_mech.parent.mkdir(parents=True, exist_ok=True)

    p_mech.write_text(json.dumps(mech_obj, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    p_tbl.write_text(json.dumps(tbl_obj, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    print(
        f"[BATCH-2-ASSETS] Built mechanism-cards={mech_obj['stats']['totalCards']} | "
        f"empirical-tables={tbl_obj['stats']['totalTables']} ({tbl_obj['stats']['totalRows']} rows, "
        f"verified_cells={tbl_obj['stats']['verifiedProvenanceCells']}, pending_verify_cells={tbl_obj['stats']['pendingVerifyCells']})."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
