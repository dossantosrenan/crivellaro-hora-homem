import { useState, useCallback, useEffect } from 'react';
import {
  ProcessoCacamba,
  AlocacaoOperador,
  generateProcessClosingReport,
  ProcessClosingReport,
} from '../services/sessionAllocationEngine';

const PROCESSOS_KEY = 'crivellaro_hh_processos_v3';
const ALOCACOES_KEY = 'crivellaro_hh_alocacoes_v3';

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function useProcessSessions() {
  const [processos, setProcessos] = useState<ProcessoCacamba[]>(() =>
    loadJson<ProcessoCacamba[]>(PROCESSOS_KEY, [])
  );
  const [alocacoes, setAlocacoes] = useState<AlocacaoOperador[]>(() =>
    loadJson<AlocacaoOperador[]>(ALOCACOES_KEY, [])
  );

  useEffect(() => {
    localStorage.setItem(PROCESSOS_KEY, JSON.stringify(processos));
  }, [processos]);

  useEffect(() => {
    localStorage.setItem(ALOCACOES_KEY, JSON.stringify(alocacoes));
  }, [alocacoes]);

  const createProcesso = useCallback(
    (input: Omit<ProcessoCacamba, 'id' | 'status' | 'criado_em' | 'finalizado_em'>) => {
      const novo: ProcessoCacamba = {
        ...input,
        id: `proc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        status: 'EM_ANDAMENTO',
        criado_em: new Date().toISOString(),
        finalizado_em: null,
      };
      setProcessos(prev => [novo, ...prev]);
      return novo;
    },
    []
  );

  const findActiveAllocation = useCallback(
    (operadorNome: string): { alocacao: AlocacaoOperador; processo?: ProcessoCacamba } | null => {
      const norm = operadorNome.trim().toLowerCase();
      const active = alocacoes.find(
        a => a.status === 'ATIVO' && a.operador_nome.trim().toLowerCase() === norm
      );
      if (!active) return null;
      const processo = processos.find(p => p.id === active.processo_id);
      return { alocacao: active, processo };
    },
    [alocacoes, processos]
  );

  const addOperatorToProcess = useCallback(
    (
      processoId: string,
      rua: string,
      operadorNome: string,
      descontoAlmocoMin: number = 0,
      transferIfActive: boolean = false
    ) => {
      const now = new Date().toISOString();
      setAlocacoes(prev => {
        let next = [...prev];
        if (transferIfActive) {
          const norm = operadorNome.trim().toLowerCase();
          next = next.map(a =>
            a.status === 'ATIVO' && a.operador_nome.trim().toLowerCase() === norm
              ? {
                  ...a,
                  data_hora_fim: now,
                  status: 'TRANSFERIDO',
                  motivo_parada: `Transferido para Rua ${rua}`,
                }
              : a
          );
        }
        const novaAloc: AlocacaoOperador = {
          id: `aloc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          processo_id: processoId,
          rua,
          operador_nome: operadorNome.trim(),
          data_hora_inicio: now,
          data_hora_fim: null,
          desconto_almoco_min: descontoAlmocoMin,
          status: 'ATIVO',
        };
        return [novaAloc, ...next];
      });
    },
    []
  );

  const stopOperatorSession = useCallback(
    (alocacaoId: string, motivoParada: string, finalStatus: 'PAUSADO' | 'FINALIZADO' = 'PAUSADO') => {
      const now = new Date().toISOString();
      setAlocacoes(prev =>
        prev.map(a =>
          a.id === alocacaoId
            ? { ...a, data_hora_fim: now, status: finalStatus, motivo_parada: motivoParada }
            : a
        )
      );
    },
    []
  );

  const updateSessionManual = useCallback(
    (
      alocacaoId: string,
      patch: Partial<Pick<AlocacaoOperador, 'data_hora_inicio' | 'data_hora_fim' | 'desconto_almoco_min'>>
    ) => {
      setAlocacoes(prev => prev.map(a => (a.id === alocacaoId ? { ...a, ...patch } : a)));
    },
    []
  );

  const finalizeProcesso = useCallback(
    (processoId: string, pesoKg?: number): ProcessClosingReport | null => {
      const now = new Date().toISOString();
      let finalizedProc: ProcessoCacamba | null = null;

      setProcessos(prev =>
        prev.map(p => {
          if (p.id !== processoId) return p;
          finalizedProc = {
            ...p,
            peso_kg: pesoKg !== undefined ? pesoKg : p.peso_kg,
            status: 'FINALIZADO',
            finalizado_em: now,
          };
          return finalizedProc;
        })
      );

      const updatedAlocs = alocacoes.map(a =>
        a.processo_id === processoId && a.status === 'ATIVO'
          ? {
              ...a,
              data_hora_fim: now,
              status: 'FINALIZADO' as const,
              motivo_parada: 'Fim do processo',
            }
          : a
      );
      setAlocacoes(updatedAlocs);

      const targetProc =
        finalizedProc ?? processos.find(p => p.id === processoId) ?? null;
      if (!targetProc) return null;
      return generateProcessClosingReport(
        { ...targetProc, status: 'FINALIZADO', finalizado_em: now, peso_kg: pesoKg ?? targetProc.peso_kg },
        updatedAlocs
      );
    },
    [alocacoes, processos]
  );

  return {
    processos,
    alocacoes,
    createProcesso,
    findActiveAllocation,
    addOperatorToProcess,
    stopOperatorSession,
    updateSessionManual,
    finalizeProcesso,
  };
}
