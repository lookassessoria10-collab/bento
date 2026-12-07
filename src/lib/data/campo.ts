import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { lerColunas, type Coluna, type Valores } from "@/lib/campo/colunas";
import { calcularDae, emergenciaReferencia } from "@/lib/dae";
import { lerCriterios, type Criterio, type Observacao } from "@/lib/estatistica";

type DB = SupabaseClient<Database>;

export type Estadio = {
  id: string;
  codigo: string;
  nome: string;
  ordem: number;
  dae_min: number;
  dae_max: number;
  grupo_manejo: string;
  foco_avaliacao: string;
  criterio_decisao: string;
  colunas: Coluna[];
};

export type Cultura = { id: string; codigo: string; nome: string; organization_id: string | null };

export type Tratamento = { id: string; codigo: string | null; descricao: string; testemunha: boolean; ordem: number };

export type VisitaCampo = {
  record_id: string;
  visit_id: string;
  data: string | null;
  status: string;
  stage_template_id: string | null;
  estadio_codigo: string | null;
  estadio_observado: string | null;
  dae_real: number | null;
  avaliador: string | null;
  lancadas: number;
};

export type EnsaioCampo = {
  exp: {
    id: string;
    organization_id: string;
    codigo: string;
    titulo: string;
    culturas: string[];
    culture_id: string | null;
    talhao: string | null;
    cultivar: string | null;
    sistema: string | null;
    ciclo: string | null;
    data_plantio: string | null;
    data_emergencia: string | null;
    responsavel_tecnico: string | null;
    avaliadores: string[];
    area_util_parcela_m2: number | null;
    objetivo_geral: string | null;
    local_descricao: string | null;
    fazenda: string | null;
    is_demo: boolean;
    fase: string;
    nivel_acesso: Database["public"]["Enums"]["access_level"];
    archived_at: string | null;
  };
  cultura: Cultura | null;
  estadios: Estadio[];
  tratamentos: Tratamento[];
  totalParcelas: number;
  visitas: VisitaCampo[];
  criterios: Criterio[];
  emergencia: { data: string | null; estimada: boolean };
  daeHoje: number | null;
};

/** Busca todas as linhas de uma consulta paginando de 1.000 em 1.000 (limite padrão do PostgREST). */
export async function fetchAll<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>, max = 50_000): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < max; from += 1000) {
    const { data, error } = await page(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

export async function listarCulturas(db: DB): Promise<Cultura[]> {
  const { data } = await db.from("cultures").select("id, codigo, nome, organization_id").eq("ativo", true).order("ordem");
  return data ?? [];
}

export async function listarEstadios(db: DB, cultureId: string): Promise<Estadio[]> {
  const { data } = await db
    .from("stage_templates")
    .select("id, codigo, nome, ordem, dae_min, dae_max, grupo_manejo, foco_avaliacao, criterio_decisao, colunas")
    .eq("culture_id", cultureId)
    .order("ordem");
  return (data ?? []).map((e) => ({ ...e, colunas: lerColunas(e.colunas) }));
}

export async function carregarEnsaioCampo(db: DB, orgId: string, expId: string, hoje = new Date().toISOString().slice(0, 10)): Promise<EnsaioCampo | null> {
  const { data: e } = await db
    .from("experiments")
    .select(
      "id, organization_id, codigo, titulo, culturas, culture_id, talhao, cultivar, sistema, ciclo, data_plantio, data_emergencia, responsavel_tecnico, avaliadores, area_util_parcela_m2, criterios_ranking, objetivo_geral, local_descricao, is_demo, fase, nivel_acesso, archived_at, farms:farms!experiments_farm_id_organization_id_fkey(nome)",
    )
    .eq("id", expId)
    .eq("organization_id", orgId)
    .maybeSingle();
  if (!e) return null;
  const [cultura, tratamentos, plots, records] = await Promise.all([
    e.culture_id ? db.from("cultures").select("id, codigo, nome, organization_id").eq("id", e.culture_id).maybeSingle().then((r) => r.data) : Promise.resolve(null),
    db.from("experiment_treatments").select("id, codigo, descricao, testemunha, ordem").eq("experiment_id", expId).order("ordem").order("codigo").then((r) => r.data ?? []),
    db.from("experiment_plots").select("id", { count: "exact", head: true }).eq("experiment_id", expId),
    db
      .from("visit_records")
      .select("id, visit_id, status, stage_template_id, estadio_observado, dae_real, avaliador, visit_schedules(data_hora), stage_templates(codigo), plot_assessments(count)")
      .eq("experiment_id", expId)
      .then((r) => r.data ?? []),
  ]);
  const estadios = cultura ? await listarEstadios(db, cultura.id) : [];
  const emergencia = emergenciaReferencia(e);
  const visitas: VisitaCampo[] = records
    .map((r) => {
      const vs = r.visit_schedules as unknown as { data_hora: string } | null;
      const st = r.stage_templates as unknown as { codigo: string } | null;
      const cnt = (r.plot_assessments as unknown as { count: number }[] | null)?.[0]?.count ?? 0;
      return {
        record_id: r.id,
        visit_id: r.visit_id,
        data: vs?.data_hora?.slice(0, 10) ?? null,
        status: r.status,
        stage_template_id: r.stage_template_id,
        estadio_codigo: st?.codigo ?? null,
        estadio_observado: r.estadio_observado,
        dae_real: r.dae_real,
        avaliador: r.avaliador,
        lancadas: cnt,
      };
    })
    .sort((a, b) => (b.data ?? "").localeCompare(a.data ?? ""));
  const { farms, criterios_ranking, ...rest } = e;
  return {
    exp: { ...rest, avaliadores: rest.avaliadores ?? [], fazenda: (farms as unknown as { nome: string } | null)?.nome ?? null },
    cultura,
    estadios,
    tratamentos,
    totalParcelas: plots.count ?? 0,
    visitas,
    criterios: lerCriterios(criterios_ranking),
    emergencia,
    daeHoje: calcularDae(emergencia.data, hoje),
  };
}

export type ParcelaLinha = {
  id: string;
  codigo: string;
  bloco: number | null;
  treatment_id: string | null;
  ordem: number;
  area_util_m2: number | null;
  observacoes: string | null;
  ativa: boolean;
};

/** Parcelas com paginação, busca e filtro no servidor (ensaios com milhares de parcelas). */
export async function listarParcelas(
  db: DB,
  expId: string,
  opts: { page?: number; pageSize?: number; q?: string | null; tratamento?: string | null; bloco?: number | null } = {},
): Promise<{ rows: ParcelaLinha[]; total: number }> {
  const pageSize = Math.min(Math.max(opts.pageSize ?? 50, 10), 500);
  const page = Math.max(opts.page ?? 1, 1);
  let q = db
    .from("experiment_plots")
    .select("id, codigo, bloco, treatment_id, ordem, area_util_m2, observacoes, ativa", { count: "exact" })
    .eq("experiment_id", expId);
  const busca = opts.q?.trim().replace(/[%_,()]/g, "");
  if (busca) q = q.ilike("codigo", `%${busca}%`);
  if (opts.tratamento === "sem") q = q.is("treatment_id", null);
  else if (opts.tratamento) q = q.eq("treatment_id", opts.tratamento);
  if (opts.bloco !== null && opts.bloco !== undefined) q = q.eq("bloco", opts.bloco);
  const { data, count } = await q
    .order("ordem")
    .order("codigo")
    .range((page - 1) * pageSize, page * pageSize - 1);
  return { rows: data ?? [], total: count ?? 0 };
}

/** Todas as parcelas (código + tratamento) — para lançamento, caderno e importação. */
export async function todasParcelas(db: DB, expId: string): Promise<{ id: string; codigo: string; bloco: number | null; treatment_id: string | null; area_util_m2: number | null }[]> {
  return fetchAll((from, to) =>
    db.from("experiment_plots").select("id, codigo, bloco, treatment_id, area_util_m2").eq("experiment_id", expId).eq("ativa", true).order("ordem").order("codigo").range(from, to),
  );
}

export type AvaliacaoRow = {
  id: string;
  plot_id: string;
  valores: Valores;
  ocorrencia: boolean;
  ocorrencia_descricao: string | null;
  observacao: string | null;
  origem: string;
  confianca_ocr: number | null;
};

export async function avaliacoesDaVisita(db: DB, recordId: string): Promise<AvaliacaoRow[]> {
  const rows = await fetchAll((from, to) =>
    db
      .from("plot_assessments")
      .select("id, plot_id, valores, ocorrencia, ocorrencia_descricao, observacao, origem, confianca_ocr")
      .eq("visit_record_id", recordId)
      .range(from, to),
  );
  return rows.map((r) => ({ ...r, valores: (r.valores ?? {}) as Valores }));
}

/** Observações do ensaio para estatística/ranking/gráficos (todas as visitas). */
export type ObservacaoCampo = Observacao & { record_id: string; dae: number | null; origem: string; observacao: string | null };

export async function observacoesDoEnsaio(db: DB, ens: EnsaioCampo): Promise<ObservacaoCampo[]> {
  const [plots, rows] = await Promise.all([
    todasParcelas(db, ens.exp.id),
    fetchAll((from, to) =>
      db.from("plot_assessments").select("plot_id, visit_record_id, stage_template_id, valores, ocorrencia, origem, observacao").eq("experiment_id", ens.exp.id).range(from, to),
    ),
  ]);
  const plotMap = new Map(plots.map((p) => [p.id, p]));
  const trat = new Map(ens.tratamentos.map((t) => [t.id, t]));
  const est = new Map(ens.estadios.map((s) => [s.id, s.codigo]));
  const vis = new Map(ens.visitas.map((v) => [v.record_id, v]));
  const out: ObservacaoCampo[] = [];
  for (const r of rows) {
    const p = plotMap.get(r.plot_id);
    if (!p) continue;
    const t = p.treatment_id ? trat.get(p.treatment_id) : undefined;
    const v = vis.get(r.visit_record_id);
    out.push({
      plot_id: p.id,
      parcela: p.codigo,
      bloco: p.bloco,
      tratamento_id: p.treatment_id,
      tratamento: t ? (t.codigo ? `${t.codigo} — ${t.descricao}` : t.descricao) : null,
      testemunha: t?.testemunha ?? false,
      estadio: (r.stage_template_id && est.get(r.stage_template_id)) || v?.estadio_codigo || null,
      data: v?.data ?? null,
      valores: (r.valores ?? {}) as Valores,
      area_util_m2: p.area_util_m2 ?? ens.exp.area_util_parcela_m2,
      ocorrencia: r.ocorrencia,
      record_id: r.visit_record_id,
      dae: v?.dae_real ?? null,
      origem: r.origem,
      observacao: r.observacao,
    });
  }
  return out;
}

export function nomeTratamento(t: Pick<Tratamento, "codigo" | "descricao">): string {
  return t.codigo ? `${t.codigo} — ${t.descricao}` : t.descricao;
}
