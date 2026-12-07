import { z } from "zod";
import { validarValor, type Coluna, type Valores } from "./colunas";

/**
 * Modelos e leitura de planilhas de campo (independente do formato: o arquivo .xlsx/.csv é lido
 * no navegador e chega aqui como linhas com cabeçalho). Toda linha é validada com Zod e os erros
 * voltam por linha/campo para a prévia antes da gravação.
 */

export const LIMITE_LINHAS = 5000;

export type ErroLinha = { linha: number; campo: string; mensagem: string };

/** Normaliza cabeçalho: minúsculas, sem acento, espaços → _ (aceita “Tratamento (código)” etc.). */
export function normalizarCabecalho(h: string): string {
  return h
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\(.*?\)/g, "")
    .trim()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

const SINONIMOS: Record<string, string> = {
  parcela_codigo: "parcela",
  codigo_parcela: "parcela",
  plot: "parcela",
  repeticao: "bloco",
  rep: "bloco",
  tratamento: "tratamento_codigo",
  trat: "tratamento_codigo",
  codigo_tratamento: "tratamento_codigo",
  descricao: "tratamento_descricao",
  descricao_tratamento: "tratamento_descricao",
  area_util: "area_util_m2",
  area: "area_util_m2",
  observacao: "observacoes",
  obs: "observacoes",
  ocorrencia_sim_nao: "ocorrencia",
};

function canon(h: string, extras: Record<string, string> = {}): string {
  const n = normalizarCabecalho(h);
  return extras[n] ?? SINONIMOS[n] ?? n;
}

function texto(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v).trim();
}

const simNao = (v: string) => /^(s|sim|x|1|true|verdadeiro|y|yes)$/i.test(v.trim());

// --- Parcelas + tratamentos -------------------------------------------------------------------------
export const CABECALHO_PARCELAS = [
  { key: "parcela", label: "parcela", exemplo: "101", obrigatorio: true },
  { key: "bloco", label: "bloco", exemplo: "1", obrigatorio: false },
  { key: "tratamento_codigo", label: "tratamento_codigo", exemplo: "T1", obrigatorio: false },
  { key: "tratamento_descricao", label: "tratamento_descricao", exemplo: "Testemunha sem aplicação", obrigatorio: false },
  { key: "testemunha", label: "testemunha", exemplo: "sim", obrigatorio: false },
  { key: "area_util_m2", label: "area_util_m2", exemplo: "12", obrigatorio: false },
  { key: "observacoes", label: "observacoes", exemplo: "", obrigatorio: false },
] as const;

export const parcelaLinhaSchema = z.object({
  parcela: z.string().regex(/^[A-Za-z0-9._/-]{1,20}$/, "Código de parcela: até 20 letras/números, sem espaços."),
  bloco: z.number().int("Bloco deve ser inteiro.").min(0).max(1000).nullable(),
  tratamento_codigo: z.string().max(40, "Código do tratamento: até 40 caracteres.").nullable(),
  tratamento_descricao: z.string().max(300).nullable(),
  testemunha: z.boolean(),
  area_util_m2: z.number().positive("Área útil deve ser maior que zero.").max(100000).nullable(),
  observacoes: z.string().max(500).nullable(),
});
export type ParcelaLinha = z.infer<typeof parcelaLinhaSchema>;

function numOuNulo(v: string): number | null | typeof Number.NaN {
  if (!v) return null;
  const n = Number(v.replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : Number.NaN;
}

export function lerParcelas(rows: Record<string, unknown>[]): { linhas: ParcelaLinha[]; erros: ErroLinha[]; tratamentos: { codigo: string; descricao: string; testemunha: boolean }[] } {
  const erros: ErroLinha[] = [];
  const linhas: ParcelaLinha[] = [];
  if (rows.length > LIMITE_LINHAS) return { linhas, erros: [{ linha: 0, campo: "arquivo", mensagem: `No máximo ${LIMITE_LINHAS} linhas por arquivo.` }], tratamentos: [] };
  const vistos = new Map<string, number>();
  const trats = new Map<string, { codigo: string; descricao: string; testemunha: boolean; linha: number }>();
  rows.forEach((raw, i) => {
    const linha = i + 2; // linha 1 = cabeçalho
    const r: Record<string, string> = {};
    for (const [k, v] of Object.entries(raw)) r[canon(k)] = texto(v);
    if (Object.values(r).every((v) => !v)) return; // linha em branco
    const bloco = numOuNulo(r.bloco ?? "");
    const area = numOuNulo(r.area_util_m2 ?? "");
    const cand = {
      parcela: r.parcela ?? "",
      bloco: Number.isNaN(bloco) ? Number.NaN : bloco,
      tratamento_codigo: r.tratamento_codigo || null,
      tratamento_descricao: r.tratamento_descricao || null,
      testemunha: simNao(r.testemunha ?? ""),
      area_util_m2: Number.isNaN(area) ? Number.NaN : area,
      observacoes: r.observacoes || null,
    };
    const p = parcelaLinhaSchema.safeParse(cand);
    if (!p.success) {
      for (const iss of p.error.issues) {
        const campo = String(iss.path[0] ?? "linha");
        const msg = iss.code === "invalid_type" && cand[campo as keyof typeof cand] !== null ? `Valor inválido em “${campo}”.` : iss.message;
        erros.push({ linha, campo, mensagem: campo === "parcela" && !cand.parcela ? "Informe o código da parcela." : msg });
      }
      return;
    }
    const prev = vistos.get(p.data.parcela);
    if (prev) {
      erros.push({ linha, campo: "parcela", mensagem: `Parcela ${p.data.parcela} repetida (já aparece na linha ${prev}).` });
      return;
    }
    vistos.set(p.data.parcela, linha);
    if (p.data.tratamento_codigo) {
      const t = trats.get(p.data.tratamento_codigo);
      const desc = p.data.tratamento_descricao ?? "";
      if (!t) trats.set(p.data.tratamento_codigo, { codigo: p.data.tratamento_codigo, descricao: desc, testemunha: p.data.testemunha, linha });
      else {
        if (desc && t.descricao && desc !== t.descricao)
          erros.push({ linha, campo: "tratamento_descricao", mensagem: `Tratamento ${t.codigo} com descrição diferente da linha ${t.linha}.` });
        if (desc && !t.descricao) t.descricao = desc;
        if (p.data.testemunha) t.testemunha = true;
      }
    }
    linhas.push(p.data);
  });
  return {
    linhas,
    erros,
    tratamentos: [...trats.values()].map((t) => ({ codigo: t.codigo, descricao: t.descricao || t.codigo, testemunha: t.testemunha })),
  };
}

// --- Avaliações de uma visita -----------------------------------------------------------------------
export function cabecalhoAvaliacoes(colunas: Coluna[]): { key: string; label: string }[] {
  return [
    { key: "parcela", label: "parcela" },
    ...colunas.map((c) => ({ key: c.key, label: c.key })),
    { key: "ocorrencia", label: "ocorrencia" },
    { key: "ocorrencia_descricao", label: "ocorrencia_descricao" },
    { key: "observacao", label: "observacao" },
  ];
}

export type AvaliacaoLinha = { parcela: string; valores: Valores; ocorrencia: boolean; ocorrencia_descricao: string | null; observacao: string | null };

export function lerAvaliacoes(
  rows: Record<string, unknown>[],
  colunas: Coluna[],
  parcelasExistentes: Iterable<string>,
): { linhas: AvaliacaoLinha[]; erros: ErroLinha[] } {
  const erros: ErroLinha[] = [];
  const linhas: AvaliacaoLinha[] = [];
  if (rows.length > LIMITE_LINHAS) return { linhas, erros: [{ linha: 0, campo: "arquivo", mensagem: `No máximo ${LIMITE_LINHAS} linhas por arquivo.` }] };
  const existentes = new Set(parcelasExistentes);
  // aceita o rótulo da coluna (“Altura (cm)”) além da chave (altura_cm)
  const extras: Record<string, string> = {};
  for (const c of colunas) extras[normalizarCabecalho(c.label)] = c.key;
  const vistos = new Map<string, number>();
  const conhecidas = new Set(["parcela", "ocorrencia", "ocorrencia_descricao", "observacao", "observacoes", "bloco", "tratamento_codigo", "tratamento_descricao", ...colunas.map((c) => c.key)]);
  rows.forEach((raw, i) => {
    const linha = i + 2;
    const r: Record<string, string> = {};
    for (const [k, v] of Object.entries(raw)) r[canon(k, extras)] = texto(v);
    if (Object.values(r).every((v) => !v)) return;
    const parcela = r.parcela ?? "";
    if (!parcela) return void erros.push({ linha, campo: "parcela", mensagem: "Informe o código da parcela." });
    if (!existentes.has(parcela)) return void erros.push({ linha, campo: "parcela", mensagem: `Parcela ${parcela} não está cadastrada neste ensaio.` });
    const prev = vistos.get(parcela);
    if (prev) return void erros.push({ linha, campo: "parcela", mensagem: `Parcela ${parcela} repetida (linha ${prev}).` });
    vistos.set(parcela, linha);
    const valores: Valores = {};
    let ok = true;
    for (const c of colunas) {
      const v = validarValor(c, r[c.key]);
      if (v.ok) valores[c.key] = v.valor;
      else {
        ok = false;
        erros.push({ linha, campo: c.key, mensagem: v.erro });
      }
    }
    for (const k of Object.keys(r)) {
      if (!conhecidas.has(k) && r[k]) {
        ok = false;
        erros.push({ linha, campo: k, mensagem: `Coluna “${k}” não pertence a este estádio.` });
      }
    }
    const obs = r.observacao || r.observacoes || null;
    const ocDesc = r.ocorrencia_descricao || null;
    if (obs && obs.length > 300) {
      ok = false;
      erros.push({ linha, campo: "observacao", mensagem: "Observação: no máximo 300 caracteres." });
    }
    if (ocDesc && ocDesc.length > 300) {
      ok = false;
      erros.push({ linha, campo: "ocorrencia_descricao", mensagem: "Descrição da ocorrência: no máximo 300 caracteres." });
    }
    if (ok) linhas.push({ parcela, valores, ocorrencia: simNao(r.ocorrencia ?? "") || !!ocDesc, ocorrencia_descricao: ocDesc, observacao: obs });
  });
  return { linhas, erros };
}

// --- Exportação consolidada -------------------------------------------------------------------------
export type LinhaExport = {
  ensaio: string;
  cultura: string;
  parcela: string;
  bloco: number | null;
  tratamento: string;
  estadio: string;
  data: string;
  dae: number | null;
  origem: string;
  ocorrencia: boolean;
  valores: Valores;
  observacao: string | null;
};

/** Achata as linhas para CSV/XLSX: colunas fixas + união das variáveis (na ordem em que aparecem). */
export function tabelaConsolidada(linhas: LinhaExport[], rotulos: Record<string, string> = {}): { headers: { key: string; label: string }[]; rows: Record<string, unknown>[] } {
  const vars: string[] = [];
  for (const l of linhas) for (const k of Object.keys(l.valores)) if (!vars.includes(k)) vars.push(k);
  const headers = [
    { key: "ensaio", label: "Ensaio" },
    { key: "cultura", label: "Cultura" },
    { key: "parcela", label: "Parcela" },
    { key: "bloco", label: "Bloco" },
    { key: "tratamento", label: "Tratamento" },
    { key: "estadio", label: "Estádio" },
    { key: "data", label: "Data" },
    { key: "dae", label: "DAE" },
    ...vars.map((k) => ({ key: `v:${k}`, label: rotulos[k] ?? k })),
    { key: "ocorrencia", label: "Ocorrência" },
    { key: "observacao", label: "Observação" },
    { key: "origem", label: "Origem" },
  ];
  const rows = linhas.map((l) => {
    const r: Record<string, unknown> = { ...l, ocorrencia: l.ocorrencia ? "sim" : "" };
    for (const k of vars) r[`v:${k}`] = l.valores[k] ?? "";
    return r;
  });
  return { headers, rows };
}
