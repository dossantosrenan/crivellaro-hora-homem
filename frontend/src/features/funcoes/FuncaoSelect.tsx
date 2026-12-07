/** Seletor de função — usa a lista única de funcoesOperacionais.ts. */
import React from 'react';
import { FUNCOES_OPERACIONAIS, type FuncaoOperacional } from './funcoesOperacionais';

export const FuncaoSelect: React.FC<{
  value: string;
  onChange: (funcao: FuncaoOperacional) => void;
  className?: string;
}> = ({ value, onChange, className = '' }) => (
  <select
    value={value}
    onChange={e => onChange(e.target.value as FuncaoOperacional)}
    aria-label="Função do colaborador"
    className={`px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-emerald-400 ${className}`}
  >
    {FUNCOES_OPERACIONAIS.map(f => (
      <option key={f} value={f}>{f}</option>
    ))}
  </select>
);
