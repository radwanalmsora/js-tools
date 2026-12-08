'use strict';
const { parentPort, workerData } = require('worker_threads');
const vm = require('vm');
const util = require('util');

const show = (v) => util.inspect(v, { depth: 3, breakLength: 100, customInspect: false }).slice(0, 5000);
let sent = 0;
const post = (type, text, line) => { if (sent++ < 500) parentPort.postMessage({ type, text, line }); };
const lineFromStack = (stack) => {
  const m = /snippet\.js:(\d+)/.exec(stack || '');
  return m ? Number(m[1]) - 1 : undefined;
};
const log = (level) => (...args) => post(level, util.format(...args).slice(0, 5000), lineFromStack(new Error().stack));

const context = vm.createContext({
  console: { log: log('log'), info: log('log'), debug: log('log'), warn: log('warn'), error: log('error'), table: log('log'), dir: log('log'), trace: log('log') },
  setTimeout, clearTimeout, setInterval, clearInterval, queueMicrotask, URL, URLSearchParams, TextEncoder, TextDecoder, structuredClone,
});
const fail = (e) => post('error', e && e.stack ? `${e.name}: ${e.message}` : show(e), lineFromStack(e && e.stack));
process.on('unhandledRejection', fail);
process.on('uncaughtException', fail);

(async () => {
  try {
    let script;
    try {
      script = new vm.Script(workerData.code, { filename: 'snippet.js' });
    } catch (e) {
      if (!/\bawait\b/.test(workerData.code)) throw e;
      try {
        // A single expression keeps its value; several statements run as a block.
        script = new vm.Script(`(async () => (${workerData.code.trim().replace(/;$/, '')}\n))()`, { filename: 'snippet.js' });
      } catch {
        script = new vm.Script(`(async () => {${workerData.code}\n})()`, { filename: 'snippet.js' });
      }
    }
    let value = script.runInContext(context, { timeout: workerData.timeout });
    if (value && typeof value.then === 'function') value = await value;
    if (value !== undefined) post('result', show(value));
  } catch (e) {
    fail(e);
  }
})();
