#!/usr/bin/env node
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dir = path.dirname(fileURLToPath(import.meta.url));
const output = process.argv[2] || path.join(dir, "..", "Tutoria-PEI-prototipo-v0.2.9-homologacao.html");
const [html, css, core, app] = await Promise.all([
  readFile(path.join(dir, "index.html"), "utf8"),
  readFile(path.join(dir, "styles.css"), "utf8"),
  readFile(path.join(dir, "core.js"), "utf8"),
  readFile(path.join(dir, "app.js"), "utf8")
]);

const coreInline = core.replace(/^export\s+/gm, "");
const appInline = app.replace(/^import\s*\{[\s\S]*?\}\s*from\s*"\.\/core\.js\?v=[^"]+";\s*/m, "");
const script = `window.__TUTORIA_PEI_SINGLE_FILE__ = true;\n${coreInline}\n\n${appInline}`.replaceAll("</script", "<\\/script");
const single = html
  .replace("script-src 'self' https://accounts.google.com", "script-src 'unsafe-inline' https://accounts.google.com")
  .replace(/\s*<link rel="icon"[^>]*>/, "")
  .replace(/\s*<link rel="manifest"[^>]*>/, "")
  .replace(/\s*<link rel="stylesheet"[^>]*>/, () => `\n  <style>\n${css}\n  </style>`)
  .replace(/\s*<script type="module" src="app\.js\?v=[^"]+"><\/script>/, () => `\n  <script>\n${script}\n  </script>`);

await writeFile(output, single);
console.log(`Arquivo único gerado: ${output}`);
