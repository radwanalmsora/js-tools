'use strict';
const { Worker } = require('worker_threads');
const path = require('path');

/** Runs a snippet in a separate thread; the thread is killed after `timeout` ms. */
function run(code, { timeout = 3000, fileName = 'snippet.js' } = {}) {
  if (/\.([cm]?ts|tsx|jsx)$/i.test(fileName)) {
    const ts = require('typescript');
    code = ts.transpileModule(code, { fileName, compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.React } }).outputText;
  }
  return new Promise((resolve) => {
    const messages = [];
    const worker = new Worker(path.join(__dirname, 'runnerWorker.js'), {
      workerData: { code, timeout }, resourceLimits: { maxOldGenerationSizeMb: 128 },
    });
    let done = false;
    let timer;
    const finish = (extra) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (extra) messages.push(extra);
      worker.terminate();
      resolve(messages);
    };
    timer = setTimeout(() => finish({ type: 'error', text: `Timed out after ${timeout} ms` }), timeout + 500);
    worker.on('message', (m) => messages.push(m));
    worker.on('error', (e) => finish({ type: 'error', text: e.message }));
    worker.on('exit', () => finish());
  });
}

module.exports = { run };
