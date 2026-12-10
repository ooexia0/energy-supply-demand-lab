#!/usr/bin/env python3
"""Build Batch 5 Short-Term Power Supply-Demand & Peak-Season Reliability Special Reports.

Outputs:
  - data/short-term/short-term-reports.json (11 structured reports: 9 domestic + 2 international quarterly)

Strictly follows docs/phase2-blueprint.md §2.1.2, §2.2, §2.3, §3(二).1, §4.1, and §5:
  - Separates short-term peak-season reliability tracking from the 49 mid/long-term trend monographs.
  - Splits East China receiving-end (沪苏浙皖闽) and North/Northwest sending-end (蒙晋陕甘青宁新) into
    independent dedicated monographs with distinct primary contradictions.
  - Aligns international grid tracking to real quarterly official statistical cadence (1-2 month lag).
  - Enforces the mandatory 4-part structure on all 11 reports and pulls live quantitative anchors
    deterministically from repo datasets (electricity-demand.json, generation.json, energy-statistics.csv,
    monthly-degree-days.csv, energy.json, lab-series, and empirical-tables.json).
"""
from __future__ import annotations

import argparse
import csv
import io
import json
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT_PATH = ROOT / "data" / "short-term" / "short-term-reports.json"


def _load_live_anchors() -> dict:
    ed = json.loads((ROOT / "assets" / "public-data" / "electricity-demand.json").read_text(encoding="utf-8"))
    gen = json.loads((ROOT / "assets" / "public-data" / "generation.json").read_text(encoding="utf-8"))
    en = json.loads((ROOT / "data" / "energy.json").read_text(encoding="utf-8"))

    with (ROOT / "data" / "weather" / "monthly-degree-days.csv").open(encoding="utf-8-sig") as f:
        wrows = list(csv.DictReader(f))

    hydro_oct = {
        r["station_id"]: (float(r["precip_mm"]), float(r["precip_anom_pct"]))
        for r in wrows
        if r["group"] == "hydro_basin" and r["year_month"] == "2026-10"
    }

    gm = gen["frequencies"]["monthly"]
    idx_2610 = gm["periods"].index("2026-10")
    idx_2510 = gm["periods"].index("2025-10")

    prov_by_name = {p["name"]: p for p in ed["china"]["provinces"]}
    gen_oct = {}
    for name, p in prov_by_name.items():
        c = p["code"]
        t26 = gm["metrics"]["total"].get(c, [None] * 999)[idx_2610]
        t25 = gm["metrics"]["total"].get(c, [None] * 999)[idx_2510]
        gen_oct[name] = {
            "total": t26,
            "yoyPct": round((t26 / t25 - 1.0) * 100.0, 1) if (t26 and t25) else None,
            "coal": gm["metrics"]["coalpower"].get(c, [0] * 999)[idx_2610] or 0.0,
            "hydro": gm["metrics"]["hydro"].get(c, [0] * 999)[idx_2610] or 0.0,
            "nuclear": gm["metrics"]["nuclear"].get(c, [0] * 999)[idx_2610] or 0.0,
            "windSolar": round(
                (gm["metrics"]["wind"].get(c, [0] * 999)[idx_2610] or 0.0)
                + (gm["metrics"]["solar"].get(c, [0] * 999)[idx_2610] or 0.0),
                1,
            ),
        }

    en_latest = {
        s["id"]: (s["points"][-1]["period"], s["points"][-1]["value"], s["unit"])
        for s in en["series"]
        if s.get("points")
    }

    lab_wanted = {"S5134468", "S5134474", "T5299188", "H6006939", "L9611498", "S5122457", "D3220808"}
    lab_latest = {}
    for zp in sorted((ROOT / "data" / "lab-series").glob("*.zip")):
        with zipfile.ZipFile(zp) as zf:
            for nm in zf.namelist():
                for code in lab_wanted:
                    if code in nm:
                        rows = list(csv.reader(io.StringIO(zf.read(nm).decode("utf-8-sig"))))
                        lab_latest[code] = (rows[-1][0], float(rows[-1][1]))

    global_ec = {}
    for ec in ed["global"]["economies"]:
        code = ec.get("iso3") or ec.get("code") or ec.get("id")
        m = ec.get("monthly") or {}
        if m.get("periods"):
            global_ec[code] = {
                "period": m["periods"][-1],
                "demandTWh": m["demand"][-1],
                "yoyPct": m["yoyPct"][-1],
            }

    return {
        "prov": prov_by_name,
        "genOct": gen_oct,
        "hydroOct": hydro_oct,
        "energy": en_latest,
        "lab": lab_latest,
        "global": global_ec,
    }


def build_reports(a: dict) -> list[dict]:
    qhd_date, qhd_price = a["lab"]["S5134468"]
    gz_coal_date, gz_coal_price = a["lab"]["S5134474"]
    nat_inv_date, nat_inv_days = a["lab"]["T5299188"]
    south_inv_date, south_inv_days = a["lab"]["H6006939"]
    south_burn_date, south_burn = a["lab"]["L9611498"]
    gz_lng_date, gz_lng_price = a["lab"]["S5122457"]
    bh_lng_date, bh_lng_price = a["lab"]["D3220808"]

    _, brent_val, _ = a["energy"]["intl-brent"]
    _, ttf_val, _ = a["energy"]["intl-gas-eu"]
    _, jkm_val, _ = a["energy"]["intl-lng-jp"]
    _, hh_val, _ = a["energy"]["intl-henry"]
    _, cn_lng_val, _ = a["energy"]["cn-price-lng"]

    lancang_mm, lancang_anom = a["hydroOct"]["basin_lancang"]
    jinsha_mm, jinsha_anom = a["hydroOct"]["basin_jinsha"]
    hongshui_mm, hongshui_anom = a["hydroOct"]["basin_hongshui"]
    wujiang_mm, wujiang_anom = a["hydroOct"]["basin_wujiang"]

    south5_names = ["广东", "广西", "云南", "贵州", "海南"]
    south5_dem25 = round(sum(a["prov"][n]["snapshot"]["demand2025"] for n in south5_names), 1)
    south5_gen_oct = round(sum(a["genOct"][n]["total"] for n in south5_names), 1)

    ec5_names = ["上海", "江苏", "浙江", "安徽", "福建"]
    ec5_dem25 = round(sum(a["prov"][n]["snapshot"]["demand2025"] for n in ec5_names), 1)
    ec5_net_imp25 = round(sum(max(0.0, a["prov"][n]["snapshot"]["netImport2025"]) for n in ["上海", "江苏", "浙江"]), 1)

    nw7_names = ["内蒙古", "山西", "陕西", "甘肃", "青海", "宁夏", "新疆"]
    nw7_net_exp25 = round(sum(abs(min(0.0, a["prov"][n]["snapshot"]["netImport2025"])) for n in nw7_names), 1)
    nw7_ws_oct = round(sum(a["genOct"][n]["windSolar"] for n in nw7_names), 1)

    return [
        {
            "id": "ST-CN-01",
            "order": 1,
            "track": "domestic",
            "groupTag": "全国与区域总览",
            "regionRole": "全国总体平衡",
            "updateCadence": "月度及迎峰关键期周度刷新",
            "seasonPhase": "2026—2027年迎峰度冬保供期",
            "updatedDate": "2026-12-10",
            "tightnessLevel": "总体平衡·寒潮晚峰局部紧平衡",
            "tightnessTone": "tight-watch",
            "title": "全国总体短期电力供需形势与迎峰度冬保供跟踪专报",
            "coreContradiction": "晚秋降温基数消退后入冬采暖负荷快速爬坡、西南枯水期水电同比下降18.9%与太阳能装机首超煤电后的无光晚峰顶峰衔接",
            "keyMetrics": [
                {"label": "1—10月全社会用电", "value": "89,442 亿度", "sub": "同比 +3.7%（10月 8,709亿，+1.6%）"},
                {"label": "样本电厂存煤可用天数", "value": f"{nat_inv_days} 天", "sub": f"截至 {nat_inv_date} 高位安全区"},
                {"label": "秦皇岛 Q5500 现货煤价", "value": f"{qhd_price:.0f} 元/吨", "sub": f"截至 {qhd_date} · 长协稳价托底"},
                {"label": "全国虚拟电厂可调能力", "value": "2,042.8 万千瓦", "sub": "今冬天然气资源超 2,000 亿方"},
            ],
            "sections": [
                {
                    "heading": "一、近期发用电实绩与气温春节还原增速",
                    "body": (
                        "2026年1—10月全国全社会用电量累计 89,442 亿千瓦时，同比增长 +3.7%；10月当月全社会用电量 8,709 亿千瓦时，同比增长 +1.6%（较9月回升 0.4 个百分点）。"
                        "剔除上年10月华东、华中异常晚秋高温造成的超高基数（2025年10月全社会 +10.4%、居民 +23.9%），以2024年10月为基准两年复合年均增速达 +6.1%，城乡居民生活用电两年复合增速达 +7.7%，内生用电需求稳健。"
                        "结构上，高技术及装备制造业（1—10月 10,729 亿千瓦时，+8.5%）、充换电服务业（1,500 亿千瓦时，+55.9%）和互联网数据服务（892 亿千瓦时，+40.8%）持续充当增长主引擎；全口径用电增速高于统计局规上工业发电增速（10月 -2.1%、1—10月 +1.8%）1.9 至 3.7 个百分点，凸显表后分布式光伏自发自用贡献持续扩大。"
                    ),
                },
                {
                    "heading": "二、来水蓄能、煤气量价与现货电价表现",
                    "body": (
                        f"水电转枯明显：受9—10月西南主要流域降水显著偏少影响，10月全国规上水力发电量 1,096.2 亿千瓦时，同比下降 -18.9%（继9月 -18.1% 连续两月深跌），由规上风电（1,019.0 亿千瓦时，+33.7%）、规上太阳能发电（593.6 亿千瓦时，+31.0%）与核电（454.2 亿千瓦时，+17.5%）高发补位。"
                        f"燃料与库存方面：截至 {nat_inv_date}，全国样本区域电厂电煤库存可用天数达 {nat_inv_days} 天，处于迎峰度冬安全高位；秦皇岛港 Q5500 动力煤现货平仓价报 {qhd_price:.0f} 元/吨，电煤中长期长协机制继续发挥压舱石作用。"
                        f"气源保障方面，今冬供暖季全国天然气资源总量超 2,000 亿立方米、地下储气库实现应储尽储；但受霍尔木兹海峡航运受阻外溢影响，全国 LNG 流通价报 {cn_lng_val} 元/吨（沿海现货到岸成本抬升），现货电力市场呈现显著的“午间光伏谷段低价、傍晚17:30—20:30顶峰高价”双峰分化。"
                    ),
                },
                {
                    "heading": "三、迎峰度冬供需松紧度判断与高峰主要矛盾",
                    "body": (
                        "综合中电联与国家能源局度冬研判，2026—2027年迎峰度冬期间全国电力供需总体平衡，但区域与时段结构性矛盾突出。截至2026年底我国光伏发电装机首次超越煤电装机、风光合计装机逼近总装机半数，电量充裕度有充分保障；"
                        "高峰核心矛盾集中于“日落无光后的晚峰有效顶峰容量”：当强寒潮南下叠加静稳少风或覆冰天气时，光伏晚峰有效出力率接近 0%—2%，而北方采暖与南方湿冷电采暖负荷同步叠加（据站内经验速查表1，冬峰采暖负荷在华北、西北、华中及西南高寒省份占比达 20%—35%），华东、华中、西南部分省份在寒潮极值日晚峰存在短时紧平衡压力。"
                    ),
                },
                {
                    "heading": "四、未来 2—4 个季度走势预判与保供跟踪要点",
                    "body": (
                        "预计2026年四季度用电增速较三季度温和回升，2026全年全社会用电量约 10.8 万亿千瓦时（同比增长 4.0%—4.5%）；2027年一季度需重点做好春节（2027年2月上旬）假期深谷调峰与节后复工爬坡衔接，2027年迎峰度夏可再生能源发电量占比预计升至 25% 以上。"
                        "近期跟踪重点：① 密切跟踪12月下旬至1月中旬强寒潮过程度日数（HDD18）跃升与西南水库枯水期蓄能消落节奏；② 落实12月新印发的《虚拟电厂参与电力市场交易工作指引》与《电网公平开放监管办法》，发挥全国 2,042.8 万千瓦虚拟电厂与车网互动移峰填谷能力；③ 依托省间现货市场跨区互济消除局部晚峰缺口。"
                    ),
                },
            ],
            "kgEntities": ["REG-CN-ALL", "FUEL-COAL-THERMAL", "FUEL-GAS-LNG", "MECH-SPOT-INTERPROV"],
            "linkedRoutes": [
                {"label": "“电力看经济”月度监测底表", "href": "#econ"},
                {"label": "表1 各省降温采暖负荷占比与弹性", "href": "#knowledge/tables"},
                {"label": "保供与气象水文度日监测", "href": "#supply"},
            ],
            "sources": [
                {"title": "国家能源局《2026年1-10月份全社会用电量同比增长3.7%》", "url": "https://www.nea.gov.cn/20261123/c7b24ed8e9f84139bfdb5dc4a37325e2/c.html"},
                {"title": "国家统计局《2026年10月份规模以上工业生产主要数据》", "url": "https://www.stats.gov.cn/sj/zxfb/202611/t20261116_1965842.html"},
                {"title": "国家发改委、国家能源局《虚拟电厂参与电力市场交易工作指引》", "url": "https://www.ndrc.gov.cn/xxgk/zcfb/tz/202612/t20261201_1409184.html"},
            ],
        },
        {
            "id": "ST-CSG-02",
            "order": 2,
            "track": "domestic",
            "groupTag": "全国与区域总览",
            "regionRole": "跨省西电东送与区域现货平台",
            "updateCadence": "月度及迎峰关键期周度刷新",
            "seasonPhase": "2026—2027年枯水期迎峰度冬",
            "updatedDate": "2026-12-10",
            "tightnessLevel": "总体平衡·枯水期送受端紧平衡协同",
            "tightnessTone": "tight-watch",
            "title": "南方区域（五省区）总体短期电力供需与西电东送迎峰保供专报",
            "coreContradiction": "澜沧江、金沙江、红水河秋季降水偏枯53%—70%致西电枯水调减，与粤港澳大湾区制造业高增及云贵高寒凝冻防冰保供的多目标统筹",
            "keyMetrics": [
                {"label": "五省区年度用电总盘", "value": f"{south5_dem25:,.1f} 亿度", "sub": "2025实绩 · 占全国 17.22%"},
                {"label": "五省区10月规上发电", "value": f"{south5_gen_oct:,.1f} 亿度", "sub": "粤琼高增对冲滇桂黔水电转枯"},
                {"label": "南方电厂存煤可用天数", "value": f"{south_inv_days} 天", "sub": f"日耗 {south_burn} 万吨（{south_inv_date}）"},
                {"label": "三大主力水电流域10月距平", "value": "-53% ~ -70%", "sub": "仅乌江流域降水偏多 +26.5%"},
            ],
            "sections": [
                {
                    "heading": "一、近期发用电实绩与气温春节还原增速",
                    "body": (
                        f"南方五省区（粤、桂、滇、黔、琼）经济与外贸韧性强劲，2025年全社会用电量合计 {south5_dem25:,.1f} 亿千瓦时。进入2026年四季度，东西部负荷延续高景气：10月广东全社会用电 928.72 亿千瓦时（同比 +6.81%，规上工业增加值 +5.5%）、海南全社会用电 51.11 亿千瓦时（同比 +11.11%）、广西有色金属冶炼用电 44.95 亿千瓦时（+0.9%）、贵州规上工业增加值高增 +9.5%。"
                        f"剔除9—10月台风及秋凉天气导致的居民降温负荷回落，区域内电子信息制造、新能源汽车、算力集群（贵安、韶关节点）与绿色铝硅内生工业负荷保持 6% 以上增长；10月五省区规上发电量合计 {south5_gen_oct:,.1f} 亿千瓦时。"
                    ),
                },
                {
                    "heading": "二、来水蓄能、煤气量价与区域现货电价表现",
                    "body": (
                        f"流域来水呈“三枯一丰”格局：站内 ERA5 水文监测显示，2026年10月澜沧江景洪控制区降水 {lancang_mm} 毫米（距平 {lancang_anom:+.1f}%）、金沙江下游攀枝花区 {jinsha_mm} 毫米（距平 {jinsha_anom:+.1f}%）、红水河天生桥/百色区 {hongshui_mm} 毫米（距平 {hongshui_anom:+.1f}%），连续两月显著偏枯，仅乌江构皮滩区降水 {wujiang_mm} 毫米（距平 {wujiang_anom:+.1f}%）有效回补蓄能。"
                        f"电煤与气价方面：截至 {south_inv_date}，南方电厂日耗 {south_burn} 万吨、存煤可用天数 {south_inv_days} 天；广州港进口 Q5500 动力煤到岸价 {gz_coal_price:.0f} 元/吨，而广州 LNG 到货价升至 {gz_lng_price} 元/吨（北海接收站供粤挂牌价 {bh_lng_price:.0f} 元/吨）。南方区域电力现货市场连续运行下，枯水期云贵水电边际机会成本上升与广东煤气顶峰报价联动，引导跨省余缺电量按分时价格信号精准流转。"
                    ),
                },
                {
                    "heading": "三、迎峰度冬供需松紧度判断与高峰主要矛盾",
                    "body": (
                        "迎峰度冬期间南方区域整体供需平衡有保障，但东西部结构性矛盾随寒潮过程动态切换：① 东部受端（广东）在西电枯水按计划压减背景下，高度依赖省内统调煤电满发、阳江/台山/大亚湾核电稳发及海上风电冬季大风期出力，高价现货 LNG 抑制部分纯市场化气电非尖峰时段开机意愿；"
                        "② 西部送端（云南、贵州）及桂北地区面临“水库蓄能保春耕枯末水位约束 + 省内电解铝/磷化工连续基荷 + 寒潮凝冻天气下城乡采暖负荷激增与高山风电光伏覆冰受阻”多重考验，需充分发挥闽粤联网直流与区域跨省现货紧急支援能力。"
                    ),
                },
                {
                    "heading": "四、未来 2—4 个季度走势预判与保供跟踪要点",
                    "body": (
                        "预计2026年12月至2027年4月枯水期内，南方区域将继续执行“以煤保基、蓄水保峰、核风增发、跨省互济”策略：1—2月春节期间广东外向型制造业停工放假（据表8广东春节负荷较节前最大回落 42%—48%）将为西部水库蓄能留出宝贵喘息窗口；"
                        "2027年二季度汛前（4—5月）华南提前入夏与西部入汛迟早的“夏汛衔接期”是全年最关键跟踪节点，须重点盯防春旱少雨与华南早热叠加风险。"
                    ),
                },
            ],
            "kgEntities": ["REG-CSG", "MECH-SPOT-CSG", "BASIN-LANCANG", "BASIN-HONGSHUI"],
            "linkedRoutes": [
                {"label": "南方区域电力市场机制详解卡", "href": "#knowledge/mechanisms"},
                {"label": "表8 春节各省负荷回落与复工规律", "href": "#knowledge/tables-TABLE-08"},
                {"label": "四大水电流域降水与煤气监测", "href": "#supply/coal-lng"},
            ],
            "sources": [
                {"title": "国家能源局《2026年1-10月份全社会用电量同比增长3.7%》", "url": "https://www.nea.gov.cn/20261123/c7b24ed8e9f84139bfdb5dc4a37325e2/c.html"},
                {"title": "国家能源局《关于加快推动流域水风光一体化发展的指导意见》", "url": "https://www.nea.gov.cn/20261118/86aabd24d92d4eeb93dafb535f819650/c.html"},
            ],
        },
        {
            "id": "ST-GD-03",
            "order": 3,
            "track": "domestic",
            "groupTag": "南方五省区分省专报",
            "regionRole": "全国最大省级受端负荷中心",
            "updateCadence": "月度及迎峰关键期周度刷新",
            "seasonPhase": "2026—2027年迎峰度冬及年度交易衔接期",
            "updatedDate": "2026-12-10",
            "tightnessLevel": "总体平衡·气电成本高企靠煤核海风顶峰",
            "tightnessTone": "balanced",
            "title": "广东短期电力供需形势与气煤成本传导保供跟踪专报",
            "coreContradiction": "进口 LNG 到岸成本高企与2027年度中长期均价上浮29.8%背景下，枯水期西电减送后的省内煤电核电海风协同保供",
            "keyMetrics": [
                {"label": "10月广东全社会用电", "value": "928.72 亿度", "sub": "同比 +6.81%（1—10月累计 8,688.7亿）"},
                {"label": "10月广东规上发电量", "value": f"{a['genOct']['广东']['total']} 亿度", "sub": f"同比 +{a['genOct']['广东']['yoyPct']}%（煤电 {a['genOct']['广东']['coal']}亿）"},
                {"label": "广州 LNG / 进口煤价", "value": f"{gz_lng_price:.0f} / {gz_coal_price:.0f}", "sub": "元/吨 · 气煤比价显著走阔"},
                {"label": "2027年度中长期交易均价", "value": "483.07 元/MWh", "sub": "同比上涨 +29.8%（燃料成本传导）"},
            ],
            "sections": [
                {
                    "heading": "一、近期发用电实绩与气温春节还原增速",
                    "body": (
                        "广东用电需求在2025年达 9,589.7 亿千瓦时（全国第一，2026年7月 1,008.0 亿、8月 1,056.1 亿连续两月单月破千亿度）高基数上继续稳健扩张：2026年1—10月全社会用电累计达 8,688.7 亿千瓦时，其中10月当月 928.72 亿千瓦时（同比 +6.81%），10月全省规上工业增加值可比价增长 +5.5%（1—9月规上工业累计用电 4,329.11 亿千瓦时，+7.6%）。"
                        "电子信息制造、新能源汽车与韶关算力枢纽集群保持强劲拉动；同时广东分布式光伏累计装机位居全国前列，晴好午间表后自发自用显著削减统调表观负荷。"
                    ),
                },
                {
                    "heading": "二、来水蓄能、煤气量价与现货/年度电价表现",
                    "body": (
                        f"面对西南来水偏枯导致的西电东送季节性减送，10月广东本地规上发电量大幅提速至 {a['genOct']['广东']['total']} 亿千瓦时（同比增长 +{a['genOct']['广东']['yoyPct']}%），其中煤电发电 {a['genOct']['广东']['coal']} 亿千瓦时、风光发电 {a['genOct']['广东']['windSolar']} 亿千瓦时。"
                        f"一次能源成本出现剧烈分化：广州港进口 Q5500 动力煤到岸价报 {gz_coal_price:.0f} 元/吨，而受中东航道局势影响广州 LNG 到货价达 {gz_lng_price} 元/吨、国家管网北海及粤东接收站供粤挂牌价达 {bh_lng_price:.0f} 元/吨（据站内表2，气电度电燃料成本较煤电高出 0.45—0.65 元/千瓦时）。受一次能源成本中枢上移预期影响，12月上旬收官的广东2027年度电力中长期交易成交均价达 483.07 元/兆瓦时（同比上涨 29.8%），广东电力交易中心已同步发布零售合同履约风险提示。"
                    ),
                },
                {
                    "heading": "三、迎峰度冬供需松紧度判断与高峰主要矛盾",
                    "body": (
                        "迎峰度冬期间广东电力电量总体平衡、裕度充裕（广东冬季最高负荷显著低于夏季降温峰值，冬峰采暖负荷占比仅约 5%—10%），且冬季台湾海峡与粤东粤西季风强劲，海上风电进入全年出力黄金期。"
                        "主要运行关注点在于：① 高气价下燃气机组倾向于仅在早晚尖峰高电价时段开启，统调煤电机组承担主力基荷与腰荷（可调用站内 `#tools/security` 广东月度火电平衡工具实时校核利用小时）；② 零售市场需防范年度长协价格上行与现货分时波动对未锁价售电公司的履约冲击。"
                    ),
                },
                {
                    "heading": "四、未来 2—4 个季度走势预判与保供跟踪要点",
                    "body": (
                        "预计2026全年广东全社会用电量将逼近或突破 10,200 亿千瓦时大关；2027年1—2月春节假期期间珠三角工业停工将使统调低谷负荷大幅回落，需重点做好核电、海风与春节必发机组的低谷消纳调峰安排；2027年二季度（5月入夏后）需提前研判西南汛前蓄水与进口 LNG 价格走势对迎峰度夏顶峰气电成本的传导。"
                    ),
                },
            ],
            "kgEntities": ["REG-CN-GD", "FUEL-GAS-LNG", "FUEL-COAL-THERMAL", "MECH-SPOT-CSG"],
            "linkedRoutes": [
                {"label": "广东月度火电电量平衡校核器", "href": "#tools/security"},
                {"label": "气煤燃料成本价差实时测算", "href": "#tools/fuel"},
                {"label": "表2 煤气价格向发电成本与现货传导", "href": "#knowledge/tables-TABLE-02"},
            ],
            "sources": [
                {"title": "国家统计局《分省月度发电量与工业运行统计》", "url": "https://data.stats.gov.cn/"},
                {"title": "中国电力报《售电公司管理办法解读：从准入规范到履约可靠》", "url": "https://www.cpnn.com.cn/news/nytt/202612/t20261209_1932092.html"},
            ],
        },
        {
            "id": "ST-GX-04",
            "order": 4,
            "track": "domestic",
            "groupTag": "南方五省区分省专报",
            "regionRole": "区域受端与核风光水火多能互补电网",
            "updateCadence": "月度及迎峰关键期周度刷新",
            "seasonPhase": "2026—2027年红水河枯水迎峰度冬期",
            "updatedDate": "2026-12-10",
            "tightnessLevel": "总体平衡·红水河偏枯靠煤核风光补位",
            "tightnessTone": "tight-watch",
            "title": "广西短期电力供需形势与红水河枯水期多能保供跟踪专报",
            "coreContradiction": "红水河流域连续两月降水偏枯53%—81%致水电出力受限，与氧化铝/电解铝连续高载能负荷及自备电厂协同运行",
            "keyMetrics": [
                {"label": "1—10月有色冶炼用电", "value": "440.65 亿度", "sub": "10月当月 44.95 亿度（同比 +0.9%）"},
                {"label": "10月广西规上发电量", "value": f"{a['genOct']['广西']['total']} 亿度", "sub": f"煤电 {a['genOct']['广西']['coal']}亿 · 风光 {a['genOct']['广西']['windSolar']}亿"},
                {"label": "红水河10月降水距平", "value": f"{hongshui_anom:+.1f}%", "sub": f"当月降水 {hongshui_mm}mm（9月 -80.7%）"},
                {"label": "2025全社会用电自给率", "value": "96.8%", "sub": "全年用电 2,747.7 亿千瓦时"},
            ],
            "sections": [
                {
                    "heading": "一、近期发用电实绩与气温春节还原增速",
                    "body": (
                        "广西2025年全社会用电量达 2,747.7 亿千瓦时，电力自给率 96.8%，整体处于由发用平衡向区域受端过渡阶段。2026年上半年广西用电增速位居全国前列（+10.9%）；进入四季度，受建材钢铁调整影响10月规上工业增加值同比 -1.5%，但作为第一用电支柱的有色金属冶炼及压延加工业保持刚性稳产，10月当月用电 44.95 亿千瓦时（同比 +0.9%），1—10月累计达 440.65 亿千瓦时。"
                        "需注意广西属于全国典型燃煤自备电厂大省（百色生态铝等配套自备机组占比高），分析公用网统调售电波动时须同步核对自备机组开机转换。"
                    ),
                },
                {
                    "heading": "二、来水蓄能、煤气量价与现货电价表现",
                    "body": (
                        f"水文约束显著收紧：红水河流域（天生桥/百色控制区）继9月降水偏少 -80.7% 后，10月降水仅 {hongshui_mm} 毫米（较常年偏少 {abs(hongshui_anom):.1f}%），导致10月广西规上水电发电量回落至 {a['genOct']['广西']['hydro']} 亿千瓦时。"
                        f"得益于“十四五”以来防城港核电（10月核电稳定满发）与沿海及山地风光（10月风光合计发电 {a['genOct']['广西']['windSolar']} 亿千瓦时，占当月总发电 {round(a['genOct']['广西']['windSolar']/a['genOct']['广西']['total']*100,1)}%）快速成势，叠加煤电顶峰发电 {a['genOct']['广西']['coal']} 亿千瓦时，10月全省总发电量录得 {a['genOct']['广西']['total']} 亿千瓦时（同比仅微降 -1.3%），有效对冲了红水河枯水缺额。"
                    ),
                },
                {
                    "heading": "三、迎峰度冬供需松紧度判断与高峰主要矛盾",
                    "body": (
                        "迎峰度冬期间广西电力供需总体紧平衡。主要风险点在于：① 红水河梯级水库蓄能偏少，枯水期仅能保留调峰与航运生态基流出力，电煤库存保障对主力火电稳发至关重要；"
                        "② 桂北（桂林、柳州、河池、百色山区）遭遇强寒潮南下时易发生高海拔风电覆冰减出力与城乡居民电取暖尖峰叠加，晚峰时段需依托防城港核电基荷、沿海海上风电及南方区域现货市场跨省受入支撑。"
                    ),
                },
                {
                    "heading": "四、未来 2—4 个季度走势预判与保供跟踪要点",
                    "body": (
                        "预计2026年冬至2027年春枯水期内，广西火电利用小时将维持高位；沿海造纸、化工、高端金属新材料与北部湾港临港产业投产将继续支撑2027年工业用电增长，需重点跟踪2027年4—5月红水河前汛期来水转折时点及自备电厂清洁替代绿电消纳进展。"
                    ),
                },
            ],
            "kgEntities": ["REG-CN-GX", "BASIN-HONGSHUI", "IND-NONFERROUS"],
            "linkedRoutes": [
                {"label": "“电力看经济”自备电厂大省口径提示", "href": "#econ"},
                {"label": "广西有色冶炼用电 Wind 历史序列", "href": "#series"},
            ],
            "sources": [
                {"title": "国家能源局上半年分省用电形势通报（广西+10.9%）", "url": "https://www.nea.gov.cn/20260730/dfc95991857e48379d1c2493dedf5b0a/c.html"},
                {"title": "国家统计局分省发电与工业统计数据库", "url": "https://data.stats.gov.cn/"},
            ],
        },
        {
            "id": "ST-YN-05",
            "order": 5,
            "track": "domestic",
            "groupTag": "南方五省区分省专报",
            "regionRole": "高比例水电核心西电东送送端基地",
            "updateCadence": "月度及迎峰关键期周度刷新",
            "seasonPhase": "2026—2027年平枯转换与梯级蓄能控泄期",
            "updatedDate": "2026-12-10",
            "tightnessLevel": "枯水期紧平衡·蓄能控泄与铝硅基荷兼顾",
            "tightnessTone": "tight",
            "title": "云南短期电力供需形势与澜沧江金沙江枯水蓄能保供专报",
            "coreContradiction": "澜沧江、金沙江10月降水偏枯64%—70%背景下的“西电东送协议履约 + 省内绿色铝硅刚性高负荷 + 梯级大库枯期水位控制”三线平衡",
            "keyMetrics": [
                {"label": "10月云南规上发电量", "value": f"{a['genOct']['云南']['total']} 亿度", "sub": f"水电 {a['genOct']['云南']['hydro']}亿 · 风光 {a['genOct']['云南']['windSolar']}亿"},
                {"label": "澜沧江 / 金沙江10月距平", "value": f"{lancang_anom:+.0f}% / {jinsha_anom:+.0f}%", "sub": "秋季转枯偏早、降水偏少逾六成"},
                {"label": "2025净外送电量规模", "value": "1,925 亿度", "sub": "全国第二 · 清洁发电占比 87.9%"},
                {"label": "10月规上工业增加值", "value": "+1.9%", "sub": "绿色铝硅连续高载能负荷占比高"},
            ],
            "sections": [
                {
                    "heading": "一、近期发用电实绩与气温春节还原增速",
                    "body": (
                        "云南2025年全社会用电量 2,925.38 亿千瓦时（+4.9%），第二产业占比高达 72.8%（其中电解铝、工业硅与多晶硅连续高基荷特征显著），全年净外送电量 1,925 亿千瓦时稳居全国第二。2026年10月云南规上工业增加值同比增长 +1.9%，省内绿色铝产能维持高负荷运行；"
                        "由于云南工业以24小时连续电解槽和矿热炉为主，日负荷率常年保持在 88%—92% 以上，季节性气候对省内负荷波动影响小于电源侧丰枯来水冲击。"
                    ),
                },
                {
                    "heading": "二、来水蓄能、煤气量价与现货电价表现",
                    "body": (
                        f"主力流域秋汛明显偏弱：2026年9—10月澜沧江景洪控制区降水距平分别为 -52.2% 与 {lancang_anom:+.1f}%，金沙江下游攀枝花区降水距平分别为 -64.1% 与 {jinsha_anom:+.1f}%，出汛偏早。"
                        f"10月全省规上发电量 {a['genOct']['云南']['total']} 亿千瓦时（同比 -0.7%），其中水电 {a['genOct']['云南']['hydro']} 亿千瓦时；值得肯定的是，“十四五”大规模投产的新能源发挥了关键枯期补水作用，10月云南风电与光伏合计发电达 {a['genOct']['云南']['windSolar']} 亿千瓦时（占全省发电 21.9%），火电开机顶峰发电 {a['genOct']['云南']['coal']} 亿千瓦时，使全省总发电在特枯来水下基本稳住上年同期水平。"
                    ),
                },
                {
                    "heading": "三、迎峰度冬供需松紧度判断与高峰主要矛盾",
                    "body": (
                        "2026年12月至2027年5月汛前是云南全年电量平衡最吃紧的枯水保供窗口（呈典型“电量紧于电力、枯末紧于初冬”特征）。主要矛盾在于：① 小湾、糯扎渡及金沙江中下游梯级水库需严控日均出库流量，防止2027年4—5月汛前死水位触底；"
                        "② 省内火电装机占比仅约一成，全部统调煤电机组需保持高利用小时长周期顶峰运行，电煤长协履约与场存煤天数必须全额兜底；③ 高原光伏午间大发与傍晚陡降要求水电从“电量主力”转向“日内顶峰调峰主力”。"
                    ),
                },
                {
                    "heading": "四、未来 2—4 个季度走势预判与保供跟踪要点",
                    "body": (
                        "预计今冬明春云南将严格按水风光火联合优化调度控制外送与省内电量平衡节奏，依托新建投产光伏、新型储能及南方区域跨省现货市场在枯末4—5月适时组织临时反向互济或错峰检修；须每周跟踪澜沧江与金沙江控制站梯级蓄能同比增减及省内统调火电电煤库存。"
                    ),
                },
            ],
            "kgEntities": ["REG-CN-YN", "BASIN-LANCANG", "BASIN-JINSHA", "IND-NONFERROUS"],
            "linkedRoutes": [
                {"label": "云南“十四五/十五五”规划台账核查", "href": "#policy/cn-plans"},
                {"label": "澜沧江·金沙江流域月度降水监测", "href": "#supply/weather"},
            ],
            "sources": [
                {"title": "《云南省2025年国民经济和社会发展统计公报》", "url": "https://www.ynrd.gov.cn/html/2026/szyw2025_0401/4045337.html?show=2025new"},
                {"title": "国家能源局《关于加快推动流域水风光一体化发展的指导意见》", "url": "https://www.nea.gov.cn/20261118/86aabd24d92d4eeb93dafb535f819650/c.html"},
            ],
        },
        {
            "id": "ST-GZ-06",
            "order": 6,
            "track": "domestic",
            "groupTag": "南方五省区分省专报",
            "regionRole": "水火互济送端与东数西算算力高增区",
            "updateCadence": "月度及迎峰关键期周度刷新",
            "seasonPhase": "2026—2027年迎峰度冬防冰保供期",
            "updatedDate": "2026-12-10",
            "tightnessLevel": "总体平衡·严寒凝冻期晚峰采暖偏紧",
            "tightnessTone": "tight-watch",
            "title": "贵州短期电力供需形势与高寒防冰及煤电兜底保供专报",
            "coreContradiction": "工业与贵安算力集群高增（10月规上工业+9.5%）叠加冬季湿冷凝冻天气下“居民采暖负荷跃升 + 风光覆冰受阻”的尖峰顶峰考验",
            "keyMetrics": [
                {"label": "10月规上工业增加值", "value": "+9.5%", "sub": "算力集群·磷煤化工·电池材料领跑"},
                {"label": "10月贵州规上发电量", "value": f"{a['genOct']['贵州']['total']} 亿度", "sub": f"煤电 {a['genOct']['贵州']['coal']}亿 · 水电 {a['genOct']['贵州']['hydro']}亿"},
                {"label": "乌江流域10月降水距平", "value": f"{wujiang_anom:+.1f}%", "sub": f"降水 {wujiang_mm}mm · 水库蓄能优于滇桂"},
                {"label": "年度市场化交易电量", "value": "首破 1,000 亿度", "sub": "实现中长期与现货交易周期全覆盖"},
            ],
            "sections": [
                {
                    "heading": "一、近期发用电实绩与气温春节还原增速",
                    "body": (
                        "贵州电力消费增速稳居南方区域与全国第一方阵：2025年全社会用电量 2,048.71 亿千瓦时（同比 +7.72%）；2026年下半年以来工业增长势头强劲，10月全省规模以上工业增加值同比增长 +9.5%（8月 +7.4%、9月 +9.9%），贵安新区“东数西算”大型算力集群、新能源动力电池正极材料与现代磷煤化工构成全天候高负荷增长极。2026年12月上旬贵州电力市场化交易电量历史性首次突破 1,000 亿千瓦时。"
                    ),
                },
                {
                    "heading": "二、来水蓄能、煤气量价与现货电价表现",
                    "body": (
                        f"水文蓄能条件明显好于滇桂：2026年10月乌江流域（构皮滩/遵义控制区）录得降水 {wujiang_mm} 毫米（较常年偏多 {wujiang_anom:+.1f}%，11月继续偏多 +44.2%），梯级水库入冬蓄满率良好。"
                        f"10月贵州规上总发电量 {a['genOct']['贵州']['total']} 亿千瓦时，其中煤电主力发电 {a['genOct']['贵州']['coal']} 亿千瓦时（占 67.4%）、水电 {a['genOct']['贵州']['hydro']} 亿千瓦时、风光 {a['genOct']['贵州']['windSolar']} 亿千瓦时；省内10月原煤产量保持稳定，电煤长协兑现支撑统调火电入冬存煤处于安全区间。"
                    ),
                },
                {
                    "heading": "三、迎峰度冬供需松紧度判断与高峰主要矛盾",
                    "body": (
                        "不同于沿海省份夏峰高于冬峰，贵州属于典型的“冬峰夏峰双高、严冬采暖弹性极大”电网（据站内表1，贵州冬季最高负荷中采暖负荷占比达 25%—32%）。迎峰度冬核心矛盾集中在1—2月强冷空气静止锋引发的低温雨雪凝冻天气："
                        "一旦持续冻雨出现，城乡居民分散式电取暖负荷将在晚峰集中爆发，而高海拔山地风电易因叶片覆冰停运或大幅降出力、光伏因阴雨寡照出力趋零，系统晚峰保供完全仰仗统调煤电满出力与乌江梯级水电短时顶峰，并需做好融冰装置投运准备。"
                    ),
                },
                {
                    "heading": "四、未来 2—4 个季度走势预判与保供跟踪要点",
                    "body": (
                        "预计今冬贵州在常态气温下可保持自平衡并按计划履行黔电送粤协议，极端凝冻周可通过区域现货灵活调整外送曲线优先保省内民生采暖；2027年随着贵安智算中心新机架持续上架投运，全省基础负荷率将进一步抬升，需加快推进盘江、毕节等地支撑性清洁煤电与新型储能项目按期并网。"
                    ),
                },
            ],
            "kgEntities": ["REG-CN-GZ", "BASIN-WUJIANG", "TECH-AIDC"],
            "linkedRoutes": [
                {"label": "表1 贵州冬季采暖负荷占比与弹性", "href": "#knowledge/tables"},
                {"label": "粤琼黔分行业月度用电拉动工具", "href": "#tools/econ"},
            ],
            "sources": [
                {"title": "国家统计局分省工业与能源生产月报", "url": "https://data.stats.gov.cn/"},
                {"title": "国家能源局全国能源电力保供与市场建设动态", "url": "https://www.nea.gov.cn/"},
            ],
        },
        {
            "id": "ST-HN-07",
            "order": 7,
            "track": "domestic",
            "groupTag": "南方五省区分省专报",
            "regionRole": "自贸港封关运作高增长岛屿型电网",
            "updateCadence": "月度及迎峰关键期周度刷新",
            "seasonPhase": "2026—2027年冬春避寒旅游旺季与高温衔接",
            "updatedDate": "2026-12-10",
            "tightnessLevel": "总体充裕平衡·聚焦核气海风协同与晚峰充电",
            "tightnessTone": "balanced",
            "title": "海南短期电力供需形势与自贸港封关冬春旺季保供专报",
            "coreContradiction": "自贸港封关运作带动三产商业文旅与高渗透率电动汽车充换电两位数高增（10月全社会用电+11.11%），晚峰充电与商业照明叠加",
            "keyMetrics": [
                {"label": "10月海南全社会用电", "value": "51.11 亿度", "sub": "同比 +11.11%（2—10月合计 455.06亿）"},
                {"label": "10月海南规上发电量", "value": f"{a['genOct']['海南']['total']} 亿度", "sub": f"同比 +{a['genOct']['海南']['yoyPct']}% · 清洁占比近半"},
                {"label": "三产与居民电量权重", "value": "57.85%", "sub": "全国最高服务消费型负荷结构之一"},
                {"label": "10月工业用电实绩", "value": "16.41 亿度", "sub": "同比 +0.67% · 石化检修与制造平稳"},
            ],
            "sections": [
                {
                    "heading": "一、近期发用电实绩与气温春节还原增速",
                    "body": (
                        "海南自由贸易港启动全岛封关运作后现代服务业与新兴消费用电持续领跑全国：继2026年上半年全社会用电高增 +12.5%（全国第二）后，10月当月全社会用电量达 51.11 亿千瓦时，同比大幅增长 +11.11%（2—10月当月用电合计 455.06 亿千瓦时）。"
                        "分结构看，10月海南工业用电 16.41 亿千瓦时（同比 +0.67%，受临港石化装置例行检修致规上工业增加值阶段性波动影响），用电增量主要由第三产业（免税商贸、酒店文旅、数字经济）与新能源汽车充换电拉动。"
                    ),
                },
                {
                    "heading": "二、来水蓄能、煤气量价与电源出力表现",
                    "body": (
                        f"电源供给充裕且清洁化程度高：2026年10月海南规上总发电量 {a['genOct']['海南']['total']} 亿千瓦时，同比增长 +{a['genOct']['海南']['yoyPct']}%，与用电增速同步匹配；其中昌江核电保持满功率基荷运行，风光发电 {a['genOct']['海南']['windSolar']} 亿千瓦时，煤电 {a['genOct']['海南']['coal']} 亿千瓦时，配合气电调峰与500千伏跨海联网双回电缆联络支援，省内发受电平衡稳健。"
                    ),
                },
                {
                    "heading": "三、迎峰度冬/度春供需松紧度判断与高峰主要矛盾",
                    "body": (
                        "冬季（12月至次年2月）海南无采暖负荷且空调降温需求回落，总负荷处于全年舒适区间，供需总体充裕平衡。阶段性运行重点在于春节黄金周“候鸟人群”与自驾进岛高峰：海南新能源汽车渗透率居全国第一梯队，春节期间高速服务区、景区与海口三亚城区晚峰（19:00—22:30）超快充负荷高度集中，需做好配网台区与充换电站有序充电分时引导。"
                    ),
                },
                {
                    "heading": "四、未来 2—4 个季度走势预判与保供跟踪要点",
                    "body": (
                        "需要注意海南入夏极早——每年4—5月全岛即率先进入高温高湿迎峰度夏状态（2026年7月用电已达 53.79 亿千瓦时），需在2027年一季度提前完成统调煤机、气机春检消缺，并跟踪昌江核电二期/小堆及海上风电新机组投产并网进度（可调用 `#tools/forecast` 查看海南未来12个月滚动预测及小基数省份误差区间说明）。"
                    ),
                },
            ],
            "kgEntities": ["REG-CN-HN", "TECH-EV-CHARGING", "TECH-NUCLEAR"],
            "linkedRoutes": [
                {"label": "粤琼未来12个月用电滚动推算", "href": "#tools/forecast"},
                {"label": "海南“十四五/十五五”规划对标台账", "href": "#policy/cn-plans"},
            ],
            "sources": [
                {"title": "国家能源局上半年分省用电增速通报（海南+12.5%）", "url": "https://www.nea.gov.cn/20260730/dfc95991857e48379d1c2493dedf5b0a/c.html"},
                {"title": "中华人民共和国2025年国民经济和社会发展统计公报（海南封关运作）", "url": "https://www.stats.gov.cn/sj/zxfb/202602/t20260228_1962662.html"},
            ],
        },
        {
            "id": "ST-EC-08",
            "order": 8,
            "track": "domestic",
            "groupTag": "受端 vs 送端独立对比专报",
            "regionRole": "高密度核心受端电网（与西北送端独立成篇）",
            "updateCadence": "月度及迎峰关键期周度刷新",
            "seasonPhase": "2026—2027年迎峰度冬晚峰顶峰保供期",
            "updatedDate": "2026-12-10",
            "tightnessLevel": "总体平衡·寒潮晚峰外来电与本地顶峰偏紧",
            "tightnessTone": "tight-watch",
            "title": "华东受端代表（沪苏浙皖闽）外来电落地与晚峰顶峰保供独立专报",
            "coreContradiction": "高受电依赖（沪浙苏净受入逾4,717亿度）遇上西南枯水直流减送、高比例表后屋顶光伏傍晚归零引发的3小时陡峭爬坡及进口LNG顶峰成本约束",
            "keyMetrics": [
                {"label": "华东五省市用电总盘", "value": f"{ec5_dem25:,.1f} 亿度", "sub": "2025实绩 · 占全国近四分之一（24.6%）"},
                {"label": "沪浙苏年度净受入电量", "value": f"{ec5_net_imp25:,.1f} 亿度", "sub": "上海自给率 50.3% · 浙江 73.4% · 江苏 80.4%"},
                {"label": "西北—华东两级绿电联交", "value": "62 亿千瓦时", "sub": "2026年12月首笔跨区两级绿电联合交易落地"},
                {"label": "10月苏浙规上风光发电", "value": f"{round(a['genOct']['江苏']['windSolar'] + a['genOct']['浙江']['windSolar'], 1)} 亿度", "sub": "不含庞大表后工商业屋顶分布式自发自用"},
            ],
            "sections": [
                {
                    "heading": "一、近期发用电实绩与表后分布式遮蔽还原",
                    "body": (
                        f"华东五省市（上海、江苏、浙江、安徽、福建）是我国负荷密度最高、先进制造业最密集的核心受端电网，2025年全社会用电量合计达 {ec5_dem25:,.1f} 亿千瓦时（其中江苏 8,895.4 亿居全国第二、浙江 7,266.5 亿居第四、安徽 3,736.3 亿、福建 3,547.0 亿、上海 2,088.9 亿）。"
                        "2026年1—10月长三角集成电路（全国 +23.0%）、新能源汽车（安徽居首）、工业机器人（+32.3%）与杭州/上海智算中心用电持续高速增长；但10月苏（-5.0%）、浙（-7.1%）、皖（-4.6%）、沪（-1.5%）本地统计局规上发电量普遍同比回落，主因一方面上年10月华东罕见高温高基数消退，另一方面江苏、浙江作为全国分布式光伏大省，庞大的表后屋顶光伏自发自用与跨区外来绿电替代了本地煤电发电量。"
                    ),
                },
                {
                    "heading": "二、跨区外来电落地、煤气成本与跨区绿电交易表现",
                    "body": (
                        f"外来电结构进入冬春切换：华东受端高度依赖跨区特高压直流群（沪浙苏三省市年度净受入电量高达 {ec5_net_imp25:,.1f} 亿千瓦时，上海近半电量、浙江约四分之一电量仰仗区外受入）。入冬后，四川、西南水电直流（复奉、锦苏、宾金、白鹤滩—江苏/浙江）随金沙江转枯转入枯期低功率运行模式，外来电增量主力切换至陕北/山西/准东/灵绍等“三北”煤电风光打捆直流；"
                        "2026年12月上旬，西北与华东成功落地首笔跨区两级绿电联合交易（成交绿电 62 亿千瓦时），有效拓宽了受端迎峰保供与外向型企业绿电履约通道。沿海电煤库存保持充裕，但进口现货 LNG 高价对苏浙沪庞大燃气调峰机组的长时段开机经济性构成制约。"
                    ),
                },
                {
                    "heading": "三、迎峰度冬供需松紧度判断与受端特有高峰矛盾",
                    "body": (
                        "与西北送端主要忧虑“午间消纳受阻与供热调峰刚性”截然不同，华东受端迎峰度冬的核心矛盾高度聚焦于“寒潮极值日晚峰（17:30—20:30）有效顶峰功率缺口”："
                        "① 长三角无集中供暖，寒潮湿冷天气下空调与热泵分户电采暖负荷同时率极高（据表1上海、江苏、浙江、安徽冬季采暖负荷占冬峰达 22%—30%）；② 江苏、浙江数千万千瓦分布式光伏在午间将统调负荷压出“鸭子曲线”深谷，但17:00日落后出力迅速归零，叠加晚峰采暖与商业充电开启，3小时净负荷爬坡幅度高达数千万千瓦；③ 此时西北送端自身亦处晚峰无光期，跨区直流晚峰支援上限受送端配套煤电与储能顶峰能力硬约束。"
                    ),
                },
                {
                    "heading": "四、未来 2—4 个季度走势预判与保供跟踪要点",
                    "body": (
                        "预计2026—2027年迎峰度冬期间华东电网常态下供需平衡，遭遇强寒潮连续阴雨雪过程时沪苏浙皖晚峰局部偏紧，可通过省间现货受电、抽水蓄能（华东抽蓄集群满发顶峰）、海上风电、燃气机组尖峰顶峰及工业需求响应/虚拟电厂平抑；"
                        "2027年迎峰度夏前需重点跟踪受端支撑性煤电、沿海核电、新型独立储能及甘浙等新建特高压直流工程进度。"
                    ),
                },
            ],
            "kgEntities": ["REG-CN-JS", "REG-CN-ZJ", "REG-CN-SH", "REG-CN-AH", "MECH-SPOT-INTERPROV"],
            "linkedRoutes": [
                {"label": "8760h晚峰3小时爬坡与尖峰50h校核", "href": "#tools/load-balance"},
                {"label": "对比：华北/西北送端独立保供专报", "href": "#short-term/ST-NW-09"},
                {"label": "分布式光伏大省表后电量口径提示", "href": "#econ"},
            ],
            "sources": [
                {"title": "国家能源局《2026年1-10月份全社会用电量同比增长3.7%》", "url": "https://www.nea.gov.cn/20261123/c7b24ed8e9f84139bfdb5dc4a37325e2/c.html"},
                {"title": "国家发改委《电网公平开放监管办法》", "url": "https://www.ndrc.gov.cn/xxgk/zcfb/fzggwl/202612/t20261204_1409265.html"},
            ],
        },
        {
            "id": "ST-NW-09",
            "order": 9,
            "track": "domestic",
            "groupTag": "受端 vs 送端独立对比专报",
            "regionRole": "大型风光火基地核心送端（与华东受端独立成篇）",
            "updateCadence": "月度及迎峰关键期周度刷新",
            "seasonPhase": "2026—2027年供暖季外送与新能源消纳协同",
            "updatedDate": "2026-12-10",
            "tightnessLevel": "电量充裕·午间消纳受阻与极寒晚峰外送双紧",
            "tightnessTone": "tight-watch",
            "title": "华北/西北送端代表（蒙晋陕甘青宁新）跨区外送、供热调峰与新能源消纳独立专报",
            "coreContradiction": "供热期热电联产“以热定电”最小出力刚性抬升挤压午间风光消纳空间，与极寒无风晚峰“保跨区直流刚性外送 + 保本地高载能算力基荷”的双重约束",
            "keyMetrics": [
                {"label": "七省区年度净外送电量", "value": f"{nw7_net_exp25:,.1f} 亿度", "sub": "蒙3,251亿(第1)·晋1,504亿·疆1,340亿·宁1,010亿"},
                {"label": "七省区10月规上风光发电", "value": f"{nw7_ws_oct:,.1f} 亿度", "sub": f"仅内蒙古单月风光即达 {a['genOct']['内蒙古']['windSolar']} 亿度"},
                {"label": "10月新/宁/青发电同比", "value": "+10% / +15% / +21%", "sub": "沙戈荒大基地与陇东/哈重特高压投运拉动"},
                {"label": "青海/宁夏清洁与绿电特征", "value": "88.1% / 87.6%", "sub": "青海清洁发电占比 · 宁夏中卫算力绿电占比"},
            ],
            "sections": [
                {
                    "heading": "一、近期发用电实绩与基地型负荷特征",
                    "body": (
                        f"华北与西北七大核心送端省区（内蒙古、山西、陕西、甘肃、青海、宁夏、新疆）是我国煤炭生产与“沙戈荒”大型风电光伏基地主战场，2025年七省区合计净外送电量高达 {nw7_net_exp25:,.1f} 亿千瓦时（内蒙古净外送 3,251 亿度连续21年全国第一，山西 1,504 亿度、新疆 1,340 亿度、宁夏 1,010 亿度）。"
                        "本地用电方面，硅基新材料、电解铝、现代煤化工及八大算力枢纽西部节点（内蒙古和林格尔、宁夏中卫、甘肃庆阳）形成高负荷率连续基荷（内蒙古、宁夏、青海人均用电量达 1.8 万—2.3 万千瓦时）；需注意内蒙古、新疆同属燃煤自备电厂大省，园区源网荷储与绿电直连比例快速提升。"
                    ),
                },
                {
                    "heading": "二、跨区特高压外送、供热煤电与风光出力表现",
                    "body": (
                        f"随陇东—山东、哈密—重庆等新建特高压直流投产放量，2026年10月西北送端发电延续高增：新疆当月规上发电 {a['genOct']['新疆']['total']} 亿千瓦时（+10.1%）、宁夏 {a['genOct']['宁夏']['total']} 亿千瓦时（+15.0%）、青海 {a['genOct']['青海']['total']} 亿千瓦时（+20.9%）、陕西 {a['genOct']['陕西']['total']} 亿千瓦时（+3.3%）、内蒙古 {a['genOct']['内蒙古']['total']} 亿千瓦时（+2.1%）。"
                        f"尤为突出的是，10月七省区规上风电与光伏单月发电合计已达 {nw7_ws_oct:,.1f} 亿千瓦时（其中内蒙古风光 {a['genOct']['内蒙古']['windSolar']} 亿度占全区总发电 41.7%、新疆风光 {a['genOct']['新疆']['windSolar']} 亿度、山西风光 {a['genOct']['山西']['windSolar']} 亿度、甘肃风光 {a['genOct']['甘肃']['windSolar']} 亿度）。现货市场在蒙西、山西、甘肃、陕西已全面发挥价格引导作用，午间大风强光时段现货地板价/零电价常态化出现。"
                    ),
                },
                {
                    "heading": "三、迎峰度冬供需松紧度判断与送端特有高峰矛盾",
                    "body": (
                        "华北/西北送端迎峰度冬的核心矛盾与华东受端形成鲜明镜像，呈现“日内冰火两重天”：① 午间（11:00—15:00）消纳与调峰受阻矛盾：进入长达5个月的北方集中供暖期后，大容量热电联产燃煤机组受民生供热刚性约束（“以热定电”），最小技术出力普遍抬升至 55%—65% 以上，叠加外送直流通道午间曲线固定及跨省输电断面极限，沙戈荒光伏大发时段系统下调峰裕度吃紧，局部面临弃风弃光压力；"
                        "② 极寒静稳晚峰（18:00—21:00）保外送与保本地平衡矛盾：当强寒潮伴随静稳无风（或大风超切出风速脱网）及沙尘覆雪时，风光出力骤降、青海黄河上游水电亦处冬季封冻控泄期，送端支撑性煤电既要顶满跨区特高压送华东/华北/华中晚峰曲线，又要保障本地供暖与连续工业基荷，高比例新能源省区（青海、甘肃、蒙西）晚峰备用趋紧。"
                    ),
                },
                {
                    "heading": "四、未来 2—4 个季度走势预判与保供跟踪要点",
                    "body": (
                        "破局关键在于“供热机组热电解耦改造（配置储热罐/电锅炉）+ 跨区直流日内曲线柔性调整 + 两级现货与跨区绿电联合交易（如12月刚落地的西北—华东62亿度绿电交易）+ 构网型新型储能晚峰顶峰”。"
                        "预计2027年春秋季（3—5月、9—10月非供暖大风季）西北新能源消纳率依然承压，须持续跟踪《“十五五”新型储能实施方案》落地、煤电灵活性改造深度及新建外送通道配套电源同步投产节奏。"
                    ),
                },
            ],
            "kgEntities": ["REG-CN-NM", "REG-CN-SX", "REG-CN-XJ", "REG-CN-GS", "REG-CN-NX"],
            "linkedRoutes": [
                {"label": "对比：华东受端外来电与晚峰独立专报", "href": "#short-term/ST-EC-08"},
                {"label": "省间电力现货市场机制详解卡", "href": "#knowledge/mechanisms"},
                {"label": "国内19套五年规划送受端目标对标", "href": "#policy/cn-plans"},
            ],
            "sources": [
                {"title": "国家能源局西北监管局《西北电网发受电与跨区外送运行通报》", "url": "https://xbj.nea.gov.cn/dtyw/hyxx/202601/t20260130_295189.html"},
                {"title": "国家发改委、国家能源局《“十五五”新型储能实施方案》", "url": "https://www.ndrc.gov.cn/xxgk/zcfb/tz/202611/t20261113_1408810.html"},
            ],
        },
        {
            "id": "ST-INTL-10",
            "order": 10,
            "track": "international_quarterly",
            "groupTag": "国际重点电网季度跟踪",
            "regionRole": "北美（PJM/ERCOT/CAISO）与欧洲（ENTSO-E/德法英）电网",
            "updateCadence": "季度定期更新（贴合欧美官方统计 1—2 个月发布滞后）",
            "seasonPhase": "2026年第四季度（北半球 2026/2027 冬季充裕度评估期）",
            "updatedDate": "2026-12-10",
            "tightnessLevel": "北美算力走廊冬峰趋紧·欧洲警惕无风严寒与气价",
            "tightnessTone": "tight-watch",
            "title": "欧美重点电网季度供需与冬季充裕度跟踪专报（2026年四季度）",
            "coreContradiction": "北美 AI 数据中心刚性扩负荷与传统煤电退役压缩极寒风暴备用率；欧洲 TTF 气价高位（28.4美元/MMBtu）下应对冬季“无风无光暗风期（Dunkelflaute）”",
            "keyMetrics": [
                {"label": "美国最新月度用电", "value": f"{a['global']['USA']['demandTWh']} TWh", "sub": "2026-10（+0.9%）· 8—9月均超 +7.2%"},
                {"label": "EIA 2026/2027全美预测", "value": "4.311 / 4.368", "sub": "万亿千瓦时 · 连续两年创历史新高"},
                {"label": "欧盟27国11月用电", "value": f"{a['global']['EU']['demandTWh']} TWh", "sub": f"2026-11（+{a['global']['EU']['yoyPct']}%）· 德国 +10.29%"},
                {"label": "欧美气价分化（TTF/HH）", "value": f"{ttf_val} / {hh_val}", "sub": "美元/MMBtu（2026-11 · 欧气约为美气9.4倍）"},
            ],
            "sections": [
                {
                    "heading": "一、近期季度/月度发用电实绩与负荷实测特征",
                    "body": (
                        f"北美电力需求进入近二十年最快扩张周期：据站内 Ember 月度库与 EIA 2026年12月8日《短期能源展望（STEO）》，美国2026年8月、9月用电量分别高达 461.45 TWh（+7.24%）和 405.17 TWh（+7.37%），10月温和秋季录得 {a['global']['USA']['demandTWh']} TWh（+{a['global']['USA']['yoyPct']}%）；EIA 预计美国电力消费由2025年 4.216 万亿千瓦时增至2026年 4.311 万亿千瓦时（+2.3%）、2027年 4.368 万亿千瓦时。"
                        f"站内8760h逐时负荷库实测显示，2026年夏峰 PJM 达 162.65 GW、得州 ERCOT 达 91.08 GW（再创历史极值）、加州 CAISO 达 49.96 GW，而北弗吉尼亚算力走廊 PJM-DOM 年最高负荷（25.41 GW）已出现在冬季2月寒潮期！"
                        f"欧洲需求温和复苏：欧盟27国2026年11月用电量回升至 {a['global']['EU']['demandTWh']} TWh（同比 +{a['global']['EU']['yoyPct']}%），其中德国11月 {a['global']['DEU']['demandTWh']} TWh（+{a['global']['DEU']['yoyPct']}%）、法国11月 {a['global']['FRA']['demandTWh']} TWh（+{a['global']['FRA']['yoyPct']}%）、英国10月 {a['global']['GBR']['demandTWh']} TWh（+{a['global']['GBR']['yoyPct']}%）。"
                    ),
                },
                {
                    "heading": "二、水核风光出力、欧美天然气价差与批发市场电价",
                    "body": (
                        f"跨大西洋燃料成本保持近10倍悬殊剪刀差：2026年11月美国 Henry Hub 天然气现货均价仅 {hh_val} 美元/百万英热单位（干气产量创历史新高支撑廉价气电充当全美超四成发电主力），而受中东航道风险与欧洲入冬采暖抽库影响，欧洲 TTF 基准气价高达 {ttf_val} 美元/百万英热单位、布伦特原油 {brent_val} 美元/桶。"
                        "欧洲电源侧，法国核电机组可用率维持高位稳定对冲了部分气价压力，但11月以来西北欧多次经历高压静稳“暗风期（Dunkelflaute，风电与光伏出力同时低于装机的 5%—8%）”，导致德国、英国日前现货电价在无风晚峰频繁飙升，燃煤与燃气备调机组被迫高强度顶峰。"
                    ),
                },
                {
                    "heading": "三、2026/2027冬季充裕度判断与欧美电网核心矛盾",
                    "body": (
                        "对照 NERC《冬季可靠性评估》与 ENTSO-E《欧洲冬季充裕度展望》框架：① 北美电网核心风险在于“极寒风暴（Winter Storm）下的气电联动脆弱性”——在 PJM、ERCOT 与 MISO，AI 数据中心以接近 90% 的高负荷率抬高全年基荷，而存量煤电持续退役，一旦遭遇类似极地涡旋南下引发井口冻堵（Freeze-offs）与电采暖激增同时发生，非坚挺供气合同气电机组存在燃料中断降出力风险；"
                        "② 欧洲电网总体装机裕度可覆盖常态冬季（法国 RTE 2026冬峰实测 90.24 GW、德国 SMARD 78.37 GW、瑞典 SVK 12月8日刚刷出 25.73 GW 冬峰），核心脆弱点在于连续两周严寒无风叠加跨国联络线阻塞时的储气库快速消耗与工业高电价抑制。"
                    ),
                },
                {
                    "heading": "四、未来 2—4 个季度（2027全年）走势预判与对标启示",
                    "body": (
                        "预计2027年美国数据中心并网排队与大型科技企业重启核电/长协气电锁电将继续推高 PJM 容量市场拍卖清算价；欧洲将在高气价倒逼下加快跨国互联电网与容量机制改革。"
                        "对我国电力供需规划的直接镜鉴：高比例新能源叠加算力基荷高增后，冬季极寒静稳无光晚峰的“可调度确定性容量与燃料供应链抗寒韧性”必须保留充足安全垫。"
                    ),
                },
            ],
            "kgEntities": ["REG-USA", "REG-EU", "FUEL-GAS-TTF", "TECH-AIDC"],
            "linkedRoutes": [
                {"label": "18个国际电网2025—2026逐时负荷曲线", "href": "#load"},
                {"label": "全球数据中心与空调热泵实测曲线", "href": "#load/dc"},
                {"label": "国外42份能源电力战略规划库", "href": "#policy/intl-plans"},
            ],
            "sources": [
                {"title": "U.S. EIA Short-Term Energy Outlook (STEO, Dec 2026)", "url": "https://www.eia.gov/outlooks/steo/"},
                {"title": "ENTSO-E Winter Outlook & Transparency Platform", "url": "https://www.entsoe.eu/outlooks/seasonal/"},
                {"title": "Ember Global Electricity Monthly Data", "url": "https://ember-energy.org/data/electricity-data-explorer/"},
            ],
        },
        {
            "id": "ST-INTL-11",
            "order": 11,
            "track": "international_quarterly",
            "groupTag": "国际重点电网季度跟踪",
            "regionRole": "日本（OCCTO/TEPCO）、印度（CEA）及东盟重点电网",
            "updateCadence": "季度定期更新（贴合亚太各国官方公报 1—2 个月滞后）",
            "seasonPhase": "2026年第四季度（东亚迎峰度冬与南亚东南亚旱季衔接期）",
            "updatedDate": "2026-12-10",
            "tightnessLevel": "日本严冬严守3%备用红线·印越马负荷两位数高增",
            "tightnessTone": "tight-watch",
            "title": "日印及东南亚重点电网季度供需跟踪专报（2026年四季度）",
            "coreContradiction": "日本高价进口 LNG（16.66美元/MMBtu）下核电重启与严冬东京/关西备用率保卫战；印度与越马新制造业及算力转移驱动两位数负荷扩张冲击晚峰煤气水供应",
            "keyMetrics": [
                {"label": "日本10月用电 / 东京峰值", "value": f"{a['global']['JPN']['demandTWh']} TWh", "sub": "2026-10（-0.71%）· TEPCO夏峰 56.46 GW"},
                {"label": "印度最新月度用电", "value": f"{a['global']['IND']['demandTWh']} TWh", "sub": f"2026-09（+{a['global']['IND']['yoyPct']}%）· 8月 +12.49%"},
                {"label": "越南 / 马来西亚10月同比", "value": f"+{a['global']['VNM']['yoyPct']}% / +{a['global']['MYS']['yoyPct']}%", "sub": f"越南 {a['global']['VNM']['demandTWh']} TWh · 马来 {a['global']['MYS']['demandTWh']} TWh"},
                {"label": "日本进口 LNG 到岸均价", "value": f"{jkm_val} 美元", "sub": "每百万英热单位（2026-11 · 霍尔木兹溢价）"},
            ],
            "sections": [
                {
                    "heading": "一、近期季度/月度发用电实绩与亚太增长两极分化",
                    "body": (
                        f"亚太电力需求呈现鲜明的“成熟经济体存量博弈 vs 新兴经济体高速工业化与算力化”双轨格局：① 日韩成熟电网方面，日本2026年8—10月用电量分别为 85.17 TWh（-4.0%）、73.51 TWh（-8.69%，受上年残暑高基数影响）和 {a['global']['JPN']['demandTWh']} TWh（{a['global']['JPN']['yoyPct']}%），东京电网（TEPCO）2026年最高实测负荷 56.46 GW，传统高耗能收缩与北海道/九州半导体晶圆厂、东京圈数据中心新建负荷形成结构对冲；"
                        f"② 印度与东盟高增长电网方面，印度2026年7—9月用电量连续保持两位数扩张（8月 184.85 TWh，+12.49%；9月 {a['global']['IND']['demandTWh']} TWh，+{a['global']['IND']['yoyPct']}%）；东盟核心制造与算力枢纽同样强劲，越南10月用电 {a['global']['VNM']['demandTWh']} TWh（同比 +{a['global']['VNM']['yoyPct']}%）、马来西亚10月 {a['global']['MYS']['demandTWh']} TWh（+{a['global']['MYS']['yoyPct']}%）、新加坡8月 {a['global']['SGP']['demandTWh']} TWh（+{a['global']['SGP']['yoyPct']}%）、泰国7月 {a['global']['THA']['demandTWh']} TWh（+{a['global']['THA']['yoyPct']}%）。"
                    ),
                },
                {
                    "heading": "二、燃料供应、旱季水电与区域电力成本表现",
                    "body": (
                        f"中东霍尔木兹航运风险对高度依赖海运化石能源的东亚与东南亚电网冲击最为直接：2026年11月日本 LNG 进口到岸均价升至 {jkm_val} 美元/百万英热单位，澳大利亚高卡动力煤报 146.4 美元/吨。"
                        "日本关西、九州等核电重启比例高的区域批发电价显著低于更依赖火力发电的东京与中部电网；而在越南北部（红河流域水电占比高）与印度电网，进入四季度至次年春季旱季后水电蓄能季节性回落，统调燃煤电厂的国内电煤铁路调运及进口煤/气补库成本直接决定供电稳定性。"
                    ),
                },
                {
                    "heading": "三、冬春季度供需松紧度判断与各国高峰主要矛盾",
                    "body": (
                        "① 日本电网（OCCTO 冬季需给检证）：2027年1—2月严冬晚峰（17:00—19:00）是全年除盛夏外最关键保供节点，十年一遇严寒情景下东京等东日本区域有效备用率虽高于 3% 稳定运行红线，但容错空间有限，极度依赖LNG终端罐存周转与老旧火电不发生计划外非停；"
                        "② 印度与东南亚电网：四季度热浪缓解后短期裕度改善，但马来西亚柔佛—新加坡跨境算力集群（站内已收录实测负荷曲线与532座亚太算力台账）保持全年90%平坦高基荷，而印度与越南即将于2027年3—5月迎来季风前极端干热旱季（Pre-monsoon Heatwave），届时午后光伏虽可顶起白昼空调峰值，但夜间（19:00—23:00）闷热降温全靠煤电、气电与水电顶峰，晚峰缺口风险显著高于日间。"
                    ),
                },
                {
                    "heading": "四、未来 2—4 个季度走势预判与跨国对标关注要点",
                    "body": (
                        "预计2027年印度与越南用电增速将继续维持在 7%—11% 高位，日本在《第七次能源基本计划》框架下加快柏崎刈羽等东部核电机组重启审批及长期脱碳电源拍卖（LTDA）以应对未来十年AI算力与半导体负荷回升；"
                        "后续季度跟踪将重点紧盯2027年一季度末南亚/东南亚季风前高温预警、马来西亚柔佛算力园区接网进度及日本冬季 LNG 库存消耗情况。"
                    ),
                },
            ],
            "kgEntities": ["REG-JPN", "REG-IND", "REG-ASEAN", "FUEL-GAS-LNG"],
            "linkedRoutes": [
                {"label": "新加坡·柔佛数据中心与曼谷空调实测曲线", "href": "#load/hvac"},
                {"label": "全球35个主要经济体月度用电对比", "href": "#demand"},
                {"label": "日韩印与东南亚能源电力战略规划库", "href": "#policy/intl-plans"},
            ],
            "sources": [
                {"title": "日本广域的运营推进机关（OCCTO）电力需给检证报告", "url": "https://www.occto.or.jp/jukyu/"},
                {"title": "印度中央电力局（CEA）Monthly Executive Summary", "url": "https://cea.nic.in/monthly-executive-summary/"},
                {"title": "Ember Global Electricity Monthly Data", "url": "https://ember-energy.org/data/electricity-data-explorer/"},
            ],
        },
    ]


def main() -> None:
    parser = argparse.ArgumentParser(description="Build Batch 5 Short-Term Supply-Demand & Peak Reliability Reports.")
    parser.add_argument("--scope", choices=["all", "domestic", "international"], default="all")
    args = parser.parse_args()

    anchors = _load_live_anchors()
    fresh_reports = build_reports(anchors)

    if args.scope != "all" and OUT_PATH.is_file():
        existing = json.loads(OUT_PATH.read_text(encoding="utf-8")).get("reports", [])
        existing_map = {r["id"]: r for r in existing}
        merged = []
        for r in fresh_reports:
            if args.scope == "domestic" and r["track"] != "domestic" and r["id"] in existing_map:
                merged.append(existing_map[r["id"]])
            elif args.scope == "international" and r["track"] != "international_quarterly" and r["id"] in existing_map:
                merged.append(existing_map[r["id"]])
            else:
                merged.append(r)
        reports = merged
    else:
        reports = fresh_reports

    domestic_cnt = sum(1 for r in reports if r["track"] == "domestic")
    intl_cnt = sum(1 for r in reports if r["track"] == "international_quarterly")

    payload = {
        "schemaVersion": 1,
        "moduleId": "batch5-short-term-reliability-reports",
        "title": "《短期电力供需形势与迎峰保供跟踪专报》（9篇国内高频 + 2篇国际季度）",
        "updatedAt": "2026-12-10",
        "currentSeason": "2026—2027年迎峰度冬保供周期",
        "layeringPrinciple": (
            "与【研究】栏49篇中长期（2030/2035/2060）趋势专论严格分层：本专报聚焦近月实绩、迎峰度夏/度冬松紧度与未来2—4个季度走势；"
            "将主要矛盾截然不同的华东受端（外来电落地与无光晚峰顶峰）与华北/西北送端（跨区直流外送、供热期“以热定电”调峰刚性与午间消纳受阻）独立成篇；"
            "国外电网贴合官方月度数据普遍滞后1—2个月的客观规律，实事求是按季度刷新。"
        ),
        "scopeBoundary": "严守规划前端宏观与区域供需平衡、负荷特性与保供裕度边界，不涉及500/220/110kV输配电网架N-1潮流校核与变电站选址。",
        "stats": {
            "totalReports": len(reports),
            "domesticReports": domestic_cnt,
            "internationalQuarterlyReports": intl_cnt,
        },
        "reports": reports,
    }

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(
        f"[BATCH5-SHORT-TERM-OK] wrote {OUT_PATH.relative_to(ROOT)} | "
        f"total={len(reports)} (domestic={domestic_cnt}, international_quarterly={intl_cnt})"
    )


if __name__ == "__main__":
    main()
