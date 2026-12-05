"""Cache the Ministry of Foreign Affairs' unaltered horizontal China map for Pages."""
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / "assets" / "china-map.jpg"
BASE = "https://www.mfa.gov.cn/ziliao_674904/zgdt/202607/"
SOURCES = ("W020260722504285998671.jpg", "P020260722590998526390.JPG")


def is_jpeg(data):
    return len(data) > 7000 and data[:3] == b"\xff\xd8\xff" and data.rstrip().endswith(b"\xff\xd9")


def cache():
    if DEST.exists() and is_jpeg(DEST.read_bytes()):
        return
    for name in SOURCES:
        try:
            req = Request(BASE + name, headers={"User-Agent": "Mozilla/5.0", "Referer": BASE + "t20260722_11989560.shtml"})
            with urlopen(req, timeout=15) as response:
                if urlsplit(response.url).hostname not in {"www.mfa.gov.cn", "www.fmprc.gov.cn"}:
                    raise ValueError("Unexpected map host")
                data = response.read(18000001)
            if len(data) <= 18000000 and is_jpeg(data):
                DEST.parent.mkdir(parents=True, exist_ok=True)
                DEST.write_bytes(data)
                print(f"Official map cached ({len(data)} bytes)")
                return
        except (OSError, ValueError) as exc:
            print(f"Map retrieval: {exc}")
    raise RuntimeError("Official map could not be cached. Existing Pages deployment is retained.")


if __name__ == "__main__":
    cache()
