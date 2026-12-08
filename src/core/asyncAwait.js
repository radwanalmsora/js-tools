'use strict';
const { ts, parse, walk } = require('./ast');

const fail = (why) => { throw new Error('This chain cannot be converted without changing its behaviour: ' + why); };

function readChain(expr) {
  const links = [];
  let node = expr;
  while (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) &&
    /^(then|catch|finally)$/.test(node.expression.name.text)) {
    links.unshift({ type: node.expression.name.text, args: node.arguments });
    node = node.expression.expression;
  }
  return links.length ? { source: node, links } : null;
}

function handlerParts(fn, sf) {
  if (!(ts.isArrowFunction(fn) || ts.isFunctionExpression(fn))) return null;
  if (fn.parameters.length > 1) fail('a callback has more than one parameter.');
  const param = fn.parameters[0] ? fn.parameters[0].name.getText(sf) : '';
  if (!ts.isBlock(fn.body)) return { param, statements: [], result: fn.body.getText(sf) };
  const list = [...fn.body.statements];
  const last = list[list.length - 1];
  const tail = last && ts.isReturnStatement(last) ? list.pop() : null;
  const visit = (n) => {
    if (ts.isFunctionLike(n)) return;
    if (ts.isReturnStatement(n)) fail('a callback returns early.');
    if (n.kind === ts.SyntaxKind.ThisKeyword && ts.isFunctionExpression(fn)) fail('a callback uses "this".');
    ts.forEachChild(n, visit);
  };
  list.forEach(visit);
  return { param, statements: list.map((s) => s.getText(sf)), result: tail && tail.expression ? tail.expression.getText(sf) : null };
}

function build(chain, sf, mode) {
  const { source, links } = chain;
  const thens = [];
  let katch = null;
  let fin = null;
  for (const link of links) {
    if (link.args.length !== 1) fail(`.${link.type}() must have exactly one argument.`);
    if (link.type === 'then') { if (katch || fin) fail('.then() follows .catch() or .finally().'); thens.push(link.args[0]); }
    else if (link.type === 'catch') { if (katch || fin) fail('there are several .catch() handlers.'); katch = link.args[0]; }
    else { if (fin) fail('there are several .finally() handlers.'); fin = link.args[0]; }
  }

  const declared = new Set();
  const seen = [source.getText(sf)];
  const declare = (name) => {
    for (const id of name.match(/[A-Za-z_$][\w$]*/g) || []) {
      const used = new RegExp(`(?<![\\w$.])${id.replace(/\$/g, '\\$')}(?![\\w$])`);
      if (declared.has(id) || seen.some((s) => used.test(s))) fail(`the name "${id}" would be declared twice or used before it exists.`);
      declared.add(id);
    }
  };

  const body = [];
  let value = `await ${source.getText(sf)}`;
  thens.forEach((fn, i) => {
    const h = handlerParts(fn, sf);
    if (!h) {
      const temp = `result${i + 1}`;
      declare(temp);
      body.push(`const ${temp} = ${value};`);
      value = `await ${fn.getText(sf)}(${temp})`;
      return;
    }
    if (h.param) { declare(h.param); body.push(`const ${h.param} = ${value};`); } else body.push(`${value};`);
    body.push(...h.statements);
    seen.push(...h.statements);
    if (h.result) { seen.push(h.result); value = `await ${h.result}`; } else value = 'undefined';
  });
  if (value !== 'undefined') body.push(mode === 'return' ? `return ${value};` : `${value};`);

  const lines = (list) => list.map((s) => '  ' + s).join('\n');
  if (!katch && !fin) return body.join('\n');
  let out = `try {\n${lines(body)}\n}`;
  if (katch) {
    const h = handlerParts(katch, sf);
    const name = h ? h.param : 'error';
    const inner = h ? [...h.statements] : [`${mode === 'return' ? 'return ' : ''}await ${katch.getText(sf)}(error);`];
    if (h && h.result) inner.push(mode === 'return' ? `return ${h.result};` : `${h.result};`);
    out += ` catch ${name ? `(${name}) ` : ''}{\n${lines(inner)}\n}`;
  }
  if (fin) {
    const h = handlerParts(fin, sf);
    const inner = h ? [...h.statements, ...(h.result ? [`await ${h.result};`] : [])] : [`await ${fin.getText(sf)}();`];
    out += ` finally {\n${lines(inner)}\n}`;
  }
  return out;
}

/** Converts the promise chain statement that contains `offset`. */
function toAsyncAwait(code, offset, fileName = 'file.js') {
  const sf = parse(code, fileName);
  let target = null;
  walk(sf, (n) => {
    if (!(ts.isExpressionStatement(n) || ts.isReturnStatement(n)) || !n.expression) return;
    if (offset < n.getStart(sf) || offset > n.end) return;
    let e = n.expression;
    const awaited = ts.isAwaitExpression(e);
    if (awaited) e = e.expression;
    const chain = readChain(e);
    if (chain) target = { node: n, chain, awaited };
  });
  if (!target) throw new Error('Place the cursor on a .then() / .catch() statement.');

  const { node, chain, awaited } = target;
  const isReturn = ts.isReturnStatement(node);
  let fn = node.parent;
  while (fn && !ts.isFunctionLike(fn)) fn = fn.parent;
  const isAsync = fn && (fn.modifiers || []).some((m) => m.kind === ts.SyntaxKind.AsyncKeyword);
  const list = node.parent.statements;
  const isLast = list && list[list.length - 1] === node && fn && node.parent === fn.body;
  if (isReturn && !isAsync) fail('make the enclosing function async first.');
  const inList = ts.isBlock(node.parent) || ts.isSourceFile(node.parent);
  if (!inList) fail('wrap the statement in braces { } first.');

  let out = build(chain, sf, isReturn ? 'return' : 'statement');
  const start = node.getStart(sf);
  const indent = code.slice(code.lastIndexOf('\n', start - 1) + 1, start).match(/^\s*/)[0];
  // A fire-and-forget chain stays non-blocking by living in its own async function.
  if (!isReturn && !awaited && !(isAsync && isLast)) {
    out = `(async () => {\n${out.split('\n').map((l) => '  ' + l).join('\n')}\n})();`;
    const before = code.slice(0, start).trimEnd();
    if (before && !/[;{}]$/.test(before)) out = ';' + out;
  }
  out = out.split('\n').join('\n' + indent);
  const result = code.slice(0, start) + out + code.slice(node.end);
  parse(result, fileName);
  return { code: result, start, end: node.end, text: out };
}

module.exports = { toAsyncAwait };
