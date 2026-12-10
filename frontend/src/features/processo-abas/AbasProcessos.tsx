/**
 * Abas padrão dos 4 processos (Rua, Manual, Monte, Umidade) — as mesmas em todo o site:
 *  - Iniciar Processo (só lançar), Em Execução (o que está rodando), Ruas Finalizadas
 *    (o que já terminou) e BI Executivo.
 * Mesmo tamanho, mesmas cores, mesmo efeito ao passar o mouse.
 */
import React, { useState } from 'react';
import { ClipboardEdit, Droplets, Mountain, Truck, Users } from 'lucide-react';

export type IdAba = 'ruas' | 'manual' | 'monte' | 'umidade' | 'cadastros';

export interface AbaDef { id: IdAba; titulo?: string; desc: string }

const BASE: Record<IdAba, { titulo: string; icon: React.ElementType; ativo: string; icone: string; hover: string }> = {
  ruas: { titulo: 'Rua', icon: Truck, ativo: 'border-emerald-400 bg-slate-900 ring-2 ring-emerald-400/40', icone: 'bg-emerald-500/15 text-emerald-300', hover: 'hover:border-emerald-300' },
  manual: { titulo: 'Manual', icon: ClipboardEdit, ativo: 'border-amber-400 bg-slate-900 ring-2 ring-amber-400/40', icone: 'bg-amber-500/15 text-amber-300', hover: 'hover:border-amber-300' },
  monte: { titulo: 'Monte', icon: Mountain, ativo: 'border-cyan-400 bg-slate-900 ring-2 ring-cyan-400/40', icone: 'bg-cyan-500/15 text-cyan-300', hover: 'hover:border-cyan-300' },
  umidade: { titulo: 'Umidade', icon: Droplets, ativo: 'border-sky-400 bg-slate-900 ring-2 ring-sky-400/40', icone: 'bg-sky-500/15 text-sky-300', hover: 'hover:border-sky-300' },
  cadastros: { titulo: 'Cadastros', icon: Users, ativo: 'border-violet-400 bg-slate-900 ring-2 ring-violet-400/40', icone: 'bg-violet-500/15 text-violet-300', hover: 'hover:border-violet-300' },
};

/** Só os botões (o BI usa sozinho: lá dá para desmarcar e não mostrar nada). */
export const BotoesAbas: React.FC<{
  abas: AbaDef[];
  valor: IdAba | null;
  onEscolher: (id: IdAba) => void;
  rotulo: string;
  contagem?: Partial<Record<IdAba, number | null>>;
}> = ({ abas, valor, onEscolher, rotulo, contagem }) => (
  <div role="tablist" aria-label={rotulo} className={`grid grid-cols-2 gap-2 sm:gap-3 ${abas.length > 4 ? 'sm:grid-cols-3 xl:grid-cols-5' : 'xl:grid-cols-4'}`}>
    {abas.map(a => {
      const b = BASE[a.id];
      const Icone = b.icon;
      const ativo = valor === a.id;
      const n = contagem?.[a.id];
      return (
        <button
          key={a.id}
          type="button"
          role="tab"
          aria-selected={ativo}
          onClick={() => onEscolher(a.id)}
          className={`group flex items-center gap-3 rounded-2xl border-2 p-3 text-left shadow-lg transition-all duration-150 hover:-translate-y-0.5 hover:bg-slate-800 hover:shadow-xl active:translate-y-0 active:scale-[0.98] sm:p-4 ${
            ativo ? b.ativo : `border-slate-600 bg-slate-900/90 ${b.hover}`
          }`}
        >
          <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-transform duration-150 group-hover:scale-110 ${b.icone}`}>
            <Icone className="h-6 w-6" />
          </span>
          <span className="min-w-0 flex-1">
            <span className={`flex items-center gap-2 text-base font-black ${ativo ? 'text-white' : 'text-slate-200 group-hover:text-white'}`}>
              {a.titulo ?? b.titulo}
              {n != null && (
                <span className={`rounded-full px-2 py-0.5 text-xs font-black ${n > 0 ? 'bg-emerald-400 text-slate-950' : 'bg-slate-700 text-slate-300'}`}>{n}</span>
              )}
            </span>
            <span className="hidden text-sm text-slate-400 group-hover:text-slate-200 sm:block">{a.desc}</span>
          </span>
        </button>
      );
    })}
  </div>
);

/**
 * Abas com conteúdo. manterMontadas: as abas escondidas continuam montadas (nada do que foi
 * digitado se perde ao trocar). Sem isso, só a aba escolhida carrega (tela mais leve).
 */
export const AbasProcessos: React.FC<{
  abas: AbaDef[];
  conteudo: Partial<Record<IdAba, React.ReactNode>>;
  chave: string;
  rotulo: string;
  manterMontadas?: boolean;
  contagem?: Partial<Record<IdAba, number | null>>;
}> = ({ abas, conteudo, chave, rotulo, manterMontadas = false, contagem }) => {
  const [aba, setAba] = useState<IdAba>(() => {
    try {
      const v = localStorage.getItem(chave);
      if (v && abas.some(a => a.id === v)) return v as IdAba;
    } catch { /* sem armazenamento */ }
    return abas[0].id;
  });
  const escolher = (id: IdAba) => {
    setAba(id);
    try { localStorage.setItem(chave, id); } catch { /* sem armazenamento */ }
  };
  return (
    <div className="space-y-4">
      <BotoesAbas abas={abas} valor={aba} onEscolher={escolher} rotulo={rotulo} contagem={contagem} />
      {manterMontadas
        ? abas.map(a => <div key={a.id} role="tabpanel" hidden={aba !== a.id}>{conteudo[a.id]}</div>)
        : <div role="tabpanel">{conteudo[aba]}</div>}
    </div>
  );
};
