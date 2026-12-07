import { z } from "zod";

/** Conteúdo do QR code impresso em cada página do caderno de campo. */
export const qrPayloadSchema = z.object({
  experimento_id: z.uuid(),
  estadio_codigo: z.string().min(1).max(12),
  pagina: z.number().int().min(1).max(1000),
  faixa_parcelas: z.string().min(1).max(60),
});
export type QrPayload = z.infer<typeof qrPayloadSchema>;

const PREFIXO = "BENTO1:";

export function codificarQr(p: QrPayload): string {
  return PREFIXO + JSON.stringify(qrPayloadSchema.parse(p));
}

/** Lê o texto do QR; qualquer conteúdo fora do formato do Bento → null. */
export function decodificarQr(texto: string | null | undefined): QrPayload | null {
  if (!texto || !texto.startsWith(PREFIXO) || texto.length > 400) return null;
  try {
    const r = qrPayloadSchema.safeParse(JSON.parse(texto.slice(PREFIXO.length)));
    return r.success ? r.data : null;
  } catch {
    return null;
  }
}

/** Divide as parcelas em faixas (páginas) de N linhas — padrão 11, como no caderno impresso. */
export function faixasDeParcelas<T extends { codigo: string }>(parcelas: T[], porPagina = 11): { pagina: number; faixa: string; parcelas: T[] }[] {
  const out: { pagina: number; faixa: string; parcelas: T[] }[] = [];
  for (let i = 0; i < parcelas.length; i += porPagina) {
    const fatia = parcelas.slice(i, i + porPagina);
    out.push({ pagina: out.length + 1, faixa: `${fatia[0].codigo}–${fatia[fatia.length - 1].codigo}`, parcelas: fatia });
  }
  return out;
}
