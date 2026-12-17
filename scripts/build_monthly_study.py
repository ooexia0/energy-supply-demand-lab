"""Keep the five provincial panels, forecasts and standalone monthly study on one input table."""
import argparse
import csv
from decimal import Decimal, ROUND_HALF_UP
import json
from pathlib import Path

from build_batch6_assets import (OUT_DIR, OUT_JSON, ROOT, load_era5_monthly, run_rolling_forecast_backtest,
                                 shift_ym, weather_adjustment)

DEMAND = ROOT / "assets/public-data/electricity-demand.json"
STUDY = OUT_DIR / "monthly-study.json"
SOURCE = OUT_DIR / "south-five-monthly.csv"
GROUP = {
    # province code, monthly series, year-to-date series, public cross-checks of selected 2026 observations
    "gd": ("44","S5108119","S5120222","广州日报引述南方电网","1—10月同比增长7.6%",
           "https://huacheng.gz-cmc.com/pages/2026/12/02/de6f81a78acc4b10a1ee31b63f458f07.html"),
    "gx": ("45","S5108120","S5120223","中国能源报引述广西壮族自治区统计局","3月230.05，一季度671.76",
           "https://paper.people.com.cn/zgnyb/pad/content/202606/01/content_30160831.html"),
    "yn": ("53","S5108125","S5120228","曲靖经开区统计信息","1—10月2539.64",
           "https://qeda.qj.gov.cn/html/2026/tjxx_1123/19127.html"),
    "gz": ("52","S5108124","S5120227","贵州省能源局引述省电力行业协会","6月166.11，上半年1047.8",
           "https://nyj.guizhou.gov.cn/zwgk/xxgkml/zdlyxx/tjsj/202609/t20260904_90821896.html"),
    "hn": ("46","S5108121","S5120224","中国能源报","上半年293.54",
           "https://paper.people.com.cn/zgnyb/pad/content/202607/27/content_30171887.html"),
}
NOTES = {
    "gd":"电子制造、商贸和居民用电影响各异。夏季关注高温和台风，春节前后需另核对开工日。",
    "gx":"关注电解铝、临港石化和造纸投产。大项目集中投产时，历史趋势可能低估新增用电。",
    "yn":"昆明气温对全省高载能行业的代表性有限。应另核来水与铝硅生产节奏。",
    "gz":"寒潮可能推高电采暖负荷。另需核对磷煤化工、电解铝及算力项目投运进度。",
    "hn":"用电基数较小，单个工业装置检修、旅游消费和台风都可能放大单月误差。原地方月表保留在单序列工具中。"
}
ASOF = "2026-10"
UPDATED = "2026-12-03"


def read_observations(path=SOURCE):
    """Read 万千瓦时 exactly. A blank is never converted to zero, or to the YTD difference."""
    out = {key:{} for key in GROUP}
    with path.open(encoding="utf-8-sig", newline="") as f:
        lines = list(csv.DictReader(f))
    periods = [shift_ym("2024-01",i) for i in range(34) if i%12]
    if [r["period"] for r in lines] != periods:
        raise ValueError("统计期重复、缺失或乱序，请检查月表")
    for r in lines:
        ym = r["period"]
        for code, data in out.items():
            m, y = r[code], r[code+"_ytd"]
            if bool(m) == ym.endswith("-02") or not y:
                raise ValueError(f"{code} {ym} 当月与累计列不符合发布规则")
            for value in (m, y):
                if value and (not Decimal(value).is_finite() or Decimal(value)<=0):
                    raise ValueError(f"{code} {ym} 用电量应为正数")
            monthly = Decimal(m)/10000 if m else None
            total = Decimal(y)/10000
            prev = data.get(shift_ym(ym,-1))
            if prev and total <= prev[1]:
                raise ValueError(f"{code} {ym} 年内累计值非递增")
            data[ym] = (monthly, total)
    return out


def fixed(value):
    return float(value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def update_demand(demand, obs):
    china = demand["china"]
    months = china["monthlyPeriods2024_2026"]
    if months != [shift_ym("2024-01",i) for i in range(34)]:
        raise ValueError("分省图表横轴已变更，请复核")
    provinces = {str(p["code"]):p for p in china["provinces"]}
    for key,(code,mid,cid,*_) in GROUP.items():
        data = obs[key]
        p = provinces[code]
        vals = [fixed(data[d][0]) if d in data and data[d][0] is not None else None for d in months]
        p["monthly2024_2026"] = vals
        p["monthlySource"] = {"monthlyId":mid, "cumulativeId":cid, "updated":UPDATED}
        p["janFebTotals"] = {d[:4]:float(c) for d,(m,c) in data.items() if m is None}
        # Keep the original provincial, sector-specific and historical series separate.
        high = china["highFreqSeries"]
        high[key+"_comparable"] = {"id":key+"_comparable","label":p["name"]+"用电量（同组单月）",
            "unit":"亿千瓦时","periods":[d for d in data if data[d][0] is not None],
            "values":[v for v in vals if v is not None]}
    demand["updated"] = max(demand["updated"], UPDATED, "2026-12-14")
    notes = demand["methodologyNotes"]
    text = ("分省月度用电量历史表来自 Power-Lab（2006年3月至2023年12月）。2024年起，南方五省区采用同组月度用电量。"
            "1—2月仅有累计，单月留空。原表未单列原始发布机构，核查代码及公开资料见五省区月度用电页。")
    for i,note in enumerate(notes):
        if note.startswith("分省月度用电"):
            notes[i]=text
            break
    else:
        notes.append(text)


def refresh_five(bench, demand, weather, obs=None):
    obs = obs or read_observations()
    update_demand(demand,obs)
    china = demand["china"]
    by_id = {r["id"]:r for r in bench["regionsShortTerm"]}
    study = {"asOf": ASOF, "sourceUpdated":UPDATED, "regions":[], "unit":"亿千瓦时"}
    for key,(code,mid,cid,org,reference,url) in GROUP.items():
        reg, data = by_id[key], obs[key]
        prov = next(p for p in china["provinces"] if str(p["code"])==code)
        power = {ym:v for ym,v in zip(china["monthlyPeriods2006_2023"],prov["monthly2006_2023"])
                 if v and v>0 and ym not in ("2023-01","2023-02")}
        power.update({d:fixed(m) for d,(m,c) in data.items() if m is not None})
        dd = weather[reg["station"]]
        bt = run_rolling_forecast_backtest(power,dd,estimate_normal=True)
        reg.update(bt)
        reg["dataFreshnessTier"] = f"用电量至 {ASOF}，1—2月合计另列。单月 {mid}，累计 {cid}。原表未单列原始发布机构"
        reg["structuralErrorNote"] = NOTES[key]
        reg["accuracyGrade"] = "当月实况天气仅用于事后回放，预测请同时核对趋势与常年气象情景。"
        old = {"gd":"原广东样本 WAPE 为 2.80%—6.47%。","hn":"原海南样本 WAPE 为 5.32%—14.58%。"}.get(key,"")
        reg["legacyWapeRangeNote"] = old+"各版样本期和用电序列有差异，五省区比较请统一检验月份。"
        reg["janFebTotals"] = prov["janFebTotals"]
        # The legacy 12-slot energy balance requires two monthly estimates. Retain their joint constraint.
        anchor = {}
        for m in range(1,13):
            mm=f"{m:02d}"
            if m<=2:
                anchor[mm]={"isActual2026":False,"valueYiKwh":reg["janFebTotals"]["2026"]/2,
                            "est2025BaseYiKwh":reg["janFebTotals"]["2025"]/2, "pairEstimate":True}
            elif "2026-"+mm in power:
                anchor[mm]={"isActual2026":True,"valueYiKwh":power["2026-"+mm]}
            else:
                base = power["2025-"+mm]
                anchor[mm]={"isActual2026":False,"est2025BaseYiKwh":base,
                            "valueYiKwh":round(base*(1+reg["defaultTrailingGrowthPct"]/100),2)}
        reg["seasonalAnchor2026"]=anchor
        params = bt["fittedParams"]
        beta = [params[k]/100 for k in ("betaCdd24PctPerDegDay","betaHdd18PctPerDegDay","betaCnyPctPerWeight")]
        future = {t:weather_adjustment(dd,t,*beta,cutoff=ASOF) for i in range(1,13)
                  if (t:=shift_ym(ASOF,i))[5:] not in ("01","02")}
        tests = [r for r in bt["backtestFullSeries"] if r["ym"]>="2024-01"]
        if [t["ym"] for t in tests] != [d for d,(m,_) in data.items() if m is not None]:
            raise ValueError("五省区回测月份不齐 "+key)
        history = []
        for d,(m,c) in data.items():
            delta = None if m is None else float(c-data[shift_ym(d,-1)][1]-m)
            history.append({"ym":d,"monthly":float(m) if m is not None else None,"ytd":float(c),"gap":delta})
        study["regions"].append(dict(id=key,name=reg["name"],monthlyId=mid,ytdId=cid,station=reg["stationName"],
            source=org,ref=reference,url=url,note=NOTES[key],history=history,tests=tests,future=future,
            basis2025=reg["annual2025YiKwh"]))
    bench["southMonthlyAsOf"]=ASOF
    bench["southMonthlyUpdated"]=UPDATED
    return study


def write(path, obj, newline=False):
    raw = json.dumps(obj, ensure_ascii=False,indent=2,allow_nan=False).encode("utf8")+(b"\n" if newline else b"")
    if not path.is_file() or path.read_bytes()!=raw:
        path.write_bytes(raw)


def preview():
    css = (ROOT/"monthly-study.css").read_text("utf8")
    src = "\n".join((ROOT/f).read_text("utf8") for f in ("monthly-core.js","monthly-study.js"))
    data = STUDY.read_text("utf8").replace("<",r"\u003c")
    page = """<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'none'; base-uri 'none'; form-action 'none'">
<title>南方五省区月度用电与预测 · 能源电力供需实验室</title>
<style>body{background:#f3f6f6;margin:0}main{max-width:1220px;margin:auto;padding:clamp(8px,2.5vw,40px)}
@media print{main{padding:0}}</style><style>""" + css + """</style></head><body><main></main>
<script>""" + src.replace("</script",r"<\/script") + "\nMonthlyStudy.render(document.querySelector('main'),"+data+");</script></body></html>\n"
    (ROOT/"docs/branch1-monthly.html").write_bytes(page.encode("utf8"))


def build():
    demand = json.loads(DEMAND.read_bytes())
    bench = json.loads(OUT_JSON.read_bytes())
    study = refresh_five(bench, demand, load_era5_monthly(through=ASOF))
    write(DEMAND,demand,True)
    write(OUT_JSON,bench)
    write(STUDY,study)
    print(f"南方五省区月表更新至 {ASOF}，各 {len(study['regions'][0]['tests'])} 个同月检验值。")


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--preview",action="store_true")
    args=parser.parse_args()
    build()
    if args.preview:
        preview()
