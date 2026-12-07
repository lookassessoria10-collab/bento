import type { Metadata } from "next";
import Link from "next/link";
import { FileDown, Presentation, Share2, X } from "lucide-react";
import { ResultadosEnsaio } from "@/components/campo/resultados";
import { Card, CardBody, CardHeader, Input, PageHeader, buttonClass } from "@/components/ui";
import { lerFiltros, paraFiltroObs, queryFiltros, type FiltrosCampo } from "@/lib/campo/filtros";
import { variaveisNumericas } from "@/lib/campo/rotulos";
import { nomeTratamento, observacoesDoEnsaio, todasParcelas } from "@/lib/data/campo";
import { filtrarObservacoes } from "@/lib/estatistica";
import { can } from "@/lib/permissions";
import { paginaCampo } from "../acesso";
import { CampoNav, Dica } from "../nav";
import { EditorCriterios } from "./criterios";

export const metadata: Metadata = { title: "Resultados do ensaio" };

export default async function ResultadosPage({ params, searchParams }: PageProps<"/app/experimentos/[id]/campo/resultados">) {
  const { id } = await params;
  const sp = await searchParams;
  const { ctx, ens, podeEditar } = await paginaCampo(id);
  const filtros = lerFiltros(sp);
  const [todas, plots] = await Promise.all([observacoesDoEnsaio(ctx.supabase, ens), todasParcelas(ctx.supabase, id)]);
  const obs = filtrarObservacoes(todas, paraFiltroObs(filtros));
  const base = `/app/experimentos/${id}/campo`;
  const href = (f: Partial<FiltrosCampo>) => {
    const q = queryFiltros(f);
    return `${base}/resultados${q ? `?${q}` : ""}`;
  };
  const q = queryFiltros(filtros);
  const comFiltro = (p: string) => `${p}${q ? `${p.includes("?") ? "&" : "?"}${q}` : ""}`;
  const trat = new Map(ens.tratamentos.map((t) => [t.id, nomeTratamento(t)]));
  const plotCod = new Map(plots.map((p) => [p.id, p.codigo]));
  const ativos = [
    ...filtros.estadio.map((e) => ({ k: `e:${e}`, label: `Estádio ${e}`, sem: { ...filtros, estadio: filtros.estadio.filter((x) => x !== e) } })),
    ...filtros.tratamento.map((t) => ({ k: `t:${t}`, label: trat.get(t) ?? "Tratamento", sem: { ...filtros, tratamento: filtros.tratamento.filter((x) => x !== t) } })),
    ...(filtros.parcela.length ? [{ k: "p", label: filtros.parcela.length === 1 ? `Parcela ${plotCod.get(filtros.parcela[0]) ?? ""}` : `${filtros.parcela.length} parcelas`, sem: { ...filtros, parcela: [] } }] : []),
    ...(filtros.de || filtros.ate ? [{ k: "per", label: `Período ${filtros.de ?? "…"} a ${filtros.ate ?? "…"}`, sem: { ...filtros, de: null, ate: null } }] : []),
  ];
  const resumo = { estadios: ens.estadios, criterios: ens.criterios, totalParcelas: ens.totalParcelas };
  const cod = new Set(ens.estadios.map((e) => e.codigo));

  return (
    <>
      <PageHeader
        title={`${ens.exp.codigo} · resultados`}
        description={`${obs.length} avaliação(ões) de parcela na seleção${todas.length !== obs.length ? ` (de ${todas.length})` : ""}.`}
        breadcrumbs={[
          { href: "/app/experimentos", label: "Experimentos" },
          { href: `/app/experimentos/${id}`, label: ens.exp.codigo },
          { href: base, label: "Campo" },
          { label: "Resultados" },
        ]}
        actions={
          <>
            <a href={comFiltro(`${base}/pdf/relatorio`)} target="_blank" rel="noopener" className={buttonClass("secondary", "sm")}>
              <FileDown aria-hidden className="h-4 w-4" /> Relatório PDF
            </a>
            <a href={comFiltro(`${base}/exportar?formato=xlsx`)} className={buttonClass("secondary", "sm")}>
              Planilha .xlsx
            </a>
            <a href={comFiltro(`${base}/exportar?formato=csv`)} className={buttonClass("ghost", "sm")}>
              .csv
            </a>
            <a href={`${base}/pdf/slides`} target="_blank" rel="noopener" className={buttonClass("secondary", "sm")}>
              <Presentation aria-hidden className="h-4 w-4" /> Slides
            </a>
            {can(ctx.roles, "compartilhamentos.gerenciar") && (
              <Link href={`/app/compartilhamentos/novo?ensaio=${id}`} className={buttonClass("primary", "sm")}>
                <Share2 aria-hidden className="h-4 w-4" /> Link do cliente
              </Link>
            )}
          </>
        }
      />
      <CampoNav expId={id} atual="resultados" contagem={{ parcelas: ens.totalParcelas }} />

      <Card className="mb-6">
        <form method="get" action={`${base}/resultados`} className="flex flex-wrap items-end gap-3 px-5 py-4" aria-label="Filtros dos resultados">
          <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
            Estádio
            <select name="estadio" defaultValue={filtros.estadio[0] ?? ""} className="h-9 rounded-lg border border-border-strong bg-surface px-2 text-sm">
              <option value="">Todos</option>
              {ens.estadios.map((e) => (
                <option key={e.id} value={e.codigo}>
                  {e.codigo} — {e.nome}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
            Tratamento
            <select name="tratamento" defaultValue={filtros.tratamento[0] ?? ""} className="h-9 max-w-64 rounded-lg border border-border-strong bg-surface px-2 text-sm">
              <option value="">Todos</option>
              {ens.tratamentos.map((t) => (
                <option key={t.id} value={t.id}>
                  {nomeTratamento(t)}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
            De
            <Input type="date" name="de" defaultValue={filtros.de ?? ""} className="h-9 w-40" />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
            Até
            <Input type="date" name="ate" defaultValue={filtros.ate ?? ""} className="h-9 w-40" />
          </label>
          {filtros.variavel && <input type="hidden" name="variavel" value={filtros.variavel} />}
          <button type="submit" className={buttonClass("secondary", "sm", "h-9")}>
            Aplicar
          </button>
          {ativos.length > 0 && (
            <Link href={href({ variavel: filtros.variavel })} className="text-sm font-semibold text-brand-800 hover:underline">
              Limpar filtros
            </Link>
          )}
        </form>
        {ativos.length > 0 && (
          <ul className="flex flex-wrap gap-2 border-t border-border/70 px-5 py-3" aria-label="Filtros ativos">
            {ativos.map((a) => (
              <li key={a.k}>
                <Link href={href(a.sem)} className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-800 ring-1 ring-brand-100 hover:bg-brand-100" aria-label={`Remover filtro ${a.label}`}>
                  {a.label} <X aria-hidden className="h-3 w-3" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <ResultadosEnsaio ens={resumo} obs={obs} filtros={filtros} acao={{ href }} />
      <div className="mt-3">
        <Dica>Clique numa posição do pódio, numa barra ou num estádio para filtrar tudo (gráficos, tabelas, PDF e planilha) por ele. Clique de novo para remover.</Dica>
      </div>

      {podeEditar && (
        <Card className="mt-6">
          <CardHeader title="Critérios do pódio e do ranking" description="Defina o que conta como “melhor” neste ensaio. Sem critério salvo, usamos produtividade (sc/ha, 13% de umidade)." />
          <CardBody>
            <EditorCriterios expId={id} iniciais={ens.criterios} variaveis={variaveisNumericas(ens).map((v) => ({ key: v.key, label: v.label }))} estadios={[...cod]} />
          </CardBody>
        </Card>
      )}
      <Card className="mt-6">
        <CardHeader title="Banner de campo" description="Pódio, gráfico e QR code em tamanho de impressão." />
        <CardBody className="flex flex-wrap gap-2">
          {(["90x120", "80x120", "A0"] as const).map((f) => (
            <a key={f} href={`${base}/pdf/banner?formato=${f}`} target="_blank" rel="noopener" className={buttonClass("secondary", "sm")}>
              Banner {f === "A0" ? "A0" : `${f} cm`}
            </a>
          ))}
        </CardBody>
      </Card>
    </>
  );
}
