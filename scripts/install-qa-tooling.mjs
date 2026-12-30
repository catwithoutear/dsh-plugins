#!/usr/bin/env node
/**
 * Link `tools/dsh-desktop-qa` and `skills/dsh-plugin-qa` from this repository
 * into the user's local bin and agent skills directories.
 *
 * Usage:
 *   node scripts/install-qa-tooling.mjs [--dry-run] [--check] [--force]
 *     [--bin-dir <path>] [--skills-dir <path>]
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

export function parseArgs(argv) {
  const opts = {
    dryRun: false,
    check: false,
    force: false,
    binDir: path.join(os.homedir(), '.local', 'bin'),
    skillsDir: path.join(os.homedir(), '.agents', 'skills'),
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') opts.dryRun = true;
    else if (arg === '--check') opts.check = true;
    else if (arg === '--force') opts.force = true;
    else if (arg === '--bin-dir' && argv[i + 1]) opts.binDir = path.resolve(argv[++i]);
    else if (arg === '--skills-dir' && argv[i + 1]) opts.skillsDir = path.resolve(argv[++i]);
    else throw new Error(`Unknown argument: ${arg}`);
  }
  return opts;
}

export function planMappings(rootDir = ROOT, opts = {}) {
  const binDir = opts.binDir ?? path.join(os.homedir(), '.local', 'bin');
  const skillsDir = opts.skillsDir ?? path.join(os.homedir(), '.agents', 'skills');
  return [
    {
      kind: 'file',
      source: path.join(rootDir, 'tools', 'dsh-desktop-qa'),
      target: path.join(binDir, 'dsh-desktop-qa'),
    },
    {
      kind: 'dir',
      source: path.join(rootDir, 'skills', 'dsh-plugin-qa'),
      target: path.join(skillsDir, 'dsh-plugin-qa'),
    },
  ];
}

function inspectEntry(mapping) {
  const expected = fs.realpathSync(mapping.source);
  try {
    const lst = fs.lstatSync(mapping.target);
    if (lst.isSymbolicLink()) {
      const resolved = path.resolve(path.dirname(mapping.target), fs.readlinkSync(mapping.target));
      const same = fs.existsSync(resolved) && fs.realpathSync(resolved) === expected;
      return { exists: true, isSymlink: true, matches: same, current: resolved };
    }
    return { exists: true, isSymlink: false, matches: false, current: mapping.target };
  } catch (err) {
    if (err.code === 'ENOENT') return { exists: false, isSymlink: false, matches: false, current: null };
    throw err;
  }
}

export function installQaTooling(opts = {}, rootDir = ROOT) {
  const mappings = planMappings(rootDir, opts);
  const results = [];
  for (const m of mappings) {
    if (!fs.existsSync(m.source)) {
      throw new Error(`Missing source asset: ${m.source}`);
    }
    const state = inspectEntry(m);
    if (opts.check) {
      results.push({ ...m, status: state.matches ? 'linked' : state.exists ? 'drift' : 'missing', current: state.current });
      continue;
    }
    if (state.matches) {
      results.push({ ...m, status: 'unchanged' });
      continue;
    }
    if (state.exists && !opts.force) {
      throw new Error(`Target already exists and is not linked to ${m.source}: ${m.target} (pass --force to replace)`);
    }
    if (opts.dryRun) {
      results.push({ ...m, status: state.exists ? 'would-replace' : 'would-link' });
      continue;
    }
    fs.mkdirSync(path.dirname(m.target), { recursive: true });
    if (state.exists) {
      fs.rmSync(m.target, { recursive: true, force: true });
    }
    if (m.kind === 'file') {
      fs.chmodSync(m.source, 0o755);
    }
    fs.symlinkSync(m.source, m.target);
    results.push({ ...m, status: state.exists ? 'replaced' : 'linked' });
  }
  return results;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const opts = parseArgs(process.argv.slice(2));
  const results = installQaTooling(opts, ROOT);
  console.log(JSON.stringify({ ok: results.every((r) => r.status !== 'drift' && r.status !== 'missing'), results }, null, 2));
  if (opts.check && results.some((r) => r.status !== 'linked')) {
    process.exit(1);
  }
}
