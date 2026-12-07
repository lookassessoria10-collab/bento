// Identidade do Bento: um só lugar para nome, assinatura e descrição. Cores (#165D3B, #3E9B5F, #A7D572) e fontes
// (Outfit / Plus Jakarta Sans) ficam no tema (globals.css); o símbolo em components/logo.tsx (BentoMark/Logo).
export const MARCA = {
  nome: "Bento",
  assinatura: "Gestão de ensaios agrícolas",
  descricao: "Plataforma para gestão de ensaios agrícolas: planejamento, coleta em campo (inclusive por foto do caderno), estatística, rankings e compartilhamento seguro com clientes.",
  cores: { primaria: "#165D3B", secundaria: "#3E9B5F", destaque: "#A7D572" },
} as const;

export const ASSINATURA_PADRAO = MARCA.assinatura;
