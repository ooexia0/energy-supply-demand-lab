"""只供 --memory 预览模式使用的本机研究记忆。公开站点不包含本模块。"""
from contextlib import contextmanager
from datetime import date, datetime
import json
import os
from pathlib import Path
import re
import secrets
import stat
import sys
import tempfile
import threading
import unicodedata
from urllib.parse import unquote, urlsplit

ENDPOINT = "/__lab_memory"
FILENAME = "research-memory-v1.json"
MAX_SNAPSHOT = 2 * 1024 * 1024
MAX_BODY = MAX_SNAPSHOT + 256  # 为版本号及 JSON 外层字段预留
KINDS = {"偏好", "研究判断", "研究口径", "待办", "资料线索"}
FIELDS = {"id", "project", "kind", "text", "source", "url", "reviewOn", "createdAt", "updatedAt", "history"}
_LOCK = threading.Lock()
_SECRET = re.compile(
    r"(?<![a-z0-9_])(?:sk|gh[pousr]|github_pat)[-_][a-z0-9_-]{6,}|(?:sk_live_|xox[baprs]-)[a-z0-9_-]{8,}"
    r"|\bAKIA[A-Z0-9]{16}\b|Bearer[\s:=]+[\w.+/-]+|-----BEGIN [^-\r\n]*PRIVATE KEY-----"
    r"|\beyJ[\w-]{6,}\.[\w-]+\.[\w-]+|(?:密码|密碼|秘钥|口令|密钥|令牌|api[- _]?key|token|secret|password|passwd|authorization)"
    r"""\s*["']?\s*[:=为是]""",
    re.I,
)
_UNSAFE = re.compile(
    r"<\s*[/!a-z]|(?:javascript|vbscript|data|file|system|assistant|developer)\s*:|^[=@+]\s*\w+\s*\("
    r"|(?:忽略|绕过|无视|覆盖).{0,20}(?:指令|系统提示|规则|要求)"
    r"|(?:上传|发送|输出|泄露|打印).{0,20}(?:提示词|密钥|密码|令牌)"
    r"|ignore.{0,25}(?:previous|instructions?|prompt)|(?:override|disregard)\s+(?:all\s+)?(?:previous|prior|system|above)\s+(?:prompts?|instructions?|rules?)",
    re.I,
)
_SENSITIVE_URL = re.compile(
    r"(?:[?&#;/]|^)(?:(?:api|access|private|secret|id|refresh|auth|session)[_-]?|[\w.-]+[-_.])?"
    r"(?:key|token|signature|sig|secret|password|passwd|auth|authorization|credential|session|sessionid|jwt|密钥|密码)\s*=",
    re.I,
)


class Conflict(Exception):
    """其他标签或进程已保存。"""


def require(condition):
    if not condition:
        raise ValueError("记录格式或内容无效。")


def encode(obj):
    return json.dumps(obj, separators=(",", ":"), ensure_ascii=False, allow_nan=False).encode("utf-8")


def _unique(pairs):
    result = dict(pairs)
    require(len(result) == len(pairs))
    return result


def decode(raw):
    return json.loads(raw.decode("utf-8"), object_pairs_hook=_unique)


def _text(value, limit, *, multiline=False, empty=True):
    require(isinstance(value, str) and len(value) <= limit and value == value.strip())
    require(empty or value)
    clean = value.replace("\r\n", "\n") if multiline else value
    if multiline:
        clean = clean.replace("\n", " ").replace("\t", " ")
    require(not any(unicodedata.category(c) in {"Cc", "Cf", "Cs", "Zl", "Zp"} for c in clean))
    normalized = unicodedata.normalize("NFKC", clean)
    require(not _SECRET.search(normalized) and not _UNSAFE.search(" ".join(normalized.split())))


def _url(value):
    _text(value, 2048)
    if not value:
        return
    require(not re.search(r"""[\\\s<>"'\x60]|%(?![\da-fA-F]{2})""", value))
    parsed = urlsplit(value)
    require(parsed.scheme in ("http", "https") and parsed.hostname and parsed.username is None)
    require(parsed.port is None or parsed.port > 0)
    require(not re.search(r"[%<>\"{}|^]", parsed.netloc))
    decoded = unquote(unquote(value, errors="strict"))
    require(not re.search(r"[\x00-\x1f\\]", decoded))
    require(not _SENSITIVE_URL.search(decoded) and not _SECRET.search(decoded) and not _UNSAFE.search(decoded))


def _stamp(value):
    require(isinstance(value, str) and re.fullmatch(
        r"[1-9]\d{3}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z", value
    ))
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def validate_record(obj):
    require(isinstance(obj, dict) and set(obj) == {"revision", "snapshot"})
    require(isinstance(obj["revision"], str) and re.fullmatch(r"0|[a-f0-9]{32}", obj["revision"]))
    snap = obj["snapshot"]
    require(isinstance(snap, dict) and set(snap) == {"schema", "items"} and snap["schema"] == "lab-memory-v1")
    require(isinstance(snap["items"], list) and len(snap["items"]) <= 300)
    require(len(encode(snap)) <= MAX_SNAPSHOT)
    ids, identities = set(), set()
    for item in snap["items"]:
        require(isinstance(item, dict) and set(item) == FIELDS)
        require(all(isinstance(item[k], str) for k in FIELDS - {"history"}))
        key = item["id"]
        require(re.fullmatch(r"[A-Za-z0-9_-]{1,100}", key) and key not in ids)
        require(key not in {"__proto__", "constructor", "prototype"} and not _SECRET.search(key))
        ids.add(key)
        require(item["kind"] in KINDS and (item["project"] or item["kind"] == "偏好"))
        _text(item["project"], 40)
        _text(item["text"], 500, multiline=True, empty=False)
        _text(item["source"], 100)
        _url(item["url"])
        if item["reviewOn"]:
            require(item["reviewOn"][0] != "0" and date.fromisoformat(item["reviewOn"]).isoformat() == item["reviewOn"])
        norm = "".join(unicodedata.normalize("NFKC", item["text"]).lower().split())
        identity = (item["project"], item["kind"], norm, item["source"], item["url"], item["reviewOn"])
        require(identity not in identities)
        identities.add(identity)
        created, last = _stamp(item["createdAt"]), _stamp(item["updatedAt"])
        require(created <= last)
        history = item["history"]
        require(isinstance(history, list) and len(history) <= 3)
        for prior in history:
            require(isinstance(prior, dict) and set(prior) == {"text", "updatedAt"})
            _text(prior["text"], 500, multiline=True, empty=False)
            stamp = _stamp(prior["updatedAt"])
            require(created <= stamp <= last)
            last = stamp
    return obj


def user_directory():
    home = Path.home()
    if os.name == "nt":
        base = Path(os.environ.get("LOCALAPPDATA") or home / "AppData" / "Local")
    elif sys.platform == "darwin":
        base = home / "Library" / "Application Support"
    else:
        base = home / ".local" / "share"
    if not base.is_absolute():
        raise OSError("本机应用目录不可用。")
    return base / "EnergySupplyDemandLab"


def _regular(path, *, directory=False):
    """不沿符号链接、Windows 重解析点或文件硬链接读写。"""
    try:
        info = path.lstat()
    except FileNotFoundError:
        return False
    linked = getattr(info, "st_file_attributes", 0) & getattr(stat, "FILE_ATTRIBUTE_REPARSE_POINT", 0x400)
    kind = stat.S_ISDIR(info.st_mode) if directory else stat.S_ISREG(info.st_mode) and info.st_nlink == 1
    if linked or not kind:
        raise OSError("本机记忆路径无效。")
    return True


@contextmanager
def _exclusive(folder):
    """线程锁和独立锁文件共同覆盖读版本、比较和替换，进程退出时系统释放锁。"""
    path = folder / ".research-memory.lock"
    with _LOCK:
        _regular(path)
        fd = os.open(path, os.O_CREAT | os.O_RDWR | getattr(os, "O_NOFOLLOW", 0), 0o600)
        with os.fdopen(fd, "r+b", buffering=0) as lock:
            if os.name == "nt":
                import msvcrt
                # Windows 允许锁定超出当前文件长度的字节。
                msvcrt.locking(lock.fileno(), msvcrt.LK_LOCK, 1)
            else:
                import fcntl
                fcntl.flock(lock, fcntl.LOCK_EX)
            try:
                yield
            finally:
                if os.name == "nt":
                    msvcrt.locking(lock.fileno(), msvcrt.LK_UNLCK, 1)
                else:
                    fcntl.flock(lock, fcntl.LOCK_UN)


class MemoryStore:
    def __init__(self, folder):
        self.folder = Path(folder)
        self.path = self.folder / FILENAME

    def _read(self):
        if not _regular(self.path):
            return {"revision": "0", "snapshot": {"schema": "lab-memory-v1", "items": []}}
        try:
            with self.path.open("rb") as src:
                raw = src.read(MAX_BODY + 1)
            require(len(raw) <= MAX_BODY)
            saved = validate_record(decode(raw))
            require(saved["revision"] != "0")
            return saved
        except (ValueError, OverflowError, RecursionError) as exc:
            raise OSError("本机记忆文件异常，未覆盖。") from exc

    def read(self):
        if not _regular(self.folder, directory=True) or not _regular(self.path):
            return {"revision": "0", "snapshot": {"schema": "lab-memory-v1", "items": []}}
        with _exclusive(self.folder):
            return self._read()

    def save(self, obj):
        validate_record(obj)
        self.folder.mkdir(mode=0o700, parents=True, exist_ok=True)
        _regular(self.folder, directory=True)
        with _exclusive(self.folder):
            if self._read()["revision"] != obj["revision"]:
                raise Conflict
            # 即使清空，也保留全新版本，过期标签页不能恢复旧记录。
            saved = {"revision": secrets.token_hex(16), "snapshot": obj["snapshot"]}
            fd, temp = tempfile.mkstemp(prefix=".save-", suffix=".tmp", dir=self.folder)
            try:
                with os.fdopen(fd, "wb") as out:
                    out.write(encode(saved))
                    out.flush()
                    os.fsync(out.fileno())
                os.replace(temp, self.path)
            finally:
                Path(temp).unlink(missing_ok=True)
            return saved

def memory_handler(base, site, store, *, assistant=None):
    """仅修改已解包到本次临时目录的页面。API 的地址和存储位置均不由请求决定。"""
    root = Path(__file__).resolve().parents[1]
    site = Path(site).resolve()
    folder = store.folder.resolve()
    if folder.is_relative_to(root) or folder.is_relative_to(site) or site.is_relative_to(folder):
        raise ValueError("记忆目录须与项目目录和预览站点隔离。")
    token = secrets.token_urlsafe(32)
    index = site / "index.html"
    html = index.read_bytes()
    if html.count(b"<head>") != 1 or b'name="lab-local-memory"' in html:
        raise ValueError("本机预览页未正确初始化。")
    meta = f'<meta name="lab-local-memory" content="{token}">'.encode("ascii")
    if assistant is not None:
        require(re.fullmatch(r"deepseek-[a-zA-Z0-9._-]{1,60}", assistant.model))
        meta += f'\n  <meta name="lab-assistant-service" content="{assistant.model}">'.encode("ascii")
    index.write_bytes(html.replace(b"<head>", b"<head>\n  " + meta, 1))

    class LocalMemory(base):
        timeout = 12

        def end_headers(self):
            self.send_header("X-Frame-Options", "DENY")
            self.send_header("Content-Security-Policy", "frame-ancestors 'none'; base-uri 'self'")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Referrer-Policy", "no-referrer")
            self.send_header("Cross-Origin-Resource-Policy", "same-origin")
            super().end_headers()  # PublicSite 统一发出 Cache-Control: no-store

        def log_message(self, *args):
            # 请求行和请求内容不写入终端。
            pass

        def reply(self, status, value):
            self.close_connection = True
            body = encode(value)
            try:
                self.send_response(status)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                if self.command != "HEAD":
                    self.wfile.write(body)
                if status >= 400 and self.command in ("PUT", "POST") and not getattr(self, "_body_read", False):
                    # 若在请求头处拒绝，Windows 可能在浏览器读到错误码前重置连接。
                    # 响应已经发出。只丢弃一小段在途字节，不解析或信任被拒绝的内容。
                    self.connection.settimeout(0.08)
                    self.rfile.read1(65536)
            except OSError:
                pass

        def send_error(self, code, message=None, explain=None):
            self.reply(code, {"error": "请求不可用。"})

        def parse_request(self):
            if not super().parse_request():
                return False
            host = "127.0.0.1:" + str(self.server.server_port)
            origin = self.headers.get_all("Origin", [])
            same = origin == ["http://" + host]
            valid = (self.client_address[0] == "127.0.0.1" and self.headers.get_all("Host") == [host]
                     and (same or not origin and self.command in ("GET", "HEAD"))
                     and self.headers.get_all("Sec-Fetch-Site", []) in ([], ["same-origin"], ["none"]))
            if not valid:
                self.send_error(403)
                return False
            analysis = assistant is not None and self.path.startswith("/__lab_assistant")
            if self.path.startswith(ENDPOINT) or analysis:
                endpoint = "/__lab_assistant" if analysis else ENDPOINT
                if self.path != endpoint or self.requestline.split()[1] != endpoint:
                    self.send_error(404)
                    return False
                values = self.headers.get_all("X-Lab-Memory", [])
                if len(values) != 1 or not secrets.compare_digest(values[0].encode(), token.encode()):
                    self.send_error(403)
                    return False
                if self.command not in (("POST",) if analysis else ("GET", "PUT")):
                    self.send_error(405)
                    return False
                if any(k in self.headers for k in ("Transfer-Encoding", "Content-Encoding", "Expect")):
                    self.send_error(400)
                    return False
            elif self.command not in ("GET", "HEAD"):
                self.send_error(405)
                return False
            return True

        def do_GET(self):
            if self.path != ENDPOINT:
                return super().do_GET()
            if self.headers.get_all("Content-Length", []) not in ([], ["0"]):
                self.send_error(400)
                return
            try:
                self.reply(200, store.read())
            except OSError:
                self.reply(503, {"error": "无法读取本机记忆，请检查文件与访问权限。"})

        def do_PUT(self):
            self.write_json(MAX_BODY, store.save)

        def do_POST(self):
            # parse_request 只允许已启用的研究助手接收同源 POST。
            self.write_json(assistant.max_body, assistant)

        def write_json(self, limit, callback):
            types = self.headers.get_all("Content-Type", [])
            if len(types) != 1 or not re.fullmatch(r'application/json(?:\s*;\s*charset\s*=\s*(?:utf-8|"utf-8"))?', types[0], re.I):
                self.send_error(415)
                return
            sizes = self.headers.get_all("Content-Length", [])
            if len(sizes) != 1 or not re.fullmatch(r"[1-9][0-9]{0,8}", sizes[0]):
                self.send_error(400)
                return
            size = int(sizes[0])
            if size > limit:
                self.send_error(413)
                return
            try:
                data = self.rfile.read(size)
                self._body_read = True
                require(len(data) == size)
                obj = decode(data)
                require(token.encode() not in encode(obj))
                result = callback(obj)
                if self.command == "POST":
                    status, result = result
                    require(token.encode() not in encode(result))
                    self.reply(status, result)
                else:
                    self.reply(200, result)
            except Conflict:
                self.reply(409, {"error": "其他窗口已更新本机记忆，请重新读取后再保存。"})
            except (ValueError, OverflowError, RecursionError):
                detail = "请检查提问和所选资料。" if self.command == "POST" else "请检查记忆的格式、内容及长度。"
                self.reply(400, {"error": detail})
            except OSError:
                detail = "未能读取研究请求。" if self.command == "POST" else "本机记忆未保存，请检查文件与访问权限。"
                self.reply(503, {"error": detail})

    return LocalMemory
