#!/usr/bin/env node
/**
 * Syncs a local plugin checkout into `index.json` + `updates/<slug>.json`.
 * Useful for initial seeding or manual fallback sync without requiring a GitHub PAT.
 *
 * Usage:
 *   node scripts/sync-from-local.mjs --dir /path/to/dsh-redmine --repo https://github.com/catwithoutear/dsh-redmine --source git
 *   node scripts/sync-from-local.mjs --dir /path/to/dsh-prompt-assist --repo https://github.com/catwithoutear/dsh-prompt-assist --source npm
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyPluginRelease } from './update-index.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function argOf(flag) {
  const idx = process.argv.indexOf(flag);
  return idx >= 0 ? process.argv[idx + 1] : undefined;
}

function readJsonSafe(filePath) {
  if (!fs.existsSync(filePath)) return null;
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function main() {
  const dir = path.resolve(argOf('--dir') || '');
  const repoUrl = String(argOf('--repo') || '').replace(/\.git$/i, '').replace(/\/+$/, '');
  const sourceType = argOf('--source') === 'npm' ? 'npm' : 'git';
  if (!dir || !fs.existsSync(path.join(dir, 'package.json'))) {
    throw new Error(`Invalid plugin directory: ${dir}`);
  }
  if (!repoUrl) {
    throw new Error('--repo <https://github.com/owner/repo> is required');
  }

  const pkg = readJsonSafe(path.join(dir, 'package.json'));
  const enLocale = readJsonSafe(path.join(dir, 'locale/en.json'));
  const zhLocale = readJsonSafe(path.join(dir, 'locale/zh.json'));
  const iconPath = path.join(dir, 'icon.svg');
  const icon = fs.existsSync(iconPath)
    ? `data:image/svg+xml;base64,${fs.readFileSync(iconPath).toString('base64')}`
    : undefined;

  const tag = `v${pkg.version}`;
  let ref = 'HEAD';
  try {
    execFileSync('git', ['-C', dir, 'rev-parse', '--verify', `${tag}^{commit}`], { stdio: 'ignore' });
    ref = `${tag}^{commit}`;
  } catch {
    ref = 'HEAD';
  }
  const commit = execFileSync('git', ['-C', dir, 'rev-parse', ref], { encoding: 'utf8' }).trim().toLowerCase();
  const ts = Number(execFileSync('git', ['-C', dir, 'show', '-s', '--format=%ct', ref], { encoding: 'utf8' }).trim());
  let notes = '';
  try {
    notes = execFileSync('git', ['-C', dir, 'for-each-ref', `refs/tags/${tag}`, '--format=%(contents)'], { encoding: 'utf8' }).trim();
  } catch {
    notes = '';
  }

  const payload = {
    name: pkg.name,
    version: pkg.version,
    tag,
    sourceType,
    commit,
    publishTimestamp: Number.isInteger(ts) ? ts : Math.floor(Date.now() / 1000),
    publishedAt: new Date((Number.isInteger(ts) ? ts : Math.floor(Date.now() / 1000)) * 1000).toISOString(),
    title: {
      en: enLocale?.meta?.title || pkg.name,
      ...(zhLocale?.meta?.title ? { zh: zhLocale.meta.title } : {}),
    },
    description: {
      en: enLocale?.meta?.description || pkg.description || pkg.name,
      ...(zhLocale?.meta?.description ? { zh: zhLocale.meta.description } : {}),
    },
    icon,
    author: 'catwithoutear',
    homepage: `${repoUrl}#readme`,
    repository: { url: repoUrl },
    engines: pkg.engines?.dsh ? { dsh: pkg.engines.dsh } : undefined,
    notes: notes || `Release ${tag} of ${pkg.name}.`,
  };

  const res = applyPluginRelease(ROOT, payload);
  console.log(JSON.stringify(res, null, 2));
}

main();
