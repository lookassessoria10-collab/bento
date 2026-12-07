import { describe, expect, it } from "vitest";
import { renderToBuffer } from "@react-pdf/renderer";
import type { EnsaioCampo, Estadio } from "@/lib/data/campo";
import type { Observacao } from "@/lib/estatistica";
import { lerFiltros } from "@/lib/campo/filtros";
import { faixasDeParcelas } from "@/lib/ocr/qr";
import { CadernoPdf, qrsDoCaderno } from "@/lib/pdf/caderno";
import { SlidesPdf } from "@/lib/pdf/slides";
import { BannerPdf, tamanhoBanner } from "@/lib/pdf/banner";
import { RelatorioEnsaioPdf, descreverFiltros } from "@/lib/pdf/relatorio-ensaio";
import { qrDataUrl, rotuloVariavel } from "@/lib/pdf/campo-shared";

const EXP_ID = "6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b";
const T1 = "11111111-1111-4111-8111-111111111111";
const T2 = "22222222-2222-4222-8222-222222222222";
const T3 = "33333333-3333-4333-8333-333333333333";

const estadio: Estadio = {
  id: "e-r1",
  codigo: "R1",
  nome: "Início do florescimento",
  ordem: 1,
  dae_min: 45,
  dae_max: 55,
  grupo_manejo: "Reprodutivo",
  foco_avaliacao: "Percevejos e lagartas",
  criterio_decisao: "2 percevejos/m",
  colunas: [
    { key: "percevejos", label: "Percevejos", tipo: "numero", unidade: "n/m", casas: 1 },
    { key: "desfolha", label: "Desfolha", tipo: "numero", unidade: "%" },
    { key: "vigor", label: "Vigor", tipo: "escala", min: 1, max: 5 },
    { key: "nota", label: "Nota livre", tipo: "texto" },
  ],
};

function ensaio(demo = false): EnsaioCampo {
  return {
    exp: {
      id: EXP_ID,
      organization_id: "org",
      codigo: "ENS-01",
      titulo: "Controle de percevejos em soja",
      culturas: ["Soja"],
      culture_id: "c1",
      talhao: "T3",
      cultivar: "BRS 1010",
      sistema: "Sequeiro",
      ciclo: "Precoce",
      data_plantio: "2026-10-01",
      data_emergencia: "2026-10-07",
      responsavel_tecnico: "Eng. Agr. Teste",
      avaliadores: [],
      area_util_parcela_m2: 10,
      objetivo_geral: "Avaliar a eficiência de inseticidas.",
      local_descricao: "Luís Eduardo Magalhães — BA",
      fazenda: "Fazenda Modelo",
      is_demo: demo,
      fase: "andamento",
      nivel_acesso: "privado_equipe",
      archived_at: null,
    },
    cultura: { id: "c1", codigo: "soja", nome: "Soja", organization_id: null },
    estadios: [estadio],
    tratamentos: [
      { id: T1, codigo: "T1", descricao: "Testemunha", testemunha: true, ordem: 1 },
      { id: T2, codigo: "T2", descricao: "Inseticida A", testemunha: false, ordem: 2 },
      { id: T3, codigo: "T3", descricao: "Inseticida B", testemunha: false, ordem: 3 },
    ],
    totalParcelas: 12,
    visitas: [],
    criterios: [{ variavel: "percevejos", estadio: "R1", sentido: "menor", rotulo: null }],
    emergencia: { data: "2026-10-07", estimada: false },
    daeHoje: 60,
  };
}

const parcelas = Array.from({ length: 12 }, (_, i) => ({ codigo: String(101 + i), treatment_id: [T1, T2, T3][i % 3] }));

function observacoes(): Observacao[] {
  return parcelas.map((p, i) => ({
    plot_id: `p${i}`,
    parcela: p.codigo,
    bloco: Math.floor(i / 3) + 1,
    tratamento_id: p.treatment_id,
    tratamento: { [T1]: "T1 — Testemunha", [T2]: "T2 — Inseticida A", [T3]: "T3 — Inseticida B" }[p.treatment_id]!,
    testemunha: p.treatment_id === T1,
    estadio: "R1",
    data: "2026-11-20",
    valores: { percevejos: (i % 3) + 1 + (i % 2) * 0.3, desfolha: 10 + i, vigor: (i % 5) + 1, nota: i % 4 ? null : "ok" },
  }));
}

const isPdf = (b: Buffer) => b.subarray(0, 4).toString("latin1") === "%PDF";
const paginas = (b: Buffer) => (b.toString("latin1").match(/\/Type \/Page\b/g) ?? []).length;

describe("PDFs do ensaio de campo", () => {
  it("caderno de campo: uma página por faixa, com QR", async () => {
    const faixas = faixasDeParcelas(parcelas, 11);
    expect(faixas.map((f) => f.faixa)).toEqual(["101–111", "112–112"]);
    const qrs = await qrsDoCaderno(EXP_ID, "R1", faixas);
    expect(qrs[0]).toMatch(/^data:image\/png;base64,/);
    const buf = await renderToBuffer(CadernoPdf({ ens: ensaio(), estadio, faixas, qrs }));
    expect(isPdf(buf)).toBe(true);
    expect(paginas(buf)).toBe(faixas.length);
    const cheio = faixasDeParcelas(Array.from({ length: 28 }, (_, i) => ({ codigo: String(201 + i), treatment_id: T1 })), 14);
    expect(paginas(await renderToBuffer(CadernoPdf({ ens: ensaio(), estadio, faixas: cheio, qrs: await qrsDoCaderno(EXP_ID, "R1", cheio) })))).toBe(2);
  });

  it("slides com e sem dados", async () => {
    const qr = await qrDataUrl("https://exemplo.test/app/experimentos/x/campo");
    const buf = await renderToBuffer(SlidesPdf({ ens: ensaio(true), obs: observacoes(), url: "https://exemplo.test", qr }));
    expect(isPdf(buf)).toBe(true);
    // capa, dados, pódio, ranking, barras, descritiva, ANOVA, encerramento
    expect(paginas(buf)).toBe(8);
    expect(isPdf(await renderToBuffer(SlidesPdf({ ens: ensaio(), obs: [] })))).toBe(true);
  });

  it("banner nos três formatos", async () => {
    expect(tamanhoBanner("A0")[0]).toBeCloseTo(84.1 * 28.3465, 3);
    for (const formato of ["90x120", "80x120", "A0"] as const) {
      const buf = await renderToBuffer(BannerPdf({ ens: ensaio(), obs: observacoes(), formato, qr: await qrDataUrl("x") }));
      expect(isPdf(buf)).toBe(true);
      expect(paginas(buf)).toBe(1);
    }
    expect(isPdf(await renderToBuffer(BannerPdf({ ens: ensaio(), obs: [], formato: "90x120" })))).toBe(true);
  });

  it("relatório filtrado", async () => {
    const ens = ensaio(true);
    const filtros = lerFiltros(new URLSearchParams(`estadio=R1&tratamento=${T2},${T3}&de=2026-11-01`));
    expect(descreverFiltros(ens, filtros)).toEqual(["Estádios: R1", "Tratamentos: T2 — Inseticida A; T3 — Inseticida B", "Período: a partir de 01/11/2026"]);
    expect(descreverFiltros(ens, lerFiltros(new URLSearchParams()))).toEqual([]);
    const meta = { titulo: "Relatório ENS-01", identificador: "Relatório", geradoPor: "Teste", geradoEm: new Date().toISOString(), rascunho: false, demo: true };
    expect(isPdf(await renderToBuffer(RelatorioEnsaioPdf({ ens, obs: observacoes(), filtros, meta })))).toBe(true);
    const comVariavel = lerFiltros(new URLSearchParams("variavel=desfolha"));
    expect(isPdf(await renderToBuffer(RelatorioEnsaioPdf({ ens, obs: observacoes(), filtros: comVariavel, meta })))).toBe(true);
    expect(isPdf(await renderToBuffer(RelatorioEnsaioPdf({ ens, obs: [], filtros: lerFiltros(new URLSearchParams()), meta })))).toBe(true);
  });

  it("rótulo de variável", () => {
    const ens = ensaio();
    expect(rotuloVariavel(ens, "produtividade_sc_ha")).toBe("Produtividade (sc/ha, 13% U)");
    expect(rotuloVariavel(ens, "desfolha")).toBe("Desfolha");
    expect(rotuloVariavel(ens, "xyz")).toBe("xyz");
  });
});
