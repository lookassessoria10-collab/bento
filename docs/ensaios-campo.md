# Ensaios em campo

Fluxo completo de um ensaio agrícola no Bento, do cadastro ao link do cliente. Tutoriais curtos para cada perfil também estão em `/app/ajuda`.

## 1. Modelo de dados (migração `20261206000016_ensaios_campo.sql`)

| Tabela | Papel |
|---|---|
| `cultures` | Culturas. `organization_id` nulo = catálogo global (soja, milho, milheto, algodão, nematoides). |
| `stage_templates` | Estádios por cultura: código, nome, janela de DAE, grupo de manejo, foco da avaliação, critério de decisão e **exatamente 4 colunas tipadas** (`numero`, `escala`, `texto`). |
| `experiments` (+ colunas) | `culture_id`, talhão, cultivar, sistema, ciclo, plantio, emergência observada, responsável técnico, avaliadores, área útil da parcela, `criterios_ranking`. |
| `experiment_treatments` | Tratamentos (código único por ensaio, `testemunha`). |
| `experiment_plots` | Parcelas (código único por ensaio, bloco, tratamento, área útil). Gravadas em lote; listagem paginada no servidor. |
| `visit_records` (+ colunas) | Visita por estádio: `stage_template_id`, estádio observado, `dae_real`, avaliador, talhão e clima. |
| `plot_assessments` | Uma linha por visita × parcela. `valores` em JSONB validado por Zod contra as colunas do estádio; `ocorrencia`; `origem` (`manual`, `planilha`, `foto_ocr`); `confianca_ocr` só quando a origem é foto. |
| `field_sheet_scans` | Cada foto enviada: resultado da extração, modelo, se foi simulada, status (`extraido` → `confirmado`/`descartado`). |
| `management_decisions` | Decisão de manejo 1:1 com a visita: 4 caixas (aplicar defensivo, reavaliar, coletar amostra, comunicar cliente) + produto, dose, justificativa, responsável, prazo, observações. |

Tudo está sob RLS: as mesmas regras de leitura e escrita do ensaio (`private.can_read_experiment` / `can_write_experiment`). Gatilhos garantem que parcela, tratamento, visita e avaliação pertençam ao mesmo ensaio, e que clientes de API só escrevam em fichas abertas.

O catálogo é **gerado** a partir de `src/lib/campo/catalogo.ts`: `npx tsx scripts/gerar-catalogo-sql.ts` regrava o bloco entre `-- >>> catalogo` e `-- <<< catalogo` na migração, e `--check` falha se estiverem divergentes (usado nos testes).

## 2. DAE e linha do tempo

- `DAE = data da visita − emergência`. Sem emergência observada, usa **plantio + 5 dias** (estimada, e a tela avisa).
- O estádio esperado vem da janela `dae_min..dae_max` de cada modelo. A linha do tempo mostra cada estádio como passado, atual ou futuro, com o progresso de lançamento (“42/120 parcelas”).
- O DAE da visita é preenchido automaticamente e pode ser corrigido.

Código: `src/lib/dae.ts`.

## 3. Lançamento

- **Modo campo** (celular): uma parcela por vez, botões grandes e rascunho em `localStorage` (`bento-campo:<visita>`), que sobrevive a falta de sinal.
- **Modo grade** (escritório): Tab avança de coluna, Enter desce de linha.
- **Planilha**: modelo `.xlsx`/`.csv` já com as parcelas, prévia com erro por linha (Zod) e gravação em lote. A exportação consolidada respeita os filtros.

Números aceitam vírgula decimal e separador de milhar (`1.234,5`). Escalas respeitam mínimo e máximo do catálogo.

## 4. Caderno impresso e digitalização por foto

1. **Caderno PDF** (`/campo/pdf/caderno?estadio=R3`): cada página tem QR code `BENTO1:{experimento_id, estadio_codigo, pagina, faixa_parcelas}`, 4 marcadores de canto, faixas de 11 parcelas, colunas do estádio e caixas `[ ]` para ocorrência e decisão de manejo.
2. **Captura** (`<input type="file" accept="image/*" capture="environment" multiple>`): a foto é corrigida pela orientação EXIF, reduzida a no máximo 2048 px (JPEG 0,85) e o QR é lido no aparelho (jsQR).
3. **`POST /api/fichas/extrair-foto`** (somente servidor):
   - autenticação e permissão de escrita no ensaio, limite de 20 envios por minuto por usuário, até 8 MB, JPEG/PNG/WebP;
   - confere o QR: experimento diferente → 422; estádio diferente → aviso;
   - grava a foto no Storage privado e registra o arquivo;
   - chama `extrairFicha` (SDK `openai`, `client.responses.parse` + `zodTextFormat`, imagem com `detail: "high"`, `store: false`). O esquema usa `.nullable()` em vez de `.optional()`, como exige o Structured Outputs. Recusa, resposta incompleta e erros 401/429/400 são tratados com mensagens claras;
   - grava `field_sheet_scans` com o resultado.
4. **Revisão** (`/visita/<id>/escanear`): zoom e arraste na foto; destaque para confiança < 0,80, valores nulos e parcelas desconhecidas. **“Confirmar e Salvar na Visita”** grava em lote com `origem = foto_ocr` e a confiança de cada linha.

Variáveis: `OPENAI_API_KEY` (obrigatória em produção), `OPENAI_VISION_MODEL` (padrão `gpt-6.1-terra`, alternativa `gpt-6-luna`), `OCR_SIMULADO=1` (força a leitura simulada). Sem chave fora de produção, a leitura é **simulada e determinística**: a linha 3 vem com baixa confiança, a linha 5 com um valor nulo e a linha 7 com uma parcela desconhecida, para exercitar a revisão. A chave nunca chega ao navegador nem aos logs.

## 5. Estatística, ranking e pódio

`src/lib/estatistica/`:

- `descritiva.ts`: n, média, mediana, desvio-padrão amostral, CV%, mínimo e máximo.
- `colheita.ts`: `kg/ha = peso × (100 − U) / (100 − 13) × 10.000 / área`; `sc/ha = kg/ha ÷ 60`. Sem área colhida, usa a área útil da parcela ou do ensaio.
- `ranking.ts`: critérios `{variavel, estadio, sentido}`. O 1º ordena e os demais desempatam; empates dividem a posição. Mostra a diferença % para a testemunha. Sem critério salvo, usa `produtividade_sc_ha`.
- `estrategias.ts`: interface `FormulaStatStrategy` com `DescritivaStrategy` e `AnovaStrategy` (DIC ou DBC conforme os blocos; p-valor de F pela beta incompleta). Tukey e Scott-Knott entram como novas estratégias, sem mexer nas telas.

Filtros (`src/lib/campo/filtros.ts`): estádio, tratamento, parcela, período e variável, com a mesma interpretação na tela, no PDF e na planilha. Na tela, clicar no pódio, numa barra ou num estádio aplica o filtro cruzado.

## 6. Materiais

- **Relatório PDF** com os filtros ativos descritos no cabeçalho.
- **Slides 16:9** (`/campo/pdf/slides`): capa, ficha do ensaio, pódio, gráfico, ranking e estatística.
- **Banners** 90×120 cm, 80×120 cm e A0, com QR code para o ensaio, pódio, gráfico e marca-d’água.

## 7. Link do cliente

Em Resultados › “Link do cliente” (ou Compartilhamentos › Criar link, seção “Ensaio em campo selecionado”):

- escopo = ensaio + tratamentos permitidos + parcelas permitidas (por código) + período + validade (`expira_em`) + estado (`ativo`/revogado);
- o escopo é aplicado **no servidor** (`buildShareDto`): o navegador do cliente nunca recebe dados fora dele. IDs internos são trocados por opacos (`t1`, `p1`), e colunas de texto livre e observações não saem;
- o painel tem filtro cruzado local e a ajuda “Como ler este painel”.

**Por que `/compartilhado#token` e não `/compartilhado/[token]`:** o token fica depois do `#`, que o navegador não envia ao servidor. Assim ele não aparece em logs de acesso, cabeçalhos `Referer` nem históricos de proxy. A página lê o fragmento e o envia no corpo de um `POST` para `/api/compartilhado`. Só o SHA-256 do token fica no banco, e a senha opcional usa scrypt com bloqueio após 5 erros.

## 8. Busca rápida

**Ctrl/⌘ K** abre a paleta: páginas do menu, atalhos (novo ensaio, ajuda) e busca em ensaios, parcelas, tratamentos, visitas e arquivos (`GET /api/busca`, sob RLS e filtrada pela organização).
