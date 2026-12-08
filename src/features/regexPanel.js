'use strict';
const { vscode, t, webviewPage, escapeHtml } = require('./util');
const { language } = require('../i18n');

let panel = null;

const SCRIPT = `
const api = acquireVsCodeApi(); const $ = (id) => document.getElementById(id); let timer;
const send = () => { clearTimeout(timer); timer = setTimeout(() => api.postMessage({ pattern: $('p').value, flags: $('f').value, text: $('s').value }), 200); };
['p', 'f', 's'].forEach((id) => $(id).addEventListener('input', send));
const el = (tag, text) => { const n = document.createElement(tag); n.textContent = text; return n; };
window.addEventListener('message', ({ data }) => {
  if (data.text !== undefined && data.text !== $('s').value) return;
  $('status').textContent = data.error || data.summary; $('status').className = data.error ? 'error' : '';
  const out = $('out'); out.textContent = ''; let last = 0;
  for (const m of data.matches || []) {
    if (m.index < last) continue;
    out.append(data.text.slice(last, m.index), el('mark', data.text.slice(m.index, m.index + m.length))); last = m.index + m.length;
  }
  if (!data.error) out.append(data.text.slice(last));
  $('groups').textContent = (data.matches || []).filter((m) => m.groups.length).slice(0, 50).map((m, i) => (i + 1) + ': ' + JSON.stringify(m.named || m.groups)).join('\\n');
  const rows = $('explain'); rows.textContent = '';
  for (const x of data.explain || []) { const tr = document.createElement('tr'); const td = document.createElement('td'); td.append(el('code', x.token)); tr.append(td, el('td', x.label)); rows.append(tr); }
});
send();`;

function open() {
  if (panel) return panel.reveal();
  panel = vscode.window.createWebviewPanel('jsTools.regex', t('regex'), vscode.ViewColumn.Beside, { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [] });
  const label = (k) => escapeHtml(t(k));
  panel.webview.html = webviewPage(label('regex'), `
<label>${label('pattern')}<input id="p" dir="ltr" value="(\\w+)@(\\w+)\\.com"></label>
<label>${label('flags')}<input id="f" dir="ltr" value="g"></label>
<label>${label('testText')}<textarea id="s" dir="auto" rows="5">sara@example.com, omar@test.com</textarea></label>
<p id="status" aria-live="polite"></p><pre id="out"></pre><pre id="groups"></pre>
<h3>${label('explanation')}</h3><table><tbody id="explain"></tbody></table>`, SCRIPT, language() === 'ar');
  panel.webview.onDidReceiveMessage(async ({ pattern, flags, text }) => {
    const core = require('../core/regex');
    try {
      const matches = await core.test(pattern, flags, text);
      const explain = core.explain(pattern).slice(0, 200).map((x) => ({ token: x.token, label: t(x.key) }));
      if (panel) panel.webview.postMessage({ matches, text, explain, summary: t('matches', matches.length) });
    } catch (error) {
      if (panel) panel.webview.postMessage({ error: error.message });
    }
  });
  panel.onDidDispose(() => { panel = null; });
  return undefined;
}

const dispose = () => { if (panel) panel.dispose(); };

module.exports = { open, dispose };
