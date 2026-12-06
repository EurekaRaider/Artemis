# Artemis v2.0.19

## 中文

- 将内置 Pi 引擎（`pi-ai`、`pi-coding-agent`）升级至 1.8.0，引入 `cross-spawn` 7.1.2 与 `minimatch` 11.0.9 安全更新、移除 Pi 安装遥测、更新 Qwen / Radius / OpenCode / Baseten / OpenRouter 模型目录，并带来重复 OAuth 登录修复、同刻并发 `prompt()` 排队、HTML 导出转义修复、Windows 长命令修复以及 GitHub Copilot / OpenAI Codex / Gemini / DeepSeek / Groq / Bedrock 稳定性与缓存改进；同步升级 `dompurify` 3.5.1、`tar` 8.1.3 与 `ws` 8.23.1 以修复高危依赖告警。
- 在历史 Fork、会话恢复与分享导出路径中为 `SessionManager.open()` 显式指定隔离会话目录，确保分叉后的会话文件始终保留在 Artemis 自身存储目录中。
- 在 Work 模式的 `generate_image` 工具中新增可选 `aspectRatio` 与 `size` 参数，支持按需指定生成图片的宽高比和分辨率。

## English

- Upgraded the bundled Pi runtime (`pi-ai`, `pi-coding-agent`) to 1.8.0, bringing `cross-spawn` 7.1.2 and `minimatch` 11.0.9 security updates, removal of Pi install telemetry, refreshed Qwen, Radius, OpenCode, Baseten, and OpenRouter model catalogs, plus fixes for repeated OAuth logins, same-tick concurrent `prompt()` queueing, HTML export escaping, long Windows Git Bash commands, and provider caching/retry stability across GitHub Copilot, OpenAI Codex, Gemini, DeepSeek, Groq, and Bedrock; also updated `dompurify` to 3.5.1, `tar` to 8.1.3, and `ws` to 8.23.1 to resolve high-severity dependency advisories.
- Explicitly scoped `SessionManager.open()` calls during historical forks, session resume, and share export to Artemis's isolated session directory so branched session files stay inside Artemis storage.
- Added optional `aspectRatio` and `size` parameters to the Work-mode `generate_image` tool for controlling generated image aspect ratio and resolution.
