"""省区用电结构研究。输入限于公开数表，补查只执行下列统计方法。"""
from __future__ import annotations

from fractions import Fraction as F
from decimal import Decimal, ROUND_HALF_UP
import re
import study_protocol as annual
from study_protocol import (need, compact, digest, parse, UNSAFE, MODEL, LIMIT,
                            FIVE, FIRST, CUT, LAST, AREAS, fmt)

VERSION=2
WINDOW=("2023","2024","2025")
YEARS=tuple(str(t) for t in range(FIRST,LAST+1))
REGIONS=("CN","CSG5","SOUTH5",*FIVE)
STAGES=("发现研究问题","写出初稿并决定是否补查","核对资料并形成研究意见")
GRID_NOTE="南方区域公布值含西电东送超高压输电线路损耗。五省区合计未另计这部分损耗。两者不能替换，不能把差额直接认作线损或分摊到各省区。"
MONTH_NOTE="1—2月累计加3—12月各月电量为分月汇总。12月累计是全年累计数。两者均用于核对，不能改写年报。分省月表未逐项标明原始发布机构，差异原因待核。"
SOURCE_NOTE="部分省级历史年值由12个月实绩汇总。广东2025年为初步统计。公布同比与按相邻年度电量复算的增速可能不同，不用公布同比反推上年电量。"
CATALOG={
 "分省贡献":"分解各省区对比重变化的影响，核对各省区用电量占全国、占五省区比重的年度变化。",
 "月表核对":"核对年度公布电量、12月累计和分月汇总。查差异月份及占比、各省区贡献次序会不会改变。",
 "更换基年":"从2015年起逐年换基年，比较占比升降。用更早的同长度时段复查同一变化能否持续。",
 "区域口径":"核对南方区域和五省区合计的全国占比及各年变化，另算各省区和组合在不同范围的比重。",
 "分产业核对":"核对五省区年度分产业和居民生活用电资料。列出已公布分项、缺项和合计差额，部分地区资料不全。"
}
BASE="分省对照"


def make_panel(book,extra):
    refs=set()
    data={}
    for k in REGIONS:
        row=book["series"][k+"_year_total"]
        need(row["freq"]=="year" and row["item"]=="total" and row["area"]==k)
        need(row["unit"]=="亿千瓦时" and row["kind"]==("sum" if k=="SOUTH5" else "published"))
        data[k]={}
        for obs in row["obs"]:
            t=obs["period"]
            if t in YEARS:
                need(t not in data[k])
                refs.update(obs["refs"])
                data[k][t]=[obs["value"],obs["yoy"],list(obs["refs"])]
    return validate_panel(dict(version=VERSION,series=data,sources={s:book["sources"][s] for s in sorted(refs)},extra=extra))


def decimal_field(v):
    need(type(v) is str and re.fullmatch(r"(?:0|[1-9][0-9]{0,5})(?:\.[0-9]{1,8})?",v) and F(v)>0)


def validate_panel(panel):
    need(set(panel)=={"version","series","sources","extra"} and panel["version"]==VERSION)
    data=panel["series"]
    need(set(data)==set(REGIONS))
    used=set()
    for k,row in data.items():
        need(set(row)==set(YEARS))
        for year,(amount,rate,ids) in row.items():
            need(type(amount) in (float,int) and 0<amount<1_000_000)
            need(rate is None or (type(rate) in (int,float) and -100<=rate<=1000))
            need(type(ids) is list and 0<len(ids)==len(set(ids))<=10)
            used.update(ids)
    need(used==set(panel["sources"]))
    for source in panel["sources"].values():
        need(set(source)=={"url","note","title","date"} and source["url"].startswith(("https://","http://")))
    for y in YEARS:
        total=quantity(panel,["SOUTH5"],y)
        need(total==quantity(panel,FIVE,y)<quantity(panel,["CN"],y))
        need(set(data["SOUTH5"][y][2])=={sid for k in FIVE for sid in data[k][y][2]})
        need(data["SOUTH5"][y][1] is None)
    extra=panel["extra"]
    need(set(extra)=={"monthly","industry"})
    for section in extra.values():
        need(set(section)==set(WINDOW[1:]) and all(set(r)==set(FIVE) for r in section.values()))
    for t in WINDOW[1:]:
        for k in FIVE:
            fields=extra["industry"][t][k]
            need(type(fields) is list and len(fields)==4)
            for x in fields:
                if x is not None:decimal_field(x)
            rows=extra["monthly"][t][k]
            need(type(rows) is list and len(rows)==11)
            last=F(0)
            for j,(month,acc) in enumerate(rows):
                if j: decimal_field(month)
                else: need(month is None)
                decimal_field(acc)
                need(F(acc)>last)
                last=F(acc)
            observed=Decimal(str(data[k][t][0]))
            need(Decimal(rows[-1][1]).quantize(observed,rounding=ROUND_HALF_UP)==observed)
    return panel


def validate_plan(panel,p):
    group=p.get("areas")
    need(type(group) is list and all(type(k) is str for k in group))
    need(set(group)<=set(FIVE) or (group==["SOUTH5"] and p.get("parent")=="CN"))
    annual.validate_plan(panel,p)


def quantity(panel,keys,y):
    return sum((F(str(panel["series"][k][y][0])) for k in keys),F(0))


def num(v,d=6):
    return fmt(v,d).rstrip("0").rstrip(".") or "0"


def table(title,cols,rows,note):
    need(rows and all(len(r)==len(cols) for r in rows))
    return dict(title=title,columns=cols,rows=rows,note=note)


def pieces(p):
    return list(FIVE) if p["areas"]==["SOUTH5"] else list(p["areas"])


def amounts(panel,kind="年表"):
    out={}
    for y in WINDOW:
        row={k:quantity(panel,[k],y) for k in FIVE}
        if y!="2023" and kind!="年表":
            need(kind in ("12月累计","分月汇总"))
            for k,values in panel["extra"]["monthly"][y].items():
                row[k]=F(values[-1][1]) if kind=="12月累计" else F(values[0][1])+sum(F(a[0]) for a in values[1:])
        row["CN"]=quantity(panel,["CN"],y)
        row["SOUTH5"]=sum(row[k] for k in FIVE)
        out[y]=row
    return out


def ratio(rows,p,y):
    return 100*sum(rows[y][k] for k in pieces(p))/rows[y][p["parent"]]


def members(panel,p):
    """主问题成立与否一律按登记口径判断。省区明细不对分母的差别作因果解释。"""
    rows=amounts(panel)
    selected=pieces(p)
    vals=[]
    years=annual.periods(p)
    for t in years:
        vals.append([t+"年",*[num(quantity(panel,[k],t)) for k in FIVE],num(quantity(panel,["SOUTH5"],t))])
    raw=table("五省区全社会用电量（亿千瓦时）",["年份",*[AREAS[k] for k in FIVE],"合计"],vals,SOURCE_NOTE)
    inc=[]
    for k in (*FIVE,"SOUTH5"):
        a,b,c=(rows[t][k] for t in WINDOW)
        inc.append([AREAS[k],num(b-a),num(c-b),num((c-b)-(b-a)),num(100*(b/a-1),4),num(100*(c/b-1),4)])
    detail=table("分省用电增量和增速",["地区","2024年增量（亿千瓦时）","2025年增量（亿千瓦时）",
                 "两年增量之差（亿千瓦时）","2024年复算增速（%）","2025年复算增速（%）"],inc,
                 "增量之差为2025年增量减去2024年增量。两列增速均按相邻年度电量复算。")
    controls=[]
    within=p["parent"]=="SOUTH5"
    omit=[k for k in FIVE if k not in selected] if within else selected if len(selected)>1 else []
    if omit:
        for key in [None,*omit]:
            series=[]
            for t in WINDOW:
                x=sum(rows[t][k] for k in selected if k!=key)
                y=rows[t][p["parent"]]-(rows[t][key] if within and key else 0)
                series.append(100*x/y)
            a,b,c=series
            controls.append([("原口径" if not key else "剔除"+AREAS[key]),num(a),num(b),num(b-a),num(c),num(c-b)])
        title="从五省区合计中逐一剔除其他省区" if within else "从分子中逐一剔除所含省区"
        note=("只改变分母，分子及其所含省区始终保留。" if within else "分母始终为全国电量，只改变分子。")+"同一行比较相邻年，不用不同行的占比之差推算贡献。"
        return [raw,detail,table(title,["比较范围","2023年占比（%）","2024年占比（%）","2024年变化（百分点）","2025年占比（%）","2025年变化（百分点）"],controls,note)]
    return [raw,detail]


def breakdown(rows,p,a,b):
    chosen=pieces(p)
    if p["parent"]=="CN":
        each={k:100*(rows[b][k]/rows[b]["CN"]-rows[a][k]/rows[a]["CN"]) for k in chosen}
    else:
        prior=ratio(rows,p,a)/100
        each={k:100*(int(k in chosen)-prior)*(rows[b][k]-rows[a][k])/rows[b]["SOUTH5"] for k in FIVE}
    need(sum(each.values())==ratio(rows,p,b)-ratio(rows,p,a))
    return each


def contribution(panel,p):
    rows=amounts(panel)
    first=breakdown(rows,p,"2023","2024")
    last=breakdown(rows,p,"2024","2025")
    pairs=[[AREAS[k],num(first[k]),num(last[k]),num(first[k]+last[k])] for k in first]
    pairs.append(["合计",num(sum(first.values())),num(sum(last.values())),num(sum(first.values())+sum(last.values()))])
    note=("各省区对全国占比变化的贡献，为该省区当年用电量占全国的比重减去上年比重。"
          if p["parent"]=="CN" else "将各省区当年增量除以当年五省区合计电量。分子所含省区乘以上年其他省区所占比重，其他省区乘以上年分子所占比重的相反数。")
    out=[table("各省区对所选比重变化的影响（百分点）",["省区","2024年","2025年","两年合计"],pairs,
          note+"两年合计为年度影响相加。算术分解不能解释行业原因。")]
    all_rows=[]
    for k in FIVE:
        a,b,c=(100*rows[t][k]/rows[t]["CN"] for t in WINDOW)
        l,m,n=(100*rows[t][k]/rows[t]["SOUTH5"] for t in WINDOW)
        all_rows.append([AREAS[k],num(b-a),num(c-b),num(m-l),num(n-m)])
    out.append(table("各省区用电量占比的年度变化（百分点）",["省区","占全国 · 2024年","占全国 · 2025年","占五省区 · 2024年","占五省区 · 2025年"],all_rows,
              "前两列逐年按省区相加等于五省区合计占全国比重的变化。后两列逐年相加为零，不能混用。"))
    return out


KINDS=("年表","12月累计","分月汇总")


def month_gaps(panel):
    gaps=[]
    for t in WINDOW[1:]:
        for k in FIVE:
            data=panel["extra"]["monthly"][t][k]
            for month,(left,right) in enumerate(zip(data,data[1:]),3):
                a,b=F(left[1]),F(right[1])
                single=F(right[0])
                gaps.append((t,month,k,single,a,b,b-a-single))
    return sorted(gaps,key=lambda r:-abs(r[-1]))


def monthly(panel,p):
    sets=[amounts(panel,k) for k in KINDS]
    check=[]
    for kind,rows in zip(KINDS,sets):
        a,b=(ratio(rows,p,t) for t in WINDOW[1:])
        check.append([kind,num(a),num(b),num(b-a)])
    out=[table("按三种取数方式复核所选比重",["省区取数","2024年（%）","2025年（%）","2025年变化（百分点）"],check,
        MONTH_NOTE+"全国分母统一用年表。以五省区为分母时，分子分母取数方式保持一致。")]
    raw=[]
    for t in WINDOW[1:]:
        for k in (*FIVE,"SOUTH5"):
            a,b,c=(rows[t][k] for rows in sets)
            raw.append([t+"年",AREAS[k],num(a),num(b),num(c),num(b-c)])
    out.append(table("分省全年电量核对（亿千瓦时）",["年份","地区","年表","12月累计","分月汇总","累计减汇总"],raw,
        "省级年表的公布精度不同，按各自原数计算。电量先加总再取舍。"))
    checks=[breakdown(d,p,"2024","2025") for d in sets]
    contributions=[[AREAS[k],*[num(c[k]) for c in checks]] for k in checks[0]]
    out.append(table("2025年对所选比重变化的影响（百分点）",["地区",*KINDS],contributions,
                     contribution(panel,p)[0]["note"].split("两年合计")[0]+"按三种取数方式分别核算。"))
    top=month_gaps(panel)[:10]
    out.append(table("相邻累计值之差与当月电量相差较大的月份（亿千瓦时）",
        ["月份","地区","上月末累计","本月末累计","两期累计之差","当月电量","累计之差减当月电量"],
        [[f"{y}年{m}月",AREAS[k],num(a),num(b),num(b-a),num(s),num(g)] for y,m,k,s,a,b,g in top],
        "按差额绝对值列前十项。每年3—12月差额之和等于全年累计减分月汇总。不能据差额推断是修订、错报还是口径调整。"))
    return out


def meets(p,a,b,c):
    sign=1 if p["direction"]=="提高" else -1
    return (sign*(b-a)>0 and sign*(c-b)>0) if p["test"]=="逐年" else sign*(c-a)>0


def baselines(panel,p):
    r={t:100*quantity(panel,p["areas"],t)/quantity(panel,[p["parent"]],t) for t in YEARS}
    table1=table("换用不同基年，2025年比重怎样变化",["基年","基年比重（%）","2025年比重（%）","较基年变化（百分点）"],
        [[t+"年",num(r[t]),num(r["2025"]),num(r["2025"]-r[t])] for t in YEARS[:-1]],
        "仅用于判断结论对基年的敏感程度。原检验的基准年仍是2023年。")
    scans=[]
    for i,t in enumerate(YEARS[:-2]):
        a,b,c=(r[s] for s in YEARS[i:i+3])
        scans.append([t+"—"+YEARS[i+2]+"年",num(b-a),num(c-b),num(c-a),"符合" if meets(p,a,b,c) else "不符合"])
    return [table1,table("各两年期能否出现同一方向的变化",["比较期","第一年变化（百分点）","第二年变化（百分点）","两年合计（百分点）","同一条件"],scans,
       "沿用原检验条件，基年顺延。较早各期用于对照，与选题期有重合，不能当作多次独立检验。原检验仍只用2024年、2025年。")]


def regional(panel,p):
    obs=[]
    prev=None
    for t in YEARS:
        cn,s,reg=(quantity(panel,[k],t) for k in ("CN","SOUTH5","CSG5"))
        x,y=100*s/cn,100*reg/cn
        obs.append([t+"年",num(cn),num(s),num(reg),num(x),num(y),
                    num(x-prev[0]) if prev else "—",num(y-prev[1]) if prev else "—"])
        prev=(x,y)
    out=[table("两种统计范围的用电量及其占全国的比重",["年份","全国（亿千瓦时）","五省区合计（亿千瓦时）","南方区域（亿千瓦时）",
          "五省区占比（%）","南方区域占比（%）","五省区占比变化（百分点）","南方区域占比变化（百分点）"],obs,GRID_NOTE)]
    compare=[]
    for base in YEARS[:-1]:
        row=[]
        for k in ("SOUTH5","CSG5"):
            a,b=(100*quantity(panel,[k],t)/quantity(panel,["CN"],t) for t in (base,"2025"))
            row.append(num(b-a))
        compare.append([base+"年",*row])
    out.append(table("2025年与不同年份相比，占全国比重变化（百分点）",["基年","五省区合计","南方区域"],compare,
                 "两个序列分别按各年全国年表电量计算。只比较同一统计范围的变化。"))
    if p["areas"]!=["SOUTH5"]:
        vals=[]
        for t in YEARS:
            x=quantity(panel,p["areas"],t)
            vals.append([t+"年",num(x),*[num(100*x/quantity(panel,[k],t)) for k in ("CN","SOUTH5")]])
        out.append(table(annual.names(p)[0]+"用电量占比",["年份","电量（亿千瓦时）","占全国（%）","占五省区（%）"],vals,
                         "以五省区合计为分母反映省区内部结构，以全国为分母反映全国占比。"))
    return out


def industry(panel,p):
    rows=[]
    for k in FIVE:
        for t in WINDOW[1:]:
            seq=panel["extra"]["industry"][t][k]
            total=quantity(panel,[k],t)
            gap="无法核对" if None in seq else num(sum(map(F,seq))-total)
            rows.append([AREAS[k],t+"年",num(total),*[s or "缺资料" for s in seq],gap])
    return [table("全社会用电量和分产业用电量核对（亿千瓦时）",["省区","年份","年表总量","第一产业","第二产业","第三产业","城乡居民生活","四项之和减总量"],rows,
        "取自实验室年度复盘表。未列分项不等于零，不能按缺项推断行业增速或用差额配平。判断增长原因还需连续、同口径的分行业资料。")]


METHODS={"分省贡献":contribution,"月表核对":monthly,"更换基年":baselines,"区域口径":regional,"分产业核对":industry}


def run_checks(panel,p,requests):
    need(type(requests) is list and len(requests)<=2 and all(type(k) is str and k in METHODS for k in requests))
    need(len(requests)==len(set(requests)))
    return {k:METHODS[k](panel,p) for k in requests}


def details(panel,p):
    data=annual.details(panel,p)
    data[BASE]=members(panel,p)
    data["分省年表出处"]={i:panel["sources"][i]["title"] for i in sorted({
         sid for k in FIVE for t in annual.periods(p) for sid in panel["series"][k][t][2]})}
    return data


def article(d):
    return {k:d[k] for k in annual.DRAFT}


def audit(panel,p,d):
    return annual.audit(panel,p,article(d))


DRAFT=annual.DRAFT
PLAN=annual.PLAN
FORMS=[
    PLAN,
    dict(DRAFT,requests="本次希望补查的方法名称。用JSON字符串数组，只填清单中的完整名称，0至2个，不重复。无需补查就填[]",
         purpose="每项想核实哪个疑问，何种结果会影响判断。若无需补查，说明已有材料为何足够。未见结果前不要预断"),
    dict(annual.REVISE,response="单列处理说明。逐项说明核对所得、哪些原判断保留或调整及理由，未解决的分歧及影响。正文应能独立阅读")
]
SCOPE="""每格为当年全社会用电量，单位亿千瓦时。只依据2015—2023年年表自主选题，不能以2024年及以后实绩为依据。
研究某一地区或若干省区合计的用电量占比变化能否延续。由你决定研究对象、比较范围、连续历史段的起始年、方向及检验条件。areas可为GD、GX、YN、GZ、HI中任意一至三个不同地区代码，parent选CN或SOUTH5。另一种可选组合是areas填["SOUTH5"]，parent填CN。CSG5只作口径对照，不作分子或分母。
历史段从start至2023年。逐年指2024年比2023年、2025年比2024年均严格沿同一方向变化，任一年持平也不通过。首尾只要求2025年比2023年严格沿假设方向变化，仍需检查2024年。只能选一种检验条件。只提出可检验的研究假设，不给检验结论。"""+GRID_NOTE
GUIDES=[
    annual.GUIDES[0],
    annual.GUIDES[1]+
    "分省对照表可用来核对另一种解释。如果仍有会影响判断的疑问，你可在清单中选择适用的方法补查，也可不选。研究稿只写已有资料能支持的内容，另填requests和purpose。不要在正文提及工具、写作过程或字段名称。",
    annual.GUIDES[2]+
    "逐项核实补查结果能否改变结论或解释，写明具体依据和仍不确定之处。选择方法并不表明已有结论需要改变。没有查到的材料不能作为论据。不要在正文提及工具、写作过程或字段名称。"
]


def payload(i,panel,answers):
    need(type(i) is int and 0<=i<3 and len(answers)==i)
    data={"任务":GUIDES[i],"必须填写的JSON字段和要求":FORMS[i]}
    if not i:
        data.update({"选题范围与口径":SCOPE,"年度资料":annual.inventory(panel)})
    else:
        data["研究资料"]=details(panel,answers[0])
        data["统计范围说明"]=GRID_NOTE
        if i==1:
            data["可选补查方法"]=CATALOG
        else:
            p,d=answers
            data["原有研究稿"]=d
            data["独立复算及核对意见"]=audit(panel,p,d)
            data["按所选方法补查所得"]=run_checks(panel,p,d["requests"])
    return dict(model=MODEL,thinking={"type":"enabled"},reasoning_effort="max",max_tokens=LIMIT,
                messages=[{"role":"system","content":annual.SYSTEM},{"role":"user","content":compact(data)}],
                response_format={"type":"json_object"})


def accept(i,answer,panel):
    need(type(i) is int and 0<=i<3 and type(answer) is dict and set(answer)==set(FORMS[i]))
    need(len(compact(answer).encode())<24000)
    if i==0:
        validate_plan(panel,answer)
    annual.accept(i,{k:answer[k] for k in annual.FORMS[i]},panel)
    if i==1:
        purpose=answer["purpose"]
        need(type(purpose) is str and 0<len(purpose.strip())<=1200 and not UNSAFE.search(purpose))
        need(re.search(r"[\u3400-\u9fff]",purpose))
        selected=answer["requests"]
        need(type(selected) is list and len(selected)<=2 and all(type(k) is str and k in CATALOG for k in selected))
        need(len(selected)==len(set(selected)))
    return answer


recheck=annual.recheck

def verify(panel,z,complete=True):
    validate_panel(panel)
    need(z["version"]==VERSION and z["source"]==digest(panel))
    need(re.fullmatch("[a-f0-9]{40}",z["commit"]) and re.fullmatch("[0-9]{6,20}",z["run"]))
    answers,calls=z["answers"],z["calls"]
    need(type(answers) is list and type(calls) is list and len(answers)<=len(calls)<=min(3,len(answers)+1))
    if complete:
        need(len(answers)==3 and z.get("finished"))
    for i,row in enumerate(calls):
        need(row["stage"]==STAGES[i] and row["request"]==digest(payload(i,panel,answers[:i])))
        need((row["model"],row["thinking"],row["effort"],row["max_tokens"])==(MODEL,"enabled","max",LIMIT))
        if i<len(answers):
            need(row["state"]=="ok" and digest(accept(i,answers[i],panel))==row["answer"])
        else:
            need(row["state"]!="ok" and not complete)
    return recheck(panel,answers[0]) if answers else None
