'use strict';
const PARSERS = { javascript: 'babel', javascriptreact: 'babel', typescript: 'typescript', typescriptreact: 'typescript', json: 'json', jsonc: 'json', html: 'html', css: 'css', scss: 'scss', less: 'less' };

async function format(code, languageId, options = {}) {
  const parser = PARSERS[languageId];
  if (!parser) throw new Error(`Formatting is not supported for "${languageId}".`);
  return require('prettier').format(code, { ...options, parser });
}

async function minify(code, fileName) {
  if (/\.jsonc?$/i.test(fileName)) return require('./jsonConvert').minifyJson(code);
  if (/\.([cm]?ts|tsx|jsx)$/i.test(fileName)) {
    const ts = require('typescript');
    code = ts.transpileModule(code, { fileName, compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.React } }).outputText;
  }
  const isModule = /\.mjs$/i.test(fileName) || /^\s*(import|export)\b/m.test(code);
  const result = await require('terser').minify(code, { module: isModule, compress: true, mangle: true, format: { comments: false } });
  return result.code;
}

module.exports = { format, minify };
