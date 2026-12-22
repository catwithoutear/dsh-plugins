import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { applyPluginRelease, compareSemver } from '../scripts/update-index.mjs';
import { validateMarketIndexObject, validateRepo } from '../scripts/validate-index.mjs';

const SVG_DATA = `data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"></svg>').toString('base64')}`;

test('validateRepo passes on committed index.json and updates/*.json', () => {
  const res = validateRepo();
  assert.equal(res.ok, true);
  assert.ok(res.plugins >= 3, 'Index must contain all 3 catwithoutear DSH plugins');
  assert.ok(res.updates >= 2, 'Updates directory must contain manifests for private git plugins');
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
