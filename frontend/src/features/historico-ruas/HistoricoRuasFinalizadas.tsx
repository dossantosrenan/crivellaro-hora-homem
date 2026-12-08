/**
 * <HistoricoRuasFinalizadas /> — histórico oficial de ruas finalizadas.
 * Lê o banco central (GET /api/operations): o mesmo em todos os aparelhos e
 * já com as correções feitas pelo Master. Somente leitura.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronUp, Clock, Download, Gauge, RefreshCw, Scale, Search, Timer } from 'lucide-react';
import { api } from '../../api/client';
import type { AlocacaoOperador, ProcessoCacamba } from '../../services/sessionAllocationEngine';
import { GALPOES } from '../funcoes/funcoesOperacionais';
import { formatarMinutos } from '../finalizar-rua/fechamentoRuaEngine';
import { historicoParaCSV, montarHistorico } from './historicoRuasEngine';
import { EquipeDoProcesso } from '../equipe-processo/EquipeDoProcesso';

interface Snapshot { processos: ProcessoCacamba[]; alocacoes: AlocacaoOperador[] }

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

export const HistoricoRuasFinalizadas: React.FC = () => {
  const [dados, setDados] = useState<Snapshot | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [galpao, setGalpao] = useState('');
  const [de, setDe] = useState(diasAtras(6));
  const [ate, setAte] = useState(hojeISO());
  const [busca, setBusca] = useState('');
  const [aberto, setAberto] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      setDados(await api.get<Snapshot>('/operations'));
      setErro(null);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Falha ao ler o banco central.');
    }
    setCarregando(false);
  }, []);

  useEffect(() => { carregar(); }, [carregar]);

  const historico = useMemo(
    () => (dados ? montarHistorico(dados.processos, dados.alocacoes, { galpao, de, ate, busca }) : null),
    [dados, galpao, de, ate, busca]
  );

  const exportar = () => {
    if (!historico) return;
    const blob = new Blob([historicoParaCSV(historico.itens)], { type: 'text/csv;charset=utf-8' });
    const a = Object.assign(document.createElement('a'), {
      href: URL.createObjectURL(blob),
      download: `ruas_finalizadas_${de}_a_${ate}.csv`,
    });
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <section className="space-y-4 rounded-2xl border border-emerald-500/25 bg-slate-950/90 p-4 text-white shadow-xl sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-black">
            <CheckCircle2 className="h-5 w-5 text-emerald-400" /> Ruas finalizadas
          </h2>
          <p className="text-xs text-slate-400">Histórico oficial do banco central — igual em todos os aparelhos e já com as correções do Master.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={carregar} className="rounded-lg border border-slate-700 p-2 text-slate-300 hover:bg-slate-800" title="Atualizar">
            <RefreshCw className={`h-4 w-4 ${carregando ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            disabled={!historico || historico.itens.length === 0}
            onClick={exportar}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold hover:bg-emerald-500 disabled:opacity-40"
          >
            <Download className="h-4 w-4" /> Exportar para Excel
          </button>
        </div>
      </div>

      {/* Filtros */}
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-[10px] font-bold uppercase text-slate-400">Galpão
          <select className={`${campo} mt-1 block`} value={galpao} onChange={e => setGalpao(e.target.value)}>
            <option value="">Todos</option>
            {GALPOES.map(g => <option key={g}>{g}</option>)}
          </select>
        </label>
        <label className="text-[10px] font-bold uppercase text-slate-400">De
          <input type="date" className={`${campo} mt-1 block`} value={de} max={ate} onChange={e => setDe(e.target.value)} />
        </label>
        <label className="text-[10px] font-bold uppercase text-slate-400">Até
          <input type="date" className={`${campo} mt-1 block`} value={ate} min={de} onChange={e => setAte(e.target.value)} />
        </label>
        <div className="flex gap-1">
          {[['Hoje', 0], ['7 dias', 6], ['30 dias', 29]].map(([r, n]) => (
            <button key={r} type="button" onClick={() => { setDe(diasAtras(n as number)); setAte(hojeISO()); }}
              className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-[11px] font-bold text-slate-300 hover:bg-slate-800">
              {r}
            </button>
          ))}
        </div>
        <label className="min-w-[220px] flex-1 text-[10px] font-bold uppercase text-slate-400">Buscar
          <div className="relative mt-1">
            <Search className="absolute left-2 top-2 h-3.5 w-3.5 text-slate-500" />
            <input className={`${campo} w-full pl-7`} value={busca} onChange={e => setBusca(e.target.value)}
              placeholder="Processo, caçamba, cliente, rua ou colaborador" />
          </div>
        </label>
      </div>

      {erro && <p className="rounded-lg bg-rose-500/10 p-2 text-xs text-rose-300">{erro}</p>}

      {historico && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <Kpi icone={CheckCircle2} rotulo="Ruas finalizadas" valor={String(historico.resumo.ruas)} />
            <Kpi icone={Scale} rotulo="Total kg" valor={historico.resumo.totalKg.toLocaleString('pt-BR')} />
            <Kpi icone={Timer} rotulo="Total HH" valor={formatarMinutos(historico.resumo.totalMinutosHH)} />
            <Kpi icone={Gauge} rotulo="Kg por HH" valor={historico.resumo.kgPorHH.toLocaleString('pt-BR')} />
            <Kpi icone={Clock} rotulo="Tempo médio de rua" valor={formatarMinutos(historico.resumo.duracaoMediaMin)} />
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-800">
            <table className="w-full min-w-[900px] text-xs">
              <thead className="bg-slate-900 text-[10px] uppercase tracking-wide text-slate-400">
                <tr>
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
                  <tr><td colSpan={11} className="px-3 py-6 text-center text-slate-500">Nenhuma rua finalizada nesse filtro.</td></tr>
                )}
                {historico.itens.map(i => {
                  const p = i.processo;
                  const exp = aberto === p.id;
                  return (
                    <React.Fragment key={p.id}>
                      <tr className="border-t border-slate-800/70 hover:bg-slate-900/50">
                        <td className="px-3 py-2">{new Date(p.finalizado_em!).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</td>
                        <td className="px-3 py-2 font-black">{p.rua}<span className="ml-1 text-[10px] font-normal text-slate-500">{p.galpao ?? 'G2'}</span></td>
                        <td className="px-3 py-2">
                          <button type="button" onClick={() => setAberto(exp ? null : p.id)} title="Ver quem trabalhou neste processo"
                            className="inline-flex items-center gap-1 font-bold text-sky-300 underline decoration-dotted underline-offset-2 hover:text-sky-200">
                            #{p.numero_processo}
                            {exp ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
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
                          <button type="button" onClick={() => setAberto(exp ? null : p.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2 py-1 text-[11px] font-bold hover:bg-slate-800">
                            Equipe {exp ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                          </button>
                        </td>
                      </tr>
                      {exp && (
                        <tr>
                          <td colSpan={11} className="bg-slate-900/60 px-6 py-3">
                            <h4 className="mb-2 text-[11px] font-black uppercase tracking-wide text-sky-300">
                              Equipe do processo #{p.numero_processo} — Rua {p.rua} • {p.cliente_id}
                            </h4>
                            <EquipeDoProcesso
                              fimDoProcesso={p.finalizado_em}
                              producaoKg={Object.fromEntries(i.colaboradores.map(c => [c.chave, c.producaoKg]))}
                              sessoes={(dados?.alocacoes ?? [])
                                .filter(a => a.processo_id === p.id)
                                .map(a => ({
                                  id: a.id,
                                  colaborador: a.operador_nome,
                                  inicio: a.data_hora_inicio,
                                  fim: a.data_hora_fim,
                                  almocoMin: a.desconto_almoco_min || 0,
                                  status: a.status,
                                  motivo: a.motivo_parada,
                                }))}
                            />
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
    </section>
  );
};

const Kpi: React.FC<{ icone: React.ElementType; rotulo: string; valor: string }> = ({ icone: Icone, rotulo, valor }) => (
  <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
    <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-slate-400"><Icone className="h-3.5 w-3.5" /> {rotulo}</div>
    <div className="mt-1 text-lg font-black tabular-nums">{valor}</div>
  </div>
);
