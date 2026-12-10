import React from 'react';

/** Cabeçalho padrão das telas (mesmo tamanho de título e texto em todo o site). */
export const CabecalhoPagina: React.FC<{ icone: React.ElementType; titulo: string; descricao?: string; children?: React.ReactNode }> = ({
  icone: Icone, titulo, descricao, children,
}) => (
  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-700 bg-slate-950/90 px-4 py-3 text-white shadow-xl sm:px-5">
    <div className="flex items-center gap-3">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-300">
        <Icone className="h-6 w-6" />
      </span>
      <div>
        <h1 className="text-xl font-black leading-tight">{titulo}</h1>
        {descricao && <p className="text-sm text-slate-300">{descricao}</p>}
      </div>
    </div>
    {children}
  </div>
);
