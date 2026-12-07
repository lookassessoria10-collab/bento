import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CATALOGO } from "@/lib/campo/catalogo";
import { catalogoSql, MIGRACAO_CATALOGO } from "@/lib/campo/catalogo-sql";
import { lerColunas, parseNumero, validarValor, validarValores, type Coluna } from "@/lib/campo/colunas";
import { limitarAoEscopo, lerFiltros, queryFiltros } from "@/lib/campo/filtros";
import { planejarParcelas } from "@/lib/campo/parcelas";
import { cabecalhoAvaliacoes, lerAvaliacoes, lerParcelas, normalizarCabecalho, tabelaConsolidada, LIMITE_LINHAS } from "@/lib/campo/planilha";
import { calcularDae, dataDoDae, emergenciaReferencia, estadioEsperado, situacaoEstadio } from "@/lib/dae";

const U1 = "11111111-1111-4111-8111-111111111111";
const U2 = "22222222-2222-4222-8222-222222222222";
const U3 = "33333333-3333-4333-8333-333333333333";

describe("DAE (dias após a emergência)", () => {
  it("conta dias corridos a partir da emergência", () => {
    expect(calcularDae("2026-10-25", "2026-10-25")).toBe(0);
    expect(calcularDae("2026-10-25", "2026-11-24")).toBe(30);
    expect(calcularDae("2026-12-31", "2027-01-01")).toBe(1); // virada de ano
    expect(calcularDae("2026-10-25", "2026-10-20")).toBe(-5); // antes da emergência
  });
  it("devolve nulo sem datas válidas", () => {
    expect(calcularDae(null, "2026-11-01")).toBeNull();
    expect(calcularDae("2026-10-25", undefined)).toBeNull();
    expect(calcularDae("25/10/2026", "2026-11-01")).toBeNull();
  });
  it("converte DAE em data e volta", () => {
    expect(dataDoDae("2026-10-25", 47)).toBe("2026-12-11");
    expect(calcularDae("2026-10-25", dataDoDae("2026-10-25", 120)!)).toBe(120);
  });
  it("usa a emergência observada; sem ela, plantio + 5 dias (estimada)", () => {
    expect(emergenciaReferencia({ data_plantio: "2026-10-20", data_emergencia: "2026-10-26" })).toEqual({ data: "2026-10-26", estimada: false });
    expect(emergenciaReferencia({ data_plantio: "2026-10-20", data_emergencia: null })).toEqual({ data: "2026-10-25", estimada: true });
    expect(emergenciaReferencia({ data_plantio: null, data_emergencia: null })).toEqual({ data: null, estimada: false });
  });
  it("estádio esperado e situação na linha do tempo (catálogo da soja)", () => {
    const soja = CATALOGO.find((c) => c.codigo === "soja")!;
    const est = soja.estadios.map((e, i) => ({ codigo: e.codigo, dae_min: e.dae_min, dae_max: e.dae_max, ordem: i }));
    expect(est).toHaveLength(15);
    expect(estadioEsperado(est, 0)?.codigo).toBe("VE");
    expect(estadioEsperado(est, 47)?.codigo).toBe("R1");
    expect(estadioEsperado(est, 120)?.codigo).toBe("R8");
    expect(estadioEsperado(est, null)).toBeNull();
    const r1 = est.find((e) => e.codigo === "R1")!;
    expect(situacaoEstadio(47, r1)).toBe("atual");
    expect(situacaoEstadio(10, r1)).toBe("futuro");
    expect(situacaoEstadio(80, r1)).toBe("passado");
    expect(situacaoEstadio(null, r1)).toBe("sem_data");
  });
});

describe("catálogo de culturas", () => {
  it("cada estádio tem exatamente 4 colunas válidas e códigos únicos", () => {
    for (const c of CATALOGO) {
      const cods = c.estadios.map((e) => e.codigo);
      expect(new Set(cods).size, c.codigo).toBe(cods.length);
      for (const e of c.estadios) {
        expect(lerColunas(e.colunas), `${c.codigo}/${e.codigo}`).toHaveLength(4);
        expect(e.dae_min).toBeLessThanOrEqual(e.dae_max);
      }
    }
    expect(CATALOGO.map((c) => c.codigo)).toEqual(expect.arrayContaining(["soja", "milho", "milheto", "algodao", "nematoides"]));
  });
  it("R8 da soja tem as colunas de colheita usadas na produtividade", () => {
    const r8 = CATALOGO.find((c) => c.codigo === "soja")!.estadios.find((e) => e.codigo === "R8")!;
    expect(r8.colunas.map((c) => c.key)).toEqual(["peso_parcela_kg", "umidade_pct", "area_colhida_m2", "pmg_g"]);
  });
  it("o bloco SQL da migração está em dia com o catálogo (equivale a gerar-catalogo-sql --check)", () => {
    const src = readFileSync(MIGRACAO_CATALOGO, "utf8").replace(/\r\n/g, "\n");
    const ini = src.indexOf("-- >>> catalogo");
    const fim = src.indexOf("-- <<< catalogo");
    expect(ini).toBeGreaterThan(-1);
    const bloco = src.slice(src.indexOf("\n", ini) + 1, fim);
    expect(bloco.trimEnd()).toBe(catalogoSql().trimEnd());
  });
});

describe("colunas tipadas e valores", () => {
  const num: Coluna = { key: "altura_cm", label: "Altura (cm)", tipo: "numero", unidade: "cm", min: 0, max: 250 } as Coluna;
  const esc: Coluna = { key: "vigor", label: "Vigor", tipo: "escala", min: 1, max: 5 } as Coluna;
  const txt: Coluna = { key: "observacao", label: "Obs.", tipo: "texto", max: 10 } as Coluna;

  it("aceita vírgula decimal e separador de milhar", () => {
    expect(parseNumero("12,5")).toBe(12.5);
    expect(parseNumero("1.234,5")).toBe(1234.5);
    expect(parseNumero("1,234.5")).toBe(1234.5);
    expect(parseNumero(" 7 ")).toBe(7);
    expect(parseNumero("")).toBeNull();
    expect(parseNumero(null)).toBeNull();
    expect(Number.isNaN(parseNumero("abc") as number) || parseNumero("abc") === null).toBe(true);
  });
  it("valida faixa, escala inteira e tamanho do texto", () => {
    expect(validarValor(num, "12,5")).toEqual({ ok: true, valor: 12.5 });
    expect(validarValor(num, "300").ok).toBe(false);
    expect(validarValor(esc, "3")).toEqual({ ok: true, valor: 3 });
    expect(validarValor(esc, "3,5").ok).toBe(false);
    expect(validarValor(esc, "9").ok).toBe(false);
    expect(validarValor(txt, "curto").ok).toBe(true);
    expect(validarValor(txt, "texto longo demais").ok).toBe(false);
    expect(validarValor(num, "")).toEqual({ ok: true, valor: null });
  });
  it("valida o conjunto de valores de uma linha e aponta cada erro", () => {
    const r = validarValores([num, esc, txt], { altura_cm: "abc", vigor: "6", observacao: "ok" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.erros).sort()).toEqual(["altura_cm", "vigor"]);
    const ok = validarValores([num, esc, txt], { altura_cm: "40", vigor: "4" });
    expect(ok).toEqual({ ok: true, valores: { altura_cm: 40, vigor: 4, observacao: null } });
  });
});

describe("planilhas", () => {
  it("normaliza cabeçalhos com acento, unidade e espaços", () => {
    expect(normalizarCabecalho("Área útil (m²)")).toBe("area_util");
    expect(normalizarCabecalho("  Tratamento Código ")).toBe("tratamento_codigo");
  });
  it("lê parcelas, agrupa tratamentos e aponta erros por linha", () => {
    const r = lerParcelas([
      { parcela: "101", bloco: "1", tratamento_codigo: "T1", tratamento_descricao: "Testemunha", testemunha: "sim", area_util_m2: "12,5" },
      { Parcela: "102", Bloco: 1, "Tratamento código": "T2", "Tratamento descrição": "Fungicida A" },
      { parcela: "101", bloco: "2", tratamento_codigo: "T1" }, // duplicada
      { parcela: "", bloco: "x" }, // sem código + bloco inválido
      { parcela: "", bloco: "" }, // linha em branco: ignorada
    ]);
    expect(r.linhas.map((l) => l.parcela)).toEqual(["101", "102"]);
    expect(r.linhas[0].area_util_m2).toBe(12.5);
    expect(r.tratamentos).toEqual(expect.arrayContaining([expect.objectContaining({ codigo: "T1", testemunha: true }), expect.objectContaining({ codigo: "T2", testemunha: false })]));
    const linhasComErro = [...new Set(r.erros.map((e) => e.linha))];
    expect(linhasComErro).toEqual([4, 5]);
  });
  it("recusa arquivos acima do limite", () => {
    const r = lerParcelas(Array.from({ length: LIMITE_LINHAS + 1 }, (_, i) => ({ parcela: String(i) })));
    expect(r.linhas).toHaveLength(0);
    expect(r.erros[0].campo).toBe("arquivo");
  });
  it("lê avaliações pela chave ou pelo rótulo e rejeita parcela desconhecida", () => {
    const cols: Coluna[] = [
      { key: "altura_cm", label: "Altura (cm)", tipo: "numero", unidade: "cm", min: 0, max: 250 } as Coluna,
      { key: "vigor", label: "Vigor (1–5)", tipo: "escala", min: 1, max: 5 } as Coluna,
    ];
    expect(cabecalhoAvaliacoes(cols).map((c) => c.key)).toEqual(expect.arrayContaining(["parcela", "altura_cm", "vigor"]));
    const r = lerAvaliacoes(
      [
        { parcela: "101", altura_cm: "45,2", vigor: "4", ocorrencia: "sim" },
        { parcela: "102", "Altura (cm)": "50", "Vigor (1–5)": "9" },
        { parcela: "999", altura_cm: "40" },
      ],
      cols,
      ["101", "102"],
    );
    expect(r.linhas).toHaveLength(1);
    expect(r.linhas[0]).toMatchObject({ parcela: "101", valores: { altura_cm: 45.2, vigor: 4 }, ocorrencia: true });
    expect(r.erros.map((e) => e.linha).sort()).toEqual([3, 4]);
  });
  it("monta a tabela consolidada com colunas de variáveis na ordem de aparição", () => {
    const t = tabelaConsolidada(
      [
        { ensaio: "E-1", cultura: "Soja", estadio: "R1", data: "2026-12-11", dae: 47, parcela: "101", bloco: 1, tratamento: "T1", origem: "manual", ocorrencia: false, observacao: null, valores: { altura_cm: 50 } },
        { ensaio: "E-1", cultura: "Soja", estadio: "R8", data: "2027-02-20", dae: 118, parcela: "101", bloco: 1, tratamento: "T1", origem: "foto_ocr", ocorrencia: false, observacao: null, valores: { peso_parcela_kg: 4.1 } },
      ] as never,
      { altura_cm: "Altura (cm)" },
    );
    const keys = t.headers.map((h) => h.key);
    expect(keys.indexOf("v:altura_cm")).toBeGreaterThan(-1);
    expect(keys.indexOf("v:altura_cm")).toBeLessThan(keys.indexOf("v:peso_parcela_kg"));
    expect(t.headers.find((h) => h.key === "v:altura_cm")?.label).toBe("Altura (cm)");
    expect(t.rows).toHaveLength(2);
  });
});

describe("plano de parcelas", () => {
  it("numera por bloco (centena) e cobre todos os tratamentos em cada bloco", () => {
    const p = planejarParcelas({ tratamentos: 8, blocos: 4, numeracao: "bloco_centena", sortear: true, semente: "x" });
    expect(p).toHaveLength(32);
    expect(new Set(p.map((x) => x.codigo)).size).toBe(32);
    for (let b = 1; b <= 4; b++) {
      const doBloco = p.filter((x) => x.bloco === b);
      expect(new Set(doBloco.map((x) => x.tratIdx)).size).toBe(8);
      expect(doBloco.every((x) => Number(x.codigo) >= b * 100 && Number(x.codigo) < (b + 1) * 100)).toBe(true);
    }
  });
  it("sorteio é determinístico pela semente; escala para 2.000+ parcelas", () => {
    const a = planejarParcelas({ tratamentos: 10, blocos: 4, numeracao: "sequencial", sortear: true, semente: "s1" });
    const b = planejarParcelas({ tratamentos: 10, blocos: 4, numeracao: "sequencial", sortear: true, semente: "s1" });
    expect(a).toEqual(b);
    const grande = planejarParcelas({ tratamentos: 50, blocos: 42, numeracao: "sequencial", sortear: false, semente: "" });
    expect(grande).toHaveLength(2100);
    expect(new Set(grande.map((x) => x.codigo)).size).toBe(2100);
  });
});

describe("filtros e escopo do link do cliente", () => {
  it("lê filtros da URL e descarta valores inválidos", () => {
    const f = lerFiltros({ estadio: "R1,R3", tratamento: `${U1},nao-uuid`, de: "2026-11-01", ate: "ontem", variavel: "altura_cm" });
    expect(f.estadio).toEqual(["R1", "R3"]);
    expect(f.tratamento).toEqual([U1]);
    expect(f.de).toBe("2026-11-01");
    expect(f.ate).toBeNull();
    expect(lerFiltros(new URLSearchParams(queryFiltros(f)))).toEqual(f);
  });
  it("interseção com o escopo: vazio = escopo inteiro; fora do escopo = nada (nunca “sem filtro”)", () => {
    const base = lerFiltros({});
    expect(limitarAoEscopo(base, { tratamentos: [U1, U2] }).tratamento).toEqual([U1, U2]);
    expect(limitarAoEscopo({ ...base, tratamento: [U2, U3] }, { tratamentos: [U1, U2] }).tratamento).toEqual([U2]);
    const fora = limitarAoEscopo({ ...base, tratamento: [U3] }, { tratamentos: [U1] }).tratamento;
    expect(fora).toHaveLength(1);
    expect(fora[0]).not.toBe(U3);
    expect(limitarAoEscopo({ ...base, parcela: [U1] }, {}).parcela).toEqual([U1]);
  });
});
