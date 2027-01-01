"""本次手动试验只用公开用电统计资料。三个研究步骤各发送一次，不重试，不执行模型代码。"""
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import build_opener, HTTPRedirectHandler, ProxyHandler, Request
import gzip
import os
import re
import subprocess
import sys

import followup_protocol as study

ROOT = Path(__file__).resolve().parent
FOLDER = ROOT.parent / "results"
REPOSITORY = "ooexia0/energy-supply-demand-lab"
BRANCH = "research/assistant-trial-20270102-a"
SLOT = "22"
CASE = "annual-check-20270102"
ENDPOINT = "https://api.deepseek.com/chat/completions"
SOURCE = "e5fefd78a59ef9944e4e67e5e45c38b1c6c48b717612bf7f51a202a0c90f1c09"
TZ = timezone(timedelta(hours=8))
need = study.need


def now():
    return datetime.now(TZ).isoformat(timespec="seconds")


def require_context():
    t = datetime.now(TZ)
    need(datetime(2027,1,2,0,0,tzinfo=TZ) <= t < datetime(2027,1,3,0,0,tzinfo=TZ))
    need(t.weekday() >= 5 or t.hour >= 18 or t.hour < 9 or 12 <= t.hour < 14)
    expected = {"GITHUB_EVENT_NAME":"workflow_dispatch","GITHUB_REPOSITORY":REPOSITORY,
                "GITHUB_RUN_NUMBER":SLOT, "GITHUB_RUN_ATTEMPT":"1","GITHUB_REF":"refs/heads/"+BRANCH,
                "GITHUB_ACTOR":"ooexia0","GITHUB_TRIGGERING_ACTOR":"ooexia0",
                "DEEPSEEK_ENFORCE_OFFPEAK":"1","RESEARCH_CASE":CASE}
    need(all(os.getenv(k)==v for k,v in expected.items()))
    sha = os.environ["GITHUB_SHA"]
    need(re.fullmatch("[a-f0-9]{40}",sha) and sha==os.getenv("REVIEWED_SHA"))
    need(re.fullmatch("[0-9]{6,20}",os.getenv("GITHUB_RUN_ID","")))


def inputs():
    panel = study.parse((ROOT/"panel.json").read_bytes())
    need(study.digest(panel)==SOURCE)
    return study.validate_panel(panel)


def write_record(z,key):
    body = study.compact(z)
    need(key not in body and not study.UNSAFE.search(body) and len(body.encode()) < 96000)
    tmp = FOLDER/"next.tmp"
    tmp.write_bytes(body.encode("utf8"))
    tmp.replace(FOLDER/"record.json")


class StopRedirect(HTTPRedirectHandler):
    def redirect_request(self,*a,**kw):
        return None


def send(key,body):
    opener = build_opener(ProxyHandler({}),StopRedirect())
    req = Request(ENDPOINT,method="POST",data=body,headers={
        "Content-Type":"application/json","Authorization":"Bearer "+key,
        "User-Agent":"Energy-Lab-Public-Research/4.0"})
    with opener.open(req,timeout=780) as res:
        need(res.status==200 and res.geturl()==ENDPOINT)
        b = res.read(5*1024*1024)
        need(len(b)<5*1024*1024)
        return study.parse(b)


def checked_request(i,panel,answers):
    request = study.payload(i,panel,answers)
    need(set(request)=={"messages","model","thinking","reasoning_effort","max_tokens","response_format"})
    need(request["model"]=="deepseek-flash" and request["thinking"]=={"type":"enabled"})
    need(request["reasoning_effort"]=="max" and request["max_tokens"]==49152)
    need(request["response_format"]=={"type":"json_object"})
    need([m["role"] for m in request["messages"]]==["system","user"])
    body = study.compact(request).encode("utf8")
    need(len(body)<96000 and b"http:" not in body and b"https:" not in body)
    return request,body


def run():
    require_context()
    key = os.environ.pop("DEEPSEEK_API_KEY","").strip()
    need(12<=len(key)<=256 and key.isascii() and not re.search(r"\s",key))
    panel = inputs()
    FOLDER.mkdir(exist_ok=False)
    z = dict(run=os.environ["GITHUB_RUN_ID"],commit=os.environ["GITHUB_SHA"],version=study.VERSION,
             source=SOURCE,started=now(),calls=[],answers=[])
    need(len(study.STAGES)==3)
    for i in range(3):
        require_context()
        request,body = checked_request(i,panel,z["answers"])
        need(key.encode() not in body and len(z["calls"])==i and len(z["answers"])==i)
        row = dict(stage=study.STAGES[i],state="sent",start=now(),request=study.digest(request),
                   model=request["model"],effort=request["reasoning_effort"],
                   thinking=request["thinking"]["type"],max_tokens=request["max_tokens"])
        z["calls"].append(row)
        write_record(z,key)
        print("Starting research step",i+1,"of 3")
        try:
            reply = send(key,body)
            need(reply["model"]==study.MODEL)
            u = reply.get("usage",{})
            row["usage"]={k:u[k] for k in ("prompt_tokens","completion_tokens","total_tokens",
                          "prompt_cache_hit_tokens","prompt_cache_miss_tokens")
                          if type(u.get(k)) is int and 0<=u[k]<500000}
            part=reply["choices"][0]
            flag=part.get("finish_reason")
            row["finish"]=flag if flag in ("stop","length","content_filter") else "other"
            need(flag=="stop" and not part["message"].get("tool_calls"))
            text=part["message"]["content"]
            need(type(text) is str and key not in text and len(text.encode())<36000)
            answer = study.accept(i,study.parse(text),panel)
            need(key not in study.compact(answer) and not study.UNSAFE.search(study.compact(answer)))
            z["answers"].append(answer)
            row.update(state="ok",answer=study.digest(answer))
        except HTTPError as exc:
            row["state"]="http_"+str(exc.code)
        except (TimeoutError,OSError):
            row["state"]="request_unavailable"
        except Exception:
            row["state"]="review_required"
        row["end"]=now()
        write_record(z,key)
        if row["state"]!="ok":
            print("Stopped without retry at step",i+1,row["state"])
            return False
        print("Completed research step",i+1)
    z["finished"]=now()
    study.verify(panel,z)
    write_record(z,key)
    return True


def seal():
    body=(FOLDER/"record.json").read_bytes()
    need(len(body)<96000 and not study.UNSAFE.search(body.decode("utf8")))
    study.verify(inputs(),study.parse(body),complete=False)
    pending=FOLDER/"sealed.tmp"
    subprocess.run(["openssl","cms","-encrypt","-binary","-aes-256-cbc","-outform","DER",
                   "-out",str(pending),str(ROOT/"recipient.pem")],
                   input=gzip.compress(body,mtime=0),check=True)
    need(100<pending.stat().st_size<120000)
    pending.replace(FOLDER/"research.cms")
    print("Sealed public-data study.")


def preflight():
    panel=inputs()
    need(not FOLDER.exists())
    checked_request(0,panel,[])
    subprocess.run(["openssl","x509","-checkend","3400","-noout","-in",str(ROOT/"recipient.pem")],check=True)
    print("Checked public inputs.")


if __name__=="__main__":
    try:
        mode=sys.argv[1]
        if mode=="preflight":
            preflight()
        elif mode=="live":
            if not run():
                sys.exit(1)
        elif mode=="seal":
            seal()
        else:
            sys.exit(1)
    except Exception:
        print("Review required. No retry.")
        sys.exit(1)
