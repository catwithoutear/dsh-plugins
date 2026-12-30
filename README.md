# DSH Plugins (`catwithoutear/dsh-plugins`)

Public Monorepo for DeepSeek Harness (DSH) plugins maintained by `catwithoutear`, uniting:

1. **Three public npm-distributed plugins** under `plugins/*` (`@catwithoutear/dsh-redmine`, `@catwithoutear/dsh-keystone`, `@catwithoutear/dsh-prompt-assist`).
2. **DSH custom plugin market index** (`index.json`, `format: 1`) and **frozen legacy update manifests** (`updates/*.json`, `schema: 1`).
3. **Monorepo verification, sanitization, upstream DSH sync, and Linux X11 isolated Desktop QA tooling** (`scripts/`, `tools/`, `skills/`).

> All source code and metadata in this repository are **public** and strictly sanitized (`npm run check:sanitized`). Every package in this monorepo is distributed via public npm (`https://registry.npmjs.org`) under the unified **MITNC-1.1** (`LicenseRef-MITNC-1.1`) license.

## Plugins

| Plugin | npm Package | Directory | Cordis ID | Distribution | License |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Redmine 工作台 / Redmine Workbench** | [`@catwithoutear/dsh-redmine`](plugins/dsh-redmine/README.md) | `plugins/dsh-redmine` | `dsh-redmine` | Public npm (`registry.npmjs.org`) | MITNC-1.1 (`SEE LICENSE IN LICENSE`) |
| **拱心石 / DSH Keystone** | [`@catwithoutear/dsh-keystone`](plugins/dsh-keystone/README.md) | `plugins/dsh-keystone` | `keystone` | Public npm (`registry.npmjs.org`) | MITNC-1.1 (`SEE LICENSE IN LICENSE`) |
| **提示词预览与历史 / Prompt Preview & History** | [`@catwithoutear/dsh-prompt-assist`](plugins/dsh-prompt-assist/README.md) | `plugins/dsh-prompt-assist` | `dsh-prompt-assist` | Public npm (`registry.npmjs.org`) | MITNC-1.1 (`SEE LICENSE IN LICENSE`) |

See [`index.json`](index.json) for published versions, timestamps, and `engines.dsh` compatibility ranges.

## Install in DeepSeek Harness

### Option A: DSH Custom Plugin Index (Discover)

1. Open **Settings → Plugins** and enable **Custom plugin indexes** (experimental).
2. Open **Discover → Add index source** and paste:

   ```text
   https://raw.githubusercontent.com/catwithoutear/dsh-plugins/main/index.json
   ```

3. Browse and install `@catwithoutear/dsh-redmine`, `@catwithoutear/dsh-keystone`, or `@catwithoutear/dsh-prompt-assist` directly from Discover. All three packages are fetched from public npm—no local Git or SSH credentials are required.

### Option B: Direct CLI Install

```bash
dsh plugin add @catwithoutear/dsh-redmine
dsh plugin add @catwithoutear/dsh-keystone
dsh plugin add @catwithoutear/dsh-prompt-assist
```

## Legacy `updates/*.json` Compatibility

`updates/dsh-redmine.json` (pinned at `0.2.8`) and `updates/dsh-keystone.json` (pinned at `0.10.7`) are **frozen legacy compatibility manifests** (`schema: 1`) retained solely for users on historical pre-migration installs (`dsh-redmine <= 0.2.8` and `dsh-keystone <= 0.10.7`).

- New npm releases (`@catwithoutear/dsh-redmine >= 0.3.0`, `@catwithoutear/dsh-keystone >= 0.11.0`) do **not** update `updates/*.json`; upgrades are handled directly through npm and DSH **Settings → Plugins**.
- Users on legacy `dsh-redmine <= 0.2.8` or `dsh-keystone <= 0.10.7` installs should reinstall once from DSH **Discover** (or run `dsh plugin add @catwithoutear/dsh-redmine` / `dsh plugin add @catwithoutear/dsh-keystone`) to switch onto the public npm channel.

## Release Workflow & Tags

Releases are triggered per plugin using `<slug>@v<version>` tags (for example: `dsh-redmine@v0.3.0`, `dsh-keystone@v0.11.0`, `dsh-prompt-assist@v1.4.2`):

- **`.github/workflows/verify.yml`**: Runs on `push` (`main`) and `pull_request` across Node `22` and `24` (`npm run verify`, full checks/tests/`npm pack --dry-run` for all three plugins, and `git diff --check`).
- **`.github/workflows/release.yml`**: Triggered by `<slug>@v*` tags; verifies tag-to-`package.json` version alignment, runs root + target plugin checks, publishes to `https://registry.npmjs.org` via npm OIDC Trusted Publishing (`--access public --provenance`), and syncs `index.json` on `main`.
- **`.github/workflows/dsh-upstream-sync.yml`**: Runs on a 6-hour schedule and `workflow_dispatch`; probes `@deepseek-ai/dsh` once via `scripts/sync-dsh-version.mjs`, smoke-installs all three packed tarballs via `dsh plugin --profile web add`, runs `npm run verify:all`, and opens/updates a compatibility PR when needed.
- **`.github/workflows/update-index.yml`**: Manual `workflow_dispatch` fallback (`payload_json`) sharing the `index-main` concurrency group with `release.yml`.

### Local Index Sync Helpers

```bash
node scripts/sync-from-local.mjs --plugin dsh-redmine --source npm --tag dsh-redmine@v0.3.0
node scripts/sync-from-local.mjs --plugin dsh-keystone --source npm --tag dsh-keystone@v0.11.0
node scripts/sync-from-local.mjs --plugin dsh-prompt-assist --source npm --tag dsh-prompt-assist@v1.4.2
# or apply a release payload JSON directly:
node scripts/update-index.mjs --payload-file release-payload.json
```

## Development, Verification & Desktop QA

Requires **Node.js `>= 22.0.0`**. The root package has zero runtime dependencies (`dependencies: {}`).

```bash
# Root validation, public sanitization audit, and unit tests
npm run validate
npm run check:sanitized
npm test
npm run verify                 # validate + check:sanitized + test

# Full monorepo verification (root + all 3 plugins checks/tests/pack dry-run)
npm run verify:all

# Pack all 3 plugins into /tmp/dsh-plugin-qa (or custom --dest)
npm run pack:all
npm run qa:suite               # pack + check tools/dsh-desktop-qa readiness

# Audit or update engines.dsh compatibility against @deepseek-ai/dsh
npm run sync:dsh -- --check
```

### Desktop QA Tooling & Skill (`dsh-desktop-qa`)

This repository is the source of truth for the Linux X11 dual-isolated DSH Desktop QA runner and its companion skill:

- `tools/dsh-desktop-qa` — isolated `Xvfb` + `DSH_HOME` + `electron-user-data` runner with CDP (`127.0.0.1:19222`) and `ffmpeg` (`x11grab`) recording.
  - Subcommands: `install <tgz...>`, `up [--record [path.mp4]]`, `record-start [path.mp4]`, `record-stop`, `enter`, `status`, `down`, `clean`.
  - Key env overrides: `DSH_APP_DIR`, `DSH_QA_ROOT` (default `/tmp/dsh-plugin-qa`), `DSH_CDP_PORT` (default `19222`), `DSH_AB_SESSION` (default `dsh-qa`), `DSH_XVFB_RES` (default `1280x820`), `DSH_RECORD_FPS` (default `15`).
- `skills/dsh-plugin-qa/SKILL.md` — L1/L2/L3 verification routing and dual-evidence (`mp4` + lossless `png`) checklist.

Link both into `~/.local/bin/dsh-desktop-qa` and `~/.agents/skills/dsh-plugin-qa`:

```bash
node scripts/install-qa-tooling.mjs --dry-run
npm run qa:install
npm run qa:check
```

## Repository Structure

```text
plugins/
  dsh-redmine/                     @catwithoutear/dsh-redmine plugin package
  dsh-keystone/                    @catwithoutear/dsh-keystone plugin package
  dsh-prompt-assist/               @catwithoutear/dsh-prompt-assist plugin package
index.json                         DSH custom plugin market index (format: 1)
updates/*.json                     Frozen legacy compatibility manifests (schema: 1)
scripts/validate-index.mjs         Strict offline validator for index.json & updates/*.json
scripts/update-index.mjs           Idempotent index/manifest upserter
scripts/sync-from-local.mjs        Local monorepo/checkout sync helper
scripts/check-sanitized.mjs        Monorepo-wide public sanitization & host allowlist gate
scripts/sync-dsh-version.mjs       Single-point @deepseek-ai/dsh compatibility probe & updater
scripts/qa-suite.mjs               Multi-plugin verify/pack/QA orchestrator
scripts/install-qa-tooling.mjs     Symlink installer for dsh-desktop-qa & dsh-plugin-qa
tools/dsh-desktop-qa               Linux X11 isolated DSH Desktop QA runner
skills/dsh-plugin-qa/SKILL.md      Companion QA routing skill
test/*.test.mjs                    Root node:test unit & contract suites
.github/workflows/                 verify.yml, release.yml, dsh-upstream-sync.yml, update-index.yml
LICENSE                            Unified MITNC-1.1 license text
AGENTS.md                          Monorepo operating contract & invariants for coding agents
```

## License

Root repository and all three plugins (`@catwithoutear/dsh-redmine`, `@catwithoutear/dsh-keystone`, `@catwithoutear/dsh-prompt-assist`) are licensed under the **MIT + No Capture License (MITNC-1.1)** (`SPDX-License-Identifier: LicenseRef-MITNC-1.1`, `"license": "SEE LICENSE IN LICENSE"`). See [`LICENSE`](LICENSE) and each plugin's `LICENSE` file for full terms.
