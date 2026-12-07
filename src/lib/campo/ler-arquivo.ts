"use client";

import Papa from "papaparse";

/** Lê .csv (vírgula ou ponto e vírgula, com ou sem BOM) ou .xlsx no navegador → linhas com cabeçalho. */
export async function lerArquivoPlanilha(f: File): Promise<Record<string, unknown>[]> {
  if (f.size > 15 * 1024 * 1024) throw new Error("Arquivo maior que 15 MB.");
  if (/\.csv$/i.test(f.name) || f.type === "text/csv") {
    const text = (await f.text()).replace(/^﻿/, "");
    const parsed = Papa.parse<Record<string, string>>(text, { header: true, skipEmptyLines: "greedy", transformHeader: (h) => h.trim() });
    return parsed.data;
  }
  if (/\.xlsx$/i.test(f.name)) {
    const { default: readXlsxFile } = await import("read-excel-file/browser");
    const sheet = (await readXlsxFile(f)) as unknown as unknown[][];
    const [head, ...body] = sheet;
    const hs = (head ?? []).map((h) => String(h ?? "").trim());
    return body.map((r) => Object.fromEntries(hs.map((h, i) => [h, r[i] ?? ""])));
  }
  throw new Error("Use arquivo .xlsx ou .csv.");
}
