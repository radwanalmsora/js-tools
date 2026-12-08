'use strict';
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const KEYS = [
  'menu liveStart liveStop run regex format minify removeLogs removeLogsProject es6 json curl async security complexity importCost jsdoc mock packages',
  'error noEditor done noChanges confirmProject yes saved noWorkspace trust serving stopped select jsonInput jsObject tsTypes curlInput count fields found enabled disabled pattern flags testText matches explanation name version latest type update remove check confirmRemove eval newFunction stringTimer xss secret complex offline',
  'rxd rxNotd rxw rxNotw rxs rxNots rxb rxNotb rxBackref rxEscape rxSet rxNotSet rxNonCapture rxAhead rxNotAhead rxBehind rxNotBehind rxNamed rxGroup rxGroupEnd rxQuantifier rxStart rxEnd rxOr rxAny rxLiteral',
].join(' ').split(' ');
const blocks = fs.readFileSync(path.join(__dirname, 'strings.txt'), 'utf8').split(/^# /m).filter(Boolean);
for (const block of blocks) {
  const [lang, ...rows] = block.trim().split('\n');
  const values = rows.join('|').split('|');
  if (values.length !== KEYS.length) throw new Error(`${lang}: ${values.length} strings, expected ${KEYS.length}`);
  const table = Object.fromEntries(KEYS.map((k, i) => [k, values[i]]));
  fs.writeFileSync(path.join(root, 'i18n', `${lang}.json`), JSON.stringify(table, null, 1));
  const nls = Object.fromEntries(KEYS.slice(0, 19).map((k) => [`cmd.${k}`, table[k]]));
  fs.writeFileSync(path.join(root, lang === 'en' ? 'package.nls.json' : `package.nls.${lang}.json`), JSON.stringify(nls, null, 1));
}
console.log(`${blocks.length} languages, ${KEYS.length} strings each`);
