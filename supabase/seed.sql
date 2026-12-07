-- Bento | SEED DE DESENVOLVIMENTO LOCAL (executado apenas por `supabase db reset` no ambiente local)
-- NUNCA executar em produção. Todos os registros são marcados is_demo = true ("Dados ilustrativos").
-- Usuários de teste: senha local documentada em docs/operacao.md (válida somente no Supabase local).

do $$
declare
  v_org uuid := (select id from public.organizations where slug = 'entomo-agro-360');
  v_org_b uuid;
  v_farm uuid := (select id from public.farms where nome = 'Fazenda Meraki' limit 1);
  v_area uuid;
  v_pesq_person uuid;
  v_pesq2_person uuid;
  v_exp1 uuid;
  v_exp2 uuid;
  v_visit uuid;
  u record;
  v_pwd text := extensions.crypt('bento-local-123', extensions.gen_salt('bf'));
begin
  if current_setting('bento.allow_seed', true) is distinct from 'on' and exists (
    select 1 from public.experiments where is_demo = false
  ) then
    raise exception 'Seed bloqueado: existem dados reais neste banco';
  end if;

  -- usuários de teste (somente local)
  for u in select * from (values
    ('00000000-0000-4000-a000-000000000001'::uuid, 'admin@bento.local', 'Admin Teste'),
    ('00000000-0000-4000-a000-000000000002'::uuid, 'coordenacao@bento.local', 'Coordenação Teste'),
    ('00000000-0000-4000-a000-000000000003'::uuid, 'pesquisador@bento.local', 'Pesquisador Teste A'),
    ('00000000-0000-4000-a000-000000000004'::uuid, 'pesquisador2@bento.local', 'Pesquisador Teste B'),
    ('00000000-0000-4000-a000-000000000005'::uuid, 'estudante@bento.local', 'Estudante Teste 1'),
    ('00000000-0000-4000-a000-000000000006'::uuid, 'estudante2@bento.local', 'Estudante Teste 2'),
    ('00000000-0000-4000-a000-000000000007'::uuid, 'editor@bento.local', 'Editor Teste'),
    ('00000000-0000-4000-a000-000000000008'::uuid, 'leitor@bento.local', 'Leitor Teste'),
    ('00000000-0000-4000-a000-000000000009'::uuid, 'outraorg@bento.local', 'Admin Outra Organização')
  ) as t(id, email, nome) loop
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change)
    values ('00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email, v_pwd, now(),
      '{"provider":"email","providers":["email"]}', jsonb_build_object('nome', u.nome), now(), now(), '', '', '', '')
    on conflict (id) do nothing;
    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), u.id, u.id::text, jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
      'email', now(), now(), now())
    on conflict do nothing;
  end loop;

  insert into public.memberships (organization_id, user_id, role) values
    (v_org, '00000000-0000-4000-a000-000000000001', 'admin'),
    (v_org, '00000000-0000-4000-a000-000000000002', 'coordenacao'),
    (v_org, '00000000-0000-4000-a000-000000000003', 'pesquisador'),
    (v_org, '00000000-0000-4000-a000-000000000004', 'pesquisador'),
    (v_org, '00000000-0000-4000-a000-000000000005', 'estudante'),
    (v_org, '00000000-0000-4000-a000-000000000006', 'estudante'),
    (v_org, '00000000-0000-4000-a000-000000000007', 'editor'),
    (v_org, '00000000-0000-4000-a000-000000000008', 'leitor')
  on conflict do nothing;

  update public.project_settings set piloto_inicio = date_trunc('month', current_date)::date where organization_id = v_org;

  insert into public.farm_areas (organization_id, farm_id, nome, tipo, descricao)
  values (v_org, v_farm, 'Talhão demonstrativo A', 'talhao', 'Área fictícia para demonstração')
  returning id into v_area;

  insert into public.people (organization_id, nome, tipo, instituicao, user_id, situacao, is_demo)
  values (v_org, 'Pesquisador Teste A', 'pesquisador', 'Instituição fictícia', '00000000-0000-4000-a000-000000000003', 'confirmado', true)
  returning id into v_pesq_person;
  insert into public.people (organization_id, nome, tipo, instituicao, user_id, situacao, is_demo)
  values (v_org, 'Pesquisador Teste B', 'pesquisador', 'Instituição fictícia', '00000000-0000-4000-a000-000000000004', 'confirmado', true)
  returning id into v_pesq2_person;

  insert into public.experiments (organization_id, titulo, titulo_curto, area_tematica, culturas, organismos, palavras_chave,
    descricao, objetivo_geral, fonte_cadastro, informante, data_informacao, pesquisador_principal_id, farm_id, farm_area_id,
    resumo_metodologico, data_inicio, data_termino_prevista, fase, disponibilidade, nivel_acesso, acompanhamento_ativo, is_demo, created_by)
  values (v_org, '[DEMONSTRAÇÃO] Manejo de insetos-praga na soja', 'Demo soja', 'Entomologia agrícola',
    '{soja}', '{insetos-praga}', '{demonstração,soja}',
    'Dado fictício de demonstração. Não representa pesquisa real.', 'Objetivo fictício para demonstrar o cadastro.',
    'Seed local', 'Seed local', current_date, v_pesq_person, v_farm, v_area,
    'Resumo metodológico fictício.', current_date - 30, current_date + 150, 'andamento', 'fornecido', 'colaboradores', true, true,
    '00000000-0000-4000-a000-000000000005')
  returning id into v_exp1;

  insert into public.experiments (organization_id, titulo, area_tematica, culturas, descricao, objetivo_geral,
    pesquisador_principal_id, farm_id, data_inicio, fase, nivel_acesso, acompanhamento_ativo, is_demo, created_by)
  values (v_org, '[DEMONSTRAÇÃO] Estudo restrito de milho', 'Fitotecnia', '{milho}',
    'Dado fictício de demonstração com acesso restrito.', 'Objetivo fictício.',
    v_pesq2_person, v_farm, current_date - 10, 'implantacao', 'privado_equipe', true, true,
    '00000000-0000-4000-a000-000000000002')
  returning id into v_exp2;

  insert into public.experiment_members (organization_id, experiment_id, user_id, person_id, acesso, funcao) values
    (v_org, v_exp1, '00000000-0000-4000-a000-000000000003', v_pesq_person, 'proprietario', 'pesquisador_principal'),
    (v_org, v_exp1, '00000000-0000-4000-a000-000000000005', null, 'colaborador', 'estudante'),
    (v_org, v_exp1, '00000000-0000-4000-a000-000000000008', null, 'visualizador', 'outro'),
    (v_org, v_exp2, '00000000-0000-4000-a000-000000000004', v_pesq2_person, 'proprietario', 'pesquisador_principal'),
    (v_org, v_exp2, '00000000-0000-4000-a000-000000000002', null, 'colaborador', 'orientador')
  on conflict do nothing;

  insert into public.visit_schedules (organization_id, titulo, data_hora, local, farm_id, interlocutores, status, is_demo, created_by)
  values (v_org, '[DEMONSTRAÇÃO] Visita mensal', date_trunc('day', now()) + interval '3 days' + interval '9 hours',
    'Fazenda Meraki', v_farm, 'Pesquisador Teste A', 'planejada', true, '00000000-0000-4000-a000-000000000005')
  returning id into v_visit;
  insert into public.visit_schedule_experiments (visit_id, experiment_id, organization_id) values (v_visit, v_exp1, v_org);

  insert into public.tasks (organization_id, titulo, descricao, categoria, prioridade, responsavel_id, prazo, experiment_id, is_demo, created_by)
  values (v_org, '[DEMONSTRAÇÃO] Confirmar calendário de avaliações', 'Pendência fictícia de demonstração.', 'articulacao', 'media',
    '00000000-0000-4000-a000-000000000005', current_date + 7, v_exp1, true, '00000000-0000-4000-a000-000000000002');

  insert into public.editorial_items (organization_id, tipo, titulo, descricao, canais, requer_validacao_cientifica,
    revisor_cientifico, revisor_final, draft, is_demo, created_by)
  values (v_org, 'pauta', '[DEMONSTRAÇÃO] Pauta de teste sobre monitoramento', 'Pauta fictícia de demonstração.', '{instagram}', true,
    '00000000-0000-4000-a000-000000000003', '00000000-0000-4000-a000-000000000002',
    '{"blocks":[{"tipo":"paragrafo","texto":"Texto fictício de demonstração."}]}', true, '00000000-0000-4000-a000-000000000005');

  -- organização B para testes de isolamento
  insert into public.organizations (nome, slug) values ('Organização de Teste B', 'org-teste-b') returning id into v_org_b;
  insert into public.project_settings (organization_id, nome_projeto, codigo_prefixo) values (v_org_b, 'Projeto Teste B', 'TSTB');
  insert into public.memberships (organization_id, user_id, role) values (v_org_b, '00000000-0000-4000-a000-000000000009', 'admin');
  insert into public.experiments (organization_id, titulo, descricao, is_demo, created_by)
  values (v_org_b, '[DEMONSTRAÇÃO] Experimento da organização B', 'Não deve ser visível para a organização A.', true,
    '00000000-0000-4000-a000-000000000009');
  insert into public.memberships (organization_id, user_id, role) values (v_org_b, '00000000-0000-4000-a000-000000000009', 'coordenacao');
end $$;

-- ============================================================================================================
-- Ensaio em campo realista: "Meraki Soja 2026–2027" (DBC, 8 tratamentos × 4 blocos = 32 parcelas, 6 visitas
-- de VE a R4). Valores gerados de forma determinística a partir das colunas do catálogo (stage_templates.colunas),
-- com efeito de tratamento (eficácia), de bloco e ruído fixo — o mesmo resultado a cada `supabase db reset`.
-- Dados ilustrativos (is_demo = true). A colheita (R8) fica em aberto: lance-a pela visita para ver a produtividade.
-- ============================================================================================================
do $$
declare
  v_org uuid := (select id from public.organizations where slug = 'entomo-agro-360');
  v_farm uuid := (select id from public.farms where nome = 'Fazenda Meraki' limit 1);
  v_soja uuid := (select id from public.cultures where organization_id is null and codigo = 'soja');
  v_exp uuid;
  v_pesq uuid := (select id from public.people where user_id = '00000000-0000-4000-a000-000000000003' limit 1);
  v_plantio date := date '2026-09-20';
  v_emerg date := date '2026-09-25';
  v_trat uuid[] := '{}';
  v_t uuid;
  v_visit uuid;
  v_rec uuid;
  v_st record;
  v_p record;
  v_col jsonb;
  v_vals jsonb;
  v_eff numeric;
  v_n numeric;
  v_x numeric;
  v_vi int := 0;
  v_ti int;
  v_oc boolean;
  -- tratamento: código, descrição, eficácia relativa (0 = testemunha)
  v_trats text[][] := array[
    ['T1', 'Testemunha (sem aplicação)', '0'],
    ['T2', 'Fungicida A (2 aplicações: R1 e R3)', '0.55'],
    ['T3', 'Fungicida A + multissítio', '0.70'],
    ['T4', 'Inseticida biológico (Bt) em V4', '0.45'],
    ['T5', 'Programa completo (fungicida + inseticida + multissítio)', '0.90'],
    ['T6', 'Fungicida B (3 aplicações)', '0.65'],
    ['T7', 'Indutor de resistência', '0.35'],
    ['T8', 'Fungicida B + inseticida seletivo', '0.80']
  ];
  -- visitas: estádio, DAE
  v_visitas text[][] := array[['VE', '4'], ['V3', '22'], ['V6', '38'], ['R1', '47'], ['R3', '60'], ['R4', '70']];
  -- clima: temperatura, umidade do ar, chuva, vento, condição do solo
  v_clima text[][] := array[
    ['29', '62', '0', 'fraco', 'úmido'], ['31', '55', '12', 'moderado', 'úmido'], ['32', '50', '0', 'fraco', 'seco'],
    ['30', '68', '25', 'fraco', 'encharcado'], ['28', '74', '8', 'moderado', 'úmido'], ['30', '66', '0', 'fraco', 'úmido']
  ];
begin
  if v_org is null or v_soja is null then
    raise notice 'Seed do ensaio em campo ignorado: organização ou cultura soja ausente';
    return;
  end if;

  insert into public.experiments (organization_id, titulo, titulo_curto, area_tematica, culturas, organismos, palavras_chave,
    descricao, objetivo_geral, fonte_cadastro, informante, data_informacao, pesquisador_principal_id, farm_id, data_inicio, data_termino_prevista,
    fase, disponibilidade, nivel_acesso, acompanhamento_ativo, is_demo, created_by,
    culture_id, talhao, cultivar, sistema, ciclo, data_plantio, data_emergencia, responsavel_tecnico, avaliadores,
    area_util_parcela_m2, criterios_ranking)
  values (v_org, 'Meraki Soja 2026–2027 — Programas de manejo fitossanitário', 'Meraki Soja 26/27', 'Fitossanidade',
    '{soja}', '{ferrugem-asiática,lagartas,percevejos}', '{soja,fungicida,DBC,ranking}',
    'Ensaio ilustrativo em delineamento de blocos casualizados (DBC) com 8 tratamentos e 4 repetições.',
    'Comparar programas de manejo fitossanitário quanto a desfolha, severidade de doenças, pragas e produtividade.',
    'Seed local', 'Seed local', current_date, v_pesq, v_farm, v_plantio, date '2027-02-15',
    'andamento', 'fornecido', 'colaboradores', true, true, '00000000-0000-4000-a000-000000000002',
    v_soja, 'Talhão 7', 'BRS 1074 IPRO', 'Sequeiro, plantio direto', 'Precoce (GM 7.4)', v_plantio, v_emerg,
    'Coordenação Teste', '{"Estudante Teste 1","Estudante Teste 2"}', 10,
    '[{"variavel":"desfolha_pct","estadio":"R4","sentido":"menor","rotulo":null},{"variavel":"severidade_pct","estadio":null,"sentido":"menor","rotulo":null},{"variavel":"vagens_planta","estadio":null,"sentido":"maior","rotulo":null}]'::jsonb)
  returning id into v_exp;

  insert into public.experiment_members (organization_id, experiment_id, user_id, acesso, funcao) values
    (v_org, v_exp, '00000000-0000-4000-a000-000000000002', 'proprietario', 'pesquisador_principal'),
    (v_org, v_exp, '00000000-0000-4000-a000-000000000005', 'colaborador', 'equipe_tecnica'),
    (v_org, v_exp, '00000000-0000-4000-a000-000000000006', 'colaborador', 'equipe_tecnica')
  on conflict do nothing;

  for v_ti in 1 .. array_length(v_trats, 1) loop
    insert into public.experiment_treatments (organization_id, experiment_id, codigo, descricao, ordem, testemunha)
    values (v_org, v_exp, v_trats[v_ti][1], v_trats[v_ti][2], v_ti, v_ti = 1)
    returning id into v_t;
    v_trat := v_trat || v_t;
  end loop;

  -- parcelas: bloco × 100 + posição sorteada (fixa) dentro do bloco
  insert into public.experiment_plots (organization_id, experiment_id, codigo, bloco, treatment_id, ordem, area_util_m2)
  select v_org, v_exp, (b * 100 + s.pos)::text, b, v_trat[s.t], (b - 1) * 8 + s.pos, 10
  from generate_series(1, 4) b
  cross join lateral (
    select g.t, row_number() over (order by md5(b::text || '-' || g.t::text)) as pos from generate_series(1, 8) as g(t)
  ) s;

  for v_vi in 1 .. array_length(v_visitas, 1) loop
    select id, codigo, nome, colunas into v_st from public.stage_templates where culture_id = v_soja and codigo = v_visitas[v_vi][1];
    insert into public.visit_schedules (organization_id, titulo, data_hora, local, farm_id, status, is_demo, created_by)
    values (v_org, 'Meraki Soja 26/27 · ' || v_st.codigo || ' — ' || v_st.nome,
      ((v_emerg + v_visitas[v_vi][2]::int)::timestamp + interval '9 hours') at time zone 'America/Bahia',
      'Fazenda Meraki — Talhão 7', v_farm, 'realizada', true, '00000000-0000-4000-a000-000000000005')
    returning id into v_visit;
    insert into public.visit_schedule_experiments (visit_id, experiment_id, organization_id) values (v_visit, v_exp, v_org);
    insert into public.visit_records (organization_id, visit_id, experiment_id, objetivo, etapa_atual, status, is_demo, created_by,
      stage_template_id, estadio_observado, dae_real, avaliador, talhao, temperatura_c, umidade_ar_pct, chuva_mm, vento, condicao_solo)
    values (v_org, v_visit, v_exp, 'Avaliação do estádio ' || v_st.codigo, v_st.codigo,
      (case when v_vi = array_length(v_visitas, 1) then 'preenchida' else 'conferida' end)::public.record_status, true,
      '00000000-0000-4000-a000-000000000005', v_st.id, v_st.codigo, v_visitas[v_vi][2]::int,
      case when v_vi % 2 = 0 then 'Estudante Teste 2' else 'Estudante Teste 1' end, 'Talhão 7',
      v_clima[v_vi][1]::numeric, v_clima[v_vi][2]::numeric, v_clima[v_vi][3]::numeric, v_clima[v_vi][4], v_clima[v_vi][5])
    returning id into v_rec;

    for v_p in select p.id, p.bloco, array_position(v_trat, p.treatment_id) as t from public.experiment_plots p where p.experiment_id = v_exp loop
      v_eff := v_trats[v_p.t][3]::numeric;
      -- os programas só se diferenciam da testemunha a partir de V6
      if v_vi <= 2 then v_eff := v_eff * 0.25; end if;
      v_n := (((v_p.t * 7 + v_p.bloco * 13 + v_vi * 5) % 9) - 4) / 4.0;
      v_vals := '{}';
      for v_col in select value from jsonb_array_elements(v_st.colunas) loop
        continue when v_col ->> 'tipo' = 'texto';
        v_x := case v_col ->> 'key'
          when 'estande_m' then 14 + v_n
          when 'vigor' then 4 + round(v_n / 2)
          when 'fitotox_pct' then case when v_p.t in (4, 7) then 2 + v_n else 0 end
          when 'altura_cm' then v_visitas[v_vi][2]::int * 0.95 + 4 + v_n * 2 + v_eff * 3
          when 'desfolha_pct' then (1 - v_eff) * (4 + v_vi * 3) + 2 + v_n * 1.5 + (v_p.bloco - 2.5)
          when 'lagartas_pano' then round((1 - v_eff) * 5 + 1 + v_n)
          when 'percevejos_pano' then round((1 - v_eff) * 3 + 0.5 + v_n * 0.6)
          when 'severidade_pct' then (1 - v_eff) * (v_vi * 2.5) + 0.5 + v_n
          when 'nodulacao' then 2 + case when v_n > 0 then 1 else 0 end
          when 'fechamento_pct' then v_visitas[v_vi][2]::int * 1.5 + v_eff * 5 + v_n * 2
          when 'flores_planta' then 18 + v_eff * 6 + v_n * 2
          when 'vagens_planta' then 30 + v_eff * 16 + v_n * 3 - (v_p.bloco - 2.5)
          when 'graos_vagem' then 2.3 + v_eff * 0.3 + v_n * 0.05
          when 'acamamento' then 1 + case when v_n > 0.5 then 1 else 0 end
          else null end;
        continue when v_x is null;
        v_x := greatest(coalesce((v_col ->> 'min')::numeric, 0), least(coalesce((v_col ->> 'max')::numeric, 1000000), v_x));
        v_x := case when v_col ->> 'tipo' = 'escala' then round(v_x) else round(v_x, 1) end;
        v_vals := v_vals || jsonb_build_object(v_col ->> 'key', v_x);
      end loop;
      v_oc := v_p.t = 1 and v_vi >= 4 and v_p.bloco = 3;
      insert into public.plot_assessments (organization_id, experiment_id, visit_record_id, plot_id, stage_template_id, valores,
        ocorrencia, ocorrencia_descricao, origem, created_by)
      values (v_org, v_exp, v_rec, v_p.id, v_st.id, v_vals,
        v_oc, case when v_oc then 'Reboleira com sintomas de ferrugem' end,
        case when v_vi = 3 then 'planilha' else 'manual' end, '00000000-0000-4000-a000-000000000005');
    end loop;

    if v_st.codigo = 'R1' then
      insert into public.management_decisions (organization_id, experiment_id, visit_record_id, aplicar_defensivo, reavaliar,
        comunicar_cliente, produto, dose, justificativa, responsavel, prazo, created_by)
      values (v_org, v_exp, v_rec, true, true, true, 'Conforme protocolo de cada tratamento', 'Bula',
        'Primeira aplicação programada em R1; chuva acima de 20 mm favorece ferrugem.', 'Coordenação Teste', v_emerg + 50,
        '00000000-0000-4000-a000-000000000002');
    end if;
  end loop;
end $$;
