import "server-only";
import type { ReactNode } from "react";
import { Document, Image, Page, Text, View } from "@react-pdf/renderer";
import { C, Mark } from "./components";
import {
  BarrasH,
  MarcaDagua,
  Podio,
  SemDados,
  Tabela,
  calcularResultados,
  dadosDoEnsaio,
  emBlocos,
  fmtData,
  fmtNum,
  localEnsaio,
  rotuloCriterio,
  nomeCultura,
  tabelaAnova,
  tabelaDescritiva,
  tabelaRanking,
} from "./campo-shared";
import type { EnsaioCampo } from "@/lib/data/campo";
import type { Observacao } from "@/lib/estatistica";

/** Apresentação 16:9 (960 × 540 pt) com os resultados do ensaio de campo. */

const W = 960;
const H = 540;
const LINHAS_POR_SLIDE = 14;

function Slide({ titulo, subtitulo, ens, children, capa = false }: { titulo?: string; subtitulo?: string; ens: EnsaioCampo; children: ReactNode; capa?: boolean }) {
  return (
    <Page size={[W, H]} style={{ fontFamily: "Helvetica", color: C.text, backgroundColor: capa ? C.brand : "#ffffff", paddingTop: capa ? 0 : 70, paddingBottom: 46, paddingHorizontal: 48 }} wrap={false}>
      <MarcaDagua largura={W} altura={H} cor={capa ? "#FFFFFF12" : undefined} />
      {!capa && <View style={{ position: "absolute", top: 0, left: 0, right: 0, height: 6, backgroundColor: C.brand }} />}
      {!capa && <View style={{ position: "absolute", top: 6, left: 0, width: 180, height: 3, backgroundColor: C.accent }} />}
      {!capa && titulo && (
        <View style={{ position: "absolute", top: 24, left: 48, right: 48, flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" }}>
          <Text style={{ fontSize: 22, fontFamily: "Helvetica-Bold", color: C.brand }}>{titulo}</Text>
          {subtitulo ? <Text style={{ fontSize: 10, color: C.muted }}>{subtitulo}</Text> : null}
        </View>
      )}
      {ens.exp.is_demo && (
        <Text style={{ position: "absolute", top: capa ? 20 : 14, right: 48, fontSize: 8, fontFamily: "Helvetica-Bold", color: "#ffffff", backgroundColor: C.danger, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 3 }}>
          DADOS SIMULADOS
        </Text>
      )}
      {children}
      <View style={{ position: "absolute", bottom: 16, left: 48, right: 48, flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Mark size={14} gap={capa ? C.brand : "#ffffff"} />
          <Text style={{ fontSize: 8, color: capa ? "#ffffff" : C.muted }}>
            Bento · {ens.exp.codigo} — {ens.exp.titulo}
          </Text>
        </View>
        <Text style={{ fontSize: 8, color: capa ? "#ffffff" : C.muted }} render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`} />
      </View>
    </Page>
  );
}

export function SlidesPdf({ ens, obs, url, qr }: { ens: EnsaioCampo; obs: Observacao[]; url?: string | null; qr?: string | null }) {
  const r = calcularResultados(ens, obs);
  const e = ens.exp;
  const kv = dadosDoEnsaio(ens);
  const rank = tabelaRanking(ens, r.ranking);
  const desc = tabelaDescritiva(r.descritiva1);
  const barras = r.ranking.map((l) => ({ nome: l.tratamento, valor: l.medias[0], destaque: l.posicao === 1 }));
  const blocosRanking = emBlocos(rank.rows, LINHAS_POR_SLIDE);
  const blocosDesc = emBlocos(desc.rows, LINHAS_POR_SLIDE);
  const blocosBarras = emBlocos(barras, 16);
  const pag = (i: number, n: number) => (n > 1 ? ` (${i + 1}/${n})` : "");

  return (
    <Document title={`${e.codigo} — Apresentação do ensaio`} author="Bento" creator="Bento — Gestão de ensaios agrícolas" producer="Bento">
      {/* Capa */}
      <Slide ens={ens} capa>
        <View style={{ flex: 1, justifyContent: "center" }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 24 }}>
            <Mark size={54} gap={C.brand} />
            <Text style={{ fontSize: 16, color: C.accent, fontFamily: "Helvetica-Bold", letterSpacing: 1 }}>BENTO · ENSAIO DE CAMPO</Text>
          </View>
          <Text style={{ fontSize: 13, color: C.accent, marginBottom: 4 }}>{e.codigo}</Text>
          <Text style={{ fontSize: 34, color: "#ffffff", fontFamily: "Helvetica-Bold", marginBottom: 16, maxWidth: 820 }}>{e.titulo}</Text>
          <Text style={{ fontSize: 14, color: "#ffffff", marginBottom: 4 }}>
            {nomeCultura(ens)}
            {e.cultivar ? ` · Cultivar ${e.cultivar}` : ""}
          </Text>
          <Text style={{ fontSize: 12, color: "#ffffffcc", marginBottom: 4 }}>
            {localEnsaio(ens)}
            {e.talhao ? ` · Talhão ${e.talhao}` : ""}
          </Text>
          <Text style={{ fontSize: 12, color: "#ffffffcc" }}>
            Plantio {fmtData(e.data_plantio)} · Emergência {fmtData(ens.emergencia.data)}
            {ens.emergencia.estimada ? " (estimada)" : ""}
          </Text>
        </View>
      </Slide>

      {/* Dados do ensaio */}
      <Slide ens={ens} titulo="Dados do ensaio">
        <View style={{ flexDirection: "row", gap: 28 }}>
          <View style={{ flex: 1.3, flexDirection: "row", flexWrap: "wrap" }}>
            {kv.map((x) => (
              <View key={x.label} style={{ width: "50%", marginBottom: 10, paddingRight: 8 }}>
                <Text style={{ fontSize: 8, color: C.muted, textTransform: "uppercase", letterSpacing: 0.5 }}>{x.label}</Text>
                <Text style={{ fontSize: 12 }}>{x.value}</Text>
              </View>
            ))}
          </View>
          <View style={{ flex: 1, backgroundColor: C.light, borderRadius: 6, padding: 16 }}>
            <Text style={{ fontSize: 11, fontFamily: "Helvetica-Bold", color: C.brand, marginBottom: 6 }}>Objetivo</Text>
            <Text style={{ fontSize: 11, lineHeight: 1.45 }}>{e.objetivo_geral || "Não informado."}</Text>
            <Text style={{ fontSize: 11, fontFamily: "Helvetica-Bold", color: C.brand, marginTop: 14, marginBottom: 6 }}>Critérios de ranking</Text>
            {r.criterios.map((c, i) => (
              <Text key={i} style={{ fontSize: 10, marginBottom: 2 }}>
                {i + 1}. {rotuloCriterio(ens, c)}
                {" — "}{c.sentido === "maior" ? "maior é melhor" : "menor é melhor"}
              </Text>
            ))}
          </View>
        </View>
      </Slide>

      {/* Pódio */}
      <Slide ens={ens} titulo="Pódio" subtitulo={r.rotulo1}>
        <View style={{ flex: 1, justifyContent: "flex-end", paddingBottom: 20 }}>
          {r.temDados ? <Podio linhas={r.podio} unidade={r.unidade1} rotulo={r.rotulo1} k={1.35} altura={190} /> : <SemDados k={1.4} />}
        </View>
      </Slide>

      {/* Ranking */}
      {blocosRanking.map((rows, i) => (
        <Slide key={`r${i}`} ens={ens} titulo={`Ranking dos tratamentos${pag(i, blocosRanking.length)}`} subtitulo="Médias por critério">
          {r.temDados ? <Tabela cols={rank.cols} rows={rows} fonte={10} destaque={(j) => rows[j]?.[0] === "1º"} /> : <SemDados k={1.4} />}
        </Slide>
      ))}

      {/* Gráfico de barras */}
      {blocosBarras.map((itens, i) => (
        <Slide key={`b${i}`} ens={ens} titulo={`${r.rotulo1}${pag(i, blocosBarras.length)}`} subtitulo="Média por tratamento">
          {r.temDados ? <BarrasH itens={itens} unidade={r.unidade1} linha={Math.min(24, 380 / Math.max(itens.length, 1))} larguraRotulo={260} /> : <SemDados k={1.4} />}
        </Slide>
      ))}

      {/* Estatística descritiva */}
      {blocosDesc.map((rows, i) => (
        <Slide key={`d${i}`} ens={ens} titulo={`Estatística descritiva${pag(i, blocosDesc.length)}`} subtitulo={r.rotulo1}>
          {rows.length ? <Tabela cols={desc.cols} rows={rows} fonte={10} /> : <SemDados k={1.4} />}
        </Slide>
      ))}

      {/* ANOVA */}
      {r.anova1.ok && (
        <Slide ens={ens} titulo="Análise de variância" subtitulo={`${r.rotulo1} · ${r.anova1.delineamento}`}>
          <Tabela cols={tabelaAnova(r.anova1).cols} rows={tabelaAnova(r.anova1).rows} fonte={11} />
          <View style={{ flexDirection: "row", gap: 30, marginTop: 18 }}>
            <Text style={{ fontSize: 12 }}>
              Média geral: <Text style={{ fontFamily: "Helvetica-Bold" }}>{fmtNum(r.anova1.media_geral)} {r.unidade1}</Text>
            </Text>
            <Text style={{ fontSize: 12 }}>
              CV experimental: <Text style={{ fontFamily: "Helvetica-Bold" }}>{fmtNum(r.anova1.cv_experimental, 1)}%</Text>
            </Text>
            <Text style={{ fontSize: 12 }}>
              Delineamento: <Text style={{ fontFamily: "Helvetica-Bold" }}>{r.anova1.delineamento === "DBC" ? "Blocos casualizados" : "Inteiramente casualizado"}</Text>
            </Text>
          </View>
        </Slide>
      )}

      {/* Encerramento */}
      <Slide ens={ens} capa>
        <View style={{ flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <View style={{ flex: 1, paddingRight: 30 }}>
            <Mark size={60} gap={C.brand} />
            <Text style={{ fontSize: 34, color: "#ffffff", fontFamily: "Helvetica-Bold", marginTop: 18 }}>Obrigado!</Text>
            <Text style={{ fontSize: 14, color: C.accent, marginTop: 8 }}>
              {e.codigo} — {e.titulo}
            </Text>
            {e.responsavel_tecnico ? <Text style={{ fontSize: 12, color: "#ffffffcc", marginTop: 6 }}>Responsável técnico: {e.responsavel_tecnico}</Text> : null}
            {url ? <Text style={{ fontSize: 10, color: "#ffffffcc", marginTop: 14 }}>Acompanhe os resultados em {url}</Text> : null}
          </View>
          {qr ? (
            <View style={{ backgroundColor: "#ffffff", padding: 12, borderRadius: 8, alignItems: "center" }}>
              {/* eslint-disable-next-line jsx-a11y/alt-text -- @react-pdf Image não aceita alt */}
              <Image src={qr} style={{ width: 190, height: 190 }} />
              <Text style={{ fontSize: 9, color: C.brand, marginTop: 6 }}>Aponte a câmera para abrir o ensaio</Text>
            </View>
          ) : null}
        </View>
      </Slide>
    </Document>
  );
}
