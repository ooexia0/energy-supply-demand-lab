"""Exercise the optional local bridge with invented test inputs and an in-memory transport."""
import io
import json
import unittest
from unittest.mock import patch
from types import SimpleNamespace
from scripts import research_dialogue as d


class DialogueTest(unittest.TestCase):
    def setUp(self):
        self.data = {"turns": ["公司战略怎样选？"], "selected": ["t50"], "shortlist": []}
        self.menu = {"t50": {"name": "动态能力理论", "intro": "组织重构", "limit": "需有实施记录"}}
        self.secret = "not-a-real-credential"
        self.token = "testing-tab-id"
        self.page = d.page_body("<html><head>connect-src 'none'</head></html>", self.token, "服务与模型")
        self.answer = {"summary": "先分辨能力短板", "picks": [
            {"id": "t50", "why": "解释企业变化", "how": "追踪调整记录"},
            {"id": "invented", "why": "无依据", "how": "跳过"}], "next": "能否查到记录？"}

    def packet(self, a):
        return d.dump({"choices": [{"message": {"content": d.dump(a)}}]}).encode()

    def test_url_is_explicit_and_encrypted(self):
        self.assertEqual(d.endpoint("https://unit.invalid/v1/"), ("unit.invalid",443,"/v1/chat/completions"))
        self.assertEqual(d.endpoint("https://unit.invalid:8888/chat/completions"), ("unit.invalid",8888,"/chat/completions"))
        for url in ["http://unit.invalid", "https://user:key@host", "https://host?a=b", "bad", "https://host:65536"]:
            with self.assertRaises(d.ResearchError):
                d.endpoint(url)

    def test_request_boundary(self):
        self.assertNotIn(self.secret.encode(), self.page)
        self.assertIn(b"connect-src 'self'",self.page)
        task = d.task(self.data, self.menu, "user-chosen")
        self.assertEqual(task["model"], "user-chosen")
        self.assertFalse(task["stream"])
        self.assertIn(self.menu["t50"]["name"], task["messages"][1]["content"])
        for delta in [{"notes":"private"}, {"turns":["test"]*7}, {"turns":[""]},
                      {"turns":["Bearer abcdefghijklmnop"]}, {"selected":["unknown"]}, {"shortlist":[{}]}]:
            with self.assertRaises(d.ResearchError):
                d.task({**self.data,**delta}, self.menu,"unit")

    def test_controlled_request_and_rejected_redirect(self):
        with patch.object(d, "HTTPSConnection") as client:
            conn = client.return_value
            conn.getresponse.return_value.status = 200
            conn.getresponse.return_value.read.return_value = self.packet(self.answer)
            args = (d.endpoint("https://unit.invalid/v1"), "chosen-model", self.secret, self.data, self.menu)
            result = d.request_model(*args)
            self.assertEqual([x["id"] for x in result["picks"]], ["t50"])
            self.assertNotIn(self.secret, d.dump(result))
            self.assertEqual(conn.request.call_args.args,("POST","/v1/chat/completions"))
            self.assertEqual(conn.request.call_args.kwargs["headers"]["Authorization"], "Bearer "+self.secret)
            self.assertNotIn(self.secret.encode(),conn.request.call_args.kwargs["body"])
            for status in (302,401,403,429,504):
                conn.getresponse.return_value.status = status
                with self.assertRaises(d.ResearchError):
                    d.request_model(*args)
            self.assertEqual(conn.request.call_count, 6)
            self.assertEqual(conn.close.call_count, 6)

    def test_malformed_model_output(self):
        for raw in (b"malformed",self.packet({"summary":"only text"}), self.packet({"picks":[{"id":"x"}]})):
            with self.assertRaises(d.ResearchError):
                d.answer(raw, self.menu)

    def test_origin_session_and_path_without_opening_a_port(self):
        requests = []
        def call(values):
            requests.append(values)
            return self.answer
        handler = d.handler(self.page,self.token,call)
        # 模拟一个 HTTP 请求。只在内存中构造请求，不访问外部地址。
        def run(path="/analysis", origin="http://127.0.0.1:7654", token=self.token, verb="POST"):
            raw = d.dump(self.data).encode()
            head = (verb+" "+path+" HTTP/1.1\r\nHost: 127.0.0.1:7654\r\nOrigin: "+origin+
                    "\r\nContent-Type: application/json\r\nX-Research-Session: "+token+
                    "\r\nContent-Length: "+str(len(raw))+"\r\n\r\n").encode()
            item = object.__new__(handler)
            item.server = SimpleNamespace(server_port=7654)
            item.rfile = io.BytesIO(head+raw)
            item.wfile = io.BytesIO()
            item.connection = SimpleNamespace(settimeout=lambda _:None)
            item.handle_one_request()
            return item.wfile.getvalue()
        self.assertIn(b"200 OK",run("/",verb="GET"))
        self.assertIn(b"404 Not Found",run("/research_dialogue.py",verb="GET"))
        for params in [{"origin":"https://outside.invalid"},{"token":"wrong"},{"path":"/profiles"}]:
            self.assertIn(b"403 Forbidden",run(**params))
        self.assertEqual(requests,[])
        self.assertIn(b"200 OK", run())
        self.assertEqual(requests,[self.data])
