import { getContext } from "@/lib/auth";
import { lerFiltros, paraFiltroObs } from "@/lib/campo/filtros";
import { tabelaConsolidada, type LinhaExport } from "@/lib/campo/planilha";
import { gerarXlsx } from "@/lib/campo/xlsx";
import { carregarEnsaioCampo, observacoesDoEnsaio } from "@/lib/data/campo";
import { filtrarObservacoes } from "@/lib/estatistica";
import { errorResponse } from "@/lib/pdf/respond";
import { toCsv } from "@/lib/text";

export const runtime = "nodejs";

const ORIGEM: Record<string, string> = { manual: "digitação", planilha: "planilha", foto_ocr: "foto (conferida)" };

/** Exportação consolidada de todas as avaliações do ensaio, respeitando os mesmos filtros da tela de resultados. */
export async function GET(req: Request, { params }: RouteContext<"/app/experimentos/[id]/campo/exportar">) {
  const { id } = await params;
  const ctx = await getContext();
  if (!ctx?.orgId) return errorResponse("Não autenticado.", 401);
  const url = new URL(req.url);
  const formato = url.searchParams.get("formato") === "csv" ? "csv" : "xlsx";
  const ens = await carregarEnsaioCampo(ctx.supabase, ctx.orgId, id);
  if (!ens) return errorResponse("Ensaio não encontrado ou sem acesso.", 404);
  const obs = filtrarObservacoes(await observacoesDoEnsaio(ctx.supabase, ens), paraFiltroObs(lerFiltros(url.searchParams)));
  const ordemEst = new Map(ens.estadios.map((e) => [e.codigo, e.ordem]));
  obs.sort((a, b) => (ordemEst.get(a.estadio ?? "") ?? 99) - (ordemEst.get(b.estadio ?? "") ?? 99) || (a.data ?? "").localeCompare(b.data ?? "") || a.parcela.localeCompare(b.parcela, "pt-BR", { numeric: true }));
  const linhas: LinhaExport[] = obs.map((o) => ({
    ensaio: ens.exp.codigo,
    cultura: ens.cultura?.nome ?? "",
    parcela: o.parcela,
    bloco: o.bloco,
    tratamento: o.tratamento ?? "",
    estadio: o.estadio ?? "",
    data: o.data ?? "",
    dae: o.dae,
    origem: ORIGEM[o.origem] ?? o.origem,
    ocorrencia: !!o.ocorrencia,
    valores: o.valores,
    observacao: o.observacao,
  }));
  const rotulos: Record<string, string> = {};
  for (const e of ens.estadios) for (const c of e.colunas) rotulos[c.key] ??= c.label;
  const { headers, rows } = tabelaConsolidada(linhas, rotulos);
  const nome = `${ens.exp.codigo}-avaliacoes`;
  const base = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" };
  if (formato === "csv") {
    return new Response(toCsv(headers, rows), { headers: { ...base, "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${nome}.csv"` } });
  }
  const buf = await gerarXlsx("Avaliações", headers, rows);
  return new Response(new Uint8Array(buf), {
    headers: { ...base, "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${nome}.xlsx"` },
  });
}
