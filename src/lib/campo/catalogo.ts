/**
 * Catálogo padrão de culturas e estádios fenológicos (fonte única).
 * A migração 20261206000016 semeia exatamente este conteúdo (gerado por scripts/gerar-catalogo-sql.ts);
 * os testes garantem que os dois continuam iguais.
 */

export type ColunaNumero = { key: string; label: string; tipo: "numero"; unidade?: string; min?: number; max?: number; casas?: number };
export type ColunaEscala = { key: string; label: string; tipo: "escala"; min: number; max: number; rotulos?: string[] };
export type ColunaTexto = { key: string; label: string; tipo: "texto"; max?: number };
export type Coluna = ColunaNumero | ColunaEscala | ColunaTexto;

export type EstadioCatalogo = {
  codigo: string;
  nome: string;
  dae_min: number;
  dae_max: number;
  grupo_manejo: string;
  foco_avaliacao: string;
  criterio_decisao: string;
  colunas: [Coluna, Coluna, Coluna, Coluna];
};

export type CulturaCatalogo = { codigo: string; nome: string; descricao: string; estadios: EstadioCatalogo[] };

// --- colunas reutilizáveis --------------------------------------------------------------------------
const estande: Coluna = { key: "estande_m", label: "Estande (plantas/m)", tipo: "numero", unidade: "pl/m", min: 0, max: 60, casas: 1 };
const vigor: Coluna = { key: "vigor", label: "Vigor (1–5)", tipo: "escala", min: 1, max: 5, rotulos: ["muito baixo", "baixo", "médio", "bom", "excelente"] };
const uniformidade: Coluna = { key: "uniformidade", label: "Uniformidade (1–5)", tipo: "escala", min: 1, max: 5 };
const fitotox: Coluna = { key: "fitotox_pct", label: "Fitotoxicidade (%)", tipo: "numero", unidade: "%", min: 0, max: 100 };
const altura: Coluna = { key: "altura_cm", label: "Altura (cm)", tipo: "numero", unidade: "cm", min: 0, max: 250, casas: 1 };
const desfolha: Coluna = { key: "desfolha_pct", label: "Desfolha (%)", tipo: "numero", unidade: "%", min: 0, max: 100 };
const lagartas: Coluna = { key: "lagartas_pano", label: "Lagartas (nº/pano)", tipo: "numero", unidade: "nº", min: 0, max: 500 };
const percevejos: Coluna = { key: "percevejos_pano", label: "Percevejos (nº/pano)", tipo: "numero", unidade: "nº", min: 0, max: 200 };
const severidade: Coluna = { key: "severidade_pct", label: "Severidade de doença (%)", tipo: "numero", unidade: "%", min: 0, max: 100 };
const nodulacao: Coluna = { key: "nodulacao", label: "Nodulação (0–3)", tipo: "escala", min: 0, max: 3, rotulos: ["ausente", "baixa", "média", "alta"] };
const fechamento: Coluna = { key: "fechamento_pct", label: "Fechamento de entrelinhas (%)", tipo: "numero", unidade: "%", min: 0, max: 100 };
const flores: Coluna = { key: "flores_planta", label: "Flores por planta", tipo: "numero", unidade: "nº", min: 0, max: 500 };
const vagens: Coluna = { key: "vagens_planta", label: "Vagens por planta", tipo: "numero", unidade: "nº", min: 0, max: 400 };
const graosVagem: Coluna = { key: "graos_vagem", label: "Grãos por vagem", tipo: "numero", unidade: "nº", min: 0, max: 5, casas: 1 };
const acamamento: Coluna = { key: "acamamento", label: "Acamamento (1–5)", tipo: "escala", min: 1, max: 5 };
const maturacao: Coluna = { key: "maturacao_pct", label: "Vagens maduras (%)", tipo: "numero", unidade: "%", min: 0, max: 100 };
const pesoParcela: Coluna = { key: "peso_parcela_kg", label: "Peso colhido (kg)", tipo: "numero", unidade: "kg", min: 0, max: 500, casas: 3 };
const umidade: Coluna = { key: "umidade_pct", label: "Umidade dos grãos (%)", tipo: "numero", unidade: "%", min: 5, max: 40, casas: 1 };
const areaColhida: Coluna = { key: "area_colhida_m2", label: "Área colhida (m²)", tipo: "numero", unidade: "m²", min: 0.5, max: 1000, casas: 2 };
const pmg: Coluna = { key: "pmg_g", label: "Peso de mil grãos (g)", tipo: "numero", unidade: "g", min: 10, max: 600, casas: 1 };
const obs = (label = "Observação"): Coluna => ({ key: "observacao", label, tipo: "texto", max: 200 });

const E = (
  codigo: string,
  nome: string,
  dae: [number, number],
  grupo_manejo: string,
  foco_avaliacao: string,
  criterio_decisao: string,
  colunas: [Coluna, Coluna, Coluna, Coluna],
): EstadioCatalogo => ({ codigo, nome, dae_min: dae[0], dae_max: dae[1], grupo_manejo, foco_avaliacao, criterio_decisao, colunas });

export const CATALOGO: CulturaCatalogo[] = [
  {
    codigo: "soja",
    nome: "Soja",
    descricao: "Escala fenológica de Fehr & Caviness; DAE de referência para ciclo médio (~120 dias).",
    estadios: [
      E("VE", "Emergência", [0, 5], "Estabelecimento", "Estande e falhas de emergência", "Replantio se estande < 70% do planejado", [estande, uniformidade, vigor, obs("Falhas/tombamento")]),
      E("VC", "Cotilédones abertos", [5, 10], "Estabelecimento", "Vigor inicial e fitotoxicidade de tratamento de sementes", "Investigar causa se vigor ≤ 2 em mais de 20% das parcelas", [estande, vigor, fitotox, obs()]),
      E("V1", "1º nó (folha unifoliolada)", [10, 15], "Vegetativo inicial", "Pragas iniciais e fitotoxicidade de pré-emergentes", "Controle se lagartas ≥ 20/pano ou desfolha ≥ 30%", [altura, fitotox, lagartas, desfolha]),
      E("V2", "2º nó (1º trifólio)", [15, 20], "Vegetativo inicial", "Nodulação e arranque", "Reavaliar nutrição se nodulação baixa (≤ 1)", [altura, nodulacao, fitotox, desfolha]),
      E("V3", "3º nó", [20, 25], "Vegetativo inicial", "Plantas daninhas e pós-emergentes", "Aplicar pós-emergente na janela V3–V4 conforme protocolo", [altura, fitotox, desfolha, lagartas]),
      E("V4", "4º nó", [25, 30], "Vegetativo", "Desfolha e lagartas", "Controle se desfolha ≥ 30% no vegetativo", [altura, desfolha, lagartas, severidade]),
      E("V6", "6º nó ou mais (Vn)", [30, 45], "Vegetativo", "Fechamento e doenças iniciais", "Fungicida preventivo ao fechamento conforme protocolo", [altura, fechamento, severidade, desfolha]),
      E("R1", "Início do florescimento", [45, 50], "Florescimento", "Florada e primeira aplicação de fungicida", "Aplicação de fungicida em R1 se previsto", [altura, flores, severidade, percevejos]),
      E("R2", "Florescimento pleno", [50, 55], "Florescimento", "Doenças foliares e percevejos", "Controle de percevejos se ≥ 2/pano (grão) ou ≥ 1/pano (semente)", [altura, severidade, percevejos, desfolha]),
      E("R3", "Início da formação de vagens", [55, 65], "Formação de vagens", "Vagens e percevejos", "Controle se desfolha ≥ 15% no reprodutivo", [vagens, percevejos, desfolha, severidade]),
      E("R4", "Vagens completamente formadas", [65, 75], "Formação de vagens", "Pegamento de vagens", "Reaplicar fungicida conforme intervalo do protocolo", [vagens, percevejos, severidade, desfolha]),
      E("R5", "Início do enchimento de grãos", [75, 90], "Enchimento de grãos", "Percevejos e doenças de final de ciclo", "Período crítico: controle de percevejos no nível de ação", [vagens, graosVagem, percevejos, severidade]),
      E("R6", "Grãos verdes completos", [90, 105], "Enchimento de grãos", "Componentes de produção", "Encerrar aplicações conforme carência", [vagens, graosVagem, severidade, acamamento]),
      E("R7", "Início da maturação", [105, 115], "Maturação", "Maturação e acamamento", "Programar dessecação/colheita conforme maturação", [maturacao, acamamento, severidade, obs()]),
      E("R8", "Maturação plena (colheita)", [115, 125], "Maturação", "Produtividade da parcela", "Colher a área útil e corrigir umidade para 13%", [pesoParcela, umidade, areaColhida, pmg]),
    ],
  },
  {
    codigo: "milho",
    nome: "Milho",
    descricao: "Escala de Ritchie & Hanway; DAE de referência para híbrido de ciclo precoce.",
    estadios: [
      E("VE", "Emergência", [0, 7], "Estabelecimento", "Estande", "Replantio se estande < 80% do planejado", [estande, uniformidade, vigor, obs()]),
      E("V4", "4 folhas expandidas", [15, 25], "Vegetativo", "Lagarta-do-cartucho e nitrogênio", "Controle se ≥ 20% de plantas com raspagem", [altura, { key: "cartucho_pct", label: "Plantas atacadas (%)", tipo: "numero", unidade: "%", min: 0, max: 100 }, fitotox, obs()]),
      E("V8", "8 folhas expandidas", [30, 40], "Vegetativo", "Cobertura nitrogenada e doenças", "Cobertura até V8 conforme protocolo", [altura, severidade, { key: "cartucho_pct", label: "Plantas atacadas (%)", tipo: "numero", unidade: "%", min: 0, max: 100 }, acamamento]),
      E("VT", "Pendoamento", [55, 65], "Florescimento", "Doenças foliares", "Fungicida em VT se previsto", [altura, severidade, acamamento, obs()]),
      E("R1", "Embonecamento", [60, 70], "Florescimento", "Polinização", "Monitorar estresse hídrico", [severidade, { key: "espigas_planta", label: "Espigas por planta", tipo: "numero", unidade: "nº", min: 0, max: 4, casas: 1 }, acamamento, obs()]),
      E("R6", "Maturidade fisiológica (colheita)", [110, 130], "Maturação", "Produtividade da parcela", "Colher a área útil e corrigir umidade para 13%", [pesoParcela, umidade, areaColhida, pmg]),
    ],
  },
  {
    codigo: "milheto",
    nome: "Milheto",
    descricao: "Cobertura ou grão; estádios simplificados.",
    estadios: [
      E("EM", "Emergência", [0, 7], "Estabelecimento", "Estande", "Ressemeadura se falhas > 30%", [estande, uniformidade, vigor, obs()]),
      E("PF", "Perfilhamento", [20, 30], "Vegetativo", "Perfilhos e cobertura do solo", "Avaliar cobertura para palhada", [altura, { key: "perfilhos_planta", label: "Perfilhos por planta", tipo: "numero", unidade: "nº", min: 0, max: 30 }, { key: "cobertura_pct", label: "Cobertura do solo (%)", tipo: "numero", unidade: "%", min: 0, max: 100 }, obs()]),
      E("FL", "Florescimento", [45, 60], "Florescimento", "Biomassa e doenças", "Manejo/rolagem para palhada no florescimento", [altura, severidade, { key: "biomassa_t_ha", label: "Biomassa (t/ha)", tipo: "numero", unidade: "t/ha", min: 0, max: 40, casas: 1 }, obs()]),
      E("MF", "Maturação (colheita)", [85, 100], "Maturação", "Produtividade da parcela", "Colher a área útil e corrigir umidade para 13%", [pesoParcela, umidade, areaColhida, pmg]),
    ],
  },
  {
    codigo: "algodao",
    nome: "Algodão",
    descricao: "Escala de Marur & Ruano; estádios principais.",
    estadios: [
      E("V1", "1ª folha verdadeira", [7, 15], "Estabelecimento", "Estande e pragas iniciais", "Controle de tripes se ≥ 10% de plantas atacadas", [estande, vigor, fitotox, obs()]),
      E("B1", "Primeiro botão floral", [30, 45], "Vegetativo", "Bicudo e pulgão", "Controle do bicudo se ≥ 5% de botões atacados", [altura, { key: "botoes_atacados_pct", label: "Botões atacados (%)", tipo: "numero", unidade: "%", min: 0, max: 100 }, severidade, obs()]),
      E("F1", "Primeira flor", [55, 70], "Florescimento", "Retenção de estruturas", "Regulador de crescimento conforme altura", [altura, { key: "retencao_pct", label: "Retenção de estruturas (%)", tipo: "numero", unidade: "%", min: 0, max: 100 }, severidade, obs()]),
      E("C1", "Primeiro capulho", [110, 130], "Maturação", "Abertura de capulhos", "Desfolha/maturador com ≥ 60% de capulhos abertos", [{ key: "capulhos_abertos_pct", label: "Capulhos abertos (%)", tipo: "numero", unidade: "%", min: 0, max: 100 }, acamamento, severidade, obs()]),
      E("CO", "Colheita", [150, 180], "Maturação", "Produtividade de algodão em caroço", "Colher a área útil", [pesoParcela, umidade, areaColhida, { key: "capulhos_planta", label: "Capulhos por planta", tipo: "numero", unidade: "nº", min: 0, max: 100 }]),
    ],
  },
  {
    codigo: "nematoides",
    nome: "Nematoides",
    descricao: "Ensaios de manejo de nematoides (amostragens de solo e raízes ao longo do ciclo).",
    estadios: [
      E("A0", "Amostragem pré-plantio", [-15, 0], "Diagnóstico", "População inicial no solo", "Definir manejo se população acima do nível de dano", [{ key: "juvenis_200cc", label: "Juvenis/200 cm³ solo", tipo: "numero", unidade: "nº", min: 0, max: 100000 }, { key: "especie", label: "Espécie predominante", tipo: "texto", max: 80 }, { key: "ph_solo", label: "pH do solo", tipo: "numero", min: 3, max: 9, casas: 1 }, obs()]),
      E("A30", "Amostragem 30 DAE", [25, 35], "Monitoramento", "Infecção inicial em raízes", "Comparar com testemunha", [{ key: "nematoides_g_raiz", label: "Nematoides/g raiz", tipo: "numero", unidade: "nº/g", min: 0, max: 100000 }, { key: "galhas", label: "Índice de galhas (0–5)", tipo: "escala", min: 0, max: 5 }, altura, obs()]),
      E("A60", "Amostragem 60 DAE", [55, 65], "Monitoramento", "Reprodução do nematoide", "Fator de reprodução > 1 indica multiplicação", [{ key: "nematoides_g_raiz", label: "Nematoides/g raiz", tipo: "numero", unidade: "nº/g", min: 0, max: 100000 }, { key: "galhas", label: "Índice de galhas (0–5)", tipo: "escala", min: 0, max: 5 }, { key: "fator_reproducao", label: "Fator de reprodução", tipo: "numero", min: 0, max: 1000, casas: 2 }, obs()]),
      E("AC", "Colheita", [110, 130], "Resultado", "Produtividade e população final", "Colher a área útil e corrigir umidade para 13%", [pesoParcela, umidade, areaColhida, { key: "juvenis_200cc", label: "Juvenis/200 cm³ solo", tipo: "numero", unidade: "nº", min: 0, max: 100000 }]),
    ],
  },
];

export const CULTURA_PADRAO = "soja";

export function estadiosDaCultura(codigo: string): EstadioCatalogo[] {
  return CATALOGO.find((c) => c.codigo === codigo)?.estadios ?? [];
}
