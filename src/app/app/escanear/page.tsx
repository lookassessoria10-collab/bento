import type { Metadata } from "next";
import Link from "next/link";
import { Camera, CheckCircle2, ChevronRight, Circle, FileDown } from "lucide-react";
import { ActionForm, Flash, SubmitButton } from "@/components/client";
import { Alert, Badge, Card, CardBody, CardHeader, DemoBadge, EmptyState, Field, Input, PageHeader, Select, buttonClass, cx } from "@/components/ui";
import { requireContext } from "@/lib/auth";
import { situacaoEstadio } from "@/lib/dae";
import { RECORD_STATUS_LABELS, label } from "@/lib/labels";
import { criarVisitaEstadio } from "../experimentos/campo-actions";
import { paginaCampo } from "../experimentos/[id]/campo/acesso";

export const metadata: Metadata = { title: "Escanear ficha" };

// Porta de entrada única da leitura do caderno por foto: escolhe o ensaio, depois a visita (ou cria uma) e abre a câmera.
// A tela de leitura em si continua em /app/experimentos/[id]/campo/visita/[recordId]/escanear.

const ABERTAS = ["rascunho", "preenchida", "devolvida"];
const fmt = (d: string | null) => (d ? d.split("-").reverse().join("/") : "—");

type EnsaioLista = {
  id: string;
  codigo: string;
  titulo: string;
  culture_id: string | null;
  is_demo: boolean;
  cultura: string | null;
  parcelas: number;
  visitas: number;
};

export default async function EscanearInicioPage({ searchParams }: PageProps<"/app/escanear">) {
  const sp = await searchParams;
  const ctx = await requireContext();
  const { data } = await ctx.supabase
    .from("experiments")
    .select(
      "id, codigo, titulo, culture_id, is_demo, cultures!experiments_culture_id_fkey(nome), experiment_plots!experiment_plots_experiment_id_organization_id_fkey(count), visit_records!visit_records_experiment_id_organization_id_fkey(count)",
    )
    .eq("organization_id", ctx.orgId)
    .is("archived_at", null)
    .order("created_at", { ascending: false })
    .limit(200);

  const ensaios: EnsaioLista[] = (data ?? []).map((e) => ({
    id: e.id,
    codigo: e.codigo,
    titulo: e.titulo,
    culture_id: e.culture_id,
    is_demo: e.is_demo,
    cultura: (e.cultures as unknown as { nome: string } | null)?.nome ?? null,
    parcelas: (e.experiment_plots as unknown as { count: number }[] | null)?.[0]?.count ?? 0,
    visitas: (e.visit_records as unknown as { count: number }[] | null)?.[0]?.count ?? 0,
  }));
  // prontos primeiro (cultura + parcelas), depois os que ainda faltam etapas
  ensaios.sort((a, b) => Number(!!b.culture_id && b.parcelas > 0) - Number(!!a.culture_id && a.parcelas > 0));

  const pedido = typeof sp.ensaio === "string" ? sp.ensaio : null;
  const escolhido = ensaios.find((e) => e.id === pedido) ?? (ensaios.length === 1 ? ensaios[0] : null);

  return (
    <>
      <PageHeader
        title={
          <span className="flex items-center gap-2">
            <Camera aria-hidden className="h-7 w-7 text-accent-600" /> Escanear ficha
          </span>
        }
        description="Fotografe a folha do caderno de campo preenchida à mão: o Bento lê os valores e você confere antes de salvar."
        breadcrumbs={escolhido ? [{ href: "/app/escanear", label: "Escanear ficha" }, { label: escolhido.codigo }] : undefined}
      />
      <Flash />
      <Passos atual={escolhido ? 2 : 1} />
      {escolhido ? <EscolherVisita id={escolhido.id} /> : <EscolherEnsaio ensaios={ensaios} />}
    </>
  );
}

function Passos({ atual }: { atual: 1 | 2 }) {
  const itens = ["Escolha o ensaio", "Escolha a visita", "Tire a foto e confira"];
  return (
    <ol className="mb-6 flex flex-wrap gap-2 text-sm" aria-label="Etapas">
      {itens.map((t, i) => (
        <li
          key={t}
          aria-current={i + 1 === atual ? "step" : undefined}
          className={cx(
            "flex items-center gap-2 rounded-full border px-3 py-1.5",
            i + 1 === atual ? "border-brand-700 bg-brand-800 font-semibold text-white" : i + 1 < atual ? "border-brand-100 bg-brand-50 text-brand-800" : "border-border bg-surface text-muted",
          )}
        >
          <span aria-hidden className="text-xs font-bold">
            {i + 1}
          </span>
          {t}
        </li>
      ))}
    </ol>
  );
}

function EscolherEnsaio({ ensaios }: { ensaios: EnsaioLista[] }) {
  if (!ensaios.length)
    return (
      <EmptyState
        title="Nenhum ensaio ativo"
        action={
          <Link href="/app/experimentos/novo-ensaio" className={buttonClass("primary")}>
            Criar ensaio pelo assistente
          </Link>
        }
      >
        Crie um ensaio em campo para imprimir o caderno e escanear as fichas.
      </EmptyState>
    );
  return (
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {ensaios.map((e) => {
        const falta = !e.culture_id ? "Falta definir a cultura" : !e.parcelas ? "Falta cadastrar as parcelas" : null;
        return (
          <li key={e.id}>
            <Link
              href={`/app/escanear?ensaio=${e.id}`}
              className="flex h-full items-center gap-3 rounded-2xl border border-border bg-surface p-4 shadow-sm transition-colors hover:border-brand-500/60 hover:bg-brand-50/40"
            >
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2 text-base font-semibold text-brand-950">
                  {e.codigo} {e.is_demo && <DemoBadge />}
                </span>
                <span className="block truncate text-sm text-muted">{e.titulo}</span>
                <span className="mt-2 flex flex-wrap gap-1.5">
                  {falta ? <Badge tone="warning">{falta}</Badge> : <Badge tone="brand">Pronto para escanear</Badge>}
                  {e.cultura && <Badge icon={false}>{e.cultura}</Badge>}
                  {e.parcelas > 0 && <Badge icon={false}>{e.parcelas} parcelas</Badge>}
                  {e.visitas > 0 && <Badge icon={false}>{e.visitas === 1 ? "1 visita" : `${e.visitas} visitas`}</Badge>}
                </span>
              </span>
              <ChevronRight aria-hidden className="h-5 w-5 shrink-0 text-muted" />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

async function EscolherVisita({ id }: { id: string }) {
  const { ctx, ens, podeLancar } = await paginaCampo(id);
  const { exp } = ens;
  const base = `/app/experimentos/${id}/campo`;
  const hoje = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Bahia" });
  const temDatas = !!(exp.data_emergencia || exp.data_plantio);
  const etapas = [
    { ok: !!exp.culture_id && temDatas, titulo: "Cultura e data de plantio", href: `${base}#dados`, acao: "Definir cultura e datas" },
    { ok: ens.totalParcelas > 0, titulo: "Parcelas e tratamentos", href: `${base}/parcelas`, acao: "Cadastrar parcelas" },
  ];
  const pronto = etapas.every((e) => e.ok);
  const visitas = ens.visitas.filter((v) => v.stage_template_id);
  const abertas = visitas.filter((v) => ABERTAS.includes(v.status));
  const fechadas = visitas.filter((v) => !ABERTAS.includes(v.status));
  const esperado = ens.estadios.find((e) => situacaoEstadio(ens.daeHoje, e) === "atual") ?? null;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader
          title={
            <span className="flex flex-wrap items-center gap-2">
              {exp.codigo} {exp.is_demo && <DemoBadge />}
            </span>
          }
          description={[exp.titulo, ens.cultura?.nome, ens.daeHoje !== null ? `hoje ${ens.daeHoje} DAE` : null].filter(Boolean).join(" · ")}
          actions={
            <Link href="/app/escanear" className={buttonClass("ghost", "sm")}>
              Trocar ensaio
            </Link>
          }
        />
        {!pronto && (
          <CardBody>
            <Alert tone="warning" title="Antes de escanear, falta preparar o ensaio">
              <ul className="mt-2 space-y-2">
                {etapas.map((e) => (
                  <li key={e.titulo} className="flex flex-wrap items-center gap-2">
                    {e.ok ? <CheckCircle2 aria-hidden className="h-4 w-4 text-brand-600" /> : <Circle aria-hidden className="h-4 w-4" />}
                    <span className={cx(e.ok && "line-through opacity-70")}>{e.titulo}</span>
                    {!e.ok && (
                      <Link href={e.href} className={buttonClass("secondary", "sm")}>
                        {e.acao}
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </Alert>
          </CardBody>
        )}
      </Card>

      {pronto && (
        <>
          <section aria-labelledby="visitas-abertas" className="space-y-3">
            <h2 id="visitas-abertas" className="font-display text-lg font-semibold text-brand-950">
              Visitas abertas
            </h2>
            {abertas.length ? (
              <ul className="grid gap-3 sm:grid-cols-2">
                {abertas.map((v) => {
                  const st = ens.estadios.find((e) => e.id === v.stage_template_id);
                  return (
                    <li key={v.record_id} className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4 shadow-sm">
                      <span>
                        <span className="block text-base font-semibold text-brand-950">
                          {st ? `${st.codigo} — ${st.nome}` : v.estadio_codigo ?? "Visita"}
                        </span>
                        <span className="block text-sm text-muted">
                          {fmt(v.data)}
                          {v.dae_real !== null && ` · ${v.dae_real} DAE`} · {v.lancadas} de {ens.totalParcelas} parcelas lançadas · {label(RECORD_STATUS_LABELS, v.status)}
                        </span>
                      </span>
                      <span className="flex flex-wrap gap-2">
                        {podeLancar && (
                          <Link href={`${base}/visita/${v.record_id}/escanear`} className={buttonClass("accent", "lg")}>
                            <Camera aria-hidden className="h-5 w-5" /> Escanear esta visita
                          </Link>
                        )}
                        {st && (
                          <a href={`${base}/pdf/caderno?estadio=${encodeURIComponent(st.codigo)}`} target="_blank" rel="noopener" className={buttonClass("secondary", "lg")}>
                            <FileDown aria-hidden className="h-5 w-5" /> Imprimir caderno
                          </a>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-sm text-muted">Nenhuma visita aberta neste ensaio. Crie uma abaixo.</p>
            )}
          </section>

          {podeLancar && ens.estadios.length > 0 && (
            <Card>
              <CardHeader title="Nova visita e escanear" description="Crie a visita do estádio avaliado e a câmera abre em seguida." />
              <CardBody>
                <ActionForm action={criarVisitaEstadio} className="grid gap-3 sm:grid-cols-3">
                  <input type="hidden" name="experiment_id" value={id} />
                  <input type="hidden" name="destino" value="escanear" />
                  <Field label="Estádio avaliado" name="stage_template_id" required hint={esperado ? `Esperado hoje: ${esperado.codigo}.` : undefined}>
                    <Select
                      name="stage_template_id"
                      required
                      defaultValue={esperado?.id ?? ens.estadios[0].id}
                      options={ens.estadios.map((e) => ({ value: e.id, label: `${e.codigo} — ${e.nome}` }))}
                    />
                  </Field>
                  <Field label="Data da avaliação" name="data" required>
                    <Input type="date" name="data" defaultValue={hoje} required />
                  </Field>
                  <Field label="Avaliador" name="avaliador">
                    <Input name="avaliador" defaultValue={ctx.nome} maxLength={160} />
                  </Field>
                  <div className="sm:col-span-3">
                    <SubmitButton size="lg" variant="accent">
                      <Camera aria-hidden className="h-5 w-5" /> Criar visita e abrir a câmera
                    </SubmitButton>
                  </div>
                </ActionForm>
              </CardBody>
            </Card>
          )}

          {!podeLancar && <Alert tone="info">Você pode ver este ensaio, mas não lançar avaliações nele. Peça acesso à coordenação.</Alert>}

          {fechadas.length > 0 && (
            <p className="text-sm text-muted">
              {fechadas.length === 1 ? "1 visita já conferida ou finalizada não aparece" : `${fechadas.length} visitas já conferidas ou finalizadas não aparecem`} aqui; para lançar de novo, devolva a ficha na{" "}
              <Link className="font-semibold underline" href={base}>
                linha do tempo do ensaio
              </Link>
              .
            </p>
          )}
        </>
      )}
    </div>
  );
}
