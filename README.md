# Bento

**Plataforma para gestão de ensaios agrícolas em campo.**
Assinatura: *Gestão de ensaios agrícolas*.

O Bento acompanha o ensaio do plantio ao pódio: cadastro guiado (assistente em 3 passos), catálogo de culturas com estádios fenológicos (soja com 15 estádios, milho, milheto, algodão e nematoides), tratamentos e parcelas em escala (2.000+ por ensaio), visitas por estádio com DAE automático, lançamento no celular (modo campo, com rascunho offline) ou na grade do escritório, planilhas (.xlsx/.csv) com validação linha a linha, e **digitalização do caderno de campo por foto** (OpenAI Vision, com revisão humana obrigatória).

Nos resultados: **estatística descritiva** (média, mediana, desvio-padrão, CV%, mínimo e máximo), **ANOVA** (DIC/DBC), **produtividade em kg/ha e sc/ha corrigida para 13% de umidade**, **ranking e pódio** com critérios configuráveis, filtros cruzados (clique no pódio, nas barras ou nos estádios), relatório PDF, slides 16:9, banners de campo com QR code e **link seguro para o cliente**, limitado a tratamentos, parcelas e período escolhidos.

Também mantém o fluxo de acompanhamento e comunicação: visitas com fichas, resultados recebidos, biblioteca de arquivos, pendências, motor de revisão (conferência → validação técnica → revisão final), boletins, dossiês e painéis compartilháveis.

> Leituras por foto nunca são gravadas sem revisão e confirmação de uma pessoa. A estatística é uma ferramenta de apoio: a interpretação final continua com o responsável técnico do ensaio.

## Stack

Next.js 16 (App Router, TypeScript estrito) · Tailwind CSS 4 · Supabase (Postgres + RLS, Auth, Storage) · Zod · @react-pdf/renderer (PDF real no servidor) · OpenAI SDK (Responses API + Structured Outputs, somente servidor) · write-excel-file · qrcode/jsQR · Vitest · Playwright · Vercel · GitHub Actions.

## Início rápido (local)

Pré-requisitos: Node 20.9+, Docker.

```bash
npm install
npx supabase start          # sobe Postgres/Auth/Storage locais nas portas 557xx e aplica migrations + seed
cp .env.example .env.local  # preencha com os valores exibidos por `npx supabase status`
npm run dev                 # http://localhost:3000
```

Usuários de teste do seed **local** (senha `bento-local-123`, válida apenas no Supabase local):
`admin@`, `coordenacao@`, `pesquisador@`, `pesquisador2@`, `estudante@`, `estudante2@`, `editor@`, `leitor@`, `outraorg@` — todos `@bento.local`. Os registros do seed exibem o selo **“Dados ilustrativos”**.

O seed local inclui o ensaio **“Meraki Soja 2026–2027”**: DBC com 8 tratamentos × 4 blocos (32 parcelas), 6 visitas de VE a R4 com avaliações geradas a partir do catálogo, decisão de manejo em R1 e critérios de ranking salvos. A colheita (R8) fica em aberto para você lançar e ver a produtividade a 13%.

**Digitalização por foto:** sem `OPENAI_API_KEY` (ou com `OCR_SIMULADO=1`), o ambiente de desenvolvimento usa uma leitura simulada e determinística, com um aviso na tela. Em produção, sem chave, a rota responde com erro de configuração e nunca simula.

## Scripts

| Comando | O que faz |
|---|---|
| `npm run dev` / `build` / `start` | App |
| `npm run lint` · `npm run typecheck` | Qualidade |
| `npm test` | Testes unitários (Vitest) |
| `npm run test:integration` | RLS, isolamento, fluxo de aprovação e Storage contra o Supabase local |
| `npm run test:e2e` | Playwright (desktop + celular) contra `npm run dev` (banco com seed + `npm run demo:apply`) |
| `npm run db:reset` | Recria o banco local do zero (migrations + seed) |
| `npm run db:types` | Regenera `src/lib/supabase/database.types.ts` |
| `npm run bootstrap:admin -- --email x@y --nome "Nome"` | Cria o primeiro administrador em produção |
| `npx tsx scripts/gerar-catalogo-sql.ts [--check]` | Regera (ou confere) o bloco do catálogo de culturas na migração a partir de `src/lib/campo/catalogo.ts` |

## Estrutura

```
supabase/migrations/   schema, RLS, RPCs de fluxo, Storage, configuração inicial, ensaios em campo
supabase/seed.sql      dados fictícios — somente ambiente local
src/proxy.ts           sessão Supabase + checagem otimista de /app
src/lib/               auth, permissões, workflow, métricas, validação, PDF, camada de dados por domínio
src/lib/campo/         catálogo de culturas/estádios, colunas tipadas, planilhas, filtros, parcelas
src/lib/estatistica/   descritiva, colheita (13% U), ranking/pódio, estratégias (ANOVA; Tukey/Scott-Knott plugáveis)
src/lib/ocr/           esquema Zod da ficha, QR do caderno, extração (OpenAI) e revisão
src/app/app/           área autenticada (experimentos e campo, visitas, atividades, resultados, biblioteca,
                       aprovações, editorial, relatórios, equipe, configurações, busca, notificações)
src/app/               login, convite, recuperação, portal público, privacidade, transparência
tests/unit|integration|e2e
docs/                  arquitetura, permissões, fluxos, deploy, segurança, operação, pendências reais
```

## Identidade visual

- Marca vetorial em `src/components/logo.tsx` (`BentoMark`, `Logo`), também em `public/brand/` (marca e ícone de app) e `src/app/icon.svg` (favicon).
- Paleta: `#165D3B` (verde profundo), `#3E9B5F` (verde médio), `#A7D572` (verde-lima). Tokens em `src/app/globals.css`.
- Tipografia: Outfit (títulos e números) e Plus Jakarta Sans (texto).
- Navegação: menu lateral no desktop; barra inferior com “Mais” no celular e no tablet.
- Tela de carregamento com a marca: `src/components/splash.tsx` (`app/loading.tsx` e `app/app/loading.tsx`).
- Nome, assinatura e descrição em um só lugar: `src/lib/marca.ts`.
- Busca rápida e comandos: **Ctrl/⌘ K** em qualquer tela autenticada. Central de ajuda em `/app/ajuda`.

## Documentação

- [docs/ensaios-campo.md](docs/ensaios-campo.md) — ensaios em campo: catálogo, DAE, planilhas, OCR, estatística, pódio, link do cliente
- [docs/arquitetura.md](docs/arquitetura.md) — modelo de dados (diagrama ER) e decisões
- [docs/permissoes.md](docs/permissoes.md) — matriz de acesso e como é testada
- [docs/fluxos.md](docs/fluxos.md) — visitas, resultados, revisão e publicação
- [docs/seguranca.md](docs/seguranca.md) — RLS, Storage, material público, LGPD
- [docs/deploy.md](docs/deploy.md) — GitHub, Supabase, Vercel, SMTP, backup
- [docs/operacao.md](docs/operacao.md) — guia rápido para equipe de campo, responsáveis técnicos e coordenação
- [docs/pendencias-reais.md](docs/pendencias-reais.md) — o que depende de credenciais/autorizações externas
