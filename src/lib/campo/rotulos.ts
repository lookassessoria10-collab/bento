import { VARIAVEIS_DERIVADAS, ehDerivada, type Criterio } from "@/lib/estatistica";
import type { Coluna } from "./colunas";

type ComColunas = { estadios: { codigo: string; colunas: Coluna[] }[] };

/** Variáveis numéricas disponíveis para ranking/gráficos: derivadas de colheita + colunas numéricas/escala dos estádios. */
export function variaveisNumericas(ens: ComColunas): { key: string; label: string; unidade: string; estadios: string[] }[] {
  const m = new Map<string, { key: string; label: string; unidade: string; estadios: string[] }>();
  for (const e of ens.estadios)
    for (const c of e.colunas) {
      if (c.tipo === "texto") continue;
      const v = m.get(c.key) ?? { key: c.key, label: c.label, unidade: c.tipo === "numero" ? (c.unidade ?? "") : "nota", estadios: [] };
      v.estadios.push(e.codigo);
      m.set(c.key, v);
    }
  const temColheita = m.has("peso_parcela_kg");
  const derivadas = temColheita
    ? (Object.keys(VARIAVEIS_DERIVADAS) as (keyof typeof VARIAVEIS_DERIVADAS)[]).map((k) => ({ key: k, label: VARIAVEIS_DERIVADAS[k].label, unidade: VARIAVEIS_DERIVADAS[k].unidade, estadios: m.get("peso_parcela_kg")!.estadios }))
    : [];
  return [...derivadas, ...m.values()];
}

export function rotuloDe(ens: ComColunas, v: string): { label: string; unidade: string } {
  if (ehDerivada(v)) return { label: VARIAVEIS_DERIVADAS[v].label, unidade: VARIAVEIS_DERIVADAS[v].unidade };
  for (const e of ens.estadios) {
    const c = e.colunas.find((x) => x.key === v);
    if (c) return { label: c.label, unidade: c.tipo === "numero" ? (c.unidade ?? "") : c.tipo === "escala" ? "nota" : "" };
  }
  return { label: v, unidade: "" };
}

export function rotuloCriterioWeb(ens: ComColunas, c: Criterio): string {
  const r = c.rotulo || rotuloDe(ens, c.variavel).label;
  return `${r}${c.estadio ? ` em ${c.estadio}` : ""} (${c.sentido === "maior" ? "maior é melhor" : "menor é melhor"})`;
}
