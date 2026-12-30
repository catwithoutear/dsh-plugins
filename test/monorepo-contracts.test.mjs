import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { runSanitizationAudit, scanContentForViolations } from '../scripts/check-sanitized.mjs';
import {
  computeExtendedRange,
  runSyncDshVersion,
  satisfiesDshRange,
} from '../scripts/sync-dsh-version.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');

const PLUGINS = [
  {
    slug: 'dsh-redmine',
    packageName: '@catwithoutear/dsh-redmine',
    cordisId: 'dsh-redmine',
    clientRelPath: 'client.js',
    copyrightLine: 'Copyright (c) 2026 catwithoutear',
  },
  {
    slug: 'dsh-keystone',
    packageName: '@catwithoutear/dsh-keystone',
    cordisId: 'keystone',
    clientRelPath: 'client.js',
    copyrightLine: 'Copyright (c) 2026 catwithoutear',
  },
  {
    slug: 'dsh-prompt-assist',
    packageName: '@catwithoutear/dsh-prompt-assist',
    cordisId: 'dsh-prompt-assist',
    clientRelPath: 'lib/client.js',
    copyrightLine: 'Copyright (c) 2026 catwithoutear and Prompt Assist contributors',
  },
];

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function collectRuntimeCodeFiles(pluginDir) {
  const targets = ['src', 'web', 'lib', 'index.js', 'client.src.js'];
  const files = [];

  function walk(absPath) {
    if (!fs.existsSync(absPath)) return;
    const st = fs.statSync(absPath);
    if (st.isFile()) {
      if (/\.(js|mjs|cjs|ts|mts)$/.test(absPath)) {
        files.push(absPath);
      }
      return;
    }
    if (!st.isDirectory()) return;
    for (const entry of fs.readdirSync(absPath, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name === '.git') continue;
      walk(path.join(absPath, entry.name));
    }
  }

  for (const rel of targets) {
    walk(path.join(pluginDir, rel));
  }
  return files;
}

test('Root and all 3 plugins contain exact MITNC-1.1 LICENSE text', () => {
  const rootLicensePath = path.join(REPO_ROOT, 'LICENSE');
  assert.equal(fs.existsSync(rootLicensePath), true, 'Root LICENSE must exist');
  const rootLicense = fs.readFileSync(rootLicensePath, 'utf8');
  const normalizeCopyright = (text) =>
    text.replace(/^Copyright \(c\) .+$/m, 'Copyright (c) <NORMALIZED>');

  const requiredMarkers = [
    'MIT + No Capture License (MITNC-1.1)',
    'SPDX-License-Identifier: LicenseRef-MITNC-1.1',
    'Source-Available License (Not OSI Open Source)',
    '1. NOTICE, CMI, AND FLOW-DOWN.',
    '2. NO CAPTURE EXCLUSION AND RESERVATION OF RIGHTS.',
    '(a) Excluded Party.',
    '(b) Safe Harbors.',
    '(c) Excluded Uses.',
    '(d) No Pass-Through; Independent Users; Good Faith.',
    '(e) Status Flip, Exit Ramp, Termination, Severability.',
    '3. DISCLAIMER.',
  ];

  const targets = [
    { label: 'root', filePath: rootLicensePath, copyrightLine: 'Copyright (c) 2026 catwithoutear' },
    ...PLUGINS.map((p) => ({
      label: `plugins/${p.slug}`,
      filePath: path.join(REPO_ROOT, 'plugins', p.slug, 'LICENSE'),
      copyrightLine: p.copyrightLine,
    })),
  ];

  for (const target of targets) {
    assert.equal(fs.existsSync(target.filePath), true, `${target.label}/LICENSE must exist`);
    const text = fs.readFileSync(target.filePath, 'utf8');
    for (const marker of requiredMarkers) {
      assert.ok(text.includes(marker), `${target.label}/LICENSE missing "${marker}"`);
    }
    assert.ok(
      text.includes(target.copyrightLine),
      `${target.label}/LICENSE must contain "${target.copyrightLine}"`
    );
    assert.equal(
      normalizeCopyright(text),
      normalizeCopyright(rootLicense),
      `${target.label}/LICENSE body must match canonical root MITNC-1.1 text`
    );
  }
});

test('Root and all 3 plugin package.json manifests satisfy monorepo npm contracts', () => {
  const rootPkg = readJson(path.join(REPO_ROOT, 'package.json'));
  assert.equal(rootPkg.license, 'SEE LICENSE IN LICENSE');
  assert.equal(rootPkg.private, true);

  for (const plugin of PLUGINS) {
    const pkg = readJson(path.join(REPO_ROOT, 'plugins', plugin.slug, 'package.json'));
    assert.equal(pkg.name, plugin.packageName, `${plugin.slug} package name mismatch`);
    assert.equal(pkg.license, 'SEE LICENSE IN LICENSE', `${plugin.slug} must use SEE LICENSE IN LICENSE`);
    assert.notEqual(pkg.private, true, `${plugin.slug} must not set private: true`);
    assert.equal(
      pkg.publishConfig?.access,
      'public',
      `${plugin.slug} publishConfig.access must be "public"`
    );
    assert.equal(
      pkg.repository?.directory,
      `plugins/${plugin.slug}`,
      `${plugin.slug} repository.directory mismatch`
    );
    assert.ok(
      Array.isArray(pkg.files) && pkg.files.includes('LICENSE'),
      `${plugin.slug} package.json files must include "LICENSE"`
    );
  }
});

test('Cordis IDs and ModuleLoader IDs remain invariant across all 3 plugins', () => {
  for (const plugin of PLUGINS) {
    const pluginDir = path.join(REPO_ROOT, 'plugins', plugin.slug);
    const pkg = readJson(path.join(pluginDir, 'package.json'));
    assert.equal(pkg.name, plugin.packageName);

    const patchYml = fs.readFileSync(path.join(pluginDir, 'cordis.patch.yml'), 'utf8');
    const idRe = new RegExp(`\\bid:\\s*${plugin.cordisId}\\b`);
    const nameRe = new RegExp(`\\bname:\\s*['"]?${plugin.packageName.replace('/', '\\/')}['"]?`);
    assert.match(patchYml, idRe, `${plugin.slug}/cordis.patch.yml must preserve id: ${plugin.cordisId}`);
    assert.match(patchYml, nameRe, `${plugin.slug}/cordis.patch.yml must declare name: ${plugin.packageName}`);

    const clientBundle = fs.readFileSync(path.join(pluginDir, plugin.clientRelPath), 'utf8');
    assert.ok(
      clientBundle.includes(`id: '${plugin.packageName}'`) ||
        clientBundle.includes(`id: "${plugin.packageName}"`),
      `${plugin.slug}/${plugin.clientRelPath} must register ModuleLoader id ${plugin.packageName}`
    );
  }
});

test('Plugin runtime sources have zero cross-plugin relative imports', () => {
  const importRe =
    /(?:import\s+(?:[^'"]*\s+from\s+)?|export\s+[^'"]*\s+from\s+|import\s*\(|require\s*\()\s*['"](\.[^'"]+)['"]/g;

  for (const plugin of PLUGINS) {
    const pluginDir = path.join(REPO_ROOT, 'plugins', plugin.slug);
    const runtimeFiles = collectRuntimeCodeFiles(pluginDir);
    assert.ok(runtimeFiles.length > 0, `${plugin.slug} must have runtime files`);

    for (const filePath of runtimeFiles) {
      const text = fs.readFileSync(filePath, 'utf8');
      importRe.lastIndex = 0;
      let match;
      while ((match = importRe.exec(text)) !== null) {
        const spec = match[1];
        const resolved = path.resolve(path.dirname(filePath), spec);
        const relFromPlugin = path.relative(pluginDir, resolved);
        assert.equal(
          relFromPlugin.startsWith('..') || path.isAbsolute(relFromPlugin),
          false,
          `Cross-plugin/parent relative import "${spec}" in ${path.relative(REPO_ROOT, filePath)}`
        );
      }
    }
  }
});

test('check-sanitized.mjs passes on real Monorepo and catches injected violations', () => {
  const realAudit = runSanitizationAudit(REPO_ROOT);
  assert.equal(realAudit.ok, true, `Expected clean audit, got: ${realAudit.violations.join('\n')}`);
  assert.equal(realAudit.violations.length, 0);
  assert.ok(realAudit.productionFilesScanned > 0);
  assert.ok(realAudit.testFilesScanned > 0);

  // Synthetic test home segment passes in test tier, fails in production tier
  assert.deepEqual(
    scanContentForViolations('plugins/dsh-keystone/test/demo.test.js', 'const p = "/home/one/repo";', {
      tier: 'test',
    }),
    []
  );
  const prodHomeViolations = scanContentForViolations(
    'plugins/dsh-keystone/src/demo.js',
    'const p = "/home/one/repo";',
    { tier: 'production' }
  );
  assert.ok(
    prodHomeViolations.some((v) => /local machine home path segment/i.test(v)),
    'Production tier must reject non-allowlisted /home/<user> path'
  );
  const unlistedHomePath = ['/home', 'devbox', 'repo'].join('/');
  const unlistedTestHomeViolations = scanContentForViolations(
    'plugins/dsh-keystone/test/demo.test.js',
    `const p = "${unlistedHomePath}";`,
    { tier: 'test' }
  );
  assert.ok(
    unlistedTestHomeViolations.some((v) => /non-allowlisted test home path segment/i.test(v)),
    'Test tier must reject unlisted /home/<user> path'
  );

  // Inject cf_106, secret token, and unallowlisted external URL into temp monorepo audit
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-plugins-sanitize-'));
  try {
    const badFile = path.join(tmpDir, 'plugins', 'dsh-redmine', 'src', 'leak.js');
    fs.mkdirSync(path.dirname(badFile), { recursive: true });
    const fakeCf = ['cf', '106'].join('_');
    const fakeToken = ['ghp', 'abcdefghijklmnopqrstuvwxyz123456'].join('_');
    const fakeEndpoint = `https://${['unallowlisted', 'corp-internal', 'org'].join('.')}/api`;
    fs.writeFileSync(
      badFile,
      [
        `export const field = "${fakeCf}";`,
        `export const token = "${fakeToken}";`,
        `export const endpoint = "${fakeEndpoint}";`,
      ].join('\n'),
      'utf8'
    );

    const audit = runSanitizationAudit(tmpDir);
    assert.equal(audit.ok, false);
    assert.ok(audit.violations.some((v) => /hardcoded custom field key/i.test(v)));
    assert.ok(audit.violations.some((v) => /secret or private key pattern/i.test(v)));
    assert.ok(audit.violations.some((v) => /non-allowlisted external URL host "unallowlisted\.corp-internal\.org"/i.test(v)));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('sync-dsh-version.mjs evaluates ranges and updates temp plugin manifests offline from synthetic registry JSON', async () => {
  assert.equal(satisfiesDshRange('0.4.0-rc.1', '>=0.3.0-rc.1 <0.4.1-0'), true);
  assert.equal(satisfiesDshRange('0.4.1', '>=0.3.0-rc.1 <0.4.1-0'), false);
  assert.equal(
    satisfiesDshRange(
      '0.4.0-rc.1',
      '>=0.2.1-rc.3 <0.2.2-alpha.0 || >=0.3.0-rc.1 <0.4.1-0'
    ),
    true
  );
  assert.equal(
    computeExtendedRange('>=0.3.0-rc.1 <0.4.1-0', '0.4.1'),
    '>=0.3.0-rc.1 <0.4.2-0'
  );
  assert.equal(
    computeExtendedRange('>=0.2.1-rc.3 <0.2.2-alpha.0 || >=0.3.0-rc.1 <0.4.1-0', '0.5.0-rc.1'),
    '>=0.2.1-rc.3 <0.2.2-alpha.0 || >=0.3.0-rc.1 <0.5.1-0'
  );

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-plugins-sync-dsh-'));
  try {
    for (const plugin of PLUGINS) {
      const dstDir = path.join(tmpDir, 'plugins', plugin.slug);
      fs.mkdirSync(dstDir, { recursive: true });
      fs.copyFileSync(
        path.join(REPO_ROOT, 'plugins', plugin.slug, 'package.json'),
        path.join(dstDir, 'package.json')
      );
      const lockSrc = path.join(REPO_ROOT, 'plugins', plugin.slug, 'package-lock.json');
      if (fs.existsSync(lockSrc)) {
        fs.copyFileSync(lockSrc, path.join(dstDir, 'package-lock.json'));
      }
    }

    const coveredManifestPath = path.join(tmpDir, 'dsh-covered.json');
    fs.writeFileSync(
      coveredManifestPath,
      JSON.stringify({
        'dist-tags': { latest: '0.4.0-rc.1' },
        versions: {
          '0.3.0-rc.4': { dependencies: { '@deepseek-ai/schemastery': '^3.20.0' } },
          '0.4.0-rc.1': { dependencies: { '@deepseek-ai/schemastery': '^3.20.0' } },
          '0.5.0-alpha.1': { dependencies: { '@deepseek-ai/schemastery': '^3.20.0' } },
        },
      }),
      'utf8'
    );

    const coveredReport = await runSyncDshVersion(tmpDir, { manifestFile: coveredManifestPath });
    assert.equal(coveredReport.ok, true);
    assert.equal(coveredReport.targetDshVersion, '0.4.0-rc.1');
    assert.equal(coveredReport.plugins.length, 3);
    assert.ok(coveredReport.plugins.every((p) => p.covered === true && p.updated === false));

    const uncoveredManifestPath = path.join(tmpDir, 'dsh-uncovered.json');
    fs.writeFileSync(
      uncoveredManifestPath,
      JSON.stringify({
        'dist-tags': { latest: '0.4.1' },
        versions: {
          '0.4.0-rc.1': { dependencies: { '@deepseek-ai/schemastery': '^3.20.0' } },
          '0.4.1': { dependencies: { '@deepseek-ai/schemastery': '^3.20.0' } },
        },
      }),
      'utf8'
    );

    const checkUncovered = await runSyncDshVersion(tmpDir, {
      manifestFile: uncoveredManifestPath,
      check: true,
    });
    assert.equal(checkUncovered.ok, false);
    assert.equal(checkUncovered.targetDshVersion, '0.4.1');
    assert.ok(checkUncovered.plugins.every((p) => p.covered === false && p.suggestedEnginesDsh.endsWith('<0.4.2-0')));

    const appliedReport = await runSyncDshVersion(tmpDir, {
      manifestFile: uncoveredManifestPath,
      apply: true,
    });
    assert.equal(appliedReport.ok, true);
    assert.ok(appliedReport.plugins.every((p) => p.covered === true && p.updated === true));

    const recheck = await runSyncDshVersion(tmpDir, { manifestFile: uncoveredManifestPath });
    assert.equal(recheck.ok, true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Clean Monorepo import excludes .changes, dist, prototype HTMLs, and per-plugin .github', () => {
  const forbiddenPaths = [
    '.changes',
    'dist',
    'keystone_demo.html',
    'docs/interactive-prototype.html',
    '.github',
  ];

  for (const plugin of PLUGINS) {
    for (const rel of forbiddenPaths) {
      const target = path.join(REPO_ROOT, 'plugins', plugin.slug, rel);
      assert.equal(
        fs.existsSync(target),
        false,
        `Forbidden artifact "${rel}" must not be present in plugins/${plugin.slug}`
      );
    }
  }
});
