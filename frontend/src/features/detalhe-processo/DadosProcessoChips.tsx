/**
 * <DadosProcessoChips /> — os dados do processo em campos grandes e legíveis
 * (rótulo pequeno em cima, valor grande embaixo). Usado no cabeçalho do Centro
 * de Operação e na ficha do processo que abre ao tocar numa rua / lançamento manual.
 */
import React from 'react';

export interface DadosProcesso {
  numero?: string | null;
  cacamba?: string | null;
  cliente?: string | null;
  galpao?: string | null;
  rua?: string | null;
  material?: string | null;
  /** true = molhado, false = seco, null = não informado */
  molhado?: boolean | null;
  pesoKg?: number | null;
  inicio?: string | null;
}

const vazio = (v: unknown) => v === null || v === undefined || String(v).trim() === '';

export const DadosProcessoChips: React.FC<{ dados: DadosProcesso; compacto?: boolean }> = ({ dados, compacto }) => {
  const campos: { rotulo: string; valor: string; cor: string; largo?: boolean }[] = [
    { rotulo: 'Processo', valor: vazio(dados.numero) ? '—' : `#${dados.numero}`, cor: 'text-white' },
    { rotulo: 'Caçamba', valor: vazio(dados.cacamba) ? '—' : String(dados.cacamba), cor: 'text-amber-200' },
    { rotulo: 'Cliente', valor: vazio(dados.cliente) ? '—' : String(dados.cliente), cor: 'text-white', largo: true },
    { rotulo: 'Galpão', valor: vazio(dados.galpao) ? 'não informado' : String(dados.galpao), cor: 'text-emerald-200' },
  ];
  if (dados.rua !== undefined) campos.push({ rotulo: 'Rua', valor: vazio(dados.rua) ? '—' : String(dados.rua), cor: 'text-sky-200' });
  campos.push(
    { rotulo: 'Material', valor: vazio(dados.material) ? '—' : String(dados.material), cor: 'text-white' },
    {
      rotulo: 'Condição',
      valor: dados.molhado === true ? 'Molhado' : dados.molhado === false ? 'Seco' : '—',
      cor: dados.molhado === true ? 'text-sky-300' : 'text-white',
    },
    { rotulo: 'Peso', valor: dados.pesoKg ? `${dados.pesoKg.toLocaleString('pt-BR')} kg` : '—', cor: 'text-white' },
  );
  if (dados.inicio !== undefined) campos.push({ rotulo: 'Início', valor: vazio(dados.inicio) ? '—' : String(dados.inicio), cor: 'text-slate-100', largo: true });

  return (
    <div className="flex flex-wrap gap-2">
      {campos.map(c => (
        <div
          key={c.rotulo}
          className={`rounded-xl border border-slate-600 bg-slate-950/80 ${compacto ? 'px-2.5 py-1' : 'px-3 py-1.5'} ${c.largo ? 'max-w-[22rem]' : ''}`}
        >
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{c.rotulo}</div>
          <div className={`${compacto ? 'text-sm' : 'text-base'} font-black leading-tight ${c.cor} ${c.largo ? 'truncate' : ''}`} title={c.valor}>
            {c.valor}
          </div>
        </div>
      ))}
    </div>
  );
};
