/**
 * <CartaoEmExecucao /> — o mesmo cartão para tudo que está rodando (Rua, Manual, Monte e Umidade),
 * na tela "Em Execução". Clicar abre o Centro de Operação daquele item.
 */
import React from 'react';
import { ChevronRight } from 'lucide-react';

export type SituacaoCartao = 'execucao' | 'pausado' | 'start' | 'rascunho';

const SELO: Record<SituacaoCartao, { texto: string; classe: string; borda: string }> = {
  execucao: { texto: '● Em execução', classe: 'bg-emerald-300 text-slate-950', borda: 'border-emerald-400/70 hover:border-emerald-300 hover:bg-emerald-950/40' },
  pausado: { texto: '⏸ Parado', classe: 'bg-amber-300 text-slate-950', borda: 'border-amber-400/70 hover:border-amber-300 hover:bg-amber-950/40' },
  start: { texto: '▶ Start dado', classe: 'bg-sky-300 text-slate-950', borda: 'border-dashed border-sky-400/70 hover:border-sky-300 hover:bg-sky-950/40' },
  rascunho: { texto: '✎ Em lançamento', classe: 'bg-amber-200 text-slate-950', borda: 'border-amber-400/50 hover:border-amber-300 hover:bg-amber-950/40' },
};

export const CartaoEmExecucao: React.FC<{
  titulo: string;
  subtitulo?: string;
  situacao: SituacaoCartao;
  /** Detalhe da parada / do selo (ex.: "Almoço"). */
  seloExtra?: string;
  linhas: (string | null | undefined | false)[];
  acao?: string;
  onClick?: () => void;
}> = ({ titulo, subtitulo, situacao, seloExtra, linhas, acao = 'Abrir Centro de Operação', onClick }) => {
  const s = SELO[situacao];
  const conteudo = (
    <>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-xl font-black leading-tight text-white">{titulo}</div>
          {subtitulo && <div className="truncate text-sm font-bold text-slate-300">{subtitulo}</div>}
        </div>
        <span className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-black uppercase tracking-wide ${s.classe}`}>
          {s.texto}{seloExtra ? ` · ${seloExtra}` : ''}
        </span>
      </div>
      <ul className="mt-3 space-y-1 text-sm text-slate-300">
        {linhas.filter(Boolean).map((l, i) => <li key={i} className="truncate">{l}</li>)}
      </ul>
      {onClick && (
        <div className="mt-3 flex items-center justify-end gap-1 text-sm font-black text-emerald-300 group-hover:text-white">
          {acao} <ChevronRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
        </div>
      )}
    </>
  );
  const base = `group block w-full rounded-2xl border-2 bg-slate-900/90 p-4 text-left shadow-lg transition-all duration-150 ${s.borda}`;
  return onClick ? (
    <button type="button" onClick={onClick} className={`${base} hover:-translate-y-0.5 hover:shadow-xl active:translate-y-0 active:scale-[0.99]`}>
      {conteudo}
    </button>
  ) : (
    <div className={base}>{conteudo}</div>
  );
};

/** Grade padrão dos cartões. */
export const GradeCartoes: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">{children}</div>
);

/** Aviso padrão de lista vazia. */
export const ListaVazia: React.FC<{ texto: string }> = ({ texto }) => (
  <p className="rounded-xl border border-slate-800 bg-slate-900/60 px-4 py-6 text-center text-sm font-semibold text-slate-400">{texto}</p>
);
