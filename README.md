# DSH Plugins Index (`catwithoutear/dsh-plugins`)

Unified DeepSeek Harness (DSH) custom plugin market index (`format: 1`) and online update manifests (`updates/*.json`) for plugins maintained by `catwithoutear`.

> This repository stores **public-safe metadata only** (`index.json`, inline SVG icons, and release update manifests). Private plugin repositories (`dsh-redmine`, `dsh-keystone`) stay private and are fetched directly via your local Git/SSH credentials when installed.

## Plugins

| Plugin | Package | Source | Visibility |
| :--- | :--- | :--- | :--- |
| **Redmine 工作台 / Redmine Workbench** | `dsh-redmine` | `git` (`catwithoutear/dsh-redmine`) | Private code repo |
| **拱心石 / DSH Keystone** | `dsh-keystone` | `git` (`catwithoutear/dsh-keystone`) | Private code repo |
| **提示词预览与历史 / Prompt Preview & History** | `@catwithoutear/dsh-prompt-assist` | `npm` (`registry.npmjs.org`) | Public npm package |

## Add Index in DeepSeek Harness

1. Open **Settings → Plugins** and enable **Custom plugin indexes** (experimental).
2. Open **Discover → Add index source** and paste:

   ```text
   https://raw.githubusercontent.com/catwithoutear/dsh-plugins/main/index.json
   ```

3. Browse and install plugins directly from Discover. Private Git plugins (`dsh-redmine`, `dsh-keystone`) automatically use your local Git credential helper or `~/.ssh` keys.

## Update Manifests

- `dsh-redmine`: `https://raw.githubusercontent.com/catwithoutear/dsh-plugins/main/updates/dsh-redmine.json`
- `dsh-keystone`: `https://raw.githubusercontent.com/catwithoutear/dsh-plugins/main/updates/dsh-keystone.json`

## Local Verification

```bash
npm run validate
npm test
```
