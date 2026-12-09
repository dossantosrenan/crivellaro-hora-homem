import { useState, useCallback, useEffect, useRef } from 'react';
import { api } from '../api/client';
import {
  ProcessoCacamba,
  AlocacaoOperador,
  generateProcessClosingReport,
  ProcessClosingReport,
} from '../services/sessionAllocationEngine';
import { lerPendente, marcarPendente, mesclarSnapshot } from '../features/sincronizacao/mesclarSnapshot';
import { migrarRuasDivididas } from '../features/ruas/ruas';

const PROCESSOS_KEY = 'crivellaro_hh_processos_v3';
/** Evento disparado pelo Lançamento manual quando o processo fica aberto na rua. */
export const EVENTO_PROCESSO_LANCADO = 'crivellaro:processo-lancado-aberto';
const ALOCACOES_KEY = 'crivellaro_hh_alocacoes_v3';

type SyncStatus = 'conectando' | 'sincronizado' | 'somente-local' | 'sincronizando';

interface OperationalSnapshot {
  processos: ProcessoCacamba[];
  alocacoes: AlocacaoOperador[];
  /** Ids excluídos pelo Master/limpeza de testes: a cópia local deles é descartada. */
  excluidos?: { processos: string[]; sessoes: string[] };
}

/** Finalizados há mais que isso já estão no banco e travados — não precisam ser reenviados. */
const JANELA_REENVIO_MS = 3 * 24 * 60 * 60 * 1000;

/**
 * Envia só processos abertos ou finalizados recentemente (e as sessões deles).
 * Evita que o envio cresça sem limite com o histórico (limite do servidor: 6 MB).
 */
function recortarParaSincronizar(processos: ProcessoCacamba[], alocacoes: AlocacaoOperador[], noServidor: Set<string>) {
  const limite = Date.now() - JANELA_REENVIO_MS;
  const enviar = processos.filter(p =>
    p.status !== 'FINALIZADO' || !p.finalizado_em || new Date(p.finalizado_em).getTime() >= limite ||
    !noServidor.has(p.id) // finalizado offline e ainda não enviado: envia mesmo sendo antigo
  );
  const ids = new Set(enviar.map(p => p.id));
  return { processos: enviar, alocacoes: alocacoes.filter(a => ids.has(a.processo_id)) };
}

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function useProcessSessions() {
  // Cópia local já com as ruas 2.09–2.12 migradas para a posição /01 (se ainda abertas).
  const [inicial] = useState(() =>
    migrarRuasDivididas(loadJson<ProcessoCacamba[]>(PROCESSOS_KEY, []), loadJson<AlocacaoOperador[]>(ALOCACOES_KEY, []))
  );
  const [processos, setProcessos] = useState<ProcessoCacamba[]>(inicial.processos);
  const [alocacoes, setAlocacoes] = useState<AlocacaoOperador[]>(inicial.alocacoes);
  const [isReady, setIsReady] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('conectando');
  const syncQueue = useRef(Promise.resolve());
  const idsNoServidor = useRef<Set<string>>(new Set());
  // Controle de pendência: só limpa quando o banco confirmou a versão mais recente.
  const versao = useRef(0);
  const aguardandoPrimeiraGravacao = useRef(true);
  const ultimoEstado = useRef({ processos, alocacoes });
  ultimoEstado.current = { processos, alocacoes };

  useEffect(() => {
    let active = true;
    api.get<OperationalSnapshot>('/operations')
      .then(snapshot => {
        if (!active) return;
        const localProcesses = loadJson<ProcessoCacamba[]>(PROCESSOS_KEY, []);
        const localAllocations = loadJson<AlocacaoOperador[]>(ALOCACOES_KEY, []);
        idsNoServidor.current = new Set(snapshot.processos.map(process => process.id));
        // Não deixa o banco apagar o que o aparelho ainda não conseguiu salvar (ex.: rua finalizada).
        const mesclado = mesclarSnapshot(snapshot, localProcesses, localAllocations, lerPendente());
        // Ruas 2.09–2.12 viraram /01 e /02: processos abertos na rua antiga vão para /01.
        const migrado = migrarRuasDivididas(mesclado.processos, mesclado.alocacoes);
        if (mesclado.precisaEnviar || migrado.mudou) marcarPendente(true);
        setProcessos(migrado.processos);
        setAlocacoes(migrado.alocacoes);
        setSyncStatus('sincronizado');
        setIsReady(true);
      })
      .catch(() => {
        if (!active) return;
        setSyncStatus('somente-local');
        setIsReady(true);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!isReady) return;
    localStorage.setItem(PROCESSOS_KEY, JSON.stringify(processos));
    localStorage.setItem(ALOCACOES_KEY, JSON.stringify(alocacoes));
    // A 1ª gravação é só o resultado da carga; as seguintes são alterações do usuário.
    if (aguardandoPrimeiraGravacao.current) aguardandoPrimeiraGravacao.current = false;
    else marcarPendente(true);
    const minhaVersao = ++versao.current;

    const timer = window.setTimeout(() => {
      setSyncStatus('sincronizando');
      syncQueue.current = syncQueue.current
        .catch(() => undefined)
        .then(() => {
          const envio = recortarParaSincronizar(processos, alocacoes, idsNoServidor.current);
          return api.put('/operations/snapshot', envio).then(() => {
            for (const p of envio.processos) idsNoServidor.current.add(p.id);
            if (versao.current === minhaVersao) marcarPendente(false);
          });
        })
        .then(() => setSyncStatus('sincronizado'))
        .catch(() => setSyncStatus('somente-local'));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [isReady, processos, alocacoes]);

  // Saiu da tela antes do envio (ex.: finalizou e trocou de aba)? Envia na saída.
  useEffect(() => () => {
    if (!lerPendente()) return;
    const { processos: p, alocacoes: a } = ultimoEstado.current;
    const envio = recortarParaSincronizar(p, a, idsNoServidor.current);
    const v = versao.current;
    api.put('/operations/snapshot', envio)
      .then(() => { if (versao.current === v) marcarPendente(false); })
      .catch(() => undefined);
  }, []);

  // Lançamento manual com alguém ainda trabalhando: o processo entra aberto na rua
  // (já gravado no banco) e aparece aqui na hora, sem recarregar a página.
  useEffect(() => {
    const receber = (e: Event) => {
      const det = (e as CustomEvent<{ processo: ProcessoCacamba; alocacoes: AlocacaoOperador[] }>).detail;
      if (!det?.processo) return;
      idsNoServidor.current.add(det.processo.id);
      setProcessos(prev => (prev.some(p => p.id === det.processo.id) ? prev : [det.processo, ...prev]));
      setAlocacoes(prev => {
        const ids = new Set(prev.map(a => a.id));
        return [...det.alocacoes.filter(a => !ids.has(a.id)), ...prev];
      });
    };
    window.addEventListener(EVENTO_PROCESSO_LANCADO, receber);
    return () => window.removeEventListener(EVENTO_PROCESSO_LANCADO, receber);
  }, []);

  const createProcesso = useCallback(
    (
      input: Omit<
        ProcessoCacamba,
        'id' | 'status' | 'criado_em' | 'finalizado_em' | 'tempo_execucao_ms' | 'execucao_iniciada_em' | 'pausado_em'
      >
    ) => {
      const now = new Date().toISOString();
      const novo: ProcessoCacamba = {
        ...input,
        id: `proc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        status: 'EM_ANDAMENTO',
        criado_em: now,
        finalizado_em: null,
        tempo_execucao_ms: 0,
        execucao_iniciada_em: now,
        pausado_em: null,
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

  const renameCollaborator = useCallback((processId: string, oldName: string, newName: string) => {
    const normalizedOldName = oldName.trim().toLowerCase();
    setAlocacoes(prev => prev.map(alocacao =>
      alocacao.processo_id === processId && alocacao.operador_nome.trim().toLowerCase() === normalizedOldName
        ? { ...alocacao, operador_nome: newName.trim() }
        : alocacao
    ));
  }, []);

  const removeCollaborator = useCallback((processId: string, collaboratorName: string) => {
    const now = new Date().toISOString();
    const normalizedName = collaboratorName.trim().toLowerCase();
    setAlocacoes(prev => {
      const sessions = prev.filter(alocacao =>
        alocacao.processo_id === processId && alocacao.operador_nome.trim().toLowerCase() === normalizedName
      );
      const latestSession = sessions.reduce<AlocacaoOperador | null>((latest, session) =>
        !latest || new Date(session.data_hora_inicio).getTime() > new Date(latest.data_hora_inicio).getTime()
          ? session
          : latest,
      null);
      if (!latestSession) return prev;

      return prev.map(alocacao => alocacao.id === latestSession.id
        ? {
            ...alocacao,
            data_hora_fim: alocacao.data_hora_fim ?? now,
            status: 'FINALIZADO',
            motivo_parada: 'Removido da equipe',
          }
        : alocacao
      );
    });
  }, []);

  const pauseProcesso = useCallback((processoId: string, motivo: string) => {
    const now = new Date().toISOString();
    const nowMs = new Date(now).getTime();

    setProcessos(prev => prev.map(processo => {
      if (processo.id !== processoId || processo.status !== 'EM_ANDAMENTO') return processo;
      const segmentStart = new Date(processo.execucao_iniciada_em ?? processo.criado_em).getTime();
      const segmentMs = Number.isFinite(segmentStart) ? Math.max(0, nowMs - segmentStart) : 0;
      return {
        ...processo,
        status: 'PAUSADO',
        tempo_execucao_ms: (processo.tempo_execucao_ms ?? 0) + segmentMs,
        execucao_iniciada_em: null,
        pausado_em: now,
      };
    }));

    setAlocacoes(prev => prev.map(alocacao =>
      alocacao.processo_id === processoId && alocacao.status === 'ATIVO'
        ? {
            ...alocacao,
            data_hora_fim: now,
            status: 'PAUSADO',
            motivo_parada: motivo,
          }
        : alocacao
    ));
  }, []);

  /**
   * Retoma a operação. Com retomarEquipe (padrão), quem estava pausado nesta rua volta a
   * trabalhar: abre uma sessão nova para cada colaborador cuja última sessão está PAUSADO.
   * (Antes só o processo voltava e a equipe ficava parada na tela.)
   */
  const resumeProcesso = useCallback((processoId: string, retomarEquipe: boolean = true) => {
    const now = new Date().toISOString();
    setProcessos(prev => prev.map(processo =>
      processo.id === processoId && processo.status === 'PAUSADO'
        ? {
            ...processo,
            status: 'EM_ANDAMENTO',
            execucao_iniciada_em: now,
            pausado_em: null,
          }
        : processo
    ));
    if (!retomarEquipe) return;
    setAlocacoes(prev => {
      const ultima = new Map<string, AlocacaoOperador>();
      for (const a of prev) {
        if (a.processo_id !== processoId) continue;
        const k = a.operador_nome.trim().toLowerCase();
        const atual = ultima.get(k);
        if (!atual || new Date(a.data_hora_inicio).getTime() > new Date(atual.data_hora_inicio).getTime()) ultima.set(k, a);
      }
      const pausados = [...ultima.values()].filter(a => a.status === 'PAUSADO');
      if (pausados.length === 0) return prev;
      // Quem já está ativo em outra rua não é puxado de volta.
      const ativosEmOutraRua = new Set(prev.filter(a => a.status === 'ATIVO').map(a => a.operador_nome.trim().toLowerCase()));
      const novas: AlocacaoOperador[] = pausados
        .filter(a => !ativosEmOutraRua.has(a.operador_nome.trim().toLowerCase()))
        .map((a, i) => ({
          id: `aloc-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
          processo_id: processoId,
          rua: a.rua,
          operador_nome: a.operador_nome,
          data_hora_inicio: now,
          data_hora_fim: null,
          desconto_almoco_min: 0,
          status: 'ATIVO',
        }));
      return [...novas, ...prev];
    });
  }, []);

  const updateSessionManual = useCallback(
    (
      alocacaoId: string,
      patch: Partial<Pick<AlocacaoOperador, 'data_hora_inicio' | 'data_hora_fim' | 'desconto_almoco_min'>>
    ) => {
      setAlocacoes(prev => prev.map(a => (a.id === alocacaoId ? { ...a, ...patch } : a)));
    },
    [alocacoes]
  );

  const finalizeProcesso = useCallback(
    (processoId: string, pesoKg?: number): ProcessClosingReport | null => {
      const now = new Date().toISOString();
      const nowMs = new Date(now).getTime();
      let finalizedProc: ProcessoCacamba | null = null;

      setProcessos(prev =>
        prev.map(p => {
          if (p.id !== processoId) return p;
          const segmentStart = new Date(p.execucao_iniciada_em ?? p.criado_em).getTime();
          const segmentMs = p.status === 'EM_ANDAMENTO' && Number.isFinite(segmentStart)
            ? Math.max(0, nowMs - segmentStart)
            : 0;
          finalizedProc = {
            ...p,
            peso_kg: pesoKg !== undefined ? pesoKg : p.peso_kg,
            status: 'FINALIZADO',
            finalizado_em: now,
            tempo_execucao_ms: (p.tempo_execucao_ms ?? 0) + segmentMs,
            execucao_iniciada_em: null,
            pausado_em: null,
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

      const targetProc = finalizedProc ?? processos.find(p => p.id === processoId) ?? null;
      if (!targetProc) return null;
      return generateProcessClosingReport(
        { ...targetProc, status: 'FINALIZADO', finalizado_em: now, peso_kg: pesoKg ?? targetProc.peso_kg },
        updatedAlocs
      );
    },
    [alocacoes, processos]
  );

  /** Define o galpão de um processo aberto que ficou sem (processos criados antes do campo existir). */
  const definirGalpao = useCallback((processoId: string, galpao: string) => {
    setProcessos(prev => prev.map(p => (p.id === processoId && p.status !== 'FINALIZADO' ? { ...p, galpao } : p)));
  }, []);

  /** Tira da tela um processo já excluído no servidor pelo Master. */
  const removerProcessoLocal = useCallback((processoId: string) => {
    setProcessos(prev => prev.filter(p => p.id !== processoId));
    setAlocacoes(prev => prev.filter(a => a.processo_id !== processoId));
  }, []);

  /** Edição completa (Master) de um processo aberto; troca de rua leva a equipe junto. */
  const editarProcessoLocal = useCallback((processoId: string, patch: Partial<ProcessoCacamba>) => {
    setProcessos(prev => prev.map(p => (p.id === processoId ? { ...p, ...patch } : p)));
    if (patch.rua) {
      const rua = patch.rua;
      setAlocacoes(prev => prev.map(a => (a.processo_id === processoId ? { ...a, rua } : a)));
    }
  }, []);

  /** Edição completa (Master) de uma entrada/saída. Ajusta o status conforme o fim. */
  const editarSessaoLocal = useCallback((alocacaoId: string, patch: Partial<AlocacaoOperador>) => {
    setAlocacoes(prev => prev.map(a => {
      if (a.id !== alocacaoId) return a;
      const n = { ...a, ...patch };
      if ('data_hora_fim' in patch) {
        if (patch.data_hora_fim && n.status === 'ATIVO') n.status = 'PAUSADO';
        if (!patch.data_hora_fim) n.status = 'ATIVO';
      }
      return n;
    }));
  }, []);

  /** Edição completa (Master): inclui uma entrada/saída lançada à mão no processo. */
  const adicionarSessaoLocal = useCallback((
    processoId: string,
    rua: string,
    nova: Pick<AlocacaoOperador, 'operador_nome' | 'data_hora_inicio' | 'data_hora_fim' | 'desconto_almoco_min' | 'motivo_parada'>
  ) => {
    const sessao: AlocacaoOperador = {
      id: `aloc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      processo_id: processoId,
      rua,
      ...nova,
      status: nova.data_hora_fim ? 'PAUSADO' : 'ATIVO',
    };
    setAlocacoes(prev => [sessao, ...prev]);
  }, []);

  const removerSessaoLocal = useCallback((alocacaoId: string) => {
    setAlocacoes(prev => prev.filter(a => a.id !== alocacaoId));
  }, []);

  return {
    editarProcessoLocal,
    editarSessaoLocal,
    removerSessaoLocal,
    adicionarSessaoLocal,
    removerProcessoLocal,
    definirGalpao,
    processos,
    alocacoes,
    isReady,
    syncStatus,
    createProcesso,
    findActiveAllocation,
    addOperatorToProcess,
    stopOperatorSession,
    renameCollaborator,
    removeCollaborator,
    pauseProcesso,
    resumeProcesso,
    updateSessionManual,
    finalizeProcesso,
  };
}
