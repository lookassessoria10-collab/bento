import { renderToBuffer } from "@react-pdf/renderer";
import { getContext } from "@/lib/auth";
import { lerFiltros } from "@/lib/campo/filtros";
import { carregarEnsaioCampo, observacoesDoEnsaio } from "@/lib/data/campo";
import { RelatorioEnsaioPdf } from "@/lib/pdf/relatorio-ensaio";
import { errorResponse, pdfResponse } from "@/lib/pdf/respond";

export const runtime = "nodejs";

/** GET ?estadio=&tratamento=&parcela=&de=&ate=&variavel= — relatório A4 do ensaio com os filtros da tela de resultados. */
export async function GET(req: Request, { params }: RouteContext<"/app/experimentos/[id]/campo/pdf/relatorio">) {
  const { id } = await params;
  const ctx = await getContext();
  if (!ctx?.orgId) return errorResponse("Não autenticado.", 401);
  const ens = await carregarEnsaioCampo(ctx.supabase, ctx.orgId, id);
  if (!ens) return errorResponse("Experimento não encontrado ou sem acesso.", 404);
  const filtros = lerFiltros(new URL(req.url).searchParams);
  const obs = await observacoesDoEnsaio(ctx.supabase, ens);
  const buf = await renderToBuffer(
    RelatorioEnsaioPdf({
      ens,
      obs,
      filtros,
      meta: {
        titulo: `Relatório ${ens.exp.codigo}`,
        identificador: `Relatório do ensaio de campo ${ens.exp.codigo}`,
        geradoPor: ctx.nome,
        geradoEm: new Date().toISOString(),
        rascunho: false,
        demo: ens.exp.is_demo,
        assinatura: ctx.settings?.assinatura,
      },
    }),
  );
  return pdfResponse(buf, `${ens.exp.codigo}-relatorio-campo.pdf`);
}
