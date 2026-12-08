'use strict';

function tokenize(input) {
  const text = input.replace(/(\\|\^|`)\r?\n/g, ' ').trim();
  const tokens = [];
  let current = null;
  for (let i = 0; i < text.length; i++) {
    let c = text[i];
    if (/\s/.test(c)) { if (current !== null) tokens.push(current); current = null; continue; }
    if (current === null) current = '';
    const ansi = c === '$' && text[i + 1] === "'";
    if (ansi) c = text[++i];
    if (c === "'" || c === '"') {
      for (i++; i < text.length && text[i] !== c; i++) {
        if (text[i] === '\\' && ansi) {
          const n = text[++i];
          current += { n: '\n', t: '\t', r: '\r' }[n] || n;
        } else if (text[i] === '\\' && c === '"' && '"\\$`'.includes(text[i + 1])) current += text[++i];
        else current += text[i];
      }
      if (i >= text.length) throw new Error('Unclosed quote in cURL command.');
    } else if (c === '\\') current += text[++i] || '';
    else current += c;
  }
  if (current !== null) tokens.push(current);
  return tokens;
}

const quote = (s) => `'${JSON.stringify(s).slice(1, -1).replace(/\\"/g, '"').replace(/'/g, "\\'")}'`;
const ALIAS = { X: 'request', H: 'header', d: 'data', F: 'form', u: 'user', b: 'cookie', A: 'user-agent', e: 'referer', o: 'output', m: 'max-time', x: 'proxy' };
const FLAGS = { L: 'location', s: 'silent', S: 'show-error', k: 'insecure', v: 'verbose', i: 'include', f: 'fail', g: 'globoff', G: 'get', I: 'head' };
const IGNORED = ['location', 'silent', 'show-error', 'compressed', 'verbose', 'include', 'fail', 'globoff'];
const TAKES_VALUE = [...Object.values(ALIAS), 'data-raw', 'data-binary', 'data-ascii', 'data-urlencode', 'json', 'url', 'connect-timeout'];

function parseCurl(input) {
  const tokens = tokenize(input);
  if (!/^(\$\s*)?curl(\.exe)?$/i.test(tokens[0] || '')) throw new Error('The text must start with "curl".');
  const r = { url: '', method: '', headers: {}, data: [], form: [], warnings: [], get: false, user: '' };
  const apply = (name, value) => {
    if (name === 'request') r.method = value.toUpperCase();
    else if (name === 'header') {
      const i = value.indexOf(':');
      if (i > 0) r.headers[value.slice(0, i).trim()] = value.slice(i + 1).trim();
    } else if (['data', 'data-raw', 'data-binary', 'data-ascii'].includes(name)) {
      if (name !== 'data-raw' && value.startsWith('@')) r.warnings.push(`File ${value} must be read manually.`);
      r.data.push(value);
    } else if (name === 'data-urlencode') {
      const i = value.indexOf('=');
      r.data.push(i < 0 ? encodeURIComponent(value) : (i ? value.slice(0, i) + '=' : '') + encodeURIComponent(value.slice(i + 1)));
    } else if (name === 'json') {
      r.data.push(value);
      r.headers['Content-Type'] = 'application/json';
      r.headers.Accept = 'application/json';
    } else if (name === 'form') r.form.push(value);
    else if (name === 'user') r.user = value;
    else if (name === 'cookie') r.headers.Cookie = value;
    else if (name === 'user-agent') r.headers['User-Agent'] = value;
    else if (name === 'referer') r.headers.Referer = value;
    else if (name === 'url') r.url = value;
    else if (name === 'get') r.get = true;
    else if (name === 'head') r.method = 'HEAD';
    else if (!IGNORED.includes(name)) r.warnings.push(`Option "${name}" has no fetch() equivalent.`);
  };
  for (let i = 1; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.startsWith('--')) {
      const name = t.slice(2);
      apply(name, TAKES_VALUE.includes(name) ? tokens[++i] || '' : '');
    } else if (t.startsWith('-') && t.length > 1) {
      for (let j = 1; j < t.length; j++) {
        const f = t[j];
        if (ALIAS[f]) { apply(ALIAS[f], t.slice(j + 1) || tokens[++i] || ''); break; }
        apply(FLAGS[f] || f, '');
      }
    } else r.url = t;
  }
  if (!r.url) throw new Error('No URL found in the cURL command.');
  if (!/^[a-z]+:\/\//i.test(r.url)) r.url = 'http://' + r.url;
  return r;
}

function curlToFetch(input) {
  const r = parseCurl(input);
  const pre = r.warnings.map((w) => `// Note: ${w.replace(/[\r\n]/g, ' ')}`);
  if (r.get && r.data.length) { r.url += (r.url.includes('?') ? '&' : '?') + r.data.join('&'); r.data = []; }
  const method = r.method || (r.data.length || r.form.length ? 'POST' : 'GET');
  if (r.user) r.headers.Authorization = 'Basic ' + Buffer.from(r.user).toString('base64');
  if (r.data.length && !Object.keys(r.headers).some((h) => h.toLowerCase() === 'content-type')) {
    r.headers['Content-Type'] = 'application/x-www-form-urlencoded';
  }
  const options = [`    method: ${quote(method)},`];
  const headers = Object.entries(r.headers).map(([k, v]) => `      ${quote(k)}: ${quote(v)},`);
  if (headers.length) options.push('    headers: {', ...headers, '    },');
  if (r.data.length) options.push(`    body: ${quote(r.data.join('&'))},`);
  const body = [];
  if (r.form.length) {
    body.push('  const form = new FormData();');
    for (const item of r.form) {
      const i = item.indexOf('=');
      const value = item.slice(i + 1);
      if (/^[@<]/.test(value)) body.push(`  // Replace the empty Blob with the contents of ${value.slice(1).replace(/[\r\n]/g, ' ')}`, `  form.append(${quote(item.slice(0, i))}, new Blob([]));`);
      else body.push(`  form.append(${quote(item.slice(0, i))}, ${quote(value)});`);
    }
    options.push('    body: form,');
  }
  const read = method === 'HEAD' ? ['  return response.headers;'] : [
    "  const type = response.headers.get('content-type') || '';",
    "  return type.includes('json') ? response.json() : response.text();",
  ];
  return [...pre, 'async function request() {', ...body, `  const response = await fetch(${quote(r.url)}, {`, ...options, '  });',
    '  if (!response.ok) {', '    throw new Error(`HTTP ${response.status} ${response.statusText}`);', '  }', ...read, '}', ''].join('\n');
}

module.exports = { curlToFetch };
