/**
 * <HistoricoRuasFinalizadas /> — histórico oficial de ruas finalizadas.
 * Lê o banco central (GET /api/operations): o mesmo em todos os aparelhos e
 * já com as correções feitas pelo Master.
 *
 * Uma lista só: antes havia também a "Correção de processos" repetindo os
 * mesmos processos. Agora, ao clicar num processo, abre tudo dele (dados,
 * equipe, entradas e saídas por dia) e, para o Master, o editor de correção.
 * O Master também vê processos ainda abertos e pode excluir em lote.
 */
import { limitarSnapshot } from '../../lib/jornada';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronUp, Clock, Download, Gauge, Loader2, MapPin, Pencil, RefreshCw, Scale, Search, Timer, Trash2 } from 'lucide-react';
import { api } from '../../api/client';
import type { AlocacaoOperador, ProcessoCacamba } from '../../services/sessionAllocationEngine';
import { GALPOES } from '../funcoes/funcoesOperacionais';
import { formatarMinutos } from '../finalizar-rua/fechamentoRuaEngine';
import { comecouAntes, historicoParaCSV, montarHistorico } from './historicoRuasEngine';
import { DetalheProcessoAvancado } from '../detalhe-processo/DetalheProcessoAvancado';
import { EditorProcesso, type ProcessoAdmin } from '../correcao-processos/CorrecaoProcessosMaster';
import { CentroProcessoFinalizado } from './CentroProcessoFinalizado';
import { normalizarRua } from '../ruas/ruas';

export interface Snapshot { processos: ProcessoCacamba[]; alocacoes: AlocacaoOperador[] }

const hojeISO = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
const diasAtras = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  const p = (x: number) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
const campo = 'rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white outline-none focus:border-emerald-400';

/** Monta o formato do editor do Master a partir do banco central (mesmos ids de sessão). */
const paraAdmin = (p: ProcessoCacamba, alocacoes: AlocacaoOperador[]): ProcessoAdmin => ({
  id: p.id,
  numero_processo: p.numero_processo,
  cacamba: p.cacamba,
  cliente_id: p.cliente_id,
  material: p.material,
  peso_kg: p.peso_kg,
  rua: p.rua,
  molhado: p.molhado,
  galpao: p.galpao ?? null,
  status: p.status,
  criado_em: p.criado_em,
  finalizado_em: p.finalizado_em ?? null,
  sessoes: alocacoes
    .filter(a => a.processo_id === p.id)
    .sort((a, b) => new Date(a.data_hora_inicio).getTime() - new Date(b.data_hora_inicio).getTime())
    .map(a => ({
      id: a.id,
      colaborador: a.operador_nome,
      inicio: a.data_hora_inicio,
      fim: a.data_hora_fim ?? null,
      desconto_almoco_min: a.desconto_almoco_min || 0,
      status: a.status,
      motivo: a.motivo_parada ?? null,
    })),
});

const rotuloSituacao = (status: string) =>
  status === 'FINALIZADO' ? 'Finalizado' : status === 'PAUSADO' ? 'Pausado' : 'Em execução';

/**
 * somenteIds / excluirIds: separa Rua e Manual na aba Ruas Finalizadas (cada um no seu tópico,
 * sem misturar — pedido do Renan, dez/2026). Monte e Umidade têm lista própria.
 */
export const HistoricoRuasFinalizadas: React.FC<{
  isMaster?: boolean;
  somenteIds?: Set<string> | null;
  excluirIds?: Set<string> | null;
  titulo?: string;
}> = ({ isMaster = false, somenteIds, excluirIds, titulo = 'Ruas finalizadas' }) => {
  const [dados, setDados] = useState<Snapshot | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [galpao, setGalpao] = useState('');
  const [de, setDe] = useState(diasAtras(6));
  const [ate, setAte] = useState(hojeISO());
  const [busca, setBusca] = useState('');
  const [situacao, setSituacao] = useState<Situacao>('FINALIZADO');

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      setDados(limitarSnapshot(await api.get<Snapshot>('/operations')));
      setErro(null);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Falha ao ler o banco central.');
    }
    setCarregando(false);
  }, []);

  useEffect(() => { carregar(); }, [carregar]);

  const dadosFiltrados = useMemo<Snapshot | null>(() => {
    if (!dados || (!somenteIds && !excluirIds)) return dados;
    const ok = (id: string) => (!somenteIds || somenteIds.has(id)) && !excluirIds?.has(id);
    return { processos: dados.processos.filter(p => ok(p.id)), alocacoes: dados.alocacoes.filter(a => ok(a.processo_id)) };
  }, [dados, somenteIds, excluirIds]);

  return (
    <section className="space-y-4 rounded-2xl border border-emerald-500/25 bg-slate-950/90 p-4 text-white shadow-xl sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-black">
            <CheckCircle2 className="h-5 w-5 text-emerald-400" /> {titulo}
          </h2>
          <p className="text-xs text-slate-400">Histórico oficial do banco central — igual em todos os aparelhos e já com as correções do Master.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={carregar} className="rounded-lg border border-slate-700 p-2 text-slate-300 hover:bg-slate-800" title="Atualizar">
            <RefreshCw className={`h-4 w-4 ${carregando ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Filtros */}
      <div className="flex flex-wrap items-end gap-2">
        {isMaster && (
          <label className="text-xs font-bold uppercase text-slate-400">Situação
            <select className={`${campo} mt-1 block`} value={situacao} onChange={e => setSituacao(e.target.value as typeof situacao)}>
              <option value="FINALIZADO">Finalizados</option>
              <option value="ABERTO">Em execução / pausados</option>
              <option value="TODOS">Todos</option>
            </select>
          </label>
        )}
        <label className="text-xs font-bold uppercase text-slate-400">Galpão
          <select className={`${campo} mt-1 block`} value={galpao} onChange={e => setGalpao(e.target.value)}>
            <option value="">Todos</option>
            {GALPOES.map(g => <option key={g}>{g}</option>)}
          </select>
        </label>
        <label className="text-xs font-bold uppercase text-slate-400">De
          <input type="date" className={`${campo} mt-1 block`} value={de} max={ate || undefined} onChange={e => setDe(e.target.value)} />
        </label>
        <label className="text-xs font-bold uppercase text-slate-400">Até
          <input type="date" className={`${campo} mt-1 block`} value={ate} min={de || undefined} onChange={e => setAte(e.target.value)} />
        </label>
        <div className="flex gap-1">
          {[['Hoje', 0], ['7 dias', 6], ['30 dias', 29]].map(([r, n]) => (
            <button key={r} type="button" onClick={() => { setDe(diasAtras(n as number)); setAte(hojeISO()); }}
              className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs font-bold text-slate-300 hover:bg-slate-800">
              {r}
            </button>
          ))}
          <button type="button" onClick={() => { setDe(''); setAte(''); }} title="Mostrar todas as datas"
            className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs font-bold text-slate-300 hover:bg-slate-800">
            Tudo
          </button>
        </div>
        <label className="min-w-[220px] flex-1 text-xs font-bold uppercase text-slate-400">Buscar
          <div className="relative mt-1">
            <Search className="absolute left-2 top-2 h-3.5 w-3.5 text-slate-500" />
            <input className={`${campo} w-full pl-7`} value={busca} onChange={e => setBusca(e.target.value)}
              placeholder="Processo, caçamba, cliente, rua ou colaborador" />
          </div>
        </label>
      </div>

      {erro && <p className="rounded-lg bg-rose-500/10 p-2 text-xs text-rose-300">{erro}</p>}

      <ListaProcessos dados={dadosFiltrados} todos={dados} recarregar={carregar} isMaster={isMaster}
        filtros={{ galpao, de, ate, busca, situacao: isMaster ? situacao : 'FINALIZADO' }} />
    </section>
  );
};

export type Situacao = 'FINALIZADO' | 'ABERTO' | 'TODOS';
export interface FiltrosProcessos { galpao: string; de: string; ate: string; busca: string; situacao: Situacao }

/**
 * <ListaProcessos /> — a lista de processos com resumo, exportar, detalhe completo
 * ao clicar e, para o Master, correção e exclusão em lote. Usada em Ruas
 * Finalizadas e no quadro "Processos e colaboradores" do BI Executivo.
 */
export const ListaProcessos: React.FC<{
  dados: Snapshot | null;
  recarregar: () => Promise<void> | void;
  isMaster: boolean;
  filtros: FiltrosProcessos;
  /** Detalhe do processo com as entradas/saídas por dia recolhidas (abre num botão). */
  compacto?: boolean;
  /** Banco inteiro (quando `dados` vem filtrado): as ruas ocupadas contam todos os processos. */
  todos?: Snapshot | null;
  /** Sem os indicadores do topo (o BI já mostra na visão geral, logo acima). */
  semIndicadores?: boolean;
}> = ({ dados, recarregar: carregar, isMaster, filtros: { galpao, de, ate, busca, situacao }, compacto = false, todos, semIndicadores = false }) => {
  const [aberto, setAberto] = useState<string | null>(null);
  const [corrigindo, setCorrigindo] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  // Exclusão em lote (somente Master).
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const [confirmando, setConfirmando] = useState(false);
  const [motivoLote, setMotivoLote] = useState('');
  const [palavra, setPalavra] = useState('');
  const [excluindo, setExcluindo] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);

  const historico = useMemo(
    () => (dados ? montarHistorico(dados.processos, dados.alocacoes, { galpao, de, ate, busca, situacao }) : null),
    [dados, galpao, de, ate, busca, situacao]
  );
  const visiveis = useMemo(() => historico?.itens.map(i => i.processo.id) ?? [], [historico]);
  // Filtro mudou: mantém selecionado só o que continua na lista.
  useEffect(() => { setSelecionados(prev => new Set(visiveis.filter(id => prev.has(id)))); }, [visiveis]);
  const todosMarcados = visiveis.length > 0 && visiveis.every(id => selecionados.has(id));
  const alternar = (id: string) => setSelecionados(prev => {
    const n = new Set(prev);
    if (n.has(id)) n.delete(id); else n.add(id);
    return n;
  });
  const alternarTodos = () => setSelecionados(todosMarcados ? new Set() : new Set(visiveis));
  const excluirLote = async () => {
    setExcluindo(true);
    setErro(null);
    try {
      const r = await api.post<{ excluidos: number }>('/processos-admin/excluir-lote', { ids: [...selecionados], motivo: motivoLote.trim() });
      setAviso(`${r.excluidos} processo(s) excluído(s), com as sessões e fotos.`);
      setSelecionados(new Set());
      setConfirmando(false);
      setMotivoLote('');
      setPalavra('');
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Falha ao excluir.');
    }
    setExcluindo(false);
  };
  const abrir = (id: string) => { setAberto(a => (a === id ? null : id)); setCorrigindo(null); };
  /** Ruas com processo aberto (não dá para mover um processo para uma delas). */
  const ruasOcupadas = useMemo(
    () => ((todos ?? dados)?.processos ?? []).filter(p => p.status !== 'FINALIZADO').map(p => ({ id: p.id, rua: normalizarRua(p.rua) })),
    [dados, todos]
  );
  /** Processo aberto na tela do Centro de Operação (igual à da rua, com todos os botões). */
  const [centro, setCentro] = useState<string | null>(null);
  const processoCentro = centro ? dados?.processos.find(x => x.id === centro) ?? null : null;

  const colunas = isMaster ? 12 : 11;

  const exportar = () => {
    if (!historico) return;
    const blob = new Blob([historicoParaCSV(historico.itens)], { type: 'text/csv;charset=utf-8' });
    const a = Object.assign(document.createElement('a'), {
      href: URL.createObjectURL(blob),
      download: `processos_${de || 'inicio'}_a_${ate || 'hoje'}.csv`,
    });
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="space-y-4">
      {erro && <p className="rounded-lg bg-rose-500/10 p-2 text-xs text-rose-300">{erro}</p>}
      {aviso && <p className="rounded-lg bg-emerald-500/10 p-2 text-xs text-emerald-300">{aviso}</p>}
      {!dados && <p className="text-xs text-slate-400">Carregando...</p>}
      {historico && (
        <>
          <div className="flex justify-end">
            <button type="button" disabled={historico.itens.length === 0} onClick={exportar}
              className="inline-flex items-center gap-1.5 rounded-lg bg-green-500 px-3 py-2 text-xs font-black text-slate-950 hover:bg-green-400 disabled:opacity-40">
              <Download className="h-4 w-4" /> Exportar processos para Excel
            </button>
          </div>
          {!semIndicadores && <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <Kpi icone={CheckCircle2} rotulo="Ruas finalizadas" valor={String(historico.resumo.ruas)} />
            <Kpi icone={Scale} rotulo="Total kg" valor={historico.resumo.totalKg.toLocaleString('pt-BR')} />
            <Kpi icone={Timer} rotulo="Total HH" valor={formatarMinutos(historico.resumo.totalMinutosHH)} />
            <Kpi icone={Gauge} rotulo="Kg por HH" valor={historico.resumo.kgPorHH.toLocaleString('pt-BR')} />
            <Kpi icone={Clock} rotulo="Tempo médio de rua" valor={formatarMinutos(historico.resumo.duracaoMediaMin)} />
          </div>}

          {!semIndicadores && historico.resumo.abertos > 0 && (
            <p className="text-xs text-amber-300">
              {historico.resumo.abertos} processo(s) ainda aberto(s) na lista. Os números acima contam só as ruas finalizadas.
            </p>
          )}


          {isMaster && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/60 px-3 py-2 text-xs">
              <span className="font-bold text-slate-300">Master:</span>
              <span className="text-slate-400">clique no nº do processo para ver tudo e corrigir.</span>
              <span className="text-slate-400">{selecionados.size} selecionado(s)</span>
              {selecionados.size > 0 && (
                <>
                  <button type="button" onClick={() => setSelecionados(new Set())} className="rounded-lg border border-slate-700 px-2.5 py-1 font-bold hover:bg-slate-800">
                    Limpar seleção
                  </button>
                  <button type="button" onClick={() => { setConfirmando(true); setAviso(null); }}
                    className="ml-auto inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 font-black hover:bg-rose-500">
                    <Trash2 className="h-3.5 w-3.5" /> Excluir selecionados ({selecionados.size})
                  </button>
                </>
              )}
            </div>
          )}

          {isMaster && confirmando && (
            <div className="space-y-2 rounded-xl border border-rose-500/50 bg-rose-950/40 p-3 text-xs">
              <p className="font-black text-rose-200">
                Excluir {selecionados.size} processo(s) com todas as sessões de colaboradores e fotos? Não dá para desfazer.
              </p>
              <div className="grid gap-2 sm:grid-cols-[1fr_200px_auto_auto]">
                <input className={campo} value={motivoLote} onChange={e => setMotivoLote(e.target.value)} placeholder="Motivo (ex.: limpeza dos testes antes do piloto)" />
                <input className={campo} value={palavra} onChange={e => setPalavra(e.target.value)} placeholder="Digite EXCLUIR" />
                <button type="button" disabled={excluindo || palavra.trim().toUpperCase() !== 'EXCLUIR' || motivoLote.trim().length < 5}
                  onClick={excluirLote}
                  className="inline-flex items-center justify-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 font-black hover:bg-rose-500 disabled:opacity-40">
                  {excluindo ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />} Confirmar exclusão
                </button>
                <button type="button" onClick={() => setConfirmando(false)} className="rounded-lg border border-slate-700 px-3 py-1.5 font-bold hover:bg-slate-800">
                  Cancelar
                </button>
              </div>
            </div>
          )}

          <div className="overflow-x-auto rounded-xl border border-slate-800">
            <table className="w-full min-w-[900px] text-xs">
              <thead className="bg-slate-900 text-xs uppercase tracking-wide text-slate-400">
                <tr>
                  {isMaster && (
                    <th className="w-8 px-3 py-2">
                      <input type="checkbox" className="h-4 w-4 accent-rose-500" checked={todosMarcados} onChange={alternarTodos} disabled={!visiveis.length} aria-label="Selecionar tudo" />
                    </th>
                  )}
                  <th className="px-3 py-2 text-left">Finalizado em</th>
                  <th className="px-3 py-2 text-left">Rua</th>
                  <th className="px-3 py-2 text-left">Processo</th>
                  <th className="px-3 py-2 text-left">Cliente</th>
                  <th className="px-3 py-2 text-left">Material</th>
                  <th className="px-3 py-2 text-right">Peso (kg)</th>
                  <th className="px-3 py-2 text-right">Pessoas</th>
                  <th className="px-3 py-2 text-right">Total HH</th>
                  <th className="px-3 py-2 text-right">Kg/HH</th>
                  <th className="px-3 py-2 text-right">Tempo de rua</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {historico.itens.length === 0 && (
                  <tr><td colSpan={colunas} className="px-3 py-6 text-center text-slate-500">Nenhum processo nesse filtro.</td></tr>
                )}
                {historico.itens.map(i => {
                  const p = i.processo;
                  const exp = aberto === p.id;
                  const fechado = p.status === 'FINALIZADO' && !!p.finalizado_em;
                  return (
                    <React.Fragment key={p.id}>
                      <tr className={`border-t border-slate-800/70 hover:bg-slate-900/50 ${selecionados.has(p.id) ? 'bg-rose-500/10' : ''}`}>
                        {isMaster && (
                          <td className="px-3 py-2">
                            <input type="checkbox" className="h-4 w-4 accent-rose-500" checked={selecionados.has(p.id)} onChange={() => alternar(p.id)} aria-label={`Selecionar processo ${p.numero_processo}`} />
                          </td>
                        )}
                        <td className="px-3 py-2">
                          {fechado
                            ? new Date(p.finalizado_em!).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
                            : <span className="rounded-md bg-amber-500/15 px-1.5 py-0.5 text-xs font-bold text-amber-300">{rotuloSituacao(p.status)}</span>}
                          {(() => { const c = comecouAntes(p, Date.now(), dados?.alocacoes ?? []); return c ? (
                            <div className="mt-0.5 text-xs font-bold text-sky-300" title="Processo que passou de um dia para outro">começou {c.split('-').reverse().slice(0, 2).join('/')}</div>
                          ) : null; })()}
                        </td>
                        <td className="px-3 py-2 font-black">{p.rua}<span className="ml-1 text-xs font-normal text-slate-500">{p.galpao ?? 'G2'}</span></td>
                        <td className="px-3 py-2">
                          <button type="button" onClick={() => setCentro(p.id)} title="Abrir no Centro de Operação (ver, corrigir e excluir)"
                            className="inline-flex items-center gap-1 font-bold text-sky-300 underline decoration-dotted underline-offset-2 hover:text-sky-200">
                            #{p.numero_processo}
                            <MapPin className="h-3.5 w-3.5" />
                          </button>
                          <span className="ml-1 font-normal text-slate-500">cç {p.cacamba}</span>
                        </td>
                        <td className="px-3 py-2">{p.cliente_id}</td>
                        <td className="px-3 py-2">{p.material} • {p.molhado ? 'Molhado' : 'Seco'}</td>
                        <td className="px-3 py-2 text-right">{p.peso_kg.toLocaleString('pt-BR')}</td>
                        <td className="px-3 py-2 text-right">{i.colaboradores.length}</td>
                        <td className="px-3 py-2 text-right font-mono text-emerald-300">{formatarMinutos(i.totalMinutosHH)}</td>
                        <td className="px-3 py-2 text-right">{i.kgPorHH.toLocaleString('pt-BR')}</td>
                        <td className="px-3 py-2 text-right font-mono">{formatarMinutos(i.duracaoMin)}</td>
                        <td className="px-3 py-2 text-right">
                          <button type="button" onClick={() => abrir(p.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2 py-1 text-xs font-bold hover:bg-slate-800">
                            Ver tudo {exp ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                          </button>
                        </td>
                      </tr>
                      {exp && (
                        <tr>
                          <td colSpan={colunas} className="space-y-3 bg-slate-900/60 px-6 py-3">
                            <DetalheProcessoAvancado
                              processo={p}
                              producaoKg={Object.fromEntries(i.colaboradores.map(c => [c.chave, c.producaoKg]))}
                              alocacoes={(dados?.alocacoes ?? []).filter(a => a.processo_id === p.id)}
                              entradasRecolhidas={compacto}
                            />
                            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-emerald-500/30 bg-slate-950/70 p-3">
                              <button type="button" onClick={() => setCentro(p.id)}
                                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-black hover:bg-emerald-500">
                                <MapPin className="h-4 w-4" /> Abrir no Centro de Operação
                              </button>
                              <span className="text-xs text-slate-400">
                                Mesma tela da rua: foto, almoço, peso, colaboradores, corrigir e excluir o processo.
                                {!isMaster && ' As mudanças vão para o Master aprovar.'}
                              </span>
                            </div>
                            {isMaster && (
                              <div className="rounded-xl border border-rose-500/30 bg-slate-950/70 p-3">
                                <button type="button" onClick={() => setCorrigindo(c => (c === p.id ? null : p.id))}
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-bold hover:bg-slate-800">
                                  <Pencil className="h-3.5 w-3.5" /> Corrigir dados deste processo (somente Master)
                                  {corrigindo === p.id ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                                </button>
                                {corrigindo === p.id && dados && (
                                  <div className="mt-3">
                                    <p className="mb-3 text-xs text-slate-400">
                                      Corrija rua, nº do processo, caçamba, peso, cliente, horários e colaboradores. Toda alteração exige motivo e fica registrada na auditoria.
                                    </p>
                                    <EditorProcesso
                                      key={p.id}
                                      processo={paraAdmin(p, dados.alocacoes)}
                                      onSalvo={carregar}
                                      onExcluido={() => { setAberto(null); setCorrigindo(null); carregar(); }}
                                    />
                                  </div>
                                )}
                              </div>
                            )}
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
      {processoCentro && dados && (
        <CentroProcessoFinalizado
          key={processoCentro.id}
          processo={processoCentro}
          alocacoes={dados.alocacoes.filter(a => a.processo_id === processoCentro.id)}
          isMaster={isMaster}
          ruasOcupadas={ruasOcupadas.filter(r => r.id !== processoCentro.id).map(r => r.rua)}
          onFechar={() => setCentro(null)}
          recarregar={carregar}
        />
      )}
    </div>
  );
};


const Kpi: React.FC<{ icone: React.ElementType; rotulo: string; valor: string }> = ({ icone: Icone, rotulo, valor }) => (
  <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
    <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-400"><Icone className="h-3.5 w-3.5" /> {rotulo}</div>
    <div className="mt-1 text-lg font-black tabular-nums">{valor}</div>
  </div>
);
