# AGENTS.md

## 项目概述

`catwithoutear/dsh-plugins`（包名 `catwithoutear-dsh-plugins-index`，**公开仓库**，`private: true` 不发布到 npm）是 `catwithoutear` 维护的 DeepSeek Harness（DSH）插件分发基础设施与共享 Desktop QA 工具仓库，要求 Node `>= 22.0.0`，保持**零运行时依赖**（ESM，`"dependencies": {}`）。

本仓库承担三项职责：

1. **DSH 自定义插件市场索引**（`index.json`，`format: 1`）：供用户在 DSH「设置 → 插件 → 发现」中添加索引源（`https://raw.githubusercontent.com/catwithoutear/dsh-plugins/main/index.json`），托管 `dsh-redmine`（git）、`dsh-keystone`（git）与 `@catwithoutear/dsh-prompt-assist`（npm）的公开安全元数据与版本列表。
2. **私有 Git 插件在线更新清单**（`updates/*.json`，`schema: 1`）：供私有 git 插件内置的更新检查器获取最新版本号、tag、40 位 commit SHA、`engines.dsh` 兼容范围与发行说明。
3. **Linux X11 隔离 Desktop QA 工具链与 Skill**（`tools/dsh-desktop-qa`、`skills/dsh-plugin-qa/SKILL.md`、`scripts/install-qa-tooling.mjs`）：为各 DSH 插件提供双隔离 `Xvfb` + `DSH_HOME` + `electron-user-data` 实装验收、CDP 交互与 `ffmpeg` 录屏能力。

> **公开脱敏边界**：本仓库公开可见，仅存储脱敏后的公开元数据与通用工具。私有插件源码留在各自的私有仓库中，安装时由用户本机 Git 凭据或 `~/.ssh` 密钥直接拉取。

## 项目布局

```text
index.json                         DSH 插件市场索引（format: 1）
updates/
  dsh-keystone.json                dsh-keystone 在线更新清单（schema: 1）
  dsh-redmine.json                 dsh-redmine 在线更新清单（schema: 1）
scripts/
  validate-index.mjs               离线严格校验 index.json 与 updates/*.json 及两者一致性
  update-index.mjs                 幂等写入发版 payload 到 index.json 与 updates/<slug>.json
  sync-from-local.mjs              无 PAT 时的本地检出同步脚本
  install-qa-tooling.mjs           将 QA 工具与 Skill 软链到 ~/.local/bin 与 ~/.agents/skills
tools/
  dsh-desktop-qa                   Linux X11 双隔离 DSH Desktop 验收与录屏驱动脚本（可执行 bash）
skills/
  dsh-plugin-qa/SKILL.md           L1/L2/L3 分层验收路由与双证据（mp4 + png）规范
test/
  index.test.mjs                   索引/更新清单 schema 校验、SemVer 排序与幂等更新单测
  dsh-desktop-qa.test.mjs          bash 语法、防自杀/防误杀调用方回归与软链安装单测
.github/workflows/
  verify.yml                       push/PR 验证门禁（Node 22：`npm run validate` + `npm test`）
  update-index.yml                 监听 repository_dispatch / workflow_dispatch 自动更新索引并推送 main
package.json                       项目元数据、Node 引擎约束与脚本入口
README.md                          对外用户与维护说明
AGENTS.md                          本文件（Agent 协作与工程不变量契约）
.gitignore                         仓库忽略规则（含 !.gitignore 与 !AGENTS.md）
```

## 自动化发布联动与数据流

1. **上游触发**：上游插件仓库（`dsh-redmine`、`dsh-keystone`、`dsh-prompt-assist`）在 tag 发版 workflow 中使用 `PLUGIN_INDEX_DISPATCH_TOKEN` 向 `https://api.github.com/repos/catwithoutear/dsh-plugins/dispatches` 发送 `repository_dispatch`（`event_type: "plugin-released"`，载荷位于 `client_payload.release`）。
2. **自动合入**：`.github/workflows/update-index.yml` 支持 `repository_dispatch` 与手工 `workflow_dispatch`（`inputs.payload_json`），在并发组 `update-index-main`（`cancel-in-progress: false`）内调用 `scripts/update-index.mjs` 的 `applyPluginRelease()`，运行 `npm run validate` 与 `npm test` 后，由 `github-actions[bot]` 提交 `index.json` 和 `updates/` 并推送 `main`。
3. **载荷兼容**：`applyPluginRelease()`（`scripts/update-index.mjs:55-59`）同时兼容嵌套 `{ release: {...} }` 与扁平 release 对象；更新后立即调用 `validateMarketIndexObject()` 与 `validateUpdateManifestObject()`（`:125, :145`），未通过则拒绝落盘。
4. **本地回退同步**：未配置 PAT 或需离线补同步时，运行 `scripts/sync-from-local.mjs` 从本地插件仓库读取 `package.json`、`locale/{en,zh}.json`、`icon.svg`、tag 指向 commit/timestamp 与 tag 注释并调用 `applyPluginRelease()`。

## 关键不变量与红线

### 1. 公开脱敏红线（Public-Safe Only）

- 本仓库是**公开仓库**。严禁在 `index.json`、`updates/*.json`、`README.md`、`AGENTS.md`、测试、提交信息或 PR 说明中写入任何真实凭据、API Key、GitHub PAT、内部公司名、内网域名/地址、本机用户绝对路径（应使用 `~/` 或仓库相对路径）或私有业务敏感细节。
- 严禁在任何 URL 字段中嵌入 `username` / `password`（`scripts/validate-index.mjs:60` 强校验）。

### 2. 索引协议合同（`index.json`，`format: 1`）

由 `scripts/validate-index.mjs` 强制门禁，改动索引或脚本时必须保持对齐：

- 根节点 `format === 1`；顶层 `title` 及每个插件的 `title`、`description` 为非空字符串或 `LocalizedText` 对象，且对象形态下 `.en` 必填非空（`scripts/validate-index.mjs:23-33`）。
- 插件 `name` 全局唯一；每个插件的 `versions` 非空、无重复，且按 SemVer 降序排列（最新版本在 `versions[0]`，`scripts/update-index.mjs:117`）。
- `icon` 必须是内联 `data:image/svg+xml;base64,...`（解码后 `1..32768` 字节且包含 `<svg`）或绝对 `https://` URL；**禁止相对路径**，否则 DSH 通过 `git+https://` / `git+ssh://` 添加索引时会拒绝图标（`scripts/validate-index.mjs:35-54`）。
- `homepage`、`repository.url`、`source.url` 必须使用 `https:` 且无内嵌凭据。
- `publishTimestamp` 必须为 Unix 秒级整数（`1_000_000_000 < ts < 10_000_000_000`）；`source.type` 仅允许 `'npm'` 或 `'git'`；`git` 源必须提供 40 位小写十六进制 `commit` SHA，可选 `path` 不得以 `/` 开头或包含 `..`（`scripts/validate-index.mjs:99-123`）。

### 3. 更新清单合同（`updates/<slug>.json`，`schema: 1`）

- 仅 `sourceType === 'git'` 插件写入 `updates/<slug>.json`（`slug` 由 `slugForPackage()` 去掉 `@scope/` 并规范化生成，`scripts/update-index.mjs:48-53, 129`）；`npm` 插件不生成更新清单。
- 必填字段：`schema === 1`、`name`、`version`（有效 SemVer）、`tag`（`/^v?[0-9A-Za-z._-]+$/`）、`commit`（40 位小写 SHA）、`path`（无前导 `/` 或 `..`）、`repository`（`https:`）、`publishedAt`（有效 ISO 时间）、`notes`（字符串，写入时截断至 8000 字符，`scripts/update-index.mjs:143`）；可选 `engines.dsh` 非空字符串。
- **跨文件一致性门禁**：`validateRepo()`（`scripts/validate-index.mjs:156-172`）校验每个 `updates/*.json` 对应的插件必须存在于 `index.json`，且其 `version` 和（git 源的）`commit` 必须与 `index.json` 中对应插件的 `versions[0]` 完全一致。**严禁只改其一**，也**不得**把上游尚未打 tag 发布的 `main` 提交提前写入 `index.json` 或 `updates/*.json`。

### 4. 零运行时依赖与 Node 引擎

- `package.json` 必须保持 `"private": true`、`"type": "module"`、`"dependencies": {}` 与 `"engines": { "node": ">=22.0.0" }`。
- `scripts/` 与 `test/` 仅使用 Node 内置模块（`node:fs`、`node:path`、`node:child_process`、`node:test`、`node:assert/strict` 等），不引入第三方包。

### 5. Desktop QA 工具链不变量（`tools/dsh-desktop-qa` & `skills/dsh-plugin-qa/SKILL.md`）

- `tools/dsh-desktop-qa` 必须保持可执行位（`0o755`）并通过 `bash -n` 语法检查（`test/dsh-desktop-qa.test.mjs:18-22`）。
- **双隔离安全阻断**：`assert_isolation()`（`tools/dsh-desktop-qa:28-45`）强制阻止 `TEST_DSH_HOME` 指向 `~/.dsh` 或其子目录、阻止 `USER_DATA_DIR` 指向 `~/.config/@deepseek-ai/dsh-desktop` 或其子目录。严禁削弱此校验，也严禁在 QA 流程中修改用户日常 `~/.dsh` 或全局执行 `pkill deepseek-harness`。
- **防自杀与防误杀调用方进程红线**：
  - 启动时由 `init_ancestor_pids()`（`tools/dsh-desktop-qa:47-62`）缓存祖先 PID，`is_self_or_ancestor_pid()` 始终排除自身与祖先进程。
  - `cmd_down()` 仅扫描当前 UID 拥有的 `/proc/[0-9]*`（`[[ -O "${p}" ]]`，`:450`）；`is_qa_pid()`（`:70-87`）只匹配环境标记 `DSH_QA_INSTANCE=1` 或运行时隔离路径（`electron-user-data`、`dsh-home`、`Xauthority`），**绝不得**按 `$TEST_ROOT` 宽泛匹配普通 CLI 参数（如 `/tmp/dsh-plugin-qa/*.tgz`），以免 `down` 杀死调用 shell 或无关进程（由 `test/dsh-desktop-qa.test.mjs:24-69` 回归锁定）。
- **优雅收尾与产物保留**：`cmd_down()` 按「`ffmpeg` 发 `SIGINT` 封包 MP4 `moov` → 关闭 `agent-browser` → 终止隔离 Electron 进程组 → 停止 `Xvfb` 并清理死锁 `/tmp/.X*-lock`」顺序执行，且保留 `$TEST_ROOT/*.tgz`；仅 `cmd_clean()` 清空整个 `$TEST_ROOT`。
- **源码真相源**：`tools/dsh-desktop-qa` 与 `skills/dsh-plugin-qa/SKILL.md` 的真相源在本仓库；通过 `scripts/install-qa-tooling.mjs` 建立软链到 `~/.local/bin/dsh-desktop-qa` 与 `~/.agents/skills/dsh-plugin-qa`，不维护第二份拷贝。

## 开发、同步与验证命令

```bash
# 核心验证门禁（CI 同款）
npm run validate               # node scripts/validate-index.mjs
npm test                       # node --test test/*.test.mjs
npm run verify                 # validate + test 串联
git diff --check               # 检查空白与冲突标记

# QA 工具链软链检查与安装（默认目标 ~/.local/bin 与 ~/.agents/skills）
node scripts/install-qa-tooling.mjs --dry-run
npm run qa:check               # node scripts/install-qa-tooling.mjs --check
npm run qa:install             # node scripts/install-qa-tooling.mjs --force

# 手工本地同步（无 GitHub PAT 时的回退入口）
node scripts/sync-from-local.mjs --dir <plugin-dir> --repo https://github.com/catwithoutear/<repo> --source <git|npm>
node scripts/update-index.mjs --payload-file <release-payload.json>
```

**验证证据纪律**：

- 任何改动在提交或交付前必须通过 `npm run verify`（`validate` + `test`）与 `git diff --check`。
- 修改 `tools/dsh-desktop-qa` 逻辑时，除跑通 `test/dsh-desktop-qa.test.mjs` 回归外，涉及真实 Xvfb / Electron / CDP / `ffmpeg` 路径的改动应在隔离环境中按 `skills/dsh-plugin-qa/SKILL.md` 做实机冒烟，并如实区分自动化单元测试与本机 X11 实测范围；GitHub Actions（`verify.yml`）仅覆盖 Node 22 静态校验与单元测试，不运行真实 Desktop Electron。

## 仓库与协作纪律

- **分支与 PR**：人工改动（工具、脚本、测试、文档与规则）走特性分支 + PR 合入 `main`，由 `.github/workflows/verify.yml` 自动验证；`main` 上的直接推送仅用于 `.github/workflows/update-index.yml` 的自动发版同步。
- **Ignore 约定**：`.gitignore` 通过 `!.gitignore` 与 `!AGENTS.md` 覆盖用户全局 ignore，确保新克隆保留相同的 Agent 契约；工作区本地软链 `.agents/` 与临时目录 `tmp/` 保持忽略，不入库。
- **外部操作硬边界**：未经用户明确要求，不直接推送远程、不强推 `main`、不自动合并 PR、不修改 GitHub 仓库设置，也不改动用户宿主机 `~/.dsh`、`~/.local/bin` 或 `~/.agents/skills`（除非用户明确要求安装/更新本地链接）。
