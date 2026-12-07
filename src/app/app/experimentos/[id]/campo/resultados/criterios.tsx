"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { Button, cx } from "@/components/ui";
import type { Criterio } from "@/lib/estatistica";
import { salvarCriterios } from "../../../campo-actions";

/** Editor dos critérios do pódio/ranking: variável, estádio (opcional), sentido. O 1º critério ordena; os demais desempatam. */
export function EditorCriterios({ expId, iniciais, variaveis, estadios }: { expId: string; iniciais: Criterio[]; variaveis: { key: string; label: string }[]; estadios: string[] }) {
  const [lista, setLista] = useState<Criterio[]>(iniciais);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const set = (i: number, p: Partial<Criterio>) => setLista((l) => l.map((c, j) => (j === i ? { ...c, ...p } : c)));
  const sel = "h-9 rounded-lg border border-border-strong bg-surface px-2 text-sm";

  return (
    <div className="space-y-3">
      <ol className="space-y-2">
        {lista.map((c, i) => (
          <li key={i} className="flex flex-wrap items-center gap-2 rounded-xl border border-border p-2">
            <span className="w-6 text-center text-xs font-bold text-muted">{i + 1}º</span>
            <select aria-label={`Variável do critério ${i + 1}`} className={cx(sel, "min-w-48 flex-1")} value={c.variavel} onChange={(e) => set(i, { variavel: e.target.value, rotulo: null })}>
              {variaveis.map((v) => (
                <option key={v.key} value={v.key}>
                  {v.label}
                </option>
              ))}
            </select>
            <select aria-label={`Estádio do critério ${i + 1}`} className={sel} value={c.estadio ?? ""} onChange={(e) => set(i, { estadio: e.target.value || null })}>
              <option value="">qualquer estádio</option>
              {estadios.map((e) => (
                <option key={e} value={e}>
                  {e}
                </option>
              ))}
            </select>
            <select aria-label={`Sentido do critério ${i + 1}`} className={sel} value={c.sentido} onChange={(e) => set(i, { sentido: e.target.value as Criterio["sentido"] })}>
              <option value="maior">maior é melhor</option>
              <option value="menor">menor é melhor</option>
            </select>
            <button type="button" aria-label={`Remover critério ${i + 1}`} disabled={lista.length === 1} onClick={() => setLista((l) => l.filter((_, j) => j !== i))} className="rounded-lg p-2 text-muted hover:bg-danger-100 hover:text-danger-600 disabled:opacity-40">
              <Trash2 className="h-4 w-4" />
            </button>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="secondary" size="sm" disabled={lista.length >= 5 || !variaveis.length} onClick={() => setLista((l) => [...l, { variavel: variaveis[0].key, estadio: null, sentido: "maior", rotulo: null }])}>
          <Plus aria-hidden className="h-4 w-4" /> Critério de desempate
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await salvarCriterios({ experiment_id: expId, criterios: lista });
              setMsg({ ok: r.ok, text: r.message });
              if (r.ok) router.refresh();
            })
          }
        >
          {pending && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />} Salvar critérios
        </Button>
        {msg && (
          <span role={msg.ok ? "status" : "alert"} className={cx("text-sm", msg.ok ? "text-brand-700" : "text-danger-600")}>
            {msg.text}
          </span>
        )}
      </div>
    </div>
  );
}
