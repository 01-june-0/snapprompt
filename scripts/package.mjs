#!/usr/bin/env node
/**
 * SnapPrompt release packager & manifest auditor.
 *
 * 1. Runs a clean production build with sourcemaps disabled (`SP_SOURCEMAP=0`).
 * 2. Packages `dist/` into `release/snapprompt-<version>.zip` (zip root = manifest.json)
 *    using only Node built-ins (`node:zlib`, `node:fs`, `node:path`).
 * 3. Reads the generated `.zip` back from disk and audits its entries and
 *    `manifest.json` for Chrome Web Store compliance.
 *
 * Host allowlist extraction:
 *   Reads `src/shared/types.ts` as plain text (no TS runtime needed) and extracts
 *   the string literals inside `export const DEFAULT_ALLOWED_HOSTS = [ ... ];`.
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import ts from 'typescript';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT, 'dist');
const RELEASE_DIR = path.join(ROOT, 'release');
const TYPES_FILE = path.join(ROOT, 'src', 'shared', 'types.ts');
const PKG_FILE = path.join(ROOT, 'package.json');

const EXPECTED_PERMISSIONS = [
  'storage',
  'contextMenus',
  'activeTab',
  'scripting',
  'sidePanel',
];

/* ------------------------------------------------------------------ */
/* Minimal pure-Node ZIP writer & reader (PKZIP 2.0, zero deps)        */
/* ------------------------------------------------------------------ */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function toDosTimeDate(date) {
  const year = Math.max(1980, date.getFullYear());
  const dosTime =
    ((date.getHours() & 0x1f) << 11) |
    ((date.getMinutes() & 0x3f) << 5) |
    ((date.getSeconds() >> 1) & 0x1f);
  const dosDate =
    (((year - 1980) & 0x7f) << 9) |
    (((date.getMonth() + 1) & 0x0f) << 5) |
    (date.getDate() & 0x1f);
  return { dosTime, dosDate };
}

function collectFiles(dir, baseDir = dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFiles(full, baseDir));
    } else if (entry.isFile()) {
      const rel = path.relative(baseDir, full).split(path.sep).join('/');
      results.push({ full, rel });
    }
  }
  results.sort((a, b) => a.rel.localeCompare(b.rel));
  return results;
}

function createZipFromDir(sourceDir, outZipPath) {
  const files = collectFiles(sourceDir);
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const { full, rel } of files) {
    const raw = fs.readFileSync(full);
    const stat = fs.statSync(full);
    const { dosTime, dosDate } = toDosTimeDate(stat.mtime);
    const nameBuf = Buffer.from(rel, 'utf8');
    const checksum = crc32(raw);

    const deflated = zlib.deflateRawSync(raw, { level: 9 });
    const useDeflate = deflated.length < raw.length;
    const method = useDeflate ? 8 : 0;
    const payload = useDeflate ? deflated : raw;

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4); // version needed
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(raw.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // extra len

    localParts.push(localHeader, nameBuf, payload);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4); // version made by
    centralHeader.writeUInt16LE(20, 6); // version needed
    centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 filename
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(raw.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30); // extra len
    centralHeader.writeUInt16LE(0, 32); // comment len
    centralHeader.writeUInt16LE(0, 34); // disk start
    centralHeader.writeUInt16LE(0, 36); // internal attrs
    centralHeader.writeUInt32LE(0, 38); // external attrs
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + payload.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  fs.mkdirSync(path.dirname(outZipPath), { recursive: true });
  fs.writeFileSync(outZipPath, Buffer.concat([...localParts, centralDir, eocd]));
}

function readZip(zipPath) {
  const buf = fs.readFileSync(zipPath);

  // Locate End of Central Directory signature (0x06054b50) from the end.
  let eocdOffset = -1;
  const minOffset = Math.max(0, buf.length - 65557);
  for (let i = buf.length - 22; i >= minOffset; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error(`Invalid ZIP archive (missing EOCD): ${zipPath}`);
  }

  const entryCount = buf.readUInt16LE(eocdOffset + 10);
  const cdOffset = buf.readUInt32LE(eocdOffset + 16);
  const entries = new Map();

  let pos = cdOffset;
  for (let i = 0; i < entryCount; i++) {
    if (buf.readUInt32LE(pos) !== 0x02014b50) {
      throw new Error(`Invalid ZIP central directory header at offset ${pos}`);
    }
    const method = buf.readUInt16LE(pos + 10);
    const expectedCrc = buf.readUInt32LE(pos + 16);
    const compressedSize = buf.readUInt32LE(pos + 20);
    const uncompressedSize = buf.readUInt32LE(pos + 24);
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    const localOffset = buf.readUInt32LE(pos + 42);
    const name = buf.subarray(pos + 46, pos + 46 + nameLen).toString('utf8');

    entries.set(name, {
      name,
      method,
      expectedCrc,
      compressedSize,
      uncompressedSize,
      localOffset,
    });
    pos += 46 + nameLen + extraLen + commentLen;
  }

  function extract(name) {
    const entry = entries.get(name);
    if (!entry) return null;
    const off = entry.localOffset;
    if (buf.readUInt32LE(off) !== 0x04034b50) {
      throw new Error(`Invalid ZIP local header for ${name}`);
    }
    const localNameLen = buf.readUInt16LE(off + 26);
    const localExtraLen = buf.readUInt16LE(off + 28);
    const dataStart = off + 30 + localNameLen + localExtraLen;
    const compressed = buf.subarray(dataStart, dataStart + entry.compressedSize);
    const raw = entry.method === 8 ? zlib.inflateRawSync(compressed) : Buffer.from(compressed);
    const actualCrc = crc32(raw);
    if (actualCrc !== entry.expectedCrc) {
      throw new Error(`CRC mismatch for ${name}: expected ${entry.expectedCrc}, got ${actualCrc}`);
    }
    return raw;
  }

  return { entries, extract };
}

/* ------------------------------------------------------------------ */
/* TS-free extraction of DEFAULT_ALLOWED_HOSTS from src/shared/types.ts*/
/* ------------------------------------------------------------------ */

function extractDefaultAllowedHosts(typesPath) {
  const src = fs.readFileSync(typesPath, 'utf8');
  const match = src.match(/export\s+const\s+DEFAULT_ALLOWED_HOSTS\s*=\s*\[([\s\S]*?)\];/);
  if (!match) {
    throw new Error(`Could not locate DEFAULT_ALLOWED_HOSTS in ${typesPath}`);
  }
  const hosts = [];
  for (const m of match[1].matchAll(/['"]([^'"]+)['"]/g)) {
    hosts.push(m[1]);
  }
  if (hosts.length === 0) {
    throw new Error(`DEFAULT_ALLOWED_HOSTS in ${typesPath} parsed as empty`);
  }
  return hosts;
}

function globToRegExp(pattern) {
  const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
  return new RegExp(`^${escaped}$`);
}

function hasDynamicImport(node) {
  return (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword)
    || ts.forEachChild(node, hasDynamicImport);
}

/* ------------------------------------------------------------------ */
/* Audit                                                              */
/* ------------------------------------------------------------------ */

function auditManifestLocales(manifest, fileList, extract) {
  const errors = [];
  const manifestKeys = new Set(
    Array.from(JSON.stringify(manifest).matchAll(/__MSG_([a-zA-Z0-9_@]+?)__/g), ([, key]) => key),
  );
  const englishPath = '_locales/en/messages.json';
  const catalogPaths = new Set([
    englishPath,
    '_locales/ko/messages.json',
    '_locales/ja/messages.json',
    '_locales/zh_CN/messages.json',
    ...fileList.filter((file) => /^_locales\/[^/]+\/messages\.json$/.test(file)),
  ]);
  let englishKeys;

  for (const catalogPath of catalogPaths) {
    const raw = extract(catalogPath);
    if (!raw) {
      errors.push(`${catalogPath} is missing from the zip.`);
      continue;
    }

    let catalog;
    try {
      catalog = JSON.parse(raw.toString('utf8'));
    } catch (err) {
      errors.push(`${catalogPath} is not valid JSON: ${err.message}`);
      continue;
    }
    if (catalog === null || typeof catalog !== 'object' || Array.isArray(catalog)) {
      errors.push(`${catalogPath} must contain a JSON object.`);
      continue;
    }

    const keys = new Set(Object.keys(catalog));
    const missingManifestKeys = [...manifestKeys].filter((key) => !keys.has(key));
    if (missingManifestKeys.length) {
      errors.push(`${catalogPath} is missing manifest message keys: ${missingManifestKeys.join(', ')}.`);
    }

    if (catalogPath === englishPath) {
      englishKeys = keys;
    } else if (englishKeys) {
      const missing = [...englishKeys].filter((key) => !keys.has(key));
      const extra = [...keys].filter((key) => !englishKeys.has(key));
      if (missing.length || extra.length) {
        errors.push(
          `${catalogPath} keys differ from en: missing [${missing.join(', ')}], extra [${extra.join(', ')}].`,
        );
      }
    }
  }

  return errors;
}

function auditZip(zipPath, expectedVersion) {
  const errors = [];
  const { entries, extract } = readZip(zipPath);
  const fileList = [...entries.keys()].sort();
  const fileSet = new Set(fileList);

  // 1. manifest.json must be at zip root
  const manifestBuf = extract('manifest.json');
  if (!manifestBuf) {
    errors.push('manifest.json is missing from the root of the zip.');
    return { errors, fileList, manifest: null };
  }

  let manifest;
  try {
    manifest = JSON.parse(manifestBuf.toString('utf8'));
  } catch (err) {
    errors.push(`manifest.json is not valid JSON: ${err.message}`);
    return { errors, fileList, manifest: null };
  }

  errors.push(...auditManifestLocales(manifest, fileList, extract));

  // Version consistency check
  if (manifest.version !== expectedVersion) {
    errors.push(
      `manifest.version (${manifest.version}) does not match package.json version (${expectedVersion}).`,
    );
  }

  // 2. Permissions must be exact
  const actualPerms = Array.isArray(manifest.permissions) ? manifest.permissions : [];
  const expectedSet = new Set(EXPECTED_PERMISSIONS);
  const actualSet = new Set(actualPerms);
  const missingPerms = EXPECTED_PERMISSIONS.filter((p) => !actualSet.has(p));
  const extraPerms = actualPerms.filter((p) => !expectedSet.has(p));
  if (missingPerms.length || extraPerms.length || actualPerms.length !== expectedSet.size) {
    errors.push(
      `permissions mismatch: expected exactly {${EXPECTED_PERMISSIONS.join(', ')}}, ` +
        `got [${actualPerms.join(', ')}]`,
    );
  }

  // 3. No host_permissions or optional_host_permissions
  if ('host_permissions' in manifest) {
    errors.push(`Forbidden manifest key present: host_permissions (${JSON.stringify(manifest.host_permissions)})`);
  }
  if ('optional_host_permissions' in manifest) {
    errors.push(
      `Forbidden manifest key present: optional_host_permissions (${JSON.stringify(manifest.optional_host_permissions)})`,
    );
  }

  // 4. No .map files in the zip
  const mapFiles = fileList.filter((f) => f.endsWith('.map'));
  if (mapFiles.length > 0) {
    errors.push(`Found ${mapFiles.length} sourcemap (.map) file(s) in zip: ${mapFiles.join(', ')}`);
  }

  // 5. content_scripts js/css files must exist in zip and not be .map
  const contentScripts = Array.isArray(manifest.content_scripts) ? manifest.content_scripts : [];
  if (contentScripts.length === 0) {
    errors.push('manifest.content_scripts is empty.');
  }
  if (contentScripts[0] && contentScripts[0].js?.length !== 1) {
    errors.push('content_scripts[0].js must reference exactly one bundle.');
  }
  for (let i = 0; i < contentScripts.length; i++) {
    const cs = contentScripts[i];
    for (const field of ['js', 'css']) {
      for (const rel of cs[field] ?? []) {
        if (rel.endsWith('.map')) {
          errors.push(`content_scripts[${i}].${field} references sourcemap: ${rel}`);
        }
        if (!fileSet.has(rel)) {
          errors.push(`content_scripts[${i}].${field} references missing file not in zip: ${rel}`);
        } else if (field === 'js') {
          const script = ts.createSourceFile(rel, extract(rel).toString('utf8'), ts.ScriptTarget.Latest, false, ts.ScriptKind.JS);
          if (ts.isExternalModule(script) || hasDynamicImport(script)) {
            errors.push(`content_scripts[${i}].js must be a classic script without module syntax: ${rel}`);
          }
        }
      }
    }
  }

  // 6. web_accessible_resources must have narrow matches and resolve to packaged files.
  const warEntries = Array.isArray(manifest.web_accessible_resources)
    ? manifest.web_accessible_resources
    : [];
  for (let i = 0; i < warEntries.length; i++) {
    const war = warEntries[i];
    for (const pattern of war.matches ?? []) {
      if (pattern === '<all_urls>' || /^[^:]+:\/\/\*(?:\.[^./:]+)?(?:\/|$)/.test(pattern) || pattern === 'file:///*') {
        errors.push(`web_accessible_resources[${i}] contains overly broad match "${pattern}".`);
      }
    }
    for (const res of war.resources ?? []) {
      if (res.endsWith('.map')) {
        errors.push(`web_accessible_resources[${i}] references sourcemap: ${res}`);
        continue;
      }
      if (res.includes('*')) {
        const re = globToRegExp(res);
        const matched = fileList.some((f) => re.test(f));
        if (!matched) {
          errors.push(`web_accessible_resources[${i}] glob "${res}" matches no files in zip.`);
        }
      } else if (!fileSet.has(res)) {
        errors.push(`web_accessible_resources[${i}] references missing file not in zip: ${res}`);
      }
    }
  }

  // 7. content_scripts matches must correspond to DEFAULT_ALLOWED_HOSTS in src/shared/types.ts.
  //    Every host in DEFAULT_ALLOWED_HOSTS must appear as `https://<host>/*`.
  //    Every manifest match must be `https://<host>/*` where `<host>` is either in
  //    DEFAULT_ALLOWED_HOSTS or `www.<host>` for a host in DEFAULT_ALLOWED_HOSTS
  //    (e.g. `https://www.perplexity.ai/*` for `perplexity.ai`, matching runtime hostMatches()).
  const defaultHosts = extractDefaultAllowedHosts(TYPES_FILE);
  const defaultHostSet = new Set(defaultHosts);
  const allMatches = contentScripts.flatMap((cs) => cs.matches ?? []);
  const matchSet = new Set(allMatches);

  for (const host of defaultHosts) {
    const expectedPattern = `https://${host}/*`;
    if (!matchSet.has(expectedPattern)) {
      errors.push(
        `content_scripts.matches is missing required pattern "${expectedPattern}" for DEFAULT_ALLOWED_HOSTS entry "${host}".`,
      );
    }
  }

  for (const pattern of allMatches) {
    const m = pattern.match(/^https:\/\/([a-z0-9.-]+)\/\*$/);
    if (!m) {
      errors.push(
        `content_scripts.matches contains invalid or overly broad pattern "${pattern}" (expected https://<host>/*).`,
      );
      continue;
    }
    const hostname = m[1];
    const baseHost = hostname.startsWith('www.') ? hostname.slice(4) : null;
    if (!defaultHostSet.has(hostname) && !(baseHost && defaultHostSet.has(baseHost))) {
      errors.push(
        `content_scripts.matches contains host "${hostname}" (${pattern}) not in DEFAULT_ALLOWED_HOSTS.`,
      );
    }
  }

  return { errors, fileList, manifest, defaultHosts, allMatches };
}

/* ------------------------------------------------------------------ */
/* Main                                                               */
/* ------------------------------------------------------------------ */

function main() {
  const pkg = JSON.parse(fs.readFileSync(PKG_FILE, 'utf8'));
  const zipName = `snapprompt-${pkg.version}.zip`;
  const zipPath = path.join(RELEASE_DIR, zipName);

  console.log(`[package] Building SnapPrompt v${pkg.version} without sourcemaps (SP_SOURCEMAP=0)...`);
  const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  execFileSync(npmCmd, ['run', 'build'], {
    cwd: ROOT,
    stdio: 'inherit',
    env: { ...process.env, SP_SOURCEMAP: '0' },
  });

  if (fs.existsSync(zipPath)) {
    fs.unlinkSync(zipPath);
  }

  console.log(`[package] Creating ${path.relative(ROOT, zipPath)} from dist/...`);
  createZipFromDir(DIST_DIR, zipPath);

  console.log(`[package] Auditing ${path.relative(ROOT, zipPath)}...`);
  const { errors, fileList, manifest, defaultHosts, allMatches } = auditZip(zipPath, pkg.version);

  if (errors.length > 0) {
    console.error(`\n[audit] FAILED with ${errors.length} error(s):`);
    for (const err of errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }

  const stat = fs.statSync(zipPath);
  console.log(`[audit] PASS — all checks passed for ${zipName}`);
  console.log(`  - version:     ${manifest.version}`);
  console.log(`  - files:       ${fileList.length} (0 .map files)`);
  console.log(`  - size:        ${(stat.size / 1024).toFixed(1)} KB`);
  console.log(`  - permissions: [${manifest.permissions.join(', ')}]`);
  console.log(`  - host_perms:  none`);
  console.log(`  - cs bundle:   ${manifest.content_scripts[0].js[0]} (classic script)`);
  console.log(
    `  - cs matches:  ${allMatches.length} patterns matching ${defaultHosts.length} DEFAULT_ALLOWED_HOSTS`,
  );
  console.log(`  - WAR entries: ${manifest.web_accessible_resources?.length ?? 0} (all references verified)`);
}

main();
