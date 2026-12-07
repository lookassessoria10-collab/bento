"use client";

// Paleta de comandos (Ctrl/Cmd+K): páginas do menu, atalhos e busca rápida em ensaios, parcelas, tratamentos,
// visitas e arquivos (via /api/busca, sob RLS). Navegação por setas, Enter abre, Esc fecha.
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { CornerDownLeft, FileText, FlaskConical, Grid3x3, HelpCircle, Layers, Loader2, Plus, Search, CalendarDays, ArrowRight } from "lucide-react";
import { cx } from "@/components/ui";
import type { ItemBusca } from "@/app/api/busca/route";

type Entrada = { id: string; grupo: string; titulo: string; detalhe?: string | null; href: string; icone: React.ComponentType<{ className?: string }> };

const ICONES: Record<ItemBusca["tipo"], Entrada["icone"]> = { ensaio: FlaskConical, parcela: Grid3x3, tratamento: Layers, visita: CalendarDays, arquivo: FileText };
const GRUPOS: Record<ItemBusca["tipo"], string> = { ensaio: "Ensaios", parcela: "Parcelas", tratamento: "Tratamentos", visita: "Visitas", arquivo: "Arquivos" };
const sem = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function CommandPalette({ paginas, podeCriar }: { paginas: { href: string; label: string }[]; podeCriar: boolean }) {
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState("");
  const [remotos, setRemotos] = useState<{ q: string; itens: ItemBusca[] }>({ q: "", itens: [] });
  const [carregando, setCarregando] = useState(false);
  const [sel, setSel] = useState(0);

  useEffect(() => {
    const abrir = () => {
      const d = ref.current;
      if (!d || d.open) return;
      d.showModal();
      setQ("");
      setSel(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    };
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (ref.current?.open) ref.current.close();
        else abrir();
      }
    };
    const onOpen = () => abrir();
    window.addEventListener("keydown", onKey);
    window.addEventListener("bento:paleta", onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("bento:paleta", onOpen);
    };
  }, []);

  // busca remota com atraso (debounce) e cancelamento da requisição anterior
  useEffect(() => {
    const termo = q.trim();
    if (termo.length < 2) return;
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setCarregando(true);
      try {
        const r = await fetch(`/api/busca?q=${encodeURIComponent(termo)}`, { signal: ctrl.signal });
        const j = (await r.json()) as { itens?: ItemBusca[] };
        setRemotos({ q: termo, itens: j.itens ?? [] });
      } catch {
        /* abortada ou offline: mantém o que havia */
      } finally {
        if (!ctrl.signal.aborted) setCarregando(false);
      }
    }, 180);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q]);

  const entradas = useMemo<Entrada[]>(() => {
    const termo = sem(q.trim());
    const atalhos: Entrada[] = [
      ...(podeCriar ? [{ id: "a:novo", grupo: "Ações", titulo: "Novo ensaio (assistente em 3 passos)", href: "/app/experimentos/novo-ensaio", icone: Plus }] : []),
      { id: "a:ajuda", grupo: "Ações", titulo: "Central de ajuda e tutoriais", href: "/app/ajuda", icone: HelpCircle },
    ];
    const pags: Entrada[] = paginas.map((p) => ({ id: `p:${p.href}`, grupo: "Páginas", titulo: p.label, href: p.href, icone: ArrowRight }));
    const locais = [...atalhos, ...pags].filter((e) => !termo || sem(e.titulo).includes(termo));
    const busca: Entrada[] =
      q.trim().length >= 2 && remotos.q === q.trim()
        ? remotos.itens.map((i, n) => ({ id: `r:${n}:${i.href}`, grupo: GRUPOS[i.tipo], titulo: i.titulo, detalhe: i.detalhe, href: i.href, icone: ICONES[i.tipo] }))
        : [];
    return [...busca, ...locais].slice(0, 40);
  }, [q, remotos, paginas, podeCriar]);

  const ir = (e: Entrada | undefined) => {
    if (!e) return;
    ref.current?.close();
    router.push(e.href);
  };
  const atual = Math.min(sel, Math.max(0, entradas.length - 1));
  let grupoAnterior = "";

  return (
    <dialog
      ref={ref}
      aria-label="Busca rápida e comandos"
      className="m-auto mt-[12vh] w-[min(640px,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-border bg-surface p-0 text-foreground shadow-2xl backdrop:bg-brand-950/40 backdrop:backdrop-blur-sm"
      onClick={(e) => e.target === ref.current && ref.current?.close()}
    >
      <div className="flex items-center gap-2 border-b border-border px-4">
        <Search aria-hidden className="h-4 w-4 text-muted" />
        <input
          ref={inputRef}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setSel(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setSel((s) => Math.min(s + 1, entradas.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setSel((s) => Math.max(s - 1, 0));
            } else if (e.key === "Enter") {
              e.preventDefault();
              ir(entradas[atual]);
            }
          }}
          role="combobox"
          aria-expanded="true"
          aria-controls="paleta-lista"
          aria-activedescendant={entradas[atual] ? `paleta-${atual}` : undefined}
          placeholder="Buscar ensaio, parcela, tratamento, visita… ou ir para uma página"
          className="h-14 flex-1 bg-transparent text-base outline-none placeholder:text-muted/70"
        />
        {carregando && <Loader2 aria-hidden className="h-4 w-4 animate-spin text-muted" />}
        <kbd className="rounded border border-border px-1.5 py-0.5 text-[10px] text-muted">Esc</kbd>
      </div>
      <ul id="paleta-lista" role="listbox" aria-label="Resultados" className="max-h-[50vh] overflow-y-auto p-2">
        {entradas.length === 0 && <li className="px-3 py-6 text-center text-sm text-muted">{q.trim().length >= 2 && !carregando ? "Nada encontrado." : "Digite para buscar."}</li>}
        {entradas.map((e, i) => {
          const cabecalho = e.grupo !== grupoAnterior;
          grupoAnterior = e.grupo;
          const Icone = e.icone;
          return (
            <li key={e.id} role="presentation">
              {cabecalho && <p className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-muted">{e.grupo}</p>}
              <div
                id={`paleta-${i}`}
                role="option"
                aria-selected={i === atual}
                onMouseMove={() => setSel(i)}
                onClick={() => ir(e)}
                className={cx("flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-sm", i === atual ? "bg-brand-50 text-brand-950" : "hover:bg-surface-muted")}
              >
                <Icone aria-hidden className="h-4 w-4 shrink-0 text-brand-700" />
                <span className="min-w-0 flex-1 truncate">
                  {e.titulo}
                  {e.detalhe && <span className="ml-2 text-xs text-muted">{e.detalhe}</span>}
                </span>
                {i === atual && <CornerDownLeft aria-hidden className="h-3.5 w-3.5 text-muted" />}
              </div>
            </li>
          );
        })}
      </ul>
      <p className="border-t border-border px-4 py-2 text-[11px] text-muted">
        <kbd className="font-semibold">↑↓</kbd> navegar · <kbd className="font-semibold">Enter</kbd> abrir · <kbd className="font-semibold">Ctrl/⌘ K</kbd> abrir/fechar · busca completa em{" "}
        <button type="button" className="font-semibold text-brand-800 underline" onClick={() => ir({ id: "b", grupo: "", titulo: "", href: `/app/busca?q=${encodeURIComponent(q)}`, icone: Search })}>
          /app/busca
        </button>
      </p>
    </dialog>
  );
}
