'use strict';
const path = require('path');
const { vscode, t, editor, config, replaceAll } = require('./util');

const info = (key, ...args) => vscode.window.showInformationMessage(t(key, ...args));

async function applyIfChanged(doc, next, count) {
  if (next === doc.getText()) return info('noChanges');
  await replaceAll(doc, next);
  return info('done', count);
}

async function format() {
  const doc = editor().document;
  const c = config();
  const next = await require('../core/format').format(doc.getText(), doc.languageId, {
    singleQuote: c.get('format.singleQuote'), semi: c.get('format.semi'), tabWidth: c.get('format.tabWidth'),
  });
  await applyIfChanged(doc, next, 1);
}

async function minify() {
  const doc = editor().document;
  if (doc.isUntitled || doc.uri.scheme !== 'file') throw new Error(t('noEditor'));
  const ext = path.extname(doc.fileName);
  if (!/^\.(js|mjs|cjs|jsx|ts|tsx|mts|cts|json|jsonc)$/i.test(ext)) throw new Error(`Unsupported file type: ${ext}`);
  const code = await require('../core/format').minify(doc.getText(), doc.fileName);
  const outExt = /json/i.test(ext) ? 'json' : /^\.m/i.test(ext) ? 'mjs' : /^\.c/i.test(ext) ? 'cjs' : 'js';
  const target = `${doc.fileName.slice(0, -ext.length)}.min.${outExt}`;
  await vscode.workspace.fs.writeFile(vscode.Uri.file(target), Buffer.from(code, 'utf8'));
  info('saved', path.basename(target));
}

const strip = (text, file) => require('../core/removeLogs').removeLogs(text, file, config().get('removeLogs.methods'), config().get('removeLogs.debugger'));

async function removeLogs() {
  const doc = editor().document;
  const result = strip(doc.getText(), doc.fileName);
  await applyIfChanged(doc, result.code, result.count);
}

async function removeLogsProject() {
  if (!vscode.workspace.workspaceFolders) throw new Error(t('noWorkspace'));
  const files = await vscode.workspace.findFiles('**/*.{js,jsx,ts,tsx,mjs,cjs}', '**/{node_modules,dist,build,out,coverage,.git,.next,vendor}/**');
  const edit = new vscode.WorkspaceEdit();
  const changed = [];
  const failed = [];
  let total = 0;
  for (const uri of files) {
    if (/\.min\.[cm]?js$/i.test(uri.fsPath)) continue;
    try {
      const doc = await vscode.workspace.openTextDocument(uri);
      const result = strip(doc.getText(), doc.fileName);
      if (!result.count) continue;
      edit.replace(uri, new vscode.Range(doc.positionAt(0), doc.positionAt(doc.getText().length)), result.code);
      changed.push(doc);
      total += result.count;
    } catch (error) {
      failed.push(`${vscode.workspace.asRelativePath(uri)}: ${error.message}`);
    }
  }
  if (failed.length) vscode.window.showWarningMessage(t('error', failed.length, failed.slice(0, 3).join(' | ')));
  if (!changed.length) return info('noChanges');
  const yes = t('yes');
  const answer = await vscode.window.showWarningMessage(t('confirmProject', changed.length), { modal: true }, yes);
  if (answer !== yes) return undefined;
  if (!(await vscode.workspace.applyEdit(edit))) throw new Error('VS Code rejected the edit.');
  await Promise.all(changed.map((d) => d.save()));
  return info('done', total);
}

async function es6() {
  const doc = editor().document;
  const result = require('../core/es6').toES6(doc.getText(), doc.fileName);
  await applyIfChanged(doc, result.code, result.count);
}

async function asyncAwait() {
  const e = editor();
  const doc = e.document;
  const result = require('../core/asyncAwait').toAsyncAwait(doc.getText(), doc.offsetAt(e.selection.active), doc.fileName);
  await e.edit((b) => b.replace(new vscode.Range(doc.positionAt(result.start), doc.positionAt(result.end)), result.text));
}

async function jsdoc() {
  const e = editor();
  const doc = e.document;
  const result = require('../core/jsdoc').jsdoc(doc.getText(), doc.offsetAt(e.selection.active), doc.fileName);
  await e.edit((b) => b.insert(doc.positionAt(result.position), result.text));
}

module.exports = { format, minify, removeLogs, removeLogsProject, es6, asyncAwait, jsdoc };
