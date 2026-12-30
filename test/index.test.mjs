import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { applyPluginRelease, compareSemver } from '../scripts/update-index.mjs';
import { validateMarketIndexObject, validateRepo } from '../scripts/validate-index.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const SVG_DATA = `data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"></svg>').toString('base64')}`;

test('validateRepo passes on committed index.json and updates/*.json', () => {
  const res = validateRepo();
  assert.equal(res.ok, true);
  assert.ok(res.plugins >= 3, 'Index must contain all 3 catwithoutear DSH plugins');
  assert.ok(res.updates >= 2, 'Updates directory must contain manifests for legacy/git plugins');
});

test('validateMarketIndexObject rejects relative icon paths (git+ index pitfall) and missing en locale', () => {
  assert.throws(
    () =>
      validateMarketIndexObject({
        format: 1,
        title: { en: 'Test' },
        plugins: [
          {
            name: 'demo',
            title: { en: 'Demo' },
            description: { en: 'Desc' },
            icon: 'icons/demo.svg',
            versions: [{ version: '1.0.0', publishTimestamp: 1790000000, source: { type: 'npm' } }],
          },
        ],
      }),
    /relative paths fail on git\+ indexes/i
  );

  assert.throws(
    () =>
      validateMarketIndexObject({
        format: 1,
        title: { zh: '缺少英文' },
        plugins: [],
      }),
    /title\.en is mandatory/i
  );

  assert.throws(
    () =>
      validateMarketIndexObject({
        format: 1,
        title: { en: 'Test' },
        plugins: [
          {
            name: 'demo',
            title: { en: 'Demo' },
            description: { en: 'Desc' },
            icon: SVG_DATA,
            versions: [
              {
                version: '1.0.0',
                publishTimestamp: 1790000000,
                source: { type: 'tarball', url: 'https://example.com/a.tgz' },
              },
            ],
          },
        ],
      }),
    /must be 'npm' or 'git'/i
  );
});

test('applyPluginRelease supports mixed npm + git sources, SemVer sorting, and idempotent upserts', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-plugins-test-'));
  try {
    applyPluginRelease(tmpDir, {
      name: 'dsh-redmine',
      version: '0.1.7',
      sourceType: 'git',
      commit: 'a'.repeat(40),
      publishTimestamp: 1797920808,
      title: { en: 'Redmine', zh: 'Redmine 工作台' },
      description: { en: 'Desc', zh: '描述' },
      icon: SVG_DATA,
      repository: { url: 'https://github.com/catwithoutear/dsh-redmine' },
      engines: { dsh: '>=0.3.0-rc.1 <0.3.1-0' },
      notes: 'v0.1.7 notes',
    });

    applyPluginRelease(tmpDir, {
      name: 'dsh-redmine',
      version: '0.1.8',
      sourceType: 'git',
      commit: 'b'.repeat(40),
      publishTimestamp: 1797930000,
      repository: { url: 'https://github.com/catwithoutear/dsh-redmine' },
      engines: { dsh: '>=0.3.0-rc.1 <0.3.1-0' },
      notes: 'v0.1.8 notes',
    });

    applyPluginRelease(tmpDir, {
      name: '@catwithoutear/dsh-prompt-assist',
      version: '1.4.0',
      sourceType: 'npm',
      publishTimestamp: 1797227714,
      title: { en: 'Prompt Preview', zh: '提示词预览' },
      description: { en: 'Prompt assist', zh: '提示词辅助' },
      icon: SVG_DATA,
      repository: { url: 'https://github.com/catwithoutear/dsh-prompt-assist' },
      engines: { dsh: '>=0.3.0-rc.1 <0.3.1-0' },
    });

    const check = validateRepo(tmpDir);
    assert.equal(check.plugins, 2);
    assert.equal(check.updates, 1);

    const idx = JSON.parse(fs.readFileSync(path.join(tmpDir, 'index.json'), 'utf8'));
    const redmine = idx.plugins.find((p) => p.name === 'dsh-redmine');
    assert.deepEqual(
      redmine.versions.map((v) => v.version),
      ['0.1.8', '0.1.7']
    );
    assert.equal(compareSemver('0.1.8', '0.1.8-rc.1') > 0, true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

function writeJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}

test('validateRepo accepts pure-npm index.json with frozen legacy updates/*.json and rejects stale/invalid manifests', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-plugins-legacy-updates-'));
  try {
    const pureNpmIndex = {
      format: 1,
      title: { en: 'catwithoutear DSH Plugins', zh: 'catwithoutear 的 DSH 插件' },
      plugins: [
        {
          name: '@catwithoutear/dsh-redmine',
          title: { en: 'Redmine Workbench' },
          description: { en: 'Redmine plugin' },
          icon: SVG_DATA,
          homepage: 'https://github.com/catwithoutear/dsh-plugins/tree/main/plugins/dsh-redmine#readme',
          repository: { url: 'https://github.com/catwithoutear/dsh-plugins' },
          versions: [
            {
              version: '0.3.0',
              publishTimestamp: 1798500000,
              engines: { dsh: '>=0.3.0-rc.1 <0.4.1-0' },
              source: { type: 'npm' },
            },
          ],
        },
        {
          name: '@catwithoutear/dsh-keystone',
          title: { en: 'DSH Keystone' },
          description: { en: 'Keystone plugin' },
          icon: SVG_DATA,
          homepage: 'https://github.com/catwithoutear/dsh-plugins/tree/main/plugins/dsh-keystone#readme',
          repository: { url: 'https://github.com/catwithoutear/dsh-plugins' },
          versions: [
            {
              version: '0.11.0',
              publishTimestamp: 1798500000,
              engines: { dsh: '>=0.2.2-alpha.2 <0.4.1-0' },
              source: { type: 'npm' },
            },
          ],
        },
        {
          name: '@catwithoutear/dsh-prompt-assist',
          title: { en: 'Prompt Preview & History' },
          description: { en: 'Prompt assist' },
          icon: SVG_DATA,
          homepage: 'https://github.com/catwithoutear/dsh-plugins/tree/main/plugins/dsh-prompt-assist#readme',
          repository: { url: 'https://github.com/catwithoutear/dsh-plugins' },
          versions: [
            {
              version: '1.4.2',
              publishTimestamp: 1798500000,
              engines: { dsh: '>=0.3.0-rc.1 <0.4.1-0' },
              source: { type: 'npm' },
            },
          ],
        },
      ],
    };

    const redmineLegacy = {
      schema: 1,
      name: 'dsh-redmine',
      version: '0.2.8',
      tag: 'v0.2.8',
      commit: '6de6c269ebd20da5b231a7f643e9b9570461efa3',
      path: '',
      engines: { dsh: '>=0.3.0-rc.1 <0.3.1-0' },
      repository: 'https://github.com/catwithoutear/dsh-redmine',
      publishedAt: '2026-12-25T03:13:07.000Z',
      notes: 'Frozen legacy release v0.2.8',
    };

    const keystoneLegacy = {
      schema: 1,
      name: 'dsh-keystone',
      version: '0.10.7',
      tag: 'v0.10.7',
      commit: 'c3ccd96995bbbd7d27c0f2cbaa39020bf5633549',
      path: '',
      engines: { dsh: '>=0.2.2-alpha.2 <0.3.1-0' },
      repository: 'https://github.com/catwithoutear/dsh-keystone',
      publishedAt: '2026-12-14T05:51:36.000Z',
      notes: 'Frozen legacy release v0.10.7',
    };

    writeJson(path.join(tmpDir, 'index.json'), pureNpmIndex);
    writeJson(path.join(tmpDir, 'updates', 'dsh-redmine.json'), redmineLegacy);
    writeJson(path.join(tmpDir, 'updates', 'dsh-keystone.json'), keystoneLegacy);

    const okRes = validateRepo(tmpDir);
    assert.deepEqual(okRes, { ok: true, plugins: 3, updates: 2 });

    // Equal version between npm index.json (0.2.8) and legacy updates/*.json (0.2.8) is also valid
    const equalIndex = structuredClone(pureNpmIndex);
    equalIndex.plugins[0].versions[0].version = '0.2.8';
    writeJson(path.join(tmpDir, 'index.json'), equalIndex);
    assert.equal(validateRepo(tmpDir).ok, true);

    // Reject legacy manifest newer than index.json latest
    writeJson(path.join(tmpDir, 'updates', 'dsh-redmine.json'), {
      ...redmineLegacy,
      version: '0.2.9',
      tag: 'v0.2.9',
    });
    assert.throws(() => validateRepo(tmpDir), /must not exceed index\.json latest/i);

    // Reject invalid SHA in legacy manifest
    writeJson(path.join(tmpDir, 'updates', 'dsh-redmine.json'), {
      ...redmineLegacy,
      commit: 'not-a-40-char-sha',
    });
    assert.throws(() => validateRepo(tmpDir), /40-char lowercase SHA/i);

    // Reject non-HTTPS repository URL in legacy manifest
    writeJson(path.join(tmpDir, 'updates', 'dsh-redmine.json'), {
      ...redmineLegacy,
      repository: 'http://github.com/catwithoutear/dsh-redmine',
    });
    assert.throws(() => validateRepo(tmpDir), /https: protocol/i);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('applyPluginRelease migrates unscoped git entries to scoped npm in-place without overwriting frozen updates', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-plugins-migrate-'));
  try {
    applyPluginRelease(tmpDir, {
      name: 'dsh-redmine',
      version: '0.2.8',
      sourceType: 'git',
      commit: 'a'.repeat(40),
      publishTimestamp: 1798168387,
      title: { en: 'Redmine Workbench', zh: 'Redmine 工作台' },
      description: { en: 'Redmine desc' },
      icon: SVG_DATA,
      repository: { url: 'https://github.com/catwithoutear/dsh-redmine' },
      engines: { dsh: '>=0.3.0-rc.1 <0.3.1-0' },
      notes: 'Frozen v0.2.8 notes',
    });

    applyPluginRelease(tmpDir, {
      name: 'dsh-keystone',
      version: '0.10.7',
      sourceType: 'git',
      commit: 'b'.repeat(40),
      publishTimestamp: 1797227496,
      title: { en: 'DSH Keystone' },
      description: { en: 'Keystone desc' },
      icon: SVG_DATA,
      repository: { url: 'https://github.com/catwithoutear/dsh-keystone' },
      engines: { dsh: '>=0.2.2-alpha.2 <0.3.1-0' },
      notes: 'Frozen v0.10.7 notes',
    });

    const redmineManifestPath = path.join(tmpDir, 'updates', 'dsh-redmine.json');
    const keystoneManifestPath = path.join(tmpDir, 'updates', 'dsh-keystone.json');
    const redmineManifestBefore = fs.readFileSync(redmineManifestPath, 'utf8');
    const keystoneManifestBefore = fs.readFileSync(keystoneManifestPath, 'utf8');

    const redmineNpmRes = applyPluginRelease(tmpDir, {
      name: '@catwithoutear/dsh-redmine',
      version: '0.3.0',
      sourceType: 'npm',
      publishTimestamp: 1798500000,
      homepage: 'https://github.com/catwithoutear/dsh-plugins/tree/main/plugins/dsh-redmine#readme',
      repository: { url: 'https://github.com/catwithoutear/dsh-plugins' },
      engines: { dsh: '>=0.3.0-rc.1 <0.4.1-0' },
    });

    const keystoneNpmRes = applyPluginRelease(tmpDir, {
      name: '@catwithoutear/dsh-keystone',
      version: '0.11.0',
      sourceType: 'npm',
      publishTimestamp: 1798500100,
      homepage: 'https://github.com/catwithoutear/dsh-plugins/tree/main/plugins/dsh-keystone#readme',
      repository: { url: 'https://github.com/catwithoutear/dsh-plugins' },
      engines: { dsh: '>=0.2.2-alpha.2 <0.4.1-0' },
    });

    assert.equal(redmineNpmRes.manifestPath, null);
    assert.equal(keystoneNpmRes.manifestPath, null);
    assert.equal(fs.readFileSync(redmineManifestPath, 'utf8'), redmineManifestBefore);
    assert.equal(fs.readFileSync(keystoneManifestPath, 'utf8'), keystoneManifestBefore);

    const idx = JSON.parse(fs.readFileSync(path.join(tmpDir, 'index.json'), 'utf8'));
    assert.equal(idx.plugins.length, 2, 'In-place migration must produce zero duplicate entries');
    assert.deepEqual(
      idx.plugins.map((p) => p.name),
      ['@catwithoutear/dsh-redmine', '@catwithoutear/dsh-keystone']
    );

    const redmine = idx.plugins[0];
    assert.deepEqual(
      redmine.versions.map((v) => v.version),
      ['0.3.0', '0.2.8']
    );
    assert.equal(redmine.versions[0].source.type, 'npm');
    assert.equal(redmine.versions[1].source.type, 'git');

    const keystone = idx.plugins[1];
    assert.deepEqual(
      keystone.versions.map((v) => v.version),
      ['0.11.0', '0.10.7']
    );
    assert.equal(keystone.versions[0].source.type, 'npm');

    assert.deepEqual(validateRepo(tmpDir), { ok: true, plugins: 2, updates: 2 });
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('sync-from-local.mjs resolves --plugin <slug> and prefers <slug>@v<version> tags over v<version> and HEAD', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-plugins-sync-local-'));
  try {
    const scriptsDir = path.join(tmpDir, 'scripts');
    fs.mkdirSync(scriptsDir, { recursive: true });
    for (const file of ['validate-index.mjs', 'update-index.mjs', 'sync-from-local.mjs']) {
      fs.copyFileSync(path.join(REPO_ROOT, 'scripts', file), path.join(scriptsDir, file));
    }

    const pluginDir = path.join(tmpDir, 'plugins', 'dsh-redmine');
    fs.mkdirSync(path.join(pluginDir, 'locale'), { recursive: true });
    writeJson(path.join(pluginDir, 'package.json'), {
      name: '@catwithoutear/dsh-redmine',
      version: '0.3.0',
      description: 'Redmine plugin',
      homepage: 'https://github.com/catwithoutear/dsh-plugins/tree/main/plugins/dsh-redmine#readme',
      repository: {
        type: 'git',
        url: 'git+https://github.com/catwithoutear/dsh-plugins.git',
        directory: 'plugins/dsh-redmine',
      },
      engines: { dsh: '>=0.3.0-rc.1 <0.4.1-0' },
    });
    writeJson(path.join(pluginDir, 'locale', 'en.json'), {
      meta: { title: 'Redmine Workbench', description: 'Redmine EN desc' },
    });
    writeJson(path.join(pluginDir, 'locale', 'zh.json'), {
      meta: { title: 'Redmine 工作台', description: 'Redmine 中文描述' },
    });
    fs.writeFileSync(
      path.join(pluginDir, 'icon.svg'),
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"></svg>\n',
      'utf8'
    );

    const gitEnv = (unixSec) => ({
      ...process.env,
      GIT_AUTHOR_NAME: 'Test Bot',
      GIT_AUTHOR_EMAIL: 'test@example.com',
      GIT_COMMITTER_NAME: 'Test Bot',
      GIT_COMMITTER_EMAIL: 'test@example.com',
      GIT_AUTHOR_DATE: `${unixSec} +0000`,
      GIT_COMMITTER_DATE: `${unixSec} +0000`,
    });
    const runGit = (args, unixSec) =>
      execFileSync('git', ['-C', pluginDir, ...args], {
        encoding: 'utf8',
        env: unixSec ? gitEnv(unixSec) : process.env,
      }).trim();

    runGit(['-c', 'init.defaultBranch=main', 'init']);
    runGit(['add', '.']);
    runGit(['commit', '-m', 'legacy tag commit'], 1798000100);
    runGit(['tag', '-a', 'v0.3.0', '-m', 'Legacy v0.3.0 notes'], 1798000100);

    fs.writeFileSync(path.join(pluginDir, 'marker.txt'), 'monorepo-tag\n', 'utf8');
    runGit(['add', 'marker.txt']);
    runGit(['commit', '-m', 'monorepo tag commit'], 1798000200);
    const monorepoTagCommit = runGit(['rev-parse', 'HEAD']).toLowerCase();
    runGit(['tag', '-a', 'dsh-redmine@v0.3.0', '-m', 'Preferred monorepo tag notes'], 1798000200);

    fs.writeFileSync(path.join(pluginDir, 'marker.txt'), 'untagged-head\n', 'utf8');
    runGit(['add', 'marker.txt']);
    runGit(['commit', '-m', 'untagged HEAD commit'], 1798000300);

    // 1. npm sync resolves --plugin dsh-redmine and uses dsh-redmine@v0.3.0 timestamp (1798000200)
    execFileSync(
      process.execPath,
      [path.join(scriptsDir, 'sync-from-local.mjs'), '--plugin', 'dsh-redmine', '--source', 'npm'],
      { cwd: tmpDir, encoding: 'utf8' }
    );

    const idx = JSON.parse(fs.readFileSync(path.join(tmpDir, 'index.json'), 'utf8'));
    assert.equal(idx.plugins.length, 1);
    assert.equal(idx.plugins[0].name, '@catwithoutear/dsh-redmine');
    assert.equal(idx.plugins[0].versions[0].publishTimestamp, 1798000200);
    assert.equal(idx.plugins[0].versions[0].source.type, 'npm');

    // 2. git sync also resolves dsh-redmine@v0.3.0 commit, tag, and tag annotation over v0.3.0 / HEAD
    execFileSync(
      process.execPath,
      [path.join(scriptsDir, 'sync-from-local.mjs'), '--plugin', 'dsh-redmine', '--source', 'git'],
      { cwd: tmpDir, encoding: 'utf8' }
    );

    const manifest = JSON.parse(fs.readFileSync(path.join(tmpDir, 'updates', 'dsh-redmine.json'), 'utf8'));
    assert.equal(manifest.tag, 'dsh-redmine@v0.3.0');
    assert.equal(manifest.commit, monorepoTagCommit);
    assert.equal(manifest.path, 'plugins/dsh-redmine');
    assert.equal(manifest.notes, 'Preferred monorepo tag notes');

    // 3. Removing <slug>@v<version> falls back to v<version> over HEAD
    runGit(['tag', '-d', 'dsh-redmine@v0.3.0']);
    execFileSync(
      process.execPath,
      [path.join(scriptsDir, 'sync-from-local.mjs'), '--plugin', 'dsh-redmine', '--source', 'npm'],
      { cwd: tmpDir, encoding: 'utf8' }
    );
    const idxFallback = JSON.parse(fs.readFileSync(path.join(tmpDir, 'index.json'), 'utf8'));
    assert.equal(idxFallback.plugins[0].versions[0].publishTimestamp, 1798000100);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
