import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Alert, PageHeader } from "@/components/ui";
import { lerColunas } from "@/lib/campo/colunas";
import { todasParcelas } from "@/lib/data/campo";
import { modoOcr } from "@/lib/ocr/extrair";
import { paginaCampo } from "../../../acesso";
import { Dica } from "../../../nav";
import { Escaner } from "./escaner";

export const metadata: Metadata = { title: "Escanear ficha de campo" };

export default async function EscanearPage({ params }: PageProps<"/app/experimentos/[id]/campo/visita/[recordId]/escanear">) {
  const { id, recordId } = await params;
  const { ctx, ens, podeLancar } = await paginaCampo(id);
  const { data: rec } = await ctx.supabase.from("visit_records").select("id, status, stage_templates(codigo, nome, colunas)").eq("id", recordId).eq("experiment_id", id).maybeSingle();
  if (!rec) notFound();
  const st = rec.stage_templates as unknown as { codigo: string; nome: string; colunas: unknown } | null;
  const colunas = lerColunas(st?.colunas);
  const plots = await todasParcelas(ctx.supabase, id);
  const modo = modoOcr();
  const aberta = ["rascunho", "preenchida", "devolvida"].includes(rec.status);
  const base = `/app/experimentos/${id}/campo`;

  return (
    <>
      <PageHeader
        title={`Escanear ficha · ${st?.codigo ?? ""}`}
        description={`${ens.exp.codigo} — ${st?.nome ?? "estádio não definido"}`}
        breadcrumbs={[
          { href: `/app/experimentos/${id}`, label: ens.exp.codigo },
          { href: base, label: "Campo" },
          { href: `${base}/visita/${recordId}`, label: st?.codigo ?? "Visita" },
          { label: "Escanear" },
        ]}
      />
      {!podeLancar || !aberta ? (
        <Alert tone="warning">{aberta ? "Você não tem permissão para lançar nesta visita." : "Ficha conferida ou finalizada: devolva a ficha para lançar novos dados."}</Alert>
      ) : !colunas.length ? (
        <Alert tone="warning">Esta visita não tem estádio com colunas definidas.</Alert>
      ) : (
        <div className="space-y-4">
          {!modo.disponivel && <Alert tone="danger" title="Leitura por foto indisponível">Configure OPENAI_API_KEY no servidor para ativar a leitura automática.</Alert>}
          {modo.simulado && (
            <Alert tone="warning" title="Ambiente sem chave do serviço de visão">
              A leitura será simulada (valores fictícios) para você testar o fluxo de conferência.
            </Alert>
          )}
          <Escaner recordId={recordId} colunas={colunas} parcelas={plots.map((p) => ({ id: p.id, codigo: p.codigo }))} />
          <Dica>Use o caderno impresso pelo Bento: o QR code de cada página diz ao sistema o ensaio, o estádio e a faixa de parcelas. Sem o QR, as parcelas são lidas do texto e ficam marcadas para conferência.</Dica>
        </div>
      )}
    </>
  );
}
