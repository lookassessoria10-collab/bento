import type { Metadata } from "next";
import Link from "next/link";
import { Camera, CheckCircle2, Circle } from "lucide-react";
import { ActionForm, Flash, SubmitButton } from "@/components/client";
import { Alert, Card, CardBody, CardHeader, DemoBadge, Field, Input, PageHeader, Select, Table, Td, Th, buttonClass, cx } from "@/components/ui";
import { listarCulturas } from "@/lib/data/campo";
import { janelaDoEstadio, situacaoEstadio } from "@/lib/dae";
import { RECORD_STATUS_LABELS, label } from "@/lib/labels";
import { salvarDadosCampo } from "../../campo-actions";
import { paginaCampo } from "./acesso";
import { CampoNav, Dica } from "./nav";
import { LinhaDoTempo, type EstadioTL } from "./timeline";

export const metadata: Metadata = { title: "Ensaio em campo" };

const fmt = (d: string | null) => (d ? d.split("-").reverse().join("/") : "—");

export default async function CampoPage({ params }: PageProps<"/app/experimentos/[id]/campo">) {
  const { id } = await params;
  const { ctx, ens, podeEditar, podeLancar } = await paginaCampo(id);
  const culturas = await listarCulturas(ctx.supabase);
  const hoje = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Bahia" });
  const { exp } = ens;

  const estadios: EstadioTL[] = ens.estadios.map((e) => ({
    id: e.id,
    codigo: e.codigo,
    nome: e.nome,
    dae_min: e.dae_min,
    dae_max: e.dae_max,
    grupo_manejo: e.grupo_manejo,
    foco_avaliacao: e.foco_avaliacao,
    criterio_decisao: e.criterio_decisao,
    colunas: e.colunas.map((c) => ({ key: c.key, label: c.label })),
    situacao: situacaoEstadio(ens.daeHoje, e),
    janela: janelaDoEstadio(ens.emergencia.data, e),
    visitas: ens.visitas
      .filter((v) => v.stage_template_id === e.id)
      .map((v) => ({ record_id: v.record_id, data: v.data, lancadas: v.lancadas, status: v.status, dae_real: v.dae_real, avaliador: v.avaliador })),
  }));

  const lancadas = ens.visitas.reduce((s, v) => s + v.lancadas, 0);
  const passos = [
    { ok: !!exp.culture_id && !!(exp.data_emergencia || exp.data_plantio), titulo: "Cultura e datas", texto: "Defina a cultura e a data de plantio/emergência para calcular o DAE.", href: "#dados" },
    { ok: ens.totalParcelas > 0, titulo: "Parcelas e tratamentos", texto: "Importe a planilha de parcelas (o modelo está na aba Parcelas e tratamentos).", href: `/app/experimentos/${id}/campo/parcelas` },
    { ok: ens.visitas.some((v) => v.stage_template_id), titulo: "Primeira visita", texto: "Escolha um estádio na linha do tempo e crie a visita.", href: "#linha" },
    { ok: lancadas > 0, titulo: "Lançar avaliações", texto: "Digite no celular, importe a planilha ou use o botão Escanear ficha.", href: "#linha" },
    { ok: false, titulo: "Resultados e pódio", texto: "Veja ranking, estatística e compartilhe com o cliente.", href: `/app/experimentos/${id}/campo/resultados` },
  ];
  const faltam = passos.slice(0, 4).filter((p) => !p.ok).length;

  return (
    <>
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-2">
            {exp.codigo} · campo {exp.is_demo && <DemoBadge />}
          </span>
        }
        description={
          <>
            {exp.titulo}
            {ens.cultura && <> · {ens.cultura.nome}</>}
            {exp.cultivar && <> · cultivar {exp.cultivar}</>}
            {exp.talhao && <> · talhão {exp.talhao}</>}
          </>
        }
        breadcrumbs={[{ href: "/app/experimentos", label: "Experimentos" }, { href: `/app/experimentos/${id}`, label: exp.codigo }, { label: "Campo" }]}
        actions={
          podeLancar && (
            <Link href={`/app/escanear?ensaio=${id}`} className={buttonClass("accent", "lg")}>
              <Camera aria-hidden className="h-5 w-5" /> Escanear ficha
            </Link>
          )
        }
      />
      <Flash />
      <CampoNav expId={id} atual="visao" contagem={{ parcelas: ens.totalParcelas }} />

      {faltam > 0 && (
        <Card className="mb-6" aria-labelledby="primeiros-passos">
          <CardHeader title={<span id="primeiros-passos">Primeiros passos</span>} description={`Faltam ${faltam} de 4 etapas para lançar o ensaio no campo.`} />
          <CardBody>
            <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {passos.map((p, i) => (
                <li key={p.titulo}>
                  <Link href={p.href} className={cx("flex h-full gap-2 rounded-xl border p-3 transition-colors hover:border-brand-500/50", p.ok ? "border-brand-100 bg-brand-50/60" : "border-border bg-surface")}>
                    {p.ok ? <CheckCircle2 aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" /> : <Circle aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-muted" />}
                    <span>
                      <span className="block text-sm font-semibold text-brand-950">
                        {i + 1}. {p.titulo}
                        <span className="sr-only">{p.ok ? " (concluído)" : " (pendente)"}</span>
                      </span>
                      <span className="block text-xs leading-relaxed text-muted">{p.texto}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          </CardBody>
        </Card>
      )}

      <Card className="mb-6" id="linha">
        <CardHeader
          title="Linha do tempo fenológica"
          description={
            ens.emergencia.data
              ? `Emergência ${ens.emergencia.estimada ? "estimada (plantio + 5 dias)" : "observada"} em ${fmt(ens.emergencia.data)}${ens.daeHoje !== null ? ` · hoje ${ens.daeHoje} DAE` : ""}.`
              : "Informe a data de plantio ou de emergência para calcular o DAE e destacar o estádio esperado."
          }
          actions={
            <Link href={`/app/experimentos/${id}/campo/resultados`} className={buttonClass("secondary", "sm")}>
              Ver resultados
            </Link>
          }
        />
        <CardBody>
          {!ens.cultura ? (
            <Alert tone="warning" title="Defina a cultura do ensaio">
              Os estádios (e as colunas de avaliação de cada um) vêm da cultura. Escolha a cultura em “Dados do ensaio em campo”, abaixo.
            </Alert>
          ) : !ens.totalParcelas ? (
            <Alert tone="info" title="Cadastre as parcelas">
              Para lançar avaliações e imprimir o caderno, primeiro{" "}
              <Link className="font-semibold underline" href={`/app/experimentos/${id}/campo/parcelas`}>
                cadastre as parcelas e tratamentos
              </Link>
              .
            </Alert>
          ) : null}
          {ens.estadios.length > 0 && (
            <div className="mt-4">
              <LinhaDoTempo expId={id} estadios={estadios} totalParcelas={ens.totalParcelas} daeHoje={ens.daeHoje} hoje={hoje} podeLancar={podeLancar && ens.totalParcelas > 0} avaliadorPadrao={ctx.nome} />
            </div>
          )}
          <div className="mt-3">
            <Dica>Na lavoura, abra a visita pelo celular: os botões grandes de “Modo campo” permitem lançar parcela por parcela, mesmo com sinal fraco (o rascunho fica salvo no aparelho até sincronizar).</Dica>
          </div>
        </CardBody>
      </Card>

      <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        <Card id="dados">
          <CardHeader title="Dados do ensaio em campo" description="Usados no cálculo do DAE, no caderno impresso, nos relatórios e no link do cliente." />
          <CardBody>
            {podeEditar ? (
              <ActionForm action={salvarDadosCampo} className="grid gap-4 sm:grid-cols-2">
                <input type="hidden" name="experiment_id" value={id} />
                <Field label="Cultura" name="culture_id" required>
                  <Select name="culture_id" defaultValue={exp.culture_id ?? ""} placeholder="Selecione…" options={culturas.map((c) => ({ value: c.id, label: c.nome }))} />
                </Field>
                <Field label="Cultivar / híbrido" name="cultivar">
                  <Input name="cultivar" defaultValue={exp.cultivar ?? ""} maxLength={160} />
                </Field>
                <Field label="Talhão" name="talhao">
                  <Input name="talhao" defaultValue={exp.talhao ?? ""} maxLength={120} />
                </Field>
                <Field label="Sistema de cultivo" name="sistema" hint="Ex.: sequeiro, irrigado, plantio direto.">
                  <Input name="sistema" defaultValue={exp.sistema ?? ""} maxLength={120} />
                </Field>
                <Field label="Ciclo / grupo de maturação" name="ciclo">
                  <Input name="ciclo" defaultValue={exp.ciclo ?? ""} maxLength={80} />
                </Field>
                <Field label="Área útil da parcela (m²)" name="area_util_parcela_m2" hint="Usada na produtividade quando a área colhida não é anotada.">
                  <Input name="area_util_parcela_m2" inputMode="decimal" defaultValue={exp.area_util_parcela_m2 ?? ""} />
                </Field>
                <Field label="Data de plantio" name="data_plantio">
                  <Input type="date" name="data_plantio" defaultValue={exp.data_plantio ?? ""} />
                </Field>
                <Field label="Emergência observada" name="data_emergencia" hint="Base do DAE. Sem ela, usamos plantio + 5 dias.">
                  <Input type="date" name="data_emergencia" defaultValue={exp.data_emergencia ?? ""} />
                </Field>
                <Field label="Responsável técnico" name="responsavel_tecnico">
                  <Input name="responsavel_tecnico" defaultValue={exp.responsavel_tecnico ?? ""} maxLength={160} />
                </Field>
                <Field label="Avaliadores" name="avaliadores" hint="Separe por vírgula.">
                  <Input name="avaliadores" defaultValue={exp.avaliadores.join(", ")} />
                </Field>
                <div className="sm:col-span-2">
                  <SubmitButton>Salvar dados de campo</SubmitButton>
                </div>
              </ActionForm>
            ) : (
              <dl className="grid gap-3 text-sm sm:grid-cols-2">
                {[
                  ["Cultura", ens.cultura?.nome],
                  ["Cultivar", exp.cultivar],
                  ["Talhão", exp.talhao],
                  ["Sistema", exp.sistema],
                  ["Ciclo", exp.ciclo],
                  ["Plantio", fmt(exp.data_plantio)],
                  ["Emergência", fmt(exp.data_emergencia)],
                  ["Responsável técnico", exp.responsavel_tecnico],
                  ["Avaliadores", exp.avaliadores.join(", ")],
                ].map(([k, v]) => (
                  <div key={k}>
                    <dt className="text-xs font-semibold text-muted">{k}</dt>
                    <dd>{v || "—"}</dd>
                  </div>
                ))}
              </dl>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Visitas de avaliação" description={`${ens.visitas.length} visita(s) · ${lancadas} lançamento(s) de parcela`} />
          {ens.visitas.length ? (
            <Table caption="Visitas de avaliação do ensaio">
              <thead>
                <tr>
                  <Th>Data</Th>
                  <Th>Estádio</Th>
                  <Th className="text-right">Parcelas</Th>
                  <Th>Situação</Th>
                </tr>
              </thead>
              <tbody>
                {ens.visitas.map((v) => (
                  <tr key={v.record_id}>
                    <Td>
                      <Link className="font-semibold text-brand-800 hover:underline" href={`/app/experimentos/${id}/campo/visita/${v.record_id}`}>
                        {fmt(v.data)}
                      </Link>
                    </Td>
                    <Td>
                      {v.estadio_codigo ?? "—"}
                      {v.estadio_observado && v.estadio_observado !== v.estadio_codigo && <span className="text-muted"> (obs. {v.estadio_observado})</span>}
                      {v.dae_real !== null && <span className="text-muted"> · {v.dae_real} DAE</span>}
                    </Td>
                    <Td className="text-right tabular">
                      {v.lancadas}/{ens.totalParcelas}
                    </Td>
                    <Td>{label(RECORD_STATUS_LABELS, v.status)}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          ) : (
            <CardBody>
              <p className="text-sm text-muted">Nenhuma visita ainda. Escolha um estádio na linha do tempo para criar a primeira.</p>
            </CardBody>
          )}
        </Card>
      </div>
    </>
  );
}
