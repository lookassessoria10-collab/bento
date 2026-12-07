"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { ArrowLeft, ArrowRight, Check, Loader2, Plus, Trash2 } from "lucide-react";
import { Alert, Button, Field, Input, Select, Textarea, cx } from "@/components/ui";
import { planejarParcelas } from "@/lib/campo/parcelas";
import { criarEnsaioWizard } from "../campo-actions";

type Trat = { codigo: string; descricao: string; testemunha: boolean };
const PASSOS = ["Dados do ensaio", "Tratamentos e delineamento", "Parcelas e revisão"] as const;

/**
 * Assistente em 3 passos: (1) dados de campo, (2) tratamentos + blocos, (3) prévia das parcelas e confirmação.
 * Valida cada passo antes de avançar; o servidor valida tudo de novo ao criar.
 */
export function WizardEnsaio({ culturas, fazendas, responsavel }: { culturas: { id: string; nome: string }[]; fazendas: { id: string; nome: string }[]; responsavel: string }) {
  const [passo, setPasso] = useState(0);
  const [d, setD] = useState({
    titulo: "",
    culture_id: culturas.find((c) => c.nome === "Soja")?.id ?? culturas[0]?.id ?? "",
    cultivar: "",
    farm_id: "",
    local_descricao: "",
    talhao: "",
    sistema: "",
    ciclo: "",
    data_plantio: "",
    data_emergencia: "",
    responsavel_tecnico: responsavel,
    avaliadores: "",
    objetivo_geral: "",
    area_util_parcela_m2: "",
  });
  const [trats, setTrats] = useState<Trat[]>([
    { codigo: "T1", descricao: "Testemunha", testemunha: true },
    { codigo: "T2", descricao: "", testemunha: false },
  ]);
  const [blocos, setBlocos] = useState(4);
  const [numeracao, setNumeracao] = useState<"bloco_centena" | "sequencial">("bloco_centena");
  const [sortear, setSortear] = useState(true);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  const plano = useMemo(() => planejarParcelas({ tratamentos: trats.length, blocos, numeracao, sortear, semente: d.titulo || "ensaio" }), [trats.length, blocos, numeracao, sortear, d.titulo]);
  const set = (k: keyof typeof d, v: string) => setD((x) => ({ ...x, [k]: v }));

  function validar(p: number): boolean {
    const e: Record<string, string> = {};
    if (p === 0) {
      if (d.titulo.trim().length < 3) e.titulo = "Informe o título (mínimo 3 caracteres).";
      if (!d.culture_id) e.culture_id = "Selecione a cultura.";
      if (d.data_plantio && d.data_emergencia && d.data_emergencia < d.data_plantio) e.data_emergencia = "A emergência não pode ser antes do plantio.";
      if (d.area_util_parcela_m2 && !(Number(d.area_util_parcela_m2.replace(",", ".")) > 0)) e.area_util_parcela_m2 = "Área inválida.";
    }
    if (p === 1) {
      const vistos = new Set<string>();
      trats.forEach((t, i) => {
        if (!t.codigo.trim()) e[`tratamentos.${i}.codigo`] = "Código obrigatório.";
        else if (vistos.has(t.codigo.trim())) e[`tratamentos.${i}.codigo`] = "Código repetido.";
        vistos.add(t.codigo.trim());
        if (!t.descricao.trim()) e[`tratamentos.${i}.descricao`] = "Descreva o tratamento.";
      });
      if (!trats.length) e.tratamentos = "Cadastre ao menos um tratamento.";
      if (blocos < 1 || blocos > 50) e.blocos = "Entre 1 e 50 blocos.";
      if (numeracao === "bloco_centena" && trats.length > 99) e.numeracao = "Com mais de 99 tratamentos use a numeração sequencial.";
    }
    setErros(e);
    return !Object.keys(e).length;
  }

  function criar() {
    if (!validar(0) || !validar(1)) return;
    start(async () => {
      const r = await criarEnsaioWizard({
        ...d,
        farm_id: d.farm_id || null,
        area_util_parcela_m2: d.area_util_parcela_m2 || null,
        avaliadores: d.avaliadores,
        tratamentos: trats.map((t) => ({ ...t, codigo: t.codigo.trim(), descricao: t.descricao.trim() })),
        blocos,
        numeracao,
        sortear,
      });
      if (r.ok && r.redirectTo) return router.push(r.redirectTo);
      setMsg(r.message);
      if (r.fieldErrors) {
        setErros(r.fieldErrors);
        const k = Object.keys(r.fieldErrors)[0] ?? "";
        setPasso(k.startsWith("tratamentos") || k === "blocos" || k === "numeracao" ? 1 : 0);
      }
    });
  }

  const err = (k: string) => erros[k];

  return (
    <div className="space-y-6">
      <ol className="grid gap-2 sm:grid-cols-3" aria-label="Passos">
        {PASSOS.map((p, i) => (
          <li key={p} aria-current={i === passo ? "step" : undefined} className={cx("flex items-center gap-2 rounded-xl border px-3 py-2 text-sm", i === passo ? "border-brand-700 bg-brand-50 font-semibold text-brand-900" : i < passo ? "border-brand-100 text-brand-800" : "border-border text-muted")}>
            <span className={cx("flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold", i < passo ? "bg-brand-600 text-white" : i === passo ? "bg-brand-800 text-white" : "bg-surface-muted")}>{i < passo ? <Check aria-hidden className="h-3.5 w-3.5" /> : i + 1}</span>
            {p}
          </li>
        ))}
      </ol>

      {passo === 0 && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Título do ensaio" name="titulo" required error={err("titulo")} className="sm:col-span-2">
            <Input name="titulo" value={d.titulo} onChange={(e) => set("titulo", e.target.value)} maxLength={400} aria-invalid={!!err("titulo")} placeholder="Ex.: Eficiência de fungicidas na soja — safra 2026/27" />
          </Field>
          <Field label="Cultura" name="culture_id" required error={err("culture_id")}>
            <Select name="culture_id" value={d.culture_id} onChange={(e) => set("culture_id", e.target.value)} options={culturas.map((c) => ({ value: c.id, label: c.nome }))} placeholder="Selecione…" />
          </Field>
          <Field label="Cultivar / híbrido" name="cultivar">
            <Input name="cultivar" value={d.cultivar} onChange={(e) => set("cultivar", e.target.value)} maxLength={160} />
          </Field>
          <Field label="Fazenda" name="farm_id">
            <Select name="farm_id" value={d.farm_id} onChange={(e) => set("farm_id", e.target.value)} options={fazendas.map((f) => ({ value: f.id, label: f.nome }))} placeholder="—" />
          </Field>
          <Field label="Talhão" name="talhao">
            <Input name="talhao" value={d.talhao} onChange={(e) => set("talhao", e.target.value)} maxLength={120} />
          </Field>
          <Field label="Local (descrição)" name="local_descricao" className="sm:col-span-2">
            <Input name="local_descricao" value={d.local_descricao} onChange={(e) => set("local_descricao", e.target.value)} maxLength={1000} placeholder="Município/UF, referência de acesso" />
          </Field>
          <Field label="Sistema" name="sistema">
            <Input name="sistema" value={d.sistema} onChange={(e) => set("sistema", e.target.value)} maxLength={120} placeholder="sequeiro, irrigado…" />
          </Field>
          <Field label="Ciclo / grupo de maturação" name="ciclo">
            <Input name="ciclo" value={d.ciclo} onChange={(e) => set("ciclo", e.target.value)} maxLength={80} />
          </Field>
          <Field label="Data de plantio" name="data_plantio">
            <Input type="date" name="data_plantio" value={d.data_plantio} onChange={(e) => set("data_plantio", e.target.value)} />
          </Field>
          <Field label="Emergência observada" name="data_emergencia" error={err("data_emergencia")} hint="Pode ser preenchida depois; é a base do DAE.">
            <Input type="date" name="data_emergencia" value={d.data_emergencia} onChange={(e) => set("data_emergencia", e.target.value)} />
          </Field>
          <Field label="Responsável técnico" name="responsavel_tecnico">
            <Input name="responsavel_tecnico" value={d.responsavel_tecnico} onChange={(e) => set("responsavel_tecnico", e.target.value)} maxLength={160} />
          </Field>
          <Field label="Avaliadores" name="avaliadores" hint="Separe por vírgula.">
            <Input name="avaliadores" value={d.avaliadores} onChange={(e) => set("avaliadores", e.target.value)} />
          </Field>
          <Field label="Área útil da parcela (m²)" name="area_util_parcela_m2" error={err("area_util_parcela_m2")}>
            <Input name="area_util_parcela_m2" inputMode="decimal" value={d.area_util_parcela_m2} onChange={(e) => set("area_util_parcela_m2", e.target.value)} />
          </Field>
          <Field label="Objetivo" name="objetivo_geral" className="sm:col-span-2">
            <Textarea name="objetivo_geral" value={d.objetivo_geral} onChange={(e) => set("objetivo_geral", e.target.value)} maxLength={4000} />
          </Field>
        </div>
      )}

      {passo === 1 && (
        <div className="space-y-4">
          {err("tratamentos") && <Alert tone="danger">{err("tratamentos")}</Alert>}
          <ul className="space-y-2" aria-label="Tratamentos">
            {trats.map((t, i) => (
              <li key={i} className="grid grid-cols-[90px_1fr_auto_auto] items-start gap-2 rounded-xl border border-border p-2">
                <div>
                  <Input aria-label={`Código do tratamento ${i + 1}`} value={t.codigo} maxLength={40} onChange={(e) => setTrats((l) => l.map((x, j) => (j === i ? { ...x, codigo: e.target.value } : x)))} aria-invalid={!!err(`tratamentos.${i}.codigo`)} className="h-10" />
                  {err(`tratamentos.${i}.codigo`) && <p className="mt-1 text-xs text-danger-600">{err(`tratamentos.${i}.codigo`)}</p>}
                </div>
                <div>
                  <Input aria-label={`Descrição do tratamento ${i + 1}`} value={t.descricao} maxLength={300} placeholder="Produto, dose e momento" onChange={(e) => setTrats((l) => l.map((x, j) => (j === i ? { ...x, descricao: e.target.value } : x)))} aria-invalid={!!err(`tratamentos.${i}.descricao`)} className="h-10" />
                  {err(`tratamentos.${i}.descricao`) && <p className="mt-1 text-xs text-danger-600">{err(`tratamentos.${i}.descricao`)}</p>}
                </div>
                <label className="flex h-10 items-center gap-1.5 text-xs">
                  <input type="checkbox" className="accent-brand-700" checked={t.testemunha} onChange={(e) => setTrats((l) => l.map((x, j) => (j === i ? { ...x, testemunha: e.target.checked } : x)))} /> Testemunha
                </label>
                <button type="button" aria-label={`Remover tratamento ${i + 1}`} disabled={trats.length === 1} onClick={() => setTrats((l) => l.filter((_, j) => j !== i))} className="flex h-10 items-center rounded-lg px-2 text-muted hover:bg-danger-100 hover:text-danger-600 disabled:opacity-40">
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
          <Button type="button" variant="secondary" size="sm" disabled={trats.length >= 200} onClick={() => setTrats((l) => [...l, { codigo: `T${l.length + 1}`, descricao: "", testemunha: false }])}>
            <Plus aria-hidden className="h-4 w-4" /> Adicionar tratamento
          </Button>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Blocos (repetições)" name="blocos" error={err("blocos")}>
              <Input type="number" name="blocos" min={1} max={50} value={blocos} onChange={(e) => setBlocos(Math.max(0, Math.min(50, Number(e.target.value) || 0)))} />
            </Field>
            <Field label="Numeração das parcelas" name="numeracao" error={err("numeracao")}>
              <Select name="numeracao" value={numeracao} onChange={(e) => setNumeracao(e.target.value as typeof numeracao)} options={[{ value: "bloco_centena", label: "Bloco + ordem (101, 102… 201…)" }, { value: "sequencial", label: "Sequencial (1, 2, 3…)" }]} />
            </Field>
            <label className="flex items-center gap-2 self-end pb-3 text-sm">
              <input type="checkbox" className="h-4 w-4 accent-brand-700" checked={sortear} onChange={(e) => setSortear(e.target.checked)} /> Sortear tratamentos em cada bloco
            </label>
          </div>
        </div>
      )}

      {passo === 2 && (
        <div className="space-y-4">
          <p className="text-sm">
            <strong>{plano.length}</strong> parcelas = {trats.length} tratamento(s) × {blocos} bloco(s). {sortear ? "Ordem sorteada por bloco (reprodutível)." : "Ordem fixa."} Você pode importar uma planilha depois para ajustar.
          </p>
          <div className="max-h-96 overflow-auto rounded-xl border border-border">
            <table className="w-full text-sm">
              <caption className="sr-only">Prévia das parcelas</caption>
              <thead className="sticky top-0 bg-surface-muted text-left text-xs font-semibold text-muted">
                <tr>
                  <th className="px-3 py-2">Parcela</th>
                  <th className="px-3 py-2">Bloco</th>
                  <th className="px-3 py-2">Tratamento</th>
                </tr>
              </thead>
              <tbody>
                {plano.slice(0, 300).map((p) => (
                  <tr key={p.codigo} className="border-t border-border/60">
                    <td className="px-3 py-1 font-semibold">{p.codigo}</td>
                    <td className="px-3 py-1">{p.bloco}</td>
                    <td className="px-3 py-1">
                      {trats[p.tratIdx]?.codigo} — {trats[p.tratIdx]?.descricao}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {plano.length > 300 && <p className="text-xs text-muted">Mostrando 300 de {plano.length}.</p>}
        </div>
      )}

      {msg && <Alert tone="danger">{msg}</Alert>}

      <div className="flex flex-wrap justify-between gap-2 border-t border-border pt-4">
        <Button type="button" variant="secondary" disabled={passo === 0 || pending} onClick={() => setPasso(passo - 1)}>
          <ArrowLeft aria-hidden className="h-4 w-4" /> Voltar
        </Button>
        {passo < 2 ? (
          <Button type="button" onClick={() => validar(passo) && setPasso(passo + 1)}>
            Continuar <ArrowRight aria-hidden className="h-4 w-4" />
          </Button>
        ) : (
          <Button type="button" onClick={criar} disabled={pending}>
            {pending ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : <Check aria-hidden className="h-4 w-4" />} Criar ensaio com {plano.length} parcelas
          </Button>
        )}
      </div>
    </div>
  );
}
