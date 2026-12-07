import "server-only";
import { Text, View } from "@react-pdf/renderer";
import { BentoPage, C, DocRoot, s, type DocMeta } from "./components";
import {
  Podio,
  SemDados,
  Tabela,
  calcularResultados,
  dadosDoEnsaio,
  fmtData,
  fmtNum,
  obsDoCriterio,
  rotuloVariavel,
  tabelaAnova,
  tabelaDescritiva,
  tabelaRanking,
  unidadeVariavel,
} from "./campo-shared";
import type { EnsaioCampo } from "@/lib/data/campo";
import { nomeTratamento } from "@/lib/data/campo";
import type { FiltrosCampo } from "@/lib/campo/filtros";
import { paraFiltroObs } from "@/lib/campo/filtros";
import { AnovaStrategy, DescritivaStrategy, filtrarObservacoes, valorDaVariavel, type Observacao } from "@/lib/estatistica";

/** Relatório A4 do ensaio de campo com os filtros da tela de resultados aplicados. */

/** Descreve os filtros ativos em palavras (vazio = nenhum filtro). */
export function descreverFiltros(ens: EnsaioCampo, f: FiltrosCampo): string[] {
  const out: string[] = [];
  if (f.estadio.length) out.push(`Estádios: ${f.estadio.join(", ")}`);
  if (f.tratamento.length) {
    const nomes = f.tratamento.map((id) => {
      const t = ens.tratamentos.find((x) => x.id === id);
      return t ? nomeTratamento(t) : "tratamento removido";
    });
    out.push(`Tratamentos: ${nomes.join("; ")}`);
  }
  if (f.parcela.length) out.push(`Parcelas: ${f.parcela.length} selecionada${f.parcela.length > 1 ? "s" : ""}`);
  if (f.de && f.ate) out.push(`Período: ${fmtData(f.de)} a ${fmtData(f.ate)}`);
  else if (f.de) out.push(`Período: a partir de ${fmtData(f.de)}`);
  else if (f.ate) out.push(`Período: até ${fmtData(f.ate)}`);
  if (f.variavel) out.push(`Variável: ${rotuloVariavel(ens, f.variavel)}`);
  return out;
}

type ResumoEstadio = { codigo: string; nome: string; parcelas: number; avaliacoes: number; colunas: { rotulo: string; valor: string }[] };

function resumoPorEstadio(ens: EnsaioCampo, obs: Observacao[]): ResumoEstadio[] {
  const out: ResumoEstadio[] = [];
  for (const e of ens.estadios) {
    const os = obs.filter((o) => o.estadio === e.codigo);
    if (!os.length) continue;
    out.push({
      codigo: e.codigo,
      nome: e.nome,
      parcelas: new Set(os.map((o) => o.plot_id)).size,
      avaliacoes: os.length,
      colunas: e.colunas.map((c) => {
        if (c.tipo === "texto") {
          const n = os.filter((o) => typeof o.valores[c.key] === "string" && o.valores[c.key] !== "").length;
          return { rotulo: c.label, valor: `${n} anotaç${n === 1 ? "ão" : "ões"}` };
        }
        const xs = os.map((o) => valorDaVariavel(o, c.key)).filter((v): v is number => v !== null);
        const m = xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
        const u = c.tipo === "numero" && c.unidade ? ` ${c.unidade}` : "";
        return { rotulo: c.label, valor: m === null ? "—" : `${fmtNum(m, c.tipo === "numero" ? (c.casas ?? 2) : 2)}${u}` };
      }),
    });
  }
  return out;
}

export function RelatorioEnsaioPdf({ ens, obs, filtros, meta }: { ens: EnsaioCampo; obs: Observacao[]; filtros: FiltrosCampo; meta: DocMeta }) {
  const filtradas = filtrarObservacoes(obs, paraFiltroObs(filtros));
  const ativos = descreverFiltros(ens, filtros);
  const r = calcularResultados(ens, filtradas);
  const rank = tabelaRanking(ens, r.ranking);
  const kv = dadosDoEnsaio(ens);

  // variáveis analisadas: a escolhida no filtro, senão cada variável de critério (no estádio do critério)
  const variaveis: { variavel: string; obs: Observacao[]; rotulo: string }[] = filtros.variavel
    ? [{ variavel: filtros.variavel, obs: filtradas, rotulo: rotuloVariavel(ens, filtros.variavel) }]
    : ens.criterios
        .filter((c, i, arr) => arr.findIndex((x) => x.variavel === c.variavel && x.estadio === c.estadio) === i)
        .map((c) => ({ variavel: c.variavel, obs: obsDoCriterio(filtradas, c), rotulo: `${c.rotulo || rotuloVariavel(ens, c.variavel)}${c.estadio ? ` (${c.estadio})` : ""}` }));

  const estadios = resumoPorEstadio(ens, filtradas);

  return (
    <DocRoot title={meta.titulo}>
      <BentoPage meta={meta}>
        <Text style={s.h1}>
          {ens.exp.codigo} — {ens.exp.titulo}
        </Text>
        <Text style={{ ...s.small, marginBottom: 8 }}>
          Relatório de resultados do ensaio de campo · {filtradas.length} avaliaç{filtradas.length === 1 ? "ão" : "ões"} de parcela consideradas
        </Text>

        <View style={{ ...s.box, backgroundColor: C.light, borderColor: C.brand2 }} wrap={false}>
          <Text style={{ ...s.label, color: C.brand, marginBottom: 3 }}>Filtros aplicados</Text>
          {ativos.length ? (
            ativos.map((t, i) => (
              <Text key={i} style={{ fontSize: 9 }}>
                • {t}
              </Text>
            ))
          ) : (
            <Text style={{ fontSize: 9 }}>Nenhum filtro — todas as avaliações do ensaio.</Text>
          )}
        </View>

        <Text style={s.h2}>Dados do ensaio</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
          {kv.map((x) => (
            <View key={x.label} style={{ width: "33.33%", paddingRight: 8, marginBottom: 4 }} wrap={false}>
              <Text style={s.label}>{x.label}</Text>
              <Text style={{ fontSize: 9.5 }}>{x.value}</Text>
            </View>
          ))}
        </View>
        {ens.exp.objetivo_geral ? (
          <View wrap={false}>
            <Text style={s.label}>Objetivo</Text>
            <Text style={s.p}>{ens.exp.objetivo_geral}</Text>
          </View>
        ) : null}

        <View wrap={false}>
          <Text style={s.h2}>Pódio — {r.rotulo1}</Text>
          {r.temDados ? (
            <View style={{ paddingBottom: 16 }}>
              <Podio linhas={r.podio} unidade={r.unidade1} rotulo="" k={0.85} altura={110} />
            </View>
          ) : (
            <SemDados />
          )}
        </View>

        <Text style={s.h2}>Ranking dos tratamentos</Text>
        {r.temDados ? <Tabela cols={rank.cols} rows={rank.rows} fonte={8} destaque={(j) => rank.rows[j]?.[0] === "1º"} /> : <SemDados />}

        {variaveis.map((v) => {
          const desc = tabelaDescritiva(DescritivaStrategy.aplicar({ variavel: v.variavel, observacoes: v.obs }));
          const anova = AnovaStrategy.aplicar({ variavel: v.variavel, observacoes: v.obs });
          const u = unidadeVariavel(ens, v.variavel);
          const temValor = desc.rows.some((row) => row[1] !== "0");
          return (
            <View key={`${v.variavel}-${v.rotulo}`}>
              <View wrap={false}>
                <Text style={s.h2}>
                  Estatística descritiva — {v.rotulo}
                  {u && !v.rotulo.includes(u) ? ` (${u})` : ""}
                </Text>
                {temValor ? <Tabela cols={desc.cols} rows={desc.rows} fonte={8} /> : <SemDados />}
              </View>
              {anova.ok ? (
                <View wrap={false} style={{ marginTop: 8 }}>
                  <Text style={s.h3}>
                    ANOVA ({anova.delineamento === "DBC" ? "blocos casualizados" : "inteiramente casualizado"})
                  </Text>
                  <Tabela cols={tabelaAnova(anova).cols} rows={tabelaAnova(anova).rows} fonte={8} />
                  <Text style={{ ...s.small, marginTop: 3 }}>
                    Média geral {fmtNum(anova.media_geral)}
                    {u ? ` ${u}` : ""} · CV experimental {fmtNum(anova.cv_experimental, 1)}%
                  </Text>
                </View>
              ) : temValor ? (
                <Text style={{ ...s.small, marginTop: 4 }}>ANOVA não calculada: {anova.motivo}</Text>
              ) : null}
            </View>
          );
        })}

        <Text style={s.h2}>Resumo por estádio</Text>
        {estadios.length ? (
          estadios.map((e) => (
            <View key={e.codigo} style={s.box} wrap={false}>
              <Text style={{ fontSize: 10, fontFamily: "Helvetica-Bold", color: C.brand }}>
                {e.codigo} — {e.nome}
              </Text>
              <Text style={{ ...s.small, marginBottom: 4 }}>
                {e.parcelas} parcela{e.parcelas === 1 ? "" : "s"} avaliada{e.parcelas === 1 ? "" : "s"} · {e.avaliacoes} lançamento{e.avaliacoes === 1 ? "" : "s"} · médias por coluna
              </Text>
              <View style={{ flexDirection: "row", gap: 8 }}>
                {e.colunas.map((c) => (
                  <View key={c.rotulo} style={{ flex: 1 }}>
                    <Text style={s.label}>{c.rotulo}</Text>
                    <Text style={{ fontSize: 10 }}>{c.valor}</Text>
                  </View>
                ))}
              </View>
            </View>
          ))
        ) : (
          <SemDados />
        )}
      </BentoPage>
    </DocRoot>
  );
}
