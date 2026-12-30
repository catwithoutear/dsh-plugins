#!/usr/bin/env node
/**
 * Syncs a local plugin checkout (or monorepo `plugins/<slug>`) into `index.json`
 * (and `updates/<slug>.json` for git-sourced plugins only).
 *
 * Usage:
 *   node scripts/sync-from-local.mjs --plugin dsh-redmine --source npm
 *   node scripts/sync-from-local.mjs --plugin dsh-keystone --source npm --tag dsh-keystone@v0.11.0
 *   node scripts/sync-from-local.mjs --dir /path/to/dsh-redmine --repo https://github.com/catwithoutear/dsh-redmine --source git
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyPluginRelease, slugForPackage } from './update-index.mjs';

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

function normalizeRepoHttpsUrl(rawUrl) {
  return String(rawUrl || '')
    .trim()
    .replace(/^git\+/i, '')
    .replace(/\.git$/i, '')
    .replace(/\/+$/, '');
}

function tryGit(dir, gitArgs) {
  try {
    return execFileSync('git', ['-C', dir, ...gitArgs], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return null;
  }
}

function resolveGitRefAndTag(dir, pkg, slug, explicitTag) {
  const monorepoTag = `${slug}@v${pkg.version}`;
  const legacyTag = `v${pkg.version}`;
  const candidates = explicitTag ? [explicitTag, monorepoTag, legacyTag] : [monorepoTag, legacyTag];

  for (const candidate of candidates) {
    const commit = tryGit(dir, ['rev-parse', '--verify', `${candidate}^{commit}`]);
    if (commit) {
      return { tag: candidate, ref: `${candidate}^{commit}` };
    }
  }
  return {
    tag: explicitTag || (fs.existsSync(path.join(ROOT, 'plugins', slug)) ? monorepoTag : legacyTag),
    ref: 'HEAD',
  };
}

function main() {
  const pluginArg = argOf('--plugin');
  const dirArg = argOf('--dir');
  const dir = pluginArg
    ? path.resolve(ROOT, 'plugins', pluginArg)
    : path.resolve(dirArg || '');

  if (!dir || !fs.existsSync(path.join(dir, 'package.json'))) {
    throw new Error(`Invalid plugin directory: ${dir || '(empty)'}`);
  }

  const pkg = readJsonSafe(path.join(dir, 'package.json'));
  const slug = pluginArg || slugForPackage(pkg.name) || path.basename(dir);
  const pkgRepoRaw = typeof pkg.repository === 'string' ? pkg.repository : pkg.repository?.url;
  const repoUrl = normalizeRepoHttpsUrl(argOf('--repo') || pkgRepoRaw || (pluginArg ? 'https://github.com/catwithoutear/dsh-plugins' : ''));
  const sourceType = argOf('--source') === 'npm' ? 'npm' : 'git';

  if (!repoUrl) {
    throw new Error('--repo <https://github.com/owner/repo> is required when package.json lacks repository.url');
  }

  const directory = String(
    pkg.repository?.directory || (pluginArg ? `plugins/${slug}` : '')
  ).replace(/^\/+|\/+$/g, '');

  const homepage =
    pkg.homepage ||
    (directory ? `${repoUrl}/tree/main/${directory}#readme` : `${repoUrl}#readme`);

  const enLocale = readJsonSafe(path.join(dir, 'locale/en.json'));
  const zhLocale = readJsonSafe(path.join(dir, 'locale/zh.json'));
  const iconPath = path.join(dir, 'icon.svg');
  const icon = fs.existsSync(iconPath)
    ? `data:image/svg+xml;base64,${fs.readFileSync(iconPath).toString('base64')}`
    : undefined;

  const explicitTag = argOf('--tag');
  const { tag, ref } = resolveGitRefAndTag(dir, pkg, slug, explicitTag);
  const commitRaw = tryGit(dir, ['rev-parse', ref]);
  const commit = commitRaw ? commitRaw.toLowerCase() : '0'.repeat(40);
  const tsRaw = tryGit(dir, ['show', '-s', '--format=%ct', ref]);
  const ts = tsRaw !== null && Number.isInteger(Number(tsRaw)) ? Number(tsRaw) : Math.floor(Date.now() / 1000);
  const notes = tryGit(dir, ['for-each-ref', `refs/tags/${tag}`, '--format=%(contents)']) || '';

  const payload = {
    name: pkg.name,
    slug,
    version: pkg.version,
    tag,
    sourceType,
    commit,
    ...(directory ? { path: directory } : {}),
    publishTimestamp: ts,
    publishedAt: new Date(ts * 1000).toISOString(),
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
    homepage,
    repository: { url: repoUrl },
    engines: pkg.engines?.dsh ? { dsh: pkg.engines.dsh } : undefined,
    notes: notes || `Release ${tag} of ${pkg.name}.`,
  };

  const res = applyPluginRelease(ROOT, payload);
  console.log(JSON.stringify(res, null, 2));
}

main();
