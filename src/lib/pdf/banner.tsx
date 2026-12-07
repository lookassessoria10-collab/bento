import "server-only";
import { Document, Image, Page, Text, View } from "@react-pdf/renderer";
import { C, Mark } from "./components";
import { BarrasH, MarcaDagua, Podio, SemDados, calcularResultados, fmtData, fmtNum, localEnsaio, nomeCultura } from "./campo-shared";
import type { EnsaioCampo } from "@/lib/data/campo";
import type { Observacao } from "@/lib/estatistica";

/** Banner de campo (retrato) em tamanhos de impressão de grande formato. Tudo escala pela largura da página. */

export const FORMATOS_BANNER = {
  "90x120": { larguraCm: 90, alturaCm: 120 },
  "80x120": { larguraCm: 80, alturaCm: 120 },
  A0: { larguraCm: 84.1, alturaCm: 118.9 },
} as const;
export type FormatoBanner = keyof typeof FORMATOS_BANNER;

const PT_POR_CM = 28.3465;

export function ehFormatoBanner(v: string | null | undefined): v is FormatoBanner {
  return !!v && v in FORMATOS_BANNER;
}

/** Tamanho da página em pontos [largura, altura]. */
export function tamanhoBanner(formato: FormatoBanner): [number, number] {
  const f = FORMATOS_BANNER[formato];
  return [f.larguraCm * PT_POR_CM, f.alturaCm * PT_POR_CM];
}

function Kpi({ rotulo, valor, k }: { rotulo: string; valor: string; k: number }) {
  return (
    <View style={{ flex: 1, backgroundColor: C.light, borderRadius: 6 * k, paddingVertical: 10 * k, paddingHorizontal: 8 * k, alignItems: "center" }}>
      <Text style={{ fontSize: 26 * k, fontFamily: "Helvetica-Bold", color: C.brand }}>{valor}</Text>
      <Text style={{ fontSize: 8.5 * k, color: C.muted, textTransform: "uppercase", letterSpacing: 0.4 * k, marginTop: 2 * k, textAlign: "center" }}>{rotulo}</Text>
    </View>
  );
}

function Secao({ titulo, k }: { titulo: string; k: number }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 * k, marginBottom: 10 * k }}>
      <View style={{ width: 6 * k, height: 18 * k, backgroundColor: C.accent, borderRadius: 2 * k }} />
      <Text style={{ fontSize: 16 * k, fontFamily: "Helvetica-Bold", color: C.brand }}>{titulo}</Text>
    </View>
  );
}

export function BannerPdf({ ens, obs, formato, url, qr }: { ens: EnsaioCampo; obs: Observacao[]; formato: FormatoBanner; url?: string | null; qr?: string | null }) {
  const [W, H] = tamanhoBanner(formato);
  const k = W / 680; // 1 unidade de layout ≈ 1/680 da largura
  const r = calcularResultados(ens, obs);
  const e = ens.exp;
  const barras = r.ranking.slice(0, 20).map((l) => ({ nome: l.tratamento, valor: l.medias[0], destaque: l.posicao === 1 }));
  const linha = Math.min(22, 230 / Math.max(barras.length, 1));
  const qrPt = 8 * PT_POR_CM;
  const cv = r.anova1.ok ? r.anova1.cv_experimental : null;
  return (
    <Document title={`${e.codigo} — Banner de campo`} author="Bento" creator="Bento — Gestão de ensaios agrícolas" producer="Bento">
      <Page size={[W, H]} wrap={false} style={{ fontFamily: "Helvetica", color: C.text, backgroundColor: "#ffffff", paddingBottom: 24 * k }}>
        <MarcaDagua largura={W} altura={H} k={k * 1.6} />

        {/* Cabeçalho */}
        <View style={{ backgroundColor: C.brand, paddingHorizontal: 24 * k, paddingTop: 22 * k, paddingBottom: 18 * k }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 * k, marginBottom: 10 * k }}>
            <Mark size={30 * k} gap={C.brand} />
            <Text style={{ fontSize: 11 * k, color: C.accent, fontFamily: "Helvetica-Bold", letterSpacing: 0.8 * k }}>ENSAIO DE CAMPO · {e.codigo}</Text>
            {e.is_demo && (
              <Text style={{ marginLeft: "auto", fontSize: 9 * k, fontFamily: "Helvetica-Bold", color: "#ffffff", backgroundColor: C.danger, paddingHorizontal: 6 * k, paddingVertical: 2 * k, borderRadius: 3 * k }}>
                DADOS SIMULADOS
              </Text>
            )}
          </View>
          <Text style={{ fontSize: 30 * k, fontFamily: "Helvetica-Bold", color: "#ffffff", lineHeight: 1.15 }}>{e.titulo}</Text>
          <Text style={{ fontSize: 13 * k, color: "#ffffff", marginTop: 8 * k }}>
            {nomeCultura(ens)}
            {e.cultivar ? ` · Cultivar ${e.cultivar}` : ""}
          </Text>
          <Text style={{ fontSize: 11 * k, color: "#ffffffcc", marginTop: 3 * k }}>
            {localEnsaio(ens)}
            {e.talhao ? ` · Talhão ${e.talhao}` : ""} · Plantio {fmtData(e.data_plantio)} · Emergência {fmtData(ens.emergencia.data)}
          </Text>
        </View>
        <View style={{ height: 4 * k, backgroundColor: C.accent }} />

        <View style={{ flex: 1, paddingHorizontal: 24 * k, paddingTop: 16 * k, justifyContent: "space-between" }}>
          {/* KPIs */}
          <View style={{ flexDirection: "row", gap: 10 * k }}>
            <Kpi k={k} rotulo="Tratamentos" valor={String(ens.tratamentos.length)} />
            <Kpi k={k} rotulo="Parcelas" valor={String(ens.totalParcelas)} />
            <Kpi k={k} rotulo="Avaliações" valor={String(ens.visitas.length)} />
            {cv !== null && <Kpi k={k} rotulo="CV experimental" valor={`${fmtNum(cv, 1)}%`} />}
          </View>

          {/* Pódio */}
          <View>
            <Secao k={k} titulo={`Pódio · ${r.rotulo1}`} />
            {r.temDados ? <Podio linhas={r.podio} unidade={r.unidade1} rotulo="" k={k * 1.15} altura={130} /> : <SemDados k={k} />}
          </View>

          {/* Barras */}
          <View>
            <Secao k={k} titulo={`${r.rotulo1}${r.unidade1 && !r.rotulo1.includes(r.unidade1) ? ` (${r.unidade1})` : ""} por tratamento`} />
            {r.temDados ? <BarrasH itens={barras} unidade={r.unidade1} k={k} linha={linha} larguraRotulo={200} /> : <SemDados k={k} />}
          </View>

          {/* QR + rodapé */}
          <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", borderTopWidth: 1 * k, borderTopColor: C.border, paddingTop: 12 * k }}>
            <View style={{ flex: 1, paddingRight: 16 * k }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 * k }}>
                <Mark size={22 * k} />
                <Text style={{ fontSize: 18 * k, fontFamily: "Helvetica-Bold", color: C.brand }}>Bento</Text>
              </View>
              <Text style={{ fontSize: 9 * k, color: C.muted, marginTop: 4 * k }}>Bento · gestão de ensaios agrícolas</Text>
              {e.responsavel_tecnico ? <Text style={{ fontSize: 9 * k, color: C.muted, marginTop: 2 * k }}>Responsável técnico: {e.responsavel_tecnico}</Text> : null}
              {url ? <Text style={{ fontSize: 8 * k, color: C.muted, marginTop: 2 * k }}>{url}</Text> : null}
            </View>
            {qr ? (
              <View style={{ alignItems: "center" }}>
                {/* eslint-disable-next-line jsx-a11y/alt-text -- @react-pdf Image não aceita alt */}
                <Image src={qr} style={{ width: qrPt, height: qrPt }} />
                <Text style={{ fontSize: 8 * k, color: C.brand, marginTop: 3 * k }}>Acompanhe o ensaio</Text>
              </View>
            ) : null}
          </View>
        </View>
      </Page>
    </Document>
  );
}
