import { GalpaoID } from '../types/fechamentoRua';

export interface ColaboradorAuditado {
  id: string;
  nome: string;
  funcao: 'OPERADOR' | 'EMPILHADERISTA' | 'TRATORISTA';
  minutosTrabalhados: number; // IMUTÁVEL após finalização
  horasFormatadas: string;    // IMUTÁVEL após finalização
  producaoKg: number;
}

export interface RuaFinalizadaRecord {
  id: string;
  processoId: string;
  galpao: GalpaoID;
  ruaCodigo: string;
  cacamba: string;
  cliente: string;
  material: string;
  pesoTotalKg: number;
  dataFinalizacao: string;
  duracaoRelogioMin: number;  // IMUTÁVEL
  totalHHMinutos: number;      // IMUTÁVEL
  colaboradores: ColaboradorAuditado[];
  editadoPorMaster?: boolean;
  ultimaEdicaoEm?: string;
}

const STORAGE_KEY = '@crivellaro:ruas_finalizadas_v1';

export const ruaFinalizacaoService = {
  listarTodas(): RuaFinalizadaRecord[] {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  },

  /**
   * Encerra à força qualquer sessão presa (ex: 65h56m), salva no histórico
   * e retorna o ID do processo para que o estado ativo da rua seja zerado.
   */
  finalizarELimparRua(payload: Omit<RuaFinalizadaRecord, 'id' | 'dataFinalizacao'>): RuaFinalizadaRecord {
    const novoRegistro: RuaFinalizadaRecord = {
      ...payload,
      id: `FIN-${Date.now()}-${payload.ruaCodigo}`,
      dataFinalizacao: new Date().toISOString(),
    };

    const listaAtual = this.listarTodas();
    localStorage.setItem(STORAGE_KEY, JSON.stringify([novoRegistro, ...listaAtual]));
    return novoRegistro;
  },

  /**
   * Edição exclusiva para usuário MASTER:
   * Permite corrigir rua, caçamba, cliente, peso e nomes de colaboradores,
   * mas BLOQUEIA qualquer alteração nos tempos/horas trabalhadas.
   */
  editarDadosCadastraisMaster(
    id: string,
    isMaster: boolean,
    alteracoes: {
      ruaCodigo?: string;
      cacamba?: string;
      cliente?: string;
      pesoTotalKg?: number;
      nomesColaboradores?: { id: string; novoNome: string }[];
    }
  ): RuaFinalizadaRecord[] {
    if (!isMaster) {
      throw new Error('Acesso negado: apenas o perfil Master pode editar ruas finalizadas.');
    }

    const lista = this.listarTodas();
    const atualizada = lista.map((item) => {
      if (item.id !== id) return item;

      const colaboradoresAtualizados = item.colaboradores.map((col) => {
        const match = alteracoes.nomesColaboradores?.find((n) => n.id === col.id);
        return {
          ...col,
          nome: match && match.novoNome.trim() ? match.novoNome.trim() : col.nome,
          // minutosTrabalhados e horasFormatadas permanecem intocados
        };
      });

      return {
        ...item,
        ruaCodigo: alteracoes.ruaCodigo ?? item.ruaCodigo,
        cacamba: alteracoes.cacamba ?? item.cacamba,
        cliente: alteracoes.cliente ?? item.cliente,
        pesoTotalKg: alteracoes.pesoTotalKg ?? item.pesoTotalKg,
        colaboradores: colaboradoresAtualizados,
        editadoPorMaster: true,
        ultimaEdicaoEm: new Date().toISOString(),
      };
    });

    localStorage.setItem(STORAGE_KEY, JSON.stringify(atualizada));
    return atualizada;
  },
};
