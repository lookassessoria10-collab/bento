"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { FileSpreadsheet, Loader2, Upload } from "lucide-react";
import { Alert, Button, Table, Td, Th } from "@/components/ui";
import { lerArquivoPlanilha } from "@/lib/campo/ler-arquivo";
import { lerAvaliacoes, lerParcelas, type ErroLinha } from "@/lib/campo/planilha";
import type { Coluna } from "@/lib/campo/colunas";
import { importarAvaliacoes, importarParcelas } from "../../campo-actions";

type Props =
  | { tipo: "parcelas"; experimentId: string; modeloHref: string }
  | { tipo: "avaliacoes"; recordId: string; colunas: Coluna[]; parcelas: string[]; modeloHref: string };

/**
 * Importação com prévia: o arquivo é lido e validado no navegador (mesmas regras Zod do servidor);
 * só com zero erros o botão de gravar aparece. O servidor valida de novo antes do upsert em lote.
 */
export function ImportadorPlanilha(props: Props) {
  const [arquivo, setArquivo] = useState<string | null>(null);
  const [rows, setRows] = useState<Record<string, unknown>[] | null>(null);
  const [erros, setErros] = useState<ErroLinha[]>([]);
  const [resumo, setResumo] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  async function onFile(f: File | undefined) {
    setMsg(null);
    setRows(null);
    setErros([]);
    setResumo(null);
    if (!f) return;
    setArquivo(f.name);
    try {
      const data = await lerArquivoPlanilha(f);
      if (!data.length) return setMsg({ ok: false, text: "Arquivo sem linhas de dados." });
      if (props.tipo === "parcelas") {
        const r = lerParcelas(data);
        setErros(r.erros);
        setResumo(`${r.linhas.length} parcela(s) válidas · ${r.tratamentos.length} tratamento(s)`);
      } else {
        const r = lerAvaliacoes(data, props.colunas, props.parcelas);
        setErros(r.erros);
        setResumo(`${r.linhas.length} parcela(s) com valores válidos`);
      }
      setRows(data);
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : "Não foi possível ler o arquivo." });
    }
  }

  function gravar() {
    if (!rows) return;
    start(async () => {
      const r = props.tipo === "parcelas" ? await importarParcelas({ experiment_id: props.experimentId, rows }) : await importarAvaliacoes({ record_id: props.recordId, rows });
      setMsg({ ok: r.ok, text: r.message });
      if (r.erros) setErros(r.erros);
      if (r.ok) {
        setRows(null);
        setResumo(null);
        router.refresh();
      }
    });
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-border-strong bg-surface px-4 text-sm font-semibold shadow-soft hover:border-brand-500/50">
          <Upload aria-hidden className="h-4 w-4" />
          {arquivo ? "Trocar arquivo" : "Escolher planilha (.xlsx ou .csv)"}
          <input type="file" accept=".xlsx,.csv,text/csv" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} />
        </label>
        <a href={`${props.modeloHref}&formato=xlsx`} className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-800 hover:underline">
          <FileSpreadsheet aria-hidden className="h-4 w-4" /> Modelo .xlsx
        </a>
        <a href={`${props.modeloHref}&formato=csv`} className="text-sm font-semibold text-brand-800 hover:underline">
          Modelo .csv
        </a>
      </div>
      {arquivo && <p className="text-xs text-muted">Arquivo: {arquivo}</p>}
      {resumo && (
        <p className="text-sm">
          <strong>Prévia:</strong> {resumo}
          {erros.length > 0 && <span className="text-danger-600"> · {erros.length} erro(s)</span>}
        </p>
      )}
      {erros.length > 0 && (
        <div className="max-h-72 overflow-auto rounded-xl border border-danger-600/20">
          <Table caption="Erros encontrados na planilha">
            <thead>
              <tr>
                <Th>Linha</Th>
                <Th>Campo</Th>
                <Th>Problema</Th>
              </tr>
            </thead>
            <tbody>
              {erros.slice(0, 300).map((e, i) => (
                <tr key={i}>
                  <Td className="tabular">{e.linha || "—"}</Td>
                  <Td>{e.campo}</Td>
                  <Td className="text-danger-600">{e.mensagem}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </div>
      )}
      {rows && erros.length === 0 && (
        <Button type="button" onClick={gravar} disabled={pending}>
          {pending && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />}
          {props.tipo === "parcelas" ? "Gravar parcelas e tratamentos" : "Gravar avaliações na visita"}
        </Button>
      )}
      {msg && (
        <Alert tone={msg.ok ? "success" : "danger"}>
          {msg.text}
        </Alert>
      )}
    </div>
  );
}
