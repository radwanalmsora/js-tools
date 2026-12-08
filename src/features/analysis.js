'use strict';
const { vscode, t, editor, config } = require('./util');

const collections = {};
let listener = null;

function report(name, doc, items) {
  if (!collections[name]) collections[name] = vscode.languages.createDiagnosticCollection(`jsTools-${name}`);
  if (!listener) listener = vscode.workspace.onDidChangeTextDocument((e) => Object.values(collections).forEach((c) => c.delete(e.document.uri)));
  collections[name].set(doc.uri, items.map((i) => {
    const range = i.line === undefined ? new vscode.Range(doc.positionAt(i.start), doc.positionAt(i.end)) : doc.lineAt(i.line).range;
    const d = new vscode.Diagnostic(range, i.message, vscode.DiagnosticSeverity.Warning);
    d.source = 'JS Tools';
    return d;
  }));
}

function finish(count) {
  vscode.window.showInformationMessage(t('found', count));
  if (count) vscode.commands.executeCommand('workbench.actions.view.problems');
}

function security() {
  const doc = editor().document;
  const found = require('../core/security').scan(doc.getText(), doc.fileName);
  report('security', doc, found.map((f) => ({ ...f, message: t(f.rule, f.detail) })));
  finish(found.length);
}

function complexity() {
  const doc = editor().document;
  const c = config();
  const limits = { maxLines: c.get('complexity.maxLines'), maxDepth: c.get('complexity.maxDepth'), maxComplexity: c.get('complexity.maxComplexity') };
  const found = require('../core/complexity').analyze(doc.getText(), doc.fileName, limits).filter((f) => f.problem);
  report('complexity', doc, found.map((f) => ({ line: f.line, message: t('complex', f.name, f.lines, f.depth, f.complexity) })));
  finish(found.length);
}

function dispose() {
  Object.keys(collections).forEach((k) => { collections[k].dispose(); delete collections[k]; });
  if (listener) listener.dispose();
  listener = null;
}

module.exports = { security, complexity, dispose };
