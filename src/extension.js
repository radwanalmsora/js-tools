'use strict';
const vscode = require('vscode');
const i18n = require('./i18n');

// command id -> [feature module, function]. Modules load on first use only.
const COMMANDS = {
  liveStart: ['server', 'start'], liveStop: ['server', 'stop'], run: ['run', 'runSelection'], regex: ['regexPanel', 'open'],
  format: ['editing', 'format'], minify: ['editing', 'minify'], removeLogs: ['editing', 'removeLogs'],
  removeLogsProject: ['editing', 'removeLogsProject'], es6: ['editing', 'es6'], async: ['editing', 'asyncAwait'], jsdoc: ['editing', 'jsdoc'],
  json: ['convert', 'json'], curl: ['convert', 'curl'], mock: ['convert', 'mock'],
  security: ['analysis', 'security'], complexity: ['analysis', 'complexity'], importCost: ['importCost', 'toggle'],
  packages: ['packagesPanel', 'open'],
};
const NEEDS_TRUST = ['run', 'liveStart', 'packages'];
const loaded = new Map();
let context = null;

function load(name) {
  if (!loaded.has(name)) loaded.set(name, require(`./features/${name}`));
  return loaded.get(name);
}

async function execute(id, args) {
  try {
    if (NEEDS_TRUST.includes(id) && vscode.workspace.isTrusted === false) {
      vscode.window.showWarningMessage(i18n.t('trust'));
      return;
    }
    const [module, fn] = COMMANDS[id];
    await load(module)[fn](context, ...args);
  } catch (error) {
    vscode.window.showErrorMessage(i18n.t('error', i18n.t(id), error.message));
  }
}

async function menu() {
  const items = Object.keys(COMMANDS).map((id) => ({ label: i18n.t(id), id }));
  const choice = await vscode.window.showQuickPick(items, { placeHolder: 'JS Tools' });
  if (choice) await execute(choice.id, []);
}

function activate(ctx) {
  context = ctx;
  i18n.init(vscode);
  for (const id of Object.keys(COMMANDS)) {
    ctx.subscriptions.push(vscode.commands.registerCommand(`jsTools.${id}`, (...args) => execute(id, args)));
  }
  ctx.subscriptions.push(vscode.commands.registerCommand('jsTools.menu', menu));

  const tools = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 101);
  tools.text = '$(tools) JS Tools';
  tools.command = 'jsTools.menu';
  tools.tooltip = i18n.t('menu');
  tools.show();
  const live = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  live.text = '$(broadcast) Go Live';
  live.command = 'jsTools.liveStart';
  live.tooltip = i18n.t('liveStart');
  live.show();
  ctx.liveStatus = live;
  ctx.subscriptions.push(tools, live, vscode.workspace.onDidChangeConfiguration((e) => {
    if (e.affectsConfiguration('jsTools.language')) i18n.init(vscode);
  }));

  // Import Cost is passive, so it is loaded only when enabled and a JS/TS file is visible.
  const startImportCost = () => {
    try {
      if (vscode.workspace.getConfiguration('jsTools').get('importCost.enabled') && vscode.window.activeTextEditor &&
        /^(javascript|typescript)/.test(vscode.window.activeTextEditor.document.languageId)) load('importCost').watch(ctx);
    } catch (error) {
      console.error('JS Tools Import Cost:', error);
    }
  };
  ctx.subscriptions.push(vscode.window.onDidChangeActiveTextEditor(startImportCost));
  startImportCost();
}

async function deactivate() {
  for (const module of loaded.values()) {
    try {
      if (module.dispose) await module.dispose();
    } catch (error) {
      console.error('JS Tools cleanup:', error);
    }
  }
  loaded.clear();
}

module.exports = { activate, deactivate, COMMANDS };
