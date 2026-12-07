// Novos tipos isolados para o fechamento de rua e galpões
export type GalpaoID = 'G1' | 'G2' | 'G3' | 'G4';

export interface RegistroFechamentoRua {
  id: string;
  processoId: string;
  cacamba: string;
  cliente: string;
  galpao: GalpaoID;
  ruaId: string;
  ruaNome: string;
  dataFechamento: string;
  duracaoHH: number; // em horas decimais
  pesoTotalKg: number;
  colaboradoresCount: number;
  detalhesColaboradores: {
    colaboradorId: string;
    nome: string;
    funcao: 'OPERADOR' | 'EMPILHADERISTA' | 'TRATORISTA';
    horasLiquidas: number;
    producaoKg: number;
  }[];
}
