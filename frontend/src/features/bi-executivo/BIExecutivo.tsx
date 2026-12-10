/**
 * <BIExecutivo /> — a aba BI Executivo abre com 4 botões (Ruas em execução, Manual, Monte, Umidade).
 * Cada botão abre o painel SÓ daquele processo, com filtros e gráficos próprios.
 * Só o painel escolhido é montado (e lê o banco): a tela fica leve.
 *
 * - Ruas em execução: o BI das ruas de antes, sem mudança (processos + 24 ruas).
 * - Manual: o mesmo BI, só com os processos lançados à mão.
 * - Monte / Umidade: o resumo que ficava no fim da aba Monte & Umidade, com filtros e gráficos.
 */
import React, { useEffect, useState } from 'react';
import { ClipboardEdit, Droplets, Mountain, Truck } from 'lucide-react';
import { api } from '../../api/client';
import { QuadroProcessosColaboradores } from '../processos-colaboradores/QuadroProcessosColaboradores';
import { PainelOperacaoAoVivo } from '../operacao-ao-vivo/PainelOperacaoAoVivo';
import { BIMonteUmidade } from './BIMonteUmidade';

type ProcessoBI = 'ruas' | 'manual' | 'monte' | 'umidade';

// Mesmos botões (e cores) das abas do Iniciar Processo.
const BOTOES: { id: ProcessoBI; titulo: string; desc: string; icon: React.ElementType; ativo: string; icone: string }[] = [
  { id: 'ruas', titulo: 'Ruas em execução', desc: 'Processos das ruas e as 24 ruas', icon: Truck,
    ativo: 'border-emerald-400 bg-slate-900 ring-1 ring-emerald-400/40', icone: 'bg-emerald-500/15 text-emerald-300' },
  { id: 'manual', titulo: 'Manual', desc: 'Processos lançados à mão', icon: ClipboardEdit,
    ativo: 'border-amber-400 bg-slate-900 ring-1 ring-amber-400/40', icone: 'bg-amber-500/15 text-amber-300' },
  { id: 'monte', titulo: 'Monte', desc: 'Execuções e pesagem do monte', icon: Mountain,
    ativo: 'border-cyan-400 bg-slate-900 ring-1 ring-cyan-400/40', icone: 'bg-cyan-500/15 text-cyan-300' },
  { id: 'umidade', titulo: 'Umidade', desc: 'Execuções e pesagem da umidade', icon: Droplets,
    ativo: 'border-sky-400 bg-slate-900 ring-1 ring-sky-400/40', icone: 'bg-sky-500/15 text-sky-300' },
];

/** IDs dos processos lançados à mão (lidos uma vez ao abrir o Manual). */
function useIdsManuais(ativo: boolean) {
  const [ids, setIds] = useState<Set<string> | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => {
    if (!ativo) return;
    let vivo = true;
    api.get<{ ids: string[] }>('/operations/lancamento-manual/processos')
      .then(r => { if (vivo) { setIds(new Set(r.ids)); setErro(null); } })
      .catch(e => { if (vivo) setErro(e instanceof Error ? e.message : 'Não foi possível ler os lançamentos manuais.'); });
    return () => { vivo = false; };
  }, [ativo]);
  return { ids, erro };
}

export const BIExecutivo: React.FC<{ isMaster: boolean }> = ({ isMaster }) => {
  const [escolha, setEscolha] = useState<ProcessoBI | null>(null);
  const manual = useIdsManuais(escolha === 'manual');

  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="Processo do BI Executivo" className="grid grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-4">
        {BOTOES.map(b => {
          const Icone = b.icon;
          const ativo = escolha === b.id;
          return (
            <button key={b.id} type="button" role="tab" aria-selected={ativo} onClick={() => setEscolha(ativo ? null : b.id)}
              className={`flex items-center gap-2 rounded-2xl border p-2.5 text-left shadow-lg transition sm:gap-3 sm:p-3 ${
                ativo ? b.ativo : 'border-slate-800 bg-slate-900/90 hover:border-slate-600'}`}>
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${b.icone}`}><Icone className="h-5 w-5" /></span>
              <span className="min-w-0">
                <span className={`block text-xs font-black sm:text-sm ${ativo ? 'text-white' : 'text-slate-300'}`}>{b.titulo}</span>
                <span className="hidden text-[11px] text-slate-400 sm:block">{b.desc}</span>
              </span>
            </button>
          );
        })}
      </div>

      {!escolha && (
        <p className="rounded-2xl border border-slate-800 bg-slate-950/80 px-4 py-6 text-center text-sm font-semibold text-slate-300">
          Escolha acima o processo que quer ver. Cada um tem os seus próprios filtros e gráficos.
        </p>
      )}

      {escolha === 'ruas' && (
        <>
          {/* O BI das ruas, igual era antes. */}
          <QuadroProcessosColaboradores isMaster={isMaster} />
          <PainelOperacaoAoVivo />
        </>
      )}
      {escolha === 'manual' && (
        manual.erro ? <p className="rounded-lg bg-rose-500/10 p-3 text-xs text-rose-300">{manual.erro}</p>
          : !manual.ids ? <p className="rounded-2xl border border-slate-800 bg-slate-950/80 p-4 text-xs text-slate-400">Carregando lançamentos manuais...</p>
          : <QuadroProcessosColaboradores isMaster={isMaster} somenteIds={manual.ids} titulo="Processos lançados à mão (Manual)" />
      )}
      {escolha === 'monte' && <BIMonteUmidade key="monte" tipo="MONTE" />}
      {escolha === 'umidade' && <BIMonteUmidade key="umidade" tipo="UMIDADE" />}
    </div>
  );
};
