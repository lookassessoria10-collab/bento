import { validarValor, type Coluna, type Valores } from "@/lib/campo/colunas";
import type { FichaExtraida } from "./schema";

export const LIMIAR_CONFIANCA = 0.8;

export type LinhaRevisao = {
  idx: number;
  parcela: string;
  parcelaConhecida: boolean;
  /** texto bruto por coluna (o que foi lido) */
  brutos: Record<string, string>;
  confiancas: Record<string, number | null>;
  ocorrencia: boolean;
  observacao: string;
  /** colunas que precisam de atenção, com o motivo */
  alertas: Record<string, string>;
  /** motivos gerais da linha */
  motivos: string[];
};

/**
 * Prepara a tabela de conferência: marca confiança abaixo de 0,80, valores nulos, valor fora da regra
 * da coluna e parcela que não existe na faixa/ensaio. Nada é salvo aqui.
 */
export function prepararRevisao(ficha: FichaExtraida, colunas: Coluna[], parcelasDoEnsaio: Iterable<string>): LinhaRevisao[] {
  const conhecidas = new Set(parcelasDoEnsaio);
  return ficha.linhas.map((l, idx) => {
    const brutos: Record<string, string> = {};
    const confiancas: Record<string, number | null> = {};
    const alertas: Record<string, string> = {};
    const motivos: string[] = [];
    const parcela = l.parcela ?? "";
    const parcelaConhecida = !!parcela && conhecidas.has(parcela);
    if (!parcela) motivos.push("Parcela não identificada");
    else if (!parcelaConhecida) motivos.push(`Parcela ${parcela} não existe neste ensaio`);
    if (l.confianca_parcela < LIMIAR_CONFIANCA) motivos.push("Código da parcela com baixa confiança");
    if (l.precisa_revisao) motivos.push("Leitura marcou a linha para revisão");
    for (const c of colunas) {
      const v = l.valores.find((x) => x.coluna === c.key);
      brutos[c.key] = v?.valor ?? "";
      confiancas[c.key] = v ? v.confianca : null;
      if (!v || v.valor === null || v.valor === "") alertas[c.key] = "Vazio ou ilegível";
      else if (v.confianca < LIMIAR_CONFIANCA) alertas[c.key] = `Confiança ${(v.confianca * 100).toFixed(0)}%`;
      const r = validarValor(c, v?.valor ?? null);
      if (!r.ok) alertas[c.key] = r.erro;
    }
    return { idx, parcela, parcelaConhecida, brutos, confiancas, ocorrencia: !!l.ocorrencia, observacao: l.observacao ?? "", alertas, motivos };
  });
}

export function precisaAtencao(l: LinhaRevisao): boolean {
  return l.motivos.length > 0 || Object.keys(l.alertas).length > 0;
}

/** Confiança média da linha (para gravar em confianca_ocr). */
export function confiancaMedia(l: Pick<LinhaRevisao, "confiancas">): number | null {
  const xs = Object.values(l.confiancas).filter((x): x is number => typeof x === "number");
  if (!xs.length) return null;
  return Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 1000) / 1000;
}

/** Converte os textos revisados em valores tipados (erros por coluna). */
export function valoresRevisados(colunas: Coluna[], brutos: Record<string, string>): { valores: Valores; erros: Record<string, string> } {
  const valores: Valores = {};
  const erros: Record<string, string> = {};
  for (const c of colunas) {
    const r = validarValor(c, brutos[c.key]);
    if (r.ok) valores[c.key] = r.valor;
    else erros[c.key] = r.erro;
  }
  return { valores, erros };
}
