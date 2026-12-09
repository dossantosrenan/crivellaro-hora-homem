/**
 * <BarraInteligente /> — a barra de botões inteligentes do Centro de Operação
 * (Execução, Tirar Foto, Pausar/Retomar, Lançar Almoço, Editar Tudo, Excluir,
 * Finalizar Rua, Alterar/Editar, Fechar Tela) para usar em outras telas:
 * fichas "Dados do processo" (rua e Manual) e registros do Monte & Umidade.
 *
 * Só desenha os botões e avisa qual foi tocado (onAcao); cada tela decide o que
 * fazer. Nenhum botão fica "morto": quando falta algo, a tela mostra o motivo.
 */
import React from 'react';
import { Camera, Clock, Edit3, Flag, Pencil, PauseCircle, Play, Trash2, UtensilsCrossed, X } from 'lucide-react';

export type AcaoInteligente =
  | 'foto' | 'pausar' | 'retomar' | 'almoco' | 'editarTudo' | 'excluir' | 'finalizar' | 'editar' | 'fechar';

const hm = (m: number) => `${Math.floor(m / 60)}h ${String(Math.round(m % 60)).padStart(2, '0')}m`;

interface Props {
  onAcao: (acao: AcaoInteligente) => void;
  /** Minutos de execução (null = não mostra o relógio). */
  execucaoMin?: number | null;
  /** true = mostra "Retomar Operação" no lugar de "Pausar Operação". */
  pausada?: boolean;
  /** Botões que não existem nesta tela. */
  ocultar?: AcaoInteligente[];
  rotuloFinalizar?: string;
  className?: string;
}

const BOTOES: { acao: AcaoInteligente; rotulo: string; cor: string; Icone: React.ElementType }[] = [
  { acao: 'foto', rotulo: 'Tirar Foto (Câmera)', cor: 'bg-sky-600 hover:bg-sky-500 text-white', Icone: Camera },
  { acao: 'pausar', rotulo: 'Pausar Operação', cor: 'bg-amber-500 hover:bg-amber-400 text-slate-950', Icone: PauseCircle },
  { acao: 'retomar', rotulo: 'Retomar Operação', cor: 'bg-emerald-600 hover:bg-emerald-500 text-white', Icone: Play },
  { acao: 'almoco', rotulo: 'Lançar Almoço', cor: 'bg-orange-600 hover:bg-orange-500 text-white', Icone: UtensilsCrossed },
  { acao: 'editarTudo', rotulo: 'Editar Tudo (Master)', cor: 'bg-violet-600 hover:bg-violet-500 text-white', Icone: Pencil },
  { acao: 'excluir', rotulo: 'Excluir', cor: 'bg-rose-600 hover:bg-rose-500 text-white', Icone: Trash2 },
  { acao: 'finalizar', rotulo: 'Finalizar Rua', cor: 'bg-emerald-700 hover:bg-emerald-600 text-white', Icone: Flag },
  { acao: 'editar', rotulo: 'Alterar / Editar', cor: 'bg-slate-800 hover:bg-slate-700 text-white', Icone: Edit3 },
  { acao: 'fechar', rotulo: 'Fechar Tela', cor: 'border border-rose-500/40 bg-rose-600/20 text-rose-200 hover:bg-rose-600/30', Icone: X },
];

export const BarraInteligente: React.FC<Props> = ({ onAcao, execucaoMin, pausada, ocultar = [], rotuloFinalizar, className = '' }) => (
  <div className={`flex flex-wrap items-center gap-2 ${className}`}>
    {execucaoMin !== undefined && execucaoMin !== null && (
      <div className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs font-bold text-emerald-300">
        <Clock className="h-4 w-4" /> Execução: {hm(execucaoMin)}
      </div>
    )}
    {BOTOES.filter(b => !ocultar.includes(b.acao) && (pausada ? b.acao !== 'pausar' : b.acao !== 'retomar')).map(({ acao, rotulo, cor, Icone }) => (
      <button key={acao} type="button" onClick={() => onAcao(acao)}
        className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-black ${cor}`}>
        <Icone className="h-4 w-4" /> {acao === 'finalizar' && rotuloFinalizar ? rotuloFinalizar : rotulo}
      </button>
    ))}
  </div>
);
