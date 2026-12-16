"""本地离线全量复验。只重建仓库内的派生资料，不执行采集、外部模型、推送或部署。"""
from pathlib import Path
import os
import shutil
import subprocess
import sys
import tempfile

ROOT=Path(__file__).resolve().parents[1]
BUILD=("build_ontology_glossary","build_knowledge_graph","build_snapshot")
CHECKS=("public_research","ingest","ontology","step2","knowledge_graph","domain_trends",
        "batch1","batch2","batch3","batch4","batch5","batch6","aidc_4region",
        "report_style","hotspots_evolution","rag_corpus","snapshot_split")
MODULES=("indicator-register","data-quality","data-updates","study-package","study-package-ui","forecast-log","supply-review","exchange-review","hydro-forecast","forecast-log-ui","peak-calibration","peak-risk","interchange","relief","endurance","cost-study","robustness","reinforcement","solar-example","lab-records","lab-workbench","stage-supply","stage-forecast","stage-economy","stage-resources","stage-carbon","stage-governance","stage-quality","stage-outlook","stage-adequacy","stage-industry","stage-transition","stage-outcomes","site-check","views-detail","peak-risk-ui","research-scenarios","scenario-workbench","monthly-register","rolling-forecast","adaptive-forecast","forecast-review","rolling-study","fixed-origin","briefing","park-schedule","fuel-security","regional-reconciliation","ai-guide","batch4-econ","batch5-short-term","app","page-directory","dashboard","project-core","project-study","cities-core","cities-study","climate-core","climate-study","sector-core","sector-study","national-core","national-study","industry-core","industry-study","monthly-core","monthly-study","load-metrics","load-study","match-core","match-study","flex-core","flex-study","public-load","hotspot","gd-fuel","method-principles","step2-tools","annual-review","map-view","batch6-forecast","batch7-advanced-tools","batch8-power-econ-models")


MODULES += ("rt-core", "rt-theory-a", "rt-theory-b", "rt-frameworks", "rt-policy",
            "rt-design", "rt-experiments", "rt-library", "rt-scope", "rt-general", "rt-theory-c",
            "rt-applications", "rt-cases", "rt-compare", "rt-topic", "rt-methods", "rt-model-notes",
            "rt-match", "rt-gallery", "rt-dialogue")


def main():
    # 验证过程中脚本会刷新时间戳。在一次性副本中执行，保留工作区与待复制分支原状。
    with tempfile.TemporaryDirectory(prefix="branch1-check-") as folder:
        staging=Path(folder)
        for entry in ROOT.iterdir():
            if entry.is_file() and not entry.name.startswith("."):
                shutil.copyfile(entry,staging/entry.name)
        for name in ("assets","data","scripts","docs","tests",".github"):
            shutil.copytree(ROOT/name,staging/name,ignore=shutil.ignore_patterns("__pycache__","*.pyc"))
        return verify(staging)


def verify(staging):
    env={**os.environ,"PYTHONUTF8":"1","PYTHONIOENCODING":"utf-8","PYTHONDONTWRITEBYTECODE":"1"}
    python=[sys.executable,"-X","utf8"]
    commands=[["node","--check",name+".js"] for name in MODULES]
    commands.extend([*python,"scripts/"+name+".py"] for name in (*BUILD,*("validate_"+n for n in CHECKS)))
    commands.extend([["node","scripts/test_research.cjs"],["node","scripts/test_monthly_study.cjs"],["node","scripts/test_sector_study.cjs"],["node","scripts/test_climate_study.cjs"],["node","scripts/test_cities_study.cjs"],["node","scripts/test_project_study.cjs"],["node","scripts/test_national_study.cjs"],["node","scripts/test_industry_study.cjs"],["node","scripts/test_gd_fuel.cjs"],["node","scripts/test_load_study.cjs"],["node","scripts/test_match_study.cjs"],["node","scripts/test_flex_study.cjs"],[*python,"scripts/test_annual_claims.py"]])
    commands.append([*python,"-m","unittest","discover","-s","tests"])
    commands.append(["node","--test",*[str(f.relative_to(staging)) for f in sorted((staging/"tests").iterdir()) if f.suffix in {".js",".cjs"}]])
    failed=[]
    for command in commands:
        print(">>>",command[-1],flush=True)
        result=subprocess.run(command,cwd=staging,env=env)
        if result.returncode:
            failed.append(command[-1])
            if Path(command[-1]).stem in BUILD:
                break
    if failed:
        print("复验未通过。请检查以下项目。",*failed)
        return 1
    subprocess.run([*python,"scripts/build_review_preview.py"],cwd=staging,env=env,check=True)
    subprocess.run([*python,"scripts/build_gd_preview.py"],cwd=staging,env=env,check=True)
    subprocess.run([*python,"scripts/build_load_study.py","--preview"],cwd=staging,env=env,check=True)
    subprocess.run([*python,"scripts/build_monthly_study.py","--preview"],cwd=staging,env=env,check=True)
    subprocess.run([*python,"scripts/build_sector_study.py","--preview"],cwd=staging,env=env,check=True)
    subprocess.run([*python,"scripts/build_national_study.py","--preview"],cwd=staging,env=env,check=True)
    subprocess.run([*python,"scripts/build_industry_study.py","--preview"],cwd=staging,env=env,check=True)
    subprocess.run([*python,"scripts/build_match_study.py","--preview"],cwd=staging,env=env,check=True)
    subprocess.run([*python,"scripts/build_climate_study.py","--preview"],cwd=staging,env=env,check=True)
    subprocess.run([*python,"scripts/build_cities_study.py","--preview"],cwd=staging,env=env,check=True)
    subprocess.run([*python,"scripts/build_project_study.py","--preview"],cwd=staging,env=env,check=True)
    subprocess.run([*python,"scripts/package_site.py"],cwd=staging,env=env,check=True)
    shutil.copyfile(staging/"data/energy-statistics.csv",staging/"_site/data/energy-statistics.csv")
    for name in ("docs/branch1-projects.html","data/forecast/project-study.json","docs/branch1-cities.html","data/forecast/cities-study.json","docs/branch1-climate.html","data/forecast/climate-study.json","docs/branch1-sector.html","data/forecast/sector-study.json","docs/branch1-national.html","data/forecast/national-study.json","docs/branch1-industry.html","data/forecast/industry-study.json","docs/branch1-monthly.html","data/forecast/monthly-study.json","data/forecast/dual-scale-forecast-benchmarks.json","assets/public-data/electricity-demand.json","docs/branch1-offline.html","docs/branch1-load.html","data/forecast/load-study.json","docs/branch1-match.html","docs/branch1-flex.html","data/forecast/source-hourly.json","docs/branch1-guangdong.html","data/forecast/guangdong-fuel-watch.json","data/econ/annual-review.csv","data/econ/annual-review.json"):
        # Generated standalone previews are not distributed in the public source tree.
        if name.endswith(".html") and not (ROOT/name).exists():
            if not (staging/name).is_file() or not (staging/name).stat().st_size:
                print("未能生成离线预览", name)
                return 1
            continue
        if (staging/name).read_bytes().replace(b"\r\n",b"\n")!=(ROOT/name).read_bytes().replace(b"\r\n",b"\n"):
            print("本地派生成果待重建",name)
            return 1
    print(f"离线复验通过，共 {len(BUILD)} 项重建、{len(CHECKS)} 项校验、{len(MODULES)} 项语法检查、十三组原有业务测试和两套合并回归测试。请另行查看人工待核事项。")
    return 0


if __name__=="__main__":
    raise SystemExit(main())
