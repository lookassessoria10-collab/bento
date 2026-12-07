import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Camera, Printer } from "lucide-react";
import { ActionForm, Flash, SubmitButton } from "@/components/client";
import { Alert, Badge, Card, CardBody, CardHeader, Checkbox, Field, Input, PageHeader, Textarea, buttonClass } from "@/components/ui";
import { lerColunas } from "@/lib/campo/colunas";
import { avaliacoesDaVisita, nomeTratamento, todasParcelas } from "@/lib/data/campo";
import { RECORD_STATUS_LABELS, label } from "@/lib/labels";
import { salvarDecisao, salvarVisitaCampo } from "../../../../campo-actions";
import { paginaCampo } from "../../acesso";
import { ImportadorPlanilha } from "../../importador";
import { Dica } from "../../nav";
import { LancamentoCliente } from "./lancamento-cliente";

export const metadata: Metadata = { title: "Lançar avaliações" };

const fmt = (d: string | null | undefined) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "—");

export default async function VisitaCampoPage({ params }: PageProps<"/app/experimentos/[id]/campo/visita/[recordId]">) {
  const { id, recordId } = await params;
  const { ctx, ens, podeLancar } = await paginaCampo(id);
  const { data: rec } = await ctx.supabase
    .from("visit_records")
    .select("id, experiment_id, status, stage_template_id, estadio_observado, dae_real, avaliador, talhao, temperatura_c, umidade_ar_pct, chuva_mm, vento, condicao_solo, visit_schedules(data_hora), stage_templates(id, codigo, nome, colunas, foco_avaliacao, criterio_decisao, dae_min, dae_max)")
    .eq("id", recordId)
    .eq("experiment_id", id)
    .maybeSingle();
  if (!rec) notFound();
  const st = rec.stage_templates as unknown as { id: string; codigo: string; nome: string; colunas: unknown; foco_avaliacao: string; criterio_decisao: string; dae_min: number; dae_max: number } | null;
  const data = (rec.visit_schedules as unknown as { data_hora: string } | null)?.data_hora ?? null;
  const colunas = lerColunas(st?.colunas);
  const [plots, avals, { data: decisao }] = await Promise.all([
    todasParcelas(ctx.supabase, id),
    avaliacoesDaVisita(ctx.supabase, recordId),
    ctx.supabase.from("management_decisions").select("*").eq("visit_record_id", recordId).maybeSingle(),
  ]);
  const trat = new Map(ens.tratamentos.map((t) => [t.id, nomeTratamento(t)]));
  const parcelas = plots.map((p) => ({ id: p.id, codigo: p.codigo, bloco: p.bloco, tratamento: p.treatment_id ? (trat.get(p.treatment_id) ?? null) : null }));
  const iniciais = Object.fromEntries(
    avals.map((a) => [
      a.plot_id,
      {
        valores: Object.fromEntries(Object.entries(a.valores).map(([k, v]) => [k, v === null ? "" : String(v).replace(".", typeof v === "number" ? "," : ".")])),
        ocorrencia: a.ocorrencia,
        observacao: a.observacao ?? "",
      },
    ]),
  );
  const editavel = podeLancar && ["rascunho", "preenchida", "devolvida"].includes(rec.status);
  const base = `/app/experimentos/${id}/campo`;
  const ocr = avals.filter((a) => a.origem === "foto_ocr").length;

  return (
    <>
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-2">
            {st ? `${st.codigo} — ${st.nome}` : "Visita"} <Badge tone="neutral">{label(RECORD_STATUS_LABELS, rec.status)}</Badge>
          </span>
        }
        description={
          <>
            {ens.exp.codigo} · {fmt(data)}
            {rec.dae_real !== null && <> · {rec.dae_real} DAE</>}
            {rec.estadio_observado && rec.estadio_observado !== st?.codigo && <> · observado {rec.estadio_observado}</>}
            {rec.avaliador && <> · {rec.avaliador}</>}
          </>
        }
        breadcrumbs={[
          { href: "/app/experimentos", label: "Experimentos" },
          { href: `/app/experimentos/${id}`, label: ens.exp.codigo },
          { href: base, label: "Campo" },
          { label: st?.codigo ?? "Visita" },
        ]}
        actions={
          <>
            {editavel && (
              <Link href={`${base}/visita/${recordId}/escanear`} className={buttonClass("accent", "lg")}>
                <Camera aria-hidden className="h-5 w-5" /> Escanear ficha
              </Link>
            )}
            {st && (
              <a href={`${base}/pdf/caderno?estadio=${encodeURIComponent(st.codigo)}`} target="_blank" rel="noopener" className={buttonClass("secondary", "lg")}>
                <Printer aria-hidden className="h-5 w-5" /> Caderno
              </a>
            )}
          </>
        }
      />
      <Flash />
      {!st && <Alert tone="warning">Esta visita não tem estádio fenológico associado — não há colunas para lançar.</Alert>}
      {st && (
        <div className="mb-4 grid gap-2 text-sm sm:grid-cols-2">
          <p>
            <strong>Foco:</strong> {st.foco_avaliacao}
          </p>
          <p>
            <strong>Critério:</strong> {st.criterio_decisao}
          </p>
        </div>
      )}
      {ocr > 0 && <p className="mb-3 text-xs text-muted">{ocr} parcela(s) vieram de foto conferida (origem “foto_ocr”).</p>}

      {st && colunas.length > 0 && <LancamentoCliente recordId={recordId} colunas={colunas} parcelas={parcelas} iniciais={iniciais} editavel={editavel} />}

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Decisão de manejo" description="O que fazer a partir desta avaliação." />
          <CardBody>
            <ActionForm action={salvarDecisao} className="grid gap-3 sm:grid-cols-2">
              <fieldset disabled={!editavel} className="contents">
                <input type="hidden" name="record_id" value={recordId} />
                <div className="grid gap-2 sm:col-span-2 sm:grid-cols-2">
                  <Checkbox name="aplicar_defensivo" label="Aplicar defensivo" defaultChecked={decisao?.aplicar_defensivo} />
                  <Checkbox name="reavaliar" label="Reavaliar" defaultChecked={decisao?.reavaliar} />
                  <Checkbox name="coletar_amostra" label="Coletar amostra" defaultChecked={decisao?.coletar_amostra} />
                  <Checkbox name="comunicar_cliente" label="Comunicar cliente" defaultChecked={decisao?.comunicar_cliente} />
                </div>
                <Field label="Produto" name="produto">
                  <Input name="produto" defaultValue={decisao?.produto ?? ""} maxLength={200} />
                </Field>
                <Field label="Dose" name="dose">
                  <Input name="dose" defaultValue={decisao?.dose ?? ""} maxLength={120} />
                </Field>
                <Field label="Responsável" name="responsavel">
                  <Input name="responsavel" defaultValue={decisao?.responsavel ?? ""} maxLength={160} />
                </Field>
                <Field label="Prazo" name="prazo">
                  <Input type="date" name="prazo" defaultValue={decisao?.prazo ?? ""} />
                </Field>
                <Field label="Justificativa" name="justificativa" className="sm:col-span-2">
                  <Textarea name="justificativa" defaultValue={decisao?.justificativa ?? ""} maxLength={1000} />
                </Field>
                <Field label="Observações" name="observacoes" className="sm:col-span-2">
                  <Textarea name="observacoes" defaultValue={decisao?.observacoes ?? ""} maxLength={1000} rows={2} />
                </Field>
                {editavel && (
                  <div className="sm:col-span-2">
                    <SubmitButton>Salvar decisão</SubmitButton>
                  </div>
                )}
              </fieldset>
            </ActionForm>
          </CardBody>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Dados da visita" description="Estádio observado, DAE real (editável), avaliador e clima." />
            <CardBody>
              <ActionForm action={salvarVisitaCampo} className="grid gap-3 sm:grid-cols-2">
                <fieldset disabled={!editavel} className="contents">
                  <input type="hidden" name="record_id" value={recordId} />
                  <Field label="Estádio observado" name="estadio_observado">
                    <Input name="estadio_observado" defaultValue={rec.estadio_observado ?? ""} maxLength={40} />
                  </Field>
                  <Field label="DAE real" name="dae_real">
                    <Input name="dae_real" inputMode="numeric" defaultValue={rec.dae_real ?? ""} />
                  </Field>
                  <Field label="Avaliador" name="avaliador">
                    <Input name="avaliador" defaultValue={rec.avaliador ?? ""} maxLength={160} />
                  </Field>
                  <Field label="Talhão" name="talhao">
                    <Input name="talhao" defaultValue={rec.talhao ?? ""} maxLength={120} />
                  </Field>
                  <Field label="Temperatura (°C)" name="temperatura_c">
                    <Input name="temperatura_c" inputMode="decimal" defaultValue={rec.temperatura_c ?? ""} />
                  </Field>
                  <Field label="Umidade do ar (%)" name="umidade_ar_pct">
                    <Input name="umidade_ar_pct" inputMode="decimal" defaultValue={rec.umidade_ar_pct ?? ""} />
                  </Field>
                  <Field label="Chuva recente (mm)" name="chuva_mm">
                    <Input name="chuva_mm" inputMode="decimal" defaultValue={rec.chuva_mm ?? ""} />
                  </Field>
                  <Field label="Vento" name="vento">
                    <Input name="vento" defaultValue={rec.vento ?? ""} maxLength={80} placeholder="calmo, moderado…" />
                  </Field>
                  <Field label="Condição do solo" name="condicao_solo" className="sm:col-span-2">
                    <Input name="condicao_solo" defaultValue={rec.condicao_solo ?? ""} maxLength={120} />
                  </Field>
                  {editavel && (
                    <div className="sm:col-span-2">
                      <SubmitButton variant="secondary">Salvar dados da visita</SubmitButton>
                    </div>
                  )}
                </fieldset>
              </ActionForm>
            </CardBody>
          </Card>
          {editavel && st && (
            <Card>
              <CardHeader title="Importar avaliações por planilha" description="Baixe o modelo já com as parcelas, preencha e envie." />
              <CardBody className="space-y-3">
                <ImportadorPlanilha tipo="avaliacoes" recordId={recordId} colunas={colunas} parcelas={plots.map((p) => p.codigo)} modeloHref={`${base}/modelo?tipo=avaliacoes&estadio=${encodeURIComponent(st.codigo)}`} />
                <Dica>Valores da planilha substituem os já lançados nas mesmas parcelas desta visita.</Dica>
              </CardBody>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
