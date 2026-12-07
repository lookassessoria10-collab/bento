/** Estatística descritiva de uma amostra (valores ausentes/NaN são descartados e contados). */
export type Descritiva = {
  n: number;
  ausentes: number;
  media: number | null;
  mediana: number | null;
  /** desvio-padrão amostral (n − 1); nulo com n < 2 */
  dp: number | null;
  /** coeficiente de variação em % (dp / média × 100); nulo quando média = 0 ou dp nulo */
  cv: number | null;
  min: number | null;
  max: number | null;
};

export function limpar(valores: readonly (number | null | undefined)[]): { xs: number[]; ausentes: number } {
  const xs: number[] = [];
  let ausentes = 0;
  for (const v of valores) {
    if (typeof v === "number" && Number.isFinite(v)) xs.push(v);
    else ausentes++;
  }
  return { xs, ausentes };
}

export function media(xs: readonly number[]): number | null {
  if (!xs.length) return null;
  let s = 0;
  for (const x of xs) s += x;
  return s / xs.length;
}

export function mediana(xs: readonly number[]): number | null {
  if (!xs.length) return null;
  const o = [...xs].sort((a, b) => a - b);
  const m = Math.floor(o.length / 2);
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
}

export function desvioPadrao(xs: readonly number[]): number | null {
  if (xs.length < 2) return null;
  const m = media(xs)!;
  let s = 0;
  for (const x of xs) s += (x - m) ** 2;
  return Math.sqrt(s / (xs.length - 1));
}

export function cv(xs: readonly number[]): number | null {
  const m = media(xs);
  const dp = desvioPadrao(xs);
  if (m === null || dp === null || m === 0) return null;
  return (dp / Math.abs(m)) * 100;
}

export function descritiva(valores: readonly (number | null | undefined)[]): Descritiva {
  const { xs, ausentes } = limpar(valores);
  return {
    n: xs.length,
    ausentes,
    media: media(xs),
    mediana: mediana(xs),
    dp: desvioPadrao(xs),
    cv: cv(xs),
    min: xs.length ? Math.min(...xs) : null,
    max: xs.length ? Math.max(...xs) : null,
  };
}

/** Arredonda para exibição sem acumular erro nos cálculos. */
export function arred(v: number | null | undefined, casas = 2): number | null {
  if (v === null || v === undefined || !Number.isFinite(v)) return null;
  const f = 10 ** casas;
  return Math.round(v * f) / f;
}
