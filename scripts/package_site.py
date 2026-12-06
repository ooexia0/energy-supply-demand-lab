"""Give each deployed browser asset a name tied to its contents."""
import hashlib
import json
import re
from pathlib import Path
from shutil import copytree
from package_series import package_series

ROOT = Path(__file__).resolve().parents[1]
SITE = ROOT / "_site"
ASSET = re.compile(r'((?:href|src)="\./)([^"?]+\.(?:css|js))"')


def install_asset(match):
    relative = Path(match[2])
    content = (ROOT / relative).read_bytes()
    digest = hashlib.sha256(content).hexdigest()[:12]
    versioned = relative.with_name(f"{relative.stem}.{digest}{relative.suffix}")
    dest = SITE / versioned
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(content)
    # Keep the original public URL available for direct links and offline inspection.
    (SITE / relative).write_bytes(content)
    return match[1] + versioned.as_posix() + '"'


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
    html = html.replace("<head>", '<head>\n  <meta name="policy-text-version" content="' + version + '">', 1)
    bundle = json.dumps(docs, ensure_ascii=False, separators=(",", ":")).replace("<", r"\u003c")
    (policy_site / "index.js").write_text("window.LabPolicyTexts=" + bundle + ";\n", encoding="utf-8")
    (SITE / "index.html").write_text(ASSET.sub(install_asset, html), encoding="utf-8")
    copytree(ROOT / "assets", SITE / "assets", dirs_exist_ok=True)
    package_series(ROOT / "data" / "lab-series", SITE / "assets" / "lab-series")
