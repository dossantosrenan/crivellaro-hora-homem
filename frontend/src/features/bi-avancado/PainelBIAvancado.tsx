/**
 * <PainelBIAvancado /> — fim do BI Executivo: gráficos + filtros inteligentes
 * (dia, galpão, rua, processo, caçamba, colaborador, cliente, material, turno...).
 *
 * Lê o banco central (GET /api/operations) a cada 30 s. Não grava nada no banco.
 * Clicar numa barra de colaborador ou de rua aplica o filtro na hora (cross-filtering).
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  Activity, AlertTriangle, BarChart3, Download, Filter, Gauge, Lightbulb, PauseCircle, RefreshCw, Scale, Target, Timer, Users, X,
} from 'lucide-react';
import { api } from '../../api/client';
import { leituraPeriodica, lerOperacoes } from '../../lib/leituraOperacoes';
import { RUAS_PRODUCAO } from '../../services/sessionAllocationEngine';
import type { AlocacaoOperador, ProcessoCacamba } from '../../services/sessionAllocationEngine';
import { FUNCOES_OPERACIONAIS, GALPOES } from '../funcoes/funcoesOperacionais';
import { agruparOutros, calcularOperacaoAoVivo } from '../operacao-ao-vivo/operacaoAoVivoEngine';
import { BarrasHorizontais, Pizza as PizzaAoVivo } from '../operacao-ao-vivo/PainelOperacaoAoVivo';
import { useColaboradoresCadastrados } from '../colaboradores/ColaboradoresSugestoes';
import {
  colaboradoresBIParaCSV, Faixa, FAIXAS, Fatia, FiltrosBI, MAQUINAS, relatorioBI, SEM_GALPAO, Turno, TURNOS,
} from './biAvancadoEngine';
import { FiltroBusca } from './FiltroBusca';
import { GraficoBarrasPercentual, ItemBarraPct } from './GraficoBarrasPercentual';

interface Snapshot { processos: ProcessoCacamba[]; alocacoes: AlocacaoOperador[] }

// Paleta categórica validada para fundo escuro (mesma do painel ao vivo).
const SERIES = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'];
const COR_BARRA = '#00a888';
const TEXTO = '#cbd5e1';
const TEXTO_2 = '#94a3b8';
const GRADE = 'rgba(148,163,184,0.15)';
const SUPERFICIE = '#0f172a';
const campo = 'w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white outline-none focus:border-emerald-400';
const META_KEY = 'crivellaro.bi.metaKgHH';

const hm = (m: number) => `${Math.floor(Math.max(0, m) / 60)}h ${String(Math.round(Math.max(0, m) % 60)).padStart(2, '0')}m`;
const num = (v: number) => v.toLocaleString('pt-BR');
const dataISO = (d: Date) => {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
const diasAtras = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return dataISO(d); };
const inicioMes = () => { const d = new Date(); d.setDate(1); return dataISO(d); };

const tooltipEstilo = {
  contentStyle: { background: SUPERFICIE, border: '1px solid #334155', borderRadius: 12, fontSize: 12, color: TEXTO },
  itemStyle: { color: TEXTO },
  labelStyle: { color: TEXTO_2, fontWeight: 700 },
  cursor: { fill: 'rgba(148,163,184,0.08)' },
};

export type Filtros = Required<Omit<FiltrosBI, 'metaKgHH' | 'agoraMs' | 'turno' | 'status' | 'faixa'>> & {
  turno: Turno | ''; status: 'EM_ANDAMENTO' | 'FINALIZADO' | ''; faixa: Faixa | '';
};
export const filtrosIniciais = (): Filtros => ({
  de: diasAtras(0), ate: diasAtras(0), galpao: '', rua: '', maquina: '', funcao: '', colaborador: '',
  cliente: '', material: '', processo: '', cacamba: '', turno: '', status: '', faixa: '',
});

function lerMeta(): number {
  try { return Number(localStorage.getItem(META_KEY)) || 0; } catch { return 0; }
}
function gravarMeta(v: number) {
  try { localStorage.setItem(META_KEY, String(v || '')); } catch { /* navegador sem armazenamento: segue sem salvar */ }
}

function baixar(conteudo: string, nome: string) {
  const blob = new Blob([conteudo], { type: 'text/csv;charset=utf-8' });
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: nome });
  a.click();
  URL.revokeObjectURL(a.href);
}

export const PainelBIAvancado: React.FC<{
  embutido?: boolean;
  /** Filtro de fora (quadro de Processos): o painel não mostra filtro próprio. */
  externo?: { f: Filtros; setF: React.Dispatch<React.SetStateAction<Filtros>> };
  /** Só estes processos (BI Executivo → Manual). */
  somenteIds?: Set<string> | null;
}> = ({ embutido = false, externo, somenteIds }) => {
  // No BI (embutido) os gráficos já abrem: o Renan quer ver os gráficos sem procurar botão.
  const [mostrarGraficos, setMostrarGraficos] = useState(embutido);
  const [dadosTodos, setDados] = useState<Snapshot | null>(null);
  const dados = useMemo(() => {
    if (!dadosTodos || !somenteIds) return dadosTodos;
    return { processos: dadosTodos.processos.filter(p => somenteIds.has(p.id)), alocacoes: dadosTodos.alocacoes.filter(a => somenteIds.has(a.processo_id)) };
  }, [dadosTodos, somenteIds]);
  const [erro, setErro] = useState<string | null>(null);
  const [agora, setAgora] = useState(Date.now());
  const [fLocal, setFLocal] = useState<Filtros>(filtrosIniciais);
  const f = externo?.f ?? fLocal;
  const setF = externo?.setF ?? setFLocal;
  const [meta, setMeta] = useState<number>(lerMeta);
  const cadastro = useColaboradoresCadastrados();

  const carregar = useCallback(async () => {
    try {
      setDados(await lerOperacoes<Snapshot>());
      setAgora(Date.now());
      setErro(null);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Falha ao ler o banco central.');
    }
  }, []);
  useEffect(() => {
    return leituraPeriodica(carregar, 30000);
  }, [carregar]);

  const rel = useMemo(
    () => (dados ? relatorioBI(dados.processos, dados.alocacoes, { ...f, metaKgHH: meta, agoraMs: agora }) : null),
    [dados, f, meta, agora],
  );

  const alternar = <K extends 'colaborador' | 'rua' | 'cliente' | 'processo' | 'cacamba'>(k: K, v: string) => setF(x => ({ ...x, [k]: x[k] === v ? '' : v }));
  const nomesColab = useMemo(
    () => [...new Set([...cadastro.map(c => c.nome), ...(rel?.opcoes.colaboradores ?? [])])].sort((a, b) => a.localeCompare(b, 'pt-BR')),
    [cadastro, rel?.opcoes.colaboradores],
  );
  const opcoesFiltro = { colaboradores: nomesColab, processos: rel?.opcoes.processos ?? [], cacambas: rel?.opcoes.cacambas ?? [],
    clientes: rel?.opcoes.clientes ?? [], materiais: rel?.opcoes.materiais ?? [] };
  const k = rel?.kpis;
  // Retrato de agora (independe do período): quem está em cada rua, funções e material nas ruas abertas.
  const agoraOp = useMemo(
    () => (dados ? calcularOperacaoAoVivo(dados.processos, dados.alocacoes, { agoraMs: agora, periodo: 'hoje', galpao: /^G[1-4]$/.test(f.galpao) ? f.galpao : null }) : null),
    [dados, agora, f.galpao],
  );

  return (
    <section className={embutido ? 'space-y-4 rounded-xl border border-violet-500/30 bg-slate-950/60 p-3 text-white' : 'mb-6 space-y-4 rounded-2xl border border-violet-500/30 bg-slate-950/90 p-4 text-white shadow-xl sm:p-5'}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-black"><Filter className="h-5 w-5 text-violet-400" /> {externo ? 'Análises do filtro acima' : 'Filtro avançado e análises'}</h2>
          <p className="text-xs text-slate-400">{externo
            ? 'Indicadores, colaboradores e gráficos do que está filtrado acima. Clique num colaborador ou numa barra para filtrar por ele.'
            : 'Filtre por dia, galpão, rua, processo, caçamba, colaborador, cliente, material, turno ou desempenho.'}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={carregar} className="rounded-lg border border-slate-700 p-2 text-slate-300 hover:bg-slate-800" title="Atualizar">
            <RefreshCw className="h-4 w-4" />
          </button>
          <button type="button" disabled={!rel?.colaboradores.length}
            onClick={() => rel && baixar(colaboradoresBIParaCSV(rel.colaboradores), `bi_colaboradores_${f.de}_a_${f.ate}.csv`)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold hover:bg-emerald-500 disabled:opacity-40">
            <Download className="h-4 w-4" /> Excel
          </button>
        </div>
      </div>

      {/* Filtros (quando embutido no quadro de Processos, o filtro é o de lá) */}
      {externo ? (
        <div className="flex flex-wrap items-end gap-2">
          <Campo rotulo="Meta kg/HH" largura="w-28">
            <input type="number" min={0} className={campo} value={meta || ''} placeholder="sem meta"
              onChange={e => { const v = Number(e.target.value) || 0; setMeta(v); gravarMeta(v); }} />
          </Campo>
        </div>
      ) : (
      <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-900/60 p-3">
        <div className="flex flex-wrap items-end gap-2">
          <Campo rotulo="De"><input type="date" className={campo} value={f.de} max={f.ate} onChange={e => setF(x => ({ ...x, de: e.target.value }))} /></Campo>
          <Campo rotulo="Até"><input type="date" className={campo} value={f.ate} min={f.de} onChange={e => setF(x => ({ ...x, ate: e.target.value }))} /></Campo>
          <div className="flex flex-wrap gap-1">
            {([['Hoje', diasAtras(0), diasAtras(0)], ['Ontem', diasAtras(1), diasAtras(1)], ['7 dias', diasAtras(6), diasAtras(0)],
              ['30 dias', diasAtras(29), diasAtras(0)], ['Este mês', inicioMes(), diasAtras(0)]] as const).map(([r, de, ate]) => (
              <button key={r} type="button" onClick={() => setF(x => ({ ...x, de, ate }))}
                className={`rounded-lg border px-2.5 py-1.5 text-xs font-bold ${f.de === de && f.ate === ate ? 'border-violet-400 bg-violet-500/20 text-violet-100' : 'border-slate-700 text-slate-300 hover:bg-slate-800'}`}>{r}</button>
            ))}
          </div>
          <Campo rotulo="Meta kg/HH" largura="w-28">
            <input type="number" min={0} className={campo} value={meta || ''} placeholder="sem meta"
              onChange={e => { const v = Number(e.target.value) || 0; setMeta(v); gravarMeta(v); }} />
          </Campo>
        </div>
        <FiltrosAvancados f={f} setF={setF} opcoes={opcoesFiltro} />
      </div>
      )}

      {erro && <p className="rounded-lg bg-rose-500/10 p-2 text-xs text-rose-300">{erro}</p>}
      {!rel || !k ? <p className="text-xs text-slate-400">Carregando...</p> : (
        <>
          {/* KPIs em 3 blocos */}
          <div className="grid gap-3 lg:grid-cols-3">
            <Bloco titulo="Produtividade" cor="text-emerald-300">
              <Kpi icone={Timer} rotulo="Horas-homem" valor={hm(k.minutos)} />
              <Kpi icone={Scale} rotulo="Kg produzido" valor={`${num(k.kg)} kg`} />
              <Kpi icone={Gauge} rotulo="Kg por HH" valor={num(k.kgPorHH)} />
              <Kpi icone={Target} rotulo={k.baseEficiencia === 'META' ? 'Eficiência vs meta' : 'Eficiência'}
                valor={k.baseEficiencia === 'META' ? `${k.eficiencia}%` : '—'}
                dica={k.baseEficiencia === 'META' ? undefined : 'Defina a meta kg/HH'} alerta={k.baseEficiencia === 'META' && k.eficiencia < 75} />
            </Bloco>
            <Bloco titulo="Ocupação" cor="text-sky-300">
              <Kpi icone={Activity} rotulo="Ocupação" valor={`${k.ocupacao}%`} dica="trabalhando ÷ (trabalhando + parado)" />
              <Kpi icone={PauseCircle} rotulo="Tempo parado" valor={hm(k.minutosParado)} />
              <Kpi icone={Users} rotulo="Pessoas" valor={String(k.pessoas)} />
              <Kpi icone={Users} rotulo="Trabalhando agora" valor={String(k.trabalhandoAgora)} />
            </Bloco>
            <Bloco titulo="Proatividade" cor="text-amber-300">
              <Kpi icone={Lightbulb} rotulo="Paradas com motivo" valor={`${k.pctParadasComMotivo}%`} dica={`${k.paradas} paradas`} alerta={k.pctParadasComMotivo < 80} />
              <Kpi icone={AlertTriangle} rotulo="Parado por gargalo" valor={`${k.pctParadoGargalo}%`} dica="aguardando, falta de material, manutenção" alerta={k.pctParadoGargalo > 50} />
              <Kpi icone={AlertTriangle} rotulo="Horas esquecidas" valor={String(k.horasEsquecidas)} dica="sessões abertas há mais de 12 h" alerta={k.horasEsquecidas > 0} />
              <Kpi icone={Scale} rotulo="Processos" valor={`${k.processosFinalizados}/${k.processos}`} dica="finalizados / total" />
            </Bloco>
          </div>

          {/* Tabela */}
          <div className="overflow-x-auto rounded-xl border border-slate-800">
            <table className="w-full min-w-[980px] text-xs">
              <thead className="bg-slate-900 text-xs uppercase tracking-wide text-slate-400">
                <tr>
                  {['Colaborador', 'Função', 'Horas', 'Parado', 'Ocupação', 'Kg', 'Kg/HH', 'Eficiência', 'Faixa', 'Processos', 'Ruas', 'Paradas s/ motivo', 'Horas esquecidas'].map((h, i) => (
                    <th key={h} className={`px-3 py-2 ${i === 0 || i === 1 || i === 10 ? 'text-left' : 'text-right'}`}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rel.colaboradores.length === 0 && (
                  <tr><td colSpan={13} className="px-3 py-6 text-center text-slate-500">Nada encontrado com esses filtros.</td></tr>
                )}
                {rel.colaboradores.map(c => (
                  <tr key={c.nome} className="cursor-pointer border-t border-slate-800 hover:bg-slate-900/60" onClick={() => alternar('colaborador', c.nome)}>
                    <td className="px-3 py-2 font-bold">{c.nome}</td>
                    <td className="px-3 py-2 text-slate-300">{c.funcoes.join(', ')}</td>
                    <td className="px-3 py-2 text-right font-mono">{hm(c.minutos)}</td>
                    <td className="px-3 py-2 text-right font-mono">{hm(c.minutosParado)}</td>
                    <td className="px-3 py-2 text-right font-mono">{c.ocupacao}%</td>
                    <td className="px-3 py-2 text-right font-mono">{num(c.kg)}</td>
                    <td className="px-3 py-2 text-right font-mono">{c.faixa ? num(c.kgPorHH) : '—'}</td>
                    <td className="px-3 py-2 text-right font-mono">{c.faixa ? `${c.eficiencia}%` : '—'}</td>
                    <td className="px-3 py-2 text-right"><Selo faixa={c.faixa} /></td>
                    <td className="px-3 py-2 text-right font-mono">{c.processos}</td>
                    <td className="px-3 py-2 text-slate-300">{c.ruas.join(', ')}</td>
                    <td className={`px-3 py-2 text-right font-mono ${c.paradasSemMotivo ? 'text-amber-300' : ''}`}>{c.paradasSemMotivo}</td>
                    <td className={`px-3 py-2 text-right font-mono ${c.horasEsquecidas ? 'text-rose-300' : ''}`}>{c.horasEsquecidas}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-slate-500">
            Eficiência = kg/HH ÷ meta. Sem meta definida, compara cada pessoa com a média da equipe no período (100% = média).
            Kg vem de processos finalizados no período, rateado pelas horas de cada pessoa. Clique num colaborador para filtrar por ele.
          </p>

          {/* Gráficos: só aparecem quando pedidos, para não poluir a tela. */}
          <button type="button" onClick={() => setMostrarGraficos(v => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-violet-500/50 px-3 py-2 text-xs font-bold text-violet-200 hover:bg-violet-500/10">
            <BarChart3 className="h-4 w-4" /> {mostrarGraficos ? 'Esconder gráficos detalhados' : 'Mostrar gráficos detalhados'}
          </button>
          {mostrarGraficos && (
            <div className="space-y-4">
          {/* Agora: retrato das ruas neste momento */}
          {agoraOp && (
            <div className="grid gap-3 lg:grid-cols-3">
              <Cartao titulo="Pessoas trabalhando por rua (agora)">
                {agoraOp.pessoasPorRua.length ? <BarrasHorizontais dados={agoraOp.pessoasPorRua} cor={SERIES[0]} unidade="pessoa(s)" />
                  : <p className="py-10 text-center text-xs text-slate-500">Ninguém trabalhando agora.</p>}
              </Cartao>
              <Cartao titulo="Funções em campo (agora)">
                {agoraOp.funcoesAgora.length ? <PizzaAoVivo dados={agruparOutros(agoraOp.funcoesAgora)} unidade="pessoa(s)" />
                  : <p className="py-10 text-center text-xs text-slate-500">Ninguém trabalhando agora.</p>}
              </Cartao>
              <Cartao titulo="Material nas ruas abertas (agora)">
                {agoraOp.materialEmProcesso.length ? <PizzaAoVivo dados={agruparOutros(agoraOp.materialEmProcesso)} unidade="rua(s)" />
                  : <p className="py-10 text-center text-xs text-slate-500">Nenhuma rua aberta.</p>}
              </Cartao>
            </div>
          )}

          {/* Visão da gerência: colunas do maior para o menor + linha de % do total */}
          <Cartao titulo="Kg por cliente e material (maior → menor) — % do total">
            <GraficoBarrasPercentual nomeValor="Kg produzido" formato={num} vazio="Sem processos finalizados no período."
              dados={rel.kgClienteMaterial.map(x => ({ linha1: x.material, linha2: x.cliente, valor: x.kg, pct: x.pct }))} />
          </Cartao>
          <div className="grid gap-3 lg:grid-cols-2">
            <Cartao titulo="Horas-homem por colaborador (maior → menor) — % do total">
              <GraficoBarrasPercentual nomeValor="Horas-homem" formato={v => hm(v * 60)} dados={comPct(rel.ranking.hhColaborador)} />
            </Cartao>
            <Cartao titulo="Horas-homem por rua (maior → menor) — % do total">
              <GraficoBarrasPercentual nomeValor="Horas-homem" formato={v => hm(v * 60)}
                dados={comPct(rel.ranking.hhRua).map(x => ({ ...x, linha1: `Rua ${x.linha1}` }))} />
            </Cartao>
          </div>

          {/* Pizzas */}
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
            <Cartao titulo="Horas por galpão"><Pizza dados={rel.pizza.hhPorGalpao} unidade="h" /></Cartao>
            <Cartao titulo="Horas por função"><Pizza dados={rel.pizza.hhPorFuncao} unidade="h" /></Cartao>
            <Cartao titulo="Horas por turno"><Pizza dados={rel.pizza.hhPorTurno} unidade="h" /></Cartao>
            <Cartao titulo="Tempo parado por motivo"><Pizza dados={rel.pizza.paradoPorMotivo} unidade="h" /></Cartao>
            <Cartao titulo="Kg por material"><Pizza dados={rel.pizza.kgPorMaterial} unidade="kg" /></Cartao>
          </div>

          {/* Rankings do maior para o menor */}
          <div className="grid gap-3 lg:grid-cols-2">
            <Cartao titulo="Horas por colaborador (maior → menor)">
              <Ranking dados={rel.ranking.hhColaborador} formato={v => hm(v * 60)} selecionado={f.colaborador} onClick={n => alternar('colaborador', n)} />
            </Cartao>
            <Cartao titulo="Kg por HH por colaborador (maior → menor)">
              <Ranking dados={rel.ranking.kgHHColaborador} formato={num} selecionado={f.colaborador} onClick={n => alternar('colaborador', n)}
                meta={meta || undefined} vazio="Sem processos finalizados no período (mínimo 1 h)." />
            </Cartao>
            <Cartao titulo="Kg por HH por rua (maior → menor)">
              <Ranking dados={rel.ranking.kgHHRua} formato={num} selecionado={f.rua} onClick={n => alternar('rua', n)} meta={meta || undefined} />
            </Cartao>
            <Cartao titulo="Horas por rua (maior → menor)">
              <Ranking dados={rel.ranking.hhRua} formato={v => hm(v * 60)} selecionado={f.rua} onClick={n => alternar('rua', n)} />
            </Cartao>
            <Cartao titulo="Kg por cliente (maior → menor)">
              <Ranking dados={rel.ranking.kgCliente} formato={v => `${num(v)} kg`} selecionado={f.cliente} onClick={n => alternar('cliente', n)} />
            </Cartao>
            <Cartao titulo="Horas por cliente (maior → menor)">
              <Ranking dados={rel.ranking.hhCliente} formato={v => hm(v * 60)} selecionado={f.cliente} onClick={n => alternar('cliente', n)} />
            </Cartao>
            <Cartao titulo="Horas por processo (maior → menor)">
              <Ranking dados={rel.ranking.hhProcesso.slice(0, 20)} formato={v => hm(v * 60)}
                selecionado={f.processo ? `#${f.processo.replace(/^#/, '')}` : ''} onClick={n => alternar('processo', n.replace(/^#/, ''))} />
            </Cartao>
            <Cartao titulo="Horas por caçamba (maior → menor)">
              <Ranking dados={rel.ranking.hhCacamba.slice(0, 20)} formato={v => hm(v * 60)}
                selecionado={f.cacamba ? `Caçamba ${f.cacamba}` : ''} onClick={n => alternar('cacamba', n.replace(/^Caçamba /, ''))} />
            </Cartao>
            <Cartao titulo="Tempo parado por colaborador (maior → menor)">
              <Ranking dados={rel.ranking.paradoColaborador} formato={v => hm(v * 60)} cor="#e76624" selecionado={f.colaborador} onClick={n => alternar('colaborador', n)} />
            </Cartao>
          </div>

          {rel.porDia.length > 1 && (
            <Cartao titulo="Evolução por dia">
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={rel.porDia.map(d => ({ ...d, dia: d.dia.split('-').reverse().slice(0, 2).join('/') }))} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                  <CartesianGrid vertical={false} stroke={GRADE} />
                  <XAxis dataKey="dia" tick={{ fill: TEXTO_2, fontSize: 10 }} axisLine={false} tickLine={false} />
                  <YAxis yAxisId="h" tick={{ fill: TEXTO_2, fontSize: 10 }} axisLine={false} tickLine={false} unit="h" />
                  <YAxis yAxisId="kg" orientation="right" tick={{ fill: TEXTO_2, fontSize: 10 }} axisLine={false} tickLine={false} />
                  <Tooltip {...tooltipEstilo} />
                  <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11, color: TEXTO }} />
                  <Bar yAxisId="h" dataKey="horas" name="Horas-homem" fill={SERIES[0]} radius={[4, 4, 0, 0]} isAnimationActive={false} />
                  <Bar yAxisId="kg" dataKey="kg" name="Kg" fill={SERIES[2]} radius={[4, 4, 0, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </Cartao>
          )}

            </div>
          )}
        </>
      )}
    </section>
  );
};

/** Ranking (maior → menor) → itens do gráfico com o % de cada um sobre o total. */
function comPct(fatias: Fatia[]): ItemBarraPct[] {
  const total = fatias.reduce((t, f) => t + f.valor, 0);
  return fatias.map(f => ({ linha1: f.nome, valor: f.valor, pct: total > 0 ? Math.round((f.valor / total) * 1000) / 10 : 0 }));
}

export interface OpcoesFiltro { colaboradores: string[]; processos: string[]; cacambas: string[]; clientes: string[]; materiais: string[] }

/** Campos do filtro (galpão, rua, colaborador, processo, caçamba, cliente...). Usado aqui e no quadro de Processos. */
export const FiltrosAvancados: React.FC<{
  f: Filtros;
  setF: React.Dispatch<React.SetStateAction<Filtros>>;
  opcoes: OpcoesFiltro;
  /** Campos que já aparecem em outro lugar da tela. */
  ocultar?: (keyof Filtros)[];
}> = ({ f, setF, opcoes, ocultar = [] }) => {
  const set = <K extends keyof Filtros>(k: K) => (v: Filtros[K]) => setF(x => ({ ...x, [k]: v }));
  const ver = (k: keyof Filtros) => !ocultar.includes(k);
  const nomesColab = opcoes.colaboradores;
  const rel = { opcoes };
  const ativos = (Object.keys(f) as (keyof Filtros)[]).filter(k => k !== 'de' && k !== 'ate' && f[k]).length;
  return (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {ver('galpao') && <FiltroBusca rotulo="Galpão" valor={f.galpao} onChange={set('galpao')} todos="Todos os galpões"
            opcoes={[...GALPOES.map(g => [g, g] as const), [SEM_GALPAO, SEM_GALPAO] as const]} />}
          <FiltroBusca rotulo="Rua" valor={f.rua} onChange={set('rua')} todos="Todas as ruas" opcoes={RUAS_PRODUCAO.map(r => [r, `Rua ${r}`] as const)} />
          <FiltroBusca rotulo="Máquina" valor={f.maquina} onChange={set('maquina')} todos="Todas as máquinas" opcoes={MAQUINAS.map(m => [m.id, m.rotulo] as const)} />
          <FiltroBusca rotulo="Função" valor={f.funcao} onChange={set('funcao')} todos="Todas as funções" opcoes={FUNCOES_OPERACIONAIS.map(x => [x, x] as const)} />
          <FiltroBusca rotulo="Colaborador" valor={f.colaborador} onChange={set('colaborador')} todos="Todos os colaboradores" livre
            opcoes={nomesColab.map(n => [n, n] as const)} />
          {ver('processo') && <FiltroBusca rotulo="Processo" valor={f.processo} onChange={set('processo')} todos="Todos os processos" livre
            opcoes={(rel?.opcoes.processos ?? []).map(p => [p, `#${p}`] as const)} />}
          <FiltroBusca rotulo="Caçamba" valor={f.cacamba} onChange={set('cacamba')} todos="Todas as caçambas" livre
            opcoes={(rel?.opcoes.cacambas ?? []).map(c => [c, `Caçamba ${c}`] as const)} />
          <FiltroBusca rotulo="Cliente" valor={f.cliente} onChange={set('cliente')} todos="Todos os clientes" opcoes={(rel?.opcoes.clientes ?? []).map(c => [c, c] as const)} />
          <FiltroBusca rotulo="Material" valor={f.material} onChange={set('material')} todos="Todos os materiais" opcoes={(rel?.opcoes.materiais ?? []).map(m => [m, m] as const)} />
          <FiltroBusca rotulo="Turno" valor={f.turno} onChange={v => set('turno')(v as Turno | '')} todos="Todos os turnos" opcoes={TURNOS.map(t => [t.id, t.rotulo] as const)} />
          {ver('status') && <FiltroBusca rotulo="Situação" valor={f.status} onChange={v => set('status')(v as Filtros['status'])} todos="Abertos e finalizados"
            opcoes={[['EM_ANDAMENTO', 'Em andamento'], ['FINALIZADO', 'Finalizados']] as const} />}
          <FiltroBusca rotulo="Faixa de desempenho" valor={f.faixa} onChange={v => set('faixa')(v as Faixa | '')} todos="Todas as faixas" opcoes={FAIXAS.map(x => [x.id, x.rotulo] as const)} />
          <div className="flex items-end">
            <button type="button" disabled={!ativos} onClick={() => setF(x => ({ ...filtrosIniciais(), de: x.de, ate: x.ate, ...Object.fromEntries(ocultar.map(k => [k, x[k]])) }))}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-bold text-slate-300 hover:bg-slate-800 disabled:opacity-40">
              <X className="h-3.5 w-3.5" /> Limpar filtros{ativos ? ` (${ativos})` : ''}
            </button>
          </div>
        </div>
  );
};

const Campo: React.FC<{ rotulo: string; largura?: string; children: React.ReactNode }> = ({ rotulo, largura = 'w-36', children }) => (
  <label className={`block text-xs font-bold uppercase text-slate-400 ${largura}`}>
    {rotulo}<div className="mt-1">{children}</div>
  </label>
);

const Bloco: React.FC<{ titulo: string; cor: string; children: React.ReactNode }> = ({ titulo, cor, children }) => (
  <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
    <h3 className={`mb-2 text-xs font-black uppercase tracking-wide ${cor}`}>{titulo}</h3>
    <div className="grid grid-cols-2 gap-2">{children}</div>
  </div>
);

const Kpi: React.FC<{ icone: React.ElementType; rotulo: string; valor: string; dica?: string; alerta?: boolean }> = (
  { icone: Icone, rotulo, valor, dica, alerta },
) => (
  <div className={`rounded-lg border p-2.5 ${alerta ? 'border-amber-500/50 bg-amber-500/10' : 'border-slate-800 bg-slate-950/60'}`}>
    <div className="flex items-center gap-1 text-xs font-bold uppercase tracking-wide text-slate-400"><Icone className="h-3.5 w-3.5" /> {rotulo}</div>
    <div className="mt-0.5 text-lg font-black tabular-nums">{valor}</div>
    {dica && <div className="text-xs text-slate-500">{dica}</div>}
  </div>
);

const Cartao: React.FC<{ titulo: string; children: React.ReactNode }> = ({ titulo, children }) => (
  <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
    <h3 className="mb-2 text-xs font-black uppercase tracking-wide text-slate-300">{titulo}</h3>
    {children}
  </div>
);

const Selo: React.FC<{ faixa: Faixa | null }> = ({ faixa }) => {
  if (!faixa) return <span className="text-slate-500">sem produção</span>;
  const estilo = faixa === 'ALTA' ? 'bg-emerald-500/15 text-emerald-300' : faixa === 'MEDIA' ? 'bg-sky-500/15 text-sky-300' : 'bg-rose-500/15 text-rose-300';
  return <span className={`rounded-full px-2 py-0.5 text-xs font-black ${estilo}`}>{faixa === 'ALTA' ? 'Alta' : faixa === 'MEDIA' ? 'Média' : 'Gargalo'}</span>;
};

/** Pizza (rosca) com legenda — no máximo 6 fatias (o resto vira "Outros"). */
const Pizza: React.FC<{ dados: Fatia[]; unidade: string }> = ({ dados, unidade }) => {
  const fatias = agruparOutros(dados, 6);
  if (fatias.length === 0) return <p className="py-16 text-center text-xs text-slate-500">Sem dados</p>;
  const total = fatias.reduce((t, x) => t + x.valor, 0);
  return (
    <ResponsiveContainer width="100%" height={230}>
      <PieChart>
        <Pie data={fatias} dataKey="valor" nameKey="nome" innerRadius={48} outerRadius={78} paddingAngle={2}
          stroke={SUPERFICIE} strokeWidth={2} isAnimationActive={false}>
          {fatias.map((x, i) => <Cell key={x.nome} fill={SERIES[i % SERIES.length]} />)}
        </Pie>
        <Tooltip {...tooltipEstilo} formatter={(v: number, nome: string) => [`${num(v)} ${unidade} (${total ? Math.round((v / total) * 100) : 0}%)`, nome]} />
        <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11, color: TEXTO }} />
      </PieChart>
    </ResponsiveContainer>
  );
};

/** Barras horizontais do maior para o menor (top 15). Clique filtra, quando houver onClick. */
const Ranking: React.FC<{
  dados: Fatia[]; formato: (v: number) => string; onClick?: (nome: string) => void; selecionado?: string; meta?: number; cor?: string; vazio?: string;
}> = ({ dados, formato, onClick, selecionado, meta, cor = COR_BARRA, vazio }) => {
  const top = dados.slice(0, 15);
  if (top.length === 0) return <p className="py-10 text-center text-xs text-slate-500">{vazio ?? 'Sem dados'}</p>;
  return (
    <ResponsiveContainer width="100%" height={Math.max(160, top.length * 26 + 30)}>
      <BarChart data={top} layout="vertical" margin={{ top: 4, right: 64, bottom: 4, left: 4 }}>
        <CartesianGrid horizontal={false} stroke={GRADE} />
        <XAxis type="number" tick={{ fill: TEXTO_2, fontSize: 10 }} axisLine={false} tickLine={false} />
        <YAxis type="category" dataKey="nome" width={130} tick={{ fill: TEXTO, fontSize: 11 }} axisLine={false} tickLine={false} />
        <Tooltip {...tooltipEstilo} formatter={(v: number) => [formato(v), '']} />
        <Bar dataKey="valor" radius={[0, 4, 4, 0]} barSize={16} isAnimationActive={false}
          onClick={onClick ? (d: { nome?: string; payload?: { nome?: string } }) => { const n = d?.payload?.nome ?? d?.nome; if (n) onClick(n); } : undefined}
          className={onClick ? 'cursor-pointer' : undefined}
          label={{ position: 'right', fill: TEXTO, fontSize: 10, formatter: (v: number) => formato(v) }}>
          {top.map(x => (
            <Cell key={x.nome}
              fill={meta && x.valor < meta * 0.75 ? '#eb6263' : cor}
              fillOpacity={selecionado && selecionado !== x.nome ? 0.35 : 1} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
};
