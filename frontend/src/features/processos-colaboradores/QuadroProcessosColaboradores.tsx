/**
 * <QuadroProcessosColaboradores /> — primeiro quadro do BI Executivo.
 *
 * Na tela fica só a lista de processos (o nº do processo é o nosso ID). Clicar
 * nele abre tudo: caçamba, material, peso, quantas pessoas trabalharam, quem,
 * função e horas de cada uma e, para o Master, a correção.
 *
 * Indicadores, colaboradores e gráficos não somem: ficam no "Filtro avançado e
 * análises", que só abre quando alguém pede.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, ClipboardList, Filter, RefreshCw, Search, Users } from 'lucide-react';
import { api } from '../../api/client';
import { leituraPeriodica, lerOperacoes } from '../../lib/leituraOperacoes';
import { GALPOES } from '../funcoes/funcoesOperacionais';
import { ListaProcessos, type Situacao, type Snapshot } from '../historico-ruas/HistoricoRuasFinalizadas';
import { ListaColaboradores } from '../hh-colaborador/RelatorioHHColaboradores';
import { PainelBIAvancado } from '../bi-avancado/PainelBIAvancado';

const campo = 'rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white outline-none focus:border-emerald-400';
const dataISO = (diasAtras: number) => {
  const d = new Date();
  d.setDate(d.getDate() - diasAtras);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};


export const QuadroProcessosColaboradores: React.FC<{ isMaster: boolean }> = ({ isMaster }) => {
  const [dados, setDados] = useState<Snapshot | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [agora, setAgora] = useState(Date.now());
  const [analise, setAnalise] = useState(false);
  const [entradas, setEntradas] = useState(false);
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
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <section className="mb-6 space-y-4 rounded-2xl border border-sky-500/25 bg-slate-950/90 p-4 text-white shadow-xl sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-black">
            <ClipboardList className="h-5 w-5 text-sky-400" /> Processos
          </h2>
          <p className="text-xs text-slate-400">
            O nº do processo é o nosso ID. Clique nele para ver caçamba, material, peso, quem trabalhou e as horas de cada um
            {isMaster ? ' — e corrigir' : ''}.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setAnalise(v => !v)} aria-expanded={analise}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold ${analise ? 'bg-violet-600 text-white' : 'border border-violet-500/50 text-violet-200 hover:bg-violet-500/10'}`}>
            <Filter className="h-4 w-4" /> Filtro avançado e análises {analise ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
          <button type="button" onClick={recarregar} className="rounded-lg border border-slate-700 p-2 text-slate-300 hover:bg-slate-800" title="Atualizar">
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Filtros comuns às duas visões */}
      <div className="flex flex-wrap items-end gap-2">
          <label className="text-[10px] font-bold uppercase text-slate-400">Situação
            <select className={`${campo} mt-1 block`} value={situacao} onChange={e => setSituacao(e.target.value as Situacao)}>
              <option value="TODOS">Todos</option>
              <option value="ABERTO">Em execução / pausados</option>
              <option value="FINALIZADO">Finalizados</option>
            </select>
          </label>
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
          <button type="button" onClick={() => { setDe(''); setAte(''); }} title="Mostrar todas as datas"
            className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-[11px] font-bold text-slate-300 hover:bg-slate-800">Tudo</button>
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

      {/* Análise sob demanda: indicadores, colaboradores, gráficos e entradas/saídas. */}
      {analise && (
        <div className="space-y-3">
          <PainelBIAvancado embutido />
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
            <button type="button" onClick={() => setEntradas(v => !v)} aria-expanded={entradas}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-2 text-xs font-bold text-slate-200 hover:bg-slate-800">
              <Users className="h-4 w-4" /> {entradas ? 'Esconder' : 'Ver'} horas de cada colaborador por dia, rua e processo (usa as datas e a busca acima)
              {entradas ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </button>
            {entradas && (
              <div className="mt-3">
                {/* Sem datas escolhidas, usa os últimos 30 dias. */}
                <ListaColaboradores dados={dados} de={de || dataISO(29)} ate={ate || dataISO(0)} galpao={galpao} busca={busca} agora={agora}
                  onVerProcesso={verProcesso} />
              </div>
            )}
          </div>
        </div>
      )}

      <ListaProcessos dados={dados} recarregar={recarregar} isMaster={isMaster} filtros={{ galpao, de, ate, busca, situacao }} compacto />
    </section>
  );
};
