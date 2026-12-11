import React, { useState, useMemo, useEffect } from 'react';
import { useClientesCadastrados } from '../../features/clientes/useClientesCadastrados';
import { EditarProcessoMaster } from '../../features/editar-processo/EditarProcessoMaster';
import {
  Plus,
  Play,
  Pause,
  CheckCircle2,
  AlertTriangle,
  Users,
  MapPin,
  Package,
  Building2,
  Droplets,
  UserPlus,
  Download,
} from 'lucide-react';
import { api } from '../../api/client';
import {
  CLIENTES_OFICIAIS,
  MATERIAIS_DESTAQUE,
  RUAS_PRODUCAO,
  MOTIVOS_PARADA,
  ProcessoCacamba,
  AlocacaoOperador,
  ProcessClosingReport,
  calcSessionNetMinutes,
  formatMinutesToHHMM,
} from '../../services/sessionAllocationEngine';
import { useProcessSessions } from '../../hooks/useProcessSessions';
import { ProcessClosingModal } from './ProcessClosingModal';
import { FinalizarRuaButton } from '../../features/finalizar-rua/FinalizarRuaButton';
import { HorasEsquecidasAlerta } from '../../features/horas-esquecidas/HorasEsquecidasAlerta';
import { FUNCAO_PADRAO, GALPOES, galpaoValido, rotuloComFuncao } from '../../features/funcoes/funcoesOperacionais';
import { FuncaoSelect } from '../../features/funcoes/FuncaoSelect';
import { temErros, validarNovoProcesso } from '../../features/validacao-processo/validarNovoProcesso';
import { RuaOverviewDrawer } from '../../features/patio-overview/RuaOverviewDrawer';
import { FichaProcessoModal } from '../../features/detalhe-processo/FichaProcessoModal';
import { useColaboradoresCadastrados } from '../../features/colaboradores/ColaboradoresSugestoes';
import { nomeDoCadastro } from '../../features/colaboradores/identidadeColaborador';
import { normalizarRua } from '../../features/ruas/ruas';
import { OUTRO_CLIENTE, clientesConhecidos, resolverCliente } from '../../features/clientes/clientes';
import { entrarEquipeDoStart } from '../../features/montar-equipe/equipeStart';
import { LISTA_COLABORADORES_ID } from '../../features/colaboradores/ColaboradoresSugestoes';
import { useRuasStart } from '../../features/start-ruas/useRuasStart';
import { ListaRuasEmExecucao } from '../../features/em-execucao/ListaRuasEmExecucao';
import { horaCurta, inicioDaEntrada } from '../../features/start-ruas/inicioPeloStart';

/** Tipos da "Parada em várias ruas" (pedido do Renan, dez/2026). O motivo é o mesmo da parada individual. */
const PARADAS_LOTE = [
  { motivo: 'Almoço', rotulo: 'Parada para almoço' },
  { motivo: 'Fim de expediente', rotulo: 'Fim de expediente' },
  { motivo: 'Parada Técnica', rotulo: 'Parada técnica' },
] as const;

interface OperationalReportExport {
  resumo: {
    processos: number;
    colaboradores: number;
    peso_kg: number;
    total_hh_min: number;
    produtividade_kg_por_hh: number;
  };
  processos: Array<{
    processo: {
      numero_processo: string;
      cliente: string;
      cacamba: string;
      material: string;
      peso_kg: number;
      rua: string;
      molhado: boolean;
      status: string;
      iniciado_em: string;
      finalizado_em: string | null;
    };
    tempo_execucao_rua_min: number;
    total_hh_min: number;
    produtividade_kg_por_hh: number;
    evidencias: number;
    colaboradores: Array<{
      nome: string;
      funcao: string;
      minutos: number;
      motivos_parada: string[];
    }>;
  }>;
}

export interface FiltroProcessos {
  /** Só estes processos (ex.: os lançados à mão). */
  somenteIds?: Set<string> | null;
  /** Todos menos estes. */
  excluirIds?: Set<string> | null;
  titulo?: string;
}

/**
 * modo "lancar" (padrão): formulário, Start/Parada em várias ruas e as 24 ruas — tela Iniciar Processo.
 * modo "execucao": só a lista do que está rodando; clicar abre o Centro de Operação — tela Em Execução.
 */
export const DynamicProcessManager: React.FC<{ galpao?: string; perfil?: string; modo?: 'lancar' | 'execucao'; filtro?: FiltroProcessos }> = ({ galpao, perfil, modo = 'lancar', filtro }) => {
  const {
    processos,
    alocacoes,
    isReady,
    syncStatus,
    avisoConflito,
    limparAvisoConflito,
    createProcesso,
    findActiveAllocation,
    addOperatorToProcess,
    stopOperatorSession,
    renameCollaborator,
    removeCollaborator,
    pauseProcesso,
    resumeProcesso,
    updateSessionManual,
    removerProcessoLocal,
    editarProcessoLocal,
    editarSessaoLocal,
    removerSessaoLocal,
    adicionarSessaoLocal,
    finalizeProcesso,
    definirGalpao,
  } = useProcessSessions();
  const nomesCadastrados = useColaboradoresCadastrados().map(c => c.nome);

  // Start em lote: o apontador dá start em várias ruas de uma vez e cadastra a equipe depois.
  const ruasStart = useRuasStart();
  const startPorRua = useMemo(() => {
    const m: Record<string, (typeof ruasStart.starts)[number]> = {};
    for (const st of ruasStart.starts) if (st.status === 'ABERTO') m[normalizarRua(st.rua)] = st;
    return m;
  }, [ruasStart.starts]);
  const startPorProcesso = useMemo(() => {
    const m: Record<string, string> = {};
    for (const st of ruasStart.starts) if (st.status === 'USADO' && st.processo_id) m[st.processo_id] = st.iniciado_em;
    return m;
  }, [ruasStart.starts]);
  // Seleção de várias ruas: 'start' (ruas livres) ou 'parada' (ruas em execução).
  const [modoLote, setModoLote] = useState<null | 'start' | 'parada'>(null);
  const modoStart = modoLote !== null;
  const [motivoLote, setMotivoLote] = useState<string>(PARADAS_LOTE[0].motivo);
  const [ruasMarcadas, setRuasMarcadas] = useState<string[]>([]);
  const [startEnviando, setStartEnviando] = useState(false);
  const [contarDesdeStart, setContarDesdeStart] = useState(true);

  // Form state for new process
  const [numeroProcesso, setNumeroProcesso] = useState('');
  const [clienteSearch, setClienteSearch] = useState('');
  const [clienteId, setClienteId] = useState<string>('');
  const [clienteOutro, setClienteOutro] = useState('');
  const [cacamba, setCacamba] = useState('');
  const [material, setMaterial] = useState<string>('');
  const [customMaterial, setCustomMaterial] = useState('');
  const [showCustomMaterial, setShowCustomMaterial] = useState(false);
  const [pesoKg, setPesoKg] = useState('');
  const [rua, setRua] = useState<string>('2.01/01');
  const [condicao, setCondicao] = useState<'' | 'SECO' | 'MOLHADO'>('');
  const [tentouCriar, setTentouCriar] = useState(false);

  // Active process selection & operator input
  const [selectedProcessId, setSelectedProcessId] = useState<string | null>(null);
  const [visibleRuaPanel, setVisibleRuaPanel] = useState<string | null>(null);
  const [novoOperador, setNovoOperador] = useState('');
  const [novaFuncao, setNovaFuncao] = useState<string>(FUNCAO_PADRAO);
  const [galpaoProcesso, setGalpaoProcesso] = useState<string>(() => galpaoValido(galpao));
  const [almocoMin, setAlmocoMin] = useState(0);

  // Anti-duplicity transfer confirmation
  const [transferPrompt, setTransferPrompt] = useState<{
    operador: string;
    currentRua: string;
    currentProcNum: string;
    targetProcId: string;
    targetRua: string;
  } | null>(null);

  // Stop reason modal/inline state
  const [stoppingAlocId, setStoppingAlocId] = useState<string | null>(null);
  const [motivoSelecionado, setMotivoSelecionado] = useState<string>(MOTIVOS_PARADA[0]);

  // Closing report modal
  const [closingReport, setClosingReport] = useState<ProcessClosingReport | null>(null);
  const [drawerRua, setDrawerRua] = useState<string | null>(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);

  // Oficiais + clientes novos já usados em algum processo (vêm do banco central).
  const clientesCadastrados = useClientesCadastrados();
  const listaClientes = useMemo(
    () => clientesConhecidos(CLIENTES_OFICIAIS, [...processos, ...clientesCadastrados.map(c => ({ cliente_id: c.nome }))]),
    [processos, clientesCadastrados],
  );
  const filteredClientes = useMemo(() => {
    const q = clienteSearch.trim().toLowerCase();
    const filtra = (l: string[]) => (q ? l.filter(c => c.toLowerCase().includes(q)) : l);
    return { oficiais: filtra(listaClientes.oficiais), extras: filtra(listaClientes.extras) };
  }, [clienteSearch, listaClientes]);
  const usandoOutroCliente = clienteId === OUTRO_CLIENTE;
  const clienteFinal = usandoOutroCliente
    ? resolverCliente(clienteOutro, [...listaClientes.oficiais, ...listaClientes.extras])
    : clienteId;

  const activeProcessos = useMemo(
    () => processos.filter(p => p.status !== 'FINALIZADO'),
    [processos]
  );

  const selectedProcesso: ProcessoCacamba | null = useMemo(() => {
    if (!visibleRuaPanel) return null;
    if (selectedProcessId) {
      // Iniciar Processo é só para lançar: processo finalizado não fica aparecendo embaixo (ele está em Ruas Finalizadas).
      const escolhido = processos.find(p => p.id === selectedProcessId);
      if (escolhido && escolhido.status !== 'FINALIZADO') return escolhido;
      return activeProcessos.find(p => normalizarRua(p.rua) === visibleRuaPanel) ?? null;
    }
    return activeProcessos.find(p => normalizarRua(p.rua) === visibleRuaPanel) ?? null;
  }, [processos, activeProcessos, selectedProcessId, visibleRuaPanel]);

  const procNaRuaForm = useMemo(
    () => activeProcessos.find(p => normalizarRua(p.rua) === rua) ?? null,
    [activeProcessos, rua]
  );

  const activeOpsByRua = useMemo(() => {
    const map: Record<string, AlocacaoOperador[]> = {};
    for (const r of RUAS_PRODUCAO) map[r] = [];
    for (const a of alocacoes) {
      if (a.status === 'ATIVO') {
        const r = normalizarRua(a.rua);
        if (!map[r]) map[r] = [];
        map[r].push(a);
      }
    }
    return map;
  }, [alocacoes]);

  const finalMaterialForm = showCustomMaterial ? customMaterial.trim() : material;
  const errosForm = useMemo(
    () => validarNovoProcesso(
      { numeroProcesso, cacamba, pesoKg, condicao, cliente: clienteFinal, material: finalMaterialForm, galpao: galpaoProcesso },
      activeProcessos,
      usandoOutroCliente ? [] : [...listaClientes.oficiais, ...listaClientes.extras],
      processos
    ),
    [numeroProcesso, cacamba, pesoKg, condicao, clienteFinal, usandoOutroCliente, listaClientes, finalMaterialForm, galpaoProcesso, activeProcessos, processos]
  );
  /** Nº já usado em outro processo, segundo o banco central (pega também os antigos que não estão no aparelho). */
  const [numeroRepetido, setNumeroRepetido] = useState<string | null>(null);
  const [conferindoNumero, setConferindoNumero] = useState(false);
  useEffect(() => { setNumeroRepetido(null); }, [numeroProcesso]);

  const handleCreateProcesso = async (e: React.FormEvent) => {
    e.preventDefault();
    if (procNaRuaForm) return; // Trava: não cria processo duplicado em rua já ativa
    setTentouCriar(true);
    if (temErros(errosForm)) return; // Todos os campos são obrigatórios
    // Nº do processo não pode repetir (nem com processo já finalizado). Sem internet, vale a conferência do aparelho.
    setConferindoNumero(true);
    try {
      const r = await api.get<{ existe: boolean; mensagem?: string }>(`/operations/numero-processo?numero=${encodeURIComponent(numeroProcesso.trim())}`);
      if (r.existe) { setNumeroRepetido(r.mensagem ?? 'Esse nº de processo já existe.'); return; }
    } catch {
      /* sem conexão: segue com a conferência local */
    } finally {
      setConferindoNumero(false);
    }
    const startDaRua = startPorRua[rua];
    const novo = createProcesso({
      numero_processo: numeroProcesso.trim(),
      cliente_id: clienteFinal,
      cacamba: cacamba.trim(),
      material: finalMaterialForm,
      peso_kg: Number(pesoKg.replace(',', '.')),
      rua,
      molhado: condicao === 'MOLHADO',
      galpao: galpaoProcesso,
    }, startDaRua?.iniciado_em);
    if (startDaRua) {
      ruasStart.vincular(startDaRua.id, novo.id);
      // Equipe montada antes (aba Colaboradores → Montar equipe): entra contando desde o Start.
      void entrarEquipeDoStart(startDaRua.id, nome => addOperatorToProcess(novo.id, rua, nome, 0, true,
        inicioDaEntrada(novo.id, nome, alocacoes, startDaRua.iniciado_em, new Date().toISOString()).inicio));
    }
    setSelectedProcessId(novo.id);
    setVisibleRuaPanel(rua);
    setNumeroProcesso('');
    setCacamba('');
    setPesoKg('');
    setCondicao('');
    setClienteId('');
    setClienteOutro('');
    setClienteSearch('');
    setMaterial('');
    setCustomMaterial('');
    setShowCustomMaterial(false);
    setTentouCriar(false);
  };

  /** Hora de entrada de quem é cadastrado agora: na rua com Start, a 1ª entrada conta desde o start. */
  const inicioParaEntrada = (processoId: string, nome: string, usarStart: boolean = true) => {
    if (!usarStart) return undefined;
    const r = inicioDaEntrada(processoId, nome, alocacoes, startPorProcesso[processoId], new Date().toISOString());
    return r.peloStart ? r.inicio : undefined;
  };

  const handleAddOperator = () => {
    if (!selectedProcesso || !novoOperador.trim()) return;
    // Grafia do cadastro (aba Colaboradores) para não criar a mesma pessoa duas vezes.
    const nome = rotuloComFuncao(nomeDoCadastro(novoOperador, nomesCadastrados) ?? novoOperador, novaFuncao);
    const existing = findActiveAllocation(nome);
    if (existing) {
      setTransferPrompt({
        operador: nome,
        currentRua: existing.alocacao.rua,
        currentProcNum: existing.processo?.numero_processo ?? 'N/A',
        targetProcId: selectedProcesso.id,
        targetRua: selectedProcesso.rua,
      });
      return;
    }
    addOperatorToProcess(selectedProcesso.id, selectedProcesso.rua, nome, almocoMin, false,
      inicioParaEntrada(selectedProcesso.id, nome, contarDesdeStart));
    setNovoOperador('');
  };

  const confirmTransfer = () => {
    if (!transferPrompt) return;
    addOperatorToProcess(
      transferPrompt.targetProcId,
      transferPrompt.targetRua,
      transferPrompt.operador,
      almocoMin,
      true
    );
    setTransferPrompt(null);
    setNovoOperador('');
  };

  const processAlocacoes = useMemo(
    () => (selectedProcesso ? alocacoes.filter(a => a.processo_id === selectedProcesso.id) : []),
    [alocacoes, selectedProcesso]
  );
  const processosNaDrawerRua = activeProcessos.filter(p => normalizarRua(p.rua) === drawerRua);
  const drawerProcess =
    processosNaDrawerRua.find(p => p.id === selectedProcessId) ?? processosNaDrawerRua[0] ?? null;
  // Inclui também sessões abertas nesta rua ligadas a outro processo ("órfãs") — o card
  // da rua conta essas pessoas, então o Centro de Operação também precisa mostrá-las.
  const drawerAlocacoes = drawerProcess
    ? alocacoes.filter(a =>
        a.processo_id === drawerProcess.id ||
        ((a.status === 'ATIVO' || !a.data_hora_fim) && normalizarRua(a.rua) === drawerRua)
      )
    : [];
  const [editarTudoAberto, setEditarTudoAberto] = useState(false);
  const ehMaster = perfil === 'Master';
  /**
   * Quem não é Master: correção de dado já lançado (nome, peso, almoço…) não muda na hora —
   * vira um pedido para o Master aprovar (decisão do Renan, dez/2026). Operação do dia
   * (iniciar, pausar, parar hora, almoço da equipe, finalizar rua) continua livre.
   */
  const pedirCorrecaoAoMaster = (processoId: string, depois: { processo?: Record<string, unknown>; sessoes?: { id: string; patch: Record<string, unknown> }[] }, oQue: string) => {
    const motivo = window.prompt(`${oQue}\n\nEssa correção vai para o Master aprovar. Motivo (obrigatório, mín. 5 letras):`, '');
    if (motivo === null) return;
    if (motivo.trim().length < 5) { window.alert('Motivo muito curto. Nada foi enviado.'); return; }
    api.post('/operations/solicitacoes', {
      tipo: 'PROCESSO_CORRIGIR', alvoId: processoId, motivo: motivo.trim(),
      depois: { processo: depois.processo ?? {}, sessoes: depois.sessoes ?? [], excluir: [], novas: [] },
    })
      .then(() => window.alert('Correção enviada para o Master aprovar. Ela só vale depois da aprovação.'))
      .catch(e => window.alert(`Não foi possível enviar a correção: ${e instanceof Error ? e.message : 'falha'}`));
  };

  // Ficha somente-leitura do processo (abre ao tocar numa rua ocupada).
  const [fichaProcessoId, setFichaProcessoId] = useState<string | null>(null);
  const fichaProcesso = fichaProcessoId ? processos.find(p => p.id === fichaProcessoId) ?? null : null;
  const fichaAlocacoes = fichaProcesso
    ? alocacoes.filter(a =>
        a.processo_id === fichaProcesso.id ||
        ((a.status === 'ATIVO' || !a.data_hora_fim) && normalizarRua(a.rua) === normalizarRua(fichaProcesso.rua))
      )
    : [];

  const exportOperationalReport = async () => {
    setReportLoading(true);
    setReportError(null);
    try {
      const report = await api.get<OperationalReportExport>('/operations/report');
      const rows: Array<Array<string | number>> = [
        ['RELATÓRIO OPERACIONAL CRIVELLARO'],
        ['Gerado em', new Date().toLocaleString('pt-BR')],
        ['Processos', report.resumo.processos],
        ['Colaboradores', report.resumo.colaboradores],
        ['Peso total (kg)', report.resumo.peso_kg],
        ['HH total (min)', report.resumo.total_hh_min],
        ['Produtividade geral (kg/HH)', report.resumo.produtividade_kg_por_hh],
        [],
        [
          'Rua', 'Processo', 'Cliente', 'Caçamba', 'Material', 'Condição', 'Peso (kg)', 'Status',
          'Início', 'Finalização', 'Execução da rua (min)', 'Total HH (min)', 'Produtividade (kg/HH)',
          'Evidências', 'Colaborador', 'Função', 'Minutos trabalhados', 'Motivos de parada',
        ],
      ];
      for (const item of report.processos) {
        const process = item.processo;
        const rowsForProcess = item.colaboradores.length > 0 ? item.colaboradores : [null];
        for (const collaborator of rowsForProcess) {
          rows.push([
            process.rua,
            process.numero_processo,
            process.cliente,
            process.cacamba,
            process.material,
            process.molhado ? 'Molhado' : 'Seco',
            process.peso_kg,
            process.status,
            new Date(process.iniciado_em).toLocaleString('pt-BR'),
            process.finalizado_em ? new Date(process.finalizado_em).toLocaleString('pt-BR') : 'Em andamento',
            item.tempo_execucao_rua_min,
            item.total_hh_min,
            item.produtividade_kg_por_hh,
            item.evidencias,
            collaborator?.nome ?? '',
            collaborator?.funcao ?? '',
            collaborator?.minutos ?? 0,
            collaborator?.motivos_parada.join(', ') ?? '',
          ]);
        }
      }

      const csv = `\uFEFF${rows.map(row => row.map(value => `"${String(value).replace(/"/g, '""')}"`).join(';')).join('\r\n')}`;
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `relatorio-operacional-${new Date().toISOString().slice(0, 10)}.csv`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      setReportError(error instanceof Error ? error.message : 'Não foi possível gerar o relatório.');
    } finally {
      setReportLoading(false);
    }
  };

  if (!isReady) {
    return (
      <div className="rounded-xl border border-sky-500/25 bg-slate-950/70 p-6 text-sm font-semibold text-sky-200">
        Conectando ao banco central e carregando operações...
      </div>
    );
  }

  // Ficha, relatório de fechamento e Centro de Operação: os mesmos no Lançar e no Em execução.
  const modais = (
    <>
      {fichaProcesso && (
        <FichaProcessoModal
          processo={fichaProcesso}
          alocacoes={fichaAlocacoes}
          onFechar={() => setFichaProcessoId(null)}
          onAbrirRua={() => {
            const r = normalizarRua(fichaProcesso.rua);
            setSelectedProcessId(fichaProcesso.id);
            setFichaProcessoId(null);
            setDrawerRua(r);
          }}
        />
      )}

      {/* Closing Report Modal */}
      <ProcessClosingModal report={closingReport} onClose={() => setClosingReport(null)} />

      {/* Rua Overview Drawer */}
      <RuaOverviewDrawer
        isOpen={Boolean(drawerRua)}
        rua={drawerRua || '2.01/01'}
        processo={drawerProcess}
        alocacoes={drawerAlocacoes}
        onClose={() => setDrawerRua(null)}
        onPauseOperator={(id, motivo) => stopOperatorSession(id, motivo, 'PAUSADO')}
        onPauseOperation={(motivo) => {
          if (drawerProcess) pauseProcesso(drawerProcess.id, motivo);
        }}
        onResumeOperation={() => {
          if (drawerProcess) resumeProcesso(drawerProcess.id);
        }}
        galpao={galpao}
        master={ehMaster}
        onPreencherDados={patch => { if (drawerProcess) editarProcessoLocal(drawerProcess.id, patch); }}
        onFinalizeProcess={(pesoKg, fimIso) => {
          if (!drawerProcess) return;
          const report = finalizeProcesso(drawerProcess.id, pesoKg, fimIso);
          setDrawerRua(null);
          if (report) setClosingReport(report);
        }}
        onResumeOperator={(operadorNome) => {
          if (drawerProcess && drawerRua) {
            resumeProcesso(drawerProcess.id, false);
            addOperatorToProcess(drawerProcess.id, drawerRua, operadorNome, 0, true);
          }
        }}
        onEditCollaborator={(oldName, newName) => {
          if (!drawerProcess) return;
          if (!ehMaster) {
            const alvo = oldName.trim().toLowerCase();
            const sessoes = drawerAlocacoes
              .filter(a => a.operador_nome.trim().toLowerCase() === alvo)
              .map(a => ({ id: a.id, patch: { operador_nome: newName.trim() } }));
            pedirCorrecaoAoMaster(drawerProcess.id, { sessoes }, `Trocar o nome "${oldName}" por "${newName}"`);
            return;
          }
          renameCollaborator(drawerProcess.id, oldName, newName);
        }}
        onRemoveCollaborator={(collaboratorName) => {
          if (drawerProcess) removeCollaborator(drawerProcess.id, collaboratorName);
        }}
        onAddOperator={(operadorNome) => {
          if (drawerProcess && drawerRua) {
            addOperatorToProcess(drawerProcess.id, drawerRua, operadorNome, 0, true,
              inicioParaEntrada(drawerProcess.id, operadorNome));
          }
        }}
        acoesMaster={
          // Todos corrigem; quem não é Master manda para aprovação (decisão do Renan, dez/2026).
          drawerProcess ? (
            <EditarProcessoMaster
              aberto={editarTudoAberto}
              onAbertoChange={setEditarTudoAberto}
              processo={drawerProcess}
              alocacoes={drawerAlocacoes}
              ruasOcupadas={activeProcessos.filter(p => p.id !== drawerProcess.id).map(p => normalizarRua(p.rua))}
              pedeAprovacao={perfil !== 'Master'}
              onSalvar={(patchProc, sessoes, excluir, novas, motivo) => {
                const id = drawerProcess.id;
                if (perfil !== 'Master') {
                  // Não muda nada agora: vira um pedido que o Master aprova (ou recusa).
                  api.post('/operations/solicitacoes', {
                    tipo: 'PROCESSO_CORRIGIR', alvoId: id, motivo, depois: { processo: patchProc, sessoes, excluir, novas },
                  })
                    .then(() => window.alert('Correção enviada para o Master aprovar. Ela só vale depois da aprovação.'))
                    .catch(e => window.alert(`Não foi possível enviar a correção: ${e instanceof Error ? e.message : 'falha'}`));
                  return;
                }
                const ruaFinal = normalizarRua(patchProc.rua ?? drawerProcess.rua);
                if (Object.keys(patchProc).length) editarProcessoLocal(id, patchProc);
                for (const s of sessoes) editarSessaoLocal(s.id, s.patch);
                for (const sid of excluir) {
                  removerSessaoLocal(sid);
                  // Apaga também no servidor (deixa lápide para não voltar pela sincronização).
                  api.del(`/processos-admin/sessoes/${encodeURIComponent(sid)}?motivo=${encodeURIComponent('Excluído pelo Master na edição do processo')}`).catch(() => undefined);
                }
                for (const n of novas) adicionarSessaoLocal(id, ruaFinal, n);
                if (patchProc.rua) setDrawerRua(normalizarRua(patchProc.rua));
              }}
            />
          ) : undefined
        }
        onAbrirEdicaoCompleta={drawerProcess ? () => setEditarTudoAberto(true) : undefined}
        onEditarPeso={pesoKg => {
          if (!drawerProcess) return;
          if (!ehMaster) {
            pedirCorrecaoAoMaster(drawerProcess.id, { processo: { peso_kg: pesoKg } }, `Peso do processo #${drawerProcess.numero_processo}: ${drawerProcess.peso_kg} → ${pesoKg} kg`);
            return;
          }
          editarProcessoLocal(drawerProcess.id, { peso_kg: pesoKg });
        }}
        excluirPedeAprovacao={perfil !== 'Master'}
        onProcessoExcluido={
          drawerProcess
            ? () => {
                removerProcessoLocal(drawerProcess.id);
                setDrawerRua(null);
                setSelectedProcessId(null);
              }
            : undefined
        }
        onLancarAlmoco={ajustes => {
          // Grava o desconto de almoço em cada sessão (campo que já existe).
          for (const a of ajustes) updateSessionManual(a.alocacaoId, { desconto_almoco_min: a.descontoMin });
        }}
      />
    </>
  );

  if (modo === 'execucao') {
    return (
      <ListaRuasEmExecucao
        processos={activeProcessos.filter(p => (!filtro?.somenteIds || filtro.somenteIds.has(p.id)) && !filtro?.excluirIds?.has(p.id))}
        alocacoes={alocacoes}
        startsSemProcesso={filtro?.somenteIds ? [] : Object.values(startPorRua)}
        titulo={filtro?.titulo}
        syncStatus={syncStatus}
        onAbrir={p => { setSelectedProcessId(p.id); setDrawerRua(normalizarRua(p.rua)); }}
      >
        {modais}
      </ListaRuasEmExecucao>
    );
  }

  return (
    <div className="space-y-6">
      <div
        role="status"
        className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-2 text-sm font-semibold ${
          syncStatus === 'sincronizado'
            ? 'border-emerald-500/25 bg-emerald-950/30 text-emerald-200'
            : syncStatus === 'sincronizando'
            ? 'border-sky-500/25 bg-sky-950/30 text-sky-200'
            : 'border-amber-500/30 bg-amber-950/30 text-amber-100'
        }`}
      >
        <span>
          {syncStatus === 'sincronizado'
            ? 'Dados sincronizados com o banco central.'
            : syncStatus === 'sincronizando'
            ? 'Salvando alterações no banco central...'
            : 'Banco central indisponível. Alterações ficam apenas neste navegador até a reconexão.'}
        </span>
        <button
          type="button"
          disabled={reportLoading || syncStatus !== 'sincronizado'}
          onClick={exportOperationalReport}
          className="transition-all duration-150 hover:-translate-y-0.5 hover:shadow-lg active:translate-y-0 active:scale-[0.98] disabled:hover:translate-y-0 disabled:hover:shadow-none inline-flex items-center gap-1.5 rounded-lg border border-sky-400/30 bg-sky-500/10 px-3 py-1.5 text-sm font-bold text-sky-100 hover:bg-sky-500/20 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Download className="h-4 w-4" />
          {reportLoading ? 'Gerando...' : 'Baixar relatório completo'}
        </button>
      </div>
      {reportError && <p className="text-sm text-rose-300">{reportError}</p>}
      {avisoConflito && (
        <div role="alert" className="flex items-start justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-950/40 px-4 py-3 text-sm font-semibold text-amber-100">
          <span>{avisoConflito}</span>
          <button
            type="button"
            onClick={limparAvisoConflito}
            className="transition-all duration-150 hover:-translate-y-0.5 hover:shadow-lg active:translate-y-0 active:scale-[0.98] disabled:hover:translate-y-0 disabled:hover:shadow-none shrink-0 rounded-lg border border-amber-400/40 px-3 py-1 text-sm font-bold text-amber-100 hover:bg-amber-500/20"
          >
            Entendi
          </button>
        </div>
      )}
      <HorasEsquecidasAlerta
        alocacoes={alocacoes}
        onCorrigir={(alocacaoId, fimISO, motivo) => {
          stopOperatorSession(alocacaoId, motivo, 'PAUSADO');
          updateSessionManual(alocacaoId, { data_hora_fim: fimISO });
        }}
      />
      {/* Anti-Duplicity Transfer Alert */}
      {transferPrompt && (
        <div className="bg-amber-500/15 border border-amber-400/50 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" />
            <p className="text-sm sm:text-sm text-amber-100 font-semibold">
              Operador <strong>{transferPrompt.operador}</strong> está ativo na{' '}
              <strong>Rua {transferPrompt.currentRua}</strong> (Processo #{transferPrompt.currentProcNum}).
              Deseja transferi-lo agora para a <strong>Rua {transferPrompt.targetRua}</strong>?
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={confirmTransfer}
              className="transition-all duration-150 hover:-translate-y-0.5 hover:shadow-lg active:translate-y-0 active:scale-[0.98] disabled:hover:translate-y-0 disabled:hover:shadow-none px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-black"
            >
              Confirmar Transferência
            </button>
            <button
              type="button"
              onClick={() => setTransferPrompt(null)}
              className="transition-all duration-150 hover:-translate-y-0.5 hover:shadow-lg active:translate-y-0 active:scale-[0.98] disabled:hover:translate-y-0 disabled:hover:shadow-none px-4 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-slate-300 text-sm font-bold hover:bg-slate-800 hover:text-white"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {/* 1. Iniciar Processo (Caçamba) */}
      <form
        onSubmit={handleCreateProcesso}
        className="bg-slate-900/90 border border-emerald-500/25 rounded-2xl p-5 space-y-5 shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Package className="w-5 h-5 text-emerald-400" />
            <h2 className="text-lg font-black text-white">Iniciar Processo (Caçamba)</h2>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div>
            <label className="block text-sm font-bold uppercase text-slate-400 mb-1">
              Nº Processo
            </label>
            <input
              type="text"
              value={numeroProcesso}
              onChange={e => setNumeroProcesso(e.target.value)}
              placeholder="Ex: 215318"
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-emerald-400"
            />
            {((tentouCriar && errosForm.numeroProcesso) || numeroRepetido) && (
              <p className="mt-1 text-sm font-semibold text-rose-300">{(tentouCriar && errosForm.numeroProcesso) || numeroRepetido}</p>
            )}
          </div>

          <div>
            <label className="block text-sm font-bold uppercase text-slate-400 mb-1">
              Caçamba
            </label>
            <input
              type="text"
              value={cacamba}
              onChange={e => setCacamba(e.target.value)}
              placeholder="Ex: 327"
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-emerald-400"
            />
            {tentouCriar && errosForm.cacamba && <p className="mt-1 text-sm font-semibold text-rose-300">{errosForm.cacamba}</p>}
          </div>

          <div>
            <label className="block text-sm font-bold uppercase text-slate-400 mb-1">
              Peso (kg)
            </label>
            <input
              type="number"
              value={pesoKg}
              onChange={e => setPesoKg(e.target.value)}
              placeholder="Ex: 4500"
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-emerald-400"
            />
            {tentouCriar && errosForm.pesoKg && <p className="mt-1 text-sm font-semibold text-rose-300">{errosForm.pesoKg}</p>}
          </div>

          <div>
            <label className="block text-sm font-bold uppercase text-slate-400 mb-1">
              Condição do material
            </label>
            <div className="grid grid-cols-2 gap-2">
              {(['SECO', 'MOLHADO'] as const).map(c => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCondicao(c)}
                  className={`transition-all duration-150 hover:-translate-y-0.5 hover:shadow-lg active:translate-y-0 active:scale-[0.98] disabled:hover:translate-y-0 disabled:hover:shadow-none py-2 px-3 rounded-xl border text-sm font-bold flex items-center justify-center gap-1.5 ${
                    condicao === c
                      ? c === 'MOLHADO'
                        ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                        : 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                      : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-emerald-400/60 hover:bg-slate-900 hover:text-white'
                  }`}
                >
                  <Droplets className="w-4 h-4" />
                  {c === 'SECO' ? 'Seco' : 'Molhado'}
                </button>
              ))}
            </div>
            {tentouCriar && errosForm.condicao && <p className="mt-1 text-sm font-semibold text-rose-300">{errosForm.condicao}</p>}
          </div>
        </div>

        {/* Cliente Searchable Dropdown */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-bold uppercase text-slate-400 mb-1">
              <Building2 className="w-4 h-4 inline mr-1 text-emerald-400" />
              Cliente ({CLIENTES_OFICIAIS.length} oficiais{listaClientes.extras.length ? ` + ${listaClientes.extras.length} outros` : ''})
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={clienteSearch}
                onChange={e => setClienteSearch(e.target.value)}
                placeholder="Buscar cliente..."
                className="w-1/3 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-emerald-400"
              />
              <select
                value={clienteId}
                onChange={e => setClienteId(e.target.value)}
                className="w-2/3 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-emerald-400"
              >
                <option value="">Selecione o cliente...</option>
                <optgroup label="Clientes oficiais">
                  {filteredClientes.oficiais.map(c => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </optgroup>
                {filteredClientes.extras.length > 0 && (
                  <optgroup label="Outros clientes já usados">
                    {filteredClientes.extras.map(c => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </optgroup>
                )}
                <option value={OUTRO_CLIENTE}>➕ Outro cliente (não está na lista)</option>
              </select>
            </div>
            {usandoOutroCliente && (
              <input
                type="text"
                autoFocus
                value={clienteOutro}
                onChange={e => setClienteOutro(e.target.value)}
                placeholder="Digite o nome do cliente"
                maxLength={80}
                className="mt-2 w-full px-3 py-2 rounded-xl bg-slate-950 border border-amber-500/50 text-sm text-white uppercase focus:outline-none focus:border-amber-400"
              />
            )}
            {tentouCriar && errosForm.cliente && <p className="mt-1 text-sm font-semibold text-rose-300">{errosForm.cliente}</p>}
          </div>

          {/* Material Quick Pills */}
          <div>
            <label className="block text-sm font-bold uppercase text-slate-400 mb-1">
              Material
            </label>
            <div className="flex flex-wrap items-center gap-2">
              {MATERIAIS_DESTAQUE.map(m => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setMaterial(m);
                    setShowCustomMaterial(false);
                  }}
                  className={`transition-all duration-150 hover:-translate-y-0.5 hover:shadow-lg active:translate-y-0 active:scale-[0.98] disabled:hover:translate-y-0 disabled:hover:shadow-none px-3.5 py-2 rounded-xl text-sm font-bold border ${
                    !showCustomMaterial && material === m
                      ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                      : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-emerald-500/40'
                  }`}
                >
                  {m}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setShowCustomMaterial(v => !v)}
                className={`transition-all duration-150 hover:-translate-y-0.5 hover:shadow-lg active:translate-y-0 active:scale-[0.98] disabled:hover:translate-y-0 disabled:hover:shadow-none px-3 py-2 rounded-xl text-sm font-bold border ${
                  showCustomMaterial
                    ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                    : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-emerald-400/60 hover:bg-slate-900 hover:text-white'
                }`}
              >
                + Outro material
              </button>
              {showCustomMaterial && (
                <input
                  type="text"
                  value={customMaterial}
                  onChange={e => setCustomMaterial(e.target.value)}
                  placeholder="Digite o material..."
                  className="px-3 py-2 rounded-xl bg-slate-950 border border-amber-500/40 text-sm text-white focus:outline-none"
                />
              )}
            </div>
            {tentouCriar && errosForm.material && <p className="mt-1 text-sm font-semibold text-rose-300">{errosForm.material}</p>}
          </div>
        </div>

        {/* Galpão do processo */}
        <div>
          <label className="block text-sm font-bold uppercase text-slate-400 mb-2">Galpão</label>
          <div className="flex flex-wrap gap-2">
            {GALPOES.map(g => (
              <button
                key={g}
                type="button"
                onClick={() => setGalpaoProcesso(g)}
                className={`transition-all duration-150 hover:-translate-y-0.5 hover:shadow-lg active:translate-y-0 active:scale-[0.98] disabled:hover:translate-y-0 disabled:hover:shadow-none px-4 py-2 rounded-xl text-sm font-black border ${
                  galpaoProcesso === g
                    ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                    : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-emerald-500/40'
                }`}
              >
                {g}
              </button>
            ))}
          </div>
          {tentouCriar && errosForm.galpao && <p className="mt-1 text-sm font-semibold text-rose-300">{errosForm.galpao}</p>}
        </div>

        {/* 12 Ruas Selector with Active Operator Badges */}
        <div>
          <div className="mb-3">
            <label className="block text-sm font-bold uppercase text-slate-400">
              <MapPin className="w-4 h-4 inline mr-1 text-emerald-400" />
              Rua de Produção (2.01 a 2.12 — cada rua com duas posições: /01 e /02)
            </label>
          </div>
          {!modoStart && (
            <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => { setModoLote('start'); setRuasMarcadas([]); }}
                className="group flex items-center gap-4 rounded-2xl border-2 border-sky-400/60 bg-sky-500/10 px-5 py-4 text-left shadow-lg transition-all duration-150 hover:-translate-y-0.5 hover:border-sky-300 hover:bg-sky-500/25 hover:shadow-sky-500/30 active:translate-y-0 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
              >
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-sky-400 text-slate-950 transition-transform duration-150 group-hover:scale-110">
                  <Play className="h-6 w-6" />
                </span>
                <span>
                  <span className="block text-lg font-black text-white">Start em várias ruas</span>
                  <span className="block text-sm font-semibold text-sky-200 group-hover:text-sky-100">Marque as ruas que vão começar agora</span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => { setModoLote('parada'); setRuasMarcadas([]); setMotivoLote(PARADAS_LOTE[0].motivo); }}
                className="group flex items-center gap-4 rounded-2xl border-2 border-amber-400/60 bg-amber-500/10 px-5 py-4 text-left shadow-lg transition-all duration-150 hover:-translate-y-0.5 hover:border-amber-300 hover:bg-amber-500/25 hover:shadow-amber-500/30 active:translate-y-0 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
              >
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-amber-400 text-slate-950 transition-transform duration-150 group-hover:scale-110">
                  <Pause className="h-6 w-6" />
                </span>
                <span>
                  <span className="block text-lg font-black text-white">Parada em várias ruas</span>
                  <span className="block text-sm font-semibold text-amber-200 group-hover:text-amber-100">Almoço, fim de expediente ou parada técnica</span>
                </span>
              </button>
            </div>
          )}
          {modoLote === 'parada' && (
            <div className="mb-3 rounded-xl border border-amber-400/50 bg-amber-950/40 p-3 text-sm text-amber-100">
              <p className="font-bold">
                Escolha o tipo de parada, toque nas ruas em execução que vão parar (uma por uma) e depois em <strong>Parar</strong>.
                A hora de todos os colaboradores dessas ruas para agora, com o motivo escolhido. Para voltar, use Retomar em cada rua.
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {PARADAS_LOTE.map(t => (
                  <button
                    key={t.motivo}
                    type="button"
                    onClick={() => setMotivoLote(t.motivo)}
                    className={`transition-all duration-150 hover:-translate-y-0.5 hover:shadow-lg active:translate-y-0 active:scale-[0.98] disabled:hover:translate-y-0 disabled:hover:shadow-none rounded-xl border px-4 py-2.5 font-black ${
                      motivoLote === t.motivo ? 'border-amber-300 bg-amber-400 text-slate-950' : 'border-amber-400/40 text-amber-100 hover:bg-amber-500/20'
                    }`}
                  >
                    {t.rotulo}
                  </button>
                ))}
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setRuasMarcadas([])}
                  className="transition-all duration-150 hover:-translate-y-0.5 hover:shadow-lg active:translate-y-0 active:scale-[0.98] disabled:hover:translate-y-0 disabled:hover:shadow-none rounded-lg border border-slate-600 px-4 py-2.5 font-bold text-slate-200 hover:bg-slate-800"
                >
                  Desmarcar
                </button>
                <span className="ml-auto font-black">{ruasMarcadas.length} {ruasMarcadas.length === 1 ? 'rua marcada' : 'ruas marcadas'}</span>
                <button
                  type="button"
                  disabled={ruasMarcadas.length === 0}
                  onClick={() => {
                    const alvos = activeProcessos.filter(p => p.status === 'EM_ANDAMENTO' && ruasMarcadas.includes(normalizarRua(p.rua)));
                    for (const p of alvos) pauseProcesso(p.id, motivoLote);
                    setModoLote(null);
                    setRuasMarcadas([]);
                  }}
                  className="transition-all duration-150 hover:-translate-y-0.5 hover:shadow-lg active:translate-y-0 active:scale-[0.98] disabled:hover:translate-y-0 disabled:hover:shadow-none inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-5 py-2.5 font-black text-slate-950 hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Pause className="w-4 h-4" />
                  {`Parar (${ruasMarcadas.length}) — ${PARADAS_LOTE.find(t => t.motivo === motivoLote)?.rotulo ?? motivoLote}`}
                </button>
                <button
                  type="button"
                  onClick={() => { setModoLote(null); setRuasMarcadas([]); }}
                  className="transition-all duration-150 hover:-translate-y-0.5 hover:shadow-lg active:translate-y-0 active:scale-[0.98] disabled:hover:translate-y-0 disabled:hover:shadow-none rounded-lg border border-slate-600 px-4 py-2.5 font-bold text-slate-200 hover:bg-slate-800"
                >
                  Fechar
                </button>
              </div>
            </div>
          )}
          {modoLote === 'start' && (
            <div className="mb-3 rounded-xl border border-sky-400/50 bg-sky-950/40 p-3 text-sm text-sky-100">
              <p className="font-bold">
                Toque só nas ruas que vão começar agora (uma por uma) e depois em <strong>Dar Start</strong>. As outras ficam como estão. Depois é só abrir o processo e
                cadastrar a equipe com calma: as horas de cada colaborador contam a partir do horário do start.
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setRuasMarcadas([])}
                  className="transition-all duration-150 hover:-translate-y-0.5 hover:shadow-lg active:translate-y-0 active:scale-[0.98] disabled:hover:translate-y-0 disabled:hover:shadow-none rounded-lg border border-slate-600 px-4 py-2.5 font-bold text-slate-200 hover:bg-slate-800"
                >
                  Desmarcar
                </button>
                <span className="ml-auto font-black">{ruasMarcadas.length} {ruasMarcadas.length === 1 ? 'rua marcada' : 'ruas marcadas'}</span>
                <button
                  type="button"
                  disabled={ruasMarcadas.length === 0 || startEnviando}
                  onClick={() => {
                    setStartEnviando(true);
                    ruasStart.iniciar(ruasMarcadas, galpaoProcesso)
                      .then(r => {
                        if (r.ignoradas.length) window.alert(`Estas ruas já estavam iniciadas ou com processo e ficaram como estavam: ${r.ignoradas.join(', ')}`);
                        setModoLote(null);
                        setRuasMarcadas([]);
                      })
                      .catch(e => window.alert(`Não foi possível dar o start: ${e instanceof Error ? e.message : 'falha'}`))
                      .finally(() => setStartEnviando(false));
                  }}
                  className="transition-all duration-150 hover:-translate-y-0.5 hover:shadow-lg active:translate-y-0 active:scale-[0.98] disabled:hover:translate-y-0 disabled:hover:shadow-none inline-flex items-center gap-1.5 rounded-xl bg-sky-500 px-5 py-2.5 font-black text-slate-950 hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Play className="w-4 h-4" />
                  {startEnviando ? 'Iniciando...' : `Dar Start (${ruasMarcadas.length})`}
                </button>
                <button
                  type="button"
                  onClick={() => { setModoLote(null); setRuasMarcadas([]); }}
                  className="transition-all duration-150 hover:-translate-y-0.5 hover:shadow-lg active:translate-y-0 active:scale-[0.98] disabled:hover:translate-y-0 disabled:hover:shadow-none rounded-lg border border-slate-600 px-4 py-2.5 font-bold text-slate-200 hover:bg-slate-800"
                >
                  Fechar
                </button>
              </div>
            </div>
          )}
          {ruasStart.erro && <p className="mb-2 text-sm font-semibold text-amber-300">{ruasStart.erro}</p>}
          <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-3">
            {RUAS_PRODUCAO.map(r => {
              const activeCount = activeOpsByRua[r]?.length ?? 0;
              const procNaRua = activeProcessos.find(p => normalizarRua(p.rua) === r);
              const isSelected = rua === r;
              const pausada = procNaRua?.status === 'PAUSADO';
              const startDaRua = procNaRua ? undefined : startPorRua[r];
              const marcavel = modoLote === 'start' ? !procNaRua && !startDaRua : modoLote === 'parada' ? !!procNaRua && !pausada : false;
              const marcada = marcavel && ruasMarcadas.includes(r);
              return (
                <div key={r} className="flex flex-col gap-1.5">
                  <button
                    type="button"
                    disabled={modoStart && !marcavel}
                    onClick={() => {
                      if (modoStart) {
                        // Modo Start: o toque só marca/desmarca a rua.
                        if (marcavel) setRuasMarcadas(prev => (prev.includes(r) ? prev.filter(x => x !== r) : [...prev, r]));
                        return;
                      }
                      // Rua ocupada: só abre o painel; não troca a rua do novo processo.
                      if (!procNaRua) setRua(r);
                      if (visibleRuaPanel === r) {
                        setVisibleRuaPanel(null);
                        setSelectedProcessId(null);
                      } else {
                        setVisibleRuaPanel(r);
                        setSelectedProcessId(procNaRua ? procNaRua.id : null);
                      }
                      // Rua com processo: mostra a ficha com todos os dados (somente leitura).
                      if (procNaRua) setFichaProcessoId(procNaRua.id);
                    }}
                    className={`transition-all duration-150 hover:-translate-y-0.5 hover:shadow-lg active:translate-y-0 active:scale-[0.98] disabled:hover:translate-y-0 disabled:hover:shadow-none relative min-h-[112px] px-2 py-3 rounded-2xl text-sm font-black flex flex-col items-center justify-center gap-1 disabled:opacity-40 ${
                      marcada && modoLote === 'parada'
                        ? 'border-2 bg-amber-900/60 border-amber-300 text-white ring-2 ring-amber-300/50'
                        : marcada
                        ? 'border-2 bg-sky-900/70 border-sky-300 text-white ring-2 ring-sky-300/50'
                        : startDaRua && !(isSelected && !modoStart)
                        ? 'border-2 border-dashed bg-slate-900 border-sky-400 text-white'
                        : isSelected && !procNaRua && !modoStart
                        ? 'border-2 bg-sky-950/70 border-sky-300 text-white ring-2 ring-sky-300/40'
                        : procNaRua
                        ? `border-2 bg-slate-900 text-white ${pausada ? 'border-amber-300' : 'border-emerald-300'} ${visibleRuaPanel === r ? 'ring-4 ring-white/30' : ''}`
                        : 'border border-slate-700 bg-slate-950/80 text-slate-300 hover:border-slate-400'
                    }`}
                  >
                    {r.includes('/') ? (
                      <span className="text-2xl leading-none tracking-tight">
                        {r.split('/')[0]}
                        <span className="ml-1 align-middle rounded-md bg-white/10 px-1.5 py-0.5 text-sm font-black text-white">/{r.split('/')[1]}</span>
                      </span>
                    ) : (
                      <span className="text-2xl leading-none">{r}</span>
                    )}
                    {procNaRua ? (
                      <>
                        <span className={`mt-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-black uppercase tracking-wide ${pausada ? 'bg-amber-300 text-slate-950' : 'bg-emerald-300 text-slate-950'}`}>
                          {pausada ? '⏸ Pausada' : '● Em execução'}
                        </span>
                        <span className="text-sm font-bold text-slate-100 truncate max-w-full">
                          {procNaRua.numero_processo ? `#${procNaRua.numero_processo}` : 'Falta nº do processo'}{procNaRua.galpao ? ` · ${procNaRua.galpao}` : ''}
                        </span>
                        {procNaRua.cacamba && (
                          <span className="rounded-md bg-amber-300/15 px-2 py-0.5 text-sm font-black text-amber-200 truncate max-w-full">
                            Caçamba {procNaRua.cacamba}
                          </span>
                        )}
                        <span className="text-sm font-bold text-slate-200">{activeCount} {activeCount === 1 ? 'pessoa' : 'pessoas'}</span>
                        {modoLote === 'parada' && marcavel && (
                          <span className={`text-sm ${marcada ? 'font-black text-amber-200' : 'font-semibold text-slate-400'}`}>
                            {marcada ? '☑ Marcada' : '☐ Marcar'}
                          </span>
                        )}
                      </>
                    ) : modoStart && marcavel ? (
                      <span className={`mt-1 text-sm ${marcada ? 'font-black text-sky-200' : 'font-semibold text-slate-400'}`}>
                        {marcada ? '☑ Marcada' : '☐ Marcar'}
                      </span>
                    ) : startDaRua ? (
                      <>
                        <span className="mt-1 whitespace-nowrap rounded-full bg-sky-300 px-2.5 py-0.5 text-xs font-black uppercase tracking-wide text-slate-950">
                          ▶ Start {horaCurta(startDaRua.iniciado_em)}
                        </span>
                        <span className={`text-sm ${isSelected ? 'font-black text-sky-200' : 'font-semibold text-slate-300'}`}>
                          {isSelected ? '✓ Selecionada' : 'Falta abrir o processo'}
                        </span>
                      </>
                    ) : (
                      <span className={`mt-1 text-sm ${isSelected ? 'font-black text-sky-200' : 'font-semibold text-slate-400'}`}>
                        {isSelected ? '✓ Selecionada' : 'Livre'}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!procNaRua) setRua(r);
                      if (procNaRua) setSelectedProcessId(procNaRua.id);
                      setDrawerRua(r);
                    }}
                    className="transition-all duration-150 hover:-translate-y-0.5 hover:shadow-lg active:translate-y-0 active:scale-[0.98] disabled:hover:translate-y-0 disabled:hover:shadow-none rounded-xl border border-slate-600 bg-slate-800 py-2 text-sm font-bold text-white hover:bg-slate-700"
                  >
                    Abrir Rua
                  </button>
                  {startDaRua && ehMaster && !modoStart && (
                    <button
                      type="button"
                      onClick={() => {
                        if (!window.confirm(`Cancelar o start da rua ${r} (${horaCurta(startDaRua.iniciado_em)})?`)) return;
                        ruasStart.cancelar(startDaRua.id).catch(e => window.alert(e instanceof Error ? e.message : 'Falha ao cancelar.'));
                      }}
                      className="rounded-lg py-1 text-sm font-bold text-slate-400 underline hover:text-rose-300"
                    >
                      Cancelar start
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3">
          {numeroRepetido && !procNaRuaForm && (
            <p className="text-xs font-bold text-rose-300">{numeroRepetido}</p>
          )}
          {tentouCriar && temErros(errosForm) && !procNaRuaForm && (
            <p className="text-sm font-bold text-rose-300">
              Preencha todos os campos destacados para abrir o processo.
            </p>
          )}
          {procNaRuaForm ? (
            <div className="px-4 py-2 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-200 text-sm font-bold">
              Rua {rua} já possui Processo #{procNaRuaForm.numero_processo} ativo (travado contra duplicidade)
            </div>
          ) : (
            <button
              type="submit"
              disabled={conferindoNumero}
              className="transition-all duration-150 hover:-translate-y-0.5 hover:shadow-lg active:translate-y-0 active:scale-[0.98] disabled:hover:translate-y-0 disabled:hover:shadow-none inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-black shadow-lg"
            >
              <Plus className="w-4 h-4" />
              <span>
                Abrir Processo na Rua {rua}
                {startPorRua[rua] ? ` (início no start: ${horaCurta(startPorRua[rua].iniciado_em)})` : ''}
              </span>
            </button>
          )}
        </div>
      </form>

      {/* 2. Equipe em Campo (Operadores no Processo) */}
      {selectedProcesso && (
        <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 space-y-4 shadow-xl">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
            <div>
              <h3 className="text-sm font-black text-white flex items-center gap-2">
                <Users className="w-4 h-4 text-emerald-400" />
                <span>
                  Equipe em Campo — Processo #{selectedProcesso.numero_processo} (Galpão{' '}
                  {selectedProcesso.galpao ?? 'não informado'} • Rua {selectedProcesso.rua} • {selectedProcesso.cliente_id})
                </span>
              </h3>
              {!selectedProcesso.galpao && selectedProcesso.status !== 'FINALIZADO' && (
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-sm font-bold text-amber-300">
                  <span>Processo sem galpão — escolha:</span>
                  {GALPOES.map(g => (
                    <button key={g} type="button" onClick={() => definirGalpao(selectedProcesso.id, g)}
                      className="transition-all duration-150 hover:-translate-y-0.5 hover:shadow-lg active:translate-y-0 active:scale-[0.98] disabled:hover:translate-y-0 disabled:hover:shadow-none rounded-xl border border-amber-400/50 bg-amber-500/10 px-3.5 py-2 text-amber-100 hover:bg-amber-500/25">
                      {g}
                    </button>
                  ))}
                </div>
              )}
              <p className="text-sm text-slate-400 mt-0.5">
                Caçamba {selectedProcesso.cacamba} • {selectedProcesso.material} •{' '}
                {selectedProcesso.peso_kg} kg
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <FinalizarRuaButton
                processo={selectedProcesso}
                alocacoes={processAlocacoes}
                galpao={galpao}
                master={ehMaster}
                onConfirm={(pesoKg, fimIso) => {
                  finalizeProcesso(selectedProcesso.id, pesoKg, fimIso);
                  setVisibleRuaPanel(null);
                  setSelectedProcessId(null);
                }}
              />
              <button
                type="button"
                onClick={() => {
                  const rep = finalizeProcesso(selectedProcesso.id);
                  if (rep) setClosingReport(rep);
                }}
                className="transition-all duration-150 hover:-translate-y-0.5 hover:shadow-lg active:translate-y-0 active:scale-[0.98] disabled:hover:translate-y-0 disabled:hover:shadow-none inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-black"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Finalizar Processo & Gerar Rateio HH/kg</span>
              </button>
            </div>
          </div>

          {startPorProcesso[selectedProcesso.id] && selectedProcesso.status !== 'FINALIZADO' && (
            <label className="flex flex-wrap items-center gap-2 rounded-xl border border-sky-400/40 bg-sky-950/30 px-3 py-2 text-sm font-semibold text-sky-100">
              <input
                type="checkbox"
                checked={contarDesdeStart}
                onChange={e => setContarDesdeStart(e.target.checked)}
                className="h-4 w-4 accent-sky-400"
              />
              <span>
                Rua com Start às <strong>{horaCurta(startPorProcesso[selectedProcesso.id])}</strong>: quem for cadastrado agora
                conta horas desde o start (desmarque se a pessoa chegou depois).
              </span>
            </label>
          )}

          {/* Add N Operators */}
          <div className="flex flex-wrap items-center gap-2">
            <FuncaoSelect value={novaFuncao} onChange={setNovaFuncao} />
            <input
              type="text"
              value={novoOperador}
              onChange={e => setNovoOperador(e.target.value)}
              placeholder="Nome do operador..."
              list={LISTA_COLABORADORES_ID}
              autoComplete="off"
              className="flex-1 min-w-[200px] px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-emerald-400"
            />
            <input
              type="number"
              value={almocoMin || ''}
              onChange={e => setAlmocoMin(Number(e.target.value) || 0)}
              placeholder="Almoço (min)"
              title="Desconto de almoço (min)"
              className="w-28 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-emerald-400"
            />
            <button
              type="button"
              onClick={handleAddOperator}
              className="transition-all duration-150 hover:-translate-y-0.5 hover:shadow-lg active:translate-y-0 active:scale-[0.98] disabled:hover:translate-y-0 disabled:hover:shadow-none inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold"
            >
              <UserPlus className="w-4 h-4" />
              <span>+ Adicionar Operador</span>
            </button>
          </div>

          {/* Operator Sessions List */}
          <div className="space-y-2">
            {processAlocacoes.length === 0 ? (
              <p className="text-sm text-slate-400 py-4 text-center">
                Nenhum operador alocado neste processo ainda. Adicione acima.
              </p>
            ) : (
              processAlocacoes.map(aloc => {
                const netMin = calcSessionNetMinutes(aloc);
                return (
                  <div
                    key={aloc.id}
                    className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-black text-white">{aloc.operador_nome}</span>
                        <span
                          className={`text-xs px-2 py-0.5 rounded-full font-bold ${
                            aloc.status === 'ATIVO'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : aloc.status === 'TRANSFERIDO'
                              ? 'bg-amber-500/20 text-amber-300'
                              : 'bg-slate-800 text-slate-300'
                          }`}
                        >
                          {aloc.status}
                        </span>
                        <span className="text-sm font-bold text-emerald-400">
                          {formatMinutesToHHMM(netMin)}
                        </span>
                      </div>
                      <div className="text-sm text-slate-400 mt-1 flex flex-wrap gap-3">
                        <span>
                          Início: {new Date(aloc.data_hora_inicio).toLocaleTimeString('pt-BR')}
                        </span>
                        {aloc.data_hora_fim && (
                          <span>
                            Fim: {new Date(aloc.data_hora_fim).toLocaleTimeString('pt-BR')}
                          </span>
                        )}
                        <span>Almoço: {aloc.desconto_almoco_min}m</span>
                        {aloc.motivo_parada && (
                          <span className="text-amber-300">Motivo: {aloc.motivo_parada}</span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {aloc.status === 'ATIVO' ? (
                        stoppingAlocId === aloc.id ? (
                          <div className="flex items-center gap-1.5">
                            <select
                              value={motivoSelecionado}
                              onChange={e => setMotivoSelecionado(e.target.value)}
                              className="px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white"
                            >
                              {MOTIVOS_PARADA.map(m => (
                                <option key={m} value={m}>
                                  {m}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() => {
                                stopOperatorSession(aloc.id, motivoSelecionado, 'PAUSADO');
                                setStoppingAlocId(null);
                              }}
                              className="transition-all duration-150 hover:-translate-y-0.5 hover:shadow-lg active:translate-y-0 active:scale-[0.98] disabled:hover:translate-y-0 disabled:hover:shadow-none px-3.5 py-2 rounded-xl bg-amber-500 text-slate-950 text-sm font-bold hover:bg-amber-400"
                            >
                              Confirmar
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setStoppingAlocId(aloc.id)}
                            className="transition-all duration-150 hover:-translate-y-0.5 hover:shadow-lg active:translate-y-0 active:scale-[0.98] disabled:hover:translate-y-0 disabled:hover:shadow-none inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-300 text-sm font-bold hover:bg-amber-500/35 hover:text-amber-100"
                          >
                            <Pause className="w-4 h-4" />
                            <span>Pausar / Parar Hora</span>
                          </button>
                        )
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            addOperatorToProcess(
                              selectedProcesso.id,
                              selectedProcesso.rua,
                              aloc.operador_nome,
                              0,
                              true
                            )
                          }
                          className="transition-all duration-150 hover:-translate-y-0.5 hover:shadow-lg active:translate-y-0 active:scale-[0.98] disabled:hover:translate-y-0 disabled:hover:shadow-none inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-sm font-bold hover:bg-emerald-500/35 hover:text-emerald-100"
                        >
                          <Play className="w-4 h-4" />
                          <span>Retomar / Reentrar</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          const min = prompt(
                            'Desconto de almoço (minutos):',
                            String(aloc.desconto_almoco_min)
                          );
                          if (min !== null) {
                            if (!ehMaster) {
                              pedirCorrecaoAoMaster(aloc.processo_id, { sessoes: [{ id: aloc.id, patch: { desconto_almoco_min: Number(min) || 0 } }] },
                                `Almoço de ${aloc.operador_nome}: ${aloc.desconto_almoco_min} → ${Number(min) || 0} min`);
                              return;
                            }
                            updateSessionManual(aloc.id, {
                              desconto_almoco_min: Number(min) || 0,
                            });
                          }
                        }}
                        className="transition-all duration-150 hover:-translate-y-0.5 hover:shadow-lg active:translate-y-0 active:scale-[0.98] disabled:hover:translate-y-0 disabled:hover:shadow-none px-3.5 py-2 rounded-xl bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white text-sm font-bold"
                      >
                        Editar Almoço
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {modais}
    </div>
  );
};
