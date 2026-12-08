"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireContext, type AppContext } from "@/lib/auth";
import { assertOk, formToObject, run, UserError, type ActionResult } from "@/lib/actions";
import { can } from "@/lib/permissions";
import { lerColunas, validarValores, type Valores } from "@/lib/campo/colunas";
import { lerAvaliacoes, lerParcelas, LIMITE_LINHAS } from "@/lib/campo/planilha";
import { calcularDae } from "@/lib/dae";
import { planejarParcelas } from "@/lib/campo/parcelas";
import { criteriosSchema } from "@/lib/estatistica";
import { optDate, optText, optUuid, reqText, uuid } from "@/lib/validation";

const LOTE = 500;
const lista = z.preprocess(
  (v) => (typeof v === "string" ? v.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean) : Array.isArray(v) ? v : []),
  z.array(z.string().max(160)).max(30),
);
const optNum = (min: number, max: number) =>
  z.preprocess((v) => (v === "" || v === undefined || v === null ? null : Number(String(v).replace(",", "."))), z.number({ error: "Número inválido." }).min(min).max(max).nullable());

async function experimentoEditavel(ctx: AppContext, expId: string) {
  const { data } = await ctx.supabase.from("experiments").select("id, codigo, culture_id, data_emergencia, data_plantio, talhao, avaliadores").eq("id", expId).eq("organization_id", ctx.orgId).maybeSingle();
  if (!data) throw new UserError("Ensaio não encontrado ou sem acesso.");
  return data;
}

function caminho(expId: string, sub = "") {
  return `/app/experimentos/${expId}/campo${sub}`;
}

// --- Dados de campo do ensaio -----------------------------------------------------------------------
const dadosCampoSchema = z
  .object({
    culture_id: optUuid,
    talhao: optText(120),
    cultivar: optText(160),
    sistema: optText(120),
    ciclo: optText(80),
    data_plantio: optDate,
    data_emergencia: optDate,
    responsavel_tecnico: optText(160),
    avaliadores: lista,
    area_util_parcela_m2: optNum(0.01, 100000),
  })
  .superRefine((d, c) => {
    if (d.data_plantio && d.data_emergencia && d.data_emergencia < d.data_plantio)
      c.addIssue({ code: "custom", path: ["data_emergencia"], message: "A emergência não pode ser antes do plantio." });
  });

export async function salvarDadosCampo(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireContext();
    const id = uuid.parse(fd.get("experiment_id"));
    const input = dadosCampoSchema.parse(formToObject(fd));
    let culturas: string[] | undefined;
    if (input.culture_id) {
      const { data: c } = await ctx.supabase.from("cultures").select("nome").eq("id", input.culture_id).maybeSingle();
      if (!c) return { ok: false, message: "Cultura inválida.", fieldErrors: { culture_id: "Selecione uma cultura da lista." } };
      culturas = [c.nome.toLowerCase()];
    }
    const res = await ctx.supabase
      .from("experiments")
      .update({ ...input, ...(culturas ? { culturas } : {}) })
      .eq("id", id)
      .eq("organization_id", ctx.orgId)
      .select("id");
    if (!assertOk(res).length) throw new UserError("Você não tem permissão para editar este ensaio.");
    revalidatePath(caminho(id));
  }, "Dados de campo salvos.");
}

export async function salvarCriterios(input: { experiment_id: string; criterios: unknown }): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireContext();
    const id = uuid.parse(input.experiment_id);
    const criterios = criteriosSchema.parse(input.criterios);
    const res = await ctx.supabase.from("experiments").update({ criterios_ranking: criterios }).eq("id", id).eq("organization_id", ctx.orgId).select("id");
    if (!assertOk(res).length) throw new UserError("Você não tem permissão para editar este ensaio.");
    revalidatePath(caminho(id, "/resultados"));
  }, "Critérios do ranking salvos.");
}

// --- Wizard: criar ensaio em 3 passos ---------------------------------------------------------------
const tratamentoSchema = z.object({
  codigo: reqText(1, 40, "Informe o código do tratamento."),
  descricao: reqText(1, 300, "Descreva o tratamento."),
  testemunha: z.boolean().default(false),
});

const wizardSchema = z
  .object({
    titulo: reqText(3, 400, "Informe o título (mínimo 3 caracteres)."),
    culture_id: uuid,
    cultivar: optText(160),
    farm_id: optUuid,
    local_descricao: optText(1000),
    talhao: optText(120),
    sistema: optText(120),
    ciclo: optText(80),
    data_plantio: optDate,
    data_emergencia: optDate,
    responsavel_tecnico: optText(160),
    avaliadores: lista,
    objetivo_geral: optText(4000),
    tratamentos: z.array(tratamentoSchema).min(1, "Cadastre ao menos um tratamento.").max(200),
    blocos: z.number().int().min(1, "Mínimo 1 bloco.").max(50, "Máximo 50 blocos."),
    numeracao: z.enum(["bloco_centena", "sequencial"]),
    area_util_parcela_m2: optNum(0.01, 100000),
    sortear: z.boolean().default(true),
  })
  .superRefine((d, c) => {
    const codes = new Set<string>();
    d.tratamentos.forEach((t, i) => {
      if (codes.has(t.codigo)) c.addIssue({ code: "custom", path: ["tratamentos", i, "codigo"], message: `Código ${t.codigo} repetido.` });
      codes.add(t.codigo);
    });
    if (d.tratamentos.length * d.blocos > LIMITE_LINHAS) c.addIssue({ code: "custom", path: ["blocos"], message: `No máximo ${LIMITE_LINHAS} parcelas por ensaio no assistente.` });
    if (d.numeracao === "bloco_centena" && d.tratamentos.length > 99) c.addIssue({ code: "custom", path: ["numeracao"], message: "Com mais de 99 tratamentos use a numeração sequencial." });
    if (d.data_plantio && d.data_emergencia && d.data_emergencia < d.data_plantio) c.addIssue({ code: "custom", path: ["data_emergencia"], message: "A emergência não pode ser antes do plantio." });
  });
export type WizardInput = z.input<typeof wizardSchema>;

export async function criarEnsaioWizard(raw: WizardInput): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireContext();
    if (!can(ctx.roles, "experimentos.criar")) throw new UserError("Você não tem permissão para criar ensaios.");
    const input = wizardSchema.parse(raw);
    const { data: cultura } = await ctx.supabase.from("cultures").select("id, nome").eq("id", input.culture_id).maybeSingle();
    if (!cultura) return { ok: false, message: "Revise os campos destacados.", fieldErrors: { culture_id: "Selecione uma cultura." } };
    const exp = assertOk(
      await ctx.supabase
        .from("experiments")
        .insert({
          organization_id: ctx.orgId,
          codigo: "",
          codigo_seq: 0,
          titulo: input.titulo,
          culturas: [cultura.nome.toLowerCase()],
          culture_id: cultura.id,
          cultivar: input.cultivar,
          farm_id: input.farm_id,
          local_descricao: input.local_descricao,
          talhao: input.talhao,
          sistema: input.sistema,
          ciclo: input.ciclo,
          data_plantio: input.data_plantio,
          data_emergencia: input.data_emergencia,
          data_inicio: input.data_plantio,
          responsavel_tecnico: input.responsavel_tecnico,
          avaliadores: input.avaliadores,
          objetivo_geral: input.objetivo_geral,
          area_util_parcela_m2: input.area_util_parcela_m2,
          num_repeticoes: input.blocos,
          delineamento: input.blocos > 1 ? "Blocos casualizados (DBC)" : "Inteiramente casualizado",
          fase: input.data_plantio ? "implantacao" : "planejado",
          acompanhamento_ativo: false,
        })
        .select("id, codigo")
        .single(),
    );
    const trats = assertOk(
      await ctx.supabase
        .from("experiment_treatments")
        .insert(input.tratamentos.map((t, ordem) => ({ organization_id: ctx.orgId, experiment_id: exp.id, codigo: t.codigo, descricao: t.descricao, testemunha: t.testemunha, ordem })))
        .select("id, ordem"),
    );
    const byOrdem = new Map(trats.map((t) => [t.ordem, t.id]));
    const plano = planejarParcelas({ tratamentos: input.tratamentos.length, blocos: input.blocos, numeracao: input.numeracao, sortear: input.sortear, semente: input.titulo });
    for (let i = 0; i < plano.length; i += LOTE) {
      assertOk(
        await ctx.supabase.from("experiment_plots").insert(
          plano.slice(i, i + LOTE).map((p) => ({
            organization_id: ctx.orgId,
            experiment_id: exp.id,
            codigo: p.codigo,
            bloco: p.bloco,
            ordem: p.ordem,
            treatment_id: byOrdem.get(p.tratIdx) ?? null,
          })),
        ),
      );
    }
    revalidatePath("/app/experimentos");
    const msg = `Ensaio ${exp.codigo} criado com ${input.tratamentos.length} tratamentos e ${plano.length} parcelas.`;
    return { ok: true, message: msg, redirectTo: `${caminho(exp.id)}?ok=${encodeURIComponent(msg)}` };
  });
}

// --- Tratamentos e parcelas ---------------------------------------------------------------------------
const importarParcelasSchema = z.object({
  experiment_id: uuid,
  rows: z.array(z.record(z.string(), z.unknown())).max(LIMITE_LINHAS, `No máximo ${LIMITE_LINHAS} linhas.`),
  substituir_tratamento: z.boolean().default(true),
});

/**
 * Importação de parcelas + tratamentos em lote. Revalida no servidor (mesmas regras da prévia),
 * cria tratamentos novos pelo código e faz upsert das parcelas por (ensaio, código).
 */
export async function importarParcelas(raw: z.input<typeof importarParcelasSchema>): Promise<ActionResult & { erros?: { linha: number; campo: string; mensagem: string }[] }> {
  try {
    const ctx = await requireContext();
    const input = importarParcelasSchema.parse(raw);
    await experimentoEditavel(ctx, input.experiment_id);
    const lido = lerParcelas(input.rows);
    if (lido.erros.length) return { ok: false, message: `${lido.erros.length} erro(s) na planilha. Corrija e envie de novo.`, erros: lido.erros.slice(0, 500) };
    if (!lido.linhas.length) return { ok: false, message: "Nenhuma parcela válida na planilha." };
    const { data: existentes } = await ctx.supabase.from("experiment_treatments").select("id, codigo, descricao, testemunha, ordem").eq("experiment_id", input.experiment_id);
    const porCodigo = new Map((existentes ?? []).filter((t) => t.codigo).map((t) => [t.codigo!, t]));
    const novos = lido.tratamentos.filter((t) => !porCodigo.has(t.codigo));
    let ordem = Math.max(0, ...(existentes ?? []).map((t) => t.ordem)) + 1;
    if (novos.length) {
      const ins = assertOk(
        await ctx.supabase
          .from("experiment_treatments")
          .insert(novos.map((t) => ({ organization_id: ctx.orgId, experiment_id: input.experiment_id, codigo: t.codigo, descricao: t.descricao, testemunha: t.testemunha, ordem: ordem++ })))
          .select("id, codigo, descricao, testemunha, ordem"),
      );
      for (const t of ins) porCodigo.set(t.codigo!, t);
    }
    // descrições/testemunha informadas na planilha atualizam tratamentos existentes
    for (const t of lido.tratamentos) {
      const e = porCodigo.get(t.codigo);
      if (e && !novos.includes(t) && (t.descricao !== t.codigo && t.descricao !== e.descricao || t.testemunha !== e.testemunha)) {
        assertOk(await ctx.supabase.from("experiment_treatments").update({ descricao: t.descricao !== t.codigo ? t.descricao : e.descricao, testemunha: t.testemunha }).eq("id", e.id));
      }
    }
    const rows = lido.linhas.map((l, i) => ({
      organization_id: ctx.orgId,
      experiment_id: input.experiment_id,
      codigo: l.parcela,
      bloco: l.bloco,
      ordem: i + 1,
      area_util_m2: l.area_util_m2,
      observacoes: l.observacoes,
      treatment_id: l.tratamento_codigo ? porCodigo.get(l.tratamento_codigo)!.id : null,
    }));
    for (let i = 0; i < rows.length; i += LOTE) {
      assertOk(await ctx.supabase.from("experiment_plots").upsert(rows.slice(i, i + LOTE), { onConflict: "experiment_id,codigo" }));
    }
    revalidatePath(caminho(input.experiment_id, "/parcelas"));
    return { ok: true, message: `${rows.length} parcelas importadas (${novos.length} tratamento(s) novo(s)).` };
  } catch (e) {
    if (e instanceof UserError) return { ok: false, message: e.message };
    if (e instanceof z.ZodError) return { ok: false, message: e.issues[0]?.message ?? "Dados inválidos." };
    throw e;
  }
}

const parcelaEdicaoSchema = z.object({
  id: uuid,
  experiment_id: uuid,
  codigo: z.string().trim().regex(/^[A-Za-z0-9._/-]{1,20}$/, "Até 20 letras/números, sem espaços."),
  bloco: z.preprocess((v) => (v === "" || v === null || v === undefined ? null : Number(v)), z.number().int("Inteiro.").min(0).max(1000).nullable()),
  treatment_id: optUuid,
  area_util_m2: optNum(0.01, 100000),
  ativa: z.preprocess((v) => v === true || v === "on" || v === "true", z.boolean()),
});

export async function salvarParcela(raw: Record<string, unknown>): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireContext();
    const { id, experiment_id, ...patch } = parcelaEdicaoSchema.parse(raw);
    const res = await ctx.supabase.from("experiment_plots").update(patch).eq("id", id).eq("experiment_id", experiment_id).select("id");
    if (!assertOk(res).length) throw new UserError("Você não tem permissão para editar parcelas deste ensaio.");
  }, "Parcela salva.");
}

export async function excluirParcelas(raw: { experiment_id: string; ids: string[] }): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireContext();
    const input = z.object({ experiment_id: uuid, ids: z.array(uuid).min(1).max(1000) }).parse(raw);
    const res = await ctx.supabase.from("experiment_plots").delete().eq("experiment_id", input.experiment_id).in("id", input.ids).select("id");
    const n = assertOk(res).length;
    if (!n) throw new UserError("Nenhuma parcela removida (sem permissão?).");
    revalidatePath(caminho(input.experiment_id, "/parcelas"));
    return { ok: true, message: `${n} parcela(s) removida(s), com seus lançamentos.` };
  });
}

export async function salvarTratamento(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireContext();
    const input = z
      .object({ id: uuid, experiment_id: uuid, codigo: optText(40), descricao: reqText(1, 300, "Descreva o tratamento."), testemunha: z.preprocess((v) => v === "on" || v === "true", z.boolean()) })
      .parse(formToObject(fd));
    const { id, experiment_id, ...patch } = input;
    const res = await ctx.supabase.from("experiment_treatments").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id).eq("experiment_id", experiment_id).select("id");
    if (!assertOk(res).length) throw new UserError("Você não tem permissão para editar tratamentos deste ensaio.");
    revalidatePath(caminho(experiment_id, "/parcelas"));
  }, "Tratamento salvo.");
}

// --- Visitas por estádio ------------------------------------------------------------------------------
const visitaEstadioSchema = z.object({
  experiment_id: uuid,
  stage_template_id: uuid,
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida."),
  estadio_observado: optText(40),
  dae_real: z.preprocess((v) => (v === "" || v === undefined || v === null ? null : Number(v)), z.number().int().min(-60).max(400).nullable()),
  avaliador: optText(160),
  talhao: optText(120),
  temperatura_c: optNum(-10, 55),
  umidade_ar_pct: optNum(0, 100),
  chuva_mm: optNum(0, 1000),
  vento: optText(80),
  condicao_solo: optText(120),
  /** "escanear": depois de criar, abre direto a leitura da ficha por foto */
  destino: z.enum(["escanear"]).optional(),
});

export async function criarVisitaEstadio(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireContext();
    const input = visitaEstadioSchema.parse(formToObject(fd));
    const exp = await experimentoEditavel(ctx, input.experiment_id);
    const { data: st } = await ctx.supabase.from("stage_templates").select("id, codigo, nome, culture_id").eq("id", input.stage_template_id).maybeSingle();
    if (!st || (exp.culture_id && st.culture_id !== exp.culture_id)) return { ok: false, message: "Revise os campos destacados.", fieldErrors: { stage_template_id: "Estádio não pertence à cultura do ensaio." } };
    // DAE automático pela emergência (editável: o valor informado prevalece)
    const dae = input.dae_real ?? calcularDae(exp.data_emergencia, input.data);
    const visit = assertOk(
      await ctx.supabase
        .from("visit_schedules")
        .insert({ organization_id: ctx.orgId, titulo: `${exp.codigo} · ${st.codigo} — ${st.nome}`, data_hora: new Date(`${input.data}T09:00:00-03:00`).toISOString(), status: "realizada" })
        .select("id")
        .single(),
    );
    assertOk(await ctx.supabase.from("visit_schedule_experiments").insert({ visit_id: visit.id, experiment_id: exp.id, organization_id: ctx.orgId }));
    const rec = assertOk(
      await ctx.supabase
        .from("visit_records")
        .insert({
          organization_id: ctx.orgId,
          visit_id: visit.id,
          experiment_id: exp.id,
          objetivo: `Avaliação do estádio ${st.codigo}`,
          etapa_atual: st.codigo,
          stage_template_id: st.id,
          estadio_observado: input.estadio_observado ?? st.codigo,
          dae_real: dae,
          avaliador: input.avaliador ?? ctx.nome,
          talhao: input.talhao ?? exp.talhao,
          temperatura_c: input.temperatura_c,
          umidade_ar_pct: input.umidade_ar_pct,
          chuva_mm: input.chuva_mm,
          vento: input.vento,
          condicao_solo: input.condicao_solo,
        })
        .select("id")
        .single(),
    );
    revalidatePath(caminho(exp.id));
    revalidatePath("/app/escanear");
    return { ok: true, message: `Visita do estádio ${st.codigo} criada.`, redirectTo: caminho(exp.id, `/visita/${rec.id}${input.destino === "escanear" ? "/escanear" : ""}`) };
  });
}

export async function salvarVisitaCampo(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireContext();
    const id = uuid.parse(fd.get("record_id"));
    const input = visitaEstadioSchema.omit({ experiment_id: true, stage_template_id: true, data: true, destino: true }).parse(formToObject(fd));
    const res = await ctx.supabase.from("visit_records").update(input).eq("id", id).select("id, experiment_id");
    const rows = assertOk(res);
    if (!rows.length) throw new UserError("Você não tem permissão para editar esta visita.");
    revalidatePath(caminho(rows[0].experiment_id, `/visita/${id}`));
  }, "Dados da visita salvos.");
}

// --- Lançamentos por parcela ----------------------------------------------------------------------------
const linhaLancamentoSchema = z.object({
  plot_id: uuid,
  valores: z.record(z.string(), z.unknown()),
  ocorrencia: z.boolean().default(false),
  ocorrencia_descricao: z.string().trim().max(300).nullable().default(null),
  observacao: z.string().trim().max(300).nullable().default(null),
  confianca_ocr: z.number().min(0).max(1).nullable().default(null),
});
const salvarAvaliacoesSchema = z.object({
  record_id: uuid,
  origem: z.enum(["manual", "planilha", "foto_ocr"]),
  scan_id: uuid.nullable().default(null),
  linhas: z.array(linhaLancamentoSchema).min(1, "Nada para salvar.").max(LIMITE_LINHAS),
});

type ErrosLanc = { plot_id: string; erros: Record<string, string> }[];

async function gravarAvaliacoes(ctx: AppContext, input: z.output<typeof salvarAvaliacoesSchema>): Promise<ActionResult & { errosLinhas?: ErrosLanc; salvas?: number }> {
  const { data: rec } = await ctx.supabase.from("visit_records").select("id, experiment_id, status, stage_template_id, stage_templates(colunas)").eq("id", input.record_id).maybeSingle();
  if (!rec) throw new UserError("Visita não encontrada ou sem acesso.");
  if (!["rascunho", "preenchida", "devolvida"].includes(rec.status)) throw new UserError("Esta ficha já foi conferida/finalizada. Peça a devolução para alterar os lançamentos.");
  const colunas = lerColunas((rec.stage_templates as unknown as { colunas: unknown } | null)?.colunas);
  if (!colunas.length) throw new UserError("Esta visita não tem estádio com colunas definidas.");
  const errosLinhas: ErrosLanc = [];
  const rows = [] as {
    organization_id: string;
    experiment_id: string;
    visit_record_id: string;
    plot_id: string;
    stage_template_id: string | null;
    valores: Valores;
    ocorrencia: boolean;
    ocorrencia_descricao: string | null;
    observacao: string | null;
    origem: "manual" | "planilha" | "foto_ocr";
    confianca_ocr: number | null;
    scan_id: string | null;
  }[];
  const vistos = new Set<string>();
  for (const l of input.linhas) {
    if (vistos.has(l.plot_id)) continue;
    vistos.add(l.plot_id);
    const v = validarValores(colunas, l.valores);
    if (!v.ok) {
      errosLinhas.push({ plot_id: l.plot_id, erros: v.erros });
      continue;
    }
    rows.push({
      organization_id: ctx.orgId,
      experiment_id: rec.experiment_id,
      visit_record_id: rec.id,
      plot_id: l.plot_id,
      stage_template_id: rec.stage_template_id,
      valores: v.valores,
      ocorrencia: l.ocorrencia || !!l.ocorrencia_descricao,
      ocorrencia_descricao: l.ocorrencia_descricao || null,
      observacao: l.observacao || null,
      origem: input.origem,
      confianca_ocr: input.origem === "foto_ocr" ? l.confianca_ocr : null,
      scan_id: input.origem === "foto_ocr" ? input.scan_id : null,
    });
  }
  if (errosLinhas.length) return { ok: false, message: `${errosLinhas.length} parcela(s) com valores inválidos. Nada foi salvo.`, errosLinhas };
  for (let i = 0; i < rows.length; i += LOTE) {
    assertOk(await ctx.supabase.from("plot_assessments").upsert(rows.slice(i, i + LOTE), { onConflict: "visit_record_id,plot_id" }));
  }
  revalidatePath(caminho(rec.experiment_id, `/visita/${rec.id}`));
  revalidatePath(caminho(rec.experiment_id));
  return { ok: true, message: `${rows.length} parcela(s) salvas no servidor.`, salvas: rows.length };
}

export async function salvarAvaliacoes(raw: z.input<typeof salvarAvaliacoesSchema>): Promise<ActionResult & { errosLinhas?: ErrosLanc; salvas?: number }> {
  try {
    const ctx = await requireContext();
    return await gravarAvaliacoes(ctx, salvarAvaliacoesSchema.parse(raw));
  } catch (e) {
    if (e instanceof UserError) return { ok: false, message: e.message };
    if (e instanceof z.ZodError) return { ok: false, message: e.issues[0]?.message ?? "Dados inválidos." };
    throw e;
  }
}

/** Importação de avaliações por planilha para uma visita (prévia no navegador + revalidação aqui). */
export async function importarAvaliacoes(raw: { record_id: string; rows: Record<string, unknown>[] }): Promise<ActionResult & { erros?: { linha: number; campo: string; mensagem: string }[] }> {
  try {
    const ctx = await requireContext();
    const input = z.object({ record_id: uuid, rows: z.array(z.record(z.string(), z.unknown())).max(LIMITE_LINHAS) }).parse(raw);
    const { data: rec } = await ctx.supabase.from("visit_records").select("id, experiment_id, stage_templates(colunas)").eq("id", input.record_id).maybeSingle();
    if (!rec) throw new UserError("Visita não encontrada ou sem acesso.");
    const colunas = lerColunas((rec.stage_templates as unknown as { colunas: unknown } | null)?.colunas);
    const { data: plots } = await ctx.supabase.from("experiment_plots").select("id, codigo").eq("experiment_id", rec.experiment_id).limit(LIMITE_LINHAS);
    const porCodigo = new Map((plots ?? []).map((p) => [p.codigo, p.id]));
    const lido = lerAvaliacoes(input.rows, colunas, porCodigo.keys());
    if (lido.erros.length) return { ok: false, message: `${lido.erros.length} erro(s) na planilha. Nada foi salvo.`, erros: lido.erros.slice(0, 500) };
    if (!lido.linhas.length) return { ok: false, message: "Nenhuma linha com dados." };
    const r = await gravarAvaliacoes(ctx, {
      record_id: rec.id,
      origem: "planilha",
      scan_id: null,
      linhas: lido.linhas.map((l) => ({ plot_id: porCodigo.get(l.parcela)!, valores: l.valores, ocorrencia: l.ocorrencia, ocorrencia_descricao: l.ocorrencia_descricao, observacao: l.observacao, confianca_ocr: null })),
    });
    return r;
  } catch (e) {
    if (e instanceof UserError) return { ok: false, message: e.message };
    if (e instanceof z.ZodError) return { ok: false, message: e.issues[0]?.message ?? "Dados inválidos." };
    throw e;
  }
}

/** Confirmação da conferência de uma ficha digitalizada: grava com origem foto_ocr e fecha o scan. */
export async function confirmarScan(raw: z.input<typeof salvarAvaliacoesSchema> & { manejo?: Record<string, unknown> | null }): Promise<ActionResult & { errosLinhas?: ErrosLanc; salvas?: number }> {
  try {
    const ctx = await requireContext();
    const input = salvarAvaliacoesSchema.parse({ ...raw, origem: "foto_ocr" });
    if (!input.scan_id) throw new UserError("Ficha digitalizada não informada.");
    const { data: scan } = await ctx.supabase.from("field_sheet_scans").select("id, status, experiment_id").eq("id", input.scan_id).maybeSingle();
    if (!scan) throw new UserError("Ficha digitalizada não encontrada.");
    if (scan.status === "confirmado") throw new UserError("Esta ficha já foi confirmada.");
    const r = await gravarAvaliacoes(ctx, input);
    if (!r.ok) return r;
    if (raw.manejo) await gravarDecisao(ctx, { ...raw.manejo, record_id: input.record_id }, true);
    assertOk(
      await ctx.supabase
        .from("field_sheet_scans")
        .update({ status: "confirmado", visit_record_id: input.record_id, linhas_salvas: r.salvas ?? 0, confirmado_por: ctx.userId, confirmado_em: new Date().toISOString() })
        .eq("id", input.scan_id),
    );
    return { ...r, redirectTo: caminho(scan.experiment_id, `/visita/${input.record_id}?ok=${encodeURIComponent(r.message)}`) };
  } catch (e) {
    if (e instanceof UserError) return { ok: false, message: e.message };
    if (e instanceof z.ZodError) return { ok: false, message: e.issues[0]?.message ?? "Dados inválidos." };
    throw e;
  }
}

// --- Decisão de manejo ----------------------------------------------------------------------------------
const bool = z.preprocess((v) => v === true || v === "on" || v === "true", z.boolean());
const decisaoSchema = z.object({
  record_id: uuid,
  aplicar_defensivo: bool,
  reavaliar: bool,
  coletar_amostra: bool,
  comunicar_cliente: bool,
  produto: optText(200),
  dose: optText(120),
  justificativa: optText(1000),
  responsavel: optText(160),
  prazo: optDate,
  observacoes: optText(1000),
});

async function gravarDecisao(ctx: AppContext, raw: Record<string, unknown>, mesclar = false) {
  const input = decisaoSchema.parse(raw);
  const { data: rec } = await ctx.supabase.from("visit_records").select("id, experiment_id").eq("id", input.record_id).maybeSingle();
  if (!rec) throw new UserError("Visita não encontrada ou sem acesso.");
  const { record_id, ...campos } = input;
  let patch = campos;
  if (mesclar) {
    // da foto: só preenche o que veio; não apaga decisão já registrada
    const { data: atual } = await ctx.supabase.from("management_decisions").select("*").eq("visit_record_id", record_id).maybeSingle();
    if (atual) patch = Object.fromEntries(Object.entries(campos).map(([k, v]) => [k, v === null || v === false ? (atual as Record<string, unknown>)[k] ?? v : v])) as typeof campos;
  }
  assertOk(
    await ctx.supabase
      .from("management_decisions")
      .upsert({ ...patch, organization_id: ctx.orgId, experiment_id: rec.experiment_id, visit_record_id: record_id }, { onConflict: "visit_record_id" }),
  );
  return rec;
}

export async function salvarDecisao(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requireContext();
    const rec = await gravarDecisao(ctx, formToObject(fd));
    revalidatePath(caminho(rec.experiment_id, `/visita/${rec.id}`));
  }, "Decisão de manejo salva.");
}
