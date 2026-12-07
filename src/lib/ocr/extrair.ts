import "server-only";
import { createHash } from "node:crypto";
import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import type { Coluna } from "@/lib/campo/colunas";
import { fichaExtraidaSchema, normalizarFicha, type FichaExtraida } from "./schema";

/**
 * Leitura de fotos do caderno de campo com visão computacional (OpenAI Responses API + Structured Outputs).
 * Só roda no servidor: a chave nunca vai para o navegador nem para os logs.
 * Sem OPENAI_API_KEY (fora de produção) — ou com OCR_SIMULADO=1 — devolve uma leitura simulada determinística,
 * marcada como simulada, para desenvolvimento e testes.
 */

export const MODELO_PADRAO = "gpt-6.1-terra";

export type ContextoFicha = {
  experimento_codigo: string;
  estadio: { codigo: string; nome: string };
  colunas: Coluna[];
  /** parcelas esperadas na página (da faixa do QR), na ordem impressa */
  parcelas: string[];
  pagina: number | null;
  faixa: string | null;
};

export type ResultadoExtracao =
  | { ok: true; ficha: FichaExtraida; modelo: string; simulado: boolean }
  | { ok: false; codigo: "config" | "recusa" | "incompleto" | "invalido" | "api" | "limite"; erro: string };

export function modoOcr(): { simulado: boolean; modelo: string; disponivel: boolean } {
  const modelo = process.env.OPENAI_VISION_MODEL?.trim() || MODELO_PADRAO;
  const forcarSimulado = process.env.OCR_SIMULADO === "1";
  const temChave = !!process.env.OPENAI_API_KEY?.trim();
  if (forcarSimulado || (!temChave && process.env.NODE_ENV !== "production")) return { simulado: true, modelo: "simulado", disponivel: true };
  return { simulado: false, modelo, disponivel: temChave };
}

const INSTRUCOES = `Você lê fotos de páginas de um caderno de campo de ensaios agrícolas impresso pelo Bento.
Cada página tem: cabeçalho (ensaio, estádio, página, faixa de parcelas, data, avaliador), uma tabela com uma linha por parcela
(código da parcela impresso, 4 colunas de avaliação manuscritas, caixa [ ] de ocorrência e observação) e um bloco de decisão de manejo
com 4 caixas [ ] (aplicar defensivo, reavaliar, coletar amostra, comunicar cliente) e campos de texto.
Regras:
- Transcreva exatamente o que está escrito; não invente nem complete valores. Célula vazia, riscada ou ilegível → valor null.
- Use as chaves de coluna informadas no contexto, na mesma ordem, para todas as linhas.
- Números: mantenha a vírgula ou ponto como escrito.
- confianca: 0 a 1 por célula; abaixo de 0.8 quando houver dúvida, rasura ou letra ambígua.
- precisa_revisao = true se a linha tiver rasura, valor fora do lugar, ou parcela não legível.
- Caixas: marcada (X, ✓, preenchida) → true; vazia → false; ilegível → null.
- Ignore os quatro marcadores de canto e o QR code.`;

function contextoTexto(c: ContextoFicha): string {
  const cols = c.colunas.map((col) => `${col.key} = ${col.label}${col.tipo === "escala" ? ` (escala ${col.min}–${col.max})` : col.tipo === "numero" && col.unidade ? ` (${col.unidade})` : ""}`);
  return [
    `Ensaio: ${c.experimento_codigo}`,
    `Estádio: ${c.estadio.codigo} — ${c.estadio.nome}`,
    c.pagina ? `Página: ${c.pagina}` : null,
    c.faixa ? `Faixa de parcelas: ${c.faixa}` : null,
    `Colunas (chave = rótulo): ${cols.join("; ")}`,
    c.parcelas.length ? `Parcelas impressas nesta página, em ordem: ${c.parcelas.join(", ")}` : null,
  ]
    .filter(Boolean)
    .join("\n");
}

export async function extrairFicha(imagem: { base64: string; mime: string }, contexto: ContextoFicha): Promise<ResultadoExtracao> {
  const modo = modoOcr();
  if (modo.simulado) return { ok: true, ficha: fichaSimulada(contexto), modelo: "simulado", simulado: true };
  if (!modo.disponivel) return { ok: false, codigo: "config", erro: "Leitura por foto indisponível: configure OPENAI_API_KEY no servidor." };

  const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, timeout: 90_000, maxRetries: 2 });
  try {
    const resp = await client.responses.parse({
      model: modo.modelo,
      instructions: INSTRUCOES,
      input: [
        {
          role: "user",
          content: [
            { type: "input_text", text: contextoTexto(contexto) },
            { type: "input_image", image_url: `data:${imagem.mime};base64,${imagem.base64}`, detail: "high" },
          ],
        },
      ],
      text: { format: zodTextFormat(fichaExtraidaSchema, "ficha_campo") },
      store: false,
    });

    if (resp.status === "incomplete") {
      const motivo = resp.incomplete_details?.reason;
      return {
        ok: false,
        codigo: "incompleto",
        erro: motivo === "max_output_tokens" ? "A leitura foi interrompida (resposta longa demais). Fotografe meia página por vez." : "A leitura não foi concluída. Tente novamente.",
      };
    }
    for (const item of resp.output ?? []) {
      if (item.type === "message") {
        for (const part of item.content) {
          if (part.type === "refusal") return { ok: false, codigo: "recusa", erro: "O serviço de leitura recusou esta imagem. Confira se a foto é da ficha de campo." };
        }
      }
    }
    const norm = normalizarFicha(resp.output_parsed);
    if (!norm.ok) return { ok: false, codigo: "invalido", erro: norm.erro };
    return { ok: true, ficha: norm.ficha, modelo: modo.modelo, simulado: false };
  } catch (e) {
    if (e instanceof OpenAI.APIError) {
      if (e.status === 429) return { ok: false, codigo: "limite", erro: "Limite de uso do serviço de leitura atingido. Aguarde alguns minutos." };
      if (e.status === 401 || e.status === 403) return { ok: false, codigo: "config", erro: "Chave do serviço de leitura inválida ou sem permissão." };
      if (e.status === 400) return { ok: false, codigo: "invalido", erro: "A imagem não pôde ser processada. Envie JPG/PNG/WebP nítido." };
      return { ok: false, codigo: "api", erro: "Serviço de leitura indisponível no momento. Tente novamente." };
    }
    if (e instanceof Error && /timeout/i.test(e.message)) return { ok: false, codigo: "api", erro: "A leitura demorou demais. Tente novamente com uma foto menor." };
    return { ok: false, codigo: "api", erro: "Falha inesperada na leitura da foto." };
  }
}

// --- Leitura simulada (determinística) ---------------------------------------------------------------
function prng(seed: string) {
  let h = createHash("sha256").update(seed).digest().readUInt32LE(0) || 1;
  return () => {
    h ^= h << 13;
    h ^= h >>> 17;
    h ^= h << 5;
    return ((h >>> 0) % 1_000_000) / 1_000_000;
  };
}

/**
 * Mesma entrada → mesma saída. Para exercitar a conferência: a 3ª linha tem uma célula com confiança baixa,
 * a 5ª tem uma célula vazia e, com 7+ parcelas, a 7ª vem com código de parcela inexistente.
 */
export function fichaSimulada(c: ContextoFicha): FichaExtraida {
  const rnd = prng(`${c.experimento_codigo}|${c.estadio.codigo}|${c.parcelas.join(",")}`);
  const linhas = c.parcelas.map((parcela, i) => {
    const valores = c.colunas.map((col, j) => {
      let valor: string | null;
      if (col.tipo === "texto") valor = i % 4 === 0 ? "ok" : null;
      else if (col.tipo === "escala") valor = String(col.min + Math.floor(rnd() * (col.max - col.min + 1)));
      else {
        const lo = col.min ?? 0;
        const hi = Math.min(col.max ?? 100, lo + 100);
        const casas = Math.min(col.casas ?? 1, 2);
        valor = (lo + rnd() * (hi - lo) * 0.6 + (hi - lo) * 0.2).toFixed(casas).replace(".", ",");
      }
      let confianca = 0.86 + rnd() * 0.13;
      if (i === 2 && j === 0) confianca = 0.62;
      if (i === 4 && j === 1) valor = null;
      return { coluna: col.key, valor, confianca: Math.round(confianca * 100) / 100 };
    });
    return {
      parcela: i === 6 ? `${parcela}9` : parcela,
      confianca_parcela: i === 6 ? 0.7 : 0.97,
      valores,
      ocorrencia: i % 5 === 3,
      observacao: i % 5 === 3 ? "mancha foliar" : null,
      precisa_revisao: i === 2,
    };
  });
  return {
    cabecalho: { experimento_codigo: c.experimento_codigo, estadio_codigo: c.estadio.codigo, pagina: c.pagina, faixa_parcelas: c.faixa, data: null, avaliador: null },
    linhas,
    manejo: { aplicar_defensivo: false, reavaliar: true, coletar_amostra: false, comunicar_cliente: false, produto: null, dose: null, justificativa: "Leitura simulada — sem chave do serviço de visão.", observacoes: null },
    observacoes_gerais: "LEITURA SIMULADA (ambiente sem OPENAI_API_KEY).",
  };
}
