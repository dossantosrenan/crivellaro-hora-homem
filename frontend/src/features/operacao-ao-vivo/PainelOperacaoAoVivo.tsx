/**
 * <PainelOperacaoAoVivo /> — quadro do BI Executivo com as ruas em execução e as
 * ruas livres, e quantas pessoas estão trabalhando, paradas ou sem trabalhar agora.
 * Os gráficos ficam no fim da tela, junto dos filtros (PainelBIAvancado).
 *
 * Lê o banco central (GET /api/operations) a cada 15 s e atualiza os
 * cronômetros a cada segundo. Não grava nada.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { Activity, AlertTriangle, CircleDashed, Clock, Gauge, PauseCircle, RefreshCw, Scale, Timer, UserX, Users } from 'lucide-react';
import { leituraPeriodica, lerOperacoes } from '../../lib/leituraOperacoes';
import type { AlocacaoOperador, ProcessoCacamba } from '../../services/sessionAllocationEngine';
import { GALPOES } from '../funcoes/funcoesOperacionais';
import { DetalheProcessoAvancado } from '../detalhe-processo/DetalheProcessoAvancado';
import { useColaboradoresCadastrados } from '../colaboradores/ColaboradoresSugestoes';
import { nomeBase } from '../hh-colaborador/hhColaboradorEngine';
import { calcularOperacaoAoVivo, Fatia, Periodo, RuaAoVivo } from './operacaoAoVivoEngine';

// Paleta categórica validada para fundo escuro (ordem fixa, nunca reciclada).
export const SERIES = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'];
const TEXTO = '#cbd5e1';
const TEXTO_2 = '#94a3b8';
const GRADE = 'rgba(148,163,184,0.15)';
const SUPERFICIE = '#0f172a';

const hm = (min: number) => `${Math.floor(Math.max(0, min) / 60)}h ${String(Math.round(Math.max(0, min) % 60)).padStart(2, '0')}m`;
const num = (v: number) => v.toLocaleString('pt-BR');

const tooltipEstilo = {
  contentStyle: { background: SUPERFICIE, border: '1px solid #334155', borderRadius: 12, fontSize: 12, color: TEXTO },
  itemStyle: { color: TEXTO },
  labelStyle: { color: TEXTO_2, fontWeight: 700 },
  cursor: { fill: 'rgba(148,163,184,0.08)' },
};

interface Snapshot { processos: ProcessoCacamba[]; alocacoes: AlocacaoOperador[] }

export const PainelOperacaoAoVivo: React.FC = () => {
  const [dados, setDados] = useState<Snapshot | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [atualizadoEm, setAtualizadoEm] = useState<number | null>(null);
  const [agora, setAgora] = useState(Date.now());
  const [periodo, setPeriodo] = useState<Periodo>('hoje');
  const [galpao, setGalpao] = useState<string>('');
  const [ruaAberta, setRuaAberta] = useState<string | null>(null);
  const cadastro = useColaboradoresCadastrados();
  const [maisIndicadores, setMaisIndicadores] = useState(false);

  const carregar = useCallback(async () => {
    try {
      setDados(await lerOperacoes<Snapshot>());
      setAtualizadoEm(Date.now());
      setErro(null);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Falha ao ler o banco central.');
    }
  }, []);

  useEffect(() => {
    const parar = leituraPeriodica(carregar, 15000);
    const relogio = window.setInterval(() => setAgora(Date.now()), 1000);
    return () => { parar(); window.clearInterval(relogio); };
  }, [carregar]);

  const op = useMemo(
    () => (dados ? calcularOperacaoAoVivo(dados.processos, dados.alocacoes, { agoraMs: agora, periodo, galpao: galpao || null }) : null),
    [dados, agora, periodo, galpao]
  );

  // Pessoas agora: trabalhando, paradas (em pausa) e cadastradas que não estão em nenhuma rua.
  const pessoasAgora = useMemo(() => {
    if (!dados || !op) return null;
    const abertos = new Set(op.ruas.filter(r => r.processo).map(r => r.processo!.id));
    const chave = (n: string) => nomeBase(n).toLowerCase();
    const trabalhando = new Set<string>(), parados = new Set<string>();
    for (const a of dados.alocacoes) {
      if (!abertos.has(a.processo_id)) continue;
      if (a.status === 'ATIVO' && !a.data_hora_fim) trabalhando.add(chave(a.operador_nome));
      else if (a.status === 'PAUSADO') parados.add(chave(a.operador_nome));
    }
    for (const n of trabalhando) parados.delete(n);
    const semTrabalhar = cadastro.filter(c => !trabalhando.has(chave(c.nome)) && !parados.has(chave(c.nome)));
    return { trabalhando: trabalhando.size, parados: parados.size, semTrabalhar: semTrabalhar.length, temCadastro: cadastro.length > 0 };
  }, [dados, op, cadastro]);

  const rotuloPeriodo = periodo === 'hoje' ? 'hoje' : periodo === '7d' ? 'últimos 7 dias' : 'últimos 30 dias';

  return (
    <section className="mb-6 space-y-4 rounded-2xl border border-emerald-500/25 bg-slate-950/90 p-4 text-white shadow-xl sm:p-5">
      {/* Cabeçalho + filtros (uma linha, acima dos gráficos) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-black">
            <span className="relative flex h-2.5 w-2.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-400" />
            </span>
            Ruas em execução e ruas livres — ao vivo
          </h2>
          <p className="text-[11px] text-slate-400">
            {new Date(agora).toLocaleString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            {atualizadoEm && ` • dados do banco central há ${Math.round((agora - atualizadoEm) / 1000)}s`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Segmentado
            valor={galpao}
            opcoes={[{ v: '', r: 'Todos' }, ...GALPOES.map(g => ({ v: g, r: g }))]}
            onChange={setGalpao}
            rotulo="Galpão"
          />
          <Segmentado
            valor={periodo}
            opcoes={[{ v: 'hoje', r: 'Hoje' }, { v: '7d', r: '7 dias' }, { v: '30d', r: '30 dias' }]}
            onChange={v => setPeriodo(v as Periodo)}
            rotulo="Período"
          />
          <button type="button" onClick={carregar} className="rounded-lg border border-slate-700 p-2 text-slate-300 hover:bg-slate-800" title="Atualizar agora">
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </div>

      {erro && <p className="rounded-lg bg-rose-500/10 p-2 text-xs text-rose-300">{erro}</p>}
      {!op ? (
        <p className="text-xs text-slate-400">Carregando operação...</p>
      ) : (
        <>
          {/* KPIs */}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <Kpi icone={Activity} rotulo="Ruas em execução" valor={`${op.kpis.ruasExecutando}/${op.ruas.length}`} destaque />
            <Kpi icone={CircleDashed} rotulo="Ruas livres" valor={String(op.kpis.ruasLivres)} />
            <Kpi icone={PauseCircle} rotulo="Ruas pausadas" valor={String(op.kpis.ruasPausadas)} />
            <Kpi icone={Users} rotulo="Colaboradores trabalhando" valor={String(pessoasAgora?.trabalhando ?? op.kpis.pessoasTrabalhando)} destaque />
            <Kpi icone={PauseCircle} rotulo="Colaboradores parados" valor={String(pessoasAgora?.parados ?? op.kpis.pessoasPausa)} detalhe="em pausa numa rua" alerta={(pessoasAgora?.parados ?? 0) > 0} />
            <Kpi icone={UserX} rotulo="Sem trabalhar" valor={pessoasAgora?.temCadastro ? String(pessoasAgora.semTrabalhar) : '—'}
              detalhe={pessoasAgora?.temCadastro ? 'cadastrados fora das ruas' : 'cadastre os colaboradores'} />
            {maisIndicadores && <>
            <Kpi icone={Timer} rotulo={`HH ${rotuloPeriodo}`} valor={hm(op.kpis.hhPeriodoMin)} />
            <Kpi icone={Scale} rotulo={`Kg finalizado`} valor={num(op.kpis.kgPeriodo)} detalhe={`${op.kpis.processosFinalizados} processo(s)`} />
            <Kpi icone={Gauge} rotulo="Kg por HH" valor={num(op.kpis.kgPorHH)} />
            <Kpi icone={Clock} rotulo="Tempo médio de rua" valor={hm(op.kpis.tempoMedioRuaMin)} />
            <Kpi icone={AlertTriangle} rotulo="Horas esquecidas" valor={String(op.kpis.alertas)} alerta={op.kpis.alertas > 0} />
            </>}
          </div>

          <button type="button" onClick={() => setMaisIndicadores(v => !v)} aria-expanded={maisIndicadores}
            className="text-[11px] font-bold text-slate-400 underline decoration-dotted underline-offset-2 hover:text-slate-200">
            {maisIndicadores ? 'Esconder indicadores do período' : `Mais indicadores (${rotuloPeriodo}): HH, kg, kg/HH, tempo médio de rua, horas esquecidas`}
          </button>

          {/* As 24 ruas num relance: livre, executando ou pausada. Clique numa ocupada para ver o processo. */}
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6 lg:grid-cols-8 xl:grid-cols-12">
            {op.ruas.map(r => (
              <button key={r.rua} type="button" disabled={!r.processo}
                onClick={() => setRuaAberta(ruaAberta === r.rua ? null : r.rua)}
                title={r.processo ? `#${r.processo.numero_processo} • ${r.processo.cliente_id} — clique para ver o processo` : 'Rua livre'}
                className={`rounded-lg border px-2 py-1.5 text-left ${ESTADO[r.estado].classe} ${ruaAberta === r.rua ? 'ring-2 ring-sky-400' : ''} ${r.processo ? 'hover:brightness-125' : 'cursor-default'}`}>
                <div className="text-xs font-black text-white">{r.rua}</div>
                <div className="truncate text-[10px] font-bold">{r.processo ? `#${r.processo.numero_processo}` : 'Livre'}</div>
                {r.processo && <div className="text-[10px]">{r.pessoasAtivas} pessoa(s)</div>}
              </button>
            ))}
          </div>

          {/* Ruas ocupadas agora (as livres estão no quadro acima) */}
          {op.ruas.some(r => r.processo) && (
          <div className="overflow-x-auto rounded-xl border border-slate-800">
            <table className="w-full min-w-[760px] text-xs">
              <thead className="bg-slate-900 text-[10px] uppercase tracking-wide text-slate-400">
                <tr>
                  <th className="px-3 py-2 text-left">Rua</th>
                  <th className="px-3 py-2 text-left">Estado</th>
                  <th className="px-3 py-2 text-left">Processo / Cliente</th>
                  <th className="px-3 py-2 text-left">Material</th>
                  <th className="px-3 py-2 text-right">Pessoas</th>
                  <th className="px-3 py-2 text-right">Aberta há</th>
                  <th className="px-3 py-2 text-right">Em execução</th>
                  <th className="px-3 py-2 text-right">HH acumulada</th>
                </tr>
              </thead>
              <tbody>
                {[...op.ruas].filter(r => r.processo).sort(ordemRuas).map(r => (
                  <React.Fragment key={r.rua}>
                    <LinhaRua r={r} aberta={ruaAberta === r.rua} onClick={r.processo ? () => setRuaAberta(ruaAberta === r.rua ? null : r.rua) : undefined} />
                    {ruaAberta === r.rua && r.processo && (
                      <tr>
                        <td colSpan={8} className="bg-slate-950 px-3 py-4">
                          <DetalheProcessoAvancado
                            processo={dados?.processos.find(p => p.id === r.processo!.id) ?? r.processo}
                            alocacoes={(dados?.alocacoes ?? []).filter(a => a.processo_id === r.processo!.id)}
                          />
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>
          )}

        </>
      )}
    </section>
  );
};

const ordemRuas = (a: RuaAoVivo, b: RuaAoVivo) => {
  const peso = { EXECUTANDO: 0, PAUSADA: 1, LIVRE: 2 } as const;
  return peso[a.estado] - peso[b.estado] || b.abertaHaMin - a.abertaHaMin || a.rua.localeCompare(b.rua);
};

const ESTADO = {
  EXECUTANDO: { rotulo: 'Executando', classe: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40' },
  PAUSADA: { rotulo: 'Pausada', classe: 'bg-amber-500/15 text-amber-300 border-amber-500/40' },
  LIVRE: { rotulo: 'Livre', classe: 'bg-slate-800/60 text-slate-400 border-slate-700' },
} as const;

const LinhaRua: React.FC<{ r: RuaAoVivo; aberta?: boolean; onClick?: () => void }> = ({ r, aberta, onClick }) => (
  <tr onClick={onClick} title={onClick ? 'Clique para ver tudo deste processo' : undefined}
    className={`border-t border-slate-800/70 ${r.estado === 'LIVRE' ? 'text-slate-500' : ''} ${onClick ? 'cursor-pointer hover:bg-slate-800/60' : ''} ${aberta ? 'bg-slate-800/80' : ''}`}>
    <td className="px-3 py-2 font-black">{onClick && <span className="mr-1 text-sky-300">{aberta ? '▾' : '▸'}</span>}{r.rua}</td>
    <td className="px-3 py-2">
      <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${ESTADO[r.estado].classe}`}>
        {ESTADO[r.estado].rotulo}
      </span>
      {r.alertaHoraEsquecida && (
        <span className="ml-1 inline-flex items-center gap-1 text-[10px] font-bold text-amber-300" title="Hora aberta há mais de 12h">
          <AlertTriangle className="h-3 w-3" /> +12h
        </span>
      )}
    </td>
    <td className="px-3 py-2">
      {r.processo ? (
        <>
          <span className="font-bold text-sky-300 underline decoration-dotted">#{r.processo.numero_processo}</span>
          <span className="text-slate-400"> • {r.processo.cliente_id}{r.processo.galpao ? ` • ${r.processo.galpao}` : ''}</span>
        </>
      ) : '—'}
    </td>
    <td className="px-3 py-2">{r.processo?.material ?? '—'}</td>
    <td className="px-3 py-2 text-right">
      {r.processo ? <><b className="text-white">{r.pessoasAtivas}</b>{r.pessoasPausa > 0 && <span className="text-amber-300"> +{r.pessoasPausa} pausa</span>}</> : '—'}
    </td>
    <td className="px-3 py-2 text-right font-mono">{r.processo ? hm(r.abertaHaMin) : '—'}</td>
    <td className="px-3 py-2 text-right font-mono">{r.processo ? hm(r.execucaoMin) : '—'}</td>
    <td className="px-3 py-2 text-right font-mono text-emerald-300">{r.processo ? hm(r.hhProcessoMin) : '—'}</td>
  </tr>
);

const Kpi: React.FC<{ icone: React.ElementType; rotulo: string; valor: string; detalhe?: string; destaque?: boolean; alerta?: boolean }> = ({
  icone: Icone, rotulo, valor, detalhe, destaque, alerta,
}) => (
  <div className={`rounded-xl border p-3 ${alerta ? 'border-amber-500/50 bg-amber-500/10' : destaque ? 'border-emerald-500/30 bg-emerald-950/40' : 'border-slate-800 bg-slate-900/70'}`}>
    <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-slate-400">
      <Icone className="h-3.5 w-3.5" /> {rotulo}
    </div>
    <div className="mt-1 text-xl font-black tabular-nums">{valor}</div>
    {detalhe && <div className="text-[10px] text-slate-400">{detalhe}</div>}
  </div>
);

const Segmentado: React.FC<{ valor: string; opcoes: { v: string; r: string }[]; onChange: (v: string) => void; rotulo: string }> = ({
  valor, opcoes, onChange, rotulo,
}) => (
  <div className="flex items-center gap-1 rounded-xl border border-slate-800 bg-slate-900 p-1" role="group" aria-label={rotulo}>
    {opcoes.map(o => (
      <button
        key={o.v}
        type="button"
        onClick={() => onChange(o.v)}
        className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${valor === o.v ? 'bg-emerald-600 text-white' : 'text-slate-300 hover:bg-slate-800'}`}
      >
        {o.r}
      </button>
    ))}
  </div>
);

export const Cartao: React.FC<{ titulo: string; vazio?: boolean; textoVazio?: string; children: React.ReactNode }> = ({ titulo, vazio, textoVazio, children }) => (
  <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
    <h3 className="mb-2 text-[11px] font-black uppercase tracking-wide text-slate-300">{titulo}</h3>
    {vazio ? <p className="flex h-[220px] items-center justify-center px-4 text-center text-xs text-slate-500">{textoVazio ?? 'Sem dados no momento.'}</p> : children}
  </div>
);

/** Barras horizontais ordenadas do maior para o menor (uma série = uma cor). */
export const BarrasHorizontais: React.FC<{ dados: Fatia[]; cor: string; unidade: string }> = ({ dados, cor, unidade }) => {
  const altura = Math.max(220, dados.length * 30 + 30);
  return (
    <ResponsiveContainer width="100%" height={altura}>
      <BarChart data={dados} layout="vertical" margin={{ top: 4, right: 40, bottom: 4, left: 4 }}>
        <CartesianGrid horizontal={false} stroke={GRADE} />
        <XAxis type="number" tick={{ fill: TEXTO_2, fontSize: 10 }} axisLine={false} tickLine={false} allowDecimals />
        <YAxis type="category" dataKey="nome" width={110} tick={{ fill: TEXTO, fontSize: 11 }} axisLine={false} tickLine={false} />
        <Tooltip {...tooltipEstilo} formatter={(v: number) => [`${num(v)} ${unidade}`, '']} separator="" />
        <Bar
          dataKey="valor"
          fill={cor}
          radius={[0, 4, 4, 0]}
          barSize={16}
          label={{ position: 'right', fill: TEXTO, fontSize: 10, formatter: (v: number) => num(v) }}
          isAnimationActive={false}
        />
      </BarChart>
    </ResponsiveContainer>
  );
};

/** Pizza (rosca) com legenda — fatias em ordem fixa da paleta, no máx. 6 (resto = "Outros"). */
export const Pizza: React.FC<{ dados: Fatia[]; unidade: string }> = ({ dados, unidade }) => (
  <ResponsiveContainer width="100%" height={220}>
    <PieChart>
      <Pie
        data={dados}
        dataKey="valor"
        nameKey="nome"
        innerRadius={50}
        outerRadius={80}
        paddingAngle={2}
        stroke={SUPERFICIE}
        strokeWidth={2}
        isAnimationActive={false}
      >
        {dados.map((f, i) => <Cell key={f.nome} fill={SERIES[i % SERIES.length]} />)}
      </Pie>
      <Tooltip
        {...tooltipEstilo}
        formatter={(v: number, nome: string) => {
          const total = dados.reduce((t, f) => t + f.valor, 0);
          return [`${num(v)} ${unidade} (${total ? Math.round((v / total) * 100) : 0}%)`, nome];
        }}
      />
      <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11, color: TEXTO }} />
    </PieChart>
  </ResponsiveContainer>
);
