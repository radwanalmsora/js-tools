'use strict';
// Loads the extension against a stand-in for the VS Code API.
const test = require('node:test');
const assert = require('node:assert');
const Module = require('module');
const fs = require('fs');
const path = require('path');
const pkg = require('../package.json');

const registered = new Map();
const messages = [];
const item = () => ({ show() {}, dispose() {} });
const disposable = () => ({ dispose() {} });
let text = '';
const doc = { fileName: '/x/a.js', languageId: 'javascript', uri: { scheme: 'file', fsPath: '/x/a.js' }, getText: () => text, positionAt: (n) => n };
const vscode = {
  env: { language: 'ar' }, StatusBarAlignment: { Right: 2 },
  Range: class { constructor(a, b) { this.a = a; this.b = b; } },
  WorkspaceEdit: class { replace(uri, range, value) { this.value = value; } },
  workspace: { isTrusted: true, getConfiguration: () => ({ get: (k) => ({ 'removeLogs.methods': ['log'], 'removeLogs.debugger': true }[k]) }), onDidChangeConfiguration: disposable, applyEdit: async (e) => { text = e.value; return true; } },
  window: { createStatusBarItem: item, onDidChangeActiveTextEditor: disposable, activeTextEditor: { document: doc },
    showInformationMessage: (m) => messages.push(m), showErrorMessage: (m) => messages.push(m), showWarningMessage: (m) => messages.push(m) },
  commands: { registerCommand: (id, fn) => { registered.set(id, fn); return disposable(); } },
};
const load = Module._load;
Module._load = function (request, ...rest) { return request === 'vscode' ? vscode : load.call(this, request, ...rest); };

test('activation registers every command and each feature module exists', async () => {
  const extension = require('../src/extension');
  extension.activate({ subscriptions: [] });
  assert.deepStrictEqual([...registered.keys()].sort(), pkg.contributes.commands.map((c) => c.command).sort());
  assert.ok(!Object.keys(require.cache).some((f) => f.includes('node_modules' + path.sep + 'typescript')), 'startup must stay lazy');
  for (const [module, fn] of Object.values(extension.COMMANDS)) assert.strictEqual(typeof require(`../src/features/${module}`)[fn], 'function', `${module}.${fn}`);

  text = 'console.log(1);\nlet a = 1;\n';
  await registered.get('jsTools.removeLogs')();
  assert.strictEqual(text, 'let a = 1;\n');
  assert.match(messages.pop(), /تم تطبيق 1/);

  text = 'let = ;';
  await registered.get('jsTools.removeLogs')();
  assert.match(messages.pop(), /فشل/);
  await extension.deactivate();
});

test('language selection and translation completeness', () => {
  const { pick } = require('../src/i18n');
  assert.strictEqual(pick('auto', 'en', 'ar-SA'), 'ar');
  assert.strictEqual(pick('auto', 'fr', 'ar-SA'), 'fr');
  assert.strictEqual(pick('auto', 'en', 'sw-KE'), 'en');
  assert.strictEqual(pick('auto', 'zh-tw', ''), 'zh-cn');
  assert.strictEqual(pick('de', 'en', 'ar'), 'de');
  const dir = path.join(__dirname, '..', 'i18n');
  const keys = Object.keys(require('../i18n/en.json'));
  for (const f of fs.readdirSync(dir)) assert.deepStrictEqual(Object.keys(require(path.join(dir, f))), keys, f);
});
