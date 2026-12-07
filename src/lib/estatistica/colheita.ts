/**
 * Produtividade a partir da pesagem da parcela, com correção de umidade.
 *   peso corrigido (kg) = peso × (100 − U) ÷ (100 − Upadrão)       (Upadrão = 13%)
 *   kg/ha               = peso corrigido × 10.000 ÷ área colhida (m²)
 *   sc/ha               = kg/ha ÷ 60                              (saca de 60 kg)
 */
export const UMIDADE_PADRAO = 13;
export const KG_POR_SACA = 60;

export type Pesagem = { peso_kg: number | null | undefined; umidade_pct?: number | null; area_m2: number | null | undefined };
export type Produtividade = { kg_ha: number; sc_ha: number; peso_corrigido_kg: number; umidade_corrigida: boolean };

export function pesoCorrigido(peso_kg: number, umidade_pct: number | null | undefined, padrao = UMIDADE_PADRAO): number {
  if (umidade_pct === null || umidade_pct === undefined || !Number.isFinite(umidade_pct)) return peso_kg;
  if (umidade_pct < 0 || umidade_pct >= 100) throw new RangeError("Umidade deve estar entre 0 e 100%.");
  return (peso_kg * (100 - umidade_pct)) / (100 - padrao);
}

/** Nulo quando faltam peso ou área (ou são ≤ 0): a parcela fica fora da média, sem virar zero. */
export function produtividade(p: Pesagem, padrao = UMIDADE_PADRAO): Produtividade | null {
  const { peso_kg, area_m2 } = p;
  if (peso_kg === null || peso_kg === undefined || !Number.isFinite(peso_kg) || peso_kg < 0) return null;
  if (area_m2 === null || area_m2 === undefined || !Number.isFinite(area_m2) || area_m2 <= 0) return null;
  const temU = p.umidade_pct !== null && p.umidade_pct !== undefined && Number.isFinite(p.umidade_pct);
  const pc = pesoCorrigido(peso_kg, p.umidade_pct, padrao);
  const kg_ha = (pc * 10_000) / area_m2;
  return { kg_ha, sc_ha: kg_ha / KG_POR_SACA, peso_corrigido_kg: pc, umidade_corrigida: temU };
}
