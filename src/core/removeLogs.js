'use strict';
const { ts, parse, walk, applyEdits } = require('./ast');

/** Removes console.<method>() calls and debugger statements. */
function removeLogs(code, fileName, methods = ['log', 'warn'], removeDebugger = true) {
  const sf = parse(code, fileName);
  const edits = [];
  const isLog = (n) => ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) &&
    ts.isIdentifier(n.expression.expression) && n.expression.expression.text === 'console' &&
    methods.includes(n.expression.name.text);

  const removeStatement = (node) => {
    let start = node.getStart(sf);
    let end = node.end;
    const parent = node.parent;
    const inList = ts.isBlock(parent) || ts.isSourceFile(parent) || ts.isModuleBlock(parent) ||
      ts.isCaseClause(parent) || ts.isDefaultClause(parent);
    if (!inList) { edits.push({ start, end, text: '{}' }); return; }
    const lineStart = code.lastIndexOf('\n', start - 1) + 1;
    let lineEnd = code.indexOf('\n', end);
    if (lineEnd < 0) lineEnd = code.length;
    if (!code.slice(lineStart, start).trim() && !code.slice(end, lineEnd).trim()) {
      start = lineStart;
      end = Math.min(lineEnd + 1, code.length);
    }
    // A lone ';' stops automatic semicolon insertion from joining the neighbouring lines.
    const next = code.slice(end).trimStart()[0];
    edits.push({ start, end, text: next && '([`+-/'.includes(next) ? ';' : '' });
  };

  walk(sf, (node) => {
    if (removeDebugger && node.kind === ts.SyntaxKind.DebuggerStatement) { removeStatement(node); return; }
    if (!isLog(node)) return;
    const parent = node.parent;
    if (ts.isExpressionStatement(parent)) removeStatement(parent);
    else if (ts.isArrowFunction(parent) && parent.body === node) edits.push({ start: node.getStart(sf), end: node.end, text: '{}' });
    else edits.push({ start: node.getStart(sf), end: node.end, text: 'void 0' });
  });

  const result = applyEdits(code, edits);
  parse(result.code, fileName);
  return result;
}

module.exports = { removeLogs };
