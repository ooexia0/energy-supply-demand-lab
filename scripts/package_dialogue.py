"""Generate a portable, local-only methods library and a separate optional desktop launcher."""
import argparse
import json
from pathlib import Path
import subprocess
import zipfile
from package_research_tools import build, ROOT

SINGLE = "研究方法库与研究助手.html"
KIT = "研究助手_API本机版.zip"
LAUNCH = r"""@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
where python.exe >nul 2>&1
if errorlevel 1 goto try_py
python -X utf8 -B -c "import sys;sys.exit(sys.version_info < (3, 9))" >nul 2>&1
if errorlevel 1 goto try_py
python -X utf8 -B research_dialogue.py
goto end
:try_py
where py.exe >nul 2>&1
if errorlevel 1 goto missing
py -3 -X utf8 -B research_dialogue.py
goto end
:missing
echo 请安装 Python 3.9 或更新版本，或直接打开同目录的 HTML 使用本地匹配。
pause
exit /b 1
:end
if errorlevel 1 pause
endlocal
"""
GUIDE = """研究方法库与研究助手

1. 先解压所有文件。直接双击“研究方法库与研究助手.html”可浏览全部方法、应用案例和使用本地选法。打开外部模型、文献原文等链接需要联网。
2. 使用个人 API 时，在 Windows 上双击“启动研究助手.cmd”。需要 Python 3.9 或以上版本，无需安装其他包。
3. 在启动窗口填入你选定服务的 HTTPS 地址、模型名称和 API Key。支持采用 Bearer 鉴权、非流式 Chat Completions 的接口。可填完整地址，或包含正确版本前缀的基础地址，程序为后者补上 /chat/completions。确认屏幕上的服务地址属于你的密钥提供方后再输入密钥，输入不回显。
4. 浏览器会自动打开。用“本地选法”输入主题，追问时可补一句“只看公司层面，手上只有访谈资料”。点“用 AI 深入分析”预览本次请求，点击“确认发送并分析”才调用模型。模型需能按提示返回 JSON 对象，服务商可能按量收费。
5. 请求包含最近至多 6 条用户提问、选中的方法与候选编号、公开方法目录和分析指令。不要输入敏感资料。启动程序只在运行时持有密钥，不保存在网页、对话或配置文件。第三方如何处理已发送内容取决于所选服务。
6. 点击“加入组合”或“选用这组方法”，可转入研究方案。选法建议与示范课题供设计研究使用，实际结论需另行调查和核实。
7. 导出要保留的记录后再刷新或关闭。按 Ctrl+C 或关闭启动窗口停止本机服务。重新选择模型需重新启动。
"""


def make_index():
    code = r"""
const fs = require('fs');
for(const name of ['core','scope','applications','general','theory-a','theory-b','theory-c','policy','frameworks','cases','design','methods','model-notes','gallery'])require('./rt-'+name);
const source=fs.readFileSync('app.js','utf-8');
const models=[...source.matchAll(/\{id:"([^"]+)",tier:"[^"]+",tab:"([^"]+)"/g)].map(([,id,tab])=>({id,tab}));
const items=RTGallery.catalogue(RTCore.context(models)).rows;
process.stdout.write(JSON.stringify(Object.fromEntries(items.map(x=>[x.id,{name:x.name,kind:RTGallery.kinds[x.kind],intro:x.intro,limit:x.limit}]))));
"""
    raw = subprocess.check_output(["node", "-e", code], cwd=ROOT)
    data = json.loads(raw)
    if len(data) != 134 or any(not row.get('intro') or not row.get('limit') for row in data.values()):
        raise ValueError("Please check the public method menu.")
    return raw


def package(destination):
    single, kit = destination / SINGLE, destination / KIT
    if single.exists() or kit.exists():
        raise FileExistsError("请指定尚未使用的输出目录，避免覆盖已有版本。")
    page = build().encode("utf-8")
    library = make_index()
    source = (ROOT / "scripts" / "research_dialogue.py").read_bytes()
    destination.mkdir(parents=True, exist_ok=True)
    with single.open("xb") as stream:
        stream.write(page)
    with zipfile.ZipFile(kit, "x", compression=zipfile.ZIP_DEFLATED) as z:
        z.writestr(SINGLE, page)
        z.writestr("启动研究助手.cmd", LAUNCH.replace("\n", "\r\n").encode("utf-8"))
        z.writestr("使用说明.txt", GUIDE.encode("utf-8-sig"))
        z.writestr("research_dialogue.py", source)
        z.writestr("library.json", library)
    with zipfile.ZipFile(kit) as z:
        assert z.testzip() is None and z.read(SINGLE) == page and z.read("library.json") == library
    print(single.resolve(), single.stat().st_size)
    print(kit.resolve(), kit.stat().st_size)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("destination", type=Path)
    package(cli.parse_args().destination)
