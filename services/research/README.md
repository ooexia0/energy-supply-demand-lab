# 研究助手的在线分析服务

本目录保存 GitHub Pages 前端所用的专用服务源码。静态网站不包含此目录。公开研判按生成时的资料摘编，不依赖在线服务。访客的提问、记忆和文件不参与内容发布。

## 构建和验证

使用 Node 22.13 或更高版本，在项目根目录运行以下命令。

```sh
npm --prefix services/research test
python3 -B tests/test_online_assistant_ui.py
python3 -B services/research/tests/replay_portal.py
```

首条命令构建单文件服务并在内存 SQLite 中检验限额。其余两项需要 Python、Playwright 和 Chromium 或 Chrome。浏览器验收仅使用打包的本地页面与测试请求。复放程序默认不联网。添加 `--live` 后只允许与仓库固定的广东核电证书案例完全相同的公开请求访问 DeepSeek。运行器内的验证不能替代正式站点联调。

## 正式环境

正式服务使用原有 Sites 工程 `energy-lab-research-gateway`，仅接受来自 `https://ooexia0.github.io` 的 `/api/analyze` 请求。访客无需登录。服务拒绝跟随上游重定向，响应仅在上游提供有效用量时附带 `usage.reasoning_tokens`，不含思考正文。

初次部署时由 GitHub Actions 用服务公钥封装仓库密钥，经指定提交的 GitHub OIDC 身份校验后交付。Sites 将封装值作为 `DEEPSEEK_API_KEY` 保护，前缀为 `sealed:v1:`，配套私钥保存在 `LAB_KEY_UNWRAP`。正式服务不保留交付入口或中转表。GitHub 密钥轮换不会自动同步。轮换时可在 Sites 直接用新密钥替换 `DEEPSEEK_API_KEY` 并重新部署，无需改动前端。保留托管工程已应用的迁移及其顺序。

1. 将 `dist/server/index.js` 和 `drizzle` 中的迁移与现有托管工程一同发布。按编号依次应用迁移，使用原有的 DB 绑定。已有初始表的环境从下一项迁移开始。
2. 通过托管环境的受保护配置提供 `DEEPSEEK_API_KEY`，将 `DEEPSEEK_MODEL` 设为 `deepseek-flash`，`DEEPSEEK_REASONING_EFFORT` 设为 `max`。服务固定启用思考模式，每轮最多 16,384 个输出 token，含思考消耗。模型或思考强度不符时拒绝请求。仅构建时可见的 GitHub Actions 密钥不会自动进入运行环境。不得写入前端、提交记录、静态文件或构建日志。
3. 限额按北京时间计算。全站每个自然日最多 60 次，任意连续 60 秒最多 5 次。有可信网络来源时，单个来源每天最多 15 次、任意连续 60 秒最多 2 次。缺少可信来源时仍受全站额度约束。请求经校验后先占用名额，失败也计数，不自动重试。次数上限无法保证固定费用。
4. 数据库仅记录时间、请求编号摘要和限额所需的网络摘要及随机盐。可设独立的 `LAB_RATE_SECRET`，长度至少 32 字符。缺省时使用按日生成的随机盐。应用不写入原始 IP、问题、资料、记忆、回复或令牌。下次请求触发清理，网络摘要跨日只保留上一分钟所需部分，请求编号摘要保留 30 天。
5. 仅允许固定网站来源和固定分析路径。来源校验用于约束浏览器，外部客户端仍可能占用额度。上线前检查目标域名、匿名预检、来源拒绝、限流、密钥绑定及真实回答，确认无需登录且没有重定向。验收通过后才可在正式站点启用与 `assistant-online.js` 完全一致的 `lab-online-service` 元标记。
6. 如需暂停共享调用，先在托管端关闭接口或停用其密钥，再从网页移除启用标记。公开研判和站内检索可继续使用。
