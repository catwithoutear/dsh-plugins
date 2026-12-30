# AGENTS.md

## 项目概述

`catwithoutear/dsh-plugins`（根包名 `catwithoutear-dsh-plugins-index`，**公开 Monorepo**，根包 `"private": true` 仅作仓库编排与索引，不发布到 npm）是 `catwithoutear` 维护的 DeepSeek Harness（DSH）统一插件 Monorepo、公开 npm 分发中心与共享 Desktop QA 工具仓库，要求 Node `>= 22.0.0`，根仓库保持**零运行时依赖**（ESM，`"dependencies": {}`）。

本仓库承担四项职责：

1. **三个独立可发布的公开 npm 插件**（`plugins/*`）：
   - `plugins/dsh-redmine` → `@catwithoutear/dsh-redmine`（零运行时依赖）
   - `plugins/dsh-keystone` → `@catwithoutear/dsh-keystone`（零运行时依赖）
   - `plugins/dsh-prompt-assist` → `@catwithoutear/dsh-prompt-assist`（运行时依赖 `zod@4.4.3`）
2. **DSH 自定义插件市场索引**（`index.json`，`format: 1`）：供用户在 DSH「设置 → 插件 → 发现」中添加索引源（`https://raw.githubusercontent.com/catwithoutear/dsh-plugins/main/index.json`），统一托管 3 个公开 npm 插件的元数据与版本列表。
3. **历史兼容性冻结更新清单**（`updates/*.json`，`schema: 1`）：仅作只读历史冻结清单保留，服务迁移前旧版 Git 安装（`dsh-redmine <= 0.2.8`、`dsh-keystone <= 0.10.7`）；新版全部通过公开 npm 分发与升级。
4. **Linux X11 隔离 Desktop QA 工具链与 Skill**（`tools/dsh-desktop-qa`、`skills/dsh-plugin-qa/SKILL.md`、`scripts/install-qa-tooling.mjs`、`scripts/qa-suite.mjs`）：为各 DSH 插件提供双隔离 `Xvfb` + `DSH_HOME` + `electron-user-data` 实装验收、CDP 交互与 `ffmpeg` 录屏能力。

> **公开脱敏边界**：本仓库全量公开可见。所有源码、文档、规则与测试均必须通过 `npm run check:sanitized` 公开脱敏门禁；三个插件均通过公开 npm（`https://registry.npmjs.org`）安装分发，不需要用户本机 Git 凭据或 `~/.ssh` 密钥。

## 项目布局

```text
plugins/
  dsh-redmine/                     @catwithoutear/dsh-redmine（Cordis id: dsh-redmine）
  dsh-keystone/                    @catwithoutear/dsh-keystone（Cordis id: keystone）
  dsh-prompt-assist/               @catwithoutear/dsh-prompt-assist（Cordis id: dsh-prompt-assist）
index.json                         DSH 插件市场索引（format: 1）
updates/
  dsh-keystone.json                冻结历史兼容清单（schema: 1，v0.10.7）
  dsh-redmine.json                 冻结历史兼容清单（schema: 1，v0.2.8）
scripts/
  validate-index.mjs               离线严格校验 index.json 与 updates/*.json 及两者一致性
  update-index.mjs                 幂等写入发版 payload 到 index.json（npm 发版不写 updates/）
  sync-from-local.mjs              支持 --plugin <slug> --source npm --tag <slug>@v<ver> 的本地同步脚本
  check-sanitized.mjs              全 Monorepo 公开脱敏与外部域名扫描门禁
  sync-dsh-version.mjs             单点探测 @deepseek-ai/dsh 并审计/同步 3 个插件的 engines.dsh
  qa-suite.mjs                     编排 3 个插件的 verify、pack 与 dsh-desktop-qa 实装准备
  install-qa-tooling.mjs           将 QA 工具与 Skill 软链到 ~/.local/bin 与 ~/.agents/skills
tools/
  dsh-desktop-qa                   Linux X11 双隔离 DSH Desktop 验收与录屏驱动脚本（可执行 bash）
skills/
  dsh-plugin-qa/SKILL.md           L1/L2/L3 分层验收路由与双证据（mp4 + png）规范
test/
  index.test.mjs                   索引/更新清单 schema 校验、SemVer 排序与幂等更新单测
  dsh-desktop-qa.test.mjs          bash 语法、防自杀/防误杀调用方回归与软链安装单测
  monorepo-contracts.test.mjs      全仓脱敏、MITNC-1.1 协议与插件合同回归单测
.github/workflows/
  verify.yml                       Node 22/24 全仓 + 三插件检查/单测/pack dry-run + git diff --check
  release.yml                      标签 <slug>@v<version> 触发：校验 → OIDC npm 发布 → 同步 index.json 至 main
  dsh-upstream-sync.yml            定时/手动探测 @deepseek-ai/dsh + 三插件 dsh plugin add 冒烟测试 + PR
  update-index.yml                 仅保留手动 workflow_dispatch 兜底（共享 index-main 并发锁）
LICENSE                            统一 MITNC-1.1 协议全文
package.json                       根编排元数据、Node >=22 约束与统一验证脚本
README.md                          对外用户与维护说明
AGENTS.md                          本文件（Monorepo Agent 协作与工程不变量契约）
.gitignore                         仓库忽略规则（含 !.gitignore、!AGENTS.md、!.rules/**、!plugins/**/.rules/**）
```

## 自动化工作流与发布数据流

1. **持续验证（`.github/workflows/verify.yml`）**：在 `push`（`main`）与 `pull_request` 上以 Node `22` 与 `24` 矩阵运行：
   - 根门禁：`npm run verify`（`validate-index.mjs` + `check-sanitized.mjs` + `test/*.test.mjs`）
   - `plugins/dsh-redmine`：`npm run check:dsh && npm run check:sanitized && npm run probe:self-test && npm test && npm pack --dry-run --ignore-scripts`
   - `plugins/dsh-keystone`：`node scripts/build-client.mjs --check && node scripts/check.mjs && node --test test/*.js && npm pack --dry-run --ignore-scripts`
   - `plugins/dsh-prompt-assist`：`npm ci --include=dev && npm run build && npm run check && npm test && npm run verify:versions && npm pack --dry-run --ignore-scripts`
   - `git diff --check`
2. **统一发版（`.github/workflows/release.yml`）**：监听 `<slug>@v*` 标签（`dsh-redmine@v*`、`dsh-keystone@v*`、`dsh-prompt-assist@v*`）：
   - 权限 `contents: write` + `id-token: write`，共享 `concurrency: { group: index-main, cancel-in-progress: false }`，`actions/checkout@v4` 使用 `fetch-depth: 0`。
   - Node `24` + `npm@11` + `registry-url: 'https://registry.npmjs.org'`；解析 `<slug>` 与 `<version>` 并校验与 `plugins/<slug>/package.json` 一致，预发布版本（含 `-`）发布到 `next`，其余发布到 `latest`。
   - 运行根 `npm run verify` 与目标插件完整验证后，执行 `npm publish --access public --provenance --tag "${DIST_TAG}"`。
   - 在 detached HEAD 环境下先切回 `main`（`git fetch origin main && git checkout -B main origin/main`），调用 `node scripts/sync-from-local.mjs --plugin "${SLUG}" --source npm --tag "${GITHUB_REF_NAME}"` 更新 `index.json` 并运行 `npm run verify`，提交并推送 `main`（带冲突重试）。
3. **上游 DSH 兼容同步（`.github/workflows/dsh-upstream-sync.yml`）**：`cron: '17 */6 * * *'` 与 `workflow_dispatch`，使用 Node `24` + `pnpm/action-setup@v4`（`version: 10`）单点运行 `scripts/sync-dsh-version.mjs` 探测 `@deepseek-ai/dsh`；发现未覆盖版本时自动更新相关范围、打包 3 个插件并使用 `dsh plugin --profile web add`（不传 `package-manager-cache: false`）逐一冒烟安装，再跑通 `npm run verify:all` 后创建或更新兼容 PR。
4. **手动索引兜底（`.github/workflows/update-index.yml`）**：已移除 `repository_dispatch`，仅保留 `workflow_dispatch` 手动传入 `payload_json`，与 `release.yml` 共享 `concurrency.group: index-main`。

## 关键不变量与红线

### 1. 插件包独立性与身份边界（Self-Contained Packages）

- **禁止跨包相对路径导入**：`plugins/<slug>` 各自发布为独立 npm tarball，**严禁**在任何插件源码或运行时资产中使用 `import ... from '../../...'` 跨越插件目录边界；所有运行时文件必须包含在各自 `package.json` 的 `files` 白名单内。
- **包名变更与 Cordis / 数据边界不变**：
  - `plugins/dsh-redmine`：npm 包名 `@catwithoutear/dsh-redmine`、`window.__ModuleLoader__.load({ id: '@catwithoutear/dsh-redmine' })`，但 `cordis.patch.yml` 的 `id` 保持 `dsh-redmine`，后端服务名、路由（`/api/redmine/*`、`/redmine-workbench/`）、`<DSH_HOME>/dsh-redmine/` 存储目录与 `redmineSession` 投影全部保持不变。
  - `plugins/dsh-keystone`：npm 包名 `@catwithoutear/dsh-keystone`、`window.__ModuleLoader__.load({ id: '@catwithoutear/dsh-keystone' })`，但 `cordis.patch.yml` 的 `id` 保持 `keystone`，`keystone` 命令/工具、`<DSH_HOME>/keystone/keystone.sqlite` 与 `/api/keystone/action` 路由保持不变。
  - `plugins/dsh-prompt-assist`：npm 包名 `@catwithoutear/dsh-prompt-assist`、`cordis.patch.yml` 的 `id` 保持 `dsh-prompt-assist`、`localPromptAssist` 服务与 `sessionOverrides` 保持不变。

### 2. 统一 MITNC-1.1 开源协议合同

- 根仓库与 3 个插件全部统一使用 **MIT + No Capture License (MITNC-1.1)**（`SPDX-License-Identifier: LicenseRef-MITNC-1.1`）。
- 根 `LICENSE` 与 `plugins/{dsh-redmine,dsh-keystone,dsh-prompt-assist}/LICENSE` 均放置完整的 MITNC-1.1 原文；4 个 `package.json` 的 `"license"` 统一设为 `"SEE LICENSE IN LICENSE"`，且 3 个插件的 `files` 白名单必须包含 `"LICENSE"`。

### 3. 公开脱敏红线（`scripts/check-sanitized.mjs`）

- 本仓库为公开仓库。根 `scripts/check-sanitized.mjs`（`npm run check:sanitized`）扫描全仓公开面：`index.json`、`package.json`、`README.md`、`AGENTS.md`、`LICENSE`、`updates/**`、`scripts/**`、`tools/**`、`skills/**`、`.github/**`、`test/**` 及 `plugins/{dsh-redmine,dsh-keystone,dsh-prompt-assist}/**`（含各自的 `AGENTS.md`、`docs/`、`.rules/`、`CHANGELOG.md`）。
- 严禁写入任何真实凭据、API Key、GitHub PAT、npm Token、内部公司名/项目代号/内网域名、本机真实用户绝对路径或未入白名单的外部主机。
- 严禁在任何 URL 字段中嵌入 `username` / `password`（`scripts/validate-index.mjs` 强校验）。

### 4. 索引协议与冻结 `updates/*.json` 规则

- **索引合同（`index.json`，`format: 1`）**：由 `scripts/validate-index.mjs` 门禁：
  - `format === 1`；`title`/`description` 对象形态下 `.en` 必填非空；插件 `name` 唯一；`versions` 非空、无重复且按 SemVer 降序排列（`versions[0]` 为最新）。
  - `icon` 必须是内联 `data:image/svg+xml;base64,...`（解码 `1..32768` 字节含 `<svg`）或绝对 `https://` URL，禁止相对路径。
  - 统一 npm 分发后，`applyPluginRelease()`（`scripts/update-index.mjs`）通过 `p.name === name || slugForPackage(p.name) === slugForPackage(name)` 原地合并旧条目并保留历史版本，且当 `sourceType === 'npm'` 时**不覆写** `updates/<slug>.json`。
- **冻结历史清单（`updates/*.json`，`schema: 1`）**：
  - `updates/dsh-redmine.json`（`0.2.8`）与 `updates/dsh-keystone.json`（`0.10.7`）作为历史 Git 安装兼容清单**永久冻结**。
  - `validateRepo()` 按 `p.name === manifest.name || slugForPackage(p.name) === slug` 匹配索引插件：若 `latest.source.type === 'git'`，要求版本与 commit 严格一致；若 `latest.source.type === 'npm'`，要求 `updates/<slug>.json` 合法且 `compareSemver(latest.version, manifest.version) >= 0`。
  - `plugins/dsh-redmine/src/adapters/plugin-updater.js` 在检测到 `bundle.update === 'npm'`（或 `@catwithoutear/dsh-redmine` 非 git 安装）时短路返回 `npm-managed`，避免读取冻结在 `0.2.8` 的清单。

### 5. Desktop QA 工具链不变量（`tools/dsh-desktop-qa` & `skills/dsh-plugin-qa/SKILL.md`）

- `tools/dsh-desktop-qa` 必须保持可执行位（`0o755`）并通过 `bash -n` 语法检查（`test/dsh-desktop-qa.test.mjs`）。
- **双隔离安全阻断**：`assert_isolation()` 强制阻止 `TEST_DSH_HOME` 指向 `~/.dsh` 或其子目录、阻止 `USER_DATA_DIR` 指向 `~/.config/@deepseek-ai/dsh-desktop` 或其子目录。严禁削弱此校验，也严禁在 QA 流程中修改用户日常 `~/.dsh` 或全局执行 `pkill deepseek-harness`。
- **防自杀与防误杀调用方进程红线**：`init_ancestor_pids()` 缓存祖先 PID，`cmd_down()` 仅扫描当前 UID 拥有的 `/proc/[0-9]*`，`is_qa_pid()` 只匹配 `DSH_QA_INSTANCE=1` 或运行时隔离路径，绝不按 `$TEST_ROOT` 宽泛匹配 CLI 参数；`cmd_down()` 保留 `$TEST_ROOT/*.tgz`，仅 `cmd_clean()` 清空 `$TEST_ROOT`。
- **源码真相源**：`tools/dsh-desktop-qa` 与 `skills/dsh-plugin-qa/SKILL.md` 真相源在本仓库；通过 `scripts/install-qa-tooling.mjs` 软链到 `~/.local/bin/dsh-desktop-qa` 与 `~/.agents/skills/dsh-plugin-qa`。

### 6. 干净仓库体积与忽略边界

- 禁止将历史大体积证据目录与构建产物（`.changes/`、`dist/`、`.cache/`、`.worktree/`、`node_modules/`、`*.tgz`）导入或提交到本仓库。
- `.gitignore` 通过 `!.gitignore`、`!AGENTS.md`、`!.rules/`、`!.rules/**`、`!plugins/**/.rules/`、`!plugins/**/.rules/**` 覆盖用户全局 ignore，确保插件内策略规则可正常入库，同时保持 `.agents/` 与 `tmp/` 忽略。

## 开发、同步与验证命令

```bash
# 根仓库静态校验、全仓脱敏扫描与单测（CI 同款）
npm run validate               # node scripts/validate-index.mjs
npm run check:sanitized        # node scripts/check-sanitized.mjs
npm test                       # node --test test/*.test.mjs
npm run verify                 # validate + check:sanitized + test
git diff --check               # 检查空白与冲突标记

# 全 Monorepo 联合验证与打包（覆盖根 + 3 个插件）
npm run verify:all             # npm run verify + scripts/qa-suite.mjs --verify-only
npm run pack:all               # 将 3 个插件打包到 /tmp/dsh-plugin-qa（可用 -- --dest 指定）
npm run qa:suite               # 打包并校验 tools/dsh-desktop-qa 就绪状态（可加 -- --install）
npm run sync:dsh -- --check    # 探测 @deepseek-ai/dsh 并核对 3 个插件 engines.dsh

# QA 工具链软链检查与安装
node scripts/install-qa-tooling.mjs --dry-run
npm run qa:check
npm run qa:install

# 手工本地索引同步
node scripts/sync-from-local.mjs --plugin <slug> --source npm --tag <slug>@v<version>
node scripts/update-index.mjs --payload-file <release-payload.json>
```

**验证证据纪律**：

- 任何改动交付前必须通过 `npm run verify`、`npm run verify:all` 与 `git diff --check`。
- 涉及插件 UI、客户端或共存集成的改动，应在双隔离环境中通过 `dsh-desktop-qa`（参见 `skills/dsh-plugin-qa/SKILL.md`）做 L3 实装共存验证，并保留 `mp4` + 无损 `png` 证据。

## 仓库与外部操作硬边界

- **分支与 PR**：人工改动走特性分支 + PR 合入 `main`，由 `.github/workflows/verify.yml` 验证；`main` 自动推送仅用于 `release.yml` / `update-index.yml`。
- **外部停机门禁（External Stop-Gates）**：未经用户明确要求与人工确认，**严禁**执行 `npm publish`、修改 npmjs.com Trusted Publishing 配置、`git push`、创建/合并 PR、推送 `<slug>@v<version>` 发版标签、修改或归档上游旧仓库，也不得改动宿主机 `~/.dsh` 或 `~/.config/@deepseek-ai/dsh-desktop`。
