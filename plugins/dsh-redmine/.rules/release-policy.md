# `.rules/release-policy.md` — Public npm Release (`MITNC-1.1`) & Upstream DSH Sync Policy

## 1. Public npm Distribution Invariant

`@catwithoutear/dsh-redmine` lives in the `catwithoutear/dsh-plugins` monorepo (`plugins/dsh-redmine`) and is distributed as a public npm package under the **MIT + No Capture License (`MITNC-1.1`)**:

- `package.json` MUST set `"name": "@catwithoutear/dsh-redmine"`, `"license": "SEE LICENSE IN LICENSE"`, `"publishConfig": { "access": "public", "registry": "https://registry.npmjs.org/" }`, and MUST NOT set `"private": true`.
- `LICENSE` MUST contain the full verbatim `MITNC-1.1` license text and MUST be included in `package.json` `"files"`.
- `package.json` `"dependencies"` MUST remain `{}` (zero runtime npm packages), and `"files"` MUST remain restricted to runtime essentials (`cordis.patch.yml`, `client.js`, `icon.svg`, `locale/**`, `src/**`, `web/**`, `scripts/**`, `README.md`, `CHANGELOG.md`, `LICENSE`) so packed tarballs never bundle `test/`, `docs/`, `.rules/`, or `.env*`.
- Releases are published via GitHub Actions OIDC Trusted Publishing (`release.yml` at monorepo root) on tags matching `dsh-redmine@vX.Y.Z`, which also updates the root `index.json` market catalog.

---

## 2. Mandatory PR & Annotated Release Tag Notes Format

Every release PR body and every annotated Git tag (`git tag -a dsh-redmine@vX.Y.Z`) MUST follow the structured 3-section release notes format used across `catwithoutear/dsh-plugins`:

```markdown
## New features
- Concise summary of user-facing workbench, companion bar, or agent tool capabilities added in this version.
- (Write "None." if this release contains no new features.)

## Fixed bugs
- **<Short bug title>**
  - **现象**：用户或宿主可观测到的错误表现 / 异常响应。
  - **原因**：源码层面的根因定位（具体模块、状态竞态或协议边界差异）。
  - **影响版本**：受影响的历史版本范围（例如 `v0.2.x` 或 `<= v0.2.8`），以及修复方式简述。
- (Write "None." if this release contains no bug fixes.)

## Other changes and upgrade steps
- Upstream `@deepseek-ai/dsh` compatibility range updates (`engines.dsh`), test/CI hardening, or breaking config migrations.
- Concrete upgrade command:
  `dsh plugin --profile web add @catwithoutear/dsh-redmine@X.Y.Z`
```

---

## 3. Bounded `engines.dsh` Compatibility Policy

- Never declare an open-ended upper bound like `"dsh": ">=0.3.0"` in `package.json`. Upstream `@deepseek-ai/dsh` releases evolve Cordis injection services and UI slots across minor versions.
- Always keep an explicit upper bound (e.g., `">=0.3.0-rc.1 <0.4.1-0"`).
- Bump the upper bound via `node scripts/sync-dsh-version.mjs --target <newVersion>` **only after** verifying against the target `@deepseek-ai/dsh` version in CI or locally via `dsh plugin --profile web add`.
- **CI Runner Gotcha (`@deepseek-ai/dsh-plugin-manager`)**: Any GitHub Actions job invoking `dsh plugin add` MUST run on Node `24` (`^24.22.3 || >=26.13.1`), MUST install `pnpm/action-setup@v4` (`version: 10`) beforehand (because `dsh-plugin-manager` spawns `pnpm` internally), and MUST NOT pass `package-manager-cache: false` to `actions/setup-node@v4`.

---

## 4. Pre-Release Checklist

Before tagging `dsh-redmine@vX.Y.Z` (after explicit human approval):

1. Bump `"version"` in `package.json` to `X.Y.Z` and update `CHANGELOG.md`.
2. Rebuild `client.js` if frontend files changed (`npm run build:client`).
3. Run all verification gates:
   ```bash
   npm run check:dsh
   npm run check:sanitized
   npm run probe:self-test
   npm test
   npm pack --dry-run --ignore-scripts
   git diff --check
   ```
4. Verify `npm pack --dry-run --json` includes `LICENSE` and `CHANGELOG.md` and excludes `.rules/`, `docs/`, `test/`, and `.env*`.
5. Commit, merge via PR to `main`, and push the tag `dsh-redmine@vX.Y.Z` only after human confirmation.
