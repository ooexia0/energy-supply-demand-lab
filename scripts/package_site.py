"""Package the static site in a fresh directory; keep the no-argument Pages entry point."""
import argparse
import hashlib
import json
import os
import re
from pathlib import Path
from shutil import copytree
from tempfile import TemporaryDirectory
from package_series import package_series

ROOT = Path(__file__).resolve().parents[1]
SITE = ROOT / "_site"
ASSET = re.compile(r'((?:href|src)="\./)([^"?]+\.(?:css|js))"')
STYLESHEET = re.compile(r'<link rel="stylesheet" href="\./([a-z0-9-]+\.[0-9a-f]{12}\.css)">')


def stage_hashed_file(relative: Path, root=ROOT, site=SITE, *, content=None) -> str:
    if relative.anchor or '..' in relative.parts:
        raise ValueError(f"Invalid site asset path: {relative}")
    if content is None:
        content = (root / relative).read_bytes()
    digest = hashlib.sha256(content).hexdigest()[:12]
    versioned = relative.with_name(f"{relative.stem}.{digest}{relative.suffix}")
    dest = site / versioned
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(content)
    # Also preserve unversioned path for direct inspection and fallback
    (site / relative).write_bytes(content)
    return "./" + versioned.as_posix()


def bundle_styles(html, root, site):
    """Join only adjacent, unconditional root styles. Preserve order and URL bases."""
    links = list(STYLESHEET.finditer(html))
    if len(links) < 2:
        return html
    if any(html[a.end():b.start()].strip() for a, b in zip(links, links[1:])):
        raise ValueError("The stylesheet block must be contiguous.")
    names = [link[1] for link in links]
    if len(set(names)) != len(names) or any(n.startswith("lab-styles.") for n in names):
        raise ValueError("Duplicate or reserved stylesheet name.")
    parts = []
    for name in names:
        content = (site / name).read_bytes().removeprefix(b"\xef\xbb\xbf")
        if re.search(rb'@(?:charset|import|namespace)\b', content, re.I):
            raise ValueError(f"Review top-level CSS directives before bundling {name}.")
        parts.append(content)
    url = stage_hashed_file(Path("lab-styles.css"), root, site, content=b"\n".join(parts))
    return html[:links[0].start()] + f'<link rel="stylesheet" href="{url}">' + html[links[-1].end():]


def install_asset(match, root=ROOT, site=SITE):
    relative = Path(match[2])
    hashed_url = stage_hashed_file(relative, root, site)
    return match[1] + hashed_url[2:] + '"'


def _stage(root, site):
    html = (root / "index.html").read_text(encoding="utf-8")
    text_dir = root / "data" / "policy-text"
    index = (text_dir / "index.json").read_bytes()
    docs = json.loads(index)
    if docs.get("schemaVersion") != 1 or not docs.get("documents"):
        raise ValueError("The official policy reading collection is empty or invalid.")
    catalog = json.loads((root / "data" / "policies.json").read_text(encoding="utf-8-sig"))
    expected = {item["id"] for item in catalog["items"]}
    if set(docs["documents"]) != expected:
        raise ValueError("The policy catalogue and its reading index describe different documents.")
    for document in docs["documents"].values():
        for attachment in document.get("attachments", []):
            if attachment.get("path") and not (root / attachment["path"]).is_file():
                raise FileNotFoundError(attachment["path"])
    policy_site = site / "data" / "policy-text"
    copytree(text_dir, policy_site, dirs_exist_ok=True)
    version = hashlib.sha256(index).hexdigest()[:12]

    # Stage all root lazy-loadable *.js modules and build immutable hash manifest
    script_manifest = {}
    for js_file in sorted(root.glob("*.js")):
        rel = Path(js_file.name)
        script_manifest[js_file.name] = stage_hashed_file(rel, root, site)
    manifest_json = json.dumps(script_manifest, ensure_ascii=False, separators=(",", ":"))

    html = html.replace(
        "<head>",
        '<head>\n  <meta name="policy-text-version" content="' + version + '">\n  <script>window.LabScriptManifest=' + manifest_json + ';</script>',
        1,
    )
    updates = root / "data" / "forecast" / "monthly-updates.csv"
    if updates.exists() and len(updates.read_text(encoding="utf-8-sig").strip().splitlines()) > 1:
        html = html.replace("<head>", "<head><script>window.LabPublicMonthUpdates=true;</script>", 1)
    html = ASSET.sub(lambda match: install_asset(match, root, site), html)
    html = bundle_styles(html, root, site)
    (site / "index.html").write_text(html, encoding="utf-8")
    copytree(root / "assets", site / "assets", dirs_exist_ok=True)
    package_series(root / "data" / "lab-series", site / "assets" / "lab-series")

    weather_site = site / "data" / "weather"
    weather_site.mkdir(parents=True, exist_ok=True)
    for fname in ("latest.json", "monthly-degree-days.csv", "era5-extremes-1991-2026.json"):
        src_f = root / "data" / "weather" / fname
        if src_f.is_file():
            (weather_site / fname).write_bytes(src_f.read_bytes())
    for subdir in ("literature", "ontology", "ingest", "trends", "chunks", "knowledge", "calendar", "sources", "planning", "views", "econ", "briefs", "short-term", "forecast"):
        src_d = root / "data" / subdir
        if src_d.is_dir():
            copytree(src_d, site / "data" / subdir, dirs_exist_ok=True)
    # 仅收录公开项目及待核线索。排除人工处置、留档和本地补充资料。
    tracking = root / "data" / "tracking"
    if (tracking / "projects.json").is_file():
        target = site / "data" / "tracking"
        target.mkdir(parents=True, exist_ok=True)
        for name, fields in (("projects", ("version", "asOf", "projects")),
                             ("planning", ("version", "asOf", "items")),
                             ("candidates", ("version", "asOf", "candidates", "reviews"))):
            source = tracking / (name + ".json")
            raw = json.loads(source.read_text(encoding="utf-8-sig"))
            if raw.get("version") != 1 or not isinstance(raw.get(fields[2]), list):
                raise ValueError(f"无效的动态跟踪数据 {name}")
            public = {key: raw[key] for key in fields if key in raw}
            (target / source.name).write_text(json.dumps(public, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    kg_src = root / "data" / "knowledge-graph.json"
    if kg_src.is_file():
        (site / "data" / "knowledge-graph.json").write_bytes(kg_src.read_bytes())


def package_site(root, site, *, sequence=None):
    """Never merge into or remove an existing directory, including an empty one."""
    root = Path(root).resolve()
    site = Path(site).absolute()
    if os.path.lexists(site):
        raise FileExistsError(f"Output exists: {site}. Use --output NEW_DIRECTORY --sequence N.")
    site = site.resolve()
    if sequence is not None:
        import local_release
        local_release.check_sequence(sequence)
        if site.is_relative_to(root):
            raise ValueError("Local preview must be outside the source directory.")
        local_release.outside_preview(site)
    elif site != root / '_site':
        raise ValueError('An independent preview requires --sequence N.')
    site.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=site.parent, prefix='.package-') as tmp:
        stage = Path(tmp) / 'site'
        stage.mkdir()
        _stage(root, stage)
        # Build the public download from the same revision as the website.
        # Local preview directories stay independent of this optional desktop launcher.
        if sequence is None and root == ROOT and (root / "scripts/package_dialogue.py").is_file():
            from package_dialogue import KIT, package
            build_dir = Path(tmp) / 'dialogue'
            package(build_dir)
            downloads = stage / 'downloads'
            downloads.mkdir(exist_ok=True)
            (downloads / 'research-assistant.zip').write_bytes((build_dir / KIT).read_bytes())
        if sequence is not None:
            # Pages copies this CSV immediately after packaging. Seal it here for local previews.
            csv = Path('data/energy-statistics.csv')
            (stage / csv).write_bytes((root / csv).read_bytes())
            receipt = local_release.seal(stage, sequence)
        if os.path.lexists(site):
            raise FileExistsError(site)
        stage.rename(site)
    if sequence is not None:
        return {**receipt, 'site': str(site)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, help='New local preview directory outside this repository')
    parser.add_argument('--sequence', type=int, help='Positive release order assigned before building')
    args = parser.parse_args()
    if (args.output is None) != (args.sequence is None):
        parser.error('--output and --sequence must be supplied together.')
    try:
        result = package_site(ROOT, args.output or SITE, sequence=args.sequence)
    except (OSError, ValueError) as exc:
        parser.error(str(exc))
    if result:
        print(json.dumps(result))


if __name__ == '__main__':
    main()
