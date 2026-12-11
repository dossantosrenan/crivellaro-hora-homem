/**
 * <SugestoesDoGalpao /> — adicionar VÁRIOS colaboradores de uma vez (pedido do Renan, dez/2026).
 *
 * Embaixo do "Adicionar colaborador" de Rua, Manual, Monte e Umidade: mostra quem está hoje no
 * galpão do processo (aba Colaboradores) e ainda não está nesta equipe. Toca nos nomes para marcar
 * e "Adicionar" coloca todos de uma vez. Sem ninguém para sugerir, não aparece nada (tela limpa).
 */
import React, { useMemo, useState } from 'react';
import { Check, UserPlus, Users } from 'lucide-react';
import { chaveColaborador } from '../colaboradores/identidadeColaborador';
import { useColaboradoresHoje, type PessoaHoje } from './useColaboradoresHoje';

const MAX_VISIVEIS = 14;

/** "na Rua 2.05", "no Monte", "livre", "parado (Almoço)". */
type Sugestao = Pick<PessoaHoje, 'chave' | 'nome' | 'onde'> & { situacao: PessoaHoje['situacao'] | 'RECENTE'; tipo?: PessoaHoje['tipo']; motivo?: string | null };

function etiqueta(p: Sugestao): string {
  if (p.situacao === 'RECENTE') return 'não lançado hoje';
  if (p.situacao === 'PARADO') return p.motivo ? `parado: ${p.motivo}` : 'parado';
  if (p.tipo === 'GALPAO') return 'sem processo';
  return `em ${p.onde.split(' • ')[0]}`;
}

export const SugestoesDoGalpao: React.FC<{
  galpao: string | null | undefined;
  /** Nomes que já estão trabalhando nesta equipe (não aparecem). */
  jaNaEquipe: string[];
  onAdicionar: (nomes: string[]) => void;
  disabled?: boolean;
}> = ({ galpao, jaNaEquipe, onAdicionar, disabled }) => {
  const { dados } = useColaboradoresHoje();
  const [marcados, setMarcados] = useState<string[]>([]);
  const [todos, setTodos] = useState(false);

  const lista = useMemo(() => {
    if (!dados || !galpao) return [];
    const fora = new Set(jaNaEquipe.map(chaveColaborador));
    // Primeiro quem está livre (sem processo ou parado), depois quem está em outro processo.
    // Depois, quem trabalhou neste galpão nos últimos dias e ainda não foi lançado hoje (logo cedo).
    const peso = (p: Sugestao) => (p.situacao === 'RECENTE' ? 2 : p.tipo === 'GALPAO' || p.situacao === 'PARADO' ? 0 : 1);
    const hoje: Sugestao[] = dados.pessoas.filter(p => p.galpao === galpao);
    const recentes: Sugestao[] = (dados.recentes ?? [])
      .filter(r => r.galpao === galpao)
      .map(r => ({ chave: r.chave, nome: r.nome, onde: `Esteve no ${r.galpao} nos últimos dias`, situacao: 'RECENTE' as const }));
    return [...hoje, ...recentes]
      .filter(p => !fora.has(p.chave))
      .sort((a, b) => peso(a) - peso(b) || a.nome.localeCompare(b.nome, 'pt-BR'));
  }, [dados, galpao, jaNaEquipe]);

  if (lista.length === 0) return null;
  const visiveis = todos ? lista : lista.slice(0, MAX_VISIVEIS);
  const alternar = (nome: string) => setMarcados(m => (m.includes(nome) ? m.filter(x => x !== nome) : [...m, nome]));
  const marcadosValidos = marcados.filter(n => lista.some(p => p.nome === n));

  return (
    <div className="space-y-2 rounded-2xl border border-sky-500/25 bg-slate-900/80 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-xs font-black text-sky-200">
          <Users className="h-4 w-4" /> Pessoas do {galpao} — toque para marcar várias
        </p>
        {marcadosValidos.length > 0 && (
          <button type="button" disabled={disabled}
            onClick={() => { onAdicionar(marcadosValidos); setMarcados([]); }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-black text-white hover:bg-emerald-500 disabled:opacity-50">
            <UserPlus className="h-4 w-4" /> Adicionar {marcadosValidos.length}
          </button>
        )}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {visiveis.map(p => {
          const on = marcados.includes(p.nome);
          return (
            <button key={p.chave} type="button" onClick={() => alternar(p.nome)} aria-pressed={on}
              title={`${p.nome} — ${p.onde}`}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[13px] font-bold transition-colors ${on
                ? 'border-emerald-400 bg-emerald-500/25 text-white'
                : 'border-slate-700 bg-slate-950 text-slate-200 hover:border-sky-400 hover:bg-sky-500/10'}`}>
              {on && <Check className="h-3.5 w-3.5 text-emerald-300" />}
              {p.nome}
              <span className="text-xs font-semibold text-slate-400">{etiqueta(p)}</span>
            </button>
          );
        })}
        {!todos && lista.length > MAX_VISIVEIS && (
          <button type="button" onClick={() => setTodos(true)}
            className="rounded-full border border-slate-700 px-3 py-1.5 text-[13px] font-bold text-sky-300 hover:bg-sky-500/10">
            + {lista.length - MAX_VISIVEIS} pessoas
          </button>
        )}
      </div>
    </div>
  );
};
