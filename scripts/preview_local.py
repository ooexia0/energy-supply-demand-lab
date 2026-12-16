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


def main():
    with tempfile.TemporaryDirectory(prefix="lab-preview-") as temp:
        site = Path(temp) / "site"
        package_site(ROOT, site, sequence=1)
        handler = partial(PublicSite, directory=str(site))
        with PreviewServer(("127.0.0.1", 0), handler) as server:
            url = f"http://127.0.0.1:{server.server_port}/#overview"
            print("本地预览已就绪。按 Ctrl+C 停止。", url, flush=True)
            if "--no-browser" not in sys.argv:
                webbrowser.open(url)
            try:
                server.serve_forever()
            except KeyboardInterrupt:
                pass


if __name__ == "__main__":
    main()
