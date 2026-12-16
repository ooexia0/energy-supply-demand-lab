"""年度用电与实际GDP证据。保留各版精度，不用模型分项倒推公布增速。"""
import csv
import io
import json
from decimal import Decimal as D
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data/econ/annual-review"
GDP24 = "https://cqszx.gov.cn/bm/xtjj/zwgk_66741/jczwgk_20230406p/tjlyjczwgk/tjsj_20230460po/tjxx/tjnj/202511/P020260107367584032070.pdf#page=170"
GDP25 = "https://delab.uibe.edu.cn/docs/2026-04/abbba6bbe4fa433d8d5f3dc85f7a9206.pdf#page=2"
YN_GDP = "https://stats.yn.gov.cn/zwgk/zfxxgk/fdzdgknr/tjsj/sjfb/202601/t20260121_3052863.html"
NATIONAL = ["https://www.stats.gov.cn/sj/zxfb/202512/t20251226_1962144.html",
            "https://www.stats.gov.cn/sj/zxfb/202602/t20260228_1962662.html"]
# 年度表为当期版本，云南两年均取省统计局2026年1月发布口径，2024年为最终核实数。
GDP = dict(CN=(5.0,5.0), GD=(3.5,3.9), GX=(4.2,5.1), YN=(3.2,4.1), GZ=(5.3,4.9),
           HI=(3.7,4.0), JS=(5.8,5.3), ZJ=(5.5,5.5), SD=(5.7,5.5), SC=(5.7,5.5))
# 全社会用电量（亿千瓦时）、公布同比（%）、出处、网址、四项原值（保留显示位数）。
SOURCES = {
    "CN": [
        ("98521","6.8","国家能源局","https://www.nea.gov.cn/20250120/4f7f249bac714e7693adecac996d742f/c.html", "1357 63874 18348 14942"),
        ("103682","5.0","国家能源局","https://www.nea.gov.cn/20260121/715f79826488476a9162da7c8bd77c80/c.html","1494 66366 19942 15880")],
    "GD": [
        ("9121.03","7.3","广东省统计公报","https://stats.gd.gov.cn/attachment/0/576/576336/4686764.pdf#page=28",""),
        ("9589.73","4.93","南方日报引广东电网初步统计","https://www.zsnews.cn/news/index/view/cateid/37/id/767568.html","171.51 5506.04 2285.99 1626.19")],
    "GX": [
        ("2565","4.8","广西生态环境状况公报","https://sthjt.gxzf.gov.cn/zfxxgk/zfxxgkgl/fdzdgknr/zdlyxxgk/hjzkgb/P020250613584678791273.pdf#page=39",""),
        ("2747.7","5.7","广西新闻网引广西电网","https://www.gxnews.com.cn/staticpages/20260124/newgx69749545-21899878.shtml","")],
    "YN": [
        ("2788.33","10.9","云南省能源局","https://nyj.yn.gov.cn/xwzx/nyxw/202502/t20250206_3197037.html","35.75 2062.06 385.85 304.67"),
        ("2925.38","4.9","云南省统计公报","https://www.ynrd.gov.cn/html/2026/szyw2025_0401/4045337.html","39.33 2130.57 424.31 331.27")],
    "GZ": [
        ("1901.85","6.73","人民网引贵州电力行业协会","https://gz.people.com.cn/n2/2025/0115/c361324-41109018.html",""),
        ("2048.71","7.72","人民网贵州频道","https://gz.people.com.cn/n2/2026/0120/c372080-41477575.html","")],
    "HI": [
        ("518.93","7.6","海南省统计局月报","https://stats.hainan.gov.cn/tjj/tjsu/jdsj/2024/202501/P020250127360656758872.pdf#page=3",""),
        ("544.73","4.97","人民网引海南电网","https://hi.people.com.cn/n2/2026/0127/c231190-41483751.html","")],
    "JS": [
        ("8486.93","8.35","国家能源局江苏监管办","https://jsb.nea.gov.cn/dtyw/jgdt/202501/t20250120_275540.html",""),
        ("8895.41","4.81","国家能源局江苏监管办","https://jsb.nea.gov.cn/dtyw/jgdt/202601/t20260116_294284.html","")],
    "ZJ": [
        ("6780","9.49","浙江在线引国网浙江电力","https://zjnews.zjol.com.cn/zjnews/202501/t20250123_30789547.shtml",""),
        ("7266.5","7.18","人民网引国网浙江电力","https://zj.people.com.cn/n2/2026/0121/c370990-41478912.html","")],
    "SD": [
        ("8319.72","4.45","电力设备管理网引国网山东电力","https://www.cpem.org.cn/list2/104584.html",""),
        ("8670.7",None,"电力行业公开报道","https://www.ccpitep.org.cn/cnt_22596.html","")],
    "SC": [
        ("3999.69","7.77","川投能源年度报告摘要","https://static.cninfo.com.cn/finalpage/2025-04-12/1223072827.PDF#page=3",""),
        ("4117.32","2.41","川投能源年度报告摘要","https://static.cninfo.com.cn/finalpage/2026-04-18/1225117468.PDF#page=3","")]
}
# 旧版本未提供的年度值与实际数值分开存储。
PRIOR_24 = dict(GX=None, YN=2788.73, GZ=1901.88, HI=518.94, JS=8487, SC=None)


def gdp_source(code, i):
    if code == "CN":
        return "国家统计局", NATIONAL[i]
    if code == "YN":
        return "云南省统计局（2024年最终核实）" if not i else "云南省统计局", YN_GDP
    return [("《石柱统计年鉴—2025》表11-2（当期版本）", GDP24),
            ("对外经济贸易大学数字经济实验室分地区年度表", GDP25)][i]


def half(x):
    return D("0.5") * (D(10) ** D(x).as_tuple().exponent)


def read(name):
    return json.loads((ROOT/name).read_text(encoding="utf-8-sig"))


def build_rows():
    public = read("assets/public-data/electricity-demand.json")["china"]
    atlas = read("assets/public-data/provincial-supply-demand-atlas.json")
    bench = read("data/ingest/provincial-sector-benchmarks.json")["regions"]
    forecast = read("data/forecast/dual-scale-forecast-benchmarks.json")
    provinces = {p["name"]:p for p in public["provinces"]}
    mid = {r["id"]:r["base2025"] for r in forecast["regionsMidLong"]}
    short = {("HI" if r["id"]=="hn" else r["id"].upper()):r["annual2025YiKwh"] for r in forecast["regionsShortTerm"]}
    if len(bench)!=10 or {r["regionCode"] for r in bench}!=set(SOURCES):
        raise ValueError("年度对账的地区范围变动，请复核来源")
    rows = []
    for region in bench:
        code, name = region["regionCode"], region["name"]
        for i, year in enumerate((2024,2025)):
            raw, rate, origin, url, parts = SOURCES[code][i]
            n, items = D(raw), parts.split()
            cal = region["years"][str(year)]["calibration"]
            if code=="CN":
                nat=public["national"]
                total = nat["demandYiKWh"][nat["years"].index(year)]
                map_value = atlas["nationalPulse"]["demand2025YiKwh"] if i else None
            else:
                prov=provinces[name]
                total=prov["annualDemand"][public["annualYears"].index(year)]
                m=atlas["provinces"][prov["code"]]
                map_value=m["demHist"][atlas["years"].index(str(year))]
                if prov["snapshot"]["demand"+str(year)]!=total or (i and m["demand2025"]!=total):
                    raise ValueError(f"{name}{year} 概览与年度序列不一致")
            model = cal["totalYiKwh"]
            fc = mid[code]["totalDemandYiKwh"] if i else None
            # 2025 年站内部分省份只保留一位小数，允许半个末位单位的显示差。
            allowed = D(".05") if i and code in ("GD","SC","JS") else D(0)
            if (abs(D(str(total))-n)>allowed or model!=total or
                (map_value is not None and abs(D(str(map_value))-D(str(total)))>D(".05")) or
                (i and (fc!=total or short.get(code,total)!=total or region["gdpGrowth2025Pct"]!=GDP[code][i]))):
                raise ValueError(f"{name}{year} 资料、图集、行业模型或预测基期不一致，请核对来源后重建")
            if i and code!="CN" and rate and (prov["snapshot"]["yoy2025Pct"]!=float(rate) or m["yoy2025"]!=float(rate)):
                raise ValueError(f"{name} 同比与公布口径不符")
            delta = sum(map(D,items))-n if items else None
            tol = sum(map(half,items))+half(raw) if items else None
            if (cal.get("reportedFourSectors") or [])!=list(map(float,items)):
                raise ValueError(f"{name}{year} 同版分项未同步至行业模型")
            if items and len(items)!=4:
                raise ValueError(f"{name} 分项残缺")
            note = "缺少四项同版数，保留总量" if not items else (
                "分项合计超出取整范围，保留差额" if abs(delta)>tol else "分项合计在取整范围内")
            if not i and code in PRIOR_24:
                old=PRIOR_24[code]
                note+=f"。原表{old}，保留版本差" if old is not None else "。补录公开年值"
            if n!=D(str(total)):
                note+="。站内总量保留一位小数"
            gname,gurl=gdp_source(code,i)
            ratio = None
            if i:
                base=SOURCES[code][0][0]
                ratio=(n/D(base)-1)*100
                if rate is None:
                    note+="。未核到发布同比，暂不比较增速差"
                else:
                    lower=((n-half(raw))/(D(base)+half(base))-1)*100
                    upper=((n+half(raw))/(D(base)-half(base))-1)*100
                    if upper<D(rate)-half(rate) or lower>D(rate)+half(rate):
                        note+="。两年总量反算与公布同比不符，沿用公布增速，待核可比基数"
            # 公报披露的同比是独立指标，不通过两年分项相除推得。
            rates = {("YN",2025):["9.7","3.3","10.0","8.7"],("YN",2024):["9.1","12.6","10.1","2.0"],
                     ("GD",2025):["4.99","3.85","7.66","4.88"],("CN",2024):["6.3","5.1","9.9","10.6"],
                     ("CN",2025):["9.9","3.7","8.2","6.3"]}.get((code,year),[])
            rows.append(dict(partGrowth=rates,code=code, region=name, year=year, reported=raw, publishedGrowth=rate,
                total=total, oldTotal=PRIOR_24.get(code,total) if not i else total, model=model, atlas=map_value,
                originalModel=cal["originalSumYiKwh"], forecast=fc, short=short.get(code) if i else None,
                modelChange=round(model-cal["originalSumYiKwh"],4),
                reportedParts=items, difference=float(delta) if items else None, tolerance=float(tol) if items else None,
                ratioGrowth=round(float(ratio),4) if i else None, gdpGrowth=GDP[code][i],
                growthGap=round(float(rate)-GDP[code][i],4) if rate else None, sourceName=origin,sourceUrl=url,
                gdpSource=gname,gdpUrl=gurl,decision=note,reviewer="待人工复核"))
    return rows


def build(check=False):
    rows=build_rows()
    out=io.StringIO(newline="")
    writer=csv.writer(out,lineterminator="\n")
    writer.writerow("地区 年度 公布用电量 原站内值 现站内值 图集 行业模型原合计 行业模型现合计 模型调整额 中长期预测基期 短期预测年值 一产 二产 三产 居民 一产同比% 二产同比% 三产同比% 居民同比% 分项减总量 最大取整差 公布同比% 两年反算% 实际GDP增速% 增速差百分点 处置 复核人 用电来源 链接 经济来源 链接".split())
    for r in rows:
        writer.writerow([r[k] for k in "region year reported oldTotal total atlas originalModel model modelChange forecast short".split()]+
            (r["reportedParts"] or [""]*4)+(r["partGrowth"] or [""]*4)+[r[k] for k in "difference tolerance publishedGrowth ratioGrowth gdpGrowth growthGap decision reviewer sourceName sourceUrl gdpSource gdpUrl".split()])
    output={".json":(json.dumps({"unit":"亿千瓦时","rows":rows},ensure_ascii=False,indent=2)+"\n").encode("utf-8"),
            ".csv":out.getvalue().encode("utf-8-sig")}
    for ext,body in output.items():
        path=OUT.with_suffix(ext)
        if check:
            if not path.exists() or path.read_bytes().replace(b"\r\n",b"\n")!=body.replace(b"\r\n",b"\n"):
                raise ValueError(f"请重建年度核对表 {path.name}")
        else:
            path.write_bytes(body)
    print(f"[annual-review] {len(rows)} 地区年度，{sum(bool(r['reportedParts']) for r in rows)} 组有四项原值")
    return rows


if __name__=="__main__":
    import argparse
    p=argparse.ArgumentParser()
    p.add_argument("--check",action="store_true")
    build(p.parse_args().check)
