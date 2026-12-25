#!/usr/bin/env node
/**
 * Idempotently upserts a plugin release into `index.json` (DSH format: 1) and,
 * for Git-sourced plugins, writes `updates/<slug>.json` (schema: 1).
 *
 * Usage:
 *   node scripts/update-index.mjs --payload-file release-payload.json
 *   cat payload.json | node scripts/update-index.mjs --stdin
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateMarketIndexObject, validateUpdateManifestObject } from './validate-index.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const SEMVER_RE = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/;

export function compareSemver(a, b) {
  const ma = SEMVER_RE.exec(String(a));
  const mb = SEMVER_RE.exec(String(b));
  if (!ma || !mb) return String(a).localeCompare(String(b));
  for (let i = 1; i <= 3; i += 1) {
    const diff = Number(ma[i]) - Number(mb[i]);
    if (diff !== 0) return diff;
  }
  const pa = ma[4] ? ma[4].split('.') : [];
  const pb = mb[4] ? mb[4].split('.') : [];
  if (pa.length === 0 && pb.length === 0) return 0;
  if (pa.length === 0) return 1;
  if (pb.length === 0) return -1;
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i += 1) {
    if (i >= pa.length) return -1;
    if (i >= pb.length) return 1;
    if (pa[i] === pb[i]) continue;
    const na = /^\d+$/.test(pa[i]);
    const nb = /^\d+$/.test(pb[i]);
    if (na && nb) return Number(pa[i]) - Number(pb[i]);
    if (na) return -1;
    if (nb) return 1;
    return pa[i] > pb[i] ? 1 : -1;
  }
  return 0;
}

export function slugForPackage(pkgName) {
  return String(pkgName)
    .replace(/^@[^/]+\//, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .toLowerCase();
}

export function applyPluginRelease(rootDir, rawPayload) {
  const payload =
    rawPayload && typeof rawPayload === 'object' && rawPayload.release && typeof rawPayload.release === 'object'
      ? rawPayload.release
      : rawPayload;
  if (!payload || typeof payload !== 'object') {
    throw new Error('Release payload must be a JSON object');
  }
  const indexPath = path.join(rootDir, 'index.json');
  const indexDoc = fs.existsSync(indexPath)
    ? JSON.parse(fs.readFileSync(indexPath, 'utf8'))
    : {
        format: 1,
        title: { en: 'catwithoutear DSH Plugins', zh: 'catwithoutear 的 DSH 插件' },
        description: {
          en: 'DeepSeek Harness plugins maintained by catwithoutear (Redmine Workbench, Keystone, Prompt Preview & History).',
          zh: 'catwithoutear 维护的 DeepSeek Harness 插件索引（Redmine 工作台、拱心石 Keystone、提示词预览与历史）。',
        },
        plugins: [],
      };

  const name = String(payload.name || '').trim();
  const version = String(payload.version || '').trim().replace(/^v/i, '');
  const sourceType = payload.sourceType === 'npm' ? 'npm' : 'git';
  const publishTimestamp = Number.isInteger(payload.publishTimestamp)
    ? payload.publishTimestamp
    : Math.floor(Date.now() / 1000);

  const existingIdx = indexDoc.plugins.findIndex((p) => p.name === name);
  const previous = existingIdx >= 0 ? indexDoc.plugins[existingIdx] : null;

  const entry = {
    name,
    title: payload.title || previous?.title,
    description: payload.description || previous?.description,
    ...(payload.icon ? { icon: payload.icon } : previous?.icon ? { icon: previous.icon } : {}),
    author: payload.author || previous?.author || 'catwithoutear',
    ...(payload.homepage ? { homepage: payload.homepage } : previous?.homepage ? { homepage: previous.homepage } : {}),
    ...(payload.repository
      ? { repository: payload.repository }
      : previous?.repository
        ? { repository: previous.repository }
        : {}),
    versions: Array.isArray(previous?.versions) ? previous.versions.filter((v) => v && v.version !== version) : [],
  };

  const versionItem = {
    version,
    publishTimestamp,
    ...(payload.engines && Object.keys(payload.engines).length > 0 ? { engines: payload.engines } : {}),
    source:
      sourceType === 'npm'
        ? { type: 'npm' }
        : {
            type: 'git',
            url: String(payload.repository?.url || payload.repositoryUrl || '').replace(/\.git$/i, '').replace(/\/+$/, ''),
            commit: String(payload.commit || '').trim().toLowerCase(),
            ...(payload.path ? { path: String(payload.path).replace(/^\/+|\/+$/g, '') } : {}),
          },
  };

  entry.versions.push(versionItem);
  entry.versions.sort((a, b) => -compareSemver(a.version, b.version));

  if (existingIdx >= 0) {
    indexDoc.plugins[existingIdx] = entry;
  } else {
    indexDoc.plugins.push(entry);
  }

  validateMarketIndexObject(indexDoc);
  fs.writeFileSync(indexPath, `${JSON.stringify(indexDoc, null, 2)}\n`, 'utf8');

  let manifestPath = null;
  if (sourceType === 'git') {
    const slug = payload.slug || slugForPackage(name);
    const updatesDir = path.join(rootDir, 'updates');
    fs.mkdirSync(updatesDir, { recursive: true });
    const manifest = {
      schema: 1,
      name,
      version,
      tag: String(payload.tag || `v${version}`),
      commit: versionItem.source.commit,
      path: versionItem.source.path || '',
      ...(versionItem.engines ? { engines: versionItem.engines } : {}),
      repository: versionItem.source.url,
      publishedAt: payload.publishedAt || new Date(publishTimestamp * 1000).toISOString(),
      notes: String(payload.notes || '').trim().slice(0, 8000),
    };
    validateUpdateManifestObject(manifest, `updates/${slug}.json`);
    manifestPath = path.join(updatesDir, `${slug}.json`);
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  }

  return { ok: true, name, version, sourceType, indexPath, manifestPath };
}

function main() {
  const args = process.argv.slice(2);
  let raw = '';
  const fileIdx = args.indexOf('--payload-file');
  if (fileIdx >= 0 && args[fileIdx + 1]) {
    raw = fs.readFileSync(path.resolve(args[fileIdx + 1]), 'utf8');
  } else if (args.includes('--stdin')) {
    raw = fs.readFileSync(0, 'utf8');
  } else {
    throw new Error('Provide --payload-file <path> or --stdin');
  }
  const payload = JSON.parse(raw);
  const res = applyPluginRelease(ROOT, payload);
  console.log(JSON.stringify(res, null, 2));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
