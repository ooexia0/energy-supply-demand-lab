"""Give each deployed browser asset (both first-screen and route-lazy-loaded) a name tied to its contents."""
import hashlib
import json
import re
from pathlib import Path
from shutil import copytree
from package_series import package_series

ROOT = Path(__file__).resolve().parents[1]
SITE = ROOT / "_site"
ASSET = re.compile(r'((?:href|src)="\./)([^"?]+\.(?:css|js))"')


def stage_hashed_file(relative: Path) -> str:
    content = (ROOT / relative).read_bytes()
    digest = hashlib.sha256(content).hexdigest()[:12]
    versioned = relative.with_name(f"{relative.stem}.{digest}{relative.suffix}")
    dest = SITE / versioned
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(content)
    # Also preserve unversioned path for direct inspection and fallback
    (SITE / relative).parent.mkdir(parents=True, exist_ok=True)
    (SITE / relative).write_bytes(content)
    return "./" + versioned.as_posix()


def install_asset(match):
    relative = Path(match[2])
    hashed_url = stage_hashed_file(relative)
    return match[1] + hashed_url[2:] + '"'


if __name__ == "__main__":
    SITE.mkdir(exist_ok=True)
    html = (ROOT / "index.html").read_text(encoding="utf-8")
    text_dir = ROOT / "data" / "policy-text"
    index = (text_dir / "index.json").read_bytes()
    docs = json.loads(index)
    if docs.get("schemaVersion") != 1 or not docs.get("documents"):
        raise ValueError("The official policy reading collection is empty or invalid.")
    catalog = json.loads((ROOT / "data" / "policies.json").read_text(encoding="utf-8-sig"))
    expected = {item["id"] for item in catalog["items"]}
    if set(docs["documents"]) != expected:
        raise ValueError("The policy catalogue and its reading index describe different documents.")
    for document in docs["documents"].values():
        for attachment in document.get("attachments", []):
            if attachment.get("path") and not (ROOT / attachment["path"]).is_file():
                raise FileNotFoundError(attachment["path"])
    policy_site = SITE / "data" / "policy-text"
    copytree(text_dir, policy_site, dirs_exist_ok=True)
    version = hashlib.sha256(index).hexdigest()[:12]

    # Stage all root lazy-loadable *.js modules and build immutable hash manifest
    script_manifest = {}
    for js_file in sorted(ROOT.glob("*.js")):
        rel = Path(js_file.name)
        script_manifest[js_file.name] = stage_hashed_file(rel)
    manifest_json = json.dumps(script_manifest, ensure_ascii=False, separators=(",", ":"))

    html = html.replace(
        "<head>",
        '<head>\n  <meta name="policy-text-version" content="' + version + '">\n  <script>window.LabScriptManifest=' + manifest_json + ';</script>',
        1,
    )
    (SITE / "index.html").write_text(ASSET.sub(install_asset, html), encoding="utf-8")
    copytree(ROOT / "assets", SITE / "assets", dirs_exist_ok=True)
    package_series(ROOT / "data" / "lab-series", SITE / "assets" / "lab-series")

    weather_site = SITE / "data" / "weather"
    weather_site.mkdir(parents=True, exist_ok=True)
    for fname in ("latest.json", "monthly-degree-days.csv", "era5-extremes-1991-2026.json"):
        src_f = ROOT / "data" / "weather" / fname
        if src_f.is_file():
            (weather_site / fname).write_bytes(src_f.read_bytes())
    for subdir in ("literature", "ontology", "ingest", "trends", "chunks", "knowledge", "calendar", "sources", "planning", "views", "econ", "briefs", "short-term", "forecast"):
        src_d = ROOT / "data" / subdir
        if src_d.is_dir():
            copytree(src_d, SITE / "data" / subdir, dirs_exist_ok=True)
    kg_src = ROOT / "data" / "knowledge-graph.json"
    if kg_src.is_file():
        (SITE / "data" / "knowledge-graph.json").write_bytes(kg_src.read_bytes())
