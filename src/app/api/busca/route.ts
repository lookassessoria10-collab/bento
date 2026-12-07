// Busca rápida da paleta Ctrl/Cmd+K. Sob RLS (cliente do usuário) e filtrada pela organização atual:
// cada consulta só devolve o que a pessoa já pode ver. Poucos campos, poucos itens, sem dados pessoais além do nome.
import { getContext } from "@/lib/auth";

export const runtime = "nodejs";

export type ItemBusca = { tipo: "ensaio" | "parcela" | "visita" | "arquivo" | "tratamento"; titulo: string; detalhe: string | null; href: string };

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function GET(req: Request) {
  const ctx = await getContext();
  if (!ctx?.orgId) return json({ itens: [] }, 401);
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim().slice(0, 80);
  const term = q.replace(/[%,()*\\.:"']/g, " ").trim();
  if (term.length < 2) return json({ itens: [] });
  const like = `%${term}%`;
  const db = ctx.supabase;
  const [exps, plots, trats, visits, files] = await Promise.all([
    db
      .from("experiments")
      .select("id, codigo, titulo, cultivar, talhao")
      .eq("organization_id", ctx.orgId)
      .is("archived_at", null)
      .or(`titulo.ilike.${like},codigo.ilike.${like},cultivar.ilike.${like},talhao.ilike.${like},area_tematica.ilike.${like}`)
      .limit(8),
    db.from("experiment_plots").select("id, codigo, experiment_id, experiments!inner(codigo)").eq("organization_id", ctx.orgId).ilike("codigo", like).limit(6),
    db.from("experiment_treatments").select("id, codigo, descricao, experiment_id, experiments!inner(codigo)").eq("organization_id", ctx.orgId).or(`descricao.ilike.${like},codigo.ilike.${like}`).limit(6),
    db.from("visit_schedules").select("id, titulo, data_hora").eq("organization_id", ctx.orgId).ilike("titulo", like).order("data_hora", { ascending: false }).limit(5),
    db.from("files").select("id, nome_amigavel").eq("organization_id", ctx.orgId).is("deleted_at", null).ilike("nome_amigavel", like).limit(5),
  ]);
  const cod = (r: unknown) => (r as { codigo?: string } | null)?.codigo ?? "";
  const itens: ItemBusca[] = [
    ...(exps.data ?? []).map((e) => ({ tipo: "ensaio" as const, titulo: `${e.codigo} · ${e.titulo}`, detalhe: [e.cultivar, e.talhao && `talhão ${e.talhao}`].filter(Boolean).join(" · ") || null, href: `/app/experimentos/${e.id}` })),
    ...(plots.data ?? []).map((p) => ({ tipo: "parcela" as const, titulo: `Parcela ${p.codigo}`, detalhe: cod(p.experiments), href: `/app/experimentos/${p.experiment_id}/campo/parcelas?q=${encodeURIComponent(p.codigo)}` })),
    ...(trats.data ?? []).map((t) => ({ tipo: "tratamento" as const, titulo: t.codigo ? `${t.codigo} — ${t.descricao}` : t.descricao, detalhe: cod(t.experiments), href: `/app/experimentos/${t.experiment_id}/campo/resultados?tratamento=${t.id}` })),
    ...(visits.data ?? []).map((v) => ({ tipo: "visita" as const, titulo: v.titulo, detalhe: v.data_hora ? new Date(v.data_hora).toLocaleDateString("pt-BR", { timeZone: "America/Bahia" }) : null, href: `/app/visitas/${v.id}` })),
    ...(files.data ?? []).map((f) => ({ tipo: "arquivo" as const, titulo: f.nome_amigavel, detalhe: null, href: `/app/biblioteca/${f.id}` })),
  ];
  return json({ itens });
}
