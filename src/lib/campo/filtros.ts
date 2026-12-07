import { z } from "zod";
import type { FiltroObs } from "@/lib/estatistica";

/**
 * Filtros de resultados vindos da URL (?estadio=R8,R5&tratamento=<uuid>&parcela=<uuid>&de=2026-01-01&ate=…&variavel=…).
 * Usado pela tela de resultados, pelo relatório PDF e pela exportação — sempre a mesma interpretação.
 */
const lista = (re: RegExp, max: number) =>
  z
    .union([z.string(), z.array(z.string())])
    .optional()
    .transform((v) => (Array.isArray(v) ? v.join(",") : (v ?? "")))
    .transform((s) => [...new Set(s.split(",").map((x) => x.trim()).filter((x) => re.test(x)))].slice(0, max));

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const data = z
  .string()
  .optional()
  .transform((v) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null));

export const filtrosSchema = z.object({
  estadio: lista(/^[A-Za-z0-9]{1,12}$/, 40),
  tratamento: lista(UUID, 200),
  parcela: lista(UUID, 3000),
  de: data,
  ate: data,
  variavel: z
    .string()
    .optional()
    .transform((v) => (v && /^[a-z][a-z0-9_]{0,39}$/.test(v) ? v : null)),
});
export type FiltrosCampo = z.infer<typeof filtrosSchema>;

export function lerFiltros(sp: Record<string, string | string[] | undefined> | URLSearchParams): FiltrosCampo {
  const obj: Record<string, string | string[] | undefined> = {};
  if (sp instanceof URLSearchParams) for (const k of ["estadio", "tratamento", "parcela", "de", "ate", "variavel"]) obj[k] = sp.getAll(k).join(",") || undefined;
  else Object.assign(obj, sp);
  return filtrosSchema.parse(obj);
}

export function paraFiltroObs(f: FiltrosCampo): FiltroObs {
  return { estadios: f.estadio, tratamentos: f.tratamento, parcelas: f.parcela, de: f.de, ate: f.ate };
}

/** Monta a query string (sem “?”) a partir de filtros parciais — usado pelos links de filtro cruzado. */
export function queryFiltros(f: Partial<FiltrosCampo>): string {
  const p = new URLSearchParams();
  if (f.estadio?.length) p.set("estadio", f.estadio.join(","));
  if (f.tratamento?.length) p.set("tratamento", f.tratamento.join(","));
  if (f.parcela?.length) p.set("parcela", f.parcela.join(","));
  if (f.de) p.set("de", f.de);
  if (f.ate) p.set("ate", f.ate);
  if (f.variavel) p.set("variavel", f.variavel);
  return p.toString();
}

/** Restringe os filtros ao escopo de um link de cliente (interseção; escopo vazio = sem restrição). */
export function limitarAoEscopo(f: FiltrosCampo, escopo: { tratamentos?: string[]; parcelas?: string[] }): FiltrosCampo {
  const inter = (pedido: string[], permitido?: string[]) => (permitido?.length ? (pedido.length ? pedido.filter((x) => permitido.includes(x)) : permitido) : pedido);
  const tratamento = inter(f.tratamento, escopo.tratamentos);
  const parcela = inter(f.parcela, escopo.parcelas);
  // pedido fora do escopo → filtro impossível (nada), nunca “sem filtro”
  return {
    ...f,
    tratamento: escopo.tratamentos?.length && f.tratamento.length && !tratamento.length ? ["00000000-0000-0000-0000-000000000000"] : tratamento,
    parcela: escopo.parcelas?.length && f.parcela.length && !parcela.length ? ["00000000-0000-0000-0000-000000000000"] : parcela,
  };
}
