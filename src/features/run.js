'use strict';
const { vscode, t, editor, config } = require('./util');

let decoration = null;
let output = null;
let listener = null;

async function runSelection() {
  const e = editor();
  const selection = e.selection;
  const range = selection.isEmpty ? e.document.lineAt(selection.active.line).range : selection;
  const code = e.document.getText(range);
  if (!code.trim()) throw new Error(t('select'));
  if (!decoration) {
    decoration = vscode.window.createTextEditorDecorationType({ after: { margin: '0 0 0 2em', color: new vscode.ThemeColor('editorCodeLens.foreground') } });
    output = vscode.window.createOutputChannel('JS Tools');
    listener = vscode.workspace.onDidChangeTextDocument((change) => {
      for (const visible of vscode.window.visibleTextEditors) if (visible.document === change.document) visible.setDecorations(decoration, []);
    });
  }
  const version = e.document.version;
  const messages = await require('../core/runner').run(code, { timeout: config().get('runner.timeout'), fileName: e.document.fileName });
  const lastLine = range.end.character === 0 && range.end.line > range.start.line ? range.end.line - 1 : range.end.line;
  const byLine = new Map();
  output.appendLine(`--- ${new Date().toLocaleTimeString()}`);
  for (const m of messages) {
    output.appendLine(`[${m.type}] ${m.text}`);
    const line = Math.min(m.line === undefined ? lastLine : range.start.line + m.line, lastLine);
    byLine.set(line, [...(byLine.get(line) || []), `${m.type === 'error' ? '✖' : '→'} ${m.text}`]);
  }
  if (e.document.version === version) {
    e.setDecorations(decoration, [...byLine].map(([line, texts]) => ({
      range: e.document.lineAt(line).range,
      hoverMessage: texts.join('\n'),
      renderOptions: { after: { contentText: texts.join('  ').replace(/\s+/g, ' ').slice(0, 160) } },
    })));
  }
  if (messages.some((m) => m.type === 'error' || m.text.length > 120)) output.show(true);
}

function dispose() {
  if (decoration) decoration.dispose();
  if (output) output.dispose();
  if (listener) listener.dispose();
  decoration = output = listener = null;
}

module.exports = { runSelection, dispose };
