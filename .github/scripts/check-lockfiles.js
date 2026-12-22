#!/usr/bin/env node
'use strict';

/**
 * Supply-chain checks for every package-lock.json in the repository.
 * Fails CI when a lockfile:
 *   - downloads a package from anywhere other than the npm registry (git, URL, tarball),
 *   - has a package without an integrity hash,
 *   - adds a package with an install script that is not on the allowlist,
 *   - contains a package version known to be malicious,
 *   - is out of sync with its package.json.
 *
 * Uses only Node built-ins so it runs before `npm ci`.
 * Usage: node .github/scripts/check-lockfiles.js [dir ...]
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const DEFAULT_DIRS = ['App', 'relayer-service', 'Blockchain'];
const REGISTRY = 'https://registry.npmjs.org/';

// Packages allowed to run install scripts. Keep this list short and review additions.
// ignore-scripts=true in each .npmrc stops them from running anyway.
const INSTALL_SCRIPT_ALLOWLIST = new Set(['fsevents']);

// Versions from publicly reported npm compromises. Not complete: it catches a
// reintroduced known-bad version. Registry signatures are checked separately
// with `npm audit signatures`.
const KNOWN_BAD = {
  chalk: ['5.6.1'], debug: ['4.4.2'], 'ansi-styles': ['6.2.2'], 'strip-ansi': ['7.1.1'],
  'color-convert': ['3.1.1'], 'color-name': ['2.0.1'], 'supports-color': ['10.2.1'],
  'wrap-ansi': ['9.0.1'], 'ansi-regex': ['6.2.1'], 'slice-ansi': ['7.1.1'], 'color-string': ['2.1.1'],
  'simple-swizzle': ['0.2.3'], 'error-ex': ['1.3.3'], 'is-arrayish': ['0.3.3'], backslash: ['0.2.1'],
  'chalk-template': ['1.1.1'], 'has-ansi': ['6.0.1'], 'supports-hyperlinks': ['4.1.1'],
  '@ctrl/tinycolor': ['4.1.1', '4.1.2'], 'eslint-config-prettier': ['8.10.1', '9.1.1', '10.1.6', '10.1.7'],
  'eslint-plugin-prettier': ['4.2.2', '4.2.3'], synckit: ['0.11.9'], '@pkgr/core': ['0.2.8'],
  'napi-postinstall': ['0.3.1'], is: ['3.3.1', '5.0.0'], nx: ['20.9.0', '20.10.0', '20.11.0', '20.12.0', '21.5.0', '21.6.0', '21.7.0', '21.8.0'],
  '@solana/web3.js': ['1.95.6', '1.95.7'], xrpl: ['2.14.2', '4.2.1', '4.2.2', '4.2.3', '4.2.4'],
  'posthog-node': ['4.18.1', '5.11.3', '5.13.3'], 'posthog-js': ['1.297.3'],
  '@asyncapi/specs': ['6.8.2', '6.9.1', '6.10.1', '6.11.1'], 'ua-parser-js': ['0.7.29', '0.8.0', '1.0.0'],
  coa: ['2.0.3', '2.0.4', '2.1.1', '2.1.3', '3.0.1', '3.1.3'], rc: ['1.2.9', '1.3.9', '2.3.9'],
  'node-ipc': ['9.2.2', '10.1.1', '10.1.2', '10.1.3', '11.0.0'], 'event-stream': ['3.3.6'], 'flatmap-stream': ['0.1.1'],
};

function packageName(lockPath, meta) {
  if (meta.name) return meta.name;
  const idx = lockPath.lastIndexOf('node_modules/');
  return idx === -1 ? lockPath : lockPath.slice(idx + 'node_modules/'.length);
}

function sameDeps(a = {}, b = {}) {
  const ka = Object.keys(a).sort();
  const kb = Object.keys(b).sort();
  return ka.length === kb.length && ka.every((k, i) => k === kb[i] && a[k] === b[k]);
}

function checkDir(dir) {
  const errors = [];
  const lockFile = path.join(ROOT, dir, 'package-lock.json');
  const pkgFile = path.join(ROOT, dir, 'package.json');
  if (!fs.existsSync(lockFile)) return [`${dir}: package-lock.json is missing`];

  const lock = JSON.parse(fs.readFileSync(lockFile, 'utf8'));
  const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8'));

  if (lock.lockfileVersion < 2 || !lock.packages) {
    return [`${dir}: lockfileVersion ${lock.lockfileVersion} is not supported; regenerate with npm 7+`];
  }

  const rootEntry = lock.packages[''] || {};
  for (const field of ['dependencies', 'devDependencies', 'optionalDependencies']) {
    if (!sameDeps(pkg[field], rootEntry[field])) {
      errors.push(`${dir}: package.json ${field} do not match package-lock.json; run npm install and commit the lockfile`);
    }
  }

  for (const [lockPath, meta] of Object.entries(lock.packages)) {
    if (!lockPath || meta.link) continue; // root project or a local workspace link
    const name = packageName(lockPath, meta);
    const label = `${dir}: ${name}@${meta.version || '?'}`;

    if (meta.resolved && !meta.resolved.startsWith(REGISTRY)) {
      errors.push(`${label} is downloaded from ${meta.resolved}, not the npm registry`);
    }
    if (meta.resolved && !meta.integrity) {
      errors.push(`${label} has no integrity hash`);
    }
    if (!meta.resolved && !meta.inBundle) {
      errors.push(`${label} has no resolved URL`);
    }
    if (meta.hasInstallScript && !INSTALL_SCRIPT_ALLOWLIST.has(name)) {
      errors.push(`${label} has an install script and is not on the allowlist in .github/scripts/check-lockfiles.js`);
    }
    if ((KNOWN_BAD[name] || []).includes(meta.version)) {
      errors.push(`${label} is a known malicious version`);
    }
  }
  return errors;
}

const dirs = process.argv.length > 2 ? process.argv.slice(2) : DEFAULT_DIRS;
const errors = dirs.flatMap(checkDir);

if (errors.length) {
  console.error(`Lockfile check failed (${errors.length} problem${errors.length === 1 ? '' : 's'}):`);
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}
console.log(`Lockfile check passed for: ${dirs.join(', ')}`);
