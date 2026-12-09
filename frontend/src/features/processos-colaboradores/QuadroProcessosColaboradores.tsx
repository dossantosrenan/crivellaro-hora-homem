/**
 * <QuadroProcessosColaboradores /> — primeiro quadro do BI Executivo.
 *
 * Junta, sem repetir, o que antes ficava em dois quadros: a "Correção de
 * processos" (lista de processos do Master) e a "Hora-homem por colaborador".
 * Tudo se liga pelo número do processo: os mesmos filtros valem para as duas
 * visões, e clicar no nº do processo (inclusive no detalhe de um colaborador)
 * abre tudo o que aconteceu nele — dados, equipe, entradas/saídas por dia e,
 * para o Master, a correção.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ClipboardList, RefreshCw, Search, Users } from 'lucide-react';
import { api } from '../../api/client';
import { leituraPeriodica, lerOperacoes } from '../../lib/leituraOperacoes';
import { GALPOES } from '../funcoes/funcoesOperacionais';
import { ListaProcessos, type Situacao, type Snapshot } from '../historico-ruas/HistoricoRuasFinalizadas';
import { ListaColaboradores } from '../hh-colaborador/RelatorioHHColaboradores';

const campo = 'rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white outline-none focus:border-emerald-400';
const dataISO = (diasAtras: number) => {
  const d = new Date();
  d.setDate(d.getDate() - diasAtras);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

type Visao = 'processos' | 'colaboradores';

export const QuadroProcessosColaboradores: React.FC<{ isMaster: boolean }> = ({ isMaster }) => {
  const [dados, setDados] = useState<Snapshot | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [agora, setAgora] = useState(Date.now());
  const [visao, setVisao] = useState<Visao>('processos');
  const [de, setDe] = useState(dataISO(0));
  const [ate, setAte] = useState(dataISO(0));
  const [galpao, setGalpao] = useState('');
  const [busca, setBusca] = useState('');
  const [situacao, setSituacao] = useState<Situacao>('TODOS');

  const aplicar = (d: Snapshot) => { setDados(d); setAgora(Date.now()); setErro(null); };
  const falhar = (e: unknown) => setErro(e instanceof Error ? e.message : 'Falha ao ler o banco central.');
  // Leitura periódica compartilhada com os outros quadros do BI.
  const ler = useCallback(async () => { try { aplicar(await lerOperacoes<Snapshot>()); } catch (e) { falhar(e); } }, []);
  // Depois de uma correção do Master: lê direto do banco, sem reaproveitar leitura antiga.
  const recarregar = useCallback(async () => { try { aplicar(await api.get<Snapshot>('/operations')); } catch (e) { falhar(e); } }, []);
  useEffect(() => leituraPeriodica(ler, 30000), [ler]);

  /** Do detalhe de um colaborador para o processo: mostra o processo com todas as datas. */
  const verProcesso = (numero: string) => {
    setBusca(numero);
    setSituacao('TODOS');
    setDe('');
    setAte('');
    setVisao('processos');
  };

  return (
    <section className="mb-6 space-y-4 rounded-2xl border border-sky-500/25 bg-slate-950/90 p-4 text-white shadow-xl sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-black">
            <ClipboardList className="h-5 w-5 text-sky-400" /> Processos e colaboradores
          </h2>
          <p className="text-xs text-slate-400">
            Tudo ligado pelo número do processo. Clique no nº do processo para ver tudo o que aconteceu nele
            {isMaster ? ' e corrigir' : ''}.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-xl border border-slate-800 bg-slate-900 p-1" role="tablist" aria-label="Visão">
            {([['processos', 'Por processo', ClipboardList], ['colaboradores', 'Por colaborador', Users]] as const).map(([v, r, Icone]) => (
              <button key={v} type="button" role="tab" aria-selected={visao === v} onClick={() => setVisao(v)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold ${visao === v ? 'bg-emerald-600 text-white' : 'text-slate-300 hover:bg-slate-800'}`}>
                <Icone className="h-3.5 w-3.5" /> {r}
              </button>
            ))}
          </div>
          <button type="button" onClick={recarregar} className="rounded-lg border border-slate-700 p-2 text-slate-300 hover:bg-slate-800" title="Atualizar">
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Filtros comuns às duas visões */}
      <div className="flex flex-wrap items-end gap-2">
        {visao === 'processos' && (
          <label className="text-[10px] font-bold uppercase text-slate-400">Situação
            <select className={`${campo} mt-1 block`} value={situacao} onChange={e => setSituacao(e.target.value as Situacao)}>
              <option value="TODOS">Todos</option>
              <option value="ABERTO">Em execução / pausados</option>
              <option value="FINALIZADO">Finalizados</option>
            </select>
          </label>
        )}
        <label className="text-[10px] font-bold uppercase text-slate-400">Galpão
          <select className={`${campo} mt-1 block`} value={galpao} onChange={e => setGalpao(e.target.value)}>
            <option value="">Todos</option>
            {GALPOES.map(g => <option key={g}>{g}</option>)}
          </select>
        </label>
        <label className="text-[10px] font-bold uppercase text-slate-400">De
          <input type="date" className={`${campo} mt-1 block`} value={de} max={ate || undefined} onChange={e => setDe(e.target.value)} />
        </label>
        <label className="text-[10px] font-bold uppercase text-slate-400">Até
          <input type="date" className={`${campo} mt-1 block`} value={ate} min={de || undefined} onChange={e => setAte(e.target.value)} />
        </label>
        <div className="flex flex-wrap gap-1">
          {([['Hoje', 0, 0], ['Ontem', 1, 1], ['7 dias', 6, 0], ['30 dias', 29, 0]] as const).map(([r, a, b]) => (
            <button key={r} type="button" onClick={() => { setDe(dataISO(a)); setAte(dataISO(b)); }}
              className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-[11px] font-bold text-slate-300 hover:bg-slate-800">{r}</button>
          ))}
          {visao === 'processos' && (
            <button type="button" onClick={() => { setDe(''); setAte(''); }} title="Mostrar todas as datas"
              className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-[11px] font-bold text-slate-300 hover:bg-slate-800">Tudo</button>
          )}
        </div>
        <label className="min-w-[220px] flex-1 text-[10px] font-bold uppercase text-slate-400">Buscar
          <div className="relative mt-1">
            <Search className="absolute left-2 top-2 h-3.5 w-3.5 text-slate-500" />
            <input className={`${campo} w-full pl-7`} value={busca} onChange={e => setBusca(e.target.value)}
              placeholder="Nº do processo, caçamba, cliente, rua ou colaborador" />
          </div>
        </label>
      </div>

      {erro && <p className="rounded-lg bg-rose-500/10 p-2 text-xs text-rose-300">{erro}</p>}

      {visao === 'processos' ? (
        <ListaProcessos dados={dados} recarregar={recarregar} isMaster={isMaster} filtros={{ galpao, de, ate, busca, situacao }} />
      ) : (
        // A visão por colaborador precisa de um período: sem datas, usa os últimos 30 dias.
        <ListaColaboradores dados={dados} de={de || dataISO(29)} ate={ate || dataISO(0)} galpao={galpao} busca={busca} agora={agora}
          onVerProcesso={verProcesso} />
      )}
    </section>
  );
};
