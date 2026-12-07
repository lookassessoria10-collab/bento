import { z } from "zod";

/**
 * Esquema da extração de uma página do caderno de campo.
 * Enviado ao modelo como JSON Schema estrito (Structured Outputs): todos os campos são obrigatórios
 * e campos que podem faltar usam .nullable() — nunca .optional().
 * Valores das colunas vêm como texto (o que está escrito); a conversão/validação numérica é feita
 * depois, com as regras de cada coluna do estádio.
 */
export const valorExtraidoSchema = z.object({
  coluna: z.string().describe("Chave da coluna (ex.: altura_cm), exatamente como listada no contexto"),
  valor: z.string().nullable().describe("Texto escrito na célula; null se a célula estiver vazia ou ilegível"),
  confianca: z.number().describe("Confiança de 0 a 1 na leitura desta célula"),
});

export const linhaExtraidaSchema = z.object({
  parcela: z.string().nullable().describe("Código da parcela impresso/escrito na linha"),
  confianca_parcela: z.number().describe("Confiança de 0 a 1 na leitura do código da parcela"),
  valores: z.array(valorExtraidoSchema),
  ocorrencia: z.boolean().nullable().describe("Caixa [ ] de ocorrência marcada? null se ilegível"),
  observacao: z.string().nullable(),
  precisa_revisao: z.boolean().describe("true se algo na linha estiver rasurado, ambíguo ou fora do padrão"),
});

export const manejoExtraidoSchema = z.object({
  aplicar_defensivo: z.boolean().nullable(),
  reavaliar: z.boolean().nullable(),
  coletar_amostra: z.boolean().nullable(),
  comunicar_cliente: z.boolean().nullable(),
  produto: z.string().nullable(),
  dose: z.string().nullable(),
  justificativa: z.string().nullable(),
  observacoes: z.string().nullable(),
});

export const cabecalhoExtraidoSchema = z.object({
  experimento_codigo: z.string().nullable(),
  estadio_codigo: z.string().nullable(),
  pagina: z.number().int().nullable(),
  faixa_parcelas: z.string().nullable(),
  data: z.string().nullable().describe("Data da avaliação no formato AAAA-MM-DD, se escrita"),
  avaliador: z.string().nullable(),
});

export const fichaExtraidaSchema = z.object({
  cabecalho: cabecalhoExtraidoSchema,
  linhas: z.array(linhaExtraidaSchema),
  manejo: manejoExtraidoSchema,
  observacoes_gerais: z.string().nullable(),
});
export type FichaExtraida = z.infer<typeof fichaExtraidaSchema>;
export type LinhaExtraida = z.infer<typeof linhaExtraidaSchema>;

/** Validação pós-modelo: limita tamanhos e normaliza confianças para [0, 1]. */
export function normalizarFicha(raw: unknown): { ok: true; ficha: FichaExtraida } | { ok: false; erro: string } {
  const r = fichaExtraidaSchema.safeParse(raw);
  if (!r.success) return { ok: false, erro: "A resposta da leitura não segue o formato esperado." };
  const clamp = (n: number) => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0);
  const cut = (s: string | null, n: number) => (s === null ? null : s.slice(0, n));
  const f = r.data;
  return {
    ok: true,
    ficha: {
      cabecalho: { ...f.cabecalho, experimento_codigo: cut(f.cabecalho.experimento_codigo, 40), estadio_codigo: cut(f.cabecalho.estadio_codigo, 12), faixa_parcelas: cut(f.cabecalho.faixa_parcelas, 60), data: cut(f.cabecalho.data, 10), avaliador: cut(f.cabecalho.avaliador, 160) },
      linhas: f.linhas.slice(0, 60).map((l) => ({
        ...l,
        parcela: cut(l.parcela?.trim() ?? null, 20),
        confianca_parcela: clamp(l.confianca_parcela),
        observacao: cut(l.observacao, 300),
        valores: l.valores.slice(0, 8).map((v) => ({ coluna: v.coluna.slice(0, 40), valor: cut(v.valor, 200), confianca: clamp(v.confianca) })),
      })),
      manejo: { ...f.manejo, produto: cut(f.manejo.produto, 200), dose: cut(f.manejo.dose, 120), justificativa: cut(f.manejo.justificativa, 1000), observacoes: cut(f.manejo.observacoes, 1000) },
      observacoes_gerais: cut(f.observacoes_gerais, 1000),
    },
  };
}
