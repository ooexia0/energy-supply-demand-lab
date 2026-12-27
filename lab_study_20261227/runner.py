"""Final two calls for one manually approved public-data study. One earlier call produced no valid proposal. No retry, model-supplied code, URLs or tools."""
from datetime import datetime, timedelta, timezone
import gzip
import json
import os
from pathlib import Path
import re
import subprocess
import sys
from urllib.error import HTTPError
from urllib.request import build_opener, HTTPRedirectHandler, ProxyHandler, Request

from prospect_cycle import (MODEL, STEPS, LIMITS, UNSAFE, VERSION, check, clean, compact, digest,
                            request_for, signature, verify)

ROOT = Path(__file__).resolve().parent
FOLDER = ROOT.parent / "results"
BRANCH = "research/assistant-trial-20261227-b"
REPOSITORY = "ooexia0/energy-supply-demand-lab"
ENDPOINT = "https://api.deepseek.com/chat/completions"
SOURCE = "6fa2d8b8a05d31debfdbebe9d7f88440d7ab155783ee89b50015192bd6715ab2"
TZ = timezone(timedelta(hours=8))


def now():
    return datetime.now(TZ).isoformat(timespec="seconds")


def require_context():
    t = datetime.now(TZ)
    check(t.date().isoformat() == "2026-12-27" and (t.weekday() >= 5 or t.hour >= 18 or t.hour < 9 or 12 <= t.hour < 14))
    for k, v in {"GITHUB_EVENT_NAME": "workflow_dispatch", "GITHUB_REPOSITORY": REPOSITORY,
                 "GITHUB_RUN_ATTEMPT": "1", "GITHUB_REF": "refs/heads/" + BRANCH,
                 "GITHUB_ACTOR": "ooexia0", "DEEPSEEK_ENFORCE_OFFPEAK": "1"}.items():
        check(os.getenv(k) == v)
    check(re.fullmatch("[a-f0-9]{40}", os.getenv("GITHUB_SHA", "")))
    check(re.fullmatch("[0-9]{6,20}", os.getenv("GITHUB_RUN_ID", "")))


def inputs():
    b = json.loads((ROOT / "book.json").read_bytes())
    check(set(b) == {"as_of", "series", "sources", "version"} and b["as_of"] == "2026-12-27")
    check(signature(b) == SOURCE and len(b["series"]) == 48 and len(b["sources"]) == 100)
    check(sum(len(q["obs"]) for q in b["series"].values()) == 1120)
    return b


def save(z, key):
    body = compact(z)
    check(not UNSAFE.search(body) and key not in body)
    tmp = FOLDER / "next.tmp"
    tmp.write_bytes(body.encode("utf8"))
    tmp.replace(FOLDER / "record.json")


class StopRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def send(key, body):
    op = build_opener(ProxyHandler({}), StopRedirect())
    req = Request(ENDPOINT, method="POST", data=body, headers={
        "Content-Type": "application/json", "Authorization": "Bearer " + key,
        "User-Agent": "Energy-Lab-ResearchTrial/2.0"})
    with op.open(req, timeout=760) as res:
        check(res.status == 200 and res.geturl() == ENDPOINT)
        b = res.read(5 * 1024 * 1024)
        check(len(b) < 5 * 1024 * 1024)
        return json.loads(b)


def run():
    require_context()
    key = os.environ.pop("DEEPSEEK_API_KEY", "").strip()
    check(12 <= len(key) <= 256 and key.isascii() and not re.search(r"\s", key))
    b = inputs()
    FOLDER.mkdir(exist_ok=False)
    z = dict(run=os.environ["GITHUB_RUN_ID"], commit=os.environ["GITHUB_SHA"], version=VERSION,
             source=SOURCE, started=now(), calls=[], answers=[])
    check(len(STEPS) == 2)
    for i in range(2):
        require_context()
        payload = request_for(i, b, z["answers"])
        raw = compact(payload).encode("utf8")
        check(key.encode() not in raw and len(z["calls"]) == i and len(raw) < 100000)
        row = dict(stage=STEPS[i], start=now(), state="sent", request=digest(payload), model=MODEL,
                   effort=payload["reasoning_effort"], thinking=payload["thinking"]["type"], max_tokens=LIMITS[i])
        z["calls"].append(row)
        save(z, key)
        print("Starting study step", i + 2, "of 3")
        try:
            reply = send(key, raw)
            check(reply.get("model") == MODEL)
            u = reply["usage"]
            check(type(u) is dict)
            row["usage"] = {k: u[k] for k in ("prompt_tokens", "completion_tokens", "total_tokens",
                            "prompt_cache_hit_tokens", "prompt_cache_miss_tokens")
                            if type(u.get(k)) is int and 0 <= u[k] < 500000}
            part = reply["choices"][0]
            flag = part.get("finish_reason")
            row["finish"] = flag if flag in ("stop", "length", "content_filter") else "other"
            check(flag == "stop")
            content = part["message"]["content"]
            clean_text = " ".join(content.split())
            # If the structure fails, retain only the public answer for manual review in the sealed copy.
            if len(clean_text) < 7000 and not UNSAFE.search(clean_text) and key not in clean_text:
                row["unverified"] = clean_text
            a = clean(i, json.loads(content), b, z["answers"])
            row.pop("unverified", None)
            check(key not in compact(a))
            z["answers"].append(a)
            row.update(state="ok", answer=digest(a))
        except HTTPError as e:
            row["state"] = "http_" + str(e.code)
        except (TimeoutError, OSError):
            row["state"] = "request_unavailable"
        except Exception:
            row["state"] = "review_required"
        row["end"] = now()
        save(z, key)
        if row["state"] != "ok":
            print("Stopped without retries at step", i + 2, row["state"])
            return False
        print("Completed study step", i + 2)
    z["finished"] = now()
    verify(b, z)
    save(z, key)
    return True


def seal():
    body = (FOLDER / "record.json").read_bytes()
    check(len(body) < 60000 and not UNSAFE.search(body.decode("utf8")))
    verify(inputs(), json.loads(body), complete=False)
    subprocess.run(["openssl", "cms", "-encrypt", "-binary", "-aes-256-cbc", "-outform", "DER",
                    "-out", str(FOLDER / "research.cms"), str(ROOT / "recipient.pem")],
                   input=gzip.compress(body, mtime=0), check=True)
    print("Sealed review copy.")


def preflight():
    b = inputs()
    p = request_for(0, b, [])
    check(p["model"] == MODEL and p["thinking"] == {"type": "enabled"} and p["reasoning_effort"] == "max")
    check("https:" not in compact(p) and len(compact(p).encode()) < 100000 and not FOLDER.exists())
    subprocess.run(["openssl", "x509", "-checkend", "3000", "-noout", "-in", str(ROOT / "recipient.pem")], check=True)
    print("Verified public data and study settings.")


if __name__ == "__main__":
    try:
        mode = sys.argv[1]
        if mode == "preflight":
            preflight()
        elif mode == "live":
            if not run():
                sys.exit(1)
        elif mode == "seal":
            seal()
        else:
            sys.exit(1)
    except Exception:
        print("Review required. No retry.")
        sys.exit(1)
