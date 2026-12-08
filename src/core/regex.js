'use strict';
const { Worker } = require('worker_threads');

const SOURCE = `const { parentPort, workerData: d } = require('worker_threads');
const re = new RegExp(d.pattern, d.flags);
const all = re.global ? [...d.text.matchAll(re)].slice(0, 500) : [re.exec(d.text)].filter(Boolean);
parentPort.postMessage(all.map((m) => ({ index: m.index, length: m[0].length, groups: m.slice(1), named: m.groups ? { ...m.groups } : null })));`;

/** Matches in a separate thread so catastrophic patterns cannot freeze the editor. */
function test(pattern, flags, text, timeout = 1500) {
  return new Promise((resolve, reject) => {
    new RegExp(pattern, flags);
    const worker = new Worker(SOURCE, { eval: true, workerData: { pattern, flags, text } });
    const done = (fn, value) => { clearTimeout(timer); worker.terminate(); fn(value); };
    const timer = setTimeout(() => done(reject, new Error('The expression took too long (catastrophic backtracking).')), timeout);
    worker.on('message', (m) => done(resolve, m));
    worker.on('error', (e) => done(reject, e));
  });
}

const RULES = [
  [/^\\[dDwWsSbB]/, (t) => 'rx' + (t[1] === t[1].toUpperCase() ? 'Not' : '') + t[1].toLowerCase()],
  [/^\\(k<[^>]*>|[1-9]\d*)/, 'rxBackref'], [/^\\(u\{[\da-fA-F]+\}|u[\da-fA-F]{4}|x[\da-fA-F]{2}|[pP]\{[^}]*\}|.)/, 'rxEscape'],
  [/^\[\^(\\.|[^\]\\])*\]/, 'rxNotSet'], [/^\[(\\.|[^\]\\])*\]/, 'rxSet'],
  [/^\(\?:/, 'rxNonCapture'], [/^\(\?=/, 'rxAhead'], [/^\(\?!/, 'rxNotAhead'],
  [/^\(\?<=/, 'rxBehind'], [/^\(\?<!/, 'rxNotBehind'], [/^\(\?<[^>]+>/, 'rxNamed'],
  [/^\(/, 'rxGroup'], [/^\)/, 'rxGroupEnd'], [/^(\*|\+|\?|\{\d+(,\d*)?\})\??/, 'rxQuantifier'],
  [/^\^/, 'rxStart'], [/^\$/, 'rxEnd'], [/^\|/, 'rxOr'], [/^\./, 'rxAny'], [/^[\s\S]/, 'rxLiteral'],
];

/** Splits a pattern into tokens, each with an explanation key. */
function explain(pattern) {
  const out = [];
  for (let i = 0; i < pattern.length;) {
    const rest = pattern.slice(i);
    const [re, key] = RULES.find(([r]) => r.test(rest));
    const token = re.exec(rest)[0];
    out.push({ token, key: typeof key === 'function' ? key(token) : key });
    i += token.length;
  }
  return out;
}

module.exports = { test, explain };
