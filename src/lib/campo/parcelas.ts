/**
 * Planejamento de parcelas blocos × tratamentos.
 * Sorteio determinístico por bloco (semente = título do ensaio): casualização reproduzível e auditável.
 */
export type PlanoParcela = { codigo: string; bloco: number; tratIdx: number; ordem: number };

export function planejarParcelas(n: { tratamentos: number; blocos: number; numeracao: "bloco_centena" | "sequencial"; sortear: boolean; semente: string }): PlanoParcela[] {
  let h = 2166136261;
  for (const ch of n.semente) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  if (h === 0) h = 1;
  const rnd = () => {
    h ^= h << 13;
    h ^= h >>> 17;
    h ^= h << 5;
    return (h >>> 0) / 4294967296;
  };
  const out: PlanoParcela[] = [];
  let seq = 0;
  for (let b = 1; b <= n.blocos; b++) {
    const ordem = [...Array(n.tratamentos).keys()];
    if (n.sortear)
      for (let i = ordem.length - 1; i > 0; i--) {
        const j = Math.floor(rnd() * (i + 1));
        [ordem[i], ordem[j]] = [ordem[j], ordem[i]];
      }
    ordem.forEach((tratIdx, i) => {
      seq++;
      out.push({ codigo: n.numeracao === "bloco_centena" ? String(b * 100 + i + 1) : String(seq), bloco: b, tratIdx, ordem: seq });
    });
  }
  return out;
}
