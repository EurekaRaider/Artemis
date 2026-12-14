# Artemis v2.0.20

## 中文

- 将内置 Pi 引擎（`pi-ai`、`pi-coding-agent`）升级至 1.10.0，新增 OpenAI / Azure / OpenAI Codex 的 GPT-6.3 Astra 与 Google AI Ultra 订阅登录（提供 Gemini 4 Hydrogen、Neon、Carbon 与 Gemini 3.5 Flash-Lite，并在设置页补齐 Google 品牌图标），同时引入 Codemode `api()` 查询与 pending namespaces（连接中的慢速 MCP 服务不再阻塞无关脚本）、`llama.cpp` 对话模板思考等级与排序标注、长对话渲染加速、切换模型时系统提示词同步、导出会话 Token/费用统计修复、Qwen Token Plan 思考开关修复、Windows/符号链接 `AGENTS.md` 去重以及 stdio MCP 服务退出清理改进。
- 更新 Pi 1.10.0 依赖与 Codemode 宿主准入校验及基准测试适配，并补充 Pi 1.10 新增模型目录测试。
- 将内置 Slack CLI 锁定升级至 v4.16.0，并校验三端官方发行包摘要与原生兼容性。

## English

- Upgraded the bundled Pi runtime (`pi-ai`, `pi-coding-agent`) to 1.10.0, adding GPT-6.3 Astra on OpenAI, Azure, and OpenAI Codex plus Google AI Ultra plan sign-in (Gemini 4 Hydrogen, Neon, Carbon, and Gemini 3.5 Flash-Lite, with Google brand icon mapping in Settings), alongside Codemode `api()` lookup and pending namespaces (so connecting MCP servers no longer block unrelated scripts), `llama.cpp` chat-template thinking levels and ranked/labelled model listings, faster long-transcript rendering, system prompt model tracking across switches, exported session token/cost usage fixes, Qwen Token Plan thinking-toggle fixes, symlink/casing `AGENTS.md` deduplication, and Windows/stdio MCP server shutdown fixes.
- Updated Pi 1.10.0 dependency resolution checks, Codemode host admission test/benchmark harnesses, and model catalog coverage for the new Pi 1.10 models.
- Updated the pinned Slack CLI release to v4.16.0 with verified official archive digests and native platform compatibility.
