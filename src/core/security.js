'use strict';
const { ts, parse, walk } = require('./ast');

const SECRET_VALUES = [
  [/AKIA[0-9A-Z]{16}/, 'AWS access key'], [/AIza[0-9A-Za-z_-]{35}/, 'Google API key'],
  [/gh[pousr]_[A-Za-z0-9]{36,}/, 'GitHub token'], [/sk_live_[0-9a-zA-Z]{16,}/, 'Stripe live key'],
  [/xox[baprs]-[0-9A-Za-z-]{10,}/, 'Slack token'], [/sk-[A-Za-z0-9_-]{32,}/, 'Secret API key'],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'Private key'],
];
const SECRET_NAME = /(api[_-]?key|secret|passw(or)?d|access[_-]?token|auth[_-]?token|private[_-]?key)/i;

function scan(code, fileName) {
  const sf = parse(code, fileName);
  const out = [];
  const add = (node, rule, detail = '') => out.push({ rule, detail, start: node.getStart(sf), end: node.end });
  const isStatic = (n) => ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n);
  const nameOf = (n) => (n && (ts.isIdentifier(n) || ts.isStringLiteral(n)) ? n.text :
    n && ts.isPropertyAccessExpression(n) ? n.name.text : '');

  walk(sf, (n) => {
    if (ts.isCallExpression(n) || ts.isNewExpression(n)) {
      const callee = nameOf(n.expression);
      const first = n.arguments && n.arguments[0];
      if (callee === 'eval') add(n, 'eval');
      else if (callee === 'Function') add(n, 'newFunction');
      else if ((callee === 'setTimeout' || callee === 'setInterval') && first && (isStatic(first) || ts.isTemplateExpression(first))) add(n, 'stringTimer');
      else if (callee === 'insertAdjacentHTML' && n.arguments[1] && !isStatic(n.arguments[1])) add(n, 'xss', callee);
      else if (/^document\.write(ln)?$/.test(n.expression.getText(sf))) add(n, 'xss', 'document.write');
    }
    if (ts.isBinaryExpression(n) && ts.isPropertyAccessExpression(n.left) && /^(inner|outer)HTML$/.test(n.left.name.text) &&
      (n.operatorToken.kind === ts.SyntaxKind.EqualsToken || n.operatorToken.kind === ts.SyntaxKind.PlusEqualsToken) && !isStatic(n.right)) {
      add(n, 'xss', n.left.name.text);
    }
    if (ts.isJsxAttribute(n) && n.name.getText(sf) === 'dangerouslySetInnerHTML') add(n, 'xss', 'dangerouslySetInnerHTML');
    if (isStatic(n) || ts.isTemplateHead(n)) {
      const hit = SECRET_VALUES.find(([re]) => re.test(n.text));
      const p = n.parent;
      const key = ts.isVariableDeclaration(p) || ts.isPropertyAssignment(p) ? nameOf(p.name) :
        ts.isBinaryExpression(p) ? nameOf(p.left) : '';
      if (hit) add(n, 'secret', hit[1]);
      else if (SECRET_NAME.test(key) && n.text.length >= 8 && !/\s|your|example|xxxx|\*\*\*/i.test(n.text)) add(n, 'secret', key);
    }
  });
  return out;
}

module.exports = { scan };
