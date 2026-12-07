import { renderToBuffer } from "@react-pdf/renderer";
import { getContext } from "@/lib/auth";
import { carregarEnsaioCampo, todasParcelas } from "@/lib/data/campo";
import { faixasDeParcelas } from "@/lib/ocr/qr";
import { CadernoPdf, qrsDoCaderno } from "@/lib/pdf/caderno";
import { errorResponse, pdfResponse } from "@/lib/pdf/respond";

export const runtime = "nodejs";

/** GET ?estadio=<código>&porPagina=11 — caderno de campo imprimível do estádio (uma página por faixa de parcelas). */
export async function GET(req: Request, { params }: RouteContext<"/app/experimentos/[id]/campo/pdf/caderno">) {
  const { id } = await params;
  const ctx = await getContext();
  if (!ctx?.orgId) return errorResponse("Não autenticado.", 401);
  const ens = await carregarEnsaioCampo(ctx.supabase, ctx.orgId, id);
  if (!ens) return errorResponse("Experimento não encontrado ou sem acesso.", 404);
  if (!ens.cultura) return errorResponse("Defina a cultura do ensaio (em Editar experimento) para imprimir o caderno de campo.", 400);

  const sp = new URL(req.url).searchParams;
  const codigo = sp.get("estadio")?.trim() ?? "";
  const estadio = ens.estadios.find((e) => e.codigo.toLowerCase() === codigo.toLowerCase());
  if (!estadio) return errorResponse("Estádio inválido para a cultura do ensaio.", 400);
  const n = Number.parseInt(sp.get("porPagina") ?? "", 10);
  const porPagina = Number.isFinite(n) ? Math.min(Math.max(n, 1), 14) : 11;

  const parcelas = await todasParcelas(ctx.supabase, id);
  if (!parcelas.length) return errorResponse("Cadastre as parcelas antes de imprimir o caderno.", 400);
  const faixas = faixasDeParcelas(parcelas, porPagina);
  const qrs = await qrsDoCaderno(id, estadio.codigo, faixas);
  const buf = await renderToBuffer(CadernoPdf({ ens, estadio, faixas, qrs }));
  return pdfResponse(buf, `${ens.exp.codigo}-caderno-${estadio.codigo}.pdf`);
}
