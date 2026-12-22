#!/usr/bin/env node
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(process.argv[2] || path.dirname(fileURLToPath(import.meta.url)));
const ignoredDirs = new Set([".git", "node_modules"]);
const fictionalNames = [
  "Marina Exemplo",
  "Rafael Exemplo",
  "Beatriz Exemplo",
  "Lucas Exemplo",
  "Cláudia Exemplo",
  "Paulo Exemplo",
  "Sônia Exemplo",
  "Marta Exemplo"
];
const phonePattern = /(?:\+?55\s*)?(?:\(?\d{2}\)?\s*)?(?:9\s*)?\d{4}[- ]\d{4}\b/g;
const vaultNamePattern = /(?:tutoria-pei-.*|.*cofre.*|.*-arquivo)\.json$/i;
const textExtensions = new Set([".js", ".mjs", ".html", ".css", ".md", ".json", ".webmanifest", ".svg", ".txt", ".yml", ".yaml"]);
const findings = [];

async function walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (ignoredDirs.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) await walk(full);
    else if (entry.isFile()) await inspect(full);
  }
}

async function inspect(file) {
  const relative = path.relative(root, file) || path.basename(file);
  if (relative === "audit-pre-github.mjs") return;
  const info = await stat(file);
  if (vaultNamePattern.test(path.basename(file))) {
    findings.push({ level: "erro", file: relative, message: "Arquivo com nome de cofre, backup ou arquivo de ciclo. Não enviar ao GitHub." });
  }
  if (!textExtensions.has(path.extname(file).toLowerCase()) || info.size > 2_000_000) return;
  const text = await readFile(file, "utf8").catch(() => "");
  if (text.includes('"format": "tutoria-pei-vault"') || text.includes('"format":"tutoria-pei-vault"')) {
    findings.push({ level: "erro", file: relative, message: "Conteúdo de envelope de cofre detectado. Não enviar ao GitHub." });
  }
  for (const name of fictionalNames) {
    if (text.includes(name)) {
      findings.push({ level: "aviso", file: relative, message: `Nome fictício de demonstração encontrado: ${name}. Confirmar que é somente seed ou teste.` });
    }
  }
  for (const match of text.matchAll(phonePattern)) {
    const value = match[0];
    const digits = value.replace(/\D/g, "");
    if (digits.includes("90000")) {
      findings.push({ level: "aviso", file: relative, message: `Telefone fictício de demonstração encontrado: ${value}.` });
    } else if (digits.length >= 10) {
      findings.push({ level: "erro", file: relative, message: `Possível telefone real encontrado: ${value}. Remover antes de qualquer push.` });
    }
  }
}

await walk(root);
if (!findings.length) {
  console.log("Auditoria pré-GitHub: nenhum nome fictício, telefone ou JSON de cofre encontrado.");
  process.exit(0);
}
for (const finding of findings) {
  console.log(`${finding.level.toUpperCase()} ${finding.file}: ${finding.message}`);
}
const errors = findings.filter((finding) => finding.level === "erro");
console.log(`\nAuditoria pré-GitHub: ${errors.length} erro(s), ${findings.length - errors.length} aviso(s).`);
if (errors.length) process.exit(1);
console.log("Avisos são esperados apenas em seed e testes fictícios. Revise cada um antes do push.");
