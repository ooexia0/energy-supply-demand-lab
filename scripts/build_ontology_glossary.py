"""Build and validate the 7-category Domain Knowledge Graph Standard Entity Glossary.

Generates `data/ontology/entity-glossary.json` pre-defining canonical IDs, names, aliases,
hierarchy, and deterministic Phase-1 relation schemas across the 7 standard entity classes:
1. region (地理与电网区域：重点国家、全国与31省区、电网供区对标口径、四大西电东送水电流域)
2. industry (国民经济归并行业：三次产业及投入产出—电力统计衔接的29个标准部门)
3. fuel_mineral (一次能源与关键矿产：煤、油、气、LNG、核燃料及铜锂镍钴硅关键转型矿产)
4. tech_agent (电源、新型负荷与灵活调节技术主体：22类发用储调技术实体)
5. policy_mechanism (政策文件与市场机制：10类核心制度机制 + 现网118份国家政策 + 正文显式引用的前序基石发文字号)
6. literature_report (学术期刊与权威研究机构及旗舰报告源实体)
7. metric_parameter (统计观测指标与技术经济参数：180条Wind序列 + 62条一次能源序列 + 气象度日指标 + 36项已核验技术经济参数)
"""
from __future__ import annotations

import json
import re
from datetime import datetime, timezone, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ONT_DIR = ROOT / "data" / "ontology"

COUNTRIES = [
    ("REG-GLB-WORLD", "全球总览", ["World", "Global", "全球", "国际"], "global_scope"),
    ("REG-GLB-CHN", "中国", ["CHN", "China", "全国"], "country"),
    ("REG-GLB-USA", "美国", ["USA", "United States", "北美"], "country"),
    ("REG-GLB-EU", "欧盟", ["EU", "EU27", "European Union", "欧洲"], "region_bloc"),
    ("REG-GLB-DEU", "德国", ["DEU", "Germany"], "country"),
    ("REG-GLB-FRA", "法国", ["FRA", "France"], "country"),
    ("REG-GLB-GBR", "英国", ["GBR", "United Kingdom"], "country"),
    ("REG-GLB-JPN", "日本", ["JPN", "Japan"], "country"),
    ("REG-GLB-IND", "印度", ["IND", "India"], "country"),
    ("REG-GLB-ASEAN", "东盟/东南亚", ["ASEAN", "Southeast Asia"], "region_bloc"),
    ("REG-GLB-VNM", "越南", ["VNM", "Vietnam"], "country"),
    ("REG-GLB-IDN", "印度尼西亚", ["IDN", "Indonesia", "印尼"], "country"),
    ("REG-GLB-MYS", "马来西亚", ["MYS", "Malaysia", "马来"], "country"),
    ("REG-GLB-THA", "泰国", ["THA", "Thailand"], "country"),
    ("REG-GLB-SGP", "新加坡", ["SGP", "Singapore"], "country"),
    ("REG-GLB-PHL", "菲律宾", ["PHL", "Philippines"], "country"),
    ("REG-GLB-AUS", "澳大利亚", ["AUS", "Australia"], "country"),
    ("REG-GLB-RUS", "俄罗斯", ["RUS", "Russia"], "country"),
    ("REG-GLB-SAU", "沙特阿拉伯", ["SAU", "Saudi Arabia", "中东"], "country"),
    ("REG-GLB-CAN", "加拿大", ["CAN", "Canada"], "country"),
    ("REG-GLB-NOR", "挪威", ["NOR", "Norway"], "country"),
    ("REG-GLB-QAT", "卡塔尔", ["QAT", "Qatar"], "country"),
    ("REG-GLB-ZAF", "南非", ["ZAF", "South Africa"], "country"),
]

GRID_AND_BASIN_ZONES = [
    ("REG-GRID-CSG5", "南方电网五省区", ["南方五省区", "粤桂滇黔琼", "CSG", "南方"], "grid_zone"),
    ("REG-GRID-NONCSG26", "全国其余26省区", ["非南网26省区"], "grid_zone"),
    ("REG-GRID-SGCC25-PROXY", "剔除蒙西后的准国网25省可比区", ["其余25省可比区", "准国网可比口径"], "grid_zone"),
    ("REG-GRID-MENGXI", "蒙西电网供区", ["蒙西", "内蒙古电力"], "grid_zone"),
    ("REG-BASIN-LANCANG", "澜沧江水电流域", ["澜沧江流域", "景洪断面"], "hydro_basin"),
    ("REG-BASIN-JINSHA", "金沙江水电流域", ["金沙江下游", "溪洛渡向家坝白鹤滩乌东德"], "hydro_basin"),
    ("REG-BASIN-HONGSHUI", "红水河水电流域", ["红水河梯级", "天生桥龙滩"], "hydro_basin"),
    ("REG-BASIN-WUJIANG", "乌江水电流域", ["乌江梯级", "构皮滩"], "hydro_basin"),
]

PROVINCES_31 = [
    ("GD", "广东"), ("GX", "广西"), ("YN", "云南"), ("GZ", "贵州"), ("HI", "海南"),
    ("JS", "江苏"), ("ZJ", "浙江"), ("SD", "山东"), ("SH", "上海"), ("BJ", "北京"),
    ("TJ", "天津"), ("HE", "河北"), ("SX", "山西"), ("NM", "内蒙古"), ("LN", "辽宁"),
    ("JL", "吉林"), ("HL", "黑龙江"), ("AH", "安徽"), ("FJ", "福建"), ("JX", "江西"),
    ("HA", "河南"), ("HB", "湖北"), ("HN", "湖南"), ("CQ", "重庆"), ("SC", "四川"),
    ("SN", "陕西"), ("GS", "甘肃"), ("QH", "青海"), ("NX", "宁夏"), ("XJ", "新疆"), ("XZ", "西藏"),
]

BRIDGED_INDUSTRIES_28 = [
    ("IND-MACRO-ALL", "全社会总计", "总量", "ALL", False),
    ("IND-SEC-1", "农林牧渔业（第一产业）", "第一产业", "A01-A05", False),
    ("IND-SEC-2-COAL", "煤炭开采和洗选业", "采矿业", "B06", False),
    ("IND-SEC-2-OILGAS", "石油和天然气开采业", "采矿业", "B07", False),
    ("IND-SEC-2-MINING", "金属与非金属矿采选业", "采矿业", "B08-B10", False),
    ("IND-SEC-2-FOOD", "食品、饮料与烟草制造业", "轻工制造", "C13-C16", False),
    ("IND-SEC-2-TEXTILE", "纺织、服装与皮革制品业", "轻工制造", "C17-C19", False),
    ("IND-SEC-2-PAPER", "木材加工、造纸与印刷业", "轻工制造", "C20-C24", False),
    ("IND-SEC-2-PETRO", "石油加工、炼焦和核燃料加工业", "四大高载能及原材料", "C25", True),
    ("IND-SEC-2-CHEM", "化学原料和化学制品制造业", "四大高载能及原材料", "C26,C28", True),
    ("IND-SEC-2-PHARMA", "医药制造业", "消费与医药制造", "C27", False),
    ("IND-SEC-2-RUBBER", "橡胶和塑料制品业", "原材料与制品", "C29", False),
    ("IND-SEC-2-NONMETAL", "非金属矿物制品业（水泥玻璃建材）", "四大高载能及原材料", "C30", True),
    ("IND-SEC-2-STEEL", "黑色金属冶炼和压延加工业（钢铁）", "四大高载能及原材料", "C31", True),
    ("IND-SEC-2-NONFERROUS", "有色金属冶炼和压延加工业（电解铝铜硅）", "四大高载能及原材料", "C32", True),
    ("IND-SEC-2-METALPROD", "金属制品业", "原材料与制品", "C33", False),
    ("IND-SEC-2-GENMACH", "通用与专用设备制造业", "装备与高技术制造", "C34-C35", False),
    ("IND-SEC-2-AUTO", "汽车与交通运输设备制造业", "装备与高技术制造", "C36-C37", False),
    ("IND-SEC-2-ELECMACH", "电气机械和器材制造业（含光伏锂电设备）", "装备与高技术制造", "C38", False),
    ("IND-SEC-2-ELECTRONIC", "计算机、通信和其他电子设备制造业", "装备与高技术制造", "C39", False),
    ("IND-SEC-2-INSTRUMENT", "仪器仪表及其他制造业", "装备与高技术制造", "C40-C42", False),
    ("IND-SEC-2-POWERHEAT", "电力、热力的生产和供应业", "能源公用事业", "D44", False),
    ("IND-SEC-2-GASWATER", "燃气及水生产和供应业", "能源公用事业", "D45-D46", False),
    ("IND-SEC-2-CONST", "建筑业", "建筑业", "E47-E50", False),
    ("IND-SEC-3-TRANS", "交通运输、仓储和邮政业（含充换电配套）", "第三产业", "G53-G60", False),
    ("IND-SEC-3-ICT", "信息传输、软件和信息技术服务业（含数据中心）", "第三产业", "I63-I65", False),
    ("IND-SEC-3-COMM", "批发零售与住宿餐饮业", "第三产业", "F51-F52,H61-H62", False),
    ("IND-SEC-3-SERV", "金融、房地产及公共服务业", "第三产业", "J-S", False),
    ("IND-RES-HOUSEHOLD", "城乡居民生活用电部门", "居民生活", "RES", False),
]

FUELS_AND_MINERALS = [
    ("FUEL-COAL-THERMAL", "动力煤", ["电煤", "原煤", "混煤", "煤炭", "Thermal Coal"], "primary_fuel"),
    ("FUEL-OIL-CRUDE", "原油与成品油", ["布伦特原油", "WTI", "天然原油", "石油", "Crude Oil"], "primary_fuel"),
    ("FUEL-GAS-PIPE", "管道天然气", ["气态天然气", "天然气", "亨利中心", "TTF", "Natural Gas"], "primary_fuel"),
    ("FUEL-GAS-LNG", "液化天然气（LNG）", ["LNG", "进口液化天然气"], "primary_fuel"),
    ("FUEL-URANIUM", "核燃料（天然铀）", ["Uranium"], "primary_fuel"),
    ("FUEL-HYDROGEN", "氢能与绿氢合成氨", ["绿电制氢", "Hydrogen"], "secondary_carrier"),
    ("MIN-COPPER", "铜矿与精炼铜", ["铜精矿", "Copper"], "critical_mineral"),
    ("MIN-LITHIUM", "锂资源（碳酸锂/锂辉石）", ["碳酸锂", "Lithium"], "critical_mineral"),
    ("MIN-NICKEL", "镍资源", ["Nickel"], "critical_mineral"),
    ("MIN-COBALT", "钴资源", ["Cobalt"], "critical_mineral"),
    ("MIN-POLYSILICON", "多晶硅与工业硅原料", ["多晶硅", "工业硅", "Polysilicon"], "critical_mineral"),
    ("MIN-RAREEARTH", "稀土永磁材料", ["稀土", "Rare Earths"], "critical_mineral"),
]

TECH_AGENTS = [
    ("TECH-GEN-COAL", "燃煤发电机组（含灵活性深调改造）", ["煤电", "火力发电", "火电", "统调煤机"], "generation"),
    ("TECH-GEN-GAS", "燃气轮机发电机组", ["气电", "燃气发电", "调峰气电"], "generation"),
    ("TECH-GEN-HYDRO", "常规水力发电机组（径流/季调节/年调节）", ["水电", "水力发电", "水能"], "generation"),
    ("TECH-GEN-NUCLEAR", "核能发电机组", ["核电", "核能发电"], "generation"),
    ("TECH-GEN-WIND", "陆上风力发电", ["风电", "陆上风电"], "generation"),
    ("TECH-GEN-OFFWIND", "海上风力发电", ["海上风电", "海风"], "generation"),
    ("TECH-GEN-SOLAR", "集中式光伏发电", ["集中式光伏", "太阳能发电", "光伏"], "generation"),
    ("TECH-GEN-DPV", "分布式光伏（户用与工商业屋顶）", ["分布式光伏", "屋顶光伏"], "generation"),
    ("TECH-GEN-BIOMASS", "生物质发电", ["生物质"], "generation"),
    ("TECH-DC-TRAIN", "AI大模型预训练智算集群", ["智算训练集群", "超算中心", "AIDC训练"], "new_load"),
    ("TECH-DC-INFER", "AI在线推理算力集群", ["推理算力", "边缘推理集群"], "new_load"),
    ("TECH-DC-GEN", "通用云计算与政务存储数据中心", ["通用数据中心", "IDC机房", "算力中心"], "new_load"),
    ("TECH-LOAD-EV-SLOW", "居民社区私家慢充电动汽车", ["私家慢充", "社区充电桩"], "new_load"),
    ("TECH-LOAD-EV-FAST", "网约出租与公共直流快充网络", ["公共快充", "超充站"], "new_load"),
    ("TECH-LOAD-EV-FLEET", "公交物流与重卡充换电场站（含V2G）", ["重卡换电", "公交充电", "车网互动", "V2G"], "new_load"),
    ("TECH-LOAD-HVAC", "建筑降温空调与冬季电采暖热泵负荷", ["降温负荷", "采暖负荷", "中央空调", "热泵"], "new_load"),
    ("TECH-STORAGE-PSH", "抽水蓄能电站", ["抽蓄", "抽水蓄能"], "flexibility_storage"),
    ("TECH-STORAGE-LFP", "短时磷酸铁锂电化学储能（2—4h）", ["新型储能", "电化学储能", "独立储能", "用户侧储能"], "flexibility_storage"),
    ("TECH-STORAGE-LDES", "长时储能系统（液流/压缩空气/储热 8h+）", ["长时储能", "压缩空气储能", "液流电池"], "flexibility_storage"),
    ("TECH-FLEX-VPP", "虚拟电厂与负荷聚合商", ["虚拟电厂", "VPP", "负荷聚合商"], "flexibility_demand"),
    ("TECH-FLEX-INDDR", "工业错峰与可中断柔性负荷", ["需求响应", "工业错峰", "可调节负荷"], "flexibility_demand"),
    ("TECH-FLEX-MICROGRID", "绿电直连、零碳园区与源网荷储一体化项目", ["绿电直连", "零碳园区", "源网荷储一体化", "智能微网"], "new_business_mode"),
]

POLICY_MECHANISMS = [
    ("POL-MECH-CAP-PRICE", "煤电与调节电源容量电价/容量补偿机制", ["容量电价", "容量市场", "固定成本回收"]),
    ("POL-MECH-TOU-TARIFF", "分时电价与尖峰/深谷浮动电价机制", ["分时电价", "尖峰电价", "深谷电价", "峰谷价差"]),
    ("POL-MECH-SPOT-MKT", "电力现货市场（日前/实时节点与分区电价）", ["电力现货", "日前市场", "负电价"]),
    ("POL-MECH-CONTRACT", "电力与能源保供中长期合同机制", ["中长期交易", "保供中长期合同", "煤炭长协"]),
    ("POL-MECH-ANCILLARY", "电力辅助服务市场（调峰/调频/爬坡/备用）", ["辅助服务", "深度调峰补偿", "转动惯量"]),
    ("POL-MECH-DR-INCENTIVE", "市场化需求响应激励与虚拟电厂交易规则", ["需求响应补贴", "虚拟电厂入市"]),
    ("POL-MECH-RPS-GEC", "可再生能源消纳责任权重与绿证（GEC）制度", ["消纳责任权重", "绿证", "绿色电力证书"]),
    ("POL-MECH-CARBON-DUAL", "能耗双控向碳排放双控全面转型与电碳协同", ["碳排放双控", "碳市场", "绿电碳扣减"]),
    ("POL-MECH-GRID-OPEN", "电网与油气管网设施公平开放监管", ["电网公平开放", "配电网承载力"]),
    ("POL-MECH-HAINAN-FTP", "海南自由贸易港封关运作与产业税收政策", ["海南封关", "零关税", "加工增值免关税"]),
]

INSTITUTIONS_AND_JOURNALS = [
    ("DOC-SRC-IEA", "国际能源署（IEA）", "international_org", "https://www.iea.org/"),
    ("DOC-SRC-EIA", "美国能源信息署（EIA）", "government_agency", "https://www.eia.gov/"),
    ("DOC-SRC-EMBER", "Ember 全球电力智库", "research_institute", "https://ember-energy.org/"),
    ("DOC-SRC-NREL", "美国国家可再生能源实验室（NREL ATB）", "national_lab", "https://atb.nrel.gov/"),
    ("DOC-SRC-LBNL", "劳伦斯伯克利国家实验室（LBNL）", "national_lab", "https://eta.lbl.gov/"),
    ("DOC-SRC-EPRI", "美国电力科学研究院（EPRI）", "research_institute", "https://www.epri.com/"),
    ("DOC-SRC-OPENAI", "OpenAI（前沿大模型推理电耗与水耗实测）", "frontier_ai_lab", "https://openai.com/"),
    ("DOC-SRC-GOOGLE", "Google（Gemini与云数据中心能效遥测）", "frontier_ai_lab", "https://sustainability.google/"),
    ("DOC-SRC-MSFT", "Microsoft Research（前沿推理能耗与闭环冷却研究）", "frontier_ai_lab", "https://www.microsoft.com/en-us/research/"),
    ("DOC-SRC-NERC", "北美电力可靠性委员会（NERC）", "reliability_org", "https://www.nerc.com/"),
    ("DOC-SRC-ENTSOE", "欧洲输电系统运营商联盟（ENTSO-E）", "system_operator", "https://www.entsoe.eu/"),
    ("DOC-SRC-IRENA", "国际可再生能源署（IRENA）", "international_org", "https://www.irena.org/"),
    ("DOC-SRC-OIES", "牛津能源研究所（OIES）", "research_institute", "https://www.oxfordenergy.org/"),
    ("DOC-SRC-OPSD", "欧洲开放电力系统数据平台（OPSD）", "open_dataset_org", "https://open-power-system-data.org/"),
    ("DOC-SRC-PJM", "北美 PJM / CAISO 区域输电组织容量评估", "system_operator", "https://www.pjm.com/"),
    ("DOC-SRC-NEA", "中国国家能源局（NEA）", "government_agency", "https://www.nea.gov.cn/"),
    ("DOC-SRC-NDRC", "中国国家发展改革委（NDRC）", "government_agency", "https://www.ndrc.gov.cn/"),
    ("DOC-SRC-NBS", "中国国家统计局（NBS）", "government_agency", "https://www.stats.gov.cn/"),
    ("DOC-SRC-CEC", "中国电力企业联合会（中电联 CEC）", "industry_association", "https://www.cec.org.cn/"),
    ("DOC-SRC-CAICT", "中国信息通信研究院（信通院）", "research_institute", "http://www.caict.ac.cn/"),
    ("DOC-SRC-EPPEI", "电力规划设计总院（EPPEI）", "planning_institute", "http://www.eppei.com/"),
    ("DOC-SRC-CREIEI", "水电水利规划设计总院（CREIEI）", "planning_institute", "http://www.creiei.cn/"),
    ("DOC-SRC-CPIA", "中国光伏行业协会（CPIA）", "industry_association", "http://www.chinapv.org.cn/"),
    ("DOC-JNL-CSEE", "《中国电机工程学报》", "academic_journal", "0258-8013"),
    ("DOC-JNL-AEPS", "《电力系统自动化》", "academic_journal", "1000-1026"),
    ("DOC-JNL-PST", "《电网技术》", "academic_journal", "1000-3673"),
    ("DOC-JNL-IEEETPWRS", "IEEE Transactions on Power Systems", "academic_journal", "0885-8950"),
    ("DOC-JNL-ENERECON", "Energy Economics", "academic_journal", "0140-9883"),
]

ENTITY_ALIAS_NORMALIZATION = {
    "TECH-HVAC-LOAD": "TECH-LOAD-HVAC",
    "TECH-EV-V2G": "TECH-LOAD-EV-FLEET",
    "POL-MECH-TOU-PRICE": "POL-MECH-TOU-TARIFF",
    "IND-MFG-NONFERROUS": "IND-SEC-2-NONFERROUS",
    "REG-CN-ALL": "REG-GLB-CHN",
    "SRC-ORG-IEA": "DOC-SRC-IEA",
    "SRC-ORG-EIA": "DOC-SRC-EIA",
    "SRC-ORG-EMBER": "DOC-SRC-EMBER",
    "SRC-ORG-NREL": "DOC-SRC-NREL",
    "SRC-ORG-LBNL": "DOC-SRC-LBNL",
    "SRC-ORG-NERC": "DOC-SRC-NERC",
    "SRC-ORG-ENTSOE": "DOC-SRC-ENTSOE",
    "SRC-ORG-CEC": "DOC-SRC-CEC",
    "SRC-ORG-OPENAI": "DOC-SRC-OPENAI",
    "SRC-ORG-GOOGLE": "DOC-SRC-GOOGLE",
    "SRC-ORG-MSFT": "DOC-SRC-MSFT",
}

DOC_NUM_RE = re.compile(
    r"(?:中发|国发|国办发|国办函|发改[\u4e00-\u9fff]{1,6}|国能[\u4e00-\u9fff]{1,6}|工信部[\u4e00-\u9fff]{1,6}|财[\u4e00-\u9fff]{1,5})〔\d{4}〕\d+号|国家发展改革委令第\d+号"
)


def slug_doc_num(num: str) -> str:
    clean = re.sub(r"[^\u4e00-\u9fff0-9A-Za-z]+", "-", num).strip("-")
    return f"POL-REF-{clean}"


def main() -> int:
    ONT_DIR.mkdir(parents=True, exist_ok=True)

    regions = [
        {"id": cid, "name": name, "aliases": aliases, "subType": st}
        for cid, name, aliases, st in COUNTRIES + GRID_AND_BASIN_ZONES
    ] + [
        {"id": f"REG-CN-{code}", "name": name, "aliases": [f"{name}省", f"{name}市", f"{name}自治区", code], "subType": "cn_province"}
        for code, name in PROVINCES_31
    ]

    industries = [
        {"id": iid, "name": name, "sectorGroup": grp, "gbCode": gb, "energyIntensive": intensive}
        for iid, name, grp, gb, intensive in BRIDGED_INDUSTRIES_28
    ]

    fuels = [
        {"id": fid, "name": name, "aliases": aliases, "subType": st}
        for fid, name, aliases, st in FUELS_AND_MINERALS
    ]

    tech_agents = [
        {"id": tid, "name": name, "aliases": aliases, "subType": st}
        for tid, name, aliases, st in TECH_AGENTS
    ]

    policies_raw = json.loads((ROOT / "data" / "policies.json").read_text(encoding="utf-8-sig"))
    policy_texts = json.loads((ROOT / "data" / "policy-text" / "index.json").read_text(encoding="utf-8")).get("documents", {})

    policy_entities = [
        {"id": pid, "name": name, "aliases": aliases, "subType": "mechanism"}
        for pid, name, aliases in POLICY_MECHANISMS
    ]
    in_corpus_nums = set()
    for p in policies_raw.get("items", []):
        num = (p.get("docNumber") or p.get("number") or "").strip().replace("[", "〔").replace("]", "〕")
        if num:
            in_corpus_nums.add(num)
        policy_entities.append({
            "id": f"POL-DOC-{p['id']}",
            "policyId": p["id"],
            "name": p["title"],
            "docNumber": num,
            "date": p.get("date") or "",
            "category": p.get("category") or "",
            "subType": "official_document",
        })

    # Register explicitly cited historical predecessor document numbers so 100% of citation chains have canonical nodes
    cited_ext_nums = set()
    for p in policies_raw.get("items", []):
        doc = policy_texts.get(p["id"], {})
        chunks = list(doc.get("paragraphs") or [])
        for att in (doc.get("attachments") or []):
            chunks.extend(att.get("paragraphs") or [])
        blob = "\n".join(str(x) for x in chunks).replace("[", "〔").replace("]", "〕")
        for fn in DOC_NUM_RE.findall(blob):
            if fn not in in_corpus_nums:
                cited_ext_nums.add(fn)
    for ext_num in sorted(cited_ext_nums):
        policy_entities.append({
            "id": slug_doc_num(ext_num),
            "name": f"前序引用政策文件（{ext_num}）",
            "docNumber": ext_num,
            "subType": "predecessor_cited_document",
        })

    lit_sources = [
        {"id": lid, "name": name, "subType": st, "ref": ref}
        for lid, name, st, ref in INSTITUTIONS_AND_JOURNALS
    ]
    intl_reports_path = ROOT / "data" / "literature" / "intl-reports.json"
    if intl_reports_path.is_file():
        intl_rep = json.loads(intl_reports_path.read_text("utf-8"))
        for rep in intl_rep.get("reports", []):
            lit_sources.append({
                "id": f"DOC-REP-{rep['reportId']}",
                "name": f"{rep['orgZh']}《{rep['title']}》",
                "subType": "flagship_report",
                "ref": rep["url"],
            })

    series_cat = json.loads((ROOT / "data" / "lab-series" / "catalog.json").read_text(encoding="utf-8"))
    verified_params = json.loads((ROOT / "data" / "literature" / "verified-parameters.json").read_text(encoding="utf-8"))
    energy_series = json.loads((ROOT / "data" / "energy.json").read_text(encoding="utf-8")).get("series", [])
    prov_series = json.loads((ROOT / "data" / "provinces.json").read_text(encoding="utf-8")).get("series", [])

    metrics = []
    for s in series_cat.get("series", []):
        metrics.append({
            "id": f"METRIC-LS-{s['code']}",
            "code": s["code"],
            "name": s["name"],
            "topic": s["topic"],
            "region": s["region"],
            "frequency": s["frequency"],
            "unit": s["unit"],
            "subType": "observed_series",
        })
    for s in energy_series + prov_series:
        metrics.append({
            "id": f"METRIC-EN-{s['id']}",
            "code": s["id"],
            "name": s["name"],
            "topic": f"一次能源与分省供给({s.get('kind', '')})",
            "region": s.get("region") or s.get("scope") or "全球",
            "frequency": s.get("frequency") or "月度",
            "unit": s.get("unit") or "",
            "commodity": s.get("commodity") or "",
            "subType": "primary_energy_series",
        })
    for w_code, w_name, w_unit in [
        ("METRIC-WX-CDD26", "月度/日度降温度日数（CDD26，基准26℃）", "℃·日"),
        ("METRIC-WX-CDD24", "月度/日度降温度日数（CDD24，基准24℃）", "℃·日"),
        ("METRIC-WX-HDD18", "月度/日度采暖度日数（HDD18，基准18℃）", "℃·日"),
        ("METRIC-WX-PRECANOM", "重点水电流域月度降水距平百分比", "%"),
        ("METRIC-WX-SOLAR", "地面短波太阳辐射日均值", "MJ/m²"),
    ]:
        metrics.append({
            "id": w_code,
            "code": w_code,
            "name": w_name,
            "topic": "气象水文",
            "region": "14个负荷中心与水电流域代表站",
            "frequency": "日/月",
            "unit": w_unit,
            "subType": "weather_reanalysis_metric",
        })
    for pm in verified_params.get("entries", []):
        raw_eid = pm["entityId"]
        norm_eid = ENTITY_ALIAS_NORMALIZATION.get(raw_eid, raw_eid)
        metrics.append({
            "id": pm["paramId"],
            "code": pm["paramId"],
            "name": pm["name"],
            "topic": pm["category"],
            "region": pm["region"],
            "frequency": "基准参数",
            "unit": pm["unit"],
            "boundEntityId": norm_eid,
            "subType": "technical_economic_parameter",
        })

    cst_now = datetime.now(timezone(timedelta(hours=8))).strftime("%Y-%m-%dT%H:%M:%S+08:00")
    glossary = {
        "schemaVersion": 1,
        "updatedAt": cst_now,
        "designPolicy": "一期仅允许基于结构化规则精确映射的四类机械可验证关系入图，严禁未经核验的自由文本猜测三元组进入线上图谱。",
        "categorySummary": {
            "region": {"label": "地理与电网/流域区域", "count": len(regions)},
            "industry": {"label": "国民经济归并行业（29项含总量与居民）", "count": len(industries)},
            "fuel_mineral": {"label": "一次能源与关键转型矿产", "count": len(fuels)},
            "tech_agent": {"label": "电源、新型负荷与灵活调节技术主体", "count": len(tech_agents)},
            "policy_mechanism": {"label": "市场机制与国家能源电力政策文件", "count": len(policy_entities)},
            "literature_report": {"label": "核心学术期刊与权威研究机构及旗舰报告", "count": len(lit_sources)},
            "metric_parameter": {"label": "统计观测序列与技术经济基准参数", "count": len(metrics)},
        },
        "totalEntities": (
            len(regions) + len(industries) + len(fuels) + len(tech_agents)
            + len(policy_entities) + len(lit_sources) + len(metrics)
        ),
        "phase1DeterministicRelations": [
            {
                "relationId": "REL-METRIC-BELONGS-TO",
                "label": "指标归属区域/行业/技术主体",
                "headTypes": ["metric_parameter"],
                "tailTypes": ["region", "industry", "fuel_mineral", "tech_agent", "policy_mechanism"],
                "verificationRule": "由统计目录 catalog.json、energy.json 与参数表 entityId 字段 100% 确定性映射",
            },
            {
                "relationId": "REL-POLICY-EVOLVES-OR-TARGETS",
                "label": "政策文号引用演进与明确监管对象",
                "headTypes": ["policy_mechanism"],
                "tailTypes": ["policy_mechanism", "tech_agent", "industry", "fuel_mineral"],
                "verificationRule": "由公文正文显式引用发文字号及政策标题/结构化适用对象字段精确生成",
            },
            {
                "relationId": "REL-DOC-SUPPORTS-PARAMETER",
                "label": "文献/权威报告实证支撑参数值",
                "headTypes": ["literature_report", "policy_mechanism"],
                "tailTypes": ["metric_parameter"],
                "verificationRule": "由已核录参数表 verified-parameters.json 精确绑定原文链接、数值区间与引语",
            },
            {
                "relationId": "REL-INDUSTRY-IO-UPSTREAM",
                "label": "产业链投入产出上游高耗电消耗关联",
                "headTypes": ["industry"],
                "tailTypes": ["industry"],
                "verificationRule": "由国家统计局非竞争型投入产出表完全消耗系数与上游拉动占比确定性生成",
            },
        ],
        "entities": {
            "region": regions,
            "industry": industries,
            "fuel_mineral": fuels,
            "tech_agent": tech_agents,
            "policy_mechanism": policy_entities,
            "literature_report": lit_sources,
            "metric_parameter": metrics,
        },
    }

    out_path = ONT_DIR / "entity-glossary.json"
    out_path.write_text(json.dumps(glossary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Built 7-category entity glossary: {glossary['totalEntities']} canonical entities.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
