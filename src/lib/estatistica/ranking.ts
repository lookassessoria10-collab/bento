import { z } from "zod";
import { descritiva, type Descritiva } from "./descritiva";
import { agruparPorTratamento, valorDaVariavel, type Observacao } from "./observacoes";

export const criterioSchema = z.object({
  variavel: z.string().regex(/^[a-z][a-z0-9_]{0,39}$/),
  estadio: z.string().max(12).nullable().default(null),
  sentido: z.enum(["maior", "menor"]).default("maior"),
  rotulo: z.string().max(80).nullable().default(null),
});
export const criteriosSchema = z.array(criterioSchema).max(10);
export type Criterio = z.infer<typeof criterioSchema>;

/** Critério padrão quando o ensaio não configurou: produtividade (sc/ha) na colheita, maior é melhor. */
export const CRITERIO_PADRAO: Criterio = { variavel: "produtividade_sc_ha", estadio: null, sentido: "maior", rotulo: "Produtividade (sc/ha)" };

export function lerCriterios(raw: unknown): Criterio[] {
  const r = criteriosSchema.safeParse(raw);
  return r.success && r.data.length ? r.data : [CRITERIO_PADRAO];
}

export type LinhaRanking = {
  posicao: number;
  tratamento_id: string | null;
  tratamento: string;
  testemunha: boolean;
  /** média de cada critério, na ordem dos critérios */
  medias: (number | null)[];
  estatisticas: Descritiva[];
  /** diferença % da média do 1º critério em relação à testemunha (se houver) */
  vs_testemunha_pct: number | null;
};

/**
 * Ranking por tratamento: ordena pela média do 1º critério (respeitando o sentido);
 * empates são decididos pelos critérios seguintes; tratamentos sem dado no 1º critério ficam no fim, sem posição de pódio.
 * Empate total → mesma posição (ranking “1224”).
 */
export function rankingTratamentos(obs: Observacao[], criterios: Criterio[]): LinhaRanking[] {
  const crit = criterios.length ? criterios : [CRITERIO_PADRAO];
  const grupos = [...agruparPorTratamento(obs).values()];
  const linhas = grupos.map((g) => {
    const estatisticas = crit.map((c) =>
      descritiva(g.obs.filter((o) => !c.estadio || o.estadio === c.estadio).map((o) => valorDaVariavel(o, c.variavel))),
    );
    return { tratamento_id: g.id, tratamento: g.nome, testemunha: g.testemunha, estatisticas, medias: estatisticas.map((e) => e.media) };
  });
  const cmp = (a: (typeof linhas)[number], b: (typeof linhas)[number]) => {
    for (let i = 0; i < crit.length; i++) {
      const x = a.medias[i];
      const y = b.medias[i];
      if (x === null && y === null) continue;
      if (x === null) return 1;
      if (y === null) return -1;
      if (x !== y) return crit[i].sentido === "maior" ? y - x : x - y;
    }
    return 0;
  };
  linhas.sort((a, b) => cmp(a, b) || a.tratamento.localeCompare(b.tratamento, "pt-BR", { numeric: true }));
  const test = linhas.find((l) => l.testemunha && l.medias[0] !== null);
  let pos = 0;
  return linhas.map((l, i) => {
    if (i === 0 || cmp(linhas[i - 1], l) !== 0) pos = i + 1;
    const base = test?.medias[0];
    const m = l.medias[0];
    return {
      ...l,
      posicao: l.medias[0] === null ? 0 : pos,
      vs_testemunha_pct: base && m !== null && !l.testemunha ? ((m - base) / Math.abs(base)) * 100 : null,
    };
  });
}

/** Pódio: até 3 primeiras posições com dado (pode ter mais de 3 tratamentos em caso de empate). */
export function podio(ranking: LinhaRanking[]): LinhaRanking[] {
  return ranking.filter((l) => l.posicao >= 1 && l.posicao <= 3);
}
