#!/usr/bin/env node
/**
 * scripts/sync-dsh-version.mjs
 * Single-point probe of `@deepseek-ai/dsh` on npm and compatibility audit / updater
 * across all plugins under `plugins/*`.
 *
 * Usage:
 *   node scripts/sync-dsh-version.mjs [--check] [--include-alpha] [--json-out <file>]
 *   node scripts/sync-dsh-version.mjs --target <ver> [--apply] [--json-out <file>]
 *   node scripts/sync-dsh-version.mjs --manifest-file <registry.json> [--check] [--apply]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compareSemver } from './validate-index.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DEFAULT_PLUGINS = ['dsh-redmine', 'dsh-keystone', 'dsh-prompt-assist'];
const SEMVER_RE = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/;

function parseSemver(raw) {
  const m = SEMVER_RE.exec(String(raw || '').trim());
  if (!m) return null;
  return {
    raw: String(raw).trim().replace(/^v/, ''),
    major: Number(m[1]),
    minor: Number(m[2]),
    patch: Number(m[3]),
    prerelease: m[4] ? m[4].split('.') : [],
  };
}

function isAlphaOrBeta(version) {
  return /-(?:alpha|beta|canary|dev)(?:[.-]|$)/i.test(version);
}

export function satisfiesDshRange(version, rangeStr) {
  const target = parseSemver(version);
  if (!target) return false;
  const clauses = String(rangeStr || '')
    .split('||')
    .map((s) => s.trim())
    .filter(Boolean);
  if (clauses.length === 0) return false;

  return clauses.some((clause) => {
    const tokens = clause.split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return false;
    return tokens.every((token) => {
      const m = /^(>=|<=|>|<|=)?(.+)$/.exec(token);
      if (!m) return false;
      const op = m[1] || '=';
      const bound = parseSemver(m[2]);
      if (!bound) return false;
      const cmp = compareSemver(target.raw, bound.raw);
      if (op === '>=' && cmp < 0) return false;
      if (op === '>' && cmp <= 0) return false;
      if (op === '<=' && cmp > 0) return false;
      if (op === '<' && cmp >= 0) return false;
      if (op === '=' && cmp !== 0) return false;
      return true;
    });
  });
}

export function computeExtendedRange(currentRange, targetVersion) {
  const v = parseSemver(targetVersion);
  if (!v) throw new Error(`Invalid target version: ${targetVersion}`);
  if (satisfiesDshRange(v.raw, currentRange)) return String(currentRange).trim();

  const ceiling = `<${v.major}.${v.minor}.${v.patch + 1}-0`;
  const clauses = String(currentRange || '')
    .split('||')
    .map((s) => s.trim())
    .filter(Boolean);
  if (clauses.length === 0) {
    return `>=${v.raw} ${ceiling}`;
  }

  const last = clauses[clauses.length - 1];
  const lowerToken = last.split(/\s+/).find((t) => t.startsWith('>='));
  if (lowerToken && compareSemver(v.raw, lowerToken.slice(2)) >= 0) {
    clauses[clauses.length - 1] = `${lowerToken} ${ceiling}`;
    return clauses.join(' || ');
  }

  clauses.push(`>=${v.raw} ${ceiling}`);
  return clauses.join(' || ');
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function writeJson(filePath, data) {
  fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}

function maybeUpdatePromptAssistPeers(pkg, targetVersion) {
  const v = parseSemver(targetVersion);
  if (!v) return false;
  let changed = false;
  const minorPrefix = `^${v.major}.${v.minor}.`;
  for (const field of ['peerDependencies', 'devDependencies']) {
    const map = pkg[field];
    if (!map || typeof map !== 'object') continue;
    const cur = map['@deepseek-ai/dsh-typert-protocol'];
    if (typeof cur === 'string' && !cur.includes(minorPrefix)) {
      map['@deepseek-ai/dsh-typert-protocol'] = `${cur} || ^${v.raw}`;
      changed = true;
    }
  }
  return changed;
}

function applyPluginUpdate(rootDir, slug, targetVersion) {
  const pluginDir = path.join(rootDir, 'plugins', slug);
  const pkgPath = path.join(pluginDir, 'package.json');
  const pkg = readJson(pkgPath);
  const previousRange = String(pkg.engines?.dsh || '').trim();
  const nextRange = computeExtendedRange(previousRange, targetVersion);
  if (nextRange === previousRange) {
    return { slug, updated: false, previousRange, nextRange };
  }

  pkg.engines = { ...(pkg.engines || {}), dsh: nextRange };
  if (slug === 'dsh-prompt-assist') {
    maybeUpdatePromptAssistPeers(pkg, targetVersion);
  }
  writeJson(pkgPath, pkg);

  const lockPath = path.join(pluginDir, 'package-lock.json');
  if (fs.existsSync(lockPath)) {
    const lock = readJson(lockPath);
    if (lock.packages?.['']) {
      lock.packages[''].engines = { ...(lock.packages[''].engines || {}), dsh: nextRange };
      if (slug === 'dsh-prompt-assist') {
        for (const field of ['peerDependencies', 'devDependencies']) {
          if (pkg[field] && lock.packages[''][field]) {
            lock.packages[''][field] = { ...pkg[field] };
          }
        }
      }
      writeJson(lockPath, lock);
    }
  }

  if (slug === 'dsh-keystone') {
    const syncFiles = [
      'scripts/check.mjs',
      'README.md',
      'test/dsh-023-compat.test.js',
      'test/dsh-030-compat.test.js',
    ];
    for (const rel of syncFiles) {
      const abs = path.join(pluginDir, rel);
      if (!fs.existsSync(abs)) continue;
      const content = fs.readFileSync(abs, 'utf8');
      if (previousRange && content.includes(previousRange)) {
        fs.writeFileSync(abs, content.replaceAll(previousRange, nextRange), 'utf8');
      }
    }
  }

  return { slug, updated: true, previousRange, nextRange };
}

async function resolveTargetFromRegistry({ registry, includeAlpha, manifestFile }) {
  let doc;
  if (manifestFile) {
    doc = readJson(path.resolve(manifestFile));
  } else {
    const url = `${registry.replace(/\/+$/, '')}/@deepseek-ai%2fdsh`;
    const res = await fetch(url, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) {
      throw new Error(`Registry lookup failed: HTTP ${res.status} from ${url}`);
    }
    doc = await res.json();
  }

  const versions = Object.keys(doc.versions || {})
    .filter((v) => parseSemver(v) && (includeAlpha || !isAlphaOrBeta(v)))
    .sort(compareSemver);
  const latest = versions.at(-1) || null;
  const distTags = doc['dist-tags'] || {};
  const schemasteryHostRange =
    (latest && doc.versions?.[latest]?.dependencies?.['@deepseek-ai/schemastery']) || '';

  return { targetVersion: latest, distTags, schemasteryHostRange };
}

function parseCliArgs(argv) {
  const getVal = (flag) => {
    const i = argv.indexOf(flag);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  return {
    check: argv.includes('--check'),
    apply: argv.includes('--apply'),
    includeAlpha: argv.includes('--include-alpha'),
    offline: argv.includes('--offline'),
    target: getVal('--target'),
    manifestFile: getVal('--manifest-file'),
    jsonOut: getVal('--json-out'),
    registry: getVal('--registry') || process.env.DSH_NPM_REGISTRY || 'https://registry.npmjs.org',
  };
}

export async function runSyncDshVersion(rootDir = ROOT, opts = {}) {
  const plugins = DEFAULT_PLUGINS.filter((slug) =>
    fs.existsSync(path.join(rootDir, 'plugins', slug, 'package.json'))
  );
  if (plugins.length === 0) {
    throw new Error(`No plugin manifests found under ${path.join(rootDir, 'plugins')}`);
  }

  let targetVersion = opts.target || null;
  let distTags = {};
  let schemasteryHostRange = '';

  if (!targetVersion && !opts.offline) {
    const resolved = await resolveTargetFromRegistry({
      registry: opts.registry || 'https://registry.npmjs.org',
      includeAlpha: Boolean(opts.includeAlpha),
      manifestFile: opts.manifestFile,
    });
    targetVersion = resolved.targetVersion;
    distTags = resolved.distTags;
    schemasteryHostRange = resolved.schemasteryHostRange;
  }

  const results = [];
  for (const slug of plugins) {
    const pkg = readJson(path.join(rootDir, 'plugins', slug, 'package.json'));
    const currentRange = String(pkg.engines?.dsh || '').trim();
    const covered = targetVersion ? satisfiesDshRange(targetVersion, currentRange) : true;
    const suggestedRange = targetVersion && !covered
      ? computeExtendedRange(currentRange, targetVersion)
      : currentRange;

    let applied = false;
    if (opts.apply && targetVersion && !covered) {
      const updateRes = applyPluginUpdate(rootDir, slug, targetVersion);
      applied = updateRes.updated;
    }

    results.push({
      slug,
      name: pkg.name,
      version: pkg.version,
      previousEnginesDsh: currentRange,
      nextEnginesDsh: applied ? suggestedRange : currentRange,
      suggestedEnginesDsh: suggestedRange,
      covered: applied ? true : covered,
      updated: applied,
    });
  }

  const allCovered = results.every((r) => r.covered);
  return {
    ok: allCovered,
    checkedAt: new Date().toISOString(),
    targetDshVersion: targetVersion,
    distTags,
    schemasteryHostRange,
    plugins: results,
  };
}

async function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  const report = await runSyncDshVersion(ROOT, opts);
  if (opts.jsonOut) {
    fs.writeFileSync(path.resolve(opts.jsonOut), `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  }
  console.log(JSON.stringify(report, null, 2));
  if (!report.ok) {
    process.exitCode = 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`[sync-dsh-version:FAIL] ${err?.message || err}`);
    process.exit(3);
  });
}
