'use strict';
const ts = require('typescript');

function kindOf(fileName) {
  if (/\.tsx$/i.test(fileName)) return ts.ScriptKind.TSX;
  if (/\.[cm]?ts$/i.test(fileName)) return ts.ScriptKind.TS;
  if (/\.jsx$/i.test(fileName)) return ts.ScriptKind.JSX;
  return ts.ScriptKind.JS;
}

/** Parses code and throws a readable error on any syntax error. */
function parse(code, fileName = 'file.js') {
  const sf = ts.createSourceFile(fileName, code, ts.ScriptTarget.Latest, true, kindOf(fileName));
  const error = sf.parseDiagnostics && sf.parseDiagnostics[0];
  if (error) {
    const { line } = sf.getLineAndCharacterOfPosition(error.start || 0);
    throw new Error(`Syntax error at line ${line + 1}: ${ts.flattenDiagnosticMessageText(error.messageText, ' ')}`);
  }
  return sf;
}

function walk(node, visit) {
  visit(node);
  ts.forEachChild(node, (child) => { walk(child, visit); });
}

/** Applies non-overlapping edits; when two overlap, the outer (earlier) one wins. */
function applyEdits(code, edits) {
  const sorted = [...edits].sort((a, b) => a.start - b.start || b.end - a.end);
  let out = '';
  let last = 0;
  let count = 0;
  for (const e of sorted) {
    if (e.start < last) continue;
    out += code.slice(last, e.start) + e.text;
    last = e.end;
    count++;
  }
  return { code: out + code.slice(last), count };
}

module.exports = { ts, parse, walk, applyEdits };
