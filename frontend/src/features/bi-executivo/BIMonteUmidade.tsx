/**
 * <BIMonteUmidade tipo="MONTE" | "UMIDADE" /> — painel do BI Executivo só com as execuções
 * de Monte (ou de Umidade). Filtros próprios, independentes dos outros processos.
 *
 * Veio do fim da aba Monte & Umidade (indicadores, resumo por dia, por cliente, material,
 * condição e exportar Excel), agora com filtro de período e gráficos.
 * Só lê (GET /operations/monte-umidade/execucoes?de&ate&tipo): não grava nada.
 * O lançamento, a edição e as fotos continuam na aba Monte/Umidade do Iniciar Processo.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  BarChart3, CalendarDays, ChevronDown, ChevronRight, ChevronUp, Download, Droplets, Hash, ListChecks, Loader2, Mountain, RefreshCw, Scale,
  SlidersHorizontal, X,
} from 'lucide-react';
import { api } from '../../api/client';
import {
  CONDICOES, ExecucaoMU, TipoMonteUmidade, diaLocal, horaHomem, kgPorHH, minutosLiquidos, pesoExecucao, qtdCacambas, qtdPessoas,
  resumirPor, resumoPorDia, rotuloCondicao, totais,
} from '../monte-umidade/monteUmidadeEngine';
import { GALPOES } from '../funcoes/funcoesOperacionais';
import { GraficoBarrasPercentual } from '../bi-avancado/GraficoBarrasPercentual';
import { BarrasHorizontais, Pizza } from '../operacao-ao-vivo/PainelOperacaoAoVivo';
import { agruparOutros, type Fatia } from '../operacao-ao-vivo/operacaoAoVivoEngine';
import { pareto } from './visaoGeralEngine';
import { BarrasPorDia, CartaoGrafico, Chips, CLS_ESCOLHIDO, frasePareto, GraficoPareto, PizzaClicavel } from './GraficosVisaoGeral';

type DimMU = 'cliente' | 'material' | 'colaborador';
const DIMS_MU: { id: DimMU; rotulo: string; plural: string; medida: string }[] = [
  { id: 'cliente', rotulo: 'Peso por cliente', plural: 'clientes', medida: 'do peso' },
  { id: 'material', rotulo: 'Peso por material', plural: 'materiais', medida: 'do peso' },
  { id: 'colaborador', rotulo: 'Horas por colaborador', plural: 'colaboradores', medida: 'das horas' },
];

const TITULO: Record<TipoMonteUmidade, string> = { MONTE: 'Monte', UMIDADE: 'Umidade' };
const SEMPRE = '2000-01-01';
const SERIES = ['#338ced', '#e76624', '#00a888'];
const TEXTO = '#cbd5e1';
const TEXTO_2 = '#94a3b8';
const GRADE = 'rgba(148,163,184,0.15)';

const campo = 'rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white outline-none focus:border-cyan-400';
const p2 = (n: number) => String(n).padStart(2, '0');
const dataISO = (diasAtras: number) => { const d = new Date(); d.setDate(d.getDate() - diasAtras); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
const inicioMes = () => `${dataISO(0).slice(0, 8)}01`;
const diaBR = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
const diaSemana = (dia: string) => new Date(`${dia}T12:00:00`).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' });
const horaBR = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const kg = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const hm = (min: number) => `${Math.floor(min / 60)}h ${p2(Math.round(min % 60))}m`;
const num = (n: number, casas = 1) => n.toLocaleString('pt-BR', { maximumFractionDigits: casas });
const pct = (n: number) => `${(n * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
const sem = (v: string) => v.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const nomeBase = (rotulo: string) => rotulo.replace(/\s*\([^)]*\)\s*$/, '').trim();
const chaveCac = (c: string) => c.replace(/\s+/g, '').replace(/^0+(?=\d)/, '').toUpperCase();

interface FiltrosMU {
  de: string; ate: string; processo: string; cliente: string; material: string; condicao: string;
  colaborador: string; cacamba: string; galpao: string; situacao: '' | 'ABERTA' | 'FINALIZADA';
}
const filtrosIniciais = (): FiltrosMU => ({
  de: inicioMes(), ate: dataISO(0), processo: '', cliente: '', material: '', condicao: '', colaborador: '', cacamba: '', galpao: '', situacao: '',
});

export const BIMonteUmidade: React.FC<{ tipo: TipoMonteUmidade }> = ({ tipo }) => {
  const titulo = TITULO[tipo];
  const Icone = tipo === 'MONTE' ? Mountain : Droplets;
  const [f, setF] = useState<FiltrosMU>(filtrosIniciais);
  const [todas, setTodas] = useState<ExecucaoMU[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [maisFiltros, setMaisFiltros] = useState(false);
  const [graficos, setGraficos] = useState(false);
  const [tabelas, setTabelas] = useState(false);
  const [dimPareto, setDimPareto] = useState<DimMU>('cliente');
  const [verExecucoes, setVerExecucoes] = useState(false);
  const [abertas, setAbertas] = useState<Set<string>>(new Set());

  // Com o nº do processo (ID), a busca vale para qualquer data.
  const porID = f.processo.trim() !== '';
  const de = porID ? SEMPRE : (f.de || SEMPRE);
  const ate = porID ? dataISO(0) : (f.ate || dataISO(0));

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const lista = await api.get<ExecucaoMU[]>(`/operations/monte-umidade/execucoes?de=${de}&ate=${ate}&tipo=${tipo}`);
      setTodas(lista.filter(e => e.tipo === tipo));
      setErro(null);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível carregar as execuções.');
    } finally {
      setCarregando(false);
    }
  }, [de, ate, tipo]);
  useEffect(() => { carregar(); }, [carregar]);

  const set = <K extends keyof FiltrosMU>(k: K, v: FiltrosMU[K]) => setF(x => ({ ...x, [k]: v }));

  /** Execuções do período que passam nos filtros. Filtro de processo/cliente/material/condição/caçamba
   *  deixa na execução só os processos que batem (o peso é desses; as horas são da execução inteira). */
  const execucoes = useMemo(() => {
    const id = sem(f.processo.replace(/^#/, ''));
    const colab = sem(f.colaborador);
    const cac = chaveCac(f.cacamba);
    const filtraProc = !!(id || f.cliente || f.material || f.condicao || cac);
    return todas
      .filter(e => { const d = diaLocal(e.inicio); return d >= de && d <= ate; })
      .filter(e => (!f.galpao || e.galpao === f.galpao)
        && (!f.situacao || (f.situacao === 'ABERTA' ? !e.fim : !!e.fim))
        && (!colab || e.operadores.some(o => sem(nomeBase(o)).includes(colab))))
      .map(e => (!filtraProc ? e : {
        ...e,
        processos: e.processos.filter(p => (!id || sem(p.numeroProcesso).includes(id))
          && (!f.cliente || p.cliente.trim().toUpperCase() === f.cliente)
          && (!f.material || p.material.trim().toUpperCase() === f.material)
          && (!f.condicao || p.condicao === f.condicao)
          && (!cac || chaveCac(p.cacamba).includes(cac))),
      }))
      .filter(e => !filtraProc || e.processos.length > 0);
  }, [todas, f, de, ate]);

  const opcoes = useMemo(() => {
    const ps = todas.flatMap(e => e.processos);
    const ord = (l: string[], n = false) => [...new Set(l.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: n }));
    return {
      processos: ord(ps.map(p => p.numeroProcesso), true).reverse(),
      clientes: ord(ps.map(p => p.cliente.trim().toUpperCase())),
      materiais: ord(ps.map(p => p.material.trim().toUpperCase())),
      colaboradores: ord(todas.flatMap(e => e.operadores.map(nomeBase))),
    };
  }, [todas]);

  const t = useMemo(() => totais(execucoes), [execucoes]);
  const dias = useMemo(() => resumoPorDia(execucoes), [execucoes]);
  const porCliente = useMemo(() => resumirPor(execucoes, 'cliente'), [execucoes]);
  const porMaterial = useMemo(() => resumirPor(execucoes, 'material'), [execucoes]);
  const porCondicao = useMemo(() => resumirPor(execucoes, 'condicao'), [execucoes]);

  /** Horas e kg por colaborador (o peso da execução é dividido igualmente pela equipe). */
  const porColaborador = useMemo(() => {
    const m = new Map<string, { min: number; kg: number; execs: number }>();
    for (const e of execucoes) {
      const min = minutosLiquidos(e);
      const pessoas = qtdPessoas(e);
      for (const o of e.operadores) {
        const nome = nomeBase(o);
        if (!nome) continue;
        const a = m.get(nome) ?? { min: 0, kg: 0, execs: 0 };
        a.execs += 1;
        if (min !== null) { a.min += min; a.kg += pessoas ? pesoExecucao(e) / pessoas : 0; }
        m.set(nome, a);
      }
    }
    return [...m.entries()].map(([nome, v]) => ({ nome, ...v, kgHH: v.min > 0 ? v.kg / (v.min / 60) : null }));
  }, [execucoes]);

  const filtrosAtivos = (['cliente', 'material', 'condicao', 'colaborador', 'cacamba', 'galpao', 'situacao'] as const).filter(k => f[k]).length;
  const alternar = (id: string) => setAbertas(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const exportar = () => {
    const linhasExec = execucoes.map(e => {
      const min = minutosLiquidos(e); const hh = horaHomem(e); const prod = kgPorHH(e);
      return {
        'Data': diaBR(e.inicio), 'Início': horaBR(e.inicio), 'Fim': e.fim ? `${diaBR(e.fim)} ${horaBR(e.fim)}` : 'em aberto',
        'Almoço (min)': e.almocoMin, 'Equipe': e.operadores.join(' / '), 'Pessoas': qtdPessoas(e), 'Processos': e.processos.length,
        'Caçambas': qtdCacambas(e.processos), 'Peso (kg)': pesoExecucao(e), 'Tempo líquido (h)': min === null ? '' : +(min / 60).toFixed(2),
        'Hora-homem': hh === null ? '' : +hh.toFixed(2), 'kg/HH': prod === null ? '' : +prod.toFixed(1), 'Galpão': e.galpao ?? '',
        'Observação': e.observacao ?? '', 'Lançado por': e.criadoPor,
      };
    });
    const linhasProc = execucoes.flatMap(e => e.processos.map(p => ({
      'Data': diaBR(e.inicio), 'Início da execução': horaBR(e.inicio), 'Cliente': p.cliente, 'Processo': p.numeroProcesso, 'Caçamba': p.cacamba,
      'Material': p.material, 'Peso (kg)': p.pesoKg, 'Rua': p.rua, 'Condição': rotuloCondicao(p.condicao), 'Equipe': e.operadores.join(' / '),
    })));
    const linhasDia = dias.map(d => ({
      'Dia': diaSemana(d.dia), 'Execuções': d.execucoes, 'Processos': d.processos, 'Caçambas': d.cacambas, 'Peso (kg)': d.pesoKg,
      'Horas': +(d.minutos / 60).toFixed(2), 'Hora-homem': +d.hh.toFixed(2), 'kg/HH': d.kgPorHH === null ? '' : +d.kgPorHH.toFixed(1),
    }));
    const resumo = (lista: typeof porCliente, nome: string) => [
      ...lista.map(l => ({ [nome]: l.chave, 'Qtd. processos': l.qtd, 'Peso total (kg)': l.pesoKg, '% do peso': +(l.pct * 100).toFixed(1) })),
      { [nome]: 'TOTAL', 'Qtd. processos': t.processos, 'Peso total (kg)': t.pesoKg, '% do peso': t.pesoKg > 0 ? 100 : 0 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(linhasDia), 'Resumo por dia');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(linhasExec), 'Execuções');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(linhasProc), 'Processos');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(resumo(porCliente, 'Cliente')), 'Resumo por cliente');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(resumo(porMaterial, 'Material')), 'Resumo por material');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(resumo(porCondicao, 'Condição')), 'Resumo por condição');
    XLSX.writeFile(wb, porID ? `${titulo}_processo_${f.processo.trim()}.xlsx` : `${titulo}_${de}_a_${ate}.xlsx`);
  };

  const paretoMU = useMemo(() => pareto(dimPareto === 'colaborador'
    ? porColaborador.map(c => ({ nome: c.nome, valor: Math.round(c.min) }))
    : (dimPareto === 'cliente' ? porCliente : porMaterial).map(x => ({ nome: x.chave, valor: Math.round(x.pesoKg) }))),
  [dimPareto, porColaborador, porCliente, porMaterial]);
  const refExec = useRef<HTMLDivElement>(null);
  const abrirExecucoes = () => {
    setVerExecucoes(true);
    setTimeout(() => refExec.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  };
  const filtrarPor = (k: DimMU, valor: string) => { set(k, f[k] === valor ? '' : valor); abrirExecucoes(); };
  const br = (d: string) => d.split('-').reverse().join('/');
  const periodo = porID ? `processo ${f.processo.trim()}` : f.de && f.ate ? (f.de === f.ate ? br(f.de) : `${br(f.de).slice(0, 5)} a ${br(f.ate)}`) : 'todas as datas';

  const cartoes = [
    { titulo: 'Execuções', valor: String(t.execucoes), detalhe: t.emAberto ? `${t.emAberto} em aberto` : 'todas com fim' },
    { titulo: 'Processos', valor: String(t.processos), detalhe: 'no período' },
    { titulo: 'Caçambas', valor: String(t.cacambas), detalhe: 'diferentes por dia' },
    { titulo: 'Peso total', valor: `${kg(t.pesoKg)} kg`, detalhe: 'soma do período' },
    { titulo: 'Horas', valor: hm(t.minutos), detalhe: 'tempo líquido' },
    { titulo: 'Hora-homem', valor: num(t.hh), detalhe: t.kgPorHH === null ? 'horas × equipe' : `${kg(t.kgPorHH)} kg/HH` },
  ];
  const th = 'px-2 py-2 font-bold';
  const td = 'px-2 py-1.5';
  const fatias = (l: typeof porCliente): Fatia[] => l.map(x => ({ nome: x.chave, valor: Math.round(x.pesoKg) }));

  return (
    <section className="mb-6 space-y-4 rounded-2xl border border-cyan-500/30 bg-slate-950/90 p-4 text-white shadow-xl sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-black"><Icone className="h-5 w-5 text-cyan-400" /> {titulo}</h2>
          <p className="text-xs text-slate-400">
            Só as execuções de {titulo.toLowerCase()}, com filtro próprio. O lançamento, a correção e as fotos continuam na aba {titulo} do Iniciar Processo.
          </p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={carregar} title="Atualizar" className="rounded-lg border border-slate-700 p-2 text-slate-300 hover:bg-slate-800">
            <RefreshCw className={`h-4 w-4 ${carregando ? 'animate-spin' : ''}`} />
          </button>
          <button type="button" onClick={exportar} disabled={!execucoes.length}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 px-3 py-2 text-xs font-bold text-emerald-300 hover:bg-emerald-500/10 disabled:opacity-50">
            <Download className="h-3.5 w-3.5" /> Exportar para Excel
          </button>
        </div>
      </div>

      {/* Filtro (só deste processo) */}
      <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-900/60 p-3">
        <div className="flex flex-wrap items-end gap-2">
          <label className="min-w-[180px] flex-1 text-xs font-bold uppercase text-cyan-300">Nº do processo (ID)
            <div className="relative mt-1">
              <Hash className="absolute left-2 top-2 h-3.5 w-3.5 text-slate-500" />
              <input className={`${campo} w-full pl-7 text-sm font-bold`} value={f.processo} onChange={e => set('processo', e.target.value)}
                list={`bi-${tipo}-processos`} inputMode="numeric" placeholder="Ex.: 215669" />
              <datalist id={`bi-${tipo}-processos`}>{opcoes.processos.slice(0, 300).map(p => <option key={p} value={p} />)}</datalist>
            </div>
          </label>
          <label className={`text-xs font-bold uppercase text-slate-400 ${porID ? 'opacity-40' : ''}`}>De
            <input type="date" disabled={porID} className={`${campo} mt-1 block`} value={f.de} max={f.ate || undefined} onChange={e => set('de', e.target.value)} />
          </label>
          <label className={`text-xs font-bold uppercase text-slate-400 ${porID ? 'opacity-40' : ''}`}>Até
            <input type="date" disabled={porID} className={`${campo} mt-1 block`} value={f.ate} min={f.de || undefined} onChange={e => set('ate', e.target.value)} />
          </label>
          <div className={`flex flex-wrap gap-1 ${porID ? 'pointer-events-none opacity-40' : ''}`}>
            {([['Hoje', dataISO(0), dataISO(0)], ['Ontem', dataISO(1), dataISO(1)], ['7 dias', dataISO(6), dataISO(0)],
              ['30 dias', dataISO(29), dataISO(0)], ['Este mês', inicioMes(), dataISO(0)]] as const).map(([r, a, b]) => (
              <button key={r} type="button" onClick={() => setF(x => ({ ...x, de: a, ate: b }))}
                className={`rounded-lg border px-2.5 py-1.5 text-xs font-bold ${f.de === a && f.ate === b ? CLS_ESCOLHIDO : 'border-slate-700 text-slate-300 hover:bg-slate-800'}`}>{r}</button>
            ))}
          </div>
          <button type="button" onClick={() => setMaisFiltros(v => !v)} aria-expanded={maisFiltros}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold ${maisFiltros || filtrosAtivos ? 'bg-violet-600 text-white' : 'border border-violet-500/50 text-violet-200 hover:bg-violet-500/10'}`}>
            <SlidersHorizontal className="h-3.5 w-3.5" /> Mais filtros{filtrosAtivos ? ` (${filtrosAtivos})` : ''} {maisFiltros ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
          {(porID || filtrosAtivos > 0) && (
            <button type="button" onClick={() => setF(x => ({ ...filtrosIniciais(), de: x.de, ate: x.ate }))}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs font-bold text-slate-300 hover:bg-slate-800">
              <X className="h-3.5 w-3.5" /> Limpar
            </button>
          )}
        </div>
        {porID && <p className="text-xs text-cyan-300">Buscando pelo nº do processo em todas as datas.</p>}
        {maisFiltros && (
          <div className="grid grid-cols-2 gap-2 border-t border-slate-800 pt-2 sm:grid-cols-3 lg:grid-cols-7">
            <Sel rotulo="Cliente" valor={f.cliente} onChange={v => set('cliente', v)} todos="Todos" opcoes={opcoes.clientes} />
            <Sel rotulo="Material" valor={f.material} onChange={v => set('material', v)} todos="Todos" opcoes={opcoes.materiais} />
            <label className="text-xs font-bold uppercase text-slate-400">Condição
              <select className={`${campo} mt-1 block w-full`} value={f.condicao} onChange={e => set('condicao', e.target.value)}>
                <option value="">Todas</option>
                {CONDICOES.map(c => <option key={c.id} value={c.id}>{c.rotulo}</option>)}
              </select>
            </label>
            <label className="text-xs font-bold uppercase text-slate-400">Colaborador
              <input className={`${campo} mt-1 block w-full`} value={f.colaborador} onChange={e => set('colaborador', e.target.value)}
                list={`bi-${tipo}-colab`} placeholder="Todos" />
              <datalist id={`bi-${tipo}-colab`}>{opcoes.colaboradores.map(c => <option key={c} value={c} />)}</datalist>
            </label>
            <label className="text-xs font-bold uppercase text-slate-400">Caçamba
              <input className={`${campo} mt-1 block w-full`} value={f.cacamba} onChange={e => set('cacamba', e.target.value)} placeholder="Todas" />
            </label>
            <Sel rotulo="Galpão" valor={f.galpao} onChange={v => set('galpao', v)} todos="Todos" opcoes={[...GALPOES]} />
            <label className="text-xs font-bold uppercase text-slate-400">Situação
              <select className={`${campo} mt-1 block w-full`} value={f.situacao} onChange={e => set('situacao', e.target.value as FiltrosMU['situacao'])}>
                <option value="">Todas</option>
                <option value="ABERTA">Em aberto</option>
                <option value="FINALIZADA">Com fim</option>
              </select>
            </label>
          </div>
        )}
      </div>

      {erro && <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-bold text-rose-200">{erro}</p>}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {cartoes.map(c => (
          <div key={c.titulo} className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
            <p className="text-xs font-bold uppercase tracking-wide text-slate-400">{c.titulo}</p>
            <p className="text-lg font-black text-white">{c.valor}</p>
            <p className="text-xs text-slate-500">{c.detalhe}</p>
          </div>
        ))}
      </div>

      {/* Visão geral: gráficos do filtro (clicar abre as execuções daquilo) */}
      <CartaoGrafico titulo={`Pareto — ${DIMS_MU.find(d => d.id === dimPareto)!.rotulo.toLowerCase()} (${periodo})`}
        subtitulo={paretoMU.itens.length ? frasePareto(paretoMU, DIMS_MU.find(d => d.id === dimPareto)!.plural, DIMS_MU.find(d => d.id === dimPareto)!.medida) : undefined}
        acoes={<Chips rotulo="Pareto por" opcoes={DIMS_MU} valor={dimPareto} onChange={setDimPareto} />}>
        <GraficoPareto pareto={paretoMU} formato={dimPareto === 'colaborador' ? (v => hm(v)) : (v => `${kg(v)} kg`)}
          selecionado={f[dimPareto] || undefined} onClicar={nome => filtrarPor(dimPareto, nome)} vazio="Sem dados neste filtro." />
      </CartaoGrafico>
      <div className="grid gap-4 lg:grid-cols-2">
        <CartaoGrafico titulo="Peso por material" subtitulo="Clique numa fatia para ver as execuções daquele material.">
          <PizzaClicavel dados={agruparOutros(fatias(porMaterial))} formato={v => `${kg(v)} kg`} selecionado={f.material || undefined}
            onClicar={nome => filtrarPor('material', nome)} />
        </CartaoGrafico>
        <CartaoGrafico titulo="Peso por condição">
          <PizzaClicavel dados={fatias(porCondicao)} formato={v => `${kg(v)} kg`}
            selecionado={CONDICOES.find(c => c.id === f.condicao)?.rotulo}
            onClicar={nome => { const id = CONDICOES.find(c => c.rotulo === nome)?.id ?? ''; set('condicao', f.condicao === id ? '' : id); abrirExecucoes(); }} />
        </CartaoGrafico>
      </div>
      {dias.length > 1 && (
        <CartaoGrafico titulo="Hora-homem por dia" subtitulo="Clique num dia para ver as execuções dele.">
          <BarrasPorDia nome="Hora-homem" formato={v => `${num(v)} HH`} diaAtivo={!porID && f.de === f.ate ? f.de : null}
            onClicar={d => { setF(x => ({ ...x, processo: '', de: d, ate: d })); abrirExecucoes(); }}
            dados={dias.map(d => ({ dia: d.dia, valor: +d.hh.toFixed(1), detalhe: `${d.execucoes} execução(ões) • ${kg(d.pesoKg)} kg` }))} />
        </CartaoGrafico>
      )}

      {/* Detalhes só quando pedidos */}
      <div className="flex flex-wrap gap-2 border-t border-slate-800 pt-4">
        <button type="button" onClick={() => (verExecucoes ? setVerExecucoes(false) : abrirExecucoes())} aria-expanded={verExecucoes}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-black ${verExecucoes ? CLS_ESCOLHIDO : 'border-green-500/60 text-green-300 hover:bg-green-500/10'}`}>
          <ListChecks className="h-4 w-4" /> {verExecucoes ? 'Esconder execuções' : `Ver as execuções (${execucoes.length})`}
        </button>
        <button type="button" onClick={() => setTabelas(v => !v)} aria-expanded={tabelas}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold ${tabelas ? 'bg-slate-700 text-white' : 'border border-slate-700 text-slate-200 hover:bg-slate-800'}`}>
          <CalendarDays className="h-4 w-4" /> {tabelas ? 'Esconder tabelas' : 'Tabelas (resumo por dia, cliente, material e condição)'}
        </button>
        <button type="button" onClick={() => setGraficos(v => !v)} aria-expanded={graficos}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold ${graficos ? 'bg-violet-600 text-white' : 'border border-violet-500/50 text-violet-200 hover:bg-violet-500/10'}`}>
          <BarChart3 className="h-4 w-4" /> {graficos ? 'Esconder mais gráficos' : 'Mais gráficos (peso e HH por dia, colaboradores)'}
        </button>
      </div>

      {tabelas && <>
      {/* Resumo por dia */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
        <h3 className="mb-2 flex items-center gap-2 text-xs font-black text-cyan-200"><CalendarDays className="h-4 w-4" /> Resumo por dia</h3>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-xs">
            <thead className="text-xs uppercase tracking-wide text-slate-400">
              <tr>{['Dia', 'Execuções', 'Processos', 'Caçambas', 'Peso (kg)', 'Horas', 'Hora-homem', 'kg/HH'].map(h => <th key={h} className={th}>{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {dias.map(d => (
                <tr key={d.dia}>
                  <td className={`${td} font-semibold capitalize text-white`}>{diaSemana(d.dia)}</td>
                  <td className={td}>{d.execucoes}{d.emAberto ? <span className="text-amber-300"> ({d.emAberto} em aberto)</span> : ''}</td>
                  <td className={td}>{d.processos}</td>
                  <td className={td}>{d.cacambas}</td>
                  <td className={`${td} font-bold`}>{kg(d.pesoKg)}</td>
                  <td className={td}>{hm(d.minutos)}</td>
                  <td className={td}>{num(d.hh, 2)}</td>
                  <td className={td}>{d.kgPorHH === null ? '—' : kg(d.kgPorHH)}</td>
                </tr>
              ))}
              {!dias.length && (
                <tr><td colSpan={8} className="px-2 py-4 text-center text-slate-500">{carregando ? 'Carregando...' : 'Nenhuma execução neste período.'}</td></tr>
              )}
            </tbody>
            {dias.length > 0 && (
              <tfoot className="font-black text-white">
                <tr>
                  <td className={td}>TOTAL</td><td className={td}>{t.execucoes}</td><td className={td}>{t.processos}</td><td className={td}>{t.cacambas}</td>
                  <td className={td}>{kg(t.pesoKg)}</td><td className={td}>{hm(t.minutos)}</td><td className={td}>{num(t.hh, 2)}</td>
                  <td className={td}>{t.kgPorHH === null ? '—' : kg(t.kgPorHH)}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* Resumos */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {[
          { titulo: 'Resumo por cliente', col: 'Cliente', linhas: porCliente, campo: 'cliente' as const },
          { titulo: 'Resumo por material', col: 'Material', linhas: porMaterial, campo: 'material' as const },
          { titulo: 'Resumo por condição', col: 'Condição', linhas: porCondicao, campo: 'condicao' as const },
        ].map(bloco => (
          <div key={bloco.titulo} className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
            <h3 className="mb-2 flex items-center gap-2 text-xs font-black text-cyan-200"><Scale className="h-4 w-4" /> {bloco.titulo}</h3>
            <table className="w-full text-left text-xs">
              <thead className="text-xs uppercase tracking-wide text-slate-400">
                <tr><th className="py-1">{bloco.col}</th><th className="py-1 text-right">Processos</th><th className="py-1 text-right">Peso (kg)</th><th className="py-1 text-right">%</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {bloco.linhas.map(l => {
                  const valor = bloco.campo === 'condicao' ? (CONDICOES.find(c => c.rotulo === l.chave)?.id ?? '') : l.chave;
                  const ativo = f[bloco.campo] === valor;
                  return (
                    <tr key={l.chave} title="Clique para filtrar" onClick={() => set(bloco.campo, ativo ? '' : valor)}
                      className={`cursor-pointer ${ativo ? 'bg-cyan-500/10' : 'hover:bg-slate-800/60'}`}>
                      <td className="py-1 font-semibold text-white">{l.chave}</td>
                      <td className="py-1 text-right">{l.qtd}</td>
                      <td className="py-1 text-right">{kg(l.pesoKg)}</td>
                      <td className="py-1 text-right">{pct(l.pct)}</td>
                    </tr>
                  );
                })}
                {!bloco.linhas.length && <tr><td colSpan={4} className="py-3 text-center text-slate-500">Sem dados.</td></tr>}
              </tbody>
              {bloco.linhas.length > 0 && (
                <tfoot className="font-black text-white">
                  <tr><td className="pt-2">TOTAL</td><td className="pt-2 text-right">{t.processos}</td><td className="pt-2 text-right">{kg(t.pesoKg)}</td><td className="pt-2 text-right">100%</td></tr>
                </tfoot>
              )}
            </table>
          </div>
        ))}
      </div>

      </>}

      {graficos && (
        <div className="space-y-3">
          {dias.length > 0 && (
            <Cartao titulo="Peso e hora-homem por dia">
              <ResponsiveContainer width="100%" height={230}>
                <BarChart data={dias.map(d => ({ dia: d.dia.split('-').reverse().slice(0, 2).join('/'), kg: Math.round(d.pesoKg), hh: +d.hh.toFixed(1) }))}
                  margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                  <CartesianGrid vertical={false} stroke={GRADE} />
                  <XAxis dataKey="dia" tick={{ fill: TEXTO_2, fontSize: 10 }} axisLine={false} tickLine={false} />
                  <YAxis yAxisId="kg" tick={{ fill: TEXTO_2, fontSize: 10 }} axisLine={false} tickLine={false} />
                  <YAxis yAxisId="hh" orientation="right" tick={{ fill: TEXTO_2, fontSize: 10 }} axisLine={false} tickLine={false} unit="h" />
                  <Tooltip contentStyle={{ background: '#0f172a', border: '1px solid #334155', borderRadius: 12, fontSize: 12, color: TEXTO }}
                    itemStyle={{ color: TEXTO }} labelStyle={{ color: TEXTO_2, fontWeight: 700 }} cursor={{ fill: 'rgba(148,163,184,0.08)' }} />
                  <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11, color: TEXTO }} />
                  <Bar yAxisId="kg" dataKey="kg" name="Peso (kg)" fill={SERIES[2]} radius={[4, 4, 0, 0]} isAnimationActive={false} />
                  <Bar yAxisId="hh" dataKey="hh" name="Hora-homem" fill={SERIES[0]} radius={[4, 4, 0, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </Cartao>
          )}
          <Cartao titulo="Peso por cliente (maior → menor) — % do total">
            <GraficoBarrasPercentual nomeValor="Peso (kg)" formato={v => kg(v)} vazio="Sem processos no período."
              dados={porCliente.map(x => ({ linha1: x.chave, valor: Math.round(x.pesoKg), pct: Math.round(x.pct * 1000) / 10 }))} />
          </Cartao>
          <div className="grid gap-3 lg:grid-cols-2">
            <Cartao titulo="Horas por colaborador (maior → menor)">
              {porColaborador.length
                ? <BarrasHorizontais cor={SERIES[0]} unidade="h"
                    dados={[...porColaborador].sort((a, b) => b.min - a.min).slice(0, 15).map(c => ({ nome: c.nome, valor: +(c.min / 60).toFixed(1) }))} />
                : <Vazio />}
            </Cartao>
            <Cartao titulo="Kg por HH por colaborador (maior → menor)">
              {porColaborador.some(c => c.kgHH !== null)
                ? <BarrasHorizontais cor={SERIES[2]} unidade="kg/HH"
                    dados={porColaborador.filter(c => c.kgHH !== null).sort((a, b) => (b.kgHH ?? 0) - (a.kgHH ?? 0)).slice(0, 15)
                      .map(c => ({ nome: c.nome, valor: Math.round(c.kgHH ?? 0) }))} />
                : <Vazio />}
            </Cartao>
          </div>
          <p className="text-xs text-slate-500">
            Peso de cada colaborador = peso da execução dividido pela equipe. Com filtro de cliente, material, condição, caçamba ou processo,
            o peso é só dos processos filtrados e as horas são da execução inteira.
          </p>
        </div>
      )}

      <div ref={refExec} className="scroll-mt-4" />
      {verExecucoes && (
        <div className="overflow-x-auto rounded-xl border border-slate-800">
          <table className="w-full min-w-[960px] text-left text-xs">
            <thead className="bg-slate-900 text-xs uppercase tracking-wide text-slate-400">
              <tr>{['', 'Data', 'Início', 'Fim', 'Equipe', 'Processos', 'Caçambas', 'Peso (kg)', 'Almoço', 'Tempo líquido', 'HH', 'kg/HH'].map((h, i) => <th key={i} className={th}>{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {carregando && !execucoes.length ? (
                <tr><td colSpan={12} className="px-2 py-6 text-center text-slate-400"><Loader2 className="mx-auto h-4 w-4 animate-spin" /></td></tr>
              ) : !execucoes.length ? (
                <tr><td colSpan={12} className="px-2 py-6 text-center text-slate-500">Nenhuma execução neste período.</td></tr>
              ) : execucoes.map(e => {
                const min = minutosLiquidos(e); const hh = horaHomem(e); const prod = kgPorHH(e); const aberta = abertas.has(e.id);
                return (
                  <React.Fragment key={e.id}>
                    <tr className="cursor-pointer hover:bg-slate-900/60" onClick={() => alternar(e.id)}>
                      <td className={td}>{aberta ? <ChevronDown className="h-4 w-4 text-slate-400" /> : <ChevronRight className="h-4 w-4 text-slate-400" />}</td>
                      <td className={`${td} font-semibold text-white`}>{diaBR(e.inicio)}</td>
                      <td className={td}>{horaBR(e.inicio)}</td>
                      <td className={`${td} whitespace-nowrap`}>{e.fim ? `${diaLocal(e.fim) !== diaLocal(e.inicio) ? `${diaBR(e.fim)} ` : ''}${horaBR(e.fim)}` : <span className="text-amber-300">em aberto</span>}</td>
                      <td className={td}>{e.operadores.join(' / ') || '—'}</td>
                      <td className={`${td} font-bold`}>{e.processos.length}</td>
                      <td className={td}>{qtdCacambas(e.processos)}</td>
                      <td className={`${td} font-bold`}>{kg(pesoExecucao(e))}</td>
                      <td className={td}>{e.almocoMin ? `${e.almocoMin} min` : '—'}</td>
                      <td className={td}>{min === null ? '—' : hm(min)}</td>
                      <td className={td}>{hh === null ? '—' : num(hh, 2)}</td>
                      <td className={td}>{prod === null ? '—' : kg(prod)}</td>
                    </tr>
                    {aberta && (
                      <tr className="bg-slate-900/50">
                        <td />
                        <td colSpan={11} className="px-2 py-2">
                          <table className="w-full text-left text-xs">
                            <thead className="text-xs uppercase text-slate-500">
                              <tr>{['Cliente', 'Processo', 'Caçamba', 'Material', 'Peso (kg)', 'Rua', 'Condição'].map(h => <th key={h} className="px-2 py-1">{h}</th>)}</tr>
                            </thead>
                            <tbody>
                              {e.processos.map((p, i) => (
                                <tr key={p.id ?? i}>
                                  <td className="px-2 py-1 text-white">{p.cliente}</td><td className="px-2 py-1">{p.numeroProcesso}</td>
                                  <td className="px-2 py-1">{p.cacamba}</td><td className="px-2 py-1">{p.material}</td>
                                  <td className="px-2 py-1 font-bold">{kg(p.pesoKg)}</td><td className="px-2 py-1">{p.rua || '—'}</td>
                                  <td className="px-2 py-1">{rotuloCondicao(p.condicao)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                          {e.observacao && <p className="mt-1 px-2 text-xs text-slate-400">Obs.: {e.observacao}</p>}
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};

const Sel: React.FC<{ rotulo: string; valor: string; onChange: (v: string) => void; todos: string; opcoes: string[] }> = ({ rotulo, valor, onChange, todos, opcoes }) => (
  <label className="text-xs font-bold uppercase text-slate-400">{rotulo}
    <select className={`${campo} mt-1 block w-full`} value={valor} onChange={e => onChange(e.target.value)}>
      <option value="">{todos}</option>
      {opcoes.map(o => <option key={o} value={o}>{o}</option>)}
    </select>
  </label>
);

const Cartao: React.FC<{ titulo: string; children: React.ReactNode }> = ({ titulo, children }) => (
  <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
    <h3 className="mb-2 text-xs font-black uppercase tracking-wide text-slate-300">{titulo}</h3>
    {children}
  </div>
);

const Vazio = () => <p className="py-10 text-center text-xs text-slate-500">Sem dados no período.</p>;
