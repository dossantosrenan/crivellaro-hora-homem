import { useState, useCallback, useEffect, useRef } from 'react';
import { api } from '../api/client';
import {
  ProcessoCacamba,
  AlocacaoOperador,
  generateProcessClosingReport,
  ProcessClosingReport,
} from '../services/sessionAllocationEngine';
import {
  alteracoesParaEnviar,
  assinaturaAlocacao,
  assinaturaProcesso,
  lerBases,
  lerPendente,
  marcarPendente,
  mesclarSnapshot,
  salvarBases,
  type Bases,
} from '../features/sincronizacao/mesclarSnapshot';
import { migrarRuasDivididas } from '../features/ruas/ruas';
import { chaveColaborador } from '../features/colaboradores/identidadeColaborador';
import { registrarEntradaNaRua } from '../features/colaboradores/entradaNaRua';
import { pararHorasDeOutroDia } from '../lib/jornada';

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

interface RespostaGravacao {
  versoes?: { processos: Record<string, string>; alocacoes: Record<string, string> };
  conflitos?: { processos: string[]; alocacoes: string[] };
}

/** De quanto em quanto tempo o aparelho busca o que os outros gravaram (só com a tela visível). */
const INTERVALO_LEITURA_MS = 60_000;

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

/** Mantém só as bases dos itens que ainda estão no aparelho. */
function podarBases(bases: Bases, processos: ProcessoCacamba[], alocacoes: AlocacaoOperador[]): Bases {
  const p: Bases['p'] = {};
  const a: Bases['a'] = {};
  for (const x of processos) if (bases.p[x.id]) p[x.id] = bases.p[x.id];
  for (const x of alocacoes) if (bases.a[x.id]) a[x.id] = bases.a[x.id];
  return { p, a };
}

/** "rua 2.05" / "ruas 2.05 e 2.07" — para o aviso de conflito. */
function descreverRuas(ruas: string[]): string {
  const unicas = [...new Set(ruas.filter(Boolean))];
  if (unicas.length === 0) return 'um processo';
  if (unicas.length === 1) return `a rua ${unicas[0]}`;
  return `as ruas ${unicas.slice(0, -1).join(', ')} e ${unicas[unicas.length - 1]}`;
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
  /** Aviso quando outro aparelho gravou o mesmo item antes e a alteração deste foi recusada. */
  const [avisoConflito, setAvisoConflito] = useState<string | null>(null);
  const syncQueue = useRef(Promise.resolve());
  // Versão do banco + assinatura de cada item que este aparelho conhece.
  const bases = useRef<Bases>(lerBases());
  const ultimoEstado = useRef({ processos, alocacoes });
  ultimoEstado.current = { processos, alocacoes };

  /** Junta o que veio do banco com a cópia do aparelho (atualiza a tela e as bases). */
  const aplicarRemoto = useCallback((snapshot: OperationalSnapshot, pendenteLegado: boolean, recusados: Set<string>) => {
    const { processos: locaisP, alocacoes: locaisA } = ultimoEstado.current;
    const mesclado = mesclarSnapshot(snapshot, locaisP, locaisA, pendenteLegado, bases.current, recusados);
    // Ruas 2.09–2.12 viraram /01 e /02: processos abertos na rua antiga vão para /01.
    const migrado = migrarRuasDivididas(mesclado.processos, mesclado.alocacoes);
    bases.current = mesclado.bases;
    salvarBases(bases.current);
    ultimoEstado.current = { processos: migrado.processos, alocacoes: migrado.alocacoes };
    setProcessos(migrado.processos);
    setAlocacoes(migrado.alocacoes);
  }, []);

  /** Envia só o que mudou neste aparelho; itens recusados voltam para a cópia do banco. */
  const enviar = useCallback(async () => {
    const { processos: p, alocacoes: a } = ultimoEstado.current;
    const envio = alteracoesParaEnviar(p, a, bases.current);
    if (envio.processos.length === 0 && envio.alocacoes.length === 0) {
      marcarPendente(false);
      return;
    }
    const resposta = await api.put<RespostaGravacao>('/operations/snapshot', envio);
    const recusadosP = new Set(resposta?.conflitos?.processos ?? []);
    const recusadosA = new Set(resposta?.conflitos?.alocacoes ?? []);
    for (const x of envio.processos) {
      if (recusadosP.has(x.id)) continue;
      bases.current.p[x.id] = { v: resposta?.versoes?.processos[x.id] ?? x.versao ?? null, h: assinaturaProcesso(x) };
    }
    for (const x of envio.alocacoes) {
      if (recusadosA.has(x.id)) continue;
      bases.current.a[x.id] = { v: resposta?.versoes?.alocacoes[x.id] ?? x.versao ?? null, h: assinaturaAlocacao(x) };
    }
    salvarBases(bases.current);

    if (recusadosP.size || recusadosA.size) {
      const ruas = [
        ...envio.processos.filter(x => recusadosP.has(x.id)).map(x => x.rua),
        ...envio.alocacoes.filter(x => recusadosA.has(x.id)).map(x => x.rua),
      ];
      setAvisoConflito(
        `Outro aparelho alterou ${descreverRuas(ruas)} ao mesmo tempo que este. ` +
        'Ficou valendo o que já estava salvo no sistema. Confira a tela e, se precisar, faça a sua alteração de novo.'
      );
      // Busca a cópia do banco e troca a deste aparelho pelos itens recusados.
      const snapshot = await api.get<OperationalSnapshot>('/operations');
      aplicarRemoto(snapshot, false, new Set([...recusadosP, ...recusadosA]));
    }
    const restante = alteracoesParaEnviar(ultimoEstado.current.processos, ultimoEstado.current.alocacoes, bases.current);
    marcarPendente(restante.processos.length > 0 || restante.alocacoes.length > 0);
  }, [aplicarRemoto]);

  const enfileirar = useCallback((tarefa: () => Promise<void>) => {
    setSyncStatus('sincronizando');
    syncQueue.current = syncQueue.current
      .catch(() => undefined)
      .then(tarefa)
      .then(() => setSyncStatus('sincronizado'))
      .catch(() => setSyncStatus('somente-local'));
    return syncQueue.current;
  }, []);

  useEffect(() => {
    let active = true;
    api.get<OperationalSnapshot>('/operations')
      .then(snapshot => {
        if (!active) return;
        // Não deixa o banco apagar o que o aparelho ainda não conseguiu salvar (ex.: rua finalizada).
        aplicarRemoto(snapshot, lerPendente(), new Set());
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
  }, [aplicarRemoto]);

  useEffect(() => {
    if (!isReady) return;
    localStorage.setItem(PROCESSOS_KEY, JSON.stringify(processos));
    localStorage.setItem(ALOCACOES_KEY, JSON.stringify(alocacoes));
    bases.current = podarBases(bases.current, processos, alocacoes);
    salvarBases(bases.current);
    const envio = alteracoesParaEnviar(processos, alocacoes, bases.current);
    if (envio.processos.length === 0 && envio.alocacoes.length === 0) return;
    marcarPendente(true);
    const timer = window.setTimeout(() => { void enfileirar(enviar); }, 250);
    return () => window.clearTimeout(timer);
  }, [isReady, processos, alocacoes, enfileirar, enviar]);

  // Busca de tempos em tempos o que os outros aparelhos gravaram (só com a tela visível).
  useEffect(() => {
    if (!isReady) return;
    const visivel = () => document.visibilityState === 'visible';
    const ler = () => {
      if (!visivel()) return;
      void enfileirar(async () => {
        const snapshot = await api.get<OperationalSnapshot>('/operations');
        aplicarRemoto(snapshot, false, new Set());
      });
    };
    const t = window.setInterval(ler, INTERVALO_LEITURA_MS);
    document.addEventListener('visibilitychange', ler);
    return () => {
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', ler);
    };
  }, [isReady, enfileirar, aplicarRemoto]);

  // Trava: hora que ficou aberta de um dia para o outro é parada sozinha no fim da jornada
  // (16:13) do dia em que começou. No dia seguinte a hora só volta quando o apontador der Start.
  const [relogioTrava, setRelogioTrava] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => setRelogioTrava(x => x + 1), 60_000);
    return () => window.clearInterval(t);
  }, []);
  useEffect(() => {
    if (!isReady) return;
    const travadas = pararHorasDeOutroDia(alocacoes, Date.now());
    if (travadas !== alocacoes) setAlocacoes(travadas);
  }, [isReady, alocacoes, relogioTrava]);

  // Saiu da tela antes do envio (ex.: finalizou e trocou de aba)? Envia na saída.
  useEffect(() => () => {
    const { processos: p, alocacoes: a } = ultimoEstado.current;
    const envio = alteracoesParaEnviar(p, a, bases.current);
    if (envio.processos.length === 0 && envio.alocacoes.length === 0) return;
    api.put('/operations/snapshot', envio).catch(() => undefined);
  }, []);

  // Lançamento manual com alguém ainda trabalhando: o processo entra aberto na rua
  // (já gravado no banco) e aparece aqui na hora, sem recarregar a página.
  useEffect(() => {
    const receber = (e: Event) => {
      const det = (e as CustomEvent<{ processo: ProcessoCacamba; alocacoes: AlocacaoOperador[] }>).detail;
      if (!det?.processo) return;
      // Já está no banco: não precisa reenviar. A leitura logo abaixo traz a versão certa.
      bases.current.p[det.processo.id] = { v: null, h: assinaturaProcesso(det.processo) };
      for (const a of det.alocacoes) bases.current.a[a.id] = { v: null, h: assinaturaAlocacao(a) };
      salvarBases(bases.current);
      setProcessos(prev => (prev.some(p => p.id === det.processo.id) ? prev : [det.processo, ...prev]));
      setAlocacoes(prev => {
        const ids = new Set(prev.map(a => a.id));
        return [...det.alocacoes.filter(a => !ids.has(a.id)), ...prev];
      });
      void enfileirar(async () => {
        const snapshot = await api.get<OperationalSnapshot>('/operations');
        aplicarRemoto(snapshot, false, new Set());
      });
    };
    window.addEventListener(EVENTO_PROCESSO_LANCADO, receber);
    return () => window.removeEventListener(EVENTO_PROCESSO_LANCADO, receber);
  }, [enfileirar, aplicarRemoto]);

  const createProcesso = useCallback(
    (
      input: Omit<
        ProcessoCacamba,
        'id' | 'status' | 'criado_em' | 'finalizado_em' | 'tempo_execucao_ms' | 'execucao_iniciada_em' | 'pausado_em'
      >,
      /** Rua com Start em lote: o processo começa no horário do start. */
      inicioIso?: string
    ) => {
      const now = inicioIso ?? new Date().toISOString();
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
      // Mesma pessoa mesmo com grafia/acento/função diferente.
      const chave = chaveColaborador(operadorNome);
      const active = alocacoes.find(
        a => a.status === 'ATIVO' && chaveColaborador(a.operador_nome) === chave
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
      transferIfActive: boolean = false,
      /** Rua com Start em lote: a 1ª entrada conta desde o start (ver inicioPeloStart). */
      inicioIso?: string
    ) => {
      const now = new Date().toISOString();
      setAlocacoes(prev => {
        const novaAloc: AlocacaoOperador = {
          id: `aloc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          processo_id: processoId,
          rua,
          operador_nome: operadorNome.trim(),
          data_hora_inicio: inicioIso ?? now,
          data_hora_fim: null,
          desconto_almoco_min: descontoAlmocoMin,
          status: 'ATIVO',
        };
        // Ativo em outra rua → transferido; parado em outra rua (ex.: almoço) → sai da pausa de lá.
        return registrarEntradaNaRua(prev, novaAloc, transferIfActive, now);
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
      const ativosEmOutraRua = new Set(prev.filter(a => a.status === 'ATIVO').map(a => chaveColaborador(a.operador_nome)));
      const novas: AlocacaoOperador[] = pausados
        .filter(a => !ativosEmOutraRua.has(chaveColaborador(a.operador_nome)))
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
    (processoId: string, pesoKg?: number, fimIso?: string): ProcessClosingReport | null => {
      // fimIso: hora escolhida pelo Master (processo esquecido aberto); sem ela, fecha agora.
      const now = fimIso ?? new Date().toISOString();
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
              // Quem entrou depois da hora escolhida fecha no próprio início (0 h).
              data_hora_fim: new Date(a.data_hora_inicio).getTime() > new Date(now).getTime() ? a.data_hora_inicio : now,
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
    avisoConflito,
    limparAvisoConflito: () => setAvisoConflito(null),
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
