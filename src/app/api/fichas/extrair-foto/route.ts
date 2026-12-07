import { randomUUID } from "node:crypto";
import { z } from "zod";
import { getContext } from "@/lib/auth";
import { lerColunas } from "@/lib/campo/colunas";
import { todasParcelas } from "@/lib/data/campo";
import { extrairFicha, modoOcr } from "@/lib/ocr/extrair";
import { decodificarQr, faixasDeParcelas } from "@/lib/ocr/qr";

export const runtime = "nodejs";
export const maxDuration = 120;

const MAX_BYTES = 8 * 1024 * 1024;
const MIMES = ["image/jpeg", "image/png", "image/webp"] as const;
const LIMITE_POR_MINUTO = 20;

const entradaSchema = z.object({
  record_id: z.uuid("Visita inválida."),
  qr: z.string().max(400).nullable(),
});

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/**
 * Recebe a foto (já reduzida no navegador para ≤ 2048 px), guarda no Storage privado, registra a trilha
 * em field_sheet_scans e devolve a leitura estruturada para conferência. Nada é lançado na visita aqui:
 * os valores só entram em plot_assessments depois da confirmação humana.
 */
export async function POST(req: Request) {
  const ctx = await getContext();
  if (!ctx?.orgId) return json({ ok: false, erro: "Não autenticado." }, 401);

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return json({ ok: false, erro: "Envio inválido." }, 400);
  }
  const foto = form.get("foto");
  const parsed = entradaSchema.safeParse({ record_id: form.get("record_id"), qr: (form.get("qr") as string | null) || null });
  if (!parsed.success) return json({ ok: false, erro: parsed.error.issues[0]?.message ?? "Dados inválidos." }, 400);
  if (!(foto instanceof File) || foto.size === 0) return json({ ok: false, erro: "Envie a foto da ficha." }, 400);
  if (foto.size > MAX_BYTES) return json({ ok: false, erro: "Foto maior que 8 MB." }, 413);
  if (!MIMES.includes(foto.type as (typeof MIMES)[number])) return json({ ok: false, erro: "Formato não aceito: use JPG, PNG ou WebP." }, 415);

  const { record_id } = parsed.data;
  const { data: rec } = await ctx.supabase
    .from("visit_records")
    .select("id, status, experiment_id, organization_id, stage_template_id, stage_templates(codigo, nome, colunas), experiments(codigo)")
    .eq("id", record_id)
    .eq("organization_id", ctx.orgId)
    .maybeSingle();
  if (!rec) return json({ ok: false, erro: "Visita não encontrada ou sem acesso." }, 404);
  if (!["rascunho", "preenchida", "devolvida"].includes(rec.status)) return json({ ok: false, erro: "Ficha conferida/finalizada: devolva a ficha para lançar novos dados." }, 409);
  const st = rec.stage_templates as unknown as { codigo: string; nome: string; colunas: unknown } | null;
  const expCodigo = (rec.experiments as unknown as { codigo: string } | null)?.codigo ?? "";
  const colunas = lerColunas(st?.colunas);
  if (!st || !colunas.length) return json({ ok: false, erro: "A visita não tem estádio com colunas definidas." }, 400);

  // limite simples de uso por pessoa (protege a cota do serviço de visão)
  const umMinuto = new Date(Date.now() - 60_000).toISOString();
  const { count } = await ctx.supabase.from("field_sheet_scans").select("id", { count: "exact", head: true }).eq("created_by", ctx.userId).gte("created_at", umMinuto);
  if ((count ?? 0) >= LIMITE_POR_MINUTO) return json({ ok: false, erro: "Muitas fotos em sequência. Aguarde um minuto." }, 429);

  // QR do caderno: confere ensaio/estádio e recupera a faixa de parcelas da página
  const qr = decodificarQr(parsed.data.qr);
  const avisos: string[] = [];
  let pagina: number | null = null;
  let faixa: string | null = null;
  let parcelasPagina: string[] = [];
  const plots = await todasParcelas(ctx.supabase, rec.experiment_id);
  if (qr) {
    if (qr.experimento_id !== rec.experiment_id) return json({ ok: false, erro: "O QR desta folha é de outro ensaio." }, 422);
    if (qr.estadio_codigo !== st.codigo) avisos.push(`A folha é do estádio ${qr.estadio_codigo}, mas a visita é ${st.codigo}. Confira antes de salvar.`);
    const f = faixasDeParcelas(plots).find((x) => x.pagina === qr.pagina);
    pagina = qr.pagina;
    faixa = qr.faixa_parcelas;
    parcelasPagina = f?.parcelas.map((p) => p.codigo) ?? [];
    if (f && f.faixa !== qr.faixa_parcelas) avisos.push("As parcelas do ensaio mudaram desde a impressão desta folha. Confira os códigos.");
  } else {
    avisos.push("QR code não lido: as parcelas foram identificadas pelo texto da folha. Confira os códigos.");
    // leitura simulada precisa de parcelas reais para exercitar a conferência: usa a 1ª faixa do ensaio
    if (modoOcr().simulado) parcelasPagina = (faixasDeParcelas(plots)[0]?.parcelas ?? []).map((p) => p.codigo);
  }

  const bytes = Buffer.from(await foto.arrayBuffer());
  const ext = foto.type === "image/png" ? "png" : foto.type === "image/webp" ? "webp" : "jpg";
  const path = `${ctx.orgId}/arquivos/${randomUUID()}-ficha-campo.${ext}`;
  const up = await ctx.supabase.storage.from("bento-privado").upload(path, bytes, { contentType: foto.type, upsert: false });
  let fileId: string | null = null;
  if (!up.error) {
    const hoje = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Bahia" });
    const { data: f } = await ctx.supabase
      .from("files")
      .insert({
        organization_id: ctx.orgId,
        storage_path: path,
        nome_amigavel: `Ficha de campo ${expCodigo} ${st.codigo}${pagina ? ` p.${pagina}` : ""}`.slice(0, 200),
        nome_original: foto.name.slice(0, 300) || `ficha.${ext}`,
        mime_type: foto.type,
        tamanho_bytes: foto.size,
        tipo: "foto",
        legenda: `Foto do caderno de campo — estádio ${st.codigo}${faixa ? `, parcelas ${faixa}` : ""}`,
        autoria: ctx.nome,
        data_arquivo: hoje,
        origem: "Caderno de campo (leitura por foto)",
        experiment_id: rec.experiment_id,
        visit_record_id: rec.id,
      })
      .select("id")
      .single();
    fileId = f?.id ?? null;
  } else {
    avisos.push("A foto não pôde ser arquivada; a leitura seguiu mesmo assim.");
  }

  const r = await extrairFicha(
    { base64: bytes.toString("base64"), mime: foto.type },
    { experimento_codigo: expCodigo, estadio: { codigo: st.codigo, nome: st.nome }, colunas, parcelas: parcelasPagina, pagina, faixa },
  );

  const { data: scan } = await ctx.supabase
    .from("field_sheet_scans")
    .insert({
      organization_id: ctx.orgId,
      experiment_id: rec.experiment_id,
      visit_record_id: rec.id,
      stage_template_id: rec.stage_template_id,
      file_id: fileId,
      pagina,
      faixa,
      modelo: r.ok ? r.modelo : null,
      simulado: r.ok ? r.simulado : false,
      status: r.ok ? "extraido" : "erro",
      resultado: r.ok ? r.ficha : null,
      erro: r.ok ? null : r.erro,
    })
    .select("id")
    .single();

  if (!r.ok) return json({ ok: false, erro: r.erro, codigo: r.codigo }, r.codigo === "limite" ? 429 : r.codigo === "config" ? 503 : 422);
  return json({ ok: true, scan_id: scan?.id ?? null, simulado: r.simulado, modelo: r.modelo, ficha: r.ficha, pagina, faixa, avisos });
}
