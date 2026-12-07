import "server-only";
import writeXlsxFile from "write-excel-file/node";

/** Gera um .xlsx simples (cabeçalho em negrito e congelado) a partir de cabeçalhos e linhas. */
export async function gerarXlsx(sheet: string, headers: { key: string; label: string }[], rows: Record<string, unknown>[]): Promise<Buffer> {
  const cell = (v: unknown) => {
    if (v === null || v === undefined || v === "") return null;
    if (typeof v === "number" && Number.isFinite(v)) return { value: v, type: Number };
    if (typeof v === "boolean") return { value: v ? "sim" : "não", type: String };
    return { value: String(v), type: String };
  };
  const data = [
    headers.map((h) => ({ value: h.label, type: String, fontWeight: "bold" as const })),
    ...rows.map((r) => headers.map((h) => cell(r[h.key]))),
  ];
  return writeXlsxFile(data as never, {
    sheet: sheet.slice(0, 31),
    stickyRowsCount: 1,
    columns: headers.map((h) => ({ width: Math.min(Math.max(h.label.length + 2, 10), 40) })),
  } as never).toBuffer();
}
