import { useState, useEffect, useCallback } from 'react';

export type MaquinaStatus = 'Disponível' | 'Em Operação' | 'Manutenção';
export type FuncaoEspecial = 'Prensa' | 'Empilhadeirista' | 'Tratorista';

export interface MaquinaGalpao {
  id: string;
  galpao: string;
  nome: string;
  tipo: string;
  status: MaquinaStatus;
  operadores: string[];
}

export interface ApontamentoFuncaoEspecial {
  id: string;
  galpao: string;
  funcao: FuncaoEspecial;
  operador_nome: string;
  alocacao: string; // e.g., "Rua 2.01", "Apoio Geral", "Pátio Externo", "Prensa 01"
  inicio: string;
  fim: string | null;
  status: 'ATIVO' | 'PAUSADO' | 'FINALIZADO';
  motivo_pausa?: string;
}

const MAQUINAS_KEY = 'crivellaro_hh_maquinas_v1';
const FUNCOES_KEY = 'crivellaro_hh_funcoes_especiais_v1';

const SEED_MAQUINAS: MaquinaGalpao[] = [
  {
    id: 'maq-g2-p1',
    galpao: 'G2',
    nome: 'Prensa 01',
    tipo: 'Prensa',
    status: 'Em Operação',
    operadores: [],
  },
  {
    id: 'maq-g2-p2',
    galpao: 'G2',
    nome: 'Prensa 02',
    tipo: 'Prensa',
    status: 'Disponível',
    operadores: [],
  },
];

export function useMaquinasGalpao(galpaoAtivo: string) {
  const [maquinas, setMaquinas] = useState<MaquinaGalpao[]>(() => {
    try {
      const raw = localStorage.getItem(MAQUINAS_KEY);
      return raw ? (JSON.parse(raw) as MaquinaGalpao[]) : SEED_MAQUINAS;
    } catch {
      return SEED_MAQUINAS;
    }
  });

  const [apontamentos, setApontamentos] = useState<ApontamentoFuncaoEspecial[]>(() => {
    try {
      const raw = localStorage.getItem(FUNCOES_KEY);
      return raw ? (JSON.parse(raw) as ApontamentoFuncaoEspecial[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    localStorage.setItem(MAQUINAS_KEY, JSON.stringify(maquinas));
  }, [maquinas]);

  useEffect(() => {
    localStorage.setItem(FUNCOES_KEY, JSON.stringify(apontamentos));
  }, [apontamentos]);

  const addMaquina = useCallback(
    (nome: string, tipo: string, status: MaquinaStatus) => {
      const nova: MaquinaGalpao = {
        id: `maq-${Date.now()}`,
        galpao: galpaoAtivo,
        nome: nome.trim(),
        tipo: tipo.trim() || 'Prensa',
        status,
        operadores: [],
      };
      setMaquinas(prev => [nova, ...prev]);
    },
    [galpaoAtivo]
  );

  const updateMaquinaStatus = useCallback((id: string, status: MaquinaStatus) => {
    setMaquinas(prev => prev.map(m => (m.id === id ? { ...m, status } : m)));
  }, []);

  const vincularOperadorMaquina = useCallback((maquinaId: string, operador: string) => {
    const clean = operador.trim();
    if (!clean) return;
    setMaquinas(prev =>
      prev.map(m =>
        m.id === maquinaId && !m.operadores.includes(clean)
          ? { ...m, operadores: [...m.operadores, clean] }
          : m
      )
    );
  }, []);

  const iniciarApontamentoEspecial = useCallback(
    (funcao: FuncaoEspecial, operador_nome: string, alocacao: string) => {
      const novo: ApontamentoFuncaoEspecial = {
        id: `esp-${Date.now()}`,
        galpao: galpaoAtivo,
        funcao,
        operador_nome: operador_nome.trim(),
        alocacao,
        inicio: new Date().toISOString(),
        fim: null,
        status: 'ATIVO',
      };
      setApontamentos(prev => [novo, ...prev]);
    },
    [galpaoAtivo]
  );

  const finalizarApontamentoEspecial = useCallback((id: string) => {
    setApontamentos(prev =>
      prev.map(a =>
        a.id === id ? { ...a, fim: new Date().toISOString(), status: 'FINALIZADO' } : a
      )
    );
  }, []);

  return {
    maquinasDoGalpao: maquinas.filter(m => m.galpao === galpaoAtivo),
    apontamentosDoGalpao: apontamentos.filter(a => a.galpao === galpaoAtivo),
    addMaquina,
    updateMaquinaStatus,
    vincularOperadorMaquina,
    iniciarApontamentoEspecial,
    finalizarApontamentoEspecial,
  };
}
