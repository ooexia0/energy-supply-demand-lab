"""演练正式页面跨域调用构建后的 Worker。默认离线合成回答，可通过 --stdin 复放。
--live 只允许核对过的固定公开案例发往官方接口，不接受任意用户提问。
"""
import json
import os
from pathlib import Path
import subprocess
import sys
import unittest

LIVE = "--live" in sys.argv
KEY = os.environ.pop("DEEPSEEK_API_KEY", "")
if LIVE and ("--stdin" in sys.argv or not KEY):
    raise SystemExit("实测需要独立配置凭据且不得使用复放数据")

HERE = Path(__file__).resolve().parents[1]
ROOT = HERE.parents[1]
os.chdir(ROOT)
sys.path.insert(0, str(ROOT / "tests"))
import test_online_assistant_ui as ui
from playwright.sync_api import expect

example = {
    "model": "deepseek-flash", "usage": {"prompt_tokens": 90, "completion_tokens": 60, "total_tokens": 150},
    "summary": "核实随电量划转的核电证书。", "findings": [
        {"text": "广东可核对购电结算与证书划转记录。", "refs": ["S1"]}],
    "next": "请核对购电主体及账户。", "citations": ["S1"],
}
if "--stdin" in sys.argv:
    example = json.loads(sys.stdin.buffer.read(32768).decode("utf-8-sig"))

# 从 Python 内存向 Node 的独立进程传递测试数据，响应只经管道回到浏览器。
fixture = r"""
import worker from './dist/server/index.js';
import {readFileSync} from 'node:fs';
import {prepare} from '../../scripts/check_online_research.mjs';
const o=JSON.parse(readFileSync(0,'utf8'));
const {model,usage,summary,findings,next}=o.reply;
import {DatabaseSync} from 'node:sqlite';
const db=new DatabaseSync(':memory:');
for(const name of ['0000_calls','0001_network'])db.exec(readFileSync('drizzle/'+name+'.sql','utf8'));
const env={DEEPSEEK_API_KEY:o.live?process.env.DEEPSEEK_API_KEY:crypto.randomUUID(),DB:{
  prepare(sql){return {bind:(...params)=>()=>{
    const query=db.prepare(sql);
    return /^\s*SELECT/i.test(sql)?{results:query.all(...params)}:{meta:query.run(...params)};
  }}},
  async batch(ops){return ops.map(run=>run())}
}};
const upstream=globalThis.fetch;
const req=new Request(o.url,{method:o.method,headers:o.headers,body:o.body||undefined});
let parity=false;
const expected=await prepare();
globalThis.fetch=async(url,options)=>{
  if(url!=='https://api.deepseek.com/chat/completions')throw Error('unexpected');
  const query=JSON.parse(JSON.parse(options.body).messages[1].content);
  parity=JSON.stringify(query)===JSON.stringify(expected);
  if(!parity)throw Error('public case mismatch');
  const sent=JSON.parse(options.body);
  if(sent.model!=='deepseek-flash'||sent.reasoning_effort!=='max'||sent.thinking?.type!=='enabled')
    throw Error('wrong configuration');
  if(o.live){
    const response=await upstream(url,options);
    if(response.ok){
      const check=await response.clone().json();
      const confirmed=check.usage?.completion_tokens_details?.reasoning_tokens>0||!!check.choices?.[0]?.message?.reasoning_content?.trim();
      if(!confirmed)throw Error('no thinking confirmation');
    }
    return response;
  }
  return Response.json({model,usage,choices:[{finish_reason:'stop',message:{content:JSON.stringify({summary,findings,next})}}]});
};
const result=await worker.fetch(req,env);
process.stdout.write(JSON.stringify({status:result.status,headers:Object.fromEntries(result.headers),parity,body:await result.text()}));
"""


class Replay(ui.OnlineAssistantUI):
    def serve(self, route):
        req = route.request
        if not req.url.startswith(ui.SERVICE + "/"):
            return super().serve(route)
        if req.url != ui.SERVICE + "/api/analyze" or req.method not in ("POST", "OPTIONS"):
            self.issues.append("意外的服务端路径或请求方法")
            route.abort()
            return
        allowed = {"origin", "sec-fetch-site", "sec-fetch-mode", "content-type", "x-lab-request",
                   "access-control-request-method", "access-control-request-headers"}
        headers = req.all_headers()
        if "cookie" in headers or "authorization" in headers:
            self.issues.append("请求携带了凭据")
            route.abort()
            return
        data = {"url": req.url, "method": req.method,
                "headers": {k: v for k, v in headers.items() if k in allowed},
                "body": req.post_data, "reply": example, "live": LIVE}
        env = os.environ.copy()
        if LIVE and req.method == "POST":
            if self.captured:
                self.issues.append("不应重复请求固定案例")
                route.abort()
                return
            env["DEEPSEEK_API_KEY"] = KEY
        result = subprocess.run(["node", "--input-type=module", "-e", fixture],
                                cwd=HERE, input=json.dumps(data).encode(), capture_output=True,
                                timeout=165 if LIVE else 15, env=env)
        if result.returncode:
            self.issues.append("本地 Worker 验收进程异常")
            route.abort()
            return
        got = json.loads(result.stdout)
        if req.method == "POST":
            self.captured.append(got["parity"])
            if LIVE and got["status"] == 200:
                body = json.loads(got["body"])
                self.live = body["analysis"]
                print("verified real thinking", body["model"], body["reasoning_effort"], "tokens", body["usage"]["total_tokens"], flush=True)
            if got["status"] != 200:
                self.issues.append("测试接口 HTTP " + str(got["status"]))
        route.fulfill(status=got["status"], headers=got["headers"], body=got["body"])

    def test_replay(self):
        self.assertEqual(self.captured, [])
        self.box.fill(ui.QUESTION)
        self.box.press("Enter")
        expect(self.ai).to_be_visible(timeout=175000 if LIVE else 20000)
        expect(self.preview).to_have_count(0)
        analysis = self.live if LIVE else example
        expect(self.ai).to_contain_text(analysis["summary"])
        expect(self.ai).to_contain_text("最高思考强度")
        if LIVE:
            self.assertIn("核电", self.ai.inner_text())
            self.assertIn("证书", self.ai.inner_text())
            self.assertTrue(any(x in self.ai.inner_text() for x in ["暂不交易", "暂不可交易", "暂不允许交易", "不单独交易", "不能单独购买"]))
            self.assertTrue(any("1770" in row.text_content() for row in self.dialog.locator(".ra-source").all()))
        self.assertEqual(self.captured, [True])
        buttons = self.ai.locator("[data-ra=reference]")
        cited = {k for line in analysis["findings"] for k in line["refs"]}
        self.assertEqual(set(buttons.all_text_contents()), cited)
        if LIVE:
            print("verified public citations", sorted(cited), flush=True)
        first = buttons.first.inner_text()
        self.assertRegex(first, r"^S[1-6]$")
        buttons.first.click()
        expect(self.dialog.locator("[data-source=" + first + "]")).to_be_focused()


if __name__ == "__main__":
    res = unittest.TextTestRunner().run(unittest.TestSuite([Replay("test_replay")]))
    sys.exit(int(not res.wasSuccessful()))
