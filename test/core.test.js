'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const core = (n) => require('../src/core/' + n);
const has = (n) => { try { require.resolve(n); return true; } catch { return false; } };
const evaluate = (code) => { const out = []; new Function('console', code)({ log: (...a) => out.push(a.join(' ')) }); return out; };

test('remove logs keeps code valid and behaviour intact', () => {
  const src = "const s = 'console.log(1)';\nif (s) console.log(2); else s.trim()\nconsole.warn(3);\ndebugger;\nconst f = () => console.log(4);\n// console.log(5)\nconsole.error(6)\n";
  const { code, count } = core('removeLogs').removeLogs(src, 'a.js');
  assert.strictEqual(count, 4);
  assert.ok(code.includes("'console.log(1)'") && code.includes('// console.log(5)') && code.includes('console.error(6)'));
  assert.ok(!code.includes('debugger') && code.includes('if (s) {} else') && code.includes('() => {}'));
});

test('ES6 conversion preserves output', () => {
  const src = `var a = 1; var b = 2; b++;
var greet = function (n) { return 'Hi ' + n + '!'; };
console.log(greet('x'));
console.log(a + b + ' items cost $' + a);
var fs = [];
for (var i = 0; i < 3; i++) { fs.push(function () { return i; }); }
console.log(fs[0]());
console.log(h); var h = 5;
function Person(n) { this.n = n; }
var o = { m: function () { return this.x; }, x: '\`\${' + a };
console.log(o.m(), new Person('p').n);`;
  const { code } = core('es6').toES6(src);
  assert.deepStrictEqual(evaluate(code), evaluate(src));
  assert.match(code, /const a = 1; let b = 2/);
  assert.match(code, /const greet = \(n\) => \{ return `Hi \$\{n\}!`; \}/);
  assert.match(code, /for \(var i/);
  assert.match(code, /var h = 5/);
});

test('then chain becomes async/await', async () => {
  const src = "Promise.resolve(2).then((n) => n * 3).then((m) => { out.push(m); throw new Error('x'); }).catch((e) => out.push(e.message)).finally(() => out.push('done'));\nout.push('sync');";
  const { code } = core('asyncAwait').toAsyncAwait(src, 3);
  assert.ok(code.includes('try {') && code.includes('await') && !code.includes('.then'));
  const run = async (c) => { const out = []; new Function('out', c)(out); await new Promise((r) => setTimeout(r, 20)); return out; };
  assert.deepStrictEqual(await run(code), await run(src));
  assert.throws(() => core('asyncAwait').toAsyncAwait('a().then((x) => { if (x) return 1; b(); });', 1), /early/);
});

test('security scan', () => {
  const rules = core('security').scan("eval(x); el.innerHTML = y; el.innerHTML = '<b></b>'; const apiKey = 'abcd1234efgh'; setTimeout('go()', 1);", 'a.js').map((f) => f.rule);
  assert.deepStrictEqual(rules, ['eval', 'xss', 'secret', 'stringTimer']);
});

test('complexity and JSDoc', () => {
  const src = 'async function add(a, b = 2) {\n  if (a) { for (;;) { if (b) break; } }\n  return 1;\n}\n';
  const [fn] = core('complexity').analyze(src, 'a.js');
  assert.deepStrictEqual([fn.depth, fn.complexity], [3, 4]);
  const doc = core('jsdoc').jsdoc(src, 5).text;
  assert.match(doc, /@param \{\*\} a/);
  assert.match(doc, /\[b=2\]/);
  assert.match(doc, /Promise<number>/);
});

test('JSON converters', () => {
  const j = core('jsonConvert');
  assert.strictEqual(j.minifyJson('{ "a b": "x  y", "n": 12345678901234567890 }'), '{"a b":"x  y","n":12345678901234567890}');
  const types = j.toInterfaces('{"items":[{"id":1},{"id":2,"tag":null}],"my-key":true}');
  assert.match(types, /items: Item\[\];/);
  assert.match(types, /tag\?: null;/);
  assert.match(types, /"my-key": boolean;/);
  assert.match(j.toObject('{"a":"it\'s"}'), /a: 'it\\'s'/);
});

test('cURL to fetch', () => {
  const code = core('curl').curlToFetch(`curl -sX POST https://api.test/x \\\n -H "Content-Type: application/json" -d '{"a":1}' -u me:pw`);
  new Function(code);
  assert.match(code, /method: 'POST'/);
  assert.match(code, /Authorization': 'Basic/);
  assert.match(code, /body: '\{"a":1\}'/);
});

test('mock data', () => {
  const out = new Function(core('mock').generate(3, core('mock').fields) + 'return mockData;')();
  assert.strictEqual(out.length, 3);
});

test('runner: values, logs, timeouts, isolation', async () => {
  const { run } = core('runner');
  assert.deepStrictEqual((await run('console.log("a");\n1 + 1')).map((m) => [m.type, m.text]), [['log', 'a'], ['result', '2']]);
  assert.match((await run('while (true) {}', { timeout: 300 }))[0].text, /timed out/i);
  assert.match((await run('Promise.resolve().then(() => { while (true) {} })', { timeout: 300 })).pop().text, /timed out/i);
  assert.match((await run('require("fs")'))[0].text, /require is not defined/);
  assert.strictEqual((await run('await Promise.resolve(7);'))[0].text, '7');
  assert.strictEqual((await run('const x: number = 4; x', { fileName: 'a.ts' }))[0].text, '4');
});

test('regex tester', async () => {
  const r = core('regex');
  assert.strictEqual((await r.test('(\\d+)', 'g', 'a1b22')).length, 2);
  await assert.rejects(r.test('(a+)+$', '', 'a'.repeat(40) + '!', 300), /too long/);
  assert.deepStrictEqual(r.explain('^\\d+').map((t) => t.key), ['rxStart', 'rxd', 'rxQuantifier']);
});

test('live server: port fallback, injection, traversal', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jst-'));
  fs.writeFileSync(path.join(dir, 'index.html'), '<body>hi</body>');
  fs.writeFileSync(path.join(dir, '.env'), 'SECRET=1');
  const live = core('liveServer');
  const a = await live.start(dir, 0);
  const b = await live.start(dir, a.port);
  assert.notStrictEqual(a.port, b.port);
  const get = (p) => new Promise((res) => http.get({ host: '127.0.0.1', port: a.port, path: p }, (r) => { let d = ''; r.on('data', (c) => { d += c; }); r.on('end', () => res([r.statusCode, d])); }));
  assert.match((await get('/'))[1], /__jstools/);
  assert.strictEqual((await get('/.env'))[0], 403);
  assert.strictEqual((await get('/%2e%2e%2f%2e%2e%2fetc/passwd'))[0], 404);
  const { WebSocket } = require('ws');
  const ws = new WebSocket(`ws://127.0.0.1:${a.port}/__jstools`);
  await new Promise((r) => ws.on('open', r));
  const message = new Promise((r) => ws.on('message', (m) => r(String(m))));
  a.reload();
  assert.strictEqual(await message, 'reload');
  await a.stop();
  await b.stop();
});

test('import size', () => {
  const i = core('importSize');
  assert.ok(i.measure('ws', path.join(__dirname, '..')).bytes > 100);
  assert.strictEqual(i.measure('fs', __dirname), null);
  assert.strictEqual(i.importsIn("import a from 'x';\nconst b = require('y');", 'a.js').length, 2);
});

test('format with Prettier', { skip: !has('prettier') }, async () => {
  assert.strictEqual(await core('format').format('const a={b:"c"}', 'javascript', { singleQuote: true }), "const a = { b: 'c' };\n");
});

test('minify with Terser', { skip: !has('terser') }, async () => {
  const out = await core('format').minify('// c\nfunction add(first, second) { return first + second; }\nconsole.log(add(1, 2));', 'a.js');
  assert.ok(!out.includes('// c') && !out.includes('first'));
});
