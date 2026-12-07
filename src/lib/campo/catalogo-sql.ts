import { CATALOGO } from "./catalogo";

export const MIGRACAO_CATALOGO = "supabase/migrations/20261206000016_ensaios_campo.sql";

const q = (s: string) => `'${s.replace(/'/g, "''")}'`;

/** SQL idempotente que semeia o catálogo global (organization_id nulo). */
export function catalogoSql(): string {
  const out: string[] = [];
  CATALOGO.forEach((c, ci) => {
    out.push(
      `insert into public.cultures (organization_id, codigo, nome, descricao, ordem) values (null, ${q(c.codigo)}, ${q(c.nome)}, ${q(c.descricao)}, ${ci + 1}) on conflict do nothing;`,
    );
    c.estadios.forEach((e, ei) => {
      out.push(
        `insert into public.stage_templates (organization_id, culture_id, ordem, codigo, nome, dae_min, dae_max, grupo_manejo, foco_avaliacao, criterio_decisao, colunas) ` +
          `select null, id, ${ei + 1}, ${q(e.codigo)}, ${q(e.nome)}, ${e.dae_min}, ${e.dae_max}, ${q(e.grupo_manejo)}, ${q(e.foco_avaliacao)}, ${q(e.criterio_decisao)}, ${q(JSON.stringify(e.colunas))}::jsonb ` +
          `from public.cultures where organization_id is null and codigo = ${q(c.codigo)} on conflict do nothing;`,
      );
    });
  });
  return out.join("\n");
}
