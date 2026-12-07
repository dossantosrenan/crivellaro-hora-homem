/**
 * <FiltroBusca /> — filtro com busca: digitou a 1ª letra, já aparece a lista do que combina.
 *
 * - Ignora acentos e maiúsculas ("jose" acha "José").
 * - Mostra primeiro quem COMEÇA com o texto (nome ou sobrenome), depois quem CONTÉM.
 * - Setas ↑ ↓ escolhem, Enter confirma, Esc fecha. Clicar no X limpa (volta para "Todos").
 * - livre=true (Colaborador): o texto digitado já filtra, mesmo sem escolher da lista.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, X } from 'lucide-react';
import { filtrarOpcoes, normalizar, type Opcao } from './filtroBuscaEngine';

export type { Opcao };

const campo = 'w-full rounded-lg border bg-slate-950 py-1.5 pl-2 pr-12 text-xs text-white outline-none focus:border-emerald-400';

export const FiltroBusca: React.FC<{
  rotulo: string;
  valor: string;
  onChange: (v: string) => void;
  todos: string;
  opcoes: readonly Opcao[];
  livre?: boolean;
}> = ({ rotulo, valor, onChange, todos, opcoes, livre }) => {
  const rotuloAtual = opcoes.find(o => o[0] === valor)?.[1] ?? valor;
  const [texto, setTexto] = useState(rotuloAtual);
  const [aberto, setAberto] = useState(false);
  const [destaque, setDestaque] = useState(0);
  const caixa = useRef<HTMLDivElement>(null);

  // Valor mudou por fora (Limpar filtros, clique no gráfico): mostra o rótulo certo.
  useEffect(() => { if (!aberto) setTexto(rotuloAtual); }, [rotuloAtual, aberto]);

  const lista = useMemo(() => filtrarOpcoes(opcoes, aberto ? texto : ''), [opcoes, texto, aberto]);

  const escolher = (o: Opcao | null) => {
    onChange(o ? o[0] : '');
    setTexto(o ? o[1] : '');
    setAberto(false);
  };

  const fechar = () => {
    setAberto(false);
    if (livre) return;
    // Texto que não é uma opção: volta para o que estava escolhido.
    const exata = opcoes.find(o => normalizar(o[1]) === normalizar(texto));
    if (exata) escolher(exata);
    else if (!texto.trim()) escolher(null);
    else setTexto(rotuloAtual);
  };

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => { if (caixa.current && !caixa.current.contains(e.target as Node)) fechar(); };
    document.addEventListener('mousedown', fora);
    return () => document.removeEventListener('mousedown', fora);
  });

  return (
    <label className="block text-[10px] font-bold uppercase text-slate-400">
      {rotulo}
      <div ref={caixa} className="relative mt-1">
        <input
          className={`${campo} ${valor ? 'border-violet-400' : 'border-slate-700'}`}
          value={texto}
          placeholder={todos}
          autoComplete="off"
          role="combobox"
          aria-expanded={aberto}
          onFocus={e => { setAberto(true); setDestaque(0); e.currentTarget.select(); }}
          onChange={e => {
            setTexto(e.target.value);
            setAberto(true);
            setDestaque(0);
            if (livre) onChange(e.target.value);
          }}
          onKeyDown={e => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setAberto(true); setDestaque(d => Math.min(d + 1, lista.length - 1)); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setDestaque(d => Math.max(d - 1, 0)); }
            else if (e.key === 'Enter') { e.preventDefault(); if (aberto && lista[destaque]) escolher(lista[destaque]); else fechar(); }
            else if (e.key === 'Escape') { fechar(); (e.target as HTMLInputElement).blur(); }
            else if (e.key === 'Tab') fechar();
          }}
        />
        <div className="absolute right-1 top-1/2 flex -translate-y-1/2 items-center gap-0.5 text-slate-400">
          {valor && (
            <button type="button" title="Limpar" onClick={() => escolher(null)} className="rounded p-0.5 hover:bg-slate-800 hover:text-white">
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <ChevronDown className="pointer-events-none h-3.5 w-3.5" />
        </div>
        {aberto && (
          <ul className="absolute left-0 right-0 z-30 mt-1 max-h-64 overflow-y-auto rounded-lg border border-slate-700 bg-slate-950 py-1 text-xs font-semibold normal-case shadow-2xl">
            <li>
              <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => escolher(null)}
                className={`w-full px-2.5 py-1.5 text-left ${!valor ? 'text-violet-300' : 'text-slate-400'} hover:bg-slate-800`}>
                {todos}
              </button>
            </li>
            {lista.length === 0 && <li className="px-2.5 py-1.5 text-slate-500">Nada encontrado</li>}
            {lista.map((o, i) => (
              <li key={o[0]}>
                <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => escolher(o)} onMouseEnter={() => setDestaque(i)}
                  className={`w-full px-2.5 py-1.5 text-left ${i === destaque ? 'bg-violet-500/20 text-white' : 'text-slate-200'} ${o[0] === valor ? 'font-black text-violet-200' : ''}`}>
                  {o[1]}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </label>
  );
};
