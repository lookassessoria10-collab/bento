"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type KeyboardEvent } from "react";
import { Check, Loader2, Trash2 } from "lucide-react";
import { Button, cx } from "@/components/ui";
import type { ParcelaLinha } from "@/lib/data/campo";
import { excluirParcelas, salvarParcela } from "../../../campo-actions";

type Estado = "salvando" | "ok" | { erro: string };

/**
 * Grade de parcelas com edição inline (salva ao sair do campo ou com Enter; Enter desce para a linha de baixo).
 */
export function GradeParcelas({
  expId,
  rows,
  tratamentos,
  podeEditar,
}: {
  expId: string;
  rows: ParcelaLinha[];
  tratamentos: { id: string; nome: string }[];
  podeEditar: boolean;
}) {
  const [estado, setEstado] = useState<Record<string, Estado>>({});
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [pending, start] = useTransition();
  const [aviso, setAviso] = useState<string | null>(null);
  const router = useRouter();
  const salvos = useRef(new Map<string, ParcelaLinha>());

  async function salvar(original: ParcelaLinha, patch: Partial<ParcelaLinha>) {
    const row = salvos.current.get(original.id) ?? original;
    const novo = { ...row, ...patch };
    if (JSON.stringify(novo) === JSON.stringify(row)) return;
    setEstado((s) => ({ ...s, [row.id]: "salvando" }));
    const r = await salvarParcela({
      id: row.id,
      experiment_id: expId,
      codigo: novo.codigo,
      bloco: novo.bloco ?? "",
      treatment_id: novo.treatment_id ?? "",
      area_util_m2: novo.area_util_m2 ?? "",
      ativa: novo.ativa,
    });
    setEstado((s) => ({ ...s, [row.id]: r.ok ? "ok" : { erro: r.fieldErrors ? Object.values(r.fieldErrors)[0] : r.message } }));
    if (r.ok) salvos.current.set(row.id, novo);
  }

  function enter(e: KeyboardEvent<HTMLInputElement | HTMLSelectElement>) {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const cell = e.currentTarget.closest("td");
    const tr = cell?.parentElement;
    const idx = cell ? Array.from(tr!.children).indexOf(cell) : -1;
    const next = tr?.nextElementSibling?.children[idx]?.querySelector<HTMLElement>("input,select");
    (e.currentTarget as HTMLElement).blur();
    next?.focus();
  }

  function excluir() {
    if (!sel.size || !window.confirm(`Remover ${sel.size} parcela(s)? Os lançamentos dessas parcelas também serão removidos.`)) return;
    start(async () => {
      const r = await excluirParcelas({ experiment_id: expId, ids: [...sel] });
      setAviso(r.message);
      if (r.ok) {
        setSel(new Set());
        router.refresh();
      }
    });
  }

  const inp = "h-9 w-full rounded-lg border border-transparent bg-transparent px-2 text-sm hover:border-border focus:border-brand-500 focus:bg-surface focus:outline-none focus:ring-2 focus:ring-brand-500/20 disabled:hover:border-transparent";

  return (
    <div>
      {podeEditar && (
        <div className="flex flex-wrap items-center gap-2 border-b border-border/70 px-5 py-2.5 text-sm">
          <span className="text-muted">{sel.size ? `${sel.size} selecionada(s)` : "Clique numa célula para editar. Enter salva e desce."}</span>
          {sel.size > 0 && (
            <Button type="button" variant="danger" size="sm" onClick={excluir} disabled={pending}>
              {pending ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : <Trash2 aria-hidden className="h-4 w-4" />} Remover
            </Button>
          )}
          {aviso && <span role="status">{aviso}</span>}
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[680px] text-sm">
          <caption className="sr-only">Parcelas do ensaio (edição inline)</caption>
          <thead className="bg-surface-muted/60 text-left text-xs font-semibold text-muted">
            <tr>
              {podeEditar && (
                <th className="w-10 px-3 py-2">
                  <input
                    type="checkbox"
                    aria-label="Selecionar todas desta página"
                    checked={rows.length > 0 && sel.size === rows.length}
                    onChange={(e) => setSel(e.target.checked ? new Set(rows.map((r) => r.id)) : new Set())}
                    className="accent-brand-700"
                  />
                </th>
              )}
              <th className="px-3 py-2">Parcela</th>
              <th className="px-3 py-2">Bloco</th>
              <th className="px-3 py-2">Tratamento</th>
              <th className="px-3 py-2">Área útil (m²)</th>
              <th className="px-3 py-2">Ativa</th>
              <th className="w-28 px-3 py-2">
                <span className="sr-only">Situação</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const st = estado[r.id];
              return (
                <tr key={r.id} className={cx("border-t border-border/60", sel.has(r.id) && "bg-brand-50/50")}>
                  {podeEditar && (
                    <td className="px-3">
                      <input
                        type="checkbox"
                        aria-label={`Selecionar parcela ${r.codigo}`}
                        checked={sel.has(r.id)}
                        onChange={(e) => {
                          const n = new Set(sel);
                          if (e.target.checked) n.add(r.id);
                          else n.delete(r.id);
                          setSel(n);
                        }}
                        className="accent-brand-700"
                      />
                    </td>
                  )}
                  <td className="px-1 py-1">
                    <input aria-label={`Código da parcela ${r.codigo}`} className={cx(inp, "font-semibold")} defaultValue={r.codigo} disabled={!podeEditar} onKeyDown={enter} onBlur={(e) => salvar(r, { codigo: e.target.value.trim() })} />
                  </td>
                  <td className="px-1 py-1">
                    <input aria-label={`Bloco da parcela ${r.codigo}`} className={cx(inp, "w-20")} inputMode="numeric" defaultValue={r.bloco ?? ""} disabled={!podeEditar} onKeyDown={enter} onBlur={(e) => salvar(r, { bloco: e.target.value === "" ? null : Number(e.target.value) })} />
                  </td>
                  <td className="px-1 py-1">
                    <select aria-label={`Tratamento da parcela ${r.codigo}`} className={inp} defaultValue={r.treatment_id ?? ""} disabled={!podeEditar} onKeyDown={enter} onChange={(e) => salvar(r, { treatment_id: e.target.value || null })}>
                      <option value="">— sem tratamento —</option>
                      {tratamentos.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.nome}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-1 py-1">
                    <input aria-label={`Área útil da parcela ${r.codigo}`} className={cx(inp, "w-24")} inputMode="decimal" defaultValue={r.area_util_m2 ?? ""} disabled={!podeEditar} onKeyDown={enter} onBlur={(e) => salvar(r, { area_util_m2: e.target.value === "" ? null : Number(e.target.value.replace(",", ".")) })} />
                  </td>
                  <td className="px-3">
                    <input type="checkbox" aria-label={`Parcela ${r.codigo} ativa`} defaultChecked={r.ativa} disabled={!podeEditar} onChange={(e) => salvar(r, { ativa: e.target.checked })} className="accent-brand-700" />
                  </td>
                  <td className="px-3 text-xs" aria-live="polite">
                    {st === "salvando" && <Loader2 aria-label="Salvando" className="h-4 w-4 animate-spin text-muted" />}
                    {st === "ok" && (
                      <span className="inline-flex items-center gap-1 text-brand-700">
                        <Check aria-hidden className="h-3.5 w-3.5" /> salvo
                      </span>
                    )}
                    {typeof st === "object" && <span className="text-danger-600">{st.erro}</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
