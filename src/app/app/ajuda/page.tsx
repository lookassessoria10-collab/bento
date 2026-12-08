import type { Metadata } from "next";
import Link from "next/link";
import { Camera, ClipboardList, FileSpreadsheet, HelpCircle, Medal, Share2, ShieldCheck, Smartphone, Sprout, Users } from "lucide-react";
import { requireContext } from "@/lib/auth";
import { ROLE_LABELS } from "@/lib/permissions";
import { Card, CardBody, CardHeader, PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Central de ajuda" };

type Tutorial = { id: string; titulo: string; icone: React.ComponentType<{ className?: string }>; passos: React.ReactNode[]; dica?: string };
type Segmento = { id: string; titulo: string; descricao: string; papeis: string[]; tutoriais: Tutorial[] };

const SEGMENTOS: Segmento[] = [
  {
    id: "campo",
    titulo: "Equipe de campo",
    descricao: "Lançar avaliações na área, no celular ou no caderno impresso.",
    papeis: ["estudante"],
    tutoriais: [
      {
        id: "visita",
        titulo: "Abrir a visita do estádio",
        icone: Sprout,
        passos: [
          "Em Ensaios, abra o ensaio e toque em “Campo e resultados”.",
          "Na linha do tempo fenológica, toque no estádio (ex.: R5.1). O painel mostra a janela de DAE, o foco da avaliação e o critério de decisão.",
          "Toque em “Nova visita deste estádio”. O DAE é calculado pela emergência observada (ou plantio + 5 dias, se ainda não informada) e pode ser corrigido.",
          "Informe estádio observado, avaliador, talhão e clima (temperatura, umidade, chuva, vento, solo).",
        ],
        dica: "O contador “42/120 parcelas” mostra quanto do estádio já foi lançado.",
      },
      {
        id: "modo-campo",
        titulo: "Lançar no modo campo (celular)",
        icone: Smartphone,
        passos: [
          "Na visita, escolha “Modo campo”: uma parcela por vez, botões grandes e teclado numérico.",
          "Avance com “Próxima”. Marque “Ocorrência” quando houver algo fora do padrão e escreva uma observação curta.",
          "Sem sinal? O rascunho fica salvo no próprio aparelho. Ao voltar a conexão, toque em “Salvar na visita”.",
          "No escritório, use o “Modo grade”: Tab avança de coluna, Enter desce para a próxima parcela.",
        ],
      },
      {
        id: "caderno",
        titulo: "Caderno impresso + foto (digitalização)",
        icone: Camera,
        passos: [
          "Na visita, baixe o “Caderno PDF”: cada página tem QR code, 4 marcadores nos cantos e faixas de 11 parcelas.",
          "Preencha à caneta, com letra de forma. Use os quadrados [ ] para ocorrências e decisões de manejo.",
          "No menu, toque em “Escanear ficha” (no celular, fica na barra de baixo), escolha o ensaio e a visita — ou crie a visita ali mesmo — e fotografe a página inteira, de cima, com boa luz. Dá para enviar várias fotos de uma vez.",
          "Revise: valores com confiança abaixo de 80%, vazios ou parcelas desconhecidas aparecem destacados. Use zoom para conferir com a foto.",
          "Toque em “Confirmar e Salvar na Visita”. Os valores entram com origem “foto (OCR)”.",
        ],
        dica: "A foto fica guardada em armazenamento privado como evidência. Nada é salvo antes da sua confirmação.",
      },
    ],
  },
  {
    id: "gestao",
    titulo: "Gestão técnica",
    descricao: "Montar o ensaio, importar parcelas, definir critérios e gerar materiais.",
    papeis: ["coordenacao", "pesquisador", "admin"],
    tutoriais: [
      {
        id: "assistente",
        titulo: "Criar um ensaio em 3 passos",
        icone: ClipboardList,
        passos: [
          <>
            Abra <Link className="font-semibold text-brand-800 underline" href="/app/experimentos/novo-ensaio">Novo ensaio (assistente)</Link>.
          </>,
          "Passo 1: cultura (os estádios e colunas vêm do catálogo), local, talhão, cultivar, sistema, ciclo, plantio e responsável técnico.",
          "Passo 2: tratamentos (um por linha; marque a testemunha).",
          "Passo 3: delineamento (blocos/repetições) e numeração das parcelas. A prévia mostra o croqui antes de criar.",
        ],
      },
      {
        id: "planilhas",
        titulo: "Planilhas: modelo, importação e exportação",
        icone: FileSpreadsheet,
        passos: [
          "Em Parcelas ou na visita, baixe o modelo (.xlsx ou .csv), já com as parcelas do ensaio.",
          "Importe a planilha: a prévia valida linha a linha e aponta erros antes de gravar. Parcelas e avaliações são gravadas em lote (milhares de linhas).",
          "Em Resultados, exporte a planilha consolidada. Ela respeita os filtros ativos (estádio, tratamento, parcela, período).",
        ],
      },
      {
        id: "resultados",
        titulo: "Estatística, ranking e pódio",
        icone: Medal,
        passos: [
          "Em Resultados você vê média, mediana, desvio-padrão, CV%, mínimo e máximo por tratamento, e a ANOVA quando há repetições.",
          "A produtividade é calculada em kg/ha e sc/ha, corrigida para 13% de umidade, a partir do peso, umidade e área colhida da colheita (R8).",
          "Defina os critérios do pódio (variável, estádio e sentido). O primeiro ordena, os demais desempatam.",
          "Clique numa posição do pódio, numa barra ou num estádio para filtrar tudo. O relatório PDF e a planilha seguem o mesmo filtro.",
          "Gere slides 16:9 e banners de campo (90×120, 80×120, A0) com pódio, gráfico e QR code.",
        ],
      },
      {
        id: "link",
        titulo: "Link do cliente",
        icone: Share2,
        passos: [
          "Em Resultados, clique em “Link do cliente”: o ensaio já vem selecionado.",
          "Escolha quais tratamentos e parcelas o cliente verá, o período e a validade. Senha é opcional e enviada por outro canal.",
          "Copie o link na hora: ele não é exibido de novo. Revogue quando quiser, em Compartilhamentos.",
        ],
        dica: "O link carrega o token após o “#”, que não vai para logs de servidor. O escopo é aplicado no servidor: o navegador do cliente nunca recebe dados fora dele.",
      },
    ],
  },
  {
    id: "clientes",
    titulo: "Clientes (link compartilhado)",
    descricao: "O que aparece no painel recebido e como lê-lo.",
    papeis: [],
    tutoriais: [
      {
        id: "ler",
        titulo: "Como ler o painel do ensaio",
        icone: HelpCircle,
        passos: [
          "O pódio mostra os tratamentos melhor posicionados pelo critério definido pela equipe técnica (por padrão, sc/ha a 13% de umidade).",
          "“vs. testemunha” compara cada tratamento com o de referência.",
          "CV% baixo indica parcelas homogêneas. Acima de ~20%, leia com cautela.",
          "Clique no pódio, nas barras ou nos estádios para filtrar. Clique de novo para remover o filtro.",
          "O painel é somente leitura e mostra apenas os tratamentos, as parcelas e o período liberados no link. Em “Como ler este painel” há esta ajuda resumida.",
        ],
      },
    ],
  },
];

const PERFIS: { titulo: string; para: string; passos: string[] }[] = [
  { titulo: "Equipe executora", para: "estudante", passos: ["Cadastra ensaios e visitas, lança avaliações e envia fichas para conferência.", "Não libera conteúdo que redigiu."] },
  { titulo: "Responsável técnico", para: "pesquisador", passos: ["Vê os ensaios em que participa.", "Valida resultados e escolhe os canais autorizados."] },
  { titulo: "Coordenação", para: "coordenacao", passos: ["Acompanha painéis e relatórios.", "Faz a revisão final e cria links para clientes."] },
  { titulo: "Administração", para: "admin", passos: ["Convida membros e atribui papéis.", "Configura limites e integrações. Não concede aprovação técnica."] },
];

export default async function HelpPage() {
  const ctx = await requireContext();
  const meu = (papeis: string[]) => papeis.some((p) => ctx.roles.includes(p as never));
  return (
    <>
      <PageHeader title="Central de ajuda" description={`Tutoriais curtos por perfil. Seus papéis: ${ctx.roles.map((r) => ROLE_LABELS[r]).join(", ")}. Dica: Ctrl/⌘ K abre a busca rápida de qualquer tela.`} />
      <nav aria-label="Seções da ajuda" className="mb-6 flex flex-wrap gap-2">
        {SEGMENTOS.map((s) => (
          <a key={s.id} href={`#${s.id}`} className={`rounded-full px-4 py-1.5 text-sm font-semibold ring-1 ${meu(s.papeis) ? "bg-brand-800 text-white ring-brand-800" : "bg-surface text-brand-900 ring-border hover:bg-brand-50"}`}>
            {s.titulo}
          </a>
        ))}
        <a href="#perfis" className="rounded-full bg-surface px-4 py-1.5 text-sm font-semibold text-brand-900 ring-1 ring-border hover:bg-brand-50">
          Perfis e permissões
        </a>
      </nav>

      <div className="space-y-10">
        {SEGMENTOS.map((s) => (
          <section key={s.id} id={s.id} aria-labelledby={`h-${s.id}`} className="scroll-mt-24">
            <h2 id={`h-${s.id}`} className="font-display text-xl font-semibold text-brand-950">
              {s.titulo}
            </h2>
            <p className="mb-4 text-sm text-muted">{s.descricao}</p>
            <div className="grid gap-4 md:grid-cols-2">
              {s.tutoriais.map((t) => (
                <Card key={t.id} id={`${s.id}-${t.id}`}>
                  <CardHeader
                    title={
                      <span className="flex items-center gap-2">
                        <t.icone aria-hidden className="h-4 w-4 text-brand-700" /> {t.titulo}
                      </span>
                    }
                  />
                  <CardBody>
                    <ol className="list-decimal space-y-1.5 pl-5 text-sm">
                      {t.passos.map((p, i) => (
                        <li key={i}>{p}</li>
                      ))}
                    </ol>
                    {t.dica && <p className="mt-3 rounded-lg bg-brand-50 p-2.5 text-xs text-brand-950">{t.dica}</p>}
                  </CardBody>
                </Card>
              ))}
            </div>
          </section>
        ))}

        <section id="perfis" aria-labelledby="h-perfis" className="scroll-mt-24">
          <h2 id="h-perfis" className="mb-4 flex items-center gap-2 font-display text-xl font-semibold text-brand-950">
            <Users aria-hidden className="h-5 w-5" /> Perfis e permissões
          </h2>
          <div className="grid gap-4 md:grid-cols-2">
            {PERFIS.map((g) => (
              <Card key={g.titulo} className={ctx.roles.includes(g.para as never) ? "border-brand-500" : undefined}>
                <CardHeader title={g.titulo} />
                <CardBody>
                  <ul className="list-disc space-y-1 pl-5 text-sm">
                    {g.passos.map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ul>
                </CardBody>
              </Card>
            ))}
            <Card className="md:col-span-2">
              <CardHeader title={<span className="flex items-center gap-2"><ShieldCheck aria-hidden className="h-4 w-4 text-brand-700" /> Princípios de registro</span>} />
              <CardBody>
                <ul className="list-disc space-y-1 pl-5 text-sm">
                  <li>Identifique fonte, autoria, data, origem do dado (manual, planilha ou foto) e última atualização.</li>
                  <li>Nunca complete dados por estimativa. Deixe em branco ou marque “A confirmar”.</li>
                  <li>Leituras por foto só valem depois de revisadas e confirmadas por uma pessoa.</li>
                  <li>Clientes veem somente o escopo liberado no link, até a validade ou a revogação.</li>
                </ul>
              </CardBody>
            </Card>
          </div>
        </section>
      </div>
    </>
  );
}
