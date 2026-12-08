'use strict';
const { ts, parse, walk } = require('./ast');

function inferType(expr) {
  if (!expr) return 'void';
  if (ts.isStringLiteralLike(expr) || ts.isTemplateExpression(expr)) return 'string';
  if (ts.isNumericLiteral(expr)) return 'number';
  if (expr.kind === ts.SyntaxKind.TrueKeyword || expr.kind === ts.SyntaxKind.FalseKeyword) return 'boolean';
  if (ts.isArrayLiteralExpression(expr)) return 'Array';
  if (ts.isObjectLiteralExpression(expr)) return 'Object';
  if (ts.isBinaryExpression(expr)) {
    const op = expr.operatorToken.getText();
    if (['===', '!==', '==', '!=', '<', '>', '<=', '>=', 'instanceof', 'in'].includes(op)) return 'boolean';
    if (['-', '*', '/', '%', '**'].includes(op)) return 'number';
    if (op === '+' && (inferType(expr.left) === 'string' || inferType(expr.right) === 'string')) return 'string';
  }
  return '*';
}

function returnType(fn) {
  if (fn.type) return fn.type.getText();
  const types = new Set();
  if (!ts.isBlock(fn.body)) types.add(inferType(fn.body));
  else {
    const visit = (n) => {
      if (ts.isFunctionLike(n)) return;
      if (ts.isReturnStatement(n) && n.expression) types.add(inferType(n.expression));
      ts.forEachChild(n, visit);
    };
    ts.forEachChild(fn.body, visit);
  }
  const type = !types.size ? 'void' : types.has('*') ? '*' : [...types].join('|');
  const isAsync = (fn.modifiers || []).some((m) => m.kind === ts.SyntaxKind.AsyncKeyword);
  return isAsync ? `Promise<${type}>` : type;
}

/** Builds a JSDoc comment for the innermost function around `offset`. */
function jsdoc(code, offset, fileName = 'file.js') {
  const sf = parse(code, fileName);
  let best = null;
  walk(sf, (n) => {
    if (!ts.isFunctionLike(n) || !n.body) return;
    let outer = n;
    while (ts.isVariableDeclaration(outer.parent) || ts.isVariableDeclarationList(outer.parent) ||
      ts.isVariableStatement(outer.parent) || ts.isPropertyAssignment(outer.parent)) outer = outer.parent;
    const start = outer.getStart(sf);
    if (offset >= code.lastIndexOf('\n', start) + 1 && offset <= outer.end && (!best || start >= best.start)) best = { fn: n, start };
  });
  if (!best) throw new Error('Place the cursor inside a function.');
  if (ts.getJSDocCommentsAndTags(best.fn).length) throw new Error('This function already has a JSDoc comment.');
  const lineStart = code.lastIndexOf('\n', best.start - 1) + 1;
  const indent = code.slice(lineStart, best.start).match(/^\s*/)[0];
  const rows = ['/**', ' * Description.'];
  best.fn.parameters.forEach((p, i) => {
    let name = ts.isIdentifier(p.name) ? p.name.text : `param${i}`;
    if (name === 'this') return;
    let type = p.type ? p.type.getText(sf) : p.initializer ? inferType(p.initializer) :
      ts.isObjectBindingPattern(p.name) ? 'Object' : ts.isArrayBindingPattern(p.name) ? 'Array' : '*';
    if (p.dotDotDotToken) type = '...' + type.replace(/\[\]$/, '');
    if (p.initializer) name = `[${name}=${p.initializer.getText(sf).replace(/\s+/g, ' ')}]`;
    else if (p.questionToken) name = `[${name}]`;
    rows.push(` * @param {${type}} ${name}`);
  });
  if (!ts.isConstructorDeclaration(best.fn)) rows.push(` * @returns {${returnType(best.fn)}}`);
  rows.push(' */');
  return { position: lineStart, text: rows.map((r) => indent + r).join('\n') + '\n' };
}

module.exports = { jsdoc };
