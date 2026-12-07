import { renderToBuffer } from "@react-pdf/renderer";
import { getContext } from "@/lib/auth";
import { carregarEnsaioCampo, observacoesDoEnsaio } from "@/lib/data/campo";
import { qrDataUrl, urlDoEnsaio } from "@/lib/pdf/campo-shared";
import { SlidesPdf } from "@/lib/pdf/slides";
import { errorResponse, pdfResponse } from "@/lib/pdf/respond";

export const runtime = "nodejs";

/** GET — apresentação 16:9 com dados, pódio, ranking, gráficos e estatística do ensaio. */
export async function GET(_req: Request, { params }: RouteContext<"/app/experimentos/[id]/campo/pdf/slides">) {
  const { id } = await params;
  const ctx = await getContext();
  if (!ctx?.orgId) return errorResponse("Não autenticado.", 401);
  const ens = await carregarEnsaioCampo(ctx.supabase, ctx.orgId, id);
  if (!ens) return errorResponse("Experimento não encontrado ou sem acesso.", 404);
  const obs = await observacoesDoEnsaio(ctx.supabase, ens);
  const url = urlDoEnsaio(id);
  const qr = url ? await qrDataUrl(url, 400) : null;
  const buf = await renderToBuffer(SlidesPdf({ ens, obs, url, qr }));
  return pdfResponse(buf, `${ens.exp.codigo}-apresentacao.pdf`);
}
