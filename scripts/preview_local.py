"""在回环地址预览打包的公开页面。只在本地执行，关闭终端停止。"""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import tempfile
from package_site import package_site
import sys
import webbrowser

ROOT = Path(__file__).resolve().parents[1]
# 每次预览在独立目录打包，不触碰既有 _site 或其他版本。



class PreviewServer(ThreadingHTTPServer):
    # 浏览器会并发读取首屏样式与脚本，避免默认的短连接队列拒绝部分请求。
    request_queue_size = 128


class PublicSite(SimpleHTTPRequestHandler):
    def list_directory(self, path):
        self.send_error(404)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def copyfile(self, source, outputfile):
        # 刷新页面或取消检索时，浏览器可以主动中止仍在传输的静态文件。
        try:
            super().copyfile(source, outputfile)
        except (BrokenPipeError, ConnectionAbortedError, ConnectionResetError):
            self.close_connection = True

    def log_request(self, code="-", size="-"):
        # Keep the launcher readable during the first wave of parallel stylesheet and data requests.
        if str(code) not in ("200", "304"):
            super().log_request(code, size)


def main():
    route = "hotspot" if "--tracking" in sys.argv else "methods" if "--methods" in sys.argv else "overview"
    print("正在打包本地网页，请保留此窗口。", flush=True)
    with tempfile.TemporaryDirectory(prefix="lab-preview-") as temp:
        site = Path(temp) / "site"
        package_site(ROOT, site, sequence=1)
        site_class = PublicSite
        if "--memory" in sys.argv:
            from assistant_deepseek import configured_service
            from local_memory import MemoryStore, memory_handler, user_directory
            from local_release import MANIFEST, seal
            # 口令只出现在本次生成的临时站点。重建临时清单，避免首页校验误报。
            assistant = configured_service()
            site_class = memory_handler(PublicSite, site, MemoryStore(user_directory()), assistant=assistant)
            (site / MANIFEST).unlink()
            seal(site, 1)
            print("本机研究记忆已启用。仅在确认保存后写入当前用户的应用数据目录。", flush=True)
            if assistant is not None:
                print("DeepSeek 研究助手已就绪。经确认后仅发送本次提问和选中的公开材料。", flush=True)
        handler = partial(site_class, directory=str(site))
        with PreviewServer(("127.0.0.1", 0), handler) as server:
            url = f"http://127.0.0.1:{server.server_port}/#{route}"
            print("本地预览已就绪。按 Ctrl+C 停止。", url, flush=True)
            if "--no-browser" not in sys.argv:
                webbrowser.open(url)
            try:
                server.serve_forever()
            except KeyboardInterrupt:
                pass


if __name__ == "__main__":
    main()
