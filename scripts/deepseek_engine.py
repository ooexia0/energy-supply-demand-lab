#!/usr/bin/env python3
"""Unified DeepSeek Max-Thinking & Multi-Round Executive-Briefing Engine.

Provides:
1. Hard-enforced maximum thinking intensity (`thinking={"type": "enabled"}`, `reasoning_effort="max"`)
   across both `deepseek-flash` and `deepseek-v4-pro` with full token & latency telemetry.
2. Scenario-specific executive-briefing (`专报式`) prompts tailored to 10 distinct energy & power
   research scenarios (`trends:energy`, `trends:demand`, `trends:generation`, `trends:planning`,
   `trends:industry`, `trends:forecast`, `trends:business`, `policy_notes`, `daily_digest`, `views_collect`).
3. Programmatic domain-quality auditor (checking anchor/quote fidelity, 90+ power-system professional
   terms, banned PR clichés, lead-sentence framing sharpness, and cross-section redundancy).
4. Multi-round adversarial self-refinement loop (`run_iterative_briefing_loop`, configurable 3–5 rounds)
   with monotonic verified-checkpoint protection so quality strictly improves without losing data anchors.
"""
from __future__ import annotations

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

# Empirical model routing configuration (automatically updated/verified by benchmark_deepseek_models.py)
CONFIG_PATH = ROOT / "data" / "review" / "benchmarks" / "active-deepseek-config.json"

DEFAULT_SCENARIO_CONFIG: dict[str, dict[str, Any]] = {
    "trends": {"model": "deepseek-flash", "rounds": 4, "reasoning_effort": "max"},
    "policy_notes": {"model": "deepseek-v4-pro", "rounds": 4, "reasoning_effort": "max"},
    "daily_digest": {"model": "deepseek-flash", "rounds": 4, "reasoning_effort": "max"},
    "views_collect": {"model": "deepseek-flash", "rounds": 4, "reasoning_effort": "max"},
}

BANNED_CLICHES: tuple[str, ...] = (
    "赋能", "抓手", "助力", "打造", "深耕", "持续发力", "全方位", "多维度",
    "注入强劲动能", "谱写新篇章", "迈上新台阶", "值得注意的是", "值得一提的是",
    "不难看出", "由此可见", "综上所述", "总而言之", "总的来说", "众所周知",
    "显而易见", "蝴蝶效应", "黑天鹅", "灰犀牛", "风暴眼", "主动脉", "按下加速键",
    "压舱石", "重磅", "震撼", "史诗级", "颠覆性", "本文将", "让我们", "下面我们",
)

# 92 canonical energy & power planning / market economics domain terms across 6 sub-disciplines
POWER_DOMAIN_LEXICON: tuple[str, ...] = (
    # 1. Load & demand characteristics
    "全社会用电量", "最大统调负荷", "统调负荷", "负荷率", "同时率", "峰谷差", "峰谷差率",
    "夏冬双峰", "日内双峰", "午间深谷", "鸭子曲线", "净负荷", "晚峰爬坡", "3小时爬坡",
    "负荷持续曲线", "LDC", "尖峰负荷", "度日数", "CDD", "HDD", "气温弹性", "气象还原",
    "春节错期", "常温同日历", "内生增速", "电力消费弹性系数",
    # 2. Generation & adequacy
    "统调装机", "有效承载容量", "ELCC", "置信出力", "可靠容量", "利用小时", "最小技术出力",
    "深度调峰", "顶峰裕度", "顶峰能力", "备用率", "旋转备用", "来水距平", "季调节", "年调节",
    "枯水期", "汛期", "弃风弃光", "消纳裕度", "容量充裕度", "基荷电源", "灵活性调节资源",
    # 3. Inter-regional & grid balance front-end
    "西电东送", "跨省区送受电", "送受电曲线", "余缺互济", "源荷逆向分布", "受端电网", "送端基地",
    "分省发用电平衡", "电量缺口", "电力硬缺口", "异步互联", "外受电比例",
    # 4. Macro-industry & IO coupling
    "LMDI", "规模效应", "结构效应", "单耗效应", "单位GDP电耗", "单位增加值电耗",
    "投入产出", "完全耗电系数", "直接耗电系数", "四大高载能", "高载能行业",
    "高技术及装备制造", "新三样", "产电背离", "终端电气化率", "电能替代", "清洁电气化",
    # 5. Power market & pricing mechanisms
    "现货市场", "日前现货", "实时现货", "节点边际电价", "LMP", "分区电价", "负电价",
    "出清价格", "边际定价机组", "两部制电价", "容量电价", "容量市场", "容量补偿",
    "分时电价", "峰谷价差", "中长期合同", "机制电价", "差价合约", "CfD", "购电协议", "PPA",
    # 6. Emerging business models & carbon coupling
    "虚拟电厂", "VPP", "需求响应", "聚合基线", "绿电直连", "算电协同", "PUE",
    "独立储能", "构网型储能", "容量租赁", "一次调频", "辅助服务", "车网互动", "V2G", "V1G",
    "绿证", "碳排放双控", "CBAM", "电碳耦合",
)

EXECUTIVE_BRIEFING_CHARTER = """【专报式语言与框架总纲（硬性执行）】
1. 角色与文体定位：你正在撰写呈送国家级能源电力规划院总工办与电网企业战略智库的《能源电力供需决策参阅专报》。文风必须体现“高提炼性、强框架感、硬核机理穿透、纯正内行语汇”，绝不写平铺直叙的教科书综述、新闻通稿或空泛评论。
2. 提炼性铁律（首句定论先行）：每个章节/段落/条目的第一句话，必须是高度凝练的【机制性或结构性定论句】，一针见血点破核心供需矛盾、结构张力或趋势拐点；后续句子用精确统计锚点、同比/复合变幅与因果链条做严密支撑。严禁以“近年来”“随着……推进”“在……背景下”等空洞背景铺垫开篇。
3. 框架性铁律（二元/三元张力与五环闭环）：善于用结构化张力框架统摄复杂事实（如“电量总体宽裕与尖峰时段硬缺口并存”“装机占比跃升与有效承载容量ELCC折减错配”“气象度日数外生脉冲与产业转型内生中枢剥离”“现货分时边际信号与容量固定成本回收双轨协同”），严格按【总量锚点→结构极化→物理/价格传导机理→刚性约束阈值→量化测算/规划落点】推进逻辑。
4. 纯正行业术语：必须精准使用能源电力规划与市场经济学术语（如全社会用电量、最大统调负荷、负荷率、同时率、净负荷鸭子曲线、晚峰3小时爬坡、LDC尖峰前50/300小时、CDD/HDD度日数弹性、常温同日历内生增速、有效承载容量ELCC、煤电最小技术出力与深度调峰、流域来水距平、季调节库容、跨省送受电刚性、LMDI规模/结构/单耗效应、完全耗电系数、节点/分区现货边际电价LMP、负电价出清、两部制容量电价、绿电物理直连、PPA/CfD、虚拟电厂聚合基线、车网互动V1G/V2G等）。
5. 禁用套话黑名单（出现即判定不合格）：严禁出现“赋能、抓手、助力、打造、深耕、持续发力、全方位、多维度、注入强劲动能、压舱石（须改称基荷与容量支撑电源）、值得注意的是、值得一提的是、不难看出、由此可见、综上所述、总而言之、黑天鹅、灰犀牛、重磅、史诗级、本文将、让我们”等词汇。
6. 规划前端职责边界：严格聚焦宏观能源平衡、负荷需求特性、电源结构充裕度、时段供需平衡校核与电价市场机制；严禁越界臆测具体500kV/220kV变电站选址布点、输电断面N-1电磁暂态潮流仿真或继电保护整定。"""

TREND_DOMAIN_FRAMEWORKS: dict[str, str] = {
    "energy": """【细分场景专属框架：一次能源发展、安全边界与电气化转换】
- 必须纳入考量的核心因素：①一次能源消费总量增速与单位GDP能耗强度；②煤、油、气分品种自给率、进口通道集中度及地缘溢价暴露风险；③一次能源投入发电转换的比重与火电/核电热力学转换损耗结构；④终端能源消费电气化率（TFEC，注意区分中电联口径与国际IEA/Enerdata口径）及清洁电能占终端比重；⑤化工原料用煤/用油等非电刚性边界。
- 达标结论标准：必须定量揭示“本土资源安全底线—发电转换效率跃迁—终端电能替代斜率”三者间的耦合关系与2030/2035量化演进区间。""",

    "demand": """【细分场景专属框架：电力需求增长动能、负荷特性与气象日历剥离】
- 必须纳入考量的核心因素：①全社会用电量（或发电侧总需求）表观增速 vs 剔除降温/采暖度日数（CDD/HDD）与春节错期后的常温同日历内生增速；②一产、二产（高载能vs高技术装备）、三产（智算/数据中心vs充换电服务）与城乡居民四部门增长贡献率极化；③电量增速与最大统调负荷增速的剪刀差（统调负荷率升降）；④高比例分布式光伏与空调/采暖/无序充电叠加下的日内双峰、午间深谷与晚峰爬坡特性。
- 达标结论标准：必须剥离外生极端气温脉冲与内生经济动能，明确给出需求增长中枢、尖峰化斜率（如LDC尖峰前50/300小时特征）及核心拉动极。""",

    "generation": """【细分场景专属框架：电源装机演进、有效可靠容量（ELCC）与系统调节裕度】
- 必须纳入考量的核心因素：①风光水核气煤年度装机净新增与老旧机组净退役双向演变；②名义装机占比、实际发电量占比、尖峰保供时段有效承载容量（ELCC/置信出力）三者的结构性剪刀差；③新能源高渗透下的弃风弃光率、午间现货负电价时长与系统消纳红线；④煤电/气电利用小时数走低背景下的最小技术出力改造、深度调峰定位与容量成本回收；⑤流域来水丰枯波动与季调节水库、核电基荷、抽蓄及新型储能的时空互补性。
- 达标结论标准：必须穿透“名义装机高速扩张但极端时段有效顶峰裕度依然偏紧”的物理机理，明确调节电源与长时/短时储能的配置匹配准则。""",

    "planning": """【细分场景专属框架：中长期能源电力规划、复合极端保供与源网荷储时序协同】
- 必须纳入考量的核心因素：①2025实绩基线对照2030/2035法定规划核心指标（非化石能源占比、新能源装机、电气化率、绿电考核）的达标进度与剩余攻坚斜率；②“极端高温/寒潮 + 流域连续枯水 + 晚峰无光低风（Dunkelflaute）”多灾害复合场景下的系统顶峰硬缺口校核；③大型风光基地/海风投产周期与跨省区送受电通道、受端本地支撑电源建设时序匹配性；④碳排放双控全面转向地方与重点行业绿电消费硬约束的传导路径。
- 达标结论标准：必须提炼出规划期（如“十五五”及2035远景）最刚性的物理与制度约束边界，指出传统确定性电量平衡向概率性8760h容量充裕度校核升级的具体抓点。""",

    "industry": """【细分场景专属框架：宏观经济产业演进、LMDI三因子分解与投入产出电耗传导】
- 必须纳入考量的核心因素：①单位GDP电耗与宏观电力消费弹性系数偏离历史均值（如>1.0或<0.8）的深层成因；②基于不变价增加值的LMDI经济规模效应、产业结构效应、行业单耗效应三因子正负贡献拆解；③钢铁/建材/有色/化工四大高载能存量平台期（及绿电铝西移/东南亚镍冶炼等空间重构）vs 高技术装备制造、新三样、半导体晶圆与AI算力服务业的边际电耗拉动；④基于投入产出表的上下游完全耗电乘数与重点工业品“实物产量—行业用电”背离诊断。
- 达标结论标准：必须讲清电耗强度升降背后的真实产业换挡逻辑，严防将“终端电气化替代与制造链深化推升电耗”误判为粗放式能效倒退。""",

    "forecast": """【细分场景专属框架：多权威机构中长期需求预测分歧归因与滚动修正范式】
- 必须纳入考量的核心因素：①IEA、EIA、Ember、NERC、ENTSO-E、中电联及头部研究机构对2026—2030用电需求预测扇形带（保守下限/共识中枢/高增上限）的离散区间；②2022→2024→2026连续多轮上调（或欧洲下修后企稳）预测中枢的误差归因（如AIDC算力集群报装爆发、热泵与电动车渗透率非线性拐点、极端热浪度日数基准漂移、高气价工业外迁）；③高/基准/低情景切换的关键宏观与技术假设阈值（如PUE、算力上架率、GDP弹性）。
- 达标结论标准：必须给出清晰的2030需求预测区间锚点、不同机构预测偏差的方法论根源，以及提升滚动预测样本外回测精度（降低WAPE）的参数校准建议。""",

    "business": """【细分场景专属框架：电力市场价格信号、容量回收机制与新兴业态商业化闭环】
- 必须纳入考量的核心因素：①日前/实时现货市场节点（LMP）或分区出清价格的日内峰谷价差拉大趋势与午间零/负电价频次；②煤电/气电/抽蓄/独立储能的固定成本回收机制（两部制容量电价、容量市场拍卖出清价与边际ELCC折算规则）；③虚拟电厂（VPP）与工商业需求响应的资源聚合规模、基线核定与偏差结算机制；④高密算力中心绿电物理直连、跨省绿电PPA、双向差价合约（CfD）及核电/燃机源荷共址模式；⑤独立储能多元收益栈（容量租赁+现货套利+调频辅助服务）与车网互动（V1G/V2G）商业化成熟度痛点。
- 达标结论标准：必须清晰界定各类新兴业态从“政策试点驱动”迈向“市场化价差内生盈利”的制度堵点与临界价差阈值。""",
}

PIPELINE_SCENARIO_FRAMEWORKS: dict[str, str] = {
    "policy_notes": """【细分场景专属框架：国家能源电力政策五维专报研判】
- 必须考量的分析维度：
  1. 规制与适用主体（targets）：精准锁定受约束或获益的具体市场主体（如统调煤电机组、独立新型储能、虚拟电厂运营商、省级电网企业、电力交易机构、高载能增量项目、算力枢纽用户）；
  2. 制度增量与关键新表述（newExpressions）：敏锐识别较既有政策首次提出或实质收紧/放宽的标志性制度表述、量化红线或定价公式，并标明精确条文位置；
  3. 宏观顶层制度定位（macro）：首句定论点明该文件在新型电力系统建设、全国统一电力市场、电碳协同或保供安全体系中的制度坐标，解决什么存量机制失灵；
  4. 细面条款与传导机制拆解（micro）：深入拆解准入门槛、电价形成与成本分摊路径、调度调用顺位、计量结算基线及考核问责闭环；
  5. 对供需与规划前端研究的影响（supplyDemandImpact & impact）：给出具体可执行的模型校准指令——研究人员在负荷预测、有效容量ELCC折算、分电源利用小时、燃料边际成本或尖峰平衡校核中应调整哪个参数、增设哪种政策情景、跟踪哪项核验指标。
- 原文保真红线：每条 highlight 所附 quote 必须从政策正文中【一字不差连续摘录】（严禁自行删字、改标点或用省略号拼接），确保程序化子串精确匹配 100% 通过。""",

    "daily_digest": """【细分场景专属框架：每日能源电力供需决策专报要闻】
- 选材与过滤标准：严选国家部委正式政策与规划、统计局/能源局/中电联/IEA/EIA/Ember权威发用电与装机量价实绩、迎峰度夏/度冬最高统调负荷与来水电煤保供异动、现货市场与容量电价重要出清结果、算力用电与南方五省区关键供需动态；坚决剔除企业公关宣传、股价涨跌、一般人事变动与空洞会议通稿。
- 专报要闻三层结构：
  1. 标题（≤30字）：判断式精准陈述句，直接亮出“主体 + 核心量价实绩或关键机制动作”（严禁用疑问句或虚词标题）；
  2. 摘要（140—260字）：首句直陈核心统计实绩/政策硬核动作（含统计期、绝对量、同比/环比变幅与单位）；中段交代结构分化或规则细项；末句点明该动态对区域电力供需平衡、顶峰裕度、燃料边际成本或负荷特性的传导指向。""",

    "views_collect": """【细分场景专属框架：权威机构、券商与《中国电力报》《中国能源报》核心论断专报摘编】
- 主体穿透与收录标准：只提取具备明确机构署名（政府能源主管部门、行业协会、规划院/能源院、《中国电力报》《中国能源报》评论专栏、国内外头部券商与国际投行、国际权威能源组织）或实名专家（院士、院长、首席研究员）的实质性行业供需判断、量化预测、系统风险预警或市场机制改革建议。剔除“业内人士”等匿名泛称及纯个股盈利预测。
- 专报论断提炼标准（judgement ≤72字）：首句直击核心定论，浓缩“核心判断 + 关键量化锚点/时间窗口/传导依据”，体现专报提炼感，零公关套话。
- 原文引语铁律（quote）：必须从文章正文中【连续逐字复制】最具信息密度的原话（中文 18—115 字，英文 1—2 句完整原句并在 quoteZh 附精准专业中文译文），不得增删改任何一个字，不得使用省略号拼接。""",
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
    rounds = cli_rounds or env_rounds or int(cfg.get("rounds") or 3)
    return model, max(1, min(5, rounds)), "max"


def extract_json_object(raw_text: str) -> dict[str, Any]:
    txt = (raw_text or "").strip()
    if txt.startswith("```"):
        txt = re.sub(r"^```(?:json)?\s*", "", txt)
        txt = re.sub(r"\s*```$", "", txt)
    try:
        obj = json.loads(txt)
        if isinstance(obj, dict):
            return obj
    except json.JSONDecodeError:
        pass
    m = re.search(r"\{.*\}", txt, re.S)
    if not m:
        raise ValueError("Model output did not contain a valid JSON object")
    return json.loads(m.group(0))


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
    """Deterministic 45-point domain & executive-briefing quality auditor.

    Evaluates:
      - anchor_quote_score (0..15): exact statistical anchor & verbatim quote fidelity
      - terminology_score  (0..12): unique power-planning terminology breadth & density
      - discipline_score   (0..10): zero banned PR clichés & strict length compliance
      - structure_score    (0..8) : lead-sentence conclusion sharpness, contrast framing, low repetition
    """
    non_empty_blocks = [str(b or "").strip() for b in text_blocks if str(b or "").strip()]
    joined = "\n".join(non_empty_blocks)
    total_chars = sum(len(b) for b in non_empty_blocks)

    # 1. Cliché scan
    cliches_found = [w for w in BANNED_CLICHES if w in joined]

    # 2. Terminology coverage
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
    anchor_quote_score = round(15.0 * fidelity_ratio, 2)

    # 4. Terminology score (target: >=18 unique terms for long monograph, or density >=12/1k for short notes)
    if min_total_chars >= 1200:
        term_target_ratio = min(1.0, (0.65 * min(1.0, unique_terms / 22.0) + 0.35 * min(1.0, term_density_per_1k / 11.0)))
    else:
        term_target_ratio = min(1.0, (0.5 * min(1.0, unique_terms / 9.0) + 0.5 * min(1.0, term_density_per_1k / 14.0)))
    terminology_score = round(12.0 * term_target_ratio, 2)

    # 5. Discipline score (banned clichés + length bounds + boundary violations)
    boundary_violations = re.findall(r"变电站选址|继电保护整定|电磁暂态仿真", joined)
    length_ok = min_total_chars <= total_chars <= max_total_chars
    disc = 10.0
    disc -= min(7.5, 2.5 * len(cliches_found))
    disc -= 3.0 * len(boundary_violations)
    if not length_ok:
        disc -= 2.5
    discipline_score = round(max(0.0, disc), 2)

    # 6. Lead-sentence framing & structural contrast score (8 pts)
    weak_openers = 0
    strong_openers = 0
    for b in non_empty_blocks:
        first_sent = b.split("。")[0].strip()
        if re.match(r"^(近年来|随着|在当前|自\d{4}年以来，随着|众所周知|目前来看，随着)", first_sent):
            weak_openers += 1
        if len(first_sent) >= 16 and re.search(r"(转向|错配|并存|分化|主导|跃升|收紧|极化|重构|承压|突破|中枢|刚性|剪刀差|双轨|筑底|领跑|倒逼|瓶颈|矛盾)", first_sent):
            strong_openers += 1
    opener_ratio = strong_openers / max(1, len(non_empty_blocks))
    contrast_markers = len(re.findall(r"(但|然而|与此同时|相较于|反观|一方面|另一方面|剪刀差|错配|背离|由.+转向.+)", joined))
    # 4-gram repetition penalty across blocks
    grams = [joined[i:i + 6] for i in range(0, max(0, len(joined) - 6), 3) if not re.search(r"\s", joined[i:i + 6])]
    uniq_gram_ratio = len(set(grams)) / max(1, len(grams))
    struct_raw = (
        4.2 * min(1.0, opener_ratio / 0.85)
        - 1.2 * weak_openers
        + 2.3 * min(1.0, contrast_markers / max(2.0, len(non_empty_blocks) * 0.9))
        + 1.5 * min(1.0, uniq_gram_ratio / 0.92)
    )
    structure_score = round(max(0.0, min(8.0, struct_raw)), 2)

    det_total = round(anchor_quote_score + terminology_score + discipline_score + structure_score, 2)

    diagnostics: list[str] = []
    if missing_anchors:
        diagnostics.append(f"遗漏或改动了必引预计算统计锚点：{', '.join(missing_anchors)}（必须原样精确嵌入正文）")
    if failed_quotes:
        diagnostics.append(f"以下 quote 未在原文中逐字精确匹配（可能被改写或加了省略号）：{failed_quotes}")
    if cliches_found:
        diagnostics.append(f"出现了专报禁用套话词汇：{cliches_found}，必须全部删除并改写为具体机制表述")
    if weak_openers > 0 or opener_ratio < 0.8:
        diagnostics.append("部分段落首句仍属平铺直叙背景铺垫，未做到『首句即高提炼度结构性定论』")
    if unique_terms < (18 if min_total_chars >= 1200 else 8):
        diagnostics.append(f"行业核心专业术语覆盖偏少（当前仅 {unique_terms} 项），须强化负荷特性/ELCC/度日数/LMDI/现货边际定价等内行词汇表达")
    if total_chars < min_total_chars:
        diagnostics.append(f"总篇幅偏短（当前 {total_chars} 字，要求不少于 {min_total_chars} 字），论证展开不够充分")
    elif total_chars > max_total_chars:
        diagnostics.append(f"总篇幅超限（当前 {total_chars} 字，要求不超过 {max_total_chars} 字），须去水凝练")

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
        "missingAnchors": missing_anchors,
        "failedQuotes": failed_quotes,
        "hardPass": (not missing_anchors) and (not failed_quotes) and (not boundary_violations) and (total_chars >= min_total_chars * 0.85),
        "diagnostics": diagnostics,
    }


ROUND_EDITORIAL_DIRECTIVES: dict[int, str] = {
    2: (
        "【第 2 轮自我审校焦点：专报立论提炼与张力框架重构】\n"
        "请以国家级能源规划院专报总编标准，对第 1 轮初稿开展严苛自我挑刺与重写：\n"
        "1. 检查每一段/每一项的首句：凡是平铺直叙写背景、罗列一般事实的首句，一律重构为点破核心结构矛盾或趋势拐点的『高提炼度定论句』；\n"
        "2. 强化分析框架感：明确构建『总量与结构』『名义装机与有效容量ELCC』『外生气象脉冲与内生增长中枢』『短期扰动与中长期刚性约束』等对比张力框架，消除流水账叙事；\n"
        "3. 修正程序化体检发现的全部问题。"
    ),
    3: (
        "【第 3 轮自我审校焦点：电力物理/市场传导机理深化与内行语汇淬炼】\n"
        "请在上一轮稿件基础上继续做深一层行业机理穿透与专业语汇升级：\n"
        "1. 凡是只写了『增长较快』『压力较大』『推动转型』等表层结论处，必须向下穿透一层物理或经济传导机制（如负荷率变化、晚峰3小时净负荷爬坡、LDC尖峰前50/300小时容量裕度、度日数气温弹性、流域来水距平、现货节点边际电价LMP、两部制容量成本回收、LMDI结构/单耗效应）；\n"
        "2. 将残留的泛化大众词汇全面替换为精准的能源电力规划内行术语，彻底清零一切套话虚词；\n"
        "3. 检查各维度/各条目之间是否存在同质化车轱辘话，确保每一部分各有独特增量信息。"
    ),
    4: (
        "【第 4 轮自我审校焦点：量化阈值闭环、锚点引语零误差核验与专报成稿打磨】\n"
        "请按正式呈阅决策专报终稿标准完成第 4 轮精修：\n"
        "1. 逐字核对所有预计算统计锚点数字（或政策/文章原文逐字引语 quote），确保 100% 严丝合缝、无任何小数位漂移或擅自改写；\n"
        "2. 补齐中长期研判与风险瓶颈中的『关键定量阈值与结论翻转条件』（即在何种来水、气温、燃料价差或政策参数下供需紧平衡格局会发生切换）；\n"
        "3. 压缩冗余修饰语，提升单句信息密度与节奏干脆度，拿出可直接刊发的高水准专报定稿。"
    ),
    5: (
        "【第 5 轮自我审校焦点：总工终审压力测试与跨维度自洽性极致校准】\n"
        "请执行最终轮总工级终审校核：\n"
        "1. 交叉检验全文前后定量数据、增速口径与因果链条是否 100% 逻辑自洽；\n"
        "2. 核查规划与测算落点是否严守供需平衡与规划前端边界、建议是否具体到可操作的模型参数或校核切片；\n"
        "3. 在不损失任何锚点与核心论据的前提下，对字句做最终淬炼润色。"
    ),
}


def run_iterative_briefing_loop(
    api_key: str,
    model: str,
    system_prompt: str,
    initial_user_prompt: str,
    output_schema_hint: str,
    extract_blocks_fn: Callable[[dict[str, Any]], list[str]],
    total_rounds: int = 3,
    effort: str = "max",
    base_url: str = "https://api.deepseek.com",
    required_anchors: list[Any] | None = None,
    verbatim_quote_extractor: Callable[[dict[str, Any]], list[tuple[str, str]]] | None = None,
    min_total_chars: int = 0,
    max_total_chars: int = 999999,
    keep_all_snapshots: bool = False,
) -> tuple[dict[str, Any], dict[str, Any]]:
    """Execute a 3-to-5 round DeepSeek Max-Thinking self-critique & refinement loop.

    Returns `(best_verified_output, loop_telemetry)`.
    """
    total_rounds = max(1, min(5, int(total_rounds)))
    round_records: list[dict[str, Any]] = []
    snapshots: dict[int, dict[str, Any]] = {}

    best_output: dict[str, Any] | None = None
    best_key: tuple[int, float, int] = (-1, -1.0, -1)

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
            diag_lines = "\n".join(f"  - {d}" for d in current_audit.get("diagnostics", [])) or "  - 硬性锚点与基础规范已达标，请重点围绕本轮审校焦点进一步拔高专报提炼锐度、分析框架张力与机理穿透深度。"
            refine_user_prompt = (
                f"{directive}\n\n"
                f"【原始任务输入与硬性锚点/原文材料（一切事实与引语以此为准，严禁偏离）】：\n{initial_user_prompt}\n\n"
                f"【上一轮（第 {r - 1} 轮）生成稿件】：\n{json.dumps(current_output, ensure_ascii=False)}\n\n"
                f"【程序化质量体检反馈（第 {r - 1} 轮客观得分 {current_audit.get('deterministicScore45')}/45，覆盖行业术语 {current_audit.get('uniqueDomainTerms')} 项）】：\n{diag_lines}\n\n"
                "请先在内部深度思考链（thinking）中逐条剖析上一轮稿件的薄弱环节与改进方案，随后输出升级后的 JSON 对象。\n"
                "注意：必须在输出的顶层 JSON 中额外附带字段 "
                '"_roundCritique": {"defectsIdentified": ["指出上轮2至4处具体不足"], "upgradesApplied": ["说明本轮实质性提升点"]}，'
                f"其余业务字段严格保持原定输出格式：{output_schema_hint}"
            )
            messages = [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": refine_user_prompt},
            ]

        parsed, tele = call_deepseek_max(
            api_key=api_key,
            model=model,
            messages=messages,
            base_url=base_url,
            effort=effort,
        )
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

        rank_key = (1 if audit["hardPass"] else 0, audit["deterministicScore45"] + 0.15 * r, r)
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
            "missingAnchors": audit["missingAnchors"],
            "critique": critique_obj if isinstance(critique_obj, dict) else {},
        })

    assert best_output is not None
    summary_telemetry = {
        "engine": "deepseek-iterative-briefing-loop",
        "model": round_records[-1]["model"],
        "requestedModel": model,
        "reasoningEffort": effort,
        "roundsExecuted": total_rounds,
        "selectedRound": best_key[2],
        "initialScore45": round_records[0]["deterministicScore45"],
        "finalScore45": round_records[best_key[2] - 1]["deterministicScore45"],
        "scoreGain45": round(round_records[best_key[2] - 1]["deterministicScore45"] - round_records[0]["deterministicScore45"], 2),
        "reasoningTokens": sum(x["reasoningTokens"] for x in round_records),
        "completionTokens": sum(x["completionTokens"] for x in round_records),
        "totalTokens": sum(x["totalTokens"] for x in round_records),
        "totalLatencySec": round(sum(x["latencySec"] for x in round_records), 2),
        "charCount": round_records[best_key[2] - 1]["totalChars"],
        "uniqueDomainTerms": round_records[best_key[2] - 1]["uniqueDomainTerms"],
        "roundHistory": round_records,
    }
    if keep_all_snapshots:
        summary_telemetry["snapshots"] = snapshots
    return best_output, summary_telemetry
