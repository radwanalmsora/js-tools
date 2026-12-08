'use strict';
const vscode = require('vscode');
const { t } = require('../i18n');

function editor() {
  const e = vscode.window.activeTextEditor;
  if (!e) throw new Error(t('noEditor'));
  return e;
}
const config = () => vscode.workspace.getConfiguration('jsTools');
const whole = (doc) => new vscode.Range(doc.positionAt(0), doc.positionAt(doc.getText().length));

async function replaceAll(doc, text) {
  const edit = new vscode.WorkspaceEdit();
  edit.replace(doc.uri, whole(doc), text);
  if (!(await vscode.workspace.applyEdit(edit))) throw new Error('VS Code rejected the edit.');
}

async function openText(content, language) {
  const doc = await vscode.workspace.openTextDocument({ content, language });
  await vscode.window.showTextDocument(doc, { viewColumn: vscode.ViewColumn.Beside, preview: false });
}

function webviewPage(title, body, script, rtl) {
  const nonce = require('crypto').randomBytes(16).toString('hex');
  return `<!doctype html><html dir="${rtl ? 'rtl' : 'ltr'}"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}';">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title><style nonce="${nonce}">
body{font-family:var(--vscode-font-family);color:var(--vscode-foreground);padding:16px;max-width:900px}
input,textarea{box-sizing:border-box;width:100%;padding:6px 8px;margin:4px 0 12px;color:var(--vscode-input-foreground);background:var(--vscode-input-background);border:1px solid var(--vscode-input-border,transparent);font-family:var(--vscode-editor-font-family)}
button{padding:4px 12px;border:0;cursor:pointer;color:var(--vscode-button-foreground);background:var(--vscode-button-background)}
button:hover{background:var(--vscode-button-hoverBackground)}
pre{white-space:pre-wrap;word-break:break-word;direction:ltr;text-align:left;padding:8px;border:1px solid var(--vscode-panel-border)}
mark{background:var(--vscode-editor-findMatchHighlightBackground);color:inherit;outline:1px solid var(--vscode-focusBorder)}
table{width:100%;border-collapse:collapse}td,th{padding:6px;text-align:start;border-bottom:1px solid var(--vscode-panel-border)}
code{direction:ltr;unicode-bidi:isolate}.error{color:var(--vscode-errorForeground)}</style></head>
<body><h2>${title}</h2>${body}<script nonce="${nonce}">${script}</script></body></html>`;
}

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

module.exports = { vscode, t, editor, config, whole, replaceAll, openText, webviewPage, escapeHtml };
