#!/usr/bin/env node
/**
 * scripts/qa-suite.mjs
 * Orchestrates verification, tarball packing, and `tools/dsh-desktop-qa` installation
 * across all 3 monorepo plugins (`dsh-redmine`, `dsh-keystone`, `dsh-prompt-assist`).
 *
 * Usage:
 *   node scripts/qa-suite.mjs --verify-only
 *   node scripts/qa-suite.mjs --pack-only [--dest /tmp/dsh-plugin-qa]
 *   node scripts/qa-suite.mjs [--dest /tmp/dsh-plugin-qa] [--install]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DEFAULT_DEST = process.env.DSH_QA_ROOT || '/tmp/dsh-plugin-qa';
const PLUGINS = ['dsh-redmine', 'dsh-keystone', 'dsh-prompt-assist'];

function parseArgs(argv) {
  const destIdx = argv.indexOf('--dest');
  return {
    verifyOnly: argv.includes('--verify-only'),
    packOnly: argv.includes('--pack-only'),
    install: argv.includes('--install'),
    dest: destIdx >= 0 && argv[destIdx + 1] ? path.resolve(argv[destIdx + 1]) : DEFAULT_DEST,
  };
}

function runCmd(cmd, args, cwd) {
  execFileSync(cmd, args, {
    cwd,
    stdio: 'inherit',
  });
}

function runCmdCapture(cmd, args, cwd) {
  return execFileSync(cmd, args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

export function extractPackEntry(packRaw) {
  const parsed = JSON.parse(packRaw);
  const entry = Array.isArray(parsed)
    ? parsed[0]
    : parsed && typeof parsed === 'object'
      ? Object.values(parsed)[0]
      : null;
  if (!entry || typeof entry !== 'object') {
    throw new Error(`Unexpected npm pack --json output: ${String(packRaw).slice(0, 200)}`);
  }
  return entry;
}

function ensurePromptAssistDeps(pluginDir) {
  if (!fs.existsSync(path.join(pluginDir, 'node_modules'))) {
    runCmd('npm', ['ci', '--include=dev'], pluginDir);
  }
}

export function verifyPlugin(rootDir, slug) {
  const pluginDir = path.join(rootDir, 'plugins', slug);
  if (!fs.existsSync(path.join(pluginDir, 'package.json'))) {
    throw new Error(`Missing plugin package.json: ${pluginDir}`);
  }

  console.log(`\n=== Verifying plugins/${slug} ===`);
  if (slug === 'dsh-redmine') {
    runCmd('npm', ['run', 'check:dsh'], pluginDir);
    runCmd('npm', ['run', 'probe:self-test'], pluginDir);
    runCmd('npm', ['test'], pluginDir);
  } else if (slug === 'dsh-keystone') {
    runCmd('node', ['scripts/build-client.mjs', '--check'], pluginDir);
    runCmd('node', ['scripts/check.mjs'], pluginDir);
    runCmd('node', ['--test', ...fs.readdirSync(path.join(pluginDir, 'test')).filter((f) => f.endsWith('.js')).sort().map((f) => `test/${f}`)], pluginDir);
  } else if (slug === 'dsh-prompt-assist') {
    ensurePromptAssistDeps(pluginDir);
    runCmd('npm', ['run', 'build'], pluginDir);
    runCmd('npm', ['run', 'check'], pluginDir);
    runCmd('npm', ['test'], pluginDir);
    runCmd('npm', ['run', 'verify:versions'], pluginDir);
  }

  const packRaw = runCmdCapture('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], pluginDir);
  const info = extractPackEntry(packRaw);
  const packedFiles = new Set((info.files || []).map((f) => f.path));
  if (!packedFiles.has('LICENSE')) {
    throw new Error(`plugins/${slug} npm pack --dry-run is missing LICENSE`);
  }
  return {
    slug,
    filename: info.filename,
    entryCount: info.entryCount,
    size: info.size,
  };
}

export function packAllPlugins(rootDir, destDir) {
  fs.mkdirSync(destDir, { recursive: true });
  const tarballs = [];

  for (const slug of PLUGINS) {
    const pluginDir = path.join(rootDir, 'plugins', slug);
    if (!fs.existsSync(path.join(pluginDir, 'package.json'))) {
      throw new Error(`Missing plugin package.json: ${pluginDir}`);
    }
    if (slug === 'dsh-prompt-assist') {
      ensurePromptAssistDeps(pluginDir);
      runCmd('npm', ['run', 'build'], pluginDir);
    } else if (slug === 'dsh-keystone') {
      runCmd('node', ['scripts/build-client.mjs', '--check'], pluginDir);
    } else if (slug === 'dsh-redmine') {
      runCmd('node', ['scripts/build-client.mjs'], pluginDir);
    }

    const packRaw = runCmdCapture(
      'npm',
      ['pack', '--ignore-scripts', '--json', '--pack-destination', destDir],
      pluginDir
    );
    const info = extractPackEntry(packRaw);
    const tarballPath = path.join(destDir, info.filename);
    tarballs.push({
      slug,
      name: info.name,
      version: info.version,
      path: tarballPath,
      size: info.size,
      entryCount: info.entryCount,
    });
  }

  return tarballs;
}

function checkDesktopQaReadiness(rootDir) {
  const qaScript = path.join(rootDir, 'tools', 'dsh-desktop-qa');
  execFileSync('bash', ['-n', qaScript], { stdio: 'pipe' });
  const mode = fs.statSync(qaScript).mode;
  if ((mode & 0o111) === 0) {
    throw new Error(`${qaScript} is not executable`);
  }
  const dshAppDir = process.env.DSH_APP_DIR || '/opt/DeepSeek Harness';
  const dshBin = process.env.DSH_BIN || path.join(dshAppDir, 'deepseek-harness');
  const dshCli = process.env.DSH_CLI || path.join(dshAppDir, 'resources/runtime/cli/bin/dsh');
  return {
    qaScript,
    desktopBinaryAvailable: fs.existsSync(dshBin) && fs.existsSync(dshCli),
    dshBin,
    dshCli,
  };
}

function main() {
  const opts = parseArgs(process.argv.slice(2));

  if (opts.verifyOnly) {
    const verified = PLUGINS.map((slug) => verifyPlugin(ROOT, slug));
    console.log(JSON.stringify({ ok: true, mode: 'verify-only', plugins: verified }, null, 2));
    return;
  }

  const tarballs = packAllPlugins(ROOT, opts.dest);
  if (opts.packOnly) {
    console.log(JSON.stringify({ ok: true, mode: 'pack-only', dest: opts.dest, tarballs }, null, 2));
    return;
  }

  const readiness = checkDesktopQaReadiness(ROOT);
  if (opts.install) {
    if (!readiness.desktopBinaryAvailable) {
      throw new Error(`DSH Desktop binary/CLI not found (${readiness.dshBin})`);
    }
    runCmd(
      readiness.qaScript,
      ['install', ...tarballs.map((t) => t.path)],
      ROOT
    );
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        mode: opts.install ? 'pack-and-install' : 'pack-and-ready',
        dest: opts.dest,
        tarballs,
        desktopQa: readiness,
        nextStep: opts.install
          ? `${readiness.qaScript} up --record ${path.join(opts.dest, 'qa-coexistence.mp4')}`
          : `${readiness.qaScript} install ${tarballs.map((t) => t.path).join(' ')}`,
      },
      null,
      2
    )
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
