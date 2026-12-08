'use strict';
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, '..', 'i18n');

function match(locale) {
  const l = String(locale || '').toLowerCase().replace('_', '-').split('.')[0];
  const base = l.split('-')[0];
  const wanted = base === 'zh' ? 'zh-cn' : base === 'pt' ? 'pt-br' : base;
  return fs.existsSync(path.join(dir, `${wanted}.json`)) ? wanted : null;
}

/** Order: user setting, VS Code display language, operating system language, English. */
function pick(setting, vscodeLanguage, osLocale) {
  if (setting && setting !== 'auto') return match(setting) || 'en';
  const editor = match(vscodeLanguage);
  if (editor && editor !== 'en') return editor;
  return match(osLocale) || 'en';
}

let table = null;
let language = 'en';
const read = (l) => JSON.parse(fs.readFileSync(path.join(dir, `${l}.json`), 'utf8'));

function init(vscode) {
  let os = '';
  try { os = Intl.DateTimeFormat().resolvedOptions().locale; } catch { os = process.env.LANG || ''; }
  language = pick(vscode.workspace.getConfiguration('jsTools').get('language'), vscode.env.language, os);
  table = { ...read('en'), ...read(language) };
}

const t = (key, ...args) => String((table && table[key]) || key).replace(/\{(\d)\}/g, (_, i) => String(args[i]));

module.exports = { init, t, pick, language: () => language };
