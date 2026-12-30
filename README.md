# DSH Plugins (`catwithoutear/dsh-plugins`)

Unified DeepSeek Harness (DSH) custom plugin market index (`format: 1`), online update manifests (`updates/*.json`, `schema: 1`), and Linux X11 isolated Desktop QA tooling for plugins maintained by `catwithoutear`.

> This repository is **public** and stores **public-safe metadata and generic tooling only** (`index.json`, inline SVG icons, release update manifests, and the Desktop QA runner/skill). Private plugin repositories (`dsh-redmine`, `dsh-keystone`) remain private and are fetched directly via your local Git/SSH credentials when installed.

## Plugins

| Plugin | Package | Source | Visibility | Update Manifest |
| :--- | :--- | :--- | :--- | :--- |
| **Redmine 工作台 / Redmine Workbench** | [`dsh-redmine`](https://github.com/catwithoutear/dsh-redmine) | `git` (`catwithoutear/dsh-redmine`) | Private code repo | [`updates/dsh-redmine.json`](updates/dsh-redmine.json) |
| **拱心石 / DSH Keystone** | [`dsh-keystone`](https://github.com/catwithoutear/dsh-keystone) | `git` (`catwithoutear/dsh-keystone`) | Private code repo | [`updates/dsh-keystone.json`](updates/dsh-keystone.json) |
| **提示词预览与历史 / Prompt Preview & History** | [`@catwithoutear/dsh-prompt-assist`](https://github.com/catwithoutear/dsh-prompt-assist) | `npm` (`registry.npmjs.org`) | Public npm package | npm registry |

See [`index.json`](index.json) for the authoritative release versions, commit SHAs, and `engines.dsh` compatibility ranges.

## Add Index in DeepSeek Harness

1. Open **Settings → Plugins** and enable **Custom plugin indexes** (experimental).
2. Open **Discover → Add index source** and paste:

   ```text
   https://raw.githubusercontent.com/catwithoutear/dsh-plugins/main/index.json
   ```

3. Browse and install plugins directly from Discover. Private Git plugins (`dsh-redmine`, `dsh-keystone`) automatically use your local Git credential helper or `~/.ssh` keys.

## Update Manifests

Git-sourced plugins also publish `schema: 1` update manifests kept in lockstep with the latest version in `index.json`:

- `dsh-redmine`: `https://raw.githubusercontent.com/catwithoutear/dsh-plugins/main/updates/dsh-redmine.json`
- `dsh-keystone`: `https://raw.githubusercontent.com/catwithoutear/dsh-plugins/main/updates/dsh-keystone.json`

## Release Sync

### Automated Sync (GitHub Actions)

Upstream plugin release workflows dispatch `repository_dispatch` (`event_type: plugin-released`) to this repository using `PLUGIN_INDEX_DISPATCH_TOKEN`. `.github/workflows/update-index.yml` runs `scripts/update-index.mjs`, validates `index.json` and `updates/*.json`, runs the test suite, and commits updates to `main`. Manual dispatch is also supported via `workflow_dispatch` with `payload_json`.

### Manual Local Fallback

When syncing from a local checkout without a dispatch token:

```bash
node scripts/sync-from-local.mjs --dir /path/to/dsh-redmine --repo https://github.com/catwithoutear/dsh-redmine --source git
node scripts/sync-from-local.mjs --dir /path/to/dsh-prompt-assist --repo https://github.com/catwithoutear/dsh-prompt-assist --source npm
```

Or apply a release payload directly:

```bash
node scripts/update-index.mjs --payload-file release-payload.json
```

## Desktop QA Tooling & Skill (`dsh-desktop-qa`)

This repository version-controls the Linux X11 isolated DSH Desktop QA runner and its companion agent skill:

- `tools/dsh-desktop-qa` — dual-isolated `Xvfb` + `DSH_HOME` + `electron-user-data` runner with CDP (`127.0.0.1:19222`) and `ffmpeg` (`x11grab`) recording.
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
index.json                         DSH custom plugin market index (format: 1)
updates/*.json                     Online update manifests for git-sourced plugins (schema: 1)
scripts/validate-index.mjs         Strict offline validator for index.json & updates/*.json
scripts/update-index.mjs           Idempotent release upserter (SemVer sort + schema validation)
scripts/sync-from-local.mjs        Local checkout sync helper
scripts/install-qa-tooling.mjs     Symlink installer for dsh-desktop-qa & dsh-plugin-qa
tools/dsh-desktop-qa               Linux X11 isolated DSH Desktop QA runner
skills/dsh-plugin-qa/SKILL.md      Companion QA routing skill
test/*.test.mjs                    node:test unit & regression suites
.github/workflows/verify.yml       CI verification workflow (validate + test on Node 22)
.github/workflows/update-index.yml Automated index/manifest update workflow
AGENTS.md                          Repository operating contract & invariants for coding agents
```

## Requirements & Local Verification

- **Runtime**: Node.js `>= 22.0.0`, zero runtime dependencies (`dependencies: {}`).
- **Checks** (also run by `.github/workflows/verify.yml` on pushes and PRs):

```bash
npm run validate
npm test
# or both together:
npm run verify
```
