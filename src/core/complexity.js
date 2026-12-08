'use strict';
const { ts, parse, walk } = require('./ast');

function analyze(code, fileName, limits = { maxLines: 50, maxDepth: 4, maxComplexity: 10 }) {
  const sf = parse(code, fileName);
  const report = [];
  walk(sf, (fn) => {
    if (!ts.isFunctionLike(fn) || !fn.body) return;
    let complexity = 1;
    let depth = 0;
    const visit = (n, level) => {
      if (ts.isFunctionLike(n)) return;
      let next = level;
      const branch = ts.isIfStatement(n) || ts.isForStatement(n) || ts.isForInStatement(n) || ts.isForOfStatement(n) ||
        ts.isWhileStatement(n) || ts.isDoStatement(n);
      if (branch || ts.isCatchClause(n) || ts.isCaseClause(n) || ts.isConditionalExpression(n)) complexity++;
      if (ts.isBinaryExpression(n) && ['&&', '||', '??'].includes(n.operatorToken.getText(sf))) complexity++;
      const elseIf = ts.isIfStatement(n) && ts.isIfStatement(n.parent) && n.parent.elseStatement === n;
      if ((branch && !elseIf) || ts.isSwitchStatement(n) || ts.isTryStatement(n)) next = level + 1;
      depth = Math.max(depth, next);
      ts.forEachChild(n, (c) => { visit(c, next); });
    };
    visit(fn.body, 0);
    const line = (pos) => sf.getLineAndCharacterOfPosition(pos).line;
    const lines = line(fn.end) - line(fn.getStart(sf)) + 1;
    const name = (fn.name && fn.name.getText(sf)) || (fn.parent.name && fn.parent.name.getText(sf)) || '(anonymous)';
    const problem = lines > limits.maxLines || depth > limits.maxDepth || complexity > limits.maxComplexity;
    report.push({ name, line: line(fn.getStart(sf)), start: fn.getStart(sf), lines, depth, complexity, problem });
  });
  return report;
}

module.exports = { analyze };
