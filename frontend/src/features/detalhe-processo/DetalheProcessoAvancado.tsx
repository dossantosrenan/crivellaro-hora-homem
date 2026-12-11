/**
 * <DetalheProcessoAvancado /> — tudo sobre um processo, ao vivo (relógio com
 * segundos) ou finalizado: dados da caçamba, totais, cada pessoa (trabalhando /
 * parada, desde quando, motivo, tempo trabalhado e parado), linha do tempo e a
 * tabela de entradas/saídas. Usado no BI Executivo e em Ruas Finalizadas.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Clock, Coffee, Package, PauseCircle, PlayCircle, Scale, Timer, Users } from 'lucide-react';
import type { AlocacaoOperador, ProcessoCacamba } from '../../services/sessionAllocationEngine';
import { EquipeDoProcesso } from '../equipe-processo/EquipeDoProcesso';
import { detalharProcesso, hms, PessoaDetalhe } from './detalheProcesso';
import { inicioRealProcesso, minutosComEquipe } from '../finalizar-rua/fechamentoRuaEngine';

const hora = (ms: number) => new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const dataHora = (ms: number) => new Date(ms).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
const num = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });

interface Props {
  processo: ProcessoCacamba;
  alocacoes: AlocacaoOperador[];
  producaoKg?: Record<string, number>;
  /** Começa com a tabela de entradas/saídas escondida (abre num botão). */
  entradasRecolhidas?: boolean;
}

export const DetalheProcessoAvancado: React.FC<Props> = ({ processo, alocacoes, producaoKg, entradasRecolhidas = false }) => {
  const [verEntradas, setVerEntradas] = useState(!entradasRecolhidas);
  const finalizado = processo.status === 'FINALIZADO';
  const [agora, setAgora] = useState(Date.now());
  useEffect(() => {
    if (finalizado) return;
    const id = window.setInterval(() => setAgora(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [finalizado]);

  const sessoes = useMemo(() => alocacoes.map(a => ({
    id: a.id, colaborador: a.operador_nome, inicio: a.data_hora_inicio, fim: a.data_hora_fim,
    almocoMin: a.desconto_almoco_min || 0, status: a.status, motivo: a.motivo_parada,
  })), [alocacoes]);

  const fimProc = finalizado && processo.finalizado_em ? new Date(processo.finalizado_em).getTime() : null;
  const d = useMemo(() => detalharProcesso(sessoes, { agoraMs: agora, fimProcessoMs: fimProc }), [sessoes, agora, fimProc]);

  // Início real: se o Start ficou pendurado de outro dia, vale a 1ª entrada de alguém.
  const criado = inicioRealProcesso(processo, alocacoes);
  const abertoMs = (fimProc ?? agora) - criado;
  // Finalizado: "Tempo de rua" = tempo com alguém da equipe trabalhando (igual à lista).
  const tempoRuaMin = finalizado ? minutosComEquipe(alocacoes.filter(a => a.processo_id === processo.id), fimProc ?? agora) : null;
  const execMs = tempoRuaMin !== null ? tempoRuaMin * 60_000 : (processo.tempo_execucao_ms ?? 0) +
    (!finalizado && processo.status !== 'PAUSADO' && processo.execucao_iniciada_em ? agora - new Date(processo.execucao_iniciada_em).getTime() : 0);
  const hh = d.totalTrabalhadoMs / 3_600_000;
  const kgPorHH = finalizado && processo.peso_kg && hh > 0 ? processo.peso_kg / hh : null;

  // Escala da linha do tempo
  const ini = Math.min(criado, d.inicioMs ?? criado);
  const fimEscala = Math.max(fimProc ?? agora, ini + 60_000);
  const pct = (ms: number) => ((ms - ini) / (fimEscala - ini)) * 100;

  return (
    <div className="space-y-4 text-white">
      {/* Cabeçalho do processo */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-700 bg-slate-900/80 p-3">
        <div>
          <div className="text-lg font-black">Processo #{processo.numero_processo} — Rua {processo.rua}</div>
          <div className="text-sm text-slate-300">{processo.cliente_id}</div>
        </div>
        <div className="text-right">
          <span className={`inline-block rounded-full px-3 py-1 text-xs font-black uppercase ${
            finalizado ? 'bg-slate-700 text-slate-100' : processo.status === 'PAUSADO' ? 'bg-amber-300 text-slate-950' : 'bg-emerald-300 text-slate-950'}`}>
            {finalizado ? 'Finalizado' : processo.status === 'PAUSADO' ? '⏸ Pausado' : '● Em execução'}
          </span>
          {!finalizado && <div className="mt-1 font-mono text-2xl font-black tabular-nums">{hora(agora)}</div>}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
        <Info rotulo="Caçamba" valor={processo.cacamba} icone={Package} />
        <Info rotulo="Material" valor={`${processo.material}${processo.molhado ? ' (molhado)' : ' (seco)'}`} />
        <Info rotulo="Peso" valor={processo.peso_kg ? `${num(processo.peso_kg)} kg` : '—'} icone={Scale} />
        <Info rotulo="Galpão" valor={processo.galpao ?? '—'} />
        <Info rotulo="Aberto em" valor={dataHora(criado)} />
        <Info rotulo={finalizado ? 'Finalizado em' : 'Aberto há'} valor={finalizado && fimProc ? dataHora(fimProc) : hms(abertoMs)} destaque={!finalizado} />
        <Info rotulo={finalizado ? 'Tempo de rua' : 'Tempo em execução'} valor={hms(execMs)} icone={Timer} />
        <Info rotulo="Kg por HH" valor={kgPorHH ? num(kgPorHH) : '—'} />
      </div>

      {/* Resumo da equipe: quantos, quem, horas, paradas e produção de cada um neste processo. */}
      <TabelaColaboradoresProcesso pessoas={d.pessoas} producaoKg={producaoKg} totalMs={d.totalTrabalhadoMs} agora={fimProc ?? agora} />

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Grande rotulo="Trabalhando agora" valor={String(d.trabalhando)} cor="text-emerald-300" icone={PlayCircle} />
        <Grande rotulo="Parados agora" valor={String(d.parados)} cor="text-amber-300" icone={PauseCircle} />
        <Grande rotulo="Total trabalhado (HH)" valor={hms(d.totalTrabalhadoMs)} cor="text-white" icone={Clock} />
        <Grande rotulo="Total parado" valor={hms(d.totalParadoMs)} cor="text-amber-200" icone={Coffee} />
      </div>

      {/* Pessoas */}
      <div>
        <h4 className="mb-2 flex items-center gap-2 text-sm font-black uppercase text-sky-300"><Users className="h-4 w-4" /> Equipe ({d.pessoas.length})</h4>
        {d.pessoas.length === 0 ? <p className="text-sm text-slate-400">Nenhum colaborador apontado.</p> : (
          <div className="grid grid-cols-1 gap-2 lg:grid-cols-2">
            {d.pessoas.map(p => <CartaoPessoa key={p.chave} p={p} agora={fimProc ?? agora} kg={producaoKg?.[p.chave]} pct={pct} />)}
          </div>
        )}
        <div className="mt-1 flex flex-wrap gap-4 text-xs text-slate-400">
          <span><span className="mr-1 inline-block h-2.5 w-4 rounded bg-emerald-400 align-middle" />trabalhando</span>
          <span><span className="mr-1 inline-block h-2.5 w-4 rounded bg-amber-400 align-middle" />parado</span>
          <span>Linha do tempo de {hora(ini)} até {hora(fimEscala)}</span>
        </div>
      </div>

      {/* Tabela de entradas/saídas */}
      <div>
        {entradasRecolhidas ? (
          <button type="button" onClick={() => setVerEntradas(v => !v)} aria-expanded={verEntradas}
            className="mb-2 inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-black uppercase text-sky-300 hover:bg-slate-800">
            {verEntradas ? '▾' : '▸'} Todas as entradas e saídas (por dia)
          </button>
        ) : (
          <h4 className="mb-2 text-sm font-black uppercase text-sky-300">Todas as entradas e saídas</h4>
        )}
        {verEntradas && <EquipeDoProcesso sessoes={sessoes} fimDoProcesso={processo.finalizado_em} producaoKg={producaoKg} />}
      </div>
    </div>
  );
};

const CartaoPessoa: React.FC<{ p: PessoaDetalhe; agora: number; kg?: number; pct: (ms: number) => number }> = ({ p, agora, kg, pct }) => {
  const cor = p.situacao === 'TRABALHANDO' ? 'border-emerald-400/60' : p.situacao === 'PARADO' ? 'border-amber-400/60' : 'border-slate-700';
  return (
    <div className={`rounded-xl border-2 ${cor} bg-slate-900/70 p-3`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="text-base font-black">{p.nome}</div>
          <div className="text-xs text-slate-400">{p.funcao}</div>
        </div>
        <div className="text-right">
          {p.situacao === 'TRABALHANDO' && <span className="rounded-full bg-emerald-300 px-2.5 py-0.5 text-xs font-black text-slate-950">● TRABALHANDO</span>}
          {p.situacao === 'PARADO' && <span className="rounded-full bg-amber-300 px-2.5 py-0.5 text-xs font-black text-slate-950">⏸ PARADO</span>}
          {p.situacao === 'ENCERRADO' && <span className="rounded-full bg-slate-700 px-2.5 py-0.5 text-xs font-black">ENCERRADO</span>}
          {p.situacao !== 'ENCERRADO' && (
            <div className="mt-1 text-xs text-slate-300">
              {p.situacao === 'TRABALHANDO' ? 'trabalhando há' : 'parado há'} <b className="font-mono text-sm text-white">{hms(agora - p.desdeMs)}</b>
              <div className="text-xs text-slate-400">desde {hora(p.desdeMs)}</div>
            </div>
          )}
        </div>
      </div>
      {p.situacao === 'PARADO' && (
        <div className="mt-2 rounded-lg bg-amber-400/10 px-2 py-1 text-xs text-amber-200">Motivo: <b>{p.motivoAtual || 'não informado'}</b></div>
      )}
      <div className="mt-2 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
        <Mini rotulo="Total trabalhado" valor={hms(p.trabalhadoMs)} forte />
        <Mini rotulo="Total parado" valor={hms(p.paradoMs)} />
        <Mini rotulo="Almoço" valor={p.almocoMin ? `${p.almocoMin} min` : '—'} />
        <Mini rotulo={kg !== undefined ? 'Produção' : 'Entradas / paradas'} valor={kg !== undefined ? `${num(kg)} kg` : `${p.entradas} / ${p.paradas}`} />
      </div>
      {/* Linha do tempo */}
      <div className="relative mt-3 h-4 overflow-hidden rounded bg-slate-800">
        {p.trechos.map((tr, i) => (
          <div key={i} title={`${tr.tipo === 'TRABALHO' ? 'Trabalhando' : `Parado${tr.motivo ? ` — ${tr.motivo}` : ''}`}: ${hora(tr.inicioMs)} – ${hora(tr.fimMs)} (${hms(tr.fimMs - tr.inicioMs)})`}
            className={`absolute top-0 h-full ${tr.tipo === 'TRABALHO' ? 'bg-emerald-400' : 'bg-amber-400'}`}
            style={{ left: `${Math.max(0, pct(tr.inicioMs))}%`, width: `${Math.max(0.6, pct(tr.fimMs) - pct(tr.inicioMs))}%` }} />
        ))}
      </div>
      {p.trechos.some(tr => tr.tipo === 'PARADA') && (
        <ul className="mt-2 space-y-0.5 text-xs text-slate-300">
          {p.trechos.filter(tr => tr.tipo === 'PARADA').map((tr, i) => (
            <li key={i}>⏸ {hora(tr.inicioMs)} – {hora(tr.fimMs)} · <b>{hms(tr.fimMs - tr.inicioMs)}</b> · {tr.motivo || 'sem motivo'}</li>
          ))}
        </ul>
      )}
    </div>
  );
};

const Info: React.FC<{ rotulo: string; valor: string; icone?: React.ElementType; destaque?: boolean }> = ({ rotulo, valor, icone: I, destaque }) => (
  <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2">
    <div className="flex items-center gap-1 text-xs font-bold uppercase text-slate-400">{I && <I className="h-3 w-3" />}{rotulo}</div>
    <div className={`mt-0.5 text-sm font-black ${destaque ? 'font-mono text-emerald-300' : ''}`}>{valor}</div>
  </div>
);
const Grande: React.FC<{ rotulo: string; valor: string; cor: string; icone: React.ElementType }> = ({ rotulo, valor, cor, icone: I }) => (
  <div className="rounded-xl border border-slate-700 bg-slate-900/80 p-3">
    <div className="flex items-center gap-1 text-xs font-bold uppercase text-slate-400"><I className="h-4 w-4" />{rotulo}</div>
    <div className={`mt-1 font-mono text-xl font-black tabular-nums ${cor}`}>{valor}</div>
  </div>
);
const Mini: React.FC<{ rotulo: string; valor: string; forte?: boolean }> = ({ rotulo, valor, forte }) => (
  <div className="rounded-lg bg-slate-950/70 p-1.5">
    <div className="text-xs uppercase text-slate-400">{rotulo}</div>
    <div className={`font-mono tabular-nums ${forte ? 'text-sm font-black text-emerald-300' : 'font-bold'}`}>{valor}</div>
  </div>
);

/** Tabela "Colaboradores neste processo": uma linha por pessoa, com totais. */
const TabelaColaboradoresProcesso: React.FC<{ pessoas: PessoaDetalhe[]; producaoKg?: Record<string, number>; totalMs: number; agora: number }> = ({
  pessoas, producaoKg, totalMs, agora,
}) => {
  const motivos = (p: PessoaDetalhe) => [...new Set(p.trechos.filter(t => t.tipo === 'PARADA').map(t => t.motivo || 'sem motivo'))];
  const totParado = pessoas.reduce((t, p) => t + p.paradoMs, 0);
  const totParadas = pessoas.reduce((t, p) => t + p.paradas, 0);
  const totKg = pessoas.reduce((t, p) => t + (producaoKg?.[p.chave] ?? 0), 0);
  return (
    <div className="overflow-x-auto rounded-xl border border-sky-500/30 bg-slate-900/70">
      <h4 className="flex items-center gap-2 px-3 pt-3 text-sm font-black uppercase text-sky-300">
        <Users className="h-4 w-4" /> Colaboradores neste processo: {pessoas.length}
        <span className="text-xs font-bold normal-case text-slate-400">
          {totParadas ? `• ${totParadas} parada(s)` : '• sem paradas'}
        </span>
      </h4>
      {pessoas.length === 0 ? <p className="p-3 text-sm text-slate-400">Nenhum colaborador apontado.</p> : (
        <table className="mt-2 w-full min-w-[900px] text-xs">
          <thead className="bg-slate-950/70 text-xs uppercase tracking-wide text-slate-400">
            <tr>
              <th className="px-3 py-2 text-left">Colaborador</th>
              <th className="px-3 py-2 text-left">Função</th>
              <th className="px-3 py-2 text-right">Entrou</th>
              <th className="px-3 py-2 text-right">Saiu</th>
              <th className="px-3 py-2 text-right">Horas trabalhadas</th>
              <th className="px-3 py-2 text-right">% das horas</th>
              <th className="px-3 py-2 text-left">Paradas</th>
              <th className="px-3 py-2 text-right">Almoço</th>
              {producaoKg && <th className="px-3 py-2 text-right">Produção (kg)</th>}
              {producaoKg && <th className="px-3 py-2 text-right">Kg/HH</th>}
              <th className="px-3 py-2 text-left">Situação</th>
            </tr>
          </thead>
          <tbody>
            {pessoas.map(p => {
              const kg = producaoKg?.[p.chave];
              const h = p.trabalhadoMs / 3_600_000;
              const m = motivos(p);
              return (
                <tr key={p.chave} className="border-t border-slate-800/70">
                  <td className="px-3 py-2 font-bold">{p.nome}</td>
                  <td className="px-3 py-2 text-slate-300">{p.funcao}</td>
                  <td className="px-3 py-2 text-right font-mono">{dataHora(p.primeiraEntradaMs)}</td>
                  <td className="px-3 py-2 text-right font-mono">{p.ultimaSaidaMs ? dataHora(p.ultimaSaidaMs) : <span className="text-emerald-300">trabalhando</span>}</td>
                  <td className="px-3 py-2 text-right font-mono font-bold text-emerald-300">{hms(p.trabalhadoMs)}</td>
                  <td className="px-3 py-2 text-right">{totalMs > 0 ? `${Math.round((p.trabalhadoMs / totalMs) * 100)}%` : '—'}</td>
                  <td className="px-3 py-2">
                    {p.paradas
                      ? <span className="text-amber-200">{p.paradas}x • {hms(p.paradoMs)} <span className="text-slate-400">({m.join(', ')})</span></span>
                      : <span className="text-slate-500">sem paradas</span>}
                  </td>
                  <td className="px-3 py-2 text-right">{p.almocoMin ? `${p.almocoMin} min` : '—'}</td>
                  {producaoKg && <td className="px-3 py-2 text-right font-mono">{kg !== undefined ? num(kg) : '—'}</td>}
                  {producaoKg && <td className="px-3 py-2 text-right font-mono">{kg !== undefined && h > 0 ? num(kg / h) : '—'}</td>}
                  <td className="px-3 py-2">
                    {p.situacao === 'TRABALHANDO' ? <span className="text-emerald-300">Trabalhando</span>
                      : p.situacao === 'PARADO' ? <span className="text-amber-300">Parado há {hms(agora - p.desdeMs)}</span>
                      : <span className="text-slate-400">Encerrado</span>}
                  </td>
                </tr>
              );
            })}
            <tr className="border-t border-sky-500/40 bg-slate-950/60 font-black">
              <td className="px-3 py-2" colSpan={4}>Total ({pessoas.length} colaborador{pessoas.length === 1 ? '' : 'es'})</td>
              <td className="px-3 py-2 text-right font-mono text-emerald-300">{hms(totalMs)}</td>
              <td className="px-3 py-2 text-right">100%</td>
              <td className="px-3 py-2 text-amber-200">{totParadas ? `${totParadas}x • ${hms(totParado)}` : '—'}</td>
              <td />
              {producaoKg && <td className="px-3 py-2 text-right font-mono">{num(totKg)}</td>}
              {producaoKg && <td className="px-3 py-2 text-right font-mono">{totalMs > 0 ? num(totKg / (totalMs / 3_600_000)) : '—'}</td>}
              <td />
            </tr>
          </tbody>
        </table>
      )}
    </div>
  );
};
