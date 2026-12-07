import type { Metadata } from "next";
import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { Card, CardBody, PageHeader } from "@/components/ui";
import { listarCulturas } from "@/lib/data/campo";
import { listFarms } from "@/lib/data/lookups";
import { WizardEnsaio } from "./wizard";

export const metadata: Metadata = { title: "Novo ensaio em campo" };

export default async function NovoEnsaioPage() {
  const ctx = await requirePermission("experimentos.criar");
  const [culturas, farms] = await Promise.all([listarCulturas(ctx.supabase), listFarms(ctx)]);
  return (
    <>
      <PageHeader
        title="Novo ensaio em campo"
        breadcrumbs={[{ href: "/app/experimentos", label: "Experimentos" }, { label: "Novo ensaio" }]}
        description={
          <>
            Três passos: dados do ensaio, tratamentos e parcelas. Para o cadastro completo de um experimento de pesquisa, use o{" "}
            <Link href="/app/experimentos/novo" className="font-semibold text-brand-800 underline">
              formulário detalhado
            </Link>
            .
          </>
        }
      />
      <Card>
        <CardBody className="py-6">
          <WizardEnsaio culturas={culturas.map((c) => ({ id: c.id, nome: c.nome }))} fazendas={(farms ?? []).map((f) => ({ id: f.id, nome: f.nome }))} responsavel={ctx.nome} />
        </CardBody>
      </Card>
    </>
  );
}
