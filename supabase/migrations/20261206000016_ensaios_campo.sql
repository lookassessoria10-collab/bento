-- =============================================================================
-- Bento — gestão de ensaios em campo
--   culturas e estádios fenológicos (templates com 4 colunas tipadas), dados de campo do ensaio,
--   parcelas (2.000+ por ensaio), avaliações por parcela (manual / planilha / foto com OCR),
--   decisões de manejo por visita e trilha das fichas digitalizadas.
-- Tudo aditivo: nenhuma coluna existente muda de tipo e nenhum dado é apagado.
-- Reversão (somente se nada tiver sido lançado):
--   drop table public.plot_assessments, public.management_decisions, public.field_sheet_scans,
--     public.experiment_plots, public.stage_templates, public.cultures cascade;
--   alter table public.experiments drop column culture_id, ...; alter table public.visit_records drop column stage_template_id, ...
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Culturas e templates de estádio (organization_id nulo = catálogo global, só leitura)
-- ---------------------------------------------------------------------------
create table public.cultures (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations (id) on delete cascade,
  codigo text not null check (codigo ~ '^[a-z0-9_]{2,40}$'),
  nome text not null check (char_length(nome) between 2 and 80),
  descricao text check (char_length(descricao) <= 500),
  ordem int not null default 0,
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  unique nulls not distinct (organization_id, codigo)
);

create table public.stage_templates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations (id) on delete cascade,
  culture_id uuid not null references public.cultures (id) on delete cascade,
  ordem int not null default 0,
  codigo text not null check (char_length(codigo) between 1 and 12),
  nome text not null check (char_length(nome) between 2 and 120),
  dae_min int not null check (dae_min between -60 and 400),
  dae_max int not null check (dae_max between -60 and 400),
  grupo_manejo text not null check (char_length(grupo_manejo) between 2 and 80),
  foco_avaliacao text not null check (char_length(foco_avaliacao) between 2 and 300),
  criterio_decisao text not null check (char_length(criterio_decisao) between 2 and 500),
  -- exatamente 4 colunas tipadas: [{key, label, tipo: numero|escala|texto, unidade?, min?, max?, casas?, rotulos?}]
  colunas jsonb not null check (jsonb_typeof(colunas) = 'array' and jsonb_array_length(colunas) = 4),
  created_at timestamptz not null default now(),
  check (dae_max >= dae_min),
  unique (culture_id, codigo)
);
create index stage_templates_culture_idx on public.stage_templates (culture_id, ordem);

-- ---------------------------------------------------------------------------
-- 2. Dados de campo do ensaio (protocolo e croqui ficam em files: tipo 'protocolo' / 'mapa')
-- ---------------------------------------------------------------------------
alter table public.experiments
  add column if not exists culture_id uuid references public.cultures (id),
  add column if not exists talhao text check (char_length(talhao) <= 120),
  add column if not exists cultivar text check (char_length(cultivar) <= 160),
  add column if not exists sistema text check (char_length(sistema) <= 120),
  add column if not exists ciclo text check (char_length(ciclo) <= 80),
  add column if not exists data_plantio date,
  add column if not exists data_emergencia date,
  add column if not exists responsavel_tecnico text check (char_length(responsavel_tecnico) <= 160),
  add column if not exists avaliadores text[] not null default '{}' check (cardinality(avaliadores) <= 30),
  add column if not exists area_util_parcela_m2 numeric(10, 2) check (area_util_parcela_m2 is null or area_util_parcela_m2 > 0),
  -- [{coluna, estadio, sentido: maior|menor, rotulo}] — critérios do pódio/ranking
  add column if not exists criterios_ranking jsonb not null default '[]' check (jsonb_typeof(criterios_ranking) = 'array' and jsonb_array_length(criterios_ranking) <= 10);
alter table public.experiments add constraint experiments_emergencia_apos_plantio
  check (data_emergencia is null or data_plantio is null or data_emergencia >= data_plantio) not valid;
create index if not exists experiments_culture_idx on public.experiments (culture_id);

-- tratamentos: chave composta para referência a partir das parcelas; marcação de testemunha
alter table public.experiment_treatments
  add column if not exists testemunha boolean not null default false,
  add column if not exists updated_at timestamptz not null default now();
alter table public.experiment_treatments add constraint experiment_treatments_id_org_key unique (id, organization_id);
create index if not exists experiment_treatments_exp_idx on public.experiment_treatments (experiment_id, ordem);
-- código único por ensaio quando não há duplicatas históricas (o app também confere antes do lote)
do $$
begin
  if not exists (
    select 1 from public.experiment_treatments where codigo is not null group by experiment_id, codigo having count(*) > 1
  ) then
    create unique index experiment_treatments_exp_codigo_key on public.experiment_treatments (experiment_id, codigo);
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 3. Parcelas
-- ---------------------------------------------------------------------------
create table public.experiment_plots (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  experiment_id uuid not null,
  codigo text not null check (codigo ~ '^[A-Za-z0-9._/-]{1,20}$'),
  bloco int check (bloco is null or bloco between 0 and 1000),
  treatment_id uuid,
  ordem int not null default 0,
  area_util_m2 numeric(10, 2) check (area_util_m2 is null or area_util_m2 > 0),
  observacoes text check (char_length(observacoes) <= 500),
  ativa boolean not null default true,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id),
  unique (experiment_id, codigo),
  unique (id, organization_id),
  foreign key (experiment_id, organization_id) references public.experiments (id, organization_id) on delete cascade,
  foreign key (treatment_id, organization_id) references public.experiment_treatments (id, organization_id) on delete set null (treatment_id)
);
create index experiment_plots_exp_idx on public.experiment_plots (experiment_id, ordem, codigo);
create index experiment_plots_treat_idx on public.experiment_plots (treatment_id);

-- tratamento da parcela precisa ser do mesmo ensaio
create or replace function private.guard_plot()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.treatment_id is not null and not exists (
    select 1 from public.experiment_treatments t where t.id = new.treatment_id and t.experiment_id = new.experiment_id
  ) then
    raise exception 'Tratamento não pertence a este ensaio' using errcode = '23514';
  end if;
  new.updated_at := now();
  if private.is_api_client() then new.updated_by := auth.uid(); end if;
  return new;
end $$;
create trigger t_plots_guard before insert or update on public.experiment_plots
  for each row execute function private.guard_plot();

-- ---------------------------------------------------------------------------
-- 4. Visitas: estádio esperado (template) × observado, DAE real, avaliador, talhão e clima
-- ---------------------------------------------------------------------------
alter table public.visit_records
  add column if not exists stage_template_id uuid references public.stage_templates (id),
  add column if not exists estadio_observado text check (char_length(estadio_observado) <= 40),
  add column if not exists dae_real int check (dae_real is null or dae_real between -60 and 400),
  add column if not exists avaliador text check (char_length(avaliador) <= 160),
  add column if not exists talhao text check (char_length(talhao) <= 120),
  add column if not exists temperatura_c numeric(4, 1) check (temperatura_c is null or temperatura_c between -10 and 55),
  add column if not exists umidade_ar_pct numeric(4, 1) check (umidade_ar_pct is null or umidade_ar_pct between 0 and 100),
  add column if not exists chuva_mm numeric(6, 1) check (chuva_mm is null or chuva_mm between 0 and 1000),
  add column if not exists vento text check (char_length(vento) <= 80),
  add column if not exists condicao_solo text check (char_length(condicao_solo) <= 120);
create index if not exists visit_records_stage_idx on public.visit_records (experiment_id, stage_template_id);

-- ---------------------------------------------------------------------------
-- 5. Fichas digitalizadas (foto do caderno → extração por visão computacional → conferência humana)
-- ---------------------------------------------------------------------------
create table public.field_sheet_scans (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  experiment_id uuid not null,
  visit_record_id uuid,
  stage_template_id uuid references public.stage_templates (id),
  file_id uuid,
  pagina int check (pagina is null or pagina between 1 and 1000),
  faixa text check (char_length(faixa) <= 60),
  modelo text check (char_length(modelo) <= 80),
  simulado boolean not null default false,
  status text not null default 'extraido' check (status in ('extraido', 'confirmado', 'descartado', 'erro')),
  resultado jsonb check (resultado is null or jsonb_typeof(resultado) = 'object'),
  erro text check (char_length(erro) <= 1000),
  linhas_salvas int check (linhas_salvas is null or linhas_salvas >= 0),
  is_demo boolean not null default false,
  created_by uuid references public.profiles (id) default auth.uid(),
  created_at timestamptz not null default now(),
  confirmado_por uuid references public.profiles (id),
  confirmado_em timestamptz,
  unique (id, organization_id),
  foreign key (experiment_id, organization_id) references public.experiments (id, organization_id) on delete cascade,
  foreign key (visit_record_id, organization_id) references public.visit_records (id, organization_id) on delete set null (visit_record_id),
  foreign key (file_id, organization_id) references public.files (id, organization_id) on delete set null (file_id)
);
create index field_sheet_scans_exp_idx on public.field_sheet_scans (experiment_id, created_at desc);

-- ---------------------------------------------------------------------------
-- 6. Avaliações por parcela (valores das 4 colunas do estádio; validados também no app com Zod)
-- ---------------------------------------------------------------------------
create table public.plot_assessments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  experiment_id uuid not null,
  visit_record_id uuid not null,
  plot_id uuid not null,
  stage_template_id uuid references public.stage_templates (id),
  valores jsonb not null default '{}' check (jsonb_typeof(valores) = 'object' and pg_column_size(valores) <= 4096),
  ocorrencia boolean not null default false,
  ocorrencia_descricao text check (char_length(ocorrencia_descricao) <= 300),
  observacao text check (char_length(observacao) <= 300),
  origem text not null default 'manual' check (origem in ('manual', 'planilha', 'foto_ocr')),
  confianca_ocr numeric(4, 3) check (confianca_ocr is null or confianca_ocr between 0 and 1),
  scan_id uuid,
  is_demo boolean not null default false,
  created_by uuid references public.profiles (id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id),
  updated_at timestamptz not null default now(),
  unique (visit_record_id, plot_id),
  foreign key (experiment_id, organization_id) references public.experiments (id, organization_id) on delete cascade,
  foreign key (visit_record_id, organization_id) references public.visit_records (id, organization_id) on delete cascade,
  foreign key (plot_id, organization_id) references public.experiment_plots (id, organization_id) on delete cascade,
  foreign key (scan_id, organization_id) references public.field_sheet_scans (id, organization_id) on delete set null (scan_id),
  check (origem = 'foto_ocr' or confianca_ocr is null)
);
create index plot_assessments_exp_idx on public.plot_assessments (experiment_id, stage_template_id);
create index plot_assessments_plot_idx on public.plot_assessments (plot_id);

-- ---------------------------------------------------------------------------
-- 7. Decisões de manejo (1 por ficha de visita)
-- ---------------------------------------------------------------------------
create table public.management_decisions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  experiment_id uuid not null,
  visit_record_id uuid not null unique,
  aplicar_defensivo boolean not null default false,
  reavaliar boolean not null default false,
  coletar_amostra boolean not null default false,
  comunicar_cliente boolean not null default false,
  produto text check (char_length(produto) <= 200),
  dose text check (char_length(dose) <= 120),
  justificativa text check (char_length(justificativa) <= 1000),
  responsavel text check (char_length(responsavel) <= 160),
  prazo date,
  observacoes text check (char_length(observacoes) <= 1000),
  is_demo boolean not null default false,
  created_by uuid references public.profiles (id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id),
  updated_at timestamptz not null default now(),
  foreign key (experiment_id, organization_id) references public.experiments (id, organization_id) on delete cascade,
  foreign key (visit_record_id, organization_id) references public.visit_records (id, organization_id) on delete cascade
);

-- lançamentos só enquanto a ficha está aberta; parcela, ficha e scan do mesmo ensaio
create or replace function private.guard_field_entry()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_status public.record_status; v_exp uuid;
begin
  select r.status, r.experiment_id into v_status, v_exp from public.visit_records r where r.id = new.visit_record_id;
  if v_exp is null or v_exp <> new.experiment_id then
    raise exception 'A ficha de visita não pertence a este ensaio' using errcode = '23514';
  end if;
  if private.is_api_client() and v_status not in ('rascunho', 'preenchida', 'devolvida') then
    raise exception 'Ficha conferida ou finalizada: devolva a ficha para alterar os lançamentos' using errcode = '42501';
  end if;
  if tg_table_name = 'plot_assessments' then
    if not exists (select 1 from public.experiment_plots p where p.id = new.plot_id and p.experiment_id = new.experiment_id) then
      raise exception 'Parcela não pertence a este ensaio' using errcode = '23514';
    end if;
    if new.scan_id is not null and not exists (select 1 from public.field_sheet_scans s where s.id = new.scan_id and s.experiment_id = new.experiment_id) then
      raise exception 'Ficha digitalizada não pertence a este ensaio' using errcode = '23514';
    end if;
  end if;
  new.updated_at := now();
  if private.is_api_client() then new.updated_by := auth.uid(); end if;
  return new;
end $$;
create trigger t_plot_assessments_guard before insert or update on public.plot_assessments
  for each row execute function private.guard_field_entry();
create trigger t_management_decisions_guard before insert or update on public.management_decisions
  for each row execute function private.guard_field_entry();

do $$
declare t text;
begin
  foreach t in array array['experiment_plots', 'plot_assessments', 'management_decisions', 'field_sheet_scans'] loop
    execute format('create trigger t_%s_demo_flag before insert or update on public.%I for each row execute function private.force_demo_flag()', t, t);
  end loop;
end $$;
create trigger t_audit after insert or update or delete on public.management_decisions for each row execute function private.audit();
create trigger t_audit after insert or update or delete on public.field_sheet_scans for each row execute function private.audit();

-- ---------------------------------------------------------------------------
-- 8. RLS (deny-by-default)
-- ---------------------------------------------------------------------------
alter table public.cultures enable row level security;
alter table public.stage_templates enable row level security;
alter table public.experiment_plots enable row level security;
alter table public.plot_assessments enable row level security;
alter table public.management_decisions enable row level security;
alter table public.field_sheet_scans enable row level security;
revoke all on public.cultures, public.stage_templates, public.experiment_plots, public.plot_assessments,
  public.management_decisions, public.field_sheet_scans from anon;
grant select, insert, update, delete on public.cultures, public.stage_templates, public.experiment_plots,
  public.plot_assessments, public.management_decisions to authenticated;
grant select, insert on public.field_sheet_scans to authenticated;
grant update (status, visit_record_id, linhas_salvas, confirmado_por, confirmado_em) on public.field_sheet_scans to authenticated;

create policy cultures_select on public.cultures for select to authenticated
  using (organization_id is null or private.is_member(organization_id));
create policy cultures_write on public.cultures for insert to authenticated
  with check (organization_id is not null and private.is_manager(organization_id));
create policy cultures_update on public.cultures for update to authenticated
  using (organization_id is not null and private.is_manager(organization_id))
  with check (organization_id is not null and private.is_manager(organization_id));
create policy cultures_delete on public.cultures for delete to authenticated
  using (organization_id is not null and private.is_manager(organization_id));

create policy stage_templates_select on public.stage_templates for select to authenticated
  using (organization_id is null or private.is_member(organization_id));
create policy stage_templates_write on public.stage_templates for insert to authenticated
  with check (organization_id is not null and private.is_manager(organization_id));
create policy stage_templates_update on public.stage_templates for update to authenticated
  using (organization_id is not null and private.is_manager(organization_id))
  with check (organization_id is not null and private.is_manager(organization_id));
create policy stage_templates_delete on public.stage_templates for delete to authenticated
  using (organization_id is not null and private.is_manager(organization_id));

create policy plots_select on public.experiment_plots for select to authenticated using (private.can_read_experiment(experiment_id));
create policy plots_insert on public.experiment_plots for insert to authenticated with check (private.can_write_experiment(experiment_id));
create policy plots_update on public.experiment_plots for update to authenticated
  using (private.can_write_experiment(experiment_id)) with check (private.can_write_experiment(experiment_id));
create policy plots_delete on public.experiment_plots for delete to authenticated using (private.can_write_experiment(experiment_id));

-- lançamento de campo: equipe com leitura do ensaio (como a ficha de visita) ou quem escreve no ensaio
create policy assessments_select on public.plot_assessments for select to authenticated using (private.can_read_experiment(experiment_id));
create policy assessments_insert on public.plot_assessments for insert to authenticated
  with check ((private.is_team(organization_id) and private.can_read_experiment(experiment_id)) or private.can_write_experiment(experiment_id));
create policy assessments_update on public.plot_assessments for update to authenticated
  using ((private.is_team(organization_id) and private.can_read_experiment(experiment_id)) or private.can_write_experiment(experiment_id))
  with check ((private.is_team(organization_id) and private.can_read_experiment(experiment_id)) or private.can_write_experiment(experiment_id));
create policy assessments_delete on public.plot_assessments for delete to authenticated using (private.can_write_experiment(experiment_id));

create policy decisions_select on public.management_decisions for select to authenticated using (private.can_read_experiment(experiment_id));
create policy decisions_insert on public.management_decisions for insert to authenticated
  with check ((private.is_team(organization_id) and private.can_read_experiment(experiment_id)) or private.can_write_experiment(experiment_id));
create policy decisions_update on public.management_decisions for update to authenticated
  using ((private.is_team(organization_id) and private.can_read_experiment(experiment_id)) or private.can_write_experiment(experiment_id))
  with check ((private.is_team(organization_id) and private.can_read_experiment(experiment_id)) or private.can_write_experiment(experiment_id));
create policy decisions_delete on public.management_decisions for delete to authenticated using (private.can_write_experiment(experiment_id));

create policy scans_select on public.field_sheet_scans for select to authenticated using (private.can_read_experiment(experiment_id));
create policy scans_insert on public.field_sheet_scans for insert to authenticated
  with check ((private.is_team(organization_id) and private.can_read_experiment(experiment_id)) or private.can_write_experiment(experiment_id));
create policy scans_update on public.field_sheet_scans for update to authenticated
  using ((private.is_team(organization_id) and private.can_read_experiment(experiment_id)) or private.can_write_experiment(experiment_id))
  with check ((private.is_team(organization_id) and private.can_read_experiment(experiment_id)) or private.can_write_experiment(experiment_id));

grant execute on function private.guard_plot(), private.guard_field_entry() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 9. Remoção da demonstração inclui as novas tabelas
-- ---------------------------------------------------------------------------
create or replace function public.demo_purge_organization(p_org uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  t text;
  n int;
  v_counts jsonb := '{}';
  v_tables text[] := array[
    'plot_assessments', 'management_decisions', 'field_sheet_scans',
    'dashboard_share_access', 'dashboard_share_audit', 'dashboard_share_links', 'calendar_events',
    'experiment_measurements', 'experiment_plot_readings', 'experiment_incidents', 'demo_time_assumptions',
    'notifications', 'task_checklist_items', 'task_comments', 'tasks', 'files', 'generated_documents',
    'editorial_sources', 'bulletin_sections', 'bulletin_editions', 'editorial_items', 'result_summaries',
    'visit_participants', 'visit_checklist_items', 'visit_records', 'visit_schedule_experiments', 'visit_schedules',
    'experiment_plots', 'experiment_milestones', 'experiment_members', 'experiment_treatments', 'experiments', 'experiment_code_counters',
    'stage_templates', 'cultures',
    'farm_areas', 'farms', 'people_contacts', 'people', 'import_batches', 'recurring_routines', 'work_fronts',
    'pilot_milestones', 'project_settings', 'invitations', 'memberships', 'organizations', 'activity_log'
  ];
begin
  if not exists (select 1 from public.organizations where id = p_org and is_demo) then
    raise exception 'Remoção recusada: a organização % não é de demonstração', p_org using errcode = '42501';
  end if;
  if exists (select 1 from public.experiments where organization_id = p_org and not is_demo) then
    raise exception 'Remoção recusada: há experimentos sem marcador de demonstração' using errcode = '42501';
  end if;
  foreach t in array v_tables loop
    if exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = t and column_name = case when t = 'organizations' then 'id' else 'organization_id' end
    ) then
      execute format('delete from public.%I where %I = $1', t, case when t = 'organizations' then 'id' else 'organization_id' end) using p_org;
      get diagnostics n = row_count;
      if n > 0 then v_counts := v_counts || jsonb_build_object(t, n); end if;
    end if;
  end loop;
  return v_counts;
end $$;
revoke all on function public.demo_purge_organization(uuid) from public, anon, authenticated;
grant execute on function public.demo_purge_organization(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 10. Catálogo padrão (soja com 15 estádios; milho, milheto, algodão e nematoides)
-- ---------------------------------------------------------------------------
-- Marca: assinatura padrão neutra (sem vínculo com um projeto específico). Só troca o valor padrão antigo,
-- nunca uma assinatura personalizada pela organização.
alter table public.project_settings alter column assinatura set default 'Gestão de ensaios agrícolas';
update public.project_settings set assinatura = 'Gestão de ensaios agrícolas' where assinatura = 'Gestão científica | Entomo Agro 360';

-- >>> catalogo (gerado por scripts/gerar-catalogo-sql.ts; não edite à mão)
insert into public.cultures (organization_id, codigo, nome, descricao, ordem) values (null, 'soja', 'Soja', 'Escala fenológica de Fehr & Caviness; DAE de referência para ciclo médio (~120 dias).', 1) on conflict do nothing;
insert into public.stage_templates (organization_id, culture_id, ordem, codigo, nome, dae_min, dae_max, grupo_manejo, foco_avaliacao, criterio_decisao, colunas) select null, id, 1, 'VE', 'Emergência', 0, 5, 'Estabelecimento', 'Estande e falhas de emergência', 'Replantio se estande < 70% do planejado', '[{"key":"estande_m","label":"Estande (plantas/m)","tipo":"numero","unidade":"pl/m","min":0,"max":60,"casas":1},{"key":"uniformidade","label":"Uniformidade (1–5)","tipo":"escala","min":1,"max":5},{"key":"vigor","label":"Vigor (1–5)","tipo":"escala","min":1,"max":5,"rotulos":["muito baixo","baixo","médio","bom","excelente"]},{"key":"observacao","label":"Falhas/tombamento","tipo":"texto","max":200}]'::jsonb from public.cultures where organization_id is null and codigo = 'soja' on conflict do nothing;
insert into public.stage_templates (organization_id, culture_id, ordem, codigo, nome, dae_min, dae_max, grupo_manejo, foco_avaliacao, criterio_decisao, colunas) select null, id, 2, 'VC', 'Cotilédones abertos', 5, 10, 'Estabelecimento', 'Vigor inicial e fitotoxicidade de tratamento de sementes', 'Investigar causa se vigor ≤ 2 em mais de 20% das parcelas', '[{"key":"estande_m","label":"Estande (plantas/m)","tipo":"numero","unidade":"pl/m","min":0,"max":60,"casas":1},{"key":"vigor","label":"Vigor (1–5)","tipo":"escala","min":1,"max":5,"rotulos":["muito baixo","baixo","médio","bom","excelente"]},{"key":"fitotox_pct","label":"Fitotoxicidade (%)","tipo":"numero","unidade":"%","min":0,"max":100},{"key":"observacao","label":"Observação","tipo":"texto","max":200}]'::jsonb from public.cultures where organization_id is null and codigo = 'soja' on conflict do nothing;
insert into public.stage_templates (organization_id, culture_id, ordem, codigo, nome, dae_min, dae_max, grupo_manejo, foco_avaliacao, criterio_decisao, colunas) select null, id, 3, 'V1', '1º nó (folha unifoliolada)', 10, 15, 'Vegetativo inicial', 'Pragas iniciais e fitotoxicidade de pré-emergentes', 'Controle se lagartas ≥ 20/pano ou desfolha ≥ 30%', '[{"key":"altura_cm","label":"Altura (cm)","tipo":"numero","unidade":"cm","min":0,"max":250,"casas":1},{"key":"fitotox_pct","label":"Fitotoxicidade (%)","tipo":"numero","unidade":"%","min":0,"max":100},{"key":"lagartas_pano","label":"Lagartas (nº/pano)","tipo":"numero","unidade":"nº","min":0,"max":500},{"key":"desfolha_pct","label":"Desfolha (%)","tipo":"numero","unidade":"%","min":0,"max":100}]'::jsonb from public.cultures where organization_id is null and codigo = 'soja' on conflict do nothing;
insert into public.stage_templates (organization_id, culture_id, ordem, codigo, nome, dae_min, dae_max, grupo_manejo, foco_avaliacao, criterio_decisao, colunas) select null, id, 4, 'V2', '2º nó (1º trifólio)', 15, 20, 'Vegetativo inicial', 'Nodulação e arranque', 'Reavaliar nutrição se nodulação baixa (≤ 1)', '[{"key":"altura_cm","label":"Altura (cm)","tipo":"numero","unidade":"cm","min":0,"max":250,"casas":1},{"key":"nodulacao","label":"Nodulação (0–3)","tipo":"escala","min":0,"max":3,"rotulos":["ausente","baixa","média","alta"]},{"key":"fitotox_pct","label":"Fitotoxicidade (%)","tipo":"numero","unidade":"%","min":0,"max":100},{"key":"desfolha_pct","label":"Desfolha (%)","tipo":"numero","unidade":"%","min":0,"max":100}]'::jsonb from public.cultures where organization_id is null and codigo = 'soja' on conflict do nothing;
insert into public.stage_templates (organization_id, culture_id, ordem, codigo, nome, dae_min, dae_max, grupo_manejo, foco_avaliacao, criterio_decisao, colunas) select null, id, 5, 'V3', '3º nó', 20, 25, 'Vegetativo inicial', 'Plantas daninhas e pós-emergentes', 'Aplicar pós-emergente na janela V3–V4 conforme protocolo', '[{"key":"altura_cm","label":"Altura (cm)","tipo":"numero","unidade":"cm","min":0,"max":250,"casas":1},{"key":"fitotox_pct","label":"Fitotoxicidade (%)","tipo":"numero","unidade":"%","min":0,"max":100},{"key":"desfolha_pct","label":"Desfolha (%)","tipo":"numero","unidade":"%","min":0,"max":100},{"key":"lagartas_pano","label":"Lagartas (nº/pano)","tipo":"numero","unidade":"nº","min":0,"max":500}]'::jsonb from public.cultures where organization_id is null and codigo = 'soja' on conflict do nothing;
insert into public.stage_templates (organization_id, culture_id, ordem, codigo, nome, dae_min, dae_max, grupo_manejo, foco_avaliacao, criterio_decisao, colunas) select null, id, 6, 'V4', '4º nó', 25, 30, 'Vegetativo', 'Desfolha e lagartas', 'Controle se desfolha ≥ 30% no vegetativo', '[{"key":"altura_cm","label":"Altura (cm)","tipo":"numero","unidade":"cm","min":0,"max":250,"casas":1},{"key":"desfolha_pct","label":"Desfolha (%)","tipo":"numero","unidade":"%","min":0,"max":100},{"key":"lagartas_pano","label":"Lagartas (nº/pano)","tipo":"numero","unidade":"nº","min":0,"max":500},{"key":"severidade_pct","label":"Severidade de doença (%)","tipo":"numero","unidade":"%","min":0,"max":100}]'::jsonb from public.cultures where organization_id is null and codigo = 'soja' on conflict do nothing;
insert into public.stage_templates (organization_id, culture_id, ordem, codigo, nome, dae_min, dae_max, grupo_manejo, foco_avaliacao, criterio_decisao, colunas) select null, id, 7, 'V6', '6º nó ou mais (Vn)', 30, 45, 'Vegetativo', 'Fechamento e doenças iniciais', 'Fungicida preventivo ao fechamento conforme protocolo', '[{"key":"altura_cm","label":"Altura (cm)","tipo":"numero","unidade":"cm","min":0,"max":250,"casas":1},{"key":"fechamento_pct","label":"Fechamento de entrelinhas (%)","tipo":"numero","unidade":"%","min":0,"max":100},{"key":"severidade_pct","label":"Severidade de doença (%)","tipo":"numero","unidade":"%","min":0,"max":100},{"key":"desfolha_pct","label":"Desfolha (%)","tipo":"numero","unidade":"%","min":0,"max":100}]'::jsonb from public.cultures where organization_id is null and codigo = 'soja' on conflict do nothing;
insert into public.stage_templates (organization_id, culture_id, ordem, codigo, nome, dae_min, dae_max, grupo_manejo, foco_avaliacao, criterio_decisao, colunas) select null, id, 8, 'R1', 'Início do florescimento', 45, 50, 'Florescimento', 'Florada e primeira aplicação de fungicida', 'Aplicação de fungicida em R1 se previsto', '[{"key":"altura_cm","label":"Altura (cm)","tipo":"numero","unidade":"cm","min":0,"max":250,"casas":1},{"key":"flores_planta","label":"Flores por planta","tipo":"numero","unidade":"nº","min":0,"max":500},{"key":"severidade_pct","label":"Severidade de doença (%)","tipo":"numero","unidade":"%","min":0,"max":100},{"key":"percevejos_pano","label":"Percevejos (nº/pano)","tipo":"numero","unidade":"nº","min":0,"max":200}]'::jsonb from public.cultures where organization_id is null and codigo = 'soja' on conflict do nothing;
insert into public.stage_templates (organization_id, culture_id, ordem, codigo, nome, dae_min, dae_max, grupo_manejo, foco_avaliacao, criterio_decisao, colunas) select null, id, 9, 'R2', 'Florescimento pleno', 50, 55, 'Florescimento', 'Doenças foliares e percevejos', 'Controle de percevejos se ≥ 2/pano (grão) ou ≥ 1/pano (semente)', '[{"key":"altura_cm","label":"Altura (cm)","tipo":"numero","unidade":"cm","min":0,"max":250,"casas":1},{"key":"severidade_pct","label":"Severidade de doença (%)","tipo":"numero","unidade":"%","min":0,"max":100},{"key":"percevejos_pano","label":"Percevejos (nº/pano)","tipo":"numero","unidade":"nº","min":0,"max":200},{"key":"desfolha_pct","label":"Desfolha (%)","tipo":"numero","unidade":"%","min":0,"max":100}]'::jsonb from public.cultures where organization_id is null and codigo = 'soja' on conflict do nothing;
insert into public.stage_templates (organization_id, culture_id, ordem, codigo, nome, dae_min, dae_max, grupo_manejo, foco_avaliacao, criterio_decisao, colunas) select null, id, 10, 'R3', 'Início da formação de vagens', 55, 65, 'Formação de vagens', 'Vagens e percevejos', 'Controle se desfolha ≥ 15% no reprodutivo', '[{"key":"vagens_planta","label":"Vagens por planta","tipo":"numero","unidade":"nº","min":0,"max":400},{"key":"percevejos_pano","label":"Percevejos (nº/pano)","tipo":"numero","unidade":"nº","min":0,"max":200},{"key":"desfolha_pct","label":"Desfolha (%)","tipo":"numero","unidade":"%","min":0,"max":100},{"key":"severidade_pct","label":"Severidade de doença (%)","tipo":"numero","unidade":"%","min":0,"max":100}]'::jsonb from public.cultures where organization_id is null and codigo = 'soja' on conflict do nothing;
insert into public.stage_templates (organization_id, culture_id, ordem, codigo, nome, dae_min, dae_max, grupo_manejo, foco_avaliacao, criterio_decisao, colunas) select null, id, 11, 'R4', 'Vagens completamente formadas', 65, 75, 'Formação de vagens', 'Pegamento de vagens', 'Reaplicar fungicida conforme intervalo do protocolo', '[{"key":"vagens_planta","label":"Vagens por planta","tipo":"numero","unidade":"nº","min":0,"max":400},{"key":"percevejos_pano","label":"Percevejos (nº/pano)","tipo":"numero","unidade":"nº","min":0,"max":200},{"key":"severidade_pct","label":"Severidade de doença (%)","tipo":"numero","unidade":"%","min":0,"max":100},{"key":"desfolha_pct","label":"Desfolha (%)","tipo":"numero","unidade":"%","min":0,"max":100}]'::jsonb from public.cultures where organization_id is null and codigo = 'soja' on conflict do nothing;
insert into public.stage_templates (organization_id, culture_id, ordem, codigo, nome, dae_min, dae_max, grupo_manejo, foco_avaliacao, criterio_decisao, colunas) select null, id, 12, 'R5', 'Início do enchimento de grãos', 75, 90, 'Enchimento de grãos', 'Percevejos e doenças de final de ciclo', 'Período crítico: controle de percevejos no nível de ação', '[{"key":"vagens_planta","label":"Vagens por planta","tipo":"numero","unidade":"nº","min":0,"max":400},{"key":"graos_vagem","label":"Grãos por vagem","tipo":"numero","unidade":"nº","min":0,"max":5,"casas":1},{"key":"percevejos_pano","label":"Percevejos (nº/pano)","tipo":"numero","unidade":"nº","min":0,"max":200},{"key":"severidade_pct","label":"Severidade de doença (%)","tipo":"numero","unidade":"%","min":0,"max":100}]'::jsonb from public.cultures where organization_id is null and codigo = 'soja' on conflict do nothing;
insert into public.stage_templates (organization_id, culture_id, ordem, codigo, nome, dae_min, dae_max, grupo_manejo, foco_avaliacao, criterio_decisao, colunas) select null, id, 13, 'R6', 'Grãos verdes completos', 90, 105, 'Enchimento de grãos', 'Componentes de produção', 'Encerrar aplicações conforme carência', '[{"key":"vagens_planta","label":"Vagens por planta","tipo":"numero","unidade":"nº","min":0,"max":400},{"key":"graos_vagem","label":"Grãos por vagem","tipo":"numero","unidade":"nº","min":0,"max":5,"casas":1},{"key":"severidade_pct","label":"Severidade de doença (%)","tipo":"numero","unidade":"%","min":0,"max":100},{"key":"acamamento","label":"Acamamento (1–5)","tipo":"escala","min":1,"max":5}]'::jsonb from public.cultures where organization_id is null and codigo = 'soja' on conflict do nothing;
insert into public.stage_templates (organization_id, culture_id, ordem, codigo, nome, dae_min, dae_max, grupo_manejo, foco_avaliacao, criterio_decisao, colunas) select null, id, 14, 'R7', 'Início da maturação', 105, 115, 'Maturação', 'Maturação e acamamento', 'Programar dessecação/colheita conforme maturação', '[{"key":"maturacao_pct","label":"Vagens maduras (%)","tipo":"numero","unidade":"%","min":0,"max":100},{"key":"acamamento","label":"Acamamento (1–5)","tipo":"escala","min":1,"max":5},{"key":"severidade_pct","label":"Severidade de doença (%)","tipo":"numero","unidade":"%","min":0,"max":100},{"key":"observacao","label":"Observação","tipo":"texto","max":200}]'::jsonb from public.cultures where organization_id is null and codigo = 'soja' on conflict do nothing;
insert into public.stage_templates (organization_id, culture_id, ordem, codigo, nome, dae_min, dae_max, grupo_manejo, foco_avaliacao, criterio_decisao, colunas) select null, id, 15, 'R8', 'Maturação plena (colheita)', 115, 125, 'Maturação', 'Produtividade da parcela', 'Colher a área útil e corrigir umidade para 13%', '[{"key":"peso_parcela_kg","label":"Peso colhido (kg)","tipo":"numero","unidade":"kg","min":0,"max":500,"casas":3},{"key":"umidade_pct","label":"Umidade dos grãos (%)","tipo":"numero","unidade":"%","min":5,"max":40,"casas":1},{"key":"area_colhida_m2","label":"Área colhida (m²)","tipo":"numero","unidade":"m²","min":0.5,"max":1000,"casas":2},{"key":"pmg_g","label":"Peso de mil grãos (g)","tipo":"numero","unidade":"g","min":10,"max":600,"casas":1}]'::jsonb from public.cultures where organization_id is null and codigo = 'soja' on conflict do nothing;
insert into public.cultures (organization_id, codigo, nome, descricao, ordem) values (null, 'milho', 'Milho', 'Escala de Ritchie & Hanway; DAE de referência para híbrido de ciclo precoce.', 2) on conflict do nothing;
insert into public.stage_templates (organization_id, culture_id, ordem, codigo, nome, dae_min, dae_max, grupo_manejo, foco_avaliacao, criterio_decisao, colunas) select null, id, 1, 'VE', 'Emergência', 0, 7, 'Estabelecimento', 'Estande', 'Replantio se estande < 80% do planejado', '[{"key":"estande_m","label":"Estande (plantas/m)","tipo":"numero","unidade":"pl/m","min":0,"max":60,"casas":1},{"key":"uniformidade","label":"Uniformidade (1–5)","tipo":"escala","min":1,"max":5},{"key":"vigor","label":"Vigor (1–5)","tipo":"escala","min":1,"max":5,"rotulos":["muito baixo","baixo","médio","bom","excelente"]},{"key":"observacao","label":"Observação","tipo":"texto","max":200}]'::jsonb from public.cultures where organization_id is null and codigo = 'milho' on conflict do nothing;
insert into public.stage_templates (organization_id, culture_id, ordem, codigo, nome, dae_min, dae_max, grupo_manejo, foco_avaliacao, criterio_decisao, colunas) select null, id, 2, 'V4', '4 folhas expandidas', 15, 25, 'Vegetativo', 'Lagarta-do-cartucho e nitrogênio', 'Controle se ≥ 20% de plantas com raspagem', '[{"key":"altura_cm","label":"Altura (cm)","tipo":"numero","unidade":"cm","min":0,"max":250,"casas":1},{"key":"cartucho_pct","label":"Plantas atacadas (%)","tipo":"numero","unidade":"%","min":0,"max":100},{"key":"fitotox_pct","label":"Fitotoxicidade (%)","tipo":"numero","unidade":"%","min":0,"max":100},{"key":"observacao","label":"Observação","tipo":"texto","max":200}]'::jsonb from public.cultures where organization_id is null and codigo = 'milho' on conflict do nothing;
insert into public.stage_templates (organization_id, culture_id, ordem, codigo, nome, dae_min, dae_max, grupo_manejo, foco_avaliacao, criterio_decisao, colunas) select null, id, 3, 'V8', '8 folhas expandidas', 30, 40, 'Vegetativo', 'Cobertura nitrogenada e doenças', 'Cobertura até V8 conforme protocolo', '[{"key":"altura_cm","label":"Altura (cm)","tipo":"numero","unidade":"cm","min":0,"max":250,"casas":1},{"key":"severidade_pct","label":"Severidade de doença (%)","tipo":"numero","unidade":"%","min":0,"max":100},{"key":"cartucho_pct","label":"Plantas atacadas (%)","tipo":"numero","unidade":"%","min":0,"max":100},{"key":"acamamento","label":"Acamamento (1–5)","tipo":"escala","min":1,"max":5}]'::jsonb from public.cultures where organization_id is null and codigo = 'milho' on conflict do nothing;
insert into public.stage_templates (organization_id, culture_id, ordem, codigo, nome, dae_min, dae_max, grupo_manejo, foco_avaliacao, criterio_decisao, colunas) select null, id, 4, 'VT', 'Pendoamento', 55, 65, 'Florescimento', 'Doenças foliares', 'Fungicida em VT se previsto', '[{"key":"altura_cm","label":"Altura (cm)","tipo":"numero","unidade":"cm","min":0,"max":250,"casas":1},{"key":"severidade_pct","label":"Severidade de doença (%)","tipo":"numero","unidade":"%","min":0,"max":100},{"key":"acamamento","label":"Acamamento (1–5)","tipo":"escala","min":1,"max":5},{"key":"observacao","label":"Observação","tipo":"texto","max":200}]'::jsonb from public.cultures where organization_id is null and codigo = 'milho' on conflict do nothing;
insert into public.stage_templates (organization_id, culture_id, ordem, codigo, nome, dae_min, dae_max, grupo_manejo, foco_avaliacao, criterio_decisao, colunas) select null, id, 5, 'R1', 'Embonecamento', 60, 70, 'Florescimento', 'Polinização', 'Monitorar estresse hídrico', '[{"key":"severidade_pct","label":"Severidade de doença (%)","tipo":"numero","unidade":"%","min":0,"max":100},{"key":"espigas_planta","label":"Espigas por planta","tipo":"numero","unidade":"nº","min":0,"max":4,"casas":1},{"key":"acamamento","label":"Acamamento (1–5)","tipo":"escala","min":1,"max":5},{"key":"observacao","label":"Observação","tipo":"texto","max":200}]'::jsonb from public.cultures where organization_id is null and codigo = 'milho' on conflict do nothing;
insert into public.stage_templates (organization_id, culture_id, ordem, codigo, nome, dae_min, dae_max, grupo_manejo, foco_avaliacao, criterio_decisao, colunas) select null, id, 6, 'R6', 'Maturidade fisiológica (colheita)', 110, 130, 'Maturação', 'Produtividade da parcela', 'Colher a área útil e corrigir umidade para 13%', '[{"key":"peso_parcela_kg","label":"Peso colhido (kg)","tipo":"numero","unidade":"kg","min":0,"max":500,"casas":3},{"key":"umidade_pct","label":"Umidade dos grãos (%)","tipo":"numero","unidade":"%","min":5,"max":40,"casas":1},{"key":"area_colhida_m2","label":"Área colhida (m²)","tipo":"numero","unidade":"m²","min":0.5,"max":1000,"casas":2},{"key":"pmg_g","label":"Peso de mil grãos (g)","tipo":"numero","unidade":"g","min":10,"max":600,"casas":1}]'::jsonb from public.cultures where organization_id is null and codigo = 'milho' on conflict do nothing;
insert into public.cultures (organization_id, codigo, nome, descricao, ordem) values (null, 'milheto', 'Milheto', 'Cobertura ou grão; estádios simplificados.', 3) on conflict do nothing;
insert into public.stage_templates (organization_id, culture_id, ordem, codigo, nome, dae_min, dae_max, grupo_manejo, foco_avaliacao, criterio_decisao, colunas) select null, id, 1, 'EM', 'Emergência', 0, 7, 'Estabelecimento', 'Estande', 'Ressemeadura se falhas > 30%', '[{"key":"estande_m","label":"Estande (plantas/m)","tipo":"numero","unidade":"pl/m","min":0,"max":60,"casas":1},{"key":"uniformidade","label":"Uniformidade (1–5)","tipo":"escala","min":1,"max":5},{"key":"vigor","label":"Vigor (1–5)","tipo":"escala","min":1,"max":5,"rotulos":["muito baixo","baixo","médio","bom","excelente"]},{"key":"observacao","label":"Observação","tipo":"texto","max":200}]'::jsonb from public.cultures where organization_id is null and codigo = 'milheto' on conflict do nothing;
insert into public.stage_templates (organization_id, culture_id, ordem, codigo, nome, dae_min, dae_max, grupo_manejo, foco_avaliacao, criterio_decisao, colunas) select null, id, 2, 'PF', 'Perfilhamento', 20, 30, 'Vegetativo', 'Perfilhos e cobertura do solo', 'Avaliar cobertura para palhada', '[{"key":"altura_cm","label":"Altura (cm)","tipo":"numero","unidade":"cm","min":0,"max":250,"casas":1},{"key":"perfilhos_planta","label":"Perfilhos por planta","tipo":"numero","unidade":"nº","min":0,"max":30},{"key":"cobertura_pct","label":"Cobertura do solo (%)","tipo":"numero","unidade":"%","min":0,"max":100},{"key":"observacao","label":"Observação","tipo":"texto","max":200}]'::jsonb from public.cultures where organization_id is null and codigo = 'milheto' on conflict do nothing;
insert into public.stage_templates (organization_id, culture_id, ordem, codigo, nome, dae_min, dae_max, grupo_manejo, foco_avaliacao, criterio_decisao, colunas) select null, id, 3, 'FL', 'Florescimento', 45, 60, 'Florescimento', 'Biomassa e doenças', 'Manejo/rolagem para palhada no florescimento', '[{"key":"altura_cm","label":"Altura (cm)","tipo":"numero","unidade":"cm","min":0,"max":250,"casas":1},{"key":"severidade_pct","label":"Severidade de doença (%)","tipo":"numero","unidade":"%","min":0,"max":100},{"key":"biomassa_t_ha","label":"Biomassa (t/ha)","tipo":"numero","unidade":"t/ha","min":0,"max":40,"casas":1},{"key":"observacao","label":"Observação","tipo":"texto","max":200}]'::jsonb from public.cultures where organization_id is null and codigo = 'milheto' on conflict do nothing;
insert into public.stage_templates (organization_id, culture_id, ordem, codigo, nome, dae_min, dae_max, grupo_manejo, foco_avaliacao, criterio_decisao, colunas) select null, id, 4, 'MF', 'Maturação (colheita)', 85, 100, 'Maturação', 'Produtividade da parcela', 'Colher a área útil e corrigir umidade para 13%', '[{"key":"peso_parcela_kg","label":"Peso colhido (kg)","tipo":"numero","unidade":"kg","min":0,"max":500,"casas":3},{"key":"umidade_pct","label":"Umidade dos grãos (%)","tipo":"numero","unidade":"%","min":5,"max":40,"casas":1},{"key":"area_colhida_m2","label":"Área colhida (m²)","tipo":"numero","unidade":"m²","min":0.5,"max":1000,"casas":2},{"key":"pmg_g","label":"Peso de mil grãos (g)","tipo":"numero","unidade":"g","min":10,"max":600,"casas":1}]'::jsonb from public.cultures where organization_id is null and codigo = 'milheto' on conflict do nothing;
insert into public.cultures (organization_id, codigo, nome, descricao, ordem) values (null, 'algodao', 'Algodão', 'Escala de Marur & Ruano; estádios principais.', 4) on conflict do nothing;
insert into public.stage_templates (organization_id, culture_id, ordem, codigo, nome, dae_min, dae_max, grupo_manejo, foco_avaliacao, criterio_decisao, colunas) select null, id, 1, 'V1', '1ª folha verdadeira', 7, 15, 'Estabelecimento', 'Estande e pragas iniciais', 'Controle de tripes se ≥ 10% de plantas atacadas', '[{"key":"estande_m","label":"Estande (plantas/m)","tipo":"numero","unidade":"pl/m","min":0,"max":60,"casas":1},{"key":"vigor","label":"Vigor (1–5)","tipo":"escala","min":1,"max":5,"rotulos":["muito baixo","baixo","médio","bom","excelente"]},{"key":"fitotox_pct","label":"Fitotoxicidade (%)","tipo":"numero","unidade":"%","min":0,"max":100},{"key":"observacao","label":"Observação","tipo":"texto","max":200}]'::jsonb from public.cultures where organization_id is null and codigo = 'algodao' on conflict do nothing;
insert into public.stage_templates (organization_id, culture_id, ordem, codigo, nome, dae_min, dae_max, grupo_manejo, foco_avaliacao, criterio_decisao, colunas) select null, id, 2, 'B1', 'Primeiro botão floral', 30, 45, 'Vegetativo', 'Bicudo e pulgão', 'Controle do bicudo se ≥ 5% de botões atacados', '[{"key":"altura_cm","label":"Altura (cm)","tipo":"numero","unidade":"cm","min":0,"max":250,"casas":1},{"key":"botoes_atacados_pct","label":"Botões atacados (%)","tipo":"numero","unidade":"%","min":0,"max":100},{"key":"severidade_pct","label":"Severidade de doença (%)","tipo":"numero","unidade":"%","min":0,"max":100},{"key":"observacao","label":"Observação","tipo":"texto","max":200}]'::jsonb from public.cultures where organization_id is null and codigo = 'algodao' on conflict do nothing;
insert into public.stage_templates (organization_id, culture_id, ordem, codigo, nome, dae_min, dae_max, grupo_manejo, foco_avaliacao, criterio_decisao, colunas) select null, id, 3, 'F1', 'Primeira flor', 55, 70, 'Florescimento', 'Retenção de estruturas', 'Regulador de crescimento conforme altura', '[{"key":"altura_cm","label":"Altura (cm)","tipo":"numero","unidade":"cm","min":0,"max":250,"casas":1},{"key":"retencao_pct","label":"Retenção de estruturas (%)","tipo":"numero","unidade":"%","min":0,"max":100},{"key":"severidade_pct","label":"Severidade de doença (%)","tipo":"numero","unidade":"%","min":0,"max":100},{"key":"observacao","label":"Observação","tipo":"texto","max":200}]'::jsonb from public.cultures where organization_id is null and codigo = 'algodao' on conflict do nothing;
insert into public.stage_templates (organization_id, culture_id, ordem, codigo, nome, dae_min, dae_max, grupo_manejo, foco_avaliacao, criterio_decisao, colunas) select null, id, 4, 'C1', 'Primeiro capulho', 110, 130, 'Maturação', 'Abertura de capulhos', 'Desfolha/maturador com ≥ 60% de capulhos abertos', '[{"key":"capulhos_abertos_pct","label":"Capulhos abertos (%)","tipo":"numero","unidade":"%","min":0,"max":100},{"key":"acamamento","label":"Acamamento (1–5)","tipo":"escala","min":1,"max":5},{"key":"severidade_pct","label":"Severidade de doença (%)","tipo":"numero","unidade":"%","min":0,"max":100},{"key":"observacao","label":"Observação","tipo":"texto","max":200}]'::jsonb from public.cultures where organization_id is null and codigo = 'algodao' on conflict do nothing;
insert into public.stage_templates (organization_id, culture_id, ordem, codigo, nome, dae_min, dae_max, grupo_manejo, foco_avaliacao, criterio_decisao, colunas) select null, id, 5, 'CO', 'Colheita', 150, 180, 'Maturação', 'Produtividade de algodão em caroço', 'Colher a área útil', '[{"key":"peso_parcela_kg","label":"Peso colhido (kg)","tipo":"numero","unidade":"kg","min":0,"max":500,"casas":3},{"key":"umidade_pct","label":"Umidade dos grãos (%)","tipo":"numero","unidade":"%","min":5,"max":40,"casas":1},{"key":"area_colhida_m2","label":"Área colhida (m²)","tipo":"numero","unidade":"m²","min":0.5,"max":1000,"casas":2},{"key":"capulhos_planta","label":"Capulhos por planta","tipo":"numero","unidade":"nº","min":0,"max":100}]'::jsonb from public.cultures where organization_id is null and codigo = 'algodao' on conflict do nothing;
insert into public.cultures (organization_id, codigo, nome, descricao, ordem) values (null, 'nematoides', 'Nematoides', 'Ensaios de manejo de nematoides (amostragens de solo e raízes ao longo do ciclo).', 5) on conflict do nothing;
insert into public.stage_templates (organization_id, culture_id, ordem, codigo, nome, dae_min, dae_max, grupo_manejo, foco_avaliacao, criterio_decisao, colunas) select null, id, 1, 'A0', 'Amostragem pré-plantio', -15, 0, 'Diagnóstico', 'População inicial no solo', 'Definir manejo se população acima do nível de dano', '[{"key":"juvenis_200cc","label":"Juvenis/200 cm³ solo","tipo":"numero","unidade":"nº","min":0,"max":100000},{"key":"especie","label":"Espécie predominante","tipo":"texto","max":80},{"key":"ph_solo","label":"pH do solo","tipo":"numero","min":3,"max":9,"casas":1},{"key":"observacao","label":"Observação","tipo":"texto","max":200}]'::jsonb from public.cultures where organization_id is null and codigo = 'nematoides' on conflict do nothing;
insert into public.stage_templates (organization_id, culture_id, ordem, codigo, nome, dae_min, dae_max, grupo_manejo, foco_avaliacao, criterio_decisao, colunas) select null, id, 2, 'A30', 'Amostragem 30 DAE', 25, 35, 'Monitoramento', 'Infecção inicial em raízes', 'Comparar com testemunha', '[{"key":"nematoides_g_raiz","label":"Nematoides/g raiz","tipo":"numero","unidade":"nº/g","min":0,"max":100000},{"key":"galhas","label":"Índice de galhas (0–5)","tipo":"escala","min":0,"max":5},{"key":"altura_cm","label":"Altura (cm)","tipo":"numero","unidade":"cm","min":0,"max":250,"casas":1},{"key":"observacao","label":"Observação","tipo":"texto","max":200}]'::jsonb from public.cultures where organization_id is null and codigo = 'nematoides' on conflict do nothing;
insert into public.stage_templates (organization_id, culture_id, ordem, codigo, nome, dae_min, dae_max, grupo_manejo, foco_avaliacao, criterio_decisao, colunas) select null, id, 3, 'A60', 'Amostragem 60 DAE', 55, 65, 'Monitoramento', 'Reprodução do nematoide', 'Fator de reprodução > 1 indica multiplicação', '[{"key":"nematoides_g_raiz","label":"Nematoides/g raiz","tipo":"numero","unidade":"nº/g","min":0,"max":100000},{"key":"galhas","label":"Índice de galhas (0–5)","tipo":"escala","min":0,"max":5},{"key":"fator_reproducao","label":"Fator de reprodução","tipo":"numero","min":0,"max":1000,"casas":2},{"key":"observacao","label":"Observação","tipo":"texto","max":200}]'::jsonb from public.cultures where organization_id is null and codigo = 'nematoides' on conflict do nothing;
insert into public.stage_templates (organization_id, culture_id, ordem, codigo, nome, dae_min, dae_max, grupo_manejo, foco_avaliacao, criterio_decisao, colunas) select null, id, 4, 'AC', 'Colheita', 110, 130, 'Resultado', 'Produtividade e população final', 'Colher a área útil e corrigir umidade para 13%', '[{"key":"peso_parcela_kg","label":"Peso colhido (kg)","tipo":"numero","unidade":"kg","min":0,"max":500,"casas":3},{"key":"umidade_pct","label":"Umidade dos grãos (%)","tipo":"numero","unidade":"%","min":5,"max":40,"casas":1},{"key":"area_colhida_m2","label":"Área colhida (m²)","tipo":"numero","unidade":"m²","min":0.5,"max":1000,"casas":2},{"key":"juvenis_200cc","label":"Juvenis/200 cm³ solo","tipo":"numero","unidade":"nº","min":0,"max":100000}]'::jsonb from public.cultures where organization_id is null and codigo = 'nematoides' on conflict do nothing;
-- <<< catalogo
