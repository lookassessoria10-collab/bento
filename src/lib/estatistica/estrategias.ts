import { descritiva, type Descritiva } from "./descritiva";
import { agruparPorTratamento, valorDaVariavel, type Observacao } from "./observacoes";

/**
 * Estratégias estatísticas plugáveis. Cada estratégia recebe as observações já filtradas e a variável,
 * e devolve um resultado serializável. Para acrescentar Tukey, Scott-Knott etc., implemente a interface
 * e registre em ESTRATEGIAS — telas e PDFs listam o que estiver registrado.
 */
export interface FormulaStatStrategy<R = unknown> {
  id: string;
  nome: string;
  descricao: string;
  aplicar(entrada: EntradaEstatistica): R;
}

export type EntradaEstatistica = { variavel: string; observacoes: Observacao[] };

export type GrupoValores = { tratamento_id: string | null; tratamento: string; valores: { bloco: number | null; valor: number }[] };

export function gruposDaVariavel({ variavel, observacoes }: EntradaEstatistica): GrupoValores[] {
  return [...agruparPorTratamento(observacoes).values()].map((g) => ({
    tratamento_id: g.id,
    tratamento: g.nome,
    valores: g.obs.flatMap((o) => {
      const v = valorDaVariavel(o, variavel);
      return v === null ? [] : [{ bloco: o.bloco, valor: v }];
    }),
  }));
}

// --- Descritiva por tratamento ----------------------------------------------------------------------
export type ResultadoDescritivo = { tratamento_id: string | null; tratamento: string; estatisticas: Descritiva }[];

export const DescritivaStrategy: FormulaStatStrategy<ResultadoDescritivo> = {
  id: "descritiva",
  nome: "Estatística descritiva",
  descricao: "Média, mediana, desvio-padrão, CV%, mínimo e máximo por tratamento.",
  aplicar(e) {
    return gruposDaVariavel(e).map((g) => ({ tratamento_id: g.tratamento_id, tratamento: g.tratamento, estatisticas: descritiva(g.valores.map((v) => v.valor)) }));
  },
};

// --- ANOVA (DIC ou DBC) -----------------------------------------------------------------------------
export type ResultadoAnova =
  | { ok: false; motivo: string }
  | {
      ok: true;
      delineamento: "DIC" | "DBC";
      fontes: { fonte: string; gl: number; sq: number; qm: number | null; f: number | null; p: number | null }[];
      cv_experimental: number | null;
      media_geral: number;
    };

/** Função beta incompleta regularizada I_x(a, b) (fração contínua de Lentz). */
export function betaIncompleta(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const lbeta = lgamma(a + b) - lgamma(a) - lgamma(b);
  const front = Math.exp(Math.log(x) * a + Math.log(1 - x) * b + lbeta);
  if (x > (a + 1) / (a + b + 2)) return 1 - betaIncompleta(1 - x, b, a);
  let f = 1, c = 1, d = 0;
  for (let i = 0; i <= 300; i++) {
    // termos da fração: d(2m) usa m; d(2m+1) também usa m (inteiro) — Math.floor evita m fracionário nos ímpares
    const m = Math.floor(i / 2);
    let num: number;
    if (i === 0) num = 1;
    else if (i % 2 === 0) num = (m * (b - m) * x) / ((a + 2 * m - 1) * (a + 2 * m));
    else num = -((a + m) * (a + b + m) * x) / ((a + 2 * m) * (a + 2 * m + 1));
    d = 1 + num * d;
    if (Math.abs(d) < 1e-30) d = 1e-30;
    d = 1 / d;
    c = 1 + num / c;
    if (Math.abs(c) < 1e-30) c = 1e-30;
    const cd = c * d;
    f *= cd;
    if (Math.abs(1 - cd) < 1e-12) break;
  }
  return (front * (f - 1)) / a;
}

function lgamma(z: number): number {
  // Lanczos (g = 7)
  const g = 7;
  const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - lgamma(1 - z);
  z -= 1;
  let x = c[0];
  for (let i = 1; i < g + 2; i++) x += c[i] / (z + i);
  const t = z + g + 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);
}

/** P(F > f) com (d1, d2) graus de liberdade. */
export function pValorF(f: number, d1: number, d2: number): number {
  if (!(f > 0) || d1 <= 0 || d2 <= 0) return 1;
  return betaIncompleta(d2 / (d2 + d1 * f), d2 / 2, d1 / 2);
}

export const AnovaStrategy: FormulaStatStrategy<ResultadoAnova> = {
  id: "anova",
  nome: "Análise de variância (ANOVA)",
  descricao: "Teste F entre tratamentos. Usa blocos casualizados (DBC) quando todos os tratamentos têm um valor por bloco; caso contrário, inteiramente casualizado (DIC).",
  aplicar(e) {
    const grupos = gruposDaVariavel(e).filter((g) => g.valores.length);
    const t = grupos.length;
    const all = grupos.flatMap((g) => g.valores);
    const N = all.length;
    if (t < 2) return { ok: false, motivo: "São necessários ao menos 2 tratamentos com dados." };
    if (N <= t) return { ok: false, motivo: "Repetições insuficientes para estimar o erro." };
    const mg = all.reduce((s, v) => s + v.valor, 0) / N;
    const sqTot = all.reduce((s, v) => s + (v.valor - mg) ** 2, 0);
    const sqTrat = grupos.reduce((s, g) => {
      const m = g.valores.reduce((a, v) => a + v.valor, 0) / g.valores.length;
      return s + g.valores.length * (m - mg) ** 2;
    }, 0);
    // DBC exige blocos completos: cada tratamento com exatamente um valor em cada bloco
    const blocos = [...new Set(all.map((v) => v.bloco))];
    const completos =
      blocos.length >= 2 &&
      blocos.every((b) => b !== null) &&
      grupos.every((g) => g.valores.length === blocos.length && new Set(g.valores.map((v) => v.bloco)).size === blocos.length);
    const fontes: Extract<ResultadoAnova, { ok: true }>["fontes"] = [];
    let sqRes = sqTot - sqTrat;
    let glRes = N - t;
    const glTrat = t - 1;
    let sqBloco = 0;
    let glBloco = 0;
    if (completos) {
      glBloco = blocos.length - 1;
      sqBloco = blocos.reduce((s, b) => {
        const vs = all.filter((v) => v.bloco === b);
        const m = vs.reduce((a, v) => a + v.valor, 0) / vs.length;
        return s + vs.length * (m - mg) ** 2;
      }, 0);
      sqRes -= sqBloco;
      glRes -= glBloco;
    }
    if (glRes <= 0) return { ok: false, motivo: "Graus de liberdade do resíduo insuficientes." };
    sqRes = Math.max(sqRes, 0);
    const qmRes = sqRes / glRes;
    const qmTrat = sqTrat / glTrat;
    const fTrat = qmRes > 0 ? qmTrat / qmRes : null;
    fontes.push({ fonte: "Tratamentos", gl: glTrat, sq: sqTrat, qm: qmTrat, f: fTrat, p: fTrat === null ? null : pValorF(fTrat, glTrat, glRes) });
    if (completos) {
      const qmB = sqBloco / glBloco;
      const fB = qmRes > 0 ? qmB / qmRes : null;
      fontes.push({ fonte: "Blocos", gl: glBloco, sq: sqBloco, qm: qmB, f: fB, p: fB === null ? null : pValorF(fB, glBloco, glRes) });
    }
    fontes.push({ fonte: "Resíduo", gl: glRes, sq: sqRes, qm: qmRes, f: null, p: null });
    fontes.push({ fonte: "Total", gl: N - 1, sq: sqTot, qm: null, f: null, p: null });
    return { ok: true, delineamento: completos ? "DBC" : "DIC", fontes, media_geral: mg, cv_experimental: mg !== 0 ? (Math.sqrt(qmRes) / Math.abs(mg)) * 100 : null };
  },
};

export const ESTRATEGIAS: FormulaStatStrategy[] = [DescritivaStrategy, AnovaStrategy];

export function estrategia(id: string): FormulaStatStrategy | undefined {
  return ESTRATEGIAS.find((s) => s.id === id);
}
