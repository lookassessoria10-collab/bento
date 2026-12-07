"use client";

import dynamic from "next/dynamic";

/** O lançamento lê o rascunho do aparelho (localStorage): renderiza só no navegador para não divergir do HTML do servidor. */
export const LancamentoCliente = dynamic(() => import("./lancamento").then((m) => m.Lancamento), {
  ssr: false,
  loading: () => <p className="rounded-2xl border border-border bg-surface p-6 text-sm text-muted">Carregando parcelas…</p>,
});
