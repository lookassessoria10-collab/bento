"use client";

// Ensaio em campo no link do cliente: os dados já chegam limitados ao escopo do link (filtrado no servidor);
// aqui só há filtro cruzado local (pódio/barras/estádios) e ajuda contextual para quem não é da equipe.
import { useMemo, useState } from "react";
import { HelpCircle, X } from "lucide-react";
import { cx } from "@/components/ui";
import type { FiltrosCampo } from "@/lib/campo/filtros";
import { filtrarObservacoes } from "@/lib/estatistica";
import type { ShareDto } from "@/lib/share-dto";
import { ResultadosEnsaio } from "./resultados";

const VAZIO: FiltrosCampo = { estadio: [], tratamento: [], parcela: [], de: null, ate: null, variavel: null };
const fmtD = (iso: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : null);

export function CampoCompartilhado({ campo }: { campo: NonNullable<ShareDto["campo"]> }) {
  const [filtros, setFiltros] = useState<FiltrosCampo>(VAZIO);
  const [ajuda, setAjuda] = useState(false);
  const obs = useMemo(() => filtrarObservacoes(campo.obs, { estadios: filtros.estadio, tratamentos: filtros.tratamento, parcelas: filtros.parcela }), [campo.obs, filtros]);
  const trat = new Map(campo.tratamentos.map((t) => [t.id, t.nome]));
  const e = campo.ensaio;
  const ficha = [
    ["Cultura", e.cultura],
    ["Cultivar", e.cultivar],
    ["Local", e.local],
    ["Talhão", e.talhao],
    ["Sistema", e.sistema],
    ["Plantio", fmtD(e.plantio)],
    ["Emergência", fmtD(e.emergencia)],
  ].filter((x): x is [string, string] => !!x[1]);
  const ativos = [
    ...filtros.estadio.map((s) => ({ k: `e${s}`, label: `Estádio ${s}`, sem: { ...filtros, estadio: [] } })),
    ...filtros.tratamento.map((t) => ({ k: `t${t}`, label: trat.get(t) ?? "Tratamento", sem: { ...filtros, tratamento: filtros.tratamento.filter((x) => x !== t) } })),
  ];

  return (
    <section aria-labelledby="campo-titulo" className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-border bg-surface p-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">Ensaio em campo</p>
          <h2 id="campo-titulo" className="font-display text-xl font-semibold text-brand-950">
            {e.codigo} · {e.titulo}
          </h2>
          {ficha.length > 0 && (
            <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm">
              {ficha.map(([k, v]) => (
                <div key={k} className="flex gap-1">
                  <dt className="text-muted">{k}:</dt>
                  <dd className="font-medium">{v}</dd>
                </div>
              ))}
            </dl>
          )}
          <p className="mt-2 text-xs text-muted">
            {campo.tratamentos.length} tratamento(s) · {campo.totalParcelas} parcela(s) neste link · {campo.obs.length} avaliação(ões)
          </p>
        </div>
        <button type="button" onClick={() => setAjuda((a) => !a)} aria-expanded={ajuda} aria-controls="campo-ajuda" className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-sm font-semibold text-brand-800 hover:bg-brand-50 print:hidden">
          <HelpCircle aria-hidden className="h-4 w-4" /> Como ler este painel
        </button>
      </div>

      {ajuda && (
        <div id="campo-ajuda" className="rounded-2xl border border-brand-100 bg-brand-50 p-5 text-sm leading-relaxed text-brand-950">
          <ul className="list-disc space-y-1.5 pl-5">
            <li>
              <strong>Pódio e ranking:</strong> ordenam os tratamentos pelo critério definido pela equipe técnica (por padrão, produtividade em sacas por hectare corrigida para 13% de umidade). “vs. testemunha” compara com o tratamento de referência.
            </li>
            <li>
              <strong>Filtro cruzado:</strong> clique numa posição do pódio, numa barra ou num estádio para filtrar todo o painel. Clique de novo (ou no “×” do filtro) para remover.
            </li>
            <li>
              <strong>CV%:</strong> coeficiente de variação. Valores mais baixos indicam parcelas mais homogêneas; acima de ~20% pede cautela na leitura.
            </li>
            <li>
              <strong>ANOVA:</strong> quando há repetições suficientes, indica se a diferença entre tratamentos é estatisticamente significativa (p &lt; 0,05).
            </li>
            <li>Você vê somente os tratamentos, parcelas e o período liberados neste link. Os dados são somente leitura.</li>
          </ul>
        </div>
      )}

      {ativos.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label="Filtros ativos">
          {ativos.map((a) => (
            <li key={a.k}>
              <button type="button" onClick={() => setFiltros(a.sem)} className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-800 ring-1 ring-brand-100 hover:bg-brand-100" aria-label={`Remover filtro ${a.label}`}>
                {a.label} <X aria-hidden className="h-3 w-3" />
              </button>
            </li>
          ))}
          <li>
            <button type="button" onClick={() => setFiltros({ ...VAZIO, variavel: filtros.variavel })} className={cx("px-2 py-1 text-xs font-semibold text-brand-800 hover:underline")}>
              Limpar filtros
            </button>
          </li>
        </ul>
      )}

      {campo.obs.length ? (
        <ResultadosEnsaio ens={{ estadios: campo.estadios, criterios: campo.criterios, totalParcelas: campo.totalParcelas }} obs={obs} filtros={filtros} acao={{ onClick: (f) => setFiltros({ ...VAZIO, ...f }) }} />
      ) : (
        <p className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-muted">Ainda não há avaliações lançadas para o escopo deste link.</p>
      )}
    </section>
  );
}
