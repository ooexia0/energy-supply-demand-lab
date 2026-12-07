"""Build reproducible public research datasets from the named publishers."""
import argparse
import calendar
import csv
import hashlib
import io
import json
import math
import re
import shutil
import tempfile
import time
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from urllib.request import Request, urlopen
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / "assets" / "public-data"
YEAR = 2025
UTC = timezone.utc
GB = "https://api.neso.energy/dataset/8f2fe0af-871c-488d-8bad-960426f24601/resource/b2bde559-3455-4021-b179-dfe60c0337b0/download/demanddata_2025.csv"
US = "https://transmission.bpa.gov/Business/Operations/Wind/OPITabularReports/WindGenTotalLoadYTD_2025.xlsx"
AU = "https://www.nemweb.com.au/Reports/CURRENT/WebData/NEM/PRICEANDDEMAND/PRICE_AND_DEMAND_2025{:02d}_NSW1.CSV"
EMBER = "https://files.ember-energy.org/public-downloads/generation/outputs/release_chn_subnational_generation_{}.csv"
GEO = "https://geo.datav.aliyun.com/areas_v3/bound/100000_full.json"
EMB_PAGE = "https://ember-energy.org/data/china-electricity-data/"
CODES = {
 "Beijing":11,"Tianjin":12,"Hebei":13,"Shanxi":14,"Inner Mongolia":15,
 "Liaoning":21,"Jilin":22,"Heilongjiang":23,"Shanghai":31,"Jiangsu":32,"Zhejiang":33,
 "Anhui":34,"Fujian":35,"Jiangxi":36,"Shandong":37,"Henan":41,"Hubei":42,"Hunan":43,
 "Guangdong":44,"Guangxi":45,"Hainan":46,"Chongqing":50,"Sichuan":51,"Guizhou":52,
 "Yunnan":53,"Tibet (Xizang)":54,"Shaanxi":61,"Gansu":62,"Qinghai":63,"Ningxia":64,"Xinjiang":65
}
FUELS = {"Total generation":"total","Hydro":"hydro","Wind":"wind","Solar":"solar","Nuclear":"nuclear","Coal":"coalpower"}
META = {
 "bpa":dict(name="美国 · BPA 平衡区",operator="Bonneville Power Administration（BPA）",territory="美国西北部 BPA 平衡区",zone="America/Los_Angeles",step=300,field="TOTAL BPA CONTROL AREA LOAD",basis="BPA 电气平衡区内负荷，含其他主体在区内的负荷。源表为五分钟插值快照，保留其 UTC 采样时间。",stamp="采样时刻",source="https://transmission.bpa.gov/Business/Operations/Wind/",credit="来源：Bonneville Power Administration，2025 年度平衡区公开数据。"),
 "neso":dict(name="欧洲 · 英国大不列颠",operator="National Energy System Operator（NESO）",territory="大不列颠电力系统",zone="Europe/London",step=1800,field="ND",basis="National Demand，按大不列颠结算半小时统计。口径排除电站自用、抽水蓄能抽水和跨境出口所需的发电。夏令时切换日有 46 或 50 个结算时段。",stamp="结算时段起点",source="https://www.neso.energy/data-portal/historic-demand-data/historic_demand_data_2025",licence="https://www.neso.energy/data-portal/neso-open-licence",credit="Contains NESO data © National Energy System Operator, supplied under the NESO Open Licence."),
 "aemo":dict(name="澳大利亚 · 新南威尔士",operator="Australian Energy Market Operator（AEMO）",territory="国家电力市场 NSW1 区",zone="Australia/Brisbane",step=300,field="TOTALDEMAND",basis="新南威尔士市场区 NSW1 的五分钟交易需求。NEM 市场时间固定为 AEST（UTC+10）。源表记录时段终点，网页按时段起点对齐。",stamp="交易时段起点（原表为终点）",source="https://www.aemo.com.au/energy-systems/electricity/national-electricity-market-nem/data-nem/aggregated-data",licence="https://www.aemo.com.au/privacy-and-legal-notices/copyright-permissions",credit="Source: Australian Energy Market Operator (AEMO), Aggregated Price and Demand Data, NSW1, 2025.")
}

def download(url):
    for attempt in range(3):
        try:
            with urlopen(Request(url,headers={"User-Agent":"Mozilla/5.0 (public electricity research)"}),timeout=45) as res:
                data=res.read(32_000_001)
            if len(data)>32_000_000: raise ValueError("Unexpected download size")
            return data
        except OSError:
            if attempt==2: raise
            time.sleep(1+attempt)

def write_json(path,value):
    path.parent.mkdir(parents=True,exist_ok=True)
    path.write_text(json.dumps(value,ensure_ascii=False,separators=(",",":"),allow_nan=False)+"\n",encoding="utf8")

def rows(raw):
    return csv.DictReader(io.StringIO(raw.decode("utf-8-sig")))

def num(x):
    if x is None or str(x).strip() in ("","N/A","NA","-"): return None
    value=float(x)
    return round(value,6) if math.isfinite(value) else None

def add(points,timestamp,value):
    value=num(value)
    if value is None: return
    stamp=int(timestamp.timestamp())
    if stamp in points and points[stamp]!=value: raise ValueError(f"Conflicting records {timestamp}")
    points[stamp]=value

def uk():
    points={}
    for r in rows(download(GB)):
        day=datetime.fromisoformat(r["SETTLEMENT_DATE"]).date()
        if day.year!=YEAR: continue
        local=datetime.combine(day,datetime.min.time(),ZoneInfo("Europe/London"))
        t=local.astimezone(UTC)+timedelta(minutes=30*(int(r["SETTLEMENT_PERIOD"])-1))
        if t.astimezone(local.tzinfo).date()!=day: raise ValueError("Invalid UK settlement period")
        add(points,t,r["ND"])
    return points,[GB]

def usa():
    from openpyxl import load_workbook
    wb=load_workbook(io.BytesIO(download(US)),read_only=True,data_only=True)
    data=iter(wb["Data"].values); next(data); headers=[str(c or "").strip().upper() for c in next(data)]
    ti=headers.index("DATE/TIME (UTC)"); vi=next(i for i,h in enumerate(headers) if h.startswith("TOTAL BPA CONTROL AREA LOAD"))
    points={}
    for r in data:
        raw=r[ti]
        if not raw: continue
        t=raw if isinstance(raw,datetime) else datetime.strptime(str(raw).strip(),"%m/%d/%y %H:%M")
        add(points,t.replace(tzinfo=UTC),r[vi])
    wb.close()
    return points,[US]

def australia():
    urls=[AU.format(i) for i in range(1,13)]
    points={}
    with ThreadPoolExecutor(max_workers=4) as pool:
        for raw in pool.map(download,urls):
            for r in rows(raw):
                if r["REGION"]!="NSW1" or r["PERIODTYPE"].strip()!="TRADE": continue
                end=datetime.strptime(r["SETTLEMENTDATE"],"%Y/%m/%d %H:%M:%S").replace(tzinfo=ZoneInfo("Australia/Brisbane"))
                add(points,end-timedelta(minutes=5),r["TOTALDEMAND"])
    return points,urls

def curve(dest,key,reader):
    meta=META[key].copy(); zone=ZoneInfo(meta["zone"]); step=meta["step"]; points,urls=reader()
    months=[]; count=0; missing=0
    buffer=io.StringIO(newline=""); writer=csv.writer(buffer);writer.writerow(["UTC","local_time_with_offset","demand_MW","source_field","operator"])
    for m in range(1,13):
        start=datetime(YEAR,m,1,tzinfo=zone); last=datetime(YEAR+(m==12),m%12+1,1,tzinfo=zone)
        a,b=int(start.timestamp()),int(last.timestamp()); values=[]
        for t in range(a,b,step):
            v=points.get(t); values.append(v)
            d=datetime.fromtimestamp(t,UTC)
            writer.writerow([d.isoformat(),d.astimezone(zone).isoformat(),"" if v is None else v,meta["field"],key])
        present=sum(v is not None for v in values)
        if present<len(values)*.80: raise ValueError(f"{key} {m} coverage {present}/{len(values)}")
        name=f"{YEAR}-{m:02}"
        write_json(dest/"curves"/key/(name+".json"),dict(start=a,step=step,values=values))
        months.append(dict(id=name,start=a,expected=len(values),count=present,raw=urls[m-1] if len(urls)==12 else urls[0]))
        count+=present;missing+=len(values)-present
    rawcsv=buffer.getvalue().encode("utf-8-sig")
    item=ZipInfo(f"{key}-{YEAR}.csv",date_time=(YEAR,1,1,0,0,0));item.compress_type=ZIP_DEFLATED
    with ZipFile(dest/f"{key}-{YEAR}.zip","w") as archive: archive.writestr(item,rawcsv)
    return dict(meta,id=key,year=YEAR,months=months,count=count,missing=missing,unit="MW",download=f"{key}-{YEAR}.zip")

def national(dest):
    atlas={}
    for frequency in ("monthly","yearly"):
        cells=defaultdict(dict);periods=set()
        for r in rows(download(EMBER.format(frequency))):
            name=r["Province"];fuel=r["Electricity source"];val=num(r["Generation (TWh)"])
            if name not in CODES or fuel not in FUELS or val is None:continue
            t=r["Date"][:7] if frequency=="monthly" else r["Year"]
            if not re.fullmatch(r"\d{4}-\d{2}" if frequency=="monthly" else r"\d{4}",t):raise ValueError(t)
            k=(FUELS[fuel],str(CODES[name]));value=round(val*10,5)
            if t in cells[k] and cells[k][t]!=value:raise ValueError((k,t))
            cells[k][t]=value;periods.add(t)
        ticks=sorted(periods); array={}
        for (fuel,code),series in cells.items():array.setdefault(fuel,{})[code]=[series.get(t) for t in ticks]
        if len(array["total"])!=31 or len(ticks)<8:raise ValueError("Incomplete national coverage")
        atlas[frequency]=dict(periods=ticks,metrics=array,raw=EMBER.format(frequency))
    write_json(dest/"generation.json",dict(source=EMB_PAGE,unit="亿千瓦时",frequencies=atlas))

def geometry(dest):
    raw=json.loads(download(GEO))
    # Albers equal-area conic, standard parallels 25/47 degrees, central meridian 105E.
    rad=math.pi/180; n=(math.sin(25*rad)+math.sin(47*rad))/2
    C=math.cos(25*rad)**2+2*n*math.sin(25*rad)
    def xy(lon,lat):
        rho=math.sqrt(C-2*n*math.sin(lat*rad))/n; theta=n*(lon-105)*rad
        return round(660*rho*math.sin(theta),1),round(660*rho*math.cos(theta),1)
    features=[]; main=[]; south=[]
    for f in raw["features"]:
        g=f["geometry"]; pr=f["properties"]; code=str(pr.get("adcode",""))
        name=pr.get("name") or ""; code=code[:2] if re.fullmatch(r"\d{6}",code) and name else "sea"
        polygons=g["coordinates"] if g["type"]=="MultiPolygon" else [g["coordinates"]]
        paths=[]
        for poly in polygons:
            for ring in poly:
                path=[];last=None
                for lon,lat,*more in ring:
                    x,y=xy(lon,lat)
                    if 17.6<=lat<=55:main.append((x,y))
                    if 2.0<=lat<=23.6 and 104.0<=lon<=126:south.append((x,y))
                    if (x,y)!=last:
                        path.append(f"{'M' if not path else 'L'}{x:g},{y:g}");last=(x,y)
                if len(path)>2:paths.append("".join(path)+"Z")
        if paths:features.append(dict(code=code,name=name,d="".join(paths),center=list(xy(*(pr.get("centroid") or pr.get("center") or [105,35])[:2]))))
    if len({f["code"] for f in features if f["code"]!="sea"})!=34:raise ValueError("Incomplete geographic features")
    def bounds(arr,pad):
        x,y=zip(*arr);return [round(min(x)-pad,1),round(min(y)-pad,1),round(max(x)-min(x)+2*pad,1),round(max(y)-min(y)+2*pad,1)]
    write_json(dest/"china-areas.json",dict(view=bounds(main,10),inset=bounds(south,3),features=features,source="https://datav.aliyun.com/portal/school/atlas/atlas_publish"))

def run(section):
    DEST.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(dir=DEST.parent) as tmp:
        dest=Path(tmp)
        if section in ("all","map"):national(dest);geometry(dest)
        if section in ("all","curves"):
            tasks=[("neso",uk),("bpa",usa),("aemo",australia)]
            with ThreadPoolExecutor(max_workers=3) as pool:
                series=list(pool.map(lambda item:curve(dest,*item),tasks))
            write_json(dest/"manifest.json",dict(version=1,series=series))
            print("Verified hourly and sub-hourly sources",[(s["id"],s["count"],s["missing"]) for s in series])
        shutil.copytree(dest,DEST,dirs_exist_ok=True)

if __name__=="__main__":
    opts=argparse.ArgumentParser();opts.add_argument("--section",choices=["all","map","curves"],default="all");run(opts.parse_args().section)
