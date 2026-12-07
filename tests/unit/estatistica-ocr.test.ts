import { describe, expect, it } from "vitest";
import type { Coluna } from "@/lib/campo/colunas";
import {
  AnovaStrategy,
  DescritivaStrategy,
  betaIncompleta,
  cv,
  descritiva,
  desvioPadrao,
  filtrarObservacoes,
  lerCriterios,
  media,
  mediana,
  pValorF,
  podio,
  produtividade,
  rankingTratamentos,
  valorDaVariavel,
  type Observacao,
} from "@/lib/estatistica";
import { codificarQr, decodificarQr, faixasDeParcelas } from "@/lib/ocr/qr";
import { confiancaMedia, LIMIAR_CONFIANCA, precisaAtencao, prepararRevisao, valoresRevisados } from "@/lib/ocr/revisao";
import { fichaExtraidaSchema, normalizarFicha, type FichaExtraida } from "@/lib/ocr/schema";

describe("estatística descritiva", () => {
  const xs = [10, 12, 14, 16, 18];
  it("média, mediana, desvio-padrão amostral e CV%", () => {
    expect(media(xs)).toBe(14);
    expect(mediana(xs)).toBe(14);
    expect(mediana([1, 2, 3, 4])).toBe(2.5);
    expect(desvioPadrao(xs)).toBeCloseTo(3.1623, 4);
    expect(cv(xs)).toBeCloseTo(22.587, 2);
  });
  it("ignora ausentes e conta quantos foram", () => {
    const d = descritiva([10, null, 20, undefined, Number.NaN, 30]);
    expect(d.n).toBe(3);
    expect(d.ausentes).toBe(3);
    expect(d.min).toBe(10);
    expect(d.max).toBe(30);
    expect(d.dp).toBe(10);
    expect(d.cv).toBe(50);
    expect(d.media).toBe(20);
  });
  it("casos degenerados não quebram", () => {
    expect(media([])).toBeNull();
    expect(desvioPadrao([5])).toBeNull();
    expect(cv([0, 0, 0])).toBeNull();
    expect(descritiva([]).n).toBe(0);
  });
});

describe("produtividade corrigida para 13% de umidade", () => {
  it("kg/ha e sc/ha", () => {
    // 5 kg em 10 m² a 13% → 5.000 kg/ha → 83,33 sc/ha
    const p = produtividade({ peso_kg: 5, umidade_pct: 13, area_m2: 10 })!;
    expect(p.kg_ha).toBeCloseTo(5000, 6);
    expect(p.sc_ha).toBeCloseTo(83.333, 3);
    // 5 kg a 18% → 5 × 82 / 87 = 4,7126 kg → 4.712,6 kg/ha
    const u = produtividade({ peso_kg: 5, umidade_pct: 18, area_m2: 10 })!;
    expect(u.peso_corrigido_kg).toBeCloseTo(4.7126, 4);
    expect(u.kg_ha).toBeCloseTo(4712.64, 1);
    expect(u.umidade_corrigida).toBe(true);
  });
  it("sem umidade não corrige; sem peso ou área devolve nulo", () => {
    expect(produtividade({ peso_kg: 5, umidade_pct: null, area_m2: 10 })?.umidade_corrigida).toBe(false);
    expect(produtividade({ peso_kg: null, area_m2: 10 })).toBeNull();
    expect(produtividade({ peso_kg: 5, area_m2: 0 })).toBeNull();
  });
  it("variável derivada usa a área útil quando a área colhida não foi anotada", () => {
    const o: Observacao = { plot_id: "p", parcela: "101", bloco: 1, tratamento_id: "t", tratamento: "T1", estadio: "R8", data: null, valores: { peso_parcela_kg: 5, umidade_pct: 13 }, area_util_m2: 10 };
    expect(valorDaVariavel(o, "produtividade_kg_ha")).toBeCloseTo(5000, 6);
    expect(valorDaVariavel(o, "peso_parcela_kg")).toBe(5);
    expect(valorDaVariavel(o, "inexistente")).toBeNull();
  });
});

// DBC: 3 tratamentos × 4 blocos, com efeito claro de tratamento
const obs = (() => {
  const efeito: Record<string, number> = { t1: 50, t2: 58, t3: 63 };
  const blocos = [0, 1, -1, 0.5];
  const out: Observacao[] = [];
  for (const [t, base] of Object.entries(efeito))
    blocos.forEach((b, i) =>
      out.push({
        plot_id: `${t}-${i}`,
        parcela: `${i + 1}0${t.slice(1)}`,
        bloco: i + 1,
        tratamento_id: t,
        tratamento: t.toUpperCase(),
        testemunha: t === "t1",
        estadio: "R8",
        data: `2027-02-1${i}`,
        valores: { sc: base + b + (i % 2 ? 0.3 : -0.3), desfolha: 20 - (base - 50) },
      }),
    );
  return out;
})();

describe("ranking e pódio", () => {
  it("ordena pelo 1º critério no sentido escolhido e compara com a testemunha", () => {
    const r = rankingTratamentos(obs, [{ variavel: "sc", estadio: null, sentido: "maior", rotulo: null }]);
    expect(r.map((l) => l.tratamento_id)).toEqual(["t3", "t2", "t1"]);
    expect(r.map((l) => l.posicao)).toEqual([1, 2, 3]);
    expect(r[0].vs_testemunha_pct).toBeCloseTo(((63.125 - 50.125) / 50.125) * 100, 1);
    expect(r[2].testemunha).toBe(true);
    expect(r[2].vs_testemunha_pct).toBeNull(); // a própria testemunha não se compara consigo
    expect(podio(r)).toHaveLength(3);
  });
  it("“menor é melhor” inverte a ordem; critério por estádio filtra as observações", () => {
    const r = rankingTratamentos(obs, [{ variavel: "desfolha", estadio: "R8", sentido: "menor", rotulo: null }]);
    expect(r[0].tratamento_id).toBe("t3");
    const vazio = rankingTratamentos(obs, [{ variavel: "sc", estadio: "R1", sentido: "maior", rotulo: null }]);
    expect(podio(vazio)).toHaveLength(0);
  });
  it("empate total divide a posição (ranking 1-1-3)", () => {
    const empate = obs.map((o) => ({ ...o, valores: { v: o.tratamento_id === "t1" ? 1 : 5 } }));
    const r = rankingTratamentos(empate, [{ variavel: "v", estadio: null, sentido: "maior", rotulo: null }]);
    expect(r.map((l) => l.posicao)).toEqual([1, 1, 3]);
  });
  it("critérios inválidos voltam ao padrão (produtividade sc/ha)", () => {
    expect(lerCriterios(null)[0].variavel).toBe("produtividade_sc_ha");
    expect(lerCriterios([{ variavel: "x", sentido: "lateral" }])[0].variavel).toBe("produtividade_sc_ha");
    expect(lerCriterios("lixo")[0].variavel).toBe("produtividade_sc_ha");
    expect(lerCriterios([{ variavel: "altura_cm", estadio: "R1", sentido: "menor", rotulo: null }])[0]).toMatchObject({ variavel: "altura_cm", sentido: "menor" });
  });
  it("filtro cruzado por tratamento, estádio, parcela e período", () => {
    expect(filtrarObservacoes(obs, { tratamentos: ["t2"] })).toHaveLength(4);
    expect(filtrarObservacoes(obs, { estadios: ["R1"] })).toHaveLength(0);
    expect(filtrarObservacoes(obs, { parcelas: ["t1-0", "t3-3"] })).toHaveLength(2);
    expect(filtrarObservacoes(obs, { de: "2027-02-12" })).toHaveLength(6);
  });
});

describe("estratégias estatísticas", () => {
  it("descritiva por tratamento", () => {
    const r = DescritivaStrategy.aplicar({ variavel: "sc", observacoes: obs });
    expect(r).toHaveLength(3);
    expect(r.find((g) => g.tratamento_id === "t2")?.estatisticas.n).toBe(4);
  });
  it("ANOVA em DBC detecta efeito de tratamento (p < 0,05)", () => {
    const r = AnovaStrategy.aplicar({ variavel: "sc", observacoes: obs });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.delineamento).toBe("DBC");
    const trat = r.fontes.find((f) => /trat/i.test(f.fonte))!;
    expect(trat.gl).toBe(2);
    expect(trat.p!).toBeLessThan(0.05);
    expect(r.fontes.find((f) => /bloco/i.test(f.fonte))?.gl).toBe(3);
  });
  it("sem repetição suficiente, recusa com motivo", () => {
    const r = AnovaStrategy.aplicar({ variavel: "sc", observacoes: obs.filter((o) => o.bloco === 1) });
    expect(r.ok).toBe(false);
  });
  it("p-valor de F confere com valores tabelados", () => {
    // d1 = 2 tem forma fechada: P(F > f) = (1 + 2f/d2)^(−d2/2)
    for (const [f, d2] of [[4.26, 9], [1.5, 12], [8.02, 9]] as const) expect(pValorF(f, 2, d2)).toBeCloseTo((1 + (2 * f) / d2) ** (-d2 / 2), 6);
    expect(pValorF(3.49, 3, 12)).toBeCloseTo(0.05, 3); // F crítico 5% (3, 12)
    expect(pValorF(2.87, 4, 20)).toBeCloseTo(0.05, 2); // F crítico 5% (4, 20) = 2,866
    expect(pValorF(5.95, 3, 12)).toBeCloseTo(0.01, 3); // F crítico 1% (3, 12)
    expect(pValorF(0, 2, 9)).toBeCloseTo(1, 6);
    expect(betaIncompleta(0.5, 2, 2)).toBeCloseTo(0.5, 6);
  });
});

describe("OCR: QR do caderno", () => {
  const payload = { experimento_id: "11111111-1111-4111-8111-111111111111", estadio_codigo: "R3", pagina: 2, faixa_parcelas: "112-122" };
  it("codifica e decodifica com prefixo BENTO1", () => {
    const t = codificarQr(payload);
    expect(t.startsWith("BENTO1:")).toBe(true);
    expect(decodificarQr(t)).toEqual(payload);
  });
  it("recusa QR alheio ou adulterado", () => {
    expect(decodificarQr("https://exemplo.com")).toBeNull();
    expect(decodificarQr("BENTO1:{nao-json")).toBeNull();
    expect(decodificarQr(`BENTO1:${JSON.stringify({ ...payload, experimento_id: "x" })}`)).toBeNull();
    expect(decodificarQr(null)).toBeNull();
  });
  it("divide as parcelas em faixas de 11 por página", () => {
    const ps = Array.from({ length: 25 }, (_, i) => ({ codigo: String(101 + i) }));
    const f = faixasDeParcelas(ps);
    expect(f.map((x) => x.parcelas.length)).toEqual([11, 11, 3]);
    expect(f[0]).toMatchObject({ pagina: 1, faixa: "101–111" });
  });
});

const ficha = (linhas: FichaExtraida["linhas"]): FichaExtraida => ({
  cabecalho: { experimento_codigo: "E-1", estadio_codigo: "R3", pagina: 1, faixa_parcelas: "101-111", data: "2026-12-20", avaliador: null },
  linhas,
  manejo: { aplicar_defensivo: true, reavaliar: null, coletar_amostra: null, comunicar_cliente: null, produto: null, dose: null, justificativa: null, observacoes: null },
  observacoes_gerais: null,
});

describe("OCR: esquema Zod da ficha (Structured Outputs)", () => {
  it("todos os campos opcionais são nullable, nunca optional (exigência do Structured Outputs)", () => {
    const vazio = { cabecalho: {}, linhas: [], manejo: {}, observacoes_gerais: null };
    expect(fichaExtraidaSchema.safeParse(vazio).success).toBe(false); // campos ausentes são erro…
    const nulos = {
      cabecalho: { experimento_codigo: null, estadio_codigo: null, pagina: null, faixa_parcelas: null, data: null, avaliador: null },
      linhas: [],
      manejo: { aplicar_defensivo: null, reavaliar: null, coletar_amostra: null, comunicar_cliente: null, produto: null, dose: null, justificativa: null, observacoes: null },
      observacoes_gerais: null,
    };
    expect(fichaExtraidaSchema.safeParse(nulos).success).toBe(true); // …mas null é aceito
  });
  it("normaliza confianças para [0, 1] e recusa formato inválido", () => {
    const r = normalizarFicha(ficha([{ parcela: "101", confianca_parcela: 1.4, valores: [{ coluna: "vagens_planta", valor: "42", confianca: -0.2 }], ocorrencia: false, observacao: null, precisa_revisao: false }]));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.ficha.linhas[0].confianca_parcela).toBe(1);
      expect(r.ficha.linhas[0].valores[0].confianca).toBe(0);
    }
    expect(normalizarFicha({ linhas: "x" }).ok).toBe(false);
  });
});

describe("OCR: revisão antes de salvar", () => {
  const cols: Coluna[] = [
    { key: "vagens_planta", label: "Vagens por planta", tipo: "numero", unidade: "nº", min: 0, max: 400 } as Coluna,
    { key: "severidade_pct", label: "Severidade (%)", tipo: "numero", unidade: "%", min: 0, max: 100 } as Coluna,
  ];
  const linhas = prepararRevisao(
    ficha([
      { parcela: "101", confianca_parcela: 0.99, valores: [{ coluna: "vagens_planta", valor: "42", confianca: 0.95 }, { coluna: "severidade_pct", valor: "3,5", confianca: 0.9 }], ocorrencia: false, observacao: null, precisa_revisao: false },
      { parcela: "102", confianca_parcela: 0.97, valores: [{ coluna: "vagens_planta", valor: "38", confianca: 0.55 }, { coluna: "severidade_pct", valor: null, confianca: 0.2 }], ocorrencia: true, observacao: "mancha", precisa_revisao: false },
      { parcela: "999", confianca_parcela: 0.9, valores: [{ coluna: "vagens_planta", valor: "40", confianca: 0.9 }, { coluna: "severidade_pct", valor: "150", confianca: 0.9 }], ocorrencia: null, observacao: null, precisa_revisao: false },
    ]),
    cols,
    ["101", "102", "103"],
  );
  it("linha limpa não pede atenção", () => {
    expect(precisaAtencao(linhas[0])).toBe(false);
    expect(confiancaMedia(linhas[0])).toBeCloseTo(0.925, 3);
  });
  it(`destaca confiança < ${LIMIAR_CONFIANCA}, nulos, valores fora da regra e parcela desconhecida`, () => {
    expect(linhas[1].alertas.vagens_planta).toMatch(/55%/);
    expect(linhas[1].alertas.severidade_pct).toBeTruthy();
    expect(precisaAtencao(linhas[1])).toBe(true);
    expect(linhas[2].parcelaConhecida).toBe(false);
    expect(linhas[2].motivos.join(" ")).toMatch(/999/);
    expect(linhas[2].alertas.severidade_pct).toBeTruthy();
  });
  it("valores revisados passam pela mesma validação do lançamento manual", () => {
    expect(valoresRevisados(cols, { vagens_planta: "41", severidade_pct: "2,5" })).toEqual({ valores: { vagens_planta: 41, severidade_pct: 2.5 }, erros: {} });
    expect(Object.keys(valoresRevisados(cols, { vagens_planta: "x", severidade_pct: "" }).erros)).toEqual(["vagens_planta"]);
  });
});
