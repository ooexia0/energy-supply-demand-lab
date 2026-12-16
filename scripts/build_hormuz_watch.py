"""从已入库的价格和进口量重建广东气电专题。区分季度、月份和报价日。"""
import csv
import hashlib
import io
import json
import math
from datetime import date
from pathlib import Path
from statistics import mean
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
LAB = ROOT / "data/lab-series"
OUT = ROOT / "data/forecast/guangdong-fuel-watch.json"
SPECS = {
    "brent": ("S5111905", "布伦特原油现货", "美元/桶"),
    "crude": ("S0027235", "全国原油进口量", "万吨"),
    "lng": ("S0071174", "全国液化天然气进口量", "万吨"),
    "customs": ("S0117127", "全国液化天然气进口均价", "美元/吨"),
    "pipe": ("S0270495", "全国气态天然气进口量", "万吨"),
    "gas": ("S5122457", "广州液化天然气到货价", "元/吨"),
    "coal": ("S5134474", "广州港进口动力煤到岸价（Q5500）", "元/吨"),
    "stock": ("H6006939", "南方电厂电煤库存可用天数", "天"),
}
REFERENCE = "2026-02"
# 美国能源信息署 2026 年 11 月《短期能源展望》能源安全专题，表 4。
# 手工摘录样本，单位分别为万桶/日和亿立方英尺/日，不据此分摊广东气量。
TRANSIT = [
    ["2025Q2", 2110, 110], ["2025Q3", 2140, 109], ["2025Q4", 2160, 105],
    ["2026Q1", 1500, 74], ["2026Q2", 510, 8], ["2026Q3", 910, 14],
]
SOURCES = [
    ("eia-transit", "美国能源信息署", "2026-11", "短期能源展望·能源安全专题 表4",
     "https://www.eia.gov/outlooks/steo/report/energysecurity/article.php"),
    ("iea-gas", "国际能源署", "2026-11-03", "全球天然气安全评估 2026",
     "https://www.iea.org/reports/global-gas-security-review-2026"),
    ("nea-gas", "国家能源局", "2024-06-28", "广东省天然气供应与基础设施情况",
     "https://zfxxgk.nea.gov.cn/2024-06/28/c_1212405726.htm"),
    ("nea-gd", "南方能源监管局", "2026-07-17", "气电调度运行情况复盘会商",
     "https://nfj.nea.gov.cn/xwzx/jgdt/202607/t20260717_304965.html"),
]


def summarize(meta, rows, name, unit):
    code = meta["code"]
    points = {}
    for row in rows:
        if len(row)<6 or row[3]!=code or row[2]!=unit or row[5]!=meta["source"]:
            raise ValueError(f"{code} 指标、单位或来源不符")
        when = date.fromisoformat(row[0]).isoformat()
        value = float(row[1])
        if when in points or not math.isfinite(value) or value < 0:
            raise ValueError(f"{code} {when} 重复或无效")
        points[when] = value
    if not points or len(points)!=meta["count"] or max(points)!=meta["end"] or meta["unit"]!=unit:
        raise ValueError(f"{code} 资料与目录不同步")
    end = max(points)
    months = {}
    for k,v in sorted(points.items()):
        months.setdefault(k[:7],[]).append(v)
    if meta["frequency"]=="月" and any(len(v)!=1 for v in months.values()):
        raise ValueError(f"{code} 同一月出现多条月报")
    by_month = {m: mean(v) for m,v in months.items()}
    latest = points[end]
    prev = by_month.get(f"{int(end[:4])-1}-{end[5:7]}")
    ref = by_month.get(REFERENCE)
    recent = [[k,v] for k,v in sorted(points.items()) if k[:4]==end[:4]]
    high = max(recent,key=lambda pair:pair[1])
    if code in ("S5122457","S5134474") and (not ref or not latest):
        raise ValueError(f"{code} 缺少基期均价或有效报价，保留上一版本")
    return dict(code=code,title=name,unit=unit,source=meta["source"],frequency=meta["frequency"],
                date=end,latest=latest,reference=ref,referenceCount=len(months.get(REFERENCE,[])),
                highDate=high[0],high=high[1],previous=prev,
                yoy=(latest/prev-1)*100 if prev and meta["frequency"]=="月" else None,
                months=[[k,round(v,6)] for k,v in by_month.items() if k>="2025-01"])


def collect():
    meta={s["code"]:s for s in json.loads((LAB/"catalog.json").read_text("utf-8-sig"))["series"]}
    series={}
    for path in sorted(LAB.glob("*.zip")):
        with ZipFile(path) as archive:
            for key,(code,title,unit) in SPECS.items():
                file=code+".csv"
                if file not in archive.namelist():
                    continue
                if key in series:
                    raise ValueError(f"{code} 出现在多个数据包")
                rows=csv.reader(io.StringIO(archive.read(file).decode("utf-8-sig")))
                next(rows)
                series[key]=summarize(meta[code],rows,title,unit)
    if set(series)!=set(SPECS):
        raise ValueError(f"缺少指标 {set(SPECS)-set(series)}")
    sources=[dict(id=i,publisher=p,date=d,title=t,url=u) for i,p,d,t,u in SOURCES]
    result=dict(reference=REFERENCE,transit=TRANSIT,sources=sources,series=series)
    result["revision"]=hashlib.sha256(json.dumps(result,sort_keys=True).encode()).hexdigest()[:10]
    return result


def build(check=False):
    watch=collect()
    body=(json.dumps(watch,ensure_ascii=False,indent=2,allow_nan=False)+"\n").encode()
    if check:
        if not OUT.exists() or json.loads(OUT.read_bytes())!=watch:
            raise ValueError("专题数据未同步，请检查指标并重建快照")
    else:
        if OUT.exists():
            old=json.loads(OUT.read_bytes())
            for k,row in watch["series"].items():
                if row["date"] < old["series"][k]["date"]:
                    raise ValueError(f"{k} 资料期倒退，保留上版")
        tmp=OUT.with_suffix(".json.tmp")
        tmp.write_bytes(body)
        tmp.replace(OUT)
    print("广东气电专题",watch["revision"],"共",len(watch["series"]),"项，最新报价",watch["series"]["gas"]["date"])
    return watch


if __name__=="__main__":
    build()
