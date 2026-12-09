/**
 * <RelatorioHHColaboradores /> — hora-homem detalhada de cada colaborador.
 * Lê o banco central (GET /api/operations) e atualiza a cada 30 s.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ChevronDown, ChevronUp, Download, PauseCircle, RefreshCw, Search, Timer, UserCheck, Users } from 'lucide-react';
import { api } from '../../api/client';
import { leituraPeriodica, lerOperacoes } from '../../lib/leituraOperacoes';
import type { AlocacaoOperador, ProcessoCacamba } from '../../services/sessionAllocationEngine';
import { GALPOES } from '../funcoes/funcoesOperacionais';
import { ColaboradorHH, relatorioHHColaboradores, resumoParaCSV, sessoesParaCSV } from './hhColaboradorEngine';

export interface Snapshot { processos: ProcessoCacamba[]; alocacoes: AlocacaoOperador[] }

const COR_BARRA = '#00a888';
const TEXTO = '#cbd5e1';
const TEXTO_2 = '#94a3b8';
const campo = 'rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white outline-none focus:border-emerald-400';

const hm = (m: number) => `${Math.floor(Math.max(0, m) / 60)}h ${String(Math.round(Math.max(0, m) % 60)).padStart(2, '0')}m`;
const dataISO = (diasAtras: number) => {
  const d = new Date();
  d.setDate(d.getDate() - diasAtras);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
const hora = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '—');
const diaBR = (d: string) => d.split('-').reverse().slice(0, 2).join('/');

function baixar(conteudo: string, nome: string) {
  const blob = new Blob([conteudo], { type: 'text/csv;charset=utf-8' });
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: nome });
  a.click();
  URL.revokeObjectURL(a.href);
}

export const RelatorioHHColaboradores: React.FC = () => {
  const [dados, setDados] = useState<Snapshot | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [de, setDe] = useState(dataISO(0));
  const [ate, setAte] = useState(dataISO(0));
  const [galpao, setGalpao] = useState('');
  const [busca, setBusca] = useState('');
  const [agora, setAgora] = useState(Date.now());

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

  return (
    <section className="mb-6 space-y-4 rounded-2xl border border-sky-500/25 bg-slate-950/90 p-4 text-white shadow-xl sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-black"><Users className="h-5 w-5 text-sky-400" /> Hora-homem por colaborador</h2>
          <p className="text-xs text-slate-400">Horas líquidas (sem almoço) de cada pessoa, por dia, rua e processo — com pausas e produção atribuída.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={carregar} className="rounded-lg border border-slate-700 p-2 text-slate-300 hover:bg-slate-800" title="Atualizar">
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-2">
        <label className="text-[10px] font-bold uppercase text-slate-400">De
          <input type="date" className={`${campo} mt-1 block`} value={de} max={ate} onChange={e => setDe(e.target.value)} />
        </label>
        <label className="text-[10px] font-bold uppercase text-slate-400">Até
          <input type="date" className={`${campo} mt-1 block`} value={ate} min={de} onChange={e => setAte(e.target.value)} />
        </label>
        <div className="flex gap-1">
          {([['Hoje', 0], ['Ontem', 1], ['7 dias', 6], ['30 dias', 29]] as const).map(([r, n]) => (
            <button key={r} type="button"
              onClick={() => { setDe(dataISO(n)); setAte(r === 'Ontem' ? dataISO(1) : dataISO(0)); }}
              className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-[11px] font-bold text-slate-300 hover:bg-slate-800">{r}</button>
          ))}
        </div>
        <label className="text-[10px] font-bold uppercase text-slate-400">Galpão
          <select className={`${campo} mt-1 block`} value={galpao} onChange={e => setGalpao(e.target.value)}>
            <option value="">Todos</option>
            {GALPOES.map(g => <option key={g}>{g}</option>)}
          </select>
        </label>
        <label className="min-w-[200px] flex-1 text-[10px] font-bold uppercase text-slate-400">Buscar
          <div className="relative mt-1">
            <Search className="absolute left-2 top-2 h-3.5 w-3.5 text-slate-500" />
            <input className={`${campo} w-full pl-7`} value={busca} onChange={e => setBusca(e.target.value)} placeholder="Nome ou função" />
          </div>
        </label>
      </div>

      {erro && <p className="rounded-lg bg-rose-500/10 p-2 text-xs text-rose-300">{erro}</p>}
      <ListaColaboradores dados={dados} de={de} ate={ate} galpao={galpao} busca={busca} agora={agora} mostrarGrafico />
    </section>
  );
};

/**
 * <ListaColaboradores /> — resumo, exportar e tabela de hora-homem por colaborador
 * (clique em Detalhar para ver dia, rua, processo e cada entrada/saída).
 */
export const ListaColaboradores: React.FC<{
  dados: Snapshot | null; de: string; ate: string; galpao: string; busca: string; agora: number;
  mostrarGrafico?: boolean; onVerProcesso?: (numero: string) => void;
}> = ({ dados, de, ate, galpao, busca, agora, mostrarGrafico = false, onVerProcesso }) => {
  const [aberto, setAberto] = useState<string | null>(null);
  const rel = useMemo(
    () => (dados ? relatorioHHColaboradores(dados.processos, dados.alocacoes, { de, ate, galpao, busca, agoraMs: agora }) : null),
    [dados, de, ate, galpao, busca, agora]
  );
  const sufixo = `${de}_a_${ate}${galpao ? `_${galpao}` : ''}`;

  return (
    <div className="space-y-4">
      {!rel ? <p className="text-xs text-slate-400">Carregando...</p> : (
        <>
          <div className="flex flex-wrap justify-end gap-2">
          <button type="button" disabled={!rel.colaboradores.length} onClick={() => rel && baixar(resumoParaCSV(rel.colaboradores), `hh_resumo_${sufixo}.csv`)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold hover:bg-emerald-500 disabled:opacity-40">
            <Download className="h-4 w-4" /> Excel — resumo
          </button>
          <button type="button" disabled={!rel.colaboradores.length} onClick={() => rel && baixar(sessoesParaCSV(rel.colaboradores), `hh_detalhado_${sufixo}.csv`)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/50 px-3 py-2 text-xs font-bold text-emerald-200 hover:bg-emerald-500/10 disabled:opacity-40">
            <Download className="h-4 w-4" /> Excel — cada entrada/saída
          </button>
          </div>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <Kpi icone={Users} rotulo="Colaboradores" valor={String(rel.resumo.pessoas)} />
            <Kpi icone={Timer} rotulo="Total de HH" valor={hm(rel.resumo.totalMinutos)} />
            <Kpi icone={Timer} rotulo="Média por pessoa" valor={hm(rel.resumo.mediaMinutosPorPessoa)} />
            <Kpi icone={UserCheck} rotulo="Trabalhando agora" valor={String(rel.resumo.trabalhandoAgora)} />
            <Kpi icone={PauseCircle} rotulo="Tempo parado" valor={hm(rel.resumo.minutosParado)} />
          </div>

          {mostrarGrafico && rel.colaboradores.length > 0 && (
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
              <h3 className="mb-2 text-[11px] font-black uppercase tracking-wide text-slate-300">Horas líquidas por colaborador (maior para menor)</h3>
              <ResponsiveContainer width="100%" height={Math.max(200, Math.min(rel.colaboradores.length, 15) * 28 + 30)}>
                <BarChart data={rel.colaboradores.slice(0, 15).map(c => ({ nome: c.nome, horas: Math.round((c.minutos / 60) * 10) / 10 }))}
                  layout="vertical" margin={{ top: 4, right: 48, bottom: 4, left: 4 }}>
                  <CartesianGrid horizontal={false} stroke="rgba(148,163,184,0.15)" />
                  <XAxis type="number" tick={{ fill: TEXTO_2, fontSize: 10 }} axisLine={false} tickLine={false} unit="h" />
                  <YAxis type="category" dataKey="nome" width={130} tick={{ fill: TEXTO, fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{ background: '#0f172a', border: '1px solid #334155', borderRadius: 12, fontSize: 12, color: TEXTO }}
                    cursor={{ fill: 'rgba(148,163,184,0.08)' }}
                    formatter={(v: number) => [hm(v * 60), 'Horas líquidas']}
                  />
                  <Bar dataKey="horas" fill={COR_BARRA} radius={[0, 4, 4, 0]} barSize={16} isAnimationActive={false}
                    label={{ position: 'right', fill: TEXTO, fontSize: 10, formatter: (v: number) => hm(v * 60) }} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          <div className="overflow-x-auto rounded-xl border border-slate-800">
            <table className="w-full min-w-[960px] text-xs">
              <thead className="bg-slate-900 text-[10px] uppercase tracking-wide text-slate-400">
                <tr>
                  <th className="px-3 py-2 text-left">Colaborador</th>
                  <th className="px-3 py-2 text-left">Função</th>
                  <th className="px-3 py-2 text-right">Horas líquidas</th>
                  <th className="px-3 py-2 text-right">Dias</th>
                  <th className="px-3 py-2 text-left">Ruas</th>
                  <th className="px-3 py-2 text-right">Processos</th>
                  <th className="px-3 py-2 text-right">Tempo parado</th>
                  <th className="px-3 py-2 text-right">Kg atribuído</th>
                  <th className="px-3 py-2 text-right">Kg/HH</th>
                  <th className="px-3 py-2 text-left">Agora</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {rel.colaboradores.length === 0 && (
                  <tr><td colSpan={11} className="px-3 py-6 text-center text-slate-500">Nenhuma hora apontada nesse período.</td></tr>
                )}
                {rel.colaboradores.map(c => (
                  <React.Fragment key={c.chave}>
                    <tr className="border-t border-slate-800/70 hover:bg-slate-900/50">
                      <td className="px-3 py-2 font-bold">{c.nome}</td>
                      <td className="px-3 py-2 text-slate-300">{c.funcoes.join(', ')}</td>
                      <td className="px-3 py-2 text-right font-mono font-bold text-emerald-300">{hm(c.minutos)}</td>
                      <td className="px-3 py-2 text-right">{c.dias}</td>
                      <td className="px-3 py-2">{c.ruas.join(', ')}</td>
                      <td className="px-3 py-2 text-right">{c.processos}</td>
                      <td className="px-3 py-2 text-right font-mono text-amber-300">{c.minutosParado ? hm(c.minutosParado) : '—'}</td>
                      <td className="px-3 py-2 text-right">{c.kgAtribuido ? c.kgAtribuido.toLocaleString('pt-BR') : '—'}</td>
                      <td className="px-3 py-2 text-right">{c.kgPorHH ? c.kgPorHH.toLocaleString('pt-BR') : '—'}</td>
                      <td className="px-3 py-2">
                        {c.trabalhandoAgora
                          ? <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">Rua {c.trabalhandoAgora}</span>
                          : <span className="text-slate-500">—</span>}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <button type="button" onClick={() => setAberto(a => (a === c.chave ? null : c.chave))}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2 py-1 text-[11px] font-bold hover:bg-slate-800">
                          Detalhar {aberto === c.chave ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                        </button>
                      </td>
                    </tr>
                    {aberto === c.chave && (
                      <tr><td colSpan={11} className="bg-slate-900/60 p-4"><Detalhe c={c} onVerProcesso={onVerProcesso} /></td></tr>
                    )}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
};


const Detalhe: React.FC<{ c: ColaboradorHH; onVerProcesso?: (numero: string) => void }> = ({ c, onVerProcesso }) => (
  <div className="space-y-4">
    <div className="grid gap-4 md:grid-cols-3">
      <Mini titulo="Horas por dia" linhas={c.porDia.map(d => [diaBR(d.dia), hm(d.minutos)])} />
      <Mini titulo="Horas por rua" linhas={c.porRua.map(r => [`Rua ${r.rua}`, hm(r.minutos)])} />
      <Mini titulo="Tempo parado por motivo" vazio="Sem pausas no período."
        linhas={c.pausas.map(p => [`${p.motivo} (${p.vezes}x)`, hm(p.minutos)])} />
    </div>
    <div className="text-[11px] text-slate-400">
      Primeira entrada: <b className="text-slate-200">{c.primeiraEntrada ? new Date(c.primeiraEntrada).toLocaleString('pt-BR') : '—'}</b>
      {' • '}Última saída: <b className="text-slate-200">{c.ultimaSaida ? new Date(c.ultimaSaida).toLocaleString('pt-BR') : '—'}</b>
    </div>
    <div className="overflow-x-auto rounded-lg border border-slate-800">
      <table className="w-full min-w-[820px] text-xs">
        <thead className="bg-slate-950 text-[10px] uppercase text-slate-400">
          <tr>
            <th className="px-2 py-1.5 text-left">Data</th><th className="px-2 py-1.5 text-left">Galpão / Rua</th>
            <th className="px-2 py-1.5 text-left">Processo</th><th className="px-2 py-1.5 text-left">Cliente</th>
            <th className="px-2 py-1.5 text-left">Função</th><th className="px-2 py-1.5 text-right">Início</th>
            <th className="px-2 py-1.5 text-right">Fim</th><th className="px-2 py-1.5 text-right">Almoço</th>
            <th className="px-2 py-1.5 text-right">Horas</th><th className="px-2 py-1.5 text-left">Situação / motivo</th>
          </tr>
        </thead>
        <tbody>
          {c.sessoes.map(s => (
            <tr key={s.id} className="border-t border-slate-800/60">
              <td className="px-2 py-1.5">{diaBR(s.dia)}</td>
              <td className="px-2 py-1.5">{s.galpao} • {s.rua}</td>
              <td className="px-2 py-1.5 font-bold">
                {onVerProcesso
                  ? <button type="button" onClick={() => onVerProcesso(s.processo)} title="Ver tudo deste processo"
                      className="font-bold text-sky-300 underline decoration-dotted underline-offset-2 hover:text-sky-200">#{s.processo}</button>
                  : `#${s.processo}`}
              </td>
              <td className="px-2 py-1.5">{s.cliente}</td>
              <td className="px-2 py-1.5 text-slate-300">{s.funcao}</td>
              <td className="px-2 py-1.5 text-right font-mono">{hora(s.inicio)}</td>
              <td className="px-2 py-1.5 text-right font-mono">{s.fim ? hora(s.fim) : <span className="text-emerald-300">trabalhando</span>}</td>
              <td className="px-2 py-1.5 text-right">{s.almocoMin ? `${s.almocoMin} min` : '—'}</td>
              <td className="px-2 py-1.5 text-right font-mono text-emerald-300">{hm(s.minutos)}</td>
              <td className="px-2 py-1.5 text-slate-300">
                {s.status === 'ATIVO' ? 'Trabalhando' : s.status === 'PAUSADO' ? `Pausou${s.motivo ? ` — ${s.motivo}` : ''}` : `Encerrado${s.motivo ? ` — ${s.motivo}` : ''}`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </div>
);

const Mini: React.FC<{ titulo: string; linhas: string[][]; vazio?: string }> = ({ titulo, linhas, vazio }) => (
  <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
    <h4 className="mb-1.5 text-[10px] font-black uppercase tracking-wide text-slate-400">{titulo}</h4>
    {linhas.length === 0 ? <p className="text-xs text-slate-500">{vazio ?? '—'}</p> : (
      <ul className="space-y-1 text-xs">
        {linhas.map(([a, b]) => (
          <li key={a} className="flex justify-between gap-2"><span className="text-slate-300">{a}</span><span className="font-mono font-bold">{b}</span></li>
        ))}
      </ul>
    )}
  </div>
);

const Kpi: React.FC<{ icone: React.ElementType; rotulo: string; valor: string }> = ({ icone: Icone, rotulo, valor }) => (
  <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
    <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-slate-400"><Icone className="h-3.5 w-3.5" /> {rotulo}</div>
    <div className="mt-1 text-lg font-black tabular-nums">{valor}</div>
  </div>
);
