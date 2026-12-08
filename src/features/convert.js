'use strict';
const { vscode, t, openText } = require('./util');

/** Uses the selection, then the clipboard when it looks right, then asks. */
async function input(prompt, looksRight) {
  const e = vscode.window.activeTextEditor;
  if (e && !e.selection.isEmpty) return e.document.getText(e.selection);
  const clip = (await vscode.env.clipboard.readText()).trim();
  if (looksRight.test(clip)) return clip;
  return vscode.window.showInputBox({ prompt, ignoreFocusOut: true });
}

async function json() {
  const text = await input(t('jsonInput'), /^[[{]/);
  if (!text) return;
  const choice = await vscode.window.showQuickPick([{ label: t('jsObject'), ts: false }, { label: t('tsTypes'), ts: true }]);
  if (!choice) return;
  const convert = require('../core/jsonConvert');
  await openText(choice.ts ? convert.toInterfaces(text) : convert.toObject(text), choice.ts ? 'typescript' : 'javascript');
}

async function curl() {
  const text = await input(t('curlInput'), /^(\$\s*)?curl\s/);
  if (text) await openText(require('../core/curl').curlToFetch(text), 'javascript');
}

async function mock() {
  const mockData = require('../core/mock');
  const count = await vscode.window.showInputBox({ prompt: t('count'), value: '10', validateInput: (v) => (/^\d+$/.test(v) && +v >= 1 && +v <= 10000 ? null : t('count')) });
  if (!count) return;
  const fields = await vscode.window.showQuickPick(mockData.fields.map((label) => ({ label, picked: ['id', 'name', 'email', 'date'].includes(label) })), { canPickMany: true, placeHolder: t('fields') });
  if (fields && fields.length) await openText(mockData.generate(Number(count), fields.map((f) => f.label)), 'javascript');
}

module.exports = { json, curl, mock };
