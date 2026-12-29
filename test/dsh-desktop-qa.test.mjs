import assert from 'node:assert/strict';
import { execFile, execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { installQaTooling } from '../scripts/install-qa-tooling.mjs';

const execFileAsync = promisify(execFile);

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SCRIPT = path.join(ROOT, 'tools', 'dsh-desktop-qa');
const SKILL = path.join(ROOT, 'skills', 'dsh-plugin-qa', 'SKILL.md');

test('tools/dsh-desktop-qa passes bash syntax check and is executable', () => {
  execFileSync('bash', ['-n', SCRIPT], { encoding: 'utf8' });
  const mode = fs.statSync(SCRIPT).mode;
  assert.ok((mode & 0o111) !== 0, 'tools/dsh-desktop-qa must have executable bit set');
});

test('dsh-desktop-qa down never kills itself or parent shell when argv contains TEST_ROOT paths', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-qa-regression-'));
  try {
    // Spawn a real isolated QA dummy process (DSH_QA_INSTANCE=1) AND a non-QA sibling
    // whose argv contains `${tmpRoot}/sample.tgz` (mimicking an active caller shell).
    const qaChild = spawn('sleep', ['30'], {
      env: { ...process.env, DSH_QA_INSTANCE: '1' },
      stdio: 'ignore',
    });
    const qaExited = new Promise((resolve) => {
      qaChild.once('exit', (code, signal) => resolve({ code, signal }));
    });
    const bystander = spawn('bash', ['-c', `sleep 30 # ${tmpRoot}/sample.tgz`], {
      stdio: 'ignore',
    });

    try {
      // Run `dsh-desktop-qa down` inside a shell whose own cmdline includes `${tmpRoot}/sample.tgz`
      const { stdout } = await execFileAsync(
        'bash',
        ['-c', `"${SCRIPT}" down && echo SURVIVED "${tmpRoot}/sample.tgz"`],
        {
          env: { ...process.env, DSH_QA_ROOT: tmpRoot, DSH_AB_SESSION: `qa-unit-${process.pid}` },
          encoding: 'utf8',
          timeout: 15000,
        }
      );
      assert.match(stdout, /SURVIVED/, 'parent shell with TEST_ROOT in cmdline must survive cmd_down');

      const exitInfo = await Promise.race([
        qaExited,
        new Promise((_, reject) => setTimeout(() => reject(new Error('qaChild did not exit')), 3000)),
      ]);
      assert.equal(exitInfo.signal, 'SIGTERM', 'real DSH_QA_INSTANCE=1 child must receive SIGTERM from cmd_down');

      // Bystander process whose cmdline merely mentions `${tmpRoot}/sample.tgz` must stay alive
      assert.equal(bystander.exitCode, null, 'non-QA process with TEST_ROOT tarball path in argv must not exit');
      assert.equal(bystander.signalCode, null, 'non-QA process with TEST_ROOT tarball path in argv must not be signaled');
    } finally {
      try { process.kill(qaChild.pid, 'SIGKILL'); } catch {}
      try { process.kill(bystander.pid, 'SIGKILL'); } catch {}
    }
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('skills/dsh-plugin-qa/SKILL.md is valid and install-qa-tooling links cleanly in temp home', () => {
  const skillText = fs.readFileSync(SKILL, 'utf8');
  assert.match(skillText, /^---\nname:\s*dsh-plugin-qa\n/m);
  assert.match(skillText, /dsh-desktop-qa/);

  const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-qa-home-'));
  try {
    const opts = {
      binDir: path.join(tmpHome, '.local', 'bin'),
      skillsDir: path.join(tmpHome, '.agents', 'skills'),
    };
    const dry = installQaTooling({ ...opts, dryRun: true }, ROOT);
    assert.deepEqual(dry.map((r) => r.status), ['would-link', 'would-link']);

    const installed = installQaTooling(opts, ROOT);
    assert.deepEqual(installed.map((r) => r.status), ['linked', 'linked']);

    const checked = installQaTooling({ ...opts, check: true }, ROOT);
    assert.deepEqual(checked.map((r) => r.status), ['linked', 'linked']);
  } finally {
    fs.rmSync(tmpHome, { recursive: true, force: true });
  }
});
