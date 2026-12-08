'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const builtins = new Set(require('module').builtinModules);

const EXT = ['', '.js', '.mjs', '.cjs', '.json', '/index.js', '/index.mjs', '/index.cjs'];
const isFile = (f) => { try { return fs.statSync(f).isFile(); } catch { return false; } };
const resolveFile = (f) => EXT.map((e) => f + e).find(isFile);
const packageName = (spec) => spec.split('/').slice(0, spec.startsWith('@') ? 2 : 1).join('/');

function pickExport(value) {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.map(pickExport).find(Boolean);
  if (value) for (const c of ['browser', 'import', 'module', 'default', 'require', 'node']) { const r = value[c] && pickExport(value[c]); if (r) return r; }
  return undefined;
}

function resolve(spec, fromDir) {
  if (spec.startsWith('.')) return resolveFile(path.resolve(fromDir, spec));
  const name = packageName(spec);
  for (let dir = fromDir; ; dir = path.dirname(dir)) {
    const root = path.join(dir, 'node_modules', name);
    if (fs.existsSync(path.join(root, 'package.json'))) {
      const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
      const sub = '.' + spec.slice(name.length);
      const map = pkg.exports;
      if (map) {
        const dotted = typeof map === 'object' && Object.keys(map).some((k) => k.startsWith('.'));
        const target = pickExport(dotted ? map[sub] : sub === '.' ? map : undefined);
        if (target) return resolveFile(path.join(root, target));
      }
      return resolveFile(path.join(root, sub !== '.' ? sub : pkg.module || pkg.main || 'index.js'));
    }
    if (dir === path.dirname(dir)) return undefined;
  }
}

/** Approximate size: every file reachable from the entry, unminified, plus its gzip size. */
function measure(spec, fromDir, maxFiles = 800) {
  if (spec.startsWith('.') || spec.startsWith('node:') || builtins.has(packageName(spec))) return null;
  const entry = resolve(spec, fromDir);
  if (!entry) return null;
  const ts = require('typescript');
  const seen = new Set();
  const queue = [entry];
  let bytes = 0;
  let gzip = 0;
  while (queue.length && seen.size < maxFiles) {
    const file = queue.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    const data = fs.readFileSync(file);
    bytes += data.length;
    gzip += zlib.gzipSync(data).length;
    if (file.endsWith('.json')) continue;
    for (const { fileName } of ts.preProcessFile(data.toString('utf8'), true, true).importedFiles) {
      if (fileName.startsWith('node:') || builtins.has(packageName(fileName))) continue;
      const next = resolve(fileName, path.dirname(file));
      if (next) queue.push(next);
    }
  }
  return { bytes, gzip, files: seen.size, partial: queue.length > 0 };
}

function importsIn(code, fileName) {
  const { ts, parse, walk } = require('./ast');
  const sf = parse(code, fileName);
  const out = [];
  walk(sf, (n) => {
    let spec = null;
    if (ts.isImportDeclaration(n) && !(n.importClause && n.importClause.isTypeOnly)) spec = n.moduleSpecifier;
    if (ts.isCallExpression(n) && (n.expression.kind === ts.SyntaxKind.ImportKeyword || n.expression.getText(sf) === 'require')) spec = n.arguments[0];
    if (spec && ts.isStringLiteral(spec)) out.push({ name: spec.text, line: sf.getLineAndCharacterOfPosition(spec.getStart(sf)).line });
  });
  return out;
}

module.exports = { measure, importsIn };
