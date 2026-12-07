import "server-only";
import { Document, Image, Page, Text, View } from "@react-pdf/renderer";
import { Mark } from "./components";
import { fmtData, nomeCultura, qrDataUrl } from "./campo-shared";
import type { EnsaioCampo, Estadio } from "@/lib/data/campo";
import type { Coluna } from "@/lib/campo/colunas";
import { dataDoDae } from "@/lib/dae";
import { codificarQr } from "@/lib/ocr/qr";

/**
 * Caderno de campo imprimível (A4 retrato). Uma página por faixa de parcelas, com QR code identificando
 * ensaio/estádio/página/faixa e quatro marcadores pretos nos cantos para correção de perspectiva da foto (OCR).
 * Alto contraste, sem marca d’água.
 */

export type ParcelaCaderno = { codigo: string; treatment_id: string | null };
export type FaixaCaderno = { pagina: number; faixa: string; parcelas: ParcelaCaderno[] };

const PRETO = "#000000";
const MARGEM = 34;
const MARCADOR = 14;
const QR = 70;
const LINHA = 30;

/** Gera os QR codes (data URL PNG) de cada página do caderno, na ordem das faixas. */
export async function qrsDoCaderno(experimentoId: string, estadioCodigo: string, faixas: Pick<FaixaCaderno, "pagina" | "faixa">[]): Promise<string[]> {
  return Promise.all(
    faixas.map((f) => qrDataUrl(codificarQr({ experimento_id: experimentoId, estadio_codigo: estadioCodigo, pagina: f.pagina, faixa_parcelas: f.faixa.slice(0, 60) }))),
  );
}

function dicaColuna(c: Coluna): string {
  if (c.tipo === "escala") return `${c.min}–${c.max}`;
  if (c.tipo === "numero") return c.unidade ?? "";
  return "texto";
}

function Marcadores() {
  const base = { position: "absolute" as const, width: MARCADOR, height: MARCADOR, backgroundColor: PRETO };
  const d = MARGEM - MARCADOR - 6;
  return (
    <>
      <View fixed style={{ ...base, top: d, left: d }} />
      <View fixed style={{ ...base, top: d, right: d }} />
      <View fixed style={{ ...base, bottom: d, left: d }} />
      <View fixed style={{ ...base, bottom: d, right: d }} />
    </>
  );
}

function Caixa({ size = 9 }: { size?: number }) {
  return <View style={{ width: size, height: size, borderWidth: 1, borderColor: PRETO }} />;
}

function Linha({ label, flex = 1 }: { label: string; flex?: number }) {
  return (
    <View style={{ flex, flexDirection: "row", alignItems: "flex-end", gap: 4 }}>
      <Text style={{ fontSize: 8.5, fontFamily: "Helvetica-Bold" }}>{label}</Text>
      <View style={{ flex: 1, borderBottomWidth: 0.8, borderBottomColor: PRETO, height: 12 }} />
    </View>
  );
}

const cel = { borderRightWidth: 0.6, borderRightColor: PRETO, paddingHorizontal: 3, justifyContent: "center" as const };

export function CadernoPdf({ ens, estadio, faixas, qrs }: { ens: EnsaioCampo; estadio: Estadio; faixas: FaixaCaderno[]; qrs: string[] }) {
  const trat = new Map(ens.tratamentos.map((t) => [t.id, t]));
  const colunas: (Coluna | null)[] = estadio.colunas.length ? estadio.colunas : [null, null, null, null];
  const emerg = ens.emergencia.data;
  const prevDe = emerg ? dataDoDae(emerg, estadio.dae_min) : null;
  const prevAte = emerg ? dataDoDae(emerg, estadio.dae_max) : null;
  const total = faixas.length;
  const larg = { parcela: 52, trat: 46, ocorr: 34 };
  return (
    <Document title={`${ens.exp.codigo} — Caderno de campo ${estadio.codigo}`} author="Bento" creator="Bento — Gestão de ensaios agrícolas" producer="Bento">
      {faixas.map((f, idx) => (
        <Page key={f.pagina} size="A4" style={{ padding: MARGEM, fontFamily: "Helvetica", fontSize: 9, color: PRETO, backgroundColor: "#ffffff" }}>
          <Marcadores />
          {/* eslint-disable-next-line jsx-a11y/alt-text -- @react-pdf Image não aceita alt; QR lido pelo OCR */}
          {qrs[idx] && <Image src={qrs[idx]} style={{ position: "absolute", top: MARGEM, right: MARGEM, width: QR, height: QR }} />}

          {/* Cabeçalho */}
          <View style={{ paddingRight: QR + 12, minHeight: QR, marginBottom: 8 }}>
            <Text style={{ fontSize: 13, fontFamily: "Helvetica-Bold" }}>
              {ens.exp.codigo} — {ens.exp.titulo}
            </Text>
            <Text style={{ fontSize: 9.5, marginTop: 2 }}>
              Cultura: {nomeCultura(ens)}
              {ens.exp.cultivar ? `  ·  Cultivar: ${ens.exp.cultivar}` : ""}
              {ens.exp.talhao ? `  ·  Talhão: ${ens.exp.talhao}` : ""}
            </Text>
            <Text style={{ fontSize: 11, fontFamily: "Helvetica-Bold", marginTop: 3 }}>
              Estádio {estadio.codigo} — {estadio.nome}
            </Text>
            <Text style={{ fontSize: 9, marginTop: 1 }}>
              DAE {estadio.dae_min}–{estadio.dae_max}
              {prevDe && prevAte ? `  (previsto ${fmtData(prevDe)} a ${fmtData(prevAte)})` : ""}
              {"  ·  "}Página {f.pagina}/{total}
              {"  ·  "}Parcelas {f.faixa}
            </Text>
            <View style={{ flexDirection: "row", gap: 14, marginTop: 8 }}>
              <Linha label="Data:" flex={0.8} />
              <Linha label="Avaliador:" flex={1.6} />
              <Linha label="DAE real:" flex={0.6} />
            </View>
          </View>

          {/* Tabela de lançamento */}
          <View style={{ borderWidth: 1.2, borderColor: PRETO }}>
            <View style={{ flexDirection: "row", borderBottomWidth: 1.2, borderBottomColor: PRETO, minHeight: 30, backgroundColor: "#ffffff" }}>
              <View style={{ ...cel, width: larg.parcela }}>
                <Text style={{ fontSize: 8, fontFamily: "Helvetica-Bold" }}>Parcela</Text>
              </View>
              <View style={{ ...cel, width: larg.trat }}>
                <Text style={{ fontSize: 8, fontFamily: "Helvetica-Bold" }}>Trat.</Text>
              </View>
              {colunas.map((c, i) => (
                <View key={i} style={{ ...cel, flex: 1 }}>
                  <Text style={{ fontSize: 7.5, fontFamily: "Helvetica-Bold" }}>{c ? c.label : `Coluna ${i + 1}`}</Text>
                  {c && dicaColuna(c) ? <Text style={{ fontSize: 6.5 }}>{dicaColuna(c)}</Text> : null}
                </View>
              ))}
              <View style={{ ...cel, width: larg.ocorr, alignItems: "center" }}>
                <Text style={{ fontSize: 8, fontFamily: "Helvetica-Bold" }}>Ocorr.</Text>
              </View>
              <View style={{ ...cel, flex: 1.3, borderRightWidth: 0 }}>
                <Text style={{ fontSize: 8, fontFamily: "Helvetica-Bold" }}>Observação</Text>
              </View>
            </View>
            {f.parcelas.map((p, j) => {
              const t = p.treatment_id ? trat.get(p.treatment_id) : undefined;
              const ultima = j === f.parcelas.length - 1;
              return (
                <View key={j} wrap={false} style={{ flexDirection: "row", height: LINHA, borderBottomWidth: ultima ? 0 : 0.6, borderBottomColor: PRETO }}>
                  <View style={{ ...cel, width: larg.parcela }}>
                    <Text style={{ fontSize: 11, fontFamily: "Helvetica-Bold" }}>{p.codigo}</Text>
                  </View>
                  <View style={{ ...cel, width: larg.trat }}>
                    <Text style={{ fontSize: 9.5 }}>{t ? (t.codigo ?? t.descricao.slice(0, 8)) : "—"}</Text>
                  </View>
                  {colunas.map((_, i) => (
                    <View key={i} style={{ ...cel, flex: 1 }} />
                  ))}
                  <View style={{ ...cel, width: larg.ocorr, alignItems: "center" }}>
                    <Caixa size={11} />
                  </View>
                  <View style={{ ...cel, flex: 1.3, borderRightWidth: 0 }} />
                </View>
              );
            })}
          </View>

          {/* Decisão de manejo */}
          <View style={{ marginTop: 12, borderWidth: 1, borderColor: PRETO, padding: 8 }} wrap={false}>
            <Text style={{ fontSize: 10, fontFamily: "Helvetica-Bold", marginBottom: 6 }}>Decisão de manejo</Text>
            <View style={{ flexDirection: "row", gap: 14, marginBottom: 8 }}>
              {["Aplicar defensivo", "Reavaliar", "Coletar amostra", "Comunicar cliente"].map((o) => (
                <View key={o} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                  <Caixa size={10} />
                  <Text style={{ fontSize: 9 }}>{o}</Text>
                </View>
              ))}
            </View>
            <View style={{ flexDirection: "row", gap: 14, marginBottom: 8 }}>
              <Linha label="Produto:" flex={1.6} />
              <Linha label="Dose:" flex={0.8} />
            </View>
            <View style={{ flexDirection: "row", marginBottom: 8 }}>
              <Linha label="Justificativa:" />
            </View>
            <View style={{ flexDirection: "row" }}>
              <Linha label="Responsável / prazo:" />
            </View>
          </View>

          {/* Rodapé */}
          <View style={{ position: "absolute", left: MARGEM + 8, right: MARGEM + 8, bottom: MARGEM - 4, flexDirection: "row", alignItems: "flex-end", gap: 8 }} fixed>
            <View style={{ flex: 1 }}>
              {estadio.foco_avaliacao ? (
                <Text style={{ fontSize: 7 }}>
                  <Text style={{ fontFamily: "Helvetica-Bold" }}>Foco da avaliação: </Text>
                  {estadio.foco_avaliacao}
                </Text>
              ) : null}
              {estadio.criterio_decisao ? (
                <Text style={{ fontSize: 7, marginTop: 1 }}>
                  <Text style={{ fontFamily: "Helvetica-Bold" }}>Critério de decisão: </Text>
                  {estadio.criterio_decisao}
                </Text>
              ) : null}
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
              <Mark size={10} />
              <Text style={{ fontSize: 7 }}>Bento</Text>
            </View>
          </View>
        </Page>
      ))}
    </Document>
  );
}
