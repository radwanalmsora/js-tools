'use strict';
const { ts, parse, walk, applyEdits } = require('./ast');

function withChecker(code, fileName) {
  const sf = parse(code, fileName);
  const host = {
    getSourceFile: (f) => (f === fileName ? sf : undefined), writeFile() {}, getDefaultLibFileName: () => 'lib.d.ts',
    useCaseSensitiveFileNames: () => true, getCanonicalFileName: (f) => f, getCurrentDirectory: () => '',
    getNewLine: () => '\n', fileExists: (f) => f === fileName, readFile: () => undefined,
  };
  const program = ts.createProgram([fileName], { allowJs: true, noLib: true, noResolve: true }, host);
  return { sf: program.getSourceFile(fileName), checker: program.getTypeChecker() };
}

function symbolOf(node, checker) {
  const p = node.parent;
  if (ts.isShorthandPropertyAssignment(p) && p.name === node) return checker.getShorthandAssignmentValueSymbol(p);
  if (ts.isExportSpecifier(p)) return checker.getExportSpecifierLocalTargetSymbol(p);
  return checker.getSymbolAtLocation(node);
}

function referenceMap(sf, checker) {
  const map = new Map();
  walk(sf, (n) => {
    if (!ts.isIdentifier(n)) return;
    const s = symbolOf(n, checker);
    if (!s) return;
    if (!map.has(s)) map.set(s, []);
    map.get(s).push(n);
  });
  return map;
}

function isWrite(id) {
  let n = id;
  while (ts.isArrayLiteralExpression(n.parent) || ts.isObjectLiteralExpression(n.parent) ||
    ts.isShorthandPropertyAssignment(n.parent) || ts.isSpreadElement(n.parent) ||
    (ts.isPropertyAssignment(n.parent) && n.parent.initializer === n)) n = n.parent;
  const p = n.parent;
  if (ts.isBinaryExpression(p) && p.left === n) {
    const k = p.operatorToken.kind;
    return k >= ts.SyntaxKind.FirstAssignment && k <= ts.SyntaxKind.LastAssignment;
  }
  if ((ts.isPrefixUnaryExpression(p) || ts.isPostfixUnaryExpression(p)) &&
    (p.operator === ts.SyntaxKind.PlusPlusToken || p.operator === ts.SyntaxKind.MinusMinusToken)) return true;
  return (ts.isForInStatement(p) || ts.isForOfStatement(p)) && p.initializer === n;
}

const isLoop = (n) => ts.isForStatement(n) || ts.isForInStatement(n) || ts.isForOfStatement(n) ||
  ts.isWhileStatement(n) || ts.isDoStatement(n);

function inLoop(node) {
  for (let n = node.parent; n && !ts.isFunctionLike(n); n = n.parent) if (isLoop(n)) return true;
  return false;
}

function capturedByClosure(ref, scope) {
  for (let n = ref.parent; n && n !== scope; n = n.parent) if (ts.isFunctionLike(n)) return true;
  return false;
}

/** var -> const/let, only where block scoping cannot change behaviour. */
function varPass(code, fileName) {
  const { sf, checker } = withChecker(code, fileName);
  let unsafeFile = false;
  const globalProps = new Set();
  walk(sf, (n) => {
    if (n.kind === ts.SyntaxKind.WithStatement || (ts.isIdentifier(n) && n.text === 'eval')) unsafeFile = true;
    if (ts.isPropertyAccessExpression(n) && /^(window|globalThis|self|this)$/.test(n.expression.getText(sf))) globalProps.add(n.name.text);
  });
  if (unsafeFile) return [];
  const refs = referenceMap(sf, checker);
  const edits = [];
  walk(sf, (list) => {
    if (!ts.isVariableDeclarationList(list) || (list.flags & ts.NodeFlags.BlockScoped)) return;
    const p = list.parent;
    const loopHead = (ts.isForStatement(p) || ts.isForInStatement(p) || ts.isForOfStatement(p)) && p.initializer === list;
    let scope = p;
    if (!loopHead) {
      if (!ts.isVariableStatement(p)) return;
      scope = p.parent;
      if (!(ts.isBlock(scope) || ts.isSourceFile(scope) || ts.isModuleBlock(scope))) return;
    }
    let reassigned = false;
    let allInitialized = true;
    for (const d of list.declarations) {
      if (!ts.isIdentifier(d.name)) return;
      const symbol = checker.getSymbolAtLocation(d.name);
      if (!symbol || (symbol.declarations || []).length !== 1) return;
      if (ts.isSourceFile(scope) && globalProps.has(d.name.text)) return;
      if (!d.initializer) {
        allInitialized = false;
        if (!loopHead && inLoop(d)) return;
      }
      for (const ref of refs.get(symbol) || []) {
        if (ref === d.name) continue;
        if (ref.getStart(sf) < scope.getStart(sf) || ref.end > scope.end) return;
        if (!loopHead && ref.getStart(sf) < d.end) return;
        if (loopHead && ref.getStart(sf) < d.name.getStart(sf)) return;
        // Per-iteration bindings would change what closures created in loops observe.
        if (capturedByClosure(ref, scope) && (loopHead || inLoop(d))) return;
        if (isWrite(ref)) reassigned = true;
      }
    }
    const forEach = ts.isForInStatement(p) || ts.isForOfStatement(p);
    const keyword = reassigned || (!forEach && !allInitialized) || ts.isForStatement(p) ? 'let' : 'const';
    const start = list.getStart(sf);
    edits.push({ start, end: start + 3, text: keyword });
  });
  return edits;
}

function usesOwnContext(fn) {
  let found = false;
  const visit = (n) => {
    if (n.kind === ts.SyntaxKind.ThisKeyword || n.kind === ts.SyntaxKind.SuperKeyword || n.kind === ts.SyntaxKind.MetaProperty) found = true;
    if (ts.isIdentifier(n) && (n.text === 'arguments' || n.text === 'eval')) found = true;
    // Arrows share the outer context; other functions and classes have their own.
    if (ts.isFunctionExpression(n) || ts.isFunctionDeclaration(n) || ts.isClassLike(n) || ts.isMethodDeclaration(n)) return;
    ts.forEachChild(n, visit);
  };
  fn.parameters.forEach(visit);
  ts.forEachChild(fn.body, visit);
  return found;
}

/** Anonymous function expressions used as callbacks or variable values -> arrows. */
function arrowPass(code, fileName) {
  const { sf, checker } = withChecker(code, fileName);
  const refs = referenceMap(sf, checker);
  const edits = [];
  walk(sf, (fn) => {
    if (!ts.isFunctionExpression(fn) || fn.name || fn.asteriskToken || usesOwnContext(fn)) return;
    const p = fn.parent;
    const callback = ts.isCallExpression(p) && p.arguments.includes(fn);
    const value = ts.isVariableDeclaration(p) && p.initializer === fn && ts.isIdentifier(p.name);
    if (!callback && !value) return;
    if (value) {
      const symbol = checker.getSymbolAtLocation(p.name);
      const constructs = (refs.get(symbol) || []).some((r) => (ts.isNewExpression(r.parent) && r.parent.expression === r) ||
        (ts.isPropertyAccessExpression(r.parent) && r.parent.name.text === 'prototype') ||
        (ts.isBinaryExpression(r.parent) && r.parent.operatorToken.kind === ts.SyntaxKind.InstanceOfKeyword));
      if (constructs || /^[A-Z]/.test(p.name.text)) return;
    }
    const names = fn.parameters.map((x) => x.name.getText(sf));
    if (new Set(names).size !== names.length) return;
    const open = code.indexOf('(', fn.getStart(sf));
    const head = code.slice(open, fn.body.getStart(sf)).trimEnd();
    const isAsync = (fn.modifiers || []).some((m) => m.kind === ts.SyntaxKind.AsyncKeyword);
    if (fn.typeParameters) return;
    edits.push({ start: fn.getStart(sf), end: fn.end, text: `${isAsync ? 'async ' : ''}${head} => ${fn.body.getText(sf)}` });
  });
  return edits;
}

/** 'a' + b + 'c' -> `a${b}c` */
function templatePass(code, fileName) {
  const sf = parse(code, fileName);
  const edits = [];
  const isPlus = (n) => ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.PlusToken;
  walk(sf, (node) => {
    if (!isPlus(node) || isPlus(node.parent)) return;
    const parts = [];
    const flatten = (n) => { if (isPlus(n)) { flatten(n.left); parts.push(n.right); } else parts.push(n); };
    flatten(node);
    const first = parts.findIndex((x) => ts.isStringLiteral(x));
    if (first < 0 || parts.every((x) => ts.isStringLiteral(x))) return;
    // Comments between operands would be lost.
    for (let k = 1; k < parts.length; k++) {
      if (/\/[/*]/.test(code.slice(parts[k - 1].end, parts[k].getStart(sf)))) return;
    }
    const literal = (x) => x.getText(sf).slice(1, -1);
    if (parts.some((x) => ts.isStringLiteral(x) && /\\[1-9]|\\0\d/.test(literal(x)))) return;
    let out = '';
    let i = 0;
    // Leading non-strings are still numeric addition, so keep them in one placeholder.
    if (first > 1) {
      out = '${' + code.slice(parts[0].getStart(sf), parts[first - 1].end) + '}';
      i = first;
    }
    for (; i < parts.length; i++) {
      const x = parts[i];
      if (ts.isStringLiteral(x)) out += literal(x).replace(/`/g, '\\`').replace(/\$(?=\{|$)/g, '\\$');
      else out += '${' + x.getText(sf) + '}';
    }
    edits.push({ start: node.getStart(sf), end: node.end, text: '`' + out + '`' });
  });
  return edits;
}

function toES6(code, fileName = 'file.js') {
  let current = code;
  let changes = 0;
  for (const pass of [varPass, arrowPass, templatePass]) {
    for (let i = 0; i < 20; i++) {
      const edits = pass(current, fileName);
      if (!edits.length) break;
      const result = applyEdits(current, edits);
      current = result.code;
      changes += result.count;
    }
  }
  parse(current, fileName);
  return { code: current, count: changes };
}

module.exports = { toES6 };
