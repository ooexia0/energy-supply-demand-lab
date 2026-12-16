"""Validate data/ingest/ files for mandatory provenance metadata and sensitive-data redlines."""
import csv
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
INGEST_DIR = ROOT / "data" / "ingest"

FORBIDDEN_PATTERNS = [
    r"内部参阅",
    r"内部资料",
    r"严禁外传",
    r"未公开",
    r"秘密",
    r"机密",
    r"绝密",
    r"营销户号",
    r"企业户号",
    r"报装明细",
    r"客户明细",
    r"身份证号",
]
FORBIDDEN_RE = re.compile("|".join(FORBIDDEN_PATTERNS))

REQUIRED_CSV_COLS = {
    "series_code", "series_name", "topic", "region", "frequency",
    "unit", "statistical_basis", "source_name", "source_url", "period", "value",
}
REQUIRED_PARAM_KEYS = {
    "paramId", "entityId", "name", "category", "valueRange", "unit",
    "region", "sourceTitle", "sourceOrgOrJournal", "year", "doiOrUrl", "evidenceQuote",
}
REQUIRED_DATASET_META = {
    "schemaType", "title", "statisticalBasis", "sourceName", "sourceUrl", "publishYear",
}


def check_sensitive_text(path: Path, text: str, errors: list[str]):
    if path.name == "README.md":
        return
    match = FORBIDDEN_RE.search(text)
    if match:
        errors.append(f"[敏感词阻断] {path.relative_to(ROOT)} 命中禁入特征词 '{match.group(0)}'，禁止提交至公开仓库。")


def is_valid_url_or_doi(url: str) -> bool:
    u = str(url or "").strip()
    return u.startswith("https://") or u.startswith("http://") or u.startswith("10.")


def validate_csv(path: Path, errors: list[str]):
    text = path.read_text(encoding="utf-8-sig")
    check_sensitive_text(path, text, errors)
    reader = csv.DictReader(text.splitlines())
    cols = set(reader.fieldnames or [])
    missing = REQUIRED_CSV_COLS - cols
    if missing:
        errors.append(f"[元数据缺失] {path.name} 缺少必填来源/口径字段: {sorted(missing)}")
        return
    for idx, row in enumerate(reader, start=2):
        for key in ("series_code", "series_name", "unit", "statistical_basis", "source_name", "period"):
            if not str(row.get(key) or "").strip():
                errors.append(f"[空字段] {path.name} 第 {idx} 行必填字段 '{key}' 为空。")
        if not is_valid_url_or_doi(row.get("source_url", "")):
            errors.append(f"[出处链接无效] {path.name} 第 {idx} 行 source_url 必须为有效公开 URL。")
        try:
            float(str(row.get("value", "")).replace(",", ""))
        except ValueError:
            errors.append(f"[数值格式错误] {path.name} 第 {idx} 行 value='{row.get('value')}' 不是有效数值。")


def validate_json(path: Path, errors: list[str]):
    text = path.read_text(encoding="utf-8")
    check_sensitive_text(path, text, errors)
    payload = json.loads(text)

    schema_type = payload.get("schemaType", "parameter_entries")
    if schema_type == "parameter_entries" or "entries" in payload:
        entries = payload.get("entries", [])
        if not isinstance(entries, list) or not entries:
            errors.append(f"[结构错误] {path.name} 必须包含非空 entries 列表。")
            return
        for idx, item in enumerate(entries, start=1):
            missing = REQUIRED_PARAM_KEYS - set(item.keys())
            if missing:
                errors.append(f"[参数元数据缺失] {path.name} 第 {idx} 条缺少必填字段: {sorted(missing)}")
                continue
            if not is_valid_url_or_doi(item.get("doiOrUrl", "")):
                errors.append(f"[出处链接无效] {path.name} 第 {idx} 条 doiOrUrl 必须为有效 URL 或 DOI。")
            if len(str(item.get("evidenceQuote") or "").strip()) < 10:
                errors.append(f"[缺少原文依据句] {path.name} 第 {idx} 条 evidenceQuote 过短，必须提供原文核对句。")
        return

    # Structured public statistical matrices (e.g., NBS Input-Output power linkage or provincial benchmark tables)
    missing_meta = REQUIRED_DATASET_META - set(payload.keys())
    if missing_meta:
        errors.append(f"[公开整编元数据缺失] {path.name} 缺少必填字段: {sorted(missing_meta)}")
        return
    if not is_valid_url_or_doi(payload.get("sourceUrl", "")):
        errors.append(f"[出处链接无效] {path.name} sourceUrl 必须为有效公开网址。")
    if schema_type == "io_power_linkage":
        sectors = payload.get("sectors", [])
        if not isinstance(sectors, list) or len(sectors) < 10:
            errors.append(f"[结构错误] {path.name} 投入产出衔接矩阵 sectors 数量不足。")
    elif schema_type == "domestic_demand_endpoints":
        from demand_comparison import comparison
        try:
            comparison(payload)
        except (ValueError, KeyError, TypeError) as exc:
            errors.append(f"[口径错误] {path.name} 年度全社会用电量：{exc}")
    elif schema_type == "provincial_sector_benchmarks":
        regions = payload.get("regions", [])
        if not isinstance(regions, list) or len(regions) < 5:
            errors.append(f"[结构错误] {path.name} 分省对标统计库 regions 数量不足。")
    else:
        errors.append(f"[未知 schemaType] {path.name} schemaType='{schema_type}' 未在公开资料准入白名单中注册。")


def main() -> int:
    if not INGEST_DIR.is_dir():
        print("data/ingest/ directory not found.", file=sys.stderr)
        return 1
    readme = INGEST_DIR / "README.md"
    if not readme.is_file():
        print("[防呆文件缺失] data/ingest/README.md 必须存在并载明公开资料准入红线。", file=sys.stderr)
        return 1

    errors: list[str] = []
    checked = 0
    for path in sorted(INGEST_DIR.iterdir()):
        if path.name.startswith(".") or path.name == "README.md":
            continue
        if path.suffix.lower() == ".csv":
            validate_csv(path, errors)
            checked += 1
        elif path.suffix.lower() == ".json":
            validate_json(path, errors)
            checked += 1
        else:
            errors.append(f"[不支持的文件格式] {path.name}：data/ingest/ 仅允许标准化 .csv 或 .json 文件。")

    # 年度核对表为研究成果，单独校验其与准入数据、地图、预测基期的对应关系。
    from annual_review import build as validate_annual_review
    try:
        validate_annual_review(check=True)
    except (KeyError, OSError, ValueError, TypeError) as exc:
        errors.append(f"[年度核对失败] {exc}")

    if errors:
        for err in errors:
            print(err, file=sys.stderr)
        return 1
    print(f"data/ingest/ 校验通过（共核验 {checked} 个公开标准模板与整编资料文件，含 README.md 防呆红线）。")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
