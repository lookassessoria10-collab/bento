/**
 * DAE — dias após a emergência. Datas no formato ISO (AAAA-MM-DD), sem fuso: conta dias de calendário.
 */

const DAY = 86_400_000;
const ISO = /^\d{4}-\d{2}-\d{2}/;

function toUtcDay(d: string): number | null {
  if (!ISO.test(d)) return null;
  const [y, m, dd] = d.slice(0, 10).split("-").map(Number);
  const t = Date.UTC(y, m - 1, dd);
  const back = new Date(t);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== m - 1 || back.getUTCDate() !== dd) return null;
  return t;
}

/** DAE na data informada (negativo antes da emergência). Nulo quando alguma data é inválida/ausente. */
export function calcularDae(emergencia: string | null | undefined, data: string | null | undefined): number | null {
  if (!emergencia || !data) return null;
  const a = toUtcDay(emergencia);
  const b = toUtcDay(data);
  if (a === null || b === null) return null;
  return Math.round((b - a) / DAY);
}

/** Data (ISO) correspondente a um DAE. */
export function dataDoDae(emergencia: string, dae: number): string | null {
  const a = toUtcDay(emergencia);
  if (a === null) return null;
  return new Date(a + dae * DAY).toISOString().slice(0, 10);
}

/** Emergência usada nos cálculos: observada; senão plantio + dias estimados (padrão 5). */
export function emergenciaReferencia(
  exp: { data_emergencia?: string | null; data_plantio?: string | null },
  diasPlantioEmergencia = 5,
): { data: string | null; estimada: boolean } {
  if (exp.data_emergencia) return { data: exp.data_emergencia, estimada: false };
  if (exp.data_plantio) return { data: dataDoDae(exp.data_plantio, diasPlantioEmergencia), estimada: true };
  return { data: null, estimada: false };
}

export type FaixaEstadio = { id?: string; codigo: string; dae_min: number; dae_max: number; ordem?: number };

/**
 * Estádio esperado para um DAE: o primeiro cuja faixa contém o DAE; fora de todas as faixas,
 * o mais próximo (antes do primeiro → primeiro; depois do último → último).
 */
export function estadioEsperado<T extends FaixaEstadio>(estadios: T[], dae: number | null): T | null {
  if (dae === null || !estadios.length) return null;
  const ord = [...estadios].sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0) || a.dae_min - b.dae_min);
  const dentro = ord.find((e) => dae >= e.dae_min && dae <= e.dae_max);
  if (dentro) return dentro;
  let best = ord[0];
  let dist = Infinity;
  for (const e of ord) {
    const d = dae < e.dae_min ? e.dae_min - dae : dae - e.dae_max;
    if (d < dist) {
      dist = d;
      best = e;
    }
  }
  return best;
}

/** Janela prevista (datas) de um estádio a partir da emergência. */
export function janelaDoEstadio(emergencia: string | null, e: FaixaEstadio): { inicio: string; fim: string } | null {
  if (!emergencia) return null;
  const inicio = dataDoDae(emergencia, e.dae_min);
  const fim = dataDoDae(emergencia, e.dae_max);
  return inicio && fim ? { inicio, fim } : null;
}

/** Situação do estádio na linha do tempo em relação a hoje. */
export function situacaoEstadio(daeHoje: number | null, e: FaixaEstadio): "passado" | "atual" | "futuro" | "sem_data" {
  if (daeHoje === null) return "sem_data";
  if (daeHoje > e.dae_max) return "passado";
  if (daeHoje >= e.dae_min) return "atual";
  return "futuro";
}
