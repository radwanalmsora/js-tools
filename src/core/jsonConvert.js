'use strict';
const isId = (k) => /^[A-Za-z_$][\w$]*$/.test(k);
const str = (s) => `'${JSON.stringify(s).slice(1, -1).replace(/\\"/g, '"').replace(/'/g, "\\'")}'`;
const key = (k) => (k === '__proto__' ? "['__proto__']" : isId(k) ? k : str(k));

function literal(v, indent = '') {
  const next = indent + '  ';
  if (typeof v === 'string') return str(v);
  if (Array.isArray(v)) return v.length ? `[\n${v.map((x) => next + literal(x, next)).join(',\n')},\n${indent}]` : '[]';
  if (v && typeof v === 'object') {
    const keys = Object.keys(v);
    return keys.length ? `{\n${keys.map((k) => `${next}${key(k)}: ${literal(v[k], next)}`).join(',\n')},\n${indent}}` : '{}';
  }
  return String(v);
}

const toObject = (json, name = 'data') => `const ${name} = ${literal(JSON.parse(json))};\n`;

function toInterfaces(json, rootName = 'Root') {
  const data = JSON.parse(json);
  const out = [];
  const used = new Set();
  const pascal = (s) => {
    const n = s.replace(/[^A-Za-z0-9]+/g, ' ').trim().split(' ').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join('');
    return /^[A-Za-z]/.test(n) ? n : 'Type' + n;
  };
  const unique = (base) => { let n = base; for (let i = 2; used.has(n); i++) n = base + i; used.add(n); return n; };
  const union = (values, name) => {
    const objects = values.filter((v) => v && typeof v === 'object' && !Array.isArray(v));
    const arrays = values.filter(Array.isArray);
    const types = new Set(values.filter((v) => v === null || typeof v !== 'object').map((v) => (v === null ? 'null' : typeof v)));
    if (objects.length) types.add(declare(objects, name));
    if (arrays.length) {
      const items = [].concat(...arrays);
      const inner = items.length ? union(items, name.replace(/s$/, '') || name) : 'unknown';
      types.add(inner.includes('|') ? `(${inner})[]` : `${inner}[]`);
    }
    return [...types].join(' | ') || 'unknown';
  };
  const declare = (objects, name) => {
    const typeName = unique(pascal(name));
    const index = out.push('') - 1;
    const keys = [...new Set([].concat(...objects.map(Object.keys)))];
    const rows = keys.map((k) => {
      const present = objects.filter((o) => Object.prototype.hasOwnProperty.call(o, k));
      return `  ${isId(k) ? k : JSON.stringify(k)}${present.length < objects.length ? '?' : ''}: ${union(present.map((o) => o[k]), k)};`;
    });
    out[index] = `export interface ${typeName} {\n${rows.join('\n')}\n}`;
    return typeName;
  };
  if (data && typeof data === 'object' && !Array.isArray(data)) declare([data], rootName);
  else {
    used.add(rootName);
    const type = union([data], rootName + 'Item');
    out.unshift(`export type ${rootName} = ${type};`);
  }
  return out.join('\n\n') + '\n';
}

/** Removes insignificant whitespace without re-serialising, so big numbers stay exact. */
function minifyJson(text) {
  JSON.parse(text);
  let out = '';
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inString) {
      out += c;
      if (c === '\\') out += text[++i];
      else if (c === '"') inString = false;
    } else if (!/\s/.test(c)) {
      out += c;
      if (c === '"') inString = true;
    }
  }
  return out;
}

module.exports = { toObject, toInterfaces, minifyJson };
