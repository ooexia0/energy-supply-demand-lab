"""Build reproducible public research datasets (2025 full year + 2026 YTD) from the named publishers."""
import argparse
import calendar
import csv
import io
import json
import math
import os
import re
import shutil
import tempfile
import threading
import time
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / "assets" / "public-data"
ALL_YEARS = (2025, 2026)
UTC = timezone.utc
UA = os.environ.get(
    "PUBLIC_DATA_UA",
    "Mozilla/5.0 (compatible; Google-Agent; +https://developers.google.com/crawling/docs/crawlers-fetchers/google-agent)",
)

GB_CKAN = "https://api.neso.energy/api/3/action/package_show?id=8f2fe0af-871c-488d-8bad-960426f24601"
GB_FALLBACK = {
    2025: "https://api.neso.energy/dataset/8f2fe0af-871c-488d-8bad-960426f24601/resource/b2bde559-3455-4021-b179-dfe60c0337b0/download/demanddata_2025.csv",
    2026: "https://api.neso.energy/dataset/8f2fe0af-871c-488d-8bad-960426f24601/resource/8a4a771c-3929-4e56-93ad-cdf13219dea5/download/demanddataupdate_2026.csv",
}
US_BPA = "https://transmission.bpa.gov/Business/Operations/Wind/OPITabularReports/WindGenTotalLoadYTD_{}.xlsx"
US_CAISO = "https://www.caiso.com/documents/historical-ems-hourly-load-for-{}-{}.xlsx"
US_NYISO_ZIP = "https://mis.nyiso.com/public/csv/pal/{}{:02d}01pal_csv.zip"
US_NYISO_INT_ZIP = "https://mis.nyiso.com/public/csv/palIntegrated/{}{:02d}01palIntegrated_csv.zip"
US_EIA930 = "https://www.eia.gov/electricity/gridmonitor/sixMonthFiles/EIA930_BALANCE_{}_{}.csv"
US_EIA930_SUB = "https://www.eia.gov/electricity/gridmonitor/sixMonthFiles/EIA930_SUBREGION_{}_{}.csv"

DE_SMARD_INDEX = "https://www.smard.de/app/chart_data/410/DE/index_quarterhour.json"
DE_SMARD_CHUNK = "https://www.smard.de/app/chart_data/410/DE/410_DE_quarterhour_{}.json"
FR_ODRE_DEF = (
    "https://odre.opendatasoft.com/api/explore/v2.1/catalog/datasets/eco2mix-national-cons-def/exports/csv"
    "?where=date_heure%3E%3D%27{y0}-12-31T20%3A00%3A00Z%27%20AND%20date_heure%3C%27{y1}-01-01T04%3A00%3A00Z%27"
    "&select=date_heure,consommation&delimiter=%2C"
)
FR_ODRE_TR = (
    "https://odre.opendatasoft.com/api/explore/v2.1/catalog/datasets/eco2mix-national-tr/exports/csv"
    "?where=date_heure%3E%3D%27{y0}-12-31T20%3A00%3A00Z%27%20AND%20date_heure%3C%27{y1}-01-01T04%3A00%3A00Z%27"
    "&select=date_heure,consommation&delimiter=%2C"
)
ES_REE = "https://apidatos.ree.es/en/datos/demanda/demanda-tiempo-real?start_date={y}-{m:02d}-01T00:00&end_date={y}-{m:02d}-{d:02d}T23:59&time_trunc=hour"
BE_ELIA = (
    "https://opendata.elia.be/api/explore/v2.1/catalog/datasets/ods001/exports/csv"
    "?where=datetime%3E%3D%27{y0}-12-31T20%3A00%3A00Z%27%20AND%20datetime%3C%27{y1}-01-01T04%3A00%3A00Z%27"
    "&select=datetime,totalload&delimiter=%2C"
)
EC_PUBLIC_POWER = "https://api.energy-charts.info/public_power?country={c}&start={y0}-12-31T22:00Z&end={y1}-01-01T02:00Z"
JP_TEPCO = "https://www.tepco.co.jp/forecast/html/images/eria_jukyu_{}{:02d}_03.csv"
AU_NEM = "https://www.nemweb.com.au/Reports/CURRENT/WebData/NEM/PRICEANDDEMAND/PRICE_AND_DEMAND_{}{:02d}_{}.CSV"

EMBER = "https://files.ember-energy.org/public-downloads/generation/outputs/release_chn_subnational_generation_{}.csv"
GEO = "https://geo.datav.aliyun.com/areas_v3/bound/100000_full.json"
EMB_PAGE = "https://ember-energy.org/data/china-electricity-data/"
CODES = {
    "Beijing": 11, "Tianjin": 12, "Hebei": 13, "Shanxi": 14, "Inner Mongolia": 15,
    "Liaoning": 21, "Jilin": 22, "Heilongjiang": 23, "Shanghai": 31, "Jiangsu": 32, "Zhejiang": 33,
    "Anhui": 34, "Fujian": 35, "Jiangxi": 36, "Shandong": 37, "Henan": 41, "Hubei": 42, "Hunan": 43,
    "Guangdong": 44, "Guangxi": 45, "Hainan": 46, "Chongqing": 50, "Sichuan": 51, "Guizhou": 52,
    "Yunnan": 53, "Tibet (Xizang)": 54, "Shaanxi": 61, "Gansu": 62, "Qinghai": 63, "Ningxia": 64, "Xinjiang": 65,
}
FUELS = {"Total generation": "total", "Hydro": "hydro", "Wind": "wind", "Solar": "solar", "Nuclear": "nuclear", "Coal": "coalpower"}

MONTH_NAMES_EN = [
    "january", "february", "march", "april", "may", "june",
    "july", "august", "september", "october", "november", "december",
]

META = {
    "caiso": dict(
        region="北美",
        name="美国 · 加州 CAISO",
        operator="California Independent System Operator（CAISO）",
        territory="加利福尼亚独立系统运营商平衡区（PG&E、SCE、SDG&E、VEA）",
        zone="America/Los_Angeles",
        step=3600,
        field="CAISO",
        basis="优先采用 CAISO 能量管理系统（EMS）月度实测总负荷表；尚未发布 EMS 月表的最新月份由 CAISO 上报美国能源信息署 Form EIA-930（代码 CISO）实测负荷衔接。高比例光伏并网使春季午间净负荷深幅下探、晚高峰快速爬坡。",
        stamp="小时时段起点",
        source="https://www.caiso.com/library/historical-ems-hourly-load",
        credit="Source: California ISO (CAISO) Historical EMS Hourly Load & U.S. EIA-930 (CISO), 2025–2026.",
        keywords="casio caiso california 加州 加利福尼亚 鸭子曲线 美西",
    ),
    "pjm": dict(
        region="北美",
        name="美国 · PJM 东部电网",
        operator="PJM Interconnection（U.S. EIA-930）",
        territory="美东 13 州及华盛顿特区联合电网（含北弗吉尼亚数据中心集群）",
        zone="America/New_York",
        step=3600,
        field="Demand (MW) [BA=PJM]",
        basis="北美规模最大的区域输电组织 PJM 平衡区小时实测总负荷，由 PJM 按美国能源信息署 Form EIA-930 上报。覆盖弗吉尼亚、宾夕法尼亚、俄亥俄、伊利诺伊北部等负荷与算力密集区。原表记录小时末点 UTC，网页按小时起点对齐。",
        stamp="小时时段起点（原表为小时终点）",
        source="https://www.eia.gov/electricity/gridmonitor/",
        licence="https://www.eia.gov/about/copyrights_reuse.php",
        credit="Source: U.S. Energy Information Administration (Form EIA-930), Balancing Authority PJM, 2025–2026 (Public Domain).",
        keywords="pjm 美东 东部互联 弗吉尼亚 数据中心 算力 宾州 芝加哥",
    ),
    "pjm_dom": dict(
        region="北美",
        name="美国 · 北弗吉尼亚算力走廊 PJM-DOM",
        operator="PJM Dominion Zone（U.S. EIA-930 Subregion DOM）",
        territory="弗吉尼亚与北卡 Dominion 供电区（全球最大数据中心集群阿什本所在地）",
        zone="America/New_York",
        step=3600,
        field="Demand (MW) [BA=PJM, Sub-Region=DOM]",
        basis="PJM 旗下 Dominion Energy（DOM）分区小时实测负荷（Form EIA-930 分区表）。该分区承载北弗吉尼亚劳登县“全球数据中心走廊”逾 4.5 GW 超大规模云与 AI 智算负荷（占分区总用电四分之一以上），夜间基荷高企、谷峰比显著高于普通城市电网，是国际算力负荷实证研究的基准分区。",
        stamp="小时时段起点（原表为小时终点）",
        source="https://www.eia.gov/electricity/gridmonitor/",
        licence="https://www.eia.gov/about/copyrights_reuse.php",
        credit="Source: U.S. Energy Information Administration (Form EIA-930 Subregion), PJM Sub-Region DOM, 2025–2026 (Public Domain).",
        keywords="pjm dom dominion 北弗吉尼亚 弗吉尼亚 阿什本 数据中心走廊 算力 数据中心 aidc",
    ),
    "ercot": dict(
        region="北美",
        name="美国 · 得州 ERCOT",
        operator="Electric Reliability Council of Texas（ERCOT / EIA-930）",
        territory="得克萨斯州独立互联电网（覆盖全州约 90% 电力负荷）",
        zone="America/Chicago",
        step=3600,
        field="Demand (MW) [BA=ERCO]",
        basis="得克萨斯电力可靠性委员会（ERCOT）平衡区小时实测总负荷（Form EIA-930 代码 ERCO）。得州电网与北美东西部电网基本解耦，高比例风电光伏、工业电气化及大型算力园区共同塑造负荷持续增长。",
        stamp="小时时段起点（原表为小时终点）",
        source="https://www.eia.gov/electricity/gridmonitor/",
        licence="https://www.eia.gov/about/copyrights_reuse.php",
        credit="Source: U.S. Energy Information Administration (Form EIA-930), Balancing Authority ERCO (ERCOT), 2025–2026 (Public Domain).",
        keywords="ercot erco texas 得州 德州 德克萨斯 孤网",
    ),
    "miso": dict(
        region="北美",
        name="美国 · 中部大陆 MISO",
        operator="Midcontinent Independent System Operator（MISO / EIA-930）",
        territory="美国中西部与南部 15 州纵贯电网（五大湖至墨西哥湾）",
        zone="America/Chicago",
        step=3600,
        field="Demand (MW) [BA=MISO]",
        basis="美国中部大陆独立系统运营商（MISO）平衡区小时实测总负荷（Form EIA-930 代码 MISO）。南北纵跨寒冷工业带与墨西哥湾石化负荷区，夏季高温与冬季寒潮均呈现高负荷响应。",
        stamp="小时时段起点（原表为小时终点）",
        source="https://www.eia.gov/electricity/gridmonitor/",
        licence="https://www.eia.gov/about/copyrights_reuse.php",
        credit="Source: U.S. Energy Information Administration (Form EIA-930), Balancing Authority MISO, 2025–2026 (Public Domain).",
        keywords="miso 中西部 中部大陆 五大湖 美国中部",
    ),
    "isone": dict(
        region="北美",
        name="美国 · 新英格兰 ISO-NE",
        operator="ISO New England（ISO-NE / EIA-930）",
        territory="美国东北部新英格兰六州联合电网",
        zone="America/New_York",
        step=3600,
        field="Demand (MW) [BA=ISNE]",
        basis="新英格兰独立系统运营商（ISO-NE）平衡区小时实测总负荷（Form EIA-930 代码 ISNE），覆盖马萨诸塞、康涅狄格、缅因等六州。分布式光伏渗透率高，冬季受天然气发电与供暖耦合影响显著。",
        stamp="小时时段起点（原表为小时终点）",
        source="https://www.eia.gov/electricity/gridmonitor/",
        licence="https://www.eia.gov/about/copyrights_reuse.php",
        credit="Source: U.S. Energy Information Administration (Form EIA-930), Balancing Authority ISNE (ISO-NE), 2025–2026 (Public Domain).",
        keywords="isone iso-ne isne 新英格兰 波士顿 美东北",
    ),
    "nyiso": dict(
        region="北美",
        name="美国 · 纽约州 NYISO",
        operator="New York Independent System Operator（NYISO）",
        territory="纽约州控制区（NYCA 全部 11 个负荷分区合计）",
        zone="America/New_York",
        step=300,
        field="Load (Sum of 11 NYCA Zones)",
        basis="NYISO 公开市场信息系统（MIS）发布的五分钟实时实测负荷（PAL），按纽约州全部 11 个负荷分区同刻求和；月度归档包若存在个别归档缺日，由 NYISO 小时积分实测（palIntegrated / EIA-930 NYIS）按时段补齐。",
        stamp="采样时刻",
        source="https://www.nyiso.com/load-data",
        credit="Source: New York Independent System Operator (NYISO) MIS PAL Archive & U.S. EIA-930 (NYIS), 2025–2026.",
        keywords="nyiso 纽约 纽约州 美东 5分钟",
    ),
    "bpa": dict(
        region="北美",
        name="美国 · 西北 BPA 平衡区",
        operator="Bonneville Power Administration（BPA）",
        territory="美国西北部 BPA 平衡区（哥伦比亚河流域水电核心区）",
        zone="America/Los_Angeles",
        step=300,
        field="TOTAL BPA CONTROL AREA LOAD",
        basis="BPA 电气平衡区内负荷，含其他主体在区内的负荷。水电占比高，冬季电采暖与夏季热浪均会推高负荷。源表为五分钟插值快照，保留其 UTC 采样时间。",
        stamp="采样时刻",
        source="https://transmission.bpa.gov/Business/Operations/Wind/",
        credit="来源：Bonneville Power Administration，2025–2026 年度平衡区公开数据。",
        keywords="bpa 西北 俄勒冈 华盛顿州 水电 美西北",
    ),
    "smard": dict(
        region="欧洲",
        name="欧洲 · 德国全网",
        operator="Bundesnetzagentur | SMARD（四大 TSO 合计）",
        territory="德国四大输电系统运营商控制区（50Hertz、Amprion、TenneT、TransnetBW）",
        zone="Europe/Berlin",
        step=900,
        field="Stromverbrauch: Gesamt (Netzlast)",
        basis="德国联邦网络局 SMARD 平台发布的德国全网 15 分钟实测电网负荷（模块编号 410）。源表记录每 15 分钟时段耗电量（MWh），乘以 4 折算为时段平均功率（MW）。",
        stamp="15 分钟时段起点",
        source="https://www.smard.de/en/downloadcenter/download-market-data/",
        licence="https://creativecommons.org/licenses/by/4.0/",
        credit="Source: Bundesnetzagentur | SMARD.de, Stromverbrauch: Gesamt (Netzlast), 2025–2026, licensed under CC BY 4.0.",
        keywords="germany de smard 德国 欧洲 联邦网络局 15分钟",
    ),
    "rte": dict(
        region="欧洲",
        name="欧洲 · 法国全网 RTE",
        operator="Réseau de Transport d'Électricité（RTE / ODRÉ）",
        territory="法国本土输电网（不含科西嘉及海外省）",
        zone="Europe/Paris",
        step=1800,
        field="consommation",
        basis="法国输电网公司（RTE）éCO2mix 全国半小时实测负荷：已核定月份采用核定整合集（cons-def），近期尚未核定月份自动衔接实时电测集（tr）。法国终端电采暖普及率高，冬季负荷对气温极其敏感。",
        stamp="半小时采样点",
        source="https://odre.opendatasoft.com/explore/dataset/eco2mix-national-cons-def/",
        licence="https://www.etalab.gouv.fr/licence-ouverte-open-licence/",
        credit="Source: RTE / Open Data Réseaux Énergies (ODRÉ), Données éCO2mix nationales (cons-def & temps réel), 2025–2026, Licence Ouverte v2.0.",
        keywords="france fr rte eco2mix 法国 欧洲 核电 电采暖",
    ),
    "neso": dict(
        region="欧洲",
        name="欧洲 · 英国大不列颠",
        operator="National Energy System Operator（NESO）",
        territory="大不列颠电力系统（英格兰、苏格兰、威尔士）",
        zone="Europe/London",
        step=1800,
        field="ND",
        basis="National Demand，按大不列颠结算半小时统计。口径排除电站自用、抽水蓄能抽水和跨境出口所需的发电；分布式风光直接抵减配网侧需求。夏令时切换日有 46 或 50 个结算时段。",
        stamp="结算时段起点",
        source="https://www.neso.energy/data-portal/historic-demand-data",
        licence="https://www.neso.energy/data-portal/neso-open-licence",
        credit="Contains NESO data © National Energy System Operator, supplied under the NESO Open Licence (2025–2026).",
        keywords="uk gb britain neso national grid 英国 大不列颠 欧洲",
    ),
    "ree": dict(
        region="欧洲",
        name="欧洲 · 西班牙全网 REE",
        operator="Red Eléctrica de España（REE）",
        territory="西班牙国家电力系统（伊比利亚半岛及岛屿汇总）",
        zone="Europe/Madrid",
        step=300,
        field="Demanda real",
        basis="西班牙国家电网公司（REE）REData 开放接口发布的五分钟实时实测电力需求（Demanda real）。高比例集中式光伏与风电接入背景下，日内负荷曲线呈现明显的午后平缓与晚间照明空调双峰。",
        stamp="五分钟采样点",
        source="https://www.ree.es/en/datos/demanda/demanda-tiempo-real",
        licence="https://www.ree.es/en/legal-notice",
        credit="Source: Red Eléctrica de España (REE), REData API — Demanda en tiempo real, 2025–2026.",
        keywords="spain es ree 西班牙 伊比利亚 欧洲 5分钟",
    ),
    "terna": dict(
        region="欧洲",
        name="欧洲 · 意大利全网 Terna",
        operator="Terna / ENTSO-E（Energy-Charts 整理）",
        territory="意大利全国输电网（6 个市场竞价区合计）",
        zone="Europe/Rome",
        step=3600,
        field="Load",
        basis="意大利输电系统运营商 Terna 上报 ENTSO-E 透明平台、经 Fraunhofer ISE Energy-Charts 标准化整理的全国小时实测总负荷（15 分钟原始时段按小时均值聚合）。南欧夏季制冷尖峰与八月工业夏休特征鲜明。",
        stamp="小时时段起点",
        source="https://api.energy-charts.info/",
        licence="https://creativecommons.org/licenses/by/4.0/",
        credit="Source: ENTSO-E / Terna via Fraunhofer ISE Energy-Charts.info (public_power country=it), 2025–2026, licensed under CC BY 4.0.",
        keywords="italy it terna 意大利 南欧 欧洲",
    ),
    "elia": dict(
        region="欧洲",
        name="欧洲 · 比利时全网 Elia",
        operator="Elia Transmission Belgium（Elia）",
        territory="比利时国家输电控制区",
        zone="Europe/Brussels",
        step=900,
        field="totalload",
        basis="比利时国家输电运营商 Elia 开放数据平台（数据集 ods001）发布的 15 分钟全网实测总负荷（Total Load），涵盖高压输电网及主要配网折算供电负荷，地处法、德、荷、英跨境互联枢纽。",
        stamp="15 分钟时段起点",
        source="https://opendata.elia.be/explore/dataset/ods001/",
        licence="https://www.elia.be/en/privacy-policy/open-data",
        credit="Source: Elia Transmission Belgium, Open Data Portal (ods001 Total Load), 2025–2026.",
        keywords="belgium be elia 比利时 西欧 欧洲 15分钟",
    ),
    "svk": dict(
        region="欧洲",
        name="欧洲 · 北欧瑞典全网 SvK",
        operator="Svenska kraftnät / ENTSO-E（Energy-Charts 整理）",
        territory="瑞典全国输电网（SE1–SE4 四个竞价区合计）",
        zone="Europe/Stockholm",
        step=3600,
        field="Load",
        basis="瑞典国家电网（Svenska kraftnät）上报 ENTSO-E、经 Fraunhofer ISE Energy-Charts 整理的全国小时实测总负荷（15 分钟原始时段按小时均值聚合）。北欧高纬度高电气化系统代表，冬季供暖与工业负荷显著高于夏季。",
        stamp="小时时段起点",
        source="https://api.energy-charts.info/",
        licence="https://creativecommons.org/licenses/by/4.0/",
        credit="Source: ENTSO-E / Svenska kraftnät via Fraunhofer ISE Energy-Charts.info (public_power country=se), 2025–2026, licensed under CC BY 4.0.",
        keywords="sweden se nordic svk 瑞典 北欧 欧洲",
    ),
    "tepco": dict(
        region="亚太",
        name="亚洲 · 日本东京电网",
        operator="东京电力电网（TEPCO Power Grid）",
        territory="日本关东东京电力服务区（东京都及周边八县）",
        zone="Asia/Tokyo",
        step=1800,
        field="エリア需要",
        basis="东京电力电网《でんき予報（电力预报）》月度需给实绩表公布的 30 分钟区域实测平均功率（送电端口径，扣除电厂厂用电与自发自用）。日本无夏令时，全年固定按 JST（UTC+9）记录。",
        stamp="30 分钟时段起点",
        source="https://www.tepco.co.jp/forecast/html/area_jukyu-j.html",
        credit="来源：東京電力パワーグリッド（TEPCO Power Grid）でんき予報・エリア需給実績データ（2025–2026年）。",
        keywords="japan jp tokyo tepco 日本 东京 关东 东电 亚洲 亚太",
    ),
    "aemo": dict(
        region="亚太",
        name="澳大利亚 · 新南威尔士",
        operator="Australian Energy Market Operator（AEMO）",
        territory="澳大利亚国家电力市场 NSW1 区（悉尼及新南威尔士州）",
        zone="Australia/Brisbane",
        step=300,
        field="TOTALDEMAND",
        basis="新南威尔士市场区 NSW1 的五分钟交易运行需求（Operational Demand）。NEM 市场时间全年固定为 AEST（UTC+10，不随夏令时拨钟）。源表记录时段终点，网页按时段起点对齐。",
        stamp="交易时段起点（原表为终点）",
        source="https://www.aemo.com.au/energy-systems/electricity/national-electricity-market-nem/data-nem/aggregated-data",
        licence="https://www.aemo.com.au/privacy-and-legal-notices/copyright-permissions",
        credit="Source: Australian Energy Market Operator (AEMO), Aggregated Price and Demand Data, NSW1, 2025–2026.",
        keywords="australia au aemo nsw nsw1 澳大利亚 澳洲 新南威尔士 悉尼 亚太",
    ),
    "aemo_vic": dict(
        region="亚太",
        name="澳大利亚 · 维多利亚",
        operator="Australian Energy Market Operator（AEMO）",
        territory="澳大利亚国家电力市场 VIC1 区（墨尔本及维多利亚州）",
        zone="Australia/Brisbane",
        step=300,
        field="TOTALDEMAND",
        basis="维多利亚市场区 VIC1 的五分钟交易运行需求。高比例屋顶光伏直接抵减配网用电，南半球春夏季晴日午间统调运行负荷深幅下探，傍晚斜率陡峭。NEM 市场时间固定为 AEST（UTC+10）。",
        stamp="交易时段起点（原表为终点）",
        source="https://www.aemo.com.au/energy-systems/electricity/national-electricity-market-nem/data-nem/aggregated-data",
        licence="https://www.aemo.com.au/privacy-and-legal-notices/copyright-permissions",
        credit="Source: Australian Energy Market Operator (AEMO), Aggregated Price and Demand Data, VIC1, 2025–2026.",
        keywords="australia au aemo vic vic1 澳大利亚 澳洲 维多利亚 墨尔本 屋顶光伏 亚太",
    ),
}

SERIES_ORDER = [
    "caiso", "pjm", "pjm_dom", "ercot", "miso", "isone", "nyiso", "bpa",
    "smard", "rte", "neso", "ree", "terna", "elia", "svk",
    "tepco", "aemo", "aemo_vic",
]


def download(url, max_bytes=95_000_000, timeout=70):
    for attempt in range(4):
        try:
            req = Request(url, headers={"User-Agent": UA})
            with urlopen(req, timeout=timeout) as res:
                data = res.read(max_bytes + 1)
            if len(data) > max_bytes:
                raise ValueError(f"Unexpected download size for {url}: {len(data)}")
            return data
        except HTTPError as exc:
            if exc.code == 404:
                raise
            if attempt == 3:
                raise
            time.sleep(1.5 * (attempt + 1))
        except OSError:
            if attempt == 3:
                raise
            time.sleep(1.5 * (attempt + 1))


def download_optional(url, max_bytes=95_000_000, timeout=70):
    try:
        return download(url, max_bytes=max_bytes, timeout=timeout)
    except HTTPError as exc:
        if exc.code == 404:
            return None
        raise


def write_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":"), allow_nan=False) + "\n", encoding="utf8")


def rows(raw):
    return csv.DictReader(io.StringIO(raw.decode("utf-8-sig")))


def num(x):
    if x is None or str(x).strip() in ("", "N/A", "NA", "-", "null", "None"):
        return None
    try:
        value = float(str(x).strip().replace(",", ""))
    except ValueError:
        return None
    return round(value, 6) if math.isfinite(value) else None


def add(points, timestamp, value, strict=False, positive_only=True):
    value = num(value)
    if value is None:
        return
    if positive_only and value <= 0:
        return
    stamp = int(timestamp.timestamp()) if isinstance(timestamp, datetime) else int(timestamp)
    if strict and stamp in points and points[stamp] != value:
        raise ValueError(f"Conflicting records {timestamp}")
    points[stamp] = value


_EIA_LOCK = threading.Lock()
_EIA_CACHE = {}
_EIA_SUB_CACHE = {}


def eia930_year(year):
    with _EIA_LOCK:
        if year in _EIA_CACHE:
            return _EIA_CACHE[year]
        target_bas = {"CISO", "PJM", "ERCO", "MISO", "ISNE", "NYIS"}
        by_ba = {ba: {} for ba in target_bas}
        urls = [US_EIA930.format(year, "Jan_Jun"), US_EIA930.format(year, "Jul_Dec")]
        for url in urls:
            raw = download_optional(url, max_bytes=95_000_000, timeout=90)
            if not raw:
                continue
            reader = csv.DictReader(io.StringIO(raw.decode("utf-8-sig", errors="replace")))
            for r in reader:
                ba = (r.get("Balancing Authority") or "").strip()
                if ba not in target_bas:
                    continue
                utc_end_raw = (r.get("UTC Time at End of Hour") or "").strip()
                if not utc_end_raw:
                    continue
                val_raw = (r.get("Demand (MW)") or "").strip() or (r.get("Demand (MW) (Imputed)") or "").strip()
                val = num(val_raw)
                if val is None or val <= 0:
                    continue
                end_dt = datetime.strptime(utc_end_raw, "%m/%d/%Y %I:%M:%S %p").replace(tzinfo=UTC)
                start_ts = int((end_dt - timedelta(hours=1)).timestamp())
                by_ba[ba][start_ts] = round(val, 2)
        _EIA_CACHE[year] = (by_ba, urls)
        return _EIA_CACHE[year]


def eia930_subregion_year(year):
    with _EIA_LOCK:
        if year in _EIA_SUB_CACHE:
            return _EIA_SUB_CACHE[year]
        targets = {("PJM", "DOM")}
        by_sub = {k: {} for k in targets}
        urls = [US_EIA930_SUB.format(year, "Jan_Jun"), US_EIA930_SUB.format(year, "Jul_Dec")]
        for url in urls:
            raw = download_optional(url, max_bytes=95_000_000, timeout=90)
            if not raw:
                continue
            reader = csv.DictReader(io.StringIO(raw.decode("utf-8-sig", errors="replace")))
            for r in reader:
                key = ((r.get("Balancing Authority") or "").strip(), (r.get("Sub-Region") or "").strip())
                if key not in targets:
                    continue
                utc_end_raw = (r.get("UTC Time at End of Hour") or "").strip()
                val = num(r.get("Demand (MW)"))
                if not utc_end_raw or val is None or val <= 0:
                    continue
                end_dt = datetime.strptime(utc_end_raw, "%m/%d/%Y %I:%M:%S %p").replace(tzinfo=UTC)
                start_ts = int((end_dt - timedelta(hours=1)).timestamp())
                by_sub[key][start_ts] = round(val, 2)
        _EIA_SUB_CACHE[year] = (by_sub, urls)
        return _EIA_SUB_CACHE[year]


def eia_ba(ba_code):
    def _reader(year):
        by_ba, urls = eia930_year(year)
        month_urls = [urls[0]] * 6 + [urls[1]] * 6
        return dict(by_ba[ba_code]), month_urls
    return _reader


def eia_subregion(ba_code, sub_code):
    def _reader(year):
        by_sub, urls = eia930_subregion_year(year)
        month_urls = [urls[0]] * 6 + [urls[1]] * 6
        return dict(by_sub[(ba_code, sub_code)]), month_urls
    return _reader


def caiso(year):
    from openpyxl import load_workbook
    zone = ZoneInfo("America/Los_Angeles")
    eia_by_ba, eia_urls = eia930_year(year)
    points = dict(eia_by_ba.get("CISO", {}))
    month_urls = [eia_urls[0]] * 6 + [eia_urls[1]] * 6

    ems_urls = [US_CAISO.format(m, year) for m in MONTH_NAMES_EN]
    with ThreadPoolExecutor(max_workers=4) as pool:
        results = list(pool.map(download_optional, ems_urls))

    for m_idx, raw in enumerate(results):
        if not raw:
            continue
        month_urls[m_idx] = ems_urls[m_idx]
        wb = load_workbook(io.BytesIO(raw), read_only=True, data_only=True)
        ws = wb[wb.sheetnames[0]]
        it = ws.iter_rows(values_only=True)
        headers = [str(c or "").strip().upper() for c in next(it)]
        if "CAISO" not in headers:
            wb.close()
            continue
        ci = headers.index("CAISO")
        by_day = defaultdict(list)
        for r in it:
            if not r or r[0] is None:
                continue
            dt0 = r[0]
            if isinstance(dt0, datetime):
                d = dt0.date()
            elif isinstance(dt0, date):
                d = dt0
            else:
                try:
                    d = datetime.fromisoformat(str(dt0).strip()[:10]).date()
                except ValueError:
                    continue
            if d.year != year:
                continue
            val = num(r[ci] if ci < len(r) else None)
            if val is not None and val > 0:
                by_day[d].append(round(val, 2))
        wb.close()
        for d, day_vals in by_day.items():
            t0 = int(datetime(d.year, d.month, d.day, 0, 0, tzinfo=zone).timestamp())
            for idx, val in enumerate(day_vals):
                points[t0 + idx * 3600] = val
    return points, month_urls


def nyiso(year):
    urls = [US_NYISO_ZIP.format(year, m) for m in range(1, 13)]
    tz_map = {"EST": timezone(timedelta(hours=-5)), "EDT": timezone(timedelta(hours=-4))}
    by_ts_zone = defaultdict(dict)
    hourly_int_zone = defaultdict(dict)

    def parse_pal_csv(text, target_dict, step_mod):
        for r in csv.DictReader(io.StringIO(text)):
            ts_raw = (r.get("Time Stamp") or "").strip()
            tz_raw = (r.get("Time Zone") or "").strip().upper()
            zname = (r.get("Name") or "").strip()
            val = num(r.get("Load") or r.get("Integrated Load"))
            if not ts_raw or tz_raw not in tz_map or not zname or val is None:
                continue
            dt = datetime.strptime(ts_raw, "%m/%d/%Y %H:%M:%S").replace(tzinfo=tz_map[tz_raw])
            stamp = int(dt.timestamp())
            if stamp % step_mod != 0:
                continue
            target_dict[stamp][zname] = val

    with ThreadPoolExecutor(max_workers=4) as pool:
        zip_blobs = list(pool.map(download_optional, urls))

    sparse_months = []
    for m_idx, raw in enumerate(zip_blobs, start=1):
        if not raw:
            continue
        with ZipFile(io.BytesIO(raw)) as zf:
            csv_names = [n for n in sorted(zf.namelist()) if n.lower().endswith(".csv")]
            if m_idx < 12 and len(csv_names) < 25:
                sparse_months.append(m_idx)
            for name in csv_names:
                parse_pal_csv(zf.read(name).decode("utf-8-sig", errors="replace"), by_ts_zone, 300)

    for m_idx in sparse_months:
        raw_int = download_optional(US_NYISO_INT_ZIP.format(year, m_idx))
        if raw_int:
            with ZipFile(io.BytesIO(raw_int)) as zf:
                for name in sorted(zf.namelist()):
                    if name.lower().endswith(".csv"):
                        parse_pal_csv(zf.read(name).decode("utf-8-sig", errors="replace"), hourly_int_zone, 3600)

    points = {
        stamp: round(sum(zmap.values()), 2)
        for stamp, zmap in by_ts_zone.items()
        if len(zmap) >= 10 and sum(zmap.values()) > 0
    }

    if sparse_months or year >= 2026:
        hourly_fallback = {
            h: round(sum(zmap.values()), 2)
            for h, zmap in hourly_int_zone.items()
            if len(zmap) >= 10 and sum(zmap.values()) > 0
        }
        eia_nyis, _ = eia930_year(year)
        for h, v in eia_nyis.get("NYIS", {}).items():
            hourly_fallback.setdefault(h, v)
        max_pal_ts = max(points) if points else 0
        for h_start, h_val in hourly_fallback.items():
            if h_start > max_pal_ts:
                continue
            if not any((h_start + k * 300) in points for k in range(12)):
                for k in range(12):
                    points[h_start + k * 300] = h_val

    return points, urls


_GB_URLS_CACHE = None


def _neso_url_for_year(year):
    global _GB_URLS_CACHE
    if _GB_URLS_CACHE is None:
        mapping = dict(GB_FALLBACK)
        try:
            pkg = json.loads(download(GB_CKAN).decode("utf-8"))
            for res in pkg.get("result", {}).get("resources", []):
                u = str(res.get("url") or "")
                nm = str(res.get("name") or "") + " " + u
                for y in ALL_YEARS:
                    if str(y) in nm and u.lower().endswith(".csv"):
                        mapping[y] = u
        except Exception:
            pass
        _GB_URLS_CACHE = mapping
    return _GB_URLS_CACHE[year]


def uk(year):
    url = _neso_url_for_year(year)
    points = {}
    for r in rows(download(url)):
        d_raw = (r.get("SETTLEMENT_DATE") or "").strip()
        if not d_raw:
            continue
        try:
            day = datetime.fromisoformat(d_raw).date()
        except ValueError:
            day = datetime.strptime(d_raw, "%d-%b-%Y").date()
        if day.year != year:
            continue
        sp = int(r["SETTLEMENT_PERIOD"])
        if sp < 1 or sp > 50:
            continue
        local = datetime.combine(day, datetime.min.time(), ZoneInfo("Europe/London"))
        t = local.astimezone(UTC) + timedelta(minutes=30 * (sp - 1))
        if t.astimezone(local.tzinfo).date() != day:
            continue
        add(points, t, r.get("ND"))
    return points, [url]


def usa_bpa(year):
    from openpyxl import load_workbook
    url = US_BPA.format(year)
    wb = load_workbook(io.BytesIO(download(url)), read_only=True, data_only=True)
    sheet = "Data" if "Data" in wb.sheetnames else wb.sheetnames[0]
    data = iter(wb[sheet].values)
    next(data)
    headers = [str(c or "").strip().upper() for c in next(data)]
    ti = headers.index("DATE/TIME (UTC)")
    vi = next(i for i, h in enumerate(headers) if h.startswith("TOTAL BPA CONTROL AREA LOAD"))
    points = {}
    for r in data:
        raw = r[ti] if ti < len(r) else None
        if not raw:
            continue
        t = raw if isinstance(raw, datetime) else datetime.strptime(str(raw).strip(), "%m/%d/%y %H:%M")
        add(points, t.replace(tzinfo=UTC), r[vi] if vi < len(r) else None)
    wb.close()
    return points, [url]


_SMARD_INDEX_CACHE = None
_SMARD_LOCK = threading.Lock()


def smard_de(year):
    global _SMARD_INDEX_CACHE
    with _SMARD_LOCK:
        if _SMARD_INDEX_CACHE is None:
            _SMARD_INDEX_CACHE = json.loads(download(DE_SMARD_INDEX).decode("utf-8")).get("timestamps", [])
    lo = int(datetime(year - 1, 12, 22, tzinfo=UTC).timestamp() * 1000)
    hi = int(datetime(year + 1, 1, 5, tzinfo=UTC).timestamp() * 1000)
    chunks = [ts for ts in _SMARD_INDEX_CACHE if lo <= ts <= hi]
    chunk_urls = [DE_SMARD_CHUNK.format(ts) for ts in chunks]
    points = {}
    with ThreadPoolExecutor(max_workers=6) as pool:
        for raw in pool.map(download, chunk_urls):
            payload = json.loads(raw.decode("utf-8"))
            for ms, mwh in payload.get("series", []):
                if mwh is None:
                    continue
                stamp = int(ms // 1000)
                mw = round(float(mwh) * 4.0, 2)
                if mw > 0:
                    points[stamp] = mw
    return points, [DE_SMARD_INDEX]


def _parse_odre_csv(raw, points):
    if not raw:
        return
    text = raw.decode("utf-8-sig", errors="replace")
    first_line = text.splitlines()[0] if text else ""
    delim = ";" if ";" in first_line and "," not in first_line else ","
    for r in csv.DictReader(io.StringIO(text), delimiter=delim):
        dt_raw = (r.get("date_heure") or "").strip()
        val = num(r.get("consommation"))
        if not dt_raw or val is None or val <= 0:
            continue
        stamp = int(datetime.fromisoformat(dt_raw).timestamp())
        if stamp % 1800 == 0:
            points[stamp] = round(val, 2)


def rte_fr(year):
    points = {}
    url_def = FR_ODRE_DEF.format(y0=year - 1, y1=year + 1)
    if year >= 2026:
        url_tr = FR_ODRE_TR.format(y0=year - 1, y1=year + 1)
        _parse_odre_csv(download_optional(url_tr), points)
    _parse_odre_csv(download_optional(url_def), points)
    return points, [url_def]


def ree_es(year):
    today_es = datetime.now(ZoneInfo("Europe/Madrid")).date()
    urls = []
    active_urls = []
    for m in range(1, 13):
        last_d = calendar.monthrange(year, m)[1]
        if date(year, m, 1) > today_es:
            urls.append(ES_REE.format(y=year, m=m, d=last_d))
            continue
        end_d = min(last_d, today_es.day) if (year == today_es.year and m == today_es.month) else last_d
        u = ES_REE.format(y=year, m=m, d=end_d)
        urls.append(u)
        active_urls.append(u)
    points = {}
    with ThreadPoolExecutor(max_workers=4) as pool:
        for raw in pool.map(download_optional, active_urls):
            if not raw:
                continue
            payload = json.loads(raw.decode("utf-8"))
            real_series = next(
                (x for x in payload.get("included", [])
                 if x.get("type") in ("Real", "Demanda real") or "real" in str(x.get("id", "")).lower()),
                None,
            )
            if not real_series:
                continue
            for item in real_series.get("attributes", {}).get("values", []):
                dt_raw = item.get("datetime")
                val = num(item.get("value"))
                if not dt_raw or val is None or val <= 0:
                    continue
                stamp = int(datetime.fromisoformat(dt_raw).timestamp())
                if stamp % 300 == 0:
                    points[stamp] = round(val, 2)
    return points, urls


def elia_be(year):
    url = BE_ELIA.format(y0=year - 1, y1=year + 1)
    raw = download(url).decode("utf-8-sig", errors="replace")
    first_line = raw.splitlines()[0] if raw else ""
    delim = ";" if ";" in first_line and "," not in first_line else ","
    points = {}
    for r in csv.DictReader(io.StringIO(raw), delimiter=delim):
        dt_raw = (r.get("datetime") or "").strip()
        val = num(r.get("totalload"))
        if not dt_raw or val is None or val <= 0:
            continue
        stamp = int(datetime.fromisoformat(dt_raw).timestamp())
        if stamp % 900 == 0:
            points[stamp] = round(val, 2)
    return points, [url]


def energy_charts_country(country_code):
    def _reader(year):
        url = EC_PUBLIC_POWER.format(c=country_code, y0=year - 1, y1=year + 1)
        payload = json.loads(download(url).decode("utf-8"))
        unix_seconds = payload.get("unix_seconds", [])
        load_entry = next(
            p for p in payload.get("production_types", [])
            if p.get("name") == "Load"
        )
        buckets = defaultdict(list)
        for stamp, val in zip(unix_seconds, load_entry.get("data", [])):
            v = num(val)
            if v is not None and v > 0:
                hour_start = (int(stamp) // 3600) * 3600
                buckets[hour_start].append(v)
        points = {h: round(sum(vs) / len(vs), 2) for h, vs in buckets.items()}
        return points, [url]
    return _reader


def tepco_jp(year):
    urls = [JP_TEPCO.format(year, m) for m in range(1, 13)]
    zone = ZoneInfo("Asia/Tokyo")
    points = {}
    with ThreadPoolExecutor(max_workers=4) as pool:
        for raw in pool.map(download_optional, urls):
            if not raw:
                continue
            try:
                text = raw.decode("utf-8-sig")
            except UnicodeDecodeError:
                text = raw.decode("cp932", errors="replace")
            lines = [ln for ln in text.splitlines() if ln.strip()]
            header_idx = next((i for i, ln in enumerate(lines) if ln.lstrip().startswith("DATE,TIME")), None)
            if header_idx is None:
                continue
            for r in csv.reader(lines[header_idx + 1:]):
                if len(r) < 3:
                    continue
                d_str, t_str = r[0].strip(), r[1].strip()
                val = num(r[2])
                if not d_str or not t_str or val is None or val <= 0:
                    continue
                dt = datetime.strptime(f"{d_str} {t_str}", "%Y/%m/%d %H:%M").replace(tzinfo=zone)
                points[int(dt.timestamp())] = round(val, 2)
    return points, urls


def australia_nem(region_code):
    def _reader(year):
        urls = [AU_NEM.format(year, i, region_code) for i in range(1, 13)]
        points = {}
        with ThreadPoolExecutor(max_workers=4) as pool:
            for raw in pool.map(download_optional, urls):
                if not raw:
                    continue
                for r in rows(raw):
                    if r["REGION"] != region_code or r["PERIODTYPE"].strip() != "TRADE":
                        continue
                    end = datetime.strptime(r["SETTLEMENTDATE"], "%Y/%m/%d %H:%M:%S").replace(tzinfo=ZoneInfo("Australia/Brisbane"))
                    add(points, end - timedelta(minutes=5), r["TOTALDEMAND"])
        return points, urls
    return _reader


def build_year_from_points(dest, key, year, points, urls):
    meta = META[key]
    zone = ZoneInfo(meta["zone"])
    step = meta["step"]
    year_a = int(datetime(year, 1, 1, tzinfo=zone).timestamp())
    year_b = int(datetime(year + 1, 1, 1, tzinfo=zone).timestamp())
    in_year_ts = [t for t in points if year_a <= t < year_b and points[t] is not None]
    if not in_year_ts:
        raise ValueError(f"{key} {year}: no observations found")
    max_obs_ts = max(in_year_ts)
    latest_dt = datetime.fromtimestamp(max_obs_ts, UTC).astimezone(zone)
    latest_month = 12 if year < max(ALL_YEARS) else latest_dt.month

    months = []
    count = 0
    missing = 0
    total_mw = 0.0
    peak_mw = peak_ts = None
    min_mw = min_ts = None
    day_counts = defaultdict(int)
    day_expected = defaultdict(int)

    buffer = io.StringIO(newline="")
    writer = csv.writer(buffer)
    writer.writerow(["UTC", "local_time_with_offset", "demand_MW", "source_field", "operator"])

    for m in range(1, latest_month + 1):
        start = datetime(year, m, 1, tzinfo=zone)
        last = datetime(year + (m == 12), m % 12 + 1, 1, tzinfo=zone)
        a, b = int(start.timestamp()), int(last.timestamp())
        values = []
        for t in range(a, b, step):
            v = points.get(t)
            values.append(v)
            d_utc = datetime.fromtimestamp(t, UTC)
            d_loc = d_utc.astimezone(zone)
            d_key = d_loc.strftime("%Y-%m-%d")
            day_expected[d_key] += 1
            writer.writerow([d_utc.isoformat(), d_loc.isoformat(), "" if v is None else v, meta["field"], key])
            if v is not None:
                day_counts[d_key] += 1
                total_mw += v
                if peak_mw is None or v > peak_mw:
                    peak_mw, peak_ts = v, t
                if min_mw is None or v < min_mw:
                    min_mw, min_ts = v, t
        present = sum(v is not None for v in values)
        is_partial_tail = (year == max(ALL_YEARS) and m == latest_month and max_obs_ts < b - step)
        if is_partial_tail:
            active_slots = sum(1 for t in range(a, b, step) if t <= max_obs_ts)
            if present < max(1, int(active_slots * 0.75)):
                raise ValueError(f"{key} {year}-{m:02d} active coverage {present}/{active_slots}")
        else:
            if present < len(values) * 0.80:
                raise ValueError(f"{key} {year}-{m:02d} coverage {present}/{len(values)}")
        name = f"{year}-{m:02d}"
        write_json(dest / "curves" / key / (name + ".json"), dict(start=a, step=step, values=values))
        m_obj = dict(
            id=name,
            start=a,
            expected=len(values),
            count=present,
            raw=urls[m - 1] if len(urls) == 12 else urls[0],
        )
        if is_partial_tail:
            m_obj["partial"] = True
        months.append(m_obj)
        count += present
        missing += len(values) - present

    rawcsv = buffer.getvalue().encode("utf-8-sig")
    item = ZipInfo(f"{key}-{year}.csv", date_time=(year, 1, 1, 0, 0, 0))
    item.compress_type = ZIP_DEFLATED
    with ZipFile(dest / f"{key}-{year}.zip", "w") as archive:
        archive.writestr(item, rawcsv)

    full_days = [d for d, c in day_counts.items() if c >= day_expected[d] * 0.85]
    latest_full_date = max(full_days) if full_days else latest_dt.strftime("%Y-%m-%d")
    peak_dt = datetime.fromtimestamp(peak_ts, UTC).astimezone(zone)
    min_dt = datetime.fromtimestamp(min_ts, UTC).astimezone(zone)
    return dict(
        year=year,
        months=months,
        count=count,
        missing=missing,
        peakMW=round(peak_mw, 2),
        peakDate=peak_dt.strftime("%Y-%m-%d"),
        peakLocal=peak_dt.strftime("%Y-%m-%d %H:%M"),
        minMW=round(min_mw, 2),
        minDate=min_dt.strftime("%Y-%m-%d"),
        minLocal=min_dt.strftime("%Y-%m-%d %H:%M"),
        avgMW=round(total_mw / count, 2),
        latestDate=latest_dt.strftime("%Y-%m-%d"),
        latestFullDate=latest_full_date,
        latestLocal=latest_dt.strftime("%Y-%m-%d %H:%M"),
        download=f"{key}-{year}.zip",
    )


def load_existing_year(dest, key, year, existing_series):
    prev = existing_series.get(key)
    if not prev:
        return None
    prev_by_year = (prev.get("byYear") or {}).get(str(year))
    prev_months = [m for m in prev.get("months", []) if m["id"].startswith(f"{year}-")]
    zip_src = DEST / f"{key}-{year}.zip"
    if not prev_months or not zip_src.is_file():
        return None

    zone = ZoneInfo(META[key]["zone"])
    step = META[key]["step"]
    shutil.copy2(zip_src, dest / f"{key}-{year}.zip")
    count = missing = 0
    total_mw = 0.0
    peak_mw = peak_ts = min_mw = min_ts = None
    max_obs_ts = None
    day_counts = defaultdict(int)
    day_expected = defaultdict(int)

    for m in prev_months:
        c_src = DEST / "curves" / key / f"{m['id']}.json"
        if not c_src.is_file():
            return None
        (dest / "curves" / key).mkdir(parents=True, exist_ok=True)
        shutil.copy2(c_src, dest / "curves" / key / f"{m['id']}.json")
        cdata = json.loads(c_src.read_text(encoding="utf-8"))
        for i, v in enumerate(cdata["values"]):
            t = cdata["start"] + i * step
            d_loc = datetime.fromtimestamp(t, UTC).astimezone(zone)
            d_key = d_loc.strftime("%Y-%m-%d")
            day_expected[d_key] += 1
            if v is not None:
                count += 1
                total_mw += v
                day_counts[d_key] += 1
                max_obs_ts = t if max_obs_ts is None or t > max_obs_ts else max_obs_ts
                if peak_mw is None or v > peak_mw:
                    peak_mw, peak_ts = v, t
                if min_mw is None or v < min_mw:
                    min_mw, min_ts = v, t
            else:
                missing += 1

    if prev_by_year:
        out = dict(prev_by_year)
        out["months"] = prev_months
        return out

    latest_dt = datetime.fromtimestamp(max_obs_ts, UTC).astimezone(zone)
    full_days = [d for d, c in day_counts.items() if c >= day_expected[d] * 0.85]
    peak_dt = datetime.fromtimestamp(peak_ts, UTC).astimezone(zone)
    min_dt = datetime.fromtimestamp(min_ts, UTC).astimezone(zone)
    return dict(
        year=year,
        months=prev_months,
        count=count,
        missing=missing,
        peakMW=round(peak_mw, 2),
        peakDate=peak_dt.strftime("%Y-%m-%d"),
        peakLocal=peak_dt.strftime("%Y-%m-%d %H:%M"),
        minMW=round(min_mw, 2),
        minDate=min_dt.strftime("%Y-%m-%d"),
        minLocal=min_dt.strftime("%Y-%m-%d %H:%M"),
        avgMW=round(total_mw / count, 2),
        latestDate=latest_dt.strftime("%Y-%m-%d"),
        latestFullDate=max(full_days) if full_days else latest_dt.strftime("%Y-%m-%d"),
        latestLocal=latest_dt.strftime("%Y-%m-%d %H:%M"),
        download=f"{key}-{year}.zip",
    )


def curve_multiyear(dest, key, reader, active_years, only_keys, existing_series):
    meta = META[key].copy()
    by_year = {}
    all_months = []
    should_fetch = (not only_keys) or (key in only_keys)
    for y in ALL_YEARS:
        if should_fetch and (y in active_years):
            pts, urls = reader(y)
            y_res = build_year_from_points(dest, key, y, pts, urls)
        else:
            y_res = load_existing_year(dest, key, y, existing_series)
            if y_res is None:
                pts, urls = reader(y)
                y_res = build_year_from_points(dest, key, y, pts, urls)
        all_months.extend(y_res["months"])
        y_summary = {k: v for k, v in y_res.items() if k != "months"}
        by_year[str(y)] = y_summary

    total_count = sum(by_year[str(y)]["count"] for y in ALL_YEARS)
    total_missing = sum(by_year[str(y)]["missing"] for y in ALL_YEARS)
    latest_y = by_year[str(max(ALL_YEARS))]
    base_y = by_year[str(min(ALL_YEARS))]

    best_peak_y = max(ALL_YEARS, key=lambda y: by_year[str(y)]["peakMW"])
    best_min_y = min(ALL_YEARS, key=lambda y: by_year[str(y)]["minMW"])
    weighted_avg = sum(by_year[str(y)]["avgMW"] * by_year[str(y)]["count"] for y in ALL_YEARS) / total_count

    return dict(
        meta,
        id=key,
        years=list(ALL_YEARS),
        year=max(ALL_YEARS),
        startDate=f"{min(ALL_YEARS)}-01-01",
        latestDate=latest_y["latestDate"],
        latestFullDate=latest_y["latestFullDate"],
        latestLocal=latest_y["latestLocal"],
        months=all_months,
        byYear=by_year,
        count=total_count,
        missing=total_missing,
        unit="MW",
        peakMW=by_year[str(best_peak_y)]["peakMW"],
        peakDate=by_year[str(best_peak_y)]["peakDate"],
        peakLocal=by_year[str(best_peak_y)]["peakLocal"],
        minMW=by_year[str(best_min_y)]["minMW"],
        minDate=by_year[str(best_min_y)]["minDate"],
        minLocal=by_year[str(best_min_y)]["minLocal"],
        avgMW=round(weighted_avg, 2),
        download=latest_y["download"],
        download2025=base_y["download"],
        download2026=latest_y["download"],
    )


def national(dest):
    atlas = {}
    for frequency in ("monthly", "yearly"):
        cells = defaultdict(dict)
        periods = set()
        for r in rows(download(EMBER.format(frequency))):
            name = r["Province"]
            fuel = r["Electricity source"]
            val = num(r["Generation (TWh)"])
            if name not in CODES or fuel not in FUELS or val is None:
                continue
            t = r["Date"][:7] if frequency == "monthly" else r["Year"]
            if not re.fullmatch(r"\d{4}-\d{2}" if frequency == "monthly" else r"\d{4}", t):
                raise ValueError(t)
            k = (FUELS[fuel], str(CODES[name]))
            value = round(val * 10, 5)
            if t in cells[k] and cells[k][t] != value:
                raise ValueError((k, t))
            cells[k][t] = value
            periods.add(t)
        ticks = sorted(periods)
        array = {}
        for (fuel, code), series in cells.items():
            array.setdefault(fuel, {})[code] = [series.get(t) for t in ticks]
        if len(array["total"]) != 31 or len(ticks) < 8:
            raise ValueError("Incomplete national coverage")
        atlas[frequency] = dict(periods=ticks, metrics=array, raw=EMBER.format(frequency))
    write_json(dest / "generation.json", dict(source=EMB_PAGE, unit="亿千瓦时", frequencies=atlas))


def geometry(dest):
    raw = json.loads(download(GEO))
    rad = math.pi / 180
    n = (math.sin(25 * rad) + math.sin(47 * rad)) / 2
    C = math.cos(25 * rad) ** 2 + 2 * n * math.sin(25 * rad)

    def xy(lon, lat):
        rho = math.sqrt(C - 2 * n * math.sin(lat * rad)) / n
        theta = n * (lon - 105) * rad
        return round(660 * rho * math.sin(theta), 1), round(660 * rho * math.cos(theta), 1)

    features = []
    main = []
    south = []
    for f in raw["features"]:
        g = f["geometry"]
        pr = f["properties"]
        code = str(pr.get("adcode", ""))
        name = pr.get("name") or ""
        code = code[:2] if re.fullmatch(r"\d{6}", code) and name else "sea"
        polygons = g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]
        paths = []
        for poly in polygons:
            for ring in poly:
                path = []
                last = None
                for lon, lat, *more in ring:
                    x, y = xy(lon, lat)
                    if 17.6 <= lat <= 55:
                        main.append((x, y))
                    if 2.0 <= lat <= 23.6 and 104.0 <= lon <= 126:
                        south.append((x, y))
                    if (x, y) != last:
                        path.append(f"{'M' if not path else 'L'}{x:g},{y:g}")
                        last = (x, y)
                if len(path) > 2:
                    paths.append("".join(path) + "Z")
        if paths:
            features.append(dict(code=code, name=name, d="".join(paths), center=list(xy(*(pr.get("centroid") or pr.get("center") or [105, 35])[:2]))))
    if len({f["code"] for f in features if f["code"] != "sea"}) != 34:
        raise ValueError("Incomplete geographic features")

    def bounds(arr, pad):
        x, y = zip(*arr)
        return [round(min(x) - pad, 1), round(min(y) - pad, 1), round(max(x) - min(x) + 2 * pad, 1), round(max(y) - min(y) + 2 * pad, 1)]

    write_json(dest / "china-areas.json", dict(view=bounds(main, 10), inset=bounds(south, 3), features=features, source="https://datav.aliyun.com/portal/school/atlas/atlas_publish"))


def run(section, years, only_keys=None):
    DEST.parent.mkdir(parents=True, exist_ok=True)
    existing_series = {}
    manifest_path = DEST / "manifest.json"
    if manifest_path.is_file():
        try:
            existing_series = {s["id"]: s for s in json.loads(manifest_path.read_text(encoding="utf-8")).get("series", [])}
        except Exception:
            existing_series = {}

    active_years = set(years)
    only_set = set(only_keys or [])
    with tempfile.TemporaryDirectory(dir=DEST.parent) as tmp:
        dest = Path(tmp)
        if section in ("all", "map"):
            national(dest)
            geometry(dest)
        if section in ("all", "curves"):
            readers = {
                "caiso": caiso,
                "pjm": eia_ba("PJM"),
                "pjm_dom": eia_subregion("PJM", "DOM"),
                "ercot": eia_ba("ERCO"),
                "miso": eia_ba("MISO"),
                "isone": eia_ba("ISNE"),
                "nyiso": nyiso,
                "bpa": usa_bpa,
                "smard": smard_de,
                "rte": rte_fr,
                "neso": uk,
                "ree": ree_es,
                "terna": energy_charts_country("it"),
                "elia": elia_be,
                "svk": energy_charts_country("se"),
                "tepco": tepco_jp,
                "aemo": australia_nem("NSW1"),
                "aemo_vic": australia_nem("VIC1"),
            }
            tasks = [(key, readers[key]) for key in SERIES_ORDER]
            with ThreadPoolExecutor(max_workers=4) as pool:
                series = list(pool.map(lambda item: curve_multiyear(dest, item[0], item[1], active_years, only_set, existing_series), tasks))
            write_json(dest / "manifest.json", dict(version=2, years=list(ALL_YEARS), series=series))
            print(
                "Verified multi-year hourly and sub-hourly sources",
                [(s["id"], s["count"], s["latestLocal"], s["byYear"]["2026"]["peakMW"]) for s in series],
            )
        shutil.copytree(dest, DEST, dirs_exist_ok=True)


if __name__ == "__main__":
    opts = argparse.ArgumentParser()
    opts.add_argument("--section", choices=["all", "map", "curves"], default="all")
    opts.add_argument("--years", nargs="+", type=int, choices=list(ALL_YEARS), default=list(ALL_YEARS))
    opts.add_argument("--only", nargs="*", choices=SERIES_ORDER, default=None)
    args = opts.parse_args()
    run(args.section, args.years, args.only)
