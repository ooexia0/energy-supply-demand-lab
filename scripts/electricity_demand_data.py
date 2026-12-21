"""Build global 35-economy and China 31-province electricity demand datasets (2000–2026)."""
import argparse
import csv
import io
import json
import math
import os
import re
import zipfile
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from urllib.request import Request, urlopen

if __package__:
    from . import nea_actuals
else:
    import nea_actuals

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / "assets" / "public-data"
DEFAULT_CACHE = ROOT.parent / "raw_global_cache"
DEFAULT_DEMAND_CACHE = ROOT.parent / "raw_demand_cache"

UA = os.environ.get(
    "PUBLIC_DATA_UA",
    "Mozilla/5.0 (compatible; Google-Agent; +https://developers.google.com/crawling/docs/crawlers-fetchers/google-agent)",
)

URL_OWID = "https://catalog.ourworldindata.org/energy/owid_energy/owid_energy.csv"
URL_EMBER_YEARLY = "https://files.ember-energy.org/public-downloads/generation/outputs/release_generation_yearly_global.csv"
URL_EMBER_MONTHLY = "https://files.ember-energy.org/public-downloads/generation/outputs/release_generation_monthly_global.csv"
URL_EMBER_EU_ELEC = "https://files.ember-energy.org/public-downloads/energy/outputs/electrification_datatool_public_release_file.csv"
URL_EIA_MER = "https://www.eia.gov/totalenergy/data/browser/csv.php?tbl={}"
URL_CHINA_PROV_MONTHLY = "https://raw.githubusercontent.com/Power-Lab/china-load-simulation/main/data/provincial_monthly_revised.csv"

GLOBAL_YEARS = list(range(2000, 2026))
GLOBAL_YEAR_IDX = {str(y): i for i, y in enumerate(GLOBAL_YEARS)}

CN_PROV_YEARS = list(range(2007, 2026))
CN_PROV_YEAR_IDX = {y: i for i, y in enumerate(CN_PROV_YEARS)}

ECONOMIES = [
    ("CHN", "中国", "China", "亚太与东亚", False, ("iso", "CHN"), ("iso", "CHN"), "中国 china 东亚 亚太 g20 金砖 全社会用电量 国家能源局"),
    ("USA", "美国", "United States", "北美", False, ("iso", "USA"), ("iso", "USA"), "美国 usa us 北美 g7 g20 oecd eia"),
    ("IND", "印度", "India", "亚太与东亚", False, ("iso", "IND"), ("iso", "IND"), "印度 india 南亚 亚太 g20 金砖"),
    ("JPN", "日本", "Japan", "亚太与东亚", False, ("iso", "JPN"), ("iso", "JPN"), "日本 japan 东亚 亚太 g7 g20 oecd"),
    ("KOR", "韩国", "South Korea", "亚太与东亚", False, ("iso", "KOR"), ("iso", "KOR"), "韩国 korea 东亚 亚太 g20 oecd"),
    ("AUS", "澳大利亚", "Australia", "亚太与东亚", False, ("iso", "AUS"), ("iso", "AUS"), "澳大利亚 澳洲 australia 大洋洲 亚太 g20 oecd"),
    ("IDN", "印度尼西亚", "Indonesia", "东南亚", False, ("iso", "IDN"), ("iso", "IDN"), "印尼 印度尼西亚 indonesia 东南亚 东盟 asean g20"),
    ("VNM", "越南", "Vietnam", "东南亚", False, ("iso", "VNM"), ("iso", "VNM"), "越南 vietnam 东南亚 东盟 asean 制造业转移"),
    ("THA", "泰国", "Thailand", "东南亚", False, ("iso", "THA"), ("iso", "THA"), "泰国 thailand 东南亚 东盟 asean"),
    ("MYS", "马来西亚", "Malaysia", "东南亚", False, ("iso", "MYS"), ("iso", "MYS"), "马来西亚 大马 malaysia 东南亚 东盟 asean 柔佛数据中心"),
    ("SGP", "新加坡", "Singapore", "东南亚", False, ("iso", "SGP"), ("iso", "SGP"), "新加坡 singapore 东南亚 东盟 asean 算力枢纽"),
    ("PHL", "菲律宾", "Philippines", "东南亚", False, ("iso", "PHL"), ("iso", "PHL"), "菲律宾 philippines 东南亚 东盟 asean"),
    ("CAN", "加拿大", "Canada", "北美", False, ("iso", "CAN"), ("iso", "CAN"), "加拿大 canada 北美 g7 g20 oecd 水电"),
    ("MEX", "墨西哥", "Mexico", "北美", False, ("iso", "MEX"), ("iso", "MEX"), "墨西哥 mexico 北美 拉美 g20 oecd"),
    ("DEU", "德国", "Germany", "欧洲", False, ("iso", "DEU"), ("iso", "DEU"), "德国 germany 欧洲 欧盟 g7 g20 oecd"),
    ("FRA", "法国", "France", "欧洲", False, ("iso", "FRA"), ("iso", "FRA"), "法国 france 欧洲 欧盟 g7 g20 oecd 核电外送"),
    ("GBR", "英国", "United Kingdom", "欧洲", False, ("iso", "GBR"), ("iso", "GBR"), "英国 uk britain 欧洲 g7 g20 oecd"),
    ("ITA", "意大利", "Italy", "欧洲", False, ("iso", "ITA"), ("iso", "ITA"), "意大利 italy 欧洲 欧盟 g7 g20 oecd 净受入"),
    ("ESP", "西班牙", "Spain", "欧洲", False, ("iso", "ESP"), ("iso", "ESP"), "西班牙 spain 欧洲 欧盟 oecd"),
    ("NLD", "荷兰", "Netherlands", "欧洲", False, ("iso", "NLD"), ("iso", "NLD"), "荷兰 netherlands 欧洲 欧盟 oecd"),
    ("POL", "波兰", "Poland", "欧洲", False, ("iso", "POL"), ("iso", "POL"), "波兰 poland 欧洲 欧盟 oecd"),
    ("SWE", "瑞典", "Sweden", "欧洲", False, ("iso", "SWE"), ("iso", "SWE"), "瑞典 sweden 北欧 欧洲 欧盟 oecd"),
    ("NOR", "挪威", "Norway", "欧洲", False, ("iso", "NOR"), ("iso", "NOR"), "挪威 norway 北欧 欧洲 oecd 高人均用电"),
    ("TUR", "土耳其", "Turkey", "欧洲", False, ("iso", "TUR"), ("iso", "TUR"), "土耳其 turkey turkiye 欧亚 g20 oecd"),
    ("RUS", "俄罗斯", "Russia", "中东·欧亚·新兴", False, ("iso", "RUS"), ("iso", "RUS"), "俄罗斯 russia 欧亚 g20 金砖"),
    ("SAU", "沙特阿拉伯", "Saudi Arabia", "中东·欧亚·新兴", False, ("iso", "SAU"), ("iso", "SAU"), "沙特 saudi 中东 g20 opec 降温制冷"),
    ("UAE", "阿联酋", "United Arab Emirates", "中东·欧亚·新兴", False, ("iso", "ARE"), ("iso", "ARE"), "阿联酋 uae 迪拜 中东 opec 高人均用电"),
    ("IRN", "伊朗", "Iran", "中东·欧亚·新兴", False, ("iso", "IRN"), ("iso", "IRN"), "伊朗 iran 中东 金砖"),
    ("BRA", "巴西", "Brazil", "中东·欧亚·新兴", False, ("iso", "BRA"), ("iso", "BRA"), "巴西 brazil 南美 拉美 g20 金砖"),
    ("ZAF", "南非", "South Africa", "中东·欧亚·新兴", False, ("iso", "ZAF"), ("iso", "ZAF"), "南非 south africa 非洲 g20 金砖"),
    ("EGY", "埃及", "Egypt", "中东·欧亚·新兴", False, ("iso", "EGY"), ("iso", "EGY"), "埃及 egypt 北非 中东 金砖"),
    ("WRL", "全球合计", "World", "全球与区域组织", True, ("country", "World"), ("area", "World"), "全球 世界 world global total"),
    ("G20", "二十国集团", "G20", "全球与区域组织", True, None, ("area", "G20"), "二十国集团 g20 主要经济体"),
    ("EU", "欧盟27国", "European Union (27)", "全球与区域组织", True, ("country", "European Union (27)"), ("area", "EU"), "欧盟 欧洲联盟 eu european union"),
    ("ASEAN", "东盟十国", "ASEAN", "全球与区域组织", True, None, ("area", "ASEAN"), "东盟 东南亚国家联盟 asean"),
]

# China 31 provinces metadata:
# (code, zh_name, power_lab_key, grid_region, is_south5, pop_2024_wan, pop_2025_wan,
#  demand_2024, demand_2025, yoy_2025_pct, cec_export_2025, basis_2025, source_name, source_url, note)
CHINA_PROVINCES = [
    ("44", "广东", "Guangdong", "南方五省区", True, 12780.0, 12859.0, 9121.03, 9589.70, 4.93, None,
     "公开资料，详见年度核对表", "南方日报引广东电网初步统计",
     "https://www.zsnews.cn/news/index/view/cateid/37/id/767568.html",
     "连续多年稳居全国第一；2025年工业用电5441.26亿千瓦时，高技术及装备制造+6.65%，全省307家数据中心用电超109亿千瓦时（+28.58%）；2026年7、8月单月用电均破千亿千瓦时。"),
    ("32", "江苏", "Jiangsu", "华东", False, 8526.0, 8518.0, 8486.93, 8895.40, 4.81, None,
     "统计公报或监管数据", "国家能源局江苏监管办",
     "https://jsb.nea.gov.cn/dtyw/jgdt/202601/t20260116_294284.html",
     "2025年计算机、通信和其他电子设备制造业用电量首次突破500亿千瓦时，超越钢铁、化工等传统高载能行业。"),
    ("37", "山东", "Shandong", "华北", False, 10080.0, 10047.0, 8319.72, 8670.70, 4.22, None,
     "公开资料，详见年度核对表", "电力行业公开报道",
     "https://www.ccpitep.org.cn/cnt_22596.html",
     "同比为两年总量反算，尚待核对公布增速。制造业与裕龙岛等大型炼化新材料项目支撑高基数增长，依靠银东、鲁固、陇东至山东特高压直流大额受电，并推行五段式分时电价消纳午间光伏。"),
    ("33", "浙江", "Zhejiang", "华东", False, 6670.0, 6701.0, 6780.00, 7266.50, 7.18, None,
     "公开资料，详见年度核对表", "人民网引国网浙江电力",
     "https://zj.people.com.cn/n2/2026/0121/c370990-41478912.html",
     "人均用电突破1.08万千瓦时；2025年最高负荷达1.3亿千瓦，杭州近百座数据中心全年用电量同比增长47.2%，灵绍直流输电占全省用电近1/10。"),
    ("15", "内蒙古", "Inner Mongolia", "华北", False, 2388.0, 2381.0, None, 5483.90, None, 3251.0,
     "官方公报/能源局直报", "中电联 / 内蒙古能源局",
     "https://finance.sina.com.cn/roll/2026-10-03/doc-inityptr3686788.shtml",
     "人均用电量超2.3万千瓦时居全国首位；2025年规上发电量8715亿千瓦时、净外送电量3251亿千瓦时（全口径外送3500亿千瓦时），连续21年全国第一。"),
    ("13", "河北", "Hebei", "华北", False, 7378.0, 7355.0, 4987.58, 5341.70, 7.10, None,
     "官方公报/能源局直报", "河北省发改委 / 冀北与河北南网",
     "http://notice.10jqka.com.cn/api/pdf/8ddc5efa68a157db.pdf",
     "2025年河北南网用电3068.1亿千瓦时（+6.9%，占57.4%），冀北电网用电2273.6亿千瓦时（+7.4%，占42.6%，含张家口算力集群绿电聚合消纳）。"),
    ("41", "河南", "Henan", "华中", False, 9785.0, 9744.0, 4320.00, 4524.80, 4.74, None,
     "官方公报/能源局直报", "国网河南经研院《河南能源发展报告》",
     "http://cnnes.cc/hangye/20250115/9941.html",
     "中部第一用电大省；外电入豫通道能力超2000万千瓦，汽车制造、食品医药与新能源汽车充换电拉动明显。"),
    ("65", "新疆", "Xinjiang", "西北", False, 2623.0, 2638.0, 4241.42, 4435.60, 4.58, 1340.0,
     "官方公报/能源局直报", "中电联 / 国网新疆电力",
     "https://finance.sina.com.cn/roll/2026-10-03/doc-inityptr3686788.shtml",
     "硅基新材料、现代煤化工与绿电园区带动“十四五”用电年均增速达8.2%；2025年净外送电量1340亿千瓦时（居全国第四），哈密—重庆特高压投运。"),
    ("51", "四川", "Sichuan", "西南", False, 8364.0, 8355.0, 3999.69, 4117.30, 2.41, 1261.0,
     "公开资料，详见年度核对表", "川投能源年度报告摘要",
     "https://static.cninfo.com.cn/finalpage/2026-04-18/1225117468.PDF#page=3",
     "公布同比与两年总量反算结果存在差异，可比基数待核。晶硅光伏、锂电正负极材料与成渝电子信息集群支撑需求；2025年水电发电3830亿千瓦时，全年净外送电量1261亿千瓦时（居全国第五）。"),
    ("34", "安徽", "Anhui", "华东", False, 6123.0, 6118.0, 3596.47, 3736.30, 3.89, None,
     "官方公报/能源局直报", "安徽省统计局 / 国网安徽电力",
     "https://finance.sina.com.cn/roll/2026-10-03/doc-inityptr3686788.shtml",
     "新能源汽车产量居全国第一，光伏组件与电子信息制造带动“十四五”全社会用电量年均复合增长9.0%，增速领跑长三角。"),
    ("35", "福建", "Fujian", "华东", False, 4193.0, 4190.0, None, 3547.00, None, None,
     "官方公报/能源局直报", "福建省统计局 / 国网福建电力",
     "https://finance.sina.com.cn/roll/2026-10-03/doc-inityptr3686788.shtml",
     "核电（1005.9亿千瓦时）与海上风电协同支撑沿海石化、动力电池与纺织化纤负荷，并依托闽粤联网开展余缺互济。"),
    ("14", "山西", "Shanxi", "华北", False, 3446.0, 3424.0, 2971.70, 3213.50, 6.40, 1504.0,
     "官方公报/能源局直报", "《山西省2025年国民经济和社会发展统计公报》",
     "https://tjgb.hongheiku.com/sjtjgb/68246.html",
     "2025年一产28.8（+6.3%）、二产2299.4（+4.6%）、三产531.0（+13.9%）、居民354.2亿千瓦时（+8.1%）；全年净外送电量1504亿千瓦时居全国第三。"),
    ("42", "湖北", "Hubei", "华中", False, 5834.0, 5828.0, None, 3112.70, None, None,
     "官方公报/能源局直报", "湖北省统计局 / 国网湖北电力",
     "https://finance.sina.com.cn/roll/2026-10-03/doc-inityptr3686788.shtml",
     "三峡等水电（1386.9亿千瓦时）叠加金上—湖北特高压投运，光电子信息、新能源与智能网联汽车集群驱动高技术制造业用电稳增。"),
    ("53", "云南", "Yunnan", "南方五省区", True, 4655.0, 4642.0, 2788.33, 2925.38, 4.90, 1925.0,
     "统计公报或监管数据", "云南省统计公报",
     "https://www.ynrd.gov.cn/html/2026/szyw2025_0401/4045337.html",
     "2025年一产39.33（+9.7%）、二产2130.57（+3.3%，绿色铝硅有色占比高）、三产424.31（+10.0%）、居民331.27亿千瓦时（+8.7%）；四项合计比公报总量多0.10亿千瓦时，差额待核。净外送1925亿千瓦时居全国第二。"),
    ("21", "辽宁", "Liaoning", "东北", False, 4155.0, 4135.0, None, 2899.10, None, None,
     "官方公报/能源局直报", "辽宁省统计局 / 国网辽宁电力",
     "https://finance.sina.com.cn/roll/2026-10-03/doc-inityptr3686788.shtml",
     "东北最大负荷中心，装备制造、精细化工与红沿河核电（522.7亿千瓦时）及蒙东送辽特高压支撑供需平衡。"),
    ("45", "广西", "Guangxi", "南方五省区", True, 5013.0, 4998.0, 2565.0, 2747.70, 5.70, None,
     "公开资料，详见年度核对表", "广西新闻网引广西电网",
     "https://www.gxnews.com.cn/staticpages/20260124/newgx69749545-21899878.shtml",
     "公布同比与两年总量反算结果存在差异，可比基数待核。防城港核电（329.6亿千瓦时）与海陆风光快速扩容；有色金属冶炼及压延加工业2025年用电约476亿千瓦时，2026年1—10月累计440.65亿千瓦时。"),
    ("61", "陕西", "Shaanxi", "西北", False, 3953.0, 3948.0, None, 2692.50, None, None,
     "官方公报/能源局直报", "陕西省统计局 / 国网陕西电力",
     "https://finance.sina.com.cn/roll/2026-10-03/doc-inityptr3686788.shtml",
     "陕北能源化工基地与西安半导体、新能源汽车制造双轮驱动，2025年规上发电量3557.5亿千瓦时，高于全社会用电量约865亿千瓦时。"),
    ("43", "湖南", "Hunan", "华中", False, 6539.0, 6510.0, None, 2454.90, None, None,
     "官方公报/能源局直报", "湖南省统计局 / 国网湖南电力",
     "https://finance.sina.com.cn/roll/2026-10-03/doc-inityptr3686788.shtml",
     "典型受端省份（本地规上发电1863.2亿千瓦时），夏冬温敏居民与三产负荷峰谷差大；2025年宁夏—湖南（中衡）特高压直流投运大幅补强受电能力。"),
    ("36", "江西", "Jiangxi", "华中", False, 4502.0, 4490.0, None, 2302.90, None, None,
     "官方公报/能源局直报", "江西省统计局 / 国网江西电力",
     "https://finance.sina.com.cn/roll/2026-10-03/doc-inityptr3686788.shtml",
     "铜基新材料、锂电光伏制造业与夏季高温降温负荷带动“十四五”用电年均增速7.2%，依托雅中—江西特高压直流受入西南清洁水电。"),
    ("31", "上海", "Shanghai", "华东", False, 2480.0, 2486.0, None, 2088.90, None, None,
     "官方公报/能源局直报", "上海市统计局 / 国网上海电力",
     "https://finance.sina.com.cn/roll/2026-10-03/doc-inityptr3686788.shtml",
     "本地规上发电量1051.3亿千瓦时，与全社会用电量之比为50.3%；三产商业楼宇、智算中心与充换电占比居全国前列。"),
    ("52", "贵州", "Guizhou", "南方五省区", True, 3860.0, 3852.0, 1901.85, 2048.71, 7.72, None,
     "公开资料，详见年度核对表", "人民网贵州频道",
     "https://gz.people.com.cn/n2/2026/0120/c372080-41477575.html",
     "2025年增速7.72%居全国前列；贵安新区“东数西算”大型数据中心集群与新能源电池材料成为核心增量，同时保持“西电东送”净送出。"),
    ("62", "甘肃", "Gansu", "西北", False, 2458.0, 2448.0, 1746.31, 1803.94, 3.30, None,
     "官方公报/能源局直报", "甘肃省统计局 / 国网甘肃电力",
     "https://www.gsjb.com/system/2026/01/20/031310148.shtml",
     "有色冶金、庆阳算力枢纽与新能源装备制造稳健增长；2025年陇东—山东特高压投运，全年规上发电2492.3亿千瓦时，外送绿电比例持续攀升。"),
    ("50", "重庆", "Chongqing", "西南", False, 3190.0, 3185.0, 1611.72, 1668.00, 3.49, None,
     "官方公报/能源局直报", "重庆市政府 / 国网重庆电力",
     "https://www.12371.gov.cn/h5/article/1478682327967399936/h5/content_1478682327967399936.html",
     "“十四五”用电年均增长7.0%，2025年三产用电424亿千瓦时（+5.4%）；2025年哈密—重庆特高压直流投运缓解迎峰度夏极端高温缺口。"),
    ("64", "宁夏", "Ningxia", "西北", False, 729.0, 731.0, None, 1488.46, None, 1010.0,
     "发受平衡核算口径", "国家能源局西北监管局 /《中国能源报》",
     "https://xbj.nea.gov.cn/dtyw/hyxx/202601/t20260130_295189.html",
     "2025年国网宁夏区内售电量1044.84亿千瓦时（+6.92%），规上总发电2498.46亿千瓦时、跨区外送突破1010亿千瓦时（含自备电厂全社会发受平衡约1488.5亿千瓦时），中卫算力集群绿电占比87.6%。"),
    ("11", "北京", "Beijing", "华北", False, 2183.0, 2181.0, 1389.40, 1447.50, 4.20, None,
     "官方公报/能源局直报", "《北京市2025年国民经济和社会发展统计公报》",
     "https://tjgb.hongheiku.com/sjtjgb/68263.html",
     "2025年生产用电1094.1亿千瓦时（+3.8%），城乡居民生活用电353.4亿千瓦时（+5.2%，占24.4%）；本地规上发电量461.1亿千瓦时。"),
    ("23", "黑龙江", "Heilongjiang", "东北", False, 3029.0, 3001.0, None, 1259.58, None, None,
     "官方分项占比折算", "《中国能源报》/ 国网黑龙江电力",
     "http://paper.people.com.cn/zgnyb/pc/content/202603/09/content_30144792.html",
     "按2025年黑龙江可再生能源发电量598.3亿千瓦时占全省全社会用电量47.5%官方口径折算；全年规上总发电量1447.8亿千瓦时，具备绿电跨区外送能力。"),
    ("12", "天津", "Tianjin", "华北", False, 1364.0, 1363.0, None, 1118.41, None, None,
     "总量残差与季报校核", "国网天津电力 / 国家能源局",
     "https://www.cpem.org.cn/list5/120633.html",
     "按全国31省总量闭合校核（与国家能源局“约1000+亿千瓦时”及2026年前三季度官方实测899.4亿千瓦时、同比+3.8%一致）；武清高村智算园等新兴算力用电猛增86.8%。"),
    ("63", "青海", "Qinghai", "西北", False, 593.0, 592.0, 1056.54, 1068.16, 1.10, None,
     "官方公报/能源局直报", "《青海省2025年国民经济和社会发展统计公报》",
     "https://tjgb.hongheiku.com/sjtjgb/68037.html",
     "2025年工业用电924.26亿千瓦时（占86.5%，盐湖化工、电解铝与多晶硅为主），城乡居民用电53.25亿千瓦时（+5.4%）；规上清洁能源发电占比高达86.6%。"),
    ("22", "吉林", "Jilin", "东北", False, 2317.0, 2298.0, 950.30, 1012.07, 6.50, None,
     "官方公报/能源局直报", "《吉林省2025年国民经济和社会发展统计公报》",
     "https://tjgb.hongheiku.com/sjtjgb/69683.html",
     "2025年全社会用电量突破千亿千瓦时（+6.5%），规上工业发电量1196.08亿千瓦时（Ember口径1139.4亿千瓦时），西部“陆上风光三峡”绿电消纳加速。"),
    ("46", "海南", "Hainan", "南方五省区", True, 1048.0, 1055.0, 518.93, 544.73, 4.97, None,
     "公开资料，详见年度核对表", "人民网引海南电网",
     "https://hi.people.com.cn/n2/2026/0127/c231190-41483751.html",
     "“十四五”用电累计增长50%；2025年一产25.78（+9.16%）、二产203.80（+4.16%）、三产189.75（+3.99%）、居民125.40亿千瓦时（+7.02%），三产与居民合计占57.85%，新能源汽车充换电+32.2%。"),
    ("54", "西藏", "Tibet", "西南", False, 370.0, 373.0, 154.22, 175.92, 14.07, None,
     "官方分项占比折算", "国新办《2025年西藏自治区经济运行情况新闻发布会》",
     "http://www.scio.gov.cn/xwfb/dfxwfb/gssfbh/xz_13851/202601/t20260127_948028.html",
     "按2025年工业用电量74.59亿千瓦时（+16.0%）占全社会用电量42.4%官方发布折算；前三季度用电124.53亿千瓦时（+13.44%）增速居全国第一，青藏直流二期扩建投运。"),
]


def fetch_text(url, cache_path=None):
    if cache_path and cache_path.is_file() and cache_path.stat().st_size > 0:
        return cache_path.read_text(encoding="utf-8-sig", errors="replace")
    req = Request(url, headers={"User-Agent": UA})
    with urlopen(req, timeout=60) as resp:
        raw = resp.read()
    if cache_path:
        cache_path.parent.mkdir(parents=True, exist_ok=True)
        cache_path.write_bytes(raw)
    return raw.decode("utf-8-sig", errors="replace")


def num(val):
    if val is None:
        return None
    s = str(val).strip()
    if not s or s.lower() in ("nan", "null", "none", "na", "not available"):
        return None
    try:
        v = float(s)
        return v if math.isfinite(v) else None
    except ValueError:
        return None


def r2(v):
    return round(v, 2) if v is not None and math.isfinite(v) else None


def r1(v):
    return round(v, 1) if v is not None and math.isfinite(v) else None


def provincial_comparison(demand, generation):
    """Compare all-society use with above-scale industrial generation, not metered exchanges."""
    if not all(type(v) in (int, float) and math.isfinite(v) for v in (demand, generation)):
        return None, None, "统计数据不全"
    difference = r2(demand - generation)
    ratio = r1(generation / demand * 100) if demand > 0 else None
    direction = "高于" if difference > 0 else "低于" if difference < 0 else "等于"
    return difference, ratio, f"用电{direction}规上发电"


def internet_service_observations(econ, month):
    """Read the industry's monthly and year-to-date observations, never its annual facility total."""
    if not re.fullmatch(r"\d{4}-(?:0[1-9]|1[0-2])", str(month or "")):
        return []
    year, mm = month.split("-")
    periods = (econ.get("monthlyMainTable") or {}).get("periods") or []
    sectors = (econ.get("emergingSubsectorsTable") or {}).get("subsectors") or []
    matches_by_id = [s for s in sectors if s.get("id") == "EMERG-05"]
    sector = matches_by_id[0] if len(matches_by_id) == 1 else {}
    observations = sector.get("observations") or {}
    results = []
    for period_id, kind, label in (
        (month, "monthly", f"{year}年{int(mm)}月当月"),
        (f"{year}-01_{mm}", "cumulative", f"{year}年1—{int(mm)}月累计"),
    ):
        matches = [p for p in periods if p.get("periodId") == period_id and p.get("periodType") == kind]
        obs = observations.get(period_id) or {}
        url = str(obs.get("sourceUrl") or "")
        amount, yoy = obs.get("yiKWh"), obs.get("yoyPct")
        row = {"periodId": period_id, "periodType": kind, "periodLabel": label}
        if (len(matches) == 1 and obs.get("status") == "published"
                and url == matches[0].get("sourceUrl") and url.startswith("https://www.nea.gov.cn/")
                and all(type(v) in (int, float) and math.isfinite(v) for v in (amount, yoy)) and amount >= 0):
            row.update(yiKWh=amount, yoyPct=yoy, sourceUrl=url)
        results.append(row)
    return results


def cagr(v_start, v_end, years):
    if v_start and v_end and v_start > 0 and v_end > 0 and years > 0:
        return round(((v_end / v_start) ** (1.0 / years) - 1.0) * 100.0, 2)
    return None


def match_key(row_iso, row_name, rule):
    if not rule:
        return False
    kind, target = rule
    if kind == "iso":
        return row_iso == target
    return row_name == target


def build_global_demand(cache_dir):
    ember_y_txt = fetch_text(URL_EMBER_YEARLY, cache_dir / "ember_yearly.csv")
    ember_m_txt = fetch_text(URL_EMBER_MONTHLY, cache_dir / "ember_monthly.csv")
    owid_txt = fetch_text(URL_OWID, cache_dir / "owid_energy_2026.csv")
    eu_elec_txt = fetch_text(URL_EMBER_EU_ELEC, cache_dir / "ember_eu_electrification.csv")

    # 1. Index Ember Yearly (Demand & Total generation)
    ey_by_iso = defaultdict(dict)
    ey_by_area = defaultdict(dict)
    for row in csv.DictReader(io.StringIO(ember_y_txt)):
        src = row.get("Electricity source") or row.get("Variable")
        if src not in ("Demand", "Total generation"):
            continue
        yr = row.get("Year", "").strip()
        if yr not in GLOBAL_YEAR_IDX:
            continue
        val = num(row.get("Generation (TWh)"))
        yoy = num(row.get("Generation YoY change (%)"))
        iso = row.get("ISO 3 code", "").strip()
        area = row.get("Area", "").strip()
        rec = (val, yoy)
        if iso:
            ey_by_iso[(iso, src)][yr] = rec
        if area:
            ey_by_area[(area, src)][yr] = rec

    # 2. Index OWID Energy (demand, generation, per-capita, net imports, population, gdp)
    owid_by_iso = defaultdict(dict)
    owid_by_country = defaultdict(dict)
    for row in csv.DictReader(io.StringIO(owid_txt)):
        yr = row.get("year", "").strip()
        if yr not in GLOBAL_YEAR_IDX:
            continue
        iso = row.get("iso_code", "").strip()
        country = row.get("country", "").strip()
        rec = {
            "demand": num(row.get("electricity_demand_twh")),
            "gen": num(row.get("electricity_generation_twh")),
            "per_cap": num(row.get("electricity_demand_per_capita_kwh")),
            "gen_per_cap": num(row.get("electricity_generation_per_capita_kwh")),
            "net_imp": num(row.get("electricity_net_imports_twh")),
            "net_imp_pct": num(row.get("electricity_net_imports_share_of_demand_pct")),
            "pop": num(row.get("population")),
            "gdp": num(row.get("gdp")),
        }
        if iso:
            owid_by_iso[iso][yr] = rec
        if country:
            owid_by_country[country][yr] = rec

    # 3. Index Ember Monthly (2023-01 onwards for Demand & Total generation)
    em_by_iso = defaultdict(lambda: defaultdict(dict))
    em_by_area = defaultdict(lambda: defaultdict(dict))
    for row in csv.DictReader(io.StringIO(ember_m_txt)):
        src = row.get("Electricity source") or row.get("Variable")
        if src not in ("Demand", "Total generation"):
            continue
        dt = row.get("Date", "").strip()[:7]
        if dt < "2023-01":
            continue
        val = num(row.get("Generation (TWh)"))
        yoy = num(row.get("Generation YoY change (%)"))
        iso = row.get("ISO 3 code", "").strip()
        area = row.get("Area", "").strip()
        if iso:
            em_by_iso[(iso, src)][dt] = (val, yoy)
        if area:
            em_by_area[(area, src)][dt] = (val, yoy)

    # World 2025 demand benchmark for global share calculation
    world_2025_demand = ey_by_area[("World", "Demand")].get("2025", (None,))[0]
    if not world_2025_demand:
        world_2025_demand = owid_by_country["World"].get("2025", {}).get("demand")

    economies_out = []
    for eco_id, zh, en, region, is_agg, owid_rule, ember_rule, kw in ECONOMIES:
        ey_dem = {}
        ey_gen = {}
        em_dem = {}
        em_gen = {}
        if ember_rule:
            ekind, etarget = ember_rule
            if ekind == "iso":
                ey_dem = ey_by_iso.get((etarget, "Demand"), {})
                ey_gen = ey_by_iso.get((etarget, "Total generation"), {})
                em_dem = em_by_iso.get((etarget, "Demand"), {})
                em_gen = em_by_iso.get((etarget, "Total generation"), {})
            else:
                ey_dem = ey_by_area.get((etarget, "Demand"), {})
                ey_gen = ey_by_area.get((etarget, "Total generation"), {})
                em_dem = em_by_area.get((etarget, "Demand"), {})
                em_gen = em_by_area.get((etarget, "Total generation"), {})

        ow_map = {}
        if owid_rule:
            okind, otarget = owid_rule
            ow_map = owid_by_iso.get(otarget, {}) if okind == "iso" else owid_by_country.get(otarget, {})

        ann_demand = []
        ann_yoy = []
        ann_gen = []
        ann_net_imp = []
        ann_net_imp_pct = []
        ann_per_cap = []
        ann_pop_m = []
        ann_gdp_int = []

        for idx, yr_int in enumerate(GLOBAL_YEARS):
            yr = str(yr_int)
            ow = ow_map.get(yr, {})
            d_val, d_yoy = ey_dem.get(yr, (None, None))
            g_val, _ = ey_gen.get(yr, (None, None))
            if d_val is None:
                d_val = ow.get("demand")
            if g_val is None:
                g_val = ow.get("gen")

            if d_yoy is None and idx > 0 and d_val is not None and ann_demand[idx - 1]:
                d_yoy = (d_val / ann_demand[idx - 1] - 1.0) * 100.0

            net_imp = ow.get("net_imp")
            if net_imp is None and d_val is not None and g_val is not None:
                net_imp = d_val - g_val

            net_imp_pct = ow.get("net_imp_pct")
            if net_imp_pct is None and net_imp is not None and d_val and d_val > 0:
                net_imp_pct = (net_imp / d_val) * 100.0

            pop = ow.get("pop")
            per_cap = ow.get("per_cap")
            if per_cap is None and d_val is not None and pop and pop > 0:
                per_cap = (d_val * 1e9) / pop
            elif per_cap is None:
                per_cap = ow.get("gen_per_cap")

            gdp = ow.get("gdp")
            gdp_int = (d_val * 1e12 / gdp) if (d_val is not None and gdp and gdp > 0) else None

            ann_demand.append(r2(d_val))
            ann_yoy.append(r2(d_yoy))
            ann_gen.append(r2(g_val))
            ann_net_imp.append(r2(net_imp))
            ann_net_imp_pct.append(r2(net_imp_pct))
            ann_per_cap.append(r1(per_cap))
            ann_pop_m.append(r2(pop / 1e6) if pop else None)
            ann_gdp_int.append(r1(gdp_int))

        # Carry forward 2024/2023 population to compute 2025 per-capita if OWID 2025 pop missing
        last_pop_m = next((p for p in reversed(ann_pop_m) if p is not None), None)
        for i in range(len(GLOBAL_YEARS)):
            if ann_per_cap[i] is None and ann_demand[i] is not None and last_pop_m:
                ann_per_cap[i] = r1((ann_demand[i] * 1000.0) / last_pop_m)

        # Monthly series
        m_periods = sorted(set(em_dem.keys()) | set(em_gen.keys()))
        m_periods = [p for p in m_periods if em_dem.get(p, (None,))[0] is not None]
        m_demand = [r2(em_dem[p][0]) for p in m_periods]
        m_yoy = [r2(em_dem[p][1]) for p in m_periods]
        m_gen = [r2(em_gen.get(p, (None,))[0]) for p in m_periods]

        latest_month = m_periods[-1] if m_periods else None
        latest_m_val = m_demand[-1] if m_demand else None
        latest_m_yoy = m_yoy[-1] if m_yoy else None

        # 2026 YTD demand & YoY
        m2026 = [(p, d) for p, d in zip(m_periods, m_demand) if p.startswith("2026-") and d is not None]
        ytd_2026_twh = None
        ytd_2026_yoy = None
        ytd_2026_period = None
        if m2026:
            ytd_2026_twh = r2(sum(d for _, d in m2026))
            max_mm = m2026[-1][0][5:7]
            ytd_2026_period = f"2026-01 至 2026-{max_mm}"
            m2025_same = [d for p, d in zip(m_periods, m_demand) if p.startswith("2025-") and p[5:7] <= max_mm and d is not None]
            if len(m2025_same) == len(m2026) and sum(m2025_same) > 0:
                ytd_2026_yoy = r2((ytd_2026_twh / sum(m2025_same) - 1.0) * 100.0)

        # 2025 seasonal peak-to-trough ratio
        m2025_all = [(p, d) for p, d in zip(m_periods, m_demand) if p.startswith("2025-") and d is not None and d > 0]
        peak_month_2025 = None
        seasonal_ratio = None
        if len(m2025_all) >= 10:
            pk_p, pk_v = max(m2025_all, key=lambda x: x[1])
            _, tr_v = min(m2025_all, key=lambda x: x[1])
            peak_month_2025 = pk_p
            seasonal_ratio = r2(pk_v / tr_v) if tr_v > 0 else None

        # Latest available annual year (2025 or 2024)
        last_idx = next((i for i in range(len(GLOBAL_YEARS) - 1, -1, -1) if ann_demand[i] is not None), len(GLOBAL_YEARS) - 1)
        d_latest = ann_demand[last_idx]
        g_latest = ann_gen[last_idx]
        d_2000 = ann_demand[GLOBAL_YEAR_IDX["2000"]]
        d_2015 = ann_demand[GLOBAL_YEAR_IDX["2015"]]
        d_2020 = ann_demand[GLOBAL_YEAR_IDX["2020"]]

        snap = {
            "demandYear": GLOBAL_YEARS[last_idx],
            "demandTWh": d_latest,
            "demandYoYPct": ann_yoy[last_idx],
            "demand2000TWh": d_2000,
            "demand2015TWh": d_2015,
            "demand2020TWh": d_2020,
            "cagr2000_2025Pct": cagr(d_2000, d_latest, GLOBAL_YEARS[last_idx] - 2000),
            "cagr2015_2025Pct": cagr(d_2015, d_latest, GLOBAL_YEARS[last_idx] - 2015),
            "cagr2020_2025Pct": cagr(d_2020, d_latest, GLOBAL_YEARS[last_idx] - 2020),
            "worldSharePct": r2(d_latest / world_2025_demand * 100.0) if (d_latest and world_2025_demand) else None,
            "perCapitaKWh": ann_per_cap[last_idx] or next((x for x in reversed(ann_per_cap) if x is not None), None),
            "genTWh": g_latest,
            "netImportsTWh": ann_net_imp[last_idx],
            "netImportsSharePct": ann_net_imp_pct[last_idx],
            "selfSuffPct": r1(g_latest / d_latest * 100.0) if (g_latest and d_latest and d_latest > 0) else None,
            "gdpIntensityKWhPer1kUSD": next((x for x in reversed(ann_gdp_int) if x is not None), None),
            "latestMonth": latest_month,
            "latestMonthDemandTWh": latest_m_val,
            "latestMonthYoYPct": latest_m_yoy,
            "ytd2026Period": ytd_2026_period,
            "ytd2026DemandTWh": ytd_2026_twh,
            "ytd2026YoYPct": ytd_2026_yoy,
            "peakMonth2025": peak_month_2025,
            "seasonalPeakTroughRatio": seasonal_ratio,
            "domesticOfficialNote": (
                "国家能源局（NEA）国内官方口径：2025年全社会用电量 10,368.2 TWh（103,682 亿千瓦时，+5.0%）；2026年1—10月累计 8,944.2 TWh（89,442 亿千瓦时，+3.7%）。Ember 国际总需求口径含厂用电与部分估算自发自用电。"
                if eco_id == "CHN" else None
            ),
        }

        economies_out.append({
            "id": eco_id,
            "name": zh,
            "nameEn": en,
            "region": region,
            "isAggregate": is_agg,
            "hasMonthly": len(m_periods) > 0,
            "keywords": f"{eco_id.lower()} {zh} {en.lower()} {region} {kw}",
            "snapshot": snap,
            "annual": {
                "demand": ann_demand,
                "yoyPct": ann_yoy,
                "gen": ann_gen,
                "netImports": ann_net_imp,
                "netImportsSharePct": ann_net_imp_pct,
                "perCapitaKWh": ann_per_cap,
                "populationM": ann_pop_m,
                "gdpIntensity": ann_gdp_int,
            },
            "monthly": {
                "periods": m_periods,
                "demand": m_demand,
                "yoyPct": m_yoy,
                "gen": m_gen,
            },
        })

    # 4. Build Cross-Country Sectoral Electricity Consumption Structure (2025)
    # 4a. USA from EIA T02.02-T02.05 (Trillion Btu -> TWh via / 3.41214163)
    BTU_PER_TWH = 3.41214163
    eia_vals = {}
    for tbl, msn in [("T02.02", "ESRCBUS"), ("T02.03", "ESCCBUS"), ("T02.04", "ESICBUS"), ("T02.05", "ESACBUS")]:
        txt = fetch_text(URL_EIA_MER.format(tbl), cache_dir / f"eia_{tbl}.csv")
        for r in csv.DictReader(io.StringIO(txt)):
            if r.get("MSN") == msn and r.get("YYYYMM") in ("202413", "202513"):
                v = num(r.get("Value"))
                if v is not None:
                    eia_vals[(msn, r["YYYYMM"][:4])] = v / BTU_PER_TWH
    us_yr = "2025" if ("ESRCBUS", "2025") in eia_vals else "2024"
    us_res = eia_vals.get(("ESRCBUS", us_yr), 1514.9)
    us_com = eia_vals.get(("ESCCBUS", us_yr), 1493.4)
    us_ind = eia_vals.get(("ESICBUS", us_yr), 1042.2)
    us_trn = eia_vals.get(("ESACBUS", us_yr), 7.3)
    us_tot = us_res + us_com + us_ind + us_trn

    sectoral_benchmarks = [
        {
            "id": "CHN",
            "name": "中国（NEA 全社会用电口径）",
            "year": 2025,
            "totalTWh": 10368.2,
            "industryTWh": 6636.6,
            "commercialTWh": 1994.2,
            "residentialTWh": 1588.0,
            "otherTWh": 149.4,
            "industryPct": 64.01,
            "commercialPct": 19.23,
            "residentialPct": 15.32,
            "otherPct": 1.44,
            "note": "二产占64.0%（高技术及装备制造+6.4%）；三产+8.2%（充换电+48.8%、信息传输软件+17.0%）；居民+6.3%；一产149.4 TWh（+9.9%）。",
            "source": "国家能源局 2025年全社会用电量统计发布",
            "sourceUrl": "https://www.nea.gov.cn/20260121/715f79826488476a9162da7c8bd77c80/c.html",
        },
        {
            "id": "USA",
            "name": "美国（EIA 终端售电口径）",
            "year": int(us_yr),
            "totalTWh": r1(us_tot),
            "industryTWh": r1(us_ind),
            "commercialTWh": r1(us_com),
            "residentialTWh": r1(us_res),
            "otherTWh": r1(us_trn),
            "industryPct": r2(us_ind / us_tot * 100.0),
            "commercialPct": r2(us_com / us_tot * 100.0),
            "residentialPct": r2(us_res / us_tot * 100.0),
            "otherPct": r2(us_trn / us_tot * 100.0),
            "note": "居民（37.3%）与商业（36.8%，含数据中心机房与商业楼宇空调）合计占终端售电 74.1%，工业占 25.7%（不含企业自备电厂自发自用及输配线损）。",
            "source": f"U.S. EIA Monthly Energy Review Tables 2.2–2.5 ({us_yr})",
            "sourceUrl": "https://www.eia.gov/totalenergy/data/monthly/",
        },
    ]

    # 4b. European economies from Ember/Eurostat EU Electrification dataset
    eu_targets = [
        ("EU", "EU", "欧盟27国（Eurostat 终端口径）"),
        ("DEU", "Germany", "德国"),
        ("FRA", "France", "法国"),
        ("GBR", "United Kingdom", "英国"),
        ("ITA", "Italy", "意大利"),
        ("ESP", "Spain", "西班牙"),
        ("NLD", "Netherlands", "荷兰"),
        ("POL", "Poland", "波兰"),
        ("SWE", "Sweden", "瑞典"),
        ("NOR", "Norway", "挪威"),
    ]
    eu_raw = defaultdict(lambda: defaultdict(dict))
    for r in csv.DictReader(io.StringIO(eu_elec_txt)):
        if r.get("FUEL") != "Electricity":
            continue
        c = r.get("COUNTRY_OR_REGION", "").strip()
        yr = r.get("YEAR", "").strip()
        sec = r.get("SECTOR_NAME", "").strip()
        val = num(r.get("CONSUMPTION_TWH"))
        if val is not None:
            eu_raw[(c, yr)][sec] = val

    for code, cname, label in eu_targets:
        yr_pick = next((y for y in ("2025", "2024", "2023") if "All sectors" in eu_raw.get((cname, y), {})), None)
        if not yr_pick:
            continue
        m = eu_raw[(cname, yr_pick)]
        tot = m.get("All sectors", 0.0)
        if tot <= 0:
            continue
        ind = m.get("Industry", 0.0)
        hh = m.get("Households")
        com = m.get("Commercial and public services")
        bldg = m.get("Buildings", 0.0)
        if hh is None or com is None:
            hh = bldg * 0.52
            com = bldg * 0.48
        oth = m.get("Transport", 0.0) + m.get("Other sectors", 0.0)
        sectoral_benchmarks.append({
            "id": code,
            "name": label,
            "year": int(yr_pick),
            "totalTWh": r1(tot),
            "industryTWh": r1(ind),
            "commercialTWh": r1(com),
            "residentialTWh": r1(hh),
            "otherTWh": r1(oth),
            "industryPct": r2(ind / tot * 100.0),
            "commercialPct": r2(com / tot * 100.0),
            "residentialPct": r2(hh / tot * 100.0),
            "otherPct": r2(oth / tot * 100.0),
            "note": f"终端电力消费合计 {r1(tot)} TWh：工业 {r1(ind)} TWh、商业公共服务 {r1(com)} TWh、居民家庭 {r1(hh)} TWh、交通与农林 {r1(oth)} TWh。",
            "source": "Ember / Eurostat European Electrification Data Tool",
            "sourceUrl": "https://ember-energy.org/data/europe-electrification-data/",
        })

    return {
        "years": GLOBAL_YEARS,
        "world2025DemandTWh": r2(world_2025_demand),
        "economies": economies_out,
        "sectoralStructure": sectoral_benchmarks,
    }


def load_wind_high_freq():
    """Extract 2024-01 to 2026-10 monthly consumption series from data/lab-series/batch-3-02.zip."""
    zpath = ROOT / "data" / "lab-series" / "batch-3-02.zip"
    if not zpath.is_file():
        return {}
    out = {}
    specs = [
        ("gd_total", "S5108119.csv", 10000.0, "广东全社会月度用电量（3—12月单月值，1—2月合并未单列）", "亿千瓦时"),
        ("gd_ind_cum", "M6407512.csv", 1.0, "广东工业用电量（年内累计值）", "亿千瓦时"),
        ("hn_total", "M6310014.csv", 10000.0, "海南全社会用电量（2—12月当月值）", "亿千瓦时"),
        ("hn_ind", "M6407518.csv", 10000.0, "海南工业用电量（2—12月当月值）", "亿千瓦时"),
        ("gx_nonferrous", "M6314426.csv", 1.0, "广西有色金属冶炼及压延加工业当月用电量", "亿千瓦时"),
    ]
    with zipfile.ZipFile(zpath) as zf:
        names = set(zf.namelist())
        for key, fn, scale, label, unit in specs:
            if fn not in names:
                continue
            raw = zf.read(fn).decode("utf-8-sig", errors="replace")
            pts = {}
            for row in csv.DictReader(io.StringIO(raw)):
                ym = row.get("统计日期", "")[:7]
                v = num(row.get("数值"))
                if ym >= "2022-01" and v is not None:
                    pts[ym] = round(v / scale, 2)
            periods = sorted(pts.keys())
            out[key] = {
                "id": key,
                "label": label,
                "unit": unit,
                "periods": periods,
                "values": [pts[p] for p in periods],
            }
    return out


def build_china_demand(demand_cache_dir):
    # 1. Load Power-Lab 2006-03 to 2023-12 monthly provincial CSV
    prov_csv_txt = fetch_text(URL_CHINA_PROV_MONTHLY, demand_cache_dir / "provincial_monthly_revised.csv")
    reader = csv.DictReader(io.StringIO(prov_csv_txt))
    month_cols = sorted([c for c in reader.fieldnames if c != "province"])
    pl_rows = {row["province"].strip(): row for row in reader}

    # 2. Load generation.json (31 provinces 2011–2025 yearly generation)
    gen_json = json.loads((DEST / "generation.json").read_text(encoding="utf-8"))
    gen_yearly = gen_json["frequencies"]["yearly"]
    gen_years = [int(y) for y in gen_yearly["periods"]]
    gen_metrics = gen_yearly["metrics"]

    # 3. Load Wind 2024-2026 high-frequency provincial series
    high_freq = load_wind_high_freq()
    gd_hf_map = dict(zip(high_freq.get("gd_total", {}).get("periods", []), high_freq.get("gd_total", {}).get("values", [])))
    hn_hf_map = dict(zip(high_freq.get("hn_total", {}).get("periods", []), high_freq.get("hn_total", {}).get("values", [])))

    hf_periods_24_26 = [f"{y}-{m:02d}" for y in (2024, 2025, 2026) for m in range(1, 13) if f"{y}-{m:02d}" <= "2026-10"]

    provinces_out = []
    for (
        code, zh, pl_key, grid_reg, is_south5, pop24, pop25,
        dem24, dem25, yoy25, cec_exp25, basis25, src_name, src_url, note
    ) in CHINA_PROVINCES:
        pl_row = pl_rows[pl_key]
        monthly_06_23 = [r2(num(pl_row.get(mc))) for mc in month_cols]

        # Compute annual sums 2007-2023 from monthly_06_23
        by_yr = defaultdict(list)
        for mc, val in zip(month_cols, monthly_06_23):
            if val is not None:
                by_yr[int(mc[:4])].append(val)

        annual_demand = []
        official_hist_overrides = {("37", 2020): 6940.0}  # 山东省能源局官方发布2020年全社会用电量6940亿千瓦时
        for y in CN_PROV_YEARS:
            if y <= 2023:
                vals = by_yr.get(y, [])
                if (code, y) in official_hist_overrides:
                    annual_demand.append(official_hist_overrides[(code, y)])
                else:
                    annual_demand.append(r2(sum(vals)) if len(vals) == 12 else None)
            elif y == 2024:
                annual_demand.append(r2(dem24))
            elif y == 2025:
                annual_demand.append(r2(dem25))

        dem20 = annual_demand[CN_PROV_YEAR_IDX[2020]]
        dem23 = annual_demand[CN_PROV_YEAR_IDX[2023]]
        cagr_14th = cagr(dem20, dem25, 5)
        calc_yoy25 = yoy25 if yoy25 is not None else (r2((dem25 / dem24 - 1.0) * 100.0) if (dem25 and dem24) else None)

        # Generation 2011-2025 from generation.json
        prov_gen_total = [r2(v) for v in gen_metrics["total"][code]]
        gen25_idx = gen_years.index(2025)
        gen25 = prov_gen_total[gen25_idx]
        clean25 = sum((gen_metrics[f][code][gen25_idx] or 0.0) for f in ("hydro", "wind", "solar", "nuclear"))
        clean25 = r2(clean25)
        clean_share_gen = r1(clean25 / gen25 * 100.0) if (gen25 and gen25 > 0) else None
        coal25 = r2(gen_metrics["coalpower"][code][gen25_idx])
        wind_solar25 = r2((gen_metrics["wind"][code][gen25_idx] or 0.0) + (gen_metrics["solar"][code][gen25_idx] or 0.0))

        difference25, ratio25, comparison25 = provincial_comparison(dem25, gen25)
        pop_use = pop25 or pop24
        per_cap_kwh = round((dem25 * 10000.0) / pop_use, 0) if (dem25 and pop_use and pop_use > 0) else None

        # High-frequency 2024-2026 monthly series if available
        m_24_26 = None
        ytd_2026_info = None
        if code == "44" and gd_hf_map:
            m_24_26 = [gd_hf_map.get(p) for p in hf_periods_24_26]
            # Official 1-6M 2026 = 4714.8 + July-Oct from S5108119
            jul_oct_26 = sum(gd_hf_map.get(f"2026-{m:02d}", 0.0) for m in (7, 8, 9, 10))
            ytd_2026_info = {
                "period": "2026年1—10月",
                "demandYiKWh": r1(4714.8 + jul_oct_26),
                "note": "上半年官方全社会用电4714.8亿千瓦时（+8.8%），叠加7—10月当月实测（7月1008.0、8月1056.1、9月981.1、10月928.7亿千瓦时）；1—9月工业用电累计4329.11亿千瓦时（+7.6%）。",
            }
        elif code == "46" and hn_hf_map:
            m_24_26 = [hn_hf_map.get(p) for p in hf_periods_24_26]
            feb_oct_26 = sum(hn_hf_map.get(f"2026-{m:02d}", 0.0) for m in range(2, 11))
            ytd_2026_info = {
                "period": "2026年2—10月（当月合计）",
                "demandYiKWh": r2(feb_oct_26),
                "note": "海南省统计局2026年2—10月当月用电合计455.06亿千瓦时（其中7月53.79、8月52.12、10月51.11亿千瓦时）。",
            }
        elif code == "12":
            ytd_2026_info = {
                "period": "2026年1—9月",
                "demandYiKWh": 899.4,
                "yoyPct": 3.8,
                "note": "前三季度天津全社会用电量899.4亿千瓦时（+3.8%），算力中心新兴产业用电同比猛增86.8%。",
            }
        elif code == "45" and "gx_nonferrous" in high_freq:
            ytd_2026_info = {
                "period": "2026年1—10月（有色冶炼专项）",
                "demandYiKWh": 440.65,
                "note": "广西第二产业有色金属冶炼及压延加工业2026年1—10月累计用电440.65亿千瓦时（10月当月44.95亿千瓦时）。",
            }

        provinces_out.append({
            "code": code,
            "name": zh,
            "nameEn": pl_key,
            "region": grid_reg,
            "isSouth5": is_south5,
            "snapshot": {
                "demand2025": r2(dem25),
                "yoy2025Pct": calc_yoy25,
                "demand2024": r2(dem24),
                "demand2023": r2(dem23),
                "demand2020": r2(dem20),
                "cagr14thFypPct": cagr_14th,
                "nationalSharePct": r2(dem25 / 103682.0 * 100.0) if dem25 else None,
                "gen2025": gen25,
                "coalGen2025": coal25,
                "cleanGen2025": clean25,
                "windSolarGen2025": wind_solar25,
                "cleanShareGenPct": clean_share_gen,
                "demandMinusGen2025": difference25,
                "genDemandRatioPct": ratio25,
                # Legacy keys are numeric aliases, not measured exchanges or self-sufficiency.
                "netImport2025": difference25,
                "selfSuffPct": ratio25,
                "cecOfficialExport2025": cec_exp25,
                "balanceRole": comparison25,
                "populationWan": pop_use,
                "perCapitaKWh": int(per_cap_kwh) if per_cap_kwh is not None else None,
                "basis2025": basis25,
                "sourceName": src_name,
                "sourceUrl": src_url,
                "note": note,
                "ytd2026": ytd_2026_info,
            },
            "annualDemand": annual_demand,
            "genYears": gen_years,
            "annualGen": prov_gen_total,
            "monthly2006_2023": monthly_06_23,
            "monthly2024_2026": m_24_26,
        })

    provinces_out.sort(key=lambda p: -(p["snapshot"]["demand2025"] or 0))
    for rank, p in enumerate(provinces_out, 1):
        p["snapshot"]["rank2025"] = rank

    # 4. Sub-grid series (冀北/冀南、蒙西/蒙东)
    subgrids = []
    for sg_key, sg_zh, parent_code in [
        ("Hebei-S", "河北南网（冀南）", "13"),
        ("Hebei-N", "冀北电网", "13"),
        ("IMAR-W", "蒙西电网", "15"),
        ("IMAR-E", "蒙东电网", "15"),
    ]:
        if sg_key not in pl_rows:
            continue
        r = pl_rows[sg_key]
        m_vals = [r2(num(r.get(mc))) for mc in month_cols]
        y2023 = r2(sum(v for mc, v in zip(month_cols, m_vals) if mc.startswith("2023-") and v is not None))
        y2025 = 3068.1 if sg_key == "Hebei-S" else (2273.6 if sg_key == "Hebei-N" else None)
        subgrids.append({
            "id": sg_key,
            "name": sg_zh,
            "parentCode": parent_code,
            "demand2023": y2023,
            "demand2025": y2025,
            "monthly2006_2023": m_vals,
        })

    # 5. National historical & 2024-2026-10 sectoral series (NEA & CEC official)
    # 2007-2015 from 31-province NBS/CEC aggregate, 2016-2025 exact NEA 2025 Electricity Market Report
    nea_national = {
        2007: 32712, 2008: 34541, 2009: 37032, 2010: 41999, 2011: 47001,
        2012: 49657, 2013: 53423, 2014: 55233, 2015: 55500,
        2016: 59198, 2017: 63077, 2018: 68449, 2019: 72255, 2020: 75110,
        2021: 83128, 2022: 86372, 2023: 92241, 2024: 98521, 2025: 103682,
    }
    nat_years = list(range(2007, 2026))
    nat_demand = [nea_national[y] for y in nat_years]
    nat_yoy = [None] + [r2((nat_demand[i] / nat_demand[i - 1] - 1.0) * 100.0) for i in range(1, len(nat_years))]
    nat_yoy[-2] = 6.80  # NEA official 2024 YoY
    nat_yoy[-1] = 5.00  # NEA official 2025 YoY

    econ_path = ROOT / "data/econ/power-economy-monitor.json"
    econ = json.loads(econ_path.read_text(encoding="utf-8")) if econ_path.is_file() else {}
    service_highlights = "；".join(
        f"{row['periodLabel']}用电{row['yiKWh']}亿千瓦时（同比{row['yoyPct']:+.1f}%）"
        if "yiKWh" in row else f"{row['periodLabel']}数据待核"
        for row in internet_service_observations(econ, "2026-10")
    )
    national = {
        "years": nat_years,
        "demandYiKWh": nat_demand,
        "yoyPct": nat_yoy,
        "marketTrading": {
            "years": list(range(2016, 2026)),
            "tradedWanYiKWh": [1.00, 1.63, 2.07, 2.83, 3.17, 3.78, 5.25, 5.67, 6.18, 6.64],
            "shareOfDemandPct": [16.9, 25.8, 30.2, 39.2, 42.2, 45.5, 60.8, 61.5, 62.7, 64.0],
            "interProvincial2025YiKWh": 21237,
            "crossRegionMarket2025YiKWh": 15921,
            "source": "国家能源局《2025年度中国电力市场发展报告》（2026年6月）",
            "sourceUrl": "http://www.nea.gov.cn/20260609/2d1bf220b5a642e2b1199a015bd6cf13/202606092d1bf220b5a642e2b1199a015bd6cf13_073fd3822bbbd048df9c5e8a6d3befc423.pdf",
        },
        "sectoralPeriods": [
            {
                "period": "2024全年",
                "totalYiKWh": 98521, "yoyPct": 6.8,
                "primaryYiKWh": 1357, "primaryYoYPct": 6.3,
                "secondaryYiKWh": 63874, "secondaryYoYPct": 5.1,
                "tertiaryYiKWh": 18348, "tertiaryYoYPct": 9.9,
                "residentialYiKWh": 14942, "residentialYoYPct": 10.6,
                "highlights": "高技术及装备制造+10.3%；充换电服务业811亿千瓦时（+50.9%）；互联网和相关服务+21.7%。",
                "sourceUrl": "https://www.nea.gov.cn/20250120/4f7f249bac714e7693adecac996d742f/c.html",
            },
            {
                "period": "2025全年",
                "totalYiKWh": 103682, "yoyPct": 5.0,
                "primaryYiKWh": 1494, "primaryYoYPct": 9.9,
                "secondaryYiKWh": 66366, "secondaryYoYPct": 3.7,
                "tertiaryYiKWh": 19942, "tertiaryYoYPct": 8.2,
                "residentialYiKWh": 15880, "residentialYoYPct": 6.3,
                "highlights": "全球首次突破10万亿千瓦时（7月10226、8月10154连续两月破万亿）；三产与居民贡献增量50%；充换电+48.8%、信息传输软件+17.0%、全国算力中心用电1700亿千瓦时（占1.6%）。",
                "sourceUrl": "https://www.nea.gov.cn/20260121/715f79826488476a9162da7c8bd77c80/c.html",
            },
            {
                "period": "2026年1—6月",
                "totalYiKWh": 50999, "yoyPct": 5.3,
                "primaryYiKWh": 711, "primaryYoYPct": 4.9,
                "secondaryYiKWh": 33057, "secondaryYoYPct": 5.1,
                "tertiaryYiKWh": 9916, "tertiaryYoYPct": 8.0,
                "residentialYiKWh": 7315, "residentialYoYPct": 3.1,
                "highlights": "工业用电32760亿千瓦时（+5.3%）；充换电服务业810亿千瓦时、互联网数据服务494亿千瓦时；风光发电量占全社会用电量比重达24.6%。",
                "sourceUrl": "https://www.nea.gov.cn/20260730/3ce671c387574eeeb120fc3825be0399/c.html",
            },
            {
                "period": "2026年1—10月",
                "totalYiKWh": 89442, "yoyPct": 3.7,
                "primaryYiKWh": 1306, "primaryYoYPct": 3.4,
                "secondaryYiKWh": 56886, "secondaryYoYPct": 3.9,
                "tertiaryYiKWh": 17823, "tertiaryYoYPct": 6.8,
                "residentialYiKWh": 13427, "residentialYoYPct": -0.8,
                "highlights": f"高技术及装备制造业10729亿千瓦时（+8.5%）；充换电服务业1500亿千瓦时（+55.9%）。10月当月全社会用电量8709亿千瓦时（+1.6%）。互联网数据服务（行业统计，非全部算力用电）：{service_highlights}。",
                "sourceUrl": "https://www.nea.gov.cn/20261123/c7b24ed8e9f84139bfdb5dc4a37325e2/c.html",
            },
        ],
        "regionalGrowth": [
            {"region": "东部地区（10省市）", "yoy2024Pct": 6.8, "yoy2025Pct": 5.5, "cagr14thFypPct": 6.5},
            {"region": "中部地区（6省）", "yoy2024Pct": 6.9, "yoy2025Pct": 4.9, "cagr14thFypPct": 6.9},
            {"region": "西部地区（12省区市）", "yoy2024Pct": 7.5, "yoy2025Pct": 4.4, "cagr14thFypPct": 7.2},
            {"region": "东北地区（3省）", "yoy2024Pct": 2.5, "yoy2025Pct": 4.4, "cagr14thFypPct": 4.0},
        ],
    }

    national["sectoralPeriods"] = sync_nea_national_bulletins(national["sectoralPeriods"])
    return {
        "unit": "亿千瓦时",
        "annualYears": CN_PROV_YEARS,
        "monthlyPeriods2006_2023": month_cols,
        "monthlyPeriods2024_2026": hf_periods_24_26,
        "highFreqSeries": high_freq,
        "national": national,
        "provinces": provinces_out,
        "subgrids": subgrids,
    }



def sync_nea_national_bulletins(sectoral_periods):
    """Discover newly published NEA monthly/annual national electricity consumption bulletins."""
    known_periods = {p["period"] for p in sectoral_periods}
    known_urls = {p.get("sourceUrl") for p in sectoral_periods}
    # 本地已核实的原发数据不依赖列表页的标题格式、排序或网络连通性。
    for item in nea_actuals.read():
        record = nea_actuals.sector_period(item)
        if record["period"] not in known_periods:
            sectoral_periods.append(record)
            known_periods.add(record["period"])
            known_urls.add(record["sourceUrl"])
    ds_url = "https://www.nea.gov.cn/xwzx/ds_8839d76f7cb542ca8cbaab7122cc9b83.json"
    try:
        req = Request(ds_url, headers={"User-Agent": UA})
        with urlopen(req, timeout=20) as resp:
            items = json.loads(resp.read().decode("utf-8", errors="ignore")).get("datasource", [])
    except Exception as exc:
        print(f"::warning::NEA national bulletin check skipped ({exc})")
        return sectoral_periods

    for row in items[:120]:
        title = re.sub(r"<[^>]+>", "", str(row.get("showTitle") or "")).strip()
        monthly_title = re.fullmatch(r"(20\d\d)年(1[0-2]|0?[3-9])月份?全社会用电量同比(?:增长|下降)\d+(?:\.\d+)?%", title)
        if "全社会用电量" not in title or ("发布" not in title and not monthly_title):
            continue
        pub_url = str(row.get("publishUrl") or "").strip()
        if pub_url.startswith("../"):
            full_url = "https://www.nea.gov.cn/" + pub_url[3:]
        elif pub_url.startswith("http"):
            full_url = pub_url.replace("http://www.nea.gov.cn/", "https://www.nea.gov.cn/")
        else:
            continue
        if full_url in known_urls or not full_url.startswith("https://www.nea.gov.cn/"):
            continue
        if monthly_title:
            ym = f"{monthly_title[1]}-{int(monthly_title[2]):02}"
            period_label = f"{ym[:4]}年1—{int(ym[5:])}月" if ym[5:] != "12" else ym[:4] + "全年"
            if period_label in known_periods:
                continue
            try:
                with urlopen(Request(full_url, headers={"User-Agent": UA}), timeout=15) as response:
                    release = nea_actuals.parse_release(response.read().decode("utf-8"), response.geturl())
                if release["month"] != ym or release["title"] != title:
                    raise ValueError("列表与原文不符")
                record = nea_actuals.sector_period(release)
                if record["period"] not in known_periods:
                    sectoral_periods.append(record)
                    known_periods.add(record["period"])
                    known_urls.add(record["sourceUrl"])
            except (OSError, ValueError, KeyError) as exc:
                print(f"::warning::国家能源局{ym}通报尚未同步 ({exc})")
            continue

        pub_year_m = re.search(r"(20\d{2})", str(row.get("publishTime") or full_url))
        pub_year = int(pub_year_m.group(1)) if pub_year_m else 2026
        m_range = re.search(r"(?:(20\d{2})年)?\s*1[-—~～至](\d{1,2})月", title)
        m_full = re.search(r"(20\d{2})年全社会用电量", title)
        if m_range:
            yr = int(m_range.group(1)) if m_range.group(1) else pub_year
            end_m = int(m_range.group(2))
            period_label = f"{yr}年1—{end_m}月"
        elif m_full:
            yr = int(m_full.group(1))
            period_label = f"{yr}全年"
        else:
            continue
        if period_label in known_periods:
            continue

        try:
            art_req = Request(full_url, headers={"User-Agent": UA})
            with urlopen(art_req, timeout=15) as r:
                html = r.read().decode("utf-8", errors="ignore")
            plain = re.sub(r"\s+", "", re.sub(r"<[^>]+>", "", html))
            if m_range:
                # 先限定累计段，禁止把前面的当月分产业用电量配到累计总量。
                span = re.search(fr"1[-—~～至]0?{end_m}月份?[，,]?全社会用电量", plain)
                if not span:
                    continue
                plain = plain[span.start():]
                next_month = re.search(fr"(?<![—~～至\d-])0?{end_m}月份?[，,]?全社会用电量", plain)
                if next_month:
                    plain = plain[:next_month.start()]
            m_tot = re.search(r"(?:累计|全社会用电量)(\d{4,7}(?:\.\d+)?)亿千瓦时，同比(增长|下降)(\d+(?:\.\d+)?)%", plain)
            m_p1 = re.search(r"第一产业用电量(\d+(?:\.\d+)?)亿千瓦时，同比(增长|下降)(\d+(?:\.\d+)?)%", plain)
            m_p2 = re.search(r"第二产业用电量(\d+(?:\.\d+)?)亿千瓦时，同比(增长|下降)(\d+(?:\.\d+)?)%", plain)
            m_p3 = re.search(r"第三产业用电量(\d+(?:\.\d+)?)亿千瓦时，同比(增长|下降)(\d+(?:\.\d+)?)%", plain)
            m_res = re.search(r"城乡居民生活用电量(\d+(?:\.\d+)?)亿千瓦时，同比(增长|下降)(\d+(?:\.\d+)?)%", plain)
            if not (m_tot and m_p1 and m_p2 and m_p3 and m_res):
                continue
            def val_yoy(mm):
                v = float(mm.group(1))
                v = int(v) if v.is_integer() else round(v, 1)
                y = round(float(mm.group(3)) * (-1.0 if mm.group(2) == "下降" else 1.0), 1)
                return v, y
            tot_v, tot_y = val_yoy(m_tot)
            p1_v, p1_y = val_yoy(m_p1)
            p2_v, p2_y = val_yoy(m_p2)
            p3_v, p3_y = val_yoy(m_p3)
            res_v, res_y = val_yoy(m_res)
            if abs(tot_v - p1_v - p2_v - p3_v - res_v) > 2:
                continue
            sectoral_periods.append({
                "period": period_label,
                "totalYiKWh": tot_v, "yoyPct": tot_y,
                "primaryYiKWh": p1_v, "primaryYoYPct": p1_y,
                "secondaryYiKWh": p2_v, "secondaryYoYPct": p2_y,
                "tertiaryYiKWh": p3_v, "tertiaryYoYPct": p3_y,
                "residentialYiKWh": res_v, "residentialYoYPct": res_y,
                "highlights": f"国家能源局自动同步公报（{title}）。",
                "sourceUrl": full_url,
            })
            known_periods.add(period_label)
            known_urls.add(full_url)
            print(f"  [+NEA Bulletin] Added {period_label}: {tot_v} 亿千瓦时 ({tot_y:+.1f}%)")
        except Exception:
            continue
    return sectoral_periods


def write_csv_exports(payload):
    # 1. Global 35 economies CSV
    g_csv = DEST / "world-electricity-demand.csv"
    g_years = payload["global"]["years"]
    idx_map = {y: g_years.index(y) for y in (2000, 2010, 2015, 2020, 2023, 2024, 2025)}
    with g_csv.open("w", encoding="utf-8-sig", newline="") as f:
        w = csv.writer(f)
        w.writerow([
            "代码", "经济体", "英文名", "区域分组", "最新年度",
            "2000用电量_TWh", "2010用电量_TWh", "2015用电量_TWh", "2020用电量_TWh",
            "2023用电量_TWh", "2024用电量_TWh", "2025用电量_TWh",
            "2025同比_%", "2015至2025年均增速_%", "2020至2025年均增速_%", "占全球比重_%",
            "人均用电量_kWh", "2025总发电量_TWh", "净受入电量_TWh", "净受入占比_%", "发电自给率_%",
            "最新月度", "最新当月用电_TWh", "2026累计期间", "2026累计用电_TWh", "2026累计同比_%",
        ])
        for e in payload["global"]["economies"]:
            s = e["snapshot"]
            d = e["annual"]["demand"]
            w.writerow([
                e["id"], e["name"], e["nameEn"], e["region"], s["demandYear"],
                d[idx_map[2000]], d[idx_map[2010]], d[idx_map[2015]], d[idx_map[2020]],
                d[idx_map[2023]], d[idx_map[2024]], d[idx_map[2025]],
                s["demandYoYPct"], s["cagr2015_2025Pct"], s["cagr2020_2025Pct"], s["worldSharePct"],
                s["perCapitaKWh"], s["genTWh"], s["netImportsTWh"], s["netImportsSharePct"], s["selfSuffPct"],
                s["latestMonth"], s["latestMonthDemandTWh"], s["ytd2026Period"], s["ytd2026DemandTWh"], s["ytd2026YoYPct"],
            ])

    write_provincial_csv(payload)


def write_provincial_csv(payload):
    # 2. China 31 provinces CSV
    c_csv = DEST / "china-provincial-demand.csv"
    c_years = payload["china"]["annualYears"]
    c_idx = {y: c_years.index(y) for y in (2007, 2010, 2015, 2020, 2021, 2022, 2023, 2024, 2025)}
    with c_csv.open("w", encoding="utf-8-sig", newline="") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow([
            "2025排名", "行政代码", "省区市", "区域电网分组", "南方五省区",
            "2007用电_亿kWh", "2010用电_亿kWh", "2015用电_亿kWh", "2020用电_亿kWh",
            "2021用电_亿kWh", "2022用电_亿kWh", "2023用电_亿kWh", "2024用电_亿kWh", "2025用电_亿kWh",
            "2025同比_%", "十四五年均增速_%", "占全国比重_%",
            "2025规上发电_亿kWh", "2025清洁发电_亿kWh", "全社会用电减规上发电统计差额_亿kWh", "规上发电与全社会用电之比_%",
            "中电联公布净外送（宁夏为跨区外送下限）_亿kWh", "发用电统计比较", "常住人口_万人", "人均用电量_kWh",
            "2025统计口径", "数据出处", "出处链接",
        ])
        for p in payload["china"]["provinces"]:
            s = p["snapshot"]
            d = p["annualDemand"]
            difference, ratio, comparison = provincial_comparison(s["demand2025"], s["gen2025"])
            w.writerow([
                s["rank2025"], p["code"], p["name"], p["region"], "是" if p["isSouth5"] else "否",
                d[c_idx[2007]], d[c_idx[2010]], d[c_idx[2015]], d[c_idx[2020]],
                d[c_idx[2021]], d[c_idx[2022]], d[c_idx[2023]], d[c_idx[2024]], d[c_idx[2025]],
                s["yoy2025Pct"], s["cagr14thFypPct"], s["nationalSharePct"],
                s["gen2025"], s["cleanGen2025"], difference, ratio,
                s["cecOfficialExport2025"], comparison, s["populationWan"], s["perCapitaKWh"],
                s["basis2025"], s["sourceName"], s["sourceUrl"],
            ])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache-dir", type=Path, default=DEFAULT_CACHE)
    parser.add_argument("--demand-cache-dir", type=Path, default=DEFAULT_DEMAND_CACHE)
    args = parser.parse_args()

    DEST.mkdir(parents=True, exist_ok=True)
    global_part = build_global_demand(args.cache_dir)
    china_part = build_china_demand(args.demand_cache_dir)

    payload = {
        "version": 1,
        "updated": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
        "sources": [
            {
                "name": "Ember Global Electricity Data (Yearly 2000–2025 & Monthly through 2026-11)",
                "url": "https://ember-energy.org/data/yearly-electricity-data/",
            },
            {
                "name": "Our World in Data / Energy Institute Statistical Review of World Energy (2026)",
                "url": "https://ourworldindata.org/electricity-mix",
            },
            {
                "name": "国家能源局（NEA）全国电力工业统计与《2025年度中国电力市场发展报告》",
                "url": "https://www.nea.gov.cn/20260121/715f79826488476a9162da7c8bd77c80/c.html",
            },
            {
                "name": "中国电力企业联合会（CEC）《2025-2026年度全国电力供需形势分析预测报告》与各省2025年统计公报",
                "url": "http://www.cepca.org.cn/news/show-34386.html",
            },
            {
                "name": "Power-Lab / china-load-simulation（2006-03 至 2023-12 全国31省区及分网月度全社会用电量开源序列）",
                "url": "https://github.com/Power-Lab/china-load-simulation",
            },
            {
                "name": "U.S. EIA Monthly Energy Review & Ember/Eurostat European Sectoral Electrification Tool",
                "url": "https://www.eia.gov/totalenergy/data/monthly/",
            },
        ],
        "methodologyNotes": [
            "国际总用电需求（Ember/IEA Demand）定义为本国总发电量加上跨境净输入电量（含发电厂厂用电与输配电网线损）；国内国家能源局（NEA）“全社会用电量”涵盖一、二、三产及城乡居民全口径用电（含自备电厂自发自用电与线损）。2025年中国 NEA 全社会用电量为 103,682 亿千瓦时（10,368.2 TWh），Ember 国际统一口径为 10,486.3 TWh。",
            "国内分省发用电统计差额为全社会用电量减规模以上工业发电量。后者不含部分分布式光伏、小水电等规下发电量，差额和比值仅用于统计比较，不能据以判断跨省交换电量、供电自给程度或高峰余缺。中电联另行公布的净外送电量单列，不由差额推算。",
            "分省月度用电序列（2006-03 至 2023-12，共214期）来自清华大学/Power-Lab 开源校准库；2024—2026年10月高频月度追踪收录广东、海南、广西等地方统计局/Wind 公开序列（注：国内统计月报1—2月合并发布，不单列1月或2月当月值）。",
        ],
        "global": global_part,
        "china": china_part,
    }

    out_json = DEST / "electricity-demand.json"
    from build_monthly_study import update_demand, read_observations
    update_demand(payload, read_observations())
    out_json.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    write_csv_exports(payload)

    prov_sum = sum(p["snapshot"]["demand2025"] for p in china_part["provinces"])
    n_m2026 = sum(1 for e in global_part["economies"] if (e["snapshot"]["latestMonth"] or "").startswith("2026-"))
    print(f"Wrote {out_json.name} ({out_json.stat().st_size:,} bytes)")
    print(f"Global economies: {len(global_part['economies'])} (2026 monthly coverage: {n_m2026}/35), sectoral benchmarks: {len(global_part['sectoralStructure'])}")
    print(f"China provinces: {len(china_part['provinces'])}, 2025 sum = {prov_sum:.2f} 亿千瓦时 (NEA national = 103682 亿千瓦时)")


if __name__ == "__main__":
    main()
