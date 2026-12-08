'use strict';
const fs = require('fs');
const path = require('path');
const languages = fs.readdirSync(path.join(__dirname, '..', 'i18n')).map((f) => f.replace('.json', ''));
const ids = 'menu liveStart liveStop run regex format minify removeLogs removeLogsProject es6 json curl async security complexity importCost jsdoc mock packages'.split(' ');
const num = (d, description) => ({ type: 'number', default: d, description });
const bool = (d, description) => ({ type: 'boolean', default: d, description });
const snippetLanguages = ['javascript', 'javascriptreact', 'typescript', 'typescriptreact'];
const pkg = {
  name: 'js-tools', displayName: 'JS Tools', version: '1.0.0', publisher: 'js-tools-dev', license: 'MIT', icon: 'media/icon.png',
  description: 'All-in-one JavaScript toolkit: live server, inline runner, regex tester, formatter, minifier, AST refactoring, security scanner, import cost, converters and more.',
  engines: { vscode: '^1.85.0' }, categories: ['Programming Languages', 'Formatters', 'Linters', 'Snippets', 'Other'],
  keywords: ['javascript', 'typescript', 'live server', 'regex', 'minify', 'refactor', 'security', 'jsdoc'],
  galleryBanner: { color: '#1b1f4b', theme: 'dark' }, main: './src/extension.js', activationEvents: ['onStartupFinished'],
  extensionKind: ['workspace'],
  capabilities: { untrustedWorkspaces: { supported: 'limited', description: 'Code runner, live server and package manager require a trusted workspace.' }, virtualWorkspaces: false },
  contributes: {
    commands: ids.map((id) => ({ command: `jsTools.${id}`, title: `%cmd.${id}%`, category: 'JS Tools' })),
    submenus: [{ id: 'jsTools.context', label: 'JS Tools' }],
    menus: {
      'editor/context': [{ submenu: 'jsTools.context', group: '7_modification' }],
      'jsTools.context': ['run', 'format', 'removeLogs', 'es6', 'async', 'jsdoc', 'security', 'complexity', 'minify'].map((id) => ({ command: `jsTools.${id}` })),
    },
    keybindings: [
      { command: 'jsTools.run', key: 'ctrl+alt+r', mac: 'cmd+alt+r', when: 'editorTextFocus' },
      { command: 'jsTools.jsdoc', key: 'ctrl+alt+d', mac: 'cmd+alt+j', when: 'editorTextFocus' },
      { command: 'jsTools.menu', key: 'ctrl+alt+t', mac: 'cmd+alt+t' },
    ],
    snippets: snippetLanguages.map((language) => ({ language, path: './snippets/snippets.json' })),
    configuration: {
      title: 'JS Tools',
      properties: {
        'jsTools.language': { type: 'string', default: 'auto', enum: ['auto', ...languages], description: 'Language of messages, menu and panels. "auto" follows VS Code, then the operating system.' },
        'jsTools.liveServer.port': num(5500, 'Preferred port. A free port is chosen if it is busy.'),
        'jsTools.runner.timeout': { ...num(3000, 'Maximum run time of a snippet in milliseconds.'), minimum: 100, maximum: 60000 },
        'jsTools.removeLogs.methods': { type: 'array', items: { type: 'string' }, default: ['log', 'warn'], description: 'console methods to remove.' },
        'jsTools.removeLogs.debugger': bool(true, 'Also remove debugger statements.'),
        'jsTools.format.singleQuote': bool(true, 'Use single quotes.'),
        'jsTools.format.semi': bool(true, 'Add semicolons.'),
        'jsTools.format.tabWidth': num(2, 'Spaces per indentation level.'),
        'jsTools.importCost.enabled': bool(true, 'Show package sizes next to imports.'),
        'jsTools.importCost.warnKB': num(100, 'Sizes above this are shown in red.'),
        'jsTools.complexity.maxLines': num(50, 'Longest acceptable function.'),
        'jsTools.complexity.maxDepth': num(4, 'Deepest acceptable nesting.'),
        'jsTools.complexity.maxComplexity': num(10, 'Highest acceptable cyclomatic complexity.'),
      },
    },
  },
  scripts: { test: 'node --test test/core.test.js test/extension.test.js', package: 'vsce package' },
  dependencies: { prettier: '^3.3.3', terser: '^5.36.0', typescript: '6.0.3', ws: '^8.18.0' },
};
fs.writeFileSync(path.join(__dirname, '..', 'package.json'), JSON.stringify(pkg, null, 2) + '\n');
