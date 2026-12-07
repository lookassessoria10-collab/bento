/**
 * Gera o bloco SQL do catálogo padrão (culturas + estádios) a partir de src/lib/campo/catalogo.ts
 * e o grava entre os marcadores da migração 16.
 *   npx tsx scripts/gerar-catalogo-sql.ts          → reescreve o bloco
 *   npx tsx scripts/gerar-catalogo-sql.ts --check  → só confere (sai com 1 se estiver desatualizado)
 */
import { readFileSync, writeFileSync } from "node:fs";
import { catalogoSql, MIGRACAO_CATALOGO } from "../src/lib/campo/catalogo-sql";

const file = MIGRACAO_CATALOGO;
const src = readFileSync(file, "utf8");
const start = src.indexOf("-- >>> catalogo");
const end = src.indexOf("-- <<< catalogo");
if (start < 0 || end < 0) throw new Error("Marcadores do catálogo não encontrados na migração.");
const eol = src.includes("\r\n") ? "\r\n" : "\n";
const block = `-- >>> catalogo (gerado por scripts/gerar-catalogo-sql.ts; não edite à mão)${eol}${catalogoSql().split("\n").join(eol)}${eol}`;
const next = src.slice(0, start) + block + src.slice(end);
if (process.argv.includes("--check")) {
  if (next !== src) {
    console.error("Catálogo da migração desatualizado. Rode: npx tsx scripts/gerar-catalogo-sql.ts");
    process.exit(1);
  }
  console.log("Catálogo da migração em dia.");
} else {
  writeFileSync(file, next);
  console.log("Bloco do catálogo atualizado em", file);
}
