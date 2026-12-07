import type { Metadata } from "next";
import { ActionForm, Flash, SubmitButton } from "@/components/client";
import { Card, CardBody, CardHeader, EmptyState, Input, PageHeader, Pagination, Select, buttonClass } from "@/components/ui";
import { listarParcelas, nomeTratamento } from "@/lib/data/campo";
import { salvarTratamento } from "../../../campo-actions";
import { paginaCampo } from "../acesso";
import { ImportadorPlanilha } from "../importador";
import { CampoNav, Dica } from "../nav";
import { GradeParcelas } from "./grade";

export const metadata: Metadata = { title: "Parcelas e tratamentos" };

export default async function ParcelasPage({ params, searchParams }: PageProps<"/app/experimentos/[id]/campo/parcelas">) {
  const { id } = await params;
  const sp = await searchParams;
  const { ctx, ens, podeEditar } = await paginaCampo(id);
  const str = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const page = Math.max(1, Number(str("pagina")) || 1);
  const pageSize = [50, 100, 200].includes(Number(str("por"))) ? Number(str("por")) : 50;
  const q = str("q").slice(0, 20);
  const tratamento = str("tratamento");
  const blocoRaw = str("bloco");
  const bloco = blocoRaw !== "" && Number.isInteger(Number(blocoRaw)) ? Number(blocoRaw) : null;
  const { rows, total } = await listarParcelas(ctx.supabase, id, { page, pageSize, q, tratamento: tratamento || null, bloco });
  const base = `/app/experimentos/${id}/campo/parcelas`;
  const hrefFor = (p: number) => {
    const u = new URLSearchParams();
    if (q) u.set("q", q);
    if (tratamento) u.set("tratamento", tratamento);
    if (bloco !== null) u.set("bloco", String(bloco));
    if (pageSize !== 50) u.set("por", String(pageSize));
    u.set("pagina", String(p));
    return `${base}?${u}`;
  };
  const tratOptions = ens.tratamentos.map((t) => ({ id: t.id, nome: nomeTratamento(t) }));

  return (
    <>
      <PageHeader
        title={`${ens.exp.codigo} · parcelas e tratamentos`}
        description={`${ens.totalParcelas} parcela(s) · ${ens.tratamentos.length} tratamento(s)`}
        breadcrumbs={[
          { href: "/app/experimentos", label: "Experimentos" },
          { href: `/app/experimentos/${id}`, label: ens.exp.codigo },
          { href: `/app/experimentos/${id}/campo`, label: "Campo" },
          { label: "Parcelas" },
        ]}
      />
      <Flash />
      <CampoNav expId={id} atual="parcelas" contagem={{ parcelas: ens.totalParcelas }} />

      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <Card>
          <CardHeader title="Parcelas" description="Busca e paginação no servidor — funciona com milhares de parcelas." />
          <form method="get" action={base} className="flex flex-wrap items-end gap-2 border-b border-border/70 px-5 py-3" role="search">
            <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
              Buscar parcela
              <Input name="q" defaultValue={q} placeholder="ex.: 101" className="h-9 w-36" />
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
              Tratamento
              <Select
                name="tratamento"
                defaultValue={tratamento}
                className="h-9 w-56"
                placeholder="Todos"
                options={[{ value: "sem", label: "— sem tratamento —" }, ...tratOptions.map((t) => ({ value: t.id, label: t.nome }))]}
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
              Bloco
              <Input name="bloco" defaultValue={blocoRaw} inputMode="numeric" className="h-9 w-20" />
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
              Por página
              <Select name="por" defaultValue={String(pageSize)} className="h-9 w-24" options={[50, 100, 200].map((n) => ({ value: String(n), label: String(n) }))} />
            </label>
            <button type="submit" className={buttonClass("secondary", "sm", "h-9")}>
              Filtrar
            </button>
          </form>
          {rows.length ? (
            <>
              <GradeParcelas key={`${page}-${q}-${tratamento}-${blocoRaw}-${pageSize}`} expId={id} rows={rows} tratamentos={tratOptions} podeEditar={podeEditar} />
              <div className="px-5 py-3">
                <Pagination page={page} pageSize={pageSize} total={total} hrefFor={hrefFor} />
              </div>
            </>
          ) : (
            <CardBody>
              <EmptyState title={ens.totalParcelas ? "Nenhuma parcela com esses filtros" : "Nenhuma parcela cadastrada"}>
                {ens.totalParcelas ? "Limpe a busca ou escolha outro tratamento." : "Importe a planilha de parcelas ao lado ou crie o ensaio pelo assistente."}
              </EmptyState>
            </CardBody>
          )}
        </Card>

        <div className="space-y-6">
          {podeEditar && (
            <Card>
              <CardHeader title="Importar planilha" description="Parcelas + tratamentos em lote (até 5.000 linhas). Parcelas existentes são atualizadas pelo código." />
              <CardBody className="space-y-3">
                <ImportadorPlanilha tipo="parcelas" experimentId={id} modeloHref={`/app/experimentos/${id}/campo/modelo?tipo=parcelas`} />
                <Dica>Colunas: parcela (obrigatória), bloco, tratamento_codigo, tratamento_descricao, testemunha (sim/não), area_util_m2, observacoes. Tratamentos novos são criados pelo código.</Dica>
              </CardBody>
            </Card>
          )}
          <Card>
            <CardHeader title="Tratamentos" description="Marque a testemunha para comparar os demais (% vs testemunha no ranking)." />
            <CardBody className="space-y-3">
              {ens.tratamentos.length === 0 && <p className="text-sm text-muted">Nenhum tratamento.</p>}
              {ens.tratamentos.map((t) =>
                podeEditar ? (
                  <ActionForm key={t.id} action={salvarTratamento} className="grid grid-cols-[72px_1fr] items-center gap-2 rounded-xl border border-border p-2">
                    <input type="hidden" name="id" value={t.id} />
                    <input type="hidden" name="experiment_id" value={id} />
                    <Input name="codigo" aria-label="Código" defaultValue={t.codigo ?? ""} className="h-9" maxLength={40} />
                    <Input name="descricao" aria-label="Descrição" defaultValue={t.descricao} className="h-9" maxLength={300} required />
                    <label className="col-span-2 flex items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-1.5">
                        <input type="checkbox" name="testemunha" defaultChecked={t.testemunha} className="accent-brand-700" /> Testemunha
                      </span>
                      <SubmitButton size="sm" variant="secondary">
                        Salvar
                      </SubmitButton>
                    </label>
                  </ActionForm>
                ) : (
                  <p key={t.id} className="text-sm">
                    {nomeTratamento(t)} {t.testemunha && <span className="text-xs text-muted">(testemunha)</span>}
                  </p>
                ),
              )}
            </CardBody>
          </Card>
        </div>
      </div>
    </>
  );
}
