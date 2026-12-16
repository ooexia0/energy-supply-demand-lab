"""固定的正反例由编辑规则标记。验证命中、误报、漏检和严格模式失败返回值。"""
from pathlib import Path
import subprocess
import sys
import tempfile
import json
from unittest.mock import patch
import reconcile_prose_numbers as audit

# True 表示原句无须数字复核。依据见 annual_review.SOURCES，区间为人为构造。
CASES=[
    (True, "原值","2025年云南全社会用电量为2925.38亿千瓦时。"),
    (True, "地区在前","云南省2024年全社会用电量为2788.33亿千瓦时。"),
    (True, "同比","2025年云南全社会用电量同比增长4.9%。"),
    (True, "换算","2025年云南全社会用电量为292.538 TWh。"),
    (True, "近似","2025年云南全社会用电量约为2925亿千瓦时。"),
    (True, "区间","2025年云南全社会用电量为2900—2950亿千瓦时。"),
    (True, "文号","发改能源〔2026〕622号。"),
    (True, "千位分隔","2025年广东全社会用电量为9,589.73亿千瓦时。"),
    (True, "全国","2025年全国全社会用电量为10.3682万亿千瓦时。"),
    (False, "错年","2024年云南全社会用电量为2925.38亿千瓦时。"),
    (False, "错地","2025年贵州全社会用电量为2925.38亿千瓦时。"),
    (False, "功率电量混用","2025年云南全社会用电量为2925.38万千瓦。"),
    (False, "换算倍率错误","2025年云南全社会用电量为2925.38 TWh。"),
    (False, "百分点混用","2025年云南全社会用电量增长4.9个百分点。"),
    (False, "方向错误","2025年云南全社会用电量同比下降4.9%。"),
    (False, "区间不包含","2025年云南全社会用电量为2800—2900亿千瓦时。"),
    (False, "区间倒置","2025年云南全社会用电量为2950—2900亿千瓦时。"),
    (False, "近似越界","2025年云南全社会用电量约为2901亿千瓦时。"),
    (False, "待核增速","2025年山东全社会用电量同比增长4.22%。"),
]


def run():
    context=audit.build_target_scoped_pools()["CHN"]
    details=[]
    for valid,label,text in CASES:
        a,b=[audit.reconcile_card({"sections":{"text":text}},*context,use_context=on)
             for on in (False,True)]
        details.append((label,text,valid,a["pass"],b["pass"]))
        if label!="文号":
            assert b["checkedCount"]>0, text
            assert all(x.startswith("annual_context_") for x in b["matchTypes"]), (text,b)
        else:
            assert b["checkedCount"]==0
    report=["# 年度用电数字核查复验","","以下为按公开值设定的固定样本，不代表全部专报的错误率。原规则为仅按数值池比对，新规则对明确标有地区、年份和全社会用电量的例句再核对单位、方向和区间。","",
            "| 规则 | 正例 | 误报 | 反例 | 漏检 |","| --- | ---: | ---: | ---: | ---: |"]
    for i,title in [(3,"原规则"),(4,"增加年度核对")]:
        good=sum(r[2] for r in details)
        fp=sum(r[2] and not r[i] for r in details)
        fn=sum(not r[2] and r[i] for r in details)
        report.append(f"| {title} | {good} | {fp} | {len(details)-good} | {fn} |")
        print(title,"误报",fp,"漏检",fn)
    report.extend(["","| 类型 | 例句 | 预期 | 原规则 | 新规则 |","| --- | --- | --- | --- | --- |"])
    for row in details:
        report.append("| "+" | ".join([row[0],row[1]]+["通过" if x else "提示" for x in row[2:]])+" |")
    assert not fp and not fn
    with tempfile.TemporaryDirectory(dir=audit.ROOT) as tmp:
        f=Path(tmp)/"test.json"
        def exercise(cases,mode,code):
            f.write_text(json.dumps({"cards":[{"targetId":"CHN","cardId":label,"sections":{"text":text}}
                                               for _,label,text in cases]},ensure_ascii=False),encoding="utf-8")
            with patch.object(audit,"write_audit_artifacts",return_value=(None,audit.ROOT/"test.md")):
                rc,s=audit.run_reconciliation(mode,f)
            assert rc==code and not s["readyForHardGate"]
        exercise(CASES,"shadow",0)
        exercise(CASES[:2]+CASES[-1:],"enforce",1)
        exercise(CASES[-3:],"enforce",2)
        exercise(CASES[:5],"enforce",0)
        # 用当前核验入口进行子进程验证，输出重定向至临时目录，避免覆盖实际观察记录。
        cmd = "import pathlib,sys,reconcile_prose_numbers as a,validate_domain_trends as v; a.AUDIT_DIR=pathlib.Path(sys.argv[1]); sys.exit(v.main('enforce'))"
        result=subprocess.run([sys.executable,"-X","utf8","-c",cmd,tmp],cwd=audit.ROOT/"scripts",text=True,capture_output=True)
        assert "Traceback" not in result.stderr and "PROSE-RECONCILE:ENFORCE" in result.stdout, result
        rc=result.returncode
        data=json.loads((Path(tmp)/"prose-number-audit-latest.json").read_text(encoding="utf-8"))
        expected=2 if data["circuitBreakerTripped"] else int(data["flaggedCards"]>0)
        assert rc==expected,(rc,expected)
    report.extend(["","## 发布边界","",
        "日常观察模式继续输出提示并返回 0。显式严格检查遇到待核记录返回 1，超过半数时返回 2。上层核验脚本已传递失败状态。本轮仅使用本地测试，没有触发线上工作流。",
        "","省略主语、跨句引用、月度累计、统计口径变更和复杂因果不在这组年度规则的覆盖范围内。保留人工复核。"])
    (audit.ROOT/"docs/branch1-numeric-review.md").write_bytes(("\n".join(report)+"\n").encode())


if __name__=="__main__":
    run()
