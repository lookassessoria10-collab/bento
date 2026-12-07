import { renderToBuffer } from "@react-pdf/renderer";
import { getContext } from "@/lib/auth";
import { carregarEnsaioCampo, observacoesDoEnsaio } from "@/lib/data/campo";
import { BannerPdf, ehFormatoBanner } from "@/lib/pdf/banner";
import { qrDataUrl, urlDoEnsaio } from "@/lib/pdf/campo-shared";
import { errorResponse, pdfResponse } from "@/lib/pdf/respond";

export const runtime = "nodejs";

/** GET ?formato=90x120|80x120|A0 — banner de campo para impressão em grande formato (padrão 90x120). */
export async function GET(req: Request, { params }: RouteContext<"/app/experimentos/[id]/campo/pdf/banner">) {
  const { id } = await params;
  const ctx = await getContext();
  if (!ctx?.orgId) return errorResponse("Não autenticado.", 401);
  const pedido = new URL(req.url).searchParams.get("formato");
  if (pedido && !ehFormatoBanner(pedido)) return errorResponse("Formato inválido. Use 90x120, 80x120 ou A0.", 400);
  const formato = ehFormatoBanner(pedido) ? pedido : "90x120";
  const ens = await carregarEnsaioCampo(ctx.supabase, ctx.orgId, id);
  if (!ens) return errorResponse("Experimento não encontrado ou sem acesso.", 404);
  const obs = await observacoesDoEnsaio(ctx.supabase, ens);
  const url = urlDoEnsaio(id);
  const qr = url ? await qrDataUrl(url, 1000) : null;
  const buf = await renderToBuffer(BannerPdf({ ens, obs, formato, url, qr }));
  return pdfResponse(buf, `${ens.exp.codigo}-banner-${formato}.pdf`);
}
