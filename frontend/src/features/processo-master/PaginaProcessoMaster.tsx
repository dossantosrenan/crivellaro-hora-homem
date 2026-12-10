/**
 * <PaginaProcessoMaster tipo="ruas|manual|monte|umidade" /> — as 4 abas do Master (pedido do
 * Renan, dez/2026): Rua, Manual, Monte e Umidade, cada uma com 3 partes:
 *   Livres (lançar / dar start) · Em execução · Finalizados.
 * São as mesmas telas de antes, só organizadas por assunto: nada foi apagado.
 * Só a parte escolhida carrega (tela leve). A última parte usada fica lembrada no aparelho.
 */
import React, { useState } from 'react';
import { Activity, CheckCircle2, ClipboardEdit, Droplets, Mountain, PlayCircle, Truck } from 'lucide-react';
import { DynamicProcessManager } from '../../components/processo/DynamicProcessManager';
import { LancamentoManual } from '../lancamento-manual/LancamentoManual';
import { MonteUmidade } from '../monte-umidade/MonteUmidade';
import { HistoricoRuasFinalizadas } from '../historico-ruas/HistoricoRuasFinalizadas';
import { useIdsManuais } from '../em-execucao/useIdsManuais';
import { CabecalhoPagina } from '../../components/ui/CabecalhoPagina';

export type TipoProcessoMaster = 'ruas' | 'manual' | 'monte' | 'umidade';
type Parte = 'livres' | 'execucao' | 'finalizados';

const INFO: Record<TipoProcessoMaster, { titulo: string; icone: React.ElementType; desc: string; partes: Record<Parte, string>; cor: string }> = {
  ruas: { titulo: 'Rua', icone: Truck, cor: 'emerald', desc: 'As 24 ruas: livres para começar, em execução e finalizadas.',
    partes: { livres: 'Ruas livres', execucao: 'Em execução', finalizados: 'Ruas finalizadas' } },
  manual: { titulo: 'Manual', icone: ClipboardEdit, cor: 'amber', desc: 'As 5 posições do lançamento manual, o que está em execução e o que já terminou.',
    partes: { livres: 'Manual livre', execucao: 'Em execução', finalizados: 'Manual finalizado' } },
  monte: { titulo: 'Monte', icone: Mountain, cor: 'cyan', desc: 'Lançar equipes do monte, acompanhar as que estão trabalhando e ver as finalizadas.',
    partes: { livres: 'Livre (lançar)', execucao: 'Em execução', finalizados: 'Montes finalizados' } },
  umidade: { titulo: 'Umidade', icone: Droplets, cor: 'sky', desc: 'Lançar equipes da umidade, acompanhar as que estão trabalhando e ver as finalizadas.',
    partes: { livres: 'Livre (lançar)', execucao: 'Em execução', finalizados: 'Umidade finalizada' } },
};

const ICONE_PARTE: Record<Parte, React.ElementType> = { livres: PlayCircle, execucao: Activity, finalizados: CheckCircle2 };
const ATIVO: Record<string, string> = {
  emerald: 'border-emerald-400 bg-emerald-500/20 text-white ring-2 ring-emerald-400/40',
  amber: 'border-amber-400 bg-amber-500/20 text-white ring-2 ring-amber-400/40',
  cyan: 'border-cyan-400 bg-cyan-500/20 text-white ring-2 ring-cyan-400/40',
  sky: 'border-sky-400 bg-sky-500/20 text-white ring-2 ring-sky-400/40',
};

interface Props { tipo: TipoProcessoMaster; galpao: string; perfil: string; usuario: string }

const Carregando: React.FC = () => (
  <p className="rounded-xl border border-slate-800 bg-slate-950/80 p-4 text-sm font-semibold text-slate-300">Carregando...</p>
);
const Caixa: React.FC<{ cor: string; children: React.ReactNode }> = ({ cor, children }) => (
  <section className={`rounded-2xl border ${cor} bg-slate-950/90 p-4 text-white shadow-xl sm:p-5`}>{children}</section>
);

export const PaginaProcessoMaster: React.FC<Props> = ({ tipo, galpao, perfil, usuario }) => {
  const info = INFO[tipo];
  const chave = `@crivellaro:parte_${tipo}_v1`;
  const [parte, setParte] = useState<Parte>(() => {
    try { const v = localStorage.getItem(chave); if (v === 'livres' || v === 'execucao' || v === 'finalizados') return v; } catch { /* sem armazenamento */ }
    return 'livres';
  });
  const escolher = (p: Parte) => { setParte(p); try { localStorage.setItem(chave, p); } catch { /* sem armazenamento */ } };
  // Rua e Manual se separam pelos processos lançados à mão.
  const manual = useIdsManuais(tipo === 'ruas' || tipo === 'manual');
  const idsProntos = manual.ids !== null || manual.erro !== null;
  const isMaster = perfil === 'Master';

  const conteudo = (): React.ReactNode => {
    if (tipo === 'monte' || tipo === 'umidade') {
      const t = tipo === 'monte' ? 'MONTE' : 'UMIDADE';
      const modo = parte === 'livres' ? 'lancar' : parte;
      return <MonteUmidade key={`${t}-${modo}`} tipo={t} modo={modo} usuario={usuario} perfil={perfil} galpaoPadrao={galpao} />;
    }
    if (tipo === 'ruas') {
      if (parte === 'livres') return <DynamicProcessManager galpao={galpao} perfil={perfil} />;
      if (!idsProntos) return <Carregando />;
      if (parte === 'execucao') {
        return (
          <Caixa cor="border-emerald-500/30">
            <DynamicProcessManager galpao={galpao} perfil={perfil} modo="execucao" filtro={{ excluirIds: manual.ids, titulo: 'Ruas em execução' }} />
          </Caixa>
        );
      }
      return <HistoricoRuasFinalizadas isMaster={isMaster} excluirIds={manual.ids} titulo="Ruas finalizadas" />;
    }
    // Manual
    if (parte === 'livres') return <LancamentoManual galpaoPadrao={galpao} />;
    if (parte === 'execucao') {
      return (
        <div className="space-y-4">
          <LancamentoManual galpaoPadrao={galpao} modo="execucao" />
          <Caixa cor="border-amber-500/30">
            {manual.ids
              ? <DynamicProcessManager galpao={galpao} perfil={perfil} modo="execucao" filtro={{ somenteIds: manual.ids, titulo: 'Processos do Manual lançados e ainda abertos' }} />
              : manual.erro ? <p className="text-sm text-rose-300">{manual.erro}</p> : <Carregando />}
          </Caixa>
        </div>
      );
    }
    return manual.ids
      ? <HistoricoRuasFinalizadas isMaster={isMaster} somenteIds={manual.ids} titulo="Manual finalizado" />
      : manual.erro ? <p className="rounded-xl bg-rose-500/10 p-4 text-sm text-rose-300">{manual.erro}</p> : <Carregando />;
  };

  return (
    <div className="space-y-4">
      <CabecalhoPagina icone={info.icone} titulo={info.titulo} descricao={info.desc} />
      <div role="tablist" aria-label={`Partes de ${info.titulo}`} className="grid grid-cols-3 gap-2 sm:gap-3">
        {(['livres', 'execucao', 'finalizados'] as Parte[]).map(p => {
          const Icone = ICONE_PARTE[p];
          const ativo = parte === p;
          return (
            <button key={p} type="button" role="tab" aria-selected={ativo} onClick={() => escolher(p)}
              className={`group flex items-center justify-center gap-2 rounded-2xl border-2 px-3 py-3 text-base font-black shadow-lg transition-all duration-150 hover:-translate-y-0.5 hover:shadow-xl active:translate-y-0 active:scale-[0.98] sm:py-4 sm:text-lg ${
                ativo ? ATIVO[info.cor] : 'border-slate-600 bg-slate-900/90 text-slate-200 hover:border-slate-300 hover:bg-slate-800 hover:text-white'
              }`}>
              <Icone className="h-5 w-5 shrink-0 transition-transform group-hover:scale-110" />
              <span className="truncate">{info.partes[p]}</span>
            </button>
          );
        })}
      </div>
      {conteudo()}
    </div>
  );
};
