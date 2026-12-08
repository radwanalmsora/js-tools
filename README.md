# JS Tools

An all-in-one toolkit for JavaScript and TypeScript developers. Every feature is a separate module that loads only when you use it.

Open all tools from the **JS Tools** button in the status bar (`Ctrl+Alt+T` / `Cmd+Alt+T`), the Command Palette, or the editor context menu.

## Live preview and execution

| Feature | How to use | Details |
|---|---|---|
| Live Server | **Go Live** in the status bar | Serves your folder on `localhost` and reloads the browser over WebSockets when a file changes. Uses your preferred port, or a free one. |
| Inline Code Runner | Select code, `Ctrl+Alt+R` / `Cmd+Alt+R` | Shows `console` output and the last value beside the line and in the Output panel. Runs in a separate thread with a timeout. |
| Regex Tester | *Regex Tester* | Live highlighting, capture groups and a token-by-token explanation. |

## Formatting and cleanup

- **Format file** with Prettier (JS, TS, JSX, JSON, HTML, CSS).
- **Minify file** with Terser. Writes `name.min.js` (or `.min.json`) beside the original.
- **Remove console logs** and `debugger` from one file or the whole project, after confirmation.

## Refactoring and converters

- **ES5 to ES6+**: `var` to `const`/`let`, anonymous functions to arrows, string concatenation to template literals.
- **`.then()` to `async/await`** with `try`/`catch`/`finally`. Put the cursor on the chain.
- **JSON to JavaScript or TypeScript interfaces** (selection or clipboard).
- **cURL to `fetch`** (selection or clipboard).

All code changes are based on a syntax tree (TypeScript Compiler API), never on text replacement. When a change could alter behaviour, the code is left as it is.

## Quality and security

- **Security scan**: `eval`, `new Function`, string timers, XSS sinks such as `innerHTML`, and exposed API keys. Results appear in the Problems panel.
- **Complexity analyzer**: long, deeply nested or complex functions.
- **Import Cost**: approximate size of each imported package (all reachable files before minification, plus gzip).

## Productivity

- **JSDoc generator**: `Ctrl+Alt+D` / `Cmd+Alt+J` inside a function.
- **Mock data generator**: up to 10,000 records, offline.
- **package.json manager**: list, check, update and remove dependencies with npm, yarn, pnpm or bun.

### Snippets

`clg` `cwn` `cer` `clv` `fch` `ael` `qs` `aaf` `tca`

## Languages

English, العربية, Español, Français, Deutsch, Português (Brasil), Русский, 简体中文, 日本語, Türkçe.

Menus, messages and panels follow the VS Code display language, then your operating system language, then English. Override with `jsTools.language`. Command Palette titles follow the VS Code display language only. Some detailed technical errors are shown in English.

## Requirements and limits

- VS Code 1.85 or later on Windows, macOS or Linux, including Remote SSH, WSL and Dev Containers. Browser-only VS Code (vscode.dev) is not supported.
- The code runner isolates snippets from `require`, files and network helpers, but Node's `vm` is **not a security boundary**. Run only code you trust.
- Checking for package updates needs an internet connection.
- Review refactoring results before committing. `Ctrl+Z` undoes them.

## License

MIT
