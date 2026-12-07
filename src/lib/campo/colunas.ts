import { z } from "zod";
import type { Coluna } from "./catalogo";

export type { Coluna } from "./catalogo";
export type Valor = number | string | null;
export type Valores = Record<string, Valor>;

const key = z.string().regex(/^[a-z][a-z0-9_]{0,39}$/);

/** Esquema da definição de colunas guardada em stage_templates.colunas (jsonb). */
export const colunaSchema: z.ZodType<Coluna> = z.discriminatedUnion("tipo", [
  z.object({
    key,
    label: z.string().min(1).max(80),
    tipo: z.literal("numero"),
    unidade: z.string().max(20).optional(),
    min: z.number().optional(),
    max: z.number().optional(),
    casas: z.number().int().min(0).max(4).optional(),
  }),
  z.object({
    key,
    label: z.string().min(1).max(80),
    tipo: z.literal("escala"),
    min: z.number().int(),
    max: z.number().int(),
    rotulos: z.array(z.string().max(40)).optional(),
  }),
  z.object({ key, label: z.string().min(1).max(80), tipo: z.literal("texto"), max: z.number().int().min(1).max(300).optional() }),
]);
export const colunasSchema = z.array(colunaSchema).length(4);

/** Lê as colunas do banco com segurança (definição inválida → lista vazia, nunca quebra a tela). */
export function lerColunas(raw: unknown): Coluna[] {
  const r = colunasSchema.safeParse(raw);
  return r.success ? r.data : [];
}

/** Converte texto digitado/planilha/OCR em número: aceita vírgula decimal e separador de milhar. */
export function parseNumero(raw: unknown): number | null {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
  if (typeof raw !== "string") return null;
  let s = raw.trim().replace(/\s+/g, "");
  if (!s || s === "-" || s === "—") return null;
  s = s.replace(/%$/, "");
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, "");
  else s = s.replace(",", ".");
  if (!/^-?\d+(\.\d+)?$/.test(s)) return Number.NaN;
  return Number(s);
}

/** Valida um valor bruto contra a coluna. Vazio → null (válido: célula não avaliada). */
export function validarValor(col: Coluna, raw: unknown): { ok: true; valor: Valor } | { ok: false; erro: string } {
  if (raw === null || raw === undefined || (typeof raw === "string" && raw.trim() === "")) return { ok: true, valor: null };
  if (col.tipo === "texto") {
    const s = String(raw).trim();
    const max = col.max ?? 200;
    return s.length > max ? { ok: false, erro: `${col.label}: no máximo ${max} caracteres.` } : { ok: true, valor: s };
  }
  const n = parseNumero(raw);
  if (n === null) return { ok: true, valor: null };
  if (Number.isNaN(n)) return { ok: false, erro: `${col.label}: “${String(raw).slice(0, 20)}” não é um número.` };
  if (col.tipo === "escala") {
    if (!Number.isInteger(n)) return { ok: false, erro: `${col.label}: use um valor inteiro da escala.` };
    if (n < col.min || n > col.max) return { ok: false, erro: `${col.label}: escala de ${col.min} a ${col.max}.` };
    return { ok: true, valor: n };
  }
  if (col.min !== undefined && n < col.min) return { ok: false, erro: `${col.label}: mínimo ${col.min}${col.unidade ? ` ${col.unidade}` : ""}.` };
  if (col.max !== undefined && n > col.max) return { ok: false, erro: `${col.label}: máximo ${col.max}${col.unidade ? ` ${col.unidade}` : ""}.` };
  const casas = col.casas ?? 2;
  return { ok: true, valor: Math.round(n * 10 ** casas) / 10 ** casas };
}

/** Constrói o esquema Zod dos valores de uma avaliação a partir das 4 colunas do estádio. */
export function valoresSchema(colunas: Coluna[]) {
  const shape: Record<string, z.ZodType<Valor>> = {};
  for (const col of colunas) {
    shape[col.key] = z.unknown().transform((raw, ctx) => {
      const r = validarValor(col, raw);
      if (!r.ok) {
        ctx.addIssue({ code: "custom", message: r.erro });
        return z.NEVER;
      }
      return r.valor;
    }) as unknown as z.ZodType<Valor>;
  }
  return z.object(shape).strict();
}

/** Valida e normaliza um objeto de valores; devolve erros por coluna. */
export function validarValores(colunas: Coluna[], raw: Record<string, unknown>): { ok: true; valores: Valores } | { ok: false; erros: Record<string, string> } {
  const erros: Record<string, string> = {};
  const valores: Valores = {};
  for (const col of colunas) {
    const r = validarValor(col, raw[col.key]);
    if (r.ok) valores[col.key] = r.valor;
    else erros[col.key] = r.erro;
  }
  const desconhecidas = Object.keys(raw).filter((k) => !colunas.some((c) => c.key === k) && raw[k] !== null && raw[k] !== "" && raw[k] !== undefined);
  for (const k of desconhecidas) erros[k] = `Coluna “${k}” não existe neste estádio.`;
  return Object.keys(erros).length ? { ok: false, erros } : { ok: true, valores };
}

/** Há pelo menos um valor preenchido? */
export function temValor(v: Valores | null | undefined): boolean {
  return !!v && Object.values(v).some((x) => x !== null && x !== "");
}

export function formatarValor(col: Coluna, v: Valor): string {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "number") {
    const casas = col.tipo === "numero" ? (col.casas ?? 2) : 0;
    return v.toLocaleString("pt-BR", { maximumFractionDigits: casas });
  }
  return String(v);
}
