import "server-only";
import { notFound } from "next/navigation";
import { requireContext } from "@/lib/auth";
import { carregarEnsaioCampo } from "@/lib/data/campo";
import { myExperimentAccess } from "@/lib/data/lookups";
import { can, canWriteExperiment } from "@/lib/permissions";

/** Carrega o ensaio para as telas de campo e calcula o que a pessoa pode fazer (o banco repete as regras na RLS). */
export async function paginaCampo(id: string) {
  const ctx = await requireContext();
  const ens = await carregarEnsaioCampo(ctx.supabase, ctx.orgId, id);
  if (!ens) notFound();
  const access = await myExperimentAccess(ctx, id);
  const podeEditar = canWriteExperiment(ctx.roles, ens.exp.nivel_acesso, access) && !ens.exp.archived_at;
  const podeLancar = (podeEditar || can(ctx.roles, "visitas.gerenciar")) && !ens.exp.archived_at;
  return { ctx, ens, podeEditar, podeLancar };
}
