import { getContext } from "@/lib/auth";
import { CABECALHO_PARCELAS, cabecalhoAvaliacoes } from "@/lib/campo/planilha";
import { gerarXlsx } from "@/lib/campo/xlsx";
import { carregarEnsaioCampo, nomeTratamento, todasParcelas } from "@/lib/data/campo";
import { errorResponse } from "@/lib/pdf/respond";
import { toCsv } from "@/lib/text";

export const runtime = "nodejs";

/**
 * Modelos de planilha: ?tipo=parcelas | avaliacoes (&estadio=R1) &formato=xlsx|csv.
 * Já vêm preenchidos com as parcelas/tratamentos do ensaio quando existem — a equipe só completa os valores.
 */
export async function GET(req: Request, { params }: RouteContext<"/app/experimentos/[id]/campo/modelo">) {
  const { id } = await params;
  const ctx = await getContext();
  if (!ctx?.orgId) return errorResponse("Não autenticado.", 401);
  const url = new URL(req.url);
  const tipo = url.searchParams.get("tipo");
  const formato = url.searchParams.get("formato") === "csv" ? "csv" : "xlsx";
  const ens = await carregarEnsaioCampo(ctx.supabase, ctx.orgId, id);
  if (!ens) return errorResponse("Ensaio não encontrado ou sem acesso.", 404);
  const plots = await todasParcelas(ctx.supabase, id);
  const trat = new Map(ens.tratamentos.map((t) => [t.id, t]));

  let headers: { key: string; label: string }[];
  let rows: Record<string, unknown>[];
  let nome: string;
  if (tipo === "parcelas") {
    headers = CABECALHO_PARCELAS.map((h) => ({ key: h.key, label: h.label }));
    rows = plots.length
      ? plots.map((p) => {
          const t = p.treatment_id ? trat.get(p.treatment_id) : undefined;
          return { parcela: p.codigo, bloco: p.bloco, tratamento_codigo: t?.codigo ?? "", tratamento_descricao: t?.descricao ?? "", testemunha: t?.testemunha ? "sim" : "", area_util_m2: p.area_util_m2 ?? "" };
        })
      : [
          { parcela: "101", bloco: 1, tratamento_codigo: "T1", tratamento_descricao: "Testemunha", testemunha: "sim", area_util_m2: 12 },
          { parcela: "102", bloco: 1, tratamento_codigo: "T2", tratamento_descricao: "Produto A — 1,0 L/ha", testemunha: "", area_util_m2: 12 },
        ];
    nome = `${ens.exp.codigo}-modelo-parcelas`;
  } else if (tipo === "avaliacoes") {
    const codigo = url.searchParams.get("estadio") ?? "";
    const est = ens.estadios.find((e) => e.codigo === codigo);
    if (!est) return errorResponse("Estádio inválido para a cultura do ensaio.", 400);
    headers = [...cabecalhoAvaliacoes(est.colunas).slice(0, 1), { key: "tratamento", label: "tratamento (referência)" }, ...cabecalhoAvaliacoes(est.colunas).slice(1)];
    rows = plots.map((p) => {
      const t = p.treatment_id ? trat.get(p.treatment_id) : undefined;
      return { parcela: p.codigo, tratamento: t ? nomeTratamento(t) : "" };
    });
    nome = `${ens.exp.codigo}-modelo-avaliacoes-${est.codigo}`;
  } else {
    return errorResponse("Tipo de modelo inválido.", 400);
  }

  const headersResp = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" };
  if (formato === "csv") {
    return new Response(toCsv(headers, rows), { headers: { ...headersResp, "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${nome}.csv"` } });
  }
  const buf = await gerarXlsx("Modelo", headers, rows);
  return new Response(new Uint8Array(buf), {
    headers: { ...headersResp, "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${nome}.xlsx"` },
  });
}
