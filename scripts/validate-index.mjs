#!/usr/bin/env node
/**
 * Strict offline validator aligned with `@deepseek-ai/dsh-plugin-market-index` (`format: 1`).
 * Validates both `index.json` (ensuring compatibility with HTTPS raw AND `git+ssh://` index URLs)
 * and all `updates/*.json` online-update manifests (`schema: 1`).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const SEMVER_RE = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/;
const LOWER_SHA40_RE = /^[0-9a-f]{40}$/;
const MAX_ICON_BYTES = 32 * 1024;
const DATA_SVG_PREFIX = 'data:image/svg+xml;base64,';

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

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

function validateLocalizedText(val, fieldPath) {
  if (typeof val === 'string') {
    assert(val.trim().length > 0, `${fieldPath} must be non-empty string`);
    return;
  }
  assert(val && typeof val === 'object' && !Array.isArray(val), `${fieldPath} must be string or LocalizedText object`);
  assert(typeof val.en === 'string' && val.en.trim().length > 0, `${fieldPath}.en is mandatory for DSH market index`);
  for (const [lang, text] of Object.entries(val)) {
    assert(typeof text === 'string' && text.trim().length > 0, `${fieldPath}.${lang} must be a non-empty string`);
  }
}

function validateIcon(icon, fieldPath) {
  if (icon === undefined) return;
  assert(typeof icon === 'string' && icon.trim().length > 0, `${fieldPath} must be a non-empty string`);
  if (icon.startsWith(DATA_SVG_PREFIX)) {
    const b64 = icon.slice(DATA_SVG_PREFIX.length);
    const decoded = Buffer.from(b64, 'base64');
    assert(decoded.length > 0 && decoded.length <= MAX_ICON_BYTES, `${fieldPath} decoded SVG must be 1..${MAX_ICON_BYTES} bytes`);
    const text = decoded.toString('utf8');
    assert(text.includes('<svg'), `${fieldPath} decoded SVG must contain <svg`);
    return;
  }
  // Reject relative paths because DSH rejects relative icons when an index is added via git+https:// or git+ssh://
  let parsed;
  try {
    parsed = new URL(icon);
  } catch {
    throw new Error(`${fieldPath} must be an inline data:image/svg+xml;base64,... URI or absolute https:// URL (relative paths fail on git+ indexes): ${icon}`);
  }
  assert(parsed.protocol === 'https:', `${fieldPath} URL must use https:`);
}

function validateHttpsUrl(raw, fieldPath) {
  assert(typeof raw === 'string' && raw.trim().length > 0, `${fieldPath} must be a non-empty URL string`);
  const u = new URL(raw);
  assert(u.protocol === 'https:', `${fieldPath} must use https: protocol`);
  assert(!u.username && !u.password, `${fieldPath} must not contain embedded credentials`);
}

export function validateMarketIndexObject(doc) {
  assert(doc && typeof doc === 'object' && !Array.isArray(doc), 'index.json root must be an object');
  assert(doc.format === 1, `index.json format must be 1, got ${JSON.stringify(doc.format)}`);
  validateLocalizedText(doc.title, 'title');
  if (doc.description !== undefined) {
    validateLocalizedText(doc.description, 'description');
  }
  assert(Array.isArray(doc.plugins) && doc.plugins.length > 0, 'plugins must be a non-empty array');

  const seenNames = new Set();
  for (let i = 0; i < doc.plugins.length; i += 1) {
    const p = doc.plugins[i];
    const pfx = `plugins[${i}]`;
    assert(p && typeof p === 'object' && !Array.isArray(p), `${pfx} must be an object`);
    assert(typeof p.name === 'string' && p.name.trim().length > 0, `${pfx}.name must be non-empty`);
    assert(!seenNames.has(p.name), `Duplicate plugin name: ${p.name}`);
    seenNames.add(p.name);

    validateLocalizedText(p.title, `${pfx}.title`);
    validateLocalizedText(p.description, `${pfx}.description`);
    validateIcon(p.icon, `${pfx}.icon`);
    if (p.homepage !== undefined) validateHttpsUrl(p.homepage, `${pfx}.homepage`);
    if (p.repository !== undefined) {
      assert(typeof p.repository === 'object' && p.repository !== null, `${pfx}.repository must be an object`);
      validateHttpsUrl(p.repository.url, `${pfx}.repository.url`);
    }

    assert(Array.isArray(p.versions) && p.versions.length > 0, `${pfx}.versions must be a non-empty array`);
    const seenVersions = new Set();
    for (let j = 0; j < p.versions.length; j += 1) {
      const v = p.versions[j];
      const vpfx = `${pfx}.versions[${j}]`;
      assert(v && typeof v === 'object', `${vpfx} must be an object`);
      assert(typeof v.version === 'string' && SEMVER_RE.test(v.version), `${vpfx}.version must be valid SemVer: ${v.version}`);
      assert(!seenVersions.has(v.version), `${pfx} duplicate version ${v.version}`);
      seenVersions.add(v.version);
      assert(
        Number.isInteger(v.publishTimestamp) && v.publishTimestamp > 1_000_000_000 && v.publishTimestamp < 10_000_000_000,
        `${vpfx}.publishTimestamp must be Unix seconds integer`
      );
      if (v.engines !== undefined) {
        assert(typeof v.engines === 'object' && v.engines !== null, `${vpfx}.engines must be an object`);
        if (v.engines.dsh !== undefined) {
          assert(typeof v.engines.dsh === 'string' && v.engines.dsh.trim().length > 0, `${vpfx}.engines.dsh must be non-empty`);
        }
      }
      assert(v.source && typeof v.source === 'object', `${vpfx}.source must be an object`);
      if (v.source.type === 'npm') {
        // valid npm source
      } else if (v.source.type === 'git') {
        validateHttpsUrl(v.source.url, `${vpfx}.source.url`);
        assert(
          typeof v.source.commit === 'string' && LOWER_SHA40_RE.test(v.source.commit),
          `${vpfx}.source.commit must be a 40-char lowercase git SHA`
        );
        if (v.source.path !== undefined) {
          assert(typeof v.source.path === 'string' && !v.source.path.startsWith('/') && !v.source.path.includes('..'), `${vpfx}.source.path invalid`);
        }
      } else {
        throw new Error(`${vpfx}.source.type must be 'npm' or 'git', got ${JSON.stringify(v.source.type)}`);
      }
    }
  }
  return { ok: true, pluginCount: doc.plugins.length };
}

export function validateUpdateManifestObject(doc, fileLabel = 'update.json') {
  assert(doc && typeof doc === 'object' && !Array.isArray(doc), `${fileLabel} must be an object`);
  assert(doc.schema === 1, `${fileLabel}.schema must be 1`);
  assert(typeof doc.name === 'string' && doc.name.trim().length > 0, `${fileLabel}.name required`);
  assert(typeof doc.version === 'string' && SEMVER_RE.test(doc.version), `${fileLabel}.version invalid SemVer`);
  assert(typeof doc.tag === 'string' && /^(?:[0-9A-Za-z._-]+@)?v?[0-9A-Za-z._-]+$/.test(doc.tag), `${fileLabel}.tag invalid`);
  assert(typeof doc.commit === 'string' && LOWER_SHA40_RE.test(doc.commit), `${fileLabel}.commit must be 40-char lowercase SHA`);
  assert(typeof doc.path === 'string' && !doc.path.startsWith('/') && !doc.path.includes('..'), `${fileLabel}.path invalid`);
  validateHttpsUrl(doc.repository, `${fileLabel}.repository`);
  assert(typeof doc.publishedAt === 'string' && !Number.isNaN(Date.parse(doc.publishedAt)), `${fileLabel}.publishedAt must be ISO date`);
  if (doc.engines?.dsh !== undefined) {
    assert(typeof doc.engines.dsh === 'string' && doc.engines.dsh.trim().length > 0, `${fileLabel}.engines.dsh invalid`);
  }
  assert(typeof doc.notes === 'string', `${fileLabel}.notes must be a string`);
  return { ok: true };
}

export function validateRepo(rootDir = ROOT) {
  const indexPath = path.join(rootDir, 'index.json');
  const indexDoc = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
  const indexSummary = validateMarketIndexObject(indexDoc);

  const updatesDir = path.join(rootDir, 'updates');
  const updateFiles = fs.existsSync(updatesDir)
    ? fs.readdirSync(updatesDir).filter((f) => f.endsWith('.json')).sort()
    : [];

  for (const file of updateFiles) {
    const slug = file.replace(/\.json$/, '');
    const manifest = JSON.parse(fs.readFileSync(path.join(updatesDir, file), 'utf8'));
    validateUpdateManifestObject(manifest, `updates/${file}`);
    const match = indexDoc.plugins.find(
      (p) => p.name === manifest.name || slugForPackage(p.name) === slug
    );
    assert(match, `updates/${file} references plugin "${manifest.name}" not found in index.json`);
    const latest = match.versions[0];
    if (latest.source.type === 'git') {
      assert(
        latest.version === manifest.version,
        `updates/${file} version (${manifest.version}) does not match index.json latest (${latest.version})`
      );
      assert(
        latest.source.commit === manifest.commit,
        `updates/${file} commit (${manifest.commit}) does not match index.json latest (${latest.source.commit})`
      );
    } else {
      assert(
        compareSemver(latest.version, manifest.version) >= 0,
        `updates/${file} frozen legacy version (${manifest.version}) must not exceed index.json latest (${latest.version})`
      );
    }
  }

  return {
    ok: true,
    plugins: indexSummary.pluginCount,
    updates: updateFiles.length,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = validateRepo(ROOT);
  console.log(JSON.stringify(result, null, 2));
}
