import type { ReactNode } from "react";
import { Tabs } from "@/components/ui";

export type AbaCampo = "visao" | "parcelas" | "resultados";

export function CampoNav({ expId, atual, contagem }: { expId: string; atual: AbaCampo; contagem?: { parcelas?: number } }) {
  const base = `/app/experimentos/${expId}/campo`;
  return (
    <Tabs
      current={atual}
      tabs={[
        { key: "visao", label: "Linha do tempo", href: base },
        { key: "parcelas", label: "Parcelas e tratamentos", href: `${base}/parcelas`, count: contagem?.parcelas },
        { key: "resultados", label: "Resultados e pódio", href: `${base}/resultados` },
      ]}
    />
  );
}

/** Dica contextual discreta (aparece ao lado das ações mais usadas). */
export function Dica({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-start gap-1.5 text-xs leading-relaxed text-muted">
      <span aria-hidden className="mt-px inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-accent-100 text-[10px] font-bold text-accent-600">
        ?
      </span>
      <span>{children}</span>
    </p>
  );
}
