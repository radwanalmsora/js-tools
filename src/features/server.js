'use strict';
const path = require('path');
const { vscode, t, config } = require('./util');

let server = null;
let disposables = [];
let status = null;
let timer = null;

function schedule(file) {
  if (!server || !file.startsWith(server.root) || /[\\/](node_modules|\.git)[\\/]/.test(file)) return;
  clearTimeout(timer);
  timer = setTimeout(() => server && server.reload(), 120);
}

async function start(context) {
  status = context.liveStatus;
  const doc = vscode.window.activeTextEditor && vscode.window.activeTextEditor.document;
  const file = doc && doc.uri.scheme === 'file' ? doc.uri.fsPath : null;
  const folder = (doc && vscode.workspace.getWorkspaceFolder(doc.uri)) || (vscode.workspace.workspaceFolders || [])[0];
  const root = folder ? folder.uri.fsPath : file && path.dirname(file);
  if (!root) throw new Error(t('noWorkspace'));
  const fs = require('fs');
  if (server && server.root !== fs.realpathSync(root)) await dispose();
  if (!server) {
    server = await require('../core/liveServer').start(root, config().get('liveServer.port'));
    const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(server.root, '**/*'));
    disposables = [watcher,
      watcher.onDidChange((u) => schedule(u.fsPath)), watcher.onDidCreate((u) => schedule(u.fsPath)), watcher.onDidDelete((u) => schedule(u.fsPath)),
      vscode.workspace.onDidSaveTextDocument((d) => schedule(d.uri.fsPath))];
  }
  let page = '';
  if (file && /\.html?$/i.test(file)) {
    const relative = path.relative(server.root, fs.realpathSync(file));
    if (!relative.startsWith('..')) page = relative.split(path.sep).map(encodeURIComponent).join('/');
  }
  const url = `http://localhost:${server.port}/${page}`;
  // asExternalUri makes the address work in Remote SSH, WSL and containers too.
  await vscode.env.openExternal(await vscode.env.asExternalUri(vscode.Uri.parse(url)));
  status.text = `$(circle-slash) Port: ${server.port}`;
  status.command = 'jsTools.liveStop';
  status.tooltip = t('liveStop');
  vscode.window.showInformationMessage(t('serving', url));
}

async function dispose() {
  clearTimeout(timer);
  disposables.forEach((d) => d.dispose());
  disposables = [];
  if (server) await server.stop();
  server = null;
  if (status) {
    status.text = '$(broadcast) Go Live';
    status.command = 'jsTools.liveStart';
    status.tooltip = t('liveStart');
  }
}

async function stop() {
  await dispose();
  vscode.window.showInformationMessage(t('stopped'));
}

module.exports = { start, stop, dispose };
