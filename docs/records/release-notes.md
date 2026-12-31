# Artemis v2.0.22

## 中文

- 将内置 Pi 引擎（`pi-ai`、`pi-coding-agent`）升级至 1.12.0，同步刷新 14 家服务商的内置模型目录（包括在 GitHub Copilot、Amazon Bedrock、Cloudflare AI Gateway、Radius 与 OpenRouter 上架 Claude Opus 5.6 / Sonnet 5.6，新增 Kimi K3.2 Flash、Qwen4 35B-A3B、GLM-5.4、Hy4.1 Flash 与 SubQ Savant 1.4 / 1.5，将 Gemini 4 Argon / Carbon 最大输出提升至 65K，并更新多家模型上下文与定价），优化 Google AI Ultra 过期重登提示文案，并将 `semver` 升级至 7.8.6 以修复 `GHSA-rfgr-cjwv-66j6`。
- 改进桌面端服务商设备码登录流程，在服务商提供合法 HTTP(S) `verificationUriComplete` 时优先生成预填验证码的直达链接，并在缺失或非法时安全回退至 `verificationUri`；同时将桌面端及生产依赖中的 `semver` 统一升级至 7.8.6，并将 `tar`、`ws` 与 `js-yaml` 升级至 `8.2.3`、`8.23.4` 与 `4.3.3` 以清除高危安全告警。

## English

- Upgraded the bundled Pi runtime (`pi-ai`, `pi-coding-agent`) to 1.12.0, refreshing built-in model catalogs across 14 providers (adding Claude Opus 5.6 and Sonnet 5.6 on GitHub Copilot, Amazon Bedrock, Cloudflare AI Gateway, Radius, and OpenRouter; adding Kimi K3.2 Flash, Qwen4 35B-A3B, GLM-5.4, Hy4.1 Flash, and SubQ Savant 1.4/1.5; raising Gemini 4 Argon and Carbon max output to 65K; and updating provider pricing and context limits), replacing CLI-specific Google AI Ultra re-authentication text with desktop-friendly messaging, and updating `semver` to 7.8.6 to address `GHSA-rfgr-cjwv-66j6`.
- Updated desktop device-code OAuth login to prefer validated HTTP(S) `verificationUriComplete` URLs when provided while falling back safely to `verificationUri` and retaining the displayed user code, aligned desktop and transitive production `semver` resolutions to 7.8.6, and upgraded `tar` (8.2.3), `ws` (8.23.4), and `js-yaml` (4.3.3) to clear high-severity security advisories.
