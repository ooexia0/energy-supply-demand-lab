"""Give each deployed browser asset a name tied to its contents."""
import hashlib
import re
from pathlib import Path
from shutil import copytree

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
    (SITE / "index.html").write_text(ASSET.sub(install_asset, html), encoding="utf-8")
    copytree(ROOT / "assets", SITE / "assets", dirs_exist_ok=True)
