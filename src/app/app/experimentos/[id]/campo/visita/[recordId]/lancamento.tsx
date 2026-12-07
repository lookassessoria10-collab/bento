"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition, type KeyboardEvent } from "react";
import { ChevronLeft, ChevronRight, CloudUpload, Loader2, Minus, Plus, Smartphone, Table2 } from "lucide-react";
import { Alert, Button, cx } from "@/components/ui";
import { validarValor, type Coluna } from "@/lib/campo/colunas";
import { salvarAvaliacoes } from "../../../../campo-actions";

export type ParcelaLanc = { id: string; codigo: string; bloco: number | null; tratamento: string | null };
type Linha = { valores: Record<string, string>; ocorrencia: boolean; observacao: string };
type Mapa = Record<string, Linha>;

const vazio = (): Linha => ({ valores: {}, ocorrencia: false, observacao: "" });
const noop = () => () => {};

/**
 * Lançamento de uma visita.
 * - Modo campo (celular): uma parcela por vez, botões táteis para escalas, +/− para números, navegação grande.
 * - Modo mesa (desktop): grade tipo planilha; Tab anda nas colunas e Enter desce para a próxima parcela.
 * Tudo que é digitado fica num rascunho no aparelho (localStorage) até ser sincronizado com o servidor.
 */
export function Lancamento({
  recordId,
  colunas,
  parcelas,
  iniciais,
  editavel,
}: {
  recordId: string;
  colunas: Coluna[];
  parcelas: ParcelaLanc[];
  iniciais: Mapa;
  editavel: boolean;
}) {
  const chave = `bento-campo:${recordId}`;
  const mobile = useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia("(max-width: 767px)");
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia("(max-width: 767px)").matches,
    () => false,
  );
  const hidratado = useSyncExternalStore(noop, () => true, () => false);
  const [modoEscolhido, setModo] = useState<"campo" | "mesa" | null>(null);
  const modo = modoEscolhido ?? (mobile ? "campo" : "mesa");
  const [rascunho, setRascunho] = useState<Mapa>(() => {
    if (typeof window === "undefined") return {};
    try {
      return JSON.parse(localStorage.getItem(chave) ?? "{}") as Mapa;
    } catch {
      return {};
    }
  });
  const [idx, setIdx] = useState(() => {
    const i = parcelas.findIndex((p) => !iniciais[p.id]);
    return i < 0 ? 0 : i;
  });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [errosPorParcela, setErros] = useState<Record<string, Record<string, string>>>({});
  const [pending, start] = useTransition();
  const router = useRouter();
  const gradeRef = useRef<HTMLTableSectionElement>(null);

  useEffect(() => {
    try {
      if (Object.keys(rascunho).length) localStorage.setItem(chave, JSON.stringify(rascunho));
      else localStorage.removeItem(chave);
    } catch {
      /* armazenamento indisponível */
    }
  }, [rascunho, chave]);

  const linha = (id: string): Linha => rascunho[id] ?? iniciais[id] ?? vazio();
  const pendentes = Object.keys(rascunho).length;
  const lancadas = useMemo(() => parcelas.filter((p) => rascunho[p.id] || iniciais[p.id]).length, [parcelas, rascunho, iniciais]);

  function alterar(id: string, patch: Partial<Linha> | ((l: Linha) => Partial<Linha>)) {
    setRascunho((r) => {
      const atual = r[id] ?? iniciais[id] ?? vazio();
      const p = typeof patch === "function" ? patch(atual) : patch;
      return { ...r, [id]: { ...atual, ...p, valores: { ...atual.valores, ...(p.valores ?? {}) } } };
    });
  }
  const setValor = (id: string, key: string, v: string) => alterar(id, (l) => ({ valores: { ...l.valores, [key]: v } }));

  function erroCelula(c: Coluna, raw: string | undefined) {
    const r = validarValor(c, raw ?? "");
    return r.ok ? null : r.erro;
  }

  function sincronizar() {
    const ids = Object.keys(rascunho);
    if (!ids.length) return;
    start(async () => {
      const r = await salvarAvaliacoes({
        record_id: recordId,
        origem: "manual",
        linhas: ids.map((plot_id) => {
          const l = rascunho[plot_id];
          return { plot_id, valores: l.valores, ocorrencia: l.ocorrencia, observacao: l.observacao || null, ocorrencia_descricao: null, confianca_ocr: null };
        }),
      });
      setMsg({ ok: r.ok, text: r.message });
      if (r.errosLinhas) setErros(Object.fromEntries(r.errosLinhas.map((e) => [e.plot_id, e.erros])));
      if (r.ok) {
        setErros({});
        setRascunho({});
        router.refresh();
      }
    });
  }

  function navGrade(e: KeyboardEvent<HTMLInputElement>, row: number, col: number) {
    if (e.key !== "Enter" && e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const alvo = e.key === "ArrowUp" ? row - 1 : row + 1;
    gradeRef.current?.querySelector<HTMLInputElement>(`input[data-r="${alvo}"][data-c="${col}"]`)?.focus();
  }

  const p = parcelas[idx];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label="Modo de lançamento" className="inline-flex rounded-xl border border-border bg-surface p-1">
          <button type="button" aria-pressed={modo === "campo"} onClick={() => setModo("campo")} className={cx("inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold", modo === "campo" ? "bg-brand-800 text-white" : "text-muted")}>
            <Smartphone aria-hidden className="h-4 w-4" /> Modo campo
          </button>
          <button type="button" aria-pressed={modo === "mesa"} onClick={() => setModo("mesa")} className={cx("inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold", modo === "mesa" ? "bg-brand-800 text-white" : "text-muted")}>
            <Table2 aria-hidden className="h-4 w-4" /> Modo mesa
          </button>
        </div>
        <p className="text-sm tabular text-muted" aria-live="polite">
          <strong className="text-brand-900">{lancadas}</strong>/{parcelas.length} parcelas
          {hidratado && pendentes > 0 && <span className="ml-2 font-semibold text-warning-600">· {pendentes} não sincronizada(s)</span>}
        </p>
      </div>

      {!editavel && <Alert tone="info">Ficha conferida ou finalizada: lançamentos somente para leitura.</Alert>}

      {modo === "campo" && p ? (
        <section aria-label={`Parcela ${p.codigo}`} className="rounded-2xl border border-border bg-surface p-4 shadow-card">
          <div className="mb-3 flex items-center justify-between gap-2">
            <Button type="button" variant="secondary" size="lg" className="h-14 w-14 p-0" aria-label="Parcela anterior" disabled={idx === 0} onClick={() => setIdx(idx - 1)}>
              <ChevronLeft className="h-6 w-6" />
            </Button>
            <div className="text-center">
              <p className="font-display text-3xl font-bold text-brand-950">{p.codigo}</p>
              <p className="text-xs text-muted">
                {p.tratamento ?? "sem tratamento"}
                {p.bloco !== null && ` · bloco ${p.bloco}`} · {idx + 1} de {parcelas.length}
              </p>
            </div>
            <Button type="button" variant="secondary" size="lg" className="h-14 w-14 p-0" aria-label="Próxima parcela" disabled={idx >= parcelas.length - 1} onClick={() => setIdx(idx + 1)}>
              <ChevronRight className="h-6 w-6" />
            </Button>
          </div>
          <fieldset disabled={!editavel} className="space-y-4">
            {colunas.map((c) => {
              const v = linha(p.id).valores[c.key] ?? "";
              const err = erroCelula(c, v) ?? errosPorParcela[p.id]?.[c.key];
              return (
                <div key={c.key}>
                  <p className="mb-1.5 text-sm font-semibold text-foreground/90" id={`lbl-${c.key}`}>
                    {c.label}
                  </p>
                  {c.tipo === "escala" ? (
                    <div role="radiogroup" aria-labelledby={`lbl-${c.key}`} className="grid grid-cols-6 gap-2">
                      {Array.from({ length: c.max - c.min + 1 }, (_, i) => String(c.min + i)).map((n) => (
                        <button
                          key={n}
                          type="button"
                          role="radio"
                          aria-checked={v === n}
                          onClick={() => setValor(p.id, c.key, v === n ? "" : n)}
                          className={cx("h-14 rounded-xl border text-lg font-bold transition-colors", v === n ? "border-brand-800 bg-brand-800 text-white" : "border-border-strong bg-surface active:bg-brand-50")}
                          title={c.rotulos?.[Number(n) - c.min]}
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                  ) : c.tipo === "numero" ? (
                    <div className="flex items-center gap-2">
                      <Button type="button" variant="secondary" className="h-14 w-14 shrink-0 p-0" aria-label={`Diminuir ${c.label}`} onClick={() => {
                        const n = Number((v || "0").replace(",", "."));
                        setValor(p.id, c.key, String(Math.max(c.min ?? -Infinity, (Number.isFinite(n) ? n : 0) - 1)).replace(".", ","));
                      }}>
                        <Minus className="h-5 w-5" />
                      </Button>
                      <input
                        aria-labelledby={`lbl-${c.key}`}
                        inputMode="decimal"
                        value={v}
                        onChange={(e) => setValor(p.id, c.key, e.target.value)}
                        aria-invalid={!!err}
                        className="h-14 w-full rounded-xl border border-border-strong bg-surface px-4 text-center text-2xl font-semibold tabular focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/15 aria-[invalid=true]:border-danger-600"
                        placeholder={c.unidade ?? ""}
                      />
                      <Button type="button" variant="secondary" className="h-14 w-14 shrink-0 p-0" aria-label={`Aumentar ${c.label}`} onClick={() => {
                        const n = Number((v || "0").replace(",", "."));
                        setValor(p.id, c.key, String(Math.min(c.max ?? Infinity, (Number.isFinite(n) ? n : 0) + 1)).replace(".", ","));
                      }}>
                        <Plus className="h-5 w-5" />
                      </Button>
                    </div>
                  ) : (
                    <input aria-labelledby={`lbl-${c.key}`} value={v} maxLength={c.max ?? 200} onChange={(e) => setValor(p.id, c.key, e.target.value)} className="h-12 w-full rounded-xl border border-border-strong bg-surface px-4 text-base" />
                  )}
                  {err && <p className="mt-1 text-xs font-medium text-danger-600">{err}</p>}
                </div>
              );
            })}
            <label className="flex h-14 items-center gap-3 rounded-xl border border-border-strong px-4 text-base font-semibold">
              <input type="checkbox" className="h-6 w-6 accent-brand-700" checked={linha(p.id).ocorrencia} onChange={(e) => alterar(p.id, { ocorrencia: e.target.checked })} />
              Ocorrência nesta parcela
            </label>
            <input aria-label="Observação" placeholder="Observação (opcional)" maxLength={300} value={linha(p.id).observacao} onChange={(e) => alterar(p.id, { observacao: e.target.value })} className="h-12 w-full rounded-xl border border-border-strong bg-surface px-4 text-base" />
            <Button type="button" size="lg" className="h-14 w-full text-base" onClick={() => setIdx(Math.min(idx + 1, parcelas.length - 1))} disabled={idx >= parcelas.length - 1}>
              Próxima parcela <ChevronRight aria-hidden className="h-5 w-5" />
            </Button>
          </fieldset>
        </section>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-border bg-surface">
          <table className="w-full min-w-[720px] text-sm">
            <caption className="sr-only">Lançamento em grade: Tab anda entre colunas, Enter desce para a próxima parcela.</caption>
            <thead className="sticky top-0 bg-surface-muted text-left text-xs font-semibold text-muted">
              <tr>
                <th className="px-3 py-2">Parcela</th>
                <th className="px-3 py-2">Tratamento</th>
                {colunas.map((c) => (
                  <th key={c.key} className="px-2 py-2">
                    {c.label}
                  </th>
                ))}
                <th className="px-2 py-2">Ocorr.</th>
                <th className="px-2 py-2">Observação</th>
              </tr>
            </thead>
            <tbody ref={gradeRef}>
              {parcelas.map((pp, r) => {
                const l = linha(pp.id);
                const sujo = !!rascunho[pp.id];
                return (
                  <tr key={pp.id} className={cx("border-t border-border/60", sujo && "bg-warning-100/40")}>
                    <td className="px-3 py-1 font-semibold">{pp.codigo}</td>
                    <td className="max-w-[180px] truncate px-3 py-1 text-xs text-muted" title={pp.tratamento ?? ""}>
                      {pp.tratamento ?? "—"}
                    </td>
                    {colunas.map((c, ci) => {
                      const v = l.valores[c.key] ?? "";
                      const err = erroCelula(c, v) ?? errosPorParcela[pp.id]?.[c.key];
                      return (
                        <td key={c.key} className="px-1 py-1">
                          <input
                            data-r={r}
                            data-c={ci}
                            aria-label={`${c.label} — parcela ${pp.codigo}`}
                            title={err ?? undefined}
                            aria-invalid={!!err}
                            disabled={!editavel}
                            inputMode={c.tipo === "texto" ? "text" : "decimal"}
                            value={v}
                            onChange={(e) => setValor(pp.id, c.key, e.target.value)}
                            onKeyDown={(e) => navGrade(e, r, ci)}
                            className="h-9 w-full min-w-[80px] rounded-lg border border-border bg-surface px-2 text-right tabular focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20 aria-[invalid=true]:border-danger-600 aria-[invalid=true]:bg-danger-100/50"
                          />
                        </td>
                      );
                    })}
                    <td className="px-2 text-center">
                      <input type="checkbox" aria-label={`Ocorrência — parcela ${pp.codigo}`} disabled={!editavel} checked={l.ocorrencia} onChange={(e) => alterar(pp.id, { ocorrencia: e.target.checked })} className="h-4 w-4 accent-brand-700" />
                    </td>
                    <td className="px-1 py-1">
                      <input aria-label={`Observação — parcela ${pp.codigo}`} disabled={!editavel} maxLength={300} value={l.observacao} onChange={(e) => alterar(pp.id, { observacao: e.target.value })} className="h-9 w-full min-w-[140px] rounded-lg border border-border bg-surface px-2" />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {editavel && (
        <div className="sticky bottom-20 z-20 flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-surface/95 p-3 shadow-float backdrop-blur lg:bottom-4">
          <Button type="button" size="lg" onClick={sincronizar} disabled={pending || !pendentes} className="h-12">
            {pending ? <Loader2 aria-hidden className="h-5 w-5 animate-spin" /> : <CloudUpload aria-hidden className="h-5 w-5" />}
            Sincronizar {pendentes > 0 ? `${pendentes} parcela(s)` : ""}
          </Button>
          {pendentes > 0 && (
            <button type="button" className="text-sm font-semibold text-muted underline" onClick={() => window.confirm("Descartar o rascunho deste aparelho?") && setRascunho({})}>
              Descartar rascunho
            </button>
          )}
          {msg && (
            <span role={msg.ok ? "status" : "alert"} className={cx("text-sm font-medium", msg.ok ? "text-brand-700" : "text-danger-600")}>
              {msg.text}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
