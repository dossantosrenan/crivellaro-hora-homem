/** Seção que começa fechada — usada para o painel antigo do BI não confundir com zeros. */
import React, { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';

export const SecaoRecolhivel: React.FC<{ titulo: string; descricao?: string; children: React.ReactNode }> = ({ titulo, descricao, children }) => {
  const [aberto, setAberto] = useState(false);
  return (
    <div className="mt-2">
      <button
        type="button"
        onClick={() => setAberto(a => !a)}
        className="flex w-full items-center justify-between rounded-xl border border-slate-700 bg-slate-950/80 px-4 py-3 text-left text-white hover:bg-slate-900"
      >
        <span>
          <span className="block text-xs font-black">{titulo}</span>
          {descricao && <span className="block text-[11px] text-slate-400">{descricao}</span>}
        </span>
        {aberto ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
      </button>
      {aberto && <div className="mt-3">{children}</div>}
    </div>
  );
};
