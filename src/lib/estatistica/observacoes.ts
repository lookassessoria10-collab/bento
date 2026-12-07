import { produtividade } from "./colheita";

/** Uma avaliação de parcela já combinada com parcela, tratamento e estádio. */
export type Observacao = {
  plot_id: string;
  parcela: string;
  bloco: number | null;
  tratamento_id: string | null;
  tratamento: string | null;
  testemunha?: boolean;
  estadio: string | null;
  data: string | null;
  valores: Record<string, number | string | null>;
  /** área útil cadastrada da parcela (ou do ensaio) — usada se a área colhida não foi anotada */
  area_util_m2?: number | null;
  ocorrencia?: boolean;
};

/** Variáveis derivadas, calculadas a partir das colunas de colheita. */
export const VARIAVEIS_DERIVADAS = {
  produtividade_kg_ha: { label: "Produtividade (kg/ha, 13% U)", unidade: "kg/ha" },
  produtividade_sc_ha: { label: "Produtividade (sc/ha, 13% U)", unidade: "sc/ha" },
} as const;
export type VariavelDerivada = keyof typeof VARIAVEIS_DERIVADAS;

export function ehDerivada(v: string): v is VariavelDerivada {
  return v in VARIAVEIS_DERIVADAS;
}

/** Valor numérico de uma variável numa observação (nulo se ausente ou não numérico). */
export function valorDaVariavel(o: Observacao, variavel: string): number | null {
  if (ehDerivada(variavel)) {
    const n = (k: string) => (typeof o.valores[k] === "number" ? (o.valores[k] as number) : null);
    const p = produtividade({ peso_kg: n("peso_parcela_kg"), umidade_pct: n("umidade_pct"), area_m2: n("area_colhida_m2") ?? o.area_util_m2 ?? null });
    if (!p) return null;
    return variavel === "produtividade_kg_ha" ? p.kg_ha : p.sc_ha;
  }
  const v = o.valores[variavel];
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

export type FiltroObs = {
  estadios?: string[];
  tratamentos?: string[];
  parcelas?: string[];
  de?: string | null;
  ate?: string | null;
};

/** Filtro cruzado (cultura/ensaio já vêm filtrados na consulta). Listas vazias = sem filtro. */
export function filtrarObservacoes<T extends Observacao>(obs: T[], f: FiltroObs): T[] {
  const est = f.estadios?.length ? new Set(f.estadios) : null;
  const tr = f.tratamentos?.length ? new Set(f.tratamentos) : null;
  const pa = f.parcelas?.length ? new Set(f.parcelas) : null;
  return obs.filter(
    (o) =>
      (!est || (o.estadio !== null && est.has(o.estadio))) &&
      (!tr || (o.tratamento_id !== null && tr.has(o.tratamento_id))) &&
      (!pa || pa.has(o.plot_id)) &&
      (!f.de || (o.data !== null && o.data >= f.de)) &&
      (!f.ate || (o.data !== null && o.data <= f.ate)),
  );
}

/** Agrupa por tratamento (parcelas sem tratamento ficam em “Sem tratamento”). */
export function agruparPorTratamento(obs: Observacao[]): Map<string, { id: string | null; nome: string; testemunha: boolean; obs: Observacao[] }> {
  const m = new Map<string, { id: string | null; nome: string; testemunha: boolean; obs: Observacao[] }>();
  for (const o of obs) {
    const k = o.tratamento_id ?? "__sem__";
    let g = m.get(k);
    if (!g) {
      g = { id: o.tratamento_id, nome: o.tratamento ?? "Sem tratamento", testemunha: !!o.testemunha, obs: [] };
      m.set(k, g);
    }
    g.obs.push(o);
  }
  return m;
}
