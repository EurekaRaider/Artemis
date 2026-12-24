# Artemis v2.0.21

## 中文

- 将内置 Pi 引擎（`pi-ai`、`pi-coding-agent`）升级至 1.11.0，新增 Anthropic Claude Opus 5.6 / Sonnet 5.6（含严格工具校验降级重试）、Google AI Ultra 的 Gemini Helium 与 Cloudflare Clef 2 决策模型，同时带来 Codemode 直接调用脚本专属工具时的引导报错与沙盒边界提示、Gemini 别名定价与思考配置修复、Radius 网关凭证/目录隔离、OAuth 只读鉴权防误刷，以及退出时等待 OAuth 刷新落盘的 `ModelRuntime.dispose()` 能力。
- 在 Artemis Agent Host、Worker `SIGTERM` 退出路径与桌面端登录服务关闭流程中接入 `ModelRuntime.dispose()`，同时改进内置图片读取工具输出文件路径与格式、为 Windows PowerShell 默认注入 `POWERSHELL_TELEMETRY_OPTOUT=1`、将 OpenRouter 账号目录个性化改为轻量入口导入，并修复目录查询在并发配置更新下可能读取旧鉴权快照的竞态问题。
- 将内置 Slack CLI 锁定升级至 v4.17.0 并校验三端官方发行包摘要，同时升级生产依赖中的 `axios` 与 `es-toolkit` 以清除高危安全告警。

## English

- Upgraded the bundled Pi runtime (`pi-ai`, `pi-coding-agent`) to 1.11.0, adding Anthropic Claude Opus 5.6 and Sonnet 5.6 (with automatic non-strict retry for tool schemas rejected by strict enforcement), Gemini Helium on Google AI Ultra, and Cloudflare's Clef 2 classifier, alongside clearer Codemode direct-call guidance and sandbox API documentation, Gemini alias pricing/thinking fixes, Radius gateway credential and catalog isolation, read-only OAuth auth checks, and `ModelRuntime.dispose()` to settle in-flight OAuth refreshes on exit.
- Wired `ModelRuntime.dispose()` into Agent Host teardown, worker `SIGTERM` handling, and desktop provider login shutdown; included the file path and MIME type in workspace image read notes; defaulted `POWERSHELL_TELEMETRY_OPTOUT=1` for Windows PowerShell runs unless already configured; switched OpenRouter catalog personalization to the lightweight `openrouter-user-models` subpath; and resolved a catalog auth snapshot race against background provider refreshes.
- Updated the pinned Slack CLI release to v4.17.0 with verified official archive digests and upgraded production `axios` and `es-toolkit` resolutions to clear high-severity security advisories.
