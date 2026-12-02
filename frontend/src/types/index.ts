export type FaixaProdutividade = 'ALTA' | 'MEDIA' | 'BAIXA';

export interface Rua {
  id: string;
  codigo: string;
  nome: string;
  setor: string;
  ativo: boolean;
}

export interface Maquina {
  id: string;
  codigo: string;
  nome: string;
  tipo: string;
  ativo: boolean;
}

export interface Colaborador {
  id: string;
  matricula: string;
  nome: string;
  cargo: string;
  turno: 'MANHA' | 'TARDE' | 'NOITE';
  ativo: boolean;
}

export interface Atividade {
  id: string;
  codigo: string;
  nome: string;
  unidadeMedida: 'KG' | 'UNID';
  metaPorHH: number;
  ativo: boolean;
}

export interface PausaApontamento {
  id: string;
  apontamentoId: string;
  inicio: string;
  fim: string;
  motivo: 'ALMOCO' | 'BANHEIRO' | 'MANUTENCAO' | 'OUTROS';
}

export interface Apontamento {
  id: string;
  colaboradorId: string;
  ruaId: string;
  maquinaId: string | null;
  atividadeId: string;
  inicio: string;
  fim: string | null;
  almocoDeduzidoMin: number;
  quantidade: number;
  status: 'EM_ANDAMENTO' | 'CONCLUIDO' | 'CANCELADO';
  observacao?: string | null;
  hhBruto: number;
  hhRateado: number;
  colaborador: Colaborador;
  rua: Rua;
  maquina: Maquina | null;
  atividade: Atividade;
  pausas?: PausaApontamento[];
}

export interface AnalyticsDashboard {
  kpis: {
    totalHHRateado: number;
    totalHHBruto: number;
    totalProducao: number;
    rendimentoMedio: number;
    aderenciaSLAMedia: number;
    totalApontamentos: number;
    emAndamento: number;
  };
  top10MaisProdutivos: ColaboradorStat[];
  top10MenosProdutivos: ColaboradorStat[];
  rankingRuas: RuaStat[];
  participacaoIndividual: ColaboradorStat[];
  evolucaoDiaria: Array<{
    data: string;
    hhRateado: number;
    quantidade: number;
    apontamentos: number;
  }>;
}

export interface ColaboradorStat {
  colaboradorId: string;
  nome: string;
  matricula: string;
  cargo: string;
  hhRateado: number;
  quantidade: number;
  aderenciaSLA: number;
  participacaoPct: number;
  apontamentos: number;
}

export interface RuaStat {
  ruaId: string;
  codigo: string;
  nome: string;
  setor: string;
  hhRateado: number;
  quantidade: number;
  aderenciaSLA: number;
  apontamentos: number;
}
