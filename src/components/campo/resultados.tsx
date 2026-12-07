// Resultados de um ensaio em campo: pódio, ranking, gráfico por tratamento, estatística descritiva e ANOVA.
// Componente de apresentação (sem estado): serve à tela interna (links com filtros na URL) e ao link do cliente
// (callbacks). Todo clique em pódio/barra/estádio aplica um filtro cruzado.
import Link from "next/link";
import type { ReactNode } from "react";
import { Medal } from "lucide-react";
import { cx } from "@/components/ui";
import type { Coluna } from "@/lib/campo/colunas";
import type { FiltrosCampo } from "@/lib/campo/filtros";
import { rotuloCriterioWeb, rotuloDe, variaveisNumericas } from "@/lib/campo/rotulos";
import { AnovaStrategy, DescritivaStrategy, podio, rankingTratamentos, valorDaVariavel, type Criterio, type Observacao } from "@/lib/estatistica";

export type ResumoEnsaioWeb = {
  estadios: { codigo: string; nome: string; colunas: Coluna[] }[];
  criterios: Criterio[];
  totalParcelas: number;
};

export type AcaoFiltro = { href: (f: Partial<FiltrosCampo>) => string } | { onClick: (f: Partial<FiltrosCampo>) => void };

const num = (v: number | null | undefined, casas = 2) => (v === null || v === undefined || !Number.isFinite(v) ? "—" : v.toLocaleString("pt-BR", { maximumFractionDigits: casas }));

function Alvo({ acao, filtro, children, className, ativo, titulo }: { acao: AcaoFiltro; filtro: Partial<FiltrosCampo>; children: ReactNode; className?: string; ativo?: boolean; titulo?: string }) {
  const cls = cx("block rounded-xl transition-colors focus-visible:outline-2 focus-visible:outline-brand-600", ativo && "ring-2 ring-brand-600", className);
  if ("href" in acao)
    return (
      <Link href={acao.href(filtro)} className={cls} aria-current={ativo ? "true" : undefined} title={titulo} scroll={false}>
        {children}
      </Link>
    );
  return (
    <button type="button" onClick={() => acao.onClick(filtro)} className={cx(cls, "w-full text-left")} aria-pressed={ativo} title={titulo}>
      {children}
    </button>
  );
}

export function ResultadosEnsaio({ ens, obs, filtros, acao }: { ens: ResumoEnsaioWeb; obs: Observacao[]; filtros: FiltrosCampo; acao: AcaoFiltro }) {
  const crit = ens.criterios;
  const ranking = rankingTratamentos(obs, crit);
  const top = podio(ranking);
  const c0 = crit[0];
  const r0 = rotuloDe(ens, c0.variavel);
  const variaveis = variaveisNumericas(ens);
  const variavel = filtros.variavel ?? c0.variavel;
  const rv = rotuloDe(ens, variavel);
  const obsVar = obs.filter((o) => valorDaVariavel(o, variavel) !== null);
  const desc = DescritivaStrategy.aplicar({ variavel, observacoes: obsVar }).filter((d) => d.estatisticas.n > 0);
  const anova = AnovaStrategy.aplicar({ variavel, observacoes: obsVar });
  const ordemPodio = [top.find((l) => l.posicao === 2), top.find((l) => l.posicao === 1), top.find((l) => l.posicao === 3)];
  const maxMedia = Math.max(0, ...desc.map((d) => d.estatisticas.media ?? 0));
  const ativoTrat = (id: string | null) => !!id && filtros.tratamento.length === 1 && filtros.tratamento[0] === id;
  const toggleTrat = (id: string | null): Partial<FiltrosCampo> => ({ ...filtros, tratamento: !id || ativoTrat(id) ? [] : [id] });
  const porEstadio = ens.estadios
    .map((e) => ({ e, n: new Set(obs.filter((o) => o.estadio === e.codigo).map((o) => o.plot_id)).size }))
    .filter((x) => x.n > 0);

  if (!obs.length)
    return (
      <p className="rounded-2xl border border-dashed border-border-strong bg-surface p-8 text-center text-sm text-muted">
        Nenhuma avaliação na seleção. Ajuste os filtros ou lance avaliações nas visitas.
      </p>
    );

  return (
    <div className="space-y-6">
      <section aria-labelledby="podio-titulo" className="rounded-2xl border border-border bg-surface p-5 shadow-card">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="podio-titulo" className="font-display text-lg font-semibold text-brand-950">
            Pódio
          </h2>
          <p className="text-xs text-muted">Critério: {crit.map((c) => rotuloCriterioWeb(ens, c)).join(" → desempate: ")}</p>
        </div>
        {top.length ? (
          <ol className="mt-4 grid grid-cols-3 items-end gap-2 sm:gap-4" aria-label="Três primeiros tratamentos">
            {ordemPodio.map((l, i) =>
              l ? (
                <li key={l.tratamento_id ?? i} className="text-center">
                  <Alvo acao={acao} filtro={toggleTrat(l.tratamento_id)} ativo={ativoTrat(l.tratamento_id)} titulo="Clique para filtrar por este tratamento" className="hover:bg-brand-50">
                    <p className="line-clamp-2 px-1 text-xs font-semibold text-brand-950 sm:text-sm">{l.tratamento}</p>
                    <p className="mt-1 font-display text-lg font-bold tabular text-brand-800 sm:text-2xl">
                      {num(l.medias[0])} <span className="text-xs font-medium text-muted">{r0.unidade}</span>
                    </p>
                    {l.vs_testemunha_pct !== null && (
                      <p className={cx("text-xs font-semibold", (l.vs_testemunha_pct >= 0) === (crit[0]?.sentido !== "menor") ? "text-brand-700" : "text-danger-600")}>
                        {l.vs_testemunha_pct >= 0 ? "+" : ""}
                        {num(l.vs_testemunha_pct, 1)}% vs testemunha
                      </p>
                    )}
                    <div
                      className={cx(
                        "mx-auto mt-2 flex w-full items-start justify-center rounded-t-xl pt-2 text-white",
                        l.posicao === 1 ? "h-28 bg-gradient-to-b from-brand-700 to-brand-900" : l.posicao === 2 ? "h-20 bg-gradient-to-b from-brand-500 to-brand-700" : "h-14 bg-gradient-to-b from-accent-500 to-brand-600",
                      )}
                    >
                      <span className="inline-flex items-center gap-1 font-display text-xl font-bold">
                        <Medal aria-hidden className="h-5 w-5" /> {l.posicao}º
                      </span>
                    </div>
                  </Alvo>
                </li>
              ) : (
                <li key={`vazio-${i}`} aria-hidden />
              ),
            )}
          </ol>
        ) : (
          <p className="mt-3 text-sm text-muted">Sem dados de {r0.label.toLowerCase()} para montar o pódio (ex.: colheita ainda não lançada).</p>
        )}
      </section>

      <div className="grid gap-6 xl:grid-cols-2">
        <section aria-labelledby="graf-titulo" className="rounded-2xl border border-border bg-surface p-5 shadow-card">
          <h2 id="graf-titulo" className="font-display text-base font-semibold text-brand-950">
            Média por tratamento — {rv.label}
          </h2>
          <nav aria-label="Variável do gráfico" className="mt-2 flex flex-wrap gap-1.5">
            {variaveis.map((v) => (
              <Alvo key={v.key} acao={acao} filtro={{ ...filtros, variavel: v.key }} ativo={v.key === variavel} className="inline-block rounded-full bg-surface-muted px-2.5 py-1 text-xs hover:bg-brand-50">
                {v.label}
              </Alvo>
            ))}
          </nav>
          <ul className="mt-4 space-y-1.5">
            {desc
              .slice()
              .sort((a, b) => (b.estatisticas.media ?? 0) - (a.estatisticas.media ?? 0))
              .map((d) => (
                <li key={d.tratamento_id ?? "sem"}>
                  <Alvo acao={acao} filtro={toggleTrat(d.tratamento_id)} ativo={ativoTrat(d.tratamento_id)} titulo="Clique para filtrar" className="px-1.5 py-1 text-sm hover:bg-brand-50">
                    <span className="flex justify-between gap-2">
                      <span className="truncate">{d.tratamento}</span>
                      <span className="tabular font-semibold">
                        {num(d.estatisticas.media)} {rv.unidade}
                      </span>
                    </span>
                    <span className="mt-1 block h-2 overflow-hidden rounded-full bg-surface-muted">
                      <span className="block h-2 rounded-full bg-gradient-to-r from-brand-600 to-accent-500" style={{ width: `${maxMedia ? Math.max(2, ((d.estatisticas.media ?? 0) / maxMedia) * 100) : 0}%` }} />
                    </span>
                  </Alvo>
                </li>
              ))}
          </ul>
          {!desc.length && <p className="mt-3 text-sm text-muted">Sem valores de {rv.label.toLowerCase()} na seleção.</p>}
        </section>

        <section aria-labelledby="rank-titulo" className="overflow-hidden rounded-2xl border border-border bg-surface shadow-card">
          <h2 id="rank-titulo" className="px-5 pt-5 font-display text-base font-semibold text-brand-950">
            Ranking completo
          </h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">Ranking de tratamentos pelos critérios configurados</caption>
              <thead className="bg-surface-muted/70 text-left text-xs font-semibold text-muted">
                <tr>
                  <th className="px-3 py-2">#</th>
                  <th className="px-3 py-2">Tratamento</th>
                  {crit.map((c, i) => (
                    <th key={i} className="px-3 py-2 text-right">
                      {c.rotulo || rotuloDe(ens, c.variavel).label}
                    </th>
                  ))}
                  <th className="px-3 py-2 text-right">vs test.</th>
                </tr>
              </thead>
              <tbody>
                {ranking.map((l) => (
                  <tr key={l.tratamento_id ?? "sem"} className="border-t border-border/60">
                    <td className="px-3 py-1.5 font-semibold tabular">{l.posicao || "—"}</td>
                    <td className="px-3 py-1.5">
                      {l.tratamento}
                      {l.testemunha && <span className="ml-1 text-xs text-muted">(testemunha)</span>}
                    </td>
                    {l.medias.map((m, i) => (
                      <td key={i} className="px-3 py-1.5 text-right tabular">
                        {num(m)}
                      </td>
                    ))}
                    <td className="px-3 py-1.5 text-right tabular">{l.vs_testemunha_pct === null ? "—" : `${l.vs_testemunha_pct >= 0 ? "+" : ""}${num(l.vs_testemunha_pct, 1)}%`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <section aria-labelledby="desc-titulo" className="overflow-hidden rounded-2xl border border-border bg-surface shadow-card">
        <div className="flex flex-wrap items-baseline justify-between gap-2 px-5 pt-5">
          <h2 id="desc-titulo" className="font-display text-base font-semibold text-brand-950">
            Estatística descritiva — {rv.label}
          </h2>
          {anova.ok ? (
            <p className="text-xs text-muted">
              ANOVA ({anova.delineamento}): F = {num(anova.fontes[0].f, 3)}, p = {anova.fontes[0].p === null ? "—" : anova.fontes[0].p < 0.001 ? "< 0,001" : num(anova.fontes[0].p, 3)} · CV experimental {num(anova.cv_experimental, 1)}%
              {anova.fontes[0].p !== null && (anova.fontes[0].p < 0.05 ? " · diferença significativa a 5%" : " · sem diferença significativa a 5%")}
            </p>
          ) : (
            <p className="text-xs text-muted">ANOVA: {anova.motivo}</p>
          )}
        </div>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <caption className="sr-only">Média, mediana, desvio-padrão, CV, mínimo e máximo por tratamento</caption>
            <thead className="bg-surface-muted/70 text-right text-xs font-semibold text-muted">
              <tr>
                <th className="px-3 py-2 text-left">Tratamento</th>
                <th className="px-3 py-2">n</th>
                <th className="px-3 py-2">Média</th>
                <th className="px-3 py-2">Mediana</th>
                <th className="px-3 py-2">DP</th>
                <th className="px-3 py-2">CV%</th>
                <th className="px-3 py-2">Mín.</th>
                <th className="px-3 py-2">Máx.</th>
              </tr>
            </thead>
            <tbody>
              {desc.map((d) => (
                <tr key={d.tratamento_id ?? "sem"} className="border-t border-border/60 text-right tabular">
                  <td className="px-3 py-1.5 text-left">{d.tratamento}</td>
                  <td className="px-3 py-1.5">{d.estatisticas.n}</td>
                  <td className="px-3 py-1.5 font-semibold">{num(d.estatisticas.media)}</td>
                  <td className="px-3 py-1.5">{num(d.estatisticas.mediana)}</td>
                  <td className="px-3 py-1.5">{num(d.estatisticas.dp)}</td>
                  <td className="px-3 py-1.5">{num(d.estatisticas.cv, 1)}</td>
                  <td className="px-3 py-1.5">{num(d.estatisticas.min)}</td>
                  <td className="px-3 py-1.5">{num(d.estatisticas.max)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {porEstadio.length > 0 && (
        <section aria-labelledby="est-titulo" className="rounded-2xl border border-border bg-surface p-5 shadow-card">
          <h2 id="est-titulo" className="font-display text-base font-semibold text-brand-950">
            Avaliações por estádio
          </h2>
          <ul className="mt-3 grid gap-2 sm:grid-cols-3 lg:grid-cols-5">
            {porEstadio.map(({ e, n }) => {
              const ativo = filtros.estadio.length === 1 && filtros.estadio[0] === e.codigo;
              return (
                <li key={e.codigo}>
                  <Alvo acao={acao} filtro={{ ...filtros, estadio: ativo ? [] : [e.codigo] }} ativo={ativo} titulo="Clique para filtrar por este estádio" className="border border-border p-3 hover:bg-brand-50">
                    <p className="font-display text-lg font-bold text-brand-900">{e.codigo}</p>
                    <p className="text-xs text-muted">{e.nome}</p>
                    <p className="mt-1 text-xs font-semibold tabular">
                      {n}/{ens.totalParcelas} parcelas
                    </p>
                  </Alvo>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
