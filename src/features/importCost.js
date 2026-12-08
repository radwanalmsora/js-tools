'use strict';
const path = require('path');
const { vscode, t, config } = require('./util');

let types = null;
let disposables = [];
let timer = null;
const cache = new Map();

function update() {
  const e = vscode.window.activeTextEditor;
  if (!types || !e || e.document.uri.scheme !== 'file' || !/^(javascript|typescript)/.test(e.document.languageId)) return;
  const enabled = config().get('importCost.enabled');
  const small = [];
  const large = [];
  if (enabled) {
    const core = require('../core/importSize');
    let imports = [];
    try { imports = core.importsIn(e.document.getText(), e.document.fileName); } catch { return; }
    const dir = path.dirname(e.document.fileName);
    for (const item of imports) {
      const id = `${dir}\0${item.name}`;
      if (!cache.has(id)) {
        try { cache.set(id, core.measure(item.name, dir)); } catch { cache.set(id, null); }
      }
      const size = cache.get(id);
      if (!size) continue;
      const kb = (n) => `${(n / 1024).toFixed(1)} KB`;
      (size.bytes / 1024 > config().get('importCost.warnKB') ? large : small).push({
        range: e.document.lineAt(item.line).range,
        renderOptions: { after: { contentText: `≈ ${kb(size.bytes)} (gzip ${kb(size.gzip)})${size.partial ? '+' : ''}` } },
      });
    }
  }
  e.setDecorations(types.small, small);
  e.setDecorations(types.large, large);
}

const later = () => { clearTimeout(timer); timer = setTimeout(update, 500); };

function watch() {
  if (!types) {
    const make = (color) => vscode.window.createTextEditorDecorationType({ after: { margin: '0 0 0 2em', color: new vscode.ThemeColor(color) } });
    types = { small: make('charts.green'), large: make('charts.red') };
    disposables = [vscode.window.onDidChangeActiveTextEditor(later),
      vscode.workspace.onDidChangeTextDocument((e) => { if (vscode.window.activeTextEditor && e.document === vscode.window.activeTextEditor.document) later(); }),
      vscode.workspace.onDidSaveTextDocument((d) => { if (d.fileName.endsWith('package.json')) { cache.clear(); later(); } })];
  }
  later();
}

async function toggle() {
  const next = !config().get('importCost.enabled');
  await config().update('importCost.enabled', next, vscode.ConfigurationTarget.Global);
  watch();
  vscode.window.showInformationMessage(t(next ? 'enabled' : 'disabled'));
}

function dispose() {
  clearTimeout(timer);
  disposables.forEach((d) => d.dispose());
  if (types) { types.small.dispose(); types.large.dispose(); }
  types = null;
  disposables = [];
  cache.clear();
}

module.exports = { watch, toggle, dispose };
