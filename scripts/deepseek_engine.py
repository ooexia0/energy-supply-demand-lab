#!/usr/bin/env python3
"""Unified DeepSeek Max-Thinking & Multi-Round Industry-Briefing Engine.

Aligned strictly with the authentic institutional style and terminology of:
  - 中国电力企业联合会（《全国电力供需形势分析预测报告》）
  - 国网能源研究院（《中国电力供需分析报告》《中国能源电力发展展望》）
  - 电力规划设计总院（《中国电力发展报告》）与南方电网能源发展研究院
"""
from __future__ import annotations

import datetime as dt
import json
import os
import re
import time
from pathlib import Path
from typing import Any, Callable
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
STYLE_PATH = ROOT / "docs" / "writing-style.md"
UA = "Mozilla/5.0 (compatible; Google-Agent; +https://developers.google.com/crawling/docs/crawlers-fetchers/google-agent)"
CONFIG_PATH = ROOT / "data" / "review" / "benchmarks" / "active-deepseek-config.json"

DEFAULT_SCENARIO_CONFIG: dict[str, dict[str, Any]] = {
    "trends": {"model": "deepseek-flash", "rounds": 4, "reasoning_effort": "max"},
    "policy_notes": {"model": "deepseek-v4-pro", "rounds": 4, "reasoning_effort": "max"},
    "daily_digest": {"model": "deepseek-flash", "rounds": 4, "reasoning_effort": "max"},
    "views_collect": {"model": "deepseek-flash", "rounds": 4, "reasoning_effort": "max"},
}

# 1. Empty PR clichés & filler transitions
BANNED_CLICHES: tuple[str, ...] = (
    "赋能", "抓手", "打造", "深耕", "全方位", "多维度",
    "注入强劲动能", "谱写新篇章", "值得注意的是", "值得一提的是",
    "不难看出", "由此可见", "综上所述", "总而言之", "总的来说", "众所周知",
    "显而易见", "蝴蝶效应", "黑天鹅", "灰犀牛", "风暴眼", "主动脉", "按下加速键",
    "重磅", "震撼", "史诗级", "颠覆性", "本文将", "让我们", "下面我们",
)

# 2. Unnatural AI coinages, stiff translationese & software-manual phrasing (strictly forbidden!)
AWKWARD_AI_COINAGES: tuple[str, ...] = (
    "结构极化", "增量结构极化", "部门极化", "总量平台", "形态尖峰化",
    "耦合窗口", "水文耦合窗口", "跨区互济刚性", "互济刚性", "断面刚性", "送受电刚性",
    "三层实证链", "实证链", "外生脉冲", "内生中枢", "ELCC折减", "ELCC衰减",
    "LDC尖峰", "LDC前50", "LMP出清", "Dunkelflaute", "规划前端须把", "单一序列",
)

# 3. Authentic, idiomatic Chinese power-industry vocabulary (modeled on CEC / SGERI / EPPEI / NEA reports)
POWER_DOMAIN_LEXICON: tuple[str, ...] = (
    # Demand & load characteristics
    "全社会用电量", "最大用电负荷", "统调最高负荷", "最大负荷", "平稳较快增长",
    "用电结构", "新旧动能", "传统高载能", "高载能行业", "高技术及装备制造",
    "充换电服务", "互联网数据服务", "算力中心", "数据中心", "现代服务业",
    "迎峰度夏", "迎峰度冬", "夏冬双峰", "峰谷差", "负荷率", "同时率",
    "气温波动", "基数效应", "内生增长", "电力消费弹性",
    # Supply, capacity & system balance
    "发电装机", "非化石能源", "新增装机", "新增发电量", "主力电源",
    "支撑性", "调节性电源", "煤电", "兜底保供", "灵活调节", "深度调峰",
    "有效装机容量", "可靠出力", "置信出力", "利用小时", "来水偏枯", "流域来水",
    "水库蓄能", "新能源消纳", "弃风弃光", "总体平衡", "紧平衡", "高峰时段",
    "供需偏紧", "顶峰保供", "顶峰能力", "备用裕度",
    # Inter-regional & planning
    "西电东送", "跨省跨区", "余缺互济", "错峰互济", "送受端",
    "电量与电力", "分时段平衡", "极端天气", "源网荷储协同", "新型电力系统",
    "终端电气化", "电能替代", "单位GDP能耗", "单位GDP电耗",
    # Market mechanisms & emerging business
    "全国统一电力市场", "中长期交易", "电力现货市场", "分时价格信号", "容量电价",
    "容量补偿", "分时电价", "峰谷价差", "绿电交易", "绿证", "碳排放双控",
    "虚拟电厂", "需求侧响应", "新型储能", "抽水蓄能", "车网互动", "绿电直连",
)

EXECUTIVE_BRIEFING_CHARTER = """【能源电力行业专报写作总则（对标中电联、国网能源院、电规总院专报语态）】
1. 角色与语感定位：你是在中国电力企业联合会（中电联）、国网能源研究院、电力规划设计总院或南方电网能源院工作多年的资深供需研究专家，正在执笔呈送行业主管部门与电网集团领导的《能源电力供需形势与规划研究专报》。行文必须**庄重平实、提炼站位高、框架层次清晰、用词纯正顺口**——要让国内能源电力行业专家一读就觉得是“行内人写的成熟专报”。
2. 提炼站位与首句要求：
   - 每一部分首句直接给出**高层级、符合行业共识话语体系的总体判断**（例如：“我国电力消费保持平稳较快增长，呈现总量稳增、结构优化、新旧动能加快转换的运行态势”“当前全国电力供需总体紧平衡，保供主要矛盾已从传统的年度电量总量不足，转向阶段性、区域性、时段性电力平衡偏紧”）。
   - 提炼主矛盾要站在**宏观经济韧性、产业结构升级、保供安全与绿色转型统筹、源网荷储协同、全国统一电力市场建设**的全局高度，切忌把局部算法名词、公式缩写或过于细碎的技术指标硬塞进首句总判断。
3. 框架组织要求：
   - 严格遵循国内权威专报的成熟论证脉络：**“总体态势定性 → 核心统计指标与同比/阶段变化支撑 → 分产业/分区域/分电源结构剖析 → 阶段性或深层次制约因素 → 规划与政策着力点（可用‘一是……二是……三是……’清晰展开）”**。
4. 遣词造句铁律（必须用纯正国内行业通用词，严禁生造概念词与翻译腔）：
   - ✅ 推荐使用的地道行业表达：全社会用电量、统调最高用电负荷、平稳较快增长、总量稳增、结构优化、新旧动能转换、传统高载能行业用电增速放缓、高技术及装备制造业领跑、充换电服务与算力中心等新业态从“边际增量”成长为“核心增量”、迎峰度夏/迎峰度冬、夏冬双峰特征趋显、最大负荷增速快于用电量增速、系统峰谷差持续拉大、清洁能源从“补充电源”向“主力电源”加速转变、高峰时段有效装机容量（或可靠出力）相对不足、煤电由电量主体向兜底保供与灵活调节电源转型、极端高温寒潮与流域来水偏枯叠加、跨省跨区错峰余缺互济、电量与电力并重、常态与极端天气情景兼顾、源网荷储协同配置、中长期合同压舱与现货市场分时价格信号衔接、容量电价机制、虚拟电厂与需求侧响应。
   - ❌ 严禁出现的生造词、翻译腔与软件说明书腔（出现即不合格）：严禁自造`总量平台`、`增量结构极化`、`结构极化`、`日内形态尖峰化`、`气象—水文耦合窗口`、`跨区互济刚性`、`断面刚性`、`三层实证链`、`外生脉冲`、`内生中枢`、`单一序列`等生僻拗口词；严禁在中文总判断里裸甩`ELCC折减`、`LDC前50小时`、`LMP出清`、`Dunkelflaute`等英文缩写（确需提及国际指标时，一律写自然中文，如“新能源高峰时段可靠出力系数偏低”“尖峰负荷持续时间短但峰值高”“节点电价”）；严禁出现`赋能、抓手、打造、深耕、全方位、多维度、值得注意的是、综上所述、黑天鹅、重磅、史诗级`等空泛套话。
5. 业务职责边界：聚焦宏观能源平衡、电力需求研判、电源结构转型、电力电量平衡与电力市场机制研究；不跨界臆测具体电压等级变电站选址布点、输电断面电磁暂态潮流计算或继电保护整定。"""

TREND_DOMAIN_FRAMEWORKS: dict[str, str] = {
    "energy": """【场景分析要点：能源发展现状与趋势（对标《中国能源电力发展展望》专报口径）】
- 重点分析因素：①一次能源消费总量走势与单位GDP能耗下降态势；②煤炭兜底保障与清洁高效利用、油气增储上产与对外依存安全边界、非化石能源消费比重提升节奏；③一次能源向电力转换的比重提升（发电用能占一次能源比重）；④工业、建筑、交通等终端部门电能替代深度与终端用能电气化率（注意区分中电联口径与国际能源署口径）；⑤石化化工原料用能等非电利用客观规律。
- 结论提炼标准：立足“先立后破、统筹能源安全保障与绿色低碳转型”，清晰界定传统化石能源峰值平台期特征、非化石能源替代主体地位及终端电气化提升路径。""",

    "demand": """【场景分析要点：电力需求发展与负荷特性（对标中电联《全国电力供需形势分析预测报告》口径）】
- 重点分析因素：①全社会用电量（或国际可比发电侧用电需求）增长态势，客观区分气温波动、上年基数、节假日错期等短期扰动因素与宏观经济拉动的内生用电增长韧性；②三次产业及居民生活用电结构演变——传统高载能行业（钢铁、建材、有色、化工）用电进入峰值平台期或增速放缓，高技术及装备制造业、互联网数据服务（算力中心）、充换电服务业等新动能用电快速增长并拉动增量贡献率提升；③负荷特性变化——迎峰度夏、迎峰度冬期间最大负荷屡创新高，夏冬双峰特征凸显，最大负荷增速快于用电量增速，系统日内峰谷差拉大、尖峰负荷持续时间短但峰值高。
- 结论提炼标准：用顺畅地道的行业判断概括“用电总量韧性、产业新旧动能转换、负荷尖峰化与季节双峰特征”，切忌使用“结构极化”“总量平台”“形态尖峰化”等生造词。""",

    "generation": """【场景分析要点：电源建设与供应结构转型（对标电规总院《中国电力发展报告》口径）】
- 重点分析因素：①发电装机总规模跨越与新增装机结构，风电、太阳能发电装机快速增长，清洁能源加速由“补充电源”向“主力电源”演进，新增非化石能源发电量成为满足全社会新增用电量的主体；②装机占比、发电量占比与高峰时段可靠出力之间的结构性差异——新能源出力受天气影响波动较大，在晚峰及极端天气时段有效供应能力弱于传统电源；③煤电功能定位由常规主力发电电源向基础保障性和系统调节性电源转型（利用小时变化、灵活性改造与兜底保供作用），气电顶峰调节、常规水电丰枯特性、核电安全有序发展、抽水蓄能与新型储能协同配置；④局部地区新能源消纳压力与合理利用率边界。
- 结论提炼标准：站在系统安全保供与清洁转型协同的高度，讲清“新能源装机与电量快速增长”同“高峰时段可靠支撑能力与灵活调节资源仍需夯实”之间的辩证关系。""",

    "planning": """【场景分析要点：能源电力中长期规划与供需平衡（对标“十五五”电力规划前期研究专报口径）】
- 重点分析因素：①2025年发展实绩基线与2030年（“十五五”期末）非化石能源占比、新能源装机规模、电网投资与电气化水平等核心规划目标的衔接节奏；②全国及重点区域电力供需形势演变——由传统的年度电量总量短缺，转向阶段性、区域性、时段性电力供需偏紧；③迎峰度夏持续高温、迎峰度冬寒潮冰冻与主要水电流域来水偏枯、风光小发叠加情景下的保供风险应对；④大型风光基地开发、跨省跨区输电通道送受电协同、受端省份支撑性电源建设与配电网承载力提升；⑤能耗双控向碳排放双控全面转型对绿电消费与电源布局的引导。
- 结论提炼标准：高层级提炼规划期统筹发展和安全的核心任务，从电源结构优化、跨省区余缺互济、电网承载与灵活调节能力建设、需求侧资源挖潜等方面提出条理清晰的规划建议。""",

    "industry": """【场景分析要点：宏观经济产业发展与产电关系（对标行业“电力看经济”与结构分析专报口径）】
- 重点分析因素：①宏观经济增长与电力消费弹性系数变化成因（解析为何在产业转型期电力消费增速高于或接近GDP增速）；②经济规模扩张、产业结构优化升级、重点行业单位产值电耗变化三方面对用电增长的拉动与抵消作用；③传统四大高载能行业存量优化与区域布局调整（如向清洁能源富集地区转移），先进制造业（电气机械、计算机通信电子、汽车制造）与数字经济现代服务业对用电增长的支撑引领；④高耗能工业品实物产量与用电走势对照及终端各环节电能替代的拉动效应。
- 结论提炼标准：深入浅出讲透“产业向新向绿升级”与“电力消费弹性阶段性抬升、单位GDP电耗演变”的内在经济逻辑，语言平实严谨。""",

    "forecast": """【场景分析要点：中长期电力需求预测与多机构展望比较（对标中电联、国网能源院、IEA等展望报告）】
- 重点分析因素：①国内外权威机构（中电联、国网能源院、电规总院、IEA、EIA、Ember等）对2026—2030年电力需求总量与年均复合增速的预测区间（保守、基准、高增长情景）；②近年各主要机构连续上调（或欧洲阶段性下调后企稳）中长期用电预测中枢的核心原因——人工智能算力基础设施扩张超预期、新能源汽车与终端电能替代提速、极端高温寒潮天气常态化推升降温采暖用电；③不同预测情景之间的关键边界条件差异（宏观经济增速、高载能达峰节奏、算力能效水平与电气化推进力度）。
- 结论提炼标准：清晰梳理主流机构共识中枢与分歧焦点，指出新形势下完善中长期电力需求预测应重点关注的增量驱动变量与情景设置思路。""",

    "business": """【场景分析要点：电力市场建设与新兴业态发展（对标全国统一电力市场与新业态发展专报口径）】
- 重点分析因素：①中长期交易稳价保供、电力现货市场连续运行（发掘分时价格信号、反映日内供需宽紧变化）与辅助服务市场深化；②煤电、抽水蓄能容量电价机制落地及新型储能成本疏导探索，保障系统可靠容量与调节资源合理收益；③虚拟电厂与需求侧响应资源聚合规模化发展（从试点接入走向市场化常态调用）；④算力中心等增量负荷绿电交易、绿证核发抵扣、多年期绿电购电协议及源网荷储一体化/绿电就近消纳模式探索；⑤独立储能多元收益模式与新能源汽车有序充电、车网互动试点推进。
- 结论提炼标准：准确概括电力体制改革深化与新兴业态从“政策示范引导”迈向“市场机制驱动、常态化商业运营”的进展、体制机制堵点与完善方向。""",
}

PIPELINE_SCENARIO_FRAMEWORKS: dict[str, str] = {
    "policy_notes": """【场景分析要点：国家能源电力政策五维专报研判】
- 五维拆解要求：
  1. 适用与规制主体（targets）：准确列出文件直接规范或赋能的市场主体（如燃煤发电企业、新能源项目业主、电网企业、电力交易机构、售电公司、虚拟电厂运营商、新型储能企业、重点用能单位）；
  2. 关键制度新表述（newExpressions）：提炼文件首次明确或较以往政策实质深化的关键制度表述、量化指标或权责边界，并注明准确条文位置；
  3. 宏观制度定位（macro）：站在构建新型电力系统、推进全国统一电力市场建设或强化能源保供安全的高度，简明点出文件的出台背景与制度定位；
  4. 核心机制与条款拆解（micro）：清晰梳理准入条件、电价形成与成本疏导方式、交易与调度衔接规则、考核监管要求等实操机制；
  5. 对电力供需分析与规划研判的参考意义（supplyDemandImpact & impact）：说明在开展用电需求预测、电源装机与有效供应能力评估、分时段电力电量平衡或市场电价分析时，应重点关注的参数变化或情景设置。
- 原文引语硬红线：每条 highlight 的 quote 必须从政策原文中【一字不差连续复制】（不超过80字，严禁改动字词标点或用省略号拼接）。""",

    "daily_digest": """【场景分析要点：每日能源电力供需动态专报摘编】
- 选材标准：精选国家部委政策发布、重大电力工程全周期节点（特高压与主配网输变电工程、核电、大型水电与水风光基地、抽水蓄能、海上风电、支撑性煤气电及电网侧独立储能的规划纳规、核准批复、开工建设与并网投产，须准确摘录电压等级、装机规模、投资或年送电/发电量）、权威机构发用电与装机量价统计、迎峰度夏/度冬保供与负荷动态、电力现货与容量市场进展、算力与新业态用电及南方五省区重要供需信息；剔除企业宣传软文、股价涨跌与一般人事动态。
- 专报摘编格式：
  1. 标题（不超过30字）：庄重平实的陈述句，直接写清“发布主体/地区 + 核心事实或关键指标变化”；
  2. 摘要（140—250字）：先准确交代核心数据、同比变化与时间口径，再简述主要结构亮点或规则内容，最后用一句平实专业的行业语言点明其对电力供需形势、保供调节或燃料成本的影响。""",

    "views_collect": """【场景分析要点：权威机构、行业两报与专家核心观点摘编】
- 收录标准：只收录政府部门、行业组织（如中电联）、权威规划研究机构（国网能源院、电规总院、水电总院、南网能源院等）、《中国电力报》《中国能源报》评论专栏、国内外知名券商投行与国际能源组织，或实名院士专家对能源电力供需、装机转型、电网投资、算力用电、电力市场与燃料走势作出的明确判断或定量预测。
- 提炼要求：judgement（不超过72字）用庄重、精炼、顺畅的行业专报语言概括其核心结论与关键数据依据；quote 必须从文章正文中【连续逐字原样摘录】，严禁改写或加省略号拼接。""",
}


def load_active_config() -> dict[str, dict[str, Any]]:
    cfg = {k: dict(v) for k, v in DEFAULT_SCENARIO_CONFIG.items()}
    if CONFIG_PATH.is_file():
        try:
            saved = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
            for k, v in (saved.get("scenarios") or {}).items():
                if k in cfg and isinstance(v, dict):
                    cfg[k].update(v)
        except Exception:
            pass
    return cfg


def get_scenario_settings(scenario_group: str, cli_model: str = "", cli_rounds: int = 0) -> tuple[str, int, str]:
    cfg = load_active_config().get(scenario_group, DEFAULT_SCENARIO_CONFIG["trends"])
    env_model = os.environ.get("DEEPSEEK_MODEL", "").strip()
    model = cli_model or env_model or str(cfg.get("model") or "deepseek-flash")
    env_rounds = int(os.environ.get("DEEPSEEK_LOOP_ROUNDS", "0") or 0)
    rounds = cli_rounds or env_rounds or int(cfg.get("rounds") or 4)
    return model, max(1, min(5, rounds)), "max"


def _repair_unescaped_cjk_quotes(s: str) -> str:
    """Replace unescaped inner ASCII double quotes adjacent to CJK/word chars with Chinese quotes."""
    out = []
    in_str = False
    esc = False
    n = len(s)
    for i, ch in enumerate(s):
        if esc:
            out.append(ch)
            esc = False
            continue
        if ch == "\\":
            out.append(ch)
            esc = True
            continue
        if ch == '"':
            if not in_str:
                in_str = True
                out.append(ch)
            else:
                # Look ahead skipping whitespace to see if this quote closes a JSON key or string value
                j = i + 1
                while j < n and s[j] in " \t\r\n":
                    j += 1
                if j >= n or s[j] in ":,}]":
                    in_str = False
                    out.append(ch)
                else:
                    # Inner unescaped quote inside string value! Replace with Chinese quote
                    out.append("”" if (out and out[-1] not in ("“", " ", ":")) else "“")
            continue
        out.append(ch)
    return "".join(out)


def extract_json_object(raw_text: str) -> dict[str, Any]:
    txt = (raw_text or "").strip()
    if txt.startswith("```"):
        txt = re.sub(r"^```(?:json)?\s*", "", txt)
        txt = re.sub(r"\s*```$", "", txt)
    for cand in (txt, re.search(r"\{.*\}", txt, re.S).group(0) if re.search(r"\{.*\}", txt, re.S) else ""):
        if not cand:
            continue
        for attempt_str in (cand, _repair_unescaped_cjk_quotes(cand)):
            try:
                obj = json.loads(attempt_str)
                if isinstance(obj, dict):
                    return obj
            except json.JSONDecodeError:
                pass
    raise ValueError("Model output did not contain a valid JSON object")



BJT = dt.timezone(dt.timedelta(hours=8))


class OffPeakWindowGuardError(RuntimeError):
    """Raised when a scheduled automation task attempts to call DeepSeek during weekday peak hours."""


def get_deepseek_pricing_window(now_utc: dt.datetime | None = None) -> dict[str, Any]:
    """Return DeepSeek API peak/off-peak pricing status under official rules.

    Official DeepSeek API schedule (https://api-docs.deepseek.com/quick_start/pricing/):
      - Peak hours: Monday–Friday 01:00–04:00 UTC (09:00–12:00 BJT) and 06:00–10:00 UTC (14:00–18:00 BJT).
      - Off-peak hours (50% discount): All other hours on weekdays (18:00–09:00 BJT & 12:00–14:00 BJT),
        plus Saturday & Sunday all day (24h).
    """
    ts_utc = (now_utc or dt.datetime.now(dt.timezone.utc)).astimezone(dt.timezone.utc)
    ts_bjt = ts_utc.astimezone(BJT)
    wd = ts_bjt.weekday()  # 0=Mon .. 6=Sun
    hr_min = ts_bjt.hour * 60 + ts_bjt.minute
    is_peak = False
    minutes_until_offpeak = 0
    if wd < 5:
        if 9 * 60 <= hr_min < 12 * 60:
            is_peak = True
            minutes_until_offpeak = 12 * 60 - hr_min
        elif 14 * 60 <= hr_min < 18 * 60:
            is_peak = True
            minutes_until_offpeak = 18 * 60 - hr_min
    return {
        "pricingWindow": "peak" if is_peak else "off_peak",
        "isOffPeak": not is_peak,
        "minutesUntilOffPeak": minutes_until_offpeak,
        "utcIso": ts_utc.isoformat(timespec="seconds"),
        "bjtIso": ts_bjt.isoformat(timespec="seconds"),
    }


def enforce_offpeak_if_required() -> dict[str, Any]:
    """Enforce off-peak execution when DEEPSEEK_ENFORCE_OFFPEAK=1 (set on scheduled GitHub Actions jobs)."""
    win = get_deepseek_pricing_window()
    enforce = os.environ.get("DEEPSEEK_ENFORCE_OFFPEAK", "").strip().lower() in {"1", "true", "yes"}
    if not enforce or win["isOffPeak"]:
        return win
    wait_min = int(win["minutesUntilOffPeak"])
    if 0 < wait_min <= 20:
        wait_sec = wait_min * 60 + 15
        print(
            f"[OFF-PEAK GUARD] Current BJT {win['bjtIso']} is {wait_min} min before off-peak window; "
            f"sleeping {wait_sec}s to enter DeepSeek off-peak pricing...",
            flush=True,
        )
        time.sleep(wait_sec)
        return get_deepseek_pricing_window()
    raise OffPeakWindowGuardError(
        f"Scheduled DeepSeek call blocked during weekday peak pricing window (BJT {win['bjtIso']}; "
        f"{wait_min} min until next off-peak window). Retaining last verified snapshot."
    )


def call_deepseek_max(
    api_key: str,
    model: str,
    messages: list[dict[str, str]],
    base_url: str = "https://api.deepseek.com",
    effort: str = "max",
    max_tokens: int = 65536,
    timeout: int = 260,
) -> tuple[dict[str, Any], dict[str, Any]]:
    """Invoke DeepSeek API with maximum thinking intensity (`reasoning_effort='max'`)."""
    win = enforce_offpeak_if_required()
    url = base_url.rstrip("/") + "/chat/completions"
    body: dict[str, Any] = {
        "model": model,
        "messages": messages,
        "max_tokens": max_tokens,
        "response_format": {"type": "json_object"},
        "thinking": {"type": "enabled"},
        "reasoning_effort": effort,
    }
    last_err = ""
    for attempt in range(3):
        t0 = time.monotonic()
        req = Request(
            url,
            data=json.dumps(body, ensure_ascii=False).encode("utf-8"),
            headers={
                "User-Agent": UA,
                "Content-Type": "application/json",
                "Authorization": f"Bearer {api_key}",
            },
            method="POST",
        )
        try:
            with urlopen(req, timeout=timeout) as resp:
                reply = json.loads(resp.read().decode("utf-8"))
            elapsed = round(time.monotonic() - t0, 2)
            msg = reply["choices"][0]["message"]
            content = msg.get("content") or ""
            reasoning_txt = msg.get("reasoning_content") or msg.get("reasoning") or ""
            parsed = extract_json_object(content)
            usage = reply.get("usage") or {}
            r_toks = (
                (usage.get("completion_tokens_details") or {}).get("reasoning_tokens")
                or usage.get("reasoning_tokens")
                or (len(reasoning_txt) if reasoning_txt else 0)
            )
            telemetry = {
                "model": reply.get("model") or model,
                "requestedModel": model,
                "reasoningEffort": effort,
                "promptTokens": int(usage.get("prompt_tokens") or 0),
                "completionTokens": int(usage.get("completion_tokens") or 0),
                "reasoningTokens": int(r_toks or 0),
                "totalTokens": int(usage.get("total_tokens") or 0),
                "latencySec": elapsed,
                "reasoningChars": len(reasoning_txt),
                "pricingWindow": win["pricingWindow"],
                "calledAtBJT": win["bjtIso"],
            }
            return parsed, telemetry
        except HTTPError as exc:
            detail = exc.read().decode("utf-8", errors="replace")[:360]
            if exc.code in (401, 402, 403):
                raise RuntimeError(f"DeepSeek API auth/quota error ({exc.code}): {detail}") from None
            last_err = f"{model} HTTP {exc.code}: {detail}"
        except (URLError, TimeoutError, ValueError, KeyError, OSError) as exc:
            last_err = f"{model}: {exc}"
        time.sleep(4 * (attempt + 1))
    raise RuntimeError(f"DeepSeek Max-Thinking call failed after 3 attempts: {last_err}")


def audit_briefing_text(
    text_blocks: list[str],
    required_anchors: list[Any] | None = None,
    min_total_chars: int = 0,
    max_total_chars: int = 999999,
    verbatim_quotes: list[tuple[str, str]] | None = None,
) -> dict[str, Any]:
    """Deterministic 45-point industry-briefing auditor aligned with CEC / SGERI / EPPEI standards."""
    non_empty_blocks = [str(b or "").strip() for b in text_blocks if str(b or "").strip()]
    joined = "\n".join(non_empty_blocks)
    total_chars = sum(len(b) for b in non_empty_blocks)

    # 1. Scan banned clichés & awkward AI coinages
    cliches_found = [w for w in BANNED_CLICHES if w in joined]
    coinages_found = [w for w in AWKWARD_AI_COINAGES if w in joined]
    # Also flag bare English acronym jargon in lead sentences
    lead_bare_acronyms = []
    for b in non_empty_blocks:
        s0 = b.split("。")[0]
        found_ac = re.findall(r"\b(?:ELCC|LDC|LMP|CDD|HDD|Dunkelflaute)\b", s0)
        if found_ac:
            lead_bare_acronyms.extend(found_ac)

    # 2. Authentic Chinese industry terminology coverage
    terms_matched = [t for t in POWER_DOMAIN_LEXICON if t in joined]
    unique_terms = len(terms_matched)
    term_density_per_1k = round(unique_terms / max(0.35, total_chars / 1000.0), 2)

    # 3. Anchor & verbatim quote fidelity
    missing_anchors: list[str] = []
    anchor_ratio = 1.0
    if required_anchors:
        hit = 0
        for anc in required_anchors:
            val = anc["value"] if isinstance(anc, dict) else anc
            lbl = anc.get("label", str(val)) if isinstance(anc, dict) else str(val)
            if isinstance(val, (int, float)):
                cands = {
                    f"{val}", f"{val:,.1f}", f"{val:,.2f}", f"{val:,.0f}",
                    f"{val:.1f}", f"{val:.2f}", f"{val:.0f}",
                }
            else:
                cands = {str(val)}
            if any(c in joined for c in cands):
                hit += 1
            else:
                missing_anchors.append(f"{lbl}={val}")
        anchor_ratio = hit / max(1, len(required_anchors))

    quote_ratio = 1.0
    failed_quotes: list[str] = []
    if verbatim_quotes:
        q_hit = 0
        for q_txt, src_plain in verbatim_quotes:
            sq = re.sub(r"[\s\"'`，。；：！？（）“”‘’,.;:!?()]+", "", (q_txt or "").lower())
            st = re.sub(r"[\s\"'`，。；：！？（）“”‘’,.;:!?()]+", "", (src_plain or "").lower())
            if len(sq) >= 8 and sq in st:
                q_hit += 1
            else:
                failed_quotes.append((q_txt or "")[:36])
        quote_ratio = q_hit / max(1, len(verbatim_quotes))

    if required_anchors and verbatim_quotes:
        fidelity_ratio = 0.5 * anchor_ratio + 0.5 * quote_ratio
    elif verbatim_quotes:
        fidelity_ratio = quote_ratio
    else:
        fidelity_ratio = anchor_ratio

    # Calibrated 15-pt Fidelity & Quantitative Attribution Rubric (A-4: expert-benchmark calibration):
    # - 11.5 pts for verbatim anchor/quote accuracy;
    # - 3.5 pts for cross-section quantitative grounding & restraint on unquantified hedging ("大幅/显著/诸多/大量" without nearby figures)
    quant_blocks = sum(1 for b in non_empty_blocks if re.search(r"\d+(?:\.\d+)?\s*(?:%|亿|万|GW|TWh|MW|元|吨|千瓦|百分点|倍)", b))
    quant_block_ratio = quant_blocks / max(1, len(non_empty_blocks))
    unquant_hedges = 0
    for sent in re.split(r"[。！？]", joined):
        if re.search(r"(大幅|显著|明显|诸多|大量|急剧)", sent) and not re.search(r"\d", sent):
            unquant_hedges += 1
    quant_precision_pts = max(0.0, 2.2 * quant_block_ratio + 1.3 * max(0.0, 1.0 - unquant_hedges / 5.0))
    anchor_quote_score = round(min(15.0, 11.5 * fidelity_ratio + quant_precision_pts), 2)

    # 4. Calibrated 12-pt Authentic Terminology & Multi-Facet Coverage (no trivial 18-term ceiling!)
    facet_groups = (
        ("全社会用电量", "最大用电负荷", "统调最高负荷", "用电结构", "新旧动能", "峰谷差", "负荷率", "同时率"),
        ("发电装机", "非化石能源", "主力电源", "兜底保供", "灵活调节", "有效装机容量", "可靠出力", "新能源消纳"),
        ("西电东送", "跨省跨区", "余缺互济", "分时段平衡", "极端天气", "源网荷储协同", "终端电气化"),
        ("全国统一电力市场", "中长期交易", "电力现货市场", "分时价格信号", "容量电价", "绿证", "虚拟电厂"),
    )
    facets_covered = sum(1 for grp in facet_groups if any(w in joined for w in grp))
    if min_total_chars >= 1200:
        term_target_ratio = (
            0.55 * min(1.0, unique_terms / 28.0)
            + 0.25 * min(1.0, term_density_per_1k / 12.5)
            + 0.20 * (facets_covered / 4.0)
        )
    else:
        term_target_ratio = (
            0.60 * min(1.0, unique_terms / 11.0)
            + 0.25 * min(1.0, term_density_per_1k / 14.0)
            + 0.15 * min(1.0, facets_covered / 3.0)
        )
    terminology_score = round(12.0 * min(1.0, term_target_ratio), 2)

    # 5. Calibrated 10-pt Editorial Conciseness & Sentence/Section Balance
    boundary_violations = re.findall(r"变电站选址|继电保护整定|电磁暂态仿真", joined)
    length_ok = min_total_chars <= total_chars <= max_total_chars
    overlong_clauses = sum(1 for s in re.split(r"[。；！？\n]", joined) if len(s.strip()) > 95)
    sec_spread_penalty = 0.0
    if len(non_empty_blocks) >= 4:
        lens = [len(b) for b in non_empty_blocks]
        mean_l = sum(lens) / len(lens)
        max_dev = max(abs(x - mean_l) / max(1.0, mean_l) for x in lens)
        if max_dev > 0.22:
            sec_spread_penalty = min(1.6, (max_dev - 0.22) * 3.2)
    disc = 10.0
    disc -= min(6.0, 2.0 * len(cliches_found))
    disc -= min(7.5, 2.5 * len(coinages_found))
    disc -= min(4.0, 1.5 * len(lead_bare_acronyms))
    disc -= 3.0 * len(boundary_violations)
    disc -= min(1.8, 0.45 * overlong_clauses)
    disc -= sec_spread_penalty
    if not length_ok:
        disc -= 2.0
    discipline_score = round(max(0.0, disc), 2)

    # 6. Calibrated 8-pt Institutional Framing, Causal Depth & Anti-Repetition
    weak_openers = 0
    idiomatic_openers = 0
    for b in non_empty_blocks:
        first_sent = b.split("。")[0].strip()
        if re.match(r"^(近年来，随着|随着我国|众所周知|目前来看，随着|在全球能源)", first_sent):
            weak_openers += 1
        if 18 <= len(first_sent) <= 68 and re.search(
            r"(保持|呈现|总体|转向|成为|优化|加快|提升|凸显|偏紧|转换|统筹|协同|迈向|放缓|领跑|突破|步入|面临)",
            first_sent,
        ):
            idiomatic_openers += 1
    opener_ratio = idiomatic_openers / max(1, len(non_empty_blocks))
    enumerated_measures = len(re.findall(r"(一是|二是|三是|四是)", joined))
    causal_markers = len(re.findall(r"(受.+影响|得益于|源于|制约|带动|拉动|传导|衔接)", joined))
    grams = [joined[i:i + 6] for i in range(0, max(0, len(joined) - 6), 2) if not re.search(r"\s", joined[i:i + 6])]
    uniq_gram_ratio = len(set(grams)) / max(1, len(grams))
    non_rep_factor = max(0.0, min(1.0, (uniq_gram_ratio - 0.86) / 0.12))
    struct_raw = (
        3.2 * min(1.0, opener_ratio / 0.95)
        - 1.2 * weak_openers
        + 1.8 * min(1.0, enumerated_measures / 3.0)
        + 1.4 * min(1.0, causal_markers / max(4.0, len(non_empty_blocks) * 1.3))
        + 1.6 * non_rep_factor
    )
    structure_score = round(max(0.0, min(8.0, struct_raw)), 2)

    det_total = round(anchor_quote_score + terminology_score + discipline_score + structure_score, 2)

    diagnostics: list[str] = []
    if missing_anchors:
        diagnostics.append(f"遗漏或改动了必引预计算统计锚点：{', '.join(missing_anchors)}（必须原样准确引用）")
    if failed_quotes:
        diagnostics.append(f"以下 quote 未在原文中逐字精确匹配：{failed_quotes}")
    if coinages_found:
        diagnostics.append(
            f"出现了生硬的AI自造词或非行业惯用表述：{coinages_found}！必须全部改写为中电联、国网能源院、电规总院常用的自然行业表述"
        )
    if lead_bare_acronyms:
        diagnostics.append(
            f"段落首句总判断中裸甩了英文缩写 {sorted(set(lead_bare_acronyms))}，显得生硬偏技术，须改为规范中文表述（如『高峰时段可靠出力』『有效装机容量』『节点电价』）"
        )
    if cliches_found:
        diagnostics.append(f"出现了空泛套话词汇：{cliches_found}，请删去并改为平实专业的行业表述")
    if unquant_hedges >= 2:
        diagnostics.append(f"存在 {unquant_hedges} 处未配具体数据支撑的程度虚词（如『大幅/显著/明显/大量』），请补充底表定量数据或改用审慎平实表述")
    if overlong_clauses >= 2:
        diagnostics.append(f"存在 {overlong_clauses} 处超过95字的超长句，请按行业专报习惯适当断句分号切分，增强可读性")
    if total_chars < min_total_chars:
        diagnostics.append(f"总篇幅偏短（当前 {total_chars} 字，要求不少于 {min_total_chars} 字）")
    elif total_chars > max_total_chars:
        diagnostics.append(f"总篇幅超限（当前 {total_chars} 字，要求不超过 {max_total_chars} 字），请精简凝练")

    return {
        "deterministicScore45": det_total,
        "anchorQuoteScore15": anchor_quote_score,
        "terminologyScore12": terminology_score,
        "disciplineScore10": discipline_score,
        "structureScore8": structure_score,
        "totalChars": total_chars,
        "uniqueDomainTerms": unique_terms,
        "matchedTermsSample": terms_matched[:18],
        "clichesFound": cliches_found,
        "coinagesFound": coinages_found,
        "leadBareAcronyms": lead_bare_acronyms,
        "missingAnchors": missing_anchors,
        "failedQuotes": failed_quotes,
        "hardPass": (
            (not missing_anchors)
            and (not failed_quotes)
            and (not coinages_found)
            and (not boundary_violations)
            and (total_chars >= min_total_chars * 0.85)
        ),
        "diagnostics": diagnostics,
    }


ROUND_EDITORIAL_DIRECTIVES: dict[int, str] = {
    2: (
        "【第 2 轮自我审校：拔高提炼站位与理顺专报框架】\n"
        "请以中电联、国网能源研究院、电规总院年度报告主编的视角审视第 1 轮初稿：\n"
        "1. 审视每部分首句的提炼层级是否足够高：首句应站在宏观供需格局、新旧动能转换、保供安全与绿色转型统筹的高度给出庄重平实的总体判断，不要把过于琐碎的局部技术名词或算式步骤放到首句；\n"
        "2. 理顺段落内部的专报层次（总体判断 → 核心数据与阶段对比 → 分产业/分区域/分电源拆解 → 规划或机制着力点），修正程序化体检指出的问题。"
    ),
    3: (
        "【第 3 轮自我审校（核心语感润色轮）：全面去除生造词、翻译腔与机器味，对齐国内权威行业机构表达习惯】\n"
        "请逐句默读上一轮稿件，按『国网能源院、中电联、电规总院资深专家日常写专报怎么说话』的标准彻底润色：\n"
        "1. 坚决清零一切生造概念词和别扭表达！例如：绝不说『总量平台、增量结构极化、日内形态尖峰化』，应说『全社会用电量迈上十万亿千瓦时台阶后保持平稳较快增长，用电结构持续优化、新旧动能加快转换，夏冬双峰与日内峰谷差拉大特征趋显』；\n"
        "   绝不说『极端气象—水文耦合窗口下的短时尖峰功率短缺、ELCC折减与跨区互济刚性』，应说『全国电力供需总体紧平衡，保供主要矛盾已由年度电量不足转向阶段性、区域性、时段性电力平衡偏紧；受新能源高峰可靠出力偏低影响，在迎峰度夏持续高温、度冬寒潮与流域来水偏枯叠加时段，局部顶峰保供与省间错峰互济压力突出』；\n"
        "   绝不说『把需求预测从单一序列升级为三层实证链』这类像软件说明书的话，应说『电力需求研判与供需规划需由单纯侧重年度电量平衡，转向电量与电力并重、常态与极端天气情景兼顾，用好一是……二是……三是……清晰提出规划工作着力点』；\n"
        "2. 消除乱甩英文缩写（ELCC、LDC、LMP等在总判断中一律改用地道中文专业词汇），让全文读起来自然流畅、沉稳老练。"
    ),
    4: (
        "【第 4 轮自我审校：统计锚点/原文引语零误差核对与终稿文字精修】\n"
        "请完成呈阅前的最终核校：\n"
        "1. 逐项核对所有预计算统计锚点数值（或政策/报道原文逐字引语 quote），确保数字、单位、统计口径 100% 准确无误；\n"
        "2. 删去跨章节重复论述，确保六部分各有侧重、衔接自然、字数匀称，输出可直接刊发的成熟行业专报定稿。"
    ),
    5: (
        "【第 5 轮自我审校：终审通读与细节打磨】\n"
        "通读全文核查前后数据口径一致性与语句顺畅度，做最终微调定稿。"
    ),
}


def run_iterative_briefing_loop(
    api_key: str,
    model: str,
    system_prompt: str,
    initial_user_prompt: str,
    output_schema_hint: str,
    extract_blocks_fn: Callable[[dict[str, Any]], list[str]],
    total_rounds: int = 4,
    effort: str = "max",
    base_url: str = "https://api.deepseek.com",
    required_anchors: list[Any] | None = None,
    verbatim_quote_extractor: Callable[[dict[str, Any]], list[tuple[str, str]]] | None = None,
    min_total_chars: int = 0,
    max_total_chars: int = 999999,
    keep_all_snapshots: bool = False,
) -> tuple[dict[str, Any], dict[str, Any]]:
    """Execute a multi-round DeepSeek Max-Thinking self-critique & idiomatic-polish loop."""
    total_rounds = max(1, min(5, int(total_rounds)))
    round_records: list[dict[str, Any]] = []
    snapshots: dict[int, dict[str, Any]] = {}

    best_output: dict[str, Any] | None = None
    best_key: tuple[int, int, float, int] = (-1, -1, -1.0, -1)

    current_output: dict[str, Any] = {}
    current_audit: dict[str, Any] = {}

    for r in range(1, total_rounds + 1):
        if r == 1:
            messages = [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": initial_user_prompt},
            ]
        else:
            directive = ROUND_EDITORIAL_DIRECTIVES.get(r, ROUND_EDITORIAL_DIRECTIVES[4])
            diag_lines = "\n".join(f"  - {d}" for d in current_audit.get("diagnostics", [])) or (
                "  - 硬性数据锚点与基础规范已达标，请重点围绕本轮审校要求拔高提炼层级、润色行业语感，使行文更贴近中电联、国网能源院与电规总院专报水准。"
            )
            refine_user_prompt = (
                f"{directive}\n\n"
                f"【原始任务输入与硬性统计锚点/原文材料（所有数据与引语必须严格以此为准）】：\n{initial_user_prompt}\n\n"
                f"【上一轮（第 {r - 1} 轮）文稿】：\n{json.dumps(current_output, ensure_ascii=False)}\n\n"
                f"【程序化审校反馈】：\n{diag_lines}\n\n"
                "请先在内部深度思考链（thinking）中逐段挑出不够地道、生硬造词或提炼层级不足的句子并拟定改写方案，随后输出优化后的完整 JSON 对象。\n"
                '必须在顶层 JSON 中附带 "_roundCritique": {"defectsIdentified": ["指出上轮2至4处不够地道或层级不足的具体表述"], "upgradesApplied": ["说明本轮如何按国内权威机构专报语态进行了改写提升"]}，'
                f"其余业务字段严格保持原定格式：{output_schema_hint}"
            )
            messages = [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": refine_user_prompt},
            ]

        try:
            parsed, tele = call_deepseek_max(
                api_key=api_key,
                model=model,
                messages=messages,
                base_url=base_url,
                effort=effort,
            )
        except Exception as exc:
            if r >= 2 and best_output is not None:
                print(f"  [LOOP WARN] Round {r} encountered {exc}; retaining verified Round {best_key[3]} checkpoint.")
                break
            raise
        critique_obj = parsed.pop("_roundCritique", None)
        blocks = extract_blocks_fn(parsed)
        v_quotes = verbatim_quote_extractor(parsed) if verbatim_quote_extractor else None
        audit = audit_briefing_text(
            text_blocks=blocks,
            required_anchors=required_anchors,
            min_total_chars=min_total_chars,
            max_total_chars=max_total_chars,
            verbatim_quotes=v_quotes,
        )

        current_output = parsed
        current_audit = audit
        if keep_all_snapshots:
            snapshots[r] = json.loads(json.dumps(parsed, ensure_ascii=False))

        # Prefer rounds >= 3 (after the Round-3 idiomatic polish pass!) whenever hardPass is true
        polished_tier = 1 if (r >= 3 and not audit["coinagesFound"] and not audit["leadBareAcronyms"]) else 0
        rank_key = (1 if audit["hardPass"] else 0, polished_tier, audit["deterministicScore45"] + 0.35 * r, r)
        if rank_key >= best_key:
            best_key = rank_key
            best_output = json.loads(json.dumps(parsed, ensure_ascii=False))

        round_records.append({
            "round": r,
            "model": tele["model"],
            "reasoningEffort": effort,
            "reasoningTokens": tele["reasoningTokens"],
            "completionTokens": tele["completionTokens"],
            "totalTokens": tele["totalTokens"],
            "latencySec": tele["latencySec"],
            "deterministicScore45": audit["deterministicScore45"],
            "anchorQuoteScore15": audit["anchorQuoteScore15"],
            "terminologyScore12": audit["terminologyScore12"],
            "disciplineScore10": audit["disciplineScore10"],
            "structureScore8": audit["structureScore8"],
            "uniqueDomainTerms": audit["uniqueDomainTerms"],
            "totalChars": audit["totalChars"],
            "hardPass": audit["hardPass"],
            "clichesFound": audit["clichesFound"],
            "coinagesFound": audit["coinagesFound"],
            "missingAnchors": audit["missingAnchors"],
            "critique": critique_obj if isinstance(critique_obj, dict) else {},
        })

        # Early-stopping rule (A-4): once hardPass & idiomatic check pass, stop early if 2 consecutive refinement rounds yield <= 0.15 pt gain
        if (
            r >= 3
            and r < total_rounds
            and audit["hardPass"]
            and not audit["coinagesFound"]
            and not audit["leadBareAcronyms"]
        ):
            g_prev = round_records[-2]["deterministicScore45"] - round_records[-3]["deterministicScore45"]
            g_curr = round_records[-1]["deterministicScore45"] - round_records[-2]["deterministicScore45"]
            if g_prev <= 0.15 and g_curr <= 0.15:
                print(
                    f"  [EARLY-STOP] Converged at round {r}/{total_rounds} "
                    f"(two consecutive gains {g_prev:+.2f}, {g_curr:+.2f} <= 0.15; score45={audit['deterministicScore45']})."
                )
                break

    assert best_output is not None
    sel_r = best_key[3]
    summary_telemetry = {
        "engine": "deepseek-iterative-briefing-loop",
        "model": round_records[-1]["model"],
        "requestedModel": model,
        "reasoningEffort": effort,
        "roundsExecuted": len(round_records),
        "configuredMaxRounds": total_rounds,
        "earlyStopped": len(round_records) < total_rounds,
        "selectedRound": sel_r,
        "initialScore45": round_records[0]["deterministicScore45"],
        "finalScore45": round_records[sel_r - 1]["deterministicScore45"],
        "scoreGain45": round(round_records[sel_r - 1]["deterministicScore45"] - round_records[0]["deterministicScore45"], 2),
        "reasoningTokens": sum(x["reasoningTokens"] for x in round_records),
        "completionTokens": sum(x["completionTokens"] for x in round_records),
        "totalTokens": sum(x["totalTokens"] for x in round_records),
        "totalLatencySec": round(sum(x["latencySec"] for x in round_records), 2),
        "pricingWindow": get_deepseek_pricing_window()["pricingWindow"],
        "charCount": round_records[sel_r - 1]["totalChars"],
        "uniqueDomainTerms": round_records[sel_r - 1]["uniqueDomainTerms"],
        "roundHistory": round_records,
    }
    if keep_all_snapshots:
        summary_telemetry["snapshots"] = snapshots
    return best_output, summary_telemetry
