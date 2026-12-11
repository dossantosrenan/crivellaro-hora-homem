/**
 * <QuadroProcessosColaboradores /> — primeiro quadro do BI Executivo.
 *
 * UM filtro só para a tela inteira. O nº do processo é o ID: digitou, aparece
 * o processo (de qualquer data) e, ao clicar, tudo dele — caçamba, material,
 * peso, quem trabalhou, função e horas de cada um e, para o Master, a correção.
 * "Mais filtros" abre as outras perguntas (colaborador, cliente, caçamba, rua...).
 *
 * Indicadores, colaboradores e gráficos não somem: ficam em "Ver análises",
 * que usa exatamente o mesmo filtro (não tem filtro próprio).
 */
import { limitarSnapshot } from '../../lib/jornada';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BarChart3, CalendarDays, ChevronDown, ChevronUp, ClipboardList, Hash, ListChecks, RefreshCw, SlidersHorizontal, Users, X } from 'lucide-react';
import { api } from '../../api/client';
import { leituraPeriodica, lerOperacoes } from '../../lib/leituraOperacoes';
import { GALPOES, funcaoDoNome } from '../funcoes/funcoesOperacionais';
import { normalizarRua } from '../ruas/ruas';
import { ListaProcessos, type Situacao, type Snapshot } from '../historico-ruas/HistoricoRuasFinalizadas';
import { ListaColaboradores } from '../hh-colaborador/RelatorioHHColaboradores';
import { nomeBase as nomeBaseColaborador } from '../hh-colaborador/hhColaboradorEngine';
import { FiltrosAvancados, filtrosIniciais, PainelBIAvancado, type Filtros } from '../bi-avancado/PainelBIAvancado';
import { useColaboradoresCadastrados } from '../colaboradores/ColaboradoresSugestoes';
import { diaDoProcesso, montarHistorico } from '../historico-ruas/historicoRuasEngine';
import { VisaoGeralProcessos } from '../bi-executivo/VisaoGeralProcessos';
import { CLS_ESCOLHIDO } from '../bi-executivo/GraficosVisaoGeral';
import type { DimensaoHH } from '../bi-executivo/visaoGeralEngine';
import { MAQUINAS } from '../bi-avancado/biAvancadoEngine';

const campo = 'rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white outline-none focus:border-emerald-400';
const dataISO = (diasAtras: number) => {
  const d = new Date();
  d.setDate(d.getDate() - diasAtras);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
const SEMPRE = '2000-01-01';
const situacaoDe = (s: Filtros['status']): Situacao => (s === 'FINALIZADO' ? 'FINALIZADO' : s === 'EM_ANDAMENTO' ? 'ABERTO' : 'TODOS');
const sem = (v: string) => v.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** Só os processos destes IDs (BI Executivo → Manual). Sem a lista, mostra tudo (Ruas). */
export function apenasProcessos<T extends Snapshot>(d: T | null, ids?: Set<string> | null): T | null {
  if (!d || !ids) return d;
  return { ...d, processos: d.processos.filter(p => ids.has(p.id)), alocacoes: d.alocacoes.filter(a => ids.has(a.processo_id)) };
}

export const QuadroProcessosColaboradores: React.FC<{
  isMaster: boolean;
  /** Só estes processos (ex.: lançados à mão). */
  somenteIds?: Set<string> | null;
  titulo?: string;
}> = ({ isMaster, somenteIds, titulo = 'Processos' }) => {
  const [dadosTodos, setDados] = useState<Snapshot | null>(null);
  const dados = useMemo(() => apenasProcessos(dadosTodos, somenteIds), [dadosTodos, somenteIds]);
  const [erro, setErro] = useState<string | null>(null);
  const [agora, setAgora] = useState(Date.now());
  const [f, setF] = useState<Filtros>(filtrosIniciais);
  const [maisFiltros, setMaisFiltros] = useState(false);
  const [analise, setAnalise] = useState(false);
  const [entradas, setEntradas] = useState(false);
  // Lista de processos: só aparece quando pedida (clique num dia, num gráfico, no nº do processo ou no botão).
  const [verProcessos, setVerProcessos] = useState(false);
  const refLista = useRef<HTMLDivElement>(null);
  const cadastro = useColaboradoresCadastrados();

  const aplicar = (d: Snapshot) => { setDados(d); setAgora(Date.now()); setErro(null); };
  const falhar = (e: unknown) => setErro(e instanceof Error ? e.message : 'Falha ao ler o banco central.');
  // Leitura periódica compartilhada com os outros quadros do BI.
  const ler = useCallback(async () => { try { aplicar(await lerOperacoes<Snapshot>()); } catch (e) { falhar(e); } }, []);
  // Depois de uma correção do Master: lê direto do banco, sem reaproveitar leitura antiga.
  const recarregar = useCallback(async () => { try { aplicar(limitarSnapshot(await api.get<Snapshot>('/operations'))); } catch (e) { falhar(e); } }, []);
  useEffect(() => leituraPeriodica(ler, 30000), [ler]);

  const set = <K extends keyof Filtros>(k: K, v: Filtros[K]) => setF(x => ({ ...x, [k]: v }));
  // Com o nº do processo (ID), a busca vale para qualquer data.
  const porID = f.processo.trim() !== '';
  const de = porID ? '' : f.de;
  const ate = porID ? '' : f.ate;
  /** Mesmo filtro, no formato das análises (que precisam de um período). */
  const fAnalise: Filtros = { ...f, de: de || SEMPRE, ate: ate || dataISO(0) };
  const setFAnalise: React.Dispatch<React.SetStateAction<Filtros>> = upd =>
    setF(x => { const n = typeof upd === 'function' ? upd({ ...x, de: de || SEMPRE, ate: ate || dataISO(0) }) : upd; return { ...n, de: x.de, ate: x.ate }; });

  /** Processos que passam nos filtros que a lista não aplica sozinha. */
  const dadosFiltrados = useMemo<Snapshot | null>(() => {
    if (!dados) return null;
    const id = sem(f.processo.replace(/^#/, ''));
    const cac = sem(f.cacamba);
    const colab = sem(f.colaborador);
    const funcaoMaq = MAQUINAS.find(m => m.id === f.maquina)?.funcao;
    const funcao = f.funcao || funcaoMaq || '';
    const sessoesDe = new Map<string, Snapshot['alocacoes']>();
    for (const a of dados.alocacoes) sessoesDe.set(a.processo_id, [...(sessoesDe.get(a.processo_id) ?? []), a]);
    const processos = dados.processos.filter(p => {
      const ses = sessoesDe.get(p.id) ?? [];
      return (!id || sem(String(p.numero_processo ?? '')).includes(id))
        && (!cac || sem(String(p.cacamba ?? '')).includes(cac))
        && (!f.cliente || p.cliente_id === f.cliente)
        && (!f.material || p.material === f.material)
        && (!f.rua || normalizarRua(p.rua) === normalizarRua(f.rua))
        && (!colab || ses.some(s => sem(nomeBaseColaborador(s.operador_nome)).includes(colab)))
        && (!funcao || ses.some(s => funcaoDoNome(s.operador_nome) === funcao));
    });
    return { ...dados, processos };
  }, [dados, f]);

  const situacao = situacaoDe(f.status);
  /** Os mesmos processos da lista: a visão geral e a lista sempre batem. */
  const historico = useMemo(
    () => (dadosFiltrados ? montarHistorico(dadosFiltrados.processos, dadosFiltrados.alocacoes, { galpao: f.galpao, de, ate, busca: '', situacao, agoraMs: agora }) : null),
    [dadosFiltrados, f.galpao, de, ate, situacao, agora],
  );
  const mostrarLista = verProcessos || porID;
  const abrirLista = () => {
    setVerProcessos(true);
    setTimeout(() => refLista.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  };
  /** Clique num gráfico: filtra por aquilo (clicar de novo tira) e mostra os processos. */
  const filtrarPor = (dim: DimensaoHH, valor: string) => {
    setF(x => ({ ...x, [dim]: x[dim] === valor ? '' : valor }));
    abrirLista();
  };
  const verDia = (d: string) => { setF(x => ({ ...x, processo: '', de: d, ate: d })); abrirLista(); };
  const br = (d: string) => d.split('-').reverse().join('/');
  const periodo = porID ? `processo ${f.processo.trim()}` : de && ate ? (de === ate ? br(de) : `${br(de).slice(0, 5)} a ${br(ate)}`)
    : de ? `desde ${br(de)}` : ate ? `até ${br(ate)}` : 'todas as datas';

  const opcoes = useMemo(() => {
    const ps = dados?.processos ?? [];
    const ord = (l: Iterable<string>, num = false) => [...new Set(l)].filter(Boolean).sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: num }));
    return {
      colaboradores: ord([...cadastro.map(c => c.nome), ...(dados?.alocacoes ?? []).map(a => nomeBaseColaborador(a.operador_nome))]),
      processos: ord(ps.map(p => String(p.numero_processo)), true).reverse(),
      cacambas: ord(ps.map(p => String(p.cacamba ?? '')), true),
      clientes: ord(ps.map(p => p.cliente_id)),
      materiais: ord(ps.map(p => p.material)),
    };
  }, [dados, cadastro]);

  /** Abas de data: cada dia que tem processo (mais recente primeiro), e sempre hoje. */
  const dias = useMemo(() => {
    const cont = new Map<string, number>([[dataISO(0), 0]]);
    for (const p of dados?.processos ?? []) { const d = diaDoProcesso(p, agora); cont.set(d, (cont.get(d) ?? 0) + 1); }
    return [...cont].sort((a, b) => b[0].localeCompare(a[0]));
  }, [dados, agora]);
  const MAX_ABAS = 10;
  const diaAtivo = !porID && f.de && f.de === f.ate ? f.de : null;
  const abas = dias.slice(0, MAX_ABAS);
  // Dia escolhido no calendário que não está entre as abas: aparece como aba também.
  if (diaAtivo && !abas.some(([d]) => d === diaAtivo)) abas.push([diaAtivo, dias.find(([d]) => d === diaAtivo)?.[1] ?? 0]);
  const rotuloDia = (d: string) => {
    const dt = new Date(`${d}T12:00:00`);
    const sem = dt.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '');
    return { data: d.split('-').reverse().join('/'), sem: d === dataISO(0) ? 'Hoje' : d === dataISO(1) ? 'Ontem' : sem };
  };

  const extras = (['rua', 'maquina', 'funcao', 'colaborador', 'cacamba', 'cliente', 'material', 'turno', 'faixa'] as const).filter(k => f[k]).length;

  /** Do detalhe de um colaborador para o processo: busca pelo ID. */
  const verProcesso = (numero: string) => {
    setF(x => ({ ...x, processo: numero }));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <section className="mb-6 space-y-4 rounded-2xl border border-sky-500/25 bg-slate-950/90 p-4 text-white shadow-xl sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-black">
            <ClipboardList className="h-5 w-5 text-sky-400" /> {titulo}
          </h2>
          <p className="text-xs text-slate-400">
            Um filtro só para a tela. Digite o nº do processo (é o nosso ID) e clique nele para ver caçamba, material, peso,
            quem trabalhou e as horas de cada um{isMaster ? ' — e corrigir' : ''}.
          </p>
        </div>
        <button type="button" onClick={recarregar} className="rounded-lg border border-slate-700 p-2 text-slate-300 hover:bg-slate-800" title="Atualizar">
          <RefreshCw className="h-4 w-4" />
        </button>
      </div>

      {/* Um dia por aba: não mistura os processos de hoje com os de outro dia. */}
      <div className="flex items-center gap-1 overflow-x-auto pb-1" role="tablist" aria-label="Dia">
        <CalendarDays className="mr-1 h-4 w-4 shrink-0 text-slate-400" />
        {abas.map(([d, n]) => {
          const r = rotuloDia(d);
          const ativo = diaAtivo === d;
          return (
            <button key={d} type="button" role="tab" aria-selected={ativo}
              onClick={() => verDia(d)}
              className={`shrink-0 rounded-lg border px-3 py-1.5 text-left transition-colors ${ativo ? CLS_ESCOLHIDO : 'border-slate-600 text-slate-200 hover:border-green-400 hover:bg-slate-800'}`}>
              <div className="text-xs font-black">{r.data}</div>
              <div className="text-xs font-bold opacity-80">{r.sem} • {n} processo(s)</div>
            </button>
          );
        })}
      </div>

      {/* O filtro (único) */}
      <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-900/60 p-3">
        <div className="flex flex-wrap items-end gap-2">
          <label className="min-w-[200px] flex-1 text-xs font-bold uppercase text-sky-300">Nº do processo (ID)
            <div className="relative mt-1">
              <Hash className="absolute left-2 top-2 h-3.5 w-3.5 text-slate-500" />
              <input className={`${campo} w-full pl-7 text-sm font-bold`} value={f.processo} onChange={e => set('processo', e.target.value)}
                list="bi-processos" inputMode="numeric" placeholder="Ex.: 215913" />
              <datalist id="bi-processos">{opcoes.processos.slice(0, 300).map(p => <option key={p} value={p} />)}</datalist>
            </div>
          </label>
          <label className="text-xs font-bold uppercase text-slate-400">Situação
            <select className={`${campo} mt-1 block`} value={f.status} onChange={e => set('status', e.target.value as Filtros['status'])}>
              <option value="">Todos</option>
              <option value="EM_ANDAMENTO">Em execução / pausados</option>
              <option value="FINALIZADO">Finalizados</option>
            </select>
          </label>
          <label className="text-xs font-bold uppercase text-slate-400">Galpão
            <select className={`${campo} mt-1 block`} value={f.galpao} onChange={e => set('galpao', e.target.value)}>
              <option value="">Todos</option>
              {GALPOES.map(g => <option key={g}>{g}</option>)}
            </select>
          </label>
          <label className={`text-xs font-bold uppercase text-slate-400 ${porID ? 'opacity-40' : ''}`}>De
            <input type="date" disabled={porID} className={`${campo} mt-1 block`} value={f.de} max={f.ate || undefined} onChange={e => set('de', e.target.value)} />
          </label>
          <label className={`text-xs font-bold uppercase text-slate-400 ${porID ? 'opacity-40' : ''}`}>Até
            <input type="date" disabled={porID} className={`${campo} mt-1 block`} value={f.ate} min={f.de || undefined} onChange={e => set('ate', e.target.value)} />
          </label>
          <div className={`flex flex-wrap gap-1 ${porID ? 'pointer-events-none opacity-40' : ''}`}>
            {([['Hoje', 0, 0], ['Ontem', 1, 1], ['7 dias', 6, 0], ['30 dias', 29, 0]] as const).map(([r, a, b]) => (
              <button key={r} type="button" onClick={() => setF(x => ({ ...x, de: dataISO(a), ate: dataISO(b) }))}
                className={`rounded-lg border px-2.5 py-1.5 text-xs font-bold ${f.de === dataISO(a) && f.ate === dataISO(b) ? CLS_ESCOLHIDO : 'border-slate-700 text-slate-300 hover:bg-slate-800'}`}>{r}</button>
            ))}
            <button type="button" onClick={() => setF(x => ({ ...x, de: '', ate: '' }))} title="Mostrar todas as datas"
              className={`rounded-lg border px-2.5 py-1.5 text-xs font-bold ${!f.de && !f.ate ? CLS_ESCOLHIDO : 'border-slate-700 text-slate-300 hover:bg-slate-800'}`}>Tudo</button>
          </div>
          <button type="button" onClick={() => setMaisFiltros(v => !v)} aria-expanded={maisFiltros}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold ${maisFiltros || extras ? 'bg-violet-600 text-white' : 'border border-violet-500/50 text-violet-200 hover:bg-violet-500/10'}`}>
            <SlidersHorizontal className="h-3.5 w-3.5" /> Mais filtros{extras ? ` (${extras})` : ''} {maisFiltros ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
          {(porID || extras > 0 || f.status || f.galpao) && (
            <button type="button" onClick={() => setF(x => ({ ...filtrosIniciais(), de: x.de, ate: x.ate }))}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs font-bold text-slate-300 hover:bg-slate-800">
              <X className="h-3.5 w-3.5" /> Limpar
            </button>
          )}
        </div>
        {porID && <p className="text-xs text-sky-300">Buscando pelo nº do processo em todas as datas.</p>}
        {maisFiltros && (
          <div className="border-t border-slate-800 pt-2">
            <p className="mb-2 text-xs text-slate-400">Pergunte o que quiser: escolha um colaborador e o dia para ver as horas e quanto ele produziu, em quais processos e caçambas.</p>
            <FiltrosAvancados f={f} setF={setF} opcoes={opcoes} ocultar={['processo', 'status', 'galpao']} />
          </div>
        )}
      </div>

      {erro && <p className="rounded-lg bg-rose-500/10 p-2 text-xs text-rose-300">{erro}</p>}

      {/* Visão geral do filtro: indicadores + gráficos (Pareto, pizzas, dias). */}
      <VisaoGeralProcessos historico={historico} agora={agora} periodo={periodo} diaAtivo={diaAtivo}
        rotuloFinalizados={somenteIds ? 'Processos finalizados' : 'Ruas finalizadas'}
        selecionado={{ cliente: f.cliente, material: f.material, rua: f.rua, colaborador: f.colaborador, processo: f.processo, funcao: f.funcao }}
        onFiltrar={filtrarPor} onDia={verDia} />

      {/* Detalhes: só quando pedidos (usam o MESMO filtro de cima). */}
      <div className="flex flex-wrap gap-2 border-t border-slate-800 pt-4">
        <button type="button" onClick={() => (mostrarLista && !porID ? setVerProcessos(false) : abrirLista())} aria-expanded={mostrarLista}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-black ${mostrarLista ? CLS_ESCOLHIDO : 'border-green-500/60 text-green-300 hover:bg-green-500/10'}`}>
          <ListChecks className="h-4 w-4" /> {mostrarLista && !porID ? 'Esconder processos' : `Ver os processos (${historico?.itens.length ?? 0})`}
        </button>
        <button type="button" onClick={() => setAnalise(v => !v)} aria-expanded={analise}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold ${analise ? 'bg-violet-600 text-white' : 'border border-violet-500/50 text-violet-200 hover:bg-violet-500/10'}`}>
          <BarChart3 className="h-4 w-4" /> {analise ? 'Esconder análise detalhada' : 'Análise detalhada (colaboradores e todos os gráficos)'}
        </button>
        <button type="button" onClick={() => setEntradas(v => !v)} aria-expanded={entradas}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold ${entradas ? 'bg-slate-700 text-white' : 'border border-slate-700 text-slate-200 hover:bg-slate-800'}`}>
          <Users className="h-4 w-4" /> {entradas ? 'Esconder horas por colaborador' : 'Horas de cada colaborador por dia, rua e processo'}
        </button>
      </div>
      {analise && <PainelBIAvancado embutido externo={{ f: fAnalise, setF: setFAnalise }} somenteIds={somenteIds} />}
      {entradas && (
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          {/* Sem datas (ou buscando pelo ID), usa os últimos 30 dias. */}
          <ListaColaboradores dados={dadosFiltrados} de={de || dataISO(29)} ate={ate || dataISO(0)} galpao={f.galpao}
            busca={f.colaborador} agora={agora} onVerProcesso={verProcesso} mostrarGrafico />
        </div>
      )}

      <div ref={refLista} className="scroll-mt-4">
        {mostrarLista && (
          <>
            <h3 className="mb-2 flex items-center gap-2 text-sm font-black text-white">
              <ListChecks className="h-4 w-4 text-green-400" /> Processos — {periodo}
            </h3>
            <ListaProcessos dados={dadosFiltrados} recarregar={recarregar} isMaster={isMaster} compacto semIndicadores
              filtros={{ galpao: f.galpao, de, ate, busca: '', situacao }} />
          </>
        )}
      </div>
    </section>
  );
};
