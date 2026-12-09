/**
 * <LancarAlmocoEquipe /> — botão "Lançar Almoço" + janela para descontar o almoço
 * de toda a equipe do processo quando esqueceram de parar a hora.
 *
 * Isolado: recebe as sessões do processo e devolve os ajustes por `onAplicar`
 * (o pai grava com o updateSessionManual que já existe).
 */
import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, UtensilsCrossed, X } from 'lucide-react';
import type { AlocacaoOperador } from '../../services/sessionAllocationEngine';
import { calcularAlmocoEquipe } from './almocoEquipe';

const CHAVE_HORARIO = '@crivellaro:almoco_padrao_v1';
const hm = (m: number) => `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;

function diaLocal(ms: number) {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function horarioPadrao(): { inicio: string; fim: string } {
  try {
    const v = JSON.parse(localStorage.getItem(CHAVE_HORARIO) ?? 'null');
    if (v?.inicio && v?.fim) return v;
  } catch { /* usa o padrão */ }
  return { inicio: '11:00', fim: '12:00' };
}

interface Props {
  rua: string;
  alocacoes: AlocacaoOperador[];
  onAplicar: (ajustes: { alocacaoId: string; descontoMin: number }[]) => void;
  className?: string;
  /** Muda de valor (ex.: Date.now()) para abrir a janela sem tocar no botão. */
  abrirAgora?: number;
}

export const LancarAlmocoEquipe: React.FC<Props> = ({ rua, alocacoes, onAplicar, className = '', abrirAgora }) => {
  const [aberto, setAberto] = useState(false);
  useEffect(() => { if (abrirAgora) setAberto(true); }, [abrirAgora]);
  return (
    <>
      <button
        type="button"
        onClick={() => setAberto(true)}
        disabled={alocacoes.length === 0}
        title="Esqueceram de parar no almoço? Lance o almoço da equipe aqui."
        className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 text-white text-xs font-black disabled:opacity-40 ${className}`}
      >
        <UtensilsCrossed className="w-4 h-4" />
        <span>Lançar Almoço</span>
      </button>
      {aberto && <Janela rua={rua} alocacoes={alocacoes} onAplicar={onAplicar} onFechar={() => setAberto(false)} />}
    </>
  );
};

const Janela: React.FC<Props & { onFechar: () => void }> = ({ rua, alocacoes, onAplicar, onFechar }) => {
  const padrao = horarioPadrao();
  const [dia, setDia] = useState(diaLocal(Date.now()));
  const [inicio, setInicio] = useState(padrao.inicio);
  const [fim, setFim] = useState(padrao.fim);
  const [substituir, setSubstituir] = useState(false);
  const [desmarcados, setDesmarcados] = useState<Set<string>>(new Set());
  const [feito, setFeito] = useState<string | null>(null);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onFechar();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onFechar]);

  const calculo = useMemo(() => {
    const iso = (hhmm: string) => (/^\d{2}:\d{2}$/.test(hhmm) ? new Date(`${dia}T${hhmm}:00`).toISOString() : '');
    if (!iso(inicio) || !iso(fim)) return { erro: 'Informe o horário de início e de fim do almoço.', pessoas: [] };
    return calcularAlmocoEquipe(alocacoes, { inicio: iso(inicio), fim: iso(fim) }, { substituir });
  }, [alocacoes, dia, inicio, fim, substituir]);

  const selecionados = calculo.pessoas.filter(p => p.situacao === 'LANCAR' && !desmarcados.has(p.chave));
  const algumJaTem = calculo.pessoas.some(p => p.almocoAtualMin > 0);

  const aplicar = () => {
    const ajustes = selecionados.flatMap(p => p.ajustes);
    if (ajustes.length === 0) return;
    onAplicar(ajustes);
    try { localStorage.setItem(CHAVE_HORARIO, JSON.stringify({ inicio, fim })); } catch { /* sem armazenamento */ }
    setFeito(`Almoço de ${inicio} às ${fim} lançado para ${selecionados.length} pessoa(s).`);
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div role="dialog" aria-modal="true" className="flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-orange-500/40 bg-slate-950 text-white shadow-2xl">
        <div className="flex items-start justify-between border-b border-slate-800 bg-slate-900 px-5 py-3">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-black"><UtensilsCrossed className="h-5 w-5 text-orange-400" /> Lançar almoço — Rua {rua}</h2>
            <p className="text-[11px] text-slate-400">Para quando esqueceram de parar a equipe no almoço. O tempo do almoço sai da hora-homem.</p>
          </div>
          <button type="button" onClick={onFechar} className="rounded-lg p-1.5 text-slate-400 hover:text-white" aria-label="Fechar"><X className="h-5 w-5" /></button>
        </div>

        {feito ? (
          <div className="space-y-4 p-5">
            <p className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm font-bold text-emerald-200">
              <CheckCircle2 className="h-5 w-5" /> {feito}
            </p>
            <div className="flex justify-end">
              <button type="button" onClick={onFechar} className="rounded-xl bg-emerald-600 px-5 py-2 text-xs font-black">Concluir</button>
            </div>
          </div>
        ) : (
          <>
            <div className="space-y-4 overflow-y-auto p-5">
              <div className="grid grid-cols-3 gap-3">
                <label className="text-[10px] font-bold uppercase text-slate-400">Dia
                  <input type="date" value={dia} max={diaLocal(Date.now())} onChange={e => setDia(e.target.value)}
                    className="mt-1 block w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-sm text-white" />
                </label>
                <label className="text-[10px] font-bold uppercase text-slate-400">Saída para o almoço
                  <input type="time" value={inicio} onChange={e => setInicio(e.target.value)}
                    className="mt-1 block w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-sm text-white" />
                </label>
                <label className="text-[10px] font-bold uppercase text-slate-400">Volta do almoço
                  <input type="time" value={fim} onChange={e => setFim(e.target.value)}
                    className="mt-1 block w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-sm text-white" />
                </label>
              </div>

              {calculo.erro ? (
                <p className="flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs font-bold text-amber-200">
                  <AlertTriangle className="h-4 w-4 shrink-0" /> {calculo.erro}
                </p>
              ) : (
                <div className="overflow-hidden rounded-xl border border-slate-800">
                  <div className="flex items-center justify-between bg-slate-900 px-3 py-2 text-[10px] font-bold uppercase tracking-wide text-slate-400">
                    <span>Equipe</span><span>Desconto</span>
                  </div>
                  {calculo.pessoas.map(p => {
                    const marcavel = p.situacao === 'LANCAR';
                    const marcado = marcavel && !desmarcados.has(p.chave);
                    return (
                      <label key={p.chave} className={`flex items-center justify-between gap-2 border-t border-slate-800/70 px-3 py-2 text-xs ${marcavel ? 'cursor-pointer' : 'opacity-60'}`}>
                        <span className="flex items-center gap-2">
                          <input type="checkbox" disabled={!marcavel} checked={marcado}
                            onChange={() => setDesmarcados(d => { const n = new Set(d); n.has(p.chave) ? n.delete(p.chave) : n.add(p.chave); return n; })} />
                          <b>{p.nome}</b>
                        </span>
                        <span className="text-right">
                          {p.situacao === 'LANCAR' && <b className="font-mono text-orange-300">− {hm(p.minutos)}</b>}
                          {p.situacao === 'JA_PARADO' && <span className="text-slate-400">já estava parado nesse horário</span>}
                          {p.situacao === 'JA_TEM_ALMOCO' && <span className="text-sky-300">já tem {hm(p.almocoAtualMin)} de almoço</span>}
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}

              {algumJaTem && !calculo.erro && (
                <label className="flex items-center gap-2 text-xs text-slate-300">
                  <input type="checkbox" checked={substituir} onChange={e => setSubstituir(e.target.checked)} />
                  Substituir o almoço já lançado pelo horário acima
                </label>
              )}
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-800 px-5 py-3">
              <button type="button" onClick={onFechar} className="rounded-xl bg-slate-800 px-4 py-2 text-xs font-bold text-slate-200">Cancelar</button>
              <button type="button" onClick={aplicar} disabled={!!calculo.erro || selecionados.length === 0}
                className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-5 py-2 text-xs font-black hover:bg-orange-500 disabled:cursor-not-allowed disabled:opacity-40">
                <UtensilsCrossed className="h-4 w-4" /> Lançar almoço para {selecionados.length} pessoa(s)
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
