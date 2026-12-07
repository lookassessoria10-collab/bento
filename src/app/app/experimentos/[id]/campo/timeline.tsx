"use client";

import Link from "next/link";
import { useState } from "react";
import { Camera, ClipboardList, Printer } from "lucide-react";
import { ActionForm, SubmitButton } from "@/components/client";
import { Badge, Field, Input, buttonClass, cx } from "@/components/ui";
import { criarVisitaEstadio } from "../../campo-actions";

export type EstadioTL = {
  id: string;
  codigo: string;
  nome: string;
  dae_min: number;
  dae_max: number;
  grupo_manejo: string;
  foco_avaliacao: string;
  criterio_decisao: string;
  colunas: { key: string; label: string }[];
  situacao: "passado" | "atual" | "futuro" | "sem_data";
  janela: { inicio: string; fim: string } | null;
  visitas: { record_id: string; data: string | null; lancadas: number; status: string; dae_real: number | null; avaliador: string | null }[];
};

const fmt = (d: string | null) => (d ? d.split("-").reverse().join("/") : "—");

/**
 * Linha do tempo fenológica interativa: cada estádio mostra a janela de DAE e o progresso dos lançamentos;
 * ao escolher um estádio abre o painel com foco da avaliação, critério de decisão, colunas e as ações de campo.
 */
export function LinhaDoTempo({
  expId,
  estadios,
  totalParcelas,
  daeHoje,
  hoje,
  podeLancar,
  avaliadorPadrao,
}: {
  expId: string;
  estadios: EstadioTL[];
  totalParcelas: number;
  daeHoje: number | null;
  hoje: string;
  podeLancar: boolean;
  avaliadorPadrao: string;
}) {
  const inicial = estadios.find((e) => e.situacao === "atual") ?? estadios.find((e) => e.visitas.length) ?? estadios[0];
  const [sel, setSel] = useState(inicial?.id ?? null);
  const atual = estadios.find((e) => e.id === sel) ?? null;
  const base = `/app/experimentos/${expId}/campo`;
  const grupos = [...new Set(estadios.map((e) => e.grupo_manejo))];

  return (
    <div className="space-y-4">
      <div className="overflow-x-auto pb-2">
        <ol className="flex min-w-max items-stretch gap-1.5" aria-label="Estádios fenológicos">
          {estadios.map((e) => {
            const v = e.visitas[0];
            const pct = v && totalParcelas ? Math.round((v.lancadas / totalParcelas) * 100) : 0;
            const ativo = e.id === sel;
            return (
              <li key={e.id}>
                <button
                  type="button"
                  onClick={() => setSel(e.id)}
                  aria-pressed={ativo}
                  title={`${e.codigo} — ${e.nome} (${e.dae_min}–${e.dae_max} DAE)`}
                  className={cx(
                    "flex w-[74px] flex-col items-center gap-1 rounded-xl border px-1.5 py-2 text-center transition-all",
                    ativo ? "border-brand-700 bg-brand-800 text-white shadow-float" : "border-border bg-surface hover:border-brand-500/50",
                    e.situacao === "atual" && !ativo && "ring-2 ring-accent-500",
                  )}
                >
                  <span className="font-display text-[15px] font-bold leading-none">{e.codigo}</span>
                  <span className={cx("text-[10.5px] tabular", ativo ? "text-white/80" : "text-muted")}>
                    {e.dae_min}–{e.dae_max}
                  </span>
                  <span className={cx("mt-0.5 h-1.5 w-full overflow-hidden rounded-full", ativo ? "bg-white/25" : "bg-surface-muted")} aria-hidden>
                    <span className={cx("block h-full rounded-full", ativo ? "bg-accent-400" : "bg-brand-600")} style={{ width: `${pct}%` }} />
                  </span>
                  <span className={cx("text-[10px]", ativo ? "text-white/80" : e.situacao === "atual" ? "font-semibold text-accent-600" : "text-muted")}>
                    {e.situacao === "atual" ? "agora" : v ? `${pct}%` : e.situacao === "passado" ? "sem visita" : "previsto"}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted">
          {grupos.map((g) => (
            <span key={g}>
              <strong className="font-semibold text-foreground/80">{g}:</strong>{" "}
              {estadios
                .filter((e) => e.grupo_manejo === g)
                .map((e) => e.codigo)
                .join(", ")}
            </span>
          ))}
          {daeHoje !== null && <span className="font-semibold text-brand-800">Hoje: {daeHoje} DAE</span>}
        </div>
      </div>

      {atual && (
        <section aria-live="polite" className="grid gap-4 rounded-2xl border border-border bg-surface-muted/40 p-4 lg:grid-cols-[1.2fr_1fr]">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-lg font-semibold text-brand-950">
                {atual.codigo} — {atual.nome}
              </h3>
              <Badge tone={atual.situacao === "atual" ? "accent" : atual.situacao === "passado" ? "neutral" : "info"}>
                {atual.situacao === "atual" ? "Estádio esperado agora" : atual.situacao === "passado" ? "Janela encerrada" : atual.situacao === "futuro" ? "Previsto" : "Sem data de emergência"}
              </Badge>
            </div>
            <dl className="grid gap-2 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs font-semibold text-muted">Janela (DAE)</dt>
                <dd>
                  {atual.dae_min}–{atual.dae_max} DAE{atual.janela && <span className="text-muted"> · {fmt(atual.janela.inicio)} a {fmt(atual.janela.fim)}</span>}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-muted">Grupo de manejo</dt>
                <dd>{atual.grupo_manejo}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs font-semibold text-muted">Foco da avaliação</dt>
                <dd>{atual.foco_avaliacao}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs font-semibold text-muted">Critério de decisão</dt>
                <dd>{atual.criterio_decisao}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs font-semibold text-muted">O que anotar em cada parcela</dt>
                <dd className="mt-1 flex flex-wrap gap-1.5">
                  {atual.colunas.map((c) => (
                    <span key={c.key} className="rounded-lg bg-surface px-2 py-0.5 text-xs ring-1 ring-border">
                      {c.label}
                    </span>
                  ))}
                </dd>
              </div>
            </dl>
            <div className="flex flex-wrap gap-2 pt-1">
              <a
                href={`${base}/pdf/caderno?estadio=${encodeURIComponent(atual.codigo)}`}
                target="_blank"
                rel="noopener"
                className={buttonClass("secondary", "sm")}
                aria-disabled={!totalParcelas}
              >
                <Printer aria-hidden className="h-4 w-4" /> Imprimir caderno {atual.codigo}
              </a>
            </div>
          </div>

          <div className="space-y-3">
            <h4 className="text-sm font-semibold text-brand-950">Visitas deste estádio</h4>
            {atual.visitas.length ? (
              <ul className="space-y-2">
                {atual.visitas.map((v) => (
                  <li key={v.record_id} className="rounded-xl border border-border bg-surface p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                      <span>
                        <strong>{fmt(v.data)}</strong>
                        {v.dae_real !== null && <span className="text-muted"> · {v.dae_real} DAE</span>}
                        {v.avaliador && <span className="text-muted"> · {v.avaliador}</span>}
                      </span>
                      <span className="tabular text-xs font-semibold text-brand-800">
                        {v.lancadas}/{totalParcelas} parcelas
                      </span>
                    </div>
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-muted" role="progressbar" aria-valuemin={0} aria-valuemax={totalParcelas} aria-valuenow={v.lancadas} aria-label="Parcelas lançadas">
                      <div className="h-full rounded-full bg-brand-600" style={{ width: `${totalParcelas ? Math.min(100, (v.lancadas / totalParcelas) * 100) : 0}%` }} />
                    </div>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <Link href={`${base}/visita/${v.record_id}`} className={buttonClass("primary", "sm")}>
                        <ClipboardList aria-hidden className="h-4 w-4" /> Lançar avaliações
                      </Link>
                      <Link href={`${base}/visita/${v.record_id}/escanear`} className={buttonClass("secondary", "sm")}>
                        <Camera aria-hidden className="h-4 w-4" /> Escanear ficha
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">Nenhuma visita registrada para {atual.codigo}.</p>
            )}
            {podeLancar && (
              <details className="rounded-xl border border-dashed border-border-strong bg-surface p-3" open={!atual.visitas.length}>
                <summary className="cursor-pointer text-sm font-semibold text-brand-800">Nova visita de {atual.codigo}</summary>
                <ActionForm action={criarVisitaEstadio} className="mt-3 grid gap-3 sm:grid-cols-2">
                  <input type="hidden" name="experiment_id" value={expId} />
                  <input type="hidden" name="stage_template_id" value={atual.id} />
                  <Field label="Data da avaliação" name="data" required>
                    <Input type="date" name="data" defaultValue={hoje} required />
                  </Field>
                  <Field label="Estádio observado" name="estadio_observado" hint="Se a lavoura estiver em outro estádio.">
                    <Input name="estadio_observado" placeholder={atual.codigo} maxLength={40} />
                  </Field>
                  <Field label="DAE real" name="dae_real" hint="Vazio = calculado pela emergência.">
                    <Input name="dae_real" inputMode="numeric" placeholder="automático" />
                  </Field>
                  <Field label="Avaliador" name="avaliador">
                    <Input name="avaliador" defaultValue={avaliadorPadrao} maxLength={160} />
                  </Field>
                  <div className="sm:col-span-2">
                    <SubmitButton size="sm">Criar visita e lançar</SubmitButton>
                  </div>
                </ActionForm>
              </details>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
