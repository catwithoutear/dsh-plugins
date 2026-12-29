---
name: dsh-plugin-qa
description: 在 Linux X11 下对 DSH Desktop 插件执行端到端双隔离验收、CDP DOM/Console 故障排查与视觉回归时使用。
---

# DSH Desktop 插件测试路由规范

> 源码真相源位于 `catwithoutear/dsh-plugins` 仓库的 `tools/dsh-desktop-qa` 与 `skills/dsh-plugin-qa/SKILL.md`，可通过 `node scripts/install-qa-tooling.mjs` 同步链接到 `~/.local/bin/dsh-desktop-qa` 与 `~/.agents/skills/dsh-plugin-qa`。

## 1. 强制分层路由（由低成本到高成本）

1. **L1 源码与合同门禁**：先在仓库运行静态检查、单元测试与打包预检（如 `npm run check`、`npm test`、`npm pack --dry-run --ignore-scripts`）。
2. **L2 隔离 Web 回归**：纯前端布局与常规交互优先运行仓库自带的无头 Web 测试（如 `npm run test:e2e` 或隔离 `DSH_HOME` 下的 `dsh --profile web`）。
3. **L3 隔离 Desktop Electron 验收**：需要验证真实 Desktop ASAR 宿主、插件实装、时序过场/动态交互、白屏/点击无响应排查或桌面发版门禁时：
   - **打包**：`npm pack --ignore-scripts --pack-destination /tmp/dsh-plugin-qa` 生成待测 `.tgz`（客户端有构建步骤的必须先 build）。
   - **安装到隔离环境**（必须使用 `$PATH` 裸命令 `dsh-desktop-qa`，勿带 `~/.local/bin/` 隐藏目录前缀；Antigravity `Command Allowlist` 需包含 `dsh-desktop-qa` 与 `dsh-desktop-qa install` 或 `regex:dsh-desktop-qa.*`）：`dsh-desktop-qa install /tmp/dsh-plugin-qa/<plugin>.tgz`（自动冷初始化隔离 `profiles/desktop`，切勿修改 `~/.dsh`）。
   - **执行方式（防跨步进程回收）**：Antigravity 的普通 `run_command`（`IsDaemon=false`）在单步命令退出时会自动回收该步派生的后台子进程（`Xvfb` / `Electron` / `ffmpeg`）。因此：
     - **自动化回归（推荐）**：在同一条 `run_command` 脚本内串联 `dsh-desktop-qa install ...` → `dsh-desktop-qa up --record ...` → `agent-browser --session dsh-qa ...` 交互与截图 → `dsh-desktop-qa down`（如需连带清空 `/tmp/dsh-plugin-qa` 再用 `clean`）；
     - **多步交互式调试**：若需跨多轮工具调用保持隐藏桌面存活，启动步骤必须以驻留进程 + `IsDaemon: true` 方式运行。
   - **拉起隐藏桌面**：
     - 常规静态/功能检查：`dsh-desktop-qa up`（原生 `Xvfb -displayfd` `1280×820` 无黑边，默认 CDP 端口 `19222`，自动等待前端插件加载与默认会话树就绪）。
     - 涉及冷启动过场、连续交互、弹窗/抽屉/主题切换动画或疑难排查：`dsh-desktop-qa up --record /tmp/dsh-plugin-qa/qa-run.mp4`（或运行中随时 `dsh-desktop-qa record-start` / `dsh-desktop-qa record-stop`；注意：不要在 Electron CDP 会话上调用 `agent-browser record`，后者会新建脱离 Electron preload 的空白 Context）。
   - **语义交互与诊断**（`agent-browser --session dsh-qa`）：
     - `agent-browser --session dsh-qa snapshot -i` 获取语义 `@ref` 引用并驱动 `click / fill / drag / mouse / press`；
     - `agent-browser --session dsh-qa set media light|dark` 验证亮/暗双主题；
     - `agent-browser --session dsh-qa errors` 与 `console` 采集渲染器异常堆栈，同步核查 `/tmp/dsh-plugin-qa/desktop.log` 宿主日志。

## 2. 「录屏 + 关键态无损 PNG」双证据分工

- **Xvfb `x11grab` 录屏（抓过程病）**：用于检查冷启动过场闪烁/白闪、布局跳动（CLS）、SVG 拖拽跟手性、`Escape` 叠层退场以及自动化失败前 5 秒回溯。使用 `read_file` 的 `VideoOptions` 按需抽帧审阅。
- **无损 PNG 截图（抓像素病）**：关键终态（亮/暗首屏、核心弹窗/图谱展开态）仍须执行 `agent-browser --session dsh-qa screenshot <path.png>` 并用 `read_file` 原图审阅 `1px` 边框/焦点环、低对比度辅助文字与细微溢出（`docOverflow === 0`）。

## 3. 红线与收尾要求

- **严禁触碰日常环境**：禁止不经 `dsh-desktop-qa` 直接运行 `deepseek-harness`，禁止向 `~/.dsh` 安装测试包，禁止运行 `pkill deepseek-harness`。
- **禁止硬编码 sleep 盲猜渲染**：优先用 `agent-browser wait <selector|--text|--fn>` 等待确定性 DOM 状态。
- **收尾清理**：验收结束且不再继续调试时，必须执行 `dsh-desktop-qa down`（会自动先发 `SIGINT` 安全封包进行中的录屏，再依次关闭 Electron 与 Xvfb，确保 `/tmp/.X*-lock` 零残留且保留 `/tmp/dsh-plugin-qa/*.tgz`）；仅在确认不再需要 `/tmp/dsh-plugin-qa` 内的待测归档时执行 `dsh-desktop-qa clean`。
