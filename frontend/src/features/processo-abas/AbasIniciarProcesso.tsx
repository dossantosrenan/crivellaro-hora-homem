/**
 * <AbasIniciarProcesso /> — organiza a tela "Iniciar Processo (Caçamba)" em abas,
 * uma por demanda (Ruas em execução, Manual, Monte, Umidade, Cadastros), para a página não
 * ficar poluída. Só reorganiza: cada aba mostra o mesmo componente de antes.
 *
 * As abas inativas continuam montadas (só ficam ocultas), assim nada do que foi
 * digitado se perde ao trocar de aba. A última aba usada fica lembrada no aparelho.
 */
import React, { useState } from 'react';
import { ClipboardEdit, Droplets, Mountain, Truck, Users } from 'lucide-react';

export type AbaProcesso = 'ruas' | 'manual' | 'monte' | 'umidade' | 'cadastros';

const ABAS: { id: AbaProcesso; titulo: string; desc: string; icon: React.ElementType; cor: string }[] = [
  { id: 'ruas', titulo: 'Ruas em execução', desc: 'Iniciar processo e acompanhar as ruas', icon: Truck, cor: 'emerald' },
  { id: 'manual', titulo: 'Manual', desc: 'Lançamento manual (posições 1 a 5)', icon: ClipboardEdit, cor: 'amber' },
  { id: 'monte', titulo: 'Monte', desc: 'Registro e pesagem do monte', icon: Mountain, cor: 'cyan' },
  { id: 'umidade', titulo: 'Umidade', desc: 'Registro e pesagem da umidade', icon: Droplets, cor: 'sky' },
  { id: 'cadastros', titulo: 'Cadastros', desc: 'Clientes, colaboradores e materiais novos', icon: Users, cor: 'violet' },
];

// Classes completas (o Tailwind não gera classes montadas dinamicamente).
const ESTILO: Record<string, { ativo: string; icone: string }> = {
  emerald: { ativo: 'border-emerald-400 bg-slate-900 ring-1 ring-emerald-400/40', icone: 'bg-emerald-500/15 text-emerald-300' },
  amber: { ativo: 'border-amber-400 bg-slate-900 ring-1 ring-amber-400/40', icone: 'bg-amber-500/15 text-amber-300' },
  cyan: { ativo: 'border-cyan-400 bg-slate-900 ring-1 ring-cyan-400/40', icone: 'bg-cyan-500/15 text-cyan-300' },
  sky: { ativo: 'border-sky-400 bg-slate-900 ring-1 ring-sky-400/40', icone: 'bg-sky-500/15 text-sky-300' },
  violet: { ativo: 'border-violet-400 bg-slate-900 ring-1 ring-violet-400/40', icone: 'bg-violet-500/15 text-violet-300' },
};

const CHAVE = '@crivellaro:aba_iniciar_processo_v1';
function abaSalva(): AbaProcesso {
  try {
    const v = localStorage.getItem(CHAVE);
    if (v && ABAS.some(a => a.id === v)) return v as AbaProcesso;
  } catch { /* sem armazenamento */ }
  return 'ruas';
}

export const AbasIniciarProcesso: React.FC<{ conteudo: Record<AbaProcesso, React.ReactNode> }> = ({ conteudo }) => {
  const [aba, setAba] = useState<AbaProcesso>(abaSalva);
  const escolher = (id: AbaProcesso) => {
    setAba(id);
    try { localStorage.setItem(CHAVE, id); } catch { /* sem armazenamento */ }
  };

  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="Demandas do Iniciar Processo" className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 xl:grid-cols-5">
        {ABAS.map(a => {
          const Icone = a.icon;
          const ativo = aba === a.id;
          return (
            <button
              key={a.id}
              type="button"
              role="tab"
              aria-selected={ativo}
              onClick={() => escolher(a.id)}
              className={`flex items-center gap-2 group rounded-2xl border p-3 text-left shadow-lg transition-all duration-150 hover:-translate-y-0.5 hover:shadow-xl active:translate-y-0 active:scale-[0.98] sm:gap-3 sm:p-4 ${
                ativo ? ESTILO[a.cor].ativo : 'border-slate-600 bg-slate-900/90 hover:border-slate-300 hover:bg-slate-800'
              }`}
            >
              <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-transform duration-150 group-hover:scale-110 ${ESTILO[a.cor].icone}`}>
                <Icone className="h-6 w-6" />
              </span>
              <span className="min-w-0">
                <span className={`block text-sm font-black sm:text-base ${ativo ? 'text-white' : 'text-slate-300 group-hover:text-white'}`}>{a.titulo}</span>
                <span className="hidden text-sm text-slate-300 sm:block">{a.desc}</span>
              </span>
            </button>
          );
        })}
      </div>

      {ABAS.map(a => (
        <div key={a.id} role="tabpanel" hidden={aba !== a.id}>
          {conteudo[a.id]}
        </div>
      ))}
    </div>
  );
};
