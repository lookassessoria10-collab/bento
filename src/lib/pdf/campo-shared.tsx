import "server-only";
import QRCode from "qrcode";
import { Text, View } from "@react-pdf/renderer";
import type { Styles } from "@react-pdf/renderer";
import { C } from "./components";
import type { EnsaioCampo } from "@/lib/data/campo";
import {
  AnovaStrategy,
  DescritivaStrategy,
  VARIAVEIS_DERIVADAS,
  ehDerivada,
  podio,
  rankingTratamentos,
  type Criterio,
  type LinhaRanking,
  type Observacao,
  type ResultadoAnova,
  type ResultadoDescritivo,
} from "@/lib/estatistica";

/* ----------------------------------------------------------------------------------------------
 * Formatação
 * ---------------------------------------------------------------------------------------------- */

export function fmtNum(v: number | null | undefined, casas = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  return v.toLocaleString("pt-BR", { maximumFractionDigits: casas });
}

export function fmtPct(v: number | null | undefined, casas = 1): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  return `${v > 0 ? "+" : ""}${fmtNum(v, casas)}%`;
}

export function fmtP(p: number | null | undefined): string {
  if (p === null || p === undefined || !Number.isFinite(p)) return "—";
  return p < 0.0001 ? "< 0,0001" : fmtNum(p, 4);
}

export function fmtData(iso: string | null | undefined): string {
  if (!iso) return "—";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return y && m && d ? `${d}/${m}/${y}` : "—";
}

/* ----------------------------------------------------------------------------------------------
 * Variáveis e critérios
 * ---------------------------------------------------------------------------------------------- */

/** Rótulo legível de uma variável: derivada (produtividade) → coluna de algum estádio → a própria chave. */
export function rotuloVariavel(ens: Pick<EnsaioCampo, "estadios">, v: string): string {
  if (ehDerivada(v)) return VARIAVEIS_DERIVADAS[v].label;
  for (const e of ens.estadios) {
    const c = e.colunas.find((x) => x.key === v);
    if (c) return c.label;
  }
  return v;
}

export function unidadeVariavel(ens: Pick<EnsaioCampo, "estadios">, v: string): string {
  if (ehDerivada(v)) return VARIAVEIS_DERIVADAS[v].unidade;
  for (const e of ens.estadios) {
    const c = e.colunas.find((x) => x.key === v);
    if (c) return c.tipo === "numero" ? (c.unidade ?? "") : "";
  }
  return "";
}

export function rotuloCriterio(ens: Pick<EnsaioCampo, "estadios">, c: Criterio): string {
  const base = c.rotulo || rotuloVariavel(ens, c.variavel);
  return c.estadio ? `${base} (${c.estadio})` : base;
}

/** Observações que valem para o critério (restritas ao estádio do critério, se houver). */
export function obsDoCriterio(obs: Observacao[], c: Pick<Criterio, "estadio">): Observacao[] {
  return c.estadio ? obs.filter((o) => o.estadio === c.estadio) : obs;
}

export type ResultadosCampo = {
  ranking: LinhaRanking[];
  podio: LinhaRanking[];
  criterios: Criterio[];
  /** rótulo e unidade do 1º critério */
  rotulo1: string;
  unidade1: string;
  descritiva1: ResultadoDescritivo;
  anova1: ResultadoAnova;
  temDados: boolean;
};

export function calcularResultados(ens: EnsaioCampo, obs: Observacao[]): ResultadosCampo {
  const criterios = ens.criterios;
  const ranking = rankingTratamentos(obs, criterios);
  const c1 = criterios[0];
  const o1 = c1 ? obsDoCriterio(obs, c1) : obs;
  const v1 = c1?.variavel ?? "produtividade_sc_ha";
  return {
    ranking,
    podio: podio(ranking),
    criterios,
    rotulo1: c1 ? rotuloCriterio(ens, c1) : rotuloVariavel(ens, v1),
    unidade1: unidadeVariavel(ens, v1),
    descritiva1: DescritivaStrategy.aplicar({ variavel: v1, observacoes: o1 }),
    anova1: AnovaStrategy.aplicar({ variavel: v1, observacoes: o1 }),
    temDados: ranking.some((l) => l.medias[0] !== null),
  };
}

/* ----------------------------------------------------------------------------------------------
 * Dados do ensaio
 * ---------------------------------------------------------------------------------------------- */

export function nomeCultura(ens: EnsaioCampo): string {
  return ens.cultura?.nome ?? (ens.exp.culturas.length ? ens.exp.culturas.join(", ") : "Não informada");
}

export function localEnsaio(ens: EnsaioCampo): string {
  return [ens.exp.fazenda, ens.exp.local_descricao].filter(Boolean).join(" — ") || "Não informado";
}

/** Pares rótulo/valor do ensaio (capa, dados do ensaio, banner, relatório). */
export function dadosDoEnsaio(ens: EnsaioCampo): { label: string; value: string }[] {
  const e = ens.exp;
  return [
    { label: "Código", value: e.codigo },
    { label: "Cultura", value: nomeCultura(ens) },
    { label: "Cultivar", value: e.cultivar ?? "Não informada" },
    { label: "Local / fazenda", value: localEnsaio(ens) },
    { label: "Talhão", value: e.talhao ?? "Não informado" },
    { label: "Plantio", value: fmtData(e.data_plantio) },
    { label: "Emergência", value: ens.emergencia.data ? `${fmtData(ens.emergencia.data)}${ens.emergencia.estimada ? " (estimada)" : ""}` : "—" },
    { label: "DAE hoje", value: ens.daeHoje === null ? "—" : String(ens.daeHoje) },
    { label: "Sistema / ciclo", value: [e.sistema, e.ciclo].filter(Boolean).join(" · ") || "Não informado" },
    { label: "Responsável técnico", value: e.responsavel_tecnico ?? "Não informado" },
    { label: "Tratamentos", value: String(ens.tratamentos.length) },
    { label: "Parcelas", value: String(ens.totalParcelas) },
    { label: "Avaliações (visitas)", value: String(ens.visitas.length) },
    { label: "Área útil da parcela", value: e.area_util_parcela_m2 ? `${fmtNum(e.area_util_parcela_m2)} m²` : "Não informada" },
  ];
}

/* ----------------------------------------------------------------------------------------------
 * QR code e URL pública do ensaio
 * ---------------------------------------------------------------------------------------------- */

export async function qrDataUrl(texto: string, width = 300): Promise<string> {
  return QRCode.toDataURL(texto, { errorCorrectionLevel: "M", margin: 0, width });
}

/** URL do painel do ensaio (nulo sem NEXT_PUBLIC_SITE_URL). */
export function urlDoEnsaio(id: string): string | null {
  const base = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, "");
  return base ? `${base}/app/experimentos/${id}/campo` : null;
}

/* ----------------------------------------------------------------------------------------------
 * Componentes gráficos (escaláveis por `k`: 1 = tamanho de slide/A4)
 * ---------------------------------------------------------------------------------------------- */

const MEDALHA: Record<number, string> = { 1: "#C9A227", 2: "#9EA3A8", 3: "#B87333" };

export function SemDados({ k = 1, texto = "Sem avaliações lançadas" }: { k?: number; texto?: string }) {
  return (
    <View style={{ borderWidth: 1 * k, borderColor: C.border, borderStyle: "dashed", borderRadius: 4 * k, padding: 14 * k, alignItems: "center" }}>
      <Text style={{ fontSize: 11 * k, color: C.muted }}>{texto}</Text>
    </View>
  );
}

/** Pódio: três colunas na ordem 2º / 1º / 3º, com número da posição em “medalha”. */
export function Podio({ linhas, unidade, rotulo, k = 1, altura = 150 }: { linhas: LinhaRanking[]; unidade: string; rotulo: string; k?: number; altura?: number }) {
  const top = linhas.slice(0, 3);
  if (!top.length) return <SemDados k={k} />;
  const ordem = [top[1], top[0], top[2]];
  const alturas = [0.68, 1, 0.48];
  const cores = [C.brand2, C.brand, C.accent];
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "center", gap: 10 * k }}>
      {ordem.map((l, i) =>
        l ? (
          <View key={i} style={{ width: 150 * k, alignItems: "center" }}>
            <View style={{ width: 30 * k, height: 30 * k, borderRadius: 15 * k, backgroundColor: MEDALHA[l.posicao] ?? C.muted, alignItems: "center", justifyContent: "center", marginBottom: 4 * k }}>
              <Text style={{ fontSize: 15 * k, fontFamily: "Helvetica-Bold", color: "#ffffff" }}>{l.posicao}</Text>
            </View>
            <Text style={{ fontSize: 9.5 * k, fontFamily: "Helvetica-Bold", color: C.text, textAlign: "center", marginBottom: 2 * k }}>{l.tratamento}</Text>
            <Text style={{ fontSize: 9 * k, color: C.muted, textAlign: "center", marginBottom: 4 * k }}>
              {fmtNum(l.medias[0])} {unidade}
            </Text>
            <View style={{ width: "100%", height: altura * k * alturas[i], backgroundColor: cores[i], borderTopLeftRadius: 4 * k, borderTopRightRadius: 4 * k, alignItems: "center", justifyContent: "flex-start", paddingTop: 6 * k }}>
              <Text style={{ fontSize: 20 * k, fontFamily: "Helvetica-Bold", color: i === 2 ? C.brand : "#ffffff" }}>{l.posicao}º</Text>
            </View>
          </View>
        ) : (
          <View key={i} style={{ width: 150 * k }} />
        ),
      )}
      <Text style={{ position: "absolute", bottom: -14 * k, left: 0, right: 0, textAlign: "center", fontSize: 7.5 * k, color: C.muted }}>{rotulo}</Text>
    </View>
  );
}

/** Barras horizontais desenhadas com Views (sem biblioteca de gráficos). */
export function BarrasH({
  itens,
  unidade,
  k = 1,
  linha = 16,
  larguraRotulo = 170,
}: {
  itens: { nome: string; valor: number | null; destaque?: boolean }[];
  unidade: string;
  k?: number;
  linha?: number;
  larguraRotulo?: number;
}) {
  const validos = itens.filter((i) => i.valor !== null);
  if (!validos.length) return <SemDados k={k} />;
  const max = Math.max(...validos.map((i) => Math.abs(i.valor as number)), 0) || 1;
  return (
    <View style={{ gap: 3 * k }}>
      {itens.map((it, i) => {
        const pct = it.valor === null ? 0 : Math.max((Math.abs(it.valor) / max) * 100, 0.5);
        return (
          <View key={i} style={{ flexDirection: "row", alignItems: "center", height: linha * k }}>
            <Text style={{ width: larguraRotulo * k, fontSize: Math.min(9, linha * 0.6) * k, color: C.text, paddingRight: 6 * k, textAlign: "right" }}>{it.nome}</Text>
            <View style={{ flex: 1, flexDirection: "row", alignItems: "center" }}>
              <View style={{ width: `${pct * 0.82}%`, height: linha * 0.72 * k, backgroundColor: it.destaque ? C.brand : C.brand2, borderTopRightRadius: 2 * k, borderBottomRightRadius: 2 * k }} />
              <Text style={{ fontSize: Math.min(8.5, linha * 0.55) * k, color: C.muted, marginLeft: 4 * k }}>
                {it.valor === null ? "sem dado" : `${fmtNum(it.valor)} ${unidade}`}
              </Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}

export type ColunaTabela = { titulo: string; flex?: number; width?: number; align?: "left" | "right" | "center" };

/** Tabela simples (cabeçalho + linhas de texto). */
export function Tabela({ cols, rows, k = 1, fonte = 8.5, zebra = true, destaque }: { cols: ColunaTabela[]; rows: string[][]; k?: number; fonte?: number; zebra?: boolean; destaque?: (i: number) => boolean }) {
  const cell = (c: ColunaTabela): Styles[string] => ({
    ...(c.width ? { width: c.width * k } : { flex: c.flex ?? 1 }),
    textAlign: c.align ?? "left",
    paddingHorizontal: 3 * k,
  });
  return (
    <View>
      <View style={{ flexDirection: "row", backgroundColor: C.brand, paddingVertical: 4 * k }} fixed>
        {cols.map((c, i) => (
          <Text key={i} style={{ ...cell(c), fontSize: fonte * 0.92 * k, fontFamily: "Helvetica-Bold", color: "#ffffff" }}>
            {c.titulo}
          </Text>
        ))}
      </View>
      {rows.map((r, j) => (
        <View
          key={j}
          wrap={false}
          style={{
            flexDirection: "row",
            paddingVertical: 3 * k,
            borderBottomWidth: 0.5,
            borderBottomColor: C.border,
            backgroundColor: destaque?.(j) ? C.light : zebra && j % 2 ? "#f6f8f4" : "#ffffff",
          }}
        >
          {cols.map((c, i) => (
            <Text key={i} style={{ ...cell(c), fontSize: fonte * k, color: C.text }}>
              {r[i] ?? ""}
            </Text>
          ))}
        </View>
      ))}
    </View>
  );
}

/* ----------------------------------------------------------------------------------------------
 * Tabelas prontas (ranking, descritiva, ANOVA)
 * ---------------------------------------------------------------------------------------------- */

export function tabelaRanking(ens: EnsaioCampo, ranking: LinhaRanking[]): { cols: ColunaTabela[]; rows: string[][] } {
  const cols: ColunaTabela[] = [
    { titulo: "Pos.", width: 30, align: "center" },
    { titulo: "Tratamento", flex: 2.4 },
    ...ens.criterios.map((c) => {
      const u = unidadeVariavel(ens, c.variavel);
      return { titulo: `${rotuloCriterio(ens, c)}${u && !rotuloCriterio(ens, c).includes(u) ? ` (${u})` : ""}`, flex: 1.2, align: "right" as const };
    }),
    { titulo: "vs testemunha", flex: 0.9, align: "right" },
  ];
  const rows = ranking.map((l) => [
    l.posicao ? `${l.posicao}º` : "—",
    `${l.tratamento}${l.testemunha ? " (testemunha)" : ""}`,
    ...l.medias.map((m) => fmtNum(m)),
    l.testemunha ? "ref." : fmtPct(l.vs_testemunha_pct),
  ]);
  return { cols, rows };
}

export function tabelaDescritiva(res: ResultadoDescritivo): { cols: ColunaTabela[]; rows: string[][] } {
  const cols: ColunaTabela[] = [
    { titulo: "Tratamento", flex: 2.4 },
    { titulo: "n", width: 28, align: "right" },
    { titulo: "Média", flex: 1, align: "right" },
    { titulo: "Mediana", flex: 1, align: "right" },
    { titulo: "DP", flex: 1, align: "right" },
    { titulo: "CV%", flex: 0.8, align: "right" },
    { titulo: "Mín.", flex: 1, align: "right" },
    { titulo: "Máx.", flex: 1, align: "right" },
  ];
  const rows = [...res]
    .sort((a, b) => a.tratamento.localeCompare(b.tratamento, "pt-BR", { numeric: true }))
    .map((r) => {
      const e = r.estatisticas;
      return [r.tratamento, String(e.n), fmtNum(e.media), fmtNum(e.mediana), fmtNum(e.dp), fmtNum(e.cv, 1), fmtNum(e.min), fmtNum(e.max)];
    });
  return { cols, rows };
}

export function tabelaAnova(res: Extract<ResultadoAnova, { ok: true }>): { cols: ColunaTabela[]; rows: string[][] } {
  const cols: ColunaTabela[] = [
    { titulo: "Fonte de variação", flex: 1.6 },
    { titulo: "GL", width: 34, align: "right" },
    { titulo: "SQ", flex: 1, align: "right" },
    { titulo: "QM", flex: 1, align: "right" },
    { titulo: "F", flex: 0.8, align: "right" },
    { titulo: "p", flex: 0.8, align: "right" },
  ];
  const rows = res.fontes.map((f) => [f.fonte, String(f.gl), fmtNum(f.sq, 3), fmtNum(f.qm, 3), fmtNum(f.f, 3), fmtP(f.p)]);
  return { cols, rows };
}

/** Divide uma lista em blocos de N (paginação de tabelas em slides). */
export function emBlocos<T>(xs: T[], n: number): T[][] {
  if (!xs.length) return [[]];
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n));
  return out;
}

/** Marca d’água discreta “Bento” (slides e banner). */
export function MarcaDagua({ largura, altura, k = 1, cor = "#165D3B0D" }: { largura: number; altura: number; k?: number; cor?: string }) {
  return (
    <Text
      fixed
      style={{
        position: "absolute",
        top: altura / 2 - 60 * k,
        left: largura / 2 - 190 * k,
        fontSize: 120 * k,
        fontFamily: "Helvetica-Bold",
        color: cor,
        transform: "rotate(-24deg)",
      }}
    >
      Bento
    </Text>
  );
}
