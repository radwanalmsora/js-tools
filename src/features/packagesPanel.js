'use strict';
const path = require('path');
const fs = require('fs');
const https = require('https');
const { vscode, t, webviewPage, escapeHtml } = require('./util');
const { language } = require('../i18n');

const NAME = /^(@[a-z0-9~-][a-z0-9._~-]*\/)?[a-z0-9~-][a-z0-9._~-]*$/i;
let panel = null;
let disposables = [];
let root = null;
let latest = {};

const readPackage = () => JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const installed = (name, fallback) => {
  try { return JSON.parse(fs.readFileSync(path.join(root, 'node_modules', name, 'package.json'), 'utf8')).version; } catch { return fallback; }
};

function list() {
  const pkg = readPackage();
  return ['dependencies', 'devDependencies'].flatMap((type) => Object.entries(pkg[type] || {})
    .filter(([name]) => NAME.test(name))
    .map(([name, range]) => ({ name, type, version: installed(name, range), latest: latest[name] || '' })));
}

function fetchLatest(name) {
  return new Promise((resolve, reject) => {
    const req = https.get(`https://registry.npmjs.org/${name.replace('/', '%2F')}`, { headers: { Accept: 'application/vnd.npm.install-v1+json' }, timeout: 10000 }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { body += c; });
      res.on('end', () => {
        try { resolve(res.statusCode === 200 ? JSON.parse(body)['dist-tags'].latest : '?'); } catch (e) { reject(e); }
      });
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
  });
}

async function check() {
  const names = list().map((p) => p.name);
  let failures = 0;
  for (let i = 0; i < names.length; i += 6) {
    await Promise.all(names.slice(i, i + 6).map(async (n) => {
      try { latest[n] = await fetchLatest(n); } catch { failures++; }
    }));
  }
  if (failures) vscode.window.showWarningMessage(t('offline'));
}

function manager() {
  const has = (f) => fs.existsSync(path.join(root, f));
  if (has('pnpm-lock.yaml')) return { cmd: 'pnpm', add: 'add', remove: 'remove', dev: '-D' };
  if (has('yarn.lock')) return { cmd: 'yarn', add: 'add', remove: 'remove', dev: '-D' };
  if (has('bun.lockb') || has('bun.lock')) return { cmd: 'bun', add: 'add', remove: 'remove', dev: '-d' };
  return { cmd: 'npm', add: 'install', remove: 'uninstall', dev: '-D' };
}

async function act(action, name) {
  const item = list().find((p) => p.name === name);
  if (!item || !NAME.test(name)) return;
  const m = manager();
  let args = [m.add, ...(item.type === 'devDependencies' ? [m.dev] : []), `${name}@latest`];
  if (action === 'remove') {
    const yes = t('remove');
    if ((await vscode.window.showWarningMessage(t('confirmRemove', name), { modal: true }, yes)) !== yes) return;
    args = [m.remove, name];
  }
  const task = new vscode.Task({ type: 'jsTools' }, vscode.TaskScope.Workspace, `${m.cmd} ${args.join(' ')}`, 'JS Tools', new vscode.ShellExecution(m.cmd, args, { cwd: root }));
  await vscode.tasks.executeTask(task);
}

const SCRIPT = (labels) => `
const api = acquireVsCodeApi(); const L = ${JSON.stringify(labels).replace(/</g, '\\u003c')};
document.getElementById('check').addEventListener('click', () => api.postMessage({ action: 'check' }));
const el = (tag, text) => { const n = document.createElement(tag); n.textContent = text; return n; };
window.addEventListener('message', ({ data }) => {
  const rows = document.getElementById('rows'); rows.textContent = '';
  for (const p of data) {
    const tr = document.createElement('tr'); const actions = document.createElement('td');
    for (const action of ['update', 'remove']) {
      const b = el('button', L[action]); b.addEventListener('click', () => api.postMessage({ action, name: p.name })); actions.append(b, ' ');
    }
    tr.append(el('td', p.name), el('td', p.version), el('td', p.latest), el('td', p.type), actions); rows.append(tr);
  }
});
api.postMessage({ action: 'refresh' });`;

const refresh = () => {
  try { if (panel) panel.webview.postMessage(list()); } catch (error) { vscode.window.showErrorMessage(t('error', t('packages'), error.message)); }
};

async function open() {
  const folders = vscode.workspace.workspaceFolders || [];
  const active = vscode.window.activeTextEditor && vscode.workspace.getWorkspaceFolder(vscode.window.activeTextEditor.document.uri);
  const folder = [active, ...folders].find((f) => f && fs.existsSync(path.join(f.uri.fsPath, 'package.json')));
  if (!folder) throw new Error('package.json not found. ' + t('noWorkspace'));
  if (panel) panel.dispose();
  root = folder.uri.fsPath;
  latest = {};
  panel = vscode.window.createWebviewPanel('jsTools.packages', t('packages'), vscode.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [] });
  const keys = ['name', 'version', 'latest', 'type'];
  panel.webview.html = webviewPage(escapeHtml(t('packages')), `<p><button id="check">${escapeHtml(t('check'))}</button></p>
<table><thead><tr>${keys.map((k) => `<th>${escapeHtml(t(k))}</th>`).join('')}<th></th></tr></thead><tbody id="rows"></tbody></table>`,
  SCRIPT({ update: t('update'), remove: t('remove') }), language() === 'ar');
  panel.webview.onDidReceiveMessage(async ({ action, name }) => {
    try {
      if (action === 'check') await check();
      else if (action === 'update' || action === 'remove') await act(action, name);
      refresh();
    } catch (error) {
      vscode.window.showErrorMessage(t('error', t('packages'), error.message));
    }
  });
  const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(root, 'package.json'));
  disposables = [watcher, watcher.onDidChange(refresh), vscode.tasks.onDidEndTask(refresh)];
  panel.onDidDispose(() => { disposables.forEach((d) => d.dispose()); disposables = []; panel = null; });
}

const dispose = () => { if (panel) panel.dispose(); };

module.exports = { open, dispose };
