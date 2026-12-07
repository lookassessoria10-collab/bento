"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type PointerEvent as RPointerEvent } from "react";
import { AlertTriangle, Camera, CheckCircle2, Loader2, Minus, Plus, RotateCcw } from "lucide-react";
import { Alert, Badge, Button, cx } from "@/components/ui";
import type { Coluna } from "@/lib/campo/colunas";
import { prepararFoto } from "@/lib/ocr/imagem";
import { confiancaMedia, LIMIAR_CONFIANCA, prepararRevisao, valoresRevisados, type LinhaRevisao } from "@/lib/ocr/revisao";
import type { FichaExtraida } from "@/lib/ocr/schema";
import { confirmarScan } from "../../../../../campo-actions";

type Foto = {
  id: string;
  nome: string;
  url: string | null;
  status: "preparando" | "lendo" | "pronta" | "erro" | "salva";
  erro?: string;
  scanId?: string | null;
  simulado?: boolean;
  avisos?: string[];
  ficha?: FichaExtraida;
  linhas?: LinhaRevisao[];
  manejo?: FichaExtraida["manejo"];
};

/**
 * Captura e conferência de fichas: tira 1+ fotos, envia uma a uma para leitura e mostra a tabela
 * lado a lado com a foto (zoom e arraste). Células com confiança < 80%, vazias ou fora da regra ficam destacadas;
 * a pessoa corrige e confirma — só então os dados entram na visita (origem “foto_ocr”).
 */
export function Escaner({ recordId, colunas, parcelas }: { recordId: string; colunas: Coluna[]; parcelas: { id: string; codigo: string }[] }) {
  const [fotos, setFotos] = useState<Foto[]>([]);
  const [ativa, setAtiva] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const router = useRouter();
  const porCodigo = new Map(parcelas.map((p) => [p.codigo, p.id]));

  const atualizar = (id: string, patch: Partial<Foto>) => setFotos((fs) => fs.map((f) => (f.id === id ? { ...f, ...patch } : f)));

  async function processar(files: FileList | null) {
    if (!files?.length) return;
    setMsg(null);
    const novas: Foto[] = Array.from(files).map((f, i) => ({ id: `${Date.now()}-${i}`, nome: f.name, url: null, status: "preparando" }));
    setFotos((fs) => [...fs, ...novas]);
    setAtiva((a) => a ?? novas[0].id);
    // sequencial: no 4G do campo, uma por vez é mais estável
    for (let i = 0; i < novas.length; i++) {
      const alvo = novas[i];
      try {
        const prep = await prepararFoto(files[i]);
        atualizar(alvo.id, { url: prep.url, status: "lendo" });
        const fd = new FormData();
        fd.set("foto", new File([prep.blob], "ficha.jpg", { type: "image/jpeg" }));
        fd.set("record_id", recordId);
        if (prep.qr) fd.set("qr", prep.qr);
        const resp = await fetch("/api/fichas/extrair-foto", { method: "POST", body: fd });
        const body = (await resp.json().catch(() => null)) as
          | { ok: true; scan_id: string | null; simulado: boolean; ficha: FichaExtraida; avisos: string[] }
          | { ok: false; erro: string }
          | null;
        if (!body || !body.ok) {
          atualizar(alvo.id, { status: "erro", erro: body && !body.ok ? body.erro : "Falha na comunicação com o servidor." });
          continue;
        }
        atualizar(alvo.id, {
          status: "pronta",
          scanId: body.scan_id,
          simulado: body.simulado,
          avisos: body.avisos,
          ficha: body.ficha,
          manejo: body.ficha.manejo,
          linhas: prepararRevisao(body.ficha, colunas, porCodigo.keys()),
        });
      } catch (e) {
        atualizar(alvo.id, { status: "erro", erro: e instanceof Error ? e.message : "Não foi possível processar a foto." });
      }
    }
  }

  const foto = fotos.find((f) => f.id === ativa) ?? null;

  function editarLinha(idx: number, patch: Partial<LinhaRevisao> & { bruto?: [string, string] }) {
    if (!foto?.linhas) return;
    const linhas = foto.linhas.map((l) => {
      if (l.idx !== idx) return l;
      const n = { ...l, ...patch };
      if (patch.bruto) {
        const [k, v] = patch.bruto;
        n.brutos = { ...l.brutos, [k]: v };
        n.confiancas = { ...l.confiancas, [k]: 1 }; // corrigido por pessoa
        const { erros } = valoresRevisados(colunas, n.brutos);
        n.alertas = { ...l.alertas };
        if (erros[k]) n.alertas[k] = erros[k];
        else delete n.alertas[k];
      }
      if (patch.parcela !== undefined) {
        n.parcelaConhecida = porCodigo.has(patch.parcela);
        n.motivos = n.parcelaConhecida ? l.motivos.filter((m) => !/Parcela|parcela/.test(m)) : [`Parcela ${patch.parcela} não existe neste ensaio`];
      }
      return n;
    });
    atualizar(foto.id, { linhas });
  }

  function confirmar() {
    if (!foto?.linhas || !foto.scanId) return;
    const validas = foto.linhas.filter((l) => l.parcelaConhecida);
    const ignoradas = foto.linhas.length - validas.length;
    const comErro = validas.filter((l) => Object.keys(valoresRevisados(colunas, l.brutos).erros).length);
    if (comErro.length) {
      setMsg({ ok: false, text: `Corrija os valores inválidos das parcelas ${comErro.map((l) => l.parcela).join(", ")}.` });
      return;
    }
    if (ignoradas && !window.confirm(`${ignoradas} linha(s) com parcela desconhecida serão ignoradas. Continuar?`)) return;
    start(async () => {
      const r = await confirmarScan({
        record_id: recordId,
        origem: "foto_ocr",
        scan_id: foto.scanId!,
        linhas: validas.map((l) => ({
          plot_id: porCodigo.get(l.parcela)!,
          valores: valoresRevisados(colunas, l.brutos).valores,
          ocorrencia: l.ocorrencia,
          observacao: l.observacao || null,
          ocorrencia_descricao: null,
          confianca_ocr: confiancaMedia(l),
        })),
        manejo: foto.manejo ? Object.fromEntries(Object.entries(foto.manejo).map(([k, v]) => [k, v === null ? "" : v])) : null,
      });
      setMsg({ ok: r.ok, text: r.message });
      if (r.ok) {
        atualizar(foto.id, { status: "salva" });
        const proxima = fotos.find((f) => f.status === "pronta" && f.id !== foto.id);
        if (proxima) setAtiva(proxima.id);
        else if (r.redirectTo) router.push(r.redirectTo);
      }
    });
  }

  function onDown(e: RPointerEvent<HTMLDivElement>) {
    drag.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function onMove(e: RPointerEvent<HTMLDivElement>) {
    if (!drag.current) return;
    setPan({ x: drag.current.px + e.clientX - drag.current.x, y: drag.current.py + e.clientY - drag.current.y });
  }

  const pendencias = foto?.linhas?.filter((l) => l.motivos.length || Object.keys(l.alertas).length).length ?? 0;

  return (
    <div className="space-y-4">
      <label className="flex min-h-24 cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-brand-500/50 bg-brand-50/40 p-6 text-center hover:bg-brand-50">
        <Camera aria-hidden className="h-8 w-8 text-brand-700" />
        <span className="font-display text-lg font-semibold text-brand-900">Fotografar fichas</span>
        <span className="text-xs text-muted">Enquadre a folha inteira com os 4 marcadores pretos dos cantos. Pode escolher várias fotos.</span>
        <input type="file" accept="image/*" capture="environment" multiple className="sr-only" onChange={(e) => processar(e.target.files)} />
      </label>

      {fotos.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label="Fotos enviadas">
          {fotos.map((f, i) => (
            <li key={f.id}>
              <button type="button" onClick={() => setAtiva(f.id)} aria-pressed={f.id === ativa} className={cx("inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-sm", f.id === ativa ? "border-brand-700 bg-brand-50 font-semibold" : "border-border bg-surface")}>
                {f.status === "preparando" || f.status === "lendo" ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : f.status === "erro" ? <AlertTriangle aria-hidden className="h-4 w-4 text-danger-600" /> : f.status === "salva" ? <CheckCircle2 aria-hidden className="h-4 w-4 text-brand-600" /> : null}
                Foto {i + 1}
                <span className="text-xs text-muted">{{ preparando: "preparando", lendo: "lendo…", pronta: "conferir", erro: "erro", salva: "salva" }[f.status]}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {foto?.status === "erro" && <Alert tone="danger" title="Não foi possível ler esta foto">{foto.erro}</Alert>}
      {foto?.simulado && (
        <Alert tone="warning" title="Leitura simulada">
          O servidor está sem OPENAI_API_KEY: os valores abaixo são fictícios e servem só para testar a conferência. Não salve como dado real.
        </Alert>
      )}
      {foto?.avisos?.map((a) => (
        <Alert key={a} tone="info">
          {a}
        </Alert>
      ))}

      {foto?.linhas && foto.status !== "erro" && (
        <div className="grid gap-4 xl:grid-cols-[minmax(320px,1fr)_1.4fr]">
          <div className="relative h-[360px] overflow-hidden rounded-2xl border border-border bg-neutral-900 xl:sticky xl:top-20 xl:h-[70vh]">
            {foto.url && (
              <div className="h-full w-full cursor-grab touch-none active:cursor-grabbing" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={() => (drag.current = null)} onWheel={(e) => setZoom((z) => Math.min(5, Math.max(1, z - e.deltaY * 0.002)))}>
                {/* eslint-disable-next-line @next/next/no-img-element -- blob local, não otimizável */}
                <img src={foto.url} alt="Foto da ficha de campo" draggable={false} className="h-full w-full select-none object-contain" style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`, transformOrigin: "center" }} />
              </div>
            )}
            <div className="absolute right-2 top-2 flex gap-1">
              <Button type="button" size="sm" variant="secondary" aria-label="Aproximar" onClick={() => setZoom((z) => Math.min(5, z + 0.5))}>
                <Plus className="h-4 w-4" />
              </Button>
              <Button type="button" size="sm" variant="secondary" aria-label="Afastar" onClick={() => setZoom((z) => Math.max(1, z - 0.5))}>
                <Minus className="h-4 w-4" />
              </Button>
              <Button type="button" size="sm" variant="secondary" aria-label="Restaurar" onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }}>
                <RotateCcw className="h-4 w-4" />
              </Button>
            </div>
          </div>

          <div className="space-y-3">
            <p className="text-sm">
              {!foto.linhas?.length ? (
                <Badge tone="warning">Nenhuma linha de parcela lida: fotografe de novo, com a folha inteira</Badge>
              ) : pendencias ? (
                <Badge tone="warning">{pendencias} linha(s) para conferir</Badge>
              ) : (
                <Badge tone="brand">Tudo legível</Badge>
              )}{" "}
              <span className="text-muted">Destaque: confiança abaixo de {Math.round(LIMIAR_CONFIANCA * 100)}%, vazio, valor fora da regra ou parcela desconhecida.</span>
            </p>
            <div className="overflow-x-auto rounded-2xl border border-border bg-surface">
              <table className="w-full min-w-[640px] text-sm">
                <caption className="sr-only">Valores lidos da foto, editáveis antes de salvar</caption>
                <thead className="bg-surface-muted text-left text-xs font-semibold text-muted">
                  <tr>
                    <th className="px-2 py-2">Parcela</th>
                    {colunas.map((c) => (
                      <th key={c.key} className="px-2 py-2">
                        {c.label}
                      </th>
                    ))}
                    <th className="px-2 py-2">Ocorr.</th>
                  </tr>
                </thead>
                <tbody>
                  {foto.linhas.map((l) => (
                    <tr key={l.idx} className={cx("border-t border-border/60", l.motivos.length > 0 && "bg-warning-100/40")}>
                      <td className="px-1 py-1">
                        <input
                          aria-label={`Parcela da linha ${l.idx + 1}`}
                          value={l.parcela}
                          disabled={foto.status === "salva"}
                          onChange={(e) => editarLinha(l.idx, { parcela: e.target.value.trim() })}
                          title={l.motivos.join(" · ") || undefined}
                          aria-invalid={!l.parcelaConhecida}
                          className="h-9 w-20 rounded-lg border border-border px-2 font-semibold aria-[invalid=true]:border-danger-600 aria-[invalid=true]:bg-danger-100/60"
                        />
                      </td>
                      {colunas.map((c) => {
                        const alerta = l.alertas[c.key];
                        const conf = l.confiancas[c.key];
                        return (
                          <td key={c.key} className="px-1 py-1">
                            <input
                              aria-label={`${c.label} — parcela ${l.parcela || l.idx + 1}`}
                              value={l.brutos[c.key] ?? ""}
                              disabled={foto.status === "salva"}
                              onChange={(e) => editarLinha(l.idx, { bruto: [c.key, e.target.value] })}
                              title={alerta ?? (conf !== null ? `Confiança ${Math.round(conf * 100)}%` : undefined)}
                              data-alerta={alerta ? "true" : undefined}
                              aria-invalid={alerta ? true : undefined}
                              className={cx("h-9 w-full min-w-[72px] rounded-lg border px-2 text-right tabular", alerta ? "border-warning-600 bg-warning-100 ring-1 ring-warning-600/30" : "border-border")}
                            />
                          </td>
                        );
                      })}
                      <td className="px-2 text-center">
                        <input type="checkbox" aria-label={`Ocorrência — parcela ${l.parcela}`} checked={l.ocorrencia} disabled={foto.status === "salva"} onChange={(e) => editarLinha(l.idx, { ocorrencia: e.target.checked })} className="h-4 w-4 accent-brand-700" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {foto.manejo && (
              <p className="text-xs text-muted">
                Decisão de manejo lida:{" "}
                {[
                  foto.manejo.aplicar_defensivo && "aplicar defensivo",
                  foto.manejo.reavaliar && "reavaliar",
                  foto.manejo.coletar_amostra && "coletar amostra",
                  foto.manejo.comunicar_cliente && "comunicar cliente",
                ]
                  .filter(Boolean)
                  .join(", ") || "nenhuma caixa marcada"}
                {foto.manejo.produto && ` · produto: ${foto.manejo.produto}`}. Só preenche o que ainda estiver vazio na visita.
              </p>
            )}
            {foto.status !== "salva" ? (
              <Button type="button" size="lg" className="h-12" onClick={confirmar} disabled={pending || !foto.scanId || !foto.linhas?.length}>
                {pending ? <Loader2 aria-hidden className="h-5 w-5 animate-spin" /> : <CheckCircle2 aria-hidden className="h-5 w-5" />}
                Confirmar e Salvar na Visita
              </Button>
            ) : (
              <Alert tone="success">Ficha salva na visita.</Alert>
            )}
            {msg && <Alert tone={msg.ok ? "success" : "danger"}>{msg.text}</Alert>}
          </div>
        </div>
      )}
    </div>
  );
}
