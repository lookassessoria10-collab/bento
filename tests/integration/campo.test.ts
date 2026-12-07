import { beforeAll, describe, expect, it } from "vitest";
import { resolveShare } from "../../src/lib/data/share";
import { newShareToken } from "../../src/lib/share";
import type { Json } from "../../src/lib/supabase/database.types";
import { as, orgId, service, tag, type DB } from "./helpers";

// Ensaios em campo contra o Supabase LOCAL (seed com “Meraki Soja 2026–2027”): RLS, gatilhos de coerência,
// gravação em lote em escala e escopo do link do cliente (servidor recorta; IDs opacos; sem texto livre).
let ORG: string;
let EXP: string;
let trat: { id: string; codigo: string | null }[];

beforeAll(async () => {
  ORG = await orgId();
  const sb = service();
  const { data: e } = await sb.from("experiments").select("id").eq("organization_id", ORG).like("titulo", "Meraki Soja 2026%").single();
  if (!e) throw new Error("Seed do ensaio Meraki Soja ausente: rode npm run db:reset");
  EXP = e.id;
  trat = (await sb.from("experiment_treatments").select("id, codigo").eq("experiment_id", EXP).order("ordem")).data ?? [];
}, 60_000);

describe("seed realista", () => {
  it("32 parcelas, 8 tratamentos, 6 visitas por estádio com avaliações", async () => {
    const sb = service();
    const [{ count: parcelas }, { count: avals }, { data: visitas }] = await Promise.all([
      sb.from("experiment_plots").select("id", { count: "exact", head: true }).eq("experiment_id", EXP),
      sb.from("plot_assessments").select("id", { count: "exact", head: true }).eq("experiment_id", EXP),
      sb.from("visit_records").select("dae_real, stage_template_id").eq("experiment_id", EXP).not("stage_template_id", "is", null),
    ]);
    expect(parcelas).toBe(32);
    expect(trat).toHaveLength(8);
    expect(visitas).toHaveLength(6);
    expect(avals).toBe(32 * 6);
  });
});

describe("RLS e coerência", () => {
  it("outra organização não enxerga parcelas nem avaliações", async () => {
    const outra = await as("outraorg");
    const { data: p } = await outra.from("experiment_plots").select("id").eq("experiment_id", EXP);
    const { data: a } = await outra.from("plot_assessments").select("id").eq("experiment_id", EXP);
    expect(p ?? []).toHaveLength(0);
    expect(a ?? []).toHaveLength(0);
  });
  it("leitor lê, mas não grava avaliação", async () => {
    const leitor = await as("leitor");
    const { data: rec } = await service().from("visit_records").select("id").eq("experiment_id", EXP).limit(1).single();
    const { data: plot } = await service().from("experiment_plots").select("id").eq("experiment_id", EXP).limit(1).single();
    const { error } = await leitor.from("plot_assessments").upsert({ organization_id: ORG, experiment_id: EXP, visit_record_id: rec!.id, plot_id: plot!.id, valores: {} }, { onConflict: "visit_record_id,plot_id" });
    expect(error).toBeTruthy();
  });
  it("gatilho recusa avaliação de parcela de outro ensaio", async () => {
    const sb = service();
    const { data: outro } = await sb.from("experiment_plots").select("id, experiment_id").neq("experiment_id", EXP).limit(1).maybeSingle();
    if (!outro) return; // sem outro ensaio com parcelas no banco local
    const { data: rec } = await sb.from("visit_records").select("id").eq("experiment_id", EXP).limit(1).single();
    const { error } = await sb.from("plot_assessments").insert({ organization_id: ORG, experiment_id: EXP, visit_record_id: rec!.id, plot_id: outro.id, valores: {} });
    expect(error).toBeTruthy();
  });
});

describe("escala: 2.000+ parcelas", () => {
  let tmp: string;
  let coord: DB;
  beforeAll(async () => {
    coord = await as("coordenacao");
    const { data, error } = await coord
      .from("experiments")
      .insert({ organization_id: ORG, titulo: `Escala ${tag()}`, descricao: "teste de escala", codigo: "", codigo_seq: 0, is_demo: true })
      .select("id")
      .single();
    if (error) throw error;
    tmp = data.id;
  });
  it("grava 2.100 parcelas em lotes e lê todas paginando (limite de 1.000 do PostgREST)", async () => {
    const rows = Array.from({ length: 2100 }, (_, i) => ({ organization_id: ORG, experiment_id: tmp, codigo: String(10001 + i), bloco: Math.floor(i / 100) + 1, ordem: i }));
    for (let i = 0; i < rows.length; i += 500) {
      const { error } = await coord.from("experiment_plots").upsert(rows.slice(i, i + 500), { onConflict: "experiment_id,codigo" });
      expect(error).toBeNull();
    }
    // reenvio idempotente (upsert)
    const { error: again } = await coord.from("experiment_plots").upsert(rows.slice(0, 500), { onConflict: "experiment_id,codigo" });
    expect(again).toBeNull();
    let total = 0;
    for (let from = 0; ; from += 1000) {
      const { data } = await coord.from("experiment_plots").select("id").eq("experiment_id", tmp).order("ordem").range(from, from + 999);
      total += data?.length ?? 0;
      if (!data || data.length < 1000) break;
    }
    expect(total).toBe(2100);
    const { data: busca } = await coord.from("experiment_plots").select("codigo").eq("experiment_id", tmp).ilike("codigo", "%2099%");
    expect(busca?.map((b) => b.codigo)).toContain("12099");
  }, 120_000);
});

describe("link do cliente com escopo do ensaio", () => {
  async function criar(cfg: Record<string, unknown>) {
    const coord = await as("coordenacao");
    const { token, hash } = newShareToken();
    const { error } = await coord.rpc("share_link_create", {
      p_org: ORG,
      p_nome: `Cliente ${tag()}`,
      p_publico: "gestor_fazenda",
      p_token_hash: hash,
      p_expira_em: new Date(Date.now() + 86_400_000).toISOString(),
      p_config: { titulo: "Resultados do ensaio", subtitulo: "", secoes: ["ensaio_campo"], experimentos: [EXP], de: null, ate: null, ensaio_campo: EXP, tratamentos: [], parcelas: [], ...cfg } as Json,
    });
    if (error) throw error;
    return token;
  }

  it("só os tratamentos permitidos chegam ao navegador, com IDs opacos e sem texto livre", async () => {
    const t1 = trat.find((t) => t.codigo === "T1")!.id;
    const t5 = trat.find((t) => t.codigo === "T5")!.id;
    const r = await resolveShare(await criar({ tratamentos: [t1, t5] }), null);
    expect(r.status).toBe("ok");
    if (r.status !== "ok") return;
    const c = r.dto.campo!;
    expect(c.tratamentos.map((t) => t.nome.slice(0, 2)).sort()).toEqual(["T1", "T5"]);
    expect(c.obs.length).toBe(2 * 4 * 6);
    expect(new Set(c.obs.map((o) => o.tratamento_id))).toEqual(new Set(c.tratamentos.map((t) => t.id)));
    const json = JSON.stringify(r.dto.campo);
    expect(json).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i); // nenhum UUID interno
    expect(json).not.toContain("Reboleira"); // descrição de ocorrência (texto livre) não sai
    expect(c.estadios.every((e) => e.colunas.every((col) => col.tipo !== "texto"))).toBe(true);
  });

  it("parcelas permitidas recortam as observações; período fora da safra não traz nada", async () => {
    const { data: ps } = await service().from("experiment_plots").select("id").eq("experiment_id", EXP).order("codigo").limit(3);
    const r = await resolveShare(await criar({ parcelas: ps!.map((p) => p.id) }), null);
    if (r.status !== "ok") throw new Error(r.status);
    expect(r.dto.campo!.parcelas).toHaveLength(3);
    expect(r.dto.campo!.totalParcelas).toBe(3);
    expect(r.dto.campo!.obs).toHaveLength(3 * 6);
    const vazio = await resolveShare(await criar({ de: "2020-01-01", ate: "2020-12-31" }), null);
    if (vazio.status !== "ok") throw new Error(vazio.status);
    expect(vazio.dto.campo!.obs).toHaveLength(0);
  });

  it("configuração com a seção mas sem ensaio é recusada pelo esquema", async () => {
    await expect(criar({ ensaio_campo: null })).resolves.toBeTruthy(); // o banco guarda; o esquema da aplicação recusa ao ler
    const { shareConfigSchema } = await import("../../src/lib/share-config");
    expect(shareConfigSchema.safeParse({ titulo: "abc", secoes: ["ensaio_campo"], ensaio_campo: null }).success).toBe(false);
  });
});
