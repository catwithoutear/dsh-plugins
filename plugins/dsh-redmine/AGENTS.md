# AGENTS.md — `@catwithoutear/dsh-redmine`

> Authoritative onboarding and operating contract for AI coding agents working in `plugins/dsh-redmine` inside `catwithoutear/dsh-plugins`.

## 1. Repository Identity & Mission

`@catwithoutear/dsh-redmine` is a **public npm (`publishConfig.access = "public"`, `license: "SEE LICENSE IN LICENSE"` / MITNC-1.1), zero-runtime-dependency full-stack plugin** for **DeepSeek Harness (`@deepseek-ai/dsh` `0.3.x` / `0.4.0-rc.1`)**, supporting generic Redmine `4.2–6.x` instances as well as customizable `schemaVersion: 2` instance Profiles.

It unifies three surfaces on top of a single server-side security and protocol guardrail layer:
1. **Standalone & Embedded Redmine Workbench (`/redmine-workbench`)**: Queue triage (`归属于我`, `多人协作`, `我关注的`, `我报告的`), detail inspection, guarded status transitions, Task Hierarchy tree (`#parent` -> sub-tasks spent/estimated roll-up), and Daily Timesheet + Period Reconciliation (`UTC+8` / configurable IANA timezone).
2. **Chat Companion Bar & Right-Sidebar Drawer (`web/views/companion-bar.js`, `src/client/right-sidebar-drawer.js`)**: Embedded context strip and lightweight issue drawer bound to `redmineSession` via `ctx.sessionProjections.register(...)`, plus official Forge GitLab MR interop.
3. **9 Conversational Agent Tools (`src/tools.js`) & Safe Context Injection (`src/context-injector.js`)**: Read-only search/MR/triage/detail inspection and guarded write tools (`confirmed === true`) with non-blocking KV-cache-friendly turn snapshots.

---

## 2. Mandatory Read-Before-Edit Routing (`.rules/`)

Before making changes, creating branches, responding to automated PR reviews, or cutting releases, **read the matching rule file in `.rules/`**:

| Task / Trigger | Mandatory Rule Document |
| :--- | :--- |
| Planning features, bug fixes, `.changes/` artifacts, or handling Codex / reviewer feedback | [`.rules/loop-contract.md`](.rules/loop-contract.md) |
| Checking working tree cleanliness, creating branches / git worktrees, or hitting human stop-gates | [`.rules/worktree-and-branching.md`](.rules/worktree-and-branching.md) |
| Bumping versions, writing PR / tag notes, packing `.tgz`, or updating `engines.dsh` | [`.rules/release-policy.md`](.rules/release-policy.md) |
| Adding modules, refactoring domain logic, or writing tests without dependency bloat | [`.rules/minimal-implementation.md`](.rules/minimal-implementation.md) |
| Touching `web/**`, `src/security.js`, `src/routes.js`, `src/adapters/**`, or UI styles/copy | [`.rules/ui-and-security-invariants.md`](.rules/ui-and-security-invariants.md) |
| Verifying full architecture, API envelopes, data models, and protocol contracts | [`docs/design-spec.md`](docs/design-spec.md) |

---

## 3. Architecture & File Ownership Map

Strict 4-layer unidirectional dependency flow (`web/` + `src/client*` -> `src/{routes,tools,projections,index}.js` -> `src/domain/*` -> `src/adapters/*`):

| Path | Layer & Responsibility | Key Invariants |
| :--- | :--- | :--- |
| `src/index.js` | Cordis plugin entry (`name: 'dsh-redmine'`, `inject = []`) | Registers `redmineSession` projection (`await ctx.sessionProjections.register(...)`), HTTP routes, static assets, context injector, and 9 agent tools |
| `src/config.js` | Runtime config v2 & credential loader | Priority: `ctx.credentials` -> `ctx.config` -> `credentials.resolve` -> `process.env`; enforces trailing-slash URL normalization; never serializes `apiKey` |
| `src/profile.js` | Custom Instance Profile (`schemaVersion: 2`) | Supports built-in standard Redmine fallback, `DSH_REDMINE_PROFILE_PATH` fail-closed lock, Settings JSON import/export, and two-tier anti-drift guardrails |
| `src/constants.js` | Generic status catalog & calendar helpers | Pure Gregorian date math + IANA timezone formatting; zero hardcoded instance custom field IDs or project IDs |
| `src/security.js` | Inbound & outbound security perimeter | `Host` fence + `Origin` / `Sec-Fetch-Site` or `X-DSH-Redmine-Client: 1` fail-closed CSRF gate, attachment `CSP: sandbox` + `nosniff`, Kroki Base64 SVG sanitizer |
| `src/projections.js` | DSH `0.3.x` SessionProjection manager | Binds active Redmine issue card per `sessionId` (`redmineSession`) without leaking credentials |
| `src/routes.js` | `/api/redmine/*` & `/redmine-workbench/` endpoints | Structured JSON envelopes; server-side active-version filter (`status === 'open'`) |
| `src/tools.js` | 9 DSH conversational agent tools | Write tools require explicit confirmation + fresh `expectedUpdatedOn` + Profile guardrails |
| `src/domain/guardrail-service.js` | Pure business rule engine | Container issue block, Profile-driven required-field guardrails, multi-assignee identity distinction |
| `src/domain/transition-validator.js` | Read-before-write CAS & transition matrix | Validates against Redmine `allowed_statuses` + fallback matrix; detects concurrent conflict via `updated_on` & structural fingerprint |
| `src/domain/hierarchy-aggregator.js` | Parent/sub-task roll-up builder | Bounded concurrency (`<= 4`) detail hydration (`children` + `relations`), self-hours vs aggregated total-hours roll-up |
| `src/domain/timesheet-ledger.js` | Daily timesheet & IANA date engine | Deterministic calendar arithmetic across host `TZ`; configurable daily target gap calculation |
| `src/domain/period-reconcile.js` | Read-only period timesheet reconciler | Explicit `user_id` filtering, bounded auto-pagination, CSV formula neutralization |
| `src/domain/closeout-service.js` | 2-step safe closeout orchestrator | Persistent watermark ledger (`<DSH_HOME>/dsh-redmine/closeout-ledger.json`) + double-confirmed abandon |
| `src/domain/triage-note-store.js` | Ephemeral/workspace local triage store | `lstat` + `realpath` symlink escape guard on `.changes/<id>/research.md` |
| `src/adapters/redmine-client.js` | Generic Redmine REST adapter | Relative path resolution preserving sub-URI prefixes; manual redirect handling stripping `X-Redmine-API-Key` on cross-origin hops |
| `src/adapters/plugin-updater.js` | Legacy git & npm-managed update helper | Short-circuits `npm-managed` bundles without fetching frozen legacy manifests; accepts both legacy root and monorepo manifests |
| `src/adapters/textile-macro-codec.js` | Textile / CommonMark / PlantUML codec | Safe HTML escaping + fenced/macro diagram extraction -> optional self-hosted Kroki -> `data:image/svg+xml;base64,...` `<img>` |
| `web/styles/tokens.css` | Light/Dark semantic design tokens | Single source of truth for all colors; WCAG 2.1 AA contrast (`>= 4.5:1` text, `>= 3.0:1` borders) |
| `web/core/{api-client,overlay-stack}.js` | Browser API wrapper & modal stack | Injects `X-DSH-Redmine-Client: 1` on writes; unified `Escape` top-layer-only modal/popover dismissal |
| `web/views/**` & `src/client/**` | Modular UI views & 9 DSH client slots | Zero hardcoded `#hex`/`rgb()`, custom WAI-ARIA listbox (zero native HTML select), natural plain Chinese copy |
| `scripts/probe-redmine-instance.mjs` | Auto-redacting read-only live probe | `GET`-only generic Redmine schema/capability verifier (`--self-test` offline mode, `--emit-profile`) |
| `scripts/sync-dsh-version.mjs` | Static gate & upstream DSH range tool | Verifies public npm/MITNC-1.1 invariants, UI token hygiene, `client.js` freshness, and `@deepseek-ai/dsh` semver coverage |

---

## 4. Generic Redmine Protocol Landmines (Verified)

1. **Sub-URI Prefix Preservation**: Never resolve paths starting with a leading `/` against `new URL('/issues.json', baseUrl)`—that silently drops any reverse-proxy subpath prefix and hits `404`. Always pass relative resource paths (`issues.json`) against a trailing-slash-normalized `baseUrl`.
2. **No `lock_version` in REST Payloads**: Many Redmine REST deployments omit `lock_version` on `GET /issues/:id.json`. Optimistic concurrency MUST compare `updated_on` plus the structural fingerprint (`statusId`, `assignedToId`, `doneRatio`, `fixedVersionId`, `spentHours`).
3. **Custom Field Mapping via Profile v2**: Never hardcode instance custom field IDs (`cf_<digits>`) or project IDs in source code. Match custom fields via Profile `fieldMeta[]` numeric IDs first (immune to trailing whitespace in field names) and verify name alignment via Tier-2 drift detection.
4. **Batch `include=children` Ignored**: `GET /issues.json?issue_id=a,b&include=children,relations` honors `relations` while batch endpoints often omit `children`. Always discover children via `parent_id=<rootId>` or individual `GET /issues/:id.json?include=children,relations` (`concurrency <= 4`).
5. **Version Filtering**: `GET /projects/:id/versions.json` returns all historical versions (`open`, `locked`, `closed`); filter `status === 'open'` for active target-version pickers while preserving closed versions on historical issues.
6. **Time Entries `user_id=me` Defense-in-Depth**: Send `user_id=me` (or numeric `user_id`) and keep `entry.user.id === currentUser.id` defense-in-depth filtering in `timesheet-ledger.js` and `period-reconcile.js`.

---

## 5. Mandatory Verification Commands

Every code or configuration change MUST pass all local gates before committing or opening a PR:

```bash
npm run check:dsh
npm run check:sanitized
npm run probe:self-test
npm test
npm pack --dry-run --ignore-scripts
git diff --check
```

If you touch `web/**` or `src/client*`, rebuild `client.js` (`npm run build:client`) and verify the rendered UI in a headless browser (`npm run test:e2e`, Light + Dark themes, keyboard `Escape` stack behavior, custom listbox focus, and zero console/page errors) before handing off.

---

## 6. Hard Stop-Gates (Human Confirmation Required)

- **Credentials**: Never commit, log, echo, or hardcode a real `REDMINE_API_KEY`, internal session cookie, or personal GitHub/npm token anywhere in tracked files, tests, commit messages, or PR descriptions.
- **Git & Releases**: Never force-push `main`, never auto-merge a PR without completing verification & explicit user instruction, and never push a `dsh-redmine@v*` release tag or manually publish to npm without explicit human confirmation.
- **Host Environment**: Never directly modify the user's `~/.dsh` runtime configuration or installed plugins without explicit confirmation.
